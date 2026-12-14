#!/usr/bin/env bash
# Installs the emulator build, walks through Gitazen's main screens and saves
# screenshots plus the device log to smoke-out/. Fails if the app crashes,
# shows a render error, or logs a JavaScript error.
set -u
APK="$1"
PKG=com.arghadeepdas.gitazen
OUT=smoke-out
W=720
H=1600
mkdir -p "$OUT"
log() { echo "[smoke] $*"; }
shot() { adb exec-out screencap -p > "$OUT/$1.png" 2>/dev/null; log "shot $1"; }
dump() { adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml "$OUT/ui.xml" >/dev/null 2>&1; }
tap() { adb shell input tap "$1" "$2"; }
tapq() {
  local xy=""
  for attempt in 1 2 3; do
    dump
    xy=$(python3 .github/scripts/find.py "$OUT/ui.xml" "$1")
    [ -n "$xy" ] && break
    sleep 1
  done
  if [ -n "$xy" ]; then
    # shellcheck disable=SC2086
    tap $xy
    log "tapped '$1' at $xy"
    return 0
  fi
  log "not found: $1"
  cp "$OUT/ui.xml" "$OUT/missing-$(echo "$1" | tr -c 'A-Za-z0-9' '_').xml" 2>/dev/null || true
  return 1
}
open() { # deep link
  adb shell am start -W -a android.intent.action.VIEW -d "gitazen://$1" "$PKG" >/dev/null 2>&1
  sleep "${2:-4}"
}
swipe_up() { adb shell input swipe $((W / 2)) $((H * 62 / 100)) $((W / 2)) $((H * 22 / 100)) 450; sleep 1.5; }
alive() { adb shell pidof "$PKG" >/dev/null 2>&1 || { log "app died after: $1"; echo "app not running after $1" >> "$OUT/errors.txt"; adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; sleep 8; }; }

