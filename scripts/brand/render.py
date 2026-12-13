#!/usr/bin/env python3
"""Render Gitazen's app icons, splash and store graphics from the brand emblem.

Usage: python3 scripts/brand/render.py   (needs rsvg-convert; fonts from assets/fonts)
"""
import os, re, shutil, subprocess, tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'assets', 'images')
STORE = os.path.join(ROOT, 'store')
os.makedirs(OUT, exist_ok=True)
os.makedirs(STORE, exist_ok=True)

DEFS = '''<defs>
  <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#F0D9A0"/><stop offset="0.55" stop-color="#D4AE63"/><stop offset="1" stop-color="#A97F37"/>
  </linearGradient>
  <linearGradient id="flame" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#FFE6B0"/><stop offset="0.5" stop-color="#F0B45C"/><stop offset="1" stop-color="#D0782E"/>
  </linearGradient>
  <radialGradient id="night" cx="0.5" cy="0.46" r="0.62">
    <stop offset="0" stop-color="#1C2C4A"/><stop offset="0.55" stop-color="#111D33"/><stop offset="1" stop-color="#0B1424"/>
  </radialGradient>
  <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
    <stop offset="0" stop-color="#F0B45C" stop-opacity="0.28"/><stop offset="0.6" stop-color="#F0B45C" stop-opacity="0.06"/><stop offset="1" stop-color="#F0B45C" stop-opacity="0"/>
  </radialGradient>
</defs>'''

# Lotus + flame in a 512 unit box (bbox ≈ x 104–408, y 132–402).
LOTUS = '''<g fill="{gold}">
  <path d="M248 344 C188 346 132 312 104 248 C160 244 222 280 248 344 Z"/>
  <path d="M264 344 C324 346 380 312 408 248 C352 244 290 280 264 344 Z"/>
  <path d="M246 338 C204 322 172 276 170 210 C212 228 242 276 246 338 Z"/>
  <path d="M266 338 C308 322 340 276 342 210 C300 228 270 276 266 338 Z"/>
  <path d="M150 366 C206 384 306 384 362 366" fill="none" stroke="{gold}" stroke-width="9" stroke-linecap="round"/>
  <path d="M196 394 C236 402 276 402 316 394" fill="none" stroke="{gold}" stroke-width="7" stroke-linecap="round" opacity="{wave2}"/>
</g>
<path d="M256 340 C220 300 214 226 256 132 C298 226 292 300 256 340 Z" fill="{flame}"/>'''
HIGHLIGHT = '<path d="M256 304 C240 282 238 242 256 200 C274 242 272 282 256 304 Z" fill="#FFF3D6" opacity="0.55"/>'
RING = '<circle cx="256" cy="256" r="196" fill="none" stroke="{gold}" stroke-width="7"/>'


def mark(color=None, ring=True, highlight=True):
    gold = color or 'url(#gold)'
    flame = color or 'url(#flame)'
    s = (RING.format(gold=gold) if ring else '') + LOTUS.format(gold=gold, flame=flame, wave2='1' if color else '0.8')
    if highlight and not color:
        s += HIGHLIGHT
    return s


def place(inner, size, scale, cx=256, cy=256):
    """Scale a 512-unit drawing by `scale` (px per unit) and centre (cx, cy) on a size×size canvas."""
    tx = size / 2 - cx * scale
    ty = size / 2 - cy * scale
    return f'<g transform="translate({tx:.2f} {ty:.2f}) scale({scale:.4f})">{inner}</g>'


def svg(w, h, body):
    return f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}">{DEFS}{body}</svg>'


def render(name, content, w, h=None, out=OUT):
    h = h or w
    with tempfile.NamedTemporaryFile('w', suffix='.svg', delete=False) as f:
        f.write(content)
    path = os.path.join(out, name)
    subprocess.run(['rsvg-convert', '-w', str(w), '-h', str(h), '-o', path, f.name], check=True)
    os.unlink(f.name)
    print('wrote', os.path.relpath(path, ROOT))


LOTUS_CY = 267  # vertical centre of the lotus without the ring

# 1. Legacy / store icon: night background, glow, full emblem.
icon_body = '<rect width="1024" height="1024" fill="url(#night)"/>' \
    '<circle cx="512" cy="500" r="330" fill="url(#glow)"/>' + place(mark(), 1024, 1.72)
render('icon.png', svg(1024, 1024, icon_body), 1024)
render('icon-512.png', svg(1024, 1024, icon_body), 512, out=STORE)

# 2. Adaptive icon: background layer + lotus foreground inside the 66% safe zone.
render('adaptive-icon-bg.png', svg(1024, 1024, '<rect width="1024" height="1024" fill="url(#night)"/><circle cx="512" cy="512" r="300" fill="url(#glow)"/>'), 1024)
render('adaptive-icon.png', svg(1024, 1024, place(mark(ring=False), 1024, 1.42, cy=LOTUS_CY)), 1024)
render('adaptive-icon-mono.png', svg(1024, 1024, place(mark('#FFFFFF', ring=False), 1024, 1.42, cy=LOTUS_CY)), 1024)

# 3. Splash: full emblem on transparent, centred.
render('splash-icon.png', svg(1024, 1024, place(mark(), 1024, 1.9)), 1024)

# 4. Notification small icon: white silhouette, alpha only.
render('notification-icon.png', svg(96, 96, place(mark('#FFFFFF', ring=False), 96, 0.27, cy=LOTUS_CY)), 96)

# 5. Favicon for web export.
render('favicon.png', svg(64, 64, '<rect width="64" height="64" rx="14" fill="#0B1424"/>' + place(mark(ring=False), 64, 0.17, cy=LOTUS_CY)), 64)

# 6. Play Store feature graphic 1024×500.
fg = '<rect width="1024" height="500" fill="url(#night)"/>' \
     '<circle cx="250" cy="250" r="240" fill="url(#glow)"/>' \
     '<g transform="translate(250 250)">' + place(mark(), 0, 0.82) + '</g>' \
     '<text x="470" y="238" font-family="Cormorant Garamond SemiBold" font-size="104" fill="#F3E6C8">Gitazen</text>' \
     '<text x="474" y="300" font-family="Literata" font-style="italic" font-size="30" fill="#D4AE63">The Bhagavad Gita, beautifully</text>' \
     '<text x="474" y="344" font-family="Mukta" font-size="24" fill="#AFB8CB" letter-spacing="1">700 verses · listen · learn · reflect</text>'
render('feature-graphic.png', svg(1024, 500, fg), 1024, 500, out=STORE)
