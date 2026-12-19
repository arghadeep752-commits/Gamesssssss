#!/usr/bin/env bash
# Builds a game APK with the editor's export code (ApkBuilder) and checks it with the Android SDK tools.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p logs build/exportcheck
JAR=$(find ~/.gradle/caches -name 'apksig-8.7.3.jar' | head -n 1)
test -n "$JAR" || { echo "apksig jar not found"; exit 1; }
SRC=editor-app/src/main/java/com/unimobile/editor
javac -d build/exportcheck -cp "$JAR" $SRC/ApkBuilder.java $SRC/AxmlPatcher.java ci/ExportCheck.java
node ci/make_game.mjs rollaball build/exportcheck/game
A=editor-app/src/main/assets
java -cp "build/exportcheck:$JAR" ExportCheck $A/player_template.apk build/exportcheck/game $A/export_key.pk8 $A/export_cert.der exported-test-game.apk | tee logs/export-check.txt
BT=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -n 1)
"$BT/apksigner" verify -v exported-test-game.apk | tee -a logs/export-check.txt
"$BT/zipalign" -c -P 4 4 exported-test-game.apk && echo "zipalign OK" | tee -a logs/export-check.txt
"$BT/aapt2" dump badging exported-test-game.apk | grep -E "package:|application-label|launchable" | tee -a logs/export-check.txt
"$BT/aapt2" dump badging exported-test-game.apk | grep -q "package: name='com.unimobile.testgame' versionCode='7' versionName='1.2.3'"
"$BT/aapt2" dump badging exported-test-game.apk | grep -q "application-label:'Roll A Ball Test'"
unzip -l exported-test-game.apk | grep -E "assets/(game/project.json|game/Assets|player/index|engine/engine)" | head -n 8 | tee -a logs/export-check.txt
echo "EXPORT CHECK PASSED" | tee -a logs/export-check.txt
