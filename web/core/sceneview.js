// Scene view: editor camera with touch/mouse navigation, picking, the Unity tool set (View, Move,
// Rotate, Scale, Rect, Transform), Pivot/Center and Global/Local handles, increment snapping, draw
// modes, scene lighting/effects toggles, scene visibility & picking, layer visibility, selection
// outline, component gizmos and the orientation gizmo in the corner. It renders only on demand.
import * as THREE from '../engine/lib/three/three.module.js';
import { TransformControls } from '../engine/lib/three/addons/controls/TransformControls.js';
import { Vector3, Quaternion } from '../engine/math.js';

const ICONS = {};
function iconTexture(kind) {
  if (ICONS[kind]) return ICONS[kind];
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineWidth = 4; g.lineCap = 'round'; g.lineJoin = 'round';
  g.shadowColor = 'rgba(0,0,0,.8)'; g.shadowBlur = 4;
  if (kind === 'camera') { g.strokeRect(8, 20, 34, 26); g.beginPath(); g.moveTo(42, 28); g.lineTo(56, 20); g.lineTo(56, 46); g.lineTo(42, 38); g.closePath(); g.stroke(); }
  else if (kind === 'light') { g.beginPath(); g.arc(32, 28, 13, 0, Math.PI * 2); g.fillStyle = '#ffe680'; g.fill(); g.stroke(); g.beginPath(); g.moveTo(26, 46); g.lineTo(38, 46); g.moveTo(27, 53); g.lineTo(37, 53); g.stroke(); }
  else if (kind === 'audio') { g.beginPath(); g.moveTo(10, 26); g.lineTo(20, 26); g.lineTo(32, 14); g.lineTo(32, 50); g.lineTo(20, 38); g.lineTo(10, 38); g.closePath(); g.fill(); g.beginPath(); g.arc(34, 32, 12, -0.9, 0.9); g.stroke(); g.beginPath(); g.arc(34, 32, 22, -0.9, 0.9); g.stroke(); }
  else if (kind === 'particles') { for (const [x, y, r] of [[18, 42, 6], [32, 22, 8], [46, 38, 5], [40, 12, 4], [16, 16, 4]]) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); } }
  else { g.beginPath(); g.arc(32, 32, 10, 0, Math.PI * 2); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; ICONS[kind] = t; return t;
}
const toT = (v) => new THREE.Vector3(v.x, v.y, -v.z);
const worldPosT = (go) => { go.obj3d.updateWorldMatrix(true, false); return go.obj3d.getWorldPosition(new THREE.Vector3()); };
const worldQuatT = (go) => { go.obj3d.updateWorldMatrix(true, false); return go.obj3d.getWorldQuaternion(new THREE.Quaternion()); };
const setWorldPosT = (go, p) => { go.transform.position = new Vector3(p.x, p.y, -p.z); };
const setWorldQuatT = (go, q) => { go.transform.rotation = new Quaternion(-q.x, -q.y, q.z, q.w); };
const SCENE_BG = 0x474747; // Unity's scene view background when the skybox is turned off

