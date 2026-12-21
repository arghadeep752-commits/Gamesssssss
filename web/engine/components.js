// Built-in Unity components: rendering, camera, light, audio, sprites, particles, animation, navigation.
import * as THREE from './lib/three/three.module.js';
import { ctx, Component, Behaviour, registerComponent, Time, Debug, Screen, ComponentTypes, findHumanBone } from './core.js';
import { Vector3, Vector2, Quaternion, Color, Rect, Bounds, Ray, Mathf, Random } from './math.js';
import { Material, defaultMaterial, defaultSpriteMaterial, builtinMesh, Mesh, ModelAsset, Sprite, Texture2D } from './assets.js';
import { List } from './bcl.js';
import { AnimationClip, ClipPlayback, applyValues, blendValues } from './anim.js';
export { AnimationClip };

const toThreePos = (v, out = new THREE.Vector3()) => out.set(v.x, v.y, -v.z);
const fromThreePos = (v) => new Vector3(v.x, v.y, -v.z);
const c3 = (c) => new THREE.Color().setRGB(c.r, c.g, c.b, THREE.SRGBColorSpace);

/* ------------------------------------------------------------------ missing script */
export class MissingScript extends Behaviour { constructor() { super(); this.data = null; } }
MissingScript.$typeName = 'MissingScript';

/* ------------------------------------------------------------------ MeshFilter / MeshRenderer */
export class MeshFilter extends Component {
  constructor() { super(); this._mesh = null; }
  get sharedMesh() { return this._mesh; } set sharedMesh(m) { this._mesh = m || null; const r = this.gameObject && (this.gameObject.GetComponent(MeshRenderer) || this.gameObject.GetComponent(SkinnedMeshRenderer)); if (r) r.rebuild(); for (const c of this.gameObject ? this.gameObject.components : []) c.onMeshChanged && c.onMeshChanged(); }
  get mesh() { return this._mesh; } set mesh(m) { this.sharedMesh = m; }
}
MeshFilter.schema = [{ n: 'sharedMesh', t: 'Mesh', label: 'Mesh' }];
registerComponent(MeshFilter, { name: 'MeshFilter', menu: 'Mesh/Mesh Filter', single: true });

export class Renderer extends Component {
  constructor() { super(); this._enabled = true; }
  get enabled() { return this._enabled; } set enabled(v) { this._enabled = !!v; this.applyVisible(); }
  applyVisible() {}
  get isVisible() { return this._enabled && this.gameObject.activeInHierarchy; }
}
export class MeshRenderer extends Renderer {
  constructor() { super(); this._mats = [defaultMaterial()]; this.castShadows = 'On'; this._receive = true; this.meshes = []; this.modelRoot = null; this.holder = null; this.sortingOrder = 0; }
  get sharedMaterials() { return [...this._mats]; } set sharedMaterials(a) { this._mats = (a || []).map(m => m || defaultMaterial()); this.applyMaterials(); }
  get sharedMaterial() { return this._mats[0] || null; } set sharedMaterial(m) { this._mats[0] = m || defaultMaterial(); this.applyMaterials(); }
  get material() { if (!this._mats[0] || !this._mats[0].$instance) { const m = new Material(this._mats[0] || defaultMaterial()); m.name = (this._mats[0] ? this._mats[0].name : 'Default-Material') + ' (Instance)'; m.$instance = true; this._mats[0] = m; this.applyMaterials(); } return this._mats[0]; }
  set material(m) { this._mats[0] = m; this.applyMaterials(); }
  get materials() { this._mats = this._mats.map(m => { if (m.$instance) return m; const x = new Material(m); x.$instance = true; x.name = m.name + ' (Instance)'; return x; }); this.applyMaterials(); return [...this._mats]; }
  set materials(a) { this._mats = [...a]; this.applyMaterials(); }
  get receiveShadows() { return this._receive; } set receiveShadows(v) { this._receive = !!v; this.applyShadows(); }
  get shadowCastingMode() { return ['Off', 'On', 'TwoSided', 'ShadowsOnly'].indexOf(this.castShadows); } set shadowCastingMode(v) { this.castShadows = ['Off', 'On', 'TwoSided', 'ShadowsOnly'][v] || 'On'; this.applyShadows(); }
  onAttach() { this.rebuild(); }
  onDetach() { this.clear(); }
  onLoaded() { this.applyShadows(); }
  clear() { if (this.modelRoot && this.gameObject && this.gameObject.$engine) this.gameObject.$engine.clearModelNodes(this.gameObject); if (this.holder && this.holder.parent) this.holder.parent.remove(this.holder); this.holder = null; this.meshes = []; this.modelRoot = null; }
  rebuild() {
    if (!this.gameObject) return;
    this.clear();
    const mf = this.gameObject.GetComponent(MeshFilter); const mesh = mf && mf.sharedMesh;
    if (!mesh) return;
    const holder = this.holder = new THREE.Group(); holder.userData.go = this.gameObject; holder.userData.renderer = this;
    if (mesh.model instanceof ModelAsset) {
      const root = this.modelRoot = mesh.model.instantiate();
      holder.add(root);
      root.traverse(n => { if (n.isMesh) { this.meshes.push(n); n.userData.origMaterial = n.material; } });
    } else if (mesh.geometry) {
      const m = new THREE.Mesh(mesh.geometry, (this._mats[0] || defaultMaterial()).three);
      holder.add(m); this.meshes.push(m);
      mesh.$changed = () => { m.geometry = mesh.geometry; };
    }
    for (const m of this.meshes) m.userData.go = this.gameObject;
    this.gameObject.obj3d.add(holder);
    if (this.modelRoot && !this.gameObject.$generated) this.gameObject.$engine.buildModelNodes(this.gameObject, this.modelRoot);
    this.applyMaterials(); this.applyShadows(); this.applyVisible();
    for (const c of this.gameObject.components) c.onRendererRebuilt && c.onRendererRebuilt(this);
  }
  applyMaterials() {
    const isModel = !!this.modelRoot;
    this.meshes.forEach((m, i) => {
      if (isModel && (!this._mats.length || this._mats.every(x => x && x.$builtin === 'Default-Material'))) { m.material = m.userData.origMaterial; return; }
      const mat = this._mats[Math.min(i, this._mats.length - 1)] || defaultMaterial();
      m.material = mat.three;
    });
  }
  applyShadows() { const cast = this.castShadows !== 'Off'; for (const m of this.meshes) { m.castShadow = cast; m.receiveShadow = this._receive; } }
  applyVisible() { if (this.holder) this.holder.visible = this._enabled; }
  get bounds() {
    if (!this.holder) return new Bounds(this.transform.position, Vector3.zero);
    this.gameObject.obj3d.updateWorldMatrix(true, true);
    const b = new THREE.Box3().setFromObject(this.holder); if (b.isEmpty()) return new Bounds(this.transform.position, Vector3.zero);
    const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
    return new Bounds(fromThreePos(c), new Vector3(s.x, s.y, s.z));
  }
}
MeshRenderer.schema = [
  { n: 'sharedMaterials', t: 'Material[]', label: 'Materials' },
  { n: 'castShadows', t: 'enum', o: ['Off', 'On', 'TwoSided', 'ShadowsOnly'], label: 'Cast Shadows' },
  { n: 'receiveShadows', t: 'bool', label: 'Receive Shadows' },
];
MeshRenderer.$extraLoad = null;
registerComponent(MeshRenderer, { name: 'MeshRenderer', menu: 'Mesh/Mesh Renderer', single: true });
export class SkinnedMeshRenderer extends MeshRenderer {}
SkinnedMeshRenderer.schema = MeshRenderer.schema;
registerComponent(SkinnedMeshRenderer, { name: 'SkinnedMeshRenderer', menu: 'Mesh/Skinned Mesh Renderer', single: true });
Renderer.$matches = (c) => c instanceof MeshRenderer || c instanceof SpriteRenderer || c instanceof LineRenderer || c instanceof ParticleSystemRenderer;

