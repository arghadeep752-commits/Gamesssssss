#!/bin/bash
# Installs the release build, opens photos from another app, and records what happens on screen.
set -u
A=build/app/outputs/flutter-apk/app-x86_64-release.apk
adb install -r "$A" || exit 1
adb root > /dev/null; sleep 3; adb push kit/photos /sdcard/Pictures/ > /dev/null
shot() { adb exec-out screencap -p > "shots/$1.png"; }
adb logcat -c; adb shell am start -W -n app.ujaas/.MainActivity; sleep 6; shot 01-library
for f in p1015 p1027; do adb shell content call --method scan_volume --uri content://media --arg external_primary > /dev/null 2>&1; id=$(adb shell content query --uri content://media/external/images/media --projection _id:_display_name | grep "$f.jpg" | sed 's/.*_id=\([0-9]*\).*/\1/' | head -1); adb shell am start -W -a android.intent.action.SEND -t image/jpeg --eu android.intent.extra.STREAM content://media/external/images/media/$id --grant-read-uri-permission -n app.ujaas/.MainActivity; sleep 14; shot "02-editor-$f"; adb shell input keyevent BACK; sleep 5; done
shot 03-library-with-photos
adb logcat -d > logs/logcat.txt; adb shell pidof app.ujaas > /dev/null || { echo 'the app is not running'; exit 1; }
if grep -E "FATAL EXCEPTION|Fatal signal|E/flutter" logs/logcat.txt; then exit 1; fi