// Selection outline: the selected meshes are drawn into the stencil buffer, then a hull pushed out
// along smoothed normals (constant width in pixels) is drawn where the stencil is empty.
const OUTLINE_VS = `
#include <common>
#include <skinning_pars_vertex>
attribute vec3 outlineNormal;
uniform float thickness; uniform vec2 res;
void main() {
  vec3 objectNormal = outlineNormal;
  #include <skinbase_vertex>
  #include <begin_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  vec4 clip = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
  vec3 n = normalize(normalMatrix * objectNormal);
  vec2 cn = (projectionMatrix * vec4(n, 0.0)).xy;
  float l = length(cn); if (l > 1e-5) clip.xy += cn / l * thickness * clip.w * 2.0 / res;
  gl_Position = clip;
}`;
const OUTLINE_FS = 'uniform vec3 color; void main() { gl_FragColor = vec4(color, 1.0); }';
function outlineGeometry(g) {
  if (g.userData.outlineGeo) return g.userData.outlineGeo;
  const pos = g.attributes.position; if (!pos) return null;
  const n = pos.count; const nrm = g.attributes.normal; const out = new Float32Array(n * 3); const acc = new Map();
  const key = (i) => `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
  for (let i = 0; i < n; i++) { const k = key(i); let a = acc.get(k); if (!a) acc.set(k, a = [0, 0, 0]); if (nrm) { a[0] += nrm.getX(i); a[1] += nrm.getY(i); a[2] += nrm.getZ(i); } else { a[0] += pos.getX(i); a[1] += pos.getY(i); a[2] += pos.getZ(i); } }
  for (let i = 0; i < n; i++) { const a = acc.get(key(i)); const l = Math.hypot(a[0], a[1], a[2]) || 1; out[i * 3] = a[0] / l; out[i * 3 + 1] = a[1] / l; out[i * 3 + 2] = a[2] / l; }
  const og = new THREE.BufferGeometry(); for (const [k, v] of Object.entries(g.attributes)) og.setAttribute(k, v); if (g.index) og.setIndex(g.index);
  og.setAttribute('outlineNormal', new THREE.BufferAttribute(out, 3)); for (const gr of g.groups) og.addGroup(gr.start, gr.count, gr.materialIndex);
  g.userData.outlineGeo = og; return og;
}

export class SceneView {
  constructor(editor, host) {
    this.ed = editor; this.host = host; this.engine = editor.engine;
    this.cam = new THREE.PerspectiveCamera(60, 1, 0.03, 5000);
    this.ortho = new THREE.OrthographicCamera(-5, 5, 5, -5, -1000, 5000);
    this.pivot = new THREE.Vector3(0, 0, 0); this.dist = 12; this.yaw = -0.6; this.pitch = 0.42; this.isOrtho = false; this.mode2D = false;
    this.helpers = new THREE.Scene();
    this.inScene = new THREE.Group(); this.inScene.userData.editorOnly = true; // drawn with depth inside the scene pass
    this.grid = new THREE.GridHelper(200, 200, 0x7a7a7a, 0x505050); this.grid.material.transparent = true; this.grid.material.opacity = 0.45; this.grid.material.depthWrite = false; this.inScene.add(this.grid);
    this.gizmoGroup = new THREE.Group(); this.helpers.add(this.gizmoGroup);
    this.outline = new THREE.Group(); this.inScene.add(this.outline);
    this.silhouette = new THREE.Scene();
    this.maskMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp, side: THREE.DoubleSide });
    const hull = (col) => new THREE.ShaderMaterial({ vertexShader: OUTLINE_VS, fragmentShader: OUTLINE_FS, uniforms: { color: { value: new THREE.Color(col) }, thickness: { value: 2 }, res: { value: new THREE.Vector2(1, 1) } }, depthWrite: false, depthTest: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, side: THREE.DoubleSide });
    this.hullMat = hull(0xf7941e); this.hullMat2 = hull(0xc77418);
    this.icons = new THREE.Group(); this.helpers.add(this.icons);
    this.debugLines = new THREE.Group(); this.helpers.add(this.debugLines);
    // default "scene lighting off" rig: a light from the camera, like Unity's
    this.headLight = new THREE.DirectionalLight(0xffffff, 1.1); this.headAmb = new THREE.HemisphereLight(0xffffff, 0x555555, 0.65);
    this.wireMat = new THREE.MeshBasicMaterial({ color: 0xc8c8c8, wireframe: true });
    this.wireOver = new THREE.MeshBasicMaterial({ color: 0x0a0a0a, wireframe: true, transparent: true, opacity: 0.45, depthFunc: THREE.LessEqualDepth });
    // the gizmos edit a proxy object; its changes are applied to every selected object
    this.proxy = new THREE.Object3D(); this.helpers.add(this.proxy);
    this.tc = new TransformControls(this.cam, host); this.tc.setSize(1.1); this.helpers.add(this.tc);
    this.tc2 = new TransformControls(this.cam, host); this.tc2.setMode('rotate'); this.tc2.setSize(1.55); this.helpers.add(this.tc2); // Transform tool rings
    for (const tc of [this.tc, this.tc2]) {
      tc.addEventListener('dragging-changed', (e) => this.onDragging(tc, e.value));
      tc.addEventListener('objectChange', () => this.applyProxy(tc));
      tc.addEventListener('change', () => this.ed.requestRender());
    }
    this.tool = 'move'; this.space = 'local';
    this.hidden = new Set(); this.unpickable = new Set(); // GameObject sids (scene visibility / picking)
    this.rectCanvas = document.createElement('canvas'); this.rectCanvas.className = 'rect-tool'; host.appendChild(this.rectCanvas);
    this.bindInput();
    this.axisCanvas = document.createElement('canvas'); this.axisCanvas.className = 'view-gizmo'; this.axisCanvas.width = this.axisCanvas.height = 152; host.appendChild(this.axisCanvas);
    this.axisCanvas.addEventListener('click', (e) => this.onAxisClick(e));
    THREE.DefaultLoadingManager.onLoad = () => this.ed.requestRender();
    this.updateCamera();
  }
  get prefs() { return this.ed.prefs; }
  get activeCam() { return this.isOrtho || this.mode2D ? this.ortho : this.cam; }
  get dragging() { return !!(this.tc.dragging || this.tc2.dragging || this.rectDrag); }
  setTool(t) { this.tool = t; this.syncGizmo(); this.ed.requestRender(); }
  setSpace(s) { this.space = s; this.syncGizmo(); this.ed.requestRender(); }
  set2D(on) {
    this.mode2D = on;
    if (on) { this.saved3D = { yaw: this.yaw, pitch: this.pitch, pivot: this.pivot.clone(), dist: this.dist }; this.yaw = 0; this.pitch = 0; }
    else { if (this.saved3D) { Object.assign(this, { yaw: this.saved3D.yaw, pitch: this.saved3D.pitch, dist: this.saved3D.dist }); this.pivot.copy(this.saved3D.pivot); } }
    this.applyGrid(); this.syncGizmo(); this.updateCamera();
  }
  applyGrid() {
    const ax = this.mode2D ? 'Z' : (this.prefs.gridAxis || 'Y');
    this.grid.rotation.set(ax === 'Z' ? Math.PI / 2 : 0, 0, ax === 'X' ? Math.PI / 2 : 0);
    this.grid.visible = this.prefs.grid !== false;
  }
  updateCamera(render = true) {
    const cp = Math.cos(this.pitch); const off = new THREE.Vector3(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp).multiplyScalar(this.dist);
    for (const c of [this.cam, this.ortho]) { c.position.copy(this.pivot).add(off); c.lookAt(this.pivot); }
    const W = this.host.clientWidth || 1, H = this.host.clientHeight || 1; const a = W / H;
    this.cam.fov = +this.prefs.sceneFov || 60;
    this.cam.aspect = a; this.cam.near = Math.max(0.01, this.dist * 0.002); this.cam.far = Math.max(2000, this.dist * 50); this.cam.updateProjectionMatrix();
    const s = this.dist * 0.45; Object.assign(this.ortho, { left: -s * a, right: s * a, top: s, bottom: -s }); this.ortho.updateProjectionMatrix();
    this.tc.camera = this.tc2.camera = this.activeCam;
    if (render) this.ed.requestRender();
  }

  /* ------------------------------------------------------------------ input */
  bindInput() {
    const el = this.host; const ptrs = new Map(); let start = null, lastPinch = null, moved = false, downAt = 0;
    el.addEventListener('pointerdown', (e) => {
      if (this.ed.mode !== 'scene') return;
      if ((this.tc.dragging || this.tc2.dragging) && (this.tc.object || this.tc2.object)) { this.gizmoDown = true; return; }
      if (this.tool === 'rect' && e.button === 0 && this.rectDown(e)) { this.gizmoDown = true; el.setPointerCapture(e.pointerId); return; }
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); el.setPointerCapture(e.pointerId);
      start = { x: e.clientX, y: e.clientY, button: e.button, shift: e.shiftKey || e.altKey }; moved = false; downAt = performance.now(); lastPinch = null;
    });
    el.addEventListener('pointermove', (e) => {
      if (this.rectDrag && this.rectDrag.id === e.pointerId) { this.rectMove(e); return; }
      if (!ptrs.has(e.pointerId) || this.dragging) return;
      const p = ptrs.get(e.pointerId); const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 6) moved = true;
      if (!moved) return;
      if (ptrs.size >= 2) {
        const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        if (lastPinch) { this.dist = Math.min(4000, Math.max(0.05, this.dist * (lastPinch.d / Math.max(d, 1)))); this.pan(mid.x - lastPinch.mid.x, mid.y - lastPinch.mid.y); }
        lastPinch = { d, mid }; this.updateCamera(); return;
      }
      const panMode = this.tool === 'hand' || this.mode2D || start.button === 1 || (start.button === 0 && start.shift);
      if (panMode) this.pan(dx, dy); else { this.yaw -= dx * 0.008; this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch + dy * 0.008)); }
      this.updateCamera();
    });
    const up = (e) => {
      if (this.rectDrag && this.rectDrag.id === e.pointerId) { this.rectEnd(); this.gizmoDown = false; return; }
      if (this.gizmoDown) { this.gizmoDown = false; return; }
      if (!ptrs.has(e.pointerId)) return; ptrs.delete(e.pointerId);
      if (ptrs.size === 0 && !moved && !this.dragging && performance.now() - downAt < 600 && e.type === 'pointerup') this.pick(e);
      if (ptrs.size < 2) lastPinch = null;
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => { if (this.ed.mode !== 'scene') return; e.preventDefault(); this.dist = Math.min(4000, Math.max(0.05, this.dist * (e.deltaY > 0 ? 1.12 : 0.89))); this.updateCamera(); }, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  pan(dx, dy) {
    const c = this.activeCam; const H = this.host.clientHeight || 1;
    const scale = this.isOrtho || this.mode2D ? (this.dist * 0.9) / H : (2 * this.dist * Math.tan(this.cam.fov * Math.PI / 360)) / H;
    const right = new THREE.Vector3().setFromMatrixColumn(c.matrix, 0), upv = new THREE.Vector3().setFromMatrixColumn(c.matrix, 1);
    this.pivot.addScaledVector(right, -dx * scale).addScaledVector(upv, dy * scale);
  }
  ndc(x, y) { const r = this.host.getBoundingClientRect(); return new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1); }
  // all GameObjects under a screen point, nearest first (respects scene visibility and picking)
  hitsAt(clientX, clientY, withIcons = true) {
    const ray = new THREE.Raycaster(); ray.setFromCamera(this.ndc(clientX, clientY), this.activeCam); ray.params.Points.threshold = 0.2; ray.params.Line.threshold = 0.1;
    const restore = this.applyFilters();
    const targets = [];
    try {
      const hasPos = (o) => !(o.isMesh || o.isPoints) || !!(o.geometry && o.geometry.attributes && o.geometry.attributes.position);
      this.engine.root3d.traverseVisible(o => { if ((o.isMesh || o.isSprite || o.isPoints) && !o.userData.editorOnly && hasPos(o)) targets.push(o); });
      for (const o of this.engine.scene3d.children) if (o.isPoints && o.userData.go && o.visible && hasPos(o)) targets.push(o);
    } finally { restore(); }
    if (withIcons) this.icons.children.forEach(o => { if (o.visible) targets.push(o); });
    const out = [];
    for (const h of ray.intersectObjects(targets, false)) {
      let o = h.object; while (o && !o.userData.go) o = o.parent;
      const go = o && o.userData.go; if (!go || go.$destroyed || this.isUnpickable(go) || out.some(x => x.go === go)) continue;
      out.push({ go, point: h.point });
    }
    return out;
  }
  pick(e) {
    const hits = this.hitsAt(e.clientX, e.clientY);
    const additive = this.ed.multiSelect;
    if (!hits.length) { if (!additive) this.ed.select(null); return; }
    let go = hits[0].go;
    // Unity: the first click on a prefab instance selects its root; clicking again selects the part.
    // Clicking the same spot again cycles through overlapping objects.
    const cur = this.ed.selected;
    const root = this.prefabRoot(go);
    if (root && root !== go && !(cur && (cur === root || cur.transform.IsChildOf(root.transform)))) go = root;
    else if (cur && hits.length > 1 && this.lastPick && Math.hypot(e.clientX - this.lastPick.x, e.clientY - this.lastPick.y) < 8) {
      const i = hits.findIndex(h => h.go === cur); if (i >= 0) go = hits[(i + 1) % hits.length].go;
    }
    this.lastPick = { x: e.clientX, y: e.clientY };
    if (additive) this.ed.toggleSelect(go); else this.ed.select(go);
  }
  // the object a first click selects: the outermost prefab instance, or for a part of a model the model object itself
  prefabRoot(go) {
    let r = null; for (let t = go.transform; t; t = t.parent) if (t.gameObject.$prefabGuid) r = t.gameObject;
    if (!r && go.$generated) for (let t = go.transform; t; t = t.parent) if (!t.gameObject.$generated) { r = t.gameObject; break; }
    return r;
  }
  frame(go) {
    const list = go ? [go] : this.targets(); if (!list.length) return;
    const box = new THREE.Box3(); for (const g of list) { g.obj3d.updateWorldMatrix(true, true); box.expandByObject(g.obj3d, true); }
    let center, size;
    if (box.isEmpty() || !isFinite(box.min.x)) { center = worldPosT(list[0]); size = 2; } else { center = box.getCenter(new THREE.Vector3()); size = Math.max(0.5, box.getSize(new THREE.Vector3()).length()); }
    this.pivot.copy(center); this.dist = size * 1.3; this.updateCamera();
  }
  alignWithView(go) { const c = this.activeCam; const p = c.position, q = c.quaternion; go.transform.position = new Vector3(p.x, p.y, -p.z); go.transform.rotation = new Quaternion(-q.x, -q.y, q.z, q.w); }
  alignViewToSelected(go) {
    const p = worldPosT(go), q = worldQuatT(go);
    const back = new THREE.Vector3(0, 0, 1).applyQuaternion(q); // Unity forward (+Z) is -Z in three space, the camera looks down -Z
    this.dist = Math.max(1, this.dist); this.pivot.copy(p).addScaledVector(back, -this.dist);
    this.pitch = Math.asin(Math.max(-0.999, Math.min(0.999, back.y))); this.yaw = Math.atan2(back.x, back.z); this.updateCamera();
  }
  // a world point (Unity space) under the screen point, for drag & drop
  dropPoint(clientX, clientY) {
    const hit = this.hitsAt(clientX, clientY, false)[0];
    if (hit) return { point: new Vector3(hit.point.x, hit.point.y, -hit.point.z), go: hit.go };
    const ray = new THREE.Raycaster(); ray.setFromCamera(this.ndc(clientX, clientY), this.activeCam);
    const plane = this.mode2D ? new THREE.Plane(new THREE.Vector3(0, 0, 1), 0) : new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const p = new THREE.Vector3(); if (ray.ray.intersectPlane(plane, p) && p.distanceTo(this.activeCam.position) < this.dist * 6) return { point: new Vector3(p.x, p.y, -p.z), go: null };
    const q = ray.ray.at(this.dist, new THREE.Vector3()); return { point: new Vector3(q.x, q.y, -q.z), go: null };
  }

  /* ------------------------------------------------------------------ visibility & picking */
  isHidden(go) { for (let t = go.transform; t; t = t.parent) if (this.hidden.has(t.gameObject.$sid)) return true; return false; }
  isUnpickable(go) { for (let t = go.transform; t; t = t.parent) if (this.unpickable.has(t.gameObject.$sid) || this.hidden.has(t.gameObject.$sid)) return true; return false; }
  // hides hidden objects and objects on hidden layers for a render or raycast; returns the undo
  // the baked NavMesh (Window > AI > Navigation), drawn in blue on the walkable ground like Unity
  updateNavMesh() {
    if (this.navMesh) { this.inScene.remove(this.navMesh); this.navMesh.geometry.dispose(); this.navMesh.material.dispose(); this.navMesh = null; }
    const g = this.ed.navBaked; if (g && this.ed.prefs.showNavMesh) { this.navMesh = g.debugMesh(); if (this.navMesh) this.inScene.add(this.navMesh); }
    this.ed.requestRender && this.ed.requestRender();
  }
  applyFilters() {
    const saved = []; const mask = this.ed.layerMask ?? -1;
    if (this.hidden.size) for (const sid of this.hidden) { const go = this.engine.resolveRef(sid); if (go && !go.$destroyed && go.obj3d.visible) { saved.push(go.obj3d); go.obj3d.visible = false; } }
    if (mask !== -1) for (const go of this.engine.gos) {
      if (go.$destroyed || (mask & (1 << go.layer))) continue;
      const kids = new Set(go.transform._children.map(t => t.gameObject.obj3d));
      for (const o of go.obj3d.children) if (!kids.has(o) && o.visible) { saved.push(o); o.visible = false; }
    }
    return () => { for (const o of saved) o.visible = true; };
  }
  hiddenCount() { let n = 0; for (const s of this.hidden) if (this.engine.resolveRef(s)) n++; return n; }

  /* ------------------------------------------------------------------ handles (Move/Rotate/Scale/Transform) */
  // the selected root objects the tools act on (children of other selected objects are left out)
  targets() {
    const sel = (this.ed.selection || []).filter(g => g && !g.$destroyed && !g.$rect);
    return sel.filter(g => !sel.some(o => o !== g && g.transform.IsChildOf(o.transform)));
  }
  placeProxy() {
    const objs = this.targets(); if (!objs.length) return;
    const active = objs.includes(this.ed.selected) ? this.ed.selected : objs[objs.length - 1];
    let pos;
    if (this.prefs.pivotMode === 'center') {
      const box = new THREE.Box3(); for (const g of objs) { g.obj3d.updateWorldMatrix(true, true); box.expandByObject(g.obj3d); }
      if (box.isEmpty() || !isFinite(box.min.x)) { pos = new THREE.Vector3(); for (const g of objs) pos.add(worldPosT(g)); pos.multiplyScalar(1 / objs.length); } else pos = box.getCenter(new THREE.Vector3());
    } else pos = worldPosT(active);
    this.proxy.position.copy(pos); this.proxy.quaternion.copy(worldQuatT(active)); this.proxy.scale.set(1, 1, 1); this.proxy.updateMatrixWorld(true);
  }
  onDragging(tc, on) {
    if (on) {
      const other = tc === this.tc ? this.tc2 : this.tc;
      if (other.dragging) { tc.dragging = false; tc.axis = null; return; } // the other handle already took this touch
      this.ed.beginEdit && this.ed.beginEdit();
      this.ed.recordUndo('Transform');
      const p = this.proxy; this.gstart = { pos: p.position.clone(), quat: p.quaternion.clone(), objs: this.targets().map(go => ({ go, pos: worldPosT(go), quat: worldQuatT(go), ls: go.transform.localScale })) };
    } else if (this.gstart) {
      this.gstart = null; this.ed.markDirty(); this.ed.refreshInspector(); this.ed.endEdit && this.ed.endEdit(); this.placeProxy();
    }
    this.ed.requestRender();
  }
  applyProxy(tc) {
    const s = this.gstart; if (!s) return; const p = this.proxy; const center = this.prefs.pivotMode === 'center' || s.objs.length > 1;
    if (tc.mode === 'translate') { const d = p.position.clone().sub(s.pos); for (const o of s.objs) setWorldPosT(o.go, o.pos.clone().add(d)); }
    else if (tc.mode === 'rotate') {
      const dq = p.quaternion.clone().multiply(s.quat.clone().invert());
      for (const o of s.objs) { setWorldQuatT(o.go, dq.clone().multiply(o.quat).normalize()); if (center) setWorldPosT(o.go, s.pos.clone().add(o.pos.clone().sub(s.pos).applyQuaternion(dq))); }
    } else if (tc.mode === 'scale') {
      const r = p.scale; const inv = s.quat.clone().invert();
      for (const o of s.objs) {
        o.go.transform.localScale = new Vector3(o.ls.x * r.x, o.ls.y * r.y, o.ls.z * r.z);
        if (center) { const off = o.pos.clone().sub(s.pos).applyQuaternion(inv).multiply(r).applyQuaternion(s.quat); setWorldPosT(o.go, s.pos.clone().add(off)); }
      }
    }
    this.ed.liveInspector && this.ed.liveInspector();
    this.ed.requestRender();
  }
  syncGizmo() {
    const objs = this.targets();
    const handles = this.ed.mode === 'scene' && objs.length && ['move', 'rotate', 'scale', 'transform'].includes(this.tool);
    if (!handles) { this.tc.detach(); this.tc2.detach(); this.drawRect(); return; }
    const mode = this.tool === 'rotate' ? 'rotate' : this.tool === 'scale' ? 'scale' : 'translate';
    this.tc.setMode(mode);
    const world = this.space === 'global' && mode !== 'scale';
    this.tc.setSpace(world ? 'world' : 'local'); this.tc2.setSpace(this.space === 'global' ? 'world' : 'local');
    const snap = !!this.prefs.snap; const inc = this.prefs.snapInc || {};
    for (const tc of [this.tc, this.tc2]) { tc.setTranslationSnap(snap ? (+inc.move || 0.25) : null); tc.setRotationSnap(snap ? THREE.MathUtils.degToRad(+inc.rotate || 15) : null); tc.setScaleSnap(snap ? (+inc.scale || 0.1) : null); }
    if (!this.dragging) this.placeProxy();
    if (this.tc.object !== this.proxy) this.tc.attach(this.proxy);
    if (this.tool === 'transform') { if (this.tc2.object !== this.proxy) this.tc2.attach(this.proxy); } else this.tc2.detach();
    const d2 = this.mode2D;
    this.tc.showZ = !d2 || mode === 'rotate'; this.tc.showX = !(d2 && mode === 'rotate'); this.tc.showY = !(d2 && mode === 'rotate');
    this.tc2.showX = this.tc2.showY = !d2; this.tc2.showZ = true;
    this.drawRect();
  }

  /* ------------------------------------------------------------------ Rect tool */
  screenRect() {
    const objs = this.targets(); if (!objs.length) return null;
    const cam = this.activeCam; const W = this.host.clientWidth, H = this.host.clientHeight; if (!W || !H) return null;
    const box = new THREE.Box3(); for (const g of objs) { g.obj3d.updateWorldMatrix(true, true); box.expandByObject(g.obj3d); }
    if (box.isEmpty() || !isFinite(box.min.x)) { const p = worldPosT(objs[0]); box.setFromCenterAndSize(p, new THREE.Vector3(1, 1, 1)); }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const v = new THREE.Vector3();
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(cam);
      if (v.z > 1) continue; const sx = (v.x + 1) / 2 * W, sy = (1 - v.y) / 2 * H;
      x0 = Math.min(x0, sx); y0 = Math.min(y0, sy); x1 = Math.max(x1, sx); y1 = Math.max(y1, sy);
    }
    if (!isFinite(x0)) return null;
    return { x0, y0, x1, y1, center: box.getCenter(new THREE.Vector3()) };
  }
  rectHandles(r) { const mx = (r.x0 + r.x1) / 2, my = (r.y0 + r.y1) / 2; return [['tl', r.x0, r.y0], ['t', mx, r.y0], ['tr', r.x1, r.y0], ['r', r.x1, my], ['br', r.x1, r.y1], ['b', mx, r.y1], ['bl', r.x0, r.y1], ['l', r.x0, my]]; }
  drawRect() {
    const c = this.rectCanvas; const W = this.host.clientWidth, H = this.host.clientHeight; const dpr = window.devicePixelRatio || 1;
    const show = this.tool === 'rect' && this.ed.mode === 'scene';
    c.style.display = show ? '' : 'none'; if (!show) return;
    if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const r = this.screenRect(); this.lastRect = r; if (!r) return;
    g.strokeStyle = '#ffffff'; g.lineWidth = 1.2; g.setLineDash([]); g.strokeRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
    g.fillStyle = '#ffffff'; g.strokeStyle = '#4a8bf5';
    for (const [, x, y] of this.rectHandles(r)) { g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill(); g.lineWidth = 1.5; g.stroke(); }
    const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2; g.strokeStyle = '#4a8bf5'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, 6, 0, Math.PI * 2); g.stroke();
  }
  rectDown(e) {
    const r = this.screenRect(); if (!r) return false;
    const box = this.host.getBoundingClientRect(); const x = e.clientX - box.left, y = e.clientY - box.top;
    const rad = Math.max(8, Math.min(18, Math.min(r.x1 - r.x0, r.y1 - r.y0) * 0.3));
    let handle = null, best = Infinity; for (const [n, hx, hy] of this.rectHandles(r)) { const d = Math.hypot(hx - x, hy - y); if (d < rad && d < best) { handle = n; best = d; } }
    if (!handle && x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1) handle = 'move';
    if (!handle) return false;
    const objs = this.targets(); const active = objs.includes(this.ed.selected) ? this.ed.selected : objs[0];
    this.ed.beginEdit && this.ed.beginEdit(); this.ed.recordUndo('Rect Transform');
    // which local axes follow the screen's x and y
    const cam = this.activeCam; const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), upv = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    const q = worldQuatT(active); const axes = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1)].map(a => a.applyQuaternion(q));
    const ax = [0, 1, 2].sort((a, b) => Math.abs(axes[b].dot(right)) - Math.abs(axes[a].dot(right)))[0];
    const ay = [0, 1, 2].filter(i => i !== ax).sort((a, b) => Math.abs(axes[b].dot(upv)) - Math.abs(axes[a].dot(upv)))[0];
    this.rectDrag = { id: e.pointerId, handle, x, y, r, ax, ay, right, upv, wpp: this.worldPerPixel(r.center), objs: objs.map(go => ({ go, pos: worldPosT(go), ls: go.transform.localScale })) };
    return true;
  }
  worldPerPixel(pointT) {
    const H = this.host.clientHeight || 1; const cam = this.activeCam;
    if (cam.isOrthographicCamera) return (cam.top - cam.bottom) / H;
    const d = pointT.clone().sub(cam.position).dot(cam.getWorldDirection(new THREE.Vector3()));
    return 2 * Math.max(0.01, d) * Math.tan(this.cam.fov * Math.PI / 360) / H;
  }
  rectMove(e) {
    const d = this.rectDrag; const box = this.host.getBoundingClientRect(); const x = e.clientX - box.left, y = e.clientY - box.top;
    const dx = x - d.x, dy = y - d.y; const r = d.r; const h = d.handle;
    if (h === 'move') {
      const delta = d.right.clone().multiplyScalar(dx * d.wpp).addScaledVector(d.upv, -dy * d.wpp);
      for (const o of d.objs) setWorldPosT(o.go, o.pos.clone().add(delta));
    } else {
      let x0 = r.x0, y0 = r.y0, x1 = r.x1, y1 = r.y1;
      if (h.includes('l')) x0 = Math.min(x1 - 4, r.x0 + dx); if (h.includes('r')) x1 = Math.max(x0 + 4, r.x1 + dx);
      if (h.includes('t')) y0 = Math.min(y1 - 4, r.y0 + dy); if (h.includes('b')) y1 = Math.max(y0 + 4, r.y1 + dy);
      const sx = (x1 - x0) / Math.max(1, r.x1 - r.x0), sy = (y1 - y0) / Math.max(1, r.y1 - r.y0);
      const ncx = (x0 + x1) / 2 - (r.x0 + r.x1) / 2, ncy = (y0 + y1) / 2 - (r.y0 + r.y1) / 2;
      const cT = d.r.center;
      for (const o of d.objs) {
        const s = [o.ls.x, o.ls.y, o.ls.z]; s[d.ax] *= sx; s[d.ay] *= sy; o.go.transform.localScale = new Vector3(s[0], s[1], s[2]);
        // keep each object's offset from the rect centre proportional, then move with the centre
        const off = o.pos.clone().sub(cT); const ox = off.dot(d.right), oy = off.dot(d.upv);
        const p = o.pos.clone().addScaledVector(d.right, ox * (sx - 1) + ncx * d.wpp).addScaledVector(d.upv, oy * (sy - 1) - ncy * d.wpp);
        setWorldPosT(o.go, p);
      }
    }
    this.ed.liveInspector && this.ed.liveInspector(); this.ed.requestRender();
  }
  rectEnd() { this.rectDrag = null; this.ed.markDirty(); this.ed.refreshInspector(); this.ed.endEdit && this.ed.endEdit(); this.ed.requestRender(); }

  /* ------------------------------------------------------------------ selection visuals */
  rebuildSelection() {
    this.outline.clear(); this.gizmoGroup.clear(); this.silhouette.clear();
    this.syncGizmo();
    const sel = (this.ed.selection || []).filter(g => g && !g.$destroyed);
    for (const go of sel) {
      let verts = 0;
      go.obj3d.traverse(o => { if (o.isMesh && !o.userData.editorOnly && o.geometry && o.geometry.attributes.position) verts += o.geometry.attributes.position.count; });
      if (this.prefs.selOutline !== false && verts < 400000) go.obj3d.traverse(o => {
        if (!(o.isMesh || o.isSkinnedMesh) || o.userData.editorOnly || !o.geometry || !o.geometry.attributes.position) return;
        const og = outlineGeometry(o.geometry); if (!og) return;
        const mk = (mat, order) => {
          let m; if (o.isSkinnedMesh) { m = new THREE.SkinnedMesh(og, mat); m.skeleton = o.skeleton; m.bindMode = o.bindMode; m.bindMatrix.copy(o.bindMatrix); m.bindMatrixInverse.copy(o.bindMatrixInverse); } else m = new THREE.Mesh(og, mat);
          m.userData.follow = o; m.renderOrder = order; m.frustumCulled = false; this.silhouette.add(m);
        };
        mk(this.maskMat, 0); mk(go === this.ed.selected ? this.hullMat : this.hullMat2, 1);
      });
      if (this.prefs.selWire && verts < 60000) go.obj3d.traverse(o => {
        if (!o.isMesh || o.userData.editorOnly || !o.geometry || !o.geometry.attributes.position) return;
        const g = o.geometry; if (!g.userData.edges) g.userData.edges = new THREE.EdgesGeometry(g, 1);
        const ls = new THREE.LineSegments(g.userData.edges, new THREE.LineBasicMaterial({ color: 0x5f9bea, transparent: true, opacity: 0.7 }));
        ls.userData.follow = o; this.outline.add(ls);
      });
      this.buildComponentGizmos(go);
    }
    this.ed.requestRender && this.ed.requestRender();
  }
  buildComponentGizmos(go) {
    const green = new THREE.LineBasicMaterial({ color: 0x8dff8d, transparent: true, opacity: 0.9, depthTest: false });
    const add = (obj) => { obj.userData.follow = go.obj3d; obj.userData.local = true; this.gizmoGroup.add(obj); };
    for (const c of go.components) {
      const T = c.constructor.$typeName;
      if (T === 'BoxCollider' || T === 'BoxCollider2D') { const s = c._size, ce = c._center || (c._offset ? { x: c._offset.x, y: c._offset.y, z: 0 } : { x: 0, y: 0, z: 0 }); const g = new THREE.EdgesGeometry(new THREE.BoxGeometry(s.x, s.y, s.z ?? 0.001)); const l = new THREE.LineSegments(g, green); l.position.set(ce.x, ce.y, -(ce.z || 0)); add(l); }
      else if (T === 'SphereCollider' || T === 'CircleCollider2D') { const r = c._radius; const ce = c._center || { x: c._offset.x, y: c._offset.y, z: 0 }; for (const rot of (T === 'CircleCollider2D' ? [[0, 0, 0]] : [[0, 0, 0], [Math.PI / 2, 0, 0], [0, Math.PI / 2, 0]])) { const l = circle(r, green); l.rotation.set(...rot); l.position.set(ce.x, ce.y, -(ce.z || 0)); add(l); } }
      else if (T === 'CapsuleCollider' || T === 'CharacterController') { const r = c._radius, hh = Math.max(0, c._height / 2 - r); const ce = c._center; const dir = T === 'CharacterController' ? 1 : c._dir; const grp = new THREE.Group(); for (const y of [-hh, hh]) { const l = circle(r, green); l.rotation.x = Math.PI / 2; l.position.y = y; grp.add(l); const l2 = circle(r, green); l2.position.y = y; grp.add(l2); const l3 = circle(r, green); l3.rotation.y = Math.PI / 2; l3.position.y = y; grp.add(l3); } const pts = []; for (const [x, z] of [[r, 0], [-r, 0], [0, r], [0, -r]]) pts.push(new THREE.Vector3(x, -hh, z), new THREE.Vector3(x, hh, z)); grp.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), green)); if (dir === 0) grp.rotation.z = Math.PI / 2; if (dir === 2) grp.rotation.x = Math.PI / 2; grp.position.set(ce.x, ce.y, -ce.z); add(grp); }
      else if (T === 'Camera') { const cam = c.three.clone(); cam.aspect = (this.ed.gameAspect || 9 / 16); cam.far = Math.min(c.farClipPlane, 30); cam.updateProjectionMatrix(); const helper = new THREE.CameraHelper(cam); helper.userData.cam = cam; helper.userData.comp = c; this.gizmoGroup.add(helper); }
      else if (T === 'Light' && c.type !== 'Point') { const pts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -(c.type === 'Spot' ? c.range : 3))]; const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xfff2a8, depthTest: false })); add(l); }
      else if (T === 'Light' && c.type === 'Point') { for (const rot of [[0, 0, 0], [Math.PI / 2, 0, 0], [0, Math.PI / 2, 0]]) { const l = circle(c.range, new THREE.LineBasicMaterial({ color: 0xfff2a8, transparent: true, opacity: 0.5 })); l.rotation.set(...rot); add(l); } }
      else if (T === 'AudioSource' && c.spatialBlend > 0) { for (const rot of [[0, 0, 0], [Math.PI / 2, 0, 0], [0, Math.PI / 2, 0]]) { const l = circle(Math.min(c.maxDistance, 50), new THREE.LineBasicMaterial({ color: 0x8fb6ff, transparent: true, opacity: 0.4 })); l.rotation.set(...rot); add(l); } }
    }
  }
  rebuildIcons() {
    this.icons.clear();
    for (const go of this.engine.gos) {
      if (go.$template || go.$destroyed || !go._activeH) continue;
      let kind = null;
      for (const c of go.components) { const T = c.constructor.$typeName; if (T === 'Camera') kind = 'camera'; else if (T === 'Light') kind = kind || 'light'; else if (T === 'AudioSource' && !kind) kind = 'audio'; else if (T === 'ParticleSystem' && !kind) kind = 'particles'; }
      if (!kind) continue;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: iconTexture(kind), depthTest: false, sizeAttenuation: false, transparent: true }));
      sp.scale.setScalar(0.07 * (+this.prefs.iconSize || 1)); sp.userData.go = go; sp.userData.follow = go.obj3d; sp.renderOrder = 999; this.icons.add(sp);
    }
    this.ed.requestRender();
  }
  updateFollowers() {
    const tmp = new THREE.Vector3(), tq = new THREE.Quaternion(), ts = new THREE.Vector3();
    for (const grp of [this.outline, this.icons, this.gizmoGroup, this.silhouette]) for (const o of grp.children) {
      if (o.userData.box) { o.update(); continue; }
      if (o.userData.cam) { const c = o.userData.comp; const cam = o.userData.cam; c.gameObject.obj3d.updateWorldMatrix(true, false); c.three.updateWorldMatrix(true, false); cam.matrixWorld.copy(c.three.matrixWorld); cam.matrixWorld.decompose(cam.position, cam.quaternion, cam.scale); cam.fov = c.fieldOfView; cam.updateProjectionMatrix(); o.update(); o.visible = isVisible(c.gameObject.obj3d); continue; }
      const f = o.userData.follow; if (!f) continue;
      f.updateWorldMatrix(true, false);
      if (o.isSprite) { f.getWorldPosition(tmp); o.position.copy(tmp); o.visible = f.visible !== false && isVisible(f); continue; }
      o.visible = isVisible(f);
      if (o.userData.local) { f.matrixWorld.decompose(tmp, tq, ts); const m = new THREE.Matrix4().compose(tmp, tq, ts); o.matrixAutoUpdate = false; if (!o.userData.base) o.userData.base = o.matrix.clone(); o.matrix.multiplyMatrices(m, o.userData.base); o.matrixWorldNeedsUpdate = true; continue; }
      o.matrixAutoUpdate = false; o.matrix.copy(f.matrixWorld); o.matrixWorldNeedsUpdate = true;
    }
  }

  /* ------------------------------------------------------------------ rendering */
  render() {
    const W = this.host.clientWidth, H = this.host.clientHeight; if (!W || !H) return;
    const eng = this.engine; const P = this.prefs;
    eng.resize(W, H); this.updateCamera(false);
    if (!this.dragging) this.placeProxy();
    const restoreFilters = this.applyFilters();
    try {
      this.updateFollowers(); this.updateDebugLines();
      const cam = this.activeCam; const r = eng.renderer;
      // effects (skybox + fog) and scene lighting toggles
      const fx = P.sceneFx !== false, lit = P.sceneLighting !== false;
      const sky = eng.sky.visible, bg = eng.scene3d.background, fog = eng.scene3d.fog;
      if (!fx) { eng.sky.visible = false; eng.scene3d.background = null; eng.scene3d.fog = null; }
      const lights = [];
      if (!lit) {
        for (const l of eng.findComponents('Light')) if (l.light && l.light.visible) { lights.push(l.light); l.light.visible = false; }
        lights.push(eng.hemi); eng.hemi.visible = false;
        this.headLight.position.copy(cam.position); this.headLight.target.position.copy(this.pivot); this.inScene.add(this.headLight, this.headLight.target, this.headAmb);
      }
      // draw mode: Shaded, Wireframe, Shaded Wireframe
      const mode = P.drawMode || 'shaded';
      const meshes = []; if (mode !== 'shaded') eng.root3d.traverseVisible(o => { if (o.isMesh && !o.userData.editorOnly) meshes.push([o, o.material]); });
      if (mode === 'wireframe') for (const [o] of meshes) o.material = this.wireMat;
      eng.scene3d.add(this.inScene);
      try {
        eng.renderWith(cam, null, fx ? 0x303030 : SCENE_BG);
        if (mode === 'shadedWireframe' && meshes.length) {
          for (const [o] of meshes) o.material = this.wireOver;
          const sv = eng.sky.visible; eng.sky.visible = false; this.inScene.visible = false; const b2 = eng.scene3d.background; eng.scene3d.background = null;
          r.render(eng.scene3d, cam);
          eng.sky.visible = sv; this.inScene.visible = true; eng.scene3d.background = b2;
        }
      } finally {
        eng.scene3d.remove(this.inScene);
        for (const [o, m] of meshes) o.material = m;
        for (const l of lights) l.visible = true;
        this.inScene.remove(this.headLight, this.headLight.target, this.headAmb);
        eng.sky.visible = sky; eng.scene3d.background = bg; eng.scene3d.fog = fog;
      }
      if (this.silhouette.children.length) {
        const pr = r.getPixelRatio(); const sz = r.getDrawingBufferSize(new THREE.Vector2());
        for (const m of [this.hullMat, this.hullMat2]) { m.uniforms.res.value.copy(sz); m.uniforms.thickness.value = 1.6 * pr; }
        r.clear(false, false, true); r.render(this.silhouette, cam);
      }
      r.clearDepth(); r.render(this.helpers, cam);
      this.renderCameraPreview(W, H);
    } finally { restoreFilters(); }
    this.drawRect();
    this.drawAxis();
  }
  renderCameraPreview(W, H) {
    const eng = this.engine; const sel = this.ed.selected; const cc = sel && !sel.$destroyed && sel.components.find(c => c.constructor.$typeName === 'Camera');
    if (!cc || this.prefs.cameraPreview === false) return;
    const r = eng.renderer; const asp = this.ed.gameAspect || 0.56;
    let w2 = Math.round(W * 0.34), h2 = Math.round(w2 / asp); if (h2 > H * 0.45) { h2 = Math.round(H * 0.45); w2 = Math.round(h2 * asp); }
    r.setScissorTest(true); r.setViewport(W - w2 - 8, 8, w2, h2); r.setScissor(W - w2 - 8, 8, w2, h2); r.setClearColor(0x000000, 1); r.clear(true, true, true);
    cc.applyAspect(w2 / h2); eng.sky.visible = cc.clearFlags === 'Skybox'; eng.prepareRender(cc.three); r.render(eng.scene3d, cc.three); eng.sky.visible = true; r.setScissorTest(false);
  }
  updateDebugLines() {
    this.debugLines.clear(); const L = this.engine.debugLines; if (!L.length) return;
    const pos = [], col = [];
    for (const l of L) { pos.push(l.a.x, l.a.y, -l.a.z, l.b.x, l.b.y, -l.b.z); col.push(l.color.r, l.color.g, l.color.b, l.color.r, l.color.g, l.color.b); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.debugLines.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false })));
  }
  drawAxis() {
    const c = this.axisCanvas, g = c.getContext('2d'); const S = c.width; g.clearRect(0, 0, S, S);
    const q = this.activeCam.quaternion.clone().invert();
    const axes = [{ n: 'x', v: new THREE.Vector3(1, 0, 0), col: '#e2584d' }, { n: 'y', v: new THREE.Vector3(0, 1, 0), col: '#7fd136' }, { n: 'z', v: new THREE.Vector3(0, 0, -1), col: '#4d8cf0' }];
    const items = [];
    for (const a of axes) { const p = a.v.clone().applyQuaternion(q); items.push({ ...a, x: p.x, y: p.y, z: p.z, neg: false }); items.push({ ...a, x: -p.x, y: -p.y, z: -p.z, neg: true }); }
    items.sort((a, b) => a.z - b.z); this.axisItems = [];
    const cx = S / 2, cy = S / 2, R = S * 0.36;
    for (const it of items) {
      const x = cx + it.x * R, y = cy - it.y * R;
      g.strokeStyle = it.neg ? '#888' : it.col; g.lineWidth = 5; if (!it.neg) { g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke(); }
      g.fillStyle = it.neg ? '#9a9a9a' : it.col; g.beginPath(); g.arc(x, y, it.neg ? 9 : 14, 0, Math.PI * 2); g.fill();
      if (!it.neg) { g.fillStyle = '#111'; g.font = 'bold 18px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(it.n.toUpperCase(), x, y + 1); }
      this.axisItems.push({ x, y, it });
    }
    g.fillStyle = this.isOrtho ? '#ddd' : '#bbb'; g.fillRect(cx - 8, cy - 8, 16, 16);
    // "Persp" / "Iso" label under the gizmo, like Unity
    g.font = '600 20px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = '#cfcfcf'; g.fillText(this.mode2D ? '' : this.isOrtho ? '≡ Iso' : '< Persp', cx, S - 4);
  }
  onAxisClick(e) {
    const r = this.axisCanvas.getBoundingClientRect(); const s = this.axisCanvas.width / r.width; const x = (e.clientX - r.left) * s, y = (e.clientY - r.top) * s;
    if (Math.hypot(x - this.axisCanvas.width / 2, y - this.axisCanvas.height / 2) < 14 || y > this.axisCanvas.height - 26) { this.isOrtho = !this.isOrtho; this.updateCamera(); return; }
    let best = null; for (const a of (this.axisItems || [])) { const d = Math.hypot(a.x - x, a.y - y); if (d < 22 && (!best || d < best.d)) best = { d, a }; }
    if (!best) return; const it = best.a.it; const v = new THREE.Vector3(it.n === 'x' ? 1 : 0, it.n === 'y' ? 1 : 0, it.n === 'z' ? -1 : 0).multiplyScalar(it.neg ? -1 : 1);
    if (Math.abs(v.y) > 0.9) this.pitch = v.y > 0 ? 1.5707 : -1.5707; else { this.pitch = 0; this.yaw = Math.atan2(v.x, v.z); }
    this.updateCamera();
  }
}
function circle(r, mat) { const pts = []; for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0)); } return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat); }
function isVisible(o) { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }
