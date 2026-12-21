// More of the .NET and UnityEngine API that game code uses: System.Enum, System.IO (File, Path, Directory —
// files live in the browser storage of the game, under Application.persistentDataPath), AnimationCurve, Gradient.
import { Color, Vector2 } from './math.js';
import { ArgumentException } from './bcl.js';

/* ------------------------------------------------------------------ System.Enum */
const enumOf = (T) => (T && T.$names ? T : null);
export const Enum = {
  GetValues(T) { const e = enumOf(T); return e ? Object.keys(e).map(k => e[k]) : []; },
  GetNames(T) { const e = enumOf(T); return e ? Object.keys(e) : []; },
  GetName(T, v) { const e = enumOf(T); return e && e.$names[v] !== undefined ? e.$names[v] : null; },
  IsDefined(T, v) { const e = enumOf(T); return !!e && (typeof v === 'string' ? v in e : e.$names[v] !== undefined); },
  Parse(T, s, ignoreCase) { const r = Enum.$parse(T, s, ignoreCase); if (r === undefined) throw new ArgumentException(`Requested value '${s}' was not found.`); return r; },
  TryParse(a, b, c, d) {
    // TryParse<TEnum>(string, out TEnum) and (string, bool, out TEnum) from scripts: the type comes last
    const args = [a, b, c, d].filter(x => x !== undefined); const T = args.find(x => x && x.$names); const s = args.find(x => typeof x === 'string'); const out = args.find(x => x && typeof x === 'object' && 'v' in x && !x.$names); const ic = args.find(x => typeof x === 'boolean');
    const r = Enum.$parse(T, s, ic); if (out) out.v = r === undefined ? 0 : r; return r !== undefined;
  },
  $parse(T, s, ic) { const e = enumOf(T); if (!e || s == null) return undefined; const str = String(s).trim(); if (/^-?\d+$/.test(str)) return parseInt(str); const k = Object.keys(e).find(n => ic ? n.toLowerCase() === str.toLowerCase() : n === str); return k === undefined ? undefined : e[k]; },
  ToObject(T, v) { return v; },
};

