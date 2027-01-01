import { RoomTracker, expSO3, logSO3, mat3Mul, mat3T } from '../src/tracker.js';
import { makeRoom, camera } from './synth.mjs';
const W = 72, H = 128; // portrait 9:16
const room = makeRoom(3), cam = camera(W, H, 66, room), D = 180 / Math.PI;
function rot(yaw, pitch, roll) { // world from camera; yaw right positive, y is down
  const Y = expSO3(0, yaw, 0), P = expSO3(pitch, 0, 0), Z = expSO3(0, 0, roll); const t = new Float64Array(9), o = new Float64Array(9); return mat3Mul(mat3Mul(Y, P, t), Z, o).slice();
}
function run(name, path, { mask = null, fps = 24, secs = 10, opts = () => ({}), walk = () => [0, 0, 0], blur = true } = {}) {
  const T = new RoomTracker(W, H, 66); const dt = 1 / fps; let R0 = null, E0 = null, worst = 0, sum = 0, n = 0, ms = 0, resets = 0;
  for (let i = 0; i < secs * fps; i++) {
    const t = i * dt, R = rot(...path(t)); const bl = blur ? [0, 1, 2, 3, 4].map(k => rot(...path(t - 0.012 + k * 0.004))) : null;
    const g = cam(R, walk(t), { ...opts(t), blur: bl });
    T.mask = mask ? mask(t) : null; const a = performance.now(); const E = T.track(g, dt); ms += performance.now() - a;
    if (i === 0) { R0 = R; E0 = E.slice(); }
    const gt = mat3Mul(mat3T(R0), R, new Float64Array(9)), es = mat3Mul(mat3T(E0), E, new Float64Array(9));
    const e = Math.hypot(...logSO3(mat3Mul(mat3T(gt), es, new Float64Array(9)))) * D; worst = Math.max(worst, e); sum += e; n++; if (T.lost) resets++;
    var endErr = e;
  }
  console.log(name.padEnd(34), 'mean', (sum / n).toFixed(2), 'worst', worst.toFixed(2), 'end', endErr.toFixed(2), 'deg   lost', resets, '  ', (ms / n).toFixed(2), 'ms');
}
const S = Math.sin;
run('hold still, shaky hand', t => [0.01 * S(t * 7), 0.008 * S(t * 9), 0.005 * S(t * 5)]);
run('slow look around', t => [0.9 * S(t * 0.7), 0.15 * S(t * 1.1), 0.03 * S(t)]);
run('full turn in 5 s', t => [t * 2 * Math.PI / 5, 0.1 * S(t), 0]);
run('fast snaps 200 deg/s', t => [1.2 * S(t * 2.9), 0.25 * S(t * 2.1), 0.05 * S(t * 2)]);
run('fast, 15 fps camera', t => [1.0 * S(t * 2.2), 0.2 * S(t * 1.7), 0], { fps: 15 });
run('exposure pumping', t => [0.8 * S(t), 0.1 * S(t * 1.3), 0], { opts: t => ({ gain: 0.8 + 0.35 * S(t * 3) }) });
run('hand waving over the view', t => [0.5 * S(t * 0.9), 0.1 * S(t), 0], { opts: t => ({ hand: [W / 2 + 30 * S(t * 6), H * 0.6 + 20 * S(t * 4), 20] }) });
run('same, hand position known', t => [0.5 * S(t * 0.9), 0.1 * S(t), 0], { mask: t => ({ x: 0.5 + 30 / W * S((t - .06) * 6), y: 0.6 + 20 / H * S((t - .06) * 4), r: 0.4 }), opts: t => ({ hand: [W / 2 + 30 * S(t * 6), H * 0.6 + 20 * S(t * 4), 20] }) });
run('walking about', t => [0.8 * S(t * 0.6), 0.05 * S(t * 11), 0.02 * S(t * 5)], { walk: t => [0.7 * S(t * 0.5), 0.03 * S(t * 11), 0.6 * S(t * 0.4)] });
run('dark noisy room', t => [0.7 * S(t), 0.1 * S(t * 1.3), 0], { opts: () => ({ gain: 0.25, noise: 7 }) });