/* ------------------------------------------------------------------ Camera */
export const CameraClearFlags = { Skybox: 'Skybox', SolidColor: 'SolidColor', Color: 'SolidColor', Depth: 'Depth', Nothing: 'Nothing' };
export class Camera extends Behaviour {
  constructor() {
    super();
    this.clearFlags = 'Skybox'; this._bg = new Color(0.19, 0.30, 0.47, 0); this._ortho = false; this._fov = 60; this._size = 5; this._near = 0.3; this._far = 1000; this._depth = -1; this._rect = new Rect(0, 0, 1, 1);
    this.persp = new THREE.PerspectiveCamera(60, 1, 0.3, 1000); this.orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.3, 1000);
    this.persp.userData.editorOnly = true; this.orthoCam.userData.editorOnly = true;
    this._aspect = 16 / 9; this.cullingMask = -1; this.targetTexture = null; this.allowHDR = false; this.allowMSAA = true;
  }
  get three() { return this._ortho ? this.orthoCam : this.persp; }
  onAttach() { this.gameObject.obj3d.add(this.persp); this.gameObject.obj3d.add(this.orthoCam); this.applyProj(); }
  onDetach() { this.persp.removeFromParent(); this.orthoCam.removeFromParent(); }
  get backgroundColor() { return this._bg.clone(); } set backgroundColor(c) { this._bg = Color.$conv(c); }
  get orthographic() { return this._ortho; } set orthographic(v) { this._ortho = !!v; this.applyProj(); }
  get projection() { return this._ortho ? 'Orthographic' : 'Perspective'; } set projection(v) { this.orthographic = v === 'Orthographic'; }
  get fieldOfView() { return this._fov; } set fieldOfView(v) { this._fov = Mathf.Clamp(v, 0.00001, 179); this.applyProj(); }
  get orthographicSize() { return this._size; } set orthographicSize(v) { this._size = v; this.applyProj(); }
  get nearClipPlane() { return this._near; } set nearClipPlane(v) { this._near = v; this.applyProj(); }
  get farClipPlane() { return this._far; } set farClipPlane(v) { this._far = v; this.applyProj(); }
  get depth() { return this._depth; } set depth(v) { this._depth = v; }
  get rect() { return this._rect.clone(); } set rect(r) { this._rect = new Rect(r.x, r.y, r.width, r.height); }
  get aspect() { return this._aspect; } set aspect(v) { this._aspect = v; this.applyProj(); }
  get pixelWidth() { return Math.round(Screen.width * this._rect.width); } get pixelHeight() { return Math.round(Screen.height * this._rect.height); }
  get pixelRect() { return new Rect(0, 0, this.pixelWidth, this.pixelHeight); }
  get cameraToWorldMatrix() { return null; }
  applyAspect(a) { this._aspect = a; this.applyProj(); }
  applyProj() {
    const p = this.persp; p.fov = this._fov; p.near = this._near; p.far = this._far; p.aspect = this._aspect; p.updateProjectionMatrix();
    const o = this.orthoCam, s = this._size, a = this._aspect; o.left = -s * a; o.right = s * a; o.top = s; o.bottom = -s; o.near = this._near; o.far = this._far; o.updateProjectionMatrix();
  }
  // Unity screen space: pixels, origin bottom-left
  viewportToLocal(vx, vy, z) {
    const nx = vx * 2 - 1, ny = vy * 2 - 1;
    if (this._ortho) return new Vector3(nx * this._size * this._aspect, ny * this._size, z);
    const th = Math.tan(this._fov * Math.PI / 360);
    return new Vector3(nx * th * this._aspect * z, ny * th * z, z);
  }
  ViewportToWorldPoint(v) { const t = this.transform; const l = this.viewportToLocal(v.x, v.y, v.z || 0); return Vector3.op_Addition(t.position, Quaternion.Rotate(t.rotation, l)); }
  ScreenToWorldPoint(v) { return this.ViewportToWorldPoint(new Vector3(v.x / Screen.width, v.y / Screen.height, v.z || 0)); }
  WorldToViewportPoint(p) {
    const t = this.transform; const l = Quaternion.Rotate(Quaternion.Inverse(t.rotation), Vector3.op_Subtraction(p, t.position));
    if (this._ortho) return new Vector3((l.x / (this._size * this._aspect) + 1) / 2, (l.y / this._size + 1) / 2, l.z);
    const th = Math.tan(this._fov * Math.PI / 360);
    return new Vector3((l.x / (l.z * th * this._aspect) + 1) / 2, (l.y / (l.z * th) + 1) / 2, l.z);
  }
  WorldToScreenPoint(p) { const v = this.WorldToViewportPoint(p); return new Vector3(v.x * Screen.width, v.y * Screen.height, v.z); }
  ScreenToViewportPoint(v) { return new Vector3(v.x / Screen.width, v.y / Screen.height, v.z || 0); }
  ViewportToScreenPoint(v) { return new Vector3(v.x * Screen.width, v.y * Screen.height, v.z || 0); }
  ViewportPointToRay(v) {
    const t = this.transform;
    if (this._ortho) { const o = this.ViewportToWorldPoint(new Vector3(v.x, v.y, this._near)); return new Ray(o, t.forward); }
    const far = this.ViewportToWorldPoint(new Vector3(v.x, v.y, 1)); const origin = this.ViewportToWorldPoint(new Vector3(v.x, v.y, this._near));
    return new Ray(origin, Vector3.op_Subtraction(far, t.position).normalized);
  }
  ScreenPointToRay(v) { return this.ViewportPointToRay(new Vector3(v.x / Screen.width, v.y / Screen.height, 0)); }
  static get main() { return ctx.engine ? ctx.engine.mainCamera : null; }
  static get current() { return Camera.main; }
  static get allCameras() { return ctx.engine ? ctx.engine.cameras() : []; }
  static get allCamerasCount() { return Camera.allCameras.length; }
}
Camera.schema = [
  { n: 'clearFlags', t: 'enum', o: ['Skybox', 'SolidColor', 'Depth', 'Nothing'], labels: ['Skybox', 'Solid Color', 'Depth only', "Don't Clear"], label: 'Clear Flags' },
  { n: 'backgroundColor', t: 'Color', label: 'Background' },
  { n: 'projection', t: 'enum', o: ['Perspective', 'Orthographic'], label: 'Projection' },
  { n: 'fieldOfView', t: 'float', label: 'Field of View', range: [1, 179], show: c => !c.orthographic },
  { n: 'orthographicSize', t: 'float', label: 'Size', show: c => c.orthographic },
  { n: 'nearClipPlane', t: 'float', label: 'Clipping Planes  Near' }, { n: 'farClipPlane', t: 'float', label: 'Clipping Planes  Far' },
  { n: 'rect', t: 'Rect', label: 'Viewport Rect' }, { n: 'depth', t: 'float', label: 'Depth' },
];
registerComponent(Camera, { name: 'Camera', menu: 'Rendering/Camera', single: true, icon: 'camera' });

/* ------------------------------------------------------------------ Light */
export const LightType = { Spot: 'Spot', Directional: 'Directional', Point: 'Point', Area: 'Area' };
export const LightShadows = { None: 'None', Hard: 'Hard', Soft: 'Soft' };
export class Light extends Behaviour {
  constructor() { super(); this._type = 'Point'; this._color = new Color(1, 0.957, 0.839, 1); this._intensity = 1; this._range = 10; this._spot = 30; this._shadows = 'None'; this.light = null; this.shadowStrength = 1; this.bounceIntensity = 1; this.cullingMask = -1; }
  get type() { return this._type; } set type(v) { this._type = v; this.rebuild(); }
  get lightType() { return this._type; } set lightType(v) { this.type = v; }
  get color() { return this._color.clone(); } set color(c) { this._color = Color.$conv(c); this.apply(); }
  get intensity() { return this._intensity; } set intensity(v) { this._intensity = v; this.apply(); }
  get range() { return this._range; } set range(v) { this._range = v; this.apply(); }
  get spotAngle() { return this._spot; } set spotAngle(v) { this._spot = v; this.apply(); }
  get shadows() { return this._shadows; } set shadows(v) { this._shadows = v; this.apply(); }
  onAttach() { this.rebuild(); }
  onDetach() { if (this.light) { this.light.removeFromParent(); if (this.light.target) this.light.target.removeFromParent(); } this.light = null; }
  onActiveChanged() { this.applyVisible(); }
  onEnabledChanged() { this.applyVisible(); }
  applyVisible() { if (this.light) this.light.visible = this._enabled && this.gameObject.activeInHierarchy; }
  rebuild() {
    if (!this.gameObject) return;
    this.onDetach();
    let l;
    if (this._type === 'Directional') { l = new THREE.DirectionalLight(); l.target = new THREE.Object3D(); this.gameObject.$engine.scene3d.add(l); this.gameObject.$engine.scene3d.add(l.target); }
    else if (this._type === 'Spot') { l = new THREE.SpotLight(); l.target = new THREE.Object3D(); l.target.position.set(0, 0, -1); this.gameObject.obj3d.add(l); this.gameObject.obj3d.add(l.target); }
    else { l = new THREE.PointLight(); this.gameObject.obj3d.add(l); }
    l.userData.editorOnly = true;
    this.light = l; this.apply(); this.applyVisible();
  }
  apply() {
    const l = this.light; if (!l) return;
    l.color = c3(this._color); l.intensity = this._intensity * (this._type === 'Directional' ? 1.1 : 1.6);
    if (l.isPointLight || l.isSpotLight) { l.distance = this._range; l.decay = 1; }
    if (l.isSpotLight) { l.angle = Math.min(this._spot, 179) * Math.PI / 360; l.penumbra = 0.25; }
    const sh = this._shadows !== 'None'; l.castShadow = sh;
    if (sh) {
      const q = this.gameObject.$engine.settings.quality;
      l.shadow.mapSize.set(q === 'High' ? 2048 : 1024, q === 'High' ? 2048 : 1024);
      l.shadow.radius = this._shadows === 'Soft' ? 3 : 1; l.shadow.bias = -0.0005; l.shadow.normalBias = 0.02;
      if (l.isDirectionalLight) { const c = l.shadow.camera; c.left = -30; c.right = 30; c.top = 30; c.bottom = -30; c.near = 0.5; c.far = 200; c.updateProjectionMatrix(); }
    }
  }
  updateShadowFocus(cam3d) {
    const l = this.light; if (!l || !l.isDirectionalLight) return;
    const dir = this.transform.forward; const d = new THREE.Vector3(dir.x, dir.y, -dir.z).normalize();
    const camPos = cam3d.getWorldPosition(new THREE.Vector3()); const fwd = cam3d.getWorldDirection(new THREE.Vector3());
    const focus = camPos.clone().addScaledVector(fwd, 15);
    l.target.position.copy(focus); l.position.copy(focus).addScaledVector(d, -80);
    l.target.updateMatrixWorld();
  }
}
Light.schema = [
  { n: 'lightType', t: 'enum', o: ['Spot', 'Directional', 'Point'], label: 'Type' },
  { n: 'range', t: 'float', label: 'Range', show: c => c.type !== 'Directional' },
  { n: 'spotAngle', t: 'float', label: 'Spot Angle', range: [1, 179], show: c => c.type === 'Spot' },
  { n: 'color', t: 'Color', label: 'Color' }, { n: 'intensity', t: 'float', label: 'Intensity', min: 0 },
  { n: 'shadows', t: 'enum', o: ['None', 'Hard', 'Soft'], labels: ['No Shadows', 'Hard Shadows', 'Soft Shadows'], label: 'Shadow Type' },
];
registerComponent(Light, { name: 'Light', menu: 'Rendering/Light', single: true, icon: 'light' });

