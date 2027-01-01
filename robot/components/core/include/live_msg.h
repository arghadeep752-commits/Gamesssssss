// Gemini Live API messages: reading what the server sends, writing what we send.
#pragma once
#include "json_stream.h"

typedef enum {
    LIVE_READY,        // setupComplete
    LIVE_TURN_DONE,    // turnComplete or generationComplete
    LIVE_INTERRUPTED,
    LIVE_GO_AWAY,      // server will close this connection soon
    LIVE_RESUME,       // arg = handle to continue this conversation later
    LIVE_ERROR,        // arg = message
} live_event_t;

typedef struct {
    void (*audio)(void *ctx, const int16_t *pcm, size_t samples); // 24 kHz mono
    void (*event)(void *ctx, live_event_t ev, const char *arg);
    void *ctx;
} live_handlers_t;

typedef struct {
    live_handlers_t h;
    json_stream_t js;
    uint32_t b64;            // pending base64 bits
    uint8_t b64n;
    bool b64_end, have_odd;
    uint8_t odd;
    int16_t pcm[64];
    uint8_t npcm;
    bool resumable;
    char text[256];          // collects resume handles and error text
    uint16_t ntext;
    char handle[256];
} live_msg_t;

void live_msg_init(live_msg_t *m, const live_handlers_t *h);
void live_msg_begin(live_msg_t *m);
bool live_msg_feed(live_msg_t *m, const char *data, size_t len);
void live_msg_end(live_msg_t *m);

typedef struct {
    const char *model, *voice, *language, *system_text, *resume_handle; // voice, language, handle may be ""
} live_setup_t;

// All builders return the length, or 0 if it does not fit.
size_t live_build_setup(char *out, size_t cap, const live_setup_t *s);
size_t live_build_audio(char *out, size_t cap, const int16_t *pcm, size_t samples);
size_t live_build_text(char *out, size_t cap, const char *text);
#define LIVE_ACTIVITY_START "{\"realtimeInput\":{\"activityStart\":{}}}"
#define LIVE_ACTIVITY_END "{\"realtimeInput\":{\"activityEnd\":{}}}"
#define LIVE_AUDIO_MSG_SIZE(samples) (((samples) * 2 + 2) / 3 * 4 + 96)
size_t json_escape(char *out, size_t cap, const char *in); // writes no quotes; returns length
