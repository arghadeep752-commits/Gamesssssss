// Small WebSocket client. Payloads are streamed, so a message of any size works.
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define WS_HEADROOM 8   // bytes the caller must leave free in front of a payload
enum { WS_TEXT = 1, WS_BINARY = 2, WS_CLOSE = 8, WS_PING = 9, WS_PONG = 10 };

typedef struct {
    // > 0: bytes moved, 0: nothing available right now, < 0: connection lost
    int (*read)(void *io, void *buf, size_t len);
    // writes everything or returns false
    bool (*write)(void *io, const void *buf, size_t len);
    uint32_t (*random)(void);
    void *io;
    void (*on_begin)(void *ctx);                               // new message
    void (*on_data)(void *ctx, const char *data, size_t len);
    void (*on_end)(void *ctx);                                 // message complete
    void *ctx;
} ws_config_t;

typedef struct {
    ws_config_t c;
    uint8_t hdr[10], nhdr, need;
    uint8_t opcode;
    bool fin, in_message, closed;
    uint64_t left;
    uint8_t ctl[126];
    uint8_t nctl;
    uint16_t close_code;
    char close_reason[124];
} ws_client_t;

void ws_init(ws_client_t *w, const ws_config_t *c);
// Sends the HTTP upgrade request. scratch also receives the reply.
bool ws_handshake(ws_client_t *w, const char *host, const char *path, const char *headers,
                  char *scratch, size_t cap, bool (*wait)(void *io), int *http_status);
// payload[-WS_HEADROOM .. len) must be writable; the payload is scrambled in place.
bool ws_send(ws_client_t *w, uint8_t opcode, void *payload, size_t len);
// Reads and dispatches what is available. 1: got data, 0: nothing, -1: closed or broken.
int ws_poll(ws_client_t *w, uint8_t *scratch, size_t cap);
