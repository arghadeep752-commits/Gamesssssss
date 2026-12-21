// The Gravity Game Maker engine: owns the scene, runs the Unity player loop, renders with three.js,
// serializes scenes/prefabs and hosts compiled C# scripts.
import * as THREE from './lib/three/three.module.js';
import * as MathM from './math.js';
import * as BCL from './bcl.js';
import * as Core from './core.js';
import * as Assets from './assets.js';
import * as Comps from './components.js';
import * as UI from './ui.js';
import * as Phys from './physics.js';
import * as Nav from './navmesh.js';
import * as InputSys from './inputsystem.js';
import * as SysExtra from './sysextra.js';
import * as NoCode from './nocode.js';
import { Vector3, Vector2, Quaternion, Color } from './math.js';
import { ctx, ComponentTypes, GameObject, Transform, NodeTransform, Component, Behaviour, MonoBehaviour, UObject, Debug, Time, Input, Screen, Application, PlayerPrefs, Coroutine, WaitForSeconds, WaitForSecondsRealtime, WaitForEndOfFrame, WaitForFixedUpdate, CustomYieldInstruction, AsyncOperation, UnityEvent, typeNameOf } from './core.js';
import { $isnull, List, toCsException, NullReferenceException } from './bcl.js';
import { compileProject, formatError } from './csharp.js';

export const DEFAULT_TAGS = ['Untagged', 'Respawn', 'Finish', 'EditorOnly', 'MainCamera', 'Player', 'GameController'];
export const DEFAULT_LAYERS = ['Default', 'TransparentFX', 'Ignore Raycast', '', 'Water', 'UI', '', ''];
export const DEFAULT_LIGHTING = {
  skybox: { type: 'Procedural', top: [0.33, 0.52, 0.80], horizon: [0.78, 0.84, 0.90], ground: [0.37, 0.35, 0.34], exposure: 1, sunSize: 0.04, color: [0.19, 0.30, 0.47], texture: null },
  ambientMode: 'Skybox', ambientColor: [0.21, 0.23, 0.26], ambientSky: [0.62, 0.70, 0.84], ambientEquator: [0.48, 0.50, 0.52], ambientGround: [0.27, 0.25, 0.24], ambientIntensity: 1,
  fog: { enabled: false, color: [0.5, 0.5, 0.5], mode: 'Linear', density: 0.01, start: 0, end: 300 },
};

/* ------------------------------------------------------------------------- SceneManager API */
export class Scene {
  constructor(eng, name, path, index) { this.name = name; this.path = path; this.buildIndex = index; this.$eng = eng; this.isLoaded = true; this.IsValid = () => true; }
  GetRootGameObjects() { return this.$eng.roots.filter(g => !g.$dontDestroy); }
  get rootCount() { return this.GetRootGameObjects().length; }
  ToString() { return this.name; }
}
export const LoadSceneMode = { Single: 0, Additive: 1 };

export class Engine {
  constructor(opts) {
    this.opts = opts;
    this.mode = opts.mode || 'player';
    this.canvas = opts.canvas; this.overlay = opts.overlay || null;
    this.assets = opts.assets || new Assets.AssetDB(opts.provider);
    this.settings = Object.assign({ tags: [...DEFAULT_TAGS], layers: [...DEFAULT_LAYERS], gravity: [0, -9.81, 0], fixedTimestep: 0.02, productName: 'Game', companyName: 'Company', version: '1.0', scenes: [], quality: 'High', mobileControls: { enabled: true, joystick: true, look: false, buttons: [] } }, opts.settings || {});
    this.roots = []; this.gos = new Set(); this.behaviours = []; this.startQueue = []; this.coroutines = []; this.invokes = []; this.destroyQueue = []; this.timedDestroys = [];
    this.updatables = new Set(); this.debugLines = []; this.idCounter = 1;
    this.playing = false; this.paused = false; this.stepOnce = false;
    this.scriptClasses = Object.assign({}, NoCode.NOCODE); this.scriptMeta = {}; this.lineMap = [];
    this.prefabTemplates = new Map();
    this.sceneInfo = { name: 'Untitled', path: null, index: 0 }; this.lighting = JSON.parse(JSON.stringify(DEFAULT_LIGHTING));
    this.listeners = {};
    this.audioStopAll = Comps.stopAllAudio;
    ctx.engine = this;
    this.initRenderer();
    this.U = this.buildApi();
    Debug.sink = (type, msg, c, stack) => this.log(type, msg, stack, c);
    PlayerPrefs.prefix = 'gravity.prefs.' + (this.settings.companyName + '.' + this.settings.productName).replace(/\s+/g, '_') + '.';
  }
  on(ev, f) { (this.listeners[ev] ||= []).push(f); }
  emit(ev, ...a) { for (const f of this.listeners[ev] || []) { try { f(...a); } catch (e) { console.error(e); } } }
  changed(kind) { this.emit('changed', kind); }
  log(type, msg, stack, c) { this.emit('log', { type, msg: String(msg), stack: this.mapStack(stack), context: c, time: Date.now() }); if (Application.logMessageReceived) { try { Application.logMessageReceived(msg, stack || '', type === 'error' ? 0 : type === 'warning' ? 2 : 3); } catch {} } }
  newId() { return 'g' + (this.idCounter++); }

