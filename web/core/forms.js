// Inspector-style forms. The core describes every field as JSON ("descriptors"), the Flutter app
// draws them with native widgets and sends edits back as actions on the field ids.
import { ComponentTypes, Transform, Behaviour, MonoBehaviour, Component, GameObject, DEFAULT_INPUT_AXES } from '../engine/core.js';
import { Vector3, Vector2, Vector4, Quaternion, Color, Rect } from '../engine/math.js';
import { List } from '../engine/bcl.js';
import { nicify } from '../engine/csharp.js';
import * as Assets from '../engine/assets.js';
import { pickList, prompt, toast, debounce, host } from './host.js';
import { nocodeValue, rulesEditor } from './nocodeedit.js';

const ASSET_REF = { AnimationClip: 'AnimationClip', Material: 'Material', AudioClip: 'AudioClip', Texture2D: 'Texture2D', Texture: 'Texture2D', Sprite: 'Texture2D', Mesh: 'Model', Font: 'Font', TextAsset: 'TextAsset', AnimatorController: 'AnimatorController', RuntimeAnimatorController: 'AnimatorController', PhysicMaterial: 'PhysicMaterial', PhysicsMaterial: 'PhysicMaterial' };
const PRIMS = new Set(['float', 'double', 'int', 'long', 'short', 'byte', 'uint', 'bool', 'string', 'char']);
const typeLabel = (T) => T.$typeName ? nicify(T.$typeName).replace('2 D', '2D').replace('Text Mesh Pro U G U I', 'TextMeshPro - Text (UI)').replace('T M P_ Input Field', 'TextMeshPro - Input Field') : T.name + ' (Script)';
export function compTitle(c) { const T = c.constructor; if (T.$typeName === 'MissingScript') return (c.data && c.data.script ? nicify(c.data.script) : 'Missing') + ' (Script)'; if (T.$builtin) return T.$displayName; if (c instanceof MonoBehaviour) return nicify(T.name) + ' (Script)'; return typeLabel(T); }
export function compIcon(c) {
  const n = c.constructor.$typeName || '';
  if (c.constructor.$builtin) return 'nocode';
  if (c instanceof MonoBehaviour || n === 'MissingScript') return 'script'; if (n === 'Transform') return 'transform'; if (n === 'RectTransform') return 'rect'; if (n === 'Camera') return 'camera'; if (n === 'Light') return 'light';
  if (/Audio/.test(n)) return 'audio'; if (/Rigidbody|Character/.test(n)) return 'rigidbody'; if (/Collider/.test(n)) return 'collider'; if (/MeshRenderer|SkinnedMesh/.test(n)) return 'meshrenderer'; if (n === 'MeshFilter') return 'meshfilter'; if (n === 'SpriteRenderer') return 'sprite';
  if (n === 'ParticleSystem') return 'particles'; if (/Anim/.test(n)) return 'anim'; if (/Line|Trail/.test(n)) return 'line'; if (/NavMesh/.test(n)) return 'nav';
  if (/Canvas|Text|Image|Button|Slider|Toggle|Input|Joystick|EventSystem|Module|Group/.test(n)) return 'ui'; return 'component';
}
export function fileIcon(f) { return { Folder: 'folder', MonoScript: 'script', Scene: 'scene', Prefab: 'prefab', Material: 'material', Texture2D: 'texture', Model: 'model', AudioClip: 'audio', TextAsset: 'text', Font: 'font', AnimatorController: 'animator', AnimationClip: 'anim', PhysicMaterial: 'physicmat' }[f.type] || 'file'; }
function refIcon(v, type) { if (type === 'GameObject') return v && v.$template ? 'prefab' : 'cube'; if (type === 'Transform') return 'transform'; if (type === 'Material') return 'material'; if (type === 'AudioClip') return 'audio'; if (/Texture|Sprite/.test(type)) return 'texture'; if (type === 'Mesh') return 'model'; if (type === 'Font') return 'font'; if (type === 'AnimationClip') return 'anim'; if (/Animator/.test(type)) return 'animator'; return 'cube'; }
function describeRef(v) { if (v instanceof GameObject) return v.name; if (v instanceof Component) return `${v.gameObject.name} (${nicify(v.constructor.$typeName || v.constructor.name)})`; if (v && v.name) return v.name; return String(v); }
export function fmt(v) { if (typeof v !== 'number' || !isFinite(v)) return v ?? 0; const r = Math.round(v * 100000) / 100000; return Math.abs(r) < 1e-9 ? 0 : r; }
export function evalNum(s) { if (typeof s === 'number') return isFinite(s) ? s : null; s = String(s).trim(); if (/^[-+*/().\d\se]+$/.test(s)) { try { const v = Function('"use strict";return (' + s + ')')(); return typeof v === 'number' && isFinite(v) ? v : null; } catch { return null; } } const v = parseFloat(s); return isFinite(v) ? v : null; }
function defaultOf(t) { if (/^(float|double|int|long|short|byte|uint)$/.test(t)) return 0; if (t === 'bool') return false; if (t === 'string') return ''; if (t === 'Vector3') return new Vector3(); if (t === 'Vector2') return new Vector2(); if (t === 'Color') return Color.white; return null; }
const rgba = (c) => { c = c || Color.white; return [c.r, c.g, c.b, c.a ?? 1].map(x => Math.round(x * 10000) / 10000); };

/* ================================================================== Form */
// opts.undo: record undo steps (scene objects); opts.changed(): called after every edit
export class Form {
  constructor(core, name, build, opts = {}) { this.core = core; this.name = name; this.build = build; this.opts = opts; this.h = new Map(); this.stack = []; this.open = new Map(); this.last = ''; this.picks = new Map(); }
  id(key) { return [...this.stack, key].join('/'); }
  scope(key, fn) { this.stack.push(String(key)); try { return fn(); } finally { this.stack.pop(); } }
  render() { this.h = new Map(); this.stack = []; let items; try { items = this.build(this) || []; } catch (e) { console.error(e); items = [{ k: 'note', warn: true, l: 'Inspector error: ' + e.message }]; } return items; }
  push(force) { const items = this.render(); const json = JSON.stringify(items); if (!force && json === this.last) return; this.last = json; this.core.post({ t: 'form', name: this.name, items }); }
  reg(key, handler) { const id = this.id(key); this.h.set(id, handler); return id; }
  async action(id, op, value) {
    const hd = this.h.get(id); if (!hd || typeof hd[op] !== 'function') return null;
    const run = () => hd[op](value);
    const r = this.opts.wrap && op !== 'pick' && op !== 'toggle' ? await this.opts.wrap(run, op) : await run();
    if (op !== 'pick') { this.changed(); this.push(); }
    return r === undefined ? null : r;
  }
  undo(label) { if (this.opts.undo) this.core.recordUndo(label); }
  changed() { if (this.opts.changed) this.opts.changed(); }
  isOpen(key, def = true) { return this.open.has(key) ? this.open.get(key) : def; }

