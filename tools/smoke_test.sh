#!/usr/bin/env bash
# Runs the "Android test" build of Moulika (x86_64, autotest feature) in an emulator. The game plays through the
# menu, the intro, the torch, the pause menu and the escape by itself and prints "MOULIKA SNAP <name>" when a
# screenshot should be taken; this script takes them and collects the log into <dir>/out.
set -u
DIR="${1:-smoke}"
PKG="com.anomynousdevs.moulika"
OUT="$DIR/out"
mkdir -p "$OUT"
APK="$(ls "$DIR"/*.apk 2>/dev/null | head -n 1)"
[ -z "$APK" ] && { echo "No APK in $DIR" | tee "$OUT/test-result.txt"; exit 1; }
adb wait-for-device
adb shell input keyevent 82 >/dev/null 2>&1 || true
echo "Installing $APK"
adb install -r -g "$APK" 2>&1 | tee "$OUT/install.txt"
adb logcat -c || true
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
for t in 4 8; do sleep 4; adb exec-out screencap -p > "$OUT/00-start-${t}s.png" 2>/dev/null || true; done
result="TIMEOUT"
captured=" "
for _ in $(seq 1 900); do
  sleep 1
  glog="$(adb logcat -d -s godot 2>/dev/null)"
  for name in $(echo "$glog" | grep -o "MOULIKA SNAP [A-Za-z0-9_-]*" | awk '{print $3}'); do
    case "$captured" in
      *" $name "*) ;;
      *) adb exec-out screencap -p > "$OUT/$name.png" 2>/dev/null; captured="$captured$name "; echo "captured $name";;
    esac
  done
  if echo "$glog" | grep -q "MOULIKA-TEST DONE"; then result="DONE"; break; fi
  if adb logcat -d 2>/dev/null | grep -qE "Fatal signal|Process $PKG .*has died|ANR in $PKG"; then result="CRASH"; break; fi
done
sleep 1
adb logcat -d > "$OUT/logcat-full.log" 2>/dev/null || true
grep -E "godot|MOULIKA|AndroidRuntime|DEBUG|libc|$PKG" "$OUT/logcat-full.log" | tail -n 3000 > "$OUT/logcat-godot.txt" || true
grep -E "MOULIKA|SCRIPT ERROR|ERROR" "$OUT/logcat-full.log" | grep -v "MOULIKA SNAP" | head -n 200 > "$OUT/test-result.txt" || true
echo "RESULT: $result" >> "$OUT/test-result.txt"
adb exec-out screencap -p > "$OUT/zz-last-screen.png" 2>/dev/null || true
cat "$OUT/test-result.txt"
[ "$result" = "DONE" ]
