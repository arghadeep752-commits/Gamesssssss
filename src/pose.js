// Where the phone is looking. Gyroscope when the phone has one, otherwise the camera
// tracker, levelled by the accelerometer. Also turns steps and quick side-steps into movement.
import { Quaternion, Matrix4, Vector3, Euler } from 'three';
import { RoomTracker } from './tracker.js';

const UP = new Vector3(0, 1, 0), LONG_FOV = 66;
const Q1 = new Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), Z = new Vector3(0, 0, 1);

export class Pose {
  constructor(video) {
    this.video = video; this.q = new Quaternion(); this.pos = new Vector3(); this.vo = new Quaternion(); this.align = new Quaternion();
    this.mode = 'wait'; this.gyro = null; this.hist = []; this.acc = null; this.accAt = 0; this.levelled = false;
    this.steps = 0; this.stepHi = false; this.lastStep = 0; this.walk = 0; this.dodge = new Vector3(); this.dodgeV = new Vector3(); this.grav = new Vector3();
    this.look = { yaw: 0, pitch: 0 }; this.hand = null; this.every = 1; this.n = 0; this.cost = 0; this.turned = 0; this._lastFwd = null;
    this.cv = document.createElement('canvas'); this.cx = this.cv.getContext('2d', { willReadFrequently: true });
    this._m = new Matrix4(); this._e = new Euler(); this._v = new Vector3(); this._q = new Quaternion();
  }

  async askSensors() { // iPhone asks; Android does not
    for (const E of [window.DeviceOrientationEvent, window.DeviceMotionEvent]) {
      try { if (E && E.requestPermission) await E.requestPermission(); } catch { /* player said no: the camera tracker takes over */ }
    }
    addEventListener('deviceorientation', e => this._orient(e)); addEventListener('devicemotion', e => this._motion(e));
  }

  angle() { return ((screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0) * Math.PI / 180; }

  _orient(e) {
    if (e.alpha == null || e.beta == null || !this.hasGyro) return;
    const d = Math.PI / 180, q = this._q;
    q.setFromEuler(this._e.set(e.beta * d, e.alpha * d, -e.gamma * d, 'YXZ')).multiply(Q1).multiply(new Quaternion().setFromAxisAngle(Z, -this.angle()));
    const t = performance.now(); this.hist.push({ t, q: q.clone() }); if (this.hist.length > 40) this.hist.shift();
    if (this.mode !== 'gyro') { this.mode = 'gyro'; const f = new Vector3(0, 0, -1).applyQuaternion(q); this.align.setFromAxisAngle(UP, Math.atan2(f.x, -f.z)); }
  }

  _motion(e) {
    const r = e.rotationRate; if (r && r.alpha != null && (r.alpha || r.beta || r.gamma)) this.hasGyro = true;
    const a = e.accelerationIncludingGravity; if (!a || a.x == null) return;
    const s = this.angle(), c = Math.cos(s), n = Math.sin(s), k = /iPhone|iPad/.test(navigator.userAgent) ? -1 : 1;
    const x = k * (a.x * c + a.y * n), y = k * (-a.x * n + a.y * c), z = k * a.z, t = performance.now(), dt = Math.min(0.1, (t - this.accAt) / 1000 || 0.02);
    this.accAt = t; this.acc = this.acc || new Vector3(x, y, z); this.acc.set(x, y, z);
    if (!this.grav.lengthSq()) this.grav.copy(this.acc); this.grav.lerp(this.acc, Math.min(1, dt * 3));
    // footsteps: the up-down beat of walking
    const up = this.acc.length() - 9.81; this.walk += (Math.abs(up) - this.walk) * Math.min(1, dt * 2.5);
    if (up > 1.5 && !this.stepHi && t - this.lastStep > 270) { this.stepHi = true; if (t - this.lastStep < 1100) this.steps++; this.lastStep = t; } else if (up < 0.3) this.stepHi = false;
    // a quick lean or side-step, integrated for a moment then eased back
    const ax = x - this.grav.x; if (Math.abs(ax) > 1.1) this.dodgeV.x += ax * dt * 0.9;
  }

  /** grey picture for the tracker */
  _grab() {
    const v = this.video, w = v.videoWidth, h = v.videoHeight, L = 128, tw = w >= h ? L : Math.round(L * w / h), th = w >= h ? Math.round(L * h / w) : L;
    if (!this.tr || this.tr.w !== tw || this.tr.h !== th) { this.tr = new RoomTracker(tw, th, LONG_FOV); this.cv.width = tw; this.cv.height = th; this.gray = new Uint8Array(tw * th); this.keep = this.q.clone(); this.levelled = false; }
    this.cx.imageSmoothingQuality = 'medium'; this.cx.drawImage(v, 0, 0, tw, th);
    const d = this.cx.getImageData(0, 0, tw, th).data, g = this.gray; let sum = 0;
    for (let i = 0, j = 0; i < g.length; i++, j += 4) { const y = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8; g[i] = y; sum += y; }
    this.light = sum / g.length; return g;
  }

  /** call once per new camera picture */
  onFrame(now) {
    if (this.mode === 'gyro' || this.mode === 'mouse' || !this.video.videoWidth) return;
    if (++this.n % this.every) return;
    const t0 = performance.now(), dt = Math.min(0.2, Math.max(0.012, (now - (this.last || now - 33)) / 1000)); this.last = now;
    const g = this._grab(); this.tr.mask = this.hand; const R = this.tr.track(g, dt); this.mode = 'camera';
    this._m.set(R[0], -R[1], -R[2], 0, -R[3], R[4], R[5], 0, -R[6], R[7], R[8], 0, 0, 0, 0, 1); this.vo.setFromRotationMatrix(this._m);
    if (this.acc && now - this.accAt < 400) {
      const G = this.acc.length(), up = this._v.copy(this.levelled ? this.acc : this.grav).normalize().applyQuaternion(this.vo).applyQuaternion(this.align);
      const fix = this._q.setFromUnitVectors(up, UP), k = this.levelled ? (Math.abs(G - 9.81) < 0.9 ? 0.05 : 0.008) : 1;
      this.align.premultiply(new Quaternion().slerp(fix, k)); this.levelled = true;
    }
    this.cost += (performance.now() - t0 - this.cost) * 0.1; this.every = this.cost > 16 ? 2 : 1;
  }

  drag(dx, dy) { this.mode = 'mouse'; this.look.yaw -= dx; this.look.pitch = Math.max(-1.3, Math.min(1.3, this.look.pitch - dy)); }

  update(dt) {
    if (this.mode === 'gyro' && this.hist.length) {
      // the camera picture is a little late, so show the pose from when it was taken
      const t = performance.now() - 55; let h = this.hist[0]; for (const k of this.hist) if (k.t <= t) h = k;
      this.q.slerp(this._q.copy(this.align).multiply(h.q), 0.75);
    } else if (this.mode === 'camera') this.q.copy(this.align).multiply(this.vo);
    else if (this.mode === 'mouse') this.q.setFromEuler(this._e.set(this.look.pitch, this.look.yaw, 0, 'YXZ'));
    const f = this._v.set(0, 0, -1).applyQuaternion(this.q); const yaw = Math.atan2(-f.x, -f.z);
    if (this._yaw !== undefined) { let d = yaw - this._yaw; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; this.turned += Math.abs(d); } this._yaw = yaw;
    // steps move you the way you face, or back if the picture is shrinking
    if (this.steps > 0) { const s = Math.min(this.steps, dt * 3.2), way = this.tr && this.mode === 'camera' && this.tr.zoomRate < -0.12 ? -1 : 1; this.steps -= s; this.pos.x += -Math.sin(yaw) * s * 0.42 * way; this.pos.z += -Math.cos(yaw) * s * 0.42 * way; }
    this.dodgeV.x *= Math.exp(-dt * 4); this.dodge.x = Math.max(-0.55, Math.min(0.55, this.dodge.x + this.dodgeV.x * dt)) * Math.exp(-dt * 1.3);
  }

  eye(out) { return out.set(this.dodge.x, 0, 0).applyAxisAngle(UP, this._yaw || 0).add(this.pos); }
}

/** vertical field of view of the part of the camera picture that fills the screen */
export function screenFov(vw, vh, sw, sh, zoom) {
  if (!vw) { vw = sw; vh = sh; }
  const f = (Math.max(vw, vh) / 2) / Math.tan(LONG_FOV * Math.PI / 360) * Math.max(sw / vw, sh / vh) * zoom;
  return 2 * Math.atan(sh / 2 / f) * 180 / Math.PI;
}
