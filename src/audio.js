// Every sound is synthesised here, so there are no audio files to download and nothing to license.
let ctx, out, rev, B = {};
const SR = 32000;
const noise = n => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = Math.random() * 2 - 1; return a; };
function lp(a, fc, fc2 = fc) { let y = 0; for (let i = 0; i < a.length; i++) { const f = fc * Math.pow(fc2 / fc, i / a.length), k = 1 - Math.exp(-2 * Math.PI * f / SR); y += k * (a[i] - y); a[i] = y; } return a; }
function hp(a, fc) { let y = 0; const k = 1 - Math.exp(-2 * Math.PI * fc / SR); for (let i = 0; i < a.length; i++) { y += k * (a[i] - y); a[i] -= y; } return a; }
const env = (a, t, at = 0.0004) => { for (let i = 0; i < a.length; i++) { const s = i / SR; a[i] *= Math.min(1, s / at) * Math.exp(-s / t); } return a; };
function tone(n, f0, f1, t, shape = Math.sin) { const a = new Float32Array(n); let p = 0; for (let i = 0; i < n; i++) { const s = i / SR; p += 2 * Math.PI * (f1 + (f0 - f1) * Math.exp(-s / t)) / SR; a[i] = shape(p); } return a; }
function mix(len, ...parts) { const o = new Float32Array(Math.ceil(len * SR)); for (const [a, g, at = 0] of parts) { const s = Math.floor(at * SR); for (let i = 0; i < a.length && i + s < o.length; i++) o[i + s] += a[i] * g; } return o; }
const drive = (a, g) => { for (let i = 0; i < a.length; i++) a[i] = Math.tanh(a[i] * g); return a; };
function buf(a) { let m = 0; for (const v of a) m = Math.max(m, Math.abs(v)); const b = ctx.createBuffer(1, a.length, SR), d = b.getChannelData(0); const f = Math.floor(0.01 * SR); for (let i = 0; i < a.length; i++) d[i] = a[i] / (m || 1) * 0.95 * Math.min(1, (a.length - i) / f); return b; }
const S = x => Math.floor(x * SR);
const click = (f, t, g = 1) => env(mix(t * 6, [tone(S(t * 6), f, f * 0.96, 0.02), 0.5 * g], [tone(S(t * 6), f * 2.73, f * 2.7, 0.02), 0.3 * g], [hp(noise(S(t * 2)), 2500), 0.8 * g]), t);

