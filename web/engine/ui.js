// Unity UI (uGUI) on top of DOM elements: Canvas, CanvasScaler, RectTransform, Text/TextMeshPro, Image,
// Button, Slider, Toggle, InputField, CanvasGroup, pointer-event interfaces, plus a mobile Joystick.
import { ctx, Component, Behaviour, MonoBehaviour, registerComponent, Input, Screen, UnityEvent, Debug, Time } from './core.js';
import { Vector2, Vector3, Color, Rect, Quaternion, Mathf } from './math.js';

const hasDOM = typeof document !== 'undefined';
let overUI = 0;
export function pointerOverUI() { return overUI > 0; }

/* ------------------------------------------------------------------ PointerEventData */
export class PointerEventData {
  constructor(e, go) { this.position = new Vector2(); this.delta = new Vector2(); this.pressPosition = new Vector2(); this.button = 0; this.pointerId = e ? e.pointerId : 0; this.clickCount = 1; this.pointerPress = go || null; this.pointerEnter = go || null; this.pointerDrag = null; this.dragging = false; this.useDragThreshold = true; this.used = false; }
  Use() { this.used = true; }
  get pressEventCamera() { return null; } get enterEventCamera() { return null; } get scrollDelta() { return new Vector2(); } get eligibleForClick() { return true; }
  get pointerCurrentRaycast() { return { gameObject: this.pointerEnter }; }
  get pointerPressRaycast() { return { gameObject: this.pointerPress }; }
}
export const PointerEventData_InputButton = { Left: 0, Right: 1, Middle: 2 };
export class BaseEventData {}

/* ------------------------------------------------------------------ RectTransformUtility */
// Screen points are in pixels from the bottom left (like Unity); canvas units are screen pixels / canvas scale.
const rtScale = (rt) => { const c = rt && rt.canvas ? rt.canvas() : null; return c ? (c.scale || 1) : 1; };
export const RectTransformUtility = {
  ScreenPointToLocalPointInRectangle(rect, screenPoint, cam, localRef) {
    const out = new Vector2(); let ok = false;
    if (rect) { const r = rect.computeAbs(); const s = rtScale(rect); out.x = screenPoint.x / s - (r.pcx ?? r.px); out.y = screenPoint.y / s - (r.pcy ?? r.py); ok = true; }
    if (localRef) localRef.v = out; return ok;
  },
  ScreenPointToWorldPointInRectangle(rect, screenPoint, cam, worldRef) { if (worldRef) worldRef.v = new Vector3(screenPoint.x, screenPoint.y, 0); return !!rect; },
  RectangleContainsScreenPoint(rect, screenPoint, cam) {
    if (!rect) return false; const r = rect.computeAbs(); const s = rtScale(rect); const x = screenPoint.x / s, y = screenPoint.y / s;
    return x >= r.cx && x <= r.cx + r.w && y >= r.cy && y <= r.cy + r.h;
  },
  WorldToScreenPoint(cam, p) { const c = cam || (ctx.engine && ctx.engine.mainCamera); return c ? c.WorldToScreenPoint(p) : new Vector3(); },
  PixelAdjustPoint(p) { return Vector2.$conv(p); },
  FlipLayoutOnAxis() {}, FlipLayoutAxes() {},
};

/* ------------------------------------------------------------------ Canvas */
export const RenderMode = { ScreenSpaceOverlay: 'ScreenSpaceOverlay', ScreenSpaceCamera: 'ScreenSpaceCamera', WorldSpace: 'WorldSpace' };
export const ScaleMode = { ConstantPixelSize: 'ConstantPixelSize', ScaleWithScreenSize: 'ScaleWithScreenSize', ConstantPhysicalSize: 'ConstantPhysicalSize' };
export class Canvas extends Behaviour {
  constructor() { super(); this.renderMode = 'ScreenSpaceOverlay'; this.sortingOrder = 0; this.uiScaleMode = 'ScaleWithScreenSize'; this._ref = new Vector2(1080, 1920); this.matchWidthOrHeight = 0.5; this._scaleFactor = 1; this.pixelPerfect = false; this.root = null; this.scale = 1; this.worldCamera = null; this.planeDistance = 100; }
  get referenceResolution() { return this._ref.clone(); } set referenceResolution(v) { this._ref = Vector2.$conv(v); }
  get scaleFactor() { return this.uiScaleMode === 'ConstantPixelSize' ? this._scaleFactor : this.scale; } set scaleFactor(v) { this._scaleFactor = v; }
  get isRootCanvas() { return true; } get pixelRect() { return new Rect(0, 0, Screen.width, Screen.height); }
  onAttach() {
    if (!hasDOM) return;
    this.root = document.createElement('div'); this.root.className = 'uni-canvas';
    Object.assign(this.root.style, { position: 'absolute', left: '0', top: '0', transformOrigin: '0 0', pointerEvents: 'none', overflow: 'visible' });
    const eng = this.gameObject.$engine; eng.updatables.add(this); UISystem.canvases.add(this);
    UISystem.mount(eng, this);
  }
  onDetach() { if (this.root) this.root.remove(); this.gameObject.$engine.updatables.delete(this); UISystem.canvases.delete(this); }
  onActiveChanged(a) { if (this.root) this.root.style.display = a && this._enabled ? '' : 'none'; }
  onEnabledChanged() { this.onActiveChanged(this.gameObject.activeInHierarchy); }
  computeScale() {
    const eng = this.gameObject.$engine; const W = Screen.width, H = Screen.height;
    if (this.uiScaleMode === 'ScaleWithScreenSize') { const lw = Math.log2(W / this._ref.x), lh = Math.log2(H / this._ref.y); this.scale = Math.pow(2, lw + (lh - lw) * this.matchWidthOrHeight); }
    else if (this.uiScaleMode === 'ConstantPhysicalSize') this.scale = (Screen.dpi || 320) / 96;
    else this.scale = this._scaleFactor;
    const pr = eng.pixelRatio || 1;
    this.width = W / this.scale; this.height = H / this.scale;
    const st = this.root.style; st.width = this.width + 'px'; st.height = this.height + 'px'; st.transform = `scale(${this.scale / pr})`; st.zIndex = String(10 + this.sortingOrder);
  }
  update() { UISystem.layoutCanvas(this); }
  editorUpdate() { UISystem.layoutCanvas(this); }
}
Canvas.schema = [
  { n: 'renderMode', t: 'enum', o: ['ScreenSpaceOverlay', 'ScreenSpaceCamera', 'WorldSpace'], labels: ['Screen Space - Overlay', 'Screen Space - Camera', 'World Space'], label: 'Render Mode' },
  { n: 'sortingOrder', t: 'int', label: 'Sort Order' },
  { n: 'uiScaleMode', t: 'enum', o: ['ConstantPixelSize', 'ScaleWithScreenSize', 'ConstantPhysicalSize'], labels: ['Constant Pixel Size', 'Scale With Screen Size', 'Constant Physical Size'], label: 'UI Scale Mode', header: 'Canvas Scaler' },
  { n: 'scaleFactor', t: 'float', label: 'Scale Factor', show: c => c.uiScaleMode === 'ConstantPixelSize' },
  { n: 'referenceResolution', t: 'Vector2', label: 'Reference Resolution', show: c => c.uiScaleMode === 'ScaleWithScreenSize' },
  { n: 'matchWidthOrHeight', t: 'float', range: [0, 1], label: 'Match (Width - Height)', show: c => c.uiScaleMode === 'ScaleWithScreenSize' },
];
registerComponent(Canvas, { name: 'Canvas', menu: 'UI/Canvas', single: true, requires: ['RectTransform'] });
export class CanvasScaler extends Behaviour {} // settings live on Canvas
export class GraphicRaycaster extends Behaviour {}
export class EventSystemComponent extends Behaviour {}
registerComponent(EventSystemComponent, { name: 'EventSystem', menu: 'UI/Event System', single: true });
export class StandaloneInputModule extends Behaviour {}
registerComponent(StandaloneInputModule, { name: 'StandaloneInputModule', menu: 'UI/Standalone Input Module', single: true });

