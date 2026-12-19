// Inspector: edits GameObjects, components, script fields and assets.
import { h, icon, iconEl, menuAt, showMenu, modal, prompt, toast, debounce, confirmDlg } from './ui-kit.js';
import { ComponentTypes, Transform, Behaviour, MonoBehaviour, Component, UnityEvent, GameObject } from '../engine/core.js';
import { Vector3, Vector2, Quaternion, Color, Rect } from '../engine/math.js';
import { List } from '../engine/bcl.js';
import { nicify } from '../engine/csharp.js';
import * as Assets from '../engine/assets.js';

const ASSET_REF = { Material: 'Material', AudioClip: 'AudioClip', Texture2D: 'Texture2D', Texture: 'Texture2D', Sprite: 'Texture2D', Mesh: 'Model', Font: 'Font', TextAsset: 'TextAsset', AnimatorController: 'AnimatorController', RuntimeAnimatorController: 'AnimatorController', PhysicMaterial: 'PhysicMaterial', PhysicsMaterial: 'PhysicMaterial' };
const PRIMS = new Set(['float', 'double', 'int', 'long', 'short', 'byte', 'uint', 'bool', 'string', 'char']);
const typeLabel = (T) => T.$typeName ? nicify(T.$typeName).replace('2 D', '2D').replace('Text Mesh Pro U G U I', 'TextMeshPro - Text (UI)').replace('T M P_ Input Field', 'TextMeshPro - Input Field') : T.name + ' (Script)';
export function compTitle(c) { const T = c.constructor; if (c.constructor.$typeName === 'MissingScript') return (c.data && c.data.script ? nicify(c.data.script) : 'Missing') + ' (Script)'; if (c instanceof MonoBehaviour) return nicify(T.name) + ' (Script)'; return typeLabel(T); }
export function compIcon(c) {
  const n = c.constructor.$typeName || '';
  if (c instanceof MonoBehaviour || n === 'MissingScript') return 'script'; if (n === 'Transform' || n === 'RectTransform') return 'move'; if (n === 'Camera') return 'camera'; if (n === 'Light') return 'light';
  if (/Audio/.test(n)) return 'audio'; if (/Collider|Rigidbody|Character/.test(n)) return 'physics'; if (/Renderer|MeshFilter/.test(n)) return 'model'; if (n === 'ParticleSystem') return 'particles'; if (/Anim/.test(n)) return 'anim';
  if (/Canvas|Text|Image|Button|Slider|Toggle|Input|Joystick|EventSystem|Module|Group/.test(n)) return 'ui'; return 'cube';
}

export class Inspector {
  constructor(ed, host) { this.ed = ed; this.host = host; this.updaters = []; this.open = new Map(); this.target = null; }
  show(target) { this.target = target; this.refresh(); }
  refresh() {
    const sc = this.host.scrollTop; this.host.innerHTML = ''; this.updaters = [];
    const t = this.target;
    if (!t) { this.host.appendChild(h('div', { class: 'insp-msg' }, 'Select a GameObject or an asset to inspect it.')); return; }
    if (t instanceof GameObject) { if (t.$destroyed) { this.target = null; this.refresh(); return; } this.goInspector(t); }
    else if (t.asset) this.assetInspector(t.asset);
    this.host.scrollTop = sc;
  }
  live() { for (const u of this.updaters) { try { u(); } catch {} } }
  changed(label) { this.ed.markDirty(label); }

