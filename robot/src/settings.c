#include "settings.h"
#include "esp_log.h"
#include "esp_random.h"
#include "nvs_flash.h"
#include <stdio.h>
#include <string.h>

settings_t settings;
#define STRINGS(X) X(ssid) X(pass) X(key) X(name) X(voice) X(lang) X(model) X(ap_pass) X(note)
#define NUMBERS(X) X(volume) X(tz) X(wifi_ok) X(setup)

void settings_load(void)
{
    esp_err_t e = nvs_flash_init();
    if (e == ESP_ERR_NVS_NO_FREE_PAGES || e == ESP_ERR_NVS_NEW_VERSION_FOUND) {
        ESP_ERROR_CHECK(nvs_flash_erase());
        e = nvs_flash_init();
    }
    ESP_ERROR_CHECK(e);
    settings = (settings_t) { .name = "Chhotu", .voice = "Puck", .lang = "hi-IN", .volume = 70, .tz = 330 };
    nvs_handle_t h;
    if (nvs_open("robot", NVS_READONLY, &h) == ESP_OK) {
        size_t n;
        int32_t v;
#define GETS(f) n = sizeof settings.f; nvs_get_str(h, #f, settings.f, &n);
#define GETN(f) if (nvs_get_i32(h, #f, &v) == ESP_OK) settings.f = v;
        STRINGS(GETS)
        NUMBERS(GETN)
        nvs_close(h);
    }
    if (strlen(settings.ap_pass) != 8) {
        for (int i = 0; i < 8; i++) settings.ap_pass[i] = '2' + esp_random() % 8; // no 0 or 1: easy to misread
        settings.ap_pass[8] = 0;
        settings_save();
    }
}

void settings_save(void)
{
    nvs_handle_t h;
    ESP_ERROR_CHECK(nvs_open("robot", NVS_READWRITE, &h));
    esp_err_t e = ESP_OK;
#define PUTS(f) if (!e) e = nvs_set_str(h, #f, settings.f);
#define PUTN(f) if (!e) e = nvs_set_i32(h, #f, settings.f);
    STRINGS(PUTS)
    NUMBERS(PUTN)
    if (!e) e = nvs_commit(h);
    nvs_close(h);
    if (e) ESP_LOGE("settings", "save failed: %s", esp_err_to_name(e));
}
