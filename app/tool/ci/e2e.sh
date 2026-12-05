#!/usr/bin/env bash
# End-to-end test on an Android emulator. Installs the APK, opens it with
# autostart (same path as tapping "Set up & start"), lets it download,
# install and boot the PC, then uses the desktop: opens a terminal with
# Ctrl+Alt+T, types a command, starts Firefox, opens the in-page menu and the
# phone keyboard. Screenshots, logcat and the PC log are written to $OUT.
set -uo pipefail

APK="$1"
OUT="${2:-e2e}"
PKG=app.cloudpc
mkdir -p "$OUT"

log() { echo "[e2e $(date +%H:%M:%S)] $*" | tee -a "$OUT/steps.txt"; }
shot() { adb exec-out screencap -p > "$OUT/$1.png" 2>/dev/null; log "screenshot $1"; }
seen() { grep -q "$1" "$OUT/logcat.txt"; }

adb wait-for-device
adb shell getprop ro.build.version.release | sed 's/^/android /' | tee -a "$OUT/steps.txt"
adb shell wm size | tee -a "$OUT/steps.txt"
adb shell wm density | tee -a "$OUT/steps.txt"
adb shell settings put system screen_off_timeout 1800000
# Skip Android's one-time "Viewing full screen" notice (a real user taps "Got it").
adb shell settings put secure immersive_mode_confirmations confirmed
adb shell svc power stayon true

log "installing $APK"
adb install -r -g "$APK" 2>&1 | tee -a "$OUT/steps.txt"
adb logcat -c
adb logcat -v time > "$OUT/logcat.txt" 2>&1 &
LOGCAT=$!

log "starting the app with autostart"
adb shell am start -n "$PKG/.MainActivity" --ez autostart true
sleep 10
shot 01-home

result=timeout
deadline=$((SECONDS + 1800))
i=0
while [ $SECONDS -lt $deadline ]; do
  if seen "CPC: page status connected"; then result=connected; break; fi
  if seen "CPC: start failed"; then result=failed; break; fi
  i=$((i + 1))
  if [ $((i % 6)) -eq 0 ]; then
    shot "02-progress-$(printf %03d $i)"
    grep "CPC: phase" "$OUT/logcat.txt" | tail -n 1 | tee -a "$OUT/steps.txt"
  fi
  sleep 10
done
log "result: $result after ${SECONDS}s"
shot 03-first-desktop

if [ "$result" = connected ]; then
  sleep 30
  shot 04-desktop-settled
  read -r W H < <(adb shell wm size | tr -d '\r' | awk -F'[ x]' '/Physical/{print $3, $4}')
  # Landscape: the long side is the width.
  if [ "${W:-0}" -lt "${H:-0}" ]; then t=$W; W=$H; H=$t; fi
  log "landscape screen ${W}x${H}"

  # Focus the PC screen, then Ctrl+Alt+T opens a terminal (XFCE shortcut).
  adb shell input tap $((W * 2 / 3)) $((H / 2))
  sleep 2
  adb shell input keycombination 113 57 48 || adb shell input keyevent --longpress 113 57 48
  sleep 12
  shot 05-terminal
  adb shell input text "echo%sCPC_E2E_TYPED_OK"
  adb shell input keyevent 66
  sleep 4
  shot 06-typed

  adb shell input text "firefox-esr%shttps://example.com"
  adb shell input keyevent 66
  sleep 75
  shot 07-firefox

  # In-page menu: the round button sits at the right edge, 38% down.
  DENS=$(adb shell wm density | tr -d '\r' | awk '/Physical/{print $3}')
  SCALE=$(awk -v d="${DENS:-420}" 'BEGIN{printf "%.4f", d/160}')
  FX=$(awk -v w="$W" -v s="$SCALE" 'BEGIN{printf "%d", w - (12 + 23) * s}')
  FY=$(awk -v h="$H" -v s="$SCALE" 'BEGIN{printf "%d", 0.38 * h + 23 * s}')
  log "menu button at $FX,$FY (scale $SCALE)"
  adb shell input tap "$FX" "$FY"
  sleep 3
  shot 08-menu
  # Keyboard tile: first tile in the menu grid (menu is min(340, 86vw) CSS px wide).
  KX=$(awk -v w="$W" -v s="$SCALE" 'BEGIN{mw=340; if (mw > 0.86*w/s) mw=0.86*w/s; printf "%d", w - mw*s + (14 + (mw-38)/4)*s}')
  KY=$(awk -v s="$SCALE" 'BEGIN{printf "%d", (14 + 38 + 12 + 41) * s}')
  log "keyboard tile at $KX,$KY"
  adb shell input tap "$KX" "$KY"
  sleep 4
  shot 09-keyboard
  adb shell input text "echo%sFROM_PHONE_KEYBOARD"
  sleep 2
  shot 10-keyboard-typed
  adb shell input keyevent 4
  sleep 2
  shot 11-after-back
fi

log "collecting logs"
adb shell run-as "$PKG" true 2>/dev/null
adb pull "/sdcard/Android/data/$PKG/files/logs/pc.log" "$OUT/pc.log" 2>/dev/null || log "no pc.log"
adb shell "ps -A -o PID,PPID,USER,RSS,NAME" > "$OUT/ps-all.txt" 2>&1
APPUSER=$(adb shell "ps -A -o USER,NAME" | awk -v p="$PKG" '$2==p{print $1; exit}')
grep -E "^ *PID|$APPUSER" "$OUT/ps-all.txt" > "$OUT/ps-app.txt" 2>/dev/null
log "app user $APPUSER runs $(grep -c "$APPUSER" "$OUT/ps-all.txt") processes"
adb shell dumpsys meminfo "$PKG" > "$OUT/meminfo.txt" 2>&1
adb shell dumpsys activity processes > "$OUT/activity-processes.txt" 2>&1
kill "$LOGCAT" 2>/dev/null
grep -E "CPC|CloudPC|AndroidRuntime|FATAL|PhantomProcess|Killing" "$OUT/logcat.txt" > "$OUT/cpc-logcat.txt" 2>/dev/null

if [ "$result" = connected ] && grep -q "CPC: page status connected" "$OUT/logcat.txt"; then
  log "PASS: the PC desktop came up on Android"
  exit 0
fi
log "FAIL: $result"
exit 1
