"""Numpy prototype of the liquid-glass lens shader, used to tune the look
against the reel before writing shaders/lens.frag. Same math as the GLSL."""
import os
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

FONTS = os.path.join(os.getcwd(), "assets", "fonts") + "/"  # run from the repo root
DPR = 2.0
W, H = 360, 780            # logical phone size
PW, PH = int(W * DPR), int(H * DPR)

BG_TOP = np.array([0xF3, 0xDC, 0xD1]) / 255.0
BG_BOT = np.array([0xF7, 0xE9, 0xE2]) / 255.0
INK = (0x3A, 0x32, 0x2D)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def background():
    y = np.linspace(0, 1, PH)[:, None, None]
    return (BG_TOP * (1 - y) + BG_BOT * y) * np.ones((PH, PW, 3))


def text_texture(px):
    """Transparent square texture with 'Meet Kabir' centred, premultiplied."""
    img = Image.new("RGBA", (px, px), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    size = int(px * 0.24)
    reg = ImageFont.truetype(FONTS + "InstrumentSerif-Regular.ttf", size)
    ita = ImageFont.truetype(FONTS + "InstrumentSerif-Italic.ttf", size)
    a, b = "Meet ", "Kabir"
    wa = d.textlength(a, font=reg)
    wb = d.textlength(b, font=ita)
    x = (px - (wa + wb)) / 2
    y = px / 2 + size * 0.33
    d.text((x, y), a, font=reg, fill=INK + (255,), anchor="ls")
    d.text((x + wa, y), b, font=ita, fill=INK + (255,), anchor="ls")
    t = np.asarray(img).astype(float) / 255.0
    t[..., :3] *= t[..., 3:4]
    return t


def sample(tex, uv):
    """Bilinear sample of a premultiplied texture; outside -> transparent."""
    n = tex.shape[0]
    x = uv[..., 0] * n - 0.5
    y = uv[..., 1] * n - 0.5
    x0 = np.floor(x).astype(int)
    y0 = np.floor(y).astype(int)
    fx = (x - x0)[..., None]
    fy = (y - y0)[..., None]
    out = np.zeros(uv.shape[:-1] + (4,))
    for dx, dy, w in ((0, 0, (1 - fx) * (1 - fy)), (1, 0, fx * (1 - fy)),
                      (0, 1, (1 - fx) * fy), (1, 1, fx * fy)):
        xi = np.clip(x0 + dx, 0, n - 1)
        yi = np.clip(y0 + dy, 0, n - 1)
        inside = ((x0 + dx >= 0) & (x0 + dx < n) & (y0 + dy >= 0) & (y0 + dy < n))[..., None]
        out += np.where(inside, tex[yi, xi], 0.0) * w
    return out


def refract_offset(n, eta):
    cosi = n[..., 2]
    k = 1.0 - eta * eta * (1.0 - cosi * cosi)
    coef = (eta * cosi - np.sqrt(np.maximum(k, 0.0)))[..., None]
    t = np.stack([np.zeros_like(cosi), np.zeros_like(cosi), -eta * np.ones_like(cosi)], -1) + coef * n
    return t[..., :2] / np.maximum(-t[..., 2:3], 0.25)


def lens(canvas, tex, cx, cy, R, frost, refract, disperse, iri, mag, content, span,
         stretch=(0.0, 0.0), quality=1.0, flat=2.6, thick=0.6):
    ys, xs = np.mgrid[0:PH, 0:PW]
    p = np.stack([(xs + 0.5) / DPR, (ys + 0.5) / DPR], -1)    # logical coords
    d = p - np.array([cx, cy])
    s = float(np.hypot(*stretch))
    dr = np.array(stretch) / s if s > 1e-4 else np.array([1.0, 0.0])
    pr = np.array([-dr[1], dr[0]])
    a = (d @ dr) / (1.0 + s)
    b = (d @ pr) / (1.0 - 0.45 * s)
    q = (a[..., None] * dr + b[..., None] * pr) / R
    r = np.linalg.norm(q, axis=-1)
    alpha = np.clip((1.0 - r) * R * DPR + 0.5, 0.0, 1.0)

    rr = np.minimum(r, 0.999)
    rk = rr ** flat
    h = (1.0 - rk) ** (1.0 / flat)
    slope = np.clip(rr ** (flat - 1.0) * np.maximum(1.0 - rk, 1e-4) ** (1.0 / flat - 1.0), 0.0, 8.0) * refract
    out_dir = q / np.maximum(r, 1e-4)[..., None]
    n = np.concatenate([out_dir * slope[..., None], np.ones_like(r)[..., None]], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)

    bg = canvas  # page colour behind the lens (uniform enough)

    def content_at(sq):
        uv = sq / (2.0 * span) + 0.5
        t = sample(tex, uv)
        return t[..., :3] * content + bg * (1.0 - t[..., 3:4] * content)

    if quality > 0.5:
        ch = []
        for i, shift in enumerate((-1.0, 0.0, 1.0)):
            eta = 1.0 / (1.5 + shift * 0.09 * disperse)
            sq = q * mag + refract_offset(n, eta) * thick
            ch.append(content_at(sq)[..., i])
        col = np.stack(ch, -1)
    else:
        sq = q * mag + refract_offset(n, 1.0 / 1.5) * thick
        col = content_at(sq)

    # Frost: milky glass, whiter where the glass is thick.
    white = np.ones(3)
    mw = (0.30 + 0.38 * h[..., None] + 0.10 * np.clip(-q[..., 1:2], 0, 1))
    milk = bg * (1 - mw) + white * mw
    
    col = col * (1 - frost) + milk * frost

    # Light from the top left.
    L = np.array([-0.45, -0.85, 0.75]); L /= np.linalg.norm(L)
    Hh = L + np.array([0, 0, 1.0]); Hh /= np.linalg.norm(Hh)
    spec = np.maximum((n * Hh).sum(-1), 0.0) ** 220 * 0.30
    col = col + spec[..., None] * (1 - 0.6 * frost)
    fres = (1.0 - n[..., 2]) ** 2.5
    top = np.clip(0.5 - q[..., 1] * 0.5, 0, 1)
    col = col * (1 - (fres * 0.16 * top)[..., None]) + (fres * 0.16 * top)[..., None]
    col = col * (1 - (0.08 * fres * np.maximum(q[..., 1], 0))[..., None])
    ring = smoothstep(0.955, 0.985, r) * (1 - smoothstep(0.985, 1.0, r))
    col = col * (1 - ring[..., None] * 0.28) + ring[..., None] * 0.28

    # Thin-film tint along the rim while the glass moves.
    band = smoothstep(0.80, 0.94, r) * (1 - smoothstep(0.97, 1.0, r)) * (0.35 + 0.65 * np.clip(q[..., 1] * 0.8 + 0.4, 0, 1))
    ang = np.arctan2(q[..., 1], q[..., 0])
    phase = np.array([0.0, 0.33, 0.67])
    iri_c = 0.5 + 0.5 * np.cos(2 * np.pi * (phase + (0.55 + r * 0.9 + q[..., 1] * 0.22 + q[..., 0] * 0.12)[..., None]))
    wgt = (band * iri * 0.75)[..., None]
    col = col * (1 - wgt) + iri_c * wgt

    col = np.clip(col, 0, 1)
    A = alpha[..., None]
    return canvas * (1 - A) + col * A


def shadow(canvas, cx, cy, R, strength=0.10):
    ys, xs = np.mgrid[0:PH, 0:PW]
    p = np.stack([(xs + 0.5) / DPR, (ys + 0.5) / DPR], -1)
    dist = np.linalg.norm(p - np.array([cx, cy + R * 0.10]), axis=-1) / (R * 1.12)
    a = (1 - smoothstep(0.75, 1.0, dist)) * strength
    return canvas * (1 - a[..., None]) + np.array([0.35, 0.22, 0.18]) * a[..., None]


def draw_text(img, text, size, y, italic_word=None, sans=False, color=INK, track=0):
    d = ImageDraw.Draw(img)
    if sans:
        f = ImageFont.truetype(FONTS + "InstrumentSans-Regular.ttf", int(size * DPR))
        w = d.textlength(text, font=f)
        d.text(((PW - w) / 2, y * DPR), text, font=f, fill=color, anchor="ls")
        return
    reg = ImageFont.truetype(FONTS + "InstrumentSerif-Regular.ttf", int(size * DPR))
    ita = ImageFont.truetype(FONTS + "InstrumentSerif-Italic.ttf", int(size * DPR))
    if italic_word:
        a = text
        wa = d.textlength(a, font=reg)
        wb = d.textlength(italic_word, font=ita)
        x = (PW - wa - wb) / 2
        d.text((x, y * DPR), a, font=reg, fill=color, anchor="ls")
        d.text((x + wa, y * DPR), italic_word, font=ita, fill=color, anchor="ls")
    else:
        w = d.textlength(text, font=reg)
        d.text(((PW - w) / 2, y * DPR), text, font=reg, fill=color, anchor="ls")


def to_img(arr):
    return Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8))


