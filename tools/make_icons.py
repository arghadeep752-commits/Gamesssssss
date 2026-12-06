#!/usr/bin/env python3
"""Draws the game's minimal white UI icons (game/ui/icons/*.png).

Every icon is drawn on a 160-unit grid at 4x and scaled down, so edges stay smooth.
    python3 tools/make_icons.py [out dir]
"""
import math
import os
import sys

from PIL import Image, ImageDraw

S = 4                      # supersampling
G = 160                    # design grid
OUT_PX = 192
W = (255, 255, 255, 255)
CLEAR = (0, 0, 0, 0)


class Pen:
    def __init__(self):
        self.im = Image.new("RGBA", (G * S, G * S), CLEAR)
        self.d = ImageDraw.Draw(self.im)

    def p(self, x, y):
        return (x * S, y * S)

    def line(self, pts, w=10, c=W):
        pts = [self.p(*q) for q in pts]
        self.d.line(pts, fill=c, width=int(w * S), joint="curve")
        r = w * S / 2
        for x, y in (pts[0], pts[-1]):
            self.d.ellipse((x - r, y - r, x + r, y + r), fill=c)

    def circle(self, cx, cy, r, w=None, c=W):
        box = (cx * S - r * S, cy * S - r * S, cx * S + r * S, cy * S + r * S)
        if w is None:
            self.d.ellipse(box, fill=c)
        else:
            self.d.ellipse(box, outline=c, width=int(w * S))

    def arc(self, cx, cy, r, a0, a1, w=10, c=W):
        box = (cx * S - r * S, cy * S - r * S, cx * S + r * S, cy * S + r * S)
        self.d.arc(box, a0, a1, fill=c, width=int(w * S))
        for a in (a0, a1):
            x = cx + r * math.cos(math.radians(a)) - 0
            y = cy + r * math.sin(math.radians(a))
            # the arc stroke is drawn inside the box: put the caps on the stroke's centre line
            k = (r - w / 2) / r
            self.circle(cx + (x - cx) * k, cy + (y - cy) * k, w / 2, c=c)

    def rrect(self, x0, y0, x1, y1, rad, w=None, c=W):
        box = (x0 * S, y0 * S, x1 * S, y1 * S)
        if w is None:
            self.d.rounded_rectangle(box, rad * S, fill=c)
        else:
            self.d.rounded_rectangle(box, rad * S, outline=c, width=int(w * S))

    def poly(self, pts, c=W):
        self.d.polygon([self.p(*q) for q in pts], fill=c)

    def capsule(self, a, b, w, c=W):
        self.line([a, b], w, c)

    def rot_rect(self, cx, cy, w, h, ang, rad=6, c=W):
        """a filled rounded rectangle rotated by ang degrees (drawn on its own layer)"""
        lay = Image.new("RGBA", self.im.size, CLEAR)
        ld = ImageDraw.Draw(lay)
        ld.rounded_rectangle(((cx - w / 2) * S, (cy - h / 2) * S, (cx + w / 2) * S, (cy + h / 2) * S), rad * S, fill=c)
        lay = lay.rotate(-ang, center=(cx * S, cy * S), resample=Image.BICUBIC)
        self.im.alpha_composite(lay)

    def save(self, path):
        self.im.resize((OUT_PX, OUT_PX), Image.LANCZOS).save(path)


def pause(p):
    p.rrect(50, 40, 70, 120, 7)
    p.rrect(90, 40, 110, 120, 7)


def hand(p):
    # palm + four fingers + thumb, as one solid silhouette (gaps between the finger tips)
    p.rrect(52, 84, 120, 142, 26)
    for x0, x1, top in ((54, 70, 38), (73, 89, 26), (92, 108, 34), (111, 124, 52)):
        p.rrect(x0, top, x1, 104, 8)
    p.capsule((64, 118), (38, 88), 17)


def door(p):
    p.rrect(46, 26, 114, 140, 8, w=10)
    p.circle(97, 86, 7)
    p.line([(30, 140), (130, 140)], 10)


def door_open(p):
    p.line([(46, 140), (46, 26), (114, 26), (114, 140)], 10)
    p.poly([(52, 32), (92, 44), (92, 134), (52, 140)])
    p.circle(84, 88, 5, c=CLEAR)
    p.line([(30, 140), (130, 140)], 10)