  /* ------------------------------------------------------------ GameObject */
  goInspector(go) {
    const ed = this.ed; const root = h('div', { class: 'insp' });
    const active = h('input', { type: 'checkbox', class: 'chk', checked: go.activeSelf, onchange: () => { ed.recordUndo('Active'); go.SetActive(active.checked); this.changed(); ed.hierarchy.render(); } });
    const name = h('input', { class: 'inp', value: go.name, onchange: () => { ed.recordUndo('Rename'); go.name = name.value; this.changed(); ed.hierarchy.render(); } });
    const stat = h('input', { type: 'checkbox', class: 'chk', checked: go.isStatic, onchange: () => { go.isStatic = stat.checked; this.changed(); } });
    const tags = h('select', { class: 'sel', onchange: async () => { if (tags.value === '__add') { const n = await prompt('Add Tag', '', 'New tag name'); if (n && !ed.project.settings.tags.includes(n)) { ed.project.settings.tags.push(n); ed.engine.settings.tags = ed.project.settings.tags; await ed.project.saveSettings(); go.tag = n; } this.refresh(); return; } go.tag = tags.value; this.changed(); } },
      ...ed.engine.settings.tags.map(tg => h('option', { value: tg, selected: tg === go.tag }, tg)), h('option', { value: '__add' }, 'Add Tag...'));
    const layers = h('select', { class: 'sel', onchange: () => { go.layer = +layers.value; this.changed(); } }, ...ed.engine.settings.layers.map((l, i) => l ? h('option', { value: i, selected: i === go.layer }, `${i}: ${l}`) : null));
    root.appendChild(h('div', { class: 'insp-head' },
      h('div', { class: 'row' }, h('span', { html: icon(go.$prefabGuid ? 'prefab' : 'cube') }), active, name, h('span', { class: 'lbl' }, 'Static'), stat),
      h('div', { class: 'row' }, h('span', { class: 'lbl' }, 'Tag'), tags, h('span', { class: 'lbl' }, 'Layer'), layers),
      go.$prefabGuid ? h('div', { class: 'row' }, h('span', { class: 'lbl' }, 'Prefab'), h('button', { class: 'btn small', onclick: () => ed.openPrefab(go.$prefabGuid) }, 'Open'), h('button', { class: 'btn small', onclick: () => ed.selectAssetByGuid(go.$prefabGuid) }, 'Select'), h('button', { class: 'btn small', onclick: (e) => menuAt(e.currentTarget, [{ label: 'Apply All', action: () => ed.applyPrefab(go) }, { label: 'Revert All', action: () => ed.revertPrefab(go) }, { sep: true }, { label: 'Unpack Prefab', action: () => { go.$prefabGuid = null; this.changed(); this.refresh(); ed.hierarchy.render(); } }]) }, 'Overrides ▾')) : null));
    const hideTransform = !!go.GetComponent(ComponentTypes.get('RectTransform'));
    for (const c of go.components) {
      if (c instanceof Transform && hideTransform) continue;
      root.appendChild(this.componentBlock(go, c));
    }
    // material editors for renderer materials (like Unity shows them under the components)
    const mr = go.components.find(c => c._mats);
    if (mr) for (const m of mr._mats) if (m && m.$guid) root.appendChild(this.materialBlock(m));
    root.appendChild(h('div', { class: 'add-comp' }, h('button', { class: 'btn', onclick: () => this.addComponentDialog(go) }, 'Add Component')));
    this.host.appendChild(root);
  }
  componentBlock(go, c) {
    const ed = this.ed; const key = go.$sid + ':' + go.components.indexOf(c) + ':' + compTitle(c);
    const isOpen = this.open.has(key) ? this.open.get(key) : true;
    const body = h('div', { class: 'comp-body' });
    const enabledProp = c instanceof Behaviour || 'enabled' in c && !(c instanceof Transform) && c.constructor.$typeName !== 'MeshFilter' && c.constructor.$typeName !== 'Rigidbody';
    const en = enabledProp ? h('input', { type: 'checkbox', class: 'chk', checked: !!c.enabled, onclick: (e) => e.stopPropagation(), onchange: () => { ed.recordUndo('Enable'); c.enabled = en.checked; this.changed(); } }) : null;
    const block = h('div', { class: 'comp' + (isOpen ? '' : ' closed') });
    const head = h('div', { class: 'comp-head', onclick: () => { const o = block.classList.toggle('closed'); this.open.set(key, !o); } },
      h('span', { class: 'hr-arrow' + (isOpen ? ' open' : ''), html: icon('chevron') }), h('span', { html: icon(compIcon(c)) }), en, h('span', { class: 'comp-title' }, compTitle(c)),
      h('button', { class: 'icon-btn', html: icon('more'), onclick: (e) => { e.stopPropagation(); this.componentMenu(go, c, e.currentTarget); } }));
    head.addEventListener('click', () => head.querySelector('.hr-arrow').classList.toggle('open', !block.classList.contains('closed')));
    block.append(head, body);
    try { this.componentBody(go, c, body); } catch (e) { console.error(e); body.appendChild(h('div', { class: 'insp-warn' }, 'Inspector error: ' + e.message)); }
    return block;
  }
  componentMenu(go, c, el) {
    const ed = this.ed; const i = go.components.indexOf(c);
    const items = [];
    if (c instanceof MonoBehaviour) items.push({ label: 'Edit Script', action: () => ed.openScriptByClass(c.constructor.name) });
    if (!(c instanceof Transform)) {
      items.push({ label: 'Reset', action: () => { ed.recordUndo('Reset'); const T = c.constructor; const fresh = new T(); const sch = T.schema || []; for (const f of sch) if (f.n) try { c[f.n] = fresh[f.n]; } catch {} if (T.$meta) for (const f of T.$meta.fields) c[f.name] = fresh[f.name]; this.changed(); this.refresh(); } });
      items.push({ label: 'Remove Component', action: () => { ed.recordUndo('Remove Component'); ed.engine.destroyNow(c); this.changed(); this.refresh(); ed.sceneView.rebuildSelection(); } });
      items.push({ label: 'Move Up', disabled: i <= 1, action: () => { go.components.splice(i, 1); go.components.splice(i - 1, 0, c); this.changed(); this.refresh(); } });
      items.push({ label: 'Move Down', disabled: i >= go.components.length - 1, action: () => { go.components.splice(i, 1); go.components.splice(i + 1, 0, c); this.changed(); this.refresh(); } });
      items.push({ label: 'Copy Component', action: () => { ed.clipboardComp = ed.engine.serializeComponent(c, { mode: 'save' }); toast('Component copied'); } });
    } else items.push({ label: 'Reset', action: () => { ed.recordUndo('Reset'); c.localPosition = Vector3.zero; c.localRotation = Quaternion.identity; c.localScale = Vector3.one; this.changed(); this.refresh(); } });
    if (ed.clipboardComp) items.push({ label: 'Paste Component Values', disabled: ed.clipboardComp.type !== (c instanceof MonoBehaviour ? 'Script' : c.constructor.$typeName), action: () => { ed.recordUndo('Paste'); ed.engine.applyComponentData(c, ed.clipboardComp, ed.engine.newDctx({})); this.changed(); this.refresh(); } });
    menuAt(el, items);
  }
  componentBody(go, c, body) {
    const ed = this.ed; const T = c.constructor; const tn = T.$typeName;
    if (c instanceof Transform) {
      body.append(
        this.vecField('Position', 3, () => c.localPosition, v => { c.localPosition = v; }),
        this.vecField('Rotation', 3, () => c.localEulerAngles, v => { c.localEulerAngles = v; }),
        this.vecField('Scale', 3, () => c.localScale, v => { c.localScale = v; }));
      return;
    }
    if (tn === 'MissingScript') { body.appendChild(h('div', { class: 'insp-warn' }, `The associated script can not be loaded.\nPlease fix any compile errors and assign a valid script. (${c.data && c.data.script})`)); return; }
    if (tn === 'RectTransform') { this.rectTransformBody(go, c, body); return; }
    if (c instanceof MonoBehaviour) {
      const file = ed.project.ofType('MonoScript').find(f => f.path.endsWith('/' + T.name + '.cs')) || ed.project.ofType('MonoScript').find(f => (T.$meta && T.$meta.file) === f.path);
      body.appendChild(this.row('Script', h('div', { class: 'objref', onclick: () => file && ed.openScript(file.path) }, h('span', { html: icon('script') }), h('span', { class: 't' }, T.name))));
      for (const f of (T.$meta ? T.$meta.fields : [])) { if (f.hidden) continue; if (f.header) body.appendChild(h('div', { class: 'insp-header-line' }, f.header)); body.appendChild(this.valueField(f.label, f.type, () => c[f.name], (v) => { c[f.name] = v; }, f)); }
      return;
    }
    for (const f of T.schema || []) {
      if (f.show && !f.show(c)) continue;
      if (f.header) body.appendChild(h('div', { class: 'insp-header-line' }, f.header));
      if (f.t === 'constraints') { body.appendChild(this.constraintsField(c)); continue; }
      if (f.t === 'clip') { body.appendChild(this.clipField(c, f)); continue; }
      body.appendChild(this.valueField(f.label || nicify(f.n), f.t, () => c[f.n], (v) => { c[f.n] = v; if (f.rebuild !== false && (f.t === 'enum' || f.t === 'bool')) setTimeout(() => this.refresh(), 0); }, { ...f, enumValues: f.t === 'enum' ? f.o : null, labels: f.labels, range: f.range }));
    }
    if (tn === 'Canvas') body.appendChild(h('div', { class: 'lbl', style: { padding: '4px 0' } }, 'UI shows in the Game view. Screen Space - Overlay is used on mobile.'));
    if (tn === 'Animator' || tn === 'Animation') { const mdl = c.model && c.model(); body.appendChild(h('div', { class: 'lbl' }, mdl ? `Clips: ${mdl.clips.map(x => x.name).join(', ') || 'none'}` : 'Add this to a GameObject with an imported model (MeshRenderer) to play its clips.')); }
  }
  row(label, ...vals) { return h('div', { class: 'field' }, h('span', { class: 'fl', title: label }, label), h('div', { class: 'fv' }, ...vals)); }

