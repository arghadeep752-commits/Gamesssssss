#include "brain.h"
#include "esp_log.h"
#include "esp_netif_sntp.h"
#include "esp_ota_ops.h"
#include "esp_random.h"
#include "esp_system.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "hal.h"
#include "portal.h"
#include "settings.h"
#include <string.h>

static const char *TAG = "main";
static volatile enum { STARTING, SETUP, AWAKE } phase;

static void open_setup(const char *why)
{
    strlcpy(settings.note, why, sizeof settings.note);
    settings.setup = true;
    settings_save();
    esp_restart();
}

static void face_task(void *arg)
{
    static face_t face;
    face_init(&face, esp_random());
    uint32_t pressed = 0;
    bool was = false;
    for (;;) {
        uint32_t ms = esp_timer_get_time() / 1000;
        float level = 0;
        const char *text = "#Namaste!";
        face_mode_t mode = FACE_TEXT;
        if (phase == SETUP) text = portal_text();
        else if (phase == AWAKE) mode = brain_face(&level, &text);

        // BOOT button: a short press pauses, three seconds open the setup page
        bool b = hal_button();
        if (b && !was) pressed = ms;
        if (phase == AWAKE) {
            if (b && ms - pressed > 800) { mode = FACE_TEXT; text = ms - pressed > 3000 ? "#Setup" : "Setup ke liye\ndabaye rakho..."; }
            if (b && ms - pressed > 3000) {
                face_draw(&face, mode, ms, 0, text);
                hal_screen(face.fb);
                open_setup("");
            }
            if (!b && was && ms - pressed > 40 && ms - pressed <= 800) brain_button();
        }
        was = b;
        face_draw(&face, mode, ms, level, text);
        hal_screen(face.fb);
        vTaskDelay(pdMS_TO_TICKS(35));
    }
}

void app_main(void)
{
    settings_load();
    hal_early_init();
    xTaskCreatePinnedToCore(face_task, "face", 5120, NULL, 3, NULL, 1);
    vTaskDelay(pdMS_TO_TICKS(800));
    if (settings.setup || !settings.ssid[0] || !settings.key[0]) {
        phase = SETUP;
        esp_ota_mark_app_valid_cancel_rollback();
        portal_start();
    }
    hal_net_start();
    brain_start(esp_reset_reason() != ESP_RST_PANIC && esp_reset_reason() != ESP_RST_TASK_WDT);
    phase = AWAKE;
    esp_sntp_config_t sc = ESP_NETIF_SNTP_DEFAULT_CONFIG_MULTIPLE(2, ESP_SNTP_SERVER_LIST("time.google.com", "pool.ntp.org"));
    esp_netif_sntp_init(&sc);

    for (int s = 0;; s++) {
        vTaskDelay(pdMS_TO_TICKS(1000));
        net_state_t n = hal_net_state();
        if (n == NET_UP && !settings.wifi_ok) { settings.wifi_ok = true; settings_save(); }
        // New WiFi details that do not work: reopen the page and say why.
        if (!settings.wifi_ok && s == 30)
            open_setup(n == NET_BAD_PASSWORD ? "WiFi password galat lag raha hai" : n == NET_NOT_FOUND ? "Yeh WiFi nahi mila. 2.4 GHz wala chuno" : "WiFi se jud nahi paya");
        if (s == 20) esp_ota_mark_app_valid_cancel_rollback(); // an update that crashes earlier is undone
        if (s % 60 == 59) ESP_LOGI(TAG, "free memory %u, lowest %u", (unsigned)esp_get_free_heap_size(), (unsigned)esp_get_minimum_free_heap_size());
    }
}
