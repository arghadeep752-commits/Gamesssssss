// A made-up furnished room, ray-cast into small grey camera frames with known motion.
export function makeRoom(seed = 1) {
  let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const boxes = []; // room 5x2.7x4.4 m, camera near the middle at 1.4 m
  const B = (x, y, z, w, h, d, c, t) => boxes.push({ a: [x - w / 2, y, z - d / 2], b: [x + w / 2, y + h, z + d / 2], c, t });
  B(-1.6, 0, -1.9, 1.8, 0.8, 0.5, 90, 3); B(1.2, 0, -2.0, 0.9, 1.9, 0.4, 60, 5); B(2.1, 0, 0.6, 0.7, 0.9, 1.9, 120, 2);
  B(-2.2, 0, 0.9, 0.5, 2.0, 1.0, 75, 4); B(0.2, 0, 1.9, 1.6, 0.75, 0.6, 140, 2); B(-0.4, 1.3, -2.18, 0.9, 0.6, 0.04, 40, 9); B(2.47, 1.2, -1.0, 0.04, 0.9, 1.1, 230, 7);
  B(0.9, 1.4, 2.18, 0.7, 0.5, 0.04, 200, 8); B(-1.2, 0.8, -1.9, 0.3, 0.4, 0.2, 180, 6);
  const hash = (a, b, c) => { const n = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return n - Math.floor(n); };
  return function shade(ox, oy, oz, dx, dy, dz) {
    let t = 1e9, c = 150, tex = 0, u = 0, v = 0;
    const W = [[0, -2.5], [0, 2.5], [1, 0], [1, 2.7], [2, -2.2], [2, 2.2]], o = [ox, oy, oz], d = [dx, dy, dz], base = [168, 160, 105, 205, 172, 150];
    W.forEach(([ax, p], i) => { if (Math.abs(d[ax]) < 1e-6) return; const k = (p - o[ax]) / d[ax]; if (k > 1e-3 && k < t) { t = k; c = base[i]; tex = i === 2 ? 20 : 0; u = o[(ax + 1) % 3] + d[(ax + 1) % 3] * k; v = o[(ax + 2) % 3] + d[(ax + 2) % 3] * k; } });
    for (const b of boxes) {
      let n = -1e9, f = 1e9, ax = 0;
      for (let i = 0; i < 3; i++) { let a = (b.a[i] - o[i]) / d[i], e = (b.b[i] - o[i]) / d[i]; if (a > e) [a, e] = [e, a]; if (a > n) { n = a; ax = i; } if (e < f) f = e; }
      if (n < f && n > 1e-3 && n < t) { t = n; c = b.c * (ax === 1 ? 1.25 : ax === 0 ? 0.85 : 1); tex = b.t; u = o[(ax + 1) % 3] + d[(ax + 1) % 3] * n; v = o[(ax + 2) % 3] + d[(ax + 2) % 3] * n; }
    }
    if (tex === 20) c *= (Math.floor(u * 2.5) + Math.floor(v * 2.5)) & 1 ? 0.86 : 1.06;
    else if (tex) c *= 0.75 + 0.5 * hash(Math.floor(u * tex * 1.7), Math.floor(v * tex * 1.7), tex);
    return c * (1 - 0.02 * t) + 4 * hash(Math.floor(u * 60), Math.floor(v * 60), 3);
  };
}
export function camera(w, h, fovLong, shade) {
  const f = (Math.max(w, h) / 2) / Math.tan(fovLong * Math.PI / 360), cx = (w - 1) / 2, cy = (h - 1) / 2;
  return function frame(R, pos, { gain = 1, noise = 3, hand = null, blur = null } = {}) {
    const g = new Uint8Array(w * h), N = 4, SS = [[-.25, -.25], [.25, -.25], [-.25, .25], [.25, .25]]; // anti-aliased, like a real lens
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let k = 0; k < N; k++) {
        const Q = blur ? blur[k] : R, a = (x + SS[k][0] - cx) / f, b = (y + SS[k][1] - cy) / f;
        let dx = Q[0] * a + Q[1] * b + Q[2], dy = Q[3] * a + Q[4] * b + Q[5], dz = Q[6] * a + Q[7] * b + Q[8];
        acc += shade(pos[0], 1.4 - pos[1], pos[2], dx, -dy, dz);
      }
      let c = acc / N;
      if (hand && ((x - hand[0]) / hand[2]) ** 2 + ((y - hand[1]) / (hand[2] * 1.3)) ** 2 < 1) c = 130 + 20 * Math.sin(x * 0.7);
      c = c * gain + (Math.random() - 0.5) * 2 * noise; g[y * w + x] = c < 0 ? 0 : c > 255 ? 255 : c;
    }
    return g;
  };
}
