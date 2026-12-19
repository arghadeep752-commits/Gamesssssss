#!/usr/bin/env bash
# Downloads the open-source libraries Uni Mobile is built on (three.js r160 for rendering,
# cannon-es for physics) and copies only the files the engine imports into web/engine/lib.
set -euo pipefail
DEST="${1:-web/engine/lib}"
TMP="$(mktemp -d)"
(
  cd "$TMP"
  npm init -y >/dev/null
  npm install --no-audit --no-fund three@0.160.0 cannon-es@0.20.0 >/dev/null
)
T="$TMP/node_modules/three"
mkdir -p "$DEST/three/addons/controls" "$DEST/three/addons/loaders" "$DEST/three/addons/utils" \
         "$DEST/three/addons/curves" "$DEST/three/addons/libs"
cp "$T/build/three.module.js" "$DEST/three/"
cp "$T/examples/jsm/controls/OrbitControls.js" "$T/examples/jsm/controls/TransformControls.js" "$DEST/three/addons/controls/"
for f in GLTFLoader OBJLoader MTLLoader FBXLoader TGALoader; do cp "$T/examples/jsm/loaders/$f.js" "$DEST/three/addons/loaders/"; done
cp "$T/examples/jsm/utils/BufferGeometryUtils.js" "$T/examples/jsm/utils/SkeletonUtils.js" "$DEST/three/addons/utils/"
cp "$T/examples/jsm/curves/NURBSCurve.js" "$T/examples/jsm/curves/NURBSUtils.js" "$DEST/three/addons/curves/"
cp "$T/examples/jsm/libs/fflate.module.js" "$DEST/three/addons/libs/"
cp "$TMP/node_modules/cannon-es/dist/cannon-es.js" "$DEST/"
cp "$T/LICENSE" "$DEST/three/LICENSE.txt"
cp "$TMP/node_modules/cannon-es/LICENSE" "$DEST/cannon-es-LICENSE.txt"
rm -rf "$TMP"
du -sh "$DEST"
# addons import the bare specifier 'three'; point them at the local file so no import map is needed
find "$DEST/three/addons" -name '*.js' -exec sed -i -E "s#from 'three'#from '../../three.module.js'#g" {} +
