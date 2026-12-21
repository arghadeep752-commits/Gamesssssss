// UI editing in the Game view (edit mode): tap a UI element to select it, drag it to move it, drag
// the handles to resize it (like the Rect tool on a RectTransform). Values are written to the
// RectTransform (anchoredPosition / sizeDelta), so anchors and pivots behave like in Unity.
import { Vector2 } from '../engine/math.js';

export class UIEdit {
  constructor(core) {
    this.core = core; this.view = core.view;
    const box = this.box = document.createElement('div'); box.className = 'ui-sel'; box.style.display = 'none';
    this.handles = ['tl', 't', 'tr', 'r', 'br', 'b', 'bl', 'l'].map(n => { const h = document.createElement('div'); h.className = 'ui-handle'; h.dataset.h = n; box.appendChild(h); return h; });
    this.pivotEl = document.createElement('div'); this.pivotEl.className = 'ui-pivot'; box.appendChild(this.pivotEl);
    this.view.appendChild(box);
    this.view.addEventListener('pointerdown', (e) => this.down(e));
    this.view.addEventListener('pointermove', (e) => this.move(e));
    const up = (e) => this.up(e); this.view.addEventListener('pointerup', up); this.view.addEventListener('pointercancel', up);
  }
  get active() { const c = this.core; return c.mode === 'game' && c.engine && !c.engine.playing && c.prefs.uiHandles !== false; }
  rtOf(go) { return go && !go.$destroyed ? go.$rect : null; }
  canvasOf(rt) { try { return rt.canvas && rt.canvas(); } catch { return null; } }
  // CSS px per UI unit
  factor(rt) { const c = this.canvasOf(rt); const pr = this.core.engine.pixelRatio || 1; return c ? (c.scale || 1) / pr : 1; }
  update() {
    const go = this.core.selected; const rt = this.rtOf(go);
    if (!this.active || !rt || !rt.el || !go.activeInHierarchy || !rt.el.isConnected) { this.box.style.display = 'none'; return; }
    const vr = this.view.getBoundingClientRect(); const r = rt.el.getBoundingClientRect();
    if (!r.width && !r.height) { this.box.style.display = 'none'; return; }
    Object.assign(this.box.style, { display: '', left: (r.left - vr.left) + 'px', top: (r.top - vr.top) + 'px', width: r.width + 'px', height: r.height + 'px' });
    const p = rt.pivot; Object.assign(this.pivotEl.style, { left: (p.x * 100) + '%', top: ((1 - p.y) * 100) + '%' });
  }
  // topmost UI element under a point, in paint order (later siblings and children draw on top)
  elementsAt(x, y) {
    const out = []; const eng = this.core.engine;
    const walk = (go) => {
      if (!go.activeInHierarchy) return;
      const rt = go.$rect;
      if (rt && rt.el && !go.GetComponent(eng.typeByName('Canvas'))) { const r = rt.el.getBoundingClientRect(); if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom && (r.width > 0 || r.height > 0)) out.push(go); }
      for (const t of go.transform._children) walk(t.gameObject);
    };
    const canvases = eng.findComponents('Canvas').filter(c => c.isActiveAndEnabled).sort((a, b) => a.sortingOrder - b.sortingOrder);
    for (const c of canvases) walk(c.gameObject);
    return out.reverse();
  }
  down(e) {
    if (!this.active || e.button > 0) return;
    const go = this.core.selected; const rt = this.rtOf(go);
    const h = e.target && e.target.dataset && e.target.dataset.h;
    let handle = h && rt ? h : null;
    if (!handle && rt && rt.el && this.box.style.display !== 'none') {
      const r = rt.el.getBoundingClientRect(); const rad = Math.max(8, Math.min(20, Math.min(r.width, r.height) * 0.3));
      let best = null; for (const el of this.handles) { const b = el.getBoundingClientRect(); const d = Math.hypot(e.clientX - (b.left + b.width / 2), e.clientY - (b.top + b.height / 2)); if (d < rad && (!best || d < best.d)) best = { d, h: el.dataset.h }; }
      if (best) handle = best.h; else if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) handle = 'move';
    }
    let target = go;
    const hits = this.elementsAt(e.clientX, e.clientY);
    if (!handle || handle === 'move') {
      if (!hits.length) { if (!handle) { this.core.select(null); return; } }
      else if (!handle || !hits.includes(go)) { target = hits[0]; handle = 'move'; }
      else if (this.last && Math.hypot(e.clientX - this.last.x, e.clientY - this.last.y) < 8 && performance.now() - this.last.t < 2000 && hits.length > 1) {
        // tapping the same spot again picks the element underneath
        const i = hits.indexOf(go); target = hits[(i + 1) % hits.length]; handle = 'move';
      }
    }
    this.last = { x: e.clientX, y: e.clientY, t: performance.now() };
    if (target !== this.core.selected) this.core.select(target);
    const trt = this.rtOf(target); if (!trt) return;
    e.stopPropagation(); this.view.setPointerCapture(e.pointerId);
    this.drag = { id: e.pointerId, handle, x: e.clientX, y: e.clientY, pos: trt.anchoredPosition, size: trt.sizeDelta, k: this.factor(trt), rt: trt, started: false };
  }
  move(e) {
    const d = this.drag; if (!d || d.id !== e.pointerId) return;
    const dxc = e.clientX - d.x, dyc = e.clientY - d.y;
    if (!d.started) { if (Math.hypot(dxc, dyc) < 4) return; d.started = true; this.core.beginEdit && this.core.beginEdit(); this.core.recordUndo(d.handle === 'move' ? 'Move UI' : 'Resize UI'); }
    const dx = dxc / d.k, dy = -dyc / d.k; const rt = d.rt; const pv = rt.pivot; const h = d.handle;
    const snap = (v) => this.core.prefs.snap ? Math.round(v) : Math.round(v * 10) / 10;
    let px = d.pos.x, py = d.pos.y, w = d.size.x, hh = d.size.y;
    if (h === 'move') { px += dx; py += dy; }
    else {
      if (h.includes('r')) { w += dx; px += pv.x * dx; }
      if (h.includes('l')) { w -= dx; px += (1 - pv.x) * dx; }
      if (h.includes('t')) { hh += dy; py += pv.y * dy; }
      if (h.includes('b')) { hh -= dy; py += (1 - pv.y) * dy; }
    }
    rt.anchoredPosition = new Vector2(snap(px), snap(py));
    if (h !== 'move') rt.sizeDelta = new Vector2(snap(w), snap(hh));
    this.core.liveInspector(); this.core.requestRender();
  }
  up(e) {
    const d = this.drag; if (!d || d.id !== e.pointerId) return;
    this.drag = null;
    if (d.started) { this.core.markDirty(); this.core.refreshInspector(); this.core.endEdit && this.core.endEdit(); }
    this.core.requestRender();
  }
}
