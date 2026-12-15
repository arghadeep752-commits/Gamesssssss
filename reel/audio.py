# Music + SFX for "অহংকার", all synthesised, mixed under the ElevenLabs voice -> audio/mix.wav
import numpy as np
from scipy import signal
from scipy.io import wavfile
SR = 44100
END = 162.26
DUR = END + .4
N = int(DUR * SR)
rng = np.random.default_rng(3)
def T(n): return np.arange(n) / SR
def place(buf, x, at, g=1.0):
    i = int(at * SR); j = min(len(buf), i + len(x))
    if i < 0 or i >= len(buf): return
    buf[i:j] += x[:j - i] * g
def bp(x, lo, hi, order=2):
    b, a = signal.butter(order, [lo / (SR / 2), min(hi / (SR / 2), .99)], 'band'); return signal.lfilter(b, a, x)
def lp(x, f, order=2):
    b, a = signal.butter(order, f / (SR / 2), 'low'); return signal.lfilter(b, a, x)
def hp(x, f, order=2):
    b, a = signal.butter(order, f / (SR / 2), 'high'); return signal.lfilter(b, a, x)
def midi(m): return 440 * 2 ** ((m - 69) / 12)

# ---------------- SFX ----------------
def whoosh(dur=.35, up=True):
    n = int(dur * SR); x = rng.standard_normal(n); t = T(n)
    lo, hi = bp(x, 250, 1200), bp(x, 1500, 6000); k = np.linspace(0, 1, n) if up else np.linspace(1, 0, n)
    return (lo * (1 - k) + hi * k) * np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 1.5 * 1.6
def thud(f0=70, dur=.35, g=1):
    n = int(dur * SR); t = T(n); f = f0 * (1 + 1.5 * np.exp(-t * 30))
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 12) + lp(rng.standard_normal(n), 900) * np.exp(-t * 40) * .6
    return x * g
def chime(f=1760, dur=.8):
    n = int(dur * SR); t = T(n)
    return (np.sin(2 * np.pi * f * t) + .5 * np.sin(2 * np.pi * f * 2.01 * t) + .3 * np.sin(2 * np.pi * f * 3 * t)) * np.exp(-t * 6) * np.minimum(1, t / .003) * .5
def sparkle_sfx():
    out = np.zeros(int(.7 * SR))
    for i, f in enumerate([2093, 2637, 3136, 4186]): place(out, chime(f, .5) * .5, i * .05)
    return out
def popsfx(f=600):
    n = int(.12 * SR); t = T(n); fr = f * (1 + 20 * t); return np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.exp(-t * 40)
def boing(f=220, dur=.5):
    n = int(dur * SR); t = T(n); fr = f * (1 + .35 * np.sin(2 * np.pi * 9 * t) * np.exp(-t * 3)) * (1 + t)
    return np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.exp(-t * 5) * .6
def coin_clink(f=3200):
    n = int(.25 * SR); t = T(n)
    return (np.sin(2 * np.pi * f * t) + .6 * np.sin(2 * np.pi * f * 1.48 * t) + .3 * np.sin(2 * np.pi * f * 2.3 * t)) * np.exp(-t * 18) * .4
def tweet():
    out = np.zeros(int(1.2 * SR))
    for i in range(4):
        n = int(.1 * SR); t = T(n); fr = 3200 + 900 * np.sin(2 * np.pi * 30 * t)
        place(out, np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.sin(np.pi * t / .1) * .25, i * .25)
    return out
def cricket(dur=2.0):
    n = int(dur * SR); t = T(n); car = np.sin(2 * np.pi * 4500 * t)
    gate = (np.sin(2 * np.pi * 30 * t) > 0) * (np.sin(2 * np.pi * 1.6 * t) > .3)
    return car * lp(gate.astype(float), 200) * .25
def heartbeat():
    out = np.zeros(int(.8 * SR)); place(out, thud(55, .3, .8), 0); place(out, thud(50, .3, .6), .22); return out
