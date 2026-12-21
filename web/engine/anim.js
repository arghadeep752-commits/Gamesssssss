// AnimationClip assets (.anim): keyframed curves on Transform, GameObject and component properties,
// plus animation events. Used by the Animator (states with a Motion), the legacy Animation component
// and the editor's Animation window (preview / record).
import { ComponentTypes } from './core.js';

// key: { t: time (s), v: value, m: tangent mode 'auto' | 'linear' | 'constant' | 'free', i/o: in/out slopes for 'free' }
export function curveSlopes(keys) {
  const n = keys.length; const ins = new Array(n).fill(0), outs = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    const k = keys[i], p = keys[i - 1], q = keys[i + 1];
    const sl = (a, b) => (b && a && b.t !== a.t ? (b.v - a.v) / (b.t - a.t) : 0);
    const m = k.m || 'auto';
    if (m === 'free') { ins[i] = +k.i || 0; outs[i] = +k.o || 0; continue; }
    if (m === 'linear') { ins[i] = sl(p, k); outs[i] = sl(k, q); continue; }
    if (m === 'constant') { ins[i] = outs[i] = 0; continue; }
    // clamped auto: Catmull-Rom slope, flat at the ends and at local minima/maxima (no overshoot)
    if (!p || !q) { ins[i] = outs[i] = 0; continue; }
    if ((k.v >= p.v && k.v >= q.v) || (k.v <= p.v && k.v <= q.v)) { ins[i] = outs[i] = 0; continue; }
    ins[i] = outs[i] = q.t !== p.t ? (q.v - p.v) / (q.t - p.t) : 0;
  }
  return { ins, outs };
}
export function evalCurve(curve, t) {
  const keys = curve.keys; const n = keys.length; if (!n) return 0;
  if (n === 1 || t <= keys[0].t) return keys[0].v;
  if (t >= keys[n - 1].t) return keys[n - 1].v;
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (keys[mid].t <= t) lo = mid; else hi = mid; }
  const a = keys[lo], b = keys[hi]; const dt = b.t - a.t; if (dt <= 0) return b.v;
  if (curve.step || a.m === 'constant' || b.m === 'constant') return a.v;
  if (!curve._s || curve._s.n !== n || curve._s.rev !== curve._rev) curve._s = { ...curveSlopes(keys), n, rev: curve._rev };
  const s = (t - a.t) / dt, s2 = s * s, s3 = s2 * s;
  const m0 = curve._s.outs[lo] * dt, m1 = curve._s.ins[hi] * dt;
  return (2 * s3 - 3 * s2 + 1) * a.v + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * b.v + (s3 - s2) * m1;
}
const BOOL_PROPS = new Set(['active', 'enabled', 'm_IsActive', 'm_Enabled']);
export const isStepProp = (c) => BOOL_PROPS.has(c.prop) || c.bool === true;
export function bindingKey(c) { return `${c.path || ''}|${c.type}|${c.prop}`; }

export class AnimationClip {
  constructor(data, name) {
    if (typeof data === 'string' || data === undefined) { name = data; data = {}; }
    this.name = name || data.name || 'New Animation';
    this.data = data;
    data.frameRate ??= 60; data.loop ??= true; data.curves ||= []; data.events ||= [];
    this.isClipAsset = true; this.legacy = false; this.wrapMode = 0;
  }
  get frameRate() { return this.data.frameRate; } set frameRate(v) { this.data.frameRate = v; }
  get curves() { return this.data.curves; }
  get events() { return this.data.events; }
  get loop() { return this.data.loop !== false; }
  get isLooping() { return this.loop; }
  get length() { let m = +this.data.length || 0; for (const c of this.data.curves) { const k = c.keys[c.keys.length - 1]; if (k && k.t > m) m = k.t; } for (const e of this.data.events) if (e.t > m) m = e.t; return m; }
  get empty() { return !this.data.curves.length; }
  touch() { for (const c of this.data.curves) c._rev = (c._rev || 0) + 1; }
  // value of every curve at time t (seconds)
  evaluate(t) { const out = new Map(); for (const c of this.data.curves) if (c.keys.length) out.set(bindingKey(c), { c, v: evalCurve(c, t) }); return out; }
  SampleAnimation(go, t) { applyValues(go, this.evaluate(t)); }
  AddEvent(e) { this.data.events.push({ t: e.time ?? 0, fn: e.functionName || '', p: e.stringParameter ?? e.floatParameter ?? e.intParameter ?? '' }); }
  // calls the events between t0 and t1 (clip time, may run past the length when looping)
  fireEvents(go, t0, t1, loop) {
    const ev = this.data.events; if (!ev.length || t1 <= t0) return;
    const len = this.length || 0;
    const fire = (a, b) => { for (const e of ev) if (e.t > a && e.t <= b && e.fn) { try { go.SendMessage(e.fn, e.p === '' || e.p === undefined ? undefined : e.p, 1); } catch (err) { console.error(err); } } };
    if (!loop || len <= 0) { fire(t0, Math.min(t1, Math.max(len, t1))); return; }
    const c0 = Math.floor(t0 / len), c1 = Math.floor(t1 / len);
    const a = t0 - c0 * len, b = t1 - c1 * len;
    if (c0 === c1) fire(a, b); else { fire(a, len); for (let i = c0 + 1; i < c1; i++) fire(-1e-9, len); fire(-1e-9, b); }
  }
}