/* ------------------------------------------------------------------ Audio */
const Audio = {
  get ctx() { return ctx.engine ? ctx.engine.assets.audio() : null; },
  unlock() { const ac = this.ctx; if (ac && ac.state === 'suspended') ac.resume(); },
  sources: new Set(), listener: null,
};
if (typeof window !== 'undefined') { const u = () => Audio.unlock(); window.addEventListener('pointerdown', u, { capture: true }); window.addEventListener('keydown', u, { capture: true }); }
export class AudioListener extends Behaviour {
  static get volume() { return AudioListener._vol ?? 1; } static set volume(v) { AudioListener._vol = v; if (Audio.master) Audio.master.gain.value = Audio.mute ? 0 : v * (Audio.global ?? 1); }
  static get pause() { return !!AudioListener._pause; } static set pause(v) { AudioListener._pause = v; const ac = Audio.ctx; if (ac) v ? ac.suspend() : ac.resume(); }
  onAttach() { Audio.listener = this; if (this.gameObject.$engine) this.gameObject.$engine.updatables.add(this); }
  onDetach() { if (Audio.listener === this) Audio.listener = null; this.gameObject.$engine.updatables.delete(this); }
  update() { const ac = Audio.ctx; if (!ac || Audio.listener !== this) return; const p = this.transform.position, f = this.transform.forward, u = this.transform.up; const L = ac.listener;
    if (L.positionX) { L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = -p.z; L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = -f.z; L.upX.value = u.x; L.upY.value = u.y; L.upZ.value = -u.z; }
    else { L.setPosition(p.x, p.y, -p.z); L.setOrientation(f.x, f.y, -f.z, u.x, u.y, u.z); } }
}
registerComponent(AudioListener, { name: 'AudioListener', menu: 'Audio/Audio Listener', single: true });
function masterOut(ac) { if (!Audio.master || Audio.master.context !== ac) { Audio.master = ac.createGain(); Audio.master.gain.value = Audio.mute ? 0 : AudioListener.volume * (Audio.global ?? 1); Audio.master.connect(ac.destination); } return Audio.master; }
// editor "Mute Audio" and the project's global volume (Project Settings > Audio)
export function setAudioMix(mute, global = 1) { Audio.mute = !!mute; Audio.global = global; if (Audio.master) Audio.master.gain.value = Audio.mute ? 0 : AudioListener.volume * global; }
export class AudioSource extends Behaviour {
  constructor() { super(); this.clip = null; this._mute = false; this.playOnAwake = true; this.loop = false; this._volume = 1; this._pitch = 1; this.spatialBlend = 0; this.minDistance = 1; this.maxDistance = 500; this.priority = 128; this.node = null; this.gain = null; this.panner = null; this.startedAt = 0; this.offset = 0; this._playing = false; this._paused = false; this.oneShots = new Set(); this.dopplerLevel = 1; this.ignoreListenerPause = false; }
  get volume() { return this._volume; } set volume(v) { this._volume = Mathf.Clamp01(v); if (this.gain) this.gain.gain.value = this._mute ? 0 : this._volume; }
  get pitch() { return this._pitch; } set pitch(v) { this._pitch = v; if (this.node) this.node.playbackRate.value = v; }
  get mute() { return this._mute; } set mute(v) { this._mute = !!v; if (this.gain) this.gain.gain.value = this._mute ? 0 : this._volume; }
  get isPlaying() { return this._playing && !this._paused; }
  get time() { const ac = Audio.ctx; if (!this._playing || !ac || !this.clip) return this.offset; let t = this.offset + (ac.currentTime - this.startedAt) * this._pitch; return this.loop ? t % this.clip.length : Math.min(t, this.clip.length); }
  set time(v) { const was = this.isPlaying; this.offset = v; if (was) { this.stopNode(); this.Play(); } }
  onAttach() { this.gameObject.$engine.updatables.add(this); }
  onDetach() { this.Stop(); for (const s of this.oneShots) try { s.stop(); } catch {} this.gameObject.$engine.updatables.delete(this); }
  onActiveChanged(a) { if (!a) { this.Stop(); return; } const eng = this.gameObject.$engine; if (a && eng.playing && this.playOnAwake && !this.$awoke && this._enabled && !this.gameObject.$template) { this.$awoke = true; this.Play(); } }
  onEnabledChanged() { if (!this._enabled) this.Stop(); else if (this.gameObject.$engine.playing && this.playOnAwake && this.gameObject.activeInHierarchy) this.Play(); }
  chain(ac) {
    const g = ac.createGain(); g.gain.value = this._mute ? 0 : this._volume;
    let out = g;
    if (this.spatialBlend > 0.01) { const p = ac.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = this.minDistance; p.maxDistance = this.maxDistance; p.rolloffFactor = this.spatialBlend; g.connect(p); out = p; this.panner = p; this.updatePanner(); }
    out.connect(masterOut(ac));
    return g;
  }
  updatePanner() { const p = this.panner; if (!p) return; const v = this.transform.position; if (p.positionX) { p.positionX.value = v.x; p.positionY.value = v.y; p.positionZ.value = -v.z; } else p.setPosition(v.x, v.y, -v.z); }
  Play(delay = 0) {
    const ac = Audio.ctx; if (!ac || !this.clip || !this.clip.buffer) return;
    if (!this.gameObject.$engine.playing && !this.$preview) return;
    this.stopNode(); Audio.unlock();
    const src = ac.createBufferSource(); src.buffer = this.clip.buffer; src.loop = this.loop; src.playbackRate.value = this._pitch;
    this.gain = this.chain(ac); src.connect(this.gain);
    const off = this.offset % (this.clip.length || 1);
    src.start(ac.currentTime + delay, off);
    this.startedAt = ac.currentTime + delay; this.node = src; this._playing = true; this._paused = false;
    src.onended = () => { if (this.node === src) { this._playing = false; this.node = null; this.offset = 0; } };
    Audio.sources.add(this);
  }
  PlayDelayed(d) { this.Play(d); }
  PlayScheduled(t) { this.Play(); }
  stopNode() { if (this.node) { try { this.node.onended = null; this.node.stop(); } catch {} this.node.disconnect(); this.node = null; } this.panner = null; }
  Stop() { this.stopNode(); this._playing = false; this._paused = false; this.offset = 0; }
  Pause() { if (!this._playing || this._paused) return; this.offset = this.time; this.stopNode(); this._playing = true; this._paused = true; }
  UnPause() { if (!this._paused) return; this._paused = false; this._playing = false; this.Play(); }
  PlayOneShot(clip, vol = 1) {
    const ac = Audio.ctx; if (!ac || !clip || !clip.buffer) return; Audio.unlock();
    const src = ac.createBufferSource(); src.buffer = clip.buffer; src.playbackRate.value = this._pitch;
    const g = this.chain(ac); g.gain.value = (this._mute ? 0 : this._volume) * vol; src.connect(g); src.start();
    this.oneShots.add(src); src.onended = () => this.oneShots.delete(src);
  }
  update() { if (this.panner) this.updatePanner(); }
  static PlayClipAtPoint(clip, pos, vol = 1) {
    const ac = Audio.ctx; if (!ac || !clip || !clip.buffer) return;
    const src = ac.createBufferSource(); src.buffer = clip.buffer; const g = ac.createGain(); g.gain.value = vol;
    const p = ac.createPanner(); p.refDistance = 1; if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = -pos.z; }
    src.connect(g); g.connect(p); p.connect(masterOut(ac)); src.start();
  }
}
AudioSource.schema = [
  { n: 'clip', t: 'AudioClip', label: 'AudioClip' }, { n: 'mute', t: 'bool', label: 'Mute' }, { n: 'playOnAwake', t: 'bool', label: 'Play On Awake' }, { n: 'loop', t: 'bool', label: 'Loop' },
  { n: 'volume', t: 'float', range: [0, 1], label: 'Volume' }, { n: 'pitch', t: 'float', range: [-3, 3], label: 'Pitch' }, { n: 'spatialBlend', t: 'float', range: [0, 1], label: 'Spatial Blend' },
  { n: 'minDistance', t: 'float', label: 'Min Distance', show: c => c.spatialBlend > 0 }, { n: 'maxDistance', t: 'float', label: 'Max Distance', show: c => c.spatialBlend > 0 },
];
registerComponent(AudioSource, { name: 'AudioSource', menu: 'Audio/Audio Source', icon: 'audio' });
export function stopAllAudio() { for (const s of Audio.sources) { try { s.Stop(); } catch {} } Audio.sources.clear(); }

