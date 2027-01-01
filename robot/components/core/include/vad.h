// Decides when somebody starts and stops talking.
#pragma once
#include <stdbool.h>
#include <stdint.h>

#define VAD_FRAME 320       // 20 ms at 16 kHz
#define VAD_PREROLL 9600    // samples to send from before the start event (600 ms)

typedef enum { VAD_NONE, VAD_START, VAD_END } vad_event_t;
typedef struct {
    float hist[320];        // last 40 ms at 8 kHz
    float smooth, block_min, mins[8];
    uint8_t nblock, iblock, nmins;
    uint32_t recent;        // one bit per frame: did it sound like speech?
    bool talking;
    uint16_t quiet, length;
    float floor, level, voicing; // last frame, for diagnostics
} vad_t;

void vad_init(vad_t *v);
vad_event_t vad_process(vad_t *v, const int16_t frame[VAD_FRAME]);
