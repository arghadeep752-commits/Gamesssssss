#include "sdkconfig.h"
#ifdef CONFIG_ROBOT_SIM
// Stand-ins for the real parts, used only by test/sim.py with QEMU.
#include "esp_eth.h"
#include "esp_event.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "esp_system.h"
#include "freertos/FreeRTOS.h"
#include "freertos/event_groups.h"
#include "freertos/semphr.h"
#include "freertos/stream_buffer.h"
#include "freertos/task.h"
#include "hal.h"
#include "lwip/sockets.h"
#include "settings.h"
#include "soc/timer_group_reg.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/time.h>

static int link_fd = -1;
static StreamBufferHandle_t mic;
static SemaphoreHandle_t tx, ready;
static volatile bool button, offline;
static char host[16];
static ai_server_t server = { host, "generativelanguage.googleapis.com", 0, NULL };

static bool rd(void *b, size_t n)
{
    for (char *p = b; n;) {
        int r = recv(link_fd, p, n, 0);
        if (r <= 0) return false;
        p += r;
        n -= r;
    }
    return true;
}

static void send_frame(char type, const void *d, uint16_t n)
{
    uint8_t h[3] = { type, n & 255, n >> 8 };
    xSemaphoreTake(tx, portMAX_DELAY);
    send(link_fd, h, 3, MSG_MORE);
    send(link_fd, d, n, 0);
    xSemaphoreGive(tx);
}

static void link_task(void *arg)
{
    static uint8_t b[8192];
    uint8_t h[3];
    while (rd(h, 3)) {
        uint16_t n = h[1] | h[2] << 8;
        if (n >= sizeof b || !rd(b, n)) break;
        b[n] = 0;
        if (h[0] == 'M') xStreamBufferSend(mic, b, n, 0);
        else if (h[0] == 'B') button = b[0];
        else if (h[0] == 'T') settimeofday(&(struct timeval) { .tv_sec = atoll((char *)b) }, NULL);
        else if (h[0] == 'N') offline = b[0];
        else if (h[0] == 'C') { // port, key, resume of settings, certificate
            char *s = (char *)b, *f[4];
            for (int i = 0; i < 4; i++) { f[i] = s; if (i < 3) { s = strchr(s, '\n'); *s++ = 0; } }
            server.port = atoi(f[0]);
            if (*f[1]) { strlcpy(settings.key, f[1], sizeof settings.key); strcpy(settings.ssid, "sim"); }
            if (*f[2]) strlcpy(settings.model, f[2], sizeof settings.model);
            if (*f[3]) server.ca = strdup(f[3]);
            xSemaphoreGive(ready);
        }
    }
    ESP_LOGE("sim", "link lost");
    vTaskDelete(NULL);
}

// Each emulator gets its own network 10.0.N.0 so that several can run at once;
// its test harness listens on port 9100 + N.
static int net_no;
static void got_ip(void *a, esp_event_base_t b, int32_t id, void *d)
{
    esp_ip4_addr_t *ip = &((ip_event_got_ip_t *)d)->ip_info.ip;
    net_no = esp_ip4_addr3(ip);
    snprintf(host, sizeof host, "10.0.%d.2", net_no);
    xSemaphoreGive(ready);
}

// A restart resets the network and timer hardware of the real chip, but not
// that of the emulator, where an old timer interrupt then arrives too early in
// the next start. Do by hand what the chip does.
static esp_eth_handle_t eth;
static void before_restart(void)
{
    esp_eth_stop(eth);
    REG_CLR_BIT(TIMG_INT_ENA_TIMERS_REG(0), TIMG_LACT_INT_ENA);
    REG_CLR_BIT(TIMG_LACTCONFIG_REG(0), TIMG_LACT_ALARM_EN | TIMG_LACT_LEVEL_INT_EN);
    REG_SET_BIT(TIMG_INT_CLR_TIMERS_REG(0), TIMG_LACT_INT_CLR);
}

void hal_early_init(void)
{
    tx = xSemaphoreCreateMutex();
    ready = xSemaphoreCreateCounting(4, 0);
    mic = xStreamBufferCreate(16000, 1);
    ESP_ERROR_CHECK(esp_netif_init());
    ESP_ERROR_CHECK(esp_event_loop_create_default());
    esp_netif_config_t nc = ESP_NETIF_DEFAULT_ETH();
    esp_netif_t *nif = esp_netif_new(&nc);
    eth_mac_config_t mc = ETH_MAC_DEFAULT_CONFIG();
    eth_phy_config_t pc = ETH_PHY_DEFAULT_CONFIG();
    pc.autonego_timeout_ms = 100;
    esp_eth_config_t ec = ETH_DEFAULT_CONFIG(esp_eth_mac_new_openeth(&mc), esp_eth_phy_new_dp83848(&pc));
    ESP_ERROR_CHECK(esp_eth_driver_install(&ec, &eth));
    ESP_ERROR_CHECK(esp_netif_attach(nif, esp_eth_new_netif_glue(eth)));
    ESP_ERROR_CHECK(esp_event_handler_register(IP_EVENT, IP_EVENT_ETH_GOT_IP, got_ip, NULL));
    ESP_ERROR_CHECK(esp_eth_start(eth));
    esp_register_shutdown_handler(before_restart);
    xSemaphoreTake(ready, portMAX_DELAY);
    link_fd = socket(AF_INET, SOCK_STREAM, 0);
    struct sockaddr_in a = { .sin_family = AF_INET, .sin_port = htons(9100 + net_no), .sin_addr.s_addr = inet_addr(host) };
    while (connect(link_fd, (void *)&a, sizeof a)) vTaskDelay(100);
    int on = 1;
    setsockopt(link_fd, IPPROTO_TCP, TCP_NODELAY, &on, sizeof on);
    xTaskCreatePinnedToCore(link_task, "link", 4096, NULL, 15, NULL, 0);
    xSemaphoreTake(ready, portMAX_DELAY);
}

void hal_audio_init(void) {}
void hal_screen(const uint8_t *fb)
{
    static uint8_t last[1024];
    if (!memcmp(last, fb, 1024)) return;
    memcpy(last, fb, 1024);
    send_frame('F', fb, 1024);
}
bool hal_button(void) { return button; }

void hal_mic_read(int32_t *st, size_t n)
{
    static int16_t b[320];
    for (size_t got = 0; got < n * 2;) got += xStreamBufferReceive(mic, (uint8_t *)b + got, n * 2 - got, portMAX_DELAY);
    for (size_t i = 0; i < n; i++) { st[2 * i] = b[i] * 4096; st[2 * i + 1] = 0; }
}

void hal_speaker_write(const int16_t *pcm, size_t n)
{
    static TickType_t t;
    if (!t) t = xTaskGetTickCount();
    send_frame('S', pcm, n * 2);
    xTaskDelayUntil(&t, pdMS_TO_TICKS(n / 24));
}

void hal_net_start(void) {}
net_state_t hal_net_state(void) { return offline ? NET_CONNECTING : NET_UP; }
void hal_net_fast(bool on) {}
int hal_scan(net_info_t *o, int max)
{
    o[0] = (net_info_t) { "Ghar ka \"WiFi\" & co", -48, false };
    o[1] = (net_info_t) { "<b>Cafe</b>", -71, true };
    return 2;
}
void hal_ap_start(const char *ssid, const char *pass) { ESP_LOGI("sim", "AP %s %s", ssid, pass); }
int hal_ap_clients(void) { return 1; }
const ai_server_t *hal_ai_server(void) { return &server; }
#endif
