// C# base class library pieces and the helper functions the compiler's output calls.
import { Vector3, Vector2, Quaternion, Color, setNumberFormatter } from './math.js';

/* ---------- number / string formatting (C#-style) ---------- */
export function formatFloat(v) {
  if (typeof v !== 'number') return String(v);
  if (Number.isNaN(v)) return 'NaN';
  if (v === Infinity) return 'Infinity'; if (v === -Infinity) return '-Infinity';
  if (Number.isInteger(v)) return String(v);
  const s = String(parseFloat(v.toPrecision(7)));
  return s.includes('e') ? s.replace('e+', 'E+').replace(/e-(\d)$/, 'E-0$1').replace('e-', 'E-') : s;
}
function groupDigits(s) { const [i, f] = s.split('.'); const neg = i.startsWith('-'); const d = neg ? i.slice(1) : i; const g = d.replace(/\B(?=(\d{3})+(?!\d))/g, ','); return (neg ? '-' : '') + g + (f !== undefined ? '.' + f : ''); }
export function formatNumber(v, fmt) {
  if (fmt == null || fmt === '') return formatFloat(v);
  if (typeof v !== 'number') v = Number(v);
  const m = /^([A-Za-z])(\d*)$/.exec(fmt);
  if (m) {
    const k = m[1].toUpperCase(), p = m[2] === '' ? null : parseInt(m[2]);
    switch (k) {
      case 'F': return v.toFixed(p ?? 2);
      case 'N': return groupDigits(v.toFixed(p ?? 2));
      case 'D': { const s = Math.abs(Math.trunc(v)).toString().padStart(p ?? 0, '0'); return (v < 0 ? '-' : '') + s; }
      case 'P': return (v * 100).toFixed(p ?? 2) + ' %';
      case 'C': return '$' + groupDigits(v.toFixed(p ?? 2));
      case 'E': { const s = v.toExponential(p ?? 6).toUpperCase(); return s.replace(/E([+-])(\d)$/, 'E$1' + '00$2').replace(/E([+-])(\d\d)$/, 'E$10$2'); }
      case 'G': return p ? String(parseFloat(v.toPrecision(p))) : formatFloat(v);
      case 'X': { const s = (Math.trunc(v) >>> 0).toString(16); return (m[1] === 'X' ? s.toUpperCase() : s).padStart(p ?? 0, '0'); }
      case 'R': return String(v);
    }
  }
  // custom formats: "0.00", "#,##0", "00", "0.#"
  const sections = fmt.split(';'); let f = sections[0];
  if (v < 0 && sections[1]) { f = sections[1]; v = -v; }
  const pct = f.includes('%'); if (pct) v *= 100;
  const dot = f.indexOf('.');
  const intPart = dot >= 0 ? f.slice(0, dot) : f, fracPart = dot >= 0 ? f.slice(dot + 1) : '';
  const minFrac = (fracPart.match(/0/g) || []).length, maxFrac = (fracPart.match(/[0#]/g) || []).length;
  let s = Math.abs(v).toFixed(maxFrac);
  if (maxFrac > minFrac) { s = s.replace(/0+$/, m0 => m0.slice(0, Math.max(0, m0.length - (maxFrac - minFrac)))); if (s.endsWith('.')) s = s.slice(0, -1); const fr = s.split('.')[1] || ''; if (fr.length < minFrac) s = s.split('.')[0] + '.' + fr.padEnd(minFrac, '0'); }
  let [ip, fp] = s.split('.');
  const minInt = (intPart.match(/0/g) || []).length; ip = ip.padStart(minInt, '0'); if (minInt === 0 && ip === '0' && intPart.includes('#') && !fp) ip = '';
  if (intPart.includes(',')) ip = groupDigits(ip);
  const prefix = intPart.replace(/[0#,]/g, ''); const suffix = (fracPart.replace(/[0#]/g, ''));
  return (v < 0 ? '-' : '') + prefix + ip + (fp ? '.' + fp : '') + suffix;
}
setNumberFormatter(formatNumber);

export function $str(x) {
  if (x === null || x === undefined) return '';
  if (typeof x === 'string') return x;
  if (typeof x === 'number') return formatFloat(x);
  if (typeof x === 'boolean') return x ? 'True' : 'False';
  if (typeof x === 'function') return x.$csName || 'System.Action';
  if (x.$destroyed) return 'null';
  if (typeof x.ToString === 'function') return x.ToString();
  if (Array.isArray(x)) return x.$isList ? `System.Collections.Generic.List\`1[${x.$elemName || 'System.Object'}]` : 'System.Object[]';
  return String(x);
}
export function $fmt(x, fmt, align) {
  let s;
  if (typeof x === 'number') s = formatNumber(x, fmt);
  else if (x && typeof x.ToString === 'function' && fmt) s = x.ToString(fmt);
  else s = $str(x);
  if (align != null) s = align < 0 ? s.padEnd(-align) : s.padStart(align);
  return s;
}

/* ---------- operators ---------- */
const isN = (v) => typeof v === 'number';
function opFn(a, b, name) { const A = a && a.constructor, B = b && b.constructor; if (A && A[name]) return A[name]; if (B && B[name]) return B[name]; return null; }
export function $add(a, b) {
  if (isN(a) && isN(b)) return a + b;
  if (typeof a === 'string' || typeof b === 'string') return $str(a) + $str(b);
  const f = opFn(a, b, 'op_Addition'); if (f) return f(a, b);
  if (typeof a === 'function' || typeof b === 'function') return $dadd(a, b);
  return a + b;
}
export function $sub(a, b) { if (isN(a) && isN(b)) return a - b; const f = opFn(a, b, 'op_Subtraction'); if (f) return f(a, b); if (typeof a === 'function') return $drem(a, b); return a - b; }
export function $mul(a, b) { if (isN(a) && isN(b)) return a * b; const f = opFn(a, b, 'op_Multiply'); if (f) return f(a, b); return a * b; }
export function $div(a, b) { if (isN(a) && isN(b)) return a / b; const f = opFn(a, b, 'op_Division'); if (f) return f(a, b); return a / b; }
export function $mod(a, b) { if (isN(a) && isN(b)) return a % b; const f = opFn(a, b, 'op_Modulus'); if (f) return f(a, b); return a % b; }
export function $neg(a) { if (isN(a)) return -a; const f = a && a.constructor && a.constructor.op_UnaryNegation; if (f) return f(a); return -a; }
export function $idiv(a, b) { if (b === 0) throw new DivideByZeroException(); return Math.trunc(a / b); }
export function $int(v) { if (typeof v === 'string') return v.charCodeAt(0); if (typeof v === 'boolean') return v ? 1 : 0; v = Math.trunc(v); return Number.isFinite(v) ? v : (v > 0 ? 2147483647 : -2147483648); }
export function $char(v) { return typeof v === 'number' ? String.fromCharCode(v) : v; }
export function $bool(v) { return !!v; }
export function $isnull(x) { return x === null || x === undefined || x.$destroyed === true; }
export function $eq(a, b) {
  if (a === b) return true;
  if ($isnull(a) || $isnull(b)) return $isnull(a) && $isnull(b);
  const f = opFn(a, b, 'op_Equality'); if (f) return f(a, b);
  if (typeof a.Equals === 'function' && a.$struct) return a.Equals(b);
  return false;
}
export function $cp(x) { return x && x.$struct ? x.clone() : x; }
export function $ref(get, set) { return { get v() { return get(); }, set v(val) { set(val); } }; }
export function $throw(e) { throw e; }
export function $init(o, props) { for (const k of Object.keys(props)) o[k] = props[k]; return o; }
export function $coll(o, items, indexed) {
  for (const it of items) {
    if (indexed) $si(o, it[0], it[1]);
    else if (Array.isArray(it) && o instanceof Dictionary) o.Add(it[0], it[1]);
    else if (o.Add) o.Add(it); else o.push(it);
  }
  return o;
}
// (a, b) tuples: arrays (so deconstruction works) with Item1, Item2 ...
export function $tuple(...v) { const a = [...v]; for (let i = 0; i < v.length; i++) Object.defineProperty(a, 'Item' + (i + 1), { get() { return a[i]; }, set(x) { a[i] = x; }, enumerable: false }); return a; }
// Enumerable.Count(source, predicate)
export function $linqCount(o, p) { if (!o) throw new NullReferenceException(); if (!p && typeof o.length === 'number') return o.length; if (!p && o.Count !== undefined && typeof o.Count === 'number') return o.Count; let n = 0; for (const x of (o[Symbol.iterator] ? o : [])) if (!p || p(x)) n++; return n; }
// Nullable<T>.Value
export function $nv(v) { if (v === null || v === undefined) throw new InvalidOperationException('Nullable object must have a value.'); return v; }
export function $structClone(o) { const c = Object.assign(Object.create(Object.getPrototypeOf(o)), o); for (const k of Object.keys(c)) { const v = c[k]; if (v && typeof v === 'object' && typeof v.clone === 'function' && !Array.isArray(v) && Object.getPrototypeOf(v).constructor.$meta && Object.getPrototypeOf(v).constructor.$meta.kind === 'struct') c[k] = v.clone(); } return c; }
export function $newArr(n, def) { const a = new Array(n); for (let i = 0; i < n; i++) a[i] = typeof def === 'function' ? def() : def; return a; }
export function $gi(o, k) {
  if (o == null) throw new NullReferenceException();
  if (o instanceof Dictionary) return o.get_Item(k);
  if (typeof o.get_Item === 'function') return o.get_Item(k);
  if (typeof o === 'string') return o[k];
  return o[k];
}
export function $si(o, k, v) {
  if (o == null) throw new NullReferenceException();
  if (o instanceof Dictionary) { o.set_Item(k, v); return v; }
  if (typeof o.set_Item === 'function') { o.set_Item(k, v); return v; }
  o[k] = v; return v;
}
export function* $iter(c) {
  if (c == null) throw new NullReferenceException();
  if (c instanceof Dictionary) { for (const [k, v] of c.map) yield new KeyValuePair(k, v); return; }
  if (typeof c.$children === 'function') { yield* [...c.$children()]; return; }
  if (c[Symbol.iterator]) { yield* (Array.isArray(c) ? [...c] : c); return; }
  if (typeof c.GetEnumerator === 'function') { const e = c.GetEnumerator(); while (e.MoveNext()) yield e.Current; return; }
  throw new InvalidCastException('Object is not enumerable');
}
const bound = new WeakMap();
export function $bind(obj, name) {
  if (obj == null) throw new NullReferenceException();
  let m = bound.get(obj); if (!m) { m = new Map(); bound.set(obj, m); }
  let f = m.get(name);
  if (!f) { const fn = obj[name]; if (typeof fn !== 'function') return fn; f = fn.bind(obj); f.$target = obj; f.$method = name; f.$csName = name; m.set(name, f); }
  return f;
}
export function $dadd(a, b) {
  if (!a) return b; if (!b) return a;
  const list = [...(a.$list || [a]), ...(b.$list || [b])];
  const f = (...args) => { let r; for (const fn of list) r = fn(...args); return r; };
  f.$list = list; return f;
}
export function $drem(a, b) {
  if (!a || !b) return a;
  const list = [...(a.$list || [a])]; const rm = b.$list || [b];
  for (const r of rm) { const i = list.lastIndexOf(r); if (i >= 0) list.splice(i, 1); }
  if (!list.length) return null; if (list.length === 1) return list[0];
  const f = (...args) => { let r; for (const fn of list) r = fn(...args); return r; }; f.$list = list; return f;
}
Object.defineProperty(Function.prototype, 'Invoke', { value: function (...a) { return this(...a); }, configurable: true, writable: true });
Object.defineProperty(Function.prototype, 'DynamicInvoke', { value: function (...a) { return this(...a); }, configurable: true, writable: true });

/* type checks */
export const Int32 = { $prim: 'int', MaxValue: 2147483647, MinValue: -2147483648, Parse: (s) => { const v = parseInt(String(s).trim(), 10); if (Number.isNaN(v)) throw new FormatException('Input string was not in a correct format.'); return v; }, TryParse: (s, r) => { const t = String(s ?? '').trim(); const v = /^[-+]?\d+$/.test(t) ? parseInt(t, 10) : NaN; r.v = Number.isNaN(v) ? 0 : v; return !Number.isNaN(v); } };
export const Int64 = { ...Int32, $prim: 'long', MaxValue: Number.MAX_SAFE_INTEGER, MinValue: Number.MIN_SAFE_INTEGER };
export const Int16 = { ...Int32, $prim: 'short', MaxValue: 32767, MinValue: -32768 };
export const Byte = { ...Int32, $prim: 'byte', MaxValue: 255, MinValue: 0 };
export const SByte = Int16, UInt32 = { ...Int32, MinValue: 0, MaxValue: 4294967295 }, UInt64 = UInt32, UInt16 = { ...Int32, MinValue: 0, MaxValue: 65535 };
export const Single = { $prim: 'float', MaxValue: 3.40282347e38, MinValue: -3.40282347e38, Epsilon: 1.401298e-45, PositiveInfinity: Infinity, NegativeInfinity: -Infinity, NaN: NaN, IsNaN: Number.isNaN, IsInfinity: (v) => !Number.isFinite(v) && !Number.isNaN(v), IsPositiveInfinity: (v) => v === Infinity, IsNegativeInfinity: (v) => v === -Infinity,
  Parse: (s) => { const v = parseFloat(String(s).trim()); if (Number.isNaN(v)) throw new FormatException('Input string was not in a correct format.'); return v; }, TryParse: (s, r) => { const v = parseFloat(String(s ?? '').trim()); r.v = Number.isNaN(v) ? 0 : v; return !Number.isNaN(v); } };
export const Double = { ...Single, $prim: 'double', MaxValue: Number.MAX_VALUE, MinValue: -Number.MAX_VALUE, Epsilon: Number.MIN_VALUE };
export const Decimal = Double;
export const Boolean = { $prim: 'bool', Parse: (s) => { const t = String(s).trim().toLowerCase(); if (t === 'true') return true; if (t === 'false') return false; throw new FormatException('String was not recognized as a valid Boolean.'); }, TryParse: (s, r) => { const t = String(s ?? '').trim().toLowerCase(); r.v = t === 'true'; return t === 'true' || t === 'false'; }, TrueString: 'True', FalseString: 'False' };
export const Char = { $prim: 'char', IsDigit: (c) => /\d/.test(c), IsLetter: (c) => /\p{L}/u.test(c), IsLetterOrDigit: (c) => /[\p{L}\d]/u.test(c), IsWhiteSpace: (c) => /\s/.test(c), IsUpper: (c) => c === c.toUpperCase() && c !== c.toLowerCase(), IsLower: (c) => c === c.toLowerCase() && c !== c.toUpperCase(), ToUpper: (c) => c.toUpperCase(), ToLower: (c) => c.toLowerCase(), IsPunctuation: (c) => /[!-\/:-@\[-`{-~]/.test(c), GetNumericValue: (c) => /\d/.test(c) ? +c : -1 };
export const String_ = { $prim: 'string', Empty: '', IsNullOrEmpty: (s) => s == null || s === '', IsNullOrWhiteSpace: (s) => s == null || /^\s*$/.test(s),
  Join: (sep, ...items) => (items.length === 1 && (Array.isArray(items[0]) || items[0] instanceof Set) ? [...items[0]] : items).map($str).join(sep), Concat: (...a) => (a.length === 1 && Array.isArray(a[0]) ? a[0] : a).map($str).join(''),
  Format: (f, ...args) => { if (args.length === 1 && Array.isArray(args[0]) && !args[0].$isList) args = args[0]; return String(f).replace(/\{\{|\}\}|\{(\d+)(?:,(-?\d+))?(?::([^}]*))?\}/g, (m, i, al, fm) => m === '{{' ? '{' : m === '}}' ? '}' : $fmt(args[+i], fm || null, al ? +al : null)); },
  Compare: (a, b) => (a < b ? -1 : a > b ? 1 : 0), Equals: (a, b) => a === b };
export const Object_ = { $prim: 'object', ReferenceEquals: (a, b) => a === b, Equals: (a, b) => $eq(a, b) };
export const Void = { $prim: 'void' };
export const Convert = { ToInt32: (v) => typeof v === 'string' ? Int32.Parse(v) : Math.round(Number(v)), ToSingle: (v) => Number(v), ToDouble: (v) => Number(v), ToString: (v) => $str(v), ToBoolean: (v) => typeof v === 'string' ? Boolean.Parse(v) : !!v, ToInt64: (v) => Math.round(Number(v)), ToChar: (v) => String.fromCharCode(v) };
// System.Array static methods (Array.Sort, Array.IndexOf, Array.Copy ...). Arrays are plain JS arrays.
const $acmp = (cmp) => typeof cmp === 'function' ? cmp : cmp && cmp.Compare ? (a, b) => cmp.Compare(a, b) : (a, b) => (a && a.CompareTo ? a.CompareTo(b) : a < b ? -1 : a > b ? 1 : 0);
const $aref = (r) => r && typeof r === 'object' && !Array.isArray(r) && 'v' in r ? r : null;
export const CSArray = {
  Sort(a, b, c) { if (Array.isArray(b)) { const keys = a, items = b; const idx = keys.map((_, i) => i).sort((i, j) => $acmp(c)(keys[i], keys[j])); const k2 = idx.map(i => keys[i]), it2 = idx.map(i => items[i]); k2.forEach((v, i) => { keys[i] = v; items[i] = it2[i]; }); return; } if (typeof b === 'number') { const part = a.slice(b, b + c).sort($acmp(arguments[3])); part.forEach((v, i) => a[b + i] = v); return; } a.sort($acmp(b)); },
  IndexOf(a, v, start = 0) { for (let i = start; i < a.length; i++) if ($eq(a[i], v)) return i; return -1; },
  LastIndexOf(a, v) { for (let i = a.length - 1; i >= 0; i--) if ($eq(a[i], v)) return i; return -1; },
  Reverse(a, i = 0, n) { const len = n === undefined ? a.length - i : n; const part = a.slice(i, i + len).reverse(); part.forEach((v, k) => a[i + k] = v); },
  Copy(src, a, b, c, d) { if (Array.isArray(a)) { for (let i = 0; i < b; i++) a[i] = src[i]; } else { for (let i = 0; i < d; i++) b[c + i] = src[a + i]; } },
  Clear(a, i = 0, n) { const len = n === undefined ? a.length - i : n; for (let k = i; k < i + len; k++) a[k] = typeof a[k] === 'number' ? 0 : typeof a[k] === 'boolean' ? false : null; },
  Resize(ref, n) { const r = $aref(ref); const a = (r ? r.v : ref) || []; const out = a.slice(0, n); for (let i = out.length; i < n; i++) out.push(typeof a[0] === 'number' ? 0 : null); if (r) r.v = out; return out; },
  Exists: (a, p) => a.some(x => p(x)), Find: (a, p) => { const r = a.find(x => p(x)); return r === undefined ? null : r; }, FindIndex: (a, p) => a.findIndex(x => p(x)), FindLast: (a, p) => { for (let i = a.length - 1; i >= 0; i--) if (p(a[i])) return a[i]; return null; },
  FindAll: (a, p) => a.filter(x => p(x)), TrueForAll: (a, p) => a.every(x => p(x)), ForEach: (a, f) => a.forEach(x => f(x)), ConvertAll: (a, f) => a.map(x => f(x)),
  Empty: () => [], BinarySearch(a, v) { let lo = 0, hi = a.length - 1; const c = $acmp(); while (lo <= hi) { const m = (lo + hi) >> 1; const r = c(a[m], v); if (r === 0) return m; if (r < 0) lo = m + 1; else hi = m - 1; } return ~lo; },
};
export const CSMath = { PI: Math.PI, E: Math.E, Abs: Math.abs, Max: Math.max, Min: Math.min, Sqrt: Math.sqrt, Pow: Math.pow, Floor: Math.floor, Ceiling: Math.ceil, Round: (v, d) => d ? Math.round(v * 10 ** d) / 10 ** d : Math.round(v), Truncate: Math.trunc,
  Sin: Math.sin, Cos: Math.cos, Tan: Math.tan, Asin: Math.asin, Acos: Math.acos, Atan: Math.atan, Atan2: Math.atan2, Log: (a, b) => b === undefined ? Math.log(a) : Math.log(a) / Math.log(b), Log10: Math.log10, Exp: Math.exp, Sign: Math.sign, Clamp: (v, a, b) => Math.min(Math.max(v, a), b) };

export function $interface(name) { return { $isInterface: true, name, toString() { return name; } }; }
export function $implements(cls, names) { cls.$interfaces = [...(cls.$interfaces || []), ...names]; }
// enum value to text: its name, or names joined with ", " for [Flags] combinations, else the number
export function $enumStr(E, v) { if (!E || !E.$names) return String(v); if (E.$names[v] !== undefined) return E.$names[v]; if (typeof v === 'number' && v > 0) { const parts = Object.keys(E).filter(k => E[k] && (v & E[k]) === E[k]); if (parts.length && parts.reduce((a, k) => a | E[k], 0) === v) return parts.join(', '); } return String(v); }
export function $enum(name, obj) { Object.defineProperty(obj, '$enumName', { value: name }); Object.defineProperty(obj, '$names', { value: Object.fromEntries(Object.entries(obj).map(([k, v]) => [v, k])) }); return Object.freeze(obj); }
function implementsIface(o, name) { for (let c = o && o.constructor; c; c = Object.getPrototypeOf(c)) if (c.$interfaces && c.$interfaces.includes(name)) return true; return false; }
export function $is(o, T) {
  if (o === null || o === undefined || o.$destroyed) return false;
  if (!T) return false;
  if (T.$isInterface) return implementsIface(o, T.name);
  if (T.$prim) { const p = T.$prim; if (p === 'string') return typeof o === 'string'; if (p === 'bool') return typeof o === 'boolean'; if (p === 'object') return true; return typeof o === 'number' && (['int', 'long', 'short', 'byte'].includes(p) ? Number.isInteger(o) : true); }
  if (T === Array) return Array.isArray(o);
  if (typeof T === 'function') return o instanceof T || (Object.prototype.hasOwnProperty.call(T, '$matches') && T.$matches(o));
  return false;
}
export function $as(o, T) { return $is(o, T) ? o : null; }
export function $argsMatch(args, types) {
  for (let i = 0; i < args.length && i < types.length; i++) {
    const t = types[i], a = args[i]; if (!t || a === null || a === undefined) continue;
    if (['int', 'long', 'short', 'byte'].includes(t)) { if (typeof a !== 'number' || !Number.isInteger(a)) return false; }
    else if (['float', 'double'].includes(t)) { if (typeof a !== 'number') return false; }
    else if (t === 'string') { if (typeof a !== 'string') return false; }
    else if (t === 'bool') { if (typeof a !== 'boolean') return false; }
    else if (t === 'Vector3' && !(a instanceof Vector3)) return false;
    else if (t === 'Vector2' && !(a instanceof Vector2)) return false;
    else if (t === 'Quaternion' && !(a instanceof Quaternion)) return false;
    else if (t === 'Color' && !(a instanceof Color)) return false;
    else if (typeof a === 'number' || typeof a === 'string' || typeof a === 'boolean') { if (!['object', 'T'].includes(t) && t.length > 1) return false; }
  }
  return true;
}
export function $wrapEx(e) { if (e instanceof Exception) return e; const x = toCsException(e); return x; }
export function $exIs(e, name) { const x = $wrapEx(e); for (let c = x.constructor; c && c !== Error; c = Object.getPrototypeOf(c)) if (c.name === name) return true; return name === 'Exception' || name === 'SystemException'; }

/* ---------- exceptions ---------- */
export class Exception extends Error {
  constructor(message = 'Exception of type \'' + new.target.name + '\' was thrown.', inner) { super(message); this.name = new.target.name; this.InnerException = inner || null; }
  get Message() { return this.message; } get StackTrace() { return this.stack; }
  ToString() { return `${this.name}: ${this.message}`; }
}
export class SystemException extends Exception {}
export class NullReferenceException extends SystemException { constructor(m = 'Object reference not set to an instance of an object') { super(m); } }
export class MissingReferenceException extends SystemException {}
export class UnassignedReferenceException extends SystemException {}
export class IndexOutOfRangeException extends SystemException { constructor(m = 'Index was outside the bounds of the array.') { super(m); } }
export class ArgumentException extends SystemException {}
export class ArgumentNullException extends ArgumentException {}
export class ArgumentOutOfRangeException extends ArgumentException { constructor(m = 'Index was out of range. Must be non-negative and less than the size of the collection.') { super(m); } }
export class InvalidOperationException extends SystemException {}
export class InvalidCastException extends SystemException {}
export class FormatException extends SystemException {}
export class KeyNotFoundException extends SystemException { constructor(k) { super(`The given key '${$str(k)}' was not present in the dictionary.`); } }
export class DivideByZeroException extends SystemException { constructor() { super('Attempted to divide by zero.'); } }
export class NotImplementedException extends SystemException { constructor(m = 'The method or operation is not implemented.') { super(m); } }
export class NotSupportedException extends SystemException {}
export class StackOverflowException extends SystemException {}
export function toCsException(e) {
  if (e instanceof Exception) return e;
  const msg = String(e && e.message || e);
  let x;
  if (e instanceof RangeError && /call stack/i.test(msg)) x = new StackOverflowException('The requested operation caused a stack overflow.');
  else if (e instanceof TypeError && /(null|undefined)/.test(msg)) {
    const m = /reading '([^']+)'|setting '([^']+)'/.exec(msg);
    x = new NullReferenceException('Object reference not set to an instance of an object');
    x.jsDetail = m ? (m[1] || m[2]) : null;
  }
  else if (e instanceof ReferenceError) x = new Exception(msg);
  else x = new Exception(msg);
  x.stack = e && e.stack; x.original = e;
  return x;
}

/* ---------- collections ---------- */
export class KeyValuePair { constructor(k, v) { this.Key = k; this.Value = v; } ToString() { return `[${$str(this.Key)}, ${$str(this.Value)}]`; } Deconstruct(k, v) { k.v = this.Key; v.v = this.Value; } }
export class List extends Array {
  static get [Symbol.species]() { return Array; }
  constructor(a) { super(); if (typeof a === 'object' && a && a[Symbol.iterator]) for (const x of a) this.push(x); }
  get Count() { return this.length; }
  get Capacity() { return this.length; } set Capacity(v) {}
  Add(x) { this.push(x); }
  AddRange(xs) { for (const x of xs) this.push(x); }
  Insert(i, x) { if (i < 0 || i > this.length) throw new ArgumentOutOfRangeException(); this.splice(i, 0, x); }
  InsertRange(i, xs) { this.splice(i, 0, ...xs); }
  Remove(x) { const i = this.findIndex(y => $eq(y, x) || y === x); if (i < 0) return false; this.splice(i, 1); return true; }
  RemoveAt(i) { if (i < 0 || i >= this.length) throw new ArgumentOutOfRangeException(); this.splice(i, 1); }
  RemoveRange(i, n) { this.splice(i, n); }
  RemoveAll(pred) { let n = 0; for (let i = this.length - 1; i >= 0; i--) if (pred(this[i])) { this.splice(i, 1); n++; } return n; }
  Clear() { this.length = 0; }
  get_Item(i) { if (i < 0 || i >= this.length) throw new ArgumentOutOfRangeException(); return this[i]; }
  set_Item(i, v) { if (i < 0 || i >= this.length) throw new ArgumentOutOfRangeException(); this[i] = v; }
  Exists(p) { return this.some(p); } Find(p) { const r = this.find(p); return r === undefined ? null : r; } FindIndex(p) { return this.findIndex(p); } FindLast(p) { for (let i = this.length - 1; i >= 0; i--) if (p(this[i])) return this[i]; return null; }
  FindAll(p) { return new List(this.filter(p)); } TrueForAll(p) { return this.every(p); } ConvertAll(f) { return new List(this.map(f)); }
  Sort(cmp) { if (typeof cmp === 'function') this.sort((a, b) => cmp(a, b)); else if (cmp && cmp.Compare) this.sort((a, b) => cmp.Compare(a, b)); else this.sort((a, b) => (a && a.CompareTo ? a.CompareTo(b) : a < b ? -1 : a > b ? 1 : 0)); }
  ForEach(f) { for (const x of [...this]) f(x); }
  GetRange(i, n) { return new List(this.slice(i, i + n)); }
  CopyTo(arr) { for (let i = 0; i < this.length; i++) arr[i] = this[i]; }
  BinarySearch(x) { return this.indexOf(x); }
  TrimExcess() {}
  AsReadOnly() { return this; }
}
List.prototype.$isList = true;
export class Dictionary {
  constructor(src) { this.map = new Map(); if (src instanceof Dictionary) for (const [k, v] of src.map) this.map.set(k, v); }
  get Count() { return this.map.size; }
  get Keys() { return new List(this.map.keys()); }
  get Values() { return new List(this.map.values()); }
  key(k) { return k && k.$struct && k.GetHashCode ? 's:' + k.ToString() : k; }
  Add(k, v) { const kk = this.key(k); if (this.map.has(kk)) throw new ArgumentException(`An item with the same key has already been added. Key: ${$str(k)}`); this.map.set(kk, v); }
  TryAdd(k, v) { const kk = this.key(k); if (this.map.has(kk)) return false; this.map.set(kk, v); return true; }
  get_Item(k) { const kk = this.key(k); if (!this.map.has(kk)) throw new KeyNotFoundException(k); return this.map.get(kk); }
  set_Item(k, v) { this.map.set(this.key(k), v); }
  ContainsKey(k) { return this.map.has(this.key(k)); }
  ContainsValue(v) { for (const x of this.map.values()) if (x === v || $eq(x, v)) return true; return false; }
  TryGetValue(k, r) { const kk = this.key(k); if (this.map.has(kk)) { r.v = this.map.get(kk); return true; } r.v = null; return false; }
  GetValueOrDefault(k, d = null) { const kk = this.key(k); return this.map.has(kk) ? this.map.get(kk) : d; }
  Remove(k) { return this.map.delete(this.key(k)); }
  Clear() { this.map.clear(); }
  *[Symbol.iterator]() { for (const [k, v] of this.map) yield new KeyValuePair(k, v); }
  ToString() { return 'System.Collections.Generic.Dictionary`2'; }
}
export class SortedDictionary extends Dictionary { *[Symbol.iterator]() { for (const k of [...this.map.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) yield new KeyValuePair(k, this.map.get(k)); } }
export class HashSet {
  constructor(src) { this.set = new Set(src ? [...src] : []); }
  get Count() { return this.set.size; }
  Add(x) { if (this.set.has(x)) return false; this.set.add(x); return true; }
  Remove(x) { return this.set.delete(x); } Contains(x) { return this.set.has(x); } Clear() { this.set.clear(); }
  UnionWith(o) { for (const x of o) this.set.add(x); } IntersectWith(o) { const s = new Set([...o]); for (const x of [...this.set]) if (!s.has(x)) this.set.delete(x); } ExceptWith(o) { for (const x of o) this.set.delete(x); }
  [Symbol.iterator]() { return this.set.values(); }
}
export class Queue {
  constructor(src) { this.items = src ? [...src] : []; }
  get Count() { return this.items.length; }
  Enqueue(x) { this.items.push(x); }
  Dequeue() { if (!this.items.length) throw new InvalidOperationException('Queue empty.'); return this.items.shift(); }
  Peek() { if (!this.items.length) throw new InvalidOperationException('Queue empty.'); return this.items[0]; }
  TryDequeue(r) { if (!this.items.length) { r.v = null; return false; } r.v = this.items.shift(); return true; }
  Contains(x) { return this.items.includes(x); } Clear() { this.items.length = 0; } ToArray() { return [...this.items]; }
  [Symbol.iterator]() { return this.items[Symbol.iterator](); }
}
export class Stack {
  constructor(src) { this.items = src ? [...src] : []; }
  get Count() { return this.items.length; }
  Push(x) { this.items.push(x); }
  Pop() { if (!this.items.length) throw new InvalidOperationException('Stack empty.'); return this.items.pop(); }
  Peek() { if (!this.items.length) throw new InvalidOperationException('Stack empty.'); return this.items[this.items.length - 1]; }
  TryPop(r) { if (!this.items.length) { r.v = null; return false; } r.v = this.items.pop(); return true; }
  Contains(x) { return this.items.includes(x); } Clear() { this.items.length = 0; } ToArray() { return [...this.items].reverse(); }
  [Symbol.iterator]() { return [...this.items].reverse()[Symbol.iterator](); }
}
export class StringBuilder {
  constructor(s = '') { this.s = typeof s === 'string' ? s : ''; }
  Append(x) { this.s += $str(x); return this; } AppendLine(x = '') { this.s += $str(x) + '\n'; return this; }
  AppendFormat(f, ...a) { this.s += String_.Format(f, ...a); return this; }
  Insert(i, x) { this.s = this.s.slice(0, i) + $str(x) + this.s.slice(i); return this; }
  Remove(i, n) { this.s = this.s.slice(0, i) + this.s.slice(i + n); return this; }
  Replace(a, b) { this.s = this.s.split(a).join(b); return this; }
  Clear() { this.s = ''; return this; }
  get Length() { return this.s.length; } set Length(n) { this.s = this.s.slice(0, n); }
  ToString() { return this.s; } toString() { return this.s; }
}
const Array_ = { IndexOf: (a, x) => a.indexOf(x), Reverse: (a) => a.reverse(), Sort: (a, c) => (c ? a.sort(c) : a.sort((x, y) => (x < y ? -1 : x > y ? 1 : 0))), Copy: (s, d, n) => { for (let i = 0; i < n; i++) d[i] = s[i]; }, Clear: (a, i = 0, n = a.length) => { for (let k = i; k < i + n; k++) a[k] = typeof a[k] === 'number' ? 0 : null; }, Exists: (a, p) => a.some(p), Find: (a, p) => a.find(p) ?? null, FindIndex: (a, p) => a.findIndex(p), Resize: (r, n) => { const a = r.v || []; a.length = n; r.v = a; }, Empty: () => [], Fill: (a, v) => a.fill(v), ConvertAll: (a, f) => a.map(f), ForEach: (a, f) => a.forEach(f), TrueForAll: (a, p) => a.every(p) };

for (const [k, v] of Object.entries(Array_)) Object.defineProperty(Array, k, { value: v, configurable: true, writable: true });
/* ---------- prototype extensions so C# names work on JS values ---------- */
function def(proto, name, value) { Object.defineProperty(proto, name, { value, configurable: true, writable: true }); }
function getter(proto, name, get) { Object.defineProperty(proto, name, { get, configurable: true }); }
getter(Array.prototype, 'Length', function () { return this.length; });
getter(Array.prototype, 'Rank', function () { return 1; });
getter(String.prototype, 'Length', function () { return this.length; });
const S = String.prototype;
def(S, 'ToUpper', function () { return this.toUpperCase(); }); def(S, 'ToLower', function () { return this.toLowerCase(); });
def(S, 'ToUpperInvariant', function () { return this.toUpperCase(); }); def(S, 'ToLowerInvariant', function () { return this.toLowerCase(); });
def(S, 'Trim', function (...c) { if (!c.length) return this.trim(); let s = String(this); const set = c.flat(); while (s && set.includes(s[0])) s = s.slice(1); while (s && set.includes(s[s.length - 1])) s = s.slice(0, -1); return s; });
def(S, 'TrimStart', function () { return this.trimStart(); }); def(S, 'TrimEnd', function () { return this.trimEnd(); });
def(S, 'Contains', function (x) { return this.includes(x); }); def(S, 'StartsWith', function (x) { return this.startsWith(x); }); def(S, 'EndsWith', function (x) { return this.endsWith(x); });
def(S, 'IndexOf', function (x, i) { return this.indexOf(x, i); }); def(S, 'LastIndexOf', function (x) { return this.lastIndexOf(x); });
def(S, 'IndexOfAny', function (cs) { let b = -1; for (const c of cs) { const i = this.indexOf(c); if (i >= 0 && (b < 0 || i < b)) b = i; } return b; });
def(S, 'Substring', function (i, n) { if (i < 0 || i > this.length || (n !== undefined && i + n > this.length)) throw new ArgumentOutOfRangeException(); return n === undefined ? this.slice(i) : this.substr(i, n); });
def(S, 'Replace', function (a, b) { return this.split(a).join(b); });
def(S, 'Split', function (...seps) { const flat = seps.flat().filter(x => typeof x === 'string'); if (!flat.length) return this.split(/\s+/); const re = new RegExp(flat.map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')); const parts = this.split(re); return seps.some(x => x && x.$removeEmpty) ? parts.filter(Boolean) : parts; });
def(S, 'Insert', function (i, s) { return this.slice(0, i) + s + this.slice(i); }); def(S, 'Remove', function (i, n) { return n === undefined ? this.slice(0, i) : this.slice(0, i) + this.slice(i + n); });
def(S, 'PadLeft', function (n, c = ' ') { return this.padStart(n, c); }); def(S, 'PadRight', function (n, c = ' ') { return this.padEnd(n, c); });
def(S, 'Equals', function (o) { return String(this) === o; }); def(S, 'CompareTo', function (o) { return this < o ? -1 : this > o ? 1 : 0; });
def(S, 'ToString', function () { return String(this); }); def(S, 'ToCharArray', function () { return [...this]; }); def(S, 'GetHashCode', function () { let h = 0; for (let i = 0; i < this.length; i++) h = (h * 31 + this.charCodeAt(i)) | 0; return h; });
def(S, 'get_Item', function (i) { return this[i]; });
const N = Number.prototype;
def(N, 'ToString', function (f) { return formatNumber(Number(this), f); });
def(N, 'CompareTo', function (o) { return this < o ? -1 : this > o ? 1 : 0; }); def(N, 'HasFlag', function (f) { return (Number(this) & Number(f)) === Number(f); }); def(N, 'Equals', function (o) { return Number(this) === o; }); def(N, 'GetHashCode', function () { return Number(this) | 0; });
def(globalThis.Boolean.prototype, 'ToString', function () { return this.valueOf() ? 'True' : 'False'; });
// LINQ on every array / iterable we produce
const A = Array.prototype;
const L = (it) => new List(it);
def(A, 'Where', function (p) { return L(this.filter((x, i) => p(x, i))); });
def(A, 'Select', function (f) { return L(this.map((x, i) => f(x, i))); });
def(A, 'SelectMany', function (f) { return L(this.flatMap(x => [...f(x)])); });
def(A, 'OrderBy', function (k) { const r = L([...this].sort((a, b) => { const x = k(a), y = k(b); return x < y ? -1 : x > y ? 1 : 0; })); r.$keys = [k]; return r; });
def(A, 'OrderByDescending', function (k) { return L([...this].sort((a, b) => { const x = k(a), y = k(b); return x > y ? -1 : x < y ? 1 : 0; })); });
def(A, 'ThenBy', function (k) { return this; });
def(A, 'First', function (p) { const r = p ? this.find(p) : this[0]; if (r === undefined) throw new InvalidOperationException('Sequence contains no matching element'); return r; });
def(A, 'FirstOrDefault', function (p) { const r = p ? this.find(p) : this[0]; return r === undefined ? null : r; });
def(A, 'Last', function (p) { const a = p ? this.filter(p) : this; if (!a.length) throw new InvalidOperationException('Sequence contains no matching element'); return a[a.length - 1]; });
def(A, 'LastOrDefault', function (p) { const a = p ? this.filter(p) : this; return a.length ? a[a.length - 1] : null; });
def(A, 'Single', function (p) { const a = p ? this.filter(p) : this; if (a.length !== 1) throw new InvalidOperationException('Sequence contains more than one element'); return a[0]; });
def(A, 'SingleOrDefault', function (p) { const a = p ? this.filter(p) : this; return a.length ? a[0] : null; });
def(A, 'Any', function (p) { return p ? this.some(p) : this.length > 0; });
def(A, 'All', function (p) { return this.every(p); });
def(A, 'Contains', function (x) { return this.some(y => y === x || $eq(y, x)); });
def(A, 'Sum', function (f) { return this.reduce((s, x) => s + (f ? f(x) : x), 0); });
def(A, 'Average', function (f) { if (!this.length) throw new InvalidOperationException('Sequence contains no elements'); return this.Sum(f) / this.length; });
def(A, 'Max', function (f) { if (!this.length) throw new InvalidOperationException('Sequence contains no elements'); return Math.max(...this.map(x => (f ? f(x) : x))); });
def(A, 'Min', function (f) { if (!this.length) throw new InvalidOperationException('Sequence contains no elements'); return Math.min(...this.map(x => (f ? f(x) : x))); });
def(A, 'Distinct', function () { return L([...new Set(this)]); });
def(A, 'Take', function (n) { return L(this.slice(0, n)); }); def(A, 'Skip', function (n) { return L(this.slice(n)); });
def(A, 'TakeWhile', function (p) { const r = []; for (const x of this) { if (!p(x)) break; r.push(x); } return L(r); });
def(A, 'SkipWhile', function (p) { let i = 0; while (i < this.length && p(this[i])) i++; return L(this.slice(i)); });
def(A, 'Reverse', function () { if (this.$isList) { this.reverse(); return; } return L([...this].reverse()); });
def(A, 'ToList', function () { return L(this); }); def(A, 'ToArray', function () { return [...this]; });
def(A, 'ToDictionary', function (k, v) { const d = new Dictionary(); for (const x of this) d.Add(k(x), v ? v(x) : x); return d; });
def(A, 'ToHashSet', function () { return new HashSet(this); });
def(A, 'Aggregate', function (a, b) { if (b) return this.reduce((acc, x) => b(acc, x), a); return this.reduce((acc, x) => a(acc, x)); });
def(A, 'GroupBy', function (k) { const m = new Map(); for (const x of this) { const key = k(x); if (!m.has(key)) m.set(key, []); m.get(key).push(x); } return L([...m].map(([key, items]) => { const g = L(items); g.Key = key; return g; })); });
def(A, 'Concat', function (o) { return L([...this, ...o]); }); def(A, 'Union', function (o) { return L([...new Set([...this, ...o])]); });
def(A, 'Intersect', function (o) { const s = new Set([...o]); return L(this.filter(x => s.has(x))); }); def(A, 'Except', function (o) { const s = new Set([...o]); return L(this.filter(x => !s.has(x))); });
def(A, 'ElementAt', function (i) { if (i < 0 || i >= this.length) throw new ArgumentOutOfRangeException(); return this[i]; }); def(A, 'ElementAtOrDefault', function (i) { return this[i] ?? null; });
def(A, 'Cast', function () { return L(this); }); def(A, 'OfType', function (T) { return L(this.filter(x => $is(x, T))); });
def(A, 'IndexOf', function (x) { return this.findIndex(y => y === x || $eq(y, x)); });
def(A, 'Clone', function () { return [...this]; });
def(A, 'GetLength', function (d) { return d === 0 ? this.length : (this[0] ? this[0].length : 0); });
def(A, 'SequenceEqual', function (o) { const b = [...o]; return this.length === b.length && this.every((x, i) => $eq(x, b[i]) || x === b[i]); });
export function $count(o, p) { if (o == null) throw new NullReferenceException(); if (typeof o === 'string') return o.length; if (o instanceof Dictionary) return p ? [...o].filter(p).length : o.Count; const a = Array.isArray(o) ? o : [...o]; return p ? a.filter(p).length : a.length; }
for (const C of [HashSet, Queue, Stack, Dictionary]) for (const k of ['Where', 'Select', 'OrderBy', 'OrderByDescending', 'First', 'FirstOrDefault', 'Last', 'LastOrDefault', 'Any', 'All', 'Sum', 'Average', 'Max', 'Min', 'ToList', 'ToArray', 'Distinct', 'Take', 'Skip', 'Aggregate', 'GroupBy', 'ToDictionary', 'ElementAt', 'Concat', 'SelectMany']) def(C.prototype, k, function (...a) { return A[k].apply([...this], a); });
def(HashSet.prototype, 'Contains', function (x) { return this.set.has(x); });

export class StringSplitOptions { static get None() { return { $removeEmpty: false }; } static get RemoveEmptyEntries() { return { $removeEmpty: true }; } }
export class Tuple { static Create(...a) { return a; } }
export class Guid { static NewGuid() { return { ToString: () => crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) }; } }
export class DateTime {
  constructor(t) { this.d = t instanceof Date ? t : new Date(t ?? Date.now()); }
  static get Now() { return new DateTime(); } static get UtcNow() { return new DateTime(); } static get Today() { const d = new Date(); d.setHours(0, 0, 0, 0); return new DateTime(d); }
  get Year() { return this.d.getFullYear(); } get Month() { return this.d.getMonth() + 1; } get Day() { return this.d.getDate(); }
  get Hour() { return this.d.getHours(); } get Minute() { return this.d.getMinutes(); } get Second() { return this.d.getSeconds(); } get Millisecond() { return this.d.getMilliseconds(); }
  get DayOfWeek() { return this.d.getDay(); } get Ticks() { return this.d.getTime() * 10000; }
  AddSeconds(s) { return new DateTime(this.d.getTime() + s * 1000); } AddMinutes(m) { return this.AddSeconds(m * 60); } AddHours(h) { return this.AddSeconds(h * 3600); } AddDays(d) { return this.AddSeconds(d * 86400); }
  static op_Subtraction(a, b) { return new TimeSpan((a.d - b.d) / 1000); }
  ToString(f) { return f ? f.replace('yyyy', this.Year).replace('MM', String(this.Month).padStart(2, '0')).replace('dd', String(this.Day).padStart(2, '0')).replace('HH', String(this.Hour).padStart(2, '0')).replace('mm', String(this.Minute).padStart(2, '0')).replace('ss', String(this.Second).padStart(2, '0')) : this.d.toLocaleString(); }
}
export class TimeSpan {
  constructor(sec = 0) { this.s = sec; }
  static FromSeconds(s) { return new TimeSpan(s); } static FromMinutes(m) { return new TimeSpan(m * 60); }
  get TotalSeconds() { return this.s; } get TotalMinutes() { return this.s / 60; } get TotalHours() { return this.s / 3600; } get TotalDays() { return this.s / 86400; } get TotalMilliseconds() { return this.s * 1000; }
  get Seconds() { return Math.floor(this.s) % 60; } get Minutes() { return Math.floor(this.s / 60) % 60; } get Hours() { return Math.floor(this.s / 3600) % 24; } get Days() { return Math.floor(this.s / 86400); }
  ToString() { const p = (n) => String(n).padStart(2, '0'); return `${p(this.Hours)}:${p(this.Minutes)}:${p(this.Seconds)}`; }
}
export const Environment = { get NewLine() { return '\n'; }, get TickCount() { return Math.floor(performance.now()); } };
export const Stopwatch = class { constructor() { this.t0 = 0; this.acc = 0; this.running = false; } static StartNew() { const s = new Stopwatch(); s.Start(); return s; } Start() { if (!this.running) { this.t0 = performance.now(); this.running = true; } } Stop() { if (this.running) { this.acc += performance.now() - this.t0; this.running = false; } } Reset() { this.acc = 0; this.running = false; } Restart() { this.Reset(); this.Start(); } get ElapsedMilliseconds() { return Math.floor(this.acc + (this.running ? performance.now() - this.t0 : 0)); } get Elapsed() { return new TimeSpan(this.ElapsedMilliseconds / 1000); } };
