// Draws the robot's face into a 128x64 one-bit picture (SSD1306 page layout).
#pragma once
#include <stdbool.h>
#include <stdint.h>

#define FACE_W 128
#define FACE_H 64

typedef enum {
    FACE_IDLE,      // awake, looking around, blinking
    FACE_LISTENING, // big eyes
    FACE_THINKING,
    FACE_SPEAKING,  // happy eyes, moving mouth
    FACE_SAD,       // something is wrong; two lines of text below the eyes
    FACE_MUTED,     // eyes closed
    FACE_TEXT,      // text only
} face_mode_t;

typedef struct {
    uint8_t fb[FACE_W * FACE_H / 8];
    float w, h, x, y, open, happy, mouth; // animated values
    uint32_t next_blink, blink_at, next_look, last;
    float look_x, look_y;
    uint32_t rng;
} face_t;

void face_init(face_t *f, uint32_t seed);
// level: 0..1, loudness of the robot's own voice. text: lines separated by \n;
// a line starting with '#' is drawn twice as large.
void face_draw(face_t *f, face_mode_t mode, uint32_t ms, float level, const char *text);
