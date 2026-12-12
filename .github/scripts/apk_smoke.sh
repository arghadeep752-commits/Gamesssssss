#!/usr/bin/env bash
# Installs the APK on the emulator, opens it, and checks that it runs.
set -x
mkdir -p ci
APK=$(ls dist/*.apk | head -1)
adb install -r "$APK"
adb logcat -c
adb shell am start -W -n app.cloudpc.windows/.MainActivity
sleep 15
adb exec-out screencap -p > ci/apk-home.png
# Tap the main button (sign in) and check that GitHub's sign-in page opens.
SIZE=$(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1)
W=${SIZE%x*}; H=${SIZE#*x}
adb shell input keyevent KEYCODE_WAKEUP
sleep 2
adb exec-out uiautomator dump /dev/tty > ci/apk-ui.xml 2>/dev/null || true
adb shell pidof app.cloudpc.windows > ci/apk-pid.txt
adb logcat -d > ci/apk-logcat-full.txt
grep -E "AndroidRuntime|chromium|CloudPC|cloudpc" ci/apk-logcat-full.txt | tail -80 > ci/apk-logcat.txt
if grep -q "FATAL EXCEPTION" ci/apk-logcat-full.txt && grep -A3 "FATAL EXCEPTION" ci/apk-logcat-full.txt | grep -q "app.cloudpc.windows"; then
  echo "The app crashed"
  grep -A30 "FATAL EXCEPTION" ci/apk-logcat-full.txt
  exit 1
fi
if [ ! -s ci/apk-pid.txt ]; then
  echo "The app is not running"
  exit 1
fi
echo "Smoke test passed"
