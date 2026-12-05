#!/usr/bin/env bash
# Installs the APK on an emulator set up like a Galaxy A21s screen (720x1600 at 320 dpi) and walks
# through the whole app: splash/device card, rotate warning, home, Settings (every page, 8K + AV1),
# game page, PLAY, laggy 8K gameplay, pause menu -> 720p, end error, OK closes the app, and a second
# launch already in landscape. Screenshots are printed to the log as base64 JPEGs.
set -uo pipefail
APK="$1"
PKG=com.gml.cloud
OUT=shots
mkdir -p "$OUT"

shot() {
  adb exec-out screencap -p > "$OUT/$1.png" 2>/dev/null
  echo "captured $1"
}

print_shots() {
  for f in "$OUT"/*.png; do
    local name
    name=$(basename "$f" .png)
    if command -v convert >/dev/null 2>&1; then
      convert "$f" -resize 60% -quality 72 "$OUT/$name.jpg"
    else
      cp "$f" "$OUT/$name.jpg"
    fi
    echo "=====SHOT $name BEGIN====="
    base64 "$OUT/$name.jpg"
    echo "=====SHOT $name END====="
  done
}

# Tap the centre of the first view whose text or content description matches; else fixed coordinates.
tap_text() {
  local text="$1" fx="$2" fy="$3" xy=""
  if timeout 25 adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 && adb pull /sdcard/ui.xml ui.xml >/dev/null 2>&1; then
    xy=$(python3 - "$text" <<'PY'
import re, sys
t = sys.argv[1].replace("&", "&amp;")
s = open("ui.xml", encoding="utf-8", errors="replace").read()
for m in re.finditer(r'<node [^>]*>', s):
    n = m.group(0)
    if ('text="%s"' % t) in n or ('content-desc="%s"' % t) in n:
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

wait_log() {
  local pat="$1" max="$2" i=0
  while [ "$i" -lt "$max" ]; do
    if adb logcat -d -s GML:I | grep -q "$pat"; then return 0; fi
    sleep 1
    i=$((i + 1))
  done
  return 1
}

back() { adb shell input keyevent 4; }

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

tap_text "Settings" 1530 60
sleep 1.6; shot 06-settings-video
tap_text "8K" 900 250
sleep 1.2; shot 07-settings-8k
adb shell input swipe 1000 620 1000 180 500
sleep 1.0
tap_text "AV1" 900 500
sleep 1.2; shot 08-settings-av1
tap_text "Performance" 160 230
sleep 1.2; shot 09-settings-performance
tap_text "Controls" 160 320
sleep 1.2; shot 10-settings-controls
tap_text "Display & HUD" 160 410
sleep 1.0
tap_text "Advanced" 900 300
sleep 1.2; shot 11-settings-display
tap_text "Device" 160 590
sleep 1.2; shot 12-settings-device
back
sleep 1.8; shot 13-home-after-settings

tap_text "GTA 6" 800 450
sleep 2.0; shot 14-game-page
tap_text "PLAY" 250 590
sleep 2.0; shot 15-connecting
sleep 4.5; shot 16-gameplay-8k
sleep 3.0; shot 17-gameplay-8k-b
sleep 3.0; shot 18-gameplay-8k-c
sleep 3.0; shot 19-gameplay-8k-d

back
sleep 1.4; shot 20-pause-menu
tap_text "720p" 700 330
sleep 1.6; shot 21-menu-720p
tap_text "Resume" 1050 560
sleep 3.0; shot 22-gameplay-720p

if wait_log "error dialog" 150; then echo "end error shown"; else echo "end error NOT seen"; fi
sleep 1.2; shot 23-error
tap_text "OK" 800 560
sleep 3
pid=$(adb shell pidof "$PKG" | tr -d '\r')
echo "process after OK: '${pid:-none}'"
shot 24-after-ok

# Second launch with the phone already sideways: landscape splash, then straight to home.
adb shell am start -W -n "$PKG/.MainActivity"
sleep 3.6; shot 25-splash-landscape
sleep 3.4; shot 26-home-direct
adb shell am force-stop "$PKG"

print_shots
echo "===== app log ====="
adb logcat -d -s GML:I GML:W | tail -n 80
echo "===== crashes ====="
adb logcat -d -v brief | grep -E "AndroidRuntime: (FATAL|Process|java)|FATAL EXCEPTION|has died" | tail -n 60
if adb logcat -d | grep -q "FATAL EXCEPTION"; then
  echo "RESULT: CRASH DETECTED"
  exit 1
fi
if [ -n "$pid" ]; then
  echo "RESULT: app still running after OK"
  exit 1
fi
echo "RESULT: walkthrough passed"
