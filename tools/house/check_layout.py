"""Checks the plan (fit, overlaps, clear doors, everything reachable) and draws it.  python3 check_layout.py OUT.png"""
import math
import os
import sys
from collections import deque

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw, ImageFont  # noqa: E402

import layout as L  # noqa: E402

C, R = 0.1, 0.26          # grid cell, body radius
bad = []


def fl(z):
    return 0 if z < L.H1 - 0.01 else 1


def inside(p, poly):
    s = [(poly[(i + 1) % 4][0] - a[0]) * (p[1] - a[1]) - (poly[(i + 1) % 4][1] - a[1]) * (p[0] - a[0]) for i, a in enumerate(poly)]
    return all(v >= -1e-9 for v in s) or all(v <= 1e-9 for v in s)


def sat(a, b):
    for P in (a, b):
        for i in range(4):
            nx, ny = P[(i + 1) % 4][1] - P[i][1], P[i][0] - P[(i + 1) % 4][0]
            pa, pb = [nx * x + ny * y for x, y in a], [nx * x + ny * y for x, y in b]
            if max(pa) <= min(pb) + 1e-3 or max(pb) <= min(pa) + 1e-3:
                return False
    return True


rooms = {r[0]: r for r in L.ROOMS}
pcs = [(k, x, y, z, yaw, rm, L.corners(k, x, y, yaw)) for k, x, y, z, yaw, rm, _ in L.FURNITURE]
for k, x, y, z, yaw, rm, c in pcs:
    x0, y0, x1, y1 = rooms[rm][2]
    m = 0.06
    if min(p[0] for p in c) < x0 + m or max(p[0] for p in c) > x1 - m or min(p[1] for p in c) < y0 + m or max(p[1] for p in c) > y1 - m:
        bad.append("%s sticks through a wall in %s" % (k, rm))
    if fl(z) != rooms[rm][1]:
        bad.append("%s is on the wrong floor" % k)
solid = [p for p in pcs if L.FOOT[p[0]][3]]
for i, a in enumerate(solid):
    for b in solid[i + 1:]:
        if fl(a[3]) == fl(b[3]) and sat(a[6], b[6]):
            bad.append("%s overlaps %s in %s" % (a[0], b[0], a[5]))
for (f, ax, c, a, b, t, ops) in L.WALLS:
    for o in ops:
        if o[4] == "window":
            continue
        z = [(o[0], c - 0.75), (o[1], c - 0.75), (o[1], c + 0.75), (o[0], c + 0.75)]
        z = z if ax == "x" else [(q, p) for p, q in z]
        for p in solid:
            if fl(p[3]) == f and sat(z, p[6]):
                bad.append("%s blocks an opening at %.1f, %.1f" % (p[0], *((o[0], c) if ax == "x" else (c, o[0]))))

# every camera (except the landing's, which watches the doors) frames its room's dressed corner
for k, x, y, z, yaw, rm, c in pcs:
    if k != "tripod_cam" or rm == "landing":
        continue
    d = [(f[1], f[2]) for f in L.FURNITURE if f[5] == rm and f[6]]
    tx, ty = sum(p[0] for p in d) / len(d) - x, sum(p[1] for p in d) / len(d) - y
    dot = (tx * math.sin(math.radians(yaw)) - ty * math.cos(math.radians(yaw))) / math.hypot(tx, ty)
    off = math.degrees(math.acos(max(-1, min(1, dot))))
    if off > 15:
        bad.append("the %s camera looks %.0f degrees away from its set" % (rm, off))
# nothing hangs over or stands in front of a window above its sill
for k, x, y, z, yaw, rm, c in pcs:
    for (f, ax, line, a, b, t, ops) in L.WALLS:
        for o in ops:
            if o[4] != "window" or f != fl(z) or z - L.floor_z(f) + L.FOOT[k][2] <= o[2] + 0.3:
                continue
            q = [(o[0], line - 0.3), (o[1], line - 0.3), (o[1], line + 0.3), (o[0], line + 0.3)]
            if sat(q if ax == "x" else [(v, u) for u, v in q], c):
                bad.append("%s covers a window in %s" % (k, rm))

nx, ny = int(L.W / C), int(L.D / C)
S = L.STAIR
free = {}
for f in (0, 1):
    grown = [L.corners(p[0], p[1], p[2], p[4], R) for p in solid if fl(p[3]) == f]
    for i in range(nx):
        for j in range(ny):
            x, y = (i + .5) * C, (j + .5) * C
            ok = R < x < L.W - R and R < y < L.D - R
            for (wf, ax, c, a, b, t, ops) in L.WALLS:
                if not ok or wf != f:
                    continue
                u, v = (x, y) if ax == "x" else (y, x)
                if abs(v - c) < t / 2 + R and a - R < u < b + R and not any(o[4] != "window" and o[4] != "main" and o[0] + R < u < o[1] - R for o in ops):
                    ok = False
            if S["x0"] - R < x < S["x1"] + R and S["y0"] < y < S["y1"]:
                ok = False
            free[f, i, j] = ok and not any(inside((x, y), g) for g in grown)
