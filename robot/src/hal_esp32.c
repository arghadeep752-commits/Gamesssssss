#include "sdkconfig.h"
#ifndef CONFIG_ROBOT_SIM
#include "board.h"
#include "driver/gpio.h"
#include "driver/i2c_master.h"
#include "driver/i2s_std.h"
#include "esp_log.h"
#include "esp_timer.h"
#include "esp_wifi.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "hal.h"
#include "settings.h"
#include <string.h>

static const char *TAG = "hal";

// --- screen: SSD1306 128x64 on I2C ---
static i2c_master_bus_handle_t i2c;
static i2c_master_dev_handle_t oled;
static uint8_t shown[1024];
static bool shown_valid;
static int64_t next_try;

static bool oled_start(void)
{
    static const uint8_t init[] = { 0x00, 0xAE, 0xD5, 0x80, 0xA8, 0x3F, 0xD3, 0x00, 0x40, 0x8D, 0x14, 0x20, 0x02, 0xA1, 0xC8,
                                    0xDA, 0x12, 0x81, 0xCF, 0xD9, 0xF1, 0xDB, 0x40, 0xA4, 0xA6, 0x2E, 0xAF };
    for (int addr = 0x3C; addr <= 0x3D; addr++) {
        if (i2c_master_probe(i2c, addr, 50) != ESP_OK) continue;
        i2c_device_config_t d = { .device_address = addr, .scl_speed_hz = 400000 };
        if (i2c_master_bus_add_device(i2c, &d, &oled) != ESP_OK) return false;
        if (i2c_master_transmit(oled, init, sizeof init, 100) == ESP_OK) {
            ESP_LOGI(TAG, "screen found at 0x%02x", addr);
            shown_valid = false;
            return true;
        }
        i2c_master_bus_rm_device(oled);
        oled = NULL;
    }
    return false;
}

void hal_early_init(void)
{
    gpio_config_t b = { .pin_bit_mask = 1ULL << PIN_BUTTON, .mode = GPIO_MODE_INPUT, .pull_up_en = true };
    gpio_config(&b);
    i2c_master_bus_config_t c = { .i2c_port = I2C_NUM_0, .sda_io_num = PIN_OLED_SDA, .scl_io_num = PIN_OLED_SCL,
                                  .clk_source = I2C_CLK_SRC_DEFAULT, .glitch_ignore_cnt = 7, .flags.enable_internal_pullup = true };
    ESP_ERROR_CHECK(i2c_new_master_bus(&c, &i2c));
    esp_log_level_set("i2c.master", ESP_LOG_NONE); // a missing screen would flood the log
}

void hal_screen(const uint8_t *fb)
{
    if (!oled) { // also recovers when a loose wire makes contact again
        if (esp_timer_get_time() < next_try) return;
        next_try = esp_timer_get_time() + 2000000;
        if (!oled_start()) { ESP_LOGW(TAG, "no screen on SDA=D%d SCL=D%d", PIN_OLED_SDA, PIN_OLED_SCL); return; }
    }
    for (int page = 0; page < 8; page++) {
        const uint8_t *p = fb + page * 128;
        if (shown_valid && !memcmp(shown + page * 128, p, 128)) continue;
        uint8_t pos[] = { 0x00, 0xB0 | page, 0x00, 0x10 }, row[129] = { 0x40 };
        memcpy(row + 1, p, 128);
        if (i2c_master_transmit(oled, pos, sizeof pos, 100) || i2c_master_transmit(oled, row, sizeof row, 100)) {
            i2c_master_bus_rm_device(oled);
            oled = NULL;
            return;
        }
        memcpy(shown + page * 128, p, 128);
    }
    shown_valid = true;
}

bool hal_button(void) { return !gpio_get_level(PIN_BUTTON); }

// --- sound ---
static i2s_chan_handle_t mic, amp;

