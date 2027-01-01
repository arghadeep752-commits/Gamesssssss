#include "portal.h"
#include "esp_app_desc.h"
#include "esp_http_server.h"
#include "esp_log.h"
#include "esp_mac.h"
#include "esp_ota_ops.h"
#include "esp_timer.h"
#include "form.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "hal.h"
#include "live_msg.h"
#include "lwip/sockets.h"
#include "settings.h"
#include <ctype.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static const char *TAG = "portal";
#define HOME "http://192.168.4.1/"
#define APP_OFFSET 0x10000 // where the app sits inside the full firmware file

extern const char page_start[] asm("_binary_page_html_start");
extern const char page_end[] asm("_binary_page_html_end");

static net_info_t nets[15];
static int n_nets;
static char ssid[16];
static volatile enum { P_OPEN, P_SAVED, P_UPDATING } state;
static volatile int64_t last_visit;

static void restart_soon(void *arg) { vTaskDelay(pdMS_TO_TICKS(1500)); esp_restart(); }

static void text_field(httpd_req_t *r, const char *name, const char *value)
{
    char esc[200], out[240];
    json_escape(esc, sizeof esc, value);
    snprintf(out, sizeof out, "\"%s\":\"%s\",", name, esc);
    httpd_resp_sendstr_chunk(r, out);
}

static esp_err_t get_page(httpd_req_t *r)
{
    last_visit = esp_timer_get_time();
    httpd_resp_set_type(r, "text/html; charset=utf-8");
    httpd_resp_set_hdr(r, "Cache-Control", "no-store");
    return httpd_resp_send(r, page_start, page_end - page_start - 1);
}

static esp_err_t get_state(httpd_req_t *r)
{
    last_visit = esp_timer_get_time();
    if (strstr(r->uri, "scan")) n_nets = hal_scan(nets, 15);
    httpd_resp_set_type(r, "application/json");
    httpd_resp_set_hdr(r, "Cache-Control", "no-store");
    httpd_resp_sendstr_chunk(r, "{");
    text_field(r, "ssid", settings.ssid);
    text_field(r, "name", settings.name);
    text_field(r, "voice", settings.voice);
    text_field(r, "lang", settings.lang);
    text_field(r, "model", settings.model);
    text_field(r, "note", settings.note);
    text_field(r, "version", esp_app_get_description()->version);
    char b[160], e[100];
    snprintf(b, sizeof b, "\"volume\":%d,\"hasKey\":%s,\"nets\":[", settings.volume, settings.key[0] ? "true" : "false");
    httpd_resp_sendstr_chunk(r, b);
    for (int i = 0; i < n_nets; i++) {
        json_escape(e, sizeof e, nets[i].ssid);
        snprintf(b, sizeof b, "%s{\"s\":\"%s\",\"r\":%d,\"o\":%s}", i ? "," : "", e, nets[i].rssi, nets[i].open ? "true" : "false");
        httpd_resp_sendstr_chunk(r, b);
    }
    httpd_resp_sendstr_chunk(r, "]}");
    return httpd_resp_sendstr_chunk(r, NULL);
}

static esp_err_t refuse(httpd_req_t *r, const char *why)
{
    httpd_resp_set_status(r, "400 Bad Request");
    httpd_resp_set_type(r, "text/plain; charset=utf-8");
    return httpd_resp_sendstr(r, why);
}

static void trim(char *s)
{
    char *b = s, *e;
    while (isspace((unsigned char)*b)) b++;
    memmove(s, b, strlen(b) + 1);
    for (e = s + strlen(s); e > s && isspace((unsigned char)e[-1]);) *--e = 0;
}