def riser(dur=2.0):
    n = int(dur * SR); t = T(n); f = 200 * (2 ** (t / dur * 2.5))
    return (np.sin(2 * np.pi * np.cumsum(f) / SR) * .3 + bp(rng.standard_normal(n), 800, 5000) * .3 * (t / dur)) * (t / dur) ** 2
def wind(dur):
    n = int(dur * SR); t = T(n); x = bp(rng.standard_normal(n), 300, 1400) * (0.4 + .6 * np.sin(np.pi * t / dur))
    return x * .5
def stamp():
    out = np.zeros(int(.8 * SR)); place(out, thud(48, .6, 1.0), 0); place(out, hp(rng.standard_normal(int(.15 * SR)), 1500) * np.exp(-T(int(.15 * SR)) * 30) * .5, 0); return out

sfx = np.zeros(N)
cuts = [4.36, 7.1, 11.16, 13.6, 15.6, 18.48, 22.3, 25.0, 27.72, 31.88, 36.24, 39.24, 41.55, 45.4, 47.8, 50.24, 54.04, 58.48, 60.75, 64.08, 66.4, 70.1, 72.48, 75.24, 80.28, 84.4, 89.55, 93.56, 95.72, 99.2, 101.8, 107.98, 110.48, 116.1, 121.9, 125.0, 127.64, 131.0, 135.88, 141.0]
for c in cuts: place(sfx, whoosh(.36), c - .22, .3)
# hook
place(sfx, stamp(), 0.02, .7); place(sfx, sparkle_sfx(), .1, .3); place(sfx, whoosh(.4, False), 3.0, .3); place(sfx, boing(260, .4), 3.3, .25)
# storybook pages + sparkle
for k in range(3): place(sfx, bp(rng.standard_normal(int(.25 * SR)), 1200, 6000) * np.sin(np.pi * T(int(.25 * SR)) / .25) * .35, 4.45 + k * .9)
place(sfx, sparkle_sfx(), 5.8, .3); place(sfx, popsfx(700), 8.4, .4); place(sfx, popsfx(900), 9.5, .25)
# rich man: pop, coins, burst
place(sfx, popsfx(500), 13.65, .5)
for i in range(22): place(sfx, coin_clink(2600 + (i * 373) % 1400), 14.4 + i * .055 + (i % 3) * .01, .35)
place(sfx, sparkle_sfx(), 15.0, .35)
# classroom chalk
for i in range(6): place(sfx, bp(rng.standard_normal(int(.12 * SR)), 2000, 7000) * .25, 15.8 + i * .22)
# wealth / power / success
place(sfx, popsfx(500), 19.8, .5); [place(sfx, coin_clink(3000 + i * 200), 19.85 + i * .05, .3) for i in range(6)]
place(sfx, popsfx(650), 20.5, .45); place(sfx, popsfx(800), 21.4, .45); place(sfx, sparkle_sfx(), 21.45, .35)
# puffing up + stomp on the globe
place(sfx, riser(.9), 22.4, .35); place(sfx, sparkle_sfx(), 23.2, .3); place(sfx, popsfx(700), 24.2, .35)
place(sfx, stamp(), 26.85, .8)
# teacher bubble, X
place(sfx, popsfx(600), 30.5, .4); place(sfx, thud(90, .25, .6), 31.25, .5)
# hourglass ticks
for i in range(14): place(sfx, hp(rng.standard_normal(int(.03 * SR)), 3000) * np.exp(-T(int(.03 * SR)) * 150) * .5, 32.0 + i * .3, .4)
# sadhu walking: staff taps + birds
for i in range(5): place(sfx, thud(180, .12, .35), 36.5 + i * .5)
place(sfx, tweet(), 36.6, .35)
place(sfx, popsfx(500), 40.3, .45); place(sfx, chime(1046, 1.0), 40.35, .2)
place(sfx, popsfx(600), 44.2, .4)
place(sfx, popsfx(500), 46.7, .4); place(sfx, boing(180, .5), 46.75, .3)
place(sfx, popsfx(700), 48.9, .4)
place(sfx, popsfx(600), 50.4, .35); place(sfx, stamp(), 53.25, .7)
# reveal
place(sfx, heartbeat(), 54.8, .5); place(sfx, heartbeat(), 55.6, .5); place(sfx, heartbeat(), 56.4, .55); place(sfx, stamp(), 57.22, 1.0); place(sfx, sparkle_sfx(), 57.3, .3)
# protest
place(sfx, whoosh(.3), 58.6, .4); place(sfx, stamp(), 63.1, .6)
# silence: wind + birds + dots
place(sfx, wind(2.4), 64.1, .25); place(sfx, tweet(), 64.3, .25)
for i in range(3): place(sfx, popsfx(900 + i * 150), 64.7 + i * .45, .25)
place(sfx, popsfx(800), 69.3, .35)
# shadow crown
place(sfx, riser(.5), 70.2, .3); place(sfx, sparkle_sfx(), 70.7, .35); place(sfx, chime(1568, 1.0), 71.4, .35)
# speechless crickets
place(sfx, cricket(2.6), 72.6, .5)
# rich crown lands
place(sfx, popsfx(500), 78.6, .35); place(sfx, whoosh(.25, False), 79.2, .3); place(sfx, stamp(), 79.45, .7); place(sfx, sparkle_sfx(), 79.5, .35)
# ghost crown
place(sfx, chime(1318, 1.2), 81.5, .25); place(sfx, sparkle_sfx(), 82.8, .3)
# split screen zap + eye
place(sfx, whoosh(.3), 85.3, .4); place(sfx, chime(2093, .6), 87.5, .3)
# crown dodges
for tt in [90.4, 91.3, 92.2]: place(sfx, whoosh(.2), tt, .3)
place(sfx, popsfx(600), 92.3, .35)
# dusk
place(sfx, wind(3.0), 93.6, .2); place(sfx, chime(880, 1.4), 97.8, .3)
place(sfx, tweet(), 99.3, .3); place(sfx, whoosh(.5, False), 100.6, .3); place(sfx, thud(120, .3, .5), 101.15, .6)
# dive underground
place(sfx, whoosh(1.2, False), 102.9, .35); place(sfx, thud(45, .8, .6), 105.2, .7); place(sfx, popsfx(600), 106.3, .3)
# lesson card
place(sfx, chime(784, 1.5), 108.1, .3); place(sfx, chime(1046, 1.5), 108.7, .3)
for tt in [111.4, 112.5, 113.5, 114.4]: place(sfx, popsfx(500 + (tt % 1) * 400), tt, .45); place(sfx, sparkle_sfx(), tt + .2, .15)
for tt in [117.9, 119.5, 120.9]: place(sfx, boing(240, .4), tt, .35)
place(sfx, popsfx(700), 124.3, .3)
place(sfx, whoosh(.6, False), 125.1, .35); place(sfx, sparkle_sfx(), 126.4, .35)
place(sfx, riser(1.5), 127.7, .25); place(sfx, boing(200, .6), 129.5, .35)
place(sfx, popsfx(600), 133.3, .25); place(sfx, chime(1568, 1.2), 134.8, .3)
place(sfx, riser(2.2), 138.0, .3); place(sfx, popsfx(600), 139.9, .35); place(sfx, thud(90, .25, .6), 140.25, .5)
place(sfx, popsfx(500), 143.4, .45)
# outro: Golpo Verse card, subscribe click + bell, like, share, 1K target, red heart
O = 145.5
place(sfx, whoosh(.4), 145.1, .35); place(sfx, popsfx(450), 145.35, .55); place(sfx, sparkle_sfx(), 145.5, .35)
place(sfx, popsfx(650), 145.7, .35); place(sfx, popsfx(800), 146.05, .3)
place(sfx, thud(160, .08, .5), O + 2.51, .6); place(sfx, hp(rng.standard_normal(int(.03 * SR)), 2500) * .6, O + 2.51, .5)
for k in range(3): place(sfx, chime(1975, .7) * .7, O + 2.71 + k * .16, .4)
place(sfx, chime(1318, 1.2), O + 4.4, .3)
place(sfx, popsfx(700), O + 6.67, .5); place(sfx, sparkle_sfx(), O + 6.7, .3)
place(sfx, whoosh(.3), O + 8.45, .4); place(sfx, sparkle_sfx(), O + 8.55, .3)
place(sfx, whoosh(.45), O + 9.5, .4)
for i in range(22): place(sfx, hp(rng.standard_normal(int(.02 * SR)), 3000) * np.exp(-T(int(.02 * SR)) * 150) * .6, O + 9.9 + i * .075, .35)
place(sfx, stamp(), O + 11.6, .55); place(sfx, sparkle_sfx(), O + 11.65, .4); place(sfx, chime(1568, 1.0), O + 11.65, .3)
place(sfx, popsfx(600), O + 11.65, .35)
place(sfx, popsfx(900), O + 13.84, .5); place(sfx, chime(2093, .8), O + 13.9, .3)
for k in range(8): place(sfx, popsfx(1000 + k * 80) * .5, O + 14.2 + k * .2, .25)