/* ------------------------------------------------------------------ System.IO */
const FS_PREFIX = 'gravity.fs:';
const store = (() => { try { return window.localStorage; } catch { return null; } })(); const mem = new Map();
const norm = (p) => String(p || '').replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/$/, '');
const fget = (p) => { const k = FS_PREFIX + norm(p); return store ? store.getItem(k) : (mem.has(k) ? mem.get(k) : null); };
const fset = (p, v) => { const k = FS_PREFIX + norm(p); if (store) store.setItem(k, v); else mem.set(k, v); };
const fdel = (p) => { const k = FS_PREFIX + norm(p); if (store) store.removeItem(k); else mem.delete(k); };
const fkeys = () => (store ? Object.keys(store) : [...mem.keys()]).filter(k => k.startsWith(FS_PREFIX)).map(k => k.slice(FS_PREFIX.length));
export class FileNotFoundException extends Error { constructor(m) { super(m); this.name = 'FileNotFoundException'; } get Message() { return this.message; } }
export const File = {
  Exists: (p) => fget(p) !== null,
  WriteAllText(p, s) { fset(p, String(s ?? '')); },
  ReadAllText(p) { const v = fget(p); if (v === null) throw new FileNotFoundException(`Could not find file '${p}'.`); return v; },
  AppendAllText(p, s) { fset(p, (fget(p) || '') + String(s ?? '')); },
  WriteAllLines(p, lines) { fset(p, [...lines].join('\n')); },
  ReadAllLines(p) { return File.ReadAllText(p).split('\n'); },
  WriteAllBytes(p, bytes) { fset(p, 'b64:' + btoa(String.fromCharCode(...bytes))); },
  ReadAllBytes(p) { const v = File.ReadAllText(p); const s = v.startsWith('b64:') ? atob(v.slice(4)) : v; return Array.from(s, ch => ch.charCodeAt(0) & 255); },
  Delete(p) { fdel(p); },
  Copy(a, b, overwrite) { if (!overwrite && File.Exists(b)) throw new Error(`The file '${b}' already exists.`); fset(b, File.ReadAllText(a)); },
  Move(a, b) { fset(b, File.ReadAllText(a)); fdel(a); },
};
export const Directory = {
  Exists: (p) => { const d = norm(p) + '/'; return fkeys().some(k => k.startsWith(d)) || fget(norm(p) + '/.dir') !== null; },
  CreateDirectory(p) { if (!Directory.Exists(p)) fset(norm(p) + '/.dir', ''); return { FullName: norm(p) }; },
  GetFiles(p, pattern = '*') { const d = norm(p) + '/'; const re = new RegExp('^' + String(pattern).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$'); return fkeys().filter(k => k.startsWith(d) && !k.slice(d.length).includes('/') && !k.endsWith('/.dir') && re.test(k.slice(d.length))); },
  Delete(p) { const d = norm(p) + '/'; for (const k of fkeys()) if (k.startsWith(d)) fdel(k); },
};
export const Path = {
  DirectorySeparatorChar: '/', AltDirectorySeparatorChar: '/',
  Combine: (...parts) => parts.filter(x => x !== null && x !== undefined && x !== '').reduce((a, b) => (String(b).startsWith('/') ? String(b) : a ? a.replace(/\/$/, '') + '/' + b : String(b)), ''),
  GetFileName: (p) => norm(p).split('/').pop(),
  GetFileNameWithoutExtension: (p) => { const f = norm(p).split('/').pop(); const i = f.lastIndexOf('.'); return i > 0 ? f.slice(0, i) : f; },
  GetExtension: (p) => { const f = norm(p).split('/').pop(); const i = f.lastIndexOf('.'); return i > 0 ? f.slice(i) : ''; },
  GetDirectoryName: (p) => { const n = norm(p); const i = n.lastIndexOf('/'); return i > 0 ? n.slice(0, i) : ''; },
  ChangeExtension: (p, e) => { const n = norm(p); const i = n.lastIndexOf('.'); const base = i > n.lastIndexOf('/') ? n.slice(0, i) : n; return e ? base + (e.startsWith('.') ? e : '.' + e) : base; },
  HasExtension: (p) => Path.GetExtension(p) !== '',
};

/* ------------------------------------------------------------------ AnimationCurve, Gradient */
export class Keyframe { constructor(time = 0, value = 0, inTangent = 0, outTangent = 0) { this.time = time; this.value = value; this.inTangent = inTangent; this.outTangent = outTangent; this.weightedMode = 0; this.inWeight = 1 / 3; this.outWeight = 1 / 3; } clone() { return new Keyframe(this.time, this.value, this.inTangent, this.outTangent); } }
export class AnimationCurve {
  constructor(...keys) { this.keys = (keys.length === 1 && Array.isArray(keys[0]) ? keys[0] : keys).map(k => (k instanceof Keyframe ? k.clone() : new Keyframe(k.time, k.value, k.inTangent || 0, k.outTangent || 0))); this.preWrapMode = 1; this.postWrapMode = 1; }
  get length() { return this.keys.length; }
  get_Item(i) { return this.keys[i]; }
  AddKey(t, v) { const k = t instanceof Keyframe ? t : new Keyframe(t, v); this.keys.push(k); this.keys.sort((a, b) => a.time - b.time); return this.keys.indexOf(k); }
  RemoveKey(i) { this.keys.splice(i, 1); }
  MoveKey(i, k) { this.keys[i] = k; this.keys.sort((a, b) => a.time - b.time); return this.keys.indexOf(k); }
  Evaluate(t) {
    const ks = this.keys; if (!ks.length) return 0; if (ks.length === 1) return ks[0].value;
    const t0 = ks[0].time, t1 = ks[ks.length - 1].time, len = t1 - t0;
    if (t < t0 || t > t1) { if (this.postWrapMode === 2 && t > t1 && len > 0) t = t0 + ((t - t0) % len); else if (this.postWrapMode === 4 && t > t1 && len > 0) { const c = Math.floor((t - t0) / len); const f = (t - t0) % len; t = c % 2 ? t1 - f : t0 + f; } else t = Math.max(t0, Math.min(t1, t)); }
    let i = 0; while (i < ks.length - 2 && t > ks[i + 1].time) i++;
    const a = ks[i], b = ks[i + 1]; const dt = b.time - a.time; if (dt <= 0) return b.value;
    const s = (t - a.time) / dt, s2 = s * s, s3 = s2 * s; // cubic Hermite with the key tangents, like Unity
    return (2 * s3 - 3 * s2 + 1) * a.value + (s3 - 2 * s2 + s) * a.outTangent * dt + (-2 * s3 + 3 * s2) * b.value + (s3 - s2) * b.inTangent * dt;
  }
  static Linear(t0, v0, t1, v1) { const sl = t1 !== t0 ? (v1 - v0) / (t1 - t0) : 0; return new AnimationCurve(new Keyframe(t0, v0, 0, sl), new Keyframe(t1, v1, sl, 0)); }
  static EaseInOut(t0, v0, t1, v1) { return new AnimationCurve(new Keyframe(t0, v0, 0, 0), new Keyframe(t1, v1, 0, 0)); }
  static Constant(t0, t1, v) { return new AnimationCurve(new Keyframe(t0, v, 0, 0), new Keyframe(t1, v, 0, 0)); }
  clone() { const c = new AnimationCurve(this.keys); c.preWrapMode = this.preWrapMode; c.postWrapMode = this.postWrapMode; return c; }
}
export class GradientColorKey { constructor(color = Color.white, time = 0) { this.color = color; this.time = time; } }
export class GradientAlphaKey { constructor(alpha = 1, time = 0) { this.alpha = alpha; this.time = time; } }
export const GradientMode = { Blend: 0, Fixed: 1 };
export class Gradient {
  constructor() { this.colorKeys = [new GradientColorKey(Color.white, 0), new GradientColorKey(Color.white, 1)]; this.alphaKeys = [new GradientAlphaKey(1, 0), new GradientAlphaKey(1, 1)]; this.mode = 0; }
  SetKeys(c, a) { this.colorKeys = [...c].sort((x, y) => x.time - y.time); this.alphaKeys = [...a].sort((x, y) => x.time - y.time); }
  Evaluate(t) {
    const pick = (keys, get) => { if (!keys.length) return null; if (t <= keys[0].time) return get(keys[0]); for (let i = 0; i < keys.length - 1; i++) { const a = keys[i], b = keys[i + 1]; if (t <= b.time) { if (this.mode === 1) return get(b); const f = b.time > a.time ? (t - a.time) / (b.time - a.time) : 1; return [a, b, f]; } } return get(keys[keys.length - 1]); };
    const c = pick(this.colorKeys, k => k.color), a = pick(this.alphaKeys, k => k.alpha);
    const col = Array.isArray(c) ? Color.Lerp(c[0].color, c[1].color, c[2]) : (c || Color.white).clone();
    col.a = Array.isArray(a) ? a[0].alpha + (a[1].alpha - a[0].alpha) * a[2] : (a ?? 1);
    return col;
  }
}
void Vector2;