function gun(crack, body, tail, low) { // pressure crack, chest thump, room tail, metal action
  const a = mix(0.9,
    [env(hp(noise(S(0.03)), 1400), crack), 1.5], [env(lp(noise(S(0.25)), 5200, 500), body), 1.9], [env(tone(S(0.3), low * 3.2, low, 0.018), body * 1.5), 1.7],
    [env(lp(noise(S(0.85)), 2600, 260), tail, 0.006), 0.42, 0.012], [click(2100, 0.008), 0.22, 0.045], [click(1300, 0.012), 0.2, 0.075]);
  return buf(drive(a, 2.1));
}
function make() {
  B.pistol = gun(0.004, 0.045, 0.17, 62); B.rifle = gun(0.003, 0.030, 0.12, 78);
  B.cannon = buf(drive(mix(0.5, [env(lp(noise(S(0.3)), 3400, 300), 0.05), 1.6], [env(tone(S(0.3), 260, 90, 0.03), 0.07), 1.2]), 1.8));
  const boom = mix(2.2, [env(hp(noise(S(0.05)), 900), 0.006), 1.3], [env(lp(noise(S(1.8)), 3200, 90), 0.34, 0.002), 2.4], [env(tone(S(1.2), 150, 31, 0.07), 0.34), 2.2], [env(lp(noise(S(2.1)), 700, 60), 0.62, 0.03), 0.9, 0.05]);
  for (let i = 0; i < 16; i++) { const t = 0.12 + Math.random() * 0.9; for (const [a, g, at] of [[click(700 + Math.random() * 2600, 0.010 + Math.random() * 0.03), 0.16 * (1.2 - t), t]]) { const s = S(at); for (let k = 0; k < a.length && k + s < boom.length; k++) boom[k + s] += a[k] * g; } }
  B.boom = buf(drive(boom, 1.9));
  for (let i = 0; i < 3; i++) { const f = 820 + i * 330; B['hit' + i] = buf(mix(0.3, [env(hp(noise(S(0.02)), 1500), 0.004), 1], [env(tone(S(0.28), f, f * 0.97, 0.05), 0.035), 0.55], [env(tone(S(0.28), f * 2.41, f * 2.38, 0.05), 0.022), 0.4], [env(tone(S(0.28), f * 3.87, f * 3.8, 0.05), 0.014), 0.3])); }
  B.wall = buf(mix(0.5, [env(lp(noise(S(0.2)), 2600, 300), 0.03), 1.4], [env(tone(S(0.1), 240, 110, 0.02), 0.03), 0.8], [env(hp(noise(S(0.4)), 2200), 0.09, 0.02), 0.16, 0.04]));
  B.reload1 = buf(mix(0.35, [click(900, 0.012), 1], [click(520, 0.02), 0.9, 0.05], [env(hp(noise(S(0.12)), 1800), 0.05, 0.02), 0.25, 0.06]));
  B.reload2 = buf(mix(0.4, [env(hp(noise(S(0.08)), 1500), 0.04, 0.02), 0.3], [click(640, 0.018), 1, 0.07], [click(380, 0.02), 0.9, 0.085]));
  B.reload3 = buf(mix(0.4, [click(1250, 0.010), 0.8], [env(hp(noise(S(0.07)), 2000), 0.03, 0.01), 0.35, 0.02], [click(760, 0.016), 1.1, 0.11], [click(1900, 0.006), 0.5, 0.12]));
  B.empty = buf(mix(0.1, [click(1700, 0.006), 1], [click(900, 0.008), 0.6, 0.012]));
  B.swish = buf(env(hp(lp(noise(S(0.3)), 800, 5200), 500), 0.09, 0.05));
  const sl = mix(0.7, [env(lp(noise(S(0.4)), 4200, 240), 0.07), 1.8], [env(tone(S(0.5), 210, 44, 0.05), 0.15), 1.9]); for (let i = 0; i < 7; i++) { const a = click(500 + Math.random() * 1700, 0.02 + Math.random() * 0.03), s = S(0.01 + Math.random() * 0.22); for (let k = 0; k < a.length && k + s < sl.length; k++) sl[k + s] += a[k] * 0.35; }
  B.smash = buf(drive(sl, 1.8));
  B.push = buf(drive(mix(1.1, [env(lp(noise(S(1)), 300, 2400), 0.22, 0.05), 1.2], [env(tone(S(1), 120, 28, 0.12), 0.35), 1.8]), 1.5));
  B.hurt = buf(drive(mix(0.5, [env(lp(noise(S(0.3)), 1400, 200), 0.05), 1.6], [env(tone(S(0.4), 130, 48, 0.04), 0.11), 1.8]), 1.6));
  B.bolt = buf(mix(0.35, [env(tone(S(0.3), 1500, 320, 0.05), 0.07), 0.9], [env(hp(noise(S(0.1)), 2600), 0.02), 0.5]));
  B.rocket = buf(env(lp(noise(S(1.2)), 900, 2600), 0.5, 0.06));
  B.arm = buf(mix(0.16, [env(tone(S(0.07), 2350, 2350, 1), 0.05), 1], [env(tone(S(0.07), 2350, 2350, 1), 0.05), 1, 0.085]));
  B.blip = buf(env(tone(S(0.06), 2900, 2900, 1), 0.03)); B.tap = buf(mix(0.06, [click(2400, 0.004), 0.7]));
  const horn = (f, l) => { const a = new Float32Array(S(l)); let p = 0, q = 0; for (let i = 0; i < a.length; i++) { const s = i / SR; p += f / SR; q += f * 1.008 / SR; a[i] = ((p % 1) - 0.5 + (q % 1) - 0.5) * Math.min(1, s / 0.04) * Math.min(1, (l - s) / 0.25); } return lp(a, 1100); };
  B.wave = buf(drive(mix(1.3, [horn(98, 1.1), 1.2], [horn(147, 1.1), 0.7]), 1.3)); B.clear = buf(mix(1.1, [horn(196, 0.35), 0.8], [horn(247, 0.35), 0.8, 0.16], [horn(294, 0.7), 0.9, 0.32]));
  B.pick = buf(mix(0.5, [env(tone(S(0.3), 660, 660, 1), 0.1), 0.8], [env(tone(S(0.35), 990, 990, 1), 0.12), 0.8, 0.08]));
}