adb wait-for-device
adb shell wm size ${W}x${H}
adb shell wm density 280
sleep 2
# Use the real screen size (some emulator images ignore the override above).
adb exec-out screencap -p > "$OUT/probe.png" 2>/dev/null
SIZE=$(python3 -c "import struct,sys; d=open(sys.argv[1],'rb').read(24); print('%dx%d' % struct.unpack('>II', d[16:24]))" "$OUT/probe.png" 2>/dev/null)
if [ -n "$SIZE" ]; then W=${SIZE%x*}; H=${SIZE#*x}; fi
rm -f "$OUT/probe.png"
log "screen ${W}x${H}"
# Crash dialogs would block every later step; crashes are still caught from the log.
adb shell settings put global hide_error_dialogs 1
# Phase 1 runs with system animations off. The app then follows "reduce motion" (no
# looping animations), which lets UI Automator find buttons to tap. Phase 2 below
# turns animations back on and revisits the main screens.
anim() { for k in window_animation_scale transition_animation_scale animator_duration_scale; do adb shell settings put global $k "$1"; done; }
anim 0
adb install -r "$APK" > "$OUT/install.txt" 2>&1 || { log "install failed"; cat "$OUT/install.txt"; exit 1; }
adb logcat -G 16M >/dev/null 2>&1 || true
adb logcat -c
: > "$OUT/errors.txt"

# First launch: intro → onboarding → welcome → guest
START=$(date +%s%N)
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
sleep 3
shot 00-launch-3s
sleep 7
shot 01-intro
sleep 4
shot 02-onboarding-1
tapq "Next" && sleep 1.5 && shot 03-onboarding-2
tapq "Next" && sleep 1.5 && shot 04-onboarding-3
tapq "Get started" || tapq "Skip"
sleep 3
shot 05-welcome
tapq "Continue as guest"
sleep 5
shot 06-home
alive home
swipe_up && shot 07-home-2
swipe_up && shot 08-home-3

# Tabs
tapq "Read" && sleep 3 && shot 10-read
swipe_up && shot 11-read-2
tapq "Experience" && sleep 3 && shot 12-experience
tapq "Listen" && sleep 3 && shot 13-listen
tapq "Library" && sleep 3 && shot 14-library
alive tabs

# Reading
open chapter/2 5 && shot 20-chapter-2
swipe_up && shot 21-chapter-2-list
open verse/2.47 5 && shot 22-verse-2.47
swipe_up && shot 23-verse-2.47-more
swipe_up && shot 24-verse-2.47-more2
tapq "Save" && sleep 1 && shot 25-bookmarked
open verse/13.0 4 && shot 26-verse-13.0
open verse/18.78 4 && shot 27-verse-18.78
tapq "हिन्दी" && sleep 1 && shot 28-hindi && tapq "Sivananda" && sleep 1
alive reading

# Search
open "search?q=karma" 5 && shot 30-search-karma
open "search?q=%E0%A4%95%E0%A4%B0%E0%A5%8D%E0%A4%AE" 5 && shot 31-search-devanagari
alive search

# Lesson
open lesson/chapter-2 6 && shot 40-lesson-title
tapq "Next" && sleep 2 && shot 41-lesson-2
tapq "Next" && sleep 2 && shot 42-lesson-3
tapq "Next" && sleep 2 && shot 43-lesson-4
alive lesson

# Listen: start a recitation and open the player
open verse/2.47 4
tapq "Sanskrit recitation"
sleep 6 && shot 50-playing
open player 4 && shot 51-player
alive audio

# Library and settings
open library 4 && shot 60-library-after-bookmark
open settings 4 && shot 61-settings
swipe_up && shot 62-settings-2
open settings/language 3 && shot 63-language
open settings/reading 3 && shot 64-reading
open settings/sources 3 && shot 65-sources
open settings/downloads 3 && shot 66-downloads
tapq "Download" && sleep 8 && shot 66b-pack-downloaded
open "settings/legal?doc=privacy" 3 && shot 67-privacy
open sign-in 3 && shot 68-sign-in
open sign-up 3 && shot 69-sign-up
alive settings

# Dark theme
open settings 3
tapq "Dark" && sleep 2 && shot 70-settings-dark
open "" 4 && shot 71-home-dark
open verse/6.5 4 && shot 72-verse-dark
open lesson/chapter-12 6 && shot 73-lesson-dark
open experience 3 && shot 74-experience-dark
alive dark

# Phase 2: full motion. Relaunch so Reanimated re-reads the animation setting.
anim 1
adb shell am force-stop "$PKG"
sleep 2
open "" 8 && shot 90-motion-home
open verse/2.47 5 && shot 91-motion-verse
open lesson/chapter-11 7 && shot 92-motion-lesson
open experience 4 && shot 93-motion-experience
open listen 4 && shot 94-motion-listen
alive motion

# Restart: should land on Home (onboarding remembered) and keep the bookmark
adb shell am force-stop "$PKG"
sleep 2
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
sleep 10
shot 80-relaunch
open library 4 && shot 81-library-persisted
END=$(date +%s%N)
log "walkthrough took $(( (END - START) / 1000000000 ))s"

adb shell dumpsys gfxinfo "$PKG" > "$OUT/gfxinfo.txt" 2>&1
adb shell dumpsys meminfo "$PKG" > "$OUT/meminfo.txt" 2>&1
adb logcat -d > "$OUT/logcat.txt" 2>&1
grep -E "ReactNativeJS" "$OUT/logcat.txt" > "$OUT/js.txt" || true
grep -E "FATAL EXCEPTION|AndroidRuntime: FATAL|JavascriptException|ReactNativeJS: .*(Error|Exception|Invariant Violation|is not a function|undefined is not)|Render Error|ANR in com\.arghadeepdas" "$OUT/logcat.txt" >> "$OUT/errors.txt" || true
STALE=$(grep -c "synchronouslyUpdateUIProps failed" "$OUT/logcat.txt" || true)
log "stale view updates that failed: $STALE"
[ "${STALE:-0}" -gt 20 ] && echo "too many stale view updates: $STALE" >> "$OUT/errors.txt"
if ! adb shell pidof "$PKG" >/dev/null 2>&1; then
  echo "app not running at end" >> "$OUT/errors.txt"
fi
grep -h -E "Total frames rendered|Janky frames" "$OUT/gfxinfo.txt" || true
grep -h -E "TOTAL PSS|TOTAL:" "$OUT/meminfo.txt" | head -2 || true
if [ -s "$OUT/errors.txt" ]; then
  log "errors found:"
  head -80 "$OUT/errors.txt"
  exit 1
fi
log "smoke test passed"