/* ------------------------------------------------------------------ SpriteRenderer */
export const SpriteDrawMode = { Simple: 0, Sliced: 1, Tiled: 2 };
export class SpriteRenderer extends Renderer {
  constructor() { super(); this._sprite = null; this._color = Color.white; this._flipX = false; this._flipY = false; this._order = 0; this.mesh = null; this.mat = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.01, side: THREE.DoubleSide, depthWrite: false }); this.sortingLayerName = 'Default'; this._size = new Vector2(1, 1); }
  get sprite() { return this._sprite; } set sprite(s) { this._sprite = s && s.sprite ? s.sprite : s; this.rebuild(); }
  get color() { return this._color.clone(); } set color(c) { this._color = Color.$conv(c); this.applyColor(); }
  get flipX() { return this._flipX; } set flipX(v) { this._flipX = !!v; this.applyFlip(); }
  get flipY() { return this._flipY; } set flipY(v) { this._flipY = !!v; this.applyFlip(); }
  get sortingOrder() { return this._order; } set sortingOrder(v) { this._order = v | 0; if (this.mesh) this.mesh.renderOrder = 1000 + this._order; }
  get size() { return this._size.clone(); } set size(v) { this._size = v.clone(); }
  get material() { return defaultSpriteMaterial(); } set material(m) {}
  get bounds() { return new Bounds(this.transform.position, new Vector3(this._w || 1, this._h || 1, 0.1)); }
  onAttach() { this.rebuild(); } onDetach() { if (this.mesh) this.mesh.removeFromParent(); this.mesh = null; }
  rebuild() {
    if (!this.gameObject) return;
    if (this.mesh) this.mesh.removeFromParent();
    const s = this._sprite; const tex = s && s.texture ? s.texture.tex : null;
    const ppu = s ? s.pixelsPerUnit : 100;
    const w = tex && tex.image ? tex.image.width / ppu : 1, h = tex && tex.image ? tex.image.height / ppu : 1; this._w = w; this._h = h;
    const g = new THREE.PlaneGeometry(w, h); const pv = s ? s.pivot : new Vector2(0.5, 0.5); g.translate((0.5 - pv.x) * w, (0.5 - pv.y) * h, 0);
    this.mat.map = tex; this.mat.needsUpdate = true;
    const m = this.mesh = new THREE.Mesh(g, this.mat); m.userData.go = this.gameObject; m.renderOrder = 1000 + this._order;
    m.visible = !!tex || !this.gameObject.$engine.playing;
    if (!tex) { this.mat.opacity = 0.25; }
    this.gameObject.obj3d.add(m); this.applyColor(); this.applyFlip(); this.applyVisible();
  }
  applyColor() { this.mat.color = c3(this._color); this.mat.opacity = this._sprite ? this._color.a : 0.3; }
  applyFlip() { if (this.mesh) this.mesh.scale.set(this._flipX ? -1 : 1, this._flipY ? -1 : 1, 1); }
  applyVisible() { if (this.mesh) this.mesh.visible = this._enabled; }
}
SpriteRenderer.schema = [{ n: 'sprite', t: 'Sprite', label: 'Sprite' }, { n: 'color', t: 'Color', label: 'Color' }, { n: 'flipX', t: 'bool', label: 'Flip X' }, { n: 'flipY', t: 'bool', label: 'Flip Y' }, { n: 'sortingOrder', t: 'int', label: 'Order in Layer' }];
registerComponent(SpriteRenderer, { name: 'SpriteRenderer', menu: 'Rendering/Sprite Renderer', single: true });

/* ------------------------------------------------------------------ LineRenderer */
export class LineRenderer extends Renderer {
  constructor() { super(); this._positions = [new Vector3(0, 0, 0), new Vector3(0, 0, 1)]; this.startWidth = 0.1; this.endWidth = 0.1; this._sc = Color.white; this._ec = Color.white; this.useWorldSpace = true; this.loop = false; this.mesh = null; this.mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true }); this.material = null; }
  get positionCount() { return this._positions.length; } set positionCount(n) { while (this._positions.length < n) this._positions.push(new Vector3()); this._positions.length = n; this.dirty = true; }
  get startColor() { return this._sc.clone(); } set startColor(c) { this._sc = Color.$conv(c); this.dirty = true; } get endColor() { return this._ec.clone(); } set endColor(c) { this._ec = Color.$conv(c); this.dirty = true; }
  get widthMultiplier() { return this.startWidth; } set widthMultiplier(v) { this.startWidth = this.endWidth = v; }
  get positions() { return this._positions.map(p => p.clone()); } set positions(a) { this._positions = (a || []).map(Vector3.$conv); this.dirty = true; }
  SetPosition(i, p) { this._positions[i] = Vector3.$conv(p); this.dirty = true; } GetPosition(i) { return this._positions[i].clone(); }
  SetPositions(a) { this._positions = a.map(Vector3.$conv); this.dirty = true; } GetPositions(arr) { this._positions.forEach((p, i) => arr[i] = p.clone()); return this._positions.length; }
  SetWidth(a, b) { this.startWidth = a; this.endWidth = b; } SetColors(a, b) { this.startColor = a; this.endColor = b; } SetVertexCount(n) { this.positionCount = n; }
  onAttach() { const g = new THREE.BufferGeometry(); this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.userData.go = this.gameObject; this.gameObject.$engine.scene3d.add(this.mesh); this.gameObject.$engine.updatables.add(this); }
  onDetach() { if (this.mesh) this.mesh.removeFromParent(); this.gameObject.$engine.updatables.delete(this); }
  onActiveChanged(a) { if (this.mesh) this.mesh.visible = a && this._enabled; }
  applyVisible() { if (this.mesh) this.mesh.visible = this._enabled && this.gameObject.activeInHierarchy; }
  editorUpdate() { this.update(); }
  update() {
    const eng = this.gameObject.$engine; const cam = eng.lastCamera; if (!this.mesh) return;
    let pts = this._positions.map(p => this.useWorldSpace ? p : this.transform.TransformPoint(p)); if (this.loop && pts.length > 2) pts = [...pts, pts[0]];
    const n = pts.length; if (n < 2) { this.mesh.visible = false; return; }
    const camPos = cam ? fromThreePos(cam.getWorldPosition(new THREE.Vector3())) : new Vector3(0, 10, -10);
    const pos = new Float32Array(n * 2 * 3), col = new Float32Array(n * 2 * 3), idx = [];
    for (let i = 0; i < n; i++) {
      const p = pts[i]; const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      const dir = Vector3.op_Subtraction(b, a).normalized; const toCam = Vector3.op_Subtraction(camPos, p).normalized;
      let side = Vector3.Cross(dir, toCam).normalized; const t = i / (n - 1); const w = (this.startWidth + (this.endWidth - this.startWidth) * t) / 2;
      side = Vector3.op_Multiply(side, w);
      const l = Vector3.op_Addition(p, side), r = Vector3.op_Subtraction(p, side);
      pos.set([l.x, l.y, -l.z, r.x, r.y, -r.z], i * 6);
      const c = Color.Lerp(this._sc, this._ec, t); const cc = c3(c); col.set([cc.r, cc.g, cc.b, cc.r, cc.g, cc.b], i * 6);
      if (i < n - 1) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const g = this.mesh.geometry; g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx); g.computeBoundingSphere();
    this.mat.opacity = this._sc.a; this.mesh.visible = this._enabled && this.gameObject.activeInHierarchy;
  }
}
LineRenderer.schema = [{ n: 'positions', t: 'Vector3[]', label: 'Positions' }, { n: 'startWidth', t: 'float', label: 'Start Width' }, { n: 'endWidth', t: 'float', label: 'End Width' }, { n: 'startColor', t: 'Color', label: 'Start Color' }, { n: 'endColor', t: 'Color', label: 'End Color' }, { n: 'useWorldSpace', t: 'bool', label: 'Use World Space' }, { n: 'loop', t: 'bool', label: 'Loop' }];
registerComponent(LineRenderer, { name: 'LineRenderer', menu: 'Effects/Line Renderer', single: true });
export class TrailRenderer extends LineRenderer {
  constructor() { super(); this.time = 1; this.useWorldSpace = true; this._positions = []; this.minVertexDistance = 0.1; this.trail = []; this.emitting = true; }
  update(dt) { const now = Time.time; const p = this.transform.position; const last = this.trail[this.trail.length - 1]; if (this.emitting && (!last || Vector3.Distance(last.p, p) > this.minVertexDistance)) this.trail.push({ p, t: now }); this.trail = this.trail.filter(x => now - x.t < this.time); this._positions = [...this.trail.map(x => x.p), p]; super.update(dt); }
  editorUpdate() {}
  Clear() { this.trail = []; }
}
TrailRenderer.schema = [{ n: 'time', t: 'float', label: 'Time' }, { n: 'startWidth', t: 'float', label: 'Start Width' }, { n: 'endWidth', t: 'float', label: 'End Width' }, { n: 'startColor', t: 'Color', label: 'Start Color' }, { n: 'endColor', t: 'Color', label: 'End Color' }, { n: 'minVertexDistance', t: 'float', label: 'Min Vertex Distance' }];
registerComponent(TrailRenderer, { name: 'TrailRenderer', menu: 'Effects/Trail Renderer', single: true });

