#!/bin/sh
# Vercel build: fetch the published GML Cloud APK from GitHub Releases,
# verify it, and prepare web images from the app's own logo and icon.
set -e
APK_URL="https://github.com/arghadeep752-commits/Gamesssssss/releases/download/gml-cloud-v1.0.5/GML-Cloud-1.0.5.apk"
APK_SHA256="516e196825e0019b9912dcfffa6d52219c3fde4497cdb5b3511eca7a4988d5ca"
OUT="public/download/GML-Cloud-1.0.5.apk"

mkdir -p public/download public/assets
curl -fsSL --retry 4 --retry-delay 3 -o "$OUT" "$APK_URL"
echo "$APK_SHA256  $OUT" | sha256sum -c -
ls -l "$OUT"

python3 build_assets.py "$OUT" public/assets
ls -l public/assets