# ---------------- music: soft Indian-flavoured underscore ----------------
music = np.zeros(N)
plk_cache = {}
def pluck(f, dur=.5):
    n = int(dur * SR); p = max(2, int(SR / f)); buf = rng.uniform(-1, 1, p); out = np.zeros(n)
    for i in range(n):
        out[i] = buf[i % p]; buf[i % p] = .5 * (buf[i % p] + buf[(i + 1) % p]) * .996
    return out
def sitar(m, dur=.9, g=1.0):
    k = ('s', m, round(dur, 2))
    if k not in plk_cache:
        x = pluck(midi(m), dur); n = len(x); t = T(n)
        x = x + .35 * np.sin(2 * np.pi * midi(m) * 2.002 * t) * np.exp(-t * 4)  # buzz-ish overtone
        x = bp(x, 150, 5000) * np.exp(-t * 2.5)
        plk_cache[k] = x / (np.max(np.abs(x)) + 1e-9)
    return plk_cache[k] * g
def tanpura(t0, t1, root=50, g=1.0):
    n = int((t1 - t0) * SR); t = T(n); x = np.zeros(n)
    for m, a in [(root + 7, .5), (root + 12, .6), (root + 12, .6), (root, .8)]:
        f = midi(m); x += a * (np.sin(2 * np.pi * f * t) + .5 * np.sin(2 * np.pi * f * 2 * t) + .3 * np.sin(2 * np.pi * f * 3 * t)) * (.75 + .25 * np.sin(2 * np.pi * .9 * t + m))
    x = lp(x, 2000) * np.minimum(1, t / 1.0) * np.minimum(1, (t1 - t0 - t) / 1.0)
    place(music, x / 4 * .5, t0, g)
