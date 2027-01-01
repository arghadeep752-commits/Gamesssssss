// Listening, talking to the AI and playing its answers.
#pragma once
#include "face.h"

void brain_start(bool greet);
void brain_button(void);                                   // short press
face_mode_t brain_face(float *level, const char **text);   // what the face should show now
