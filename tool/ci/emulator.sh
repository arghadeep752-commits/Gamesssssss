#!/bin/bash
# Installs the release build and uses it like a person would. See drive.py.
A=build/app/outputs/flutter-apk/app-x86_64-release.apk
timeout 240 adb install -r "$A" || exit 1
timeout 60 adb root; sleep 4; timeout 120 adb push kit/photos/p1027.jpg kit/photos/p1015.jpg kit/photos/iss.nef /sdcard/Pictures/
timeout 1300 python3 tool/ci/drive.py 2>&1 | tee logs/drive.txt; code=${PIPESTATUS[0]}
timeout 60 adb logcat -d > logs/logcat.txt
if grep -E "FATAL EXCEPTION|Fatal signal|E/flutter|E flutter" logs/logcat.txt; then exit 1; fi
exit $code
