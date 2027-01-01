#include "audio_util.h"

uint8_t ulaw_encode(int16_t s)
{
    int sign = s < 0 ? 0x80 : 0, v = s < 0 ? -(int)s : s, e = 7;
    if (v > 32635) v = 32635;
    v += 132;
    for (int m = 0x4000; e && !(v & m); e--) m >>= 1;
    return ~(sign | e << 4 | (v >> (e + 3) & 15));
}

int16_t ulaw_decode(uint8_t u)
{
    u = ~u;
    int v = (((u & 15) << 3) + 132) << (u >> 4 & 7);
    return u & 0x80 ? 132 - v : v - 132;
}

void store_put(audio_store_t *s, const int16_t *pcm, size_t n)
{
    for (size_t i = 0; i < n; i++) {
        uint32_t p = (s->w + i) % s->cap, shift = (p & 3) * 8;
        s->words[p >> 2] = (s->words[p >> 2] & ~(0xFFu << shift)) | (uint32_t)ulaw_encode(pcm[i]) << shift;
    }
    s->w += n;
}

size_t store_get(audio_store_t *s, uint32_t *pos, uint32_t end, int16_t *pcm, size_t n)
{
    if (s->w - *pos > s->cap) *pos = s->w - s->cap;
    if ((int32_t)(end - *pos) <= 0) return 0;
    if (n > end - *pos) n = end - *pos;
    for (size_t i = 0; i < n; i++) {
        uint32_t p = (*pos + i) % s->cap;
        pcm[i] = ulaw_decode(s->words[p >> 2] >> (p & 3) * 8);
    }
    *pos += n;
    return n;
}

void mic_filter(mic_filter_t *f, const int32_t *in, int16_t *out, size_t n)
{
    float e[2] = { 0, 0 };
    for (size_t i = 0; i < n; i++) {
        float y[2];
        for (int c = 0; c < 2; c++) {
            float x = (float)(in[2 * i + c] >> 8) * (1.0f / 16); // 24-bit sample, +24 dB on the way to 16 bits
            y[c] = x - f->x1[c] + 0.965f * f->y1[c];             // removes DC and rumble below ~90 Hz
            f->x1[c] = x;
            f->y1[c] = y[c];
            e[c] += y[c] * y[c];
        }
        float v = y[f->ch];
        out[i] = v > 32767 ? 32767 : v < -32768 ? -32768 : (int16_t)v;
    }
    if (++f->frames < 10) return; // start-up click
    for (int c = 0; c < 2; c++) f->energy[c] += (e[c] / n - f->energy[c]) * (f->frames < 25 ? 0.2f : 0.02f);
    if (f->frames > 25 && f->energy[!f->ch] > 16 * f->energy[f->ch] + 1) f->ch = !f->ch;
}

bool mic_filter_alive(const mic_filter_t *f)
{
    return f->frames < 150 || f->energy[f->ch] > 0.5f;
}