/* ------------------------------------------------------------------ RectTransform */
export class RectTransform extends Component {
  constructor() { super(); this._aMin = new Vector2(0.5, 0.5); this._aMax = new Vector2(0.5, 0.5); this._pivot = new Vector2(0.5, 0.5); this._pos = new Vector2(); this._size = new Vector2(100, 100); this.el = null; this.cache = ''; this.$rect = null; }
  get anchorMin() { return this._aMin.clone(); } set anchorMin(v) { this._aMin = Vector2.$conv(v); }
  get anchorMax() { return this._aMax.clone(); } set anchorMax(v) { this._aMax = Vector2.$conv(v); }
  get pivot() { return this._pivot.clone(); } set pivot(v) { this._pivot = Vector2.$conv(v); }
  get anchoredPosition() { return this._pos.clone(); } set anchoredPosition(v) { this._pos = Vector2.$conv(v); }
  get anchoredPosition3D() { return new Vector3(this._pos.x, this._pos.y, 0); } set anchoredPosition3D(v) { this._pos = Vector2.$conv(v); }
  get sizeDelta() { return this._size.clone(); } set sizeDelta(v) { this._size = Vector2.$conv(v); }
  get offsetMin() { const r = this.computeLocal(); return new Vector2(r.x - r.ax0, r.y - r.ay0); }
  set offsetMin(v) { const om = this.offsetMin, d = Vector2.op_Subtraction(Vector2.$conv(v), om); this._size = Vector2.op_Subtraction(this._size, d); this._pos = Vector2.op_Addition(this._pos, Vector2.Scale(d, Vector2.op_Subtraction(Vector2.one, this._pivot))); }
  get offsetMax() { const r = this.computeLocal(); return new Vector2(r.x + r.w - r.ax1, r.y + r.h - r.ay1); }
  set offsetMax(v) { const om = this.offsetMax, d = Vector2.op_Subtraction(Vector2.$conv(v), om); this._size = Vector2.op_Addition(this._size, d); this._pos = Vector2.op_Addition(this._pos, Vector2.Scale(d, this._pivot)); }
  get rect() { const r = this.computeLocal(); return new Rect(-r.w * this._pivot.x, -r.h * this._pivot.y, r.w, r.h); }
  SetSizeWithCurrentAnchors(axis, size) { const r = this.computeLocal(); if (axis === 0) this._size.x = size - (r.ax1 - r.ax0); else this._size.y = size - (r.ay1 - r.ay0); }
  SetInsetAndSizeFromParentEdge() {}
  GetWorldCorners(arr) { const r = this.$rect || this.computeLocal(); const s = this.canvas() ? this.canvas().scale : 1; const pts = [[r.cx, r.cy], [r.cx, r.cy + r.h], [r.cx + r.w, r.cy + r.h], [r.cx + r.w, r.cy]]; pts.forEach((p, i) => arr[i] = new Vector3(p[0] * s, p[1] * s, 0)); }
  canvas() { for (let t = this.transform; t; t = t._parent) { const c = t.gameObject.GetComponent(Canvas); if (c) return c; } return null; }
  parentRect() {
    const p = this.transform._parent; if (!p) { const c = this.gameObject.GetComponent(Canvas); return { x: 0, y: 0, w: c ? c.width || 1 : 1, h: c ? c.height || 1 : 1 }; }
    const pr = p.gameObject.GetComponent(RectTransform);
    if (!pr) return { x: 0, y: 0, w: 1, h: 1 };
    const c = p.gameObject.GetComponent(Canvas); if (c) return { x: 0, y: 0, w: c.width || 1, h: c.height || 1 };
    const r = pr.$rect || pr.computeAbs(); return { x: r.cx, y: r.cy, w: r.w, h: r.h };
  }
  computeLocal(par) {
    const P = par || this.parentRect();
    const ax0 = P.w * this._aMin.x, ay0 = P.h * this._aMin.y, ax1 = P.w * this._aMax.x, ay1 = P.h * this._aMax.y;
    const w = (ax1 - ax0) + this._size.x, h = (ay1 - ay0) + this._size.y;
    const refX = ax0 + (ax1 - ax0) * this._pivot.x, refY = ay0 + (ay1 - ay0) * this._pivot.y;
    const px = refX + this._pos.x, py = refY + this._pos.y;
    return { x: px - w * this._pivot.x, y: py - h * this._pivot.y, w, h, px, py, ax0, ay0, ax1, ay1 };
  }
  computeAbs() {
    if (this.gameObject.GetComponent(Canvas)) { const c = this.gameObject.GetComponent(Canvas); const r = { cx: 0, cy: 0, w: c.width || 1, h: c.height || 1, x: 0, y: 0, px: (c.width || 1) / 2, py: (c.height || 1) / 2 }; this.$rect = r; return r; }
    const P = this.parentRect(); const l = this.computeLocal(P);
    const r = { ...l, cx: P.x + l.x, cy: P.y + l.y, pcx: P.x + l.px, pcy: P.y + l.py }; this.$rect = r; return r;
  }
  // screen-space pixel position of the pivot (what transform.position means for overlay UI)
  get screenPosition() { const r = this.computeAbs(); const c = this.canvas(); const s = c ? c.scale : 1; return new Vector3((r.pcx ?? r.px) * s, (r.pcy ?? r.py) * s, 0); }
  set screenPosition(v) { const c = this.canvas(); const s = c ? c.scale : 1; const P = this.parentRect(); const l = this.computeLocal(P); const wantX = v.x / s - P.x, wantY = v.y / s - P.y; this._pos = new Vector2(this._pos.x + (wantX - l.px), this._pos.y + (wantY - l.py)); }
  onAttach() {
    if (!hasDOM) return;
    this.gameObject.$rect = this;
    if (this.gameObject.GetComponent(Canvas)) { return; }
    this.el = document.createElement('div'); this.el.className = 'uni-ui'; this.el.style.position = 'absolute'; this.el.style.pointerEvents = 'none'; this.el.style.boxSizing = 'border-box';
    this.el.$go = this.gameObject;
    UISystem.attachEl(this);
  }
  onDetach() { if (this.el) this.el.remove(); this.gameObject.$rect = null; }
  onActiveChanged(a) { if (this.el) this.el.style.display = a ? '' : 'none'; }
  onHierarchyChanged() { UISystem.attachEl(this); }
  get domParent() { const p = this.transform._parent; if (!p) return null; const c = p.gameObject.GetComponent(Canvas); if (c) return c.root; const r = p.gameObject.GetComponent(RectTransform); return r ? r.el : null; }
  layout(P) {
    if (!this.el) return;
    const l = this.computeLocal(P); const r = { ...l, cx: P.x + l.x, cy: P.y + l.y, pcx: P.x + l.px, pcy: P.y + l.py }; this.$rect = r;
    const t = this.transform; const rz = t._lr ? Quaternion.ToEuler(t._lr).z : 0; const s = t._ls;
    const key = `${l.x.toFixed(2)},${l.y.toFixed(2)},${l.w.toFixed(2)},${l.h.toFixed(2)},${P.h.toFixed(2)},${rz.toFixed(2)},${s.x},${s.y},${this._pivot.x},${this._pivot.y}`;
    if (key !== this.cache) {
      this.cache = key; const st = this.el.style;
      st.left = l.x + 'px'; st.top = (P.h - l.y - l.h) + 'px'; st.width = Math.max(0, l.w) + 'px'; st.height = Math.max(0, l.h) + 'px';
      st.transformOrigin = `${this._pivot.x * 100}% ${(1 - this._pivot.y) * 100}%`;
      st.transform = (rz ? `rotate(${-rz}deg) ` : '') + (s.x !== 1 || s.y !== 1 ? `scale(${s.x},${s.y})` : '');
    }
    return r;
  }
}
RectTransform.schema = [{ n: 'anchoredPosition', t: 'Vector2', label: 'Pos' }, { n: 'sizeDelta', t: 'Vector2', label: 'Size (Width, Height)' }, { n: 'anchorMin', t: 'Vector2', label: 'Anchors  Min' }, { n: 'anchorMax', t: 'Vector2', label: 'Anchors  Max' }, { n: 'pivot', t: 'Vector2', label: 'Pivot' }];
registerComponent(RectTransform, { name: 'RectTransform', single: true });