  /* ---------------------------------------------------------------- rendering */
  initRenderer() {
    const q = this.settings.quality;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: q !== 'Low', powerPreference: 'high-performance', preserveDrawingBuffer: !!this.opts.preserveDrawingBuffer });
    r.useLegacyLights = true;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = q !== 'Low'; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.autoClear = false;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, q === 'Low' ? 1 : q === 'Medium' ? 1.5 : 2);
    r.setPixelRatio(this.pixelRatio);
    this.scene3d = new THREE.Scene();
    this.root3d = new THREE.Group(); this.root3d.name = 'SceneRoot'; this.scene3d.add(this.root3d);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1); this.scene3d.add(this.hemi);
    this.ambient = new THREE.AmbientLight(0xffffff, 0); this.scene3d.add(this.ambient);
    this.sky = makeSkybox(); this.scene3d.add(this.sky);
    this.applyLighting();
  }
  resize(w, h) {
    w = Math.max(1, Math.floor(w)); h = Math.max(1, Math.floor(h));
    this.renderer.setSize(w, h, false);
    this.cssW = w; this.cssH = h;
    Screen._w = Math.round(w * this.pixelRatio); Screen._h = Math.round(h * this.pixelRatio);
    Input._pxRatio = this.pixelRatio;
    this.emit('resize', w, h);
  }
  applyLighting() {
    const L = this.lighting;
    const c3 = (a) => new THREE.Color().setRGB(a[0], a[1], a[2], THREE.SRGBColorSpace);
    const amb = L.ambientMode === 'Color' ? null : true;
    if (L.ambientMode === 'Color') { this.hemi.intensity = 0; this.ambient.color = c3(L.ambientColor); this.ambient.intensity = L.ambientIntensity; }
    else {
      const sky = L.ambientMode === 'Gradient' ? L.ambientSky : L.skybox.type === 'Procedural' ? L.skybox.top.map((v, i) => (v + L.skybox.horizon[i]) / 2) : (L.skybox.color || L.ambientSky);
      const gr = L.ambientMode === 'Gradient' ? L.ambientGround : L.skybox.type === 'Procedural' ? L.skybox.ground : L.ambientGround;
      this.hemi.color = c3(sky); this.hemi.groundColor = c3(gr); this.hemi.intensity = 1.05 * L.ambientIntensity; this.ambient.intensity = 0;
    }
    const s = L.skybox; const u = this.sky.material.uniforms;
    u.topColor.value = c3(s.top); u.horizonColor.value = c3(s.horizon); u.groundColor.value = c3(s.ground); u.exposure.value = s.exposure; u.sunSize.value = s.sunSize;
    u.solid.value = s.type === 'Color' ? 1 : 0; u.solidColor.value = c3(s.color || [0.19, 0.3, 0.47]);
    if (s.type === 'Texture' && s.texture) { const t = this.assets.getLoaded(s.texture); if (t) { const tex = t.tex; tex.mapping = THREE.EquirectangularReflectionMapping; this.scene3d.background = tex; this.sky.visible = false; } }
    else { if (this.scene3d.background && this.scene3d.background.isTexture) this.scene3d.background = null; }
    if (L.fog.enabled) this.scene3d.fog = L.fog.mode === 'Linear' ? new THREE.Fog(c3(L.fog.color), L.fog.start, L.fog.end) : new THREE.FogExp2(c3(L.fog.color), L.fog.density);
    else this.scene3d.fog = null;
    void amb;
  }
  sunDirection() {
    for (const l of this.findComponents('Light')) if (l.isActiveAndEnabled && l.type === 'Directional') return l.transform.forward;
    return new Vector3(-0.3, -0.6, 0.7).normalized;
  }
  cameras() { return this.findComponents('Camera').filter(c => c.isActiveAndEnabled).sort((a, b) => a.depth - b.depth); }
  get mainCamera() { const cams = this.cameras(); return cams.find(c => c.gameObject.tag === 'MainCamera') || null; }
  prepareRender(cam3d, camPos) {
    this.lastCamera = cam3d;
    const sd = this.sunDirection();
    const u = this.sky.material.uniforms; u.sunDir.value.set(-sd.x, -sd.y, sd.z);
    this.sky.position.copy(camPos || cam3d.getWorldPosition(new THREE.Vector3()));
    const far = cam3d.far || 1000; this.sky.scale.setScalar(Math.min(far * 0.95, 4000));
    for (const l of this.findComponents('Light')) l.updateShadowFocus && l.updateShadowFocus(cam3d);
  }
  renderGame(clear = true) {
    const r = this.renderer; const W = this.cssW || 1, H = this.cssH || 1;
    r.setScissorTest(false); r.setViewport(0, 0, W, H);
    const cams = this.cameras();
    if (!cams.length) { r.setClearColor(0x000000, 1); r.clear(true, true, true); return false; }
    let first = true;
    for (const cam of cams) {
      const rc = cam.rect; const x = rc.x * W, y = rc.y * H, w = rc.width * W, h = rc.height * H;
      r.setViewport(x, y, w, h); r.setScissor(x, y, w, h); r.setScissorTest(true);
      cam.applyAspect(w / Math.max(1, h));
      const flags = cam.clearFlags;
      if (flags === 'Skybox') { this.sky.visible = !this.scene3d.background; r.setClearColor(0x000000, 1); r.clear(true, true, true); }
      else if (flags === 'SolidColor') { this.sky.visible = false; const c = cam.backgroundColor; r.setClearColor(new THREE.Color().setRGB(c.r, c.g, c.b, THREE.SRGBColorSpace), c.a); r.clear(true, true, true); }
      else if (flags === 'Depth') { this.sky.visible = false; r.clear(false, true, false); }
      else { this.sky.visible = false; if (first) r.clear(true, true, true); }
      const bgSave = this.scene3d.background; if (flags !== 'Skybox') this.scene3d.background = null;
      this.prepareRender(cam.three);
      r.render(this.scene3d, cam.three);
      this.scene3d.background = bgSave;
      first = false;
    }
    r.setScissorTest(false); this.sky.visible = true;
    return true;
  }
  renderWith(cam3d, extraScene, clearColor = 0x303030) {
    const r = this.renderer; r.setScissorTest(false); r.setViewport(0, 0, this.cssW || 1, this.cssH || 1);
    r.setClearColor(clearColor, 1); r.clear(true, true, true);
    this.prepareRender(cam3d);
    r.render(this.scene3d, cam3d);
    if (extraScene) { r.clearDepth(); r.render(extraScene, cam3d); }
  }

  /* ---------------------------------------------------------------- scripts */
  setScripts(classes, meta, lineMap, lineOffset) { this.scriptClasses = Object.assign({}, NoCode.NOCODE, classes || {}); this.scriptMeta = meta || {}; this.lineMap = lineMap || []; this.lineOffset = lineOffset || 2; }
  compileScripts(files) {
    const res = compileProject(files, { globals: Object.keys(this.U) });
    if (!res.ok) return res;
    try {
      const fn = new Function('U', this.linkScripts(res.js));
      const classes = fn(this.U);
      this.setScripts(classes, res.classes, res.lineMap, res.lineOffset);
    } catch (e) {
      res.ok = false; res.errors.push({ file: 'Scripts', line: 0, col: 0, code: 'CS0000', message: 'Script load error: ' + e.message });
    }
    return res;
  }
  loadCompiled(js, meta, lineMap, lineOffset) { const fn = new Function('U', this.linkScripts(js)); this.setScripts(fn(this.U), meta, lineMap, lineOffset); }
  linkScripts(js) {
    const declared = new Set(); for (const m of js.matchAll(/^(?:class|const|let|function) ([A-Za-z_$][\w$]*)/gm)) declared.add(m[1]);
    const names = Object.keys(this.U).filter(n => /^[A-Za-z_$][\w$]*$/.test(n) && !declared.has(n));
    return js.replace('/*@U*/', `const {${names.join(', ')}} = U;`);
  }
  typeByName(n) { return ComponentTypes.get(n) || this.scriptClasses[n] || null; }
  mapStack(stack) {
    if (!stack) return '';
    const lines = String(stack).split('\n'); const out = [];
    for (const l of lines) {
      const m = /at (?:(.*?) \()?.*?uni-scripts\.js:(\d+):(\d+)\)?/.exec(l);
      if (!m) continue;
      const ln = parseInt(m[2]) - (this.lineOffset || 2) - 1;
      let info = null; for (let i = ln; i >= 0 && i > ln - 40; i--) if (this.lineMap[i]) { info = this.lineMap[i]; break; }
      if (!info) continue;
      const fnName = (m[1] || '').replace(/^Object\./, '').replace(/\$\d+$/, '').replace(/^new /, '');
      out.push(`${fnName ? fnName + ' () ' : ''}(at ${info.file}:${info.line})`);
    }
    return out.join('\n');
  }
  reportError(e, obj) {
    const x = toCsException(e);
    let msg = `${x.name}: ${x.message}`;
    if (x instanceof NullReferenceException && x.jsDetail) msg += ` (trying to use '${x.jsDetail}')`;
    if (x.name === 'MissingReferenceException' || x.name === 'UnassignedReferenceException') msg = `${x.name}: ${x.message}`;
    this.log('error', msg, x.stack || (e && e.stack), obj);
  }
  safeCall(obj, name, args = []) {
    const f = obj[name]; if (typeof f !== 'function') return undefined;
    try { const r = f.apply(obj, args); if (r && typeof r.next === 'function' && typeof r[Symbol.iterator] === 'function' && obj instanceof MonoBehaviour && /^(Start|OnTrigger|OnCollision|Awake|OnEnable)/.test(name)) return this.startCoroutine(obj, r); return r; }
    catch (e) { this.reportError(e, obj); return undefined; }
  }

  /* ---------------------------------------------------------------- hierarchy */
  registerGameObject(go, parent) {
    this.gos.add(go);
    if (parent) { parent._children.push(go.transform); go.transform._parent = parent; parent.gameObject.obj3d.add(go.obj3d); }
    else { this.roots.push(go); this.root3d.add(go.obj3d); }
    go.transform.$sync();
    this.computeActive(go, true);
    this.changed('hierarchy');
  }
  reparent(go, p) {
    const t = go.transform; const old = t._parent;
    if (old) old._children.splice(old._children.indexOf(t), 1); else { const i = this.roots.indexOf(go); if (i >= 0) this.roots.splice(i, 1); }
    t._parent = p || null;
    if (p) { p._children.push(t); p.gameObject.obj3d.add(go.obj3d); } else if (!go.$template) { this.roots.push(go); this.root3d.add(go.obj3d); }
    this.refreshActive(go);
    for (const c of go.components) c.onParentChanged && c.onParentChanged();
    this.walk(go, g => { for (const c of g.components) c.onHierarchyChanged && c.onHierarchyChanged(); });
    if (this.physics) this.physics.markDirty(go);
    this.changed('hierarchy');
  }
  setSiblingIndex(t, i) {
    const list = t._parent ? t._parent._children : this.roots;
    const item = t._parent ? t : t.gameObject;
    const cur = list.indexOf(item); if (cur < 0) return;
    list.splice(cur, 1); i = Math.max(0, Math.min(list.length, i)); list.splice(i, 0, item);
    const parent3d = t._parent ? t._parent.gameObject.obj3d : this.root3d;
    parent3d.remove(t.gameObject.obj3d); parent3d.children.splice(Math.min(i, parent3d.children.length), 0, t.gameObject.obj3d); t.gameObject.obj3d.parent = parent3d;
    this.walk(t.gameObject, g => { for (const c of g.components) c.onHierarchyChanged && c.onHierarchyChanged(); });
    this.changed('hierarchy');
  }
  walk(go, f) { f(go); for (const c of go.transform._children) this.walk(c.gameObject, f); }
  /* ---------------------------------------------------------------- model nodes (bones) as GameObjects, like Unity's model hierarchy */
  // path of a node GameObject below its model GameObject: "Armature/Hips/Spine/Hand.R"
  nodePath(t) { const parts = []; for (let x = t; x && x.gameObject.$generated; x = x._parent) parts.unshift(x.gameObject.name); return parts.join('/'); }
  modelOwner(t) { let x = t; while (x && x.gameObject.$generated) x = x._parent; return x; }
  findNode(modelT, path) {
    let t = modelT; for (const part of String(path).split('/')) { t = t._children.find(c => c.gameObject.$generated && c.gameObject.name === part); if (!t) return null; }
    return t;
  }
  // remove the node GameObjects of a model; objects the user parented to nodes are kept aside with their bone path
  clearModelNodes(go) {
    const kept = [];
    const visit = (t) => { for (const c of [...t._children]) { if (c.gameObject.$generated) visit(c); else kept.push({ go: c.gameObject, path: this.nodePath(t), lp: c._lp.clone(), lr: c._lr.clone(), ls: c._ls.clone() }); } };
    for (const c of [...go.transform._children]) if (c.gameObject.$generated) visit(c);
    for (const k of kept) { const t = k.go.transform; const p = t._parent; p._children.splice(p._children.indexOf(t), 1); t._parent = go.transform; go.transform._children.push(t); go.obj3d.add(k.go.obj3d); k.go.$pendingBone = k.path; t._lp = k.lp; t._lr = k.lr; t._ls = k.ls; t.$sync(); }
    const dead = [];
    for (const c of [...go.transform._children]) if (c.gameObject.$generated) { this.walk(c.gameObject, g => { if (g.$generated) dead.push(g); }); go.transform._children.splice(go.transform._children.indexOf(c), 1); }
    for (const g of dead) { g.$destroyed = true; this.gos.delete(g); }
    return kept.length;
  }
  buildModelNodes(go, root) {
    this.clearModelNodes(go);
    const make = (node, parentT) => {
      const was = GameObject.$building; GameObject.$building = true;
      // the names from the model file (three.js removes '.' and ':' from node names; Unity keeps them)
      const nm = (node.userData && node.userData.name) || node.name || (parentT === go.transform ? 'Root' : node.type);
      let ng; try { ng = new GameObject(nm); } finally { GameObject.$building = was; }
      const t = new NodeTransform(); t.gameObject = ng; t.$node = node; ng.components[0] = t; ng.transform = t;
      ng.obj3d = node; ng.$generated = true; ng.layer = go.layer; ng.tag = 'Untagged'; node.userData.nodeGO = ng;
      if (go.$template) ng.$template = true; else this.gos.add(ng);
      parentT._children.push(t); t._parent = parentT;
      ng._activeH = parentT.gameObject._activeH;
      for (const ch of node.children) make(ch, t);
      return ng;
    };
    // node GameObjects come first, like Unity's model hierarchy
    const userKids = go.transform._children.filter(c => !c.gameObject.$generated); go.transform._children = go.transform._children.filter(c => c.gameObject.$generated);
    for (const n of root.children) make(n, go.transform);
    go.transform._children.push(...userKids);
    // objects saved under a bone go back onto it
    for (const c of [...go.transform._children]) {
      const g = c.gameObject; if (!g.$pendingBone) continue;
      const nt = this.findNode(go.transform, g.$pendingBone); if (!nt) continue;
      const lp = c._lp.clone(), lr = c._lr.clone(), ls = c._ls.clone();
      go.transform._children.splice(go.transform._children.indexOf(c), 1); nt._children.push(c); c._parent = nt; nt.gameObject.obj3d.add(g.obj3d);
      c._lp = lp; c._lr = lr; c._ls = ls; c.$sync(); g.$pendingBone = null;
    }
    this.changed('hierarchy');
  }
  allObjects() { const out = []; for (const r of this.roots) this.walk(r, g => out.push(g)); return out; }
  computeActive(go, initial) {
    const parentActive = go.transform._parent ? go.transform._parent.gameObject._activeH : !go.$template;
    const now = go._activeSelf && parentActive;
    const was = go._activeH;
    go._activeH = now; go.obj3d.visible = now;
    if (initial || was !== now) {
      for (const c of go.components) { try { c.onActiveChanged(now); } catch (e) { console.error(e); } }
      if (this.playing && !go.$template) this.activationChanged(go, now);
    }
    for (const ch of go.transform._children) this.computeActive(ch.gameObject, initial);
  }
  refreshActive(go) { this.computeActive(go, false); if (this.physics) this.physics.markDirty(go); this.changed('active'); }
  activationChanged(go, active) {
    for (const c of go.components) {
      if (!(c instanceof MonoBehaviour) || c.$destroyed) continue;
      if (active) { if (!c.$awoken) this.awake(c); if (c._enabled) { this.safeCall(c, 'OnEnable'); if (!c.$started && !this.startQueue.includes(c)) this.startQueue.push(c); } }
      else { if (c._enabled && c.$awoken) this.safeCall(c, 'OnDisable'); this.stopAllCoroutines(c); }
    }
  }
  onBehaviourEnabledChanged(b) {
    b.onEnabledChanged();
    if (this.physics) this.physics.markDirty(b.gameObject);
    if (!this.playing || !(b instanceof MonoBehaviour) || !b.gameObject._activeH) return;
    if (b._enabled) { if (!b.$awoken) this.awake(b); this.safeCall(b, 'OnEnable'); if (!b.$started && !this.startQueue.includes(b)) this.startQueue.push(b); }
    else this.safeCall(b, 'OnDisable');
  }
  awake(b) { if (b.$awoken) return; b.$awoken = true; this.safeCall(b, 'Awake'); }
  addComponent(go, T, opts = {}) {
    if (T === Transform) return go.transform;
    if (T.$single || (T.$meta && T.$meta.disallowMultiple)) { const ex = go.GetComponent(T); if (ex) { if (!opts.silent) Debug.LogWarning(`The component ${T.$typeName || T.name} can't be added because ${go.name} already contains the same component.`); return opts.allowExisting ? ex : null; } }
    for (const req of (T.$requires || []).concat(T.$meta ? T.$meta.require || [] : [])) { const R = typeof req === 'string' ? this.typeByName(req) : req; if (R && !go.GetComponent(R)) this.addComponent(go, R, { silent: true }); }
    let c;
    try { c = new T(); } catch (e) { this.reportError(e); return null; }
    if (!(c instanceof Component)) { Debug.LogError(`Can't add component '${T.name}' because it is not a MonoBehaviour`); return null; }
    c.gameObject = go; go.components.push(c);
    if (opts.data) opts.apply && opts.apply(c);
    try { c.onAttach(); } catch (e) { console.error(e); }
    if (go._activeH) { try { c.onActiveChanged(true); } catch (e) { console.error(e); } }
    if (this.physics) this.physics.markDirty(go);
    if (c instanceof MonoBehaviour && this.playing && !go.$template) {
      this.behaviours.push(c);
      if (!opts.deferAwake && go._activeH) { this.awake(c); if (c._enabled) this.safeCall(c, 'OnEnable'); this.startQueue.push(c); }
    }
    this.changed('components');
    return c;
  }
  removeComponent(c) { this.destroyNow(c); }

  /* ---------------------------------------------------------------- find */
  findByName(name) {
    if (name.includes('/')) { const parts = name.replace(/^\//, '').split('/'); const root = this.roots.find(g => g.name === parts[0] && g._activeH); if (!root) return null; const t = parts.length > 1 ? root.transform.Find(parts.slice(1).join('/')) : root.transform; return t && t.gameObject._activeH ? t.gameObject : null; }
    for (const r of this.roots) { let found = null; this.walkUntil(r, g => { if (g._activeH && g.name === name) { found = g; return true; } return false; }); if (found) return found; }
    return null;
  }
  walkUntil(go, f) { if (f(go)) return true; for (const c of go.transform._children) if (this.walkUntil(c.gameObject, f)) return true; return false; }
  findWithTag(tag) { if (!this.isTagDefined(tag)) throw new BCL.Exception(`Tag: ${tag} is not defined.`); return this.allObjects().filter(g => g._activeH && g.tag === tag); }
  findObjectsOfType(T, includeInactive, firstOnly) {
    const out = [];
    for (const g of this.allObjects()) { if (!includeInactive && !g._activeH) continue; for (const c of g.components) if (!c.$destroyed && g.$match(c, T)) { if (!includeInactive && c instanceof Behaviour && !c._enabled && false) continue; out.push(c); if (firstOnly) return out; } if (T === GameObject) { out.push(g); if (firstOnly) return out; } }
    return out;
  }
  findComponents(name) { const out = []; for (const g of this.gos) { if (g.$template) continue; for (const c of g.components) if ((c.constructor.$typeName) === name && !c.$destroyed) out.push(c); } return out; }
  isTagDefined(t) { return this.settings.tags.includes(t); }
  layerIndex(n) { return this.settings.layers.indexOf(n); }
  layerName(i) { return this.settings.layers[i] || ''; }
  activeSceneObject() { return new Scene(this, this.sceneInfo.name, this.sceneInfo.path, this.sceneInfo.index); }
  resolveRef(sid) { if (!sid) return null; if (typeof sid === 'object') sid = sid.go; for (const g of this.gos) if (g.$sid === sid) return g; return null; }
  findBySid(sid) { return this.resolveRef(sid); }

  /* ---------------------------------------------------------------- destroy */
  destroyLater(obj, t) {
    if (t > 0) { this.timedDestroys.push({ obj, at: Time.time + t }); return; }
    if (!this.playing) { this.destroyNow(obj); return; }
    if (!this.destroyQueue.includes(obj)) this.destroyQueue.push(obj);
  }
  destroyNow(obj) {
    if (!obj || obj.$destroyed) return;
    if (obj instanceof GameObject) {
      if (obj.$template) return;
      const all = []; this.walk(obj, g => all.push(g));
      if (this.playing) {
        for (const g of all) for (const c of g.components) if (c instanceof MonoBehaviour && c.$awoken && c._enabled && g._activeH) this.safeCall(c, 'OnDisable');
        for (const g of all) for (const c of g.components) if (c instanceof MonoBehaviour && c.$awoken) this.safeCall(c, 'OnDestroy');
      }
      const t = obj.transform;
      if (t._parent) t._parent._children.splice(t._parent._children.indexOf(t), 1); else { const i = this.roots.indexOf(obj); if (i >= 0) this.roots.splice(i, 1); }
      if (obj.obj3d.parent) obj.obj3d.parent.remove(obj.obj3d);
      for (const g of all) {
        for (const c of g.components) { try { c.onDetach(); } catch (e) { console.error(e); } c.$destroyed = true; this.stopAllCoroutines(c); this.cancelInvoke(c); }
        g.$destroyed = true; this.gos.delete(g); if (this.physics) this.physics.removeGO(g);
      }
      this.behaviours = this.behaviours.filter(b => !b.$destroyed);
      this.changed('hierarchy');
      return;
    }
    if (obj instanceof Transform) { Debug.LogError("Can't destroy Transform component of '" + obj.gameObject.name + "'. If you want to destroy the game object, please call 'Destroy' on the game object instead."); return; }
    if (obj instanceof Component) {
      const go = obj.gameObject;
      if (this.playing && obj instanceof MonoBehaviour && obj.$awoken) { if (obj._enabled && go._activeH) this.safeCall(obj, 'OnDisable'); this.safeCall(obj, 'OnDestroy'); }
      try { obj.onDetach(); } catch (e) { console.error(e); }
      obj.$destroyed = true; this.stopAllCoroutines(obj); this.cancelInvoke(obj);
      const i = go.components.indexOf(obj); if (i >= 0) go.components.splice(i, 1);
      this.behaviours = this.behaviours.filter(b => b !== obj);
      if (this.physics) this.physics.markDirty(go);
      this.changed('components');
      return;
    }
    obj.$destroyed = true;
  }
  dontDestroy(go) { let r = go; while (r.transform._parent) r = r.transform._parent.gameObject; r.$dontDestroy = true; }

  /* ---------------------------------------------------------------- coroutines & invoke */
  startCoroutine(owner, gen) {
    const co = new Coroutine(gen, owner); co.$routine = gen;
    this.coroutines.push(co);
    this.stepCoroutine(co);
    return co;
  }
  stopCoroutine(owner, r) {
    for (const co of this.coroutines) if (co.owner === owner && (co === r || co.gen === r || (typeof r === 'string' && co.name === r))) co.done = true;
  }
  stopAllCoroutines(owner) { for (const co of this.coroutines) if (co.owner === owner) co.done = true; }
  stepCoroutine(co) {
    if (co.done) return;
    if (co.owner && (co.owner.$destroyed || (co.owner.gameObject && !co.owner.gameObject._activeH))) { co.done = true; return; }
    let r;
    try { r = co.gen.next(); } catch (e) { co.done = true; this.reportError(e, co.owner); return; }
    if (r.done) { co.done = true; return; }
    const y = r.value; co.wait = null; co.waitKind = 'frame';
    if (y === null || y === undefined || typeof y === 'number' || typeof y === 'boolean') return;
    if (y instanceof WaitForSeconds) { co.waitKind = 'time'; co.until = Time.time + y.seconds; }
    else if (y instanceof WaitForSecondsRealtime) { co.waitKind = 'real'; co.until = Time.realtimeSinceStartup + y.waitTime; }
    else if (y instanceof WaitForEndOfFrame) co.waitKind = 'eof';
    else if (y instanceof WaitForFixedUpdate) co.waitKind = 'fixed';
    else if (y instanceof Coroutine) { co.waitKind = 'co'; co.wait = y; }
    else if (y instanceof AsyncOperation) { co.waitKind = 'async'; co.wait = y; }
    else if (y instanceof CustomYieldInstruction) { co.waitKind = 'custom'; co.wait = y; }
    else if (typeof y.next === 'function') { co.waitKind = 'co'; co.wait = this.startCoroutine(co.owner, y); }
    else if (typeof y.keepWaiting === 'boolean') { co.waitKind = 'custom'; co.wait = y; }
  }
  runCoroutines(phase) {
    const list = this.coroutines;
    for (let i = 0; i < list.length; i++) {
      const co = list[i]; if (co.done) continue;
      const k = co.waitKind;
      if (phase === 'fixed') { if (k === 'fixed') this.stepCoroutine(co); continue; }
      if (phase === 'eof') { if (k === 'eof') this.stepCoroutine(co); continue; }
      if (k === 'fixed' || k === 'eof') continue;
      if (co.$justStarted === Time.frameCount) continue;
      let ready = false;
      switch (k) {
        case 'frame': ready = true; break;
        case 'time': ready = Time.time >= co.until; break;
        case 'real': ready = Time.realtimeSinceStartup >= co.until; break;
        case 'co': ready = co.wait.done; break;
        case 'async': ready = co.wait.isDone; break;
        case 'custom': try { ready = !co.wait.keepWaiting; } catch (e) { this.reportError(e, co.owner); co.done = true; } break;
        default: ready = true;
      }
      if (ready) this.stepCoroutine(co);
    }
    if (phase === 'update') this.coroutines = this.coroutines.filter(c => !c.done);
  }
  invoke(mb, name, t, rate) { this.invokes.push({ mb, name, at: Time.time + (t || 0), rate }); }
  cancelInvoke(mb, name) { this.invokes = this.invokes.filter(i => !(i.mb === mb && (name === undefined || i.name === name))); }
  isInvoking(mb, name) { return this.invokes.some(i => i.mb === mb && (name === undefined || i.name === name)); }
  runInvokes() {
    const now = Time.time; const due = this.invokes.filter(i => i.at <= now);
    for (const i of due) {
      if (i.mb.$destroyed) { i.dead = true; continue; }
      if (i.rate >= 0) i.at += Math.max(i.rate, 0.0001); else i.dead = true;
      if (!i.mb.gameObject._activeH) continue;
      if (typeof i.mb[i.name] !== 'function') { Debug.LogError(`Trying to Invoke method: ${i.mb.constructor.name}.${i.name} couldn't be called.`); i.dead = true; continue; }
      this.safeCall(i.mb, i.name);
    }
    this.invokes = this.invokes.filter(i => !i.dead);
  }

  /* ---------------------------------------------------------------- serialization */
  encodeValue(v, sctx) {
    if (v === null || v === undefined) return null;
    const t = typeof v;
    if (t === 'number' || t === 'string' || t === 'boolean') return v;
    if (t === 'function') return null;
    if (v instanceof Vector3) return [v.x, v.y, v.z];
    if (v instanceof Vector2) return [v.x, v.y];
    if (v instanceof Quaternion) return [v.x, v.y, v.z, v.w];
    if (v instanceof Color || v instanceof MathM.Color32) return [v.r, v.g, v.b, v.a];
    if (v instanceof MathM.Vector4) return [v.x, v.y, v.z, v.w];
    if (v instanceof MathM.Rect) return [v.x, v.y, v.width, v.height];
    if (Array.isArray(v)) return v.map(x => this.encodeValue(x, sctx));
    if (v instanceof UnityEvent) return { persistent: v.$persistent.map(p => ({ ...p, target: sctx.mapRef ? sctx.mapRef(p.target) : p.target })) };
    if (v instanceof NoCode.NoCodeRules) return v.$encode((x) => this.encodeValue(x, sctx));
    if (v instanceof SysExtra.AnimationCurve) return { curve: v.keys.map(k => [k.time, k.value, k.inTangent, k.outTangent]), pre: v.preWrapMode, post: v.postWrapMode };
    if (v instanceof SysExtra.Gradient) return { gradient: { c: v.colorKeys.map(k => [k.color.r, k.color.g, k.color.b, k.time]), a: v.alphaKeys.map(k => [k.alpha, k.time]), mode: v.mode } };
    if (v instanceof GameObject || v instanceof Component) {
      if (v.$destroyed) return null;
      const go = v instanceof GameObject ? v : v.gameObject;
      if (go.$template && go.$prefabGuid && !sctx.subtree?.has(go)) return { asset: go.$prefabGuid };
      if (sctx.mode === 'clone' && !sctx.subtree.has(go)) return { obj: v };
      const out = { go: go.$sid };
      if (v instanceof Component) { out.comp = typeNameOf(v); const same = go.components.filter(c => typeNameOf(c) === out.comp); if (same.length > 1) out.i = same.indexOf(v); }
      return out;
    }
    if (v.$guid) return sctx.mode === 'clone' ? { obj: v } : { asset: v.$guid };
    if (v.$builtin) return { builtin: v.$builtin };
    if (v instanceof Assets.Sprite && v.texture && v.texture.$guid) return sctx.mode === 'clone' ? { obj: v } : { asset: v.texture.$guid };
    if (v instanceof UObject) return sctx.mode === 'clone' ? { obj: v } : null;
    const meta = v.constructor && v.constructor.$meta;
    if (meta) { const f = {}; for (const fm of meta.fields) f[fm.name] = this.encodeValue(v[fm.name], sctx); return { cls: meta.name, fields: f }; }
    if (v.$struct) return { ...v };
    return null;
  }
  decodeValue(v, type, dctx, set) {
    if (typeof type === 'string' && /^UnityEvent</.test(type)) type = 'UnityEvent'; // UnityEvent<int> ...
    if (v === null || v === undefined) { set(defaultFor(type, this)); return; }
    const elem = elemType(type);
    if (elem !== null) {
      if (!Array.isArray(v)) { set(type.startsWith('List<') ? new List() : []); return; }
      const arr = type.startsWith('List<') ? new List() : [];
      for (let i = 0; i < v.length; i++) { arr.push(null); this.decodeValue(v[i], elem, dctx, (x) => { arr[i] = x; }); }
      set(arr); return;
    }
    switch (type) {
      case 'Vector3': case 'Vector3Int': set(Array.isArray(v) ? new Vector3(v[0], v[1], v[2]) : new Vector3()); return;
      case 'Vector2': case 'Vector2Int': set(Array.isArray(v) ? new Vector2(v[0], v[1]) : new Vector2()); return;
      case 'Vector4': set(new MathM.Vector4(...v)); return;
      case 'Quaternion': set(new Quaternion(...v)); return;
      case 'Color': set(Color.fromArray(v)); return;
      case 'Color32': set(Array.isArray(v) && v.some(x => x > 1) ? new MathM.Color32(...v) : MathM.Color32.$fromColor(Color.fromArray(v))); return;
      case 'Rect': set(new MathM.Rect(...v)); return;
      case 'NoCodeRules': set(NoCode.NoCodeRules.$decode(v, (x, t, s) => this.decodeValue(x, t, dctx, s))); return;
      case 'AnimationCurve': { const c = new SysExtra.AnimationCurve((v.curve || []).map(k => new SysExtra.Keyframe(k[0], k[1], k[2] || 0, k[3] || 0))); if (v.pre) c.preWrapMode = v.pre; if (v.post) c.postWrapMode = v.post; set(c); return; }
      case 'Gradient': { const g = new SysExtra.Gradient(); const d = v.gradient || {}; if (d.c) g.colorKeys = d.c.map(k => new SysExtra.GradientColorKey(new Color(k[0], k[1], k[2], 1), k[3])); if (d.a) g.alphaKeys = d.a.map(k => new SysExtra.GradientAlphaKey(k[0], k[1])); g.mode = d.mode || 0; set(g); return; }
      case 'UnityEvent': { const e = new UnityEvent(); e.$persistent = (v.persistent || []).map(p => ({ ...p, target: dctx.idMap && dctx.idMap.has(p.target) ? dctx.idMap.get(p.target).$sid : p.target })); set(e); return; }
    }
    if (typeof v !== 'object') { set(v); return; }
    if (v.obj) { set(v.obj); return; }
    if (v.builtin) { set(builtinAsset(v.builtin)); return; }
    if (v.asset) {
      const o = this.assets.getLoaded(v.asset);
      if (o && o.$prefabData) { const tpl = this.prefabTemplate(v.asset); if (type === 'GameObject' || !type) set(tpl); else set(tpl ? tpl.GetComponent(this.typeByName(type) || type) : null); return; }
      if (o instanceof Assets.ModelAsset) { set(type === 'Mesh' ? o.mesh : type === 'GameObject' ? this.modelTemplate(v.asset) : o); return; }
      if (o instanceof Assets.Texture2D && type === 'Sprite') { set(o.sprite); return; }
      set(o); return;
    }
    if (v.go) { dctx.later.push(() => { const go = (dctx.idMap && dctx.idMap.get(v.go)) || this.resolveRef(v.go); if (!go) { set(null); return; } if (!v.comp || v.comp === 'GameObject') { set(go); return; } if (v.comp === 'Transform') { set(go.transform); return; } const same = go.components.filter(c => typeNameOf(c) === v.comp); set(same[v.i || 0] || null); }); set(null); return; }
    if (v.cls) {
      const C = this.scriptClasses[v.cls]; if (!C) { set(null); return; }
      let inst; try { inst = new C(); } catch { inst = Object.create(C.prototype); }
      for (const fm of (C.$meta || { fields: [] }).fields) if (fm.name in v.fields) this.decodeValue(v.fields[fm.name], fm.type, dctx, (x) => { inst[fm.name] = x; });
      set(inst); return;
    }
    if (type === 'Vector3' || STRUCT_TYPES.has(type)) { set(Object.assign(Object.create(MathM[type]?.prototype || Object.prototype), v)); return; }
    set(null);
  }
  serializeComponent(c, sctx) {
    if (c instanceof Transform) {
      const d = { type: 'Transform', p: [c._lp.x, c._lp.y, c._lp.z], r: [c._lr.x, c._lr.y, c._lr.z, c._lr.w], s: [c._ls.x, c._ls.y, c._ls.z] };
      if (c._le) d.e = [c._le.x, c._le.y, c._le.z];
      return d;
    }
    if (c instanceof Comps.MissingScript) return JSON.parse(JSON.stringify(c.data));
    const T = c.constructor;
    if (c instanceof MonoBehaviour && T.$meta) {
      const fields = {}; for (const f of T.$meta.fields) { try { fields[f.name] = this.encodeValue(c[f.name], sctx); } catch { fields[f.name] = null; } }
      return { type: 'Script', script: T.name, enabled: c._enabled, fields };
    }
    const d = { type: T.$typeName };
    if (c instanceof Behaviour) d.enabled = c._enabled;
    for (const f of T.schema || []) { if (f.t === 'header' || f.t === 'button' || f.noSave) continue; d[f.n] = this.encodeValue(c[f.n], sctx); }
    if (c.$extraSave) Object.assign(d, c.$extraSave(sctx));
    return d;
  }
  serializeGO(go, sctx) {
    const d = { id: go.$sid, name: go.name, active: go._activeSelf, tag: go.tag, layer: go.layer };
    if (go.isStatic) d.static = true;
    if (go.$prefabGuid && !go.$template) d.prefab = go.$prefabGuid;
    d.components = go.components.filter(c => !c.$destroyed && !c.$noSave).map(c => this.serializeComponent(c, sctx));
    d.children = [];
    // nodes of a model are not saved (they come from the model); objects parented to them are saved with their bone path
    const visit = (t) => {
      for (const c of t._children) {
        const g = c.gameObject;
        if (g.$generated) visit(c);
        else { const cd = this.serializeGO(g, sctx); if (t !== go.transform) cd.bone = this.nodePath(t); else if (g.$pendingBone) cd.bone = g.$pendingBone; d.children.push(cd); }
      }
    };
    visit(go.transform);
    return d;
  }
  serializeScene() {
    const sctx = { mode: 'save' };
    return { version: 1, name: this.sceneInfo.name, lighting: JSON.parse(JSON.stringify(this.lighting)), nextId: this.idCounter, objects: this.roots.filter(g => !g.$editorOnly).map(g => this.serializeGO(g, sctx)) };
  }
  applyComponentData(c, d, dctx) {
    const T = c.constructor;
    if (c instanceof Behaviour && d.enabled !== undefined) c._enabled = !!d.enabled;
    if (d.type === 'Script') {
      const meta = T.$meta; if (!meta) return;
      for (const f of meta.fields) if (d.fields && f.name in d.fields) this.decodeValue(d.fields[f.name], f.type, dctx, (x) => { try { c[f.name] = x; } catch {} });
      return;
    }
    if (c.$beginLoad) c.$beginLoad(d);
    for (const f of T.schema || []) {
      if (f.t === 'header' || f.t === 'button' || !(f.n in d)) continue;
      this.decodeValue(d[f.n], f.t === 'enum' ? 'enum' : f.t, dctx, (x) => { try { c[f.n] = x; } catch (e) { console.warn('field', f.n, e); } });
    }
    if (c.$extraLoad) c.$extraLoad(d, dctx);
    if (c.$endLoad) c.$endLoad(d);
  }
  // Builds a GameObject tree from serialized data. dctx: {idMap, later, keepIds, playing, template}
  buildGO(d, parent, dctx) {
    GameObject.$building = true;
    let go;
    try { go = new GameObject(d.name); } finally { GameObject.$building = false; }
    if (dctx.keepIds && d.id) { go.$sid = d.id; const n = parseInt(String(d.id).slice(1)); if (n >= this.idCounter) this.idCounter = n + 1; }
    if (d.id) dctx.idMap.set(d.id, go);
    go.tag = d.tag || 'Untagged'; go.layer = d.layer || 0; go.isStatic = !!d.static; go._activeSelf = d.active !== false;
    if (d.prefab) go.$prefabGuid = d.prefab;
    if (dctx.template) { go.$template = true; go._activeH = false; }
    const t = go.transform;
    for (const cd of d.components || []) {
      if (cd.type === 'Transform') {
        t._lp = new Vector3(...(cd.p || [0, 0, 0])); t._lr = new Quaternion(...(cd.r || [0, 0, 0, 1])); t._ls = new Vector3(...(cd.s || [1, 1, 1])); t._le = cd.e ? new Vector3(...cd.e) : null;
      }
    }
    // register in hierarchy (inactive during construction so nothing fires early)
    const wantActive = go._activeSelf; go._activeSelf = false;
    if (dctx.template && !parent) { this.gos.add(go); go.transform.$sync(); }
    else this.registerGameObject(go, parent);
    if (dctx.template) this.gos.delete(go);
    for (const cd of d.components || []) {
      if (cd.type === 'Transform') continue;
      let T = cd.type === 'Script' ? this.scriptClasses[cd.script] : ComponentTypes.get(cd.type);
      if (cd.type === 'Script' && T && !(T.prototype instanceof MonoBehaviour)) T = null;
      if (!T) { const m = new Comps.MissingScript(); m.data = cd; m.gameObject = go; go.components.push(m); continue; }
      let c; try { c = new T(); } catch (e) { this.reportError(e); const m = new Comps.MissingScript(); m.data = cd; m.gameObject = go; go.components.push(m); continue; }
      c.gameObject = go; go.components.push(c);
      try { c.onAttach(); } catch (e) { console.error(e); }
      this.applyComponentData(c, cd, dctx);
      if (c instanceof MonoBehaviour && dctx.playing && !dctx.template) { this.behaviours.push(c); dctx.newBehaviours.push(c); }
    }
    for (const cd of d.children || []) {
      if (cd.bone) { const nt = this.findNode(t, cd.bone); const child = this.buildGO(cd, nt || t, dctx); if (!nt) child.$pendingBone = cd.bone; }
      else this.buildGO(cd, t, dctx);
    }
    go._activeSelf = wantActive;
    return go;
  }
  finishBuild(roots, dctx) {
    for (const f of dctx.later) f();
    dctx.later = [];
    for (const g of roots) { if (dctx.template) this.walk(g, x => { x._activeH = false; for (const c of x.components) c.onLoaded && c.onLoaded(); }); else { this.walk(g, x => { for (const c of x.components) c.onLoaded && c.onLoaded(); }); this.computeActive(g, true); } }
    if (dctx.playing && !dctx.template) {
      // Awake + OnEnable for everything that is active, in hierarchy order
      for (const b of dctx.newBehaviours) { if (b.$destroyed || !b.gameObject._activeH) continue; if (!b.$awoken) this.awake(b); }
      for (const b of dctx.newBehaviours) { if (b.$destroyed || !b.gameObject._activeH || !b._enabled || b.$enabledOnce) continue; b.$enabledOnce = true; this.safeCall(b, 'OnEnable'); this.startQueue.push(b); }
    }
    if (this.physics) for (const g of roots) this.physics.markDirty(g);
  }
  newDctx(extra = {}) { return { idMap: new Map(), later: [], newBehaviours: [], playing: this.playing, ...extra }; }
  clearScene() {
    for (const g of [...this.roots]) { if (this.playing && g.$dontDestroy) continue; this.destroyNow(g); }
    this.debugLines = [];
  }
  async loadSceneData(data, info = {}) {
    await this.assets.preloadDeep(data);
    if (data.lighting && data.lighting.skybox && data.lighting.skybox.texture) await this.assets.load(data.lighting.skybox.texture);
    this.buildSceneNow(data, info);
  }
  buildSceneNow(data, info = {}) {
    this.clearScene();
    this.$nav = null; // the NavMesh is baked again for the new scene on first use
    this.sceneInfo = { name: info.name || data.name || 'Untitled', path: info.path || null, index: info.index ?? 0 };
    this.lighting = Object.assign(JSON.parse(JSON.stringify(DEFAULT_LIGHTING)), data.lighting || {});
    this.lighting.skybox = Object.assign({}, DEFAULT_LIGHTING.skybox, (data.lighting || {}).skybox || {});
    this.lighting.fog = Object.assign({}, DEFAULT_LIGHTING.fog, (data.lighting || {}).fog || {});
    this.applyLighting();
    if (data.nextId) this.idCounter = Math.max(this.idCounter, data.nextId);
    const dctx = this.newDctx({ keepIds: true });
    const roots = (data.objects || []).map(o => this.buildGO(o, null, dctx));
    this.finishBuild(roots, dctx);
    Time.timeSinceLevelLoad = 0;
    this.changed('scene');
  }
  prefabTemplate(guid) {
    if (this.prefabTemplates.has(guid)) return this.prefabTemplates.get(guid);
    const o = this.assets.getLoaded(guid); if (!o || !o.$prefabData) return null;
    const dctx = this.newDctx({ template: true, playing: false });
    const go = this.buildGO(o.$prefabData.root, null, dctx);
    this.finishBuild([go], dctx);
    go.$prefabGuid = guid; go.name = o.name;
    this.prefabTemplates.set(guid, go);
    return go;
  }
  modelTemplate(guid) {
    const key = 'model:' + guid;
    if (this.prefabTemplates.has(key)) return this.prefabTemplates.get(key);
    const m = this.assets.getLoaded(guid); if (!m) return null;
    const data = modelGOData(m, guid);
    const dctx = this.newDctx({ template: true, playing: false });
    const go = this.buildGO(data, null, dctx); this.finishBuild([go], dctx);
    go.$prefabGuid = null; go.name = m.name; this.prefabTemplates.set(key, go);
    return go;
  }
  invalidatePrefab(guid) { const t = this.prefabTemplates.get(guid); if (t) { this.prefabTemplates.delete(guid); } }
  instantiate(original, { parent, pos, rot, worldStays } = {}) {
    let srcGO = original instanceof Component ? original.gameObject : original;
    if (!(srcGO instanceof GameObject)) {
      if (original && original.$prefabData) srcGO = this.prefabTemplate(original.$guid);
      else if (original instanceof Assets.ModelAsset) srcGO = this.modelTemplate(original.$guid);
      else if (original instanceof Assets.Material) return new Assets.Material(original);
      else if (original instanceof UObject) { const c = Object.assign(Object.create(Object.getPrototypeOf(original)), original); c.$iid = Math.random(); return c; }
      else throw new BCL.ArgumentException('The Object you want to instantiate is null.');
    }
    const subtree = new Set(); this.walk(srcGO, g => subtree.add(g));
    const data = this.serializeGO(srcGO, { mode: 'clone', subtree });
    data.name = srcGO.name + '(Clone)';
    if (srcGO.$template) data.active = srcGO._activeSelf; else data.active = srcGO._activeSelf;
    const dctx = this.newDctx({});
    const go = this.buildGO(data, parent || null, dctx);
    if (srcGO.$prefabGuid) go.$prefabGuid = srcGO.$prefabGuid;
    const t = go.transform;
    if (pos) { if (parent) { t.position = pos; t.rotation = rot || Quaternion.identity; } else { t._lp = Vector3.$conv(pos); t._lr = (rot || Quaternion.identity).clone(); t._le = null; t.$sync(); } }
    else if (parent && worldStays) { t.position = srcGO.transform.position; t.rotation = srcGO.transform.rotation; }
    this.finishBuild([go], dctx);
    if (original instanceof Component) { const T = original.constructor; const same = srcGO.components.filter(c => c.constructor === T); const idx = same.indexOf(original); return go.components.filter(c => c.constructor === T)[idx] || go.GetComponent(T); }
    return go;
  }
  createPrimitive(type) {
    const go = new GameObject(type);
    const mf = go.AddComponent(ComponentTypes.get('MeshFilter')); mf.sharedMesh = Assets.builtinMesh(type);
    go.AddComponent(ComponentTypes.get('MeshRenderer'));
    const col = { Cube: 'BoxCollider', Sphere: 'SphereCollider', Capsule: 'CapsuleCollider', Cylinder: 'CapsuleCollider', Plane: 'MeshCollider', Quad: 'MeshCollider' }[type];
    if (col) go.AddComponent(ComponentTypes.get(col));
    return go;
  }

  /* ---------------------------------------------------------------- play mode */
  async startPlay() {
    this.snapshot = this.serializeScene();
    this.playing = true; Application.isPlaying = true;
    Time.time = 0; Time.frameCount = 0; Time.timeSinceLevelLoad = 0; Time.unscaledTime = 0; Time.fixedTime = 0; Time.timeScale = +this.settings.timeScale >= 0 && this.settings.timeScale !== undefined ? +this.settings.timeScale : 1;
    this.fixedAcc = 0; this.coroutines = []; this.invokes = []; this.behaviours = []; this.startQueue = []; this.destroyQueue = []; this.timedDestroys = [];
    this.prefabTemplates.clear();
    this.applyPhysicsSettings();
    this.physics = new Phys.PhysicsWorld(this);
    Input.ResetInputAxes(); NoCode.nocodeStart(this);
    this.buildSceneNow(this.snapshot, this.sceneInfo);
    this.emit('play', true);
  }
  beginPlayer() {
    this.playing = true; Application.isPlaying = true; Application.isEditor = false; NoCode.nocodeStart(this);
    this.fixedAcc = 0; this.applyPhysicsSettings(); this.physics = new Phys.PhysicsWorld(this);
  }
  // Project Settings: layer collision matrix, time and audio
  applyPhysicsSettings() {
    const S = this.settings;
    this.ignoredLayerPairs = new Set(Array.isArray(S.layerCollisionIgnore) ? S.layerCollisionIgnore : []);
    Input.configure(S.inputAxes);
    if (S.maxDeltaTime) Time.maximumDeltaTime = +S.maxDeltaTime || 0.3333;
    if (S.fixedTimestep) Time.fixedDeltaTime = +S.fixedTimestep || 0.02;
    if (!this.mode || this.mode !== 'editor') Time.timeScale = S.timeScale !== undefined && +S.timeScale >= 0 ? +S.timeScale : 1;
    Comps.setAudioMix(this.editorMute, S.globalVolume ?? 1);
  }
  stopPlay() {
    if (!this.playing) return;
    for (const b of [...this.behaviours]) if (b.$awoken && !b.$destroyed) { if (b._enabled && b.gameObject._activeH) this.safeCall(b, 'OnDisable'); }
    for (const b of [...this.behaviours]) if (b.$awoken && !b.$destroyed) this.safeCall(b, 'OnApplicationQuit');
    this.playing = false; Application.isPlaying = false;
    if (this.physics) { this.physics.dispose(); this.physics = null; }
    for (const g of [...this.roots]) g.$dontDestroy = false;
    this.coroutines = []; this.invokes = []; this.behaviours = []; this.startQueue = [];
    this.prefabTemplates.clear();
    if (this.audioStopAll) this.audioStopAll();
    if (this.snapshot) this.buildSceneNow(this.snapshot, this.editSceneInfo || this.sceneInfo);
    this.snapshot = null;
    Time.timeScale = 1;
    this.emit('play', false);
  }
  quit() { this.emit('quit'); }
  requestPause() { this.paused = true; this.emit('paused', true); }

  async loadSceneByRef(ref, mode = 0) {
    const scenes = this.settings.scenes || [];
    let path = null, index = -1;
    if (typeof ref === 'number') { path = scenes[ref]; index = ref; }
    else { const r = String(ref); index = scenes.findIndex(p => p === r || Assets.baseName(p) === r || p === r + '.unity'); path = index >= 0 ? scenes[index] : null; if (!path) { const e = [...this.assets.byPath.values()].find(e => e.type === 'Scene' && (Assets.baseName(e.path) === r || e.path === r)); if (e) path = e.path; } }
    if (!path) { Debug.LogError(`Scene '${ref}' couldn't be loaded because it has not been added to the build settings or the AssetBundle has not been loaded.\nTo add a scene to the build settings use the menu File->Build Settings...`); return null; }
    const e = this.assets.byPath.get(path); const sc = await this.assets.load(e.guid);
    const data = JSON.parse(JSON.stringify(sc.$sceneData));
    await this.assets.preloadDeep(data);
    return { data, path, index, name: Assets.baseName(path), mode };
  }
  requestSceneLoad(ref, mode, op) {
    const p = this.loadSceneByRef(ref, mode);
    this.pendingLoads = this.pendingLoads || [];
    p.then(r => { if (!r) { if (op) op.isDone = true; return; } if (op) op.progress = 0.9; this.pendingLoads.push({ r, op }); });
  }
  processSceneLoads() {
    if (!this.pendingLoads || !this.pendingLoads.length) return;
    const ready = this.pendingLoads.filter(x => !x.op || x.op.allowSceneActivation);
    this.pendingLoads = this.pendingLoads.filter(x => !ready.includes(x));
    for (const { r, op } of ready) {
      if (r.mode === 1) { const dctx = this.newDctx({}); const roots = (r.data.objects || []).map(o => this.buildGO(o, null, dctx)); this.finishBuild(roots, dctx); }
      else this.buildSceneNow(r.data, { name: r.name, path: r.path, index: r.index });
      if (op) { op.isDone = true; op.progress = 1; if (op.completed) try { op.completed(op); } catch (e) { this.reportError(e); } }
      const sl = this.U.SceneManager.sceneLoaded; if (sl) { try { sl(this.activeSceneObject(), r.mode); } catch (e) { this.reportError(e); } }
    }
  }

  /* ---------------------------------------------------------------- frame */
  runStarts() {
    if (!this.startQueue.length) return;
    const q = this.startQueue; this.startQueue = [];
    for (const b of q) {
      if (b.$destroyed || b.$started) continue;
      if (!b.isActiveAndEnabled) { if (!b.$destroyed) this.startQueue.push(b); continue; }
      b.$started = true;
      const r = this.safeCall(b, 'Start');
      void r;
    }
  }
  callAll(name) {
    const list = this.behaviours;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (b.$destroyed || !b._enabled || !b.$started || !b.gameObject || !b.gameObject._activeH) continue;
      const f = b[name]; if (typeof f !== 'function') continue;
      try { f.call(b); } catch (e) { this.reportError(e, b); }
    }
  }
  frame(realDt) {
    if (!this.playing) { for (const u of this.updatables) { try { u.editorUpdate(realDt); } catch (e) { console.error(e); } } return; }
    const paused = this.paused && !this.stepOnce;
    this.stepOnce = false;
    Time.realtimeSinceStartup += realDt;
    Input.beginFrame();
    if (paused) return;
    const udt = Math.min(realDt, Time.maximumDeltaTime);
    const dt = udt * Time.timeScale;
    Time.unscaledDeltaTime = udt; Time.unscaledTime += udt; Time.deltaTime = dt; Time.smoothDeltaTime = Time.smoothDeltaTime * 0.8 + dt * 0.2;
    Time.frameCount++;
    this.runStarts();
    // fixed update + physics
    const fdt = Time.fixedDeltaTime;
    this.fixedAcc += dt; let steps = 0;
    while (this.fixedAcc >= fdt && steps < 6) {
      this.fixedAcc -= fdt; steps++;
      Time.inFixedTimeStep = true; const savedDt = Time.deltaTime; Time.deltaTime = fdt;
      Time.fixedTime += fdt;
      this.runStarts();
      this.callAll('FixedUpdate');
      for (const u of this.updatables) u.fixedUpdate && u.fixedUpdate(fdt);
      if (this.physics) { const p0 = performance.now(); this.physics.step(fdt); this.profPhysics = (this.profPhysics || 0) + performance.now() - p0; }
      this.runCoroutines('fixed');
      Time.deltaTime = savedDt; Time.inFixedTimeStep = false;
    }
    if (steps >= 6) this.fixedAcc = 0;
    Time.time += dt; Time.timeSinceLevelLoad += dt;
    this.emit('preUpdate');
    try { NoCode.nocodeFrame(this); } catch (e) { console.error(e); }
    this.callAll('Update');
    this.runInvokes();
    this.runCoroutines('update');
    for (const u of this.updatables) { try { u.update && u.update(dt); } catch (e) { this.reportError(e, u); } }
    this.callAll('LateUpdate');
    this.processDestroys();
    this.processSceneLoads();
  }
  endOfFrame() {
    if (!this.playing) return;
    this.runCoroutines('eof');
    this.debugLines = this.debugLines.filter(l => l.until > Time.time);
  }
  processDestroys() {
    if (this.timedDestroys.length) { const now = Time.time; const due = this.timedDestroys.filter(d => d.at <= now); this.timedDestroys = this.timedDestroys.filter(d => d.at > now); for (const d of due) this.destroyNow(d.obj); }
    if (this.destroyQueue.length) { const q = this.destroyQueue; this.destroyQueue = []; for (const o of q) this.destroyNow(o); }
  }
  debugLine(a, b, color, duration) { this.debugLines.push({ a: Vector3.$conv(a), b: Vector3.$conv(b), color: color || Color.white, until: Time.time + (duration || 0) }); }

  /* ---------------------------------------------------------------- API namespace for compiled scripts */
  buildApi() {
    const U = {};
    const add = (mod) => { for (const [k, v] of Object.entries(mod)) if (/^[A-Z$]/.test(k)) U[k] = v; };
    add(MathM); add(BCL); add(Core); add(Assets); add(Comps); add(UI); add(Phys); add(Nav); add(InputSys); add(SysExtra);
    delete U.ComponentTypes; delete U.AssetDB; delete U.ASSET_TYPES; delete U.DEFAULT_MATERIAL_DATA; delete U.PRIMITIVES; delete U.SHADERS; delete U.D2R; delete U.R2D;
    U.GameVariables = NoCode.GameVariables; U.Gravity = NoCode.Gravity;
    U.Object = UObject; U.UObject = UObject; U.Math = BCL.CSMath; U.Array = BCL.CSArray; U.print = Core.print; U.Resources = this.makeResources();
    U.Scene = Scene; U.LoadSceneMode = LoadSceneMode;
    const eng = this;
    U.SceneManager = {
      sceneLoaded: null, sceneUnloaded: null, activeSceneChanged: null,
      get sceneCount() { return 1; }, get sceneCountInBuildSettings() { return (eng.settings.scenes || []).length; },
      GetActiveScene() { return eng.activeSceneObject(); },
      GetSceneByBuildIndex(i) { const p = (eng.settings.scenes || [])[i]; return new Scene(eng, p ? Assets.baseName(p) : '', p, i); },
      GetSceneByName(n) { const i = (eng.settings.scenes || []).findIndex(p => Assets.baseName(p) === n); return new Scene(eng, n, (eng.settings.scenes || [])[i], i); },
      GetSceneAt() { return eng.activeSceneObject(); },
      LoadScene(ref, mode = 0) { if (ref instanceof Scene) ref = ref.name; eng.requestSceneLoad(ref, mode, null); },
      LoadSceneAsync(ref, mode = 0) { if (ref instanceof Scene) ref = ref.name; const op = new AsyncOperation(); eng.requestSceneLoad(ref, mode, op); return op; },
      UnloadSceneAsync() { const op = new AsyncOperation(); op.isDone = true; return op; },
      SetActiveScene() { return true; },
      MoveGameObjectToScene() {},
    };
    U.EventSystem = { current: { IsPointerOverGameObject: () => !!UI.pointerOverUI(), SetSelectedGameObject() {}, currentSelectedGameObject: null } };
    U.Gizmos = { color: Color.white, DrawLine() {}, DrawWireSphere() {}, DrawSphere() {}, DrawWireCube() {}, DrawCube() {}, DrawRay() {}, DrawIcon() {} };
    U.GUI = { Label() {}, Button() { return false; }, Box() {} }; U.GUILayout = U.GUI;
    U.QualitySettings = { vSyncCount: 0, antiAliasing: 2, SetQualityLevel() {}, GetQualityLevel() { return 2; }, names: ['Low', 'Medium', 'High'], shadowDistance: 50 };
    U.SystemInfo = { deviceModel: navigator.userAgent.includes('Android') ? 'Android device' : 'Device', deviceName: 'Phone', operatingSystem: navigator.userAgent, processorCount: navigator.hardwareConcurrency || 4, systemMemorySize: (navigator.deviceMemory || 4) * 1024, graphicsDeviceName: 'WebGL', supportsAccelerometer: true, supportsGyroscope: false, deviceUniqueIdentifier: 'uni-device', batteryLevel: 1 };
    U.Handheld = { Vibrate() { if (window.GravityNative && window.GravityNative.vibrate) window.GravityNative.vibrate(80); else if (navigator.vibrate) navigator.vibrate(80); } };
    U.RenderSettings = { get fog() { return eng.lighting.fog.enabled; }, set fog(v) { eng.lighting.fog.enabled = !!v; eng.applyLighting(); }, get fogColor() { return Color.fromArray(eng.lighting.fog.color); }, set fogColor(c) { eng.lighting.fog.color = [c.r, c.g, c.b]; eng.applyLighting(); }, get fogDensity() { return eng.lighting.fog.density; }, set fogDensity(v) { eng.lighting.fog.density = v; eng.applyLighting(); }, get ambientLight() { return Color.fromArray(eng.lighting.ambientColor); }, set ambientLight(c) { eng.lighting.ambientMode = 'Color'; eng.lighting.ambientColor = [c.r, c.g, c.b]; eng.applyLighting(); }, get ambientIntensity() { return eng.lighting.ambientIntensity; }, set ambientIntensity(v) { eng.lighting.ambientIntensity = v; eng.applyLighting(); }, skybox: null };
    U.Physics.gravity; // ensure exists
    return U;
  }
  makeResources() {
    const eng = this;
    const find = (path, T) => {
      const norm = String(path).replace(/^\/+/, '');
      for (const e of eng.assets.byPath.values()) {
        const m = /(?:^|\/)Resources\/(.*)$/.exec(e.path); if (!m) continue;
        const rel = m[1].replace(/\.[^.\/]+$/, '');
        if (rel !== norm) continue;
        const o = e.obj; if (!o) continue;
        if (o.$prefabData) return eng.prefabTemplate(e.guid);
        if (T && T.name === 'Sprite' && o.sprite) return o.sprite;
        if (o instanceof Assets.ModelAsset) return eng.modelTemplate(e.guid);
        if (T && T.prototype && !(o instanceof T) && !(T === GameObject)) continue;
        return o;
      }
      return null;
    };
    return {
      Load(path, T) { return find(path, T); },
      LoadAll(path, T) { const out = []; for (const e of eng.assets.byPath.values()) { const m = /(?:^|\/)Resources\/(.*)$/.exec(e.path); if (m && m[1].startsWith(String(path).replace(/^\/+/, '')) && e.obj) out.push(e.obj.$prefabData ? eng.prefabTemplate(e.guid) : e.obj); } return out; },
      LoadAsync(path, T) { const op = new AsyncOperation(); op.asset = find(path, T); op.isDone = true; return op; },
      UnloadUnusedAssets() { const op = new AsyncOperation(); op.isDone = true; return op; },
    };
  }
  async preloadResources() { const list = [...this.assets.byPath.values()].filter(e => /(^|\/)Resources\//.test(e.path)); await Promise.all(list.map(e => this.assets.load(e.guid))); for (const e of list) { const o = e.obj; if (o && o.$prefabData) await this.assets.preloadDeep(o.$prefabData); } }
}

const STRUCT_TYPES = new Set(['Vector3', 'Vector2', 'Quaternion', 'Color', 'Vector4', 'Rect']);
function elemType(type) { if (!type) return null; if (type.endsWith('[]')) return type.slice(0, -2); const m = /^List<(.*)>$/.exec(type); return m ? m[1] : null; }
function defaultFor(type, eng) {
  switch (type) {
    case 'int': case 'float': case 'double': case 'long': case 'short': case 'byte': case 'enum': return 0;
    case 'bool': return false; case 'string': return '';
    case 'Vector3': return new Vector3(); case 'Vector2': return new Vector2(); case 'Quaternion': return Quaternion.identity; case 'Color': return Color.white; case 'Color32': return new MathM.Color32(0, 0, 0, 0);
    case 'UnityEvent': return new UnityEvent();
    case 'AnimationCurve': return new SysExtra.AnimationCurve(); case 'Gradient': return new SysExtra.Gradient(); case 'NoCodeRules': return new NoCode.NoCodeRules();
  }
  if (type && (type.endsWith('[]'))) return [];
  if (type && type.startsWith('List<')) return new List();
  return null;
}
function builtinAsset(name) {
  if (name.startsWith('Sprite:')) return Assets.builtinSprite(name.slice(7));
  if (name === 'Default-Material') return Assets.defaultMaterial();
  if (name === 'Sprites-Default') return Assets.defaultSpriteMaterial();
  return Assets.builtinMesh(name);
}
export function modelGOData(m, guid) {
  return { name: m.name, components: [{ type: 'Transform' }, { type: 'MeshFilter', sharedMesh: { asset: guid } }, { type: 'MeshRenderer', materials: [] }, ...(m.clips.length ? [{ type: 'Animator', controller: null, clips: true }] : [])], children: [] };
}

/* ---------------------------------------------------------------- procedural skybox */
function makeSkybox() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { topColor: { value: new THREE.Color() }, horizonColor: { value: new THREE.Color() }, groundColor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunSize: { value: 0.04 }, exposure: { value: 1 }, solid: { value: 0 }, solidColor: { value: new THREE.Color() } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize((modelMatrix * vec4(position,0.0)).xyz); vec4 p = projectionMatrix * viewMatrix * modelMatrix * vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: `uniform vec3 topColor; uniform vec3 horizonColor; uniform vec3 groundColor; uniform vec3 sunDir; uniform float sunSize; uniform float exposure; uniform float solid; uniform vec3 solidColor; varying vec3 vDir;
      void main(){ vec3 d = normalize(vDir); vec3 col;
        if (solid > 0.5) { col = solidColor; } else {
        float h = d.y;
        if (h > 0.0) col = mix(horizonColor, topColor, pow(clamp(h,0.0,1.0), 0.55));
        else col = mix(horizonColor * 0.9, groundColor, pow(clamp(-h*3.0,0.0,1.0), 0.6));
        float s = dot(d, normalize(sunDir)); float disk = smoothstep(1.0 - sunSize*0.25, 1.0 - sunSize*0.2, s); float glow = pow(max(s,0.0), 64.0) * 0.35;
        col += vec3(1.0,0.95,0.85) * (disk + glow) * step(-0.05, h); col *= exposure; }
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mat);
  m.frustumCulled = false; m.renderOrder = -1000; m.name = '__skybox'; m.userData.editorOnly = true;
  return m;
}