def pad(ms, t0, dur, g=1.0):
    n = int(dur * SR); t = T(n); x = np.zeros(n)
    for m in ms:
        for d in (-.004, 0, .005):
            ph = np.cumsum(midi(m) * (1 + d) * (1 + .003 * np.sin(2 * np.pi * 5 * t))) / SR; x += 2 * (ph % 1) - 1
    x = lp(x / (len(ms) * 3), 1000) * np.minimum(1, t / .8) * np.minimum(1, (dur - t) / .8)
    place(music, x, t0, g)
def tabla(t0, t1, bpm=84, g=1.0):
    b = 60 / bpm; t = t0; i = 0
    pat = [(0, 'dha'), (.5, 'na'), (1, 'na'), (1.5, 'dha'), (2, 'dha'), (2.5, 'na'), (3, 'tin'), (3.5, 'na')]
    while t < t1 - .05:
        for off, s in pat:
            tt = t + off * b
            if tt >= t1: break
            if s == 'dha': place(music, thud(95, .25, .55), tt, g); place(music, chime(620, .15) * .25, tt, g)
            elif s == 'na': place(music, chime(780, .12) * .35, tt, g)
            else: place(music, chime(700, .1) * .22, tt, g)
        t += 4 * b; i += 1
# raga-ish melodies (D based). Bilawal (major) and Bhairavi-ish (minor) phrases: (beat, midi)
MAJ = [(0, 74), (1, 76), (1.5, 78), (2, 79), (3, 81), (4, 79), (5, 78), (5.5, 76), (6, 74), (7, 71)]
MIN = [(0, 74), (1, 75), (2, 77), (3, 79), (4, 77), (4.5, 75), (5, 74), (6, 72), (7, 74)]
def melody(t0, t1, phrase, bpm=84, g=1.0, oct=0):
    b = 60 / bpm; t = t0
    while t < t1 - .2:
        for bt, m in phrase:
            if t + bt * b < t1 - .1: place(music, sitar(m - 12 + oct, .9, .55), t + bt * b, g)
        t += 8 * b
