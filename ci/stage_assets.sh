#!/usr/bin/env bash
# Copies the web engine/editor/player into the Android apps' assets.
#   bash ci/stage_assets.sh player
#   bash ci/stage_assets.sh editor <player-template.apk> <export.p12>
set -euo pipefail
cd "$(dirname "$0")/.."
test -f web/engine/lib/three.module.js || { echo "web/engine/lib missing - run ci/fetch_libs.sh web/engine/lib"; exit 1; }
case "$1" in
  player)
    A=player-app/src/main/assets; rm -rf "$A"; mkdir -p "$A"
    cp -r web/engine "$A/engine"; cp -r web/player "$A/player"
    rm -rf "$A/engine/lib/LICENSES" 2>/dev/null || true
    ;;
  editor)
    A=editor-app/src/main/assets; rm -rf "$A"; mkdir -p "$A"
    cp -r web/engine "$A/engine"; cp -r web/editor "$A/editor"
    cp "$2" "$A/player_template.apk"
    openssl pkcs12 -in "$3" -passin pass:unimobile -nocerts -nodes | openssl pkcs8 -topk8 -nocrypt -outform DER -out "$A/export_key.pk8"
    openssl pkcs12 -in "$3" -passin pass:unimobile -clcerts -nokeys | openssl x509 -outform DER -out "$A/export_cert.der"
    ls -la "$A"
    ;;
  *) echo "usage: stage_assets.sh player|editor ..."; exit 1;;
esac
du -sh "$A"
