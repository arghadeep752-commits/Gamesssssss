"""Vikku, the villain: an original character modelled, skinned and posed in code (numpy only).
z up, facing -y, metres.   python3 vikku.py OUT.jpg   renders him with the house's path tracer."""
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [os.path.join(HERE, "../common"), os.path.join(HERE, "../house")]
from geo import Geo, rot_x, rot_y, rot_z  # noqa: E402
from props import soft, tube  # noqa: E402

# joint: parent, rest position
J = {"pelvis": (None, (0, 0, 1.0)), "spine": ("pelvis", (0, .005, 1.12)), "chest": ("spine", (0, .01, 1.32)),
     "neck": ("chest", (0, .015, 1.55)), "head": ("neck", (0, .0, 1.63))}
for n, s in (("L", 1), ("R", -1)):
    J.update({"arm" + n: ("chest", (s * .175, .01, 1.485)), "fore" + n: ("arm" + n, (s * .235, .02, 1.18)), "hand" + n: ("fore" + n, (s * .27, .0, .91)),
              "thigh" + n: ("pelvis", (s * .085, 0, .97)), "shin" + n: ("thigh" + n, (s * .095, -.008, .53)), "foot" + n: ("shin" + n, (s * .1, .02, .085))})
NAMES = list(J)
REST = {k: np.array(v[1], float) for k, v in J.items()}


class Skin:
    def __init__(self):
        self.g, self.w = Geo("vikku"), []

    def fill(self, w):
        self.w += [w] * (len(self.g.V) - len(self.w))

    def loft(self, rings, mat, seg=20, fold=0, amp=0.0, cap=(True, True)):
        """rings: (centre, rx, ry, {joint: weight})"""
        ids = []
        for q, (c, rx, ry, w) in enumerate(rings):
            r = []
            for k in range(seg):
                a = 2 * math.pi * k / seg
                f = 1 + (amp * (q / max(len(rings) - 1, 1)) * math.sin(fold * a + .7) if fold else 0)
                r.append(self.g.vert((c[0] + rx * f * math.cos(a), c[1] + ry * f * math.sin(a), c[2])))
                self.w.append(w)
            ids.append(r)
        up = rings[-1][0][2] > rings[0][0][2]
        for a, b in zip(ids[:-1], ids[1:]):
            for k in range(seg):
                m = (k + 1) % seg
                f = [a[k], a[m], b[m], b[k]]
                self.g.face(f if up else f[::-1], mat)
        for on, r, down in ((cap[0], ids[0], up), (cap[1], ids[-1], not up)):
            if on:
                self.g.face(r[::-1] if down else r, mat)

    def limb(self, a, b, ra, rb, ja, jb, mat, n=7, bulge=.0, wrinkle=0.0, seg=16):
        """A tube from joint a to joint b that bends smoothly into the next joint's weights."""
        A, B, out = np.array(a, float), np.array(b, float), []
        for i in range(n + 1):
            t = i / n
            r = ra + (rb - ra) * t + bulge * math.sin(math.pi * t) + (wrinkle * (i % 2) if 0 < i < n else 0)
            k = max(0.0, (t - .8) / .4)
            out.append((A + (B - A) * t, r, r * .94, {ja: 1 - k, jb: k} if k else {ja: 1.0}))
        self.loft(out, mat, seg)


def poly(g, pts, y, mat, R, T):
    ids = [g.vert(R @ np.array([x, y, z]) + T) for x, z in pts]
    c = g.vert(R @ np.array([np.mean([p[0] for p in pts]), y, np.mean([p[1] for p in pts])]) + T)
    for k in range(len(ids)):
        g.face([c, ids[k], ids[(k + 1) % len(ids)]], mat)


def oval(cx, cz, rx, rz, n=22, wob=0.0, seed=1):
    rng = np.random.default_rng(seed)
    return [(cx + rx * (1 + rng.uniform(-wob, wob)) * math.cos(2 * math.pi * k / n), cz + rz * (1 + rng.uniform(-wob, wob)) * math.sin(2 * math.pi * k / n)) for k in range(n)]


def smooth(pts, n=5):
    out, m = [], len(pts)
    for i in range(m):
        p0, p1, p2, p3 = (np.array(pts[(i + k) % m], float) for k in (-1, 0, 1, 2))
        for t in np.arange(n) / n:
            out.append(tuple(.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3)))
    return out