/* ------------------------------------------------------------------ ParticleSystem */
const PS_VERT = `attribute float size; attribute vec4 pcolor; varying vec4 vColor; uniform float scale; void main(){ vColor = pcolor; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * scale / max(-mv.z, 0.001); gl_Position = projectionMatrix * mv; }`;
const PS_FRAG = `uniform sampler2D map; uniform float useMap; varying vec4 vColor; void main(){ vec2 uv = vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y); vec4 t = useMap > 0.5 ? texture2D(map, uv) : vec4(1.0, 1.0, 1.0, smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5))); gl_FragColor = t * vColor; if (gl_FragColor.a < 0.01) discard; }`;
export class ParticleSystem extends Component {
  constructor() {
    super();
    this.duration = 5; this.looping = true; this.startDelay = 0; this.startLifetime = 5; this.startSpeed = 5; this.startSize = 1; this._startColor = Color.white; this.gravityModifier = 0;
    this.simulationSpace = 'Local'; this.playOnAwake = true; this.maxParticles = 1000; this.rateOverTime = 10; this.burstCount = 0; this.shape = 'Cone'; this.shapeAngle = 25; this.shapeRadius = 1;
    this.colorOverLifetime = false; this._endColor = new Color(1, 1, 1, 0); this.sizeOverLifetime = 1; this.texture = null; this.blending = 'Alpha'; this.startRotationRandom = false;
    this.parts = []; this.time = 0; this._playing = false; this._paused = false; this.emitAcc = 0; this.burstDone = false; this.points = null;
    const self = this;
    this.main = new Proxy({}, { get: (t, k) => k === 'startColor' ? self.startColor : k === 'loop' ? self.looping : k === 'duration' ? self.duration : k === 'startLifetime' ? self.startLifetime : k === 'startSpeed' ? self.startSpeed : k === 'startSize' ? self.startSize : k === 'gravityModifier' ? self.gravityModifier : k === 'maxParticles' ? self.maxParticles : k === 'simulationSpeed' ? 1 : k === 'playOnAwake' ? self.playOnAwake : undefined,
      set: (t, k, v) => { const map = { loop: 'looping' }; const key = map[k] || k; if (key === 'startColor') self.startColor = v && v.color ? v.color : v; else self[key] = typeof v === 'object' && v && 'constant' in v ? v.constant : v; return true; } });
    this.emission = new Proxy({}, { get: (t, k) => k === 'rateOverTime' ? self.rateOverTime : k === 'enabled' ? self.emitEnabled !== false : undefined, set: (t, k, v) => { if (k === 'rateOverTime') self.rateOverTime = typeof v === 'object' && v ? v.constant : v; if (k === 'enabled') self.emitEnabled = v; return true; } });
  }
  get startColor() { return this._startColor.clone(); } set startColor(c) { this._startColor = c && c.color ? Color.$conv(c.color) : Color.$conv(c); }
  get endColor() { return this._endColor.clone(); } set endColor(c) { this._endColor = Color.$conv(c); }
  get isPlaying() { return this._playing && !this._paused; } get isStopped() { return !this._playing && !this.parts.length; } get isPaused() { return this._paused; } get isEmitting() { return this._playing; }
  get particleCount() { return this.parts.length; }
  onAttach() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([], 3)); // never without positions (raycasts read them)
    const mat = new THREE.ShaderMaterial({ uniforms: { map: { value: null }, useMap: { value: 0 }, scale: { value: 300 } }, vertexShader: PS_VERT, fragmentShader: PS_FRAG, transparent: true, depthWrite: false });
    this.points = new THREE.Points(g, mat); this.points.frustumCulled = false; this.points.userData.go = this.gameObject;
    this.reparentPoints(); this.gameObject.$engine.updatables.add(this);
  }
  onDetach() { if (this.points) this.points.removeFromParent(); this.gameObject.$engine.updatables.delete(this); }
  reparentPoints() { if (!this.points) return; this.points.removeFromParent(); if (this.simulationSpace === 'World') this.gameObject.$engine.scene3d.add(this.points); else this.gameObject.obj3d.add(this.points); }
  onActiveChanged(a) { if (this.points) this.points.visible = a; const eng = this.gameObject.$engine; if (a && eng.playing && this.playOnAwake && !this.gameObject.$template) this.Play(); if (!a) { this.parts = []; } }
  onLoaded() { this.reparentPoints(); }
  Play() { if (!this._playing) { this.time = 0; this.burstDone = false; } this._playing = true; this._paused = false; }
  Stop(withChildren, behavior) { this._playing = false; if (behavior === 1) this.parts = []; }
  Pause() { this._paused = true; } Clear() { this.parts = []; }
  Simulate(t) { this.step(t); }
  Emit(n) { for (let i = 0; i < n; i++) this.spawn(); }
  spawn() {
    if (this.parts.length >= this.maxParticles) return;
    let p = new Vector3(), d = new Vector3(0, 0, 1);
    const R = this.shapeRadius;
    if (this.shape === 'Sphere') { d = Random.onUnitSphere; p = Vector3.op_Multiply(d, R * Random.value); }
    else if (this.shape === 'Box') { p = new Vector3((Random.value - 0.5) * R * 2, (Random.value - 0.5) * R * 2, (Random.value - 0.5) * R * 2); d = new Vector3(0, 0, 1); }
    else if (this.shape === 'Circle') { const a = Random.value * Math.PI * 2; p = new Vector3(Math.cos(a) * R * Random.value, Math.sin(a) * R * Random.value, 0); d = p.normalized; }
    else { const a = Random.value * Math.PI * 2, r = Math.sqrt(Random.value) * R; p = new Vector3(Math.cos(a) * r, Math.sin(a) * r, 0); const sp = Math.tan(this.shapeAngle * Math.PI / 180); d = new Vector3(p.x / Math.max(R, 1e-4) * sp, p.y / Math.max(R, 1e-4) * sp, 1).normalized; }
    let vel = Vector3.op_Multiply(d, this.startSpeed);
    if (this.simulationSpace === 'World') { p = this.transform.TransformPoint(p); vel = this.transform.TransformDirection(vel); }
    this.parts.push({ p, v: vel, age: 0, life: this.startLifetime * (0.85 + Random.value * 0.3), size: this.startSize });
  }
  step(dt) {
    if (this._paused) return;
    if (this._playing) {
      this.time += dt;
      if (this.time >= this.startDelay) {
        if (!this.burstDone && this.burstCount > 0) { this.Emit(this.burstCount); this.burstDone = true; }
        if (this.emitEnabled !== false) { this.emitAcc += this.rateOverTime * dt; while (this.emitAcc >= 1) { this.spawn(); this.emitAcc -= 1; } }
      }
      if (this.time >= this.duration + this.startDelay) { if (this.looping) { this.time = this.startDelay; this.burstDone = false; } else this._playing = false; }
    }
    const g = 9.81 * this.gravityModifier;
    let gl = new Vector3(0, -g, 0); if (this.simulationSpace !== 'World' && g) gl = this.transform.InverseTransformDirection(gl);
    for (const p of this.parts) { p.age += dt; p.v.x += gl.x * dt; p.v.y += gl.y * dt; p.v.z += gl.z * dt; p.p.x += p.v.x * dt; p.p.y += p.v.y * dt; p.p.z += p.v.z * dt; }
    this.parts = this.parts.filter(p => p.age < p.life);
    this.updateGeometry();
  }
  updateGeometry() {
    const n = this.parts.length, pos = new Float32Array(n * 3), col = new Float32Array(n * 4), size = new Float32Array(n);
    const sc = this._startColor, ec = this._endColor;
    this.parts.forEach((p, i) => {
      pos[i * 3] = p.p.x; pos[i * 3 + 1] = p.p.y; pos[i * 3 + 2] = -p.p.z;
      const t = p.age / p.life; const c = this.colorOverLifetime ? Color.Lerp(sc, ec, t) : sc; const cc = c3(c);
      col[i * 4] = cc.r; col[i * 4 + 1] = cc.g; col[i * 4 + 2] = cc.b; col[i * 4 + 3] = c.a;
      size[i] = p.size * (1 + (this.sizeOverLifetime - 1) * t);
    });
    const g = this.points.geometry;
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('pcolor', new THREE.BufferAttribute(col, 4)); g.setAttribute('size', new THREE.BufferAttribute(size, 1));
    const m = this.points.material; const tex = this.texture && this.texture.tex;
    m.uniforms.map.value = tex || null; m.uniforms.useMap.value = tex ? 1 : 0;
    m.uniforms.scale.value = (this.gameObject.$engine.cssH || 600) * 0.9;
    m.blending = this.blending === 'Additive' ? THREE.AdditiveBlending : THREE.NormalBlending;
  }
  update(dt) { this.step(dt); }
  editorUpdate(dt) { if (!this.$editorSim || !this.gameObject.activeInHierarchy) { if (this.parts && this.parts.length) { this.parts = []; this.updateGeometry(); } this._playing = false; return; } if (!this._playing && this.playOnAwake) this.Play(); this.step(Math.min(dt, 0.05)); }
  $endLoad() { this.reparentPoints(); }
}
ParticleSystem.schema = [
  { n: 'duration', t: 'float', label: 'Duration' }, { n: 'looping', t: 'bool', label: 'Looping' }, { n: 'startDelay', t: 'float', label: 'Start Delay' },
  { n: 'startLifetime', t: 'float', label: 'Start Lifetime' }, { n: 'startSpeed', t: 'float', label: 'Start Speed' }, { n: 'startSize', t: 'float', label: 'Start Size' },
  { n: 'startColor', t: 'Color', label: 'Start Color' }, { n: 'gravityModifier', t: 'float', label: 'Gravity Modifier' },
  { n: 'simulationSpace', t: 'enum', o: ['Local', 'World'], label: 'Simulation Space' }, { n: 'playOnAwake', t: 'bool', label: 'Play On Awake' }, { n: 'maxParticles', t: 'int', label: 'Max Particles' },
  { n: 'rateOverTime', t: 'float', label: 'Emission  Rate over Time', header: 'Emission' }, { n: 'burstCount', t: 'int', label: 'Emission  Burst Count' },
  { n: 'shape', t: 'enum', o: ['Cone', 'Sphere', 'Box', 'Circle'], label: 'Shape', header: 'Shape' }, { n: 'shapeAngle', t: 'float', label: 'Shape  Angle', show: c => c.shape === 'Cone' }, { n: 'shapeRadius', t: 'float', label: 'Shape  Radius' },
  { n: 'colorOverLifetime', t: 'bool', label: 'Color over Lifetime', header: 'Over Lifetime' }, { n: 'endColor', t: 'Color', label: 'End Color', show: c => c.colorOverLifetime },
  { n: 'sizeOverLifetime', t: 'float', label: 'Size over Lifetime (end x)' },
  { n: 'texture', t: 'Texture2D', label: 'Renderer  Texture', header: 'Renderer' }, { n: 'blending', t: 'enum', o: ['Alpha', 'Additive'], label: 'Renderer  Blending' },
];
registerComponent(ParticleSystem, { name: 'ParticleSystem', menu: 'Effects/Particle System', single: true, icon: 'particles' });
export class ParticleSystemRenderer {}
export const ParticleSystemStopBehavior = { StopEmittingAndClear: 1, StopEmitting: 0 };
export const ParticleSystemSimulationSpace = { Local: 'Local', World: 'World' };
export class MinMaxCurve { constructor(a) { this.constant = a; } static op_Implicit(v) { return new MinMaxCurve(v); } }
export class MinMaxGradient { constructor(c) { this.color = c; } }