  /* ------------------------------------------------------------ field builders */
  // a value of any serializable type; returns a descriptor (or null)
  value(label, type, get, set, o = {}) {
    const key = o.key || label;
    const commit = (v, noUndo) => { if (!noUndo) this.undo(label); set(v); };
    if (!type) return { k: 'note', l: label + ': ?' };
    const nc = nocodeValue(this, this.core, label, type, get, set, o); if (nc) return nc;
    const elemT = type.endsWith('[]') ? type.slice(0, -2) : (/^List<(.*)>$/.exec(type) || [])[1];
    if (elemT) return this.list(label, type, elemT, get, set, o);
    if (o.enumValues && type !== 'enum' && !PRIMS.has(type)) type = 'enum';
    switch (type) {
      case 'float': case 'double': case 'int': case 'long': case 'short': case 'byte': case 'uint': {
        const isInt = !/float|double/.test(type);
        const clamp = (v) => { if (isInt) v = Math.round(v); if (o.min !== undefined) v = Math.max(o.min, v); if (o.range) v = Math.min(o.range[1], Math.max(o.range[0], v)); return v; };
        const id = this.reg(key, {
          set: (v) => { const n = evalNum(v); if (n === null) return; commit(clamp(n)); },
          scrubStart: () => this.undo(label), scrub: (v) => { const n = evalNum(v); if (n !== null) set(clamp(n)); }, scrubEnd: () => {},
        });
        const d = { k: 'num', id, l: label, v: fmt(+get() || 0), int: isInt };
        if (o.range) d.range = o.range; if (o.min !== undefined) d.min = o.min; if (o.tip) d.tip = o.tip;
        return d;
      }
      case 'bool': return { k: 'bool', id: this.reg(key, { set: (v) => commit(!!v) }), l: label, v: !!get(), tip: o.tip };
      case 'string': case 'char': return { k: 'str', id: this.reg(key, { set: (v) => commit(String(v ?? '')) }), l: label, v: String(get() ?? ''), tip: o.tip };
      case 'text': return { k: 'str', multi: true, id: this.reg(key, { set: (v) => commit(String(v ?? ''), true) }), l: label, v: String(get() ?? '') };
      case 'enum': {
        let vals = o.enumValues || []; let labels = o.labels || vals.map(v => nicify(String(v)));
        const rtEnum = o.type && this.core.engine.scriptClasses[o.type];
        if (rtEnum && typeof rtEnum === 'object' && rtEnum.$enumName) { const ents = Object.entries(rtEnum).filter(([k2]) => !k2.startsWith('$')); vals = ents.map(e => e[1]); labels = ents.map(e => nicify(e[0])); }
        const cur = get(); const isNumeric = typeof cur === 'number' && typeof vals[0] !== 'number';
        const idx = isNumeric ? cur : vals.indexOf(cur);
        const id = this.reg(key, { set: (i) => { i = +i; if (i < 0 || i >= vals.length) return; commit(isNumeric ? i : vals[i]); } });
        return { k: 'enum', id, l: label, v: idx, o: labels.map(String) };
      }
      case 'Vector3': case 'Vector3Int': return this.vec(label, 3, get, (v) => set(v), type.endsWith('Int'), null, key);
      case 'Vector2': case 'Vector2Int': return this.vec(label, 2, get, (v) => set(v), type.endsWith('Int'), null, key);
      case 'Vector4': case 'Quaternion': return this.vec(label, 4, get, (v) => set(type === 'Quaternion' ? new Quaternion(v.x, v.y, v.z, v.w) : new Vector4(v.x, v.y, v.z, v.w)), false, null, key);
      case 'Rect': {
        const g = () => { const r = get() || new Rect(); return { x: r.x, y: r.y, z: r.width, w: r.height }; };
        return this.vec(label, 4, g, (v) => set(new Rect(v.x, v.y, v.z, v.w)), false, ['X', 'Y', 'W', 'H'], key);
      }
      case 'Color': case 'Color32': return this.color(label, get, (c) => set(c), key);
      case 'UnityEvent': return this.event(label, get, key);
      case 'LayerMask': return this.mask(label, get, (v) => commit(v), key);
      case 'AnimationCurve': case 'Gradient': return { k: 'note', l: `${label}: edit this in a script (curves are not editable on mobile yet)` };
    }
    const meta = this.core.engine.scriptClasses[type] && this.core.engine.scriptClasses[type].$meta;
    if (meta && meta.serializable && !meta.mono) return this.group(label, type, get, set, meta, key);
    return this.object(label, type, get, (v) => commit(v), key);
  }
  vec(label, n, get, set, isInt, names, key = label) {
    const keys = ['x', 'y', 'z', 'w'].slice(0, n);
    const read = () => { const v = get() || {}; return keys.map(k => fmt(+v[k] || 0)); };
    const make = (a) => { a = a.map(x => isInt ? Math.round(x) : x); return n === 2 ? new Vector2(a[0], a[1]) : n === 3 ? new Vector3(a[0], a[1], a[2]) : { x: a[0], y: a[1], z: a[2], w: a[3] }; };
    const parse = (arr) => { const cur = read(); return keys.map((_, i) => { const v = evalNum(arr[i]); return v === null ? cur[i] : v; }); };
    const id = this.reg(key, {
      set: (arr) => { this.undo(label); set(make(parse(arr))); },
      scrubStart: () => this.undo(label), scrub: (arr) => set(make(parse(arr))), scrubEnd: () => {},
    });
    return { k: 'vec', id, l: label, v: read(), names: names || ['X', 'Y', 'Z', 'W'].slice(0, n), int: !!isInt };
  }
  color(label, get, set, key = label) {
    const mk = (a) => new Color(+a[0], +a[1], +a[2], a[3] === undefined ? 1 : +a[3]);
    const id = this.reg(key, { set: (a) => { this.undo(label); set(mk(a)); }, scrubStart: () => this.undo(label), scrub: (a) => set(mk(a)), scrubEnd: () => {} });
    return { k: 'color', id, l: label, v: rgba(get()) };
  }
  mask(label, get, set, key = label) {
    const layers = this.core.engine.settings.layers; const v = get() ?? -1;
    const text = v === -1 ? 'Everything' : v === 0 ? 'Nothing' : layers.filter((l, i) => l && (v & (1 << i))).join(', ') || 'Mixed...';
    const opts = [{ l: 'Nothing', on: v === 0 }, { l: 'Everything', on: v === -1 }];
    const idx = []; layers.forEach((l, i) => { if (l) { opts.push({ l, on: v !== 0 && !!(v & (1 << i)) }); idx.push(i); } });
    const id = this.reg(key, { set: (i) => { i = +i; const cur = get() ?? -1; if (i === 0) set(0); else if (i === 1) set(-1); else { const b = 1 << idx[i - 2]; set(cur === -1 ? (-1 ^ b) : (cur ^ b)); } } });
    return { k: 'mask', id, l: label, v: text, o: opts };
  }
  object(label, type, get, set, key = label) {
    const core = this.core; const v = get();
    const id = this.reg(key, {
      pick: async () => { const items = await this.objectCandidates(type); this.picks.set(id, items); return items.map(i => ({ label: i.label, sub: i.sub || '', icon: i.icon || '' })); },
      pickSet: async (i) => { const items = this.picks.get(id); const it = items && items[+i]; if (!it) return; set(await this.resolvePick(type, it)); },
      clear: () => set(null),
      drop: async (p) => { const v = await this.resolveDrop(type, p || {}); if (v === undefined || v === null) { toast(`Type mismatch: that can't be used as ${nicify(type)}`, 'err'); return; } set(v); },
      click: () => { const cur = get(); if (cur instanceof GameObject || cur instanceof Component) { const g = cur instanceof GameObject ? cur : cur.gameObject; if (g.$template && g.$prefabGuid) core.selectAssetByGuid(g.$prefabGuid); else core.select(g); } else if (cur && cur.$guid) core.selectAssetByGuid(cur.$guid); },
    });
    return { k: 'obj', id, l: label, v: v ? describeRef(v) : `None (${nicify(type)})`, none: !v, icon: v ? refIcon(v, type) : '', type: nicify(type) };
  }
  async objectCandidates(type) {
    const core = this.core; const eng = core.engine; const assetType = ASSET_REF[type];
    const items = [{ label: 'None', value: null, icon: 'none' }];
    if (assetType) {
      if (type === 'Material') items.push({ label: 'Default-Material', value: Assets.defaultMaterial(), icon: 'material', sub: 'Built-in' });
      if (type === 'Mesh') for (const p of Assets.PRIMITIVES) items.push({ label: p, value: Assets.builtinMesh(p), icon: 'model', sub: 'Built-in' });
      if (type === 'Sprite') for (const p of ['Square', 'Circle', 'Triangle']) items.push({ label: p, value: Assets.builtinSprite(p), icon: 'texture', sub: 'Built-in' });
      for (const f of core.project.ofType(assetType)) items.push({ label: f.path.split('/').pop(), sub: f.path.replace(/\/[^/]+$/, ''), icon: refIcon(null, type), guid: f.guid });
    } else {
      const T = eng.typeByName(type) || eng.scriptClasses[type];
      const isGO = type === 'GameObject', isTr = type === 'Transform';
      for (const g of eng.allObjects()) {
        if (isGO) items.push({ label: g.name, value: g, icon: 'cube', sub: 'Scene' });
        else if (isTr) items.push({ label: g.name, value: g.transform, icon: 'transform', sub: 'Scene' });
        else if (T) { const c = g.GetComponent(T); if (c) items.push({ label: g.name, value: c, icon: 'cube', sub: 'Scene' }); }
        else if (type && type.startsWith('I')) { for (const c of g.components) if (c.constructor.$interfaces && c.constructor.$interfaces.includes(type)) { items.push({ label: g.name, value: c, icon: 'script', sub: 'Scene' }); break; } }
      }
      if (isGO || T || isTr) for (const f of core.project.ofType('Prefab')) items.push({ label: f.path.split('/').pop().replace(/\.prefab$/, ''), sub: 'Assets (Prefab)', icon: 'prefab', guid: f.guid, prefab: true });
      if (isGO) for (const f of core.project.ofType('Model')) items.push({ label: f.path.split('/').pop(), sub: 'Assets (Model)', icon: 'model', guid: f.guid, model: true });
    }
    return items;
  }
  // drag & drop from the Hierarchy or the Project window onto an object field
  async resolveDrop(type, p) {
    const core = this.core; const eng = core.engine;
    if (p.kind === 'go') {
      const go = eng.resolveRef(p.sid); if (!go) return undefined;
      if (type === 'GameObject') return go; if (type === 'Transform') return go.transform;
      const T = eng.typeByName(type) || eng.scriptClasses[type];
      if (T) return go.GetComponent(T) || undefined;
      if (type && type.startsWith('I')) { for (const c of go.components) if (c.constructor.$interfaces && c.constructor.$interfaces.includes(type)) return c; }
      return undefined;
    }
    const f = p.path ? core.project.files.get(p.path) : (p.guid ? core.project.byGuid(p.guid) : null); if (!f) return undefined;
    const assetType = ASSET_REF[type];
    if (assetType) { if (f.type !== assetType) return undefined; return this.resolvePick(type, { guid: f.guid }); }
    if (f.type === 'Prefab' && (type === 'GameObject' || type === 'Transform' || eng.typeByName(type) || eng.scriptClasses[type])) return (await this.resolvePick(type, { guid: f.guid, prefab: true })) || undefined;
    if (f.type === 'Model' && type === 'GameObject') return this.resolvePick(type, { guid: f.guid, model: true });
    return undefined;
  }
  async resolvePick(type, it) {
    const eng = this.core.engine;
    if (!it.guid) return it.value ?? null;
    const obj = await eng.assets.load(it.guid);
    if (it.prefab) { await eng.assets.preloadDeep(obj.$prefabData); const tpl = eng.prefabTemplate(it.guid); if (type === 'GameObject') return tpl; if (type === 'Transform') return tpl.transform; return tpl.GetComponent(eng.typeByName(type) || eng.scriptClasses[type]); }
    if (it.model) return eng.modelTemplate(it.guid);
    if (type === 'Sprite' && obj) return obj.sprite;
    if (type === 'Mesh' && obj) return obj.mesh;
    return obj;
  }
  list(label, type, elemT, get, set, o, key = label) {
    const isList = type.startsWith('List<');
    const arr = () => { let a = get(); if (!a) { a = isList ? new List() : []; set(a); } return a; };
    const next = (a) => { const last = a[a.length - 1]; return last && last.$struct ? last.clone() : last !== undefined && last !== null && typeof last !== 'object' ? last : defaultOf(elemT); };
    const okey = this.id(key);
    const id = this.reg(key, {
      resize: (n) => { this.undo('Resize'); const a = arr(); n = Math.max(0, Math.min(1000, Math.round(+n || 0))); while (a.length < n) a.push(next(a)); a.length = n; },
      add: () => { this.undo('Add'); const a = arr(); a.push(next(a)); },
      remove: (i) => { this.undo('Remove'); const a = arr(); if (i === undefined || i === null) a.pop(); else a.splice(+i, 1); },
      toggle: () => this.open.set(okey, !this.isOpen(okey)),
    });
    const a = arr(); const open = this.isOpen(okey);
    const items = open ? this.scope(key, () => a.map((_, i) => this.value('Element ' + i, elemT, () => arr()[i], (v) => { arr()[i] = v; }, { enumValues: o.enumValues, type: o.type && elemT, key: String(i) }))) : [];
    return { k: 'list', id, l: label, size: a.length, open, items };
  }
  group(label, type, get, set, meta, key = label) {
    let v = get(); if (!v) { const C = this.core.engine.scriptClasses[type]; v = new C(); set(v); }
    const okey = this.id(key); const open = this.isOpen(okey);
    const id = this.reg(key, { toggle: () => this.open.set(okey, !this.isOpen(okey)) });
    const items = open ? this.scope(key, () => meta.fields.filter(f => !f.hidden).map(f => this.value(f.label, f.type, () => get()[f.name], (x) => { get()[f.name] = x; }, { ...f, key: f.name }))) : [];
    return { k: 'group', id, l: label, open, items };
  }
  event(label, get, key = label) {
    const core = this.core; const ev = get(); if (!ev) return { k: 'note', l: label + ': null' };
    const id = this.reg(key, {
      add: () => { this.undo('Add Listener'); ev.$persistent.push({ target: null, component: '', method: '', mode: 'void' }); },
      remove: (i) => { this.undo('Remove Listener'); if (i === undefined || i === null) ev.$persistent.pop(); else ev.$persistent.splice(+i, 1); },
    });
    const entries = this.scope(key, () => ev.$persistent.map((p, i) => this.scope(i, () => {
      const target = core.engine.resolveRef(p.target);
      const obj = this.object('Object', 'GameObject', () => core.engine.resolveRef(p.target), (g) => { this.undo('Listener'); p.target = g ? (g.gameObject || g).$sid : null; p.method = ''; p.component = ''; }, 'target');
      const opts = target ? methodOptions(target) : [];
      const cur = opts.findIndex(m => m.comp === p.component && m.method === p.method);
      const fn = { k: 'enum', id: this.reg('fn', { set: (j) => { j = +j; this.undo('Listener'); if (j <= 0) Object.assign(p, { component: '', method: '', mode: 'void', arg: undefined }); else { const m = opts[j - 1]; Object.assign(p, { component: m.comp, method: m.method, mode: m.mode, arg: m.mode === 'bool' ? true : m.mode === 'string' ? '' : m.mode === 'void' ? undefined : 0 }); } } }), l: 'Function', v: cur + 1, o: ['No Function', ...opts.map(m => `${m.comp}.${m.label}`)] };
      const arg = p.mode && p.mode !== 'void' ? this.value('Argument', p.mode === 'bool' ? 'bool' : p.mode === 'string' ? 'string' : p.mode === 'int' ? 'int' : 'float', () => p.arg, (v) => { p.arg = v; }, { key: 'arg' }) : null;
      return { obj, fn, arg };
    })));
    return { k: 'event', id, l: label, entries };
  }
  header(l) { return { k: 'header', l }; }
  note(l, warn = false) { return { k: 'note', l, warn }; }
  buttons(list) { return { k: 'buttons', items: list.filter(Boolean).map((b, i) => ({ id: this.reg(b.key || ('btn:' + b.l + i), { click: b.click }), l: b.l, primary: !!b.primary, icon: b.icon || '' })) }; }
}

