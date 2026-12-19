// Hierarchy, Project window and Console panels.
import { h, icon, showMenu, menuAt, longPress, prompt, confirmDlg, toast, esc } from './ui-kit.js';
import { fileIcon } from './inspector.js';

/* ================================================================ Hierarchy */
export class Hierarchy {
  constructor(ed, host) { this.ed = ed; this.host = host; this.expanded = new Set(); this.filter = ''; this.build(); }
  build() {
    const ed = this.ed;
    this.search = h('input', { class: 'inp', placeholder: 'Search', oninput: () => { this.filter = this.search.value.toLowerCase(); this.render(); } });
    this.tool = h('div', { class: 'panel-tool' }, h('button', { class: 'icon-btn', html: icon('plus'), onclick: (e) => menuAt(e.currentTarget, ed.createMenu(null)) }), this.search);
    this.list = h('div', { class: 'panel-body', onclick: (e) => { if (e.target === this.list) ed.select(null); } });
    this.host.append(this.tool, this.list);
    longPress(this.list, (e) => { if (!e.target.closest('.hier-row')) showMenu(ed.createMenu(null), e.clientX, e.clientY); });
  }
  render() {
    const ed = this.ed; const eng = ed.engine; const sel = ed.selected;
    const scroll = this.list.scrollTop; this.list.innerHTML = '';
    const title = ed.prefabMode ? `Prefab: ${ed.prefabMode.name}` : (eng.sceneInfo.name || 'Untitled') + (ed.dirty ? '*' : '');
    this.list.appendChild(h('div', { class: 'hier-scene' }, h('span', { html: icon(ed.prefabMode ? 'prefab' : 'scene') }), h('span', { class: 'grow' }, title), h('button', { class: 'icon-btn', html: icon('more'), onclick: (e) => menuAt(e.currentTarget, ed.prefabMode ? [{ label: 'Save Prefab', action: () => ed.savePrefab() }, { label: 'Back to Scene', action: () => ed.closePrefab() }] : [{ label: 'Save Scene', shortcut: 'Ctrl+S', action: () => ed.saveScene() }, { label: 'Save Scene As...', action: () => ed.saveSceneAs() }, { label: 'New Scene', action: () => ed.newScene() }]) })));
    if (sel) for (let t = sel.transform._parent; t; t = t._parent) this.expanded.add(t.gameObject.$sid);
    const walk = (go, depth) => {
      if (go.$editorOnly) return;
      const kids = go.transform._children;
      const match = !this.filter || go.name.toLowerCase().includes(this.filter);
      if (match) this.list.appendChild(this.row(go, depth, kids.length > 0));
      if (this.filter || this.expanded.has(go.$sid)) for (const c of kids) walk(c.gameObject, this.filter ? 0 : depth + 1);
    };
    for (const r of eng.roots) walk(r, 0);
    this.list.scrollTop = scroll;
    const selRow = this.list.querySelector('.hier-row.sel'); if (selRow && this.scrollToSel) { selRow.scrollIntoView({ block: 'nearest' }); this.scrollToSel = false; }
  }
  row(go, depth, hasKids) {
    const ed = this.ed; const open = this.expanded.has(go.$sid);
    const arrow = h('span', { class: 'hr-arrow' + (open ? ' open' : ''), html: hasKids ? icon('chevron') : '', onclick: (e) => { e.stopPropagation(); if (open) this.expanded.delete(go.$sid); else this.expanded.add(go.$sid); this.render(); } });
    const r = h('div', { class: 'hier-row' + (ed.selected === go ? ' sel' : '') + (go.activeInHierarchy ? '' : ' inactive') + (go.$prefabGuid ? ' prefab' : ''), style: { paddingLeft: (depth * 14) + 'px' } },
      arrow, h('span', { class: 'hr-icon', html: icon(go.$prefabGuid ? 'prefab' : 'cube') }), h('span', { class: 'hr-name' }, go.name));
    r.$go = go;
    let lastTap = 0;
    r.addEventListener('click', () => { const now = Date.now(); if (now - lastTap < 350 && ed.selected === go) { ed.frameSelected(); } lastTap = now; ed.select(go); });
    longPress(r, (e) => { ed.select(go); showMenu(this.contextMenu(go), e.clientX, e.clientY, { title: go.name }); });
    this.dragSupport(r, go);
    return r;
  }
  contextMenu(go) {
    const ed = this.ed;
    return [
      { label: 'Rename', action: async () => { const n = await prompt('Rename', go.name); if (n !== null) { ed.recordUndo('Rename'); go.name = n; ed.markDirty(); ed.refreshAll(); } } },
      { label: 'Duplicate', shortcut: 'Ctrl+D', action: () => ed.duplicate() },
      { label: 'Delete', shortcut: 'Del', action: () => ed.deleteSelected() },
      { sep: true },
      { label: 'Create Empty Child', action: () => ed.createGO('Empty', go) },
      { label: 'Create Child', sub: () => ed.createMenu(go) },
      { label: 'Unparent', disabled: !go.transform.parent, action: () => { ed.recordUndo('Unparent'); go.transform.SetParent(null, true); ed.markDirty(); ed.refreshAll(); } },
      { label: 'Move Up', action: () => { ed.recordUndo('Reorder'); go.transform.SetSiblingIndex(go.transform.GetSiblingIndex() - 1); ed.markDirty(); this.render(); } },
      { label: 'Move Down', action: () => { ed.recordUndo('Reorder'); go.transform.SetSiblingIndex(go.transform.GetSiblingIndex() + 1); ed.markDirty(); this.render(); } },
      { sep: true },
      { label: 'Create Prefab', action: () => ed.createPrefab(go) },
      go.$prefabGuid ? { label: 'Prefab', sub: [{ label: 'Open Prefab', action: () => ed.openPrefab(go.$prefabGuid) }, { label: 'Apply Overrides', action: () => ed.applyPrefab(go) }, { label: 'Revert Overrides', action: () => ed.revertPrefab(go) }, { label: 'Unpack', action: () => { go.$prefabGuid = null; ed.markDirty(); this.render(); } }] } : null,
      { label: 'Frame Selected', shortcut: 'F', action: () => ed.frameSelected() },
      { label: 'Align With View', action: () => { ed.recordUndo('Align'); ed.sceneView.alignWithView(go); ed.markDirty(); ed.refreshInspector(); } },
      { label: 'Copy', action: () => ed.copySelected() }, { label: 'Paste', disabled: !ed.clipboardGO, action: () => ed.paste(go.transform.parent ? go.transform.parent.gameObject : null) }, { label: 'Paste As Child', disabled: !ed.clipboardGO, action: () => ed.paste(go) },
    ];
  }
  dragSupport(r, go) {
    const ed = this.ed; let timer = null, dragging = false, ghost = null, sy = 0, sx = 0, overRow = null, zone = null;
    const clearMarks = () => this.list.querySelectorAll('.drop-in,.drop-above,.drop-below').forEach(x => x.classList.remove('drop-in', 'drop-above', 'drop-below'));
    r.addEventListener('pointerdown', (e) => { sx = e.clientX; sy = e.clientY; dragging = false; timer = setTimeout(() => { if (Math.abs(e.clientY - sy) < 1) {} }, 0); r.$down = { t: Date.now(), id: e.pointerId }; });
    r.addEventListener('pointermove', (e) => {
      if (!r.$down) return;
      const dy = e.clientY - sy, dx = e.clientX - sx;
      if (!dragging) { if (Date.now() - r.$down.t > 220 && Math.hypot(dx, dy) > 8 && Math.abs(dx) > Math.abs(dy) * 0.6) { dragging = true; r.setPointerCapture(e.pointerId); ghost = h('div', { class: 'drag-ghost' }, go.name); document.body.appendChild(ghost); } else return; }
      e.preventDefault();
      ghost.style.left = (e.clientX + 12) + 'px'; ghost.style.top = (e.clientY - 10) + 'px';
      clearMarks(); const el = document.elementFromPoint(e.clientX, e.clientY); overRow = el && el.closest('.hier-row'); zone = null;
      if (overRow && overRow.$go && overRow.$go !== go) { const rc = overRow.getBoundingClientRect(); const f = (e.clientY - rc.top) / rc.height; zone = f < 0.25 ? 'above' : f > 0.75 ? 'below' : 'in'; overRow.classList.add('drop-' + zone); }
    });
    const end = () => {
      clearTimeout(timer); r.$down = null; if (!dragging) return; dragging = false; if (ghost) ghost.remove(); clearMarks();
      const target = overRow && overRow.$go;
      if (target && target !== go && !target.transform.IsChildOf(go.transform)) {
        ed.recordUndo('Reparent');
        if (zone === 'in') { go.transform.SetParent(target.transform, true); this.expanded.add(target.$sid); }
        else { const p = target.transform.parent; go.transform.SetParent(p, true); const idx = target.transform.GetSiblingIndex(); const my = go.transform.GetSiblingIndex(); go.transform.SetSiblingIndex(zone === 'above' ? (my < idx ? idx - 1 : idx) : (my < idx ? idx : idx + 1)); }
        ed.markDirty(); ed.refreshAll();
      } else if (!target && overRow === null) { ed.recordUndo('Unparent'); go.transform.SetParent(null, true); ed.markDirty(); ed.refreshAll(); }
    };
    r.addEventListener('pointerup', end); r.addEventListener('pointercancel', end);
  }
}