/* ------------------------------------------------------------------ Animation (Animator & legacy Animation) */
function findClip(model, name) { if (!model) return null; return model.clips.find(c => c.name === name) || model.clips.find(c => c.name.endsWith('|' + name)) || model.clips.find(c => c.name.toLowerCase() === String(name).toLowerCase()) || null; }
class AnimBase extends Behaviour {
  constructor() { super(); this.mixer = null; this.actions = new Map(); this.current = null; this.speed = 1; }
  renderer() { return this.gameObject.GetComponent(MeshRenderer) || this.gameObject.GetComponentInChildren(MeshRenderer, true); }
  model() { const r = this.renderer(); const mf = r && r.gameObject.GetComponent(MeshFilter); return mf && mf.sharedMesh && mf.sharedMesh.model; }
  setup() {
    const r = this.renderer(); this.mixer = null; this.actions.clear(); this.current = null; if (this.mplays) { this.mplays = []; this.mcur = null; }
    if (!r || !r.modelRoot) return;
    this.mixer = new THREE.AnimationMixer(r.modelRoot);
  }
  action(name) {
    if (!this.mixer) this.setup(); if (!this.mixer) return null;
    if (this.actions.has(name)) return this.actions.get(name);
    const clip = findClip(this.model(), name); if (!clip) return null;
    const a = this.mixer.clipAction(clip); this.actions.set(name, a); return a;
  }
  playAction(name, fade = 0, loop = true, normTime = 0) {
    const a = this.action(name); if (!a) return false;
    a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); a.clampWhenFinished = !loop; a.enabled = true;
    if (this.current && this.current !== a && fade > 0) { a.reset(); a.time = normTime * a.getClip().duration; a.play(); this.current.crossFadeTo(a, fade, false); }
    else { if (this.current && this.current !== a) this.current.stop(); a.reset(); a.time = normTime * a.getClip().duration; a.play(); }
    this.current = a; this.currentName = name; return true;
  }
  onRendererRebuilt() { this.setup(); this.onSetup && this.onSetup(); }
  onAttach() { this.gameObject.$engine.updatables.add(this); }
  onDetach() { this.gameObject.$engine.updatables.delete(this); if (this.mixer) this.mixer.stopAllAction(); }
  onLoaded() { this.setup(); this.onSetup && this.onSetup(); }
  tick(dt) {
    if (this.mixer && this._enabled && this.gameObject.activeInHierarchy) {
      this.mixer.update(dt * this.speed);
      const r = this.renderer(); if (r && r.modelRoot) r.modelRoot.updateWorldMatrix(true, true); // posed bones for LateUpdate (weapons in hands)
    }
  }
}
export class AnimatorStateInfo {
  constructor(name, a, play) { this.name = name; this.a = a; this.play = play || null; }
  IsName(n) { return this.name === n || (this.name && this.name.endsWith('.' + n)); }
  get normalizedTime() { if (this.play) return this.play.normalizedTime; if (!this.a) return 0; const d = this.a.getClip().duration || 1; return this.a.time / d + (this.a.loop === THREE.LoopRepeat ? Math.floor((this.a._loopCount || 0)) : 0); }
  get length() { if (this.play) return this.play.clip.length; return this.a ? this.a.getClip().duration : 0; } get loop() { if (this.play) return this.play.loop; return this.a ? this.a.loop === THREE.LoopRepeat : false; }
  get shortNameHash() { return this.name; } get fullPathHash() { return this.name; } get speed() { return 1; }
}
/* Blend tree weights (Unity's 1D, 2D Simple Directional, 2D Freeform Directional, 2D Freeform Cartesian) */
export function blendWeights1D(thresholds, x) {
  const n = thresholds.length, w = new Array(n).fill(0); if (!n) return w;
  const order = thresholds.map((t, i) => i).sort((a, b) => thresholds[a] - thresholds[b]);
  if (x <= thresholds[order[0]]) { w[order[0]] = 1; return w; }
  if (x >= thresholds[order[n - 1]]) { w[order[n - 1]] = 1; return w; }
  for (let k = 0; k < n - 1; k++) {
    const i = order[k], j = order[k + 1], a = thresholds[i], b = thresholds[j];
    if (x >= a && x <= b) { const t = b > a ? (x - a) / (b - a) : 0; w[i] = 1 - t; w[j] += t; return w; }
  }
  return w;
}
// Gradient band interpolation (Johansen 2009), the method Unity uses for freeform 2D blend trees.
export function blendWeights2D(points, px, py, directional) {
  const n = points.length, w = new Array(n).fill(0); if (!n) return w;
  if (n === 1) { w[0] = 1; return w; }
  const len = (x, y) => Math.hypot(x, y);
  const ang = (ax, ay, bx, by) => Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const [ix, iy] = points[i]; let wi = Infinity;
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const [jx, jy] = points[j]; let h;
      if (!directional) {
        const ex = jx - ix, ey = jy - iy, ee = ex * ex + ey * ey; if (ee < 1e-9) continue;
        h = 1 - ((px - ix) * ex + (py - iy) * ey) / ee;
      } else {
        const li = len(ix, iy), lj = len(jx, jy), lp = len(px, py), mid = (li + lj) / 2 || 1;
        // angular term: the center point (0,0) takes the direction of the other point
        const dirI = li > 1e-6 ? [ix, iy] : (lj > 1e-6 ? [jx, jy] : [1, 0]);
        const dirJ = lj > 1e-6 ? [jx, jy] : dirI;
        const dirP = lp > 1e-6 ? [px, py] : dirI;
        const k = 2;
        const ijx = (lj - li) / mid, ijy = ang(dirI[0], dirI[1], dirJ[0], dirJ[1]) * k;
        const ipx = (lp - li) / mid, ipy = ang(dirI[0], dirI[1], dirP[0], dirP[1]) * k;
        const ee = ijx * ijx + ijy * ijy; if (ee < 1e-9) continue;
        h = 1 - (ipx * ijx + ipy * ijy) / ee;
      }
      wi = Math.min(wi, h);
    }
    w[i] = Math.max(0, wi === Infinity ? 0 : wi); sum += w[i];
  }
  if (sum > 1e-9) for (let i = 0; i < n; i++) w[i] /= sum;
  else { let best = 0, bd = Infinity; for (let i = 0; i < n; i++) { const d = Math.hypot(points[i][0] - px, points[i][1] - py); if (d < bd) { bd = d; best = i; } } w[best] = 1; }
  return w;
}
// One playing Animator state that uses model (glTF/FBX) clips: a single clip or a blend tree.
class ModelStatePlay {
  constructor(anim, def, name) {
    this.anim = anim; this.def = def; this.name = name; this.weight = 0; this.target = 1; this.fadeSpeed = 0; this.norm = 0;
    this.loop = def ? def.loop !== false : true; this.speed = def && def.speed != null ? +def.speed : 1;
    const bt = def && def.blendTree;
    const items = bt ? (bt.motions || []) : [{ clip: def ? def.clip : name, model: def && def.model }];
    this.tree = bt || null;
    this.children = items.map(m => ({ m, clip: anim.resolveClip(m.clip, m.model) })).filter(c => c.clip);
    for (const c of this.children) c.action = anim.mixer.clipAction(c.clip);
  }
  get valid() { return this.children.length > 0; }
  childWeights() {
    const t = this.tree, n = this.children.length; if (!t || n === 1) return n ? [1] : [];
    const P = (k) => +(this.anim.params.get(k) || 0);
    if (t.type === '1D' || !t.type) return blendWeights1D(this.children.map(c => +(c.m.threshold || 0)), P(t.param));
    return blendWeights2D(this.children.map(c => [+((c.m.pos || [0, 0])[0]), +((c.m.pos || [0, 0])[1])]), P(t.param), P(t.paramY), t.type !== 'FreeformCartesian2D');
  }
  start(fade) {
    this.weight = fade > 0 ? 0 : 1; this.fadeSpeed = fade > 0 ? 1 / fade : 0; this.target = 1; this.norm = 0;
    for (const c of this.children) {
      const a = c.action; a.enabled = true; a.setLoop(this.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); a.clampWhenFinished = !this.loop;
      if (!this.anim.actionInUse(a)) { a.reset(); a.time = 0; }
      if (!a.isRunning()) a.play();
    }
  }
  fadeOut(d) { this.target = 0; this.fadeSpeed = d > 0 ? 1 / d : Infinity; }
  step(dt, sp) {
    if (this.weight !== this.target) { const s = this.fadeSpeed === Infinity ? 1 : this.fadeSpeed * dt; this.weight = this.target > this.weight ? Math.min(this.target, this.weight + s) : Math.max(this.target, this.weight - s); }
    const ws = this.childWeights(); this.ws = ws;
    let D = 0; this.children.forEach((c, i) => { D += (ws[i] || 0) * (c.clip.duration || 1); }); if (D <= 1e-4) D = this.children[0] ? (this.children[0].clip.duration || 1) : 1;
    this.length = D;
    const rate = this.speed * sp;
    this.children.forEach((c) => { c.action.timeScale = rate * ((c.clip.duration || 1) / D); });
    this.norm += dt * rate / D; if (!this.loop) this.norm = Math.min(this.norm, 1);
  }
}

