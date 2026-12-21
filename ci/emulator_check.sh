#!/usr/bin/env bash
# Installs Gravity Game Maker on the emulator, drives it (ci/android_check.mjs), then installs the
# APK that was built on the device and runs it. Screenshots are printed to the log as base64.
set -uo pipefail
DIR="$1"
APP=$(find "$DIR" -name 'Gravity-Game-Maker-*.apk' | head -n 1)
RESULT=0
adb shell wm density 320   # like a 720x1600 phone (e.g. Galaxy A21s)
adb shell settings put global window_animation_scale 0 || true
adb shell settings put global transition_animation_scale 0 || true
adb shell dumpsys webviewupdate | grep -i "current webview package" || true
mkdir -p /tmp/shots
shot() { adb exec-out screencap -p > "/tmp/shots/$1.png"; }
adb install -r "$APP" && echo "app installed" || RESULT=1
adb logcat -c
adb shell monkey -p com.gravity.gamemaker -c android.intent.category.LAUNCHER 1
sleep 25; shot 0_start
SOCK=$(adb shell cat /proc/net/unix | grep -o 'webview_devtools_remote_[0-9]*' | head -n 1)
echo "devtools socket: $SOCK"
adb forward tcp:9222 "localabstract:$SOCK"
node ci/android_check.mjs || RESULT=1
adb shell ls -la /sdcard/Download/GravityGameMaker/ || true
APK=$(adb shell ls /sdcard/Download/GravityGameMaker/ | tr -d '\r' | grep '\.apk$' | head -n 1)
PKG=$(cat /tmp/built_pkg.txt 2>/dev/null || true)
if [ -n "$APK" ] && [ -n "$PKG" ]; then
  adb pull "/sdcard/Download/GravityGameMaker/$APK" /tmp/phone-built.apk
  BT=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -n 1)
  "$BT/apksigner" verify /tmp/phone-built.apk && echo "phone-built APK signature OK" || RESULT=1
  "$BT/aapt2" dump badging /tmp/phone-built.apk | grep -E "package:|application-label" || true
  "$BT/aapt2" dump xmltree --file AndroidManifest.xml /tmp/phone-built.apk | grep -i screenOrientation || true
  adb install -r /tmp/phone-built.apk && echo "phone-built game installed" || RESULT=1
  adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1
  sleep 15; shot 8_game
  # play the exported game with real touches (landscape 1600x720): run with the joystick, then hold Fire
  adb shell input motionevent DOWN 178 542
  for k in 1 2 3 4 5 6; do adb shell input motionevent MOVE 178 $((542 - k * 12)); done
  sleep 2; shot 8b_game_run
  adb shell input motionevent UP 178 470
  adb shell input swipe 1422 528 1422 528 2200 &
  sleep 1.3; shot 8c_game_fire; wait
  adb logcat -d -s GravityGame:D | tail -n 20
  # the launcher: app icons of the editor and the exported game
  adb shell input keyevent 3; sleep 3
  adb shell input swipe 360 1450 360 250 350; sleep 3; shot 9_launcher
else
  echo "FAIL no APK was built on the device"; RESULT=1
fi
adb logcat -d | grep -iE "flutter|gravity" | grep -iE "error|exception" | tail -n 30
for f in /tmp/shots/*.png; do n=$(basename "$f" .png); echo "=== SCREENSHOT $n ==="; base64 -w0 "$f"; echo; echo "=== END $n ==="; done
exit $RESULT