function methodOptions(go) {
  const out = [{ comp: 'GameObject', method: 'SetActive', mode: 'bool', label: 'SetActive (bool)' }];
  for (const c of go.components) {
    const T = c.constructor; const tn = T.$typeName || T.name;
    if (c instanceof MonoBehaviour && T.$meta) for (const m of T.$meta.publicMethods || []) out.push({ comp: T.name, method: m, mode: 'void', label: m + ' ()' });
    if (tn === 'AudioSource') out.push({ comp: tn, method: 'Play', mode: 'void', label: 'Play ()' }, { comp: tn, method: 'Stop', mode: 'void', label: 'Stop ()' });
    if (tn === 'Animator') out.push({ comp: tn, method: 'SetTrigger', mode: 'string', label: 'SetTrigger (string)' }, { comp: tn, method: 'Play', mode: 'string', label: 'Play (string)' });
    if (tn === 'Text' || tn === 'TextMeshProUGUI') out.push({ comp: tn, method: 'set_text', mode: 'string', label: 'text (string)' });
    if (tn === 'ParticleSystem') out.push({ comp: tn, method: 'Play', mode: 'void', label: 'Play ()' });
    if (c instanceof Behaviour) out.push({ comp: tn, method: 'set_enabled', mode: 'bool', label: 'enabled (bool)' });
  }
  return out;
}