export class Animator extends AnimBase {
  constructor() { super(); this.controller = null; this.applyRootMotion = false; this.params = new Map(); this.triggers = new Set(); this.state = null; this.defaultClip = ''; this.stateTime = 0; this.updateMode = 0; this.cullingMode = 0; this.mplays = []; this.mcur = null; this.layerWeights = [1]; }
  get runtimeAnimatorController() { return this.controller; } set runtimeAnimatorController(c) { this.controller = c; this.onSetup(); }
  get ctrl() { return this.controller && this.controller.$controller; }
  onSetup() {
    const c = this.ctrl; this.params = new Map(); this.mplays = []; this.mcur = null;
    if (c) for (const p of c.parameters || []) this.params.set(p.name, p.type === 'Bool' ? !!p.default : p.type === 'Trigger' ? false : Number(p.default || 0));
    if (!this.gameObject.$engine.playing && !this.$preview) return;
    if (c && c.defaultState) this.enterState(c.defaultState, 0);
    else if (this.defaultClip) this.enterState(this.defaultClip, 0);
  }
  // clip by name from this model, a given model asset ({asset: guid}), or any loaded model with that clip
  resolveClip(name, modelRef) {
    if (!name) return null;
    const db = this.gameObject.$engine.assets;
    if (modelRef && modelRef.asset && db) { const m = db.getLoaded(modelRef.asset); const c = m && m.clips ? findClip(m, name) : null; if (c) return c; }
    const own = findClip(this.model(), name); if (own) return own;
    if (db) for (const e of db.ofType('Model')) { if (e.obj && e.obj.clips) { const c = findClip(e.obj, name); if (c) return c; } }
    return null;
  }
  actionInUse(a) { return this.mplays.some(p => p.weight > 0 && p.children.some(c => c.action === a)); }
  stateDef(name) { const c = this.ctrl; return c ? (c.states || []).find(s => s.name === name) : null; }
  motionOf(s) { const g = s && s.motion && s.motion.asset; const clip = g ? this.gameObject.$engine.assets.getLoaded(g) : null; return clip && clip.isClipAsset ? clip : null; }
  enterState(name, fade) {
    const s = this.stateDef(name);
    this.state = name; this.stateTime = 0;
    const clip = s ? this.motionOf(s) : null;
    if (clip) { // an .anim clip made in the Animation window
      this.fadeModelStates(0);
      this.prevPlay = this.play && fade > 0 ? { p: this.play, t: 0, d: fade } : null;
      this.play = new ClipPlayback(clip, s.speed ?? 1, s.loop === false ? false : clip.loop);
      this.applyClips(0);
      return;
    }
    this.play = null; this.prevPlay = null;
    if (!this.mixer) this.setup(); if (!this.mixer) return;
    const mp = new ModelStatePlay(this, s, name);
    if (!mp.valid) { this.fadeModelStates(fade); this.mcur = null; return; }
    this.fadeModelStates(fade);
    mp.start(fade); this.mplays.push(mp); this.mcur = mp;
    this.stepModelStates(0);
  }
  fadeModelStates(fade) { for (const p of this.mplays) p.fadeOut(fade); }
  stepModelStates(dt) {
    if (!this.mplays.length) return;
    const sp = this.speed ?? 1;
    for (const p of this.mplays) p.step(dt, sp);
    this.mplays = this.mplays.filter(p => p === this.mcur || p.weight > 0 || p.target > 0);
    // several states can share one clip: an action's weight is the sum of what each state asks for
    const acc = new Map();
    for (const p of this.mplays) p.children.forEach((c, i) => { acc.set(c.action, (acc.get(c.action) || 0) + p.weight * (p.ws ? (p.ws[i] || 0) : 1)); });
    for (const [a, w] of acc) { a.enabled = true; a.setEffectiveWeight(w); }
    if (this.mixer) for (const a of this.mixer._actions) if (!acc.has(a) && a.isRunning()) a.stop();
  }
  applyClips(dt) {
    const p = this.play; if (!p) return; const sp = this.speed ?? 1; const go = this.gameObject;
    p.advance(dt * sp, go);
    let values = p.sample();
    const pv = this.prevPlay;
    if (pv) { pv.t += dt; pv.p.advance(dt * sp, null); const w = Math.min(1, pv.t / Math.max(1e-4, pv.d)); values = blendValues(pv.p.sample(), values, w); if (w >= 1) this.prevPlay = null; }
    applyValues(go, values);
  }
  cond(c) {
    const v = this.params.get(c.param);
    switch (c.mode) { case 'If': return !!v; case 'IfNot': return !v; case 'Greater': return v > c.threshold; case 'Less': return v < c.threshold; case 'Equals': return v == c.threshold; case 'NotEqual': return v != c.threshold; }
    return false;
  }
  evaluate() {
    const c = this.ctrl; if (!c || !this.state) return;
    const info = this.GetCurrentAnimatorStateInfo(0);
    for (const t of c.transitions || []) {
      if (t.from !== this.state && t.from !== 'Any') continue;
      if (t.from === 'Any' && t.to === this.state && !t.canTransitionToSelf) continue;
      if (t.hasExitTime && info.normalizedTime < (t.exitTime ?? 0.9)) continue;
      const conds = t.conditions || [];
      if (!conds.length && !t.hasExitTime) continue;
      if (!conds.every(x => this.cond(x))) continue;
      for (const x of conds) { const def = (c.parameters || []).find(p => p.name === x.param); if (def && def.type === 'Trigger') this.params.set(x.param, false); }
      this.enterState(t.to, t.duration ?? 0.25);
      return;
    }
  }
  update(dt) {
    this.stateTime += dt; this.evaluate();
    if (this.play) this.applyClips(dt);
    this.stepModelStates(dt);
    this.tick(dt);
    // triggers that no transition used this frame stay set, like Unity (until consumed or ResetTrigger)
  }
  editorUpdate(dt) { if (this.$preview) { this.stepModelStates(dt); this.tick(dt); } }
  Play(name, layer, t = 0) { if (typeof name === 'number') return; this.enterState(name, 0); if (t && this.mcur) { for (const c of this.mcur.children) c.action.time = t * (c.clip.duration || 0); this.mcur.norm = t; } }
  PlayInFixedTime(name) { this.Play(name); }
  CrossFade(name, dur = 0.25) { this.enterState(name, dur); } CrossFadeInFixedTime(name, dur = 0.25) { this.enterState(name, dur); }
  SetBool(n, v) { this.params.set(n, !!v); } GetBool(n) { return !!this.params.get(n); }
  SetFloat(n, v, damp, dt) { v = +v; if (damp != null && dt != null) { const cur = +(this.params.get(n) || 0); const k = damp > 0 ? Math.min(1, dt / damp) : 1; v = cur + (v - cur) * k; } this.params.set(n, v); } GetFloat(n) { return +(this.params.get(n) || 0); }
  SetInteger(n, v) { this.params.set(n, v | 0); } GetInteger(n) { return (this.params.get(n) || 0) | 0; }
  SetTrigger(n) { this.params.set(n, true); } ResetTrigger(n) { this.params.set(n, false); }
  HasParameter(n) { return this.params.has(n); }
  get parameterCount() { return this.params.size; }
  GetCurrentAnimatorStateInfo() {
    if (this.play) return new AnimatorStateInfo(this.state, null, this.play);
    const m = this.mcur; if (m) return new AnimatorStateInfo(this.state, null, { normalizedTime: m.norm, clip: { length: m.length || 0 }, loop: m.loop });
    return new AnimatorStateInfo(this.state, this.current, null);
  }
  GetNextAnimatorStateInfo() { return new AnimatorStateInfo(null, null); }
  IsInTransition() { return !!this.prevPlay || this.mplays.some(p => p !== this.mcur && p.weight > 0); }
  GetLayerWeight(i) { return this.layerWeights[i] ?? 0; } SetLayerWeight(i, w) { this.layerWeights[i] = w; } get layerCount() { return 1; } GetLayerName(i) { return i === 0 ? 'Base Layer' : ''; } GetLayerIndex(n) { return n === 'Base Layer' ? 0 : -1; }
  Rebind() { this.setup(); this.onSetup(); }
  Update(dt) { this.update(dt); }
  get isInitialized() { return !!this.mixer; } get hasBoundPlayables() { return !!this.mixer; }
  // humanoid bone of the model (found by name: Mixamo, Blender, Quaternius and 3ds Max naming)
  GetBoneTransform(bone) { const r = this.renderer(); return findHumanBone(r ? r.gameObject.transform : this.transform, bone); }
  get isHuman() { return !!this.GetBoneTransform(0); } get avatar() { return this.isHuman ? { isHuman: true, isValid: true } : null; }
  static StringToHash(s) { return s; }
}
Animator.schema = [{ n: 'controller', t: 'AnimatorController', label: 'Controller' }, { n: 'defaultClip', t: 'clip', label: 'Default Clip' }, { n: 'applyRootMotion', t: 'bool', label: 'Apply Root Motion' }, { n: 'speed', t: 'float', label: 'Speed' }];
registerComponent(Animator, { name: 'Animator', menu: 'Miscellaneous/Animator', single: true });
export const AnimatorControllerParameterType = { Float: 1, Int: 3, Bool: 4, Trigger: 9 };
export class RuntimeAnimatorController {}
export const WrapMode = { Once: 1, Loop: 2, PingPong: 4, Default: 0, ClampForever: 8 };
export class Animation extends AnimBase {
  constructor() { super(); this.clip = ''; this.animClip = null; this.clips = []; this.playAutomatically = true; this.wrapMode = 'Loop'; this.play = null; }
  onSetup() { if (this.gameObject.$engine.playing && this.playAutomatically && (this.clip || this.animClip)) this.Play(); }
  clipAsset(name) { const all = [this.animClip, ...(this.clips || [])].filter(c => c && c.isClipAsset); return name ? all.find(c => c.name === name) || null : all[0] || null; }
  Play(name) {
    if (name && typeof name === 'object' && name.isClipAsset) name = name.name;
    const asset = this.clipAsset(name);
    if (asset) { if (this.mixer) this.mixer.stopAllAction(); this.current = null; this.play = new ClipPlayback(asset, 1, this.wrapMode === 'Once' ? false : this.wrapMode === 'Loop' ? true : asset.loop); this.currentName = asset.name; applyValues(this.gameObject, this.play.sample()); return true; }
    this.play = null; return this.playAction(name || this.clip, 0, this.wrapMode !== 'Once');
  }
  CrossFade(name, t = 0.3) { if (this.clipAsset(name)) { this.Play(name); return; } this.playAction(name, t, this.wrapMode !== 'Once'); }
  Stop() { if (this.mixer) this.mixer.stopAllAction(); this.current = null; this.play = null; }
  IsPlaying(name) { if (this.play) return !this.play.done && (!name || this.currentName === name); return !!this.current && this.current.isRunning() && (!name || this.currentName === name); }
  get isPlaying() { return this.play ? !this.play.done : !!this.current && this.current.isRunning(); }
  AddClip(clip, name) { if (clip && clip.isClipAsset) { if (name) clip.name = name; this.clips.push(clip); } }
  GetClip(name) { return this.clipAsset(name); }
  update(dt) { if (this.play) { this.play.advance(dt * (this.speed ?? 1), this.gameObject); applyValues(this.gameObject, this.play.sample()); } this.tick(dt); }
}
Animation.schema = [{ n: 'animClip', t: 'AnimationClip', label: 'Animation' }, { n: 'clips', t: 'AnimationClip[]', label: 'Animations' }, { n: 'clip', t: 'clip', label: 'Model Clip' }, { n: 'playAutomatically', t: 'bool', label: 'Play Automatically' }, { n: 'wrapMode', t: 'enum', o: ['Default', 'Loop', 'Once'], label: 'Wrap Mode' }];
registerComponent(Animation, { name: 'Animation', menu: 'Miscellaneous/Animation', single: true });

/* NavMeshAgent, NavMeshObstacle and NavMesh live in navmesh.js */
