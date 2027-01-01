// The setup page: the robot opens its own WiFi and shows a form in the phone's browser.
#pragma once
void portal_start(void);          // never returns control of the screen to the face
const char *portal_text(void);    // what the screen should say
