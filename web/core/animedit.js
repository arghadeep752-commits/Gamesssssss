// Editor side of the Animation window: picks the animated root (the selection's Animator or
// Animation), edits .anim clips (curves, keys, events), previews them in the scene and records
// property changes as keys, like Unity's Animation window.
import { evalCurve, bindingKey, readValue, applyValues, pathOf, findPath, isStepProp } from '../engine/anim.js';
import { ComponentTypes, MonoBehaviour, Behaviour } from '../engine/core.js';
import { nicify } from '../engine/csharp.js';
import { fs } from './fs.js';
import { toast, prompt, debounce } from './host.js';

const VEC = { Vector2: ['x', 'y'], Vector3: ['x', 'y', 'z'], Color: ['r', 'g', 'b', 'a'] };
const r6 = (v) => Math.round(v * 1e6) / 1e6;
const T = (n) => ComponentTypes.get(n);

export class AnimEditor {
  constructor(core) {
    this.core = core; this.open = false; this.root = null; this.clipGuid = null; this.time = 0;
    this.preview = false; this.record = false; this.playing = false; this.saved = null; this.undo = []; this.redo = [];
    this.saveSoon = debounce(() => this.saveClip(), 250);
  }
  get eng() { return this.core.engine; }
  get project() { return this.core.project; }
  get clip() { const c = this.clipGuid ? this.eng.assets.getLoaded(this.clipGuid) : null; return c && c.isClipAsset ? c : null; }
  get fr() { const c = this.clip; return c ? (+c.frameRate || 60) : 60; }
  rootFor(go) {
    for (let t = go && go.transform; t; t = t.parent) { const g = t.gameObject; if (g.GetComponent(T('Animator')) || g.GetComponent(T('Animation'))) return g; }
    return null;
  }
  // clips reachable from the root: Animator controller states and Animation component clips
  clipList() {
    const out = []; const root = this.root; if (!root) return out;
    const add = (guid) => { if (!guid || out.some(c => c.guid === guid)) return; const f = this.project.byGuid(guid); if (f) out.push({ guid, name: f.path.split('/').pop().replace(/\.anim$/, ''), path: f.path }); };
    const an = root.GetComponent(T('Animator')); const ctrl = an && an.controller && an.controller.$controller;
    if (ctrl) for (const s of ctrl.states || []) add(s.motion && s.motion.asset);
    const la = root.GetComponent(T('Animation'));
    if (la) { if (la.animClip && la.animClip.$guid) add(la.animClip.$guid); for (const c of la.clips || []) if (c && c.$guid) add(c.$guid); }
    return out;
  }
  async ensureLoaded() { for (const c of this.clipList()) await this.eng.assets.load(c.guid); }

  /* ------------------------------------------------------------------ state to the window */
  info() {
    const clip = this.clip; const sel = this.core.selected;
    const base = { t: 'anim', open: this.open, root: this.root ? { sid: this.root.$sid, name: this.root.name } : null, sel: sel ? { sid: sel.$sid, name: sel.name } : null,
      clips: this.clipList(), clip: clip ? this.clipGuid : null, time: this.time, preview: this.preview, record: this.record, playing: this.playing, canUndo: this.undo.length > 0, canRedo: this.redo.length > 0,
      playMode: !!this.eng.playing };
    if (!clip) return { ...base, frameRate: 60, length: 1, loop: true, props: [], events: [] };
    const props = clip.curves.map(c => {
      const go = this.root ? findPath(this.root, c.path) : null;
      const cur = this.root && go ? readValue(this.root, c) : null;
      return { key: bindingKey(c), path: c.path || '', type: c.type, prop: c.prop, group: this.groupLabel(c, go), sub: this.subLabel(c), missing: !go, value: cur, bool: isStepProp(c),
        keys: c.keys.map(k => [r6(k.t), r6(k.v), k.m || 'auto']) };
    });
    return { ...base, frameRate: clip.frameRate, length: clip.length, loop: clip.loop, props, events: clip.events.map(e => ({ t: e.t, fn: e.fn, p: e.p ?? '' })) };
  }
  groupLabel(c, go) {
    const owner = c.path ? (c.path.split('/').pop() + ' : ') : '';
    const [base] = c.prop.split('.');
    if (c.type === 'GameObject') return owner + 'Is Active';
    if (c.type === 'Transform' || c.type === 'RectTransform') return owner + ({ localPosition: 'Position', localEulerAngles: 'Rotation', localScale: 'Scale', anchoredPosition: 'Anchored Position', sizeDelta: 'Size Delta', pivot: 'Pivot', anchorMin: 'Anchor Min', anchorMax: 'Anchor Max' }[base] || nicify(base));
    return owner + nicify(c.type) + '.' + nicify(base);
  }
  subLabel(c) { const i = c.prop.indexOf('.'); return i < 0 ? '' : (c.prop.slice(i + 1).length === 1 ? c.prop.slice(i + 1).toUpperCase() : c.prop.slice(i + 1)); }
  push() { if (this.open) this.core.post(this.info()); }
  pushTime() { if (this.open) this.core.post({ t: 'animTime', time: this.time, playing: this.playing }); }