void hal_audio_init(void)
{
    i2s_chan_config_t mc = { .id = I2S_NUM_0, .role = I2S_ROLE_MASTER, .dma_desc_num = 4, .dma_frame_num = 320 };
    ESP_ERROR_CHECK(i2s_new_channel(&mc, NULL, &mic));
    i2s_std_config_t ms = {
        .clk_cfg = I2S_STD_CLK_DEFAULT_CONFIG(16000),
        .slot_cfg = I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG(I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_STEREO),
        .gpio_cfg = { .mclk = I2S_GPIO_UNUSED, .bclk = PIN_MIC_SCK, .ws = PIN_MIC_WS, .dout = I2S_GPIO_UNUSED, .din = PIN_MIC_SD },
    };
    ESP_ERROR_CHECK(i2s_channel_init_std_mode(mic, &ms));
    gpio_set_pull_mode(PIN_MIC_SD, GPIO_PULLDOWN_ONLY); // the microphone lets go of the line half of the time
    ESP_ERROR_CHECK(i2s_channel_enable(mic));

    i2s_chan_config_t ac = { .id = I2S_NUM_1, .role = I2S_ROLE_MASTER, .dma_desc_num = 6, .dma_frame_num = 240, .auto_clear_after_cb = true };
    ESP_ERROR_CHECK(i2s_new_channel(&ac, &amp, NULL));
    i2s_std_config_t as = {
        .clk_cfg = I2S_STD_CLK_DEFAULT_CONFIG(24000),
        .slot_cfg = I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG(I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_STEREO),
        .gpio_cfg = { .mclk = I2S_GPIO_UNUSED, .bclk = PIN_AMP_BCLK, .ws = PIN_AMP_LRC, .dout = PIN_AMP_DIN, .din = I2S_GPIO_UNUSED },
    };
    ESP_ERROR_CHECK(i2s_channel_init_std_mode(amp, &as));
    ESP_ERROR_CHECK(i2s_channel_enable(amp));
}

void hal_mic_read(int32_t *stereo, size_t frames)
{
    size_t want = frames * 8, got = 0;
    while (got < want) {
        size_t n = 0;
        if (i2s_channel_read(mic, (uint8_t *)stereo + got, want - got, &n, 1000) != ESP_OK && !n) vTaskDelay(1);
        got += n;
    }
}

void hal_speaker_write(const int16_t *pcm, size_t n)
{
    int16_t st[2 * 240];
    while (n) {
        size_t k = n < 240 ? n : 240, done;
        for (size_t i = 0; i < k; i++) st[2 * i] = st[2 * i + 1] = pcm[i];
        i2s_channel_write(amp, st, k * 4, &done, 1000);
        pcm += k;
        n -= k;
    }
}

// --- WiFi ---
static volatile net_state_t net;
static int clients;
static bool sta;

static void on_net(void *arg, esp_event_base_t base, int32_t id, void *data)
{
    if (base == IP_EVENT && id == IP_EVENT_STA_GOT_IP) { net = NET_UP; ESP_LOGI(TAG, "WiFi connected"); return; }
    if (base != WIFI_EVENT) return;
    if (id == WIFI_EVENT_AP_STACONNECTED) clients++;
    if (id == WIFI_EVENT_AP_STADISCONNECTED && clients) clients--;
    if (!sta) return;
    if (id == WIFI_EVENT_STA_START) esp_wifi_connect();
    if (id == WIFI_EVENT_STA_DISCONNECTED) {
        int r = ((wifi_event_sta_disconnected_t *)data)->reason;
        ESP_LOGW(TAG, "WiFi lost, reason %d", r);
        net = r == WIFI_REASON_AUTH_FAIL || r == WIFI_REASON_4WAY_HANDSHAKE_TIMEOUT || r == WIFI_REASON_HANDSHAKE_TIMEOUT ? NET_BAD_PASSWORD
            : r == WIFI_REASON_NO_AP_FOUND || (r >= 210 && r <= 212) ? NET_NOT_FOUND : NET_CONNECTING;
        vTaskDelay(pdMS_TO_TICKS(500));
        esp_wifi_connect();
    }
}

