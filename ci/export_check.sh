#!/usr/bin/env bash
# Builds a game APK with the app's export code (ApkBuilder, same as on the phone) and checks it.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p logs build/exportcheck
JAR=$(find ~/.gradle/caches -name 'apksig-8.7.3.jar' | head -n 1)
test -n "$JAR" || { echo "apksig jar not found"; exit 1; }
SRC=gravity-app/android_overlay/java/com/gravity/gamemaker
javac -d build/exportcheck -cp "$JAR" $SRC/ApkBuilder.java $SRC/AxmlPatcher.java ci/ExportCheck.java
node ci/make_game.mjs tps build/exportcheck/game
A=gravity-app/android_overlay/assets
java -cp "build/exportcheck:$JAR" ExportCheck $A/player_template.apk build/exportcheck/game $A/export_key.pk8 $A/export_cert.der exported-test-game.apk "Third Person Shooter" Landscape | tee logs/export-check.txt
BT=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -n 1)
"$BT/apksigner" verify -v exported-test-game.apk | tee -a logs/export-check.txt
"$BT/zipalign" -c -P 4 4 exported-test-game.apk && echo "zipalign OK" | tee -a logs/export-check.txt
"$BT/aapt2" dump badging exported-test-game.apk | grep -E "package:|application-label|launchable" | tee -a logs/export-check.txt
"$BT/aapt2" dump badging exported-test-game.apk | grep -q "package: name='com.gravity.testgame'"
"$BT/aapt2" dump badging exported-test-game.apk | grep -q "versionCode='7' versionName='1.2.3'"
"$BT/aapt2" dump badging exported-test-game.apk | grep -q "application-label:'Third Person Shooter'"
"$BT/aapt2" dump xmltree --file AndroidManifest.xml exported-test-game.apk | grep -i "screenOrientation" | tee -a logs/export-check.txt
"$BT/aapt2" dump xmltree --file AndroidManifest.xml exported-test-game.apk | grep -i "screenOrientation" | grep -Eq "\)=(6|0x6|0x00000006)\b"
unzip -l exported-test-game.apk | grep -E "assets/(game/project.json|game/Assets|player/index|engine/engine)" | head -n 8 | tee -a logs/export-check.txt
for f in Assets/Scenes/Arena.unity Assets/Models/Characters/Player.glb Assets/Prefabs/Enemy.prefab Assets/Audio/Shot.wav; do unzip -l exported-test-game.apk | grep -q "assets/game/$f" || { echo "missing $f in the game APK"; exit 1; }; done
echo "EXPORT CHECK PASSED" | tee -a logs/export-check.txt
