#!/usr/bin/env bash
# Installs Uni Mobile + an exported game on the emulator and prints screenshots (base64) to the log.
set -uo pipefail
DIR="$1"
EDITOR=$(find "$DIR" -name 'editor-release.apk' | head -n 1)
GAME=$(find "$DIR" -name 'exported-test-game.apk' | head -n 1)
adb shell settings put global window_animation_scale 0 || true
adb shell dumpsys webviewupdate | grep -iE "current webview|version" | head -n 4 || true
shot() { adb exec-out screencap -p > "/tmp/$1.png"; echo "=== SCREENSHOT $1 ==="; base64 -w0 "/tmp/$1.png"; echo; echo "=== END $1 ==="; }
adb install -r "$EDITOR" && echo "editor installed"
adb logcat -c
adb shell am start -n com.unimobile.editor/.MainActivity
sleep 20; shot editor_hub
# tap "New project" then "Create" (coordinates for 720x1600)
adb shell input tap 360 330; sleep 3; shot new_dialog
adb shell input keyevent 66; sleep 1
adb logcat -d -s UniMobile:D | tail -n 40
if [ -n "$GAME" ]; then
  adb install -r "$GAME" && echo "game installed"
  adb shell monkey -p com.unimobile.testgame -c android.intent.category.LAUNCHER 1
  sleep 15; shot game_start
  adb shell input swipe 150 1300 150 1100 2500; sleep 2; shot game_moved
  adb logcat -d -s UniGame:D | tail -n 40
fi