mid = (S["x0"] + S["x1"]) / 2


def cell(x, y, f):
    return f, int(x / C), int(y / C)


lo, hi = cell(mid, S["y0"] - 0.15, 0), cell(mid, S["y1"] + 0.15, 1)
seen, q = {cell(*L.SPAWN[:3])}, deque([cell(*L.SPAWN[:3])])
if not free[cell(*L.SPAWN[:3])]:
    bad.append("the start point is blocked")
while q:
    f, i, j = q.popleft()
    nb = [(f, i + 1, j), (f, i - 1, j), (f, i, j + 1), (f, i, j - 1)]
    nb += [lo] if (f, i, j) == hi else [hi] if (f, i, j) == lo else []
    for n in nb:
        if free.get(n) and n not in seen:
            seen.add(n)
            q.append(n)


def near(x, y, f, r):
    return any(g == f and math.hypot((i + .5) * C - x, (j + .5) * C - y) < r for g, i, j in seen)


for n, (lab, spots) in L.ITEMS.items():
    for s in spots:
        if not near(s[0], s[1], fl(s[2]), 1.1):
            bad.append("%s on the %s cannot be reached" % (n, s[3]))
for p in L.PATROL + [L.VIKKU_START]:
    if cell(*p) not in seen:
        bad.append("patrol point %s cannot be reached" % (p,))
for k, x, y, z, yaw, rm, c in pcs:
    if k in L.HIDES + ("tripod_cam", "pc_desk", "calendar", "polaroid_wall", "prop_case") and not near(x, y, fl(z), 1.45):
        bad.append("%s in %s cannot be reached" % (k, rm))
if not near(6.2, 0.4, 0, 0.8):
    bad.append("the front door cannot be reached")

PX, M = 74, 30
font = ImageFont.truetype(os.path.join(os.path.dirname(__file__), "../../Assets/Resources/Fonts/Rajdhani-SemiBold.ttf"), 15)
im = Image.new("RGB", (int(2 * L.W * PX + 3 * M), int(L.D * PX + 2 * M)), (247, 245, 240))
dr = ImageDraw.Draw(im)
for f in (0, 1):
    ox = M + f * (L.W * PX + M)

    def P(x, y):
        return ox + x * PX, M + (L.D - y) * PX
    for g, i, j in seen:
        if g == f:
            a = P(i * C, (j + 1) * C)
            dr.rectangle([a, (a[0] + C * PX, a[1] + C * PX)], fill=(223, 236, 220))
    for (wf, ax, c, a, b, t, ops) in L.WALLS:
        if wf != f:
            continue
        for u0, u1, col in [(a, b, (50, 48, 46))] + [(o[0], o[1], {"window": (130, 175, 205), "main": (200, 40, 40)}.get(o[4], (223, 236, 220))) for o in ops]:
            r = (P(u0, c + t / 2), P(u1, c - t / 2)) if ax == "x" else (P(c - t / 2, u1), P(c + t / 2, u0))
            dr.rectangle([r[0], r[1]], fill=col)
    dr.rectangle([P(S["x0"], S["y1"]), P(S["x1"], S["y0"])], fill=(190, 185, 215))
    for (k, x, y, z, yaw, rm, d), p in zip(L.FURNITURE, pcs):
        if fl(z) == f:
            dr.polygon([P(*q) for q in p[6]], fill=(232, 190, 90) if d else (188, 180, 170), outline=(70, 60, 50))
            if k == "tripod_cam":
                for s in (-28, 28):
                    a = math.radians(yaw + s)
                    dr.line([P(x, y), P(x + 2.4 * math.sin(a), y - 2.4 * math.cos(a))], fill=(215, 40, 35), width=2)
            dr.text(P(x - 0.3, y + 0.1), k, fill=(20, 20, 20), font=font)
    for r in L.ROOMS:
        if r[1] == f:
            dr.text(P(r[2][0] + 1.5, r[2][1] + 0.45), r[3].upper(), fill=(120, 30, 30), font=font)
    for n, (lab, spots) in L.ITEMS.items():
        for s in spots:
            if fl(s[2]) == f:
                a = P(s[0], s[1])
                dr.ellipse([a[0] - 5, a[1] - 5, a[0] + 5, a[1] + 5], fill=(20, 110, 200))
im.save(sys.argv[1])
print("rooms %d, furniture %d, cameras %d, hiding places %d" % (len(L.ROOMS), len(pcs), sum(p[0] == "tripod_cam" for p in pcs), sum(p[0] in L.HIDES for p in pcs)))
print("PROBLEMS:\n  " + "\n  ".join(bad) if bad else "plan ok: nothing overlaps, every door is clear, every item can be reached")
if len(sys.argv) > 2 and not bad:                                  # the walk grid Vikku finds his way with
    import json
    json.dump({"cell": C, "nx": nx, "ny": ny, "floors": ["".join("1" if (f, i, j) in seen else "0" for j in range(ny) for i in range(nx)) for f in (0, 1)],
               "low": list(lo), "high": list(hi)}, open(sys.argv[2], "w"), separators=(",", ":"))
