"""Walls, floors, stair, doors, windows and fittings of the filming house, built from layout.py (numpy only).

build() -> (rooms {name: Geo}, moving {name: (Geo about its pivot, pivot)})
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../common"))
import layout as L  # noqa: E402
from geo import Geo, rot_x, rot_z  # noqa: E402

DADO = 1.1


def sub(spans, cuts):
    for c0, c1 in cuts:
        spans = [s for a, b in spans for s in ((a, min(b, c0)), (max(a, c1), b)) if s[1] - s[0] > 1e-4]
    return spans


def minus(r, h):
    x0, y0, x1, y1 = r
    a, b, c, d = max(x0, h[0]), max(y0, h[1]), min(x1, h[2]), min(y1, h[3])
    if a >= c or b >= d:
        return [r]
    return [q for q in ((x0, y0, x1, b), (x0, d, x1, y1), (x0, b, a, d), (c, b, x1, d)) if q[2] - q[0] > 1e-4 and q[3] - q[1] > 1e-4]


def vface(g, ax, plane, u0, u1, z0, z1, sign, mat):
    if u1 - u0 < 1e-5 or z1 - z0 < 1e-5:
        return
    p = [(u0, z0), (u1, z0), (u1, z1), (u0, z1)]
    q = [(u, plane, z) if ax == "x" else (plane, u, z) for u, z in p]
    g.quad(*(q if (ax == "x") == (sign < 0) else (q[1], q[0], q[3], q[2])), mat)


def hface(g, r, z, mat, up=True):
    a, b, c, d = (r[0], r[1], z), (r[2], r[1], z), (r[2], r[3], z), (r[0], r[3], z)
    g.quad(*((a, b, c, d) if up else (a, d, c, b)), mat)


def ubox(g, ax, line, u0, u1, z0, z1, off, th, mat):
    """Box on a wall line: u along the wall, off = offset of its centre from the line, th = thickness."""
    c, s = ((u0 + u1) / 2, line + off, (z0 + z1) / 2), (u1 - u0, th, z1 - z0)
    g.box(c if ax == "x" else (c[1], c[0], c[2]), s if ax == "x" else (s[1], s[0], s[2]), mat)


def inner(r):
    """Room rect up to the wall faces."""
    x0, y0, x1, y1 = r[2]

    def half(ax, line, m):
        return next((t / 2 for f, a, c, u0, u1, t, _ in L.WALLS if f == r[1] and a == ax and abs(c - line) < 1e-6 and u0 <= m <= u1), 0.0)
    return (x0 + half("y", x0, (y0 + y1) / 2), y0 + half("x", y0, (x0 + x1) / 2), x1 - half("y", x1, (y0 + y1) / 2), y1 - half("x", y1, (x0 + x1) / 2))


class House:
    def __init__(self):
        self.g = {r[0]: Geo(r[0]) for r in L.ROOMS}
        self.g["outside"] = Geo("outside")
        self.g["glass"] = Geo("glass")
        self.moving = {}
        self.void = (L.STAIR["x0"], L.STAIR["y0"], L.STAIR["x1"], L.STAIR["y1"])

    def walls(self):
        for (f, ax, c, a, b, t, ops) in L.WALLS:
            zf, zc = L.floor_z(f), L.CEIL[f]
            for sign in (-1, 1):
                k = (1 if ax == "x" else 0) + (0 if sign > 0 else 2)
                near = [r for r in L.ROOMS if r[1] == f and abs(r[2][k] - c) < 1e-6]
                for r in near:
                    i = inner(r)
                    s0, s1 = max(a, i[0] if ax == "x" else i[1]), min(b, i[2] if ax == "x" else i[3])
                    if s1 > s0:
                        self.painted(self.g[r[0]], r, ax, c, c + sign * t / 2, sign, s0, s1, zf, zc, ops)
                if not near:
                    g = self.g["outside"]
                    top = zf + L.STOREY + (0.9 if f else 0.0)
                    cuts = [(o[0], o[1]) for o in ops]
                    for u0, u1 in sub([(a - t / 2, b + t / 2)], cuts):
                        vface(g, ax, c + sign * t / 2, u0, u1, zf, top, sign, "ext_paint")
                    for o in ops:
                        vface(g, ax, c + sign * t / 2, o[0], o[1], zf, zf + o[2], sign, "ext_paint")
                        vface(g, ax, c + sign * t / 2, o[0], o[1], zf + o[3], top, sign, "ext_paint")
            for o in ops:
                self.opening(f, ax, c, t, o, zf)

    def painted(self, g, r, ax, line, plane, sign, s0, s1, zf, zc, ops):
        lo, hi = r[5], r[6]
        cuts = [o for o in ops if o[1] > s0 and o[0] < s1]
        spans = [(u0, u1, zf, zc) for u0, u1 in sub([(s0, s1)], [(o[0], o[1]) for o in cuts])]
        spans += [q for o in cuts for q in ((o[0], o[1], zf, zf + o[2]), (o[0], o[1], zf + o[3], zc))]
        for u0, u1, z0, z1 in spans:
            m = zf + DADO
            vface(g, ax, plane, u0, u1, z0, min(z1, m), sign, lo)
            if lo != hi:
                vface(g, ax, plane, u0, u1, max(z0, m), min(z1, m + 0.035), sign, "border_line")
                vface(g, ax, plane, u0, u1, max(z0, m + 0.035), z1, sign, hi)
            else:
                vface(g, ax, plane, u0, u1, max(z0, m), z1, sign, hi)
        for u0, u1 in sub([(s0, s1)], [(o[0] - 0.06, o[1] + 0.06) for o in cuts if o[4] != "window"]):
            ubox(g, ax, plane, u0, u1, zf, zf + 0.1, sign * 0.006, 0.012, "skirting")

    def opening(self, f, ax, c, t, o, zf):
        u0, u1, z0, z1, kind = o[0], o[1], zf + o[2], zf + o[3], o[4]
        name = o[5] if len(o) > 5 else None
        sides = []
        for s in (1, -1):
            p = ((u0 + u1) / 2, c + s * (t / 2 + 0.1))
            p = p if ax == "x" else p[::-1]
            sides.append(next((r[0] for r in L.ROOMS if r[1] == f and r[2][0] < p[0] < r[2][2] and r[2][1] < p[1] < r[2][3]), None))
        g = self.g[sides[0] or sides[1]]
        mat = "reveal"
        for u, sg in ((u0, 1), (u1, -1)):
            vface(g, "y" if ax == "x" else "x", u, c - t / 2, c + t / 2, z0, z1, sg, mat)
        r = (u0, c - t / 2, u1, c + t / 2) if ax == "x" else (c - t / 2, u0, c + t / 2, u1)
        hface(g, r, z1, mat, up=False)
        hface(g, r, z0, "threshold" if kind != "window" else "sill", up=True)
        if kind == "window":
            fr = 0.05
            for a, b, p, q in ((u0, u1, z0, z0 + fr), (u0, u1, z1 - fr, z1), (u0, u0 + fr, z0, z1), (u1 - fr, u1, z0, z1),
                               ((u0 + u1) / 2 - fr / 2, (u0 + u1) / 2 + fr / 2, z0, z1)):
                ubox(g, ax, c, a, b, p, q, 0.0, 0.06, "window_wood")
            ins = 1 if sides[0] else -1
            n = max(3, int((u1 - u0) / 0.13))                      # the iron grille on the room side
            for k in range(1, n):
                u = u0 + (u1 - u0) * k / n
                ubox(g, ax, c, u - 0.006, u + 0.006, z0, z1, ins * 0.07, 0.012, "grille_iron")
            for z in (z0 + (z1 - z0) * 0.25, z0 + (z1 - z0) * 0.75):
                ubox(g, ax, c, u0, u1, z - 0.01, z + 0.01, ins * 0.07, 0.014, "grille_iron")
        elif kind in ("door", "main"):
            for s, rn in zip((1, -1), sides):
                for a, b, p, q in ((u0 - 0.06, u0, z0, z1 + 0.06), (u1, u1 + 0.06, z0, z1 + 0.06), (u0, u1, z1, z1 + 0.06)):
                    ubox(self.g[rn or "outside"], ax, c, a, b, p, q, s * (t / 2 + 0.01), 0.02, "door_frame")
            self.leaf(name, ax, c, u0, u1, z0, z1, kind)

    def leaf(self, name, ax, c, u0, u1, z0, z1, kind):
        w, h = u1 - u0 - 0.02, z1 - z0 - 0.02
        paint = "door_varnish" if kind == "main" else "door_paint"
        g = Geo(name)
        g.box((w / 2, 0, h / 2), (w, 0.035, h), paint)
        for z, ph in ((0.52, 0.72), (1.42, 0.78)):                 # raised panels
            for s in (-1, 1):
                g.box((w / 2, s * 0.022, z), (w - 0.24, 0.012, ph), paint)
        for s in (-1, 1):                                          # aldrop bolt and pull handle
            g.box((w - 0.09, s * 0.032, 1.0), (0.02, 0.03, 0.16), "steel_worn")
            g.cyl((w - 0.24, s * 0.034, 1.18), (w - 0.02, s * 0.034, 1.18), 0.007, "steel_worn", seg=8)
        o = Geo(name)
        o.merge(g, R=None if ax == "x" else rot_z(90))
        self.moving[name] = (o, (u0 + 0.01, c, z0) if ax == "x" else (c, u0 + 0.01, z0))
        if kind == "main":
            gate = Geo("folding_grille")                           # collapsible gate across the inside
            n = 9
            for k in range(n + 1):
                gate.box((w * k / n, 0, h / 2), (0.018, 0.018, h), "grille_iron")
            for k in range(n):
                for z in np.arange(0.12, h - 0.2, 0.42):
                    for s in (-1, 1):
                        a, b = w * k / n, w * (k + 1) / n
                        gate.cyl((a, 0.012, z if s > 0 else z + 0.21), (b, 0.012, z + 0.21 if s > 0 else z), 0.005, "grille_iron", seg=6)
            self.moving["folding_grille"] = (gate, (u0 + 0.01, c + 0.2, z0))
            bolt = Geo("smart_bolt")
            bolt.box((0, 0, 0), (0.09, 0.035, 0.17), "plastic_black")
            bolt.box((0, 0.019, 0.055), (0.05, 0.002, 0.012), "led_red")
            self.moving["smart_bolt"] = (bolt, (u1 - 0.14, c + 0.04, z0 + 1.42))

    def floors(self):
        for r in L.ROOMS:
            g, i = self.g[r[0]], inner(r)
            for q in (minus(i, self.void) if r[0] == "landing" else [i]):
                hface(g, q, L.floor_z(r[1]), r[4])
            for q in (minus(i, self.void) if r[0] == "hall" else [i]):
                hface(g, q, L.CEIL[r[1]], "ceiling_white", up=False)
        x0, y0, x1, y1 = self.void
        g = self.g["hall"]
        vface(g, "y", x1, y0, y1, L.CEIL[0], L.H1, -1, "distemper_cream")
        vface(g, "x", y0, x0, x1, L.CEIL[0], L.H1, 1, "distemper_cream")
        vface(g, "x", y1, x0, x1, L.CEIL[0], L.H1, -1, "distemper_cream")

    def stair(self):
        s, g = L.STAIR, self.g["hall"]
        n, x0, x1 = s["risers"], s["x0"], s["x1"]
        run, rise = (s["y1"] - s["y0"]) / n, L.H1 / n
        for i in range(n):
            a, b, z = s["y0"] + i * run, s["y0"] + (i + 1) * run, (i + 1) * rise
            hface(g, (x0, a, x1, b), z, "red_oxide")
            vface(g, "x", a, x0, x1, z - rise, z, -1, "red_oxide")
            vface(g, "y", x1, a, b, 0.0, z, 1, "oil_green" if z < DADO else "distemper_cream")
            g.box((x1 - 0.05, (a + b) / 2, z + 0.42), (0.014, 0.014, 0.84), "grille_iron")
        vface(g, "x", s["y1"], x0, x1, 0.0, L.CEIL[0], 1, "distemper_cream")
        ln, an = math.hypot(s["y1"] - s["y0"], L.H1), math.degrees(math.atan2(L.H1, s["y1"] - s["y0"]))
        rail = Geo("rail")
        rail.box((0, 0, 0), (0.055, ln, 0.04), "rail_wood")
        g.merge(rail, R=rot_x(an), T=(x1 - 0.05, (s["y0"] + s["y1"]) / 2, L.H1 / 2 + 0.95))
        up, zf = self.g["landing"], L.H1                           # railing round the opening upstairs
        for y in np.arange(s["y0"], s["y1"] + 0.01, 0.125):
            up.box((x1 + 0.03, y, zf + 0.44), (0.014, 0.014, 0.88), "grille_iron")
        for x in np.arange(x0 + 0.06, x1, 0.125):
            up.box((x, s["y0"] - 0.03, zf + 0.44), (0.014, 0.014, 0.88), "grille_iron")
        up.box((x1 + 0.03, (s["y0"] + s["y1"]) / 2, zf + 0.9), (0.055, s["y1"] - s["y0"] + 0.1, 0.04), "rail_wood")
        up.box(((x0 + x1) / 2, s["y0"] - 0.03, zf + 0.9), (x1 - x0, 0.055, 0.04), "rail_wood")

    def fittings(self):
        """Fan, wiring conduit, switchboard and the marks of old frames in every room."""
        rng = np.random.default_rng(11)
        for r in L.ROOMS:
            g, (x0, y0, x1, y1), zf, zc = self.g[r[0]], inner(r), L.floor_z(r[1]), L.CEIL[r[1]]
            if r[0] in ("drawing", "bedroom", "kitchen", "edit", "props"):
                cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
                g.cyl((cx, cy, zc - 0.28), (cx, cy, zc), 0.012, "fan_brown", seg=8)
                g.cyl((cx, cy, zc - 0.36), (cx, cy, zc - 0.27), 0.1, "fan_brown", seg=20)
                for k in range(3):
                    b = Geo("blade")
                    b.box((0.36, 0, 0), (0.52, 0.12, 0.006), "fan_brown", R=rot_x(9))
                    g.merge(b, R=rot_z(120 * k + 25), T=(cx, cy, zc - 0.32))
            doors = [(ax, c, t, o) for f, ax, c, a, b, t, ops in L.WALLS if f == r[1] for o in ops if o[4] in ("door", "arch", "main")
                     and ((ax == "y" and (abs(c - r[2][0]) < 1e-6 or abs(c - r[2][2]) < 1e-6) and r[2][1] <= o[0] and o[1] <= r[2][3])
                          or (ax == "x" and (abs(c - r[2][1]) < 1e-6 or abs(c - r[2][3]) < 1e-6) and r[2][0] <= o[0] and o[1] <= r[2][2]))]
            ax, c, t, o = doors[0]
            sg = 1 if c in (r[2][0], r[2][1]) else -1
            u = o[0] - 0.3 if o[0] - 0.45 > (y0 if ax == "y" else x0) else o[1] + 0.3
            p = c + sg * t / 2
            ubox(g, ax, p, u - 0.11, u + 0.11, zf + 1.2, zf + 1.36, sg * 0.018, 0.036, "bakelite_brown")
            for k in range(4):
                ubox(g, ax, p, u - 0.088 + k * 0.05, u - 0.062 + k * 0.05, zf + 1.255, zf + 1.305, sg * 0.041, 0.012, "bakelite_black")
            ubox(g, ax, p, u - 0.01, u + 0.01, zf + 1.36, zc, sg * 0.009, 0.018, "conduit")
            ubox(g, "x", y1, x0, x1, zc - 0.07, zc - 0.05, -0.009, 0.018, "conduit")
            if r[0] not in ("bath", "kitchen", "store"):           # pale patch and nail where a frame hung
                w, h, v = rng.uniform(0.28, 0.4), rng.uniform(0.35, 0.5), y0 + (y1 - y0) * rng.uniform(0.3, 0.45)
                wall = x0 if r[2][0] > 7 or r[0] == "bedroom" else x1
                s2, line = (1, r[2][0]) if wall == x0 else (-1, r[2][2])
                gaps = [(o[0] - 0.45, o[1] + 0.45) for f, ax, c, a, b, t, ops in L.WALLS if f == r[1] and ax == "y" and abs(c - line) < 1e-6 for o in ops]
                clear = max(sub([(y0 + 0.1, y1 - 0.1)], gaps), key=lambda q: q[1] - q[0])
                v = (clear[0] + clear[1]) / 2
                vface(g, "y", wall + s2 * 0.001, v - w / 2, v + w / 2, zf + 1.4, zf + 1.4 + h, s2, "paint_patch")
                g.cyl((wall, v, zf + 1.44 + h), (wall + s2 * 0.03, v, zf + 1.45 + h), 0.0025, "steel_worn", seg=6)

    def street(self):
        """What the windows look out on: neighbours' houses, a compound wall, a few lit windows, the night sky."""
        g, rng = self.g["outside"], np.random.default_rng(23)
        for x, y, w, d, h in ((-9, 3, 5, 7, 6.4), (-8.5, 11.5, 5, 6, 3.4), (3.5, 17.5, 8, 5, 6.2), (13.5, 18, 7, 5, 9.2), (20.5, 9.5, 5, 7, 6.3), (20, 1, 5, 6, 3.3),
                              (15.5, -11, 7, 5, 6.5), (6, -12, 7, 5, 3.6), (-3.5, -11.5, 6, 5, 9.4)):
            g.box((x, y, h / 2), (w, d, h), "ext_paint")
            g.box((x, y, h + .06), (w + .5, d + .5, .12), "roof")
            tx, ty = L.W / 2 - x, L.D / 2 - y                                  # windows on the side that looks at us
            ax, sg = ("x", np.sign(ty)) if abs(ty) / d > abs(tx) / w else ("y", np.sign(tx))
            face, run = (y + sg * d / 2, (x - w / 2, x + w / 2)) if ax == "x" else (x + sg * w / 2, (y - d / 2, y + d / 2))
            for fl in range(int(h // 3)):
                for u in np.arange(run[0] + 1.1, run[1] - .9, 1.9):
                    lit = rng.random() < .3
                    ubox(g, ax, face, u - .5, u + .5, fl * 3 + 1.0, fl * 3 + 2.1, sg * .02, .04, "far_window" if lit else "hole_black")
                    for k in range(1, 5):
                        ubox(g, ax, face, u - .5 + k * .2 - .012, u - .5 + k * .2 + .012, fl * 3 + 1.0, fl * 3 + 2.1, sg * .05, .02, "grille_iron")
        for a, b in (((-3, -4), (15, -4)), ((15, -4), (15, 13)), ((15, 13), (-3, 13)), ((-3, 13), (-3, -4))):
            g.box(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, .8), (abs(a[0] - b[0]) + .15, abs(a[1] - b[1]) + .15, 1.6), "bare_plaster")
        s, z0, z1 = 32.0, -.2, 26.0
        cx, cy = L.W / 2, L.D / 2
        for k in range(16):                                                    # the sky, facing inwards: there is always something to draw
            a, b = k * math.pi / 8, (k + 1) * math.pi / 8
            p, q = (cx + s * math.cos(a), cy + s * math.sin(a)), (cx + s * math.cos(b), cy + s * math.sin(b))
            for lo, hi, m in ((z0, 5.0, "sky_low"), (5.0, z1, "sky_high")):
                g.face([g.vert((*q, lo)), g.vert((*p, lo)), g.vert((*p, hi)), g.vert((*q, hi))], m)
            g.face([g.vert((*q, z1)), g.vert((*p, z1)), g.vert((cx, cy, z1 + 3))], "sky_high")
        hface(g, (cx - s, cy - s, cx + s, cy + s), -.16, "ground")

    def build(self):
        self.walls()
        self.floors()
        self.stair()
        self.fittings()
        hface(self.g["outside"], (-8, -8, L.W + 8, L.D + 8), -0.12, "ground")
        hface(self.g["outside"], (-0.1, -0.1, L.W + 0.1, L.D + 0.1), 2 * L.STOREY, "roof")
        self.street()
        return self.g, self.moving


def build():
    return House().build()
