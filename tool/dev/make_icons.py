#!/usr/bin/env python3
"""Draws the launcher icons: an italic K on blush paper under the glass lens,
the same lens as shaders/lens.frag (same math as tool/dev/lens_proto.py).

Writes android_overlay/res/mipmap-*/ic_launcher*.png. Run from the repository
root:  python3 tool/dev/make_icons.py
"""
import os

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.getcwd()
RES = os.path.join(ROOT, "android_overlay", "res")
FONT = os.path.join(ROOT, "assets", "fonts", "InstrumentSerif-Italic.ttf")
S = 1024
TOP = np.array([0xF3, 0xDC, 0xD1]) / 255.0
BOT = np.array([0xF7, 0xEA, 0xE3]) / 255.0
INK = (0x2B, 0x24, 0x20)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def glyph_layer(size, letter, px, cx, cy):
    """Premultiplied RGBA of a letter centred on (cx, cy)."""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    font = ImageFont.truetype(FONT, px)
    d.text((cx, cy), letter, font=font, fill=INK + (255,), anchor="mm")
    a = np.asarray(img).astype(float) / 255.0
    a[..., :3] *= a[..., 3:4]
    return a


def sample(tex, x, y):
    n = tex.shape[0]
    x0 = np.floor(x - 0.5).astype(int)
    y0 = np.floor(y - 0.5).astype(int)
    fx = (x - 0.5 - x0)[..., None]
    fy = (y - 0.5 - y0)[..., None]
    out = np.zeros(x.shape + (4,))
    for dx, dy, w in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)), (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
        xi = np.clip(x0 + dx, 0, n - 1)
        yi = np.clip(y0 + dy, 0, n - 1)
        out += tex[yi, xi] * w
    return out


def refract_offset(n, eta):
    cosi = n[..., 2]
    k = 1.0 - eta * eta * (1.0 - cosi * cosi)
    coef = (eta * cosi - np.sqrt(np.maximum(k, 0.0)))[..., None]
    t = np.stack([np.zeros_like(cosi), np.zeros_like(cosi), -eta * np.ones_like(cosi)], -1) + coef * n
    return t[..., :2] / np.maximum(-t[..., 2:3], 0.25)


def icon(size):
    ys, xs = np.mgrid[0:size, 0:size] + 0.5
    bg = TOP + (BOT - TOP) * (ys / size)[..., None]
    k = glyph_layer(size, "K", int(size * 0.31), size * 0.49, size * 0.505)
    base = k[..., :3] + bg * (1 - k[..., 3:4])

    # The lens sits over the letter and carries it, like the app's dome.
    cx, cy, R = size * 0.5, size * 0.5, size * 0.28
    q = np.stack([(xs - cx) / R, (ys - cy) / R], -1)
    r = np.linalg.norm(q, axis=-1)
    alpha = np.clip((1 - r) * R + 0.5, 0, 1)
    flat = 2.6
    rr = np.minimum(r, 0.999)
    rk = rr ** flat
    h = (1 - rk) ** (1 / flat)
    slope = np.clip(rr ** (flat - 1) * np.maximum(1 - rk, 1e-4) ** (1 / flat - 1), 0, 8)
    out = q / np.maximum(r, 1e-4)[..., None]
    n = np.concatenate([out * slope[..., None], np.ones_like(r)[..., None]], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    chans = []
    for i, shift in enumerate((-1.0, 0.0, 1.0)):
        eta = 1 / (1.5 + shift * 0.09)
        sq = q * 0.80 + refract_offset(n, eta) * 0.6
        sx = cx + sq[..., 0] * R
        sy = cy + sq[..., 1] * R
        t = sample(k, sx, sy)
        bgs = TOP + (BOT - TOP) * np.clip(sy / size, 0, 1)[..., None]
        chans.append((t[..., :3] + bgs * (1 - t[..., 3:4]))[..., i])
    col = np.stack(chans, -1)
    mw = 0.30 + 0.38 * h[..., None]
    col = col * (1 - 0.06) + (bg * (1 - mw) + mw) * 0.06
    L = np.array([-0.45, -0.85, 0.75]); L /= np.linalg.norm(L)
    H = L + np.array([0, 0, 1.0]); H /= np.linalg.norm(H)
    col = col + (np.maximum((n * H).sum(-1), 0) ** 220 * 0.14)[..., None]
    fres = np.maximum(1 - n[..., 2], 0) ** 2.5
    top = np.clip(0.5 - q[..., 1] * 0.5, 0, 1)
    col = col * (1 - (fres * 0.16 * top)[..., None]) + (fres * 0.16 * top)[..., None]
    col = col * (1 - (0.08 * fres * np.maximum(q[..., 1], 0))[..., None])
    ring = smoothstep(0.955, 0.985, r) * (1 - smoothstep(0.985, 1.0, r))
    col = col * (1 - ring[..., None] * 0.3) + ring[..., None] * 0.3

    # Soft contact shadow under the lens.
    dist = np.hypot(xs - cx, ys - (cy + R * 0.10)) / (R * 1.12)
    sh = (1 - smoothstep(0.75, 1.0, dist)) * 0.10 * (1 - alpha)
    base = base * (1 - sh[..., None]) + np.array([0.35, 0.22, 0.18]) * sh[..., None]
    A = alpha[..., None]
    rgb = base * (1 - A) + np.clip(col, 0, 1) * A
    return Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8), "RGB")


def monochrome(size):
    """White K and lens ring on transparent, for Android 13 themed icons."""
    img = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(img)
    font = ImageFont.truetype(FONT, int(size * 0.31 / 0.8))
    d.text((size * 0.49, size * 0.505), "K", font=font, fill=255, anchor="mm")
    cx, cy, R = size * 0.5, size * 0.5, size * 0.28
    w = max(2, int(size * 0.018))
    d.ellipse([cx - R, cy - R, cx + R, cy + R], outline=255, width=w)
    rgba = Image.new("RGBA", (size, size), (255, 255, 255, 0))
    rgba.putalpha(img)
    return rgba


def main():
    big = icon(S)
    os.makedirs(os.path.join(ROOT, "design"), exist_ok=True)
    big.save(os.path.join(ROOT, "design", "icon-1024.png"))
    mono = monochrome(S)
    legacy = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
    for dens, px in legacy.items():
        folder = os.path.join(RES, f"mipmap-{dens}")
        os.makedirs(folder, exist_ok=True)
        fg = px * 108 // 48
        big.resize((fg, fg), Image.LANCZOS).save(os.path.join(folder, "ic_launcher_foreground.png"))
        mono.resize((fg, fg), Image.LANCZOS).save(os.path.join(folder, "ic_launcher_monochrome.png"))
        # Legacy launchers: the middle of the full-bleed art, square with soft corners and round.
        crop = big.crop((int(S * 0.13), int(S * 0.13), int(S * 0.87), int(S * 0.87))).resize((px, px), Image.LANCZOS)
        mask = Image.new("L", (px * 4, px * 4), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, px * 4 - 1, px * 4 - 1], radius=px * 4 * 0.22, fill=255)
        square = crop.copy()
        square.putalpha(mask.resize((px, px), Image.LANCZOS))
        square.save(os.path.join(folder, "ic_launcher.png"))
        mask = Image.new("L", (px * 4, px * 4), 0)
        ImageDraw.Draw(mask).ellipse([0, 0, px * 4 - 1, px * 4 - 1], fill=255)
        rnd = crop.copy()
        rnd.putalpha(mask.resize((px, px), Image.LANCZOS))
        rnd.save(os.path.join(folder, "ic_launcher_round.png"))
    print("icons written")


if __name__ == "__main__":
    main()
