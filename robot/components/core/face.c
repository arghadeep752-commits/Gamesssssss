#include "face.h"
#include <math.h>
#include <string.h>

extern const uint8_t font5x7[95][5];

static void px(face_t *f, int x, int y, bool on)
{
    if (x < 0 || y < 0 || x >= FACE_W || y >= FACE_H) return;
    uint8_t *b = &f->fb[(y >> 3) * FACE_W + x], m = 1 << (y & 7);
    *b = on ? *b | m : *b & ~m;
}

// filled rounded rectangle around a centre point
static void blob(face_t *f, float cx, float cy, float w, float h, float r, bool on)
{
    if (w < 1 || h < 1) return;
    if (r > w / 2) r = w / 2;
    if (r > h / 2) r = h / 2;
    int y0 = lroundf(cy - h / 2), y1 = lroundf(cy + h / 2);
    for (int y = y0; y < y1; y++) {
        float d = fabsf(y + 0.5f - cy) - (h / 2 - r), in = 0;
        if (d > 0) in = r - sqrtf(fmaxf(0, r * r - d * d));
        for (int x = lroundf(cx - w / 2 + in); x < lroundf(cx + w / 2 - in); x++) px(f, x, y, on);
    }
}

static void text(face_t *f, int y, const char *s, int len, int scale)
{
    int adv = 6 * scale, x = (FACE_W - len * adv + scale) / 2;
    if (x < 0) x = 0;
    for (int i = 0; i < len; i++, x += adv) {
        uint8_t c = s[i];
        if (c < 32 || c > 126) c = '?';
        for (int col = 0; col < 5; col++)
            for (int row = 0; row < 8; row++)
                if (font5x7[c - 32][col] >> row & 1)
                    for (int k = 0; k < scale * scale; k++) px(f, x + col * scale + k % scale, y + row * scale + k / scale, true);
    }
}

static void lines(face_t *f, const char *s, int y, bool center)
{
    int h = 0;
    for (const char *p = s; center && p && *p; p = strchr(p, '\n') ? strchr(p, '\n') + 1 : NULL) h += *p == '#' ? 18 : 10;
    if (center) y = (FACE_H - h + 2) / 2;
    while (s && *s) {
        const char *e = strchr(s, '\n');
        int big = *s == '#', n = (e ? e - s : (int)strlen(s)) - big;
        text(f, y, s + big, n, 1 + big);
        y += big ? 18 : 10;
        s = e ? e + 1 : NULL;
    }
}

static uint32_t rnd(face_t *f, uint32_t lo, uint32_t hi)
{
    f->rng ^= f->rng << 13; f->rng ^= f->rng >> 17; f->rng ^= f->rng << 5;
    return lo + f->rng % (hi - lo);
}

void face_init(face_t *f, uint32_t seed)
{
    memset(f, 0, sizeof *f);
    f->rng = seed | 1;
    f->w = 26; f->h = 2;
}

void face_draw(face_t *f, face_mode_t mode, uint32_t ms, float level, const char *msg)
{
    memset(f->fb, 0, sizeof f->fb);
    if (mode == FACE_TEXT) { lines(f, msg, 0, true); return; }

    float w = 28, h = 36, x = 0, y = 0, open = 1, happy = 0, mouth = 0;
    switch (mode) {
    case FACE_LISTENING: w = 34; h = 46; break;
    case FACE_THINKING: h = 30; x = 9 * sinf(ms / 450.0f); y = -6; break;
    case FACE_SPEAKING: happy = 1; w = 34; h = 30; y = -4; mouth = 3 + 13 * fminf(1, level); break;
    case FACE_SAD: w = 24; h = 20; y = -14; break;
    case FACE_MUTED: open = 0; break;
    default: x = f->look_x; y = f->look_y; break;
    }
    if ((int32_t)(ms - f->next_look) >= 0) {
        bool away = rnd(f, 0, 3) == 0;
        f->look_x = away ? (float)rnd(f, 0, 25) - 12 : 0;
        f->look_y = away ? (float)rnd(f, 0, 11) - 5 : 0;
        f->next_look = ms + rnd(f, 900, 3500);
    }

    // glide towards the target so that changes look alive, at any frame rate
    uint32_t dt = ms - f->last;
    f->last = ms;
    float k = 1 - expf(-(float)(dt > 200 ? 200 : dt) / 70);
#define GLIDE(v) f->v += (v - f->v) * k
    GLIDE(w); GLIDE(h); GLIDE(x); GLIDE(y); GLIDE(open); GLIDE(happy);
    f->mouth += (mouth - f->mouth) * (1 - (1 - k) * (1 - k));

    // blink: 90 ms down, 110 ms up; now and then twice in a row
    if ((int32_t)(ms - f->next_blink) >= 0) {
        f->blink_at = ms;
        f->next_blink = ms + (rnd(f, 0, 6) == 0 ? 320 : rnd(f, 2200, 6000));
    }
    uint32_t b = ms - f->blink_at;
    float lid = f->open * (b < 90 ? 1 - b / 90.0f : b < 200 ? (b - 90) / 110.0f : 1);

    for (int side = -1; side <= 1; side += 2) {
        float cx = 64 + side * 27 + f->x, cy = 31 + f->y;
        float eh = fmaxf(3, f->h * lid);
        blob(f, cx, cy, f->w, eh, 9, true);
        if (f->happy > 0.05f && lid > 0.3f) // cut away the lower part: smiling eyes
            blob(f, cx, cy + 11 + (1 - f->happy) * 30, f->w - 11, eh, 12, false), blob(f, cx, cy + 21 + (1 - f->happy) * 30, f->w + 4, 20, 0, false);
    }
    if (f->mouth > 1) blob(f, 64, 53, 16 + f->mouth * 0.6f, f->mouth, 8, true);
    if (mode == FACE_THINKING)
        for (int i = 0; i < 3; i++) blob(f, 54 + i * 10, 58, ms / 300 % 3 == (uint32_t)i ? 6 : 3, ms / 300 % 3 == (uint32_t)i ? 6 : 3, 3, true);
    if (mode == FACE_SAD || mode == FACE_MUTED) lines(f, msg, mode == FACE_SAD ? 36 : 54, false);
}
