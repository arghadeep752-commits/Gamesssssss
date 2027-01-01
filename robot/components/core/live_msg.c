#include "live_msg.h"
#include <stdio.h>
#include <string.h>

#define P_AUDIO JP5(serverContent, modelTurn, parts, inlineData, data)

static void flush_pcm(live_msg_t *m)
{
    if (m->npcm && m->h.audio) m->h.audio(m->h.ctx, m->pcm, m->npcm);
    m->npcm = 0;
}

static void audio_byte(live_msg_t *m, uint8_t b)
{
    if (!m->have_odd) { m->odd = b; m->have_odd = true; return; }
    m->have_odd = false;
    m->pcm[m->npcm++] = (int16_t)(m->odd | b << 8);
    if (m->npcm == sizeof m->pcm / sizeof *m->pcm) flush_pcm(m);
}

static int b64_value(char c)
{
    if (c >= 'A' && c <= 'Z') return c - 'A';
    if (c >= 'a' && c <= 'z') return c - 'a' + 26;
    if (c >= '0' && c <= '9') return c - '0' + 52;
    if (c == '+' || c == '-') return 62;
    if (c == '/' || c == '_') return 63;
    return -1;
}

static void audio_chunk(live_msg_t *m, const char *s, size_t n, bool first, bool last)
{
    if (first) { m->b64 = 0; m->b64n = 0; m->b64_end = false; m->have_odd = false; }
    for (size_t i = 0; i < n && !m->b64_end; i++) {
        int v = b64_value(s[i]);
        if (v < 0) { m->b64_end = s[i] == '='; continue; }
        m->b64 = m->b64 << 6 | v;
        m->b64n += 6;
        if (m->b64n >= 8) { m->b64n -= 8; audio_byte(m, m->b64 >> m->b64n & 0xFF); }
    }
    if (last) flush_pcm(m);
}

static void emit(live_msg_t *m, live_event_t e, const char *arg)
{
    flush_pcm(m);
    if (m->h.event) m->h.event(m->h.ctx, e, arg);
}

static void on_string(void *ctx, uint64_t p, const char *s, size_t n, bool first, bool last)
{
    live_msg_t *m = ctx;
    if (p == P_AUDIO) { audio_chunk(m, s, n, first, last); return; }
    if (p != JP2(sessionResumptionUpdate, newHandle) && p != JP2(error, message)) return;
    if (first) m->ntext = 0;
    bool fits = m->ntext + n < sizeof m->text;
    if (!fits && p == JP2(error, message)) { n = sizeof m->text - 1 - m->ntext; fits = true; }
    if (fits) { memcpy(m->text + m->ntext, s, n); m->ntext += n; }
    else m->ntext = sizeof m->text; // a cut-off handle is useless: drop it
    if (!last) return;
    if (m->ntext >= sizeof m->text) return;
    m->text[m->ntext] = 0;
    if (p == JP2(error, message)) emit(m, LIVE_ERROR, m->text);
    else strcpy(m->handle, m->text);
}

static void on_bool(void *ctx, uint64_t p, bool v)
{
    live_msg_t *m = ctx;
    if (!v) return;
    if (p == JP2(serverContent, turnComplete) || p == JP2(serverContent, generationComplete)) emit(m, LIVE_TURN_DONE, NULL);
    else if (p == JP2(serverContent, interrupted)) emit(m, LIVE_INTERRUPTED, NULL);
    else if (p == JP2(sessionResumptionUpdate, resumable)) m->resumable = true;
}

static void on_object(void *ctx, uint64_t p)
{
    live_msg_t *m = ctx;
    if (p == JP1(setupComplete)) emit(m, LIVE_READY, NULL);
    else if (p == JP1(goAway)) emit(m, LIVE_GO_AWAY, NULL);
}

void live_msg_init(live_msg_t *m, const live_handlers_t *h)
{
    memset(m, 0, sizeof *m);
    m->h = *h;
    json_handlers_t jh = { on_object, on_string, on_bool, m };
    json_stream_init(&m->js, &jh);
}

void live_msg_begin(live_msg_t *m)
{
    json_stream_reset(&m->js);
    m->resumable = false;
    m->handle[0] = 0;
    m->npcm = 0;
}

bool live_msg_feed(live_msg_t *m, const char *d, size_t n) { return json_stream_feed(&m->js, d, n); }

