// Asset database: maps GUIDs and paths to project files and loads them (textures, models, audio,
// materials, prefabs, text, animator controllers).
import * as THREE from './lib/three/three.module.js';
import { GLTFLoader } from './lib/three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from './lib/three/addons/loaders/OBJLoader.js';
import { FBXLoader } from './lib/three/addons/loaders/FBXLoader.js';
import * as SkeletonUtils from './lib/three/addons/utils/SkeletonUtils.js';
import { UObject } from './core.js';
import { Color, Vector2, Vector3, Bounds } from './math.js';

import { ASSET_TYPES, assetTypeOf } from './assettypes.js';
import { AnimationClip } from './anim.js';
export { ASSET_TYPES, assetTypeOf };

/* --------------------------------------------------------------- C# facing asset classes */
export class Texture extends UObject {
  constructor(tex, name) { super(); this.tex = tex; this.name = name || 'Texture'; }
  get width() { return this.tex && this.tex.image ? this.tex.image.width : 0; }
  get height() { return this.tex && this.tex.image ? this.tex.image.height : 0; }
  get wrapMode() { return this.tex.wrapS === THREE.RepeatWrapping ? 0 : 1; } set wrapMode(v) { this.tex.wrapS = this.tex.wrapT = v === 0 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; this.tex.needsUpdate = true; }
  get filterMode() { return this.tex.magFilter === THREE.NearestFilter ? 0 : 1; } set filterMode(v) { this.tex.magFilter = v === 0 ? THREE.NearestFilter : THREE.LinearFilter; this.tex.minFilter = v === 0 ? THREE.NearestFilter : THREE.LinearMipmapLinearFilter; this.tex.needsUpdate = true; }
  ToString() { return `${this.name} (UnityEngine.Texture2D)`; }
}
export class Texture2D extends Texture {
  constructor(w, h) {
    if (typeof w === 'number') { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; super(t, 'Texture2D'); this.canvas = c; this.c2d = c.getContext('2d'); }
    else super(w, h);
  }
  SetPixel(x, y, col) { if (!this.c2d) return; this.c2d.fillStyle = col.toCss(); this.c2d.fillRect(x, this.canvas.height - 1 - y, 1, 1); }
  GetPixel(x, y) { if (!this.c2d) return Color.white; const d = this.c2d.getImageData(x, this.canvas.height - 1 - y, 1, 1).data; return new Color(d[0] / 255, d[1] / 255, d[2] / 255, d[3] / 255); }
  Apply() { this.tex.needsUpdate = true; }
  static get whiteTexture() { return whiteTex || (whiteTex = new Texture2D(new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1), 'white')); }
  static get blackTexture() { return new Texture2D(new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1), 'black'); }
}
let whiteTex = null;
export const TextureWrapMode = { Repeat: 0, Clamp: 1, Mirror: 2 }; export const FilterMode = { Point: 0, Bilinear: 1, Trilinear: 2 };
export class Sprite extends UObject {
  constructor(texture, rect, pivot, ppu = 100) { super(); this.texture = texture; this.name = texture ? texture.name : 'Sprite'; this.pixelsPerUnit = ppu; this.pivot = pivot || new Vector2(0.5, 0.5); this.rect = rect || null; }
  get bounds() { return new Bounds(new Vector3(), new Vector3(this.texture.width / this.pixelsPerUnit, this.texture.height / this.pixelsPerUnit, 0)); }
  static Create(tex, rect, pivot, ppu = 100) { return new Sprite(tex, rect, pivot, ppu); }
}
export class AudioClip extends UObject {
  constructor(buffer, name) { super(); this.buffer = buffer; this.name = name || 'AudioClip'; }
  get length() { return this.buffer ? this.buffer.duration : 0; } get samples() { return this.buffer ? this.buffer.length : 0; }
  get channels() { return this.buffer ? this.buffer.numberOfChannels : 0; } get frequency() { return this.buffer ? this.buffer.sampleRate : 44100; }
  get loadState() { return 2; }
  ToString() { return `${this.name} (UnityEngine.AudioClip)`; }
}
export class TextAsset extends UObject {
  constructor(text, name) { super(); this.text = text || ''; this.name = name || 'TextAsset'; }
  get bytes() { return new TextEncoder().encode(this.text); }
  ToString() { return this.text; }
}
export class Mesh extends UObject {
  constructor() { super(); this.name = 'Mesh'; this.geometry = null; this.model = null; }
  get bounds() { const g = this.geometry; if (!g) return new Bounds(); g.computeBoundingBox(); const b = g.boundingBox; return new Bounds(new Vector3((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, -(b.min.z + b.max.z) / 2), new Vector3(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z)); }
  get vertexCount() { return this.geometry ? this.geometry.attributes.position.count : 0; }
  get vertices() { const p = this.geometry && this.geometry.attributes.position; const out = []; if (p) for (let i = 0; i < p.count; i++) out.push(new Vector3(p.getX(i), p.getY(i), -p.getZ(i))); return out; }
  set vertices(vs) { if (!this.geometry) this.geometry = new THREE.BufferGeometry(); const a = new Float32Array(vs.length * 3); vs.forEach((v, i) => { a[i * 3] = v.x; a[i * 3 + 1] = v.y; a[i * 3 + 2] = -v.z; }); this.geometry.setAttribute('position', new THREE.BufferAttribute(a, 3)); this.$changed && this.$changed(); }
  set triangles(t) { if (!this.geometry) this.geometry = new THREE.BufferGeometry(); const idx = []; for (let i = 0; i < t.length; i += 3) idx.push(t[i], t[i + 2], t[i + 1]); this.geometry.setIndex(idx); this.$changed && this.$changed(); }
  get triangles() { const ix = this.geometry && this.geometry.index; const out = []; if (ix) for (let i = 0; i < ix.count; i += 3) out.push(ix.getX(i), ix.getX(i + 2), ix.getX(i + 1)); return out; }
  set uv(uvs) { const a = new Float32Array(uvs.length * 2); uvs.forEach((v, i) => { a[i * 2] = v.x; a[i * 2 + 1] = v.y; }); this.geometry.setAttribute('uv', new THREE.BufferAttribute(a, 2)); }
  set colors(cs) { const a = new Float32Array(cs.length * 3); cs.forEach((c, i) => { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }); this.geometry.setAttribute('color', new THREE.BufferAttribute(a, 3)); }
  RecalculateNormals() { this.geometry && this.geometry.computeVertexNormals(); }
  RecalculateBounds() { this.geometry && this.geometry.computeBoundingBox(); }
  Clear() { this.geometry = new THREE.BufferGeometry(); this.$changed && this.$changed(); }
}

/* --------------------------------------------------------------- built-in primitive meshes */
const primCache = {};
export function primitiveGeometry(name) {
  if (primCache[name]) return primCache[name];
  let g;
  switch (name) {
    case 'Cube': g = new THREE.BoxGeometry(1, 1, 1); break;
    case 'Sphere': g = new THREE.SphereGeometry(0.5, 32, 16); break;
    case 'Capsule': g = new THREE.CapsuleGeometry(0.5, 1, 8, 24); break;
    case 'Cylinder': g = new THREE.CylinderGeometry(0.5, 0.5, 2, 32); break;
    case 'Plane': g = new THREE.PlaneGeometry(10, 10, 10, 10); g.rotateX(-Math.PI / 2); break;
    case 'Quad': g = new THREE.PlaneGeometry(1, 1); break;
    default: return null;
  }
  primCache[name] = g; return g;
}
export const PRIMITIVES = ['Cube', 'Sphere', 'Capsule', 'Cylinder', 'Plane', 'Quad'];
const meshObjCache = {};
export function builtinMesh(name) {
  if (meshObjCache[name]) return meshObjCache[name];
  const g = primitiveGeometry(name); if (!g) return null;
  const m = new Mesh(); m.name = name; m.geometry = g; m.$builtin = name; meshObjCache[name] = m; return m;
}

/* --------------------------------------------------------------- materials */
export class Shader extends UObject { constructor(n) { super(); this.name = n; } static Find(n) { return new Shader(n); } }
export const SHADERS = ['Standard', 'Unlit/Color', 'Unlit/Texture', 'Unlit/Transparent', 'Sprites/Default', 'Mobile/Diffuse', 'Legacy Shaders/Transparent/Diffuse'];
export const DEFAULT_MATERIAL_DATA = { shader: 'Standard', color: [1, 1, 1, 1], mainTex: null, metallic: 0, smoothness: 0.5, normalMap: null, normalScale: 1, emission: false, emissionColor: [0, 0, 0, 1], emissionMap: null, tiling: [1, 1], offset: [0, 0], renderingMode: 'Opaque', alphaCutoff: 0.5, doubleSided: false };
export class Material extends UObject {
  constructor(src, db) {
    super(); this.db = db || (src && src.db) || null;
    if (src instanceof Material) { this.data = JSON.parse(JSON.stringify(src.data)); this.name = src.name; this.texObjs = { ...src.texObjs }; }
    else if (src instanceof Shader) { this.data = { ...JSON.parse(JSON.stringify(DEFAULT_MATERIAL_DATA)), shader: src.name }; this.name = 'New Material'; this.texObjs = {}; }
    else { this.data = { ...JSON.parse(JSON.stringify(DEFAULT_MATERIAL_DATA)), ...(src || {}) }; this.name = 'Material'; this.texObjs = {}; }
    this.three = null; this.rebuild();
  }
  rebuild() {
    const d = this.data; const unlit = d.shader.startsWith('Unlit') || d.shader.startsWith('Sprites');
    const params = {};
    const transparent = d.renderingMode === 'Fade' || d.renderingMode === 'Transparent' || d.shader === 'Unlit/Transparent' || d.shader === 'Sprites/Default' || d.shader.includes('Transparent');
    let m = this.three;
    const want = unlit ? 'MeshBasicMaterial' : 'MeshStandardMaterial';
    if (!m || m.type !== want) { if (m) m.dispose(); m = this.three = unlit ? new THREE.MeshBasicMaterial() : new THREE.MeshStandardMaterial(); m.userData.uniMat = this; }
    const c = d.color; m.color.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);
    m.opacity = transparent ? c[3] : 1; m.transparent = transparent; m.depthWrite = !transparent;
    m.alphaTest = d.renderingMode === 'Cutout' ? d.alphaCutoff : (d.shader === 'Sprites/Default' ? 0.01 : 0);
    m.side = d.doubleSided || d.shader === 'Sprites/Default' ? THREE.DoubleSide : THREE.FrontSide;
    const tex = (key) => { const t = this.texObjs[key] || (d[key] && this.db ? this.db.getLoaded(d[key]) : null); return t && t.tex ? t.tex : null; };
    const main = tex('mainTex');
    m.map = main ? this.tiled(main, 'map') : null;
    if (!unlit) {
      m.metalness = d.metallic; m.roughness = 1 - d.smoothness;
      const nm = tex('normalMap'); m.normalMap = nm ? this.tiled(nm, 'normal', true) : null; m.normalScale.set(d.normalScale, d.normalScale);
      if (d.emission) { const e = d.emissionColor; m.emissive.setRGB(e[0], e[1], e[2], THREE.SRGBColorSpace); const em = tex('emissionMap'); m.emissiveMap = em ? this.tiled(em, 'em') : null; } else { m.emissive.setRGB(0, 0, 0); m.emissiveMap = null; }
    }
    m.needsUpdate = true;
  }
  tiled(t, key, linear) {
    const d = this.data;
    if (d.tiling[0] === 1 && d.tiling[1] === 1 && d.offset[0] === 0 && d.offset[1] === 0 && !linear) return t;
    this.$tc = this.$tc || {}; let c = this.$tc[key];
    if (!c || c.source !== t.source) { c = t.clone(); this.$tc[key] = c; }
    if (linear) c.colorSpace = THREE.NoColorSpace;
    c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(d.tiling[0], d.tiling[1]); c.offset.set(d.offset[0], d.offset[1]); c.needsUpdate = true;
    return c;
  }
  get shader() { return new Shader(this.data.shader); } set shader(s) { this.data.shader = s.name || s; this.rebuild(); }
  get color() { return Color.fromArray(this.data.color); } set color(v) { const c = Color.$conv(v); this.data.color = [c.r, c.g, c.b, c.a]; this.rebuild(); }
  get mainTexture() { return this.texObjs.mainTex || (this.data.mainTex && this.db ? this.db.getLoaded(this.data.mainTex) : null); }
  set mainTexture(t) { this.texObjs.mainTex = t; this.data.mainTex = t && t.$guid ? t.$guid : null; this.rebuild(); }
  get mainTextureScale() { return new Vector2(...this.data.tiling); } set mainTextureScale(v) { this.data.tiling = [v.x, v.y]; this.rebuild(); }
  get mainTextureOffset() { return new Vector2(...this.data.offset); } set mainTextureOffset(v) { this.data.offset = [v.x, v.y]; this.rebuild(); }
  get renderQueue() { return this.data.renderingMode === 'Transparent' || this.data.renderingMode === 'Fade' ? 3000 : 2000; } set renderQueue(v) {}
  SetColor(n, c) { if (n === '_Color' || n === '_BaseColor' || n === '_TintColor') this.color = c; else if (n === '_EmissionColor') { this.data.emission = true; this.data.emissionColor = [c.r, c.g, c.b, c.a]; this.rebuild(); } }
  GetColor(n) { if (n === '_EmissionColor') return Color.fromArray(this.data.emissionColor); return this.color; }
  SetFloat(n, v) { if (n === '_Metallic') this.data.metallic = v; else if (n === '_Glossiness' || n === '_Smoothness') this.data.smoothness = v; else if (n === '_Cutoff') this.data.alphaCutoff = v; else if (n === '_BumpScale') this.data.normalScale = v; this.rebuild(); }
  GetFloat(n) { if (n === '_Metallic') return this.data.metallic; if (n === '_Glossiness' || n === '_Smoothness') return this.data.smoothness; return 0; }
  SetTexture(n, t) { const key = n === '_BumpMap' ? 'normalMap' : n === '_EmissionMap' ? 'emissionMap' : 'mainTex'; this.texObjs[key] = t; this.data[key] = t && t.$guid || null; this.rebuild(); }
  GetTexture(n) { return this.mainTexture; }
  SetInt(n, v) { this.SetFloat(n, v); } HasProperty(n) { return ['_Color', '_MainTex', '_Metallic', '_Glossiness', '_EmissionColor', '_BumpMap'].includes(n); }
  EnableKeyword(k) { if (k === '_EMISSION') { this.data.emission = true; this.rebuild(); } } DisableKeyword(k) { if (k === '_EMISSION') { this.data.emission = false; this.rebuild(); } }
  CopyPropertiesFromMaterial(m) { this.data = JSON.parse(JSON.stringify(m.data)); this.rebuild(); }
  ToString() { return `${this.name} (UnityEngine.Material)`; }
}
let defaultMat = null;
export function defaultMaterial() { if (!defaultMat) { defaultMat = new Material({}); defaultMat.name = 'Default-Material'; defaultMat.$builtin = 'Default-Material'; } return defaultMat; }
let spriteMat = null;
export function defaultSpriteMaterial() { if (!spriteMat) { spriteMat = new Material({ shader: 'Sprites/Default' }); spriteMat.name = 'Sprites-Default'; spriteMat.$builtin = 'Sprites-Default'; } return spriteMat; }
export class PhysicMaterial extends UObject { constructor(d = {}) { super(); this.name = d.name || 'PhysicMaterial'; this.dynamicFriction = d.dynamicFriction ?? 0.6; this.staticFriction = d.staticFriction ?? 0.6; this.bounciness = d.bounciness ?? 0; } }

