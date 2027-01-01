// Thin C layer that lets test_core.py drive the robot's portable code.
#include "audio_util.h"
#include "face.h"
#include "form.h"
#include "live_msg.h"
#include "vad.h"
#include "ws_client.h"
#include <arpa/inet.h>
#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>

// --- messages ---
static int16_t *pcm_out;
static int pcm_n;
static char log_[65536];
static void on_audio(void *c, const int16_t *p, size_t n) { (void)c; memcpy(pcm_out + pcm_n, p, n * 2); pcm_n += n; }
static void on_event(void *c, live_event_t e, const char *a)
{
    (void)c;
    static const char *N[] = { "READY", "TURN_DONE", "INTERRUPTED", "GO_AWAY", "RESUME", "ERROR" };
    size_t l = strlen(log_);
    snprintf(log_ + l, sizeof log_ - l, "%s%s%s@%d\n", N[e], a ? ":" : "", a ? a : "", pcm_n);
}
int t_msg(const char *d, int n, int step, int16_t *pcm, char *log)
{
    live_msg_t m;
    live_handlers_t h = { on_audio, on_event, NULL };
    pcm_out = pcm; pcm_n = 0; log_[0] = 0;
    live_msg_init(&m, &h);
    live_msg_begin(&m);
    bool ok = true;
    for (int i = 0; i < n; i += step) ok = live_msg_feed(&m, d + i, n - i < step ? n - i : step);
    live_msg_end(&m);
    strcpy(log, log_);
    return ok ? pcm_n : -1;
}
int t_setup(char *o, int cap, const char *m, const char *v, const char *l, const char *s, const char *h)
{
    live_setup_t a = { m, v, l, s, h };
    return live_build_setup(o, cap, &a);
}
int t_audio(char *o, int cap, const int16_t *p, int n) { return live_build_audio(o, cap, p, n); }
int t_text(char *o, int cap, const char *t) { return live_build_text(o, cap, t); }

// --- websocket over a real socket ---
static int s_read(void *io, void *b, size_t n)
{
    struct pollfd p = { *(int *)io, POLLIN, 0 };
    if (poll(&p, 1, 0) == 0) return 0;
    ssize_t r = recv(*(int *)io, b, n, 0);
    return r <= 0 ? -1 : r;
}
static bool s_write(void *io, const void *b, size_t n) { return send(*(int *)io, b, n, MSG_NOSIGNAL) == (ssize_t)n; }
static bool s_wait(void *io) { struct pollfd p = { *(int *)io, POLLIN, 0 }; return poll(&p, 1, 3000) > 0; }
static uint32_t s_rand(void) { return (uint32_t)rand() << 16 ^ rand(); }
static char *rx; static int nrx, nmsg;
static void w_begin(void *c) { (void)c; }
static void w_data(void *c, const char *d, size_t n) { (void)c; memcpy(rx + nrx, d, n); nrx += n; }
static void w_end(void *c) { (void)c; rx[nrx++] = '\n'; nmsg++; }
// Connects, sends each message in `out` (separated by \n), then reads until the server closes.
int t_ws(int port, const char *path, const char *out, char *in, int chunk, int *status, int *code, char *reason)
{
    int fd = socket(AF_INET, SOCK_STREAM, 0);
    struct sockaddr_in a = { .sin_family = AF_INET, .sin_port = htons(port), .sin_addr.s_addr = htonl(INADDR_LOOPBACK) };
    if (connect(fd, (void *)&a, sizeof a)) return -2;
    ws_client_t w;
    ws_config_t c = { s_read, s_write, s_rand, &fd, w_begin, w_data, w_end, NULL };
    ws_init(&w, &c);
    rx = in; nrx = nmsg = 0;
    char hs[1500];
    if (!ws_handshake(&w, "localhost", path, "X-Test: 1\r\n", hs, sizeof hs, s_wait, status)) { close(fd); return -1; }
    while (*out) {
        const char *e = strchr(out, '\n');
        size_t n = e - out;
        char *b = malloc(n + WS_HEADROOM);
        memcpy(b + WS_HEADROOM, out, n);
        if (!ws_send(&w, WS_TEXT, b + WS_HEADROOM, n)) { free(b); close(fd); return -3; }
        free(b);
        out = e + 1;
    }
    uint8_t *s = malloc(chunk);
    int r;
    while ((r = ws_poll(&w, s, chunk)) >= 0) if (!r && !s_wait(&fd)) break;
    free(s);
    *code = w.close_code;
    strcpy(reason, w.close_reason);
    close(fd);
    rx[nrx] = 0;
    return nmsg;
}

// --- voice activity: writes start,end sample pairs ---
int t_vad(const int16_t *pcm, int n, int *ev, float *dbg)
{
    vad_t v;
    vad_init(&v);
    int k = 0;
    for (int i = 0; i + VAD_FRAME <= n; i += VAD_FRAME) {
        if (vad_process(&v, pcm + i) != VAD_NONE) ev[k++] = i + VAD_FRAME;
        if (dbg) { *dbg++ = v.level; *dbg++ = v.floor; *dbg++ = v.voicing; }
    }
    return k;
}
int t_mic(const int32_t *in, int16_t *out, int n, int *alive)
{
    mic_filter_t f = { 0 };
    for (int i = 0; i + 320 <= n; i += 320) mic_filter(&f, in + 2 * i, out + i, 320);
    *alive = mic_filter_alive(&f);
    return f.ch;
}
int t_ulaw(int s) { return ulaw_decode(ulaw_encode(s)); }
int t_store(void)
{
    static uint32_t mem[250];
    audio_store_t s = { mem, 1000, 0xFFFFFF00u, 0xFFFFFF00u }; // positions wrap during the test
    int16_t in[100], out[100];
    uint32_t pos = s.w;
    for (int round = 0; round < 50; round++) {
        for (int i = 0; i < 100; i++) in[i] = (round * 100 + i) * 4;
        store_put(&s, in, 100);
        if (store_get(&s, &pos, s.w, out, 100) != 100) return 1;
        for (int i = 0; i < 100; i++) if (abs(out[i] - in[i]) > in[i] / 20 + 8) return 2;
    }
    if (store_get(&s, &pos, s.w, out, 100) != 0) return 3;
    for (int i = 0; i < 15; i++) store_put(&s, in, 100); // overrun: the oldest 500 are gone
    int got = 0, r;
    while ((r = store_get(&s, &pos, s.w - 50, out, 64))) got += r;
    return got == 950 ? 0 : 4;
}

// --- face ---
static face_t face;
void t_face(int mode, int ms, float level, const char *text, uint8_t *fb, int init)
{
    if (init) face_init(&face, 12345);
    face_draw(&face, mode, ms, level, text);
    memcpy(fb, face.fb, sizeof face.fb);
}
int t_form(const char *b, const char *n, char *o, int cap) { return form_get(b, n, o, cap); }
int t_html(const char *b, char *o, int cap) { return html_escape(o, cap, b); }