export const audio = {
  on: true,
  start() {
    if (ctx) { ctx.resume(); return; }
    ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    const c = ctx.createDynamicsCompressor(); c.threshold.value = -14; c.ratio.value = 5; c.attack.value = 0.002; c.release.value = 0.16; c.connect(ctx.destination);
    out = ctx.createGain(); out.gain.value = 0.9; out.connect(c);
    const n = ctx.sampleRate * 0.5, ir = ctx.createBuffer(2, n, ctx.sampleRate); // a small furnished room
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let y = 0; for (let i = 0; i < n; i++) { const t = i / ctx.sampleRate; y += 0.45 * ((Math.random() * 2 - 1) - y); d[i] = y * Math.exp(-t / 0.085) * (t < 0.004 ? 0 : 1); } }
    rev = ctx.createConvolver(); rev.buffer = ir; const g = ctx.createGain(); g.gain.value = 0.5; rev.connect(g); g.connect(out);
    make();
  },
  mute(m) { this.on = !m; if (out) out.gain.value = m ? 0 : 0.9; },
  pause(p) { if (ctx) p ? ctx.suspend() : ctx.resume(); },
  play(name, { gain = 1, pan = 0, rate = 1, wet = 0.35, delay = 0 } = {}) {
    if (!ctx || !this.on || !B[name]) return;
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = B[name]; s.playbackRate.value = rate * (0.97 + Math.random() * 0.06); g.gain.value = gain; s.connect(g);
    let t = g; if (ctx.createStereoPanner) { t = ctx.createStereoPanner(); t.pan.value = Math.max(-0.9, Math.min(0.9, pan)); g.connect(t); }
    t.connect(out); if (wet) { const w = ctx.createGain(); w.gain.value = wet; t.connect(w); w.connect(rev); } s.start(ctx.currentTime + delay);
  },
  /** the buzz of a drone: four motors slightly out of tune with each other */
  hum(base, size) {
    if (!ctx) return { set() {}, stop() {} };
    const g = ctx.createGain(), f = ctx.createBiquadFilter(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain(), o = []; g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 900; f.Q.value = 0.6;
    for (const d of size > 1 ? [1, 1.013, 0.5] : [1, 1.021]) { const x = ctx.createOscillator(); x.type = 'sawtooth'; x.frequency.value = base * d; x.connect(f); x.start(); o.push([x, d]); }
    f.connect(g); g.connect(p); p.connect(out);
    return {
      set(dist, pan, rev_) { const t = ctx.currentTime; g.gain.setTargetAtTime(Math.min(0.20, 0.10 * size / (0.4 + dist * dist * 0.55)), t, 0.06); f.frequency.setTargetAtTime(600 + 2600 / (0.6 + dist), t, 0.08); if (p.pan) p.pan.setTargetAtTime(Math.max(-0.9, Math.min(0.9, pan)), t, 0.05); for (const [x, d] of o) x.frequency.setTargetAtTime(base * d * rev_, t, 0.07); },
      stop() { const t = ctx.currentTime; g.gain.setTargetAtTime(0, t, 0.05); for (const [x] of o) { x.frequency.setTargetAtTime(30, t, 0.15); x.stop(t + 0.5); } }
    };
  }
};