  /* ------------------------------------------------------------ field widgets */
  valueField(label, type, get, set, opts = {}) {
    const ed = this.ed; const commit = (v, noUndo) => { if (!noUndo) ed.recordUndo(label); set(v); this.changed(); ed.sceneView && ed.sceneView.rebuildSelection(); };
    if (!type) return this.row(label, h('span', { class: 'lbl' }, '?'));
    const elemT = type.endsWith('[]') ? type.slice(0, -2) : (/^List<(.*)>$/.exec(type) || [])[1];
    if (elemT) return this.listField(label, type, elemT, get, set, opts);
    if (opts.enumValues && type !== 'enum' && !PRIMS.has(type)) type = 'enum';
    switch (type) {
      case 'float': case 'double': case 'int': case 'long': case 'short': case 'byte': case 'uint': {
        const isInt = !/float|double/.test(type);
        if (opts.range) {
          const rng = h('input', { type: 'range', min: opts.range[0], max: opts.range[1], step: isInt ? 1 : (opts.range[1] - opts.range[0]) / 200, value: get(), style: { flex: 1, minWidth: 0 }, oninput: () => { num.value = rng.value; commit(+rng.value, true); } });
          const num = h('input', { class: 'inp num', type: 'number', value: fmt(get()), style: { width: '64px', flex: 'none' }, onchange: () => { commit(isInt ? Math.round(+num.value) : +num.value); rng.value = num.value; } });
          this.updaters.push(() => { if (document.activeElement !== num) { num.value = fmt(get()); rng.value = get(); } });
          return this.row(label, rng, num);
        }
        const num = h('input', { class: 'inp num', type: 'text', inputmode: 'decimal', value: fmt(get()), onchange: () => { let v = evalNum(num.value); if (v === null) { num.value = fmt(get()); return; } if (isInt) v = Math.round(v); if (opts.min !== undefined) v = Math.max(opts.min, v); commit(v); num.value = fmt(get()); } });
        this.updaters.push(() => { if (document.activeElement !== num) num.value = fmt(get()); });
        const r = this.row(label, num); this.scrub(r.querySelector('.fl'), () => +get() || 0, (v) => { if (isInt) v = Math.round(v); if (opts.min !== undefined) v = Math.max(opts.min, v); set(v); num.value = fmt(v); this.changed(); }, isInt);
        return r;
      }
      case 'bool': { const cb = h('input', { type: 'checkbox', class: 'chk', checked: !!get(), onchange: () => commit(cb.checked) }); this.updaters.push(() => { cb.checked = !!get(); }); return this.row(label, cb); }
      case 'string': case 'char': { const i = h('input', { class: 'inp', value: get() ?? '', onchange: () => commit(i.value) }); this.updaters.push(() => { if (document.activeElement !== i) i.value = get() ?? ''; }); return this.row(label, i); }
      case 'text': { const ta = h('textarea', { class: 'inp', rows: 3, value: get() ?? '', oninput: debounce(() => commit(ta.value, true), 250) }); ta.value = get() ?? ''; const f = h('div', { class: 'field wide' }, h('span', { class: 'fl' }, label), ta); this.updaters.push(() => { if (document.activeElement !== ta) ta.value = get() ?? ''; }); return f; }
      case 'enum': {
        let vals = opts.enumValues || []; let labels = opts.labels || vals.map(v => nicify(String(v)));
        const rtEnum = opts.type && ed.engine.scriptClasses[opts.type];
        if (rtEnum && typeof rtEnum === 'object' && rtEnum.$enumName) { const ents = Object.entries(rtEnum); vals = ents.map(e => e[1]); labels = ents.map(e => nicify(e[0])); }
        const cur = get(); const isNumeric = typeof cur === 'number' && typeof vals[0] !== 'number';
        const s = h('select', { class: 'sel', onchange: () => commit(isNumeric ? +s.value : (typeof vals[0] === 'number' ? +s.value : s.value)) }, ...vals.map((v, i) => h('option', { value: isNumeric ? i : v, selected: isNumeric ? i === cur : v === cur }, labels[i] ?? String(v))));
        this.updaters.push(() => { if (document.activeElement !== s) s.value = String(get()); });
        return this.row(label, s);
      }
      case 'Vector3': case 'Vector3Int': return this.vecField(label, 3, get, (v) => commit(v, true), type.endsWith('Int'));
      case 'Vector2': case 'Vector2Int': return this.vecField(label, 2, get, (v) => commit(v, true), type.endsWith('Int'));
      case 'Vector4': case 'Quaternion': return this.vecField(label, 4, get, (v) => commit(type === 'Quaternion' ? new Quaternion(v.x, v.y, v.z, v.w) : v, true));
      case 'Rect': {
        const g = () => { const r = get() || new Rect(); return { x: r.x, y: r.y, z: r.width, w: r.height }; };
        return this.vecField(label, 4, g, (v) => commit(new Rect(v.x, v.y, v.z, v.w), true), false, ['X', 'Y', 'W', 'H']);
      }
      case 'Color': case 'Color32': return this.colorField(label, get, (v) => commit(v, true));
      case 'UnityEvent': return this.eventField(label, get);
      case 'LayerMask': return this.layerMaskField(label, get, (v) => commit(v));
      case 'AnimationCurve': case 'Gradient': return this.row(label, h('span', { class: 'lbl' }, '(not editable on mobile yet)'));
    }
    const meta = ed.engine.scriptClasses[type] && ed.engine.scriptClasses[type].$meta;
    if (meta && meta.serializable && !meta.mono) return this.classField(label, type, get, set, meta);
    return this.objectField(label, type, get, (v) => commit(v));
  }
  scrub(lbl, get, set, isInt) {
    if (!lbl) return; let sx = 0, base = 0, active = false, id = null;
    lbl.addEventListener('pointerdown', (e) => { sx = e.clientX; base = get(); active = false; id = e.pointerId; lbl.setPointerCapture(id); });
    lbl.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; const dx = e.clientX - sx; if (!active && Math.abs(dx) > 6) { active = true; this.ed.recordUndo('Drag'); } if (active) { const step = isInt ? 0.1 : Math.max(0.01, Math.abs(base) * 0.01); set(base + dx * step); } });
    const up = () => { id = null; if (active) this.ed.sceneView && this.ed.sceneView.rebuildSelection(); };
    lbl.addEventListener('pointerup', up); lbl.addEventListener('pointercancel', up);
  }
  vecField(label, n, get, set, isInt, names) {
    const keys = ['x', 'y', 'z', 'w'].slice(0, n); const N = names || ['X', 'Y', 'Z', 'W'];
    const inputs = {};
    const read = () => { const v = get() || {}; return keys.map(k => v[k] ?? 0); };
    const write = (vals) => { const V = n === 2 ? new Vector2(vals[0], vals[1]) : n === 3 ? new Vector3(vals[0], vals[1], vals[2]) : { x: vals[0], y: vals[1], z: vals[2], w: vals[3] }; set(V); this.changed(); };
    const box = h('div', { class: 'vec' });
    keys.forEach((k, i) => {
      const inp = h('input', { type: 'text', inputmode: 'decimal', value: fmt(read()[i]), onchange: () => { const v = evalNum(inp.value); if (v === null) { inp.value = fmt(read()[i]); return; } this.ed.recordUndo(label); const vals = read(); vals[i] = isInt ? Math.round(v) : v; write(vals); this.ed.sceneView && this.ed.sceneView.rebuildSelection(); } });
      const b = h('b', {}, N[i]); inputs[k] = inp;
      const ax = h('div', { class: 'ax ax-' + k }, b, inp); box.appendChild(ax);
      this.scrub(b, () => read()[i], (v) => { const vals = read(); vals[i] = isInt ? Math.round(v) : v; write(vals); inp.value = fmt(vals[i]); }, isInt);
    });
    this.updaters.push(() => { const vals = read(); keys.forEach((k, i) => { if (document.activeElement !== inputs[k]) inputs[k].value = fmt(vals[i]); }); });
    return this.row(label, box);
  }
  colorField(label, get, set) {
    const sw = h('div'); const al = h('div', { class: 'alpha' });
    const paint = () => { const c = get() || Color.white; sw.style.background = `rgb(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)})`; al.style.width = (c.a * 100) + '%'; };
    paint(); this.updaters.push(paint);
    const field = h('div', { class: 'color-field', onclick: () => { this.ed.recordUndo(label); colorPicker(get() || Color.white, (c) => { set(c); paint(); this.changed(); }); } }, sw, h('div', { class: 'alpha-bg' }), al);
    return this.row(label, field);
  }
  layerMaskField(label, get, set) {
    const layers = this.ed.engine.settings.layers; const v = get() ?? -1;
    const text = v === -1 ? 'Everything' : v === 0 ? 'Nothing' : layers.filter((l, i) => l && (v & (1 << i))).join(', ') || 'Mixed';
    return this.row(label, h('button', { class: 'btn small', style: { flex: 1 }, onclick: (e) => menuAt(e.currentTarget, [{ label: 'Nothing', action: () => set(0) }, { label: 'Everything', action: () => set(-1) }, { sep: true }, ...layers.map((l, i) => l ? { label: l, checked: v !== 0 && !!(v & (1 << i)), action: () => set((v === -1 ? -1 : v) ^ (1 << i)) } : null)]) }, text));
  }
  objectField(label, type, get, set) {
    const ed = this.ed; const t = h('span', { class: 't' }); const ic = h('span'); const box = h('div', { class: 'objref' }, ic, t, h('div', { class: 'pick', html: icon('picker') }));
    const paint = () => { const v = get(); box.classList.toggle('none', !v); t.textContent = v ? describeRef(v, type) : `None (${nicify(type)})`; ic.innerHTML = v ? icon(refIcon(v, type)) : ''; };
    paint(); this.updaters.push(paint);
    box.addEventListener('click', async (e) => {
      if (e.target.closest('.pick') || !get()) { const v = await this.pickObject(type, get()); if (v !== undefined) { set(v); paint(); } return; }
      const v = get(); if (v instanceof GameObject || v instanceof Component) { const g = v instanceof GameObject ? v : v.gameObject; if (g.$template && g.$prefabGuid) ed.selectAssetByGuid(g.$prefabGuid); else ed.select(g); } else if (v && v.$guid) ed.selectAssetByGuid(v.$guid);
    });
    return this.row(label, box);
  }
  async pickObject(type, current) {
    const ed = this.ed; const eng = ed.engine;
    const assetType = ASSET_REF[type];
    const items = [{ label: 'None', value: null, icon: 'close' }];
    if (assetType) {
      if (type === 'Material') items.push({ label: 'Default-Material', value: Assets.defaultMaterial(), icon: 'material', sub: 'Built-in' });
      if (type === 'Mesh') for (const p of Assets.PRIMITIVES) items.push({ label: p, value: Assets.builtinMesh(p), icon: 'model', sub: 'Built-in' });
      for (const f of ed.project.ofType(assetType)) items.push({ label: f.path.split('/').pop(), sub: f.path.replace(/\/[^/]+$/, ''), icon: refIcon(null, type), guid: f.guid, asset: true });
    } else {
      const T = eng.typeByName(type) || (eng.scriptClasses[type]);
      const isGO = type === 'GameObject', isTr = type === 'Transform';
      for (const g of eng.allObjects()) {
        if (isGO) items.push({ label: g.name, value: g, icon: 'cube', sub: 'Scene' });
        else if (isTr) items.push({ label: g.name, value: g.transform, icon: 'move', sub: 'Scene' });
        else if (T) { const c = g.GetComponent(T); if (c) items.push({ label: g.name, value: c, icon: 'cube', sub: 'Scene' }); }
        else if (type && type.startsWith('I')) { for (const c of g.components) if (c.constructor.$interfaces && c.constructor.$interfaces.includes(type)) { items.push({ label: g.name, value: c, icon: 'script', sub: 'Scene' }); break; } }
      }
      if (isGO || T || isTr) for (const f of ed.project.ofType('Prefab')) items.push({ label: f.path.split('/').pop().replace(/\.prefab$/, ''), sub: 'Prefab', icon: 'prefab', guid: f.guid, prefab: true });
      if (isGO) for (const f of ed.project.ofType('Model')) items.push({ label: f.path.split('/').pop(), sub: 'Model', icon: 'model', guid: f.guid, model: true });
    }
    const pick = await pickList(`Select ${nicify(type)}`, items);
    if (pick === undefined) return undefined;
    if (!pick || pick.value !== undefined && !pick.guid) return pick ? pick.value : null;
    const obj = await eng.assets.load(pick.guid);
    if (pick.prefab) { await eng.assets.preloadDeep(obj.$prefabData); const tpl = eng.prefabTemplate(pick.guid); if (type === 'GameObject') return tpl; if (type === 'Transform') return tpl.transform; return tpl.GetComponent(eng.typeByName(type)); }
    if (pick.model) return eng.modelTemplate(pick.guid);
    if (type === 'Sprite' && obj) return obj.sprite;
    if (type === 'Mesh' && obj) return obj.mesh;
    return obj;
  }
  listField(label, type, elemT, get, set, opts) {
    const ed = this.ed; const box = h('div', { class: 'list-box' });
    const isList = type.startsWith('List<');
    const arr = () => { let a = get(); if (!a) { a = isList ? new List() : []; set(a); } return a; };
    const size = h('input', { class: 'inp num', type: 'number', style: { width: '70px' }, value: arr().length, onchange: () => { ed.recordUndo('Resize'); const a = arr(); const n = Math.max(0, Math.round(+size.value)); const last = a[a.length - 1]; while (a.length < n) a.push(last && last.$struct ? last.clone() : last !== undefined && typeof last !== 'object' ? last : defaultOf(elemT)); a.length = n; this.changed(); render(); } });
    const render = () => {
      box.innerHTML = ''; const a = arr();
      a.forEach((_, i) => { const el = this.valueField('Element ' + i, elemT, () => arr()[i], (v) => { arr()[i] = v; }, { enumValues: opts.enumValues }); box.appendChild(el); });
      box.appendChild(h('div', { class: 'row', style: { justifyContent: 'flex-end' } }, h('button', { class: 'icon-btn', html: icon('plus'), onclick: () => { ed.recordUndo('Add'); const a2 = arr(); const last = a2[a2.length - 1]; a2.push(last && last.$struct ? last.clone() : typeof last === 'number' || typeof last === 'string' || typeof last === 'boolean' ? last : defaultOf(elemT)); size.value = a2.length; this.changed(); render(); } }), h('button', { class: 'icon-btn', html: icon('trash'), onclick: () => { ed.recordUndo('Remove'); const a2 = arr(); a2.pop(); size.value = a2.length; this.changed(); render(); } })));
    };
    render();
    const key = 'list:' + label; const open = this.open.get(key) ?? true;
    const wrap = h('div', { class: 'col', style: { gap: '3px' } }, h('div', { class: 'field' }, h('span', { class: 'fl', onclick: () => { const o = box.classList.toggle('hidden'); this.open.set(key, !o); } }, '▸ ' + label), h('div', { class: 'fv' }, h('span', { class: 'lbl' }, 'Size'), size)), box);
    if (!open) box.classList.add('hidden');
    return wrap;
  }
  classField(label, type, get, set, meta) {
    const box = h('div', { class: 'list-box' });
    let v = get(); if (!v) { const C = this.ed.engine.scriptClasses[type]; v = new C(); set(v); }
    for (const f of meta.fields) box.appendChild(this.valueField(f.label, f.type, () => get()[f.name], (x) => { get()[f.name] = x; }, f));
    return h('div', { class: 'col', style: { gap: '3px' } }, h('div', { class: 'lbl' }, label), box);
  }
  constraintsField(c) {
    const bit = (b) => !!(c.constraints & b);
    const cb = (b) => { const i = h('input', { type: 'checkbox', class: 'chk', checked: bit(b), onchange: () => { c.constraints = i.checked ? c.constraints | b : c.constraints & ~b; this.changed(); } }); return i; };
    return h('div', { class: 'col', style: { gap: '2px' } }, h('div', { class: 'lbl' }, 'Constraints'), this.row('Freeze Position', h('span', { class: 'lbl' }, 'X'), cb(2), h('span', { class: 'lbl' }, 'Y'), cb(4), h('span', { class: 'lbl' }, 'Z'), cb(8)), this.row('Freeze Rotation', h('span', { class: 'lbl' }, 'X'), cb(16), h('span', { class: 'lbl' }, 'Y'), cb(32), h('span', { class: 'lbl' }, 'Z'), cb(64)));
  }
  clipField(c, f) {
    const mdl = c.model && c.model(); const names = mdl ? mdl.clips.map(x => x.name) : [];
    const s = h('select', { class: 'sel', onchange: () => { c[f.n] = s.value; this.changed(); } }, h('option', { value: '' }, 'None'), ...names.map(n => h('option', { value: n, selected: c[f.n] === n }, n)));
    if (c[f.n] && !names.includes(c[f.n])) s.appendChild(h('option', { value: c[f.n], selected: true }, c[f.n]));
    return this.row(f.label, s);
  }
  eventField(label, get) {
    const ed = this.ed; const ev = get(); if (!ev) return this.row(label, h('span', { class: 'lbl' }, 'null'));
    const box = h('div', { class: 'event-box' }, h('div', { class: 'event-head' }, label));
    const list = h('div'); box.appendChild(list);
    const render = () => {
      list.innerHTML = '';
      ev.$persistent.forEach((p, i) => {
        const target = ed.engine.resolveRef(p.target);
        const tf = this.objectField('Object', 'GameObject', () => ed.engine.resolveRef(p.target), (g) => { p.target = g ? (g.gameObject || g).$sid : null; p.method = ''; p.component = ''; this.changed(); render(); });
        const fnSel = h('select', { class: 'sel', onchange: () => { const [comp, method, mode] = fnSel.value.split('|'); Object.assign(p, { component: comp, method, mode, arg: mode === 'bool' ? true : mode === 'string' ? '' : mode === 'void' ? undefined : 0 }); this.changed(); render(); } }, h('option', { value: '||' }, 'No Function'));
        if (target) for (const opt of methodOptions(target, ed)) fnSel.appendChild(h('option', { value: `${opt.comp}|${opt.method}|${opt.mode}`, selected: p.component === opt.comp && p.method === opt.method }, `${opt.comp} › ${opt.label}`));
        const row = h('div', { class: 'event-row' }, tf, fnSel);
        if (p.mode && p.mode !== 'void') row.appendChild(this.valueField('Argument', p.mode === 'bool' ? 'bool' : p.mode === 'string' ? 'string' : p.mode === 'int' ? 'int' : 'float', () => p.arg, (v) => { p.arg = v; }));
        list.appendChild(row);
      });
    };
    render();
    box.appendChild(h('div', { class: 'event-foot' }, h('button', { class: 'icon-btn', html: icon('plus'), onclick: () => { ev.$persistent.push({ target: null, component: '', method: '', mode: 'void' }); this.changed(); render(); } }), h('button', { class: 'icon-btn', html: icon('trash'), onclick: () => { ev.$persistent.pop(); this.changed(); render(); } })));
    return h('div', { class: 'field wide' }, box);
  }
  rectTransformBody(go, c, body) {
    const ed = this.ed;
    const presetBtn = h('button', { class: 'btn small', onclick: () => anchorPresets(c, () => { this.changed(); this.refresh(); }) }, 'Anchor Presets');
    body.append(this.row('', presetBtn),
      this.vecField('Pos', 2, () => c.anchoredPosition, v => { c.anchoredPosition = v; }),
      this.vecField('Width / Height', 2, () => c.sizeDelta, v => { c.sizeDelta = v; }, false, ['W', 'H']),
      this.vecField('Anchors Min', 2, () => c.anchorMin, v => { c.anchorMin = v; }),
      this.vecField('Anchors Max', 2, () => c.anchorMax, v => { c.anchorMax = v; }),
      this.vecField('Pivot', 2, () => c.pivot, v => { c.pivot = v; }),
      this.vecField('Rotation', 3, () => go.transform.localEulerAngles, v => { go.transform.localEulerAngles = v; }),
      this.vecField('Scale', 3, () => go.transform.localScale, v => { go.transform.localScale = v; }));
  }

  /* ------------------------------------------------------------ add component */
  async addComponentDialog(go) {
    const ed = this.ed;
    const cats = {};
    for (const [n, T] of ComponentTypes) if (T.$menu) { const [cat, label] = T.$menu.split('/'); (cats[cat] ||= []).push({ label, value: n }); }
    const scripts = Object.values(ed.engine.scriptClasses).filter(C => C.$meta && C.$meta.mono).map(C => ({ label: nicify(C.name), value: 'script:' + C.name }));
    const order = ['Mesh', 'Physics', 'Physics 2D', 'Rendering', 'Effects', 'Audio', 'UI', 'Layout', 'Miscellaneous', 'Navigation'];
    const search = h('input', { class: 'inp', placeholder: 'Search', autofocus: true });
    const listEl = h('div', { class: 'picker-list' });
    let path = null;
    const render = () => {
      listEl.innerHTML = ''; const q = search.value.trim().toLowerCase();
      const pickVal = (v) => { closeDlg(v); };
      if (q) {
        const all = [...Object.values(cats).flat(), ...scripts].filter(i => i.label.toLowerCase().includes(q));
        for (const i of all) listEl.appendChild(h('div', { class: 'picker-item', onclick: () => pickVal(i.value) }, h('span', { html: icon(i.value.startsWith('script:') ? 'script' : 'cube') }), i.label));
        listEl.appendChild(h('div', { class: 'picker-item', onclick: () => pickVal('new:' + search.value.trim()) }, h('span', { html: icon('plus') }), `New script "${search.value.trim().replace(/\W/g, '')}"`));
        return;
      }
      if (path) {
        listEl.appendChild(h('div', { class: 'picker-item', onclick: () => { path = null; render(); } }, h('span', { html: icon('back') }), h('b', {}, path)));
        const items = path === 'Scripts' ? scripts : cats[path] || [];
        for (const i of items) listEl.appendChild(h('div', { class: 'picker-item', onclick: () => pickVal(i.value) }, h('span', { html: icon(path === 'Scripts' ? 'script' : 'cube') }), i.label));
        if (path === 'Scripts' && !items.length) listEl.appendChild(h('div', { class: 'insp-msg' }, 'No scripts yet.'));
        return;
      }
      for (const c of [...order.filter(o => cats[o]), 'Scripts']) listEl.appendChild(h('div', { class: 'picker-item', onclick: () => { path = c; render(); } }, h('span', { html: icon(c === 'Scripts' ? 'script' : c.startsWith('Physics') ? 'physics' : c === 'UI' ? 'ui' : c === 'Audio' ? 'audio' : c === 'Effects' ? 'particles' : c === 'Rendering' ? 'camera' : 'cube') }), c, h('span', { class: 'sub', html: icon('chevron') })));
      listEl.appendChild(h('div', { class: 'picker-item', onclick: () => pickVal('new:') }, h('span', { html: icon('plus') }), 'New script'));
    };
    search.addEventListener('input', render); render();
    let closeDlg;
    const v = await modal('Add Component', h('div', { class: 'col' }, search, listEl), [], { onOpen: (d, close) => { closeDlg = close; } });
    if (!v) return;
    if (v.startsWith('new:')) { const name = (v.slice(4) || await prompt('New Script', 'NewBehaviourScript', 'Class name')); if (name) await ed.createScriptAndAdd(go, name.replace(/\W/g, '')); return; }
    ed.recordUndo('Add Component');
    const T = v.startsWith('script:') ? ed.engine.scriptClasses[v.slice(7)] : ComponentTypes.get(v);
    const c = ed.engine.addComponent(go, T); if (c) ed.afterAddComponent(go, c);
    this.changed(); this.refresh(); ed.sceneView.rebuildSelection(); ed.sceneView.rebuildIcons();
  }

  /* ------------------------------------------------------------ assets */
  assetInspector(f) {
    const ed = this.ed; const root = h('div', { class: 'insp' });
    const name = f.path.split('/').pop();
    root.appendChild(h('div', { class: 'insp-head' }, h('div', { class: 'row' }, h('span', { html: icon(fileIcon(f)) }), h('b', { class: 'grow' }, name), h('span', { class: 'lbl' }, f.type === 'MonoScript' ? 'C# Script' : nicify(f.type)))));
    const body = h('div', { class: 'comp-body' }); root.appendChild(body); this.host.appendChild(root);
    const btns = (...b) => body.appendChild(h('div', { class: 'row', style: { flexWrap: 'wrap', margin: '6px 0' } }, ...b));
    switch (f.type) {
      case 'Folder': body.appendChild(h('div', { class: 'lbl' }, f.path)); break;
      case 'Scene': btns(h('button', { class: 'btn primary', onclick: () => ed.openScene(f.path) }, 'Open Scene'), h('button', { class: 'btn', onclick: () => ed.addSceneToBuild(f.path) }, 'Add to Build')); break;
      case 'MonoScript': { btns(h('button', { class: 'btn primary', onclick: () => ed.openScript(f.path) }, 'Open')); const pre = h('div', { class: 'code-preview' }); body.appendChild(pre); ed.project.readText(f.path).then(t => pre.textContent = t || ''); break; }
      case 'TextAsset': { const pre = h('div', { class: 'code-preview' }); body.appendChild(pre); ed.project.readText(f.path).then(t => pre.textContent = (t || '').slice(0, 20000)); break; }
      case 'Prefab': btns(h('button', { class: 'btn primary', onclick: () => ed.openPrefab(f.guid) }, 'Open Prefab'), h('button', { class: 'btn', onclick: () => ed.instantiateAsset(f) }, 'Add to Scene')); break;
      case 'Model': {
        btns(h('button', { class: 'btn primary', onclick: () => ed.instantiateAsset(f) }, 'Add to Scene'));
        const im = f.meta.import ||= {};
        body.appendChild(this.valueField('Scale Factor', 'float', () => im.scaleFactor ?? 1, async (v) => { im.scaleFactor = v; await ed.project.writeMeta(f.path); ed.reimport(f); }));
        ed.engine.assets.load(f.guid).then(m => { if (m) body.appendChild(h('div', { class: 'lbl', style: { marginTop: '6px' } }, `Animation clips: ${m.clips.map(c => c.name).join(', ') || 'none'}`)); });
        break;
      }
      case 'Texture2D': {
        const im = f.meta.import ||= {};
        const save = async () => { await ed.project.writeMeta(f.path); ed.reimport(f); };
        body.appendChild(this.valueField('Texture Type', 'enum', () => im.textureType || 'Default', (v) => { im.textureType = v; save(); }, { enumValues: ['Default', 'Sprite'], labels: ['Default', 'Sprite (2D and UI)'] }));
        body.appendChild(this.valueField('Pixels Per Unit', 'float', () => im.pixelsPerUnit ?? 100, (v) => { im.pixelsPerUnit = v; save(); }));
        body.appendChild(this.valueField('Pivot', 'Vector2', () => new Vector2(...(im.pivot || [0.5, 0.5])), (v) => { im.pivot = [v.x, v.y]; save(); }));
        body.appendChild(this.valueField('Filter Mode', 'enum', () => im.filterMode || 'Bilinear', (v) => { im.filterMode = v; save(); }, { enumValues: ['Point', 'Bilinear'], labels: ['Point (no filter)', 'Bilinear'] }));
        body.appendChild(this.valueField('Wrap Mode', 'enum', () => im.wrapMode || 'Repeat', (v) => { im.wrapMode = v; save(); }, { enumValues: ['Repeat', 'Clamp'] }));
        const img = h('img', { src: ed.project.url(f.path) }); const info = h('div', { class: 'lbl' });
        img.onload = () => info.textContent = `${img.naturalWidth} x ${img.naturalHeight}`;
        root.appendChild(h('div', { class: 'asset-preview' }, h('div', { class: 'col', style: { alignItems: 'center' } }, img, info)));
        break;
      }
      case 'AudioClip': {
        let src = null;
        btns(h('button', { class: 'btn', html: icon('play') + ' Play', onclick: async () => { const clip = await ed.engine.assets.load(f.guid); const ac = ed.engine.assets.audio(); if (!clip || !ac) return; ac.resume(); if (src) try { src.stop(); } catch {} src = ac.createBufferSource(); src.buffer = clip.buffer; src.connect(ac.destination); src.start(); } }), h('button', { class: 'btn', html: icon('stop') + ' Stop', onclick: () => { if (src) try { src.stop(); } catch {} } }));
        ed.engine.assets.load(f.guid).then(c => { if (c) body.appendChild(h('div', { class: 'lbl' }, `Length: ${c.length.toFixed(2)} s, ${c.channels} channel(s), ${c.frequency} Hz`)); });
        break;
      }
      case 'Material': ed.engine.assets.load(f.guid).then(m => { if (m) root.appendChild(this.materialBlock(m, true)); }); break;
      case 'PhysicMaterial': ed.engine.assets.load(f.guid).then(pm => {
        if (!pm) return; const save = debounce(() => ed.project.writeText(f.path, JSON.stringify({ dynamicFriction: pm.dynamicFriction, staticFriction: pm.staticFriction, bounciness: pm.bounciness }, null, 2)), 300);
        for (const k of ['dynamicFriction', 'staticFriction', 'bounciness']) body.appendChild(this.valueField(nicify(k), 'float', () => pm[k], (v) => { pm[k] = v; save(); }, k === 'bounciness' ? { range: [0, 1] } : {}));
      }); break;
      case 'AnimatorController': btns(h('button', { class: 'btn primary', onclick: () => ed.openAnimator(f) }, 'Open Animator')); break;
      case 'Font': body.appendChild(h('div', { class: 'lbl' }, 'Use this font in Text components (Font field).')); break;
      default: body.appendChild(h('div', { class: 'lbl' }, f.path));
    }
  }
  materialBlock(m, expanded) {
    const ed = this.ed; const f = ed.project.byGuid(m.$guid); const d = m.data;
    const save = debounce(() => { if (f) ed.project.writeText(f.path, JSON.stringify(d, null, 2)); }, 300);
    const upd = () => { m.rebuild(); save(); };
    const key = 'mat:' + m.$guid; const isOpen = expanded || (this.open.get(key) ?? false);
    const body = h('div', { class: 'comp-body' });
    const block = h('div', { class: 'comp' + (isOpen ? '' : ' closed') }, h('div', { class: 'comp-head', onclick: () => { const o = block.classList.toggle('closed'); this.open.set(key, !o); } }, h('span', { class: 'hr-arrow' + (isOpen ? ' open' : ''), html: icon('chevron') }), h('span', { html: icon('material') }), h('span', { class: 'comp-title' }, m.name + ' (Material)')), body);
    const texField = (label, key2) => this.objectField(label, 'Texture2D', () => (d[key2] ? ed.engine.assets.getLoaded(d[key2]) : null), (t) => { d[key2] = t && t.$guid || null; if (t) m.texObjs[key2] = t; else delete m.texObjs[key2]; upd(); });
    body.append(
      this.valueField('Shader', 'enum', () => d.shader, (v) => { d.shader = v; upd(); this.refresh(); }, { enumValues: Assets.SHADERS }),
      d.shader === 'Standard' ? this.valueField('Rendering Mode', 'enum', () => d.renderingMode, (v) => { d.renderingMode = v; upd(); }, { enumValues: ['Opaque', 'Cutout', 'Fade', 'Transparent'] }) : null,
      texField('Albedo', 'mainTex'), this.colorField('Color', () => Color.fromArray(d.color), (c) => { d.color = [c.r, c.g, c.b, c.a]; upd(); }));
    if (d.shader === 'Standard') body.append(
      this.valueField('Metallic', 'float', () => d.metallic, (v) => { d.metallic = v; upd(); }, { range: [0, 1] }),
      this.valueField('Smoothness', 'float', () => d.smoothness, (v) => { d.smoothness = v; upd(); }, { range: [0, 1] }),
      texField('Normal Map', 'normalMap'),
      this.valueField('Emission', 'bool', () => d.emission, (v) => { d.emission = v; upd(); this.refresh(); }),
      d.emission ? this.colorField('Emission Color', () => Color.fromArray(d.emissionColor), (c) => { d.emissionColor = [c.r, c.g, c.b, 1]; upd(); }) : null,
      d.renderingMode === 'Cutout' ? this.valueField('Alpha Cutoff', 'float', () => d.alphaCutoff, (v) => { d.alphaCutoff = v; upd(); }, { range: [0, 1] }) : null);
    body.append(
      this.vecField('Tiling', 2, () => new Vector2(...d.tiling), (v) => { d.tiling = [v.x, v.y]; upd(); }),
      this.vecField('Offset', 2, () => new Vector2(...d.offset), (v) => { d.offset = [v.x, v.y]; upd(); }),
      this.valueField('Double Sided', 'bool', () => d.doubleSided, (v) => { d.doubleSided = v; upd(); }));
    const c = d.color; const tex = d.mainTex && ed.project.byGuid(d.mainTex);
    body.appendChild(h('div', { class: 'asset-preview' }, h('div', { class: 'mat-swatch', style: { width: '96px', height: '96px', background: tex ? `url("${ed.project.url(tex.path)}") center/cover, rgb(${c[0] * 255},${c[1] * 255},${c[2] * 255})` : `rgb(${c[0] * 255},${c[1] * 255},${c[2] * 255})`, backgroundBlendMode: 'multiply' } })));
    return block;
  }
}

