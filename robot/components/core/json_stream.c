#include "json_stream.h"
#include <string.h>

enum { ST_VALUE, ST_KEY_OR_END, ST_STRING, ST_COLON, ST_LITERAL, ST_AFTER, ST_DONE };

static const struct { const char *s; uint8_t id; } KEYS[] = {
#define KEY(x) { #x, K_##x }
    KEY(setupComplete), KEY(serverContent), KEY(modelTurn), KEY(parts), KEY(inlineData), KEY(data),
    KEY(mimeType), KEY(turnComplete), KEY(generationComplete), KEY(interrupted), KEY(outputTranscription),
    KEY(text), KEY(goAway), KEY(timeLeft), KEY(sessionResumptionUpdate), KEY(newHandle), KEY(resumable),
    KEY(error), KEY(message),
};

static uint8_t key_id(const char *s, size_t n)
{
    for (size_t i = 0; i < sizeof KEYS / sizeof *KEYS; i++)
        if (strlen(KEYS[i].s) == n && !memcmp(KEYS[i].s, s, n)) return KEYS[i].id;
    return K_OTHER;
}

void json_stream_reset(json_stream_t *j)
{
    json_handlers_t h = j->h;
    memset(j, 0, sizeof *j);
    j->h = h;
}

void json_stream_init(json_stream_t *j, const json_handlers_t *h)
{
    j->h = *h;
    json_stream_reset(j);
}

static void flush(json_stream_t *j, bool last)
{
    if (!j->is_key && (j->n || last)) {
        if (j->h.on_string) j->h.on_string(j->h.ctx, j->path, j->buf, j->n, j->first, last);
        j->first = false;
        j->n = 0;
    }
}

static void put(json_stream_t *j, char c)
{
    if (j->n == sizeof j->buf) {
        if (j->is_key) return; // no key we care about is this long
        flush(j, false);
    }
    j->buf[j->n++] = c;
}

static void put_utf8(json_stream_t *j, uint32_t c)
{
    if (c < 0x80) put(j, c);
    else if (c < 0x800) { put(j, 0xC0 | c >> 6); put(j, 0x80 | (c & 63)); }
    else if (c < 0x10000) { put(j, 0xE0 | c >> 12); put(j, 0x80 | (c >> 6 & 63)); put(j, 0x80 | (c & 63)); }
    else { put(j, 0xF0 | c >> 18); put(j, 0x80 | (c >> 12 & 63)); put(j, 0x80 | (c >> 6 & 63)); put(j, 0x80 | (c & 63)); }
}

static void after_value(json_stream_t *j) { j->state = j->depth ? ST_AFTER : ST_DONE; }

static void literal_end(json_stream_t *j)
{
    bool t = j->n == 4 && !memcmp(j->buf, "true", 4), f = j->n == 5 && !memcmp(j->buf, "false", 5);
    if ((t || f) && j->h.on_bool) j->h.on_bool(j->h.ctx, j->path, t);
    j->n = 0;
    after_value(j);
}

static bool open_container(json_stream_t *j, bool array)
{
    if (j->depth == JS_MAX_DEPTH) return false;
    if (!array && j->h.on_object) j->h.on_object(j->h.ctx, j->path);
    j->in_array[j->depth] = array;
    j->base[j->depth++] = j->path;
    j->state = array ? ST_VALUE : ST_KEY_OR_END;
    return true;
}

static bool close_container(json_stream_t *j, bool array)
{
    if (!j->depth || j->in_array[j->depth - 1] != array) return false;
    j->path = j->base[--j->depth];
    after_value(j);
    return true;
}

static bool step(json_stream_t *j, char c)
{
    if (j->state == ST_STRING) {
        if (j->hexleft) {
            int v = c >= '0' && c <= '9' ? c - '0' : (c | 32) >= 'a' && (c | 32) <= 'f' ? (c | 32) - 'a' + 10 : -1;
            if (v < 0) return false;
            j->hex = j->hex << 4 | v;
            if (--j->hexleft) return true;
            if (j->hex >= 0xD800 && j->hex < 0xDC00) j->surrogate = j->hex;
            else if (j->hex >= 0xDC00 && j->hex < 0xE000) {
                put_utf8(j, j->surrogate ? 0x10000 + ((uint32_t)(j->surrogate - 0xD800) << 10) + (j->hex - 0xDC00) : '?');
                j->surrogate = 0;
            } else put_utf8(j, j->hex);
            return true;
        }
        if (j->esc) {
            j->esc = 0;
            switch (c) {
            case 'n': put(j, '\n'); break;
            case 't': put(j, '\t'); break;
            case 'r': put(j, '\r'); break;
            case 'b': case 'f': put(j, ' '); break;
            case 'u': j->hexleft = 4; j->hex = 0; break;
            case '"': case '\\': case '/': put(j, c); break;
            default: return false;
            }
            return true;
        }
        if (c == '\\') { j->esc = 1; return true; }
        if (c != '"') { put(j, c); return true; }
        if (j->is_key) {
            j->path = j->base[j->depth - 1] << 6 | key_id(j->buf, j->n);
            j->n = 0;
            j->state = ST_COLON;
        } else {
            flush(j, true);
            after_value(j);
        }
        return true;
    }
    bool space = c == ' ' || c == '\n' || c == '\r' || c == '\t';
    if (j->state == ST_LITERAL) {
        if (!space && c != ',' && c != '}' && c != ']') { if (j->n < 32) j->buf[j->n++] = c; return true; }
        literal_end(j);
    }
    if (space) return true;
    switch (j->state) {
    case ST_VALUE:
        if (c == '{') return open_container(j, false);
        if (c == '[') return open_container(j, true);
        if (c == ']') return close_container(j, true);
        if (c == '"') { j->is_key = false; j->first = true; j->n = 0; j->state = ST_STRING; return true; }
        if (c == ',' || c == ':' || c == '}') return false;
        j->n = 0;
        j->buf[j->n++] = c;
        j->state = ST_LITERAL;
        return true;
    case ST_KEY_OR_END:
        if (c == '}') return close_container(j, false);
        if (c != '"') return false;
        j->is_key = true;
        j->n = 0;
        j->state = ST_STRING;
        return true;
    case ST_COLON:
        j->state = ST_VALUE;
        return c == ':';
    case ST_AFTER:
        if (c == '}') return close_container(j, false);
        if (c == ']') return close_container(j, true);
        if (c != ',') return false;
        j->path = j->base[j->depth - 1];
        j->state = j->in_array[j->depth - 1] ? ST_VALUE : ST_KEY_OR_END;
        return true;
    }
    return false; // text after the end of the message
}

bool json_stream_feed(json_stream_t *j, const char *d, size_t len)
{
    for (size_t i = 0; i < len && !j->failed; i++)
        if (!step(j, d[i])) j->failed = true;
    return !j->failed;
}
