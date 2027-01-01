// The player's own hand as a weapon: swipe to smash, point to shoot, push to blast.
import * as T from 'three';
import { glowMat } from './fx.js';

const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17], [0, 9], [0, 13]];
const TIPS = [4, 8, 12, 16, 20], N = 9, D = 0.45;

export class Hand {
  constructor(video, camera) {
    this.video = video; this.camera = camera; this.state = 'off'; this.pts = null; this.seen = 0; this.size = 0; this.speed = 0; this.c = { x: 0, y: 0 }; this.pose = 'open'; this.growth = 0; this.ms = 0;
    this.group = new T.Group(); camera.add(this.group); this.group.visible = false;
    // an invisible copy of the hand hides drones behind the real one
    this.occ = new T.InstancedMesh(new T.CapsuleGeometry(1, 1, 3, 8), new T.MeshBasicMaterial({ colorWrite: false }), BONES.length); this.occ.frustumCulled = false; this.occ.renderOrder = -5; this.group.add(this.occ);
    const g = this.tg = new T.BufferGeometry(), idx = []; g.setAttribute('position', new T.BufferAttribute(new Float32Array(5 * N * 2 * 3), 3)); g.setAttribute('color', new T.BufferAttribute(new Float32Array(5 * N * 2 * 4), 4));
    for (let f = 0; f < 5; f++) for (let i = 0; i < N - 1; i++) { const a = (f * N + i) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(idx);
    this.trail = new T.Mesh(g, glowMat({ vertexColors: true, side: T.DoubleSide })); this.trail.frustumCulled = false; this.trail.renderOrder = 8; this.group.add(this.trail); this.hist = [];
    this._m = new T.Matrix4(); this._q = new T.Quaternion(); this._a = new T.Vector3(); this._b = new T.Vector3(); this._y = new T.Vector3(0, 1, 0);
  }
  load(base) {
    if (this.state !== 'off') return; this.state = 'loading';
    try { this.w = new Worker(new URL('hand-worker.js', document.baseURI)); } catch (e) { this.state = 'failed'; return; }
    this.w.onerror = e => { if (this.state === 'loading') { this.state = 'failed'; this.why = e.message; } };
    this.w.onmessage = ({ data }) => {
      if (data.error) { this.why = data.error; if (this.state === 'loading') this.state = 'failed'; this.busy = false; return; }
      if (data.ready) { this.state = 'ready'; return; }
      this.busy = false; this.ms += (data.ms - this.ms) * 0.2; this._got(data.pts);
    };
    this.w.postMessage({ init: true, base });
  }
  async send() {
    if (this.state !== 'ready' || this.busy || !this.video.videoWidth) return;
    const t = performance.now(); if (t - (this.sent || 0) < Math.max(40, this.ms * 0.35)) return; this.busy = true; this.sent = t;
    try { const v = this.video, k = 288 / Math.max(v.videoWidth, v.videoHeight), img = await createImageBitmap(v, { resizeWidth: Math.round(v.videoWidth * k), resizeHeight: Math.round(v.videoHeight * k) }); this.w.postMessage({ img, t }, [img]); } catch { this.busy = false; }
  }
  _got(p) {
    const now = performance.now(); if (!p) { if (now - this.seen > 260) { this.raw = null; this.pts = null; } return; }
    const v = this.video, asp = v.videoWidth / v.videoHeight, d = (a, b) => Math.hypot((p[a][0] - p[b][0]) * asp, p[a][1] - p[b][1]);
    const size = Math.max(d(0, 9), d(5, 17) * 1.25), dt = Math.max(0.02, (now - this.seen) / 1000), cx = (p[0][0] + p[5][0] + p[17][0] + p[9][0]) / 4, cy = (p[0][1] + p[5][1] + p[17][1] + p[9][1]) / 4;
    if (this.raw && dt < 0.4) { this.speed += (Math.hypot((cx - this.c.x) * asp, cy - this.c.y) / dt - this.speed) * 0.6; this.growth += (Math.log(size / this.size) / dt - this.growth) * 0.55; } else { this.speed = this.growth = 0; this.pts = p.map(q => [q[0], q[1]]); }
    const up = (t, k) => d(t, 0) > d(k, 0) * 1.12, f = [up(8, 6), up(12, 10), up(16, 14), up(20, 18)], n = f.filter(Boolean).length;
    this.pose = f[0] && !f[2] && !f[3] ? 'gun' : n >= 3 ? 'open' : n === 0 ? 'fist' : 'other';
    this.raw = p; this.size = size; this.c = { x: cx, y: cy }; this.seen = now;
  }
  /** area of the camera picture to ignore when tracking the room */
  mask() { return this.raw && performance.now() - this.seen < 400 ? { x: this.c.x, y: this.c.y, r: Math.min(0.48, this.size * 1.35 * this.video.videoHeight / this.video.videoWidth) } : null; }
  /** map: picture 0..1 -> screen pixels */
  update(dt, active, map, sw, sh) {
    const on = active && this.raw && performance.now() - this.seen < 350; this.group.visible = !!on; if (!on) { this.px = null; this.hist.length = 0; return; }
    const k = 1 - Math.exp(-dt * 26); if (!this.pts) this.pts = this.raw.map(q => [q[0], q[1]]);
    for (let i = 0; i < 21; i++) { this.pts[i][0] += (this.raw[i][0] - this.pts[i][0]) * k; this.pts[i][1] += (this.raw[i][1] - this.pts[i][1]) * k; }
    this.px = this.pts.map(q => map(q[0], q[1])); const palm = Math.hypot(this.px[5][0] - this.px[17][0], this.px[5][1] - this.px[17][1]); this.rad = Math.max(palm, Math.hypot(this.px[0][0] - this.px[9][0], this.px[0][1] - this.px[9][1]) * 0.75);
    const h = Math.tan(this.camera.fov * Math.PI / 360) * D, u = h / (sh / 2), P = (p, o) => o.set((p[0] - sw / 2) * u, -(p[1] - sh / 2) * u, -D);
    BONES.forEach(([a, b], i) => { const A = P(this.px[a], this._a), B = P(this.px[b], this._b), L = A.distanceTo(B), r = palm * u * (i > 19 ? 0.30 : i % 4 === 0 ? 0.24 : 0.145); this._q.setFromUnitVectors(this._y, B.clone().sub(A).normalize()); this._m.compose(A.add(B).multiplyScalar(0.5), this._q, new T.Vector3(r, L * 0.62, r * 0.6)); this.occ.setMatrixAt(i, this._m); }); this.occ.instanceMatrix.needsUpdate = true;
    this.hist.unshift(TIPS.map(i => P(this.px[i], new T.Vector3()))); if (this.hist.length > N) this.hist.pop();
    const pa = this.tg.attributes.position.array, ca = this.tg.attributes.color.array, hot = Math.min(1, this.speed * 0.9);
    for (let f = 0; f < 5; f++) for (let i = 0; i < N; i++) { const p = this.hist[Math.min(i, this.hist.length - 1)][f], q = this.hist[Math.min(i + 1, this.hist.length - 1)][f], dx = p.x - q.x, dy = p.y - q.y, l = Math.hypot(dx, dy) || 1, w = palm * u * 0.075 * (1 - i / N), o = (f * N + i) * 2; for (let s = 0; s < 2; s++) { const z = s ? 1 : -1; pa[(o + s) * 3] = p.x - dy / l * w * z; pa[(o + s) * 3 + 1] = p.y + dx / l * w * z; pa[(o + s) * 3 + 2] = -D + 0.02; const c = (o + s) * 4; ca[c] = 1; ca[c + 1] = 0.62 - 0.35 * i / N; ca[c + 2] = 0.25 * (1 - i / N); ca[c + 3] = hot * (1 - i / (N - 1)) * 0.8; } }
    this.tg.attributes.position.needsUpdate = this.tg.attributes.color.needsUpdate = true;
  }
  touches(x, y, r) { if (!this.px) return false; for (const i of [0, 5, 9, 17, 8, 12, 16, 20, 4, 6, 10]) if (Math.hypot(this.px[i][0] - x, this.px[i][1] - y) < r + this.rad * 0.24) return true; return Math.hypot((this.px[0][0] + this.px[9][0]) / 2 - x, (this.px[0][1] + this.px[9][1]) / 2 - y) < r + this.rad * 0.45; }
}
