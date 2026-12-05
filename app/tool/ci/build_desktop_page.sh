#!/usr/bin/env bash
# Builds assets/desktop/desktop.html: the Cloud PC desktop page
# (system/rootfs/opt/novnc-cloudpc) with the noVNC core bundled and the CSS
# inlined, so the app shows its own up-to-date controls and only needs the
# PC for the VNC connection itself.
set -euo pipefail

NOVNC_VERSION="${NOVNC_VERSION:-1.6.0}"
APP_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
SRC="$APP_DIR/../system/rootfs/opt/novnc-cloudpc"
OUT="$APP_DIR/assets/desktop/desktop.html"
work="$(mktemp -d)"

curl -fsSL --retry 5 "https://github.com/novnc/noVNC/archive/refs/tags/v${NOVNC_VERSION}.tar.gz" \
  | tar -xz -C "$work" --strip-components=1
cp "$SRC/cloudpc.js" "$work/cloudpc.js"
(cd "$work" && npx --yes esbuild@0.25 cloudpc.js --bundle --format=esm --target=es2022 --minify --outfile=bundle.js)

python3 - "$SRC" "$work/bundle.js" "$OUT" <<'EOF'
import sys
src, bundle, out = sys.argv[1:4]
html = open(f"{src}/cloudpc.html", encoding="utf-8").read()
css = open(f"{src}/cloudpc.css", encoding="utf-8").read()
js = open(bundle, encoding="utf-8").read().replace("</script", "<\\/script")
link = '<link rel="stylesheet" href="cloudpc.css">'
script = '<script type="module" src="cloudpc.js"></script>'
for needle in (link, script, "<!--CPC_CONFIG-->"):
    assert needle in html, f"missing {needle!r} in cloudpc.html"
html = html.replace(link, "<style>\n" + css + "\n</style>").replace("<!--CPC_INLINE_CSS-->", "")
html = html.replace(script, '<script type="module">\n' + js + "\n</script>")
open(out, "w", encoding="utf-8").write(html)
print(f"wrote {out} ({len(html) // 1024} KB)")
EOF
rm -rf "$work"