def mask(s):
    """His own thumbnail face, printed and cut out badly: white cut line, raised brows, open mouth, one torn eye."""
    R, T = rot_z(4) @ rot_y(-5) @ rot_x(5), np.array([.008, -.125, 1.735])
    g = s.g
    head = smooth([(-.02, -.225), (.075, -.2), (.135, -.12), (.152, -.02), (.172, .03), (.156, .1), (.165, .17), (.12, .235), (.03, .262), (-.07, .25), (-.15, .205), (-.172, .12), (-.158, .05), (-.176, .02), (-.152, -.05), (-.13, -.13), (-.085, -.2)])
    big = [(x * 1.075, z * 1.06) for x, z in head]
    fr = [g.vert(R @ np.array([x, 0, z]) + T) for x, z in big]
    bk = [g.vert(R @ np.array([x, .007, z]) + T) for x, z in big]
    for k in range(len(big)):
        m = (k + 1) % len(big)
        g.face([fr[m], fr[k], bk[k], bk[m]], "cardboard")
    poly(g, big, .0, "print_white", R, T)
    poly(g, big[::-1], .007, "cardboard", R, T)
    poly(g, head, -.0008, "print_skin", R, T)
    hair = smooth([(-.165, .06), (-.172, .13), (-.15, .205), (-.07, .25), (.03, .262), (.12, .235), (.165, .17), (.154, .07), (.135, .13), (.075, .15), (.02, .128), (-.05, .158), (-.115, .13)])
    hb = [(x, z) for x, z in hair]
    n = len(hb)
    for k in range(n // 2):                                       # a strip between the two hair edges
        a, b, c, d = hb[k], hb[k + 1], hb[-(k + 1) % n], hb[-(k + 2) % n] if k + 2 <= n else hb[0]
        q = [g.vert(R @ np.array([p[0], -.0016, p[1]]) + T) for p in (a, b, d, c)]
        g.face(q, "print_hair")
        g.face(q[::-1], "print_hair")                             # the strip twists: make sure one side always faces you
    for sx, cx in ((-1, -.068), (1, .07)):
        poly(g, oval(cx, .035, .043, .05), -.0016, "print_eye", R, T)
        poly(g, smooth([(cx - .045, .1 + .012 * (sx > 0)), (cx, .125), (cx + .045, .104 + .012 * (sx < 0)), (cx + .04, .118 + .008 * (sx < 0)), (cx, .143), (cx - .042, .115)]), -.0018, "print_hair", R, T)
    poly(g, oval(-.066, .033, .019, .022), -.0022, "print_iris", R, T)
    poly(g, oval(-.066, .033, .009, .011), -.0026, "hole_black", R, T)
    poly(g, oval(-.058, .042, .004, .005, 10), -.003, "print_eye", R, T)
    poly(g, oval(.073, .03, .036, .043, 17, .24, 5), -.0024, "hole_black", R, T)       # the eye he really looks through
    poly(g, smooth([(-.012, .01), (-.02, -.04), (-.004, -.052), (.018, -.045), (.012, -.035), (-.006, -.035)], 3), -.0016, "print_shade", R, T)
    poly(g, oval(.002, -.125, .05, .062), -.0016, "print_lip", R, T)
    poly(g, oval(.002, -.125, .042, .053), -.002, "hole_black", R, T)
    poly(g, [(-.034, -.092), (.038, -.092), (.031, -.105), (.0, -.108), (-.028, -.105)], -.0024, "print_eye", R, T)
    poly(g, oval(.002, -.16, .026, .017), -.0024, "print_tongue", R, T)
    for x, z in ((-.115, -.03), (.115, -.035)):
        poly(g, oval(x, z, .024, .017), -.0014, "print_blush", R, T)
    glow = R @ np.array([.073, -.0032, .028]) + T                 # his real eye, wet, deep in the hole
    soft(g, glow, (.014, .003, .013), .0014, "eye_wet", n=2)
    for sx in (-1, 1):                                            # string and a strip of tape
        tube(g, [R @ np.array([sx * .165, .004, .03]) + T, (sx * .1, .02, 1.755), (0, .115, 1.76)], .0022, "jute", 5)
    q = [g.vert(R @ np.array([x, -.0035, z]) + T) for x, z in ((.06, .19), (.13, .165), (.138, .188), (.068, .213))]
    g.face(q, "packing_tape")
    s.fill({"head": 1.0})


def build():
    s = Skin()
    P, S, C = {"pelvis": 1.0}, {"spine": 1.0}, {"chest": 1.0}
    s.loft([((0, .0, .93), .148, .105, P), ((0, 0, .98), .156, .112, P), ((0, 0, 1.05), .15, .11, {"pelvis": .6, "spine": .4}), ((0, .003, 1.12), .142, .104, S),
            ((0, .006, 1.2), .147, .106, {"spine": .7, "chest": .3}), ((0, .008, 1.3), .162, .112, {"spine": .2, "chest": .8}), ((0, .01, 1.4), .176, .114, C),
            ((0, .012, 1.47), .172, .1, C), ((0, .014, 1.52), .115, .078, C), ((0, .012, 1.555), .064, .062, {"chest": .7, "neck": .3})], "tracksuit_teal", 28)
    s.loft([((0, .004, 1.53), .066, .064, {"chest": .7, "neck": .3}), ((0, .0, 1.6), .073, .07, {"chest": .4, "neck": .6})], "tracksuit_dark", 22, cap=(False, False))
    s.loft([((0, .01, 1.52), .05, .052, {"neck": 1.0}), ((0, .005, 1.6), .046, .05, {"neck": 1.0}), ((0, 0, 1.66), .05, .055, {"head": 1.0})], "skin", 16)
    prof = [(.95, -.121), (1.0, -.115), (1.05, -.111), (1.12, -.103), (1.2, -.102), (1.3, -.106), (1.4, -.106), (1.47, -.09), (1.52, -.066)]
    for (z0, y0), (z1, y1) in zip(prof[:-1], prof[1:]):                         # the zip follows his chest
        tube(s.g, [(0, y0, z0), (0, y1, z1)], .0055, "steel_worn", 6)
        s.fill(P if z1 < 1.06 else S if z1 < 1.25 else C)
    s.loft([((0, 0, .915), .152, .11, P), ((0, 0, .945), .16, .117, P)], "tracksuit_dark", 28, cap=(False, False))
    for c, rx, ry, w in (((0, .012, 1.77), .083, .1, {"head": 1.0}),):          # the head behind the mask
        s.g.lathe([(0, -.13), (.045, -.12), (.07, -.06), (.083, .02), (.08, .08), (.05, .125), (0, .138)], c, "skin", seg=22, axis=np.diag([1, 1.18, 1.0]))
        s.g.lathe([(.088, .0), (.09, .05), (.083, .1), (.052, .135), (0, .146)], (0, .022, 1.77), "hair_black", seg=22, axis=np.diag([1, 1.16, 1.0]))
        s.fill(w)
    mask(s)
    for n, sx in (("L", 1), ("R", -1)):
        a, e, h = REST["arm" + n], REST["fore" + n], REST["hand" + n]
        s.loft([(a + (-sx * .075, 0, .012), .05, .058, C), (a + (-sx * .012, 0, -.012), .052, .058, {"chest": .55, "arm" + n: .45}), (a + (e - a) * .2, .05, .054, {"arm" + n: 1.0}),
                (a + (e - a) * .45, .053, .055, {"arm" + n: 1.0}), (a + (e - a) * .62, .049, .052, {"arm" + n: 1.0}), (a + (e - a) * .8, .051, .053, {"arm" + n: .9, "fore" + n: .1}),
                (e, .049, .051, {"arm" + n: .5, "fore" + n: .5}), (e + (h - e) * .2, .051, .052, {"arm" + n: .1, "fore" + n: .9}), (e + (h - e) * .42, .044, .046, {"fore" + n: 1.0}),
                (e + (h - e) * .6, .046, .047, {"fore" + n: 1.0}), (e + (h - e) * .82, .04, .042, {"fore" + n: 1.0})], "tracksuit_teal", 18)
        for off in (-.014, .014):                                                   # two stripes down the sleeve
            for p, q, j in ((a + (e - a) * .22, a + (e - a) * .92, "arm"), (e + (h - e) * .08, e + (h - e) * .8, "fore")):
                tube(s.g, [p + (sx * .054, off, 0), q + (sx * .05, off, 0)], .0042, "stripe_cream", 5)
                s.fill({j + n: 1.0})
        s.loft([(e + (h - e) * .8, .037, .039, {"fore" + n: 1.0}), (e + (h - e) * .87, .034, .036, {"fore" + n: 1.0})], "tracksuit_dark", 16)
        s.loft([(e + (h - e) * .85, .026, .029, {"fore" + n: 1.0}), (h, .023, .028, {"fore" + n: .5, "hand" + n: .5}), (h + (0, 0, -.03), .024, .034, {"hand" + n: 1.0})], "skin", 14)
        soft(s.g, h + (0, -.002, -.06), (.03, .082, .095), .014, "skin", n=4)
        for k, ln in enumerate((.085, .098, .092, .072)):                          # long thin fingers, half curled
            b = h + (0, -.032 + k * .0205, -.103)
            tube(s.g, [b, b + (-sx * .006, 0, -ln * .5), b + (-sx * .03, 0, -ln * .93)], .0082, "skin", 8)
            soft(s.g, b + (-sx * .03, 0, -ln * .93), (.016, .016, .018), .0078, "skin", n=2)
        tube(s.g, [h + (0, -.036, -.03), h + (-sx * .012, -.066, -.06), h + (-sx * .024, -.07, -.1)], .0095, "skin", 8)
        s.fill({"hand" + n: 1.0})
        t, k, f = REST["thigh" + n], REST["shin" + n], REST["foot" + n]
        s.limb(t, k, .076, .05, "thigh" + n, "shin" + n, "skin", 7, .004)
        s.loft([(k + (0, 0, .02), .049, .052, {"thigh" + n: .5, "shin" + n: .5}), (k + (0, -.004, -.03), .047, .05, {"shin" + n: 1.0}), (k + (f - k) * .3 + (0, .012, 0), .046, .053, {"shin" + n: 1.0}),
                (k + (f - k) * .65, .034, .038, {"shin" + n: 1.0}), (f + (0, 0, .02), .029, .034, {"shin" + n: .6, "foot" + n: .4}), (f + (0, -.0, -.03), .034, .045, {"foot" + n: 1.0})], "skin", 16)
        soft(s.g, f + (0, -.055, -.055), (.078, .2, .058), .026, "skin", n=5)
        for q in range(5):
            soft(s.g, f + (sx * (-.026 + q * .0145), -.165 + q * q * .0032, -.066), (.0165 if q else .024, .046, .026), .0085, "skin", n=2)
        s.fill({"foot" + n: 1.0})
    rows = [(1.0, .15, .11, .0), (.95, .165, .122, .0), (.85, .175, .135, .1), (.74, .178, .142, .25), (.62, .18, .15, .45), (.5, .186, .158, .7), (.4, .19, .165, .85), (.33, .192, .168, .9)]
    seg = 56                                                                        # the lungi, its folds and wrap
    ids = []
    for q, (z, rx, ry, kn) in enumerate(rows):
        r = []
        for m in range(seg):
            a = 2 * math.pi * m / seg
            f = 1 + .055 * q / 7 * math.sin(9 * a + .5) + .03 * q / 7 * math.sin(17 * a) + (.07 * q / 7 if abs(a - 4.9) < .3 else 0)
            x, y = rx * f * math.cos(a), ry * f * math.sin(a)
            lw = min(1.0, max(0.0, .5 + x / .16))
            hip = max(0.0, 1 - q / 2.2)
            w = {"pelvis": hip}
            for n, sd in (("L", lw), ("R", 1 - lw)):
                w["thigh" + n], w["shin" + n] = (1 - hip) * sd * (1 - kn * .55), (1 - hip) * sd * kn * .55
            r.append(s.g.vert((x, y, z)))
            s.w.append(w)
        ids.append(r)
    for q, (a, b) in enumerate(zip(ids[:-1], ids[1:])):
        for m in range(seg):
            n = (m + 1) % seg
            s.g.face([b[m], b[n], a[n], a[m]], "lungi_border" if q == 6 else "lungi_check" if m % 7 == 0 else "lungi_grey")
            s.g.face([a[m], a[n], b[n], b[m]], "lungi_grey")
    soft(s.g, (.045, -.128, .985), (.07, .035, .05), .016, "lungi_grey", R=rot_y(20), n=3)
    s.fill(P)
    h = REST["handL"]                                                               # gimbal and phone in his left hand
    s.g.cyl(h + (-.02, 0, -.17), h + (-.02, 0, -.02), .016, "plastic_black", seg=12)
    tube(s.g, [h + (-.02, 0, -.02), h + (-.02, .035, .015), h + (-.02, .035, .07), h + (-.02, .0, .085)], .008, "plastic_black")
    s.g.box(h + (-.02, -.006, .1), (.155, .009, .075), "plastic_black")
    s.g.box(h + (-.02, -.0008, .1), (.146, .002, .068), "screen_blue")
    s.g.cyl(h + (.036, -.011, .118), h + (.036, -.0135, .118), .009, "glow_phone", seg=12)
    s.fill({"handL": 1.0})
    return s


def pose(s, ang, root=(0, 0, 0), yaw=0.0):
    M = {}
    for n in NAMES:
        par = J[n][0]
        Rl = np.eye(3)
        for ax, d in zip("xyz", ang.get(n, (0, 0, 0))):
            Rl = {"x": rot_x, "y": rot_y, "z": rot_z}[ax](d) @ Rl
        if par is None:
            R = rot_z(yaw) @ Rl
            M[n] = (R, REST[n] + np.array(root, float) - R @ REST[n])
        else:
            Rp, tp = M[par]
            R = Rp @ Rl
            M[n] = (R, Rp @ REST[n] + tp - R @ REST[n])
    out = Geo("posed")
    for v, w in zip(s.g.V, s.w):
        t = sum(w.values())
        out.V.append(sum(k / t * (M[j][0] @ v + M[j][1]) for j, k in w.items() if k))
    out.F, out.UV, out.M = s.g.F, s.g.UV, s.g.M
    return out


STAND = {"spine": (10, 0, 0), "chest": (13, 0, 3), "neck": (4, 0, 0), "head": (-16, 9, -6), "armL": (-24, -7, 0), "foreL": (-82, 0, -14), "handL": (100, 0, 0),
         "armR": (6, 6, 0), "foreR": (-12, 0, 0), "thighL": (-3, 0, 0), "shinR": (4, 0, 0)}
WALK = {"pelvis": (2, 0, 6), "spine": (11, 0, -4), "chest": (14, 0, -6), "neck": (4, 0, 0), "head": (-19, 7, 6), "armL": (-30, -8, 0), "foreL": (-78, 0, -14), "handL": (100, 0, 0),
        "armR": (-20, 7, 0), "foreR": (-24, 0, 0), "thighL": (18, 0, 0), "shinL": (14, 0, 0), "footL": (-14, 0, 0), "thighR": (-25, 0, 0), "shinR": (9, 0, 0), "footR": (12, 0, 0)}
GRAB = {"spine": (16, 0, 0), "chest": (18, 0, 0), "head": (-24, 15, 0), "armR": (-86, 16, 14), "foreR": (-14, 0, 10), "handR": (-18, 0, 0), "armL": (-44, -20, 0), "foreL": (-104, 0, -10), "handL": (122, 0, 0)}

if __name__ == "__main__":
    import time

    from PIL import Image
    import colours
    import trace as T
    import arch
    s = build()
    assert len(s.w) == len(s.g.V), (len(s.w), len(s.g.V))
    _, tr, ms = s.g.arrays()
    print("vikku: %d vertices, %d triangles, height %.2f, no colour: %s" % (len(s.g.V), len(tr), max(v[2] for v in s.g.V), sorted(m for m in set(ms) if m not in colours.COL and m not in colours.EMIT)))
    import layout as L
    real = L.FURNITURE
    shots = [(STAND, (5.9, 4.2, 0), 180, (6.0, 6.6, 1.5), (5.93, 4.2, .98), 23), (WALK, (6.05, 3.4, 0), 172, (6.35, 7.9, 1.55), (5.95, 3.4, 1.15), 24), (GRAB, (5.95, 4.6, 0), 180, (5.93, 5.42, 1.62), (5.95, 4.5, 1.6), 30)]
    ims = []
    for ang, at, yaw, eye, tgt, fov in shots:
        t0 = time.time()
        base = arch.build

        def with_him():
            rooms, moving = base()
            moving["vikku"] = (pose(s, ang, at, yaw), (0, 0, 0))
            return rooms, moving
        arch.build = with_him
        S = T.scene()
        arch.build = base
        e, t = np.array(eye, float), np.array(tgt, float)
        F = (t - e) / np.linalg.norm(t - e)
        R = np.cross(F, [0, 0, 1.0])
        R /= np.linalg.norm(R)
        P = np.array([[6.2, 5.6, 2.35], [5.75, at[1] + .55, 1.12]])
        im = T.render(420, 560, 40, e, F, R, np.cross(R, F), np.tan(np.radians(fov)), *S, P, np.array([.05, .02]), np.array([np.array(L.BULB) * 9, np.array([.75, .88, 1.0]) * .55]))
        im = np.clip(im * 2.4, 0, None)
        im = np.clip(im * (2.51 * im + .03) / (im * (2.43 * im + .59) + .14), 0, 1) ** (1 / 2.2)
        import cv2
        ims.append(Image.fromarray(cv2.fastNlMeansDenoisingColored((im * 255).astype(np.uint8), None, 5, 8, 5, 15)))
        print("shot %.0fs" % (time.time() - t0))
    o = Image.new("RGB", (420 * len(ims), 560))
    for i, im in enumerate(ims):
        o.paste(im, (420 * i, 0))
    o.save(sys.argv[1], quality=92)
