#include "ws_client.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

void ws_init(ws_client_t *w, const ws_config_t *c)
{
    memset(w, 0, sizeof *w);
    w->c = *c;
    w->need = 2;
}

static void feed(ws_client_t *w, const uint8_t *d, size_t n);

bool ws_handshake(ws_client_t *w, const char *host, const char *path, const char *headers,
                  char *buf, size_t cap, bool (*wait)(void *io), int *status)
{
    static const char T[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    char key[25];
    for (int i = 0; i < 21; i++) key[i] = T[w->c.random() & 63];
    key[21] = "AQgw"[w->c.random() & 3]; // 16 random bytes end on one of these
    strcpy(key + 22, "==");
    *status = 0;
    int n = snprintf(buf, cap, "GET %s HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n"
                     "Sec-WebSocket-Key: %s\r\nSec-WebSocket-Version: 13\r\n%s\r\n", path, host, key, headers);
    if (n <= 0 || (size_t)n >= cap || !w->c.write(w->c.io, buf, n)) return false;
    size_t have = 0;
    for (;;) {
        int r = w->c.read(w->c.io, buf + have, cap - 1 - have);
        if (r < 0) return false;
        if (r == 0) { if (!wait(w->c.io)) return false; continue; }
        have += r;
        buf[have] = 0;
        char *end = strstr(buf, "\r\n\r\n");
        if (have > 12 && !memcmp(buf, "HTTP/1.", 7)) *status = atoi(buf + 9);
        if (end) {
            if (*status != 101) return false;
            size_t used = end + 4 - buf;
            if (have > used) feed(w, (uint8_t *)buf + used, have - used);
            return true;
        }
        if (have >= cap - 1) return false;
    }
}

bool ws_send(ws_client_t *w, uint8_t opcode, void *payload, size_t len)
{
    if (len > 0xFFFF || w->closed) return false;
    uint8_t *p = payload, *h = p - (len < 126 ? 6 : 8);
    uint32_t r = w->c.random();
    uint8_t *mask = p - 4;
    h[0] = 0x80 | opcode;
    if (len < 126) h[1] = 0x80 | len;
    else { h[1] = 0x80 | 126; h[2] = len >> 8; h[3] = len & 0xFF; }
    memcpy(mask, &r, 4);
    for (size_t i = 0; i < len; i++) p[i] ^= mask[i & 3];
    return w->c.write(w->c.io, h, p + len - h);
}

static void control_done(ws_client_t *w)
{
    uint8_t out[WS_HEADROOM + 125];
    if (w->opcode == WS_PING) {
        memcpy(out + WS_HEADROOM, w->ctl, w->nctl);
        ws_send(w, WS_PONG, out + WS_HEADROOM, w->nctl);
    } else if (w->opcode == WS_CLOSE) {
        w->close_code = w->nctl >= 2 ? w->ctl[0] << 8 | w->ctl[1] : 1005;
        size_t n = w->nctl > 2 ? w->nctl - 2 : 0;
        memcpy(w->close_reason, w->ctl + 2, n);
        w->close_reason[n] = 0;
        memcpy(out + WS_HEADROOM, w->ctl, w->nctl >= 2 ? 2 : 0);
        ws_send(w, WS_CLOSE, out + WS_HEADROOM, w->nctl >= 2 ? 2 : 0);
        w->closed = true;
    }
}

static void frame_end(ws_client_t *w)
{
    if (w->opcode & 8) control_done(w);
    else if (w->fin && w->in_message) { w->in_message = false; w->c.on_end(w->c.ctx); }
    w->nhdr = 0;
    w->need = 2;
}

static void feed(ws_client_t *w, const uint8_t *d, size_t n)
{
    while (n && !w->closed) {
        if (w->nhdr < w->need) {
            w->hdr[w->nhdr++] = *d++;
            n--;
            if (w->nhdr == 2) {
                uint8_t l = w->hdr[1];
                // servers never mask; reserved bits mean an extension we did not ask for
                if (l & 0x80 || w->hdr[0] & 0x70) { w->closed = true; w->close_code = 1002; return; }
                w->need = l == 126 ? 4 : l == 127 ? 10 : 2;
            }
            if (w->nhdr < w->need) continue;
            w->fin = w->hdr[0] & 0x80;
            w->opcode = w->hdr[0] & 15;
            w->left = w->need == 2 ? w->hdr[1] : 0;
            for (int i = 2; i < w->need; i++) w->left = w->left << 8 | w->hdr[i];
            w->nctl = 0;
            if (w->opcode & 8) {
                if (w->left > 125) { w->closed = true; w->close_code = 1002; return; }
            } else if (w->opcode) {
                w->in_message = true;
                w->c.on_begin(w->c.ctx);
            }
            if (!w->left) frame_end(w);
            continue;
        }
        size_t k = n < w->left ? n : (size_t)w->left;
        if (w->opcode & 8) { memcpy(w->ctl + w->nctl, d, k); w->nctl += k; }
        else if (w->in_message) w->c.on_data(w->c.ctx, (const char *)d, k);
        d += k;
        n -= k;
        w->left -= k;
        if (!w->left) frame_end(w);
    }
}

int ws_poll(ws_client_t *w, uint8_t *buf, size_t cap)
{
    if (w->closed) return -1;
    int r = w->c.read(w->c.io, buf, cap);
    if (r <= 0) return r < 0 ? -1 : 0;
    feed(w, buf, r);
    return w->closed ? -1 : 1;
}
