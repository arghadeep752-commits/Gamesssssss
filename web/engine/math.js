// Unity-compatible math types (left-handed, Y-up, Euler order Z->X->Y like Unity).
const D2R = Math.PI / 180, R2D = 180 / Math.PI;
const n2 = (v) => (Math.round(v * 100) / 100).toFixed(2);
const fmtN = (v, f) => (f ? $fmtNum(v, f) : n2(v));
let $fmtNum = (v, f) => v.toFixed(2);
export function setNumberFormatter(fn) { $fmtNum = fn; }
const num = (v) => typeof v === 'number';

export class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = +x; this.y = +y; this.z = +z; }
  clone() { return new Vector3(this.x, this.y, this.z); }
  Set(x, y, z) { this.x = x; this.y = y; this.z = z; }
  get magnitude() { return Math.sqrt(this.x * this.x + this.y * this.y + this.z * this.z); }
  get sqrMagnitude() { return this.x * this.x + this.y * this.y + this.z * this.z; }
  get normalized() { const m = this.magnitude; return m > 1e-5 ? new Vector3(this.x / m, this.y / m, this.z / m) : new Vector3(); }
  Normalize() { const m = this.magnitude; if (m > 1e-5) { this.x /= m; this.y /= m; this.z /= m; } else { this.x = this.y = this.z = 0; } }
  Scale(v) { this.x *= v.x; this.y *= v.y; this.z *= v.z; }
  get_Item(i) { return i === 0 ? this.x : i === 1 ? this.y : this.z; }
  set_Item(i, v) { if (i === 0) this.x = v; else if (i === 1) this.y = v; else this.z = v; }
  Equals(o) { return o instanceof Vector3 && o.x === this.x && o.y === this.y && o.z === this.z; }
  ToString(f) { return `(${fmtN(this.x, f)}, ${fmtN(this.y, f)}, ${fmtN(this.z, f)})`; }
  toString() { return this.ToString(); }
  GetHashCode() { return (this.x * 73856093) ^ (this.y * 19349663) ^ (this.z * 83492791); }
  static $conv(v) { return v ? new Vector3(v.x, v.y, v.z || 0) : new Vector3(); }
  static get zero() { return new Vector3(0, 0, 0); } static get one() { return new Vector3(1, 1, 1); }
  static get up() { return new Vector3(0, 1, 0); } static get down() { return new Vector3(0, -1, 0); }
  static get left() { return new Vector3(-1, 0, 0); } static get right() { return new Vector3(1, 0, 0); }
  static get forward() { return new Vector3(0, 0, 1); } static get back() { return new Vector3(0, 0, -1); }
  static get positiveInfinity() { return new Vector3(Infinity, Infinity, Infinity); } static get negativeInfinity() { return new Vector3(-Infinity, -Infinity, -Infinity); }
  static Dot(a, b) { return a.x * b.x + a.y * b.y + a.z * (b.z || 0); }
  static Cross(a, b) { return new Vector3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x); }
  static Distance(a, b) { const dx = a.x - b.x, dy = a.y - b.y, dz = (a.z || 0) - (b.z || 0); return Math.sqrt(dx * dx + dy * dy + dz * dz); }
  static Magnitude(v) { return v.magnitude; } static SqrMagnitude(v) { return v.sqrMagnitude; } static Normalize(v) { return v.normalized; }
  static Lerp(a, b, t) { t = Math.max(0, Math.min(1, t)); return new Vector3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t); }
  static LerpUnclamped(a, b, t) { return new Vector3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t); }
  static MoveTowards(c, t, d) { const v = new Vector3(t.x - c.x, t.y - c.y, t.z - c.z); const m = v.magnitude; if (m <= d || m === 0) return t.clone(); return new Vector3(c.x + v.x / m * d, c.y + v.y / m * d, c.z + v.z / m * d); }
  static Scale(a, b) { return new Vector3(a.x * b.x, a.y * b.y, a.z * b.z); }
  static Min(a, b) { return new Vector3(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.min(a.z, b.z)); }
  static Max(a, b) { return new Vector3(Math.max(a.x, b.x), Math.max(a.y, b.y), Math.max(a.z, b.z)); }
  static Angle(a, b) { const d = Math.sqrt(a.sqrMagnitude * b.sqrMagnitude); if (d < 1e-15) return 0; return Math.acos(Math.max(-1, Math.min(1, Vector3.Dot(a, b) / d))) * R2D; }
  static SignedAngle(a, b, axis) { const ang = Vector3.Angle(a, b); const c = Vector3.Cross(a, b); return ang * Math.sign(axis.x * c.x + axis.y * c.y + axis.z * c.z || 1); }
  static ClampMagnitude(v, max) { const m = v.magnitude; return m > max ? new Vector3(v.x / m * max, v.y / m * max, v.z / m * max) : v.clone(); }
  static Reflect(d, n) { const f = -2 * Vector3.Dot(n, d); return new Vector3(f * n.x + d.x, f * n.y + d.y, f * n.z + d.z); }
  static Project(v, n) { const s = n.sqrMagnitude; if (s < 1e-15) return new Vector3(); const d = Vector3.Dot(v, n) / s; return new Vector3(n.x * d, n.y * d, n.z * d); }
  static ProjectOnPlane(v, n) { const p = Vector3.Project(v, n); return new Vector3(v.x - p.x, v.y - p.y, v.z - p.z); }
  static Slerp(a, b, t) { t = Math.max(0, Math.min(1, t)); return Vector3.SlerpUnclamped(a, b, t); }
  static SlerpUnclamped(a, b, t) {
    const ma = a.magnitude, mb = b.magnitude; if (ma < 1e-6 || mb < 1e-6) return Vector3.LerpUnclamped(a, b, t);
    const na = a.normalized, nb = b.normalized; let dot = Math.max(-1, Math.min(1, Vector3.Dot(na, nb)));
    const th = Math.acos(dot) * t; let rel = new Vector3(nb.x - na.x * dot, nb.y - na.y * dot, nb.z - na.z * dot); rel = rel.normalized;
    const m = ma + (mb - ma) * t; const c = Math.cos(th), s = Math.sin(th);
    return new Vector3((na.x * c + rel.x * s) * m, (na.y * c + rel.y * s) * m, (na.z * c + rel.z * s) * m);
  }
  static RotateTowards(cur, target, maxRad, maxMag) {
    const a = Vector3.Angle(cur, target) * D2R; if (a < 1e-6) return Vector3.MoveTowards(cur, target, maxMag);
    const t = Math.min(1, maxRad / a); const dir = Vector3.SlerpUnclamped(cur.normalized, target.normalized, t).normalized;
    const m = cur.magnitude + Math.max(-maxMag, Math.min(maxMag, target.magnitude - cur.magnitude)); return new Vector3(dir.x * m, dir.y * m, dir.z * m);
  }
  static SmoothDamp(cur, target, velRef, smoothTime, maxSpeed = Infinity, dt) {
    const vel = velRef.v || new Vector3();
    const out = new Vector3();
    for (const k of ['x', 'y', 'z']) { const r = { v: vel[k] }; out[k] = Mathf.SmoothDamp(cur[k], target[k], r, smoothTime, maxSpeed, dt); vel[k] = r.v; }
    velRef.v = vel; return out;
  }
  static OrthoNormalize(a, b) { const na = a.v.normalized; a.v = na; let nb = Vector3.ProjectOnPlane(b.v, na).normalized; b.v = nb; }
  static op_Addition(a, b) { return new Vector3(a.x + b.x, a.y + b.y, (a.z || 0) + (b.z || 0)); }
  static op_Subtraction(a, b) { return new Vector3(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0)); }
  static op_Multiply(a, b) { if (num(b)) return new Vector3(a.x * b, a.y * b, a.z * b); if (num(a)) return new Vector3(b.x * a, b.y * a, b.z * a); return new Vector3(a.x * b.x, a.y * b.y, a.z * b.z); }
  static op_Division(a, b) { return new Vector3(a.x / b, a.y / b, a.z / b); }
  static op_UnaryNegation(a) { return new Vector3(-a.x, -a.y, -a.z); }
  static op_Equality(a, b) { if (!a || !b) return a === b; const dx = a.x - b.x, dy = a.y - b.y, dz = (a.z || 0) - (b.z || 0); return dx * dx + dy * dy + dz * dz < 1e-10; }
}
Vector3.prototype.$struct = true;

export class Vector2 {
  constructor(x = 0, y = 0) { this.x = +x; this.y = +y; }
  clone() { return new Vector2(this.x, this.y); }
  Set(x, y) { this.x = x; this.y = y; }
  get magnitude() { return Math.hypot(this.x, this.y); }
  get sqrMagnitude() { return this.x * this.x + this.y * this.y; }
  get normalized() { const m = this.magnitude; return m > 1e-5 ? new Vector2(this.x / m, this.y / m) : new Vector2(); }
  Normalize() { const m = this.magnitude; if (m > 1e-5) { this.x /= m; this.y /= m; } else this.x = this.y = 0; }
  get_Item(i) { return i === 0 ? this.x : this.y; } set_Item(i, v) { if (i === 0) this.x = v; else this.y = v; }
  Equals(o) { return o && o.x === this.x && o.y === this.y; }
  ToString(f) { return `(${fmtN(this.x, f)}, ${fmtN(this.y, f)})`; } toString() { return this.ToString(); }
  static $conv(v) { return v ? new Vector2(v.x, v.y) : new Vector2(); }
  static get zero() { return new Vector2(0, 0); } static get one() { return new Vector2(1, 1); } static get up() { return new Vector2(0, 1); } static get down() { return new Vector2(0, -1); }
  static get left() { return new Vector2(-1, 0); } static get right() { return new Vector2(1, 0); }
  static get positiveInfinity() { return new Vector2(Infinity, Infinity); } static get negativeInfinity() { return new Vector2(-Infinity, -Infinity); }
  static Dot(a, b) { return a.x * b.x + a.y * b.y; }
  static Distance(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  static Lerp(a, b, t) { t = Math.max(0, Math.min(1, t)); return new Vector2(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t); }
  static LerpUnclamped(a, b, t) { return new Vector2(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t); }
  static MoveTowards(c, t, d) { const vx = t.x - c.x, vy = t.y - c.y, m = Math.hypot(vx, vy); if (m <= d || m === 0) return new Vector2(t.x, t.y); return new Vector2(c.x + vx / m * d, c.y + vy / m * d); }
  static Angle(a, b) { const d = Math.sqrt(a.sqrMagnitude * b.sqrMagnitude); if (d < 1e-15) return 0; return Math.acos(Math.max(-1, Math.min(1, Vector2.Dot(a, b) / d))) * R2D; }
  static SignedAngle(a, b) { return Vector2.Angle(a, b) * Math.sign(a.x * b.y - a.y * b.x || 1); }
  static ClampMagnitude(v, max) { const m = v.magnitude; return m > max ? new Vector2(v.x / m * max, v.y / m * max) : v.clone(); }
  static Perpendicular(v) { return new Vector2(-v.y, v.x); }
  static Reflect(d, n) { const f = -2 * Vector2.Dot(n, d); return new Vector2(f * n.x + d.x, f * n.y + d.y); }
  static Scale(a, b) { return new Vector2(a.x * b.x, a.y * b.y); }
  static Min(a, b) { return new Vector2(Math.min(a.x, b.x), Math.min(a.y, b.y)); } static Max(a, b) { return new Vector2(Math.max(a.x, b.x), Math.max(a.y, b.y)); }
  static SmoothDamp(cur, target, velRef, smoothTime, maxSpeed = Infinity, dt) { const vel = velRef.v || new Vector2(); const out = new Vector2(); for (const k of ['x', 'y']) { const r = { v: vel[k] }; out[k] = Mathf.SmoothDamp(cur[k], target[k], r, smoothTime, maxSpeed, dt); vel[k] = r.v; } velRef.v = vel; return out; }
  static op_Addition(a, b) { return new Vector2(a.x + b.x, a.y + b.y); }
  static op_Subtraction(a, b) { return new Vector2(a.x - b.x, a.y - b.y); }
  static op_Multiply(a, b) { if (num(b)) return new Vector2(a.x * b, a.y * b); if (num(a)) return new Vector2(b.x * a, b.y * a); return new Vector2(a.x * b.x, a.y * b.y); }
  static op_Division(a, b) { if (num(b)) return new Vector2(a.x / b, a.y / b); return new Vector2(a.x / b.x, a.y / b.y); }
  static op_UnaryNegation(a) { return new Vector2(-a.x, -a.y); }
  static op_Equality(a, b) { if (!a || !b) return a === b; const dx = a.x - b.x, dy = a.y - b.y; return dx * dx + dy * dy < 1e-10; }
}
Vector2.prototype.$struct = true;

export class Vector4 {
  constructor(x = 0, y = 0, z = 0, w = 0) { this.x = x; this.y = y; this.z = z; this.w = w; }
  clone() { return new Vector4(this.x, this.y, this.z, this.w); }
  get magnitude() { return Math.hypot(this.x, this.y, this.z, this.w); }
  ToString() { return `(${n2(this.x)}, ${n2(this.y)}, ${n2(this.z)}, ${n2(this.w)})`; } toString() { return this.ToString(); }
  static get zero() { return new Vector4(); } static get one() { return new Vector4(1, 1, 1, 1); }
  static op_Addition(a, b) { return new Vector4(a.x + b.x, a.y + b.y, a.z + b.z, a.w + b.w); }
  static op_Subtraction(a, b) { return new Vector4(a.x - b.x, a.y - b.y, a.z - b.z, a.w - b.w); }
  static op_Multiply(a, b) { if (num(b)) return new Vector4(a.x * b, a.y * b, a.z * b, a.w * b); return new Vector4(b.x * a, b.y * a, b.z * a, b.w * a); }
}
Vector4.prototype.$struct = true;
export class Vector2Int extends Vector2 {
  constructor(x = 0, y = 0) { super(Math.trunc(x), Math.trunc(y)); }
  clone() { return new Vector2Int(this.x, this.y); }
  ToString() { return `(${this.x}, ${this.y})`; }
  static get zero() { return new Vector2Int(); } static get one() { return new Vector2Int(1, 1); } static get up() { return new Vector2Int(0, 1); } static get down() { return new Vector2Int(0, -1); } static get left() { return new Vector2Int(-1, 0); } static get right() { return new Vector2Int(1, 0); }
  static op_Addition(a, b) { return new Vector2Int(a.x + b.x, a.y + b.y); } static op_Subtraction(a, b) { return new Vector2Int(a.x - b.x, a.y - b.y); }
  static op_Multiply(a, b) { if (num(b)) return new Vector2Int(a.x * b, a.y * b); return new Vector2Int(b.x * a, b.y * a); }
}
export class Vector3Int extends Vector3 {
  constructor(x = 0, y = 0, z = 0) { super(Math.trunc(x), Math.trunc(y), Math.trunc(z)); }
  clone() { return new Vector3Int(this.x, this.y, this.z); }
  ToString() { return `(${this.x}, ${this.y}, ${this.z})`; }
  static get zero() { return new Vector3Int(); } static get one() { return new Vector3Int(1, 1, 1); } static get up() { return new Vector3Int(0, 1, 0); }
  static op_Addition(a, b) { return new Vector3Int(a.x + b.x, a.y + b.y, a.z + b.z); } static op_Subtraction(a, b) { return new Vector3Int(a.x - b.x, a.y - b.y, a.z - b.z); }
}

export class Quaternion {
  constructor(x = 0, y = 0, z = 0, w = 1) { this.x = x; this.y = y; this.z = z; this.w = w; }
  clone() { return new Quaternion(this.x, this.y, this.z, this.w); }
  Set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; }
  static get identity() { return new Quaternion(0, 0, 0, 1); }
  get normalized() { const m = Math.hypot(this.x, this.y, this.z, this.w) || 1; return new Quaternion(this.x / m, this.y / m, this.z / m, this.w / m); }
  Normalize() { const q = this.normalized; this.Set(q.x, q.y, q.z, q.w); }
  get eulerAngles() { return Quaternion.ToEuler(this); }
  set eulerAngles(v) { const q = Quaternion.Euler(v.x, v.y, v.z); this.Set(q.x, q.y, q.z, q.w); }
  ToAngleAxis(angRef, axisRef) { const q = this.normalized; const a = 2 * Math.acos(Math.max(-1, Math.min(1, q.w))); const s = Math.sqrt(1 - q.w * q.w); angRef.v = a * R2D; axisRef.v = s < 1e-6 ? new Vector3(1, 0, 0) : new Vector3(q.x / s, q.y / s, q.z / s); }
  SetLookRotation(f, u) { const q = Quaternion.LookRotation(f, u); this.Set(q.x, q.y, q.z, q.w); }
  SetFromToRotation(a, b) { const q = Quaternion.FromToRotation(a, b); this.Set(q.x, q.y, q.z, q.w); }
  Equals(o) { return o && o.x === this.x && o.y === this.y && o.z === this.z && o.w === this.w; }
  ToString(f) { return `(${fmtN(this.x, f)}, ${fmtN(this.y, f)}, ${fmtN(this.z, f)}, ${fmtN(this.w, f)})`; } toString() { return this.ToString(); }
  static AngleAxis(angle, axis) { const a = axis.normalized; const h = angle * D2R / 2, s = Math.sin(h); return new Quaternion(a.x * s, a.y * s, a.z * s, Math.cos(h)); }
  static Euler(x, y, z) {
    if (typeof x === 'object') { z = x.z; y = x.y; x = x.x; }
    const hx = x * D2R / 2, hy = y * D2R / 2, hz = z * D2R / 2;
    const cx = Math.cos(hx), sx = Math.sin(hx), cy = Math.cos(hy), sy = Math.sin(hy), cz = Math.cos(hz), sz = Math.sin(hz);
    // q = qy * qx * qz
    return new Quaternion(
      cy * sx * cz + sy * cx * sz,
      sy * cx * cz - cy * sx * sz,
      cy * cx * sz - sy * sx * cz,
      cy * cx * cz + sy * sx * sz);
  }
  static ToEuler(q) {
    const { x, y, z, w } = q;
    const m12 = 2 * (y * z - w * x);
    let ex, ey, ez;
    if (Math.abs(m12) < 0.9999999) {
      ex = Math.asin(-m12);
      ey = Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y));
      ez = Math.atan2(2 * (x * y + w * z), 1 - 2 * (x * x + z * z));
    } else {
      ex = m12 < 0 ? Math.PI / 2 : -Math.PI / 2;
      ey = Math.atan2(-(2 * (x * z - w * y)), 1 - 2 * (y * y + z * z));
      ez = 0;
    }
    const wrap = (a) => { let d = a * R2D; d = ((d % 360) + 360) % 360; if (d > 359.9999) d = 0; return Math.abs(d) < 1e-4 ? 0 : d; };
    return new Vector3(wrap(ex), wrap(ey), wrap(ez));
  }
  static Inverse(q) { const n = q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w || 1; return new Quaternion(-q.x / n, -q.y / n, -q.z / n, q.w / n); }
  static Dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w; }
  static Angle(a, b) { const d = Math.min(Math.abs(Quaternion.Dot(a, b)), 1); return d > 1 - 1e-6 ? 0 : Math.acos(d) * 2 * R2D; }
  static Mul(a, b) { return new Quaternion(
    a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    a.w * b.y + a.y * b.w + a.z * b.x - a.x * b.z,
    a.w * b.z + a.z * b.w + a.x * b.y - a.y * b.x,
    a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z); }
  static Rotate(q, v) {
    const { x, y, z, w } = q; const vx = v.x, vy = v.y, vz = v.z || 0;
    const tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx);
    return new Vector3(vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx));
  }
  static FromMatrix(m00, m01, m02, m10, m11, m12, m20, m21, m22) {
    const tr = m00 + m11 + m22; let x, y, z, w;
    if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; w = 0.25 * s; x = (m21 - m12) / s; y = (m02 - m20) / s; z = (m10 - m01) / s; }
    else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; w = (m21 - m12) / s; x = 0.25 * s; y = (m01 + m10) / s; z = (m02 + m20) / s; }
    else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; w = (m02 - m20) / s; x = (m01 + m10) / s; y = 0.25 * s; z = (m12 + m21) / s; }
    else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = 0.25 * s; }
    return new Quaternion(x, y, z, w).normalized;
  }
  static LookRotation(forward, up) {
    up = up || Vector3.up;
    const f = forward.normalized; if (f.sqrMagnitude < 1e-12) return Quaternion.identity;
    let r = Vector3.Cross(up, f); if (r.sqrMagnitude < 1e-12) r = Vector3.Cross(Math.abs(f.y) < 0.99 ? Vector3.up : Vector3.right, f);
    r = r.normalized; const u = Vector3.Cross(f, r);
    return Quaternion.FromMatrix(r.x, u.x, f.x, r.y, u.y, f.y, r.z, u.z, f.z);
  }
  static FromToRotation(a, b) {
    const fa = a.normalized, fb = b.normalized; const d = Vector3.Dot(fa, fb);
    if (d < -0.999999) { let ax = Vector3.Cross(Vector3.right, fa); if (ax.sqrMagnitude < 1e-6) ax = Vector3.Cross(Vector3.up, fa); return Quaternion.AngleAxis(180, ax.normalized); }
    const c = Vector3.Cross(fa, fb); return new Quaternion(c.x, c.y, c.z, 1 + d).normalized;
  }
  static Slerp(a, b, t) { return Quaternion.SlerpUnclamped(a, b, Math.max(0, Math.min(1, t))); }
  static SlerpUnclamped(a, b, t) {
    let bx = b.x, by = b.y, bz = b.z, bw = b.w; let cos = Quaternion.Dot(a, b);
    if (cos < 0) { cos = -cos; bx = -bx; by = -by; bz = -bz; bw = -bw; }
    let k0, k1;
    if (cos > 0.9995) { k0 = 1 - t; k1 = t; } else { const s = Math.sqrt(1 - cos * cos), o = Math.atan2(s, cos); k0 = Math.sin((1 - t) * o) / s; k1 = Math.sin(t * o) / s; }
    return new Quaternion(a.x * k0 + bx * k1, a.y * k0 + by * k1, a.z * k0 + bz * k1, a.w * k0 + bw * k1).normalized;
  }
  static Lerp(a, b, t) { t = Math.max(0, Math.min(1, t)); return Quaternion.LerpUnclamped(a, b, t); }
  static LerpUnclamped(a, b, t) { const s = Quaternion.Dot(a, b) < 0 ? -1 : 1; return new Quaternion(a.x + (b.x * s - a.x) * t, a.y + (b.y * s - a.y) * t, a.z + (b.z * s - a.z) * t, a.w + (b.w * s - a.w) * t).normalized; }
  static RotateTowards(from, to, maxDeg) { const a = Quaternion.Angle(from, to); if (a === 0) return to.clone(); return Quaternion.SlerpUnclamped(from, to, Math.min(1, maxDeg / a)); }
  static Normalize(q) { return q.normalized; }
  static op_Multiply(a, b) { if (b instanceof Quaternion) return Quaternion.Mul(a, b); return Quaternion.Rotate(a, b); }
  static op_Equality(a, b) { return Quaternion.Dot(a, b) > 0.999999; }
}
Quaternion.prototype.$struct = true;

export class Color {
  constructor(r = 0, g = 0, b = 0, a = 1) { this.r = r; this.g = g; this.b = b; this.a = a; }
  clone() { return new Color(this.r, this.g, this.b, this.a); }
  get grayscale() { return 0.299 * this.r + 0.587 * this.g + 0.114 * this.b; }
  get_Item(i) { return [this.r, this.g, this.b, this.a][i]; }
  ToString() { return `RGBA(${this.r.toFixed(3)}, ${this.g.toFixed(3)}, ${this.b.toFixed(3)}, ${this.a.toFixed(3)})`; } toString() { return this.ToString(); }
  toCss() { const c = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255); return `rgba(${c(this.r)},${c(this.g)},${c(this.b)},${Math.max(0, Math.min(1, this.a))})`; }
  toHex() { const c = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0'); return '#' + c(this.r) + c(this.g) + c(this.b); }
  static fromArray(a) { return a ? new Color(a[0], a[1], a[2], a[3] ?? 1) : new Color(1, 1, 1, 1); }
  static fromHex(h, a = 1) { h = h.replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h.slice(0, 6), 16); const al = h.length >= 8 ? parseInt(h.slice(6, 8), 16) / 255 : a; return new Color((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255, al); }
  static get red() { return new Color(1, 0, 0, 1); } static get green() { return new Color(0, 1, 0, 1); } static get blue() { return new Color(0, 0, 1, 1); }
  static get white() { return new Color(1, 1, 1, 1); } static get black() { return new Color(0, 0, 0, 1); } static get yellow() { return new Color(1, 0.92156863, 0.015686275, 1); }
  static get cyan() { return new Color(0, 1, 1, 1); } static get magenta() { return new Color(1, 0, 1, 1); } static get gray() { return new Color(0.5, 0.5, 0.5, 1); } static get grey() { return Color.gray; }
  static get clear() { return new Color(0, 0, 0, 0); }
  static Lerp(a, b, t) { t = Math.max(0, Math.min(1, t)); return new Color(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t, a.a + (b.a - a.a) * t); }
  static LerpUnclamped(a, b, t) { return new Color(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t, a.a + (b.a - a.a) * t); }
  static HSVToRGB(h, s, v) { const i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s); const m = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][((i % 6) + 6) % 6]; return new Color(m[0], m[1], m[2], 1); }
  static RGBToHSV(c, hR, sR, vR) { const mx = Math.max(c.r, c.g, c.b), mn = Math.min(c.r, c.g, c.b), d = mx - mn; let h = 0; if (d) { if (mx === c.r) h = ((c.g - c.b) / d) % 6; else if (mx === c.g) h = (c.b - c.r) / d + 2; else h = (c.r - c.g) / d + 4; h /= 6; if (h < 0) h += 1; } hR.v = h; sR.v = mx ? d / mx : 0; vR.v = mx; }
  static op_Addition(a, b) { return new Color(a.r + b.r, a.g + b.g, a.b + b.b, a.a + b.a); }
  static op_Subtraction(a, b) { return new Color(a.r - b.r, a.g - b.g, a.b - b.b, a.a - b.a); }
  static op_Multiply(a, b) { if (num(b)) return new Color(a.r * b, a.g * b, a.b * b, a.a * b); if (num(a)) return new Color(b.r * a, b.g * a, b.b * a, b.a * a); return new Color(a.r * b.r, a.g * b.g, a.b * b.b, a.a * b.a); }
  static op_Division(a, b) { return new Color(a.r / b, a.g / b, a.b / b, a.a / b); }
  static op_Equality(a, b) { return a && b && Math.abs(a.r - b.r) < 1e-5 && Math.abs(a.g - b.g) < 1e-5 && Math.abs(a.b - b.b) < 1e-5 && Math.abs(a.a - b.a) < 1e-5; }
}
Color.prototype.$struct = true;
// ColorUtility.ToHtmlStringRGB(Color.red) == "FF0000"; ColorUtility.TryParseHtmlString("#FF8800", out color)
const HTML_COLORS = { red: '#FF0000', cyan: '#00FFFF', blue: '#0000FF', darkblue: '#0000A0', lightblue: '#ADD8E6', purple: '#800080', yellow: '#FFFF00', lime: '#00FF00', fuchsia: '#FF00FF', magenta: '#FF00FF', white: '#FFFFFF', silver: '#C0C0C0', grey: '#808080', gray: '#808080', black: '#000000', orange: '#FFA500', brown: '#A52A2A', maroon: '#800000', green: '#008000', olive: '#808000', navy: '#000080', teal: '#008080', aqua: '#00FFFF' };
export const ColorUtility = {
  ToHtmlStringRGB(c) { const h = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0').toUpperCase(); return h(c.r) + h(c.g) + h(c.b); },
  ToHtmlStringRGBA(c) { const h = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0').toUpperCase(); return h(c.r) + h(c.g) + h(c.b) + h(c.a); },
  TryParseHtmlString(s, out) {
    let t = String(s || '').trim(); t = HTML_COLORS[t.toLowerCase()] || t;
    const m = /^#([0-9a-f]{3,8})$/i.exec(t); let c = null;
    if (m) { let x = m[1]; if (x.length === 3 || x.length === 4) x = x.split('').map(ch => ch + ch).join(''); if (x.length === 6 || x.length === 8) { const v = (i) => parseInt(x.slice(i, i + 2), 16) / 255; c = new Color(v(0), v(2), v(4), x.length === 8 ? v(6) : 1); } }
    if (out && typeof out === 'object') out.v = c || new Color(0, 0, 0, 0);
    return !!c;
  },
};
// Color32: bytes 0..255 (Color is 0..1). C# converts between them implicitly; the compiler adds the conversions
// and Color properties of components accept either.
export class Color32 {
  constructor(r = 0, g = 0, b = 0, a = 255) { this.r = r & 255; this.g = g & 255; this.b = b & 255; this.a = a & 255; }
  clone() { return new Color32(this.r, this.g, this.b, this.a); }
  get Item() { return [this.r, this.g, this.b, this.a]; }
  static $fromColor(c) { if (c instanceof Color32) return c.clone(); const b = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255); return new Color32(b(c.r), b(c.g), b(c.b), b(c.a)); }
  static Lerp(a, b, t) { t = Math.max(0, Math.min(1, t)); return Color32.LerpUnclamped(a, b, t); }
  static LerpUnclamped(a, b, t) { const l = (x, y) => Math.round(x + (y - x) * t); return new Color32(l(a.r, b.r), l(a.g, b.g), l(a.b, b.b), l(a.a, b.a)); }
  Equals(o) { return o instanceof Color32 && o.r === this.r && o.g === this.g && o.b === this.b && o.a === this.a; }
  ToString() { return `RGBA(${this.r}, ${this.g}, ${this.b}, ${this.a})`; }
  toString() { return this.ToString(); }
}
// a Color from a Color or a Color32 (copies)
Color.$conv = (c) => c instanceof Color32 ? new Color(c.r / 255, c.g / 255, c.b / 255, c.a / 255) : c && c.clone ? c.clone() : new Color(0, 0, 0, 0);

export const Mathf = {
  PI: Math.PI, Infinity, NegativeInfinity: -Infinity, Deg2Rad: D2R, Rad2Deg: R2D, Epsilon: 1.401298e-45,
  Abs: Math.abs, Sqrt: Math.sqrt, Pow: Math.pow, Exp: Math.exp, Log: (a, b) => b === undefined ? Math.log(a) : Math.log(a) / Math.log(b), Log10: Math.log10,
  Sin: Math.sin, Cos: Math.cos, Tan: Math.tan, Asin: Math.asin, Acos: Math.acos, Atan: Math.atan, Atan2: Math.atan2,
  Floor: Math.floor, Ceil: Math.ceil, Round: (v) => { const r = Math.round(v); return (Math.abs(v % 1) === 0.5 && r % 2 !== 0) ? r - 1 : r; },
  FloorToInt: (v) => Math.floor(v), CeilToInt: (v) => Math.ceil(v), RoundToInt: (v) => Mathf.Round(v),
  Sign: (v) => (v >= 0 ? 1 : -1),
  Min: (...a) => (a.length === 1 && Array.isArray(a[0]) ? Math.min(...a[0]) : Math.min(...a)),
  Max: (...a) => (a.length === 1 && Array.isArray(a[0]) ? Math.max(...a[0]) : Math.max(...a)),
  Clamp: (v, a, b) => (v < a ? a : v > b ? b : v), Clamp01: (v) => (v < 0 ? 0 : v > 1 ? 1 : v),
  Lerp: (a, b, t) => a + (b - a) * Mathf.Clamp01(t), LerpUnclamped: (a, b, t) => a + (b - a) * t,
  InverseLerp: (a, b, v) => (a !== b ? Mathf.Clamp01((v - a) / (b - a)) : 0),
  Repeat: (t, l) => Mathf.Clamp(t - Math.floor(t / l) * l, 0, l),
  PingPong: (t, l) => { t = Mathf.Repeat(t, l * 2); return l - Math.abs(t - l); },
  DeltaAngle: (c, t) => { let d = Mathf.Repeat(t - c, 360); if (d > 180) d -= 360; return d; },
  LerpAngle: (a, b, t) => { let d = Mathf.Repeat(b - a, 360); if (d > 180) d -= 360; return a + d * Mathf.Clamp01(t); },
  MoveTowards: (c, t, d) => (Math.abs(t - c) <= d ? t : c + Math.sign(t - c) * d),
  MoveTowardsAngle: (c, t, d) => { const dl = Mathf.DeltaAngle(c, t); if (-d < dl && dl < d) return t; return Mathf.MoveTowards(c, c + dl, d); },
  SmoothStep: (a, b, t) => { t = Mathf.Clamp01(t); t = -2 * t * t * t + 3 * t * t; return b * t + a * (1 - t); },
  Approximately: (a, b) => Math.abs(b - a) < Math.max(1e-6 * Math.max(Math.abs(a), Math.abs(b)), 1.1e-44),
  SmoothDamp(cur, target, velRef, smoothTime, maxSpeed = Infinity, dt) {
    if (dt === undefined) dt = Mathf.$time ? Mathf.$time.deltaTime : 1 / 60;
    smoothTime = Math.max(0.0001, smoothTime); const omega = 2 / smoothTime; const x = omega * dt; const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    let change = cur - target; const orig = target; const maxChange = maxSpeed * smoothTime; change = Mathf.Clamp(change, -maxChange, maxChange); target = cur - change;
    const vel = velRef.v || 0; const temp = (vel + omega * change) * dt; let nv = (vel - omega * temp) * exp; let out = target + (change + temp) * exp;
    if ((orig - cur > 0) === (out > orig)) { out = orig; nv = (out - orig) / dt; }
    velRef.v = nv; return out;
  },
  SmoothDampAngle(cur, target, velRef, smoothTime, maxSpeed = Infinity, dt) { target = cur + Mathf.DeltaAngle(cur, target); return Mathf.SmoothDamp(cur, target, velRef, smoothTime, maxSpeed, dt); },
  IsPowerOfTwo: (v) => v > 0 && (v & (v - 1)) === 0, NextPowerOfTwo: (v) => Math.pow(2, Math.ceil(Math.log2(v))), ClosestPowerOfTwo: (v) => Math.pow(2, Math.round(Math.log2(v))),
  GammaToLinearSpace: (v) => Math.pow(v, 2.2), LinearToGammaSpace: (v) => Math.pow(v, 1 / 2.2),
  PerlinNoise(x, y) { return (perlin2(x, y) + 1) / 2; },
};
// Perlin noise
const perm = new Uint8Array(512); { const p = []; for (let i = 0; i < 256; i++) p[i] = i; let s = 1337; for (let i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) perm[i] = p[i & 255]; }
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const grad = (h, x, y) => ((h & 1) ? -x : x) + ((h & 2) ? -y : y);
function perlin2(x, y) { const X = Math.floor(x) & 255, Y = Math.floor(y) & 255; x -= Math.floor(x); y -= Math.floor(y); const u = fade(x), v = fade(y); const a = perm[X] + Y, b = perm[X + 1] + Y; const l = (a1, b1, t) => a1 + t * (b1 - a1); return l(l(grad(perm[a], x, y), grad(perm[b], x - 1, y), u), l(grad(perm[a + 1], x, y - 1), grad(perm[b + 1], x - 1, y - 1), u), v); }

let seed = (Date.now() ^ 0x9e3779b9) >>> 0;
function rnd() { seed = (seed + 0x6D2B79F5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
export const Random = {
  InitState(s) { seed = s >>> 0; },
  get value() { return rnd(); },
  Range(a, b) { return a + (b - a) * rnd(); },
  RangeInt(a, b) { if (b <= a) return a; return a + Math.floor(rnd() * (b - a)); },
  get insideUnitSphere() { for (;;) { const v = new Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1); if (v.sqrMagnitude <= 1) return v; } },
  get onUnitSphere() { return Random.insideUnitSphere.normalized; },
  get insideUnitCircle() { for (;;) { const v = new Vector2(rnd() * 2 - 1, rnd() * 2 - 1); if (v.sqrMagnitude <= 1) return v; } },
  get rotation() { return Quaternion.Euler(rnd() * 360, rnd() * 360, rnd() * 360); },
  get rotationUniform() { return Random.rotation; },
  ColorHSV(h0 = 0, h1 = 1, s0 = 0, s1 = 1, v0 = 0, v1 = 1) { return Color.HSVToRGB(Random.Range(h0, h1), Random.Range(s0, s1), Random.Range(v0, v1)); },
};

export class Rect {
  constructor(x = 0, y = 0, w = 0, h = 0) { if (typeof x === 'object') { h = w.y; w = w.x; y = x.y; x = x.x; } this.x = x; this.y = y; this.width = w; this.height = h; }
  clone() { return new Rect(this.x, this.y, this.width, this.height); }
  get xMin() { return this.x; } get yMin() { return this.y; } get xMax() { return this.x + this.width; } get yMax() { return this.y + this.height; }
  get center() { return new Vector2(this.x + this.width / 2, this.y + this.height / 2); } get size() { return new Vector2(this.width, this.height); }
  get position() { return new Vector2(this.x, this.y); }
  Contains(p) { return p.x >= this.x && p.x < this.x + this.width && p.y >= this.y && p.y < this.y + this.height; }
  Overlaps(o) { return o.xMax > this.xMin && o.xMin < this.xMax && o.yMax > this.yMin && o.yMin < this.yMax; }
  ToString() { return `(x:${n2(this.x)}, y:${n2(this.y)}, width:${n2(this.width)}, height:${n2(this.height)})`; }
}
Rect.prototype.$struct = true;
export class Bounds {
  constructor(center = new Vector3(), size = new Vector3()) { this.center = center.clone(); this.size = size.clone(); }
  clone() { return new Bounds(this.center, this.size); }
  get extents() { return Vector3.op_Multiply(this.size, 0.5); }
  get min() { return Vector3.op_Subtraction(this.center, this.extents); } get max() { return Vector3.op_Addition(this.center, this.extents); }
  Contains(p) { const a = this.min, b = this.max; return p.x >= a.x && p.x <= b.x && p.y >= a.y && p.y <= b.y && p.z >= a.z && p.z <= b.z; }
  Intersects(o) { const a = this.min, b = this.max, c = o.min, d = o.max; return a.x <= d.x && b.x >= c.x && a.y <= d.y && b.y >= c.y && a.z <= d.z && b.z >= c.z; }
  Encapsulate(p) { if (p instanceof Bounds) { this.Encapsulate(p.min); this.Encapsulate(p.max); return; } const mn = Vector3.Min(this.min, p), mx = Vector3.Max(this.max, p); this.center = Vector3.op_Multiply(Vector3.op_Addition(mn, mx), 0.5); this.size = Vector3.op_Subtraction(mx, mn); }
  ClosestPoint(p) { const a = this.min, b = this.max; return new Vector3(Math.max(a.x, Math.min(b.x, p.x)), Math.max(a.y, Math.min(b.y, p.y)), Math.max(a.z, Math.min(b.z, p.z))); }
  ToString() { return `Center: ${this.center.ToString()}, Extents: ${this.extents.ToString()}`; }
}
Bounds.prototype.$struct = true;
export class Ray {
  constructor(origin = new Vector3(), direction = new Vector3(0, 0, 1)) { this.origin = Vector3.$conv(origin); this.direction = Vector3.$conv(direction).normalized; }
  clone() { return new Ray(this.origin, this.direction); }
  GetPoint(d) { return Vector3.op_Addition(this.origin, Vector3.op_Multiply(this.direction, d)); }
  ToString() { return `Origin: ${this.origin}, Dir: ${this.direction}`; }
}
export class Ray2D extends Ray { constructor(o, d) { super(o, d); } }
export class Plane {
  constructor(normal, pointOrD) { this.normal = normal.normalized; this.distance = typeof pointOrD === 'number' ? pointOrD : -Vector3.Dot(this.normal, pointOrD); }
  Raycast(ray, enterRef) { const vd = Vector3.Dot(ray.direction, this.normal); const nd = -Vector3.Dot(ray.origin, this.normal) - this.distance; if (Math.abs(vd) < 1e-6) { enterRef.v = 0; return false; } const t = nd / vd; enterRef.v = t; return t > 0; }
  GetDistanceToPoint(p) { return Vector3.Dot(this.normal, p) + this.distance; }
  GetSide(p) { return this.GetDistanceToPoint(p) > 0; }
  ClosestPointOnPlane(p) { const d = this.GetDistanceToPoint(p); return Vector3.op_Subtraction(p, Vector3.op_Multiply(this.normal, d)); }
}
export { D2R, R2D };