void live_msg_end(live_msg_t *m)
{
    flush_pcm(m);
    if (m->resumable && m->handle[0]) emit(m, LIVE_RESUME, m->handle);
}

size_t json_escape(char *out, size_t cap, const char *in)
{
    size_t n = 0;
    for (; *in; in++) {
        unsigned char c = *in;
        char tmp[8];
        int k = c == '"' || c == '\\' ? sprintf(tmp, "\\%c", c) : c < 32 ? sprintf(tmp, "\\u%04x", c) : (tmp[0] = c, 1);
        if (n + k >= cap) break;
        memcpy(out + n, tmp, k);
        n += k;
    }
    if (cap) out[n] = 0;
    return n;
}

typedef struct { char *p; size_t cap, n; bool bad; } sb_t;
static void sb(sb_t *b, const char *s)
{
    size_t k = strlen(s);
    if (b->n + k >= b->cap) { b->bad = true; return; }
    memcpy(b->p + b->n, s, k + 1);
    b->n += k;
}
static void sb_esc(sb_t *b, const char *s)
{
    // the longest escape is 6 characters, so this catches any truncation
    if (b->bad || b->n + strlen(s) * 6 + 1 > b->cap) {
        size_t need = 0;
        for (const char *q = s; *q; q++) need += *q == '"' || *q == '\\' ? 2 : (unsigned char)*q < 32 ? 6 : 1;
        if (b->bad || b->n + need + 1 > b->cap) { b->bad = true; return; }
    }
    b->n += json_escape(b->p + b->n, b->cap - b->n, s);
}

size_t live_build_setup(char *out, size_t cap, const live_setup_t *s)
{
    sb_t b = { out, cap, 0, false };
    sb(&b, "{\"setup\":{\"model\":\"models/");
    sb_esc(&b, s->model);
    sb(&b, "\",\"generationConfig\":{\"responseModalities\":[\"AUDIO\"]");
    bool voice = s->voice && *s->voice, lang = s->language && *s->language;
    if (voice || lang) sb(&b, ",\"speechConfig\":{");
    if (voice) {
        sb(&b, "\"voiceConfig\":{\"prebuiltVoiceConfig\":{\"voiceName\":\"");
        sb_esc(&b, s->voice);
        sb(&b, "\"}}");
    }
    if (lang) {
        sb(&b, voice ? ",\"languageCode\":\"" : "\"languageCode\":\"");
        sb_esc(&b, s->language);
        sb(&b, "\"");
    }
    if (voice || lang) sb(&b, "}");
    sb(&b, "},\"systemInstruction\":{\"parts\":[{\"text\":\"");
    sb_esc(&b, s->system_text);
    sb(&b, "\"}]},\"realtimeInputConfig\":{\"automaticActivityDetection\":{\"disabled\":true}},"
           "\"contextWindowCompression\":{\"slidingWindow\":{}},\"sessionResumption\":{");
    if (s->resume_handle && *s->resume_handle) {
        sb(&b, "\"handle\":\"");
        sb_esc(&b, s->resume_handle);
        sb(&b, "\"");
    }
    sb(&b, "}}}");
    return b.bad ? 0 : b.n;
}

size_t live_build_audio(char *out, size_t cap, const int16_t *pcm, size_t samples)
{
    static const char T[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    if (LIVE_AUDIO_MSG_SIZE(samples) > cap) return 0;
    size_t n = sprintf(out, "{\"realtimeInput\":{\"audio\":{\"data\":\"");
    const uint8_t *b = (const uint8_t *)pcm; // both the ESP32 and the API use little-endian
    size_t len = samples * 2;
    for (size_t i = 0; i < len; i += 3) {
        uint32_t v = b[i] << 16 | (i + 1 < len ? b[i + 1] << 8 : 0) | (i + 2 < len ? b[i + 2] : 0);
        out[n++] = T[v >> 18];
        out[n++] = T[v >> 12 & 63];
        out[n++] = i + 1 < len ? T[v >> 6 & 63] : '=';
        out[n++] = i + 2 < len ? T[v & 63] : '=';
    }
    return n + sprintf(out + n, "\",\"mimeType\":\"audio/pcm;rate=16000\"}}}");
}

size_t live_build_text(char *out, size_t cap, const char *text)
{
    sb_t b = { out, cap, 0, false };
    sb(&b, "{\"realtimeInput\":{\"text\":\"");
    sb_esc(&b, text);
    sb(&b, "\"}}");
    return b.bad ? 0 : b.n;
}