export function findPath(root, path) {
  if (!path) return root;
  const t = root.transform.Find(path); return t ? t.gameObject : null;
}
export function pathOf(root, go) {
  const parts = []; for (let t = go.transform; t && t !== root.transform; t = t.parent) parts.unshift(t.gameObject.name);
  return parts.join('/');
}
function resolveObj(go, type) {
  if (type === 'GameObject') return go;
  if (type === 'Transform' || type === 'RectTransform') return type === 'RectTransform' ? (go.$rect || go.transform) : go.transform;
  const T = ComponentTypes.get(type) || (go.$engine && go.$engine.scriptClasses && go.$engine.scriptClasses[type]);
  return T ? go.GetComponent(T) : null;
}
// reads the current value of a binding (used to create keys and to restore after a preview)
export function readValue(root, c) {
  const go = findPath(root, c.path); if (!go) return null;
  if (c.type === 'GameObject') return go.activeSelf ? 1 : 0;
  const o = resolveObj(go, c.type); if (!o) return null;
  const [base, sub] = splitProp(c.prop);
  let v = o[base]; if (sub !== null) v = v ? v[sub] : null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return typeof v === 'number' && isFinite(v) ? v : null;
}
function splitProp(p) { const i = p.indexOf('.'); return i < 0 ? [p, null] : [p.slice(0, i), p.slice(i + 1)]; }
// applies sampled values; vectors and colours are written once per property
export function applyValues(root, values) {
  const groups = new Map();
  for (const { c, v } of values.values()) {
    const go = findPath(root, c.path); if (!go) continue;
    if (c.type === 'GameObject') { const on = v >= 0.5; if (go.activeSelf !== on) go.SetActive(on); continue; }
    const o = resolveObj(go, c.type); if (!o) continue;
    const [base, sub] = splitProp(c.prop);
    if (sub === null) { const cur = o[base]; o[base] = typeof cur === 'boolean' ? v >= 0.5 : (Number.isInteger(cur) && c.int ? Math.round(v) : v); continue; }
    let g = groups.get(o); if (!g) groups.set(o, g = new Map());
    let b = g.get(base); if (!b) g.set(base, b = {}); b[sub] = v;
  }
  for (const [o, g] of groups) for (const [base, subs] of g) {
    const cur = o[base]; if (!cur || typeof cur !== 'object') continue;
    const val = typeof cur.clone === 'function' ? cur.clone() : { ...cur };
    for (const [k, v] of Object.entries(subs)) val[k] = v;
    o[base] = val;
  }
}
export function blendValues(a, b, w) {
  if (!a) return b; const out = new Map(a);
  for (const [k, e] of b) { const p = a.get(k); out.set(k, p && !isStepProp(e.c) ? { c: e.c, v: p.v + (e.v - p.v) * w } : (w >= 0.5 || !p ? e : p)); }
  return out;
}

// One playing clip (used by the Animator and the Animation component).
export class ClipPlayback {
  constructor(clip, speed = 1, loop = null) { this.clip = clip; this.time = 0; this.speed = speed; this.loop = loop === null ? clip.loop : loop; }
  get localTime() { const len = this.clip.length; if (len <= 0) return 0; return this.loop ? ((this.time % len) + len) % len : Math.min(this.time, len); }
  get normalizedTime() { const len = this.clip.length; return len > 0 ? this.time / len : 1; }
  get done() { return !this.loop && this.time >= this.clip.length; }
  advance(dt, go) { const t0 = this.time; this.time += dt * this.speed; if (go && dt > 0) this.clip.fireEvents(go, t0, this.time, this.loop); }
  sample() { return this.clip.evaluate(this.localTime); }
}
