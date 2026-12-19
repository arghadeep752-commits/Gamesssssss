// Scene view: editor camera with touch/mouse navigation, picking, transform gizmos, selection outline,
// component gizmos (cameras, lights, colliders) and the axis gizmo in the corner.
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
    this.icons = new THREE.Group(); this.helpers.add(this.icons);
    this.debugLines = new THREE.Group(); this.helpers.add(this.debugLines);
    this.tc = new TransformControls(this.cam, host); this.tc.setSize(1.15); this.helpers.add(this.tc);
    this.tc.addEventListener('dragging-changed', (e) => { this.dragging = e.value; if (e.value) this.ed.recordUndo('Transform'); else { this.ed.markDirty(); this.ed.refreshInspector(); } });
    this.tc.addEventListener('objectChange', () => this.fromGizmo());
    this.tool = 'move'; this.space = 'local';
    this.bindInput();
    this.axisCanvas = document.createElement('canvas'); this.axisCanvas.className = 'view-gizmo'; this.axisCanvas.width = this.axisCanvas.height = 152; host.appendChild(this.axisCanvas);
    this.axisCanvas.addEventListener('click', (e) => this.onAxisClick(e));
    this.updateCamera();
  }
  get activeCam() { return this.isOrtho || this.mode2D ? this.ortho : this.cam; }
  setTool(t) { this.tool = t; this.syncGizmo(); }
  setSpace(s) { this.space = s; this.tc.setSpace(s === 'global' ? 'world' : 'local'); }
  set2D(on) {
    this.mode2D = on;
    if (on) { this.saved3D = { yaw: this.yaw, pitch: this.pitch, pivot: this.pivot.clone(), dist: this.dist }; this.yaw = 0; this.pitch = 0; this.grid.rotation.x = Math.PI / 2; }
    else { if (this.saved3D) { Object.assign(this, { yaw: this.saved3D.yaw, pitch: this.saved3D.pitch, dist: this.saved3D.dist }); this.pivot.copy(this.saved3D.pivot); } this.grid.rotation.x = 0; }
    this.updateCamera();
  }
  updateCamera() {
    const cp = Math.cos(this.pitch); const off = new THREE.Vector3(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp).multiplyScalar(this.dist);
    for (const c of [this.cam, this.ortho]) { c.position.copy(this.pivot).add(off); c.lookAt(this.pivot); }
    const W = this.host.clientWidth || 1, H = this.host.clientHeight || 1; const a = W / H;
    this.cam.aspect = a; this.cam.near = Math.max(0.01, this.dist * 0.002); this.cam.far = Math.max(2000, this.dist * 50); this.cam.updateProjectionMatrix();
    const s = this.dist * 0.45; Object.assign(this.ortho, { left: -s * a, right: s * a, top: s, bottom: -s }); this.ortho.updateProjectionMatrix();
    this.tc.camera = this.activeCam;
    this.ed.requestRender && this.ed.requestRender();
  }
  bindInput() {
    const el = this.host; const ptrs = new Map(); let start = null, lastPinch = null, moved = false, downAt = 0;
    el.addEventListener('pointerdown', (e) => {
      if (this.ed.mode !== 'scene') return;
      if (this.tc.axis !== null && this.tc.object) { this.gizmoDown = true; return; }
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); el.setPointerCapture(e.pointerId);
      start = { x: e.clientX, y: e.clientY, button: e.button, shift: e.shiftKey || e.altKey }; moved = false; downAt = performance.now(); lastPinch = null;
    });
    el.addEventListener('pointermove', (e) => {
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
  pick(e) {
    const r = this.host.getBoundingClientRect(); const m = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster(); ray.setFromCamera(m, this.activeCam); ray.params.Points.threshold = 0.2; ray.params.Line.threshold = 0.1;
    const targets = [];
    this.engine.root3d.traverseVisible(o => { if ((o.isMesh || o.isSprite || o.isPoints) && !o.userData.editorOnly) targets.push(o); }); for (const o of this.engine.scene3d.children) if (o.isPoints && o.userData.go) targets.push(o);
    this.icons.children.forEach(o => targets.push(o));
    const hits = ray.intersectObjects(targets, false);
    for (const h of hits) { let o = h.object; while (o && !o.userData.go) o = o.parent; if (o && o.userData.go && !o.userData.go.$destroyed) { this.ed.select(this.selectRoot(o.userData.go)); return; } }
    this.ed.select(null);
  }
  selectRoot(go) {
    // tapping the same object again walks up to its parent (handy for models with many parts)
    const cur = this.ed.selected; if (cur && cur !== go && go.transform.IsChildOf(cur.transform)) return cur;
    return go;
  }
  frame(go) {
    if (!go) return;
    go.obj3d.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(go.obj3d, true);
    let center, size;
    if (box.isEmpty() || !isFinite(box.min.x)) { center = toT(go.transform.position); size = 2; } else { center = box.getCenter(new THREE.Vector3()); size = Math.max(0.5, box.getSize(new THREE.Vector3()).length()); }
    this.pivot.copy(center); this.dist = size * 1.3; this.updateCamera();
  }
  alignWithView(go) { const c = this.activeCam; const p = c.position, q = c.quaternion; go.transform.position = new Vector3(p.x, p.y, -p.z); go.transform.rotation = new Quaternion(-q.x, -q.y, q.z, q.w); }
  // read the gizmo-edited three object back into the Unity transform
  fromGizmo() {
    const go = this.tc.object && this.tc.object.userData.go; if (!go) return;
    const o = go.obj3d, t = go.transform;
    t._lp = new Vector3(o.position.x, o.position.y, -o.position.z);
    t._lr = new Quaternion(-o.quaternion.x, -o.quaternion.y, o.quaternion.z, o.quaternion.w); t._le = null;
    t._ls = new Vector3(o.scale.x, o.scale.y, o.scale.z);
    t.$markMoved && t.$markMoved();
    this.ed.liveInspector && this.ed.liveInspector();
  }
  syncGizmo() {
    const go = this.ed.selected;
    const canUse = go && !go.$destroyed && this.ed.mode === 'scene' && this.tool !== 'hand' && !go.$rect;
    if (!canUse) { this.tc.detach(); return; }
    this.tc.setMode(this.tool === 'rotate' ? 'rotate' : this.tool === 'scale' ? 'scale' : 'translate');
    this.tc.setSpace(this.space === 'global' && this.tool !== 'scale' ? 'world' : 'local');
    if (this.tc.object !== go.obj3d) this.tc.attach(go.obj3d);
    this.tc.showZ = !this.mode2D || this.tool === 'rotate'; this.tc.showX = !(this.mode2D && this.tool === 'rotate'); this.tc.showY = !(this.mode2D && this.tool === 'rotate');
  }
  rebuildSelection() {
    this.outline.clear(); this.gizmoGroup.clear();
    const go = this.ed.selected; this.syncGizmo();
    if (!go || go.$destroyed) return;
    // orange outline on meshes
    let verts = 0;
    go.obj3d.traverse(o => { if (o.isMesh && o.visible && !o.userData.editorOnly && o.geometry && o.geometry.attributes.position) verts += o.geometry.attributes.position.count; });
    if (verts < 60000) go.obj3d.traverse(o => {
      if (!o.isMesh || o.userData.editorOnly || !o.geometry || !o.geometry.attributes.position) return;
      const g = o.geometry; if (!g.userData.edges) g.userData.edges = new THREE.EdgesGeometry(g, 25);
      const ls = new THREE.LineSegments(g.userData.edges, new THREE.LineBasicMaterial({ color: 0xf7941e, transparent: true, opacity: 0.95 }));
      ls.userData.follow = o; this.outline.add(ls);
    });
    else { const bh = new THREE.BoxHelper(go.obj3d, 0xf7941e); bh.userData.box = go.obj3d; this.outline.add(bh); }
    this.buildComponentGizmos(go);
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
      sp.scale.setScalar(0.07); sp.userData.go = go; sp.userData.follow = go.obj3d; sp.renderOrder = 999; this.icons.add(sp);
    }
  }
  updateFollowers() {
    const tmp = new THREE.Vector3(), tq = new THREE.Quaternion(), ts = new THREE.Vector3();
    for (const grp of [this.outline, this.icons, this.gizmoGroup]) for (const o of grp.children) {
      if (o.userData.box) { o.update(); continue; }
      if (o.userData.cam) { const c = o.userData.comp; const cam = o.userData.cam; c.gameObject.obj3d.updateWorldMatrix(true, false); c.three.updateWorldMatrix(true, false); cam.matrixWorld.copy(c.three.matrixWorld); cam.matrixWorld.decompose(cam.position, cam.quaternion, cam.scale); cam.fov = c.fieldOfView; cam.updateProjectionMatrix(); o.update(); continue; }
      const f = o.userData.follow; if (!f) continue;
      f.updateWorldMatrix(true, false);
      if (o.isSprite) { f.getWorldPosition(tmp); o.position.copy(tmp); o.visible = f.visible !== false && isVisible(f); continue; }
      if (o.userData.local) { f.matrixWorld.decompose(tmp, tq, ts); const m = new THREE.Matrix4().compose(tmp, tq, ts); o.matrixAutoUpdate = false; if (!o.userData.base) o.userData.base = o.matrix.clone(); o.matrix.multiplyMatrices(m, o.userData.base); o.matrixWorldNeedsUpdate = true; continue; }
      o.matrixAutoUpdate = false; o.matrix.copy(f.matrixWorld); o.matrixWorldNeedsUpdate = true;
    }
  }
  render() {
    const W = this.host.clientWidth, H = this.host.clientHeight; if (!W || !H) return;
    this.engine.resize(W, H); this.updateCamera();
    this.updateFollowers(); this.updateDebugLines();
    const cam = this.activeCam;
    this.engine.scene3d.add(this.inScene);
    this.engine.renderWith(cam, this.helpers);
    this.engine.scene3d.remove(this.inScene);
    // camera preview for a selected camera
    const sel = this.ed.selected; const cc = sel && !sel.$destroyed && sel.components.find(c => c.constructor.$typeName === 'Camera');
    if (cc && this.ed.prefs.cameraPreview !== false) {
      const r = this.engine.renderer; const pw = Math.round(W * 0.34), ph = Math.round(pw / (this.ed.gameAspect || 9 / 16) > H * 0.5 ? H * 0.45 : pw / (this.ed.gameAspect || 0.56));
      const w2 = Math.round(Math.min(pw, ph * (this.ed.gameAspect || 0.56))), h2 = Math.round(Math.min(ph, w2 / (this.ed.gameAspect || 0.56)));
      r.setScissorTest(true); r.setViewport(W - w2 - 8, 8, w2, h2); r.setScissor(W - w2 - 8, 8, w2, h2); r.setClearColor(0x000000, 1); r.clear(true, true, true);
      cc.applyAspect(w2 / h2); this.engine.sky.visible = cc.clearFlags === 'Skybox'; this.engine.prepareRender(cc.three); r.render(this.engine.scene3d, cc.three); this.engine.sky.visible = true; r.setScissorTest(false);
    }
    this.drawAxis();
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
    g.fillStyle = 'rgba(40,40,40,.0)';
    for (const it of items) {
      const x = cx + it.x * R, y = cy - it.y * R;
      g.strokeStyle = it.neg ? '#888' : it.col; g.lineWidth = 5; if (!it.neg) { g.beginPath(); g.moveTo(cx, cy); g.lineTo(x, y); g.stroke(); }
      g.fillStyle = it.neg ? '#9a9a9a' : it.col; g.beginPath(); g.arc(x, y, it.neg ? 9 : 14, 0, Math.PI * 2); g.fill();
      if (!it.neg) { g.fillStyle = '#111'; g.font = 'bold 18px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(it.n.toUpperCase(), x, y + 1); }
      this.axisItems.push({ x, y, it });
    }
    g.fillStyle = this.isOrtho ? '#ddd' : '#bbb'; g.fillRect(cx - 8, cy - 8, 16, 16);
  }
  onAxisClick(e) {
    const r = this.axisCanvas.getBoundingClientRect(); const s = this.axisCanvas.width / r.width; const x = (e.clientX - r.left) * s, y = (e.clientY - r.top) * s;
    if (Math.hypot(x - this.axisCanvas.width / 2, y - this.axisCanvas.height / 2) < 14) { this.isOrtho = !this.isOrtho; this.updateCamera(); return; }
    let best = null; for (const a of (this.axisItems || [])) { const d = Math.hypot(a.x - x, a.y - y); if (d < 22 && (!best || d < best.d)) best = { d, a }; }
    if (!best) return; const it = best.a.it; const v = new THREE.Vector3(it.n === 'x' ? 1 : 0, it.n === 'y' ? 1 : 0, it.n === 'z' ? -1 : 0).multiplyScalar(it.neg ? -1 : 1);
    // view from that axis toward the pivot
    this.pitch = Math.asin(Math.max(-0.999, Math.min(0.999, v.y))) * (Math.abs(v.y) > 0.9 ? 1 : 1); if (Math.abs(v.y) > 0.9) this.pitch = v.y > 0 ? 1.5707 : -1.5707; else this.yaw = Math.atan2(v.x, v.z);
    this.updateCamera();
  }
}
function circle(r, mat) { const pts = []; for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0)); } return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat); }
function isVisible(o) { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }
