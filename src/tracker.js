// Room tracking from the camera picture alone.
//
// Most browser AR needs a gyroscope. Budget phones often ship without one, so this
// file works out how the phone turned by lining up each camera frame with a recent
// keyframe: dense, photometric, coarse-to-fine, robust to moving things (a hand, a
// person) and to auto-exposure. The accelerometer, which every phone has, keeps the
// horizon level. Solved per frame: pitch, yaw, roll and zoom (walking in or out).
//
// Camera space here: x right, y down, z forward. Conversion to three.js happens in pose.js.

const LEVELS = 3, EDGE = [4, 2, 1];

function mat3Mul(a, b, o) {
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++)
    o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c];
  return o;
}
function mat3T(a) { return new Float64Array([a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]]); }
function expSO3(x, y, z) {
  const t = Math.hypot(x, y, z);
  const A = t < 1e-8 ? 1 : Math.sin(t) / t, B = t < 1e-8 ? 0.5 : (1 - Math.cos(t)) / (t * t);
  return new Float64Array([
    1 - B * (y * y + z * z), B * x * y - A * z, B * x * z + A * y,
    B * x * y + A * z, 1 - B * (x * x + z * z), B * y * z - A * x,
    B * x * z - A * y, B * y * z + A * x, 1 - B * (x * x + y * y)]);
}
function logSO3(R) {
  const c = Math.max(-1, Math.min(1, (R[0] + R[4] + R[8] - 1) / 2)), t = Math.acos(c);
  const k = t < 1e-6 ? 0.5 : t / (2 * Math.sin(t));
  return [k * (R[7] - R[5]), k * (R[2] - R[6]), k * (R[3] - R[1])];
}
function orthonormalise(R) {
  let a = Math.hypot(R[0], R[1], R[2]); R[0] /= a; R[1] /= a; R[2] /= a;
  const d = R[0] * R[3] + R[1] * R[4] + R[2] * R[5];
  R[3] -= d * R[0]; R[4] -= d * R[1]; R[5] -= d * R[2];
  a = Math.hypot(R[3], R[4], R[5]); R[3] /= a; R[4] /= a; R[5] /= a;
  R[6] = R[1] * R[5] - R[2] * R[4]; R[7] = R[2] * R[3] - R[0] * R[5]; R[8] = R[0] * R[4] - R[1] * R[3];
  return R;
}

class Level {
  constructor(w, h, f) {
    this.w = w; this.h = h; this.f = f; this.cx = (w - 1) / 2; this.cy = (h - 1) / 2;
    this.img = new Float32Array(w * h);
  }
}

export class RoomTracker {
  /** w,h: size of the grey frame handed to track(); longFov: field of view of its long side, in degrees */
  constructor(w, h, longFov = 66) {
    this.w = w; this.h = h;
    const f = (Math.max(w, h) / 2) / Math.tan(longFov * Math.PI / 360);
    this.cur = []; this.key = []; this.prev = [];
    for (let i = 0; i < LEVELS; i++) {
      const s = 1 << i, W = Math.floor(w / s), H = Math.floor(h / s);
      this.cur.push(new Level(W, H, f / s));
      const n = W * H;
      this.key.push({ n: 0, idx: new Int32Array(n), J: new Float32Array(n * 4), v: new Float32Array(n), rx: new Float32Array(n), ry: new Float32Array(n) });
    }
    this.tmp = new Float32Array(w * h); this.acc = new Float32Array(w * h);
    this.R = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]); // world <- camera
    this.Rkey = this.R.slice();          // world <- keyframe camera
    this.rel = this.R.slice();           // camera <- keyframe
    this.scale = 1; this.vel = [0, 0, 0];
    this.hasKey = false; this.err = 0; this.quality = 1; this.texture = 0;
    this.zoomRate = 0; this.keyAge = 0; this.lost = 0;
    this.mask = null; // {x,y,r} in 0..1 of the frame: the player's hand, ignored
    this.px = [new Float32Array(Math.max(w, h)), new Float32Array(Math.max(w, h))];
    this.py = [new Float32Array(Math.max(w, h)), new Float32Array(Math.max(w, h))];
  }

  reset() { this.hasKey = false; this.vel = [0, 0, 0]; }

  // high-pass: subtract a wide box blur so exposure changes and lighting gradients vanish
  _prepare(gray) {
    const { w, h } = this, L = this.cur[0].img, rad = Math.max(4, Math.round(Math.min(w, h) / 10));
    const I = this.acc; // integral image
    for (let y = 0; y < h; y++) {
      let s = 0;
      for (let x = 0; x < w; x++) { s += gray[y * w + x]; I[y * w + x] = s + (y ? I[(y - 1) * w + x] : 0); }
    }
    let dev = 0;
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - rad) - 1, y1 = Math.min(h - 1, y + rad);
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - rad) - 1, x1 = Math.min(w - 1, x + rad);
        const a = I[y1 * w + x1] - (x0 >= 0 ? I[y1 * w + x0] : 0) - (y0 >= 0 ? I[y0 * w + x1] : 0) + (x0 >= 0 && y0 >= 0 ? I[y0 * w + x0] : 0);
        const v = gray[y * w + x] - a / ((x1 - x0) * (y1 - y0));
        L[y * w + x] = v; dev += Math.abs(v);
      }
    }
    dev /= w * h; this.texture = dev;
    const g = this.gain = 12 / Math.max(3, dev);
    for (let i = 0; i < L.length; i++) { const v = L[i] * g; L[i] = v > 60 ? 60 : v < -60 ? -60 : v; }
    for (let l = 1; l < LEVELS; l++) {
      const A = this.cur[l - 1], B = this.cur[l];
      for (let y = 0; y < B.h; y++) for (let x = 0; x < B.w; x++) {
        const i = y * 2 * A.w + x * 2;
        B.img[y * B.w + x] = (A.img[i] + A.img[i + 1] + A.img[i + A.w] + A.img[i + A.w + 1]) * 0.25;
      }
    }
    // row and column profiles give a cheap guess for very fast turns
    const M = this.cur[1]; this.px.reverse(); this.py.reverse();
    const px = this.px[0], py = this.py[0]; px.fill(0); py.fill(0);
    for (let y = 0; y < M.h; y++) for (let x = 0; x < M.w; x++) { const v = M.img[y * M.w + x]; px[x] += v / M.h; py[y] += v / M.w; }
  }

  _makeKey() {
    for (let l = 0; l < LEVELS; l++) {
      const { w, h, f, cx, cy, img } = this.cur[l], K = this.key[l], M = this.mask; let n = 0; const mx = M ? M.x * w : 0, my = M ? M.y * h : 0, mr = M ? (M.r * w) ** 2 : 0;
      const th = Math.max(2, (l === 0 ? 4.2 : l === 1 ? 2.6 : 1.6) * this.gain), m = EDGE[l]; // the blur window is cut off at the border, so leave a margin
      for (let y = m; y < h - m; y++) for (let x = m; x < w - m; x++) {
        if (M && (x - mx) ** 2 + (y - my) ** 2 < mr) continue;
        const i = y * w + x, gx = (img[i + 1] - img[i - 1]) * 0.5, gy = (img[i + w] - img[i - w]) * 0.5;
        if (Math.abs(gx) + Math.abs(gy) < th) continue;
        const X = (x - cx) / f, Y = (y - cy) / f, o = n * 4;
        K.J[o] = f * (-X * Y * gx - (1 + Y * Y) * gy);
        K.J[o + 1] = f * ((1 + X * X) * gx + X * Y * gy);
        K.J[o + 2] = f * (-Y * gx + X * gy);
        K.J[o + 3] = gx * (x - cx) + gy * (y - cy);
        K.v[n] = img[i]; K.rx[n] = X; K.ry[n] = Y; n++;
      }
      K.n = n;
    }
    this.Rkey.set(this.R); this.rel = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1]); this.scale = 1; this.keyAge = 0; this.hasKey = true;
  }

  // mean robust cost of a hypothesis at one level
  _cost(l, R, s) {
    const { w, h, f, cx, cy, img } = this.cur[l], K = this.key[l]; let e = 0, m = 0;
    for (let i = 0; i < K.n; i++) {
      const X = K.rx[i], Y = K.ry[i], Z = R[6] * X + R[7] * Y + R[8]; if (Z < 0.1) continue;
      const u = f * s * (R[0] * X + R[1] * Y + R[2]) / Z + cx, v = f * s * (R[3] * X + R[4] * Y + R[5]) / Z + cy;
      if (u < 0 || v < 0 || u >= w - 1 || v >= h - 1) continue;
      const d = Math.abs(img[Math.round(v) * w + Math.round(u)] - K.v[i]); e += d < 20 ? d : 20; m++;
    }
    return m < K.n * 0.18 || m < 12 ? 1e9 : e / m * (1 + 0.35 * (1 - m / K.n));
  }

  _solve(l, R, s, iters) {
    const { w, h, f, cx, cy, img } = this.cur[l], K = this.key[l], J = K.J, m0 = EDGE[l] - 1, m1 = EDGE[l], M = this.mask, mx = M ? M.x * w : 0, my = M ? M.y * h : 0, mr = M ? (M.r * w) ** 2 : 0; let inl = 0, err = 0, seen = 0;
    const A = new Float64Array(16), b = new Float64Array(4), tmp = new Float64Array(9);
    let sigma = l === 2 ? 8 : 6; const hist = this.hist || (this.hist = new Int32Array(64));
    for (let it = 0; it < iters; it++) {
      A.fill(0); b.fill(0); hist.fill(0); err = 0; seen = 0; inl = 0; const hub = sigma * 1.3, cut = sigma * 4.7;
      for (let i = 0; i < K.n; i++) {
        const X = K.rx[i], Y = K.ry[i], Z = R[6] * X + R[7] * Y + R[8]; if (Z < 0.1) continue;
        const u = f * s * (R[0] * X + R[1] * Y + R[2]) / Z + cx, v = f * s * (R[3] * X + R[4] * Y + R[5]) / Z + cy;
        const iu = Math.floor(u), iv = Math.floor(v);
        if (iu < m0 || iv < m0 || iu >= w - m1 || iv >= h - m1) continue;
        if (M && (u - mx) ** 2 + (v - my) ** 2 < mr) continue;
        const a = u - iu, c = v - iv, p = iv * w + iu;
        const e = (img[p] * (1 - a) + img[p + 1] * a) * (1 - c) + (img[p + w] * (1 - a) + img[p + w + 1] * a) * c - K.v[i];
        const ae = e < 0 ? -e : e; seen++; err += ae < 25 ? ae : 25; hist[ae < 31.5 ? (ae * 2) | 0 : 63]++; if (ae > cut) continue;
        const q = 1 - (ae / cut) ** 2, wt = q * q; if (ae < hub) inl++;
        const o = i * 4, j0 = J[o], j1 = J[o + 1], j2 = J[o + 2], j3 = J[o + 3];
        A[0] += wt * j0 * j0; A[1] += wt * j0 * j1; A[2] += wt * j0 * j2; A[3] += wt * j0 * j3;
        A[5] += wt * j1 * j1; A[6] += wt * j1 * j2; A[7] += wt * j1 * j3;
        A[10] += wt * j2 * j2; A[11] += wt * j2 * j3; A[15] += wt * j3 * j3;
        b[0] += wt * j0 * e; b[1] += wt * j1 * e; b[2] += wt * j2 * e; b[3] += wt * j3 * e;
      }
      if (seen < 24) return { ok: false, R, s, err: 99, seen: 0, inl: 0 };
      err /= seen; let med = 0, c0 = 0; while (c0 < seen / 2 && med < 64) c0 += hist[med++]; sigma = Math.max(2.2, med * 0.5 * 1.48);
      // gentle priors: little roll, little zoom, unless the picture insists
      const tr = (A[0] + A[5]) * 0.5 + 1e-6;
      A[0] += tr * 2e-4; A[5] += tr * 2e-4; A[10] += tr * 4e-3; A[15] = A[15] * 1.02 + 1e-3;
      const d = solve4(A, b); if (!d) break;
      const lim = 0.25; for (let k = 0; k < 4; k++) d[k] = Math.max(-lim, Math.min(lim, d[k]));
      // inverse compositional step
      R = mat3Mul(R, expSO3(-d[0], -d[1], -d[2]), tmp).slice(); orthonormalise(R);
      s = Math.max(0.6, Math.min(1.7, s / (1 + d[3])));
      if (Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]) < 2e-5 * (1 << l)) break;
    }
    return { ok: true, R, s, err, seen: seen / Math.max(1, K.n), inl: inl / Math.max(1, seen) };
  }

  _profileShift() {
    const M = this.cur[1], best = [0, 0];
    for (let ax = 0; ax < 2; ax++) {
      const a = (ax ? this.py : this.px)[0], b = (ax ? this.py : this.px)[1], n = ax ? M.h : M.w, lim = Math.floor(n * 0.45);
      let bc = 1e9, bs = 0; const C = [];
      for (let s = -lim; s <= lim; s++) {
        let e = 0, m = 0;
        for (let i = Math.max(0, -s); i < Math.min(n, n - s); i++) { const d = a[i + s] - b[i]; e += d < 0 ? -d : d; m++; }
        e = e / m * (1 + 0.25 * Math.abs(s) / n); C.push(e); if (e < bc) { bc = e; bs = s; }
      }
      best[ax] = bs;
    }
    return [best[0] / M.f, best[1] / M.f]; // picture moved right / down by this many radians
  }

  /** gray: Uint8Array w*h. dt in seconds. Updates this.R (world from camera). */
  track(gray, dt) {
    this._prepare(gray);
    if (!this.hasKey) { this._makeKey(); return this.R; }
    const last = this.rel, lastS = this.scale;
    const v = this.vel, pred = mat3Mul(expSO3(v[0] * dt, v[1] * dt, v[2] * dt), last, new Float64Array(9));
    const sh = this._profileShift();
    const prof = mat3Mul(expSO3(-sh[1], sh[0], 0), last, new Float64Array(9));
    const half = mat3Mul(expSO3(v[0] * dt * 0.5, v[1] * dt * 0.5, 0), last, new Float64Array(9));
    // coarse search: people turn smoothly, so look widest around the predicted pose and charge for surprises
    const H = [], d = 0.05, q = new Float64Array(9);
    const add = (base, gx, gy) => {
      for (let i = -gx; i <= gx; i++) for (let j = -gy; j <= gy; j++) {
        const R = i || j ? mat3Mul(expSO3(j * d, i * d, 0), base, q).slice() : base, away = logSO3(mat3Mul(R, mat3T(pred), q));
        const off = away[0] * away[0] * 1.6 + away[1] * away[1] + away[2] * away[2] * 2;
        H.push({ R, off, c: this._cost(2, R, lastS) * (1 + off * 9) });
      }
    };
    add(pred, 3, 1); add(last, 1, 1); add(prof, 0, 0); add(half, 0, 0);
    H.sort((x, y) => x.c - y.c); H.length = 5;
    for (const h of H) h.c = (this._cost(2, h.R, lastS) + this._cost(1, h.R, lastS)) * (1 + h.off * 9);
    H.sort((x, y) => x.c - y.c);
    let r = { ok: false, R: pred, s: lastS, err: 99, seen: 0, inl: 0 }, best = Infinity;
    for (let i = 0; i < 2; i++) { // refine the two most likely guesses, keep the one that fits
      let q = this._solve(2, H[i].R, lastS, 7); if (q.ok) q = this._solve(1, q.R, q.s, 6); if (!q.ok) continue;
      const w = logSO3(mat3Mul(q.R, mat3T(pred), new Float64Array(9))), c = this._cost(1, q.R, q.s) * (1 + (w[0] * w[0] * 1.6 + w[1] * w[1] + w[2] * w[2] * 2) * 9); if (c < best) { best = c; r = q; }
      if (i === 0 && q.err < 5 && q.seen > 0.6) break;
    }
    if (r.ok) r = this._solve(0, r.R, r.s, 4);
    const step = r.ok ? logSO3(mat3Mul(r.R, mat3T(last), new Float64Array(9))) : [0, 0, 0];
    const turn = Math.hypot(...step);
    const good = r.ok && r.seen > 0.2 && r.err < 11.5 && turn < 0.75;
    this.err = r.err;
    if (good) {
      this.rel = r.R;
      const k = Math.min(1, dt * 12); this.zoomRate += ((Math.log(r.s / lastS)) / dt - this.zoomRate) * k;
      this.scale = r.s; this.vel = step.map(x => x / dt); this.lost = 0;
    } else {
      // blur or a covered lens: coast on the last speed and start again from the next sharp frame
      this.rel = pred; this.vel = v.map(x => x * 0.7); this.zoomRate *= 0.7; this.lost++;
    }
    // world <- camera = (world <- key) * (camera <- key)^T
    mat3Mul(this.Rkey, mat3T(this.rel), this.R); orthonormalise(this.R); this.keyAge++;
    this.quality += ((good ? Math.max(0, 1 - r.err / 12) : 0) - this.quality) * 0.2;
    const away = Math.hypot(...logSO3(this.rel));
    if (!good || r.seen < 0.62 || away > 0.36 || Math.abs(Math.log(this.scale)) > 0.16 || (r.err > 7.5 && this.keyAge > 6)) this._makeKey();
    return this.R;
  }
}

function solve4(A, b) {
  const a = [[A[0], A[1], A[2], A[3], b[0]], [A[1], A[5], A[6], A[7], b[1]], [A[2], A[6], A[10], A[11], b[2]], [A[3], A[7], A[11], A[15], b[3]]];
  for (let c = 0; c < 4; c++) {
    let p = c; for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    if (Math.abs(a[p][c]) < 1e-9) return null;
    if (p !== c) { const t = a[p]; a[p] = a[c]; a[c] = t; }
    for (let r = 0; r < 4; r++) if (r !== c) { const k = a[r][c] / a[c][c]; for (let j = c; j < 5; j++) a[r][j] -= k * a[c][j]; }
  }
  return [a[0][4] / a[0][0], a[1][4] / a[1][1], a[2][4] / a[2][2], a[3][4] / a[3][3]];
}

export { expSO3, logSO3, mat3Mul, mat3T, orthonormalise };