/* ================================================================== Inspector */
export function inspectorForm(core) {
  const form = new Form(core, 'inspector', (f) => buildInspector(core, f), { undo: true, wrap: (run, op) => core.inspectorEdit(run, op), changed: () => { core.markDirty(); core.sceneView && core.sceneView.rebuildSelection(); core.pushHierSoon(); } });
  return form;
}
function buildInspector(core, f) {
  const t = core.selected;
  if (core.selectedAsset) return assetInspector(core, f, core.selectedAsset);
  if (!t || t.$destroyed) return [];
  return goInspector(core, f, t);
}
function goInspector(core, f, go) {
  const eng = core.engine; const S = eng.settings; const items = [];
  const layers = S.layers.map((l, i) => l ? { i, l: `${i}: ${l}` } : null).filter(Boolean);
  items.push({
    k: 'gohead', id: f.reg('go', {
      name: (v) => { f.undo('Rename'); go.name = String(v); },
      active: (v) => { f.undo('Active'); go.SetActive(!!v); },
      static: (v) => { f.undo('Static'); go.isStatic = !!v; },
      tag: async (i) => { i = +i; if (i >= 0 && i < S.tags.length) { f.undo('Tag'); go.tag = S.tags[i]; return; } const n = await prompt('Add Tag', '', 'New tag name'); if (n && !S.tags.includes(n)) { S.tags.push(n); core.project.settings.tags = S.tags; await core.project.saveSettings(); go.tag = n; } },
      layer: (i) => { f.undo('Layer'); go.layer = +i; },
      prefab: async (op) => { if (op === 'open') core.openPrefab(go.$prefabGuid); else if (op === 'select') core.selectAssetByGuid(go.$prefabGuid); else if (op === 'apply') await core.applyPrefab(go); else if (op === 'revert') await core.revertPrefab(go); else if (op === 'unpack') { f.undo('Unpack'); go.$prefabGuid = null; } },
    }),
    name: go.name, active: go.activeSelf, static: !!go.isStatic, tag: Math.max(0, S.tags.indexOf(go.tag)), tags: S.tags, layer: go.layer, layers, prefab: !!go.$prefabGuid, icon: go.$prefabGuid ? 'prefab' : 'cube',
  });
  const hideTransform = !!go.GetComponent(ComponentTypes.get('RectTransform'));
  const others = (core.selection || []).filter(g => g && g !== go && !g.$destroyed);
  if (others.length) items.push(f.note(`${others.length + 1} GameObjects selected. Showing "${go.name}" (the active object); edits apply to every selected object.`));
  go.components.forEach((c, ci) => {
    if (c instanceof Transform && hideTransform) return;
    if (others.length && !(c instanceof Transform) && !others.every(o => o.components.some(x => compKey(x) === compKey(c)))) return;
    items.push(f.scope('c' + ci + ':' + (c.constructor.$typeName || c.constructor.name), () => componentBlock(core, f, go, c, ci)));
  });
  const mr = go.components.find(c => c._mats);
  if (mr) mr._mats.forEach((m, i) => { if (m && m.$guid) items.push(f.scope('mat' + i, () => materialBlock(core, f, m, false))); });
  items.push({ k: 'addcomp', id: f.reg('addcomp', {}) });
  return items;
}
export function compKey(c) { return c instanceof MonoBehaviour ? 'script:' + c.constructor.name : (c.constructor.$typeName || c.constructor.name); }
function componentBlock(core, f, go, c, ci) {
  const T = c.constructor; const okey = f.id('open');
  const enabledProp = c instanceof Behaviour || ('enabled' in c && !(c instanceof Transform) && T.$typeName !== 'MeshFilter' && T.$typeName !== 'Rigidbody');
  const menu = [];
  const mi = (l, fn, disabled) => menu.push({ l, disabled: !!disabled, fn });
  if (c instanceof MonoBehaviour) mi('Edit Script', () => core.openScriptByClass(T.name));
  if (!(c instanceof Transform)) {
    mi('Reset', () => { f.undo('Reset'); const fresh = new T(); for (const s of T.schema || []) if (s.n) try { c[s.n] = fresh[s.n]; } catch {} if (T.$meta) for (const s of T.$meta.fields) c[s.name] = fresh[s.name]; });
    mi('Remove Component', () => { f.undo('Remove Component'); core.engine.destroyNow(c); core.sceneView.rebuildIcons(); });
    mi('Move Up', () => { f.undo('Move Up'); go.components.splice(ci, 1); go.components.splice(ci - 1, 0, c); }, ci <= 1);
    mi('Move Down', () => { f.undo('Move Down'); go.components.splice(ci, 1); go.components.splice(ci + 1, 0, c); }, ci >= go.components.length - 1);
    mi('Copy Component', () => { core.clipboardComp = core.engine.serializeComponent(c, { mode: 'save' }); toast('Component copied'); });
  } else {
    mi('Reset', () => { f.undo('Reset'); c.localPosition = Vector3.zero; c.localRotation = Quaternion.identity; c.localScale = Vector3.one; });
    mi('Copy Component', () => { core.clipboardComp = core.engine.serializeComponent(c, { mode: 'save' }); toast('Component copied'); });
  }
  if (core.clipboardComp) mi('Paste Component Values', () => { f.undo('Paste'); core.engine.applyComponentData(c, core.clipboardComp, core.engine.newDctx({})); }, core.clipboardComp.type !== (c instanceof MonoBehaviour ? 'Script' : T.$typeName));
  const id = f.reg('comp', {
    toggle: () => f.open.set(okey, !f.isOpen(okey)),
    enable: (v) => { f.undo('Enable'); c.enabled = !!v; },
    menu: (i) => { const m = menu[+i]; if (m && !m.disabled) return m.fn(); },
  });
  const open = f.isOpen(okey);
  let body = [];
  if (open) { try { body = componentBody(core, f, go, c); } catch (e) { console.error(e); body = [f.note('Inspector error: ' + e.message, true)]; } }
  let script = null;
  if (c instanceof MonoBehaviour) { const file = core.project.ofType('MonoScript').find(x => x.path.endsWith('/' + T.name + '.cs')); script = file ? file.path : null; }
  return { k: 'comp', id, l: compTitle(c), icon: compIcon(c), en: enabledProp ? !!c.enabled : null, open, menu: menu.map(m => ({ l: m.l, disabled: m.disabled })), items: body, script };
}
function animTint(core, go, item, type, base) {
  const st = core.anim && core.anim.animState(go, type, base);
  if (st) item.anim = st;
  return item;
}
function componentBody(core, f, go, c) {
  const T = c.constructor; const tn = T.$typeName; const out = [];
  if (c instanceof Transform) return [
    animTint(core, go, f.vec('Position', 3, () => c.localPosition, v => { c.localPosition = v; }), 'Transform', 'localPosition'),
    animTint(core, go, f.vec('Rotation', 3, () => c.localEulerAngles, v => { c.localEulerAngles = v; }), 'Transform', 'localEulerAngles'),
    animTint(core, go, f.vec('Scale', 3, () => c.localScale, v => { c.localScale = v; }), 'Transform', 'localScale')];
  if (tn === 'MissingScript') return [f.note(`The associated script can not be loaded. Please fix any compile errors and assign a valid script. (${c.data && c.data.script})`, true)];
  if (tn === 'RectTransform') return rectTransformBody(core, f, go, c);
  if (T.$builtin) {
    out.push({ k: 'note', l: T.$desc });
    for (const s of T.$meta.fields) { if (s.type === 'NoCodeRules') { out.push(...rulesEditor(f, core, c)); continue; } if (s.hidden) continue; out.push(f.value(s.label, s.type, () => c[s.name], (v) => { c[s.name] = v; }, { ...s, key: s.name })); }
    return out;
  }
  if (c instanceof MonoBehaviour) {
    const file = core.project.ofType('MonoScript').find(x => x.path.endsWith('/' + T.name + '.cs'));
    out.push({ k: 'obj', id: f.reg('script', { click: () => file && core.openScript(file.path) }), l: 'Script', v: T.name, icon: 'script', none: false, type: 'MonoScript', locked: true });
    for (const s of (T.$meta ? T.$meta.fields : [])) { if (s.hidden) continue; if (s.header) out.push(f.header(s.header)); out.push(f.value(s.label, s.type, () => c[s.name], (v) => { c[s.name] = v; }, { ...s, key: s.name })); }
    return out;
  }
  for (const s of T.schema || []) {
    if (s.show && !s.show(c)) continue;
    if (s.header) out.push(f.header(s.header));
    if (s.t === 'constraints') { out.push(...constraintsFields(f, c)); continue; }
    if (s.t === 'clip') { out.push(clipField(f, c, s)); continue; }
    out.push(f.value(s.label || nicify(s.n), s.t, () => c[s.n], (v) => { c[s.n] = v; }, { ...s, key: s.n, enumValues: s.t === 'enum' ? s.o : null, labels: s.labels, range: s.range }));
  }
  if (tn === 'Canvas') out.push(f.note('UI is drawn in the Game view. Screen Space - Overlay is used on phones.'));
  if (tn === 'Animator' || tn === 'Animation') {
    const ctrlFile = tn === 'Animator' && c.controller && c.controller.$guid ? core.project.byGuid(c.controller.$guid) : null;
    out.push(f.buttons([{ l: 'Animation Window', icon: 'anim', click: () => core.post({ t: 'cmd', cmd: 'animation' }) }, ctrlFile ? { l: 'Open Animator', icon: 'animator', click: () => core.post({ t: 'openAnimator', path: ctrlFile.path }) } : null]));
    const mdl = c.model && c.model(); if (mdl && mdl.clips.length) out.push(f.note(`Model clips: ${mdl.clips.map(x => x.name).join(', ')}`));
  }
  return out;
}
function constraintsFields(f, c) {
  const row = (l, bits) => ({ k: 'flags', id: f.reg('cons:' + l, { set: ([i, on]) => { f.undo('Constraints'); const b = bits[+i]; c.constraints = on ? c.constraints | b : c.constraints & ~b; } }), l, o: ['X', 'Y', 'Z'], v: bits.map(b => !!(c.constraints & b)) });
  return [f.header('Constraints'), row('Freeze Position', [2, 4, 8]), row('Freeze Rotation', [16, 32, 64])];
}
function clipField(f, c, s) {
  const mdl = c.model && c.model(); const names = mdl ? mdl.clips.map(x => x.name) : [];
  const opts = ['None', ...names]; if (c[s.n] && !names.includes(c[s.n])) opts.push(c[s.n]);
  return { k: 'enum', id: f.reg(s.n, { set: (i) => { f.undo(s.label); c[s.n] = +i === 0 ? '' : opts[+i]; } }), l: s.label, v: c[s.n] ? opts.indexOf(c[s.n]) : 0, o: opts };
}
const ANCHORS = (() => { const H = [0, 0.5, 1, 'stretch'], V = [1, 0.5, 0, 'stretch']; const out = []; for (const vy of V) for (const hx of H) out.push([hx, vy]); return out; })();
function rectTransformBody(core, f, go, c) {
  return [
    { k: 'anchors', id: f.reg('anchors', { set: (i) => {
      const [hx, vy] = ANCHORS[+i] || []; if (hx === undefined) return; f.undo('Anchor Presets');
      const ax = hx === 'stretch' ? [0, 1] : [hx, hx], ay = vy === 'stretch' ? [0, 1] : [vy, vy];
      c.anchorMin = new Vector2(ax[0], ay[0]); c.anchorMax = new Vector2(ax[1], ay[1]); c.pivot = new Vector2(hx === 'stretch' ? 0.5 : hx, vy === 'stretch' ? 0.5 : vy);
      if (hx === 'stretch' || vy === 'stretch') { const sd = c.sizeDelta; c.sizeDelta = new Vector2(hx === 'stretch' ? 0 : sd.x, vy === 'stretch' ? 0 : sd.y); }
      c.anchoredPosition = Vector2.zero;
    } }), min: [c.anchorMin.x, c.anchorMin.y], max: [c.anchorMax.x, c.anchorMax.y] },
    animTint(core, go, f.vec('Pos', 2, () => c.anchoredPosition, v => { c.anchoredPosition = v; }), 'RectTransform', 'anchoredPosition'),
    animTint(core, go, f.vec('Width / Height', 2, () => c.sizeDelta, v => { c.sizeDelta = v; }, false, ['W', 'H']), 'RectTransform', 'sizeDelta'),
    f.vec('Anchors Min', 2, () => c.anchorMin, v => { c.anchorMin = v; }),
    f.vec('Anchors Max', 2, () => c.anchorMax, v => { c.anchorMax = v; }),
    f.vec('Pivot', 2, () => c.pivot, v => { c.pivot = v; }),
    f.vec('Rotation', 3, () => go.transform.localEulerAngles, v => { go.transform.localEulerAngles = v; }),
    f.vec('Scale', 3, () => go.transform.localScale, v => { go.transform.localScale = v; })];
}