  /* ------------------------------------------------------------------ selection / lifecycle */
  async onSelection() {
    if (!this.open || this.eng.playing) return;
    const sel = this.core.selected; const root = this.rootFor(sel);
    if (sel && this.root && (sel === this.root || sel.transform.IsChildOf(this.root.transform)) && root === this.root) { this.push(); return; }
    if (root !== this.root) { this.stopPreview(); this.root = root; this.clipGuid = null; this.time = 0; this.undo = []; this.redo = []; }
    if (this.root) { await this.ensureLoaded(); if (!this.clipGuid || !this.clipList().some(c => c.guid === this.clipGuid)) { const first = this.clipList()[0]; this.clipGuid = first ? first.guid : null; } }
    this.push();
  }
  // before Play, saving, scene changes: put the scene back the way it was
  stopPreview() {
    if (this.saved && this.root && !this.root.$destroyed) { try { applyValues(this.root, this.saved); } catch (e) { console.error(e); } }
    this.saved = null; this.preview = false; this.record = false; this.playing = false;
  }
  reset() { this.stopPreview(); this.root = null; this.clipGuid = null; this.time = 0; this.undo = []; this.redo = []; this.push(); }
  startPreview() {
    if (this.preview || !this.root) return;
    this.preview = true; this.saved = new Map();
    this.snapshotCurves();
    this.sample();
  }
  // remember the scene value of every animated property once, so it can be restored later
  snapshotCurves() {
    if (!this.saved || !this.root) return;
    for (const c of this.clipList()) { const clip = this.eng.assets.getLoaded(c.guid); if (!clip) continue; for (const cv of clip.curves) { const k = bindingKey(cv); if (this.saved.has(k)) continue; const v = readValue(this.root, cv); if (v !== null) this.saved.set(k, { c: cv, v }); } }
  }
  // 'rec' / 'prev' when this property of go is driven by the open clip (the Inspector tints it like Unity)
  animState(go, type, base) {
    const clip = this.clip; if (!this.open || !this.preview || !clip || !this.root || !go) return null;
    if (go !== this.root && !go.transform.IsChildOf(this.root.transform)) return null;
    const path = pathOf(this.root, go);
    const hit = clip.curves.some(c => (c.path || '') === path && (c.type === type || (type === 'Transform' && c.type === 'RectTransform')) && (c.prop === base || c.prop.startsWith(base + '.')));
    return hit ? (this.record ? 'rec' : 'prev') : null;
  }
  sample() {
    const clip = this.clip; if (!this.preview || !clip || !this.root) return;
    this.snapshotCurves();
    try { applyValues(this.root, clip.evaluate(this.time)); } catch (e) { console.error(e); }
    this.core.liveInspector(); this.core.requestRender();
  }
  tick(dt) {
    if (!this.playing || !this.clip) return;
    const len = this.clip.length; if (len <= 0) { this.playing = false; this.push(); return; }
    this.time += dt; if (this.time > len) this.time = this.clip.loop ? this.time % len : 0;
    this.sample(); this.pushTime();
  }

