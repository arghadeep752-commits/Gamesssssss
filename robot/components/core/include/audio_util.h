#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

// 8-bit mu-law halves the memory audio needs.
uint8_t ulaw_encode(int16_t s);
int16_t ulaw_decode(uint8_t u);

// Circular audio store addressed by absolute sample position. It records the
// microphone while listening and holds the reply while speaking; the robot
// never does both at once, so one buffer is enough.
typedef struct {
    // Whole words only: the ESP32 has spare memory (IRAM) that cannot be
    // accessed a byte at a time. volatile keeps the compiler from trying.
    volatile uint32_t *words;
    uint32_t cap, w, r; // cap is a multiple of 4; w - r samples are waiting
} audio_store_t;

static inline uint32_t store_level(const audio_store_t *s) { return s->w - s->r; }
void store_put(audio_store_t *s, const int16_t *pcm, size_t n);             // overwrites the oldest
size_t store_get(audio_store_t *s, uint32_t *pos, uint32_t end, int16_t *pcm, size_t n); // skips what was overwritten

// Turns raw 32-bit stereo I2S words from the INMP441 into clean 16-bit mono.
// Finds out by itself which channel the microphone is on.
typedef struct {
    float x1[2], y1[2], energy[2];
    uint8_t ch;
    uint32_t frames;
} mic_filter_t;
void mic_filter(mic_filter_t *f, const int32_t *stereo, int16_t *out, size_t n);
bool mic_filter_alive(const mic_filter_t *f); // false when the microphone sends nothing
