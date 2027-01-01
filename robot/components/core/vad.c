#include "vad.h"
#include <math.h>
#include <string.h>

#define MIN_LEVEL 1600.0f   // mean square; quieter than any speech near the robot
#define ABOVE_FLOOR 5.0f    // 7 dB
#define VOICED 0.55f
#define START_WINDOW 0x7FFF // 15 frames = 300 ms ...
#define START_FRAMES 7      // ... with 140 ms of voice in it
#define END_FRAMES 45       // 900 ms without voice ends the turn
#define MAX_FRAMES 1500     // 30 s

void vad_init(vad_t *v)
{
    memset(v, 0, sizeof *v);
    v->block_min = 1e12f;
}

// Speech has a pitch: the signal repeats itself 80 to 400 times a second.
static float voicing(const float *x)
{
    enum { N = 220 };
    float best = 0, e0 = 1;
    for (int i = 0; i < N; i++) e0 += x[i] * x[i];
    float e = 1;
    for (int i = 20; i < 20 + N; i++) e += x[i] * x[i];
    for (int lag = 20; lag <= 100; lag++) {
        float c = 0;
        for (int i = 0; i < N; i++) c += x[i] * x[i + lag];
        if (c > 0) {
            float r = c * c / (e0 * e);
            if (r > best) best = r;
        }
        e += x[lag + N] * x[lag + N] - x[lag] * x[lag]; // never reaches past x[319]
    }
    return sqrtf(best);
}

vad_event_t vad_process(vad_t *v, const int16_t f[VAD_FRAME])
{
    memmove(v->hist, v->hist + VAD_FRAME / 2, sizeof(float) * VAD_FRAME / 2);
    float e = 0;
    for (int i = 0; i < VAD_FRAME / 2; i++) {
        float s = (f[2 * i] + f[2 * i + 1]) * 0.5f;
        v->hist[VAD_FRAME / 2 + i] = s;
        e += s * s;
    }
    e /= VAD_FRAME / 2;
    v->level = e;
    v->smooth = v->nmins || v->nblock ? v->smooth * 0.7f + e * 0.3f : e;

    // Background noise = the quietest moment of the last 1.6 s. Speech always
    // has gaps in that time; a fan does not.
    if (v->smooth < v->block_min) v->block_min = v->smooth;
    if (++v->nblock == 10) {
        v->mins[v->iblock] = v->block_min;
        v->iblock = (v->iblock + 1) & 7;
        if (v->nmins < 8) v->nmins++;
        v->nblock = 0;
        v->block_min = 1e12f;
    }
    float floor = v->block_min;
    for (int i = 0; i < v->nmins; i++) if (v->mins[i] < floor) floor = v->mins[i];
    v->floor = floor;

    bool loud = e > MIN_LEVEL && e > floor * ABOVE_FLOOR;
    v->voicing = loud ? voicing(v->hist) : 0;
    bool speech = v->voicing > VOICED;
    v->recent = v->recent << 1 | speech;

    if (!v->talking) {
        if (v->nmins == 0 || __builtin_popcount(v->recent & START_WINDOW) < START_FRAMES) return VAD_NONE;
        v->talking = true;
        v->quiet = v->length = 0;
        return VAD_START;
    }
    v->quiet = speech ? 0 : v->quiet + 1;
    if (v->quiet < END_FRAMES && ++v->length < MAX_FRAMES) return VAD_NONE;
    v->talking = false;
    v->recent = 0;
    return VAD_END;
}
