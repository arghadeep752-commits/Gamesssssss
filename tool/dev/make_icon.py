"""App icon: the letter U as a photographic step wedge, light falling off from white to graphite."""
import math, os, sys
from PIL import Image, ImageDraw
def draw(S, k, bg):
    q = 4; im = Image.new('RGBA', (S * q, S * q), bg); d = ImageDraw.Draw(im); N = S * q; cx = N / 2; R = N * .27 * k; w = N * .145 * k; top = N / 2 - N * .30 * k; cy = N / 2 + N * .045 * k
    tones = [255, 226, 196, 166, 137, 109, 82]; gap = N * .010 * k; L = cy - top; arc = math.pi * R; total = 2 * L + arc; seg = total / len(tones)
    def pt(s, o):  # point at distance s along the U, offset o across it
        if s < L: return (cx - R + o * -1, top + s)
        if s < L + arc: a = math.pi - (s - L) / R; return (cx + (R + o) * math.cos(a), cy + (R + o) * math.sin(a))
        return (cx + R + o, cy - (s - L - arc))
    for i, t in enumerate(tones):
        a, b = i * seg + (gap / 2 if i else 0), (i + 1) * seg - (gap / 2 if i < len(tones) - 1 else 0); n = 60; p = [pt(a + (b - a) * j / n, w / 2) for j in range(n + 1)] + [pt(b - (b - a) * j / n, -w / 2) for j in range(n + 1)]; d.polygon(p, fill=(t, t, t, 255))
    return im.resize((S, S), Image.LANCZOS)
res = sys.argv[1]
for n, s in (('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)):
    os.makedirs(f'{res}/mipmap-{n}', exist_ok=True); draw(s, 1.18, (29, 29, 29, 255)).save(f'{res}/mipmap-{n}/ic_launcher.png'); draw(int(s * 2.25), .80, (0, 0, 0, 0)).save(f'{res}/mipmap-{n}/ic_foreground.png')
if len(sys.argv) > 2: draw(512, 1.18, (29, 29, 29, 255)).save(sys.argv[2])