/* ================================================================ Project window */
export class ProjectWindow {
  constructor(ed, host) { this.ed = ed; this.host = host; this.folder = 'Assets'; this.selected = null; this.filter = ''; this.build(); }
  build() {
    const ed = this.ed;
    this.search = h('input', { class: 'inp', placeholder: 'Search assets', oninput: () => { this.filter = this.search.value.toLowerCase(); this.render(); } });
    this.tool = h('div', { class: 'panel-tool' },
      h('button', { class: 'icon-btn', html: icon('plus'), onclick: (e) => menuAt(e.currentTarget, this.createMenu()) }),
      h('button', { class: 'icon-btn', html: icon('import'), title: 'Import', onclick: () => ed.importAssets(this.folder) }), this.search);
    this.crumbs = h('div', { class: 'crumbs' });
    this.grid = h('div', { class: 'asset-grid' });
    this.body = h('div', { class: 'panel-body', onclick: (e) => { if (e.target === this.body || e.target === this.grid) { this.selected = null; this.render(); } } }, this.grid);
    longPress(this.body, (e) => { if (!e.target.closest('.asset')) showMenu(this.createMenu(), e.clientX, e.clientY, { title: 'Create' }); });
    this.host.append(this.tool, this.crumbs, this.body);
  }
  createMenu() {
    const ed = this.ed; const f = this.folder;
    return [
      { label: 'Folder', icon: 'folder', action: async () => { const r = await ed.project.createFolder(f); this.rename(r); } },
      { sep: true },
      { label: 'C# Script', icon: 'script', action: async () => { const n = await prompt('New C# Script', 'NewBehaviourScript', 'Class name'); if (n) await ed.createScript(f, n.replace(/\W/g, '')); } },
      { label: 'Scene', icon: 'scene', action: () => ed.createSceneAsset(f) },
      { label: 'Material', icon: 'material', action: () => ed.createMaterial(f) },
      { label: 'Physic Material', icon: 'physics', action: () => ed.createPhysicMaterial(f) },
      { label: 'Animator Controller', icon: 'anim', action: () => ed.createAnimatorController(f) },
      { label: 'Text File', icon: 'text', action: async () => { const r = await ed.project.createFile(`${f}/New Text.txt`, ''); this.render(); } },
      { sep: true },
      { label: 'Import New Asset...', icon: 'import', action: () => ed.importAssets(f) },
    ];
  }
  go(folder) { this.folder = folder; this.selected = null; this.render(); }
  render() {
    const ed = this.ed; const P = ed.project; if (!P) return;
    if (!P.files.has(this.folder) && this.folder !== 'Assets') this.folder = 'Assets';
    this.crumbs.innerHTML = ''; const parts = this.folder.split('/');
    parts.forEach((p, i) => { if (i) this.crumbs.appendChild(h('span', { class: 'crumb-sep' }, '›')); const path = parts.slice(0, i + 1).join('/'); this.crumbs.appendChild(h('span', { class: 'crumb', onclick: () => this.go(path) }, p)); });
    this.grid.innerHTML = '';
    let items = this.filter ? [...P.files.values()].filter(f => f.path.split('/').pop().toLowerCase().includes(this.filter)).sort((a, b) => (b.dir - a.dir) || a.path.localeCompare(b.path)) : P.children(this.folder);
    if (!items.length) this.grid.appendChild(h('div', { class: 'lbl', style: { gridColumn: '1 / -1', padding: '16px', textAlign: 'center' } }, this.filter ? 'No matching assets' : 'This folder is empty. Tap + to create, or ⬇ to import files.'));
    for (const f of items) this.grid.appendChild(this.item(f));
  }
  thumb(f) {
    const cls = { Folder: 'folder', MonoScript: 'script', Scene: 'scene', Prefab: 'prefab', AudioClip: 'audio', Model: 'model' }[f.type] || '';
    const t = h('div', { class: 'asset-thumb ' + cls });
    if (f.type === 'Texture2D') t.appendChild(h('img', { src: this.ed.project.url(f.path), loading: 'lazy' }));
    else if (f.type === 'Material') { const sw = h('div', { class: 'mat-swatch' }); t.appendChild(sw); this.ed.project.readText(f.path).then(s => { try { const d = JSON.parse(s); const c = d.color || [1, 1, 1]; sw.style.background = `rgb(${c[0] * 255},${c[1] * 255},${c[2] * 255})`; } catch {} }); }
    else t.innerHTML = icon(fileIcon(f));
    return t;
  }
  item(f) {
    const ed = this.ed; const name = f.path.split('/').pop();
    const el = h('div', { class: 'asset' + (this.selected === f.path ? ' sel' : '') }, this.thumb(f), h('div', { class: 'asset-name' }, f.dir ? name : name.replace(/\.(cs|unity|prefab|mat|controller|physicMaterial)$/, '')));
    let last = 0;
    el.addEventListener('click', () => { const now = Date.now(); if (now - last < 380 && this.selected === f.path) { this.open(f); return; } last = now; this.selected = f.path; ed.selectAsset(f); this.render(); });
    longPress(el, (e) => { this.selected = f.path; ed.selectAsset(f); this.render(); showMenu(this.contextMenu(f), e.clientX, e.clientY, { title: name }); });
    return el;
  }
  open(f) {
    const ed = this.ed;
    switch (f.type) {
      case 'Folder': this.go(f.path); break;
      case 'Scene': ed.openScene(f.path); break;
      case 'MonoScript': case 'TextAsset': ed.openScript(f.path); break;
      case 'Prefab': ed.openPrefab(f.guid); break;
      case 'Model': ed.instantiateAsset(f); break;
      case 'AnimatorController': ed.openAnimator(f); break;
      default: ed.selectAsset(f);
    }
  }
  contextMenu(f) {
    const ed = this.ed;
    return [
      { label: 'Open', action: () => this.open(f) },
      (f.type === 'Prefab' || f.type === 'Model') ? { label: 'Add to Scene', action: () => ed.instantiateAsset(f) } : null,
      (f.type === 'Texture2D') ? { label: 'Create Sprite in Scene', action: () => ed.createSpriteFromTexture(f) } : null,
      (f.type === 'Texture2D') ? { label: 'Create Material from Texture', action: () => ed.createMaterial(f.path.replace(/\/[^/]+$/, ''), f) } : null,
      (f.type === 'Scene') ? { label: 'Add to Build Settings', action: () => ed.addSceneToBuild(f.path) } : null,
      { label: 'Rename', action: () => this.rename(f) },
      { label: 'Duplicate', disabled: f.path === 'Assets', action: async () => { await ed.project.duplicate(f.path); await ed.afterAssetsChanged(); } },
      { label: 'Delete', action: async () => { if (await confirmDlg('Delete selected asset?', `${f.path}\n\nYou cannot undo the delete assets action.`, 'Delete', true)) { await ed.project.remove(f.path); await ed.afterAssetsChanged(f.type === 'MonoScript' || f.dir); } } },
      { label: 'Copy Path', action: () => { navigator.clipboard && navigator.clipboard.writeText(f.path); toast(f.path); } },
      { sep: true }, { label: 'Create', sub: () => this.createMenu() },
    ];
  }
  async rename(f) {
    const ed = this.ed; const name = f.path.split('/').pop(); const dot = f.dir ? -1 : name.lastIndexOf('.');
    const base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
    const n = await prompt('Rename', base); if (!n || n === base) return;
    const newPath = f.path.slice(0, f.path.length - name.length) + n.replace(/[\/\\:*?"<>|]/g, '') + ext;
    const res = await ed.project.rename(f.path, newPath);
    if (f.type === 'MonoScript') await ed.renameScriptClass(res, base, n);
    if (ed.engine.sceneInfo.path === f.path) ed.engine.sceneInfo.path = res;
    this.selected = res; await ed.afterAssetsChanged(f.type === 'MonoScript');
  }
}

/* ================================================================ Console */
export class Console {
  constructor(ed, host) { this.ed = ed; this.host = host; this.entries = []; this.collapse = false; this.show = { log: true, warning: true, error: true }; this.clearOnPlay = true; this.errorPause = false; this.sel = -1; this.build(); }
  build() {
    this.counts = { log: h('span'), warning: h('span'), error: h('span') };
    const filt = (k, ic) => { const el = h('span', { class: 'con-filter', html: icon(ic), onclick: () => { this.show[k] = !this.show[k]; el.classList.toggle('off', !this.show[k]); this.render(); } }); el.appendChild(this.counts[k]); return el; };
    const tog = (label, key) => { const b = h('button', { class: 'btn small' + (this[key] ? ' primary' : ''), onclick: () => { this[key] = !this[key]; b.classList.toggle('primary', this[key]); this.render(); } }, label); return b; };
    this.tool = h('div', { class: 'panel-tool', style: { overflowX: 'auto' } }, h('button', { class: 'btn small', onclick: () => this.clear() }, 'Clear'), tog('Collapse', 'collapse'), tog('Clear on Play', 'clearOnPlay'), tog('Error Pause', 'errorPause'), h('div', { class: 'grow' }), filt('log', 'info'), filt('warning', 'warn'), filt('error', 'error'));
    this.list = h('div', { class: 'panel-body' });
    this.host.append(this.tool, this.list);
  }
  add(e) {
    this.entries.push(e); if (this.entries.length > 1500) this.entries.splice(0, 300);
    if (e.type === 'error' && this.errorPause && this.ed.engine.playing) this.ed.setPaused(true);
    this.dirty = true; this.ed.updateStatus(e);
  }
  clear(keepCompile = true) { this.entries = keepCompile ? this.entries.filter(e => e.compile) : []; this.sel = -1; this.render(); this.ed.updateStatus(); }
  tick() { if (this.dirty && this.ed.activeDock === 'console') { this.dirty = false; this.render(); } else if (this.dirty) this.updateCounts(); }
  updateCounts() { const c = { log: 0, warning: 0, error: 0 }; for (const e of this.entries) c[e.type]++; for (const k in c) this.counts[k].textContent = ' ' + (c[k] > 999 ? '999+' : c[k]); return c; }
  render() {
    this.updateCounts();
    const atBottom = this.list.scrollTop + this.list.clientHeight >= this.list.scrollHeight - 30;
    this.list.innerHTML = '';
    let rows = this.entries.filter(e => this.show[e.type]);
    if (this.collapse) { const m = new Map(); for (const e of rows) { const k = e.type + e.msg + e.stack; const x = m.get(k); if (x) x.count++; else m.set(k, { ...e, count: 1 }); } rows = [...m.values()]; }
    const frag = document.createDocumentFragment();
    rows.slice(-400).forEach((e, i) => {
      const r = h('div', { class: 'con-row' + (this.sel === i ? ' sel' : '') }, h('span', { html: icon(e.type === 'error' ? 'error' : e.type === 'warning' ? 'warn' : 'info') }), h('div', { class: 'con-msg' }, e.msg, this.sel === i && e.stack ? h('div', { class: 'con-stack' }, e.stack) : null), e.count > 1 ? h('span', { class: 'con-count' }, e.count) : null);
      r.addEventListener('click', () => { if (this.sel === i && e.file) this.ed.openScript(e.file, e.line); this.sel = this.sel === i ? -1 : i; this.render(); });
      frag.appendChild(r);
    });
    this.list.appendChild(frag);
    if (atBottom) this.list.scrollTop = this.list.scrollHeight;
  }
}