if __name__ == "__main__":
    tex = text_texture(768)
    span = 1.5
    shots = []

    # 1. Intro at rest: headline + milky dome.
    img = to_img(background())
    draw_text(img, "Twenty-three projects,", 30, 372)
    draw_text(img, "made from one phone", 30, 404)
    c = np.asarray(img).astype(float) / 255
    R = 0.48 * W
    c = shadow(c, W / 2, H - 0.11 * W + 4, R, 0.05)
    c = lens(c, tex, W / 2, H - 0.11 * W + 4, R, frost=1.0, refract=0.35, disperse=0, iri=0,
             mag=0.8, content=0, span=span)
    img = to_img(c)
    draw_text(img, "Swipe up to enter", 11, H - 64, sans=True, color=(0x8E, 0x81, 0x78))
    shots.append(img)

    # 2. Dome lifting: frost clearing, rim tint while it moves.
    img = to_img(background())
    draw_text(img, "Twenty-three projects,", 30, 372, color=(0x3A, 0x32, 0x2D, 140))
    c = np.asarray(img.convert("RGB")).astype(float) / 255
    R = 0.45 * W
    c = shadow(c, W * 0.52, H - 0.2 * W, R, 0.07)
    c = lens(c, tex, W * 0.52, H - 0.2 * W, R, frost=0.55, refract=0.7, disperse=0.6, iri=0.9,
             mag=0.8, content=0.0, span=span, stretch=(0.0, -0.06))
    shots.append(to_img(c))

    # 3. Dragging: clear glass carrying the name, rainbow edges.
    c = background()
    R = 0.36 * W
    cx, cy = W * 0.5, H * 0.62
    c = shadow(c, cx, cy, R, 0.09)
    c = lens(c, tex, cx, cy, R, frost=0.04, refract=1.0, disperse=1.0, iri=0.25,
             mag=0.78, content=1.0, span=span, stretch=(0.02, -0.04))
    shots.append(to_img(c))

    # 4. Docked above the headline.
    img = to_img(background())
    draw_text(img, "Meet ", 36, 0.52 * H, italic_word="Kabir")
    draw_text(img, "Horror games, open worlds", 18, 0.52 * H + 34, color=(0x6E, 0x62, 0x5A))
    draw_text(img, "and apps for Android", 18, 0.52 * H + 58, color=(0x6E, 0x62, 0x5A))
    c = np.asarray(img).astype(float) / 255
    R = 0.105 * W
    c = shadow(c, W / 2, 0.40 * H, R, 0.06)
    c = lens(c, tex, W / 2, 0.40 * H, R, frost=0.12, refract=0.9, disperse=0.4, iri=0.0,
             mag=0.8, content=0.0, span=span)
    shots.append(to_img(c))

    sheet = Image.new("RGB", (PW * 4 // 2 + 30, PH // 2), (40, 40, 40))
    for i, s in enumerate(shots):
        sheet.paste(s.resize((PW // 2, PH // 2), Image.LANCZOS), (i * (PW // 2 + 10), 0))
    sheet.save(sys.argv[1] if len(sys.argv) > 1 else "lens_sheet.png")
    print("ok")