/* ------------------------------------------------------------------ assets */
function assetInspector(core, f, file) {
  const eng = core.engine; const proj = core.project;
  const name = file.path.split('/').pop();
  const items = [{ k: 'assethead', l: name, sub: file.type === 'MonoScript' ? 'C# Script' : file.type === 'Folder' ? 'Folder' : nicify(file.type), icon: fileIcon(file), path: file.path }];
  const cache = core.assetCache; // async-loaded info, filled in and re-pushed
  const loaded = (key, loader) => { if (cache.has(key)) return cache.get(key); cache.set(key, undefined); Promise.resolve(loader()).then(v => { cache.set(key, v); f.push(); }).catch(() => cache.set(key, null)); return undefined; };
  switch (file.type) {
    case 'Folder': items.push(f.note(file.path)); break;
    case 'Scene': items.push(f.buttons([{ l: 'Open Scene', primary: true, click: () => core.openScene(file.path) }, { l: 'Add to Build', click: () => core.addSceneToBuild(file.path) }])); break;
    case 'MonoScript': { items.push(f.buttons([{ l: 'Open', primary: true, click: () => core.openScript(file.path) }])); const t = loaded('text:' + file.path, () => proj.readText(file.path)); if (t !== undefined) items.push({ k: 'code', text: (t || '').slice(0, 30000) }); break; }
    case 'TextAsset': { const t = loaded('text:' + file.path, () => proj.readText(file.path)); if (t !== undefined) items.push({ k: 'code', text: (t || '').slice(0, 30000) }); break; }
    case 'Prefab': items.push(f.buttons([{ l: 'Open Prefab', primary: true, click: () => core.openPrefab(file.guid) }, { l: 'Add to Scene', click: () => core.instantiateAsset(file) }])); break;
    case 'Model': {
      items.push(f.buttons([{ l: 'Add to Scene', primary: true, click: () => core.instantiateAsset(file) }]));
      const im = file.meta.import ||= {};
      items.push(f.header('Model'), f.value('Scale Factor', 'float', () => im.scaleFactor ?? 1, async (v) => { im.scaleFactor = v; await proj.writeMeta(file.path); core.reimport(file); }));
      const m = loaded('model:' + file.guid, () => eng.assets.load(file.guid));
      if (m) items.push(f.note(`Animation clips: ${m.clips.map(c => c.name).join(', ') || 'none'}`));
      break;
    }
    case 'Texture2D': {
      const im = file.meta.import ||= {};
      const save = debounce(async () => { await proj.writeMeta(file.path); core.reimport(file); }, 200);
      items.push(f.header('Import Settings'),
        f.value('Texture Type', 'enum', () => im.textureType || 'Default', (v) => { im.textureType = v; save(); }, { enumValues: ['Default', 'Sprite'], labels: ['Default', 'Sprite (2D and UI)'] }),
        f.value('Pixels Per Unit', 'float', () => im.pixelsPerUnit ?? 100, (v) => { im.pixelsPerUnit = v; save(); }),
        f.vec('Pivot', 2, () => new Vector2(...(im.pivot || [0.5, 0.5])), (v) => { im.pivot = [v.x, v.y]; save(); }),
        f.value('Filter Mode', 'enum', () => im.filterMode || 'Bilinear', (v) => { im.filterMode = v; save(); }, { enumValues: ['Point', 'Bilinear'], labels: ['Point (no filter)', 'Bilinear'] }),
        f.value('Wrap Mode', 'enum', () => im.wrapMode || 'Repeat', (v) => { im.wrapMode = v; save(); }, { enumValues: ['Repeat', 'Clamp'] }),
        f.buttons([{ l: 'Create Sprite in Scene', click: () => core.createSpriteFromTexture(file) }, { l: 'Create Material', click: () => core.createMaterial(file.path.replace(/\/[^/]+$/, ''), file) }]),
        { k: 'image', url: proj.url(file.path) });
      break;
    }
    case 'AudioClip': {
      const clip = loaded('clip:' + file.guid, () => eng.assets.load(file.guid));
      items.push(f.buttons([{ l: 'Play', icon: 'play', primary: true, click: async () => { const c = await eng.assets.load(file.guid); const ac = eng.assets.audio(); if (!c || !ac) return; ac.resume(); if (core.previewSrc) try { core.previewSrc.stop(); } catch {} const s = core.previewSrc = ac.createBufferSource(); s.buffer = c.buffer; s.connect(ac.destination); s.start(); } }, { l: 'Stop', icon: 'stop', click: () => { if (core.previewSrc) try { core.previewSrc.stop(); } catch {} } }]));
      if (clip) items.push(f.note(`Length: ${clip.length.toFixed(2)} s, ${clip.channels} channel(s), ${clip.frequency} Hz`));
      break;
    }
    case 'Material': { const m = loaded('mat:' + file.guid, () => eng.assets.load(file.guid)); if (m) items.push(materialBlock(core, f, m, true)); break; }
    case 'PhysicMaterial': {
      const pm = loaded('pm:' + file.guid, () => eng.assets.load(file.guid));
      if (pm) { const save = debounce(() => proj.writeText(file.path, JSON.stringify({ dynamicFriction: pm.dynamicFriction, staticFriction: pm.staticFriction, bounciness: pm.bounciness }, null, 2)), 300); for (const k of ['dynamicFriction', 'staticFriction', 'bounciness']) items.push(f.value(nicify(k), 'float', () => pm[k], (v) => { pm[k] = v; save(); }, k === 'bounciness' ? { range: [0, 1] } : { min: 0 })); }
      break;
    }
    case 'AnimatorController': items.push(f.buttons([{ l: 'Open Animator', primary: true, click: () => core.post({ t: 'openAnimator', path: file.path }) }])); break;
    case 'AnimationClip': {
      const clip = loaded('anim:' + file.guid, () => eng.assets.load(file.guid));
      items.push(f.buttons([{ l: 'Open Animation Window', primary: true, icon: 'anim', click: () => core.post({ t: 'cmd', cmd: 'animation' }) }]));
      if (clip) {
        const save = debounce(() => proj.writeText(file.path, JSON.stringify(clip.data, (k, v) => (k === '_s' || k === '_rev' ? undefined : v), 1)), 250);
        items.push(f.header('Clip'), f.value('Loop Time', 'bool', () => clip.loop, (v) => { clip.data.loop = !!v; save(); }), f.value('Sample Rate', 'int', () => clip.frameRate, (v) => { clip.data.frameRate = Math.max(1, Math.min(240, v)); save(); }, { min: 1 }),
          f.note(`Length ${clip.length.toFixed(3)} s (${Math.round(clip.length * clip.frameRate)} frames), ${clip.curves.length} curve(s), ${clip.events.length} event(s)`));
        const props = [...new Set(clip.curves.map(c => `${c.path ? c.path + ' : ' : ''}${c.type}.${c.prop.split('.')[0]}`))];
        if (props.length) items.push({ k: 'code', text: props.join('\n') });
      }
      break;
    }
    case 'Font': items.push(f.note('Use this font in Text components (Font field).')); break;
    default: items.push(f.note(file.path));
  }
  return items;
}
function materialBlock(core, f, m, expanded) {
  const proj = core.project; const file = proj.byGuid(m.$guid); const d = m.data;
  const save = debounce(() => { if (file) proj.writeText(file.path, JSON.stringify(d, null, 2)); }, 300);
  const upd = () => { m.rebuild(); save(); core.requestRender(); };
  const okey = f.id('mat:' + m.$guid); const open = expanded || f.isOpen(okey, false);
  const id = f.reg('mat', { toggle: () => f.open.set(okey, !f.isOpen(okey, false)) });
  const tex = (label, k2) => f.object(label, 'Texture2D', () => (d[k2] ? core.engine.assets.getLoaded(d[k2]) : null), (t) => { d[k2] = t && t.$guid || null; if (t) m.texObjs[k2] = t; else delete m.texObjs[k2]; upd(); }, k2);
  const items = [];
  if (open) {
    items.push(f.value('Shader', 'enum', () => d.shader, (v) => { d.shader = v; upd(); }, { enumValues: Assets.SHADERS }));
    if (d.shader === 'Standard') items.push(f.value('Rendering Mode', 'enum', () => d.renderingMode, (v) => { d.renderingMode = v; upd(); }, { enumValues: ['Opaque', 'Cutout', 'Fade', 'Transparent'] }));
    items.push(f.header('Main Maps'), tex('Albedo', 'mainTex'), f.color('Color', () => Color.fromArray(d.color), (c) => { d.color = [c.r, c.g, c.b, c.a]; upd(); }));
    if (d.shader === 'Standard') items.push(
      f.value('Metallic', 'float', () => d.metallic, (v) => { d.metallic = v; upd(); }, { range: [0, 1] }),
      f.value('Smoothness', 'float', () => d.smoothness, (v) => { d.smoothness = v; upd(); }, { range: [0, 1] }),
      tex('Normal Map', 'normalMap'),
      f.value('Emission', 'bool', () => d.emission, (v) => { d.emission = v; upd(); }));
    if (d.shader === 'Standard' && d.emission) items.push(f.color('Emission Color', () => Color.fromArray(d.emissionColor), (c) => { d.emissionColor = [c.r, c.g, c.b, 1]; upd(); }));
    if (d.shader === 'Standard' && d.renderingMode === 'Cutout') items.push(f.value('Alpha Cutoff', 'float', () => d.alphaCutoff, (v) => { d.alphaCutoff = v; upd(); }, { range: [0, 1] }));
    items.push(
      f.vec('Tiling', 2, () => new Vector2(...d.tiling), (v) => { d.tiling = [v.x, v.y]; upd(); }),
      f.vec('Offset', 2, () => new Vector2(...d.offset), (v) => { d.offset = [v.x, v.y]; upd(); }),
      f.value('Double Sided', 'bool', () => d.doubleSided, (v) => { d.doubleSided = v; upd(); }));
    const texFile = d.mainTex && proj.byGuid(d.mainTex);
    items.push({ k: 'swatch', color: [d.color[0], d.color[1], d.color[2], d.color[3] ?? 1], url: texFile ? proj.url(texFile.path) : null });
  }
  return { k: 'comp', id, l: m.name + ' (Material)', icon: 'material', en: null, open, menu: [], items, material: true };
}