/* ------------------------------------------------------------------ UI system (DOM mounting, layout, events) */
export const UISystem = {
  canvases: new Set(), hosts: new WeakMap(),
  mount(eng, canvas) { const ov = eng.overlay; if (ov && canvas.root) ov.appendChild(canvas.root); },
  attachEl(rt) { if (!rt.el) return; const p = rt.domParent; if (p) { if (rt.el.parentNode !== p) p.appendChild(rt.el); this.reorder(rt); } else if (rt.el.parentNode) rt.el.remove(); },
  reorder(rt) { const p = rt.transform._parent; if (!p) return; const host = rt.domParent; if (!host) return; for (const ch of p._children) { const r = ch.gameObject.GetComponent(RectTransform); if (r && r.el && r.el.parentNode === host) host.appendChild(r.el); } },
  layoutCanvas(c) {
    if (!c.root || !c.gameObject.activeInHierarchy) return;
    const eng = c.gameObject.$engine; if (c.root.parentNode !== eng.overlay && eng.overlay) eng.overlay.appendChild(c.root);
    c.computeScale();
    const rt = c.gameObject.GetComponent(RectTransform); if (rt) rt.$rect = { cx: 0, cy: 0, x: 0, y: 0, w: c.width, h: c.height, px: c.width / 2, py: c.height / 2, pcx: c.width / 2, pcy: c.height / 2 };
    const walk = (t, P) => {
      for (const ch of t._children) {
        const g = ch.gameObject; if (!g._activeSelf) continue;
        const r = g.GetComponent(RectTransform); if (!r) continue;
        if (r.el && r.el.parentNode !== r.domParent) this.attachEl(r);
        const abs = r.layout(P);
        for (const comp of g.components) if (comp.uiUpdate) comp.uiUpdate(abs);
        walk(ch, { x: abs.cx, y: abs.cy, w: abs.w, h: abs.h });
      }
    };
    walk(c.transform, { x: 0, y: 0, w: c.width, h: c.height });
  },
  handlers(go, name) { const out = []; for (const c of go.components) if (c instanceof MonoBehaviour && c._enabled && typeof c[name] === 'function') out.push(c); return out; },
  bubble(go, name) { for (let t = go.transform; t; t = t._parent) { const hs = this.handlers(t.gameObject, name); if (hs.length) return { go: t.gameObject, hs }; if (t.gameObject.GetComponent(Canvas)) break; } return null; },
  screenPos(e) { const eng = ctx.engine; const ov = eng.overlay; const r = ov.getBoundingClientRect(); const pr = eng.pixelRatio || 1; return new Vector2((e.clientX - r.left) * pr, (r.height - (e.clientY - r.top)) * pr); },
  // wires pointer events for a graphic element so Buttons, Sliders and IPointer*Handler scripts work
  bindPointer(graphic) {
    const el = graphic.el; if (!el || el.$bound) return; el.$bound = true;
    let pressData = null;
    el.addEventListener('pointerdown', (e) => {
      const eng = ctx.engine; if (!eng || !eng.playing || !graphic.raycastTarget || !graphic.interactableChain()) return;
      e.stopPropagation(); overUI++; el.setPointerCapture && el.setPointerCapture(e.pointerId);
      const go = graphic.gameObject; const d = new PointerEventData(e, go); d.position = this.screenPos(e); d.pressPosition = d.position.clone(); d.button = e.button || 0;
      pressData = { d, last: d.position.clone(), moved: false, dragTarget: null };
      const h = this.bubble(go, 'OnPointerDown'); if (h) { d.pointerPress = h.go; for (const c of h.hs) eng.safeCall(c, 'OnPointerDown', [d]); }
      for (const c of go.components) c.uiPointerDown && c.uiPointerDown(d, e);
      const dh = this.bubble(go, 'OnDrag') || this.bubble(go, 'OnBeginDrag'); if (dh) pressData.dragTarget = dh.go;
    });
    el.addEventListener('pointermove', (e) => {
      if (!pressData) return; const eng = ctx.engine; const go = graphic.gameObject; const d = pressData.d;
      const p = this.screenPos(e); d.delta = Vector2.op_Subtraction(p, pressData.last); d.position = p; pressData.last = p;
      if (!pressData.moved && Vector2.Distance(p, d.pressPosition) > 10 * (eng.pixelRatio || 1)) { pressData.moved = true; d.dragging = true; if (pressData.dragTarget) { d.pointerDrag = pressData.dragTarget; for (const c of this.handlers(pressData.dragTarget, 'OnBeginDrag')) eng.safeCall(c, 'OnBeginDrag', [d]); } }
      if (pressData.moved && pressData.dragTarget) for (const c of this.handlers(pressData.dragTarget, 'OnDrag')) eng.safeCall(c, 'OnDrag', [d]);
      for (const c of go.components) c.uiPointerMove && c.uiPointerMove(d, e);
    });
    const end = (e, cancelled) => {
      if (!pressData) return; overUI = Math.max(0, overUI - 1); const eng = ctx.engine; const go = graphic.gameObject; const d = pressData.d; d.position = this.screenPos(e);
      const h = this.bubble(go, 'OnPointerUp'); if (h) for (const c of h.hs) eng.safeCall(c, 'OnPointerUp', [d]);
      if (pressData.moved && pressData.dragTarget) for (const c of this.handlers(pressData.dragTarget, 'OnEndDrag')) eng.safeCall(c, 'OnEndDrag', [d]);
      const inside = !cancelled && (() => { const r = el.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; })();
      for (const c of go.components) c.uiPointerUp && c.uiPointerUp(d, e, inside && !pressData.moved);
      if (inside && !pressData.moved) { const ch = this.bubble(go, 'OnPointerClick'); if (ch) for (const c of ch.hs) eng.safeCall(c, 'OnPointerClick', [d]); }
      pressData = null;
    };
    el.addEventListener('pointerup', (e) => end(e, false)); el.addEventListener('pointercancel', (e) => end(e, true));
    el.addEventListener('pointerenter', (e) => { const eng = ctx.engine; if (!eng || !eng.playing) return; const h = this.bubble(graphic.gameObject, 'OnPointerEnter'); if (h) for (const c of h.hs) eng.safeCall(c, 'OnPointerEnter', [new PointerEventData(e, graphic.gameObject)]); for (const c of graphic.gameObject.components) c.uiHover && c.uiHover(true); });
    el.addEventListener('pointerleave', (e) => { const eng = ctx.engine; if (!eng || !eng.playing) return; const h = this.bubble(graphic.gameObject, 'OnPointerExit'); if (h) for (const c of h.hs) eng.safeCall(c, 'OnPointerExit', [new PointerEventData(e, graphic.gameObject)]); for (const c of graphic.gameObject.components) c.uiHover && c.uiHover(false); });
  },
};
export function resetUIPointers() { overUI = 0; }

