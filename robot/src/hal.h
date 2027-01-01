// Everything that touches the outside world. hal_esp32.c drives the real parts;
// hal_sim.c stands in for them when the firmware runs in the QEMU emulator.
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

typedef enum { NET_CONNECTING, NET_UP, NET_BAD_PASSWORD, NET_NOT_FOUND } net_state_t;
typedef struct { char ssid[33]; int8_t rssi; bool open; } net_info_t;
typedef struct { const char *host, *name; int port; const char *ca; } ai_server_t; // ca NULL: public certificates

void hal_early_init(void);          // screen and button
void hal_audio_init(void);          // microphone and amplifier
void hal_screen(const uint8_t *fb); // 1024 bytes
bool hal_button(void);
void hal_mic_read(int32_t *stereo, size_t frames);     // 16 kHz, blocks until it has them
void hal_speaker_write(const int16_t *pcm, size_t n);  // 24 kHz mono, blocks at playing speed
void hal_net_start(void);
net_state_t hal_net_state(void);
void hal_net_fast(bool on);         // true while talking: no WiFi power saving
int hal_scan(net_info_t *out, int max);
void hal_ap_start(const char *ssid, const char *pass);
int hal_ap_clients(void);
const ai_server_t *hal_ai_server(void);
