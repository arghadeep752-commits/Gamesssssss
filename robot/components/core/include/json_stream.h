// Streaming JSON reader. Messages from the AI server can be far larger than
// the ESP32's free memory, so nothing is ever stored whole: values are handed
// out in small pieces together with a compact "path" that says where they are.
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

// Known keys. Arrays are transparent: parts[3].text has the path parts.text.
enum {
    K_OTHER = 1, K_setupComplete, K_serverContent, K_modelTurn, K_parts, K_inlineData, K_data,
    K_mimeType, K_turnComplete, K_generationComplete, K_interrupted, K_outputTranscription, K_text,
    K_goAway, K_timeLeft, K_sessionResumptionUpdate, K_newHandle, K_resumable, K_error, K_message,
};
#define JP1(a) ((uint64_t)K_##a)
#define JP2(a, b) ((JP1(a) << 6) | K_##b)
#define JP3(a, b, c) ((JP2(a, b) << 6) | K_##c)
#define JP5(a, b, c, d, e) ((((JP3(a, b, c) << 6) | K_##d) << 6) | K_##e)

#define JS_MAX_DEPTH 10

typedef struct {
    void (*on_object)(void *ctx, uint64_t path);
    void (*on_string)(void *ctx, uint64_t path, const char *chunk, size_t len, bool first, bool last);
    void (*on_bool)(void *ctx, uint64_t path, bool value);
    void *ctx;
} json_handlers_t;

typedef struct {
    json_handlers_t h;
    uint8_t state, esc, depth, hexleft;
    bool failed, is_key, first;
    uint16_t hex, surrogate;
    bool in_array[JS_MAX_DEPTH];
    uint64_t base[JS_MAX_DEPTH];
    uint64_t path;
    uint8_t n;
    char buf[128];
} json_stream_t;

void json_stream_init(json_stream_t *j, const json_handlers_t *h);
void json_stream_reset(json_stream_t *j);               // call at the start of every message
bool json_stream_feed(json_stream_t *j, const char *data, size_t len); // false once malformed
