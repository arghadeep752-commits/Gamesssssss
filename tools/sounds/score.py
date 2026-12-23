"""Evil Vlogger's own music, played by numpy: a cheerful vlog jingle that has gone wrong.  python3 score.py OUT_DIR"""
import os
import subprocess
import sys

import numpy as np

SR = 44100
rng = np.random.default_rng(17)
T = lambda s: np.arange(int(s * SR)) / SR
F = lambda n: 440 * 2 ** ((n - 69) / 12)


def toy(n, s=2.2, wow=.0):
    """A cheap toy piano with a tired tape."""
    t = T(s)
    f = F(n) * (1 + wow * np.sin(2 * np.pi * .7 * t + rng.uniform(0, 6)))
    p = np.cumsum(f) / SR * 2 * np.pi
    return (np.sin(p) * np.exp(-t * 2.2) + .5 * np.sin(p * 3.01) * np.exp(-t * 5) + .25 * np.sin(p * 6.2) * np.exp(-t * 11)) * np.minimum(1, t * 300)


def drone(n, s, bright=.4):
    t, o = T(s), 0
    for k, a in ((1, 1), (2, .5), (3, .28), (4.02, .16), (5.03, .1 * bright)):
        o = o + a * np.sin(2 * np.pi * F(n) * k * t + 1.5 * np.sin(2 * np.pi * (.05 + .013 * k) * t + k))
    return o / 2


def put(mix, x, at, g=1.0):
    """Adds x at a time; what runs past the end wraps to the start, so the loop has no seam."""
    i = (int(at * SR) + np.arange(len(x))) % len(mix)
    np.add.at(mix, i, x * g)


def room(x, s=1.6, g=.28):
    n = int(s * SR)
    ir = rng.normal(size=n) * np.exp(-np.arange(n) / SR * 4.2)
    ir = np.convolve(ir, np.ones(24) / 24, "same")
    y = np.fft.irfft(np.fft.rfft(x, len(x)) * np.fft.rfft(np.pad(ir, (0, max(0, len(x) - n)))[:len(x)]), len(x))
    return x + y / max(abs(y).max(), 1e-9) * abs(x).max() * g


def loop_drone(L, n, g, bright=.4):
    x, c = drone(n, L + 4, bright), int(4 * SR)
    y = x[:int(L * SR)].copy()
    r = np.linspace(0, 1, c)
    y[:c] = y[:c] * r + x[-c:] * (1 - r)
    return y * g


def save(name, x, peak=.8):
    x = x / max(abs(x).max(), 1e-9) * peak
    d = 9
    st = np.stack([x, np.roll(x, d)], 1)
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "libvorbis", "-q:a", "4", os.path.join(sys.argv[1], name + ".ogg")],
                   input=(np.clip(st, -1, 1) * 32767).astype("<i2").tobytes(), check=True)
    print("%-14s %.1f s" % (name, len(x) / SR))


JINGLE = [(0, 67), (.5, 71), (1, 74), (1.75, 72), (2.5, 69), (3, 71), (4, 62)]      # the tune he opened every video with
# menu: the jingle at half speed on a sagging tape, one note always wrong
L = 32
m = loop_drone(L, 31, .5) + loop_drone(L, 38, .22)
for bar in range(4):
    for k, (t, n) in enumerate(JINGLE):
        if bar == 3 and k > 3:
            continue
        put(m, toy(n - (1 if (bar, k) in ((1, 5), (2, 2)) else 0), 3.2, .006 + .004 * bar), bar * 8 + t * 1.55, .55)
save("menu_music", room(m, 2.2, .4), .6)
# in the house: almost nothing, the jingle's first notes far away now and then
L = 48
m = loop_drone(L, 26, .7, .2) + loop_drone(L, 33, .18, .2)
for at, ns in ((7, (67, 71)), (19.5, (74,)), (30, (67, 71, 73)), (41, (62,))):
    for k, n in enumerate(ns):
        put(m, toy(n - 12, 3.5, .012), at + k * .9, .2)
save("game_music", room(m, 2.6, .5), .5)
# chase: the jingle forced to 168 bpm over a kick and a scraping string
b = 60 / 168
L = b * 32
m = np.zeros(int(L * SR))
t = T(.24)
kick = np.sin(2 * np.pi * np.cumsum(48 + 120 * np.exp(-t * 34)) / SR) * np.exp(-t * 13)
hat = rng.normal(size=int(.05 * SR)) * np.exp(-T(.05) * 90)
for k in range(32):
    put(m, kick, k * b, 1.0)
    put(m, np.diff(hat, prepend=0), (k + .5) * b, .16)
    s = T(b * .96)
    f = F(38 + (0, 0, 1, 0, 0, 3, 1, 0)[k % 8])
    put(m, sum(np.sin(2 * np.pi * f * h * s + h) / h for h in range(1, 14)) * np.minimum(1, s * 60) * np.exp(-s * 3.2) * (1 + .5 * np.sign(np.sin(2 * np.pi * 27 * s))), k * b, .3)
for bar in range(4):
    for q, n in JINGLE:
        put(m, toy(n + (1 if bar == 3 else 0), .7, .02), (bar * 8 + q * 1.5) * b, .34)
save("chase_music", np.tanh(room(m, .7, .16) * 1.2), .8)
# caught: his intro sting, all its notes at once
t = T(1.7)
x = sum(toy(n + d, 1.7, .03) for n in (67, 71, 74) for d in (0, .55, -12, 12.4))
x = np.tanh(x * 1.3 + 1.5 * rng.normal(size=len(t)) * np.exp(-t * 20) + 1.4 * np.sin(2 * np.pi * np.cumsum(66 * np.exp(-t * .9)) / SR) * np.exp(-t * 2)) * np.minimum(1, (1.7 - t) * 6)
save("jumpscare", x, .95)
