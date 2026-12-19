#!/usr/bin/env bash
# Installs Uni Mobile on the emulator, drives it through the WebView DevTools socket, builds a game APK
# on the device, installs that APK and plays it. Screenshots are printed to the log as base64.
set -uo pipefail
DIR="$1"
EDITOR=$(find "$DIR" -name 'editor-release.apk' | head -n 1)
RESULT=0
adb shell wm density 320   # like a 720x1600 phone (e.g. Galaxy A21s)
adb shell settings put global window_animation_scale 0 || true
adb shell dumpsys webviewupdate | grep -i "current webview package" || true
mkdir -p /tmp/shots
shot() { adb exec-out screencap -p > "/tmp/shots/$1.png"; }
adb install -r "$EDITOR" && echo "editor installed" || RESULT=1
adb logcat -c
adb shell am start -n com.unimobile.editor/.MainActivity
sleep 15; shot 0_hub
SOCK=$(adb shell cat /proc/net/unix | grep -o 'webview_devtools_remote_[0-9]*' | head -n 1)
echo "devtools socket: $SOCK"
adb forward tcp:9222 "localabstract:$SOCK"
node ci/android_check.mjs || RESULT=1
adb shell ls -la /sdcard/Download/UniMobile/ || true
APK=$(adb shell ls /sdcard/Download/UniMobile/ | tr -d '\r' | grep '\.apk$' | head -n 1)
PKG=$(cat /tmp/built_pkg.txt 2>/dev/null || true)
if [ -n "$APK" ] && [ -n "$PKG" ]; then
  adb pull "/sdcard/Download/UniMobile/$APK" /tmp/phone-built.apk
  BT=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -n 1)
  "$BT/apksigner" verify /tmp/phone-built.apk && echo "phone-built APK signature OK" || RESULT=1
  "$BT/aapt2" dump badging /tmp/phone-built.apk | grep -E "package:|application-label" || true
  adb install -r /tmp/phone-built.apk && echo "phone-built game installed" || RESULT=1
  adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1
  sleep 15; shot 6_game
  adb shell input swipe 93 1500 93 1260 3500
  sleep 1; shot 7_game_moved
  adb logcat -d -s UniGame:D | tail -n 20
else
  echo "FAIL no APK was built on the device"; RESULT=1
fi
adb logcat -d -s UniMobile:D | grep -iE "error|exception" | tail -n 20
for f in /tmp/shots/*.png; do n=$(basename "$f" .png); echo "=== SCREENSHOT $n ==="; base64 -w0 "$f"; echo; echo "=== END $n ==="; done
exit $RESULT
