#!/usr/bin/env bash
# Installs the APK on an emulator set up like a Galaxy A21s screen (720x1600), walks through the
# whole app (portrait -> rotate -> home -> game page -> PLAY -> gameplay -> error -> OK), prints
# screenshots to the log as base64 JPEGs, and fails if the app crashes or is still running after OK.
set -uo pipefail
APK="$1"
PKG=com.gml.cloud
OUT=shots
mkdir -p "$OUT"

# Screenshots are captured fast and printed at the end, so timing stays accurate.
shot() {
  adb exec-out screencap -p > "$OUT/$1.png" 2>/dev/null
  echo "captured $1"
}

print_shots() {
  for f in "$OUT"/*.png; do
    local name
    name=$(basename "$f" .png)
    if command -v convert >/dev/null 2>&1; then
      convert "$f" -resize 50% -quality 72 "$OUT/$name.jpg"
    else
      cp "$f" "$OUT/$name.jpg"
    fi
    echo "=====SHOT $name BEGIN====="
    base64 "$OUT/$name.jpg"
    echo "=====SHOT $name END====="
  done
}

# Tap the centre of the first view showing this text; fall back to fixed coordinates.
tap_text() {
  local text="$1" fx="$2" fy="$3" xy=""
  if timeout 25 adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 && adb pull /sdcard/ui.xml ui.xml >/dev/null 2>&1; then
    xy=$(python3 - "$text" <<'PY'
import re, sys
t = sys.argv[1]
s = open("ui.xml", encoding="utf-8", errors="replace").read()
for m in re.finditer(r'<node [^>]*>', s):
    n = m.group(0)
    if 'text="%s"' % t in n:
        b = re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', n)
        if b:
            x1, y1, x2, y2 = map(int, b.groups())
            print((x1 + x2) // 2, (y1 + y2) // 2)
            break
PY
)
    rm -f ui.xml
  fi
  if [ -n "$xy" ]; then
    echo "tap '$text' at $xy"
    adb shell input tap $xy
  else
    echo "tap '$text' (fallback) at $fx $fy"
    adb shell input tap "$fx" "$fy"
  fi
}

adb install -r "$APK" || { echo "install failed"; exit 1; }
adb shell wm density 320
adb shell wm size
adb shell wm density
adb shell settings put system accelerometer_rotation 1
adb emu sensor set acceleration 0:9.81:0   # phone held upright
sleep 3
adb logcat -c

adb shell am start -W -n "$PKG/.MainActivity"
sleep 0.8; shot 01-splash
sleep 1.6; shot 02-detecting
sleep 1.4; shot 03-device-card
sleep 2.6; shot 04-rotate-warning

adb emu sensor set acceleration 9.81:0:0   # turn the phone sideways
sleep 3.5; shot 05-home

tap_text "GTA 6" 800 450
sleep 2.0; shot 06-game-page

tap_text "PLAY" 250 590
sleep 1.8; shot 07-connecting
sleep 4.5; shot 08-gameplay

# drag the left analog stick while taking a screenshot
(adb shell input swipe 380 580 450 560 3000 &)
sleep 1.5; shot 09-stick-pressed
sleep 16; shot 10-gameplay-later

sleep 30; shot 11-error

tap_text "OK" 800 560
sleep 3
pid=$(adb shell pidof "$PKG" | tr -d '\r')
echo "process after OK: '${pid:-none}'"
shot 12-after-ok

# Second launch with the phone already sideways: landscape splash, then straight to home.
adb shell am start -W -n "$PKG/.MainActivity"
sleep 3.6; shot 13-splash-landscape
sleep 3.4; shot 14-home-direct
adb shell am force-stop "$PKG"

print_shots
echo "===== logcat ====="
adb logcat -d -v brief | grep -E "AndroidRuntime|FATAL EXCEPTION|gml|MediaPlayer|ActivityTaskManager: (Displayed|Force)|has died" | tail -n 150
if adb logcat -d | grep -q "FATAL EXCEPTION"; then
  echo "RESULT: CRASH DETECTED"
  exit 1
fi
if [ -n "$pid" ]; then
  echo "RESULT: app still running after OK"
  exit 1
fi
echo "RESULT: walkthrough passed"
