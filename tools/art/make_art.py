#!/usr/bin/env python3
"""Draws the Cloud PC wallpaper and app icons (run from the repo root)."""
import math, os, subprocess
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.getcwd()

def font(size, bold=True):
    for path in ["/usr/share/fonts/truetype/google-fonts/DMSans[opsz,wght].ttf",
                 "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]:
        if os.path.exists(path):
            try:
                f = ImageFont.truetype(path, size)
                try:
                    f.set_variation_by_axes([14, 700 if bold else 400])
                except Exception:
                    pass
                return f
            except Exception:
                continue
    return ImageFont.load_default()

def wallpaper(path, w=1920, h=1080):
    img = Image.new("RGB", (w, h))
    px = img.load()
    top, bottom = (9, 14, 30), (16, 38, 72)
    for y in range(h):
        t = y / (h - 1)
        for x in range(w):
            s = x / (w - 1)
            k = min(1.0, 0.75 * t + 0.25 * s)
            px[x, y] = tuple(int(top[i] + (bottom[i] - top[i]) * k) for i in range(3))
    glow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    g = ImageDraw.Draw(glow)
    for cx, cy, r, col in [(1500, 260, 420, (59, 130, 246, 70)), (380, 900, 520, (34, 211, 238, 45)),
                           (1180, 980, 300, (99, 102, 241, 50))]:
        g.ellipse([cx - r, cy - r, cx + r, cy + r], fill=col)
    glow = glow.filter(ImageFilter.GaussianBlur(140))
    img = Image.alpha_composite(img.convert("RGBA"), glow)
    lines = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(lines)
    for i in range(14):
        y0 = 120 + i * 70
        pts = [(x, y0 + 40 * math.sin(x / 260 + i * 0.6)) for x in range(0, w + 40, 40)]
        d.line(pts, fill=(140, 190, 255, 14), width=2)
    img = Image.alpha_composite(img, lines)
    d = ImageDraw.Draw(img)
    f1, f2 = font(54), font(22, bold=False)
    d.text((w - 90, h - 330), "Cloud PC", font=f1, fill=(232, 240, 255, 230), anchor="rs")
    d.text((w - 92, h - 292), "Your PC, inside your phone", font=f2, fill=(170, 195, 235, 200), anchor="rs")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.convert("RGB").save(path, optimize=True)

ICON_SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#2563eb"/><stop offset="1" stop-color="#06b6d4"/>
    </linearGradient>
    <linearGradient id="scr" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0b1730"/><stop offset="1" stop-color="#132a52"/>
    </linearGradient>
  </defs>
  {BG}
  <g transform="translate(256 262)">
    <rect x="-150" y="-112" width="300" height="196" rx="22" fill="#ffffff"/>
    <rect x="-132" y="-94" width="264" height="160" rx="12" fill="url(#scr)"/>
    <path d="M-34 32 h86 a34 34 0 0 0 0-68 a46 46 0 0 0-88-10 a30 30 0 0 0-2 78z" fill="#7dd3fc"/>
    <rect x="-26" y="84" width="52" height="34" fill="#ffffff"/>
    <rect x="-82" y="114" width="164" height="22" rx="11" fill="#ffffff"/>
  </g>
</svg>"""

def render(svg, size, out):
    os.makedirs(os.path.dirname(out), exist_ok=True)
    tmp = out + ".svg"
    with open(tmp, "w") as f:
        f.write(svg)
    subprocess.run(["rsvg-convert", "-w", str(size), "-h", str(size), tmp, "-o", out], check=True)
    os.remove(tmp)

def icons():
    full = ICON_SVG.replace("{BG}", '<rect width="512" height="512" rx="112" fill="url(#bg)"/>')
    # Adaptive icon foreground: artwork inside the 66% safe zone, transparent background.
    fg = ICON_SVG.replace("{BG}", "").replace('<g transform="translate(256 262)">',
                                              '<g transform="translate(256 262) scale(0.62)">')
    render(full, 512, f"{ROOT}/app/assets/icon.png")
    res = f"{ROOT}/app/android_overlay/res"
    for name, px in [("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)]:
        render(full, px, f"{res}/mipmap-{name}/ic_launcher.png")
    for name, px in [("mdpi", 108), ("hdpi", 162), ("xhdpi", 216), ("xxhdpi", 324), ("xxxhdpi", 432)]:
        render(fg, px, f"{res}/mipmap-{name}/ic_launcher_foreground.png")
    # Status bar icon: white silhouette.
    mono = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><g fill="#fff">
      <path d="M3 4h18a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-7v2h3v2H7v-2h3v-2H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zm1 2v9h16V6z"/>
      <path d="M9.5 13.5h5.2a2 2 0 0 0 0-4 2.7 2.7 0 0 0-5.2-.6 1.8 1.8 0 0 0 0 4.6z"/></g></svg>"""
    for name, px in [("mdpi", 24), ("hdpi", 36), ("xhdpi", 48), ("xxhdpi", 72), ("xxxhdpi", 96)]:
        render(mono, px, f"{res}/drawable-{name}/ic_stat_cloudpc.png")

if __name__ == "__main__":
    wallpaper(f"{ROOT}/system/rootfs/usr/share/backgrounds/cloudpc/wallpaper.png")
    icons()
    print("art done")