/* ================================================================== settings windows */
const SETTINGS_PAGES = ['Audio', 'Editor', 'Input Manager', 'Navigation', 'Physics', 'Player', 'Quality', 'Tags and Layers', 'Time', 'Variables'];
export function settingsForm(core) {
  const save = debounce(() => { core.project.saveSettings(); Object.assign(core.engine.settings, core.project.settings); core.savePrefs(); core.applyViewPrefs(); core.pushState(); }, 150);
  const form = new Form(core, 'settings', (f) => buildSettings(core, f), { undo: false, changed: save });
  form.page = 'Player';
  return form;
}
function buildSettings(core, f) {
  const S = core.project.settings; S.mobileControls ||= { enabled: false, joystick: true, look: false, buttons: [] };
  const items = [{ k: 'tabs', id: f.reg('tabs', { set: (i) => { f.page = SETTINGS_PAGES[+i] || 'Player'; } }), o: SETTINGS_PAGES, v: SETTINGS_PAGES.indexOf(f.page) }];
  const str = (l, k, obj = S, fix) => f.value(l, 'string', () => obj[k] ?? '', (v) => { obj[k] = fix ? fix(v) : v; }, { key: k });
  const num = (l, k, obj = S, o = {}) => f.value(l, o.int ? 'int' : 'float', () => obj[k] ?? 0, (v) => { obj[k] = v; }, { ...o, key: k });
  const bool = (l, k, obj = S) => f.value(l, 'bool', () => !!obj[k], (v) => { obj[k] = v; }, { key: k });
  const en = (l, k, vals, labels, obj = S) => f.value(l, 'enum', () => obj[k] ?? vals[0], (v) => { obj[k] = v; }, { enumValues: vals, labels, key: k });
  switch (f.page) {
    case 'Player': {
      const iconFile = S.icon && core.project.byGuid(S.icon);
      items.push(str('Company Name', 'companyName'), str('Product Name', 'productName'), str('Version', 'version'), num('Bundle Version Code', 'versionCode', S, { int: true, min: 1 }),
        f.header('Icon'),
        { k: 'icon', id: f.reg('icon', {
          pick: async () => { const items2 = [{ label: 'None (Gravity Game Maker icon)', icon: 'none', value: null }, ...core.project.ofType('Texture2D').map(x => ({ label: x.path.split('/').pop(), sub: x.path, icon: 'texture', value: x.guid }))]; f.picks.set('icon', items2); return items2.map(i => ({ label: i.label, sub: i.sub || '', icon: i.icon })); },
          pickSet: (i) => { const it = (f.picks.get('icon') || [])[+i]; if (it) S.icon = it.value; },
        }), url: iconFile ? core.project.url(iconFile.path) : null, v: iconFile ? iconFile.path.split('/').pop() : 'Default' },
        f.header('Resolution and Presentation'),
        en('Default Orientation', 'orientation', ['Portrait', 'LandscapeLeft', 'Landscape', 'AutoRotation', 'PortraitUpsideDown', 'LandscapeRight'], ['Portrait', 'Landscape Left', 'Landscape (sensor)', 'Auto Rotation', 'Portrait Upside Down', 'Landscape Right']),
        f.header('Splash Image'), num('Splash Duration (ms)', 'splashSeconds', S, { int: true, min: 0 }),
        f.header('Other Settings'), str('Package Name', 'packageName', S, (v) => String(v).replace(/[^A-Za-z0-9_.]/g, '').toLowerCase()), bool('Show Errors On Screen', 'showErrors'),
        f.header('Mobile Controls (on-screen)'), f.note('Adds a joystick and buttons that drive Input.GetAxis("Horizontal"/"Vertical"), Input.GetButton and Input.GetKey.'),
        bool('Enabled', 'enabled', S.mobileControls), bool('Joystick (left)', 'joystick', S.mobileControls), en('Joystick Axes', 'joystickAxis', ['Both', 'Horizontal'], ['Both', 'Horizontal only'], S.mobileControls), bool('Look Area (right side, Mouse X/Y)', 'look', S.mobileControls));
      S.mobileControls.buttons ||= [];
      const keys = ['Space', 'Mouse0', 'LeftShift', 'LeftControl', 'E', 'F', 'R', 'Q', 'Return', 'Escape', 'Alpha1', 'Alpha2'];
      S.mobileControls.buttons.forEach((b, i) => f.scope('btn' + i, () => items.push(f.value(`Button ${i + 1} Label`, 'string', () => b.label, (v) => { b.label = v; }, { key: 'l' }), f.value(`Button ${i + 1} Key`, 'enum', () => b.key, (v) => { b.key = v; }, { enumValues: keys, key: 'k' }))));
      items.push(f.buttons([{ l: 'Add Button', click: () => S.mobileControls.buttons.push({ label: 'Btn', key: 'E' }) }, S.mobileControls.buttons.length ? { l: 'Remove Last Button', click: () => S.mobileControls.buttons.pop() } : null]));
      break;
    }
    case 'Tags and Layers': {
      items.push(f.header('Tags'));
      S.tags.forEach((t, i) => items.push(i < 7 ? f.note(`Tag ${i}: ${t} (built-in)`) : f.value(`Tag ${i}`, 'string', () => S.tags[i], (v) => { const n = String(v).trim(); if (n) S.tags[i] = n; else S.tags.splice(i, 1); }, { key: 'tag' + i })));
      items.push(f.buttons([{ l: 'Add Tag', click: async () => { const n = await prompt('New Tag', ''); if (n && !S.tags.includes(n)) S.tags.push(n); } }]), f.header('Layers'));
      for (let i = 0; i < 32; i++) { const builtin = i < 8 && [0, 1, 2, 4, 5].includes(i); items.push(builtin ? f.note(`Builtin Layer ${i}: ${S.layers[i]}`) : f.value(`User Layer ${i}`, 'string', () => S.layers[i] || '', (v) => { S.layers[i] = String(v); }, { key: 'layer' + i })); }
      break;
    }
    case 'Physics': {
      items.push(f.vec('Gravity', 3, () => new Vector3(...S.gravity), (v) => { S.gravity = [v.x, v.y, v.z]; }));
      S.layerCollisionIgnore ||= [];
      const named = S.layers.map((l, i) => (l ? { i, l } : null)).filter(Boolean); const ign = new Set(S.layerCollisionIgnore);
      const key = (a, b) => Math.min(a, b) + ':' + Math.max(a, b);
      items.push(f.header('Layer Collision Matrix'), {
        k: 'matrix', id: f.reg('lcm', { set: ([a, b, on]) => { const st = new Set(S.layerCollisionIgnore); if (on) st.delete(key(+a, +b)); else st.add(key(+a, +b)); S.layerCollisionIgnore = [...st]; } }),
        labels: named.map(x => x.l), idx: named.map(x => x.i), v: named.map(a => named.map(b => !ign.has(key(a.i, b.i)))),
      }, f.note('Unticked pairs of layers never collide (Physics.IgnoreLayerCollision).'));
      break;
    }
    case 'Variables': {
      // game variables for no-code games: Score, Coins ... shown with {Name} in texts, used by Visual Events
      S.variables ||= [];
      items.push(f.note('Game variables keep numbers for the whole game: score, coins, keys, kills ... Show one in a UI text with {Name}. Score, Coins and Keys always exist. "Save" keeps the value after the game is closed (high scores, unlocked levels).'));
      S.variables.forEach((v, i) => f.scope('v' + i, () => {
        items.push(f.header(v.name || 'Variable'), f.value('Name', 'string', () => v.name, (x) => { v.name = String(x).replace(/[{}]/g, '').trim() || v.name; }, { key: 'n' }), f.value('Start Value', 'float', () => +v.value || 0, (x) => { v.value = x; }, { key: 'v' }), f.value('Save', 'bool', () => !!v.save, (x) => { v.save = x; }, { key: 's' }), f.buttons([{ l: 'Remove', click: () => S.variables.splice(i, 1) }]));
      }));
      items.push(f.buttons([{ l: '+ Add Variable', primary: true, click: () => { let n = 1; while (S.variables.some(v => v.name === 'Var' + n)) n++; S.variables.push({ name: 'Var' + n, value: 0, save: false }); } }]));
      break;
    }
    case 'Navigation': {
      S.navigation ||= { agentRadius: 0.5, agentHeight: 2, maxSlope: 45, stepHeight: 0.4, cellSize: 0 };
      const N = S.navigation; const g = core.navInfo;
      items.push(f.header('Agent Type: Humanoid'), num('Agent Radius', 'agentRadius', N, { min: 0.05 }), num('Agent Height', 'agentHeight', N, { min: 0.1 }), num('Max Slope', 'maxSlope', N, { range: [0, 60] }), num('Step Height', 'stepHeight', N, { min: 0 }),
        f.header('Advanced'), num('Voxel Size (0 = automatic)', 'cellSize', N, { min: 0 }),
        f.header('Bake'),
        f.note('The NavMesh is made from the colliders of objects that stay still (no Rigidbody, CharacterController or NavMeshAgent). Play mode and builds bake it automatically when the scene loads; Bake shows it in the Scene view.'),
        f.buttons([{ l: 'Bake', click: () => core.bakeNavMesh() }, { l: 'Clear', click: () => core.clearNavMesh() }]),
        f.value('Show NavMesh', 'bool', () => !!core.prefs.showNavMesh, (v) => { core.prefs.showNavMesh = v; core.sceneView && core.sceneView.updateNavMesh(); }, { key: 'showNav' }));
      if (g) items.push(f.note(`Baked: ${g.area} m² walkable, ${g.cells} cells of ${g.cs.toFixed(2)} m, ${g.ms} ms.`));
      break;
    }
    case 'Time': S.fixedTimestep ??= 0.02; S.maxDeltaTime ??= 0.3333333; S.timeScale ??= 1;
      items.push(num('Fixed Timestep', 'fixedTimestep', S, { min: 0.001 }), num('Maximum Allowed Timestep', 'maxDeltaTime', S, { min: 0.001 }), num('Time Scale', 'timeScale', S, { range: [0, 100] })); break;
    case 'Audio': S.globalVolume ??= 1; items.push(num('Global Volume', 'globalVolume', S, { range: [0, 1] }), f.note('Scales the volume of every sound (AudioListener.volume multiplies it at runtime).')); break;
    case 'Quality': items.push(en('Quality Level', 'quality', ['Low', 'Medium', 'High']), f.note('Low turns off shadows and anti-aliasing for older phones. Applies after reopening the project and in builds.')); break;
    case 'Input Manager': {
      if (!Array.isArray(S.inputAxes) || !S.inputAxes.length) S.inputAxes = JSON.parse(JSON.stringify(DEFAULT_INPUT_AXES));
      const axes = S.inputAxes;
      items.push(f.note('Axes and buttons for Input.GetAxis, GetAxisRaw and GetButton. Key names: A-Z, Alpha0-9, Space, LeftArrow, LeftShift, Mouse0...'));
      axes.forEach((a, i) => f.scope('axis' + i, () => {
        const okey = f.id('open'); const open = f.isOpen(okey, false);
        const id = f.reg('fold', { toggle: () => f.open.set(okey, !f.isOpen(okey, false)) });
        const sub = open ? [str('Name', 'name', a), str('Negative Button', 'neg', a), str('Positive Button', 'pos', a), str('Alt Negative Button', 'altNeg', a), str('Alt Positive Button', 'altPos', a),
          num('Gravity', 'gravity', a, { min: 0 }), num('Dead', 'dead', a, { min: 0 }), num('Sensitivity', 'sensitivity', a, { min: 0 }), bool('Snap', 'snap', a), bool('Invert', 'invert', a)] : [];
        items.push({ k: 'group', id, l: a.name || 'Axis ' + i, open, items: sub });
      }));
      items.push(f.buttons([{ l: 'Add Axis', click: () => axes.push({ name: 'New Axis', neg: '', pos: '', altNeg: '', altPos: '', gravity: 1000, dead: 0.001, sensitivity: 1000, snap: false, invert: false }) },
        axes.length ? { l: 'Remove Last', click: () => axes.pop() } : null, { l: 'Reset to Defaults', click: () => { S.inputAxes = JSON.parse(JSON.stringify(DEFAULT_INPUT_AXES)); } }]));
      break;
    }
    case 'Editor': items.push(f.header('Scene View'), bool('Camera Preview', 'cameraPreview', core.prefs), bool('Selection Outline', 'selOutline', core.prefs), bool('Selection Wire', 'selWire', core.prefs), num('3D Icon Size', 'iconSize', core.prefs, { range: [0.3, 2] }), num('Field of View', 'sceneFov', core.prefs, { range: [10, 120] }),
      f.header('Game View'), bool('Maximize On Play', 'maximizeOnPlay', core.prefs), bool('Stats', 'stats', core.prefs), bool('UI Editing Handles', 'uiHandles', core.prefs),
      f.header('Grid and Snap'), num('Move Increment', 'move', core.prefs.snapInc ||= { move: 0.25, rotate: 15, scale: 0.1 }, { min: 0.001 }), num('Rotate Increment', 'rotate', core.prefs.snapInc, { min: 0.1 }), num('Scale Increment', 'scale', core.prefs.snapInc, { min: 0.001 })); break;
  }
  return items;
}