  /* ------------------------------------------------------------------ editing helpers */
  snapT(t) { const fr = this.fr; return Math.max(0, Math.round((+t || 0) * fr) / fr); }
  checkpoint() { const c = this.clip; if (!c) return; this.undo.push({ guid: this.clipGuid, data: JSON.stringify(c.data) }); if (this.undo.length > 40) this.undo.shift(); this.redo = []; }
  changed() { const c = this.clip; if (c) { c.touch(); this.saveSoon(); } if (this.preview) this.sample(); this.push(); }
  async saveClip() { const c = this.clip; if (!c) return; const f = this.project.byGuid(this.clipGuid); if (!f) return; const d = { ...c.data, curves: c.data.curves.map(cv => ({ path: cv.path || '', type: cv.type, prop: cv.prop, keys: cv.keys.map(k => { const o = { t: r6(k.t), v: r6(k.v) }; if (k.m && k.m !== 'auto') o.m = k.m; if (k.m === 'free') { o.i = k.i || 0; o.o = k.o || 0; } return o; }) })) }; delete d.name; await this.project.writeText(f.path, JSON.stringify(d, null, 1)); }
  curve(key) { const c = this.clip; return c ? c.curves.find(cv => bindingKey(cv) === key) : null; }
  setKey(cv, t, v) {
    t = this.snapT(t); const ks = cv.keys; const i = ks.findIndex(k => Math.abs(k.t - t) < 1e-4);
    if (i >= 0) ks[i].v = v; else { ks.push({ t, v }); ks.sort((a, b) => a.t - b.t); }
  }
  // all recordable properties of one object
  recordables(go) {
    const out = [{ type: 'GameObject', base: 'active', label: 'Is Active', kind: 'bool' }];
    const rt = go.$rect;
    if (rt) out.push({ type: 'RectTransform', base: 'anchoredPosition', label: 'Anchored Position', kind: 'Vector2' }, { type: 'RectTransform', base: 'sizeDelta', label: 'Size Delta', kind: 'Vector2' }, { type: 'RectTransform', base: 'pivot', label: 'Pivot', kind: 'Vector2' });
    else out.push({ type: 'Transform', base: 'localPosition', label: 'Position', kind: 'Vector3' });
    out.push({ type: 'Transform', base: 'localEulerAngles', label: 'Rotation', kind: 'Vector3' }, { type: 'Transform', base: 'localScale', label: 'Scale', kind: 'Vector3' });
    for (const c of go.components) {
      const C = c.constructor; const tn = C.$typeName || C.name; if (tn === 'Transform' || tn === 'RectTransform' || tn === 'MissingScript') continue;
      const label = nicify(tn);
      if (c instanceof Behaviour || ('enabled' in c && tn !== 'MeshFilter')) out.push({ type: tn, base: 'enabled', label: label + '.Enabled', kind: 'bool' });
      const fields = c instanceof MonoBehaviour ? (C.$meta ? C.$meta.fields.filter(f => !f.hidden).map(f => ({ n: f.name, t: f.type, label: f.label })) : []) : (C.schema || []).map(s => ({ n: s.n, t: s.t, label: s.label }));
      for (const f of fields) {
        if (!f.n || f.n === 'enabled') continue;
        const kind = /^(float|double)$/.test(f.t) ? 'float' : /^(int|long|short|byte|uint)$/.test(f.t) ? 'int' : f.t === 'bool' ? 'bool' : VEC[f.t] ? f.t : null;
        if (!kind) continue;
        try { const v = c[f.n]; if (v === undefined || v === null) continue; } catch { continue; }
        out.push({ type: tn, base: f.n, label: label + '.' + (f.label || nicify(f.n)).replace(/\s+/g, ' '), kind });
      }
    }
    return out;
  }
  subs(kind) { return VEC[kind] || [null]; }
  capture() {
    const out = new Map(); const root = this.root; if (!root) return out;
    const walk = (go) => {
      const path = pathOf(root, go);
      for (const r of this.recordables(go)) for (const s of this.subs(r.kind)) {
        const c = { path, type: r.type, prop: s ? r.base + '.' + s : r.base };
        const v = readValue(root, c); if (v !== null) out.set(bindingKey(c), { c, v, group: path + '|' + r.type + '|' + r.base, kind: r.kind });
      }
      for (const t of go.transform._children) walk(t.gameObject);
    };
    walk(root); return out;
  }
  // record mode: called around every edit made in the scene / inspector
  beginEdit() { if (this.record && this.preview && this.root && this.clip && !this.eng.playing) this.before = this.capture(); }
  endEdit() {
    const before = this.before; this.before = null; if (!before || !this.record) return;
    const after = this.capture(); const groups = new Set();
    for (const [k, e] of after) { const b = before.get(k); if (!b || Math.abs(b.v - e.v) > 1e-6) groups.add(e.group); }
    if (!groups.size) return;
    this.checkpoint(); const clip = this.clip;
    for (const [k, e] of after) {
      if (!groups.has(e.group)) continue;
      let cv = clip.curves.find(x => bindingKey(x) === k);
      if (!cv) { cv = { path: e.c.path, type: e.c.type, prop: e.c.prop, keys: [] }; clip.curves.push(cv); if (this.saved && !this.saved.has(k)) { const b = before.get(k); if (b) this.saved.set(k, { c: cv, v: b.v }); } }
      this.setKey(cv, this.time, e.v);
    }
    this.sortCurves(); this.changed();
  }
  sortCurves() { const c = this.clip; if (!c) return; const order = { GameObject: 0, Transform: 1, RectTransform: 1 }; c.curves.sort((a, b) => (a.path || '').localeCompare(b.path || '') || ((order[a.type] ?? 2) - (order[b.type] ?? 2)) || 0); }