tanpura(0, 11.2, 50, .9); place(music, chime(1175, 1.5) * .6, 0.1); place(music, chime(880, 1.5) * .5, 4.4)
melody(4.4, 11.0, MIN, 70, .55)
tanpura(11.1, 36.3, 50, .7); melody(11.2, 36.0, MAJ, 84, .75); tabla(11.2, 36.0, 84, .55)
tanpura(36.2, 58.6, 50, .8); melody(36.3, 50.0, MAJ, 72, .5); pad((62, 66, 69), 41.5, 4.0, .18); pad((62, 65, 69), 50.2, 4.0, .2)
pad((50, 57, 62, 65), 54.0, 4.6, .28)
pad((50, 56, 62), 58.5, 5.6, .22); tabla(58.5, 64.0, 100, .4)
tanpura(64.0, 75.3, 50, .55); pad((62, 65, 69), 66.4, 6.0, .16)
tanpura(75.2, 95.8, 50, .75); melody(75.3, 95.5, MIN, 76, .5); tabla(75.3, 93.4, 76, .35)
pad((50, 57, 62, 65), 93.5, 14.5, .22); melody(95.8, 107.5, MIN, 60, .4, 0)
tanpura(108.0, 135.9, 50, .7); melody(110.4, 135.5, MAJ, 84, .6); tabla(110.4, 135.5, 84, .4)
tanpura(135.8, 145.4, 50, .8); pad((50, 57, 62, 66), 135.9, 9.4, .25); melody(135.9, 144.8, MAJ, 66, .5)
# outro: bright and upbeat
tanpura(145.2, 162.4, 50, .7); melody(145.4, 160.6, MAJ, 100, .8); tabla(145.4, 160.6, 100, .6)
pad((50, 57, 62, 66), 145.3, 15.3, .2)
pad((50, 57, 62, 66, 69), 160.5, 1.8, .4)
for m in (62, 66, 69, 74): place(music, sitar(m - 12, 1.6, .5), 160.6)
music = lp(music, 7000)

# ---------------- VO + mix ----------------
vsr, vo = wavfile.read('audio/vo_full.wav'); vo = vo.astype(np.float64)
if vo.ndim > 1: vo = vo.mean(1)
vo /= 32768.0 if np.max(np.abs(vo)) > 2 else 1.0
if vsr != SR: vo = signal.resample_poly(vo, SR, vsr)
vo = hp(vo, 80)
vo = vo / np.max(np.abs(vo)) * .9
VO = np.zeros(N); VO[:min(N, len(vo))] = vo[:N]
venv = lp(np.abs(VO), 5); duck = 1 - .6 * np.clip(venv / .04, 0, 1)
mix = VO * 1.0 + music * .2 * duck + sfx * .5
fade = np.ones(N); fl = int(.6 * SR); fade[-fl:] = np.linspace(1, 0, fl); mix *= fade
mix = mix / np.max(np.abs(mix)) * .89
wavfile.write('audio/mix.wav', SR, (np.stack([mix, mix], 1) * 32767).astype(np.int16))
print('mix ok', round(DUR, 2), 's, rms dB', round(20 * np.log10(np.sqrt(np.mean(mix ** 2))), 1))