static void wifi_base(void)
{
    static bool done;
    if (done) return;
    done = true;
    ESP_ERROR_CHECK(esp_netif_init());
    ESP_ERROR_CHECK(esp_event_loop_create_default());
    esp_netif_create_default_wifi_sta();
    wifi_init_config_t c = WIFI_INIT_CONFIG_DEFAULT();
    c.nvs_enable = false;
    ESP_ERROR_CHECK(esp_wifi_init(&c));
    ESP_ERROR_CHECK(esp_event_handler_register(WIFI_EVENT, ESP_EVENT_ANY_ID, on_net, NULL));
    ESP_ERROR_CHECK(esp_event_handler_register(IP_EVENT, IP_EVENT_STA_GOT_IP, on_net, NULL));
}

void hal_net_start(void)
{
    wifi_base();
    sta = true;
    wifi_config_t w = { .sta = { .scan_method = WIFI_ALL_CHANNEL_SCAN, .sort_method = WIFI_CONNECT_AP_BY_SIGNAL, .failure_retry_cnt = 2 } };
    // Old routers (WPA) and new ones (WPA3) are both welcome; an open network only if no password was given.
    w.sta.threshold.authmode = settings.pass[0] ? WIFI_AUTH_WPA_PSK : WIFI_AUTH_OPEN;
    w.sta.sae_pwe_h2e = WPA3_SAE_PWE_BOTH;
    memcpy(w.sta.ssid, settings.ssid, strnlen(settings.ssid, 32));
    memcpy(w.sta.password, settings.pass, strnlen(settings.pass, 64));
    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_STA));
    ESP_ERROR_CHECK(esp_wifi_set_config(WIFI_IF_STA, &w));
    ESP_ERROR_CHECK(esp_wifi_start());
}

net_state_t hal_net_state(void) { return net; }
void hal_net_fast(bool on) { esp_wifi_set_ps(on ? WIFI_PS_NONE : WIFI_PS_MIN_MODEM); }

int hal_scan(net_info_t *out, int max)
{
    wifi_base();
    wifi_mode_t m = WIFI_MODE_NULL;
    esp_wifi_get_mode(&m);
    if (m != WIFI_MODE_APSTA) { esp_wifi_set_mode(WIFI_MODE_STA); esp_wifi_start(); }
    uint16_t n = 0;
    int k = 0;
    if (esp_wifi_scan_start(NULL, true) != ESP_OK) return 0;
    esp_wifi_scan_get_ap_num(&n);
    wifi_ap_record_t r;
    while (n-- && esp_wifi_scan_get_ap_record(&r) == ESP_OK) {
        bool dup = !r.ssid[0];
        for (int i = 0; i < k; i++) dup |= !strcmp(out[i].ssid, (char *)r.ssid);
        if (dup || k == max) continue;
        strlcpy(out[k].ssid, (char *)r.ssid, sizeof out[k].ssid);
        out[k].rssi = r.rssi;
        out[k++].open = r.authmode == WIFI_AUTH_OPEN;
    }
    esp_wifi_clear_ap_list();
    return k;
}

void hal_ap_start(const char *ssid, const char *pass)
{
    wifi_base();
    esp_netif_create_default_wifi_ap();
    wifi_config_t w = { .ap = { .max_connection = 3, .authmode = WIFI_AUTH_WPA2_PSK, .channel = 1 } };
    strlcpy((char *)w.ap.ssid, ssid, sizeof w.ap.ssid);
    strlcpy((char *)w.ap.password, pass, sizeof w.ap.password);
    ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_APSTA)); // station side stays idle; it is used to look for networks
    ESP_ERROR_CHECK(esp_wifi_set_config(WIFI_IF_AP, &w));
    ESP_ERROR_CHECK(esp_wifi_start());
}
int hal_ap_clients(void) { return clients; }

const ai_server_t *hal_ai_server(void)
{
    static const ai_server_t s = { "generativelanguage.googleapis.com", "generativelanguage.googleapis.com", 443, NULL };
    return &s;
}
#endif