/* ------------------------------------------------------------ helpers */
function fmt(v) { if (typeof v !== 'number' || !isFinite(v)) return String(v ?? 0); const r = Math.round(v * 10000) / 10000; return String(Math.abs(r) < 1e-9 ? 0 : r); }
function evalNum(s) { s = String(s).trim(); if (/^[-+*/().\d\se]+$/.test(s)) { try { const v = Function('"use strict";return (' + s + ')')(); return typeof v === 'number' && isFinite(v) ? v : null; } catch { return null; } } const v = parseFloat(s); return isFinite(v) ? v : null; }
function defaultOf(t) { if (/^(float|double|int|long|short|byte)$/.test(t)) return 0; if (t === 'bool') return false; if (t === 'string') return ''; if (t === 'Vector3') return new Vector3(); if (t === 'Vector2') return new Vector2(); if (t === 'Color') return Color.white; return null; }
export function fileIcon(f) { return { Folder: 'folder', MonoScript: 'script', Scene: 'scene', Prefab: 'prefab', Material: 'material', Texture2D: 'texture', Model: 'model', AudioClip: 'audio', TextAsset: 'text', Font: 'font', AnimatorController: 'anim', PhysicMaterial: 'physics' }[f.type] || 'text'; }
function refIcon(v, type) { if (type === 'GameObject') return v && v.$template ? 'prefab' : 'cube'; if (type === 'Transform') return 'move'; if (type === 'Material') return 'material'; if (type === 'AudioClip') return 'audio'; if (/Texture|Sprite/.test(type)) return 'texture'; if (type === 'Mesh') return 'model'; return 'cube'; }
function describeRef(v, type) { if (v instanceof GameObject) return v.name; if (v instanceof Component) return `${v.gameObject.name} (${nicify(v.constructor.$typeName || v.constructor.name)})`; if (v && v.name) return v.name; return String(v); }
function methodOptions(go, ed) {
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
export function pickList(title, items) {
  const search = h('input', { class: 'inp', placeholder: 'Search' });
  const list = h('div', { class: 'picker-list' }); let closeFn;
  const render = () => { list.innerHTML = ''; const q = search.value.toLowerCase(); for (const it of items) { if (q && !it.label.toLowerCase().includes(q)) continue; list.appendChild(h('div', { class: 'picker-item', onclick: () => closeFn(it) }, h('span', { html: icon(it.icon || 'cube') }), it.label, it.sub ? h('span', { class: 'sub' }, it.sub) : null)); } };
  search.addEventListener('input', render); render();
  return modal(title, h('div', { class: 'col' }, search, list), [], { onOpen: (d, close) => { closeFn = close; } }).then(v => v === null ? undefined : v);
}
export function colorPicker(start, onChange) {
  let { r, g, b, a } = start; let [hh, ss, vv] = rgb2hsv(r, g, b);
  const sv = h('canvas', { width: 240, height: 160, style: { width: '100%', height: '160px', borderRadius: '4px', touchAction: 'none' } });
  const hue = h('input', { type: 'range', min: 0, max: 360, value: hh * 360, style: { width: '100%' } });
  const alpha = h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: a, style: { width: '100%' } });
  const hex = h('input', { class: 'inp', value: toHex(r, g, b) }); const preview = h('div', { style: { height: '28px', borderRadius: '4px', border: '1px solid #111' } });
  const ch = ['R', 'G', 'B', 'A'].map(n => h('input', { class: 'inp num', type: 'number', style: { width: '62px' } }));
  const draw = () => {
    const c = sv.getContext('2d'); const W = sv.width, H = sv.height; const base = hsv2rgb(hh, 1, 1);
    const gx = c.createLinearGradient(0, 0, W, 0); gx.addColorStop(0, '#fff'); gx.addColorStop(1, `rgb(${base.map(x => x * 255).join(',')})`); c.fillStyle = gx; c.fillRect(0, 0, W, H);
    const gy = c.createLinearGradient(0, 0, 0, H); gy.addColorStop(0, 'rgba(0,0,0,0)'); gy.addColorStop(1, '#000'); c.fillStyle = gy; c.fillRect(0, 0, W, H);
    c.strokeStyle = vv > 0.5 ? '#000' : '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(ss * W, (1 - vv) * H, 7, 0, Math.PI * 2); c.stroke();
    [r, g, b] = hsv2rgb(hh, ss, vv); preview.style.background = `rgba(${r * 255},${g * 255},${b * 255},${a})`;
    if (document.activeElement !== hex) hex.value = toHex(r, g, b);
    [r, g, b, a].forEach((v, i) => { if (document.activeElement !== ch[i]) ch[i].value = Math.round(v * 255); });
    onChange(new Color(r, g, b, a));
  };
  const svSet = (e) => { const rc = sv.getBoundingClientRect(); ss = Math.min(1, Math.max(0, (e.clientX - rc.left) / rc.width)); vv = 1 - Math.min(1, Math.max(0, (e.clientY - rc.top) / rc.height)); draw(); };
  let down = false; sv.addEventListener('pointerdown', (e) => { down = true; sv.setPointerCapture(e.pointerId); svSet(e); }); sv.addEventListener('pointermove', (e) => { if (down) svSet(e); }); sv.addEventListener('pointerup', () => down = false);
  hue.oninput = () => { hh = +hue.value / 360; draw(); }; alpha.oninput = () => { a = +alpha.value; draw(); };
  hex.onchange = () => { const c = Color.fromHex(hex.value, a); [hh, ss, vv] = rgb2hsv(c.r, c.g, c.b); hue.value = hh * 360; draw(); };
  ch.forEach((inp, i) => inp.onchange = () => { const v = Math.max(0, Math.min(255, +inp.value)) / 255; if (i === 3) { a = v; alpha.value = a; } else { const cur = [r, g, b]; cur[i] = v; [hh, ss, vv] = rgb2hsv(...cur); hue.value = hh * 360; } draw(); });
  const body = h('div', { class: 'col' }, sv, h('div', { class: 'lbl' }, 'Hue'), hue, h('div', { class: 'lbl' }, 'Alpha'), alpha, h('div', { class: 'row' }, h('span', { class: 'lbl' }, 'Hex #'), hex), h('div', { class: 'row', style: { flexWrap: 'wrap' } }, ...ch.flatMap((c, i) => [h('span', { class: 'lbl' }, 'RGBA'[i]), c])), preview);
  modal('Color', body, [{ label: 'Done', primary: true }], { onOpen: () => draw() });
}
function rgb2hsv(r, g, b) { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h2 = 0; if (d) { if (mx === r) h2 = ((g - b) / d) % 6; else if (mx === g) h2 = (b - r) / d + 2; else h2 = (r - g) / d + 4; h2 /= 6; if (h2 < 0) h2 += 1; } return [h2, mx ? d / mx : 0, mx]; }
function hsv2rgb(h2, s, v) { const i = Math.floor(h2 * 6), f = h2 * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s); return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][((i % 6) + 6) % 6]; }
function toHex(r, g, b) { return [r, g, b].map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('').toUpperCase(); }
function anchorPresets(c, done) {
  const H = [0, 0.5, 1, 'stretch'], V = [1, 0.5, 0, 'stretch'];
  const grid = h('div', { class: 'anchor-grid' });
  for (const vy of V) for (const hx of H) {
    const cell = h('div', { class: 'anchor-cell', onclick: () => { const ax = hx === 'stretch' ? [0, 1] : [hx, hx], ay = vy === 'stretch' ? [0, 1] : [vy, vy]; c.anchorMin = new Vector2(ax[0], ay[0]); c.anchorMax = new Vector2(ax[1], ay[1]); c.pivot = new Vector2(hx === 'stretch' ? 0.5 : hx, vy === 'stretch' ? 0.5 : vy); if (hx === 'stretch' || vy === 'stretch') { const sd = c.sizeDelta; c.sizeDelta = new Vector2(hx === 'stretch' ? 0 : sd.x, vy === 'stretch' ? 0 : sd.y); } c.anchoredPosition = Vector2.zero; close(); done(); } });
    const bx = h('div', { class: 'box', style: { left: '14px', top: '14px', width: '26px', height: '26px' } }); cell.appendChild(bx);
    const px = hx === 'stretch' ? null : 14 + hx * 26, py = vy === 'stretch' ? null : 14 + (1 - vy) * 26;
    if (px !== null && py !== null) cell.appendChild(h('div', { class: 'dot', style: { left: px + 'px', top: py + 'px' } }));
    if (hx === 'stretch') cell.appendChild(h('div', { style: { position: 'absolute', left: '6px', right: '6px', top: '26px', height: '2px', background: '#e04848' } }));
    if (vy === 'stretch') cell.appendChild(h('div', { style: { position: 'absolute', top: '6px', bottom: '6px', left: '26px', width: '2px', background: '#e04848' } }));
    grid.appendChild(cell);
  }
  let close; modal('Anchor Presets', h('div', { class: 'col' }, h('div', { class: 'lbl' }, 'Columns: left, center, right, stretch. Rows: top, middle, bottom, stretch.'), grid), [], { onOpen: (d, cl) => { close = cl; } });
}
