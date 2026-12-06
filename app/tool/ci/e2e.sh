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
# The app's processes at this moment (Android 12+ allows 32 besides the app).
procs() {
  local user
  user=$(adb shell "ps -A -o USER,NAME" | tr -d '\r' | awk -v p="$PKG" '$2==p{print $1; exit}')
  [ -n "$user" ] || { log "processes ($1): app not running"; return; }
  adb shell "ps -A -o PID,PPID,USER,RSS,NAME" | tr -d '\r' | grep -E "^ *PID|$user" > "$OUT/ps-$1.txt"
  log "processes ($1): $(( $(grep -c "$user" "$OUT/ps-$1.txt") - 1 )) besides the app"
}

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
# procwarn: show the "too many processes" message earlier, so the test sees it.
adb shell am start -n "$PKG/.MainActivity" --ez autostart true --ei procwarn 22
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
  procs idle
  read -r W H < <(adb shell wm size | tr -d '\r' | awk -F'[ x]' '/Physical/{print $3, $4}')
  # Landscape: the long side is the width.
  if [ "${W:-0}" -lt "${H:-0}" ]; then t=$W; W=$H; H=$t; fi
  log "landscape screen ${W}x${H}"

  DENS=$(adb shell wm density | tr -d '\r' | awk '/Physical/{print $3}')
  SCALE=$(awk -v d="${DENS:-420}" 'BEGIN{printf "%.4f", d/160}')
  # The desktop (1280 px wide) is scaled to the screen width.
  DS=$(awk -v w="$W" 'BEGIN{printf "%.4f", w/1280}')
  dx() { awk -v x="$1" -v s="$DS" 'BEGIN{printf "%d", x*s}'; }

  # Open the terminal from its desktop icon (first icon, top-left).
  adb shell input tap "$(dx 56)" "$(dx 44)"
  sleep 12
  shot 05-terminal

  # Round menu button (right edge, 38% down), then the Keyboard tile.
  FX=$(awk -v w="$W" -v s="$SCALE" 'BEGIN{printf "%d", w - (12 + 23) * s}')
  FY=$(awk -v h="$H" -v s="$SCALE" 'BEGIN{printf "%d", 0.38 * h + 23 * s}')
  log "menu button at $FX,$FY (scale $SCALE)"
  adb shell input tap "$FX" "$FY"
  sleep 3
  shot 06-menu
  KX=$(awk -v w="$W" -v s="$SCALE" 'BEGIN{mw=340; if (mw > 0.86*w/s) mw=0.86*w/s; printf "%d", w - mw*s + (14 + (mw-38)/4)*s}')
  KY=$(awk -v s="$SCALE" 'BEGIN{printf "%d", (14 + 38 + 12 + 41) * s}')
  log "keyboard tile at $KX,$KY"
  adb shell input tap "$KX" "$KY"
  sleep 4
  shot 07-keyboard

  # Type through the phone keyboard into the terminal.
  adb shell input text "echo%sCPC_E2E_TYPED_OK"
  adb shell input keyevent 66
  sleep 4
  shot 08-typed

  # Start Firefox from the terminal, then hide the keyboard.
  adb shell input text "firefox-esr%shttps://example.com"
  adb shell input keyevent 66
  sleep 5
  adb shell input keyevent 4
  sleep 2
  adb shell input keyevent 4
  sleep 70
  shot 09-firefox
  procs firefox

  # Close Firefox (window close button, top right). Then set up Windows
  # support from the terminal, download a real Windows program and open it
  # the way Files and Firefox do (default app for .exe files).
  adb shell input tap $((W - 42)) 42
  sleep 6
  adb shell input text "/opt/cloudpc/bin/cloudpc-windows%s--install%s--yes"
  adb shell input keyevent 66
  sleep 300
  shot 10-windows-setup
  adb shell input text "curl%s-fsSLo%s/root/Downloads/putty.exe%shttps://the.earth.li/~sgtatham/putty/latest/w64/putty.exe"
  adb shell input keyevent 66
  sleep 25
  adb shell input text "exo-open%s/root/Downloads/putty.exe"
  adb shell input keyevent 66
  sleep 100
  shot 11-windows-putty
  procs windows
  # The PC's own logs and process list (saved to the phone's Download folder).
  adb shell input text "/opt/cloudpc/bin/cloudpc-report"
  adb shell input keyevent 66
  sleep 8
  adb pull /sdcard/Download/CloudPC-report "$OUT/guest" >/dev/null 2>&1 || log "no guest report"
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
grep -E "own files|processes:" "$OUT/pc.log" 2>/dev/null | tail -n 12 | sed 's/^/pc.log: /' | tee -a "$OUT/steps.txt"
log "process warnings: $(grep -c 'CPC: process warning' "$OUT/logcat.txt"), shown on the desktop: $(grep -c 'CPC: desktop notice shown' "$OUT/logcat.txt")"
log "Android phantom-process kills: $(grep -c 'Trimming phantom' "$OUT/logcat.txt")"

if [ "$result" = connected ] && grep -q "CPC: page status connected" "$OUT/logcat.txt"; then
  log "PASS: the PC desktop came up on Android"
  exit 0
fi
log "FAIL: $result"
exit 1