export function lightingForm(core) {
  const form = new Form(core, 'lighting', (f) => buildLighting(core, f), { undo: true, changed: () => { core.engine.applyLighting(); core.markDirty(); } });
  return form;
}
function buildLighting(core, f) {
  const L = core.engine.lighting;
  const col = (obj, key, label) => f.color(label, () => Color.fromArray(obj[key]), (c) => { obj[key] = [c.r, c.g, c.b]; }, key + label);
  const num = (obj, key, label, range) => f.value(label, 'float', () => obj[key], (v) => { obj[key] = v; }, range ? { range, key: key + label } : { key: key + label });
  const en = (obj, key, label, vals, labels) => f.value(label, 'enum', () => obj[key], (v) => { obj[key] = v; }, { enumValues: vals, labels, key: key + label });
  return [
    f.header('Environment'), en(L.skybox, 'type', 'Skybox', ['Procedural', 'Color', 'Texture'], ['Procedural', 'Solid Color', 'Panorama Texture']),
    col(L.skybox, 'top', 'Sky Top'), col(L.skybox, 'horizon', 'Sky Horizon'), col(L.skybox, 'ground', 'Ground'), col(L.skybox, 'color', 'Solid Color'),
    num(L.skybox, 'exposure', 'Exposure', [0, 3]), num(L.skybox, 'sunSize', 'Sun Size', [0, 0.3]),
    f.object('Panorama (360°)', 'Texture2D', () => L.skybox.texture ? core.engine.assets.getLoaded(L.skybox.texture) : null, (t) => { L.skybox.texture = t && t.$guid || null; }, 'pano'),
    f.header('Environment Lighting'), en(L, 'ambientMode', 'Source', ['Skybox', 'Gradient', 'Color']), num(L, 'ambientIntensity', 'Intensity Multiplier', [0, 8]), col(L, 'ambientColor', 'Ambient Color'), col(L, 'ambientSky', 'Sky Color'), col(L, 'ambientGround', 'Ground Color'),
    f.header('Fog'), f.value('Fog', 'bool', () => L.fog.enabled, (v) => { L.fog.enabled = v; }, { key: 'fog' }), col(L.fog, 'color', 'Fog Color'), en(L.fog, 'mode', 'Mode', ['Linear', 'Exponential']), num(L.fog, 'density', 'Density'), num(L.fog, 'start', 'Start'), num(L.fog, 'end', 'End'),
  ];
}