static esp_err_t post_save(httpd_req_t *r)
{
    last_visit = esp_timer_get_time();
    if (r->content_len <= 0 || r->content_len > 2000) return refuse(r, "Form sahi nahi hai");
    char *b = malloc(r->content_len + 1);
    settings_t *n = malloc(sizeof *n);
    esp_err_t ret = ESP_FAIL;
    if (!b || !n) goto done;
    for (size_t got = 0; got < r->content_len;) {
        int k = httpd_req_recv(r, b + got, r->content_len - got);
        if (k == HTTPD_SOCK_ERR_TIMEOUT) continue;
        if (k <= 0) goto done;
        got += k;
    }
    b[r->content_len] = 0;
    *n = settings;
    char pass[65] = "", key[129] = "", num[12];
    form_get(b, "ssid", n->ssid, sizeof n->ssid);
    form_get(b, "pass", pass, sizeof pass);
    form_get(b, "key", key, sizeof key);
    form_get(b, "name", n->name, sizeof n->name);
    form_get(b, "voice", n->voice, sizeof n->voice);
    form_get(b, "lang", n->lang, sizeof n->lang);
    form_get(b, "model", n->model, sizeof n->model);
    if (form_get(b, "volume", num, sizeof num)) n->volume = atoi(num);
    if (form_get(b, "tz", num, sizeof num)) n->tz = atoi(num);
    trim(key);
    trim(n->name);
    trim(n->model);
    if (key[0]) strcpy(n->key, key);
    // An empty password box means "no change" if the network is the same one.
    if (pass[0] || strcmp(n->ssid, settings.ssid)) strcpy(n->pass, pass);
    if (!n->name[0]) strcpy(n->name, "Chhotu");
    if (n->volume < 0 || n->volume > 100) n->volume = 70;
    if (n->tz < -840 || n->tz > 840) n->tz = 330;
    if (!n->ssid[0]) { ret = refuse(r, "WiFi chuno"); goto done; }
    if (n->pass[0] && strlen(n->pass) < 8) { ret = refuse(r, "WiFi password kam se kam 8 akshar ka hota hai"); goto done; }
    if (!n->key[0]) { ret = refuse(r, "API key daalo"); goto done; }
    if (strcmp(n->ssid, settings.ssid) || strcmp(n->pass, settings.pass)) n->wifi_ok = false;
    n->note[0] = 0;
    n->setup = false;
    settings = *n;
    settings_save();
    state = P_SAVED;
    ret = httpd_resp_sendstr(r, "ok");
    xTaskCreate(restart_soon, "restart", 2048, NULL, 5, NULL);
done:
    free(b);
    free(n);
    return ret;
}

// Accepts both the full firmware file and the smaller app-only file.
static esp_err_t post_update(httpd_req_t *r)
{
    static char b[2048];
    const esp_partition_t *to = esp_ota_get_next_update_partition(NULL);
    esp_ota_handle_t h = 0;
    size_t got = 0, skip = 0, written = 0;
    esp_err_t e = ESP_OK;
    state = P_UPDATING;
    while (got < r->content_len && !e) {
        size_t want = r->content_len - got < sizeof b ? r->content_len - got : sizeof b;
        int k = httpd_req_recv(r, b, want);
        if (k == HTTPD_SOCK_ERR_TIMEOUT) continue;
        if (k <= 0) { e = ESP_FAIL; break; }
        if (!got) {
            if ((uint8_t)b[0] == 0xFF) skip = APP_OFFSET;
            else if ((uint8_t)b[0] != 0xE9) { e = ESP_ERR_INVALID_ARG; break; }
            if (!(e = to ? ESP_OK : ESP_FAIL)) e = esp_ota_begin(to, OTA_WITH_SEQUENTIAL_WRITES, &h);
        }
        size_t drop = got < skip ? (skip - got < (size_t)k ? skip - got : (size_t)k) : 0;
        got += k;
        if (!e && (size_t)k > drop) { e = esp_ota_write(h, b + drop, k - drop); written += k - drop; }
        last_visit = esp_timer_get_time();
    }
    if (h) { if (e) esp_ota_abort(h); else e = esp_ota_end(h); }
    if (!e) e = esp_ota_set_boot_partition(to);
    ESP_LOGI(TAG, "update: %u bytes, %s", (unsigned)written, esp_err_to_name(e));
    if (e) { state = P_OPEN; return refuse(r, "Yeh file robot ki nahi hai, ya upload adhoora reh gaya"); }
    state = P_SAVED;
    httpd_resp_sendstr(r, "ok");
    xTaskCreate(restart_soon, "restart", 2048, NULL, 5, NULL);
    return ESP_OK;
}