def lock(p):
    p.arc(80, 70, 28, 180, 360, 11)
    p.line([(52, 70), (52, 80)], 11)
    p.line([(108, 70), (108, 80)], 11)
    p.rrect(40, 78, 120, 140, 12)
    p.circle(80, 102, 8, c=CLEAR)
    p.rrect(76, 104, 84, 124, 3, c=CLEAR)


def key(p):
    p.circle(52, 80, 24, w=11)
    p.line([(76, 80), (132, 80)], 11)
    p.line([(112, 80), (112, 102)], 11)
    p.line([(128, 80), (128, 96)], 11)


def hide(p):
    # almirah: two doors, two handles, little feet
    p.rrect(42, 24, 118, 132, 8, w=10)
    p.line([(80, 26), (80, 130)], 8)
    p.circle(71, 80, 5)
    p.circle(89, 80, 5)
    p.line([(50, 132), (50, 142)], 9)
    p.line([(110, 132), (110, 142)], 9)


def leave(p):
    p.line([(92, 40), (92, 30), (40, 30), (40, 130), (92, 130), (92, 120)], 10)
    p.line([(66, 80), (128, 80)], 10)
    p.line([(108, 60), (128, 80), (108, 100)], 10)


def hammer(p):
    p.capsule((38, 126), (90, 74), 15)
    p.rot_rect(94, 70, 78, 28, 45, rad=7)


def page(p):
    p.line([(46, 24), (96, 24), (118, 46), (118, 136), (46, 136), (46, 24)], 9)
    p.line([(94, 26), (94, 48), (116, 48)], 8)
    for y in (70, 90, 110):
        p.line([(62, y), (102, y)], 8)


def torch(p, on=True):
    # a small torch pointing up: head, neck, body, switch
    p.poly([(52, 52), (108, 52), (96, 76), (64, 76)])
    p.rrect(64, 74, 96, 140, 9)
    p.rrect(74, 92, 86, 108, 4, c=CLEAR)
    if on:
        p.line([(80, 18), (80, 34)], 8)
        p.line([(50, 26), (58, 40)], 8)
        p.line([(110, 26), (102, 40)], 8)


def crouch(p):
    p.line([(46, 52), (80, 80), (114, 52)], 11)
    p.line([(46, 90), (80, 118), (114, 90)], 11)


def stand(p):
    p.line([(46, 108), (80, 80), (114, 108)], 11)
    p.line([(46, 70), (80, 42), (114, 70)], 11)


def drop(p):
    p.line([(80, 28), (80, 104)], 11)
    p.line([(54, 80), (80, 106), (106, 80)], 11)
    p.line([(42, 132), (118, 132)], 11)


def back(p):
    p.line([(122, 80), (42, 80)], 11)
    p.line([(70, 52), (42, 80), (70, 108)], 11)


def headphones(p):
    p.arc(80, 88, 48, 180, 360, 10)
    p.rrect(26, 86, 52, 136, 10)
    p.rrect(108, 86, 134, 136, 10)


def close(p):
    p.line([(48, 48), (112, 112)], 11)
    p.line([(112, 48), (48, 112)], 11)


def play(p):
    p.poly([(56, 36), (56, 124), (126, 80)])


def check(p):
    p.line([(40, 84), (68, 112), (122, 52)], 12)


ICONS = {
    "pause": pause, "hand": hand, "door": door, "door_open": door_open, "lock": lock, "key": key, "hide": hide,
    "leave": leave, "hammer": hammer, "page": page, "torch_on": lambda p: torch(p, True),
    "torch_off": lambda p: torch(p, False), "crouch": crouch, "stand": stand, "drop": drop, "back": back,
    "headphones": headphones, "close": close, "play": play, "check": check,
}


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "game", "ui", "icons")
    os.makedirs(out, exist_ok=True)
    for name, fn in ICONS.items():
        p = Pen()
        fn(p)
        p.save(os.path.join(out, name + ".png"))
    print("icons:", len(ICONS), "->", out)


if __name__ == "__main__":
    main()
