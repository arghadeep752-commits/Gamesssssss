# Clean UI sprites for the shooter template's touch controls and HUD (drawn at 4x and downscaled).
import sys, math, os
from PIL import Image, ImageDraw, ImageFilter
out = sys.argv[1] if len(sys.argv) > 1 else '/tmp/ui'
os.makedirs(out, exist_ok=True)
S = 4
def canvas(w, h): return Image.new('RGBA', (w * S, h * S), (0, 0, 0, 0))
def save(img, name, w, h): img.resize((w, h), Image.LANCZOS).save(os.path.join(out, name))
W = (255, 255, 255, 255)
def ring(name, size, width, fill_alpha=0, outer=W):
    im = canvas(size, size); d = ImageDraw.Draw(im); r = size * S / 2; w = width * S
    if fill_alpha: d.ellipse([w / 2, w / 2, size * S - w / 2, size * S - w / 2], fill=(255, 255, 255, fill_alpha))
    d.ellipse([w / 2, w / 2, size * S - w / 2, size * S - w / 2], outline=outer, width=int(w))
    save(im, name, size, size)
def disc(name, size, alpha=255, inner_ring=False):
    im = canvas(size, size); d = ImageDraw.Draw(im); d.ellipse([0, 0, size * S - 1, size * S - 1], fill=(255, 255, 255, alpha))
    if inner_ring: d.ellipse([size * S * 0.18, size * S * 0.18, size * S * 0.82, size * S * 0.82], outline=(255, 255, 255, 255), width=int(3 * S))
    save(im, name, size, size)
ring('JoystickBase.png', 256, 6, fill_alpha=40)
disc('JoystickHandle.png', 128, 200)
disc('Button.png', 192, 255)
ring('ButtonRing.png', 192, 7, fill_alpha=0)
# crosshair: four ticks and a dot
im = canvas(64, 64); d = ImageDraw.Draw(im); c = 32 * S; g = 6 * S; L = 12 * S; t = 3 * S
for dx, dy in [(1, 0), (-1, 0), (0, 1), (0, -1)]:
    x0, y0 = c + dx * g, c + dy * g; x1, y1 = c + dx * (g + L), c + dy * (g + L)
    d.line([x0, y0, x1, y1], fill=(0, 0, 0, 160), width=t + 2 * S); d.line([x0, y0, x1, y1], fill=W, width=t)
d.ellipse([c - 3 * S, c - 3 * S, c + 3 * S, c + 3 * S], fill=W)
save(im, 'Crosshair.png', 64, 64)
# hit marker: diagonal ticks
im = canvas(64, 64); d = ImageDraw.Draw(im)
for sx, sy in [(1, 1), (-1, 1), (1, -1), (-1, -1)]:
    d.line([c + sx * 7 * S, c + sy * 7 * S, c + sx * 17 * S, c + sy * 17 * S], fill=W, width=4 * S)
save(im, 'HitMarker.png', 64, 64)
# icons (white on transparent)
def icon(name, draw):
    im = canvas(128, 128); d = ImageDraw.Draw(im); draw(d, 128 * S); save(im, name, 128, 128)
def bullet(d, s):
    w = s * 0.18; x = s / 2
    d.rounded_rectangle([x - w / 2, s * 0.36, x + w / 2, s * 0.86], radius=s * 0.02, fill=W)
    d.pieslice([x - w / 2, s * 0.14, x + w / 2, s * 0.58], 180, 360, fill=W)
    d.rectangle([x - w / 2 - s * 0.03, s * 0.78, x + w / 2 + s * 0.03, s * 0.86], fill=W)
icon('IconFire.png', bullet)
def target(d, s):
    c = s / 2; d.ellipse([c - s * 0.3, c - s * 0.3, c + s * 0.3, c + s * 0.3], outline=W, width=int(s * 0.06))
    for dx, dy in [(1, 0), (-1, 0), (0, 1), (0, -1)]: d.line([c + dx * s * 0.16, c + dy * s * 0.16, c + dx * s * 0.42, c + dy * s * 0.42], fill=W, width=int(s * 0.06))
    d.ellipse([c - s * 0.05, c - s * 0.05, c + s * 0.05, c + s * 0.05], fill=W)
icon('IconAim.png', target)
def jump(d, s):
    c = s / 2; d.polygon([(c, s * 0.18), (c + s * 0.26, s * 0.48), (c + s * 0.1, s * 0.48), (c + s * 0.1, s * 0.8), (c - s * 0.1, s * 0.8), (c - s * 0.1, s * 0.48), (c - s * 0.26, s * 0.48)], fill=W)
icon('IconJump.png', jump)
def reload(d, s):
    c = s / 2; r = s * 0.28; w = int(s * 0.075)
    d.arc([c - r, c - r, c + r, c + r], 40, 330, fill=W, width=w)
    a = math.radians(40); px, py = c + r * math.cos(a), c + r * math.sin(a)
    d.polygon([(px + s * 0.12, py - s * 0.02), (px - s * 0.1, py - s * 0.06), (px + s * 0.02, py + s * 0.14)], fill=W)
icon('IconReload.png', reload)
def heart(d, s):
    c = s / 2; r = s * 0.17
    d.ellipse([c - 2 * r, s * 0.25, c, s * 0.25 + 2 * r], fill=W); d.ellipse([c, s * 0.25, c + 2 * r, s * 0.25 + 2 * r], fill=W)
    d.polygon([(c - 2 * r + s * 0.01, s * 0.25 + r * 1.15), (c + 2 * r - s * 0.01, s * 0.25 + r * 1.15), (c, s * 0.82)], fill=W)
icon('IconHealth.png', heart)
def ammo(d, s):
    for i, x in enumerate([0.3, 0.5, 0.7]):
        w = s * 0.13; X = s * x
        d.rounded_rectangle([X - w / 2, s * 0.4, X + w / 2, s * 0.82], radius=s * 0.02, fill=W); d.pieslice([X - w / 2, s * 0.22, X + w / 2, s * 0.58], 180, 360, fill=W)
icon('IconAmmo.png', ammo)
# rounded panel (9-slice friendly) and a soft vignette for the damage flash
im = canvas(64, 64); d = ImageDraw.Draw(im); d.rounded_rectangle([0, 0, 64 * S - 1, 64 * S - 1], radius=14 * S, fill=W); save(im, 'RoundedPanel.png', 64, 64)
v = Image.new('L', (256, 256), 0); dv = ImageDraw.Draw(v)
for i in range(128):
    a = int(255 * (i / 128) ** 2.2); dv.ellipse([i * 0.6, i * 0.6, 256 - i * 0.6, 256 - i * 0.6], outline=255 - a)
v = v.filter(ImageFilter.GaussianBlur(6)); vig = Image.new('RGBA', (256, 256), (255, 255, 255, 0)); vig.putalpha(v); vig.save(os.path.join(out, 'Vignette.png'))
# soft particle (round, for muzzle flash, sparks and smoke)
p = Image.new('L', (64, 64), 0); dp = ImageDraw.Draw(p)
for i in range(32): dp.ellipse([i, i, 63 - i, 63 - i], fill=int(255 * (i / 32) ** 1.6))
pp = Image.new('RGBA', (64, 64), (255, 255, 255, 0)); pp.putalpha(p.filter(ImageFilter.GaussianBlur(1.5))); pp.save(os.path.join(out, 'SoftParticle.png'))
print('ok')