  /* ------------------------------------------------------------------ commands from the window */
  async op(a) {
    const clip = this.clip;
    switch (a.op) {
      case 'open': this.open = true; await this.onSelection(); return this.info();
      case 'close': this.stopPreview(); this.open = false; this.core.refreshInspector(); this.core.requestRender(); return null;
      case 'refresh': await this.onSelection(); return this.info();
      case 'setClip': this.stopPreviewKeep(); this.clipGuid = a.guid; await this.eng.assets.load(a.guid); this.undo = []; this.redo = []; if (this.preview) { this.snapshotCurves(); this.sample(); } this.push(); return null;
      case 'createClip': return this.createClip(a.name);
      case 'time': this.time = this.snapT(a.t); if (this.root && this.clip && !this.preview) this.startPreview(); else this.sample(); this.push(); return null;
      case 'preview': if (a.on) this.startPreview(); else this.stopPreview(); this.core.refreshInspector(); this.core.requestRender(); this.push(); return null;
      case 'record': if (a.on) { if (!this.clip) { toast('Create an Animation Clip first'); return null; } this.startPreview(); this.record = true; } else this.record = false; this.core.refreshInspector(); this.push(); return null;
      case 'play': if (a.on && this.clip) { this.startPreview(); this.playing = true; } else this.playing = false; this.push(); return null;
      case 'step': { const fr = this.fr; const len = clip ? clip.length : 0; let t = this.time;
        if (a.to === 'start') t = 0; else if (a.to === 'end') t = len; else if (a.to === 'next') t += 1 / fr; else if (a.to === 'prev') t = Math.max(0, t - 1 / fr);
        else if (a.to === 'nextKey' || a.to === 'prevKey') { const ts = [...new Set((clip ? clip.curves : []).flatMap(c => c.keys.map(k => k.t)))].sort((x, y) => x - y); t = a.to === 'nextKey' ? (ts.find(x => x > t + 1e-4) ?? t) : ([...ts].reverse().find(x => x < t - 1e-4) ?? t); }
        this.time = this.snapT(t); this.startPreview(); this.sample(); this.push(); return null; }
      case 'propList': return this.propList();
      case 'methods': return this.methodList();
    }
    if (!clip) { toast('Create an Animation Clip first'); return null; }
    switch (a.op) {
      case 'addProp': {
        const go = findPath(this.root, a.path || ''); if (!go) return null;
        const r = this.recordables(go).find(x => x.type === a.type && x.base === a.base); if (!r) return null;
        this.checkpoint(); this.startPreview();
        const end = Math.max(clip.length, 1);
        for (const s of this.subs(r.kind)) {
          const c = { path: a.path || '', type: a.type, prop: s ? a.base + '.' + s : a.base };
          if (clip.curves.some(x => bindingKey(x) === bindingKey(c))) continue;
          const v = readValue(this.root, c) ?? 0; const cv = { ...c, keys: [{ t: 0, v }, { t: this.snapT(end), v }] };
          clip.curves.push(cv); if (this.saved && !this.saved.has(bindingKey(cv))) this.saved.set(bindingKey(cv), { c: cv, v });
        }
        this.sortCurves(); this.changed(); return null;
      }
      case 'removeProp': { this.checkpoint(); const keys = new Set(a.keys || []); const removed = clip.curves.filter(c => keys.has(bindingKey(c))); clip.data.curves = clip.curves.filter(c => !keys.has(bindingKey(c)));
        if (this.saved) for (const c of removed) { const s = this.saved.get(bindingKey(c)); if (s) { applyValues(this.root, new Map([[bindingKey(c), s]])); this.saved.delete(bindingKey(c)); } }
        this.changed(); return null; }
      case 'addKey': { this.checkpoint(); this.startPreview(); const keys = a.keys ? new Set(a.keys) : null;
        for (const c of clip.curves) { if (keys && !keys.has(bindingKey(c))) continue; const v = readValue(this.root, c); this.setKey(c, a.t ?? this.time, v ?? evalCurve(c, this.time)); }
        this.changed(); return null; }
      case 'delKeys': { this.checkpoint(); for (const [k, t] of a.sel || []) { const c = this.curve(k); if (c) c.keys = c.keys.filter(x => Math.abs(x.t - t) > 1e-4); } this.changed(); return null; }
      case 'moveKeys': { this.checkpoint(); const dt = +a.dt || 0; const moves = [];
        for (const [k, t] of a.sel || []) { const c = this.curve(k); const key = c && c.keys.find(x => Math.abs(x.t - t) < 1e-4); if (key) moves.push([c, key]); }
        for (const [, key] of moves) key.t = this.snapT(key.t + dt);
        for (const c of new Set(moves.map(m => m[0]))) { const moved = new Set(moves.filter(m => m[0] === c).map(m => m[1])); const byT = new Map(); for (const k of c.keys) { const tk = Math.round(k.t * 1e4); if (!byT.has(tk) || moved.has(k)) byT.set(tk, k); } c.keys = [...byT.values()].sort((x, y) => x.t - y.t); }
        this.changed(); return null; }
      case 'setKey': { this.checkpoint(); const c = this.curve(a.key); if (!c) return null; const key = c.keys.find(x => Math.abs(x.t - a.t) < 1e-4); if (key) { if (a.v !== undefined) key.v = +a.v; if (a.nt !== undefined) { key.t = this.snapT(a.nt); c.keys.sort((x, y) => x.t - y.t); } } this.changed(); return null; }
      case 'tangent': { this.checkpoint(); for (const [k, t] of a.sel || []) { const c = this.curve(k); const key = c && c.keys.find(x => Math.abs(x.t - t) < 1e-4); if (key) { if (a.mode === 'auto') delete key.m; else key.m = a.mode; } } this.changed(); return null; }
      case 'setValue': { const c = this.curve(a.key); if (!c) return null; this.checkpoint(); this.startPreview(); this.setKey(c, this.time, +a.v); this.changed(); return null; }
      case 'settings': { this.checkpoint(); if (a.frameRate) clip.data.frameRate = Math.max(1, Math.min(240, Math.round(+a.frameRate))); if (a.loop !== undefined) clip.data.loop = !!a.loop; this.changed(); return null; }
      case 'addEvent': { this.checkpoint(); clip.data.events.push({ t: this.snapT(a.t ?? this.time), fn: a.fn || '', p: a.p ?? '' }); clip.data.events.sort((x, y) => x.t - y.t); this.changed(); return null; }
      case 'setEvent': { const e = clip.data.events[+a.i]; if (!e) return null; this.checkpoint(); if (a.t !== undefined) e.t = this.snapT(a.t); if (a.fn !== undefined) e.fn = String(a.fn); if (a.p !== undefined) e.p = a.p; clip.data.events.sort((x, y) => x.t - y.t); this.changed(); return null; }
      case 'delEvent': { this.checkpoint(); clip.data.events.splice(+a.i, 1); this.changed(); return null; }
      case 'undo': case 'redo': {
        const from = a.op === 'undo' ? this.undo : this.redo, to = a.op === 'undo' ? this.redo : this.undo; const s = from.pop(); if (!s) return null;
        const c = this.eng.assets.getLoaded(s.guid); if (!c) return null; to.push({ guid: s.guid, data: JSON.stringify(c.data) });
        const d = JSON.parse(s.data); for (const k of Object.keys(c.data)) delete c.data[k]; Object.assign(c.data, d); c.data.curves ||= []; c.data.events ||= [];
        this.clipGuid = s.guid; this.changed(); return null;
      }
    }
    return null;
  }
  stopPreviewKeep() { const was = this.preview, rec = this.record; this.stopPreview(); if (was) { this.preview = false; this.startPreview(); this.record = rec; } }
  propList() {
    const root = this.root; if (!root) return [];
    const out = []; const clip = this.clip; const have = new Set(clip ? clip.curves.map(c => `${c.path || ''}|${c.type}|${c.prop.split('.')[0]}`) : []);
    const walk = (go, depth) => {
      const path = pathOf(root, go);
      out.push({ path, name: go.name, depth, items: this.recordables(go).map(r => ({ type: r.type, base: r.base, label: r.label, kind: r.kind, added: have.has(`${path}|${r.type}|${r.base}`) })) });
      for (const t of go.transform._children) walk(t.gameObject, depth + 1);
    };
    walk(root, 0); return out;
  }
  methodList() {
    const out = new Set(); const root = this.root; if (!root) return [];
    for (const c of root.components) if (c instanceof MonoBehaviour && c.constructor.$meta) for (const m of c.constructor.$meta.publicMethods || []) out.add(m);
    return [...out];
  }
  async createClip(name) {
    const core = this.core; const P = this.project; let root = this.root; const sel = core.selected;
    if (!root) root = sel; if (!root) { toast('Select a GameObject to animate'); return null; }
    if (core.engine.playing) { toast('Exit Play mode first.'); return null; }
    name = String(name || (root.name + (this.clipList().length ? ' ' + (this.clipList().length + 1) : '')) || 'New Animation').replace(/[\/\\:*?"<>|]/g, '').trim() || 'New Animation';
    const folder = 'Assets/Animations';
    await fs.mkdirs(P.p(folder)); await P.register(folder, true);
    const path = await P.uniquePath(`${folder}/${name}.anim`);
    const f = await P.createFile(path, JSON.stringify({ frameRate: 60, loop: true, curves: [], events: [] }, null, 1));
    await core.afterAssetsChanged();
    const clip = await this.eng.assets.load(f.guid);
    const legacy = root.GetComponent(T('Animation'));
    let an = root.GetComponent(T('Animator'));
    core.recordUndo('Create Animation');
    if (legacy && !an) { if (!legacy.animClip) legacy.animClip = clip; else legacy.clips.push(clip); }
    else {
      if (!an) an = this.eng.addComponent(root, T('Animator'));
      let ctrlFile = an.controller && an.controller.$guid ? P.byGuid(an.controller.$guid) : null;
      const stateName = clip.name;
      if (!ctrlFile) {
        const cpath = await P.uniquePath(`${folder}/${root.name.replace(/[\/\\:*?"<>|]/g, '') || 'Animator'}.controller`);
        ctrlFile = await P.createFile(cpath, JSON.stringify({ parameters: [], states: [], transitions: [], defaultState: '' }, null, 2));
        await core.afterAssetsChanged();
        an.controller = await this.eng.assets.load(ctrlFile.guid);
      }
      const ctrl = an.controller.$controller;
      ctrl.states ||= []; const n = ctrl.states.length;
      ctrl.states.push({ name: uniqueState(ctrl.states, stateName), clip: '', motion: { asset: f.guid }, speed: 1, loop: true, pos: [260 + (n % 3) * 190, 120 + Math.floor(n / 3) * 90] });
      if (!ctrl.defaultState) ctrl.defaultState = ctrl.states[0].name;
      await P.writeText(ctrlFile.path, JSON.stringify(ctrl, null, 2));
    }
    core.markDirty(); core.refreshInspector();
    this.root = root; this.clipGuid = f.guid; this.time = 0; this.undo = []; this.redo = [];
    this.push(); return f.path;
  }
}
function uniqueState(states, base) { let n = base, i = 1; while (states.some(s => s.name === n)) n = `${base} ${i++}`; return n; }