// Phones test a new WiFi by opening some page. Sending them here makes the
// setup page pop up by itself.
static esp_err_t get_other(httpd_req_t *r)
{
    httpd_resp_set_status(r, "302 Found");
    httpd_resp_set_hdr(r, "Location", HOME);
    return httpd_resp_sendstr(r, "Setup: " HOME);
}

// Answers every name lookup with the robot's own address.
static void dns_task(void *arg)
{
    static uint8_t q[512];
    int s = socket(AF_INET, SOCK_DGRAM, 0);
    struct sockaddr_in a = { .sin_family = AF_INET, .sin_port = htons(53), .sin_addr.s_addr = INADDR_ANY };
    if (s < 0 || bind(s, (void *)&a, sizeof a)) { ESP_LOGE(TAG, "no DNS"); vTaskDelete(NULL); }
    for (;;) {
        struct sockaddr_in from;
        socklen_t fl = sizeof from;
        int n = recvfrom(s, q, sizeof q - 16, 0, (void *)&from, &fl);
        if (n < 17 || q[2] & 0x80 || q[4] || q[5] != 1) continue;
        int i = 12;
        while (i < n && q[i]) i += q[i] + 1;
        if (i + 5 > n) continue;
        bool v4 = q[i + 1] == 0 && q[i + 2] == 1;
        n = i + 5;
        q[2] = 0x84; q[3] = 0;
        memset(q + 6, 0, 6);
        if (v4) {
            static const uint8_t ans[] = { 0xC0, 12, 0, 1, 0, 1, 0, 0, 0, 30, 0, 4, 192, 168, 4, 1 };
            q[7] = 1;
            memcpy(q + n, ans, sizeof ans);
            n += sizeof ans;
        }
        sendto(s, q, n, 0, (void *)&from, fl);
    }
}

const char *portal_text(void)
{
    static char t[96];
    if (state == P_SAVED) return "#Ho gaya!\n\nRobot chalu ho raha\nhai...";
    if (state == P_UPDATING) return "#Update\n\nBand mat karna...";
    if (hal_ap_clients()) return "Jud gaya! Browser me\nyeh kholo:\n\n192.168.4.1";
    snprintf(t, sizeof t, "Phone WiFi me chuno:\n#%s\nPassword:\n#%s", ssid, settings.ap_pass);
    return t;
}

void portal_start(void)
{
    uint8_t mac[6];
    esp_read_mac(mac, ESP_MAC_WIFI_SOFTAP);
    snprintf(ssid, sizeof ssid, "Robot-%02X%02X", mac[4], mac[5]);
    if (settings.setup) { settings.setup = false; settings_save(); } // next start is a normal one
    n_nets = hal_scan(nets, 15);
    hal_ap_start(ssid, settings.ap_pass);
    xTaskCreate(dns_task, "dns", 3072, NULL, 5, NULL);

    httpd_config_t c = HTTPD_DEFAULT_CONFIG();
    c.uri_match_fn = httpd_uri_match_wildcard;
    c.stack_size = 6144;
    c.lru_purge_enable = true;
    c.recv_wait_timeout = 10;
    httpd_handle_t s;
    ESP_ERROR_CHECK(httpd_start(&s, &c));
    const httpd_uri_t u[] = {
        { "/", HTTP_GET, get_page, NULL }, { "/state", HTTP_GET, get_state, NULL }, { "/scan", HTTP_GET, get_state, NULL },
        { "/save", HTTP_POST, post_save, NULL }, { "/update", HTTP_POST, post_update, NULL }, { "/*", HTTP_GET, get_other, NULL },
    };
    for (size_t i = 0; i < sizeof u / sizeof *u; i++) ESP_ERROR_CHECK(httpd_register_uri_handler(s, &u[i]));
    ESP_LOGI(TAG, "setup page ready");

    // Opened by accident on a robot that is already set up? Go back to work after a while.
    last_visit = esp_timer_get_time();
    while (!(settings.wifi_ok && settings.key[0] && state == P_OPEN && !hal_ap_clients() &&
             esp_timer_get_time() - last_visit > 5 * 60 * 1000000LL)) vTaskDelay(pdMS_TO_TICKS(1000));
    esp_restart();
}
