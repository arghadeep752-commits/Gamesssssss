# Stand-in art for the Third Person Shooter template, used until the CC0 asset packs are added:
# a prototype grid texture (like Unity's grid playgrounds) and a few short synthesized sounds.
#   python3 ci/tools/tps_placeholders.py <out dir>
import math, os, struct, sys, wave, random
from PIL import Image, ImageDraw, ImageFilter

out = sys.argv[1]
os.makedirs(out, exist_ok=True)

def grid(name, size=512, cells=4, base=(235, 235, 235), line=(150, 150, 150), fine=(205, 205, 205)):
    im = Image.new('RGB', (size, size), base)
    d = ImageDraw.Draw(im)
    step = size // cells
    for i in range(cells * 4):
        p = i * step // 4
        d.line([(p, 0), (p, size)], fill=fine, width=1)
        d.line([(0, p), (size, p)], fill=fine, width=1)
    for i in range(cells + 1):
        p = min(i * step, size - 1)
        for w in (-1, 0, 1):
            d.line([(p + w, 0), (p + w, size)], fill=line)
            d.line([(0, p + w), (size, p + w)], fill=line)
    # a little noise so large surfaces don't look flat
    rnd = random.Random(7)
    px = im.load()
    for _ in range(size * size // 6):
        x, y = rnd.randrange(size), rnd.randrange(size)
        r, g, b = px[x, y]; k = rnd.randint(-6, 6)
        px[x, y] = (max(0, min(255, r + k)), max(0, min(255, g + k)), max(0, min(255, b + k)))
    im.save(os.path.join(out, name))

grid('Grid.png')
grid('GridDark.png', base=(120, 124, 130), line=(84, 88, 94), fine=(108, 112, 118))

RATE = 44100
def write_wav(name, samples):
    peak = max(1e-6, max(abs(s) for s in samples))
    with wave.open(os.path.join(out, name), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE)
        w.writeframes(b''.join(struct.pack('<h', int(max(-1, min(1, s / peak * 0.9)) * 32767)) for s in samples))

def noise(seed):
    r = random.Random(seed)
    return lambda: r.uniform(-1, 1)

def lowpass(xs, a):
    y = 0; out = []
    for x in xs: y += a * (x - y); out.append(y)
    return out

def shot(seed, dur=0.32, body=95, crack=0.6):
    n = noise(seed); N = int(RATE * dur); xs = []
    for i in range(N):
        t = i / RATE
        env = math.exp(-t * 18) + 0.25 * math.exp(-t * 6)
        thump = math.sin(2 * math.pi * body * t * (1 - t * 1.5)) * math.exp(-t * 30)
        xs.append((n() * crack * math.exp(-t * 45) + n() * env * 0.5 + thump * 1.2))
    return lowpass(xs, 0.55)

write_wav('Shot.wav', shot(1))
write_wav('EnemyShot.wav', shot(2, body=70, crack=0.45))

def clicks(times, dur, seed):
    n = noise(seed); N = int(RATE * dur); xs = [0.0] * N
    for (t0, f, amp) in times:
        for i in range(int(RATE * 0.05)):
            j = int(t0 * RATE) + i
            if j >= N: break
            t = i / RATE
            xs[j] += amp * (math.sin(2 * math.pi * f * t) * 0.6 + n() * 0.5) * math.exp(-t * 90)
    return xs

write_wav('Reload.wav', clicks([(0.0, 900, 0.6), (0.18, 600, 0.8), (0.75, 1200, 0.7), (0.9, 700, 1.0)], 1.1, 3))
write_wav('Empty.wav', clicks([(0.0, 1400, 1.0)], 0.12, 4))

def tones(notes, dur, seed=5):
    N = int(RATE * dur); xs = [0.0] * N
    for (t0, f, d) in notes:
        for i in range(int(RATE * d)):
            j = int(t0 * RATE) + i
            if j >= N: break
            t = i / RATE
            e = min(1, t * 200) * math.exp(-t * 6)
            xs[j] += e * (math.sin(2 * math.pi * f * t) + 0.3 * math.sin(4 * math.pi * f * t))
    return xs

write_wav('Pickup.wav', tones([(0, 660, 0.25), (0.08, 990, 0.3)], 0.45))
write_wav('Wave.wav', tones([(0, 392, 0.5), (0.18, 523, 0.5), (0.36, 784, 0.8)], 1.2))
write_wav('GameOver.wav', tones([(0, 392, 0.6), (0.3, 330, 0.6), (0.6, 262, 1.2)], 1.9))

def zap(seed, f0, f1, dur):
    n = noise(seed); N = int(RATE * dur); xs = []; ph = 0
    for i in range(N):
        t = i / RATE; f = f0 + (f1 - f0) * (t / dur); ph += 2 * math.pi * f / RATE
        e = math.exp(-t * 7)
        xs.append(e * (0.7 * (1 if math.sin(ph) > 0 else -1) * 0.5 + n() * 0.35))
    return lowpass(xs, 0.35)

write_wav('EnemyHurt.wav', zap(6, 520, 260, 0.18))
write_wav('EnemyDeath.wav', zap(7, 420, 60, 0.9))
print('ok')
