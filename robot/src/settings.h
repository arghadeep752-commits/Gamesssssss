#pragma once
#include <stdbool.h>

typedef struct {
    char ssid[33], pass[65], key[129];
    char name[25], voice[24], lang[12], model[48];
    char ap_pass[9];    // password of the robot's own setup WiFi, made once per robot
    char note[64];      // why setup was opened, shown on the setup page
    int volume;         // 0..100
    int tz;             // minutes ahead of UTC
    bool wifi_ok;       // these WiFi details have worked at least once
    bool setup;         // open the setup page on the next start
} settings_t;

extern settings_t settings;
void settings_load(void);
void settings_save(void);