/* ------------------------------------------------------------------ Graphic base */
export class Graphic extends Behaviour {
  constructor() { super(); this._color = Color.white; this._raycast = true; this.tint = null; }
  get rt() { return this.gameObject.GetComponent(RectTransform); }
  get el() { const r = this.rt; return r ? r.el : null; }
  get rectTransform() { return this.rt; }
  get color() { return this._color.clone(); } set color(c) { this._color = Color.$conv(c); this.dirty = true; }
  get raycastTarget() { return this._raycast; } set raycastTarget(v) { this._raycast = !!v; this.dirty = true; }
  get canvas() { return this.rt ? this.rt.canvas() : null; }
  interactableChain() { for (let t = this.transform; t; t = t._parent) { const g = t.gameObject.GetComponent(CanvasGroup); if (g && (!g.interactable || !g.blocksRaycasts)) return false; } return true; }
  effectiveColor() { const c = this.tint ? Color.op_Multiply(this._color, this.tint) : this._color; let a = c.a; for (let t = this.transform; t; t = t._parent) { const g = t.gameObject.GetComponent(CanvasGroup); if (g) a *= g.alpha; } return new Color(c.r, c.g, c.b, a); }
  onAttach() { const go = this.gameObject; if (!go.GetComponent(RectTransform)) go.AddComponent(RectTransform); this.dirty = true; this.bind(); }
  bind() { const el = this.el; if (!el) return; UISystem.bindPointer(this); }
  CrossFadeColor(c) { this.color = c; } CrossFadeAlpha(a) { const c = this.color; c.a = a; this.color = c; }
  SetAllDirty() { this.dirty = true; } SetVerticesDirty() { this.dirty = true; }
  applyCommon(el) { el.style.pointerEvents = this._raycast && this._enabled ? 'auto' : 'none'; el.classList.toggle('ui-hit', this._raycast); }
}
Graphic.$matches = (c) => c instanceof Graphic;
export class MaskableGraphic extends Graphic {}

/* ------------------------------------------------------------------ Image */
export const ImageType = { Simple: 'Simple', Sliced: 'Sliced', Tiled: 'Tiled', Filled: 'Filled' };
export const FillMethod = { Horizontal: 'Horizontal', Vertical: 'Vertical', Radial90: 'Radial90', Radial180: 'Radial180', Radial360: 'Radial360' };
export class Image extends MaskableGraphic {
  constructor() { super(); this._sprite = null; this.type = 'Simple'; this.fillMethod = 'Horizontal'; this.fillOrigin = 0; this._fill = 1; this.fillClockwise = true; this.preserveAspect = false; this.cache = ''; }
  get sprite() { return this._sprite; } set sprite(s) { this._sprite = s && s.sprite ? s.sprite : s; this.dirty = true; }
  get overrideSprite() { return this._sprite; } set overrideSprite(s) { this.sprite = s; }
  get fillAmount() { return this._fill; } set fillAmount(v) { this._fill = Mathf.Clamp01(v); this.dirty = true; }
  // saved as imageType: 'type' is the component's own key in scene files
  get imageType() { return this.type; } set imageType(v) { this.type = v; this.dirty = true; }
  get mainTexture() { return this._sprite ? this._sprite.texture : null; }
  // the picture is drawn on its own layer under the children, so its alpha, mask and fill never fade or cut
  // the child objects (in Unity a parent Image's color doesn't change its children; a CanvasGroup does)
  paintEl() {
    const el = this.el; if (!el) return null; let p = el.$paint;
    if (!p) { p = el.$paint = document.createElement('div'); p.className = 'uni-paint'; Object.assign(p.style, { position: 'absolute', left: '0', top: '0', right: '0', bottom: '0', pointerEvents: 'none' }); }
    if (el.firstChild !== p) el.insertBefore(p, el.firstChild);
    return p;
  }
  onDetach() { const el = this.el; if (el && el.$paint) { el.$paint.remove(); el.$paint = null; } }
  uiUpdate() {
    const el = this.el; if (!el) return; this.bind();
    const c = this.effectiveColor(); const src = this._sprite && this._sprite.texture && this._sprite.texture.tex && this._sprite.texture.tex.image ? this._sprite.texture.tex.image.src || (this._sprite.texture.tex.image.toDataURL ? this._sprite.texture.tex.image.toDataURL() : '') : '';
    const key = [c.toCss(), src, this.type, this.fillMethod, this._fill.toFixed(3), this.fillOrigin, this.fillClockwise, this.preserveAspect, this._raycast, this._enabled].join('|');
    if (key === this.cache) return; this.cache = key;
    this.applyCommon(el); const st = this.paintEl().style;
    st.webkitMaskImage = st.maskImage = ''; st.clipPath = ''; st.webkitMaskComposite = st.maskComposite = '';
    if (!this._enabled) { st.background = 'none'; return; }
    const size = this.preserveAspect ? 'contain' : '100% 100%';
    const masks = [], sizes = [];
    if (src) {
      const white = c.r > 0.99 && c.g > 0.99 && c.b > 0.99;
      st.backgroundImage = `url("${src}")`; st.backgroundSize = size; st.backgroundRepeat = 'no-repeat'; st.backgroundPosition = 'center';
      // a tinted sprite: the color multiplied with the picture, cut to the picture's shape
      if (white) { st.backgroundColor = 'transparent'; st.backgroundBlendMode = ''; }
      else { st.backgroundColor = `rgb(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)})`; st.backgroundBlendMode = 'multiply'; masks.push(`url("${src}")`); sizes.push(size); }
      st.opacity = String(c.a);
    } else { st.backgroundImage = 'none'; st.backgroundColor = c.toCss(); st.opacity = ''; }
    // Filled images (Image.Type.Filled): Horizontal and Vertical cut the rectangle, Radial360 masks a pie
    if (this.type === 'Filled' && this._fill < 1) {
      const f = this._fill * 100;
      if (this.fillMethod === 'Horizontal') st.clipPath = this.fillOrigin === 1 ? `inset(0 0 0 ${100 - f}%)` : `inset(0 ${100 - f}% 0 0)`;
      else if (this.fillMethod === 'Vertical') st.clipPath = this.fillOrigin === 1 ? `inset(0 0 ${100 - f}% 0)` : `inset(${100 - f}% 0 0 0)`;
      else {
        const from = [180, 90, 0, 270][this.fillOrigin & 3]; const deg = this._fill * 360; // Origin360: Bottom, Right, Top, Left
        masks.push(this.fillClockwise ? `conic-gradient(from ${from}deg, #000 ${deg}deg, transparent ${deg}deg)` : `conic-gradient(from ${from}deg, transparent ${360 - deg}deg, #000 ${360 - deg}deg)`); sizes.push('100% 100%');
      }
    }
    if (masks.length) {
      st.webkitMaskImage = st.maskImage = masks.join(', '); st.webkitMaskSize = st.maskSize = sizes.join(', ');
      st.webkitMaskRepeat = st.maskRepeat = 'no-repeat'; st.webkitMaskPosition = st.maskPosition = 'center';
      if (masks.length > 1) { st.webkitMaskComposite = 'source-in'; st.maskComposite = 'intersect'; }
    }
  }
  SetNativeSize() { const t = this._sprite && this._sprite.texture; if (t && this.rt) this.rt.sizeDelta = new Vector2(t.width, t.height); }
}
Image.schema = [{ n: 'sprite', t: 'Sprite', label: 'Source Image' }, { n: 'color', t: 'Color', label: 'Color' }, { n: 'raycastTarget', t: 'bool', label: 'Raycast Target' }, { n: 'imageType', t: 'enum', o: ['Simple', 'Sliced', 'Tiled', 'Filled'], label: 'Image Type' }, { n: 'fillMethod', t: 'enum', o: ['Horizontal', 'Vertical', 'Radial360'], label: 'Fill Method', show: c => c.type === 'Filled' }, { n: 'fillOrigin', t: 'int', label: 'Fill Origin', show: c => c.type === 'Filled' }, { n: 'fillAmount', t: 'float', range: [0, 1], label: 'Fill Amount', show: c => c.type === 'Filled' }, { n: 'fillClockwise', t: 'bool', label: 'Clockwise', show: c => c.type === 'Filled' && c.fillMethod === 'Radial360' }, { n: 'preserveAspect', t: 'bool', label: 'Preserve Aspect' }];
registerComponent(Image, { name: 'Image', menu: 'UI/Image', single: true });
// Image.Type.Filled, Image.FillMethod.Radial360, Image.Origin360.Top ... as in UnityEngine.UI
Image.Type = ImageType; Image.FillMethod = FillMethod;
Image.OriginHorizontal = { Left: 0, Right: 1 }; Image.OriginVertical = { Bottom: 0, Top: 1 };
Image.Origin90 = { BottomLeft: 0, TopLeft: 1, TopRight: 2, BottomRight: 3 }; Image.Origin180 = { Bottom: 0, Left: 1, Top: 2, Right: 3 }; Image.Origin360 = { Bottom: 0, Right: 1, Top: 2, Left: 3 };
export class RawImage extends Image { get texture() { return this._sprite ? this._sprite.texture : null; } set texture(t) { this.sprite = t && t.sprite ? t.sprite : t; } }
RawImage.schema = Image.schema;
registerComponent(RawImage, { name: 'RawImage', menu: 'UI/Raw Image', single: true });

