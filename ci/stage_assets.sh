#!/usr/bin/env bash
# Prepares what the Flutter app bundles:
#   gravity-app/assets/web.zip                     engine + editor core + game player (served by the app)
#   gravity-app/android_overlay/assets/            player_template.apk + export signing key (for APK export)
#   bash ci/stage_assets.sh <player-template.apk> <export.p12>
set -euo pipefail
cd "$(dirname "$0")/.."
test -f web/engine/lib/three/three.module.js || { echo "web/engine/lib missing - run ci/fetch_libs.sh web/engine/lib"; exit 1; }
rm -f gravity-app/assets/web.zip
(cd web && zip -qr -9 ../gravity-app/assets/web.zip engine core player templates gamekit -x '*.DS_Store')
ls -la gravity-app/assets/web.zip
A=gravity-app/android_overlay/assets; rm -rf "$A"; mkdir -p "$A"
cp "$1" "$A/player_template.apk"
openssl pkcs12 -in "$2" -passin pass:gravity -nocerts -nodes | openssl pkcs8 -topk8 -nocrypt -outform DER -out "$A/export_key.pk8"
openssl pkcs12 -in "$2" -passin pass:gravity -clcerts -nokeys | openssl x509 -outform DER -out "$A/export_cert.der"
ls -la "$A"