/* --------------------------------------------------------------- model wrapper */
export class ModelAsset extends UObject {
  constructor(scene, clips, name) { super(); this.scene = scene; this.clips = clips || []; this.name = name; }
  instantiate() { const o = SkeletonUtils.clone(this.scene); o.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } }); return o; }
}

/* --------------------------------------------------------------- database */
export class AssetDB {
  // provider: { url(path) -> string, readText(path) -> Promise<string>, readBinary?(path) -> Promise<ArrayBuffer> }
  constructor(provider) { this.provider = provider; this.byGuid = new Map(); this.byPath = new Map(); this.audioCtx = null; this.changedListeners = []; }
  setEntries(list) { const old = new Map(this.byGuid); this.byGuid.clear(); this.byPath.clear(); for (const e of list) { const o = old.get(e.guid); const n = this.add(e); if (o && o.path === n.path) { n.obj = o.obj; n.promise = o.promise; } } }
  add(e) { const entry = { guid: e.guid, path: e.path, type: e.type || assetTypeOf(e.path), meta: e.meta || {}, obj: null, promise: null }; const old = this.byGuid.get(e.guid); if (old) { entry.obj = old.obj; entry.promise = old.promise; } this.byGuid.set(e.guid, entry); this.byPath.set(e.path, entry); return entry; }
  remove(guid) { const e = this.byGuid.get(guid); if (e) { this.byGuid.delete(guid); this.byPath.delete(e.path); } }
  rename(guid, newPath) { const e = this.byGuid.get(guid); if (!e) return; this.byPath.delete(e.path); e.path = newPath; this.byPath.set(newPath, e); if (e.obj) e.obj.name = baseName(newPath); }
  invalidate(guid) { const e = this.byGuid.get(guid); if (e) { e.obj = null; e.promise = null; } }
  entry(guid) { return this.byGuid.get(guid) || null; }
  guidOf(path) { const e = this.byPath.get(path); return e ? e.guid : null; }
  getLoaded(guid) { const e = this.byGuid.get(guid); return e ? e.obj : null; }
  ofType(type) { return [...this.byGuid.values()].filter(e => e.type === type); }
  audio() { if (!this.audioCtx) { const AC = window.AudioContext || window.webkitAudioContext; this.audioCtx = AC ? new AC() : null; } return this.audioCtx; }
  async load(guid) {
    const e = this.byGuid.get(guid); if (!e) return null;
    if (e.obj) return e.obj;
    if (!e.promise) e.promise = this.loadEntry(e).then(o => { if (o) { o.$guid = e.guid; o.name = o.name || baseName(e.path); } e.obj = o; return o; }).catch(err => { console.warn('Asset load failed', e.path, err); e.promise = null; return null; });
    return e.promise;
  }
  async loadEntry(e) {
    const P = this.provider; const name = baseName(e.path);
    switch (e.type) {
      case 'Texture2D': {
        const url = P.url(e.path);
        let tex;
        if (e.path.toLowerCase().endsWith('.tga')) { const { TGALoader } = await import('./lib/three/addons/loaders/TGALoader.js'); tex = await new TGALoader().loadAsync(url); }
        else tex = await new THREE.TextureLoader().loadAsync(url);
        tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
        const im = e.meta.import || {};
        if (im.filterMode === 'Point') { tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; }
        if (im.wrapMode === 'Clamp') tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; else tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        const t = new Texture2D(tex, name);
        t.sprite = new Sprite(t, null, new Vector2(...(im.pivot || [0.5, 0.5])), im.pixelsPerUnit || 100);
        t.sprite.$guid = e.guid;
        return t;
      }
      case 'AudioClip': {
        const ac = this.audio(); const buf = await (await fetch(P.url(e.path))).arrayBuffer();
        const decoded = ac ? await new Promise((res, rej) => ac.decodeAudioData(buf, res, rej)) : null;
        return new AudioClip(decoded, name);
      }
      case 'Model': {
        const url = P.url(e.path); const ext = e.path.split('.').pop().toLowerCase(); let root, clips = [];
        const base = url.slice(0, url.lastIndexOf('/') + 1);
        if (ext === 'glb' || ext === 'gltf') { const g = await new GLTFLoader().setResourcePath(base).loadAsync(url); root = g.scene; clips = g.animations; }
        else if (ext === 'fbx') { const f = await new FBXLoader().setResourcePath(base).loadAsync(url); root = f; clips = f.animations || []; }
        else { root = await new OBJLoader().loadAsync(url); root.traverse(n => { if (n.isMesh) n.material = new THREE.MeshStandardMaterial({ color: 0xcccccc }); }); }
        const im = e.meta.import || {};
        let scale = im.scaleFactor;
        const box = new THREE.Box3().setFromObject(root); const size = box.getSize(new THREE.Vector3());
        if (scale === undefined) scale = Math.max(size.x, size.y, size.z) > 50 ? 0.01 : 1;
        const holder = new THREE.Group(); holder.name = name; holder.add(root);
        root.scale.multiplyScalar(scale);
        root.rotation.y += Math.PI; // models face +Z (Unity forward)
        holder.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; if (n.material && !Array.isArray(n.material)) n.material.side = THREE.FrontSide; } });
        clips.forEach((c, i) => { if (!c.name) c.name = 'Take ' + (i + 1); });
        const m = new ModelAsset(holder, clips, name);
        m.mesh = new Mesh(); m.mesh.name = name; m.mesh.model = m; m.mesh.$guid = e.guid;
        m.mesh.geometry = firstGeometry(holder);
        return m;
      }
      case 'Material': { const d = JSON.parse(await P.readText(e.path)); await this.preloadRefs(d, ['mainTex', 'normalMap', 'emissionMap']); const m = new Material(d, this); m.name = name; return m; }
      case 'Prefab': { const d = JSON.parse(await P.readText(e.path)); return { $prefabData: d, name, $guid: e.guid, isPrefab: true }; }
      case 'Scene': { const d = JSON.parse(await P.readText(e.path)); return { $sceneData: d, name }; }
      case 'AnimatorController': { const d = JSON.parse(await P.readText(e.path)); return { $controller: d, name }; }
      case 'AnimationClip': { const d = JSON.parse(await P.readText(e.path) || '{}'); return new AnimationClip(d, name); }
      case 'PhysicMaterial': { const d = JSON.parse(await P.readText(e.path)); return new PhysicMaterial(d); }
      case 'TextAsset': return new TextAsset(await P.readText(e.path), name);
      case 'MonoScript': return { name, $script: true, text: await P.readText(e.path) };
      case 'Font': { const ff = new FontFace(name.replace(/\W/g, '_'), `url(${P.url(e.path)})`); await ff.load(); document.fonts.add(ff); return { name, family: name.replace(/\W/g, '_'), $font: true }; }
      default: return { name };
    }
  }
  async preloadRefs(d, keys) { await Promise.all(keys.filter(k => d[k]).map(k => this.load(d[k]))); }
  // walks any JSON value and loads every {asset: guid} it references (and their dependencies)
  async preloadDeep(value, seen = new Set()) {
    const guids = new Set();
    const walk = (v) => { if (!v || typeof v !== 'object') return; if (Array.isArray(v)) { v.forEach(walk); return; } if (typeof v.asset === 'string') guids.add(v.asset); for (const k of Object.keys(v)) walk(v[k]); };
    walk(value);
    await Promise.all([...guids].map(async g => {
      if (seen.has(g)) return; seen.add(g);
      const o = await this.load(g);
      if (o && o.$prefabData) await this.preloadDeep(o.$prefabData, seen);
      if (o && o.$controller) await this.preloadDeep(o.$controller, seen);
    }));
  }
}
function firstGeometry(o) { let g = null; o.traverse(n => { if (!g && n.isMesh) g = n.geometry; }); return g; }
export function baseName(p) { const f = p.split('/').pop(); const i = f.lastIndexOf('.'); return i > 0 ? f.slice(0, i) : f; }

/* --------------------------------------------------------------- built-in sprites (2D Object > Sprites) */
const spriteCache = {};
export function builtinSprite(name) {
  if (spriteCache[name]) return spriteCache[name];
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#fff';
  if (name === 'Circle') { g.beginPath(); g.arc(32, 32, 32, 0, Math.PI * 2); g.fill(); }
  else if (name === 'Triangle') { g.beginPath(); g.moveTo(32, 0); g.lineTo(64, 64); g.lineTo(0, 64); g.closePath(); g.fill(); }
  else g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const tex = new Texture2D(t, name); const s = new Sprite(tex, null, new Vector2(0.5, 0.5), 64);
  s.$builtin = 'Sprite:' + name; s.name = name; spriteCache[name] = s; return s;
}
