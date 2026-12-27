Taar lets Claude use another Android phone through a USB cable.

**Set it up**

1. Download [`Taar-1.0.0.apk`](download/Taar-1.0.0.apk) on the phone that will hold the cable, and install it.
2. Open Taar and tap **Add to Claude**, then **Add** on the page that opens. You do this once.
3. On the other phone, switch on USB debugging: Settings, About phone, tap "Build number" seven times, go back, Developer options, USB debugging.
4. Plug an OTG adapter into the phone with Taar and connect the other phone with a cable that carries data. Tap **OK**, then **Allow** on the other phone.
5. Tell Claude what to do.

**What Claude can do with the connected phone**

See and use the screen, open and install apps, copy files, change settings, run commands, and install another Android version if one exists for exactly that model and its bootloader can be unlocked.

**Good to know**

- For Android phones. iPhones do not work, and Samsung phones cannot be flashed in Download mode.
- It cannot get around a screen lock, a Google account lock or a locked bootloader, and it gives no root rights.
- Installing another Android version erases the phone. Taar asks you on the screen before anything is flashed or erased.
- The link to Claude is private: whoever has it can control the connected phone while Taar is on. You can make a new one in Settings.
- Tested on Android emulators and against Google's own tools. This first version has not been tested with a real cable yet.