/* ------------------------------------------------------------------ Text (legacy) + TextMeshPro aliases */
export const TextAnchor = { UpperLeft: 'UpperLeft', UpperCenter: 'UpperCenter', UpperRight: 'UpperRight', MiddleLeft: 'MiddleLeft', MiddleCenter: 'MiddleCenter', MiddleRight: 'MiddleRight', LowerLeft: 'LowerLeft', LowerCenter: 'LowerCenter', LowerRight: 'LowerRight' };
export const TextAlignmentOptions = { TopLeft: 'UpperLeft', Top: 'UpperCenter', TopRight: 'UpperRight', Left: 'MiddleLeft', Center: 'MiddleCenter', Right: 'MiddleRight', BottomLeft: 'LowerLeft', Bottom: 'LowerCenter', BottomRight: 'LowerRight', Midline: 'MiddleCenter', Justified: 'MiddleLeft', Capline: 'MiddleCenter', Baseline: 'LowerCenter' };
export const FontStyle = { Normal: 'Normal', Bold: 'Bold', Italic: 'Italic', BoldAndItalic: 'BoldAndItalic' };
export const FontStyles = { Normal: 'Normal', Bold: 'Bold', Italic: 'Italic', Underline: 'Underline', UpperCase: 'UpperCase' };
export const HorizontalWrapMode = { Wrap: 'Wrap', Overflow: 'Overflow' }; export const VerticalWrapMode = { Truncate: 'Truncate', Overflow: 'Overflow' };
function richText(s) {
  const esc = String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return esc.replace(/&lt;(\/?)(b|i|u|s)&gt;/g, '<$1$2>').replace(/&lt;color=(#[0-9a-fA-F]{3,8}|[a-zA-Z]+)&gt;/g, (m, c) => `<span style="color:${/^#|^[a-zA-Z]+$/.test(c) ? c : 'inherit'}">`).replace(/&lt;\/color&gt;/g, '</span>')
    .replace(/&lt;size=(\d+)%?&gt;/g, '<span style="font-size:$1px">').replace(/&lt;\/size&gt;/g, '</span>').replace(/\n/g, '<br>');
}
export class Text extends MaskableGraphic {
  constructor() { super(); this._text = 'New Text'; this._size = 36; this._font = null; this.fontStyle = 'Normal'; this.alignment = 'UpperLeft'; this.lineSpacing = 1; this.richText = true; this.horizontalOverflow = 'Wrap'; this.verticalOverflow = 'Overflow'; this.bestFit = false; this._color = new Color(0.196, 0.196, 0.196, 1); this.cache = ''; this._raycast = false; this.enableAutoSizing = false; }
  get text() { return this._text; } set text(v) { this._text = v === null || v === undefined ? '' : String(v); }
  get fontSize() { return this._size; } set fontSize(v) { this._size = v; }
  get font() { return this._font; } set font(f) { this._font = f; }
  get SetText() { return (t, ...a) => { this.text = a.length ? ctx.engine.U.String_.Format(t, ...a) : t; }; }
  get preferredWidth() { return this.el ? this.el.scrollWidth : 0; } get preferredHeight() { return this.el ? this.el.scrollHeight : 0; }
  get textInfo() { return { characterCount: this._text.length }; }
  uiUpdate() {
    const el = this.el; if (!el) return; this.bind();
    const c = this.effectiveColor(); const al = TextAlignmentOptions[this.alignment] || this.alignment;
    const key = [this._text, this._size, c.toCss(), this.fontStyle, al, this.lineSpacing, this.horizontalOverflow, this._font && this._font.family, this._enabled, this._raycast].join('|');
    if (key === this.cache) return; this.cache = key;
    const st = el.style; this.applyCommon(el);
    st.display = this._enabled && this.gameObject.activeInHierarchy ? 'flex' : 'none'; st.flexDirection = 'column';
    const v = al.startsWith('Upper') ? 'flex-start' : al.startsWith('Lower') ? 'flex-end' : 'center';
    const h = al.endsWith('Left') ? 'left' : al.endsWith('Right') ? 'right' : 'center';
    st.justifyContent = v; st.textAlign = h; st.color = c.toCss(); st.fontSize = this._size + 'px'; st.lineHeight = String(1.15 * this.lineSpacing);
    st.fontFamily = this._font && this._font.family ? `'${this._font.family}', Arial, sans-serif` : "Arial, 'Liberation Sans', Roboto, sans-serif";
    st.fontWeight = /Bold/.test(this.fontStyle) ? '700' : '400'; st.fontStyle = /Italic/.test(this.fontStyle) ? 'italic' : 'normal';
    st.whiteSpace = this.horizontalOverflow === 'Overflow' ? 'pre' : 'pre-wrap'; st.overflowWrap = 'break-word'; st.overflow = 'visible'; st.userSelect = 'none';
    const inner = this.richText ? richText(this._text) : String(this._text).replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
    if (!el.$textNode) { el.$textNode = document.createElement('div'); el.appendChild(el.$textNode); }
    el.$textNode.innerHTML = inner;
  }
}
Text.schema = [{ n: 'text', t: 'text', label: 'Text' }, { n: 'font', t: 'Font', label: 'Font' }, { n: 'fontStyle', t: 'enum', o: ['Normal', 'Bold', 'Italic', 'BoldAndItalic'], label: 'Font Style' }, { n: 'fontSize', t: 'int', label: 'Font Size' }, { n: 'lineSpacing', t: 'float', label: 'Line Spacing' }, { n: 'richText', t: 'bool', label: 'Rich Text' }, { n: 'alignment', t: 'enum', o: Object.keys(TextAnchor), label: 'Alignment' }, { n: 'horizontalOverflow', t: 'enum', o: ['Wrap', 'Overflow'], label: 'Horizontal Overflow' }, { n: 'color', t: 'Color', label: 'Color' }, { n: 'raycastTarget', t: 'bool', label: 'Raycast Target' }];
registerComponent(Text, { name: 'Text', menu: 'UI/Text', single: true });
export class TextMeshProUGUI extends Text { constructor() { super(); this._color = Color.white; } get fontSizeMax() { return this._size; } set fontSizeMax(v) {} get fontSizeMin() { return 1; } set fontSizeMin(v) {} }
TextMeshProUGUI.schema = Text.schema;
registerComponent(TextMeshProUGUI, { name: 'TextMeshProUGUI', menu: 'UI/Text - TextMeshPro', single: true });
Text.$matches = (c) => c instanceof Text;
export const TMP_Text = Text; export const TextMeshPro = TextMeshProUGUI;

/* ------------------------------------------------------------------ Selectables */
export const Transition = { None: 'None', ColorTint: 'ColorTint' };
export class ColorBlock { constructor() { this.normalColor = Color.white; this.highlightedColor = new Color(0.96, 0.96, 0.96, 1); this.pressedColor = new Color(0.78, 0.78, 0.78, 1); this.selectedColor = new Color(0.96, 0.96, 0.96, 1); this.disabledColor = new Color(0.78, 0.78, 0.78, 0.5); this.colorMultiplier = 1; this.fadeDuration = 0.1; } clone() { return Object.assign(new ColorBlock(), this); } static get defaultColorBlock() { return new ColorBlock(); } }
ColorBlock.prototype.$struct = true;
export class Selectable extends Behaviour {
  constructor() { super(); this._interactable = true; this.transition = 'ColorTint'; this.colors = new ColorBlock(); this.state = 'normal'; this.targetGraphic = null; }
  get interactable() { return this._interactable; } set interactable(v) { this._interactable = !!v; this.applyTint(); }
  IsInteractable() { return this._interactable && this._enabled; }
  graphic() { return this.targetGraphic || this.gameObject.GetComponent(Image) || this.gameObject.GetComponent(Graphic); }
  applyTint() { const g = this.graphic(); if (!g || this.transition !== 'ColorTint') return; const cb = this.colors; g.tint = !this.IsInteractable() ? cb.disabledColor : this.state === 'pressed' ? cb.pressedColor : this.state === 'hover' ? cb.highlightedColor : cb.normalColor; }
  uiPointerDown() { if (!this.IsInteractable()) return; this.state = 'pressed'; this.applyTint(); }
  uiPointerUp(d, e, click) { this.state = 'normal'; this.applyTint(); if (click && this.IsInteractable()) this.onClicked(d); }
  uiHover(on) { if (this.state !== 'pressed') { this.state = on ? 'hover' : 'normal'; this.applyTint(); } }
  onClicked() {}
  onAttach() { if (!this.gameObject.GetComponent(RectTransform)) this.gameObject.AddComponent(RectTransform); }
  onLoaded() { this.applyTint(); }
  Select() {} OnSelect() {}
}
Selectable.$matches = (c) => c instanceof Selectable;
export class ButtonClickedEvent extends UnityEvent {}
export class Button extends Selectable {
  constructor() { super(); this.onClick = new ButtonClickedEvent(); }
  onClicked() { const eng = this.gameObject.$engine; if (eng && eng.playing) { try { this.onClick.Invoke(); } catch (e) { eng.reportError(e, this); } } }
  uiUpdate() { this.applyTint(); }
}
Button.schema = [{ n: 'interactable', t: 'bool', label: 'Interactable' }, { n: 'transition', t: 'enum', o: ['None', 'ColorTint'], labels: ['None', 'Color Tint'], label: 'Transition' }, { n: 'onClick', t: 'UnityEvent', label: 'On Click ()' }];
registerComponent(Button, { name: 'Button', menu: 'UI/Button', single: true });

export class Slider extends Selectable {
  constructor() { super(); this._min = 0; this._max = 1; this._value = 0; this.wholeNumbers = false; this.direction = 'LeftToRight'; this.onValueChanged = new UnityEvent(); this.fillColor = Color.white; this.handleColor = Color.white; this.backgroundColor = new Color(0.85, 0.85, 0.85, 1); this.parts = null; this.cache = ''; }
  get minValue() { return this._min; } set minValue(v) { this._min = v; this.value = this._value; }
  get maxValue() { return this._max; } set maxValue(v) { this._max = v; this.value = this._value; }
  get value() { return this._value; } set value(v) { this.Set(v, true); }
  get normalizedValue() { return this._max === this._min ? 0 : (this._value - this._min) / (this._max - this._min); } set normalizedValue(v) { this.value = this._min + (this._max - this._min) * v; }
  SetValueWithoutNotify(v) { this.Set(v, false); }
  Set(v, notify) { v = Mathf.Clamp(+v, this._min, this._max); if (this.wholeNumbers) v = Math.round(v); if (v === this._value) return; this._value = v; if (notify && this.gameObject && this.gameObject.$engine.playing) this.onValueChanged.Invoke(v); }
  ensureParts() {
    const rt = this.gameObject.GetComponent(RectTransform); const el = rt && rt.el; if (!el) return null;
    if (!this.parts) {
      const mk = (cls) => { const d = document.createElement('div'); d.className = cls; d.style.position = 'absolute'; d.style.pointerEvents = 'none'; el.appendChild(d); return d; };
      const bg = mk('sl-bg'), fill = mk('sl-fill'), handle = mk('sl-handle');
      Object.assign(bg.style, { left: '0', right: '0', top: '25%', bottom: '25%', borderRadius: '999px' }); Object.assign(fill.style, { left: '0', top: '25%', bottom: '25%', borderRadius: '999px' }); Object.assign(handle.style, { top: '-10%', bottom: '-10%', aspectRatio: '1', borderRadius: '50%', transform: 'translateX(-50%)', boxShadow: '0 1px 3px rgba(0,0,0,.4)' });
      this.parts = { bg, fill, handle };
      el.style.pointerEvents = 'auto'; el.classList.add('ui-hit');
      const set = (e) => { if (!this.IsInteractable()) return; const r = el.getBoundingClientRect(); const t = Mathf.Clamp01((e.clientX - r.left) / Math.max(1, r.width)); this.normalizedValue = this.direction === 'RightToLeft' ? 1 - t : t; };
      el.addEventListener('pointerdown', (e) => { if (!this.gameObject.$engine.playing) return; e.stopPropagation(); el.setPointerCapture(e.pointerId); this.dragging = true; set(e); });
      el.addEventListener('pointermove', (e) => { if (this.dragging) set(e); });
      el.addEventListener('pointerup', () => { this.dragging = false; }); el.addEventListener('pointercancel', () => { this.dragging = false; });
    }
    return this.parts;
  }
  uiUpdate() {
    const p = this.ensureParts(); if (!p) return; const t = this.normalizedValue; const pct = (this.direction === 'RightToLeft' ? 1 - t : t) * 100;
    const key = [pct.toFixed(2), this.fillColor.toCss(), this.handleColor.toCss(), this.backgroundColor.toCss(), this._interactable].join('|'); if (key === this.cache) return; this.cache = key;
    p.bg.style.background = this.backgroundColor.toCss(); p.fill.style.background = this.fillColor.toCss(); p.handle.style.background = this.handleColor.toCss();
    p.fill.style.width = pct + '%'; if (this.direction === 'RightToLeft') { p.fill.style.left = 'auto'; p.fill.style.right = '0'; p.fill.style.width = (t * 100) + '%'; } p.handle.style.left = pct + '%';
    p.handle.style.opacity = this._interactable ? '1' : '0.5';
  }
}
Slider.schema = [{ n: 'interactable', t: 'bool', label: 'Interactable' }, { n: 'direction', t: 'enum', o: ['LeftToRight', 'RightToLeft'], label: 'Direction' }, { n: 'minValue', t: 'float', label: 'Min Value' }, { n: 'maxValue', t: 'float', label: 'Max Value' }, { n: 'wholeNumbers', t: 'bool', label: 'Whole Numbers' }, { n: 'value', t: 'float', label: 'Value' }, { n: 'backgroundColor', t: 'Color', label: 'Background Color' }, { n: 'fillColor', t: 'Color', label: 'Fill Color' }, { n: 'handleColor', t: 'Color', label: 'Handle Color' }, { n: 'onValueChanged', t: 'UnityEvent', label: 'On Value Changed (Single)' }];
registerComponent(Slider, { name: 'Slider', menu: 'UI/Slider', single: true });

export class Toggle extends Selectable {
  constructor() { super(); this._on = true; this.onValueChanged = new UnityEvent(); this.box = null; this.group = null; this.checkColor = new Color(0.2, 0.2, 0.2, 1); }
  get isOn() { return this._on; } set isOn(v) { v = !!v; if (v === this._on) return; this._on = v; if (this.gameObject && this.gameObject.$engine.playing) this.onValueChanged.Invoke(v); }
  SetIsOnWithoutNotify(v) { this._on = !!v; }
  onClicked() { this.isOn = !this._on; }
  uiUpdate() {
    const rt = this.gameObject.GetComponent(RectTransform); const el = rt && rt.el; if (!el) return;
    if (!this.box) { this.box = document.createElement('div'); Object.assign(this.box.style, { position: 'absolute', left: '0', top: '50%', transform: 'translateY(-50%)', height: 'min(100%, 40px)', aspectRatio: '1', background: '#fff', borderRadius: '4px', boxShadow: 'inset 0 0 0 2px #bbb', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: '700', pointerEvents: 'none' }); el.appendChild(this.box); el.style.pointerEvents = 'auto'; el.classList.add('ui-hit'); const g = new GraphicProxy(this); UISystem.bindPointer(g); }
    this.box.textContent = this._on ? '✓' : ''; this.box.style.color = this.checkColor.toCss(); this.box.style.fontSize = '80%';
  }
}
class GraphicProxy { constructor(sel) { this.sel = sel; this.raycastTarget = true; } get gameObject() { return this.sel.gameObject; } get el() { const r = this.sel.gameObject.GetComponent(RectTransform); return r && r.el; } interactableChain() { return true; } }
Toggle.schema = [{ n: 'interactable', t: 'bool', label: 'Interactable' }, { n: 'isOn', t: 'bool', label: 'Is On' }, { n: 'onValueChanged', t: 'UnityEvent', label: 'On Value Changed (Boolean)' }];
registerComponent(Toggle, { name: 'Toggle', menu: 'UI/Toggle', single: true });
export class ToggleGroup extends Behaviour { constructor() { super(); this.allowSwitchOff = false; } }

export const ContentType = { Standard: 'Standard', IntegerNumber: 'IntegerNumber', DecimalNumber: 'DecimalNumber', Alphanumeric: 'Alphanumeric', Name: 'Name', EmailAddress: 'EmailAddress', Password: 'Password', Pin: 'Pin' };
export class InputField extends Selectable {
  constructor() { super(); this._text = ''; this.placeholder = 'Enter text...'; this.characterLimit = 0; this.contentType = 'Standard'; this.fontSize = 36; this.textColor = new Color(0.2, 0.2, 0.2, 1); this.onValueChanged = new UnityEvent(); this.onEndEdit = new UnityEvent(); this.onSubmit = new UnityEvent(); this.input = null; this.readOnly = false; }
  get text() { return this.input ? this.input.value : this._text; } set text(v) { this._text = String(v ?? ''); if (this.input) this.input.value = this._text; }
  get isFocused() { return this.input && document.activeElement === this.input; }
  ActivateInputField() { this.input && this.input.focus(); } DeactivateInputField() { this.input && this.input.blur(); } Select() { this.ActivateInputField(); }
  uiUpdate() {
    const rt = this.gameObject.GetComponent(RectTransform); const el = rt && rt.el; if (!el) return;
    if (!this.input) {
      const i = this.input = document.createElement('input'); i.value = this._text;
      Object.assign(i.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', border: 'none', outline: 'none', background: 'transparent', padding: '0 10px', boxSizing: 'border-box', font: 'inherit', pointerEvents: 'auto' });
      i.addEventListener('pointerdown', e => e.stopPropagation());
      i.addEventListener('input', () => { this._text = i.value; if (this.gameObject.$engine.playing) this.onValueChanged.Invoke(i.value); });
      i.addEventListener('change', () => { if (this.gameObject.$engine.playing) this.onEndEdit.Invoke(i.value); });
      i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { i.blur(); if (this.gameObject.$engine.playing) this.onSubmit.Invoke(i.value); } });
      el.appendChild(i);
    }
    const i = this.input; i.placeholder = this.placeholder; i.maxLength = this.characterLimit > 0 ? this.characterLimit : 524288; i.readOnly = this.readOnly || !this._interactable || !this.gameObject.$engine.playing;
    i.type = this.contentType === 'Password' || this.contentType === 'Pin' ? 'password' : this.contentType === 'EmailAddress' ? 'email' : 'text';
    i.inputMode = this.contentType === 'IntegerNumber' || this.contentType === 'Pin' ? 'numeric' : this.contentType === 'DecimalNumber' ? 'decimal' : 'text';
    i.style.fontSize = this.fontSize + 'px'; i.style.color = this.textColor.toCss();
  }
}
InputField.schema = [{ n: 'interactable', t: 'bool', label: 'Interactable' }, { n: 'text', t: 'string', label: 'Text' }, { n: 'placeholder', t: 'string', label: 'Placeholder' }, { n: 'characterLimit', t: 'int', label: 'Character Limit' }, { n: 'contentType', t: 'enum', o: Object.keys(ContentType), label: 'Content Type' }, { n: 'fontSize', t: 'int', label: 'Font Size' }, { n: 'textColor', t: 'Color', label: 'Text Color' }, { n: 'readOnly', t: 'bool', label: 'Read Only' }, { n: 'onValueChanged', t: 'UnityEvent', label: 'On Value Changed (String)' }, { n: 'onEndEdit', t: 'UnityEvent', label: 'On End Edit (String)' }];
registerComponent(InputField, { name: 'InputField', menu: 'UI/Input Field', single: true });
export class TMP_InputField extends InputField {}
TMP_InputField.schema = InputField.schema;
registerComponent(TMP_InputField, { name: 'TMP_InputField', menu: 'UI/Input Field - TextMeshPro', single: true });

export class CanvasGroup extends Behaviour {
  constructor() { super(); this._alpha = 1; this.interactable = true; this.blocksRaycasts = true; this.ignoreParentGroups = false; }
  get alpha() { return this._alpha; } set alpha(v) { this._alpha = Mathf.Clamp01(v); }
  uiUpdate() { if (this.$lastAlpha === this._alpha) return; this.$lastAlpha = this._alpha; for (const g of this.gameObject.GetComponentsInChildren(Graphic, true)) g.cache = ''; }
}
CanvasGroup.schema = [{ n: 'alpha', t: 'float', range: [0, 1], label: 'Alpha' }, { n: 'interactable', t: 'bool', label: 'Interactable' }, { n: 'blocksRaycasts', t: 'bool', label: 'Blocks Raycasts' }];
registerComponent(CanvasGroup, { name: 'CanvasGroup', menu: 'Layout/Canvas Group', single: true });

/* ------------------------------------------------------------------ Joystick (mobile) */
export const AxisOptions = { Both: 'Both', Horizontal: 'Horizontal', Vertical: 'Vertical' };
export class Joystick extends Behaviour {
  constructor() { super(); this.handleRange = 1; this.deadZone = 0; this.axisOptions = 'Both'; this.joystickType = 'Fixed'; this.drivesInputAxes = true; this.backgroundColor = new Color(1, 1, 1, 0.25); this.handleColor = new Color(1, 1, 1, 0.75); this._input = new Vector2(); this.parts = null; this.onDown = null; }
  get Horizontal() { return this.axisOptions === 'Vertical' ? 0 : this._input.x; } get Vertical() { return this.axisOptions === 'Horizontal' ? 0 : this._input.y; }
  get Direction() { return new Vector2(this.Horizontal, this.Vertical); }
  onAttach() { if (!this.gameObject.GetComponent(RectTransform)) this.gameObject.AddComponent(RectTransform); }
  onDetach() { this.release(); }
  release() { this._input = new Vector2(); if (this.drivesInputAxes) { Input._virtualAxes.h = 0; Input._virtualAxes.v = 0; } if (this.parts) this.parts.handle.style.transform = 'translate(-50%,-50%)'; }
  uiUpdate() {
    const rt = this.gameObject.GetComponent(RectTransform); const el = rt && rt.el; if (!el) return;
    if (!this.parts) {
      const bg = document.createElement('div'), handle = document.createElement('div');
      Object.assign(bg.style, { position: 'absolute', inset: '0', borderRadius: '50%', pointerEvents: 'none' }); Object.assign(handle.style, { position: 'absolute', left: '50%', top: '50%', width: '45%', height: '45%', borderRadius: '50%', transform: 'translate(-50%,-50%)', pointerEvents: 'none' });
      el.appendChild(bg); el.appendChild(handle); this.parts = { bg, handle }; el.style.pointerEvents = 'auto'; el.classList.add('ui-hit');
      let id = null;
      const move = (e) => { const r = el.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2; const rad = r.width / 2 * this.handleRange; let dx = (e.clientX - cx) / rad, dy = -(e.clientY - cy) / rad; const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; } if (Math.hypot(dx, dy) < this.deadZone) { dx = 0; dy = 0; } this._input = new Vector2(dx, dy); handle.style.transform = `translate(calc(-50% + ${dx * r.width / 2 * this.handleRange}px), calc(-50% + ${-dy * r.height / 2 * this.handleRange}px))`; if (this.drivesInputAxes) { Input._virtualAxes.h = this.Horizontal; Input._virtualAxes.v = this.Vertical; } };
      el.addEventListener('pointerdown', (e) => { if (!this.gameObject.$engine.playing) return; e.stopPropagation(); id = e.pointerId; el.setPointerCapture(e.pointerId); overUI++; move(e); });
      el.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e); });
      const up = (e) => { if (e.pointerId !== id) return; id = null; overUI = Math.max(0, overUI - 1); this.release(); };
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    }
    this.parts.bg.style.background = `radial-gradient(circle, ${this.backgroundColor.toCss()} 0%, ${this.backgroundColor.toCss()} 60%, transparent 61%), ${this.backgroundColor.toCss()}`; this.parts.bg.style.background = this.backgroundColor.toCss(); this.parts.bg.style.border = '2px solid rgba(255,255,255,.35)';
    this.parts.handle.style.background = this.handleColor.toCss();
  }
}
Joystick.schema = [{ n: 'handleRange', t: 'float', label: 'Handle Range' }, { n: 'deadZone', t: 'float', range: [0, 1], label: 'Dead Zone' }, { n: 'axisOptions', t: 'enum', o: ['Both', 'Horizontal', 'Vertical'], label: 'Axis Options' }, { n: 'drivesInputAxes', t: 'bool', label: 'Drive Input.GetAxis' }, { n: 'backgroundColor', t: 'Color', label: 'Background Color' }, { n: 'handleColor', t: 'Color', label: 'Handle Color' }];
registerComponent(Joystick, { name: 'Joystick', menu: 'UI/Joystick (Mobile)', single: true });
for (const n of ['FixedJoystick', 'FloatingJoystick', 'VariableJoystick', 'DynamicJoystick']) { const C = class extends Joystick {}; Object.defineProperty(C, 'name', { value: n }); C.schema = Joystick.schema; registerComponent(C, { name: n, single: true }); }
export const FixedJoystick = Joystick, FloatingJoystick = Joystick, VariableJoystick = Joystick, DynamicJoystick = Joystick;

/* ------------------------------------------------------------------ pointer interfaces (for `class X : MonoBehaviour, IPointerClickHandler`) */
export const IPointerClickHandler = { $isInterface: true, name: 'IPointerClickHandler' }; export const IPointerDownHandler = { $isInterface: true, name: 'IPointerDownHandler' };
export const IPointerUpHandler = { $isInterface: true, name: 'IPointerUpHandler' }; export const IPointerEnterHandler = { $isInterface: true, name: 'IPointerEnterHandler' };
export const IPointerExitHandler = { $isInterface: true, name: 'IPointerExitHandler' }; export const IDragHandler = { $isInterface: true, name: 'IDragHandler' };
export const IBeginDragHandler = { $isInterface: true, name: 'IBeginDragHandler' }; export const IEndDragHandler = { $isInterface: true, name: 'IEndDragHandler' };
export const ISelectHandler = { $isInterface: true, name: 'ISelectHandler' }; export const IDeselectHandler = { $isInterface: true, name: 'IDeselectHandler' };
export const ISubmitHandler = { $isInterface: true, name: 'ISubmitHandler' };
