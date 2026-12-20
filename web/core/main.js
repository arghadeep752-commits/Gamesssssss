// Gravity Game Maker editor core. Runs inside the WebView of the Flutter app: it owns the engine,
// the open project and scene, play mode, undo, prefabs, scripts and asset operations. The Flutter
// side draws every panel and talks to this module through window.gravity.call(...) (see host.js).
import { host, toast, prompt, confirmDlg, choose, pickList, debounce } from './host.js';
import { fs } from './fs.js';
import { Project, listProjects, createProject, ROOT } from './project.js';
import { templates } from './templates.js';
import { Engine, modelGOData, DEFAULT_LIGHTING } from '../engine/engine.js';
import { Input, Time, GameObject, ComponentTypes, PlayerPrefs, Application, Debug, MonoBehaviour } from '../engine/core.js';
import * as Assets from '../engine/assets.js';
import { Vector3, Vector2, Color } from '../engine/math.js';
import { nicify } from '../engine/csharp.js';
import { SceneView } from './sceneview.js';
import { inspectorForm, settingsForm, lightingForm, fileIcon } from './forms.js';
import { makeBundle } from './bundle.js';
import { createMobileControls } from '../engine/controls.js';
import { resetUIPointers } from '../engine/ui.js';

const SCRIPT_TEMPLATE = (n) => `using System.Collections;
using System.Collections.Generic;
using UnityEngine;

public class ${n} : MonoBehaviour
{
    // Start is called before the first frame update
    void Start()
    {

    }

    // Update is called once per frame
    void Update()
    {

    }
}
`;
const T = (n) => ComponentTypes.get(n);
const PREFS_KEY = 'gravity.editor.prefs';
const PRIMS = ['Cube', 'Sphere', 'Capsule', 'Cylinder', 'Plane', 'Quad'];

class EditorCore {
  constructor() {
    let saved = {}; try { saved = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); } catch {}
    this.prefs = Object.assign({ cameraPreview: true, maximizeOnPlay: false, stats: false, aspect: 'free', grid: true, gizmos: true }, saved);
    this.mode = 'scene'; this.tool = 'move'; this.selected = null; this.selectedAsset = null; this.dirty = false;
    this.undoStack = []; this.redoStack = []; this.compileErrors = []; this.gameAspect = 16 / 9;
    this.consoleOpts = { clearOnPlay: true, errorPause: false }; this.logBuf = []; this.assetCache = new Map();
    this.view = document.getElementById('view');
    this.canvas = document.getElementById('c'); this.overlay = document.getElementById('overlay');
    this.noCam = document.getElementById('nocam'); this.statsEl = document.getElementById('stats');
    this.inspector = inspectorForm(this); this.settingsF = settingsForm(this); this.lightingF = lightingForm(this);
    this.forms = { inspector: this.inspector, settings: this.settingsF, lighting: this.lightingF };
    const g = window.gravity = window.gravity || {};
    g.call = (id, cmd, args) => this.dispatch(id, cmd, args || {});
    g.core = this;
    window.__gravityBack = () => this.post({ t: 'back' });
    window.addEventListener('error', (e) => this.log({ type: 'error', msg: 'Editor error: ' + e.message, stack: '' }));
    window.addEventListener('unhandledrejection', (e) => this.log({ type: 'error', msg: 'Editor error: ' + (e.reason && e.reason.message || e.reason), stack: (e.reason && e.reason.stack) || '' }));
    window.addEventListener('resize', () => this.requestRender());
    window.GravityNative = { // engine calls made in play mode inside the editor
      openUrl: (u) => this.post({ t: 'native', op: 'openUrl', url: String(u) }), vibrate: (ms) => this.post({ t: 'native', op: 'vibrate', ms: ms || 300 }),
      keepScreenOn: () => {}, setOrientation: () => {}, quit: () => { if (this.engine && this.engine.playing) this.stop(); },
    };
    this.post({ t: 'ready' });
  }
  post(msg) { host.post(msg); }
  savePrefs() { try { localStorage.setItem(PREFS_KEY, JSON.stringify(this.prefs)); } catch {} }

  /* ================================================================ command dispatch */
  async dispatch(id, cmd, a) {
    let ok = true, value = null, error = null;
    try {
      const f = this.commands[cmd];
      if (!f) throw new Error('Unknown command ' + cmd);
      value = await f.call(this, a);
    } catch (e) { ok = false; error = e && e.message || String(e); console.error(cmd, e); this.log({ type: 'error', msg: `${cmd}: ${error}`, stack: e && e.stack || '' }); }
    if (id !== null && id !== undefined) this.post({ t: 'reply', id, ok, value: value === undefined ? null : value, error });
    return value;
  }
  get commands() {
    if (this._cmds) return this._cmds;
    const sel = (a) => a.sid ? this.engine.resolveRef(a.sid) : this.selected;
    return this._cmds = {
      ping: () => 'pong',
      listProjects: () => listProjects(),
      open: (a) => this.openProject(a.name, a.template, a.orientation),
      close: () => this.closeProject(),
      // selection & views
      select: (a) => { const go = a.sid ? this.engine.resolveRef(a.sid) : null; this.select(go || null); },
      selectAsset: (a) => { const f = this.project.files.get(a.path); if (f) this.selectAsset(f); else this.select(null); },
      setTool: (a) => this.setTool(a.tool), setSpace: (a) => { this.sceneView.setSpace(a.space); this.pushState(); },
      setMode: (a) => this.setMode(a.mode), set2D: (a) => { this.sceneView.set2D(!!a.on); this.pushState(); this.requestRender(); },
      setPref: (a) => { this.prefs[a.key] = a.value; this.savePrefs(); this.applyViewPrefs(); this.pushState(); this.requestRender(); },
      frame: (a) => { const go = sel(a); if (go) { this.setMode('scene'); this.sceneView.frame(go); } },
      viewport: (a) => { this.viewInsets = a; this.requestRender(); },
      // play
      play: () => this.play(), stop: () => this.stop(), pause: (a) => this.setPaused(a.on === undefined ? !this.engine.paused : !!a.on),
      step: () => { if (this.engine.playing) { this.setPaused(true); this.engine.stepOnce = true; } },
      // edit
      undo: () => this.undo(), redo: () => this.redo(), save: () => this.saveScene(), saveAs: () => this.saveSceneAs(),
      newScene: () => this.newScene(), openScene: (a) => this.openScene(a.path), openSceneDialog: () => this.openSceneDialog(),
      create: (a) => this.createGO(a.kind, a.parent ? this.engine.resolveRef(a.parent) : null),
      duplicate: (a) => { if (a.sid) this.select(this.engine.resolveRef(a.sid)); this.duplicate(); },
      delete: (a) => { if (a.sid) this.select(this.engine.resolveRef(a.sid)); this.deleteSelected(); },
      copy: (a) => { if (a.sid) this.select(this.engine.resolveRef(a.sid)); this.copySelected(); },
      paste: (a) => this.paste(a.parent ? this.engine.resolveRef(a.parent) : null),
      rename: (a) => { const go = sel(a); if (!go) return; this.recordUndo('Rename'); go.name = String(a.name); this.markDirty(); this.refreshAll(); },
      setActive: (a) => { const go = sel(a); if (!go) return; this.recordUndo('Active'); go.SetActive(!!a.on); this.markDirty(); this.refreshAll(); },
      reparent: (a) => this.reparent(a.sid, a.target, a.zone),
      unparent: (a) => { const go = sel(a); if (!go) return; this.recordUndo('Unparent'); go.transform.SetParent(null, true); this.markDirty(); this.refreshAll(); },
      moveSibling: (a) => { const go = sel(a); if (!go) return; this.recordUndo('Reorder'); go.transform.SetSiblingIndex(Math.max(0, go.transform.GetSiblingIndex() + a.delta)); this.markDirty(); this.refreshAll(); },
      alignWithView: (a) => { const go = sel(a); if (!go) return; this.recordUndo('Align'); this.sceneView.alignWithView(go); this.markDirty(); this.refreshInspector(); },
      moveToView: (a) => { const go = sel(a); if (!go) return; this.recordUndo('Move'); const p = this.sceneView.pivot; go.transform.position = new Vector3(p.x, p.y, -p.z); this.markDirty(); this.refreshInspector(); },
      createPrefab: (a) => { const go = sel(a); if (go) return this.createPrefab(go); },
      prefab: async (a) => { const go = sel(a); if (!go) return; if (a.op === 'open') await this.openPrefab(go.$prefabGuid); else if (a.op === 'apply') await this.applyPrefab(go); else if (a.op === 'revert') await this.revertPrefab(go); else if (a.op === 'unpack') { this.recordUndo('Unpack'); go.$prefabGuid = null; this.markDirty(); this.refreshAll(); } },
      savePrefab: () => this.savePrefab(), closePrefab: () => this.closePrefab(),
      // forms (inspector, settings, lighting)
      form: (a) => { const f = this.forms[a.form]; if (!f) return null; if (a.page) f.page = a.page; f.push(true); return null; },
      formAction: (a) => { const f = this.forms[a.form]; return f ? f.action(a.id, a.op, a.value) : null; },
      addComponentList: () => this.addComponentList(),
      addComponent: (a) => this.addComponent(a.value),
      // project / assets
      files: () => { this.pushFiles(); },
      createAsset: (a) => this.createAsset(a.kind, a.folder || 'Assets', a.name),
      renameAsset: (a) => this.renameAsset(a.path, a.name),
      deleteAssets: (a) => this.deleteAssets(a.paths || [a.path]),
      duplicateAsset: async (a) => { await this.project.duplicate(a.path); await this.afterAssetsChanged(); },
      moveAsset: (a) => this.moveAsset(a.path, a.folder),
      openAsset: (a) => this.openAsset(a.path),
      instantiateAsset: (a) => { const f = this.project.files.get(a.path); if (f) return this.instantiateAsset(f); },
      createSprite: (a) => { const f = this.project.files.get(a.path); if (f) return this.createSpriteFromTexture(f); },
      materialFromTexture: (a) => { const f = this.project.files.get(a.path); if (f) return this.createMaterial(a.path.replace(/\/[^/]+$/, ''), f); },
      addSceneToBuild: (a) => this.addSceneToBuild(a.path),
      imported: async (a) => { for (const name of a.names || []) await this.project.register(`${a.folder}/${name}`); await this.afterAssetsChanged((a.names || []).some(n => n.endsWith('.cs'))); toast(`Imported ${(a.names || []).length} file(s)`, 'ok'); },
      refreshAssets: () => this.refreshAssets(), recompile: () => this.recompile(true),
      scriptSaved: async (a) => { this.assetCache.delete('text:' + a.path); const ok = await this.recompile(true); return { ok, errors: this.compileErrors.filter(e => e.file === a.path) }; },
      createScript: async (a) => { const f = await this.createScript(a.folder || 'Assets/Scripts', a.name); return f ? f.path : null; },
      completions: () => ({ api: this.apiNames(), classes: Object.keys(this.engine.scriptClasses || {}) }),
      // scenes in build / settings
      getSettings: () => this.project.settings,
      setSettings: async (a) => { Object.assign(this.project.settings, a.settings || {}); await this.project.saveSettings(); Object.assign(this.engine.settings, this.project.settings); this.pushState(); return this.project.settings; },
      sceneList: () => this.project.ofType('Scene').map(f => f.path),
      // build
      bundle: () => this.bundle(),
      // console
      clearConsole: () => this.clearConsole(false), consoleOpts: (a) => { Object.assign(this.consoleOpts, a); },
      // animator controller json
      readText: (a) => this.project.readText(a.path),
      writeAsset: async (a) => { await this.project.writeText(a.path, a.text); const f = this.project.files.get(a.path); if (f) this.engine.assets.invalidate(f.guid); },
      modelClips: async () => { const out = []; for (const f of this.project.ofType('Model')) { const m = await this.engine.assets.load(f.guid); if (m) for (const c of m.clips) out.push(c.name); } return [...new Set(out)]; },
      appPause: (a) => this.onAppPause(!!a.paused),
      buildDone: (a) => this.buildDone(a),
    };
  }

  /* ================================================================ project */
  async openProject(name, template, orientation) {
    if (template) {
      const base = cleanName(name) || 'My project'; let final = base; const existing = (await listProjects()).map(p => p.name);
      for (let i = 1; existing.includes(final); i++) final = `${base} ${i}`;
      await createProject(final, template); name = final;
    }
    const P = this.project = new Project(name);
    await P.load();
    const S = P.settings;
    if (template && orientation) { S.orientation = orientation; await P.saveSettings(); }
    Object.assign(S, Object.assign({ tags: ['Untagged', 'Respawn', 'Finish', 'EditorOnly', 'MainCamera', 'Player', 'GameController'], layers: ['Default', 'TransparentFX', 'Ignore Raycast', '', 'Water', 'UI', '', ''], gravity: [0, -9.81, 0], scenes: [], quality: 'High', orientation: 'Landscape', mobileControls: { enabled: false, joystick: true, look: false, buttons: [] } }, S));
    if (!this.engine) this.engine = new Engine({ canvas: this.canvas, overlay: this.overlay, mode: 'editor', provider: P.provider(), settings: S, preserveDrawingBuffer: true });
    const eng = this.engine;
    eng.assets = new Assets.AssetDB(P.provider()); eng.assets.setEntries(P.assetEntries());
    eng.settings = S; eng.prefabTemplates.clear();
    Application.isEditor = true; Application.productName = S.productName; Application.companyName = S.companyName;
    PlayerPrefs.prefix = 'gravity.prefs.' + (S.companyName + '.' + S.productName).replace(/\s+/g, '_') + '.';
    eng.listeners = {};
    eng.on('log', (l) => this.log(l));
    eng.on('changed', (k) => { if (k === 'hierarchy' || k === 'active' || k === 'scene') this.hierDirty = true; });
    eng.on('quit', () => { if (eng.playing) this.stop(); });
    if (!this.sceneView) this.sceneView = new SceneView(this, this.view);
    this.applyViewPrefs();
    this.clearConsole(true);
    await this.recompile(false);
    const scene = (S.lastScene && P.files.has(S.lastScene)) ? S.lastScene : (S.scenes || []).find(s => P.files.has(s)) || (P.ofType('Scene')[0] || {}).path;
    if (scene) await this.openScene(scene, true); else this.newScene(true);
    this.setMode('scene'); this.setTool(this.tool);
    this.post({ t: 'opened', name: P.name, settings: S });
    this.pushFiles(); this.pushHier(); this.pushState(); this.inspector.push(true);
    if (!this.looping) { this.looping = true; this.last = performance.now(); requestAnimationFrame((t) => this.loop(t)); }
    return P.name;
  }
  async closeProject() {
    if (this.engine && this.engine.playing) this.stop();
    if (this.prefabMode) await this.closePrefab(true);
    if (!(await this.confirmSave())) return false;
    if (this.engine) this.engine.clearScene();
    this.project = null; this.selected = null; this.selectedAsset = null;
    return true;
  }
  applyViewPrefs() { const sv = this.sceneView; if (!sv) return; sv.grid.visible = this.prefs.grid !== false; sv.gizmoGroup.visible = sv.icons.visible = this.prefs.gizmos !== false; }

  /* ================================================================ main loop */
  layoutCanvas() {
    const W = this.view.clientWidth, H = this.view.clientHeight;
    let x = 0, y = 0, w = W, hh = H;
    if (this.mode === 'game' && (this.prefs.aspect || 'free') !== 'free') {
      const [a, b] = this.prefs.aspect.split(':').map(Number); const r = a / b;
      if (W / H > r) { w = Math.round(H * r); x = Math.round((W - w) / 2); } else { hh = Math.round(W / r); y = Math.round((H - hh) / 2); }
    }
    for (const el of [this.canvas, this.overlay]) Object.assign(el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: hh + 'px' });
    this.gameAspect = this.mode === 'game' ? w / Math.max(1, hh) : (this.prefs.aspect && this.prefs.aspect !== 'free' ? (([a, b]) => a / b)(this.prefs.aspect.split(':').map(Number)) : W / Math.max(1, H));
    return { w, h: hh };
  }
  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    if (document.hidden || !this.engine || !this.project || !this.sceneView) { this.last = now; return; }
    const eng = this.engine; const dt = Math.min(0.1, (now - this.last) / 1000);
    const uiTick = !this.lastUi || now - this.lastUi > 200;
    if (eng.playing || dt >= 1 / 40 || this.forceRender) {
      this.last = now; this.forceRender = false;
      try {
        eng.frame(dt);
        const { w, h } = this.layoutCanvas();
        if (this.mode === 'scene') { this.sceneView.render(); this.noCam.hidden = true; }
        else { eng.resize(w, h); const ok = eng.renderGame(); this.noCam.hidden = ok; if (!eng.playing) for (const c of eng.findComponents('Canvas')) c.editorUpdate && c.editorUpdate(); }
        eng.endOfFrame();
        this.loopErr = false;
      } catch (e) { console.error(e); if (!this.loopErr) { this.loopErr = true; this.log({ type: 'error', msg: 'Render error: ' + e.message, stack: e.stack }); } }
      if (this.prefs.stats && this.mode === 'game') { const info = eng.renderer.info; this.statsEl.hidden = false; this.statsEl.textContent = `Statistics\nFPS: ${(1 / Math.max(dt, 1e-3)).toFixed(0)} (${(dt * 1000).toFixed(1)} ms)\nBatches: ${info.render.calls}\nTris: ${info.render.triangles}\nGameObjects: ${eng.gos.size}\nScreen: ${eng.U.Screen.width}x${eng.U.Screen.height}`; } else this.statsEl.hidden = true;
    }
    if (uiTick) {
      this.lastUi = now; this.flushLogs();
      if (this.hierDirty) { this.hierDirty = false; this.pushHier(); }
      if (eng.playing && this.selected) this.inspector.push();
    }
  }
  requestRender() { this.forceRender = true; }

  /* ================================================================ outgoing UI state */
  pushState() {
    if (this.stateQueued) return; this.stateQueued = true;
    queueMicrotask(() => {
      this.stateQueued = false; const eng = this.engine; if (!eng || !this.project) return;
      const u = this.undoStack[this.undoStack.length - 1], r = this.redoStack[this.redoStack.length - 1];
      this.post({ t: 'state', project: this.project.name, playing: !!eng.playing, paused: !!eng.paused, mode: this.mode, tool: this.tool, space: this.sceneView ? this.sceneView.space : 'local', is2D: !!(this.sceneView && this.sceneView.mode2D),
        dirty: this.dirty, scene: eng.sceneInfo.name || 'Untitled', scenePath: eng.sceneInfo.path || null, prefab: this.prefabMode ? this.prefabMode.name : null,
        undo: u ? u.label : null, redo: r ? r.label : null, errors: this.compileErrors.length, prefs: this.prefs, hasClipboard: !!this.clipboardGO,
        selected: this.selected ? this.selected.$sid : null, settings: { productName: this.project.settings.productName, packageName: this.project.settings.packageName, version: this.project.settings.version, versionCode: this.project.settings.versionCode, orientation: this.project.settings.orientation, scenes: this.project.settings.scenes || [], icon: this.project.settings.icon || null } });
    });
  }
  pushHier() {
    const eng = this.engine; if (!eng) return;
    const node = (go) => ({ i: go.$sid, n: go.name, a: go.activeInHierarchy, s: go.activeSelf, p: !!go.$prefabGuid, c: go.transform._children.filter(t => !t.gameObject.$editorOnly).map(t => node(t.gameObject)) });
    this.post({ t: 'hier', title: this.prefabMode ? this.prefabMode.name : (eng.sceneInfo.name || 'Untitled'), prefab: !!this.prefabMode, dirty: this.dirty, nodes: eng.roots.filter(g => !g.$editorOnly).map(node) });
  }
  pushHierSoon() { this.hierDirty = true; }
  pushFiles() {
    if (!this.project) return;
    this.post({ t: 'files', files: [...this.project.files.values()].map(f => ({ p: f.path, t: f.type, g: f.guid, d: !!f.dir, i: fileIcon(f) })), root: this.project.dir });
  }
  log(e) {
    this.logBuf.push({ type: e.type || 'log', msg: String(e.msg ?? ''), stack: e.stack || '', file: e.file || null, line: e.line || 0, compile: !!e.compile, time: Date.now() });
    if (e.type === 'error' && this.consoleOpts.errorPause && this.engine && this.engine.playing) this.setPaused(true);
    if (this.logBuf.length > 400) this.logBuf.splice(0, this.logBuf.length - 400);
  }
  flushLogs() { if (!this.logBuf.length) return; const entries = this.logBuf; this.logBuf = []; this.post({ t: 'log', entries }); }
  clearConsole(all) { this.logBuf = all ? [] : this.logBuf.filter(e => e.compile); this.post({ t: 'logClear', keepCompile: !all }); }
  toastMsg(m, k) { toast(m, k); }

  /* ================================================================ modes & tools */
  setMode(m) {
    this.mode = m === 'game' ? 'game' : 'scene';
    this.overlay.style.display = this.mode === 'game' ? '' : 'none';
    if (this.sceneView) { this.sceneView.axisCanvas.style.display = this.mode === 'scene' ? '' : 'none'; this.sceneView.syncGizmo(); }
    this.layoutCanvas(); this.requestRender(); this.pushState();
  }
  setTool(t) { this.tool = t; if (this.sceneView) this.sceneView.setTool(t); this.pushState(); }

  /* ================================================================ selection */
  select(go) {
    if (go && go.$destroyed) go = null;
    this.selected = go; this.selectedAsset = null;
    this.inspector.push(); this.post({ t: 'sel', sid: go ? go.$sid : null, path: null });
    if (this.sceneView) this.sceneView.rebuildSelection(); this.requestRender(); this.pushState();
  }
  selectAsset(f) { this.selected = null; this.selectedAsset = f; if (this.sceneView) this.sceneView.rebuildSelection(); this.inspector.push(); this.post({ t: 'sel', sid: null, path: f.path }); this.pushState(); }
  selectAssetByGuid(g) { const f = this.project.byGuid(g); if (!f) return; this.selectAsset(f); this.post({ t: 'reveal', path: f.path }); }
  refreshInspector() { this.inspector.push(); }
  liveInspector() { const now = performance.now(); if (now - (this.lastLive || 0) > 80) { this.lastLive = now; this.inspector.push(); } }
  refreshAll() { this.pushHier(); this.inspector.push(); if (this.sceneView) { this.sceneView.rebuildSelection(); this.sceneView.rebuildIcons(); } this.pushState(); this.requestRender(); }
  markDirty() { if (this.engine.playing) { this.requestRender(); return; } if (!this.dirty) { this.dirty = true; this.hierDirty = true; } this.pushState(); this.requestRender(); }

  /* ================================================================ undo */
  recordUndo(label) {
    if (this.engine.playing) return;
    const now = Date.now(); if (this.lastUndo && this.lastUndo.label === label && now - this.lastUndo.t < 600) { this.lastUndo.t = now; return; }
    this.lastUndo = { label, t: now };
    this.undoStack.push({ label, data: JSON.stringify(this.engine.serializeScene()), sel: this.selected && this.selected.$sid });
    if (this.undoStack.length > 60) this.undoStack.shift(); this.redoStack = [];
    this.pushState();
  }
  restoreSnapshot(s) { const info = { ...this.engine.sceneInfo }; this.engine.buildSceneNow(JSON.parse(s.data), info); this.selected = s.sel ? this.engine.resolveRef(s.sel) : null; this.markDirty(); this.refreshAll(); this.post({ t: 'sel', sid: this.selected ? this.selected.$sid : null, path: null }); }
  undo() { if (this.engine.playing || !this.undoStack.length) return; const s = this.undoStack.pop(); this.redoStack.push({ label: s.label, data: JSON.stringify(this.engine.serializeScene()), sel: this.selected && this.selected.$sid }); this.lastUndo = null; this.restoreSnapshot(s); toast('Undo ' + s.label); }
  redo() { if (this.engine.playing || !this.redoStack.length) return; const s = this.redoStack.pop(); this.undoStack.push({ label: s.label, data: JSON.stringify(this.engine.serializeScene()), sel: this.selected && this.selected.$sid }); this.lastUndo = null; this.restoreSnapshot(s); toast('Redo ' + s.label); }

  /* ================================================================ GameObjects */
  createGO(kind, parent) {
    const eng = this.engine; this.recordUndo('Create ' + kind);
    let go;
    const place = (g) => { if (!parent && !g.$rect) { const p = this.sceneView.pivot; g.transform.position = this.sceneView.mode2D ? new Vector3(Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10, 0) : new Vector3(Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10, Math.round(-p.z * 10) / 10); } };
    if (PRIMS.includes(kind)) go = eng.createPrimitive(kind);
    else if (kind === 'Empty') go = new GameObject('GameObject');
    else if (kind === 'Camera') { go = new GameObject('Camera'); go.AddComponent(T('Camera')); go.AddComponent(T('AudioListener')); }
    else if (kind.startsWith('Light:')) { const t = kind.slice(6); go = new GameObject(t === 'Directional' ? 'Directional Light' : t === 'Point' ? 'Point Light' : 'Spot Light'); const l = go.AddComponent(T('Light')); l.type = t; if (t === 'Directional') { l.shadows = 'Soft'; go.transform.eulerAngles = new Vector3(50, -30, 0); } }
    else if (kind === 'AudioSource') { go = new GameObject('Audio Source'); go.AddComponent(T('AudioSource')); }
    else if (kind === 'ParticleSystem') { go = new GameObject('Particle System'); go.AddComponent(T('ParticleSystem')); go.transform.localEulerAngles = new Vector3(-90, 0, 0); }
    else if (kind === 'Trail') { go = new GameObject('Trail'); go.AddComponent(T('TrailRenderer')); }
    else if (kind === 'Line') { go = new GameObject('Line'); go.AddComponent(T('LineRenderer')); }
    else if (kind.startsWith('Sprite:')) { go = new GameObject(kind.slice(7)); const sr = go.AddComponent(T('SpriteRenderer')); sr.sprite = Assets.builtinSprite(kind.slice(7)); }
    else if (kind.startsWith('UI:')) go = this.createUI(kind.slice(3), parent);
    if (!go) return null;
    if (parent && !go.transform.parent) go.transform.SetParent(parent.transform, false);
    place(go);
    this.markDirty(); this.select(go); this.sceneView.rebuildIcons(); this.pushHier();
    return go.$sid;
  }
  ensureCanvas() {
    const eng = this.engine;
    let cv = eng.findComponents('Canvas')[0];
    if (!cv) { const g = new GameObject('Canvas'); g.layer = 5; g.AddComponent(T('RectTransform')); cv = g.AddComponent(T('Canvas')); const land = /Landscape/.test(this.project.settings.orientation || ''); cv.referenceResolution = land ? new Vector2(1920, 1080) : new Vector2(1080, 1920); }
    if (!eng.findComponents('EventSystem').length) { const es = new GameObject('EventSystem'); es.AddComponent(T('EventSystem')); es.AddComponent(T('StandaloneInputModule')); }
    return cv.gameObject;
  }
  createUI(kind, parent) {
    if (kind === 'Event System') { const es = new GameObject('EventSystem'); es.AddComponent(T('EventSystem')); es.AddComponent(T('StandaloneInputModule')); return es; }
    const canvasGO = this.ensureCanvas(); if (kind === 'Canvas') return canvasGO;
    const hostGO = parent && parent.GetComponent(T('RectTransform')) ? parent : (this.selected && this.selected.GetComponent(T('RectTransform')) && this.selected.transform.IsChildOf(canvasGO.transform) ? this.selected : canvasGO);
    const make = (name, size) => { const g = new GameObject(name); g.layer = 5; const rt = g.AddComponent(T('RectTransform')); rt.sizeDelta = size; g.transform.SetParent(hostGO.transform, false); return g; };
    const text = (g, str, size, col, align = 'MiddleCenter', tmp = false) => { const t = g.AddComponent(T(tmp ? 'TextMeshProUGUI' : 'Text')); t.text = str; t.fontSize = size; t.color = col; t.alignment = align; return t; };
    const stretchChild = (g, name) => { const c = new GameObject(name); c.layer = 5; const rt = c.AddComponent(T('RectTransform')); rt.anchorMin = Vector2.zero; rt.anchorMax = Vector2.one; rt.sizeDelta = Vector2.zero; c.transform.SetParent(g.transform, false); return c; };
    switch (kind) {
      case 'Text': { const g = make('Text (Legacy)', new Vector2(520, 120)); text(g, 'New Text', 48, new Color(0.196, 0.196, 0.196, 1), 'UpperLeft'); return g; }
      case 'Text - TextMeshPro': { const g = make('Text (TMP)', new Vector2(520, 120)); text(g, 'New Text', 48, Color.white, 'UpperLeft', true); return g; }
      case 'Image': { const g = make('Image', new Vector2(200, 200)); g.AddComponent(T('Image')); return g; }
      case 'Raw Image': { const g = make('RawImage', new Vector2(200, 200)); g.AddComponent(T('RawImage')); return g; }
      case 'Panel': { const g = make('Panel', Vector2.zero); const rt = g.GetComponent(T('RectTransform')); rt.anchorMin = Vector2.zero; rt.anchorMax = Vector2.one; const im = g.AddComponent(T('Image')); im.color = new Color(1, 1, 1, 0.392); return g; }
      case 'Button': { const g = make('Button', new Vector2(340, 100)); g.AddComponent(T('Image')); g.AddComponent(T('Button')); const t = stretchChild(g, 'Text (Legacy)'); text(t, 'Button', 42, new Color(0.196, 0.196, 0.196, 1)); return g; }
      case 'Slider': { const g = make('Slider', new Vector2(520, 60)); g.AddComponent(T('Slider')); return g; }
      case 'Toggle': { const g = make('Toggle', new Vector2(400, 70)); g.AddComponent(T('Toggle')); const l = stretchChild(g, 'Label'); const rt = l.GetComponent(T('RectTransform')); rt.offsetMin = new Vector2(90, 0); text(l, 'Toggle', 40, new Color(0.196, 0.196, 0.196, 1), 'MiddleLeft'); return g; }
      case 'Input Field': { const g = make('InputField (Legacy)', new Vector2(520, 100)); g.AddComponent(T('Image')); g.AddComponent(T('InputField')); return g; }
      case 'Joystick (Mobile)': { const g = make('Joystick', new Vector2(300, 300)); const rt = g.GetComponent(T('RectTransform')); rt.anchorMin = rt.anchorMax = Vector2.zero; rt.anchoredPosition = new Vector2(230, 230); g.AddComponent(T('Joystick')); return g; }
    }
    return null;
  }
  duplicate() {
    const go = this.selected; if (!go) return; this.recordUndo('Duplicate');
    const copy = this.engine.instantiate(go, { parent: go.transform.parent, worldStays: true });
    copy.name = nextName(go.name, this.siblingsNames(go));
    if (go.$prefabGuid) copy.$prefabGuid = go.$prefabGuid;
    copy.transform.SetSiblingIndex(go.transform.GetSiblingIndex() + 1);
    copy.transform.localPosition = go.transform.localPosition; copy.transform.localRotation = go.transform.localRotation; copy.transform.localScale = go.transform.localScale;
    this.markDirty(); this.select(copy); this.sceneView.rebuildIcons(); this.pushHier();
  }
  siblingsNames(go) { return (go.transform.parent ? go.transform.parent._children.map(t => t.gameObject) : this.engine.roots).map(g => g.name); }
  deleteSelected() { const go = this.selected; if (!go) return; this.recordUndo('Delete'); this.engine.destroyNow(go); this.select(null); this.markDirty(); this.sceneView.rebuildIcons(); this.pushHier(); }
  copySelected() { if (!this.selected) return; const sub = new Set(); this.engine.walk(this.selected, g => sub.add(g)); this.clipboardGO = JSON.stringify(this.engine.serializeGO(this.selected, { mode: 'save', subtree: sub })); toast('Copied ' + this.selected.name); this.pushState(); }
  paste(parent) {
    if (!this.clipboardGO) return; this.recordUndo('Paste');
    const data = JSON.parse(this.clipboardGO); const dctx = this.engine.newDctx({});
    const go = this.engine.buildGO(data, parent ? parent.transform : null, dctx); this.engine.finishBuild([go], dctx);
    this.markDirty(); this.select(go); this.pushHier();
  }
  reparent(sid, targetSid, zone) {
    const go = this.engine.resolveRef(sid); if (!go) return;
    const target = targetSid ? this.engine.resolveRef(targetSid) : null;
    if (target) {
      if (target === go || target.transform.IsChildOf(go.transform)) return;
      this.recordUndo('Reparent');
      if (zone === 'in') go.transform.SetParent(target.transform, true);
      else { const p = target.transform.parent; go.transform.SetParent(p, true); const idx = target.transform.GetSiblingIndex(); const my = go.transform.GetSiblingIndex(); go.transform.SetSiblingIndex(zone === 'above' ? (my < idx ? idx - 1 : idx) : (my < idx ? idx : idx + 1)); }
    } else { this.recordUndo('Unparent'); go.transform.SetParent(null, true); go.transform.SetSiblingIndex(this.engine.roots.length); }
    this.markDirty(); this.refreshAll();
  }

  /* ================================================================ components */
  addComponentList() {
    const cats = {};
    for (const [n, Tp] of ComponentTypes) if (Tp.$menu) { const [cat, label] = Tp.$menu.split('/'); (cats[cat] ||= []).push({ label, value: n }); }
    const scripts = Object.values(this.engine.scriptClasses).filter(C => C.$meta && C.$meta.mono).map(C => ({ label: nicify(C.name), value: 'script:' + C.name }));
    const order = ['Mesh', 'Physics', 'Physics 2D', 'Rendering', 'Effects', 'Audio', 'UI', 'Layout', 'Miscellaneous', 'Navigation'];
    const out = order.filter(o => cats[o]).map(o => ({ name: o, items: cats[o] }));
    for (const [k, v] of Object.entries(cats)) if (!order.includes(k)) out.push({ name: k, items: v });
    out.push({ name: 'Scripts', items: scripts });
    return out;
  }
  async addComponent(v) {
    const go = this.selected; if (!go || !v) return;
    if (v.startsWith('new:')) { const name = (v.slice(4) || await prompt('New Script', 'NewBehaviourScript', 'Class name')); if (name) await this.createScriptAndAdd(go, name.replace(/\W/g, '')); return; }
    this.recordUndo('Add Component');
    const Tp = v.startsWith('script:') ? this.engine.scriptClasses[v.slice(7)] : ComponentTypes.get(v);
    if (!Tp) { toast('Unknown component ' + v, 'err'); return; }
    const c = this.engine.addComponent(go, Tp);
    if (c && (c.constructor.$typeName === 'Light' || c.constructor.$typeName === 'Camera')) this.sceneView.rebuildIcons();
    this.markDirty(); this.inspector.push(); this.sceneView.rebuildSelection();
  }

  /* ================================================================ scenes */
  async confirmSave() {
    if (!this.dirty || this.engine.playing) return true;
    const r = await choose('Scene(s) Have Been Modified', `Do you want to save the changes you made in the scene "${this.engine.sceneInfo.name}"?\n\nYour changes will be lost if you don't save them.`, [{ label: "Don't Save", value: 'no', danger: true }, { label: 'Cancel', value: null }, { label: 'Save', value: 'save', primary: true }]);
    if (!r) return false; if (r === 'save') await this.saveScene(); return true;
  }
  async openScene(path, skipConfirm) {
    if (this.engine.playing) this.stop();
    if (this.prefabMode) await this.closePrefab(true);
    if (!skipConfirm && !(await this.confirmSave())) return;
    const text = await this.project.readText(path); let data;
    try { data = JSON.parse(text); } catch { toast('Could not read scene ' + path, 'err'); return; }
    this.engine.$loading = true;
    try { await this.engine.loadSceneData(data, { name: Assets.baseName(path), path }); } finally { this.engine.$loading = false; }
    this.dirty = false; this.undoStack = []; this.redoStack = [];
    this.project.settings.lastScene = path; this.project.saveSettings();
    this.select(null); this.refreshAll();
  }
  async openSceneDialog() { const it = await pickList('Open Scene', this.project.ofType('Scene').map(f => ({ label: f.path.split('/').pop(), sub: f.path, icon: 'scene', value: f.path }))); if (it && it.value) await this.openScene(it.value); }
  newScene(skip) {
    const go = () => {
      const data = templates()[this.project.settings.is2D ? 1 : 0].make('x').files['Assets/Scenes/SampleScene.unity'];
      this.engine.buildSceneNow(JSON.parse(data), { name: 'Untitled', path: null }); this.dirty = !skip; this.undoStack = []; this.redoStack = []; this.select(null); this.refreshAll();
    };
    if (skip) return go(); return this.confirmSave().then(ok => ok && go());
  }
  async saveScene() {
    if (this.engine.playing) { toast('Exit Play mode to save the scene.'); return; }
    if (this.prefabMode) return this.savePrefab();
    const path = this.engine.sceneInfo.path;
    if (!path) return this.saveSceneAs();
    await this.project.writeText(path, JSON.stringify(this.engine.serializeScene(), null, 1));
    this.dirty = false; this.pushHier(); this.pushState(); toast('Saved ' + path.split('/').pop(), 'ok');
    if (!this.project.settings.scenes.length) { this.project.settings.scenes.push(path); await this.project.saveSettings(); this.pushState(); }
  }
  async saveSceneAs() {
    const n = await prompt('Save Scene As', this.engine.sceneInfo.name === 'Untitled' ? 'New Scene' : this.engine.sceneInfo.name + ' 2', 'Scene name'); if (!n) return;
    const path = await this.project.uniquePath(`Assets/Scenes/${cleanName(n)}.unity`);
    this.engine.sceneInfo = { name: Assets.baseName(path), path, index: 0 };
    await this.project.writeText(path, JSON.stringify(this.engine.serializeScene(), null, 1));
    this.dirty = false; this.project.settings.lastScene = path; await this.project.saveSettings(); await this.afterAssetsChanged(); this.pushHier(); this.pushState();
  }
  addSceneToBuild(path) { const s = this.project.settings.scenes; if (!s.includes(path)) { s.push(path); this.project.saveSettings(); } toast('Added to Scenes In Build'); this.pushState(); }

  /* ================================================================ prefabs */
  async createPrefab(go) {
    const sub = new Set(); this.engine.walk(go, g => sub.add(g));
    const data = this.engine.serializeGO(go, { mode: 'save', subtree: sub }); delete data.prefab;
    await fs.mkdirs(this.project.p('Assets/Prefabs')); await this.project.register('Assets/Prefabs', true);
    const f = await this.project.createFile(`Assets/Prefabs/${cleanName(go.name)}.prefab`, JSON.stringify({ root: data }, null, 1));
    go.$prefabGuid = f.guid; this.engine.assets.add({ guid: f.guid, path: f.path, type: 'Prefab', meta: f.meta });
    await this.engine.assets.load(f.guid);
    this.markDirty(); this.refreshAll(); this.pushFiles(); toast('Prefab created: ' + f.path, 'ok');
  }
  async instantiateAsset(f) {
    const eng = this.engine; const o = await eng.assets.load(f.guid); if (!o) { toast('Could not load ' + f.path, 'err'); return; }
    this.recordUndo('Instantiate');
    let data; if (f.type === 'Prefab') { await eng.assets.preloadDeep(o.$prefabData); data = JSON.parse(JSON.stringify(o.$prefabData.root)); } else data = modelGOData(o, f.guid);
    const dctx = eng.newDctx({}); const go = eng.buildGO(data, null, dctx); eng.finishBuild([go], dctx);
    if (f.type === 'Prefab') go.$prefabGuid = f.guid;
    const p = this.sceneView.pivot; if (!go.$rect) go.transform.position = new Vector3(p.x, p.y, -p.z);
    this.markDirty(); this.select(go); this.sceneView.rebuildIcons(); this.pushHier();
  }
  async openPrefab(guid) {
    if (this.engine.playing) { toast('Exit Play mode first.'); return; }
    const f = this.project.byGuid(guid); if (!f) return;
    const o = await this.engine.assets.load(guid); await this.engine.assets.preloadDeep(o.$prefabData);
    if (!this.prefabMode) this.prefabReturn = { data: this.engine.serializeScene(), info: { ...this.engine.sceneInfo }, dirty: this.dirty };
    this.prefabMode = { guid, name: Assets.baseName(f.path), path: f.path };
    this.engine.buildSceneNow({ objects: [o.$prefabData.root], lighting: DEFAULT_LIGHTING }, { name: this.prefabMode.name, path: null });
    this.undoStack = []; this.redoStack = []; this.select(this.engine.roots[0]); this.refreshAll(); this.sceneView.frame(this.engine.roots[0]);
  }
  async savePrefab() {
    const pm = this.prefabMode; if (!pm) return; const root = this.engine.roots[0]; if (!root) return;
    const sub = new Set(); this.engine.walk(root, g => sub.add(g));
    const data = this.engine.serializeGO(root, { mode: 'save', subtree: sub }); delete data.prefab;
    await this.project.writeText(pm.path, JSON.stringify({ root: data }, null, 1));
    this.engine.assets.invalidate(pm.guid); this.engine.invalidatePrefab(pm.guid); await this.engine.assets.load(pm.guid);
    toast('Prefab saved', 'ok');
  }
  async closePrefab(silent) {
    const pm = this.prefabMode; if (!pm) return; await this.savePrefab();
    const ret = this.prefabReturn; this.prefabMode = null; this.prefabReturn = null;
    this.engine.buildSceneNow(ret.data, ret.info); this.dirty = ret.dirty;
    for (const g of this.engine.allObjects()) if (g.$prefabGuid === pm.guid && !g.$destroyed) await this.revertPrefab(g, true);
    this.select(null); this.refreshAll();
  }
  async applyPrefab(go) {
    const guid = go.$prefabGuid; const f = this.project.byGuid(guid); if (!f) return;
    const sub = new Set(); this.engine.walk(go, g => sub.add(g));
    const data = this.engine.serializeGO(go, { mode: 'save', subtree: sub }); delete data.prefab;
    const tr = data.components.find(c => c.type === 'Transform'); if (tr) { tr.p = [0, 0, 0]; tr.r = [0, 0, 0, 1]; delete tr.e; }
    await this.project.writeText(f.path, JSON.stringify({ root: data }, null, 1));
    this.engine.assets.invalidate(guid); this.engine.invalidatePrefab(guid); await this.engine.assets.load(guid);
    for (const g of this.engine.allObjects()) if (g !== go && g.$prefabGuid === guid && !g.$destroyed) await this.revertPrefab(g, true);
    this.markDirty(); this.refreshAll(); toast('Applied to prefab', 'ok');
  }
  async revertPrefab(go, quiet) {
    const eng = this.engine; const guid = go.$prefabGuid; const o = await eng.assets.load(guid); if (!o) return;
    await eng.assets.preloadDeep(o.$prefabData);
    if (!quiet) this.recordUndo('Revert');
    const parent = go.transform.parent, idx = go.transform.GetSiblingIndex(), lp = go.transform.localPosition, lr = go.transform.localRotation, active = go.activeSelf;
    const dctx = eng.newDctx({}); const n = eng.buildGO(JSON.parse(JSON.stringify(o.$prefabData.root)), parent, dctx); eng.finishBuild([n], dctx);
    n.$prefabGuid = guid; n.transform.localPosition = lp; n.transform.localRotation = lr; n.SetActive(active);
    n.transform.SetSiblingIndex(idx); const wasSel = this.selected === go; eng.destroyNow(go);
    if (wasSel) this.selected = n;
    if (!quiet) { this.markDirty(); this.refreshAll(); }
  }

  /* ================================================================ scripts */
  apiNames() { return Object.keys(this.engine.U).filter(k => /^[A-Z]/.test(k)); }
  async recompile(rebuild = true) {
    const eng = this.engine; const files = await this.project.scriptFiles();
    const snapshot = rebuild && !eng.playing ? eng.serializeScene() : null;
    const res = eng.compileScripts(files);
    this.compileErrors = res.errors.filter(e => !String(e.code).startsWith('UM'));
    const entries = [];
    for (const e of res.errors) entries.push({ type: 'error', msg: `${e.file}(${e.line},${e.col}): error ${e.code}: ${e.message}`, compile: true, file: e.file, line: e.line, stack: '' });
    for (const w of res.warnings || []) entries.push({ type: 'warning', msg: `${w.file}(${w.line},${w.col}): warning ${w.code}: ${w.message}`, compile: true, file: w.file, line: w.line, stack: '' });
    this.logBuf = this.logBuf.filter(e => !e.compile);
    this.post({ t: 'compiled', ok: res.ok, entries: entries.map(e => ({ ...e, time: Date.now() })) });
    if (res.ok && snapshot) { eng.buildSceneNow(snapshot, { ...eng.sceneInfo }); const sel = this.selected && this.selected.$sid; this.selected = sel ? eng.resolveRef(sel) : null; this.refreshAll(); }
    this.pushState();
    return res.ok;
  }
  async openScript(path, line) { if (!this.project.files.has(path)) { toast('File not found: ' + path, 'err'); return; } this.post({ t: 'openScript', path, line: line || 0 }); }
  openScriptByClass(name) { const f = this.project.ofType('MonoScript').find(x => x.path.endsWith('/' + name + '.cs')); if (f) this.openScript(f.path); else toast('Script file for ' + name + ' not found', 'err'); }
  async createScript(folder, name) {
    if (!name || !/^[A-Za-z_]\w*$/.test(name)) { toast('Invalid class name', 'err'); return null; }
    if (this.project.ofType('MonoScript').some(f => f.path.endsWith('/' + name + '.cs'))) { toast(`A script named ${name} already exists`, 'err'); return null; }
    await fs.mkdirs(this.project.p(folder)); if (folder !== 'Assets') await this.project.register(folder, true);
    const f = await this.project.createFile(`${folder}/${name}.cs`, SCRIPT_TEMPLATE(name));
    await this.afterAssetsChanged(true); return f;
  }
  async createScriptAndAdd(go, name) { const f = await this.createScript('Assets/Scripts', name); if (!f) return; const C = this.engine.scriptClasses[name]; const target = this.engine.resolveRef(go.$sid) || go; if (C) { this.recordUndo('Add Component'); this.engine.addComponent(target, C); this.markDirty(); this.select(target); } }
  async renameScriptClass(path, oldName, newName) { const t = await this.project.readText(path); if (t && new RegExp(`class\\s+${oldName}\\b`).test(t)) await this.project.writeText(path, t.replace(new RegExp(`class\\s+${oldName}\\b`), `class ${newName}`)); }

  /* ================================================================ assets */
  async afterAssetsChanged(recompile) { this.engine.assets.setEntries(this.project.assetEntries()); this.assetCache.clear(); if (recompile) await this.recompile(true); this.pushFiles(); this.pushHier(); this.inspector.push(); }
  async refreshAssets() { await this.project.scan(); await this.afterAssetsChanged(true); toast('Assets refreshed'); }
  async reimport(f) { this.engine.assets.invalidate(f.guid); this.engine.assets.add({ guid: f.guid, path: f.path, type: f.type, meta: f.meta }); await this.engine.assets.load(f.guid); const data = this.engine.serializeScene(); await this.engine.assets.preloadDeep(data); this.engine.buildSceneNow(data, { ...this.engine.sceneInfo }); this.assetCache.clear(); this.refreshAll(); }
  async createAsset(kind, folder, name) {
    const P = this.project; let f = null;
    switch (kind) {
      case 'Folder': f = await P.createFolder(folder, name || 'New Folder'); break;
      case 'Script': { const n = name || await prompt('New C# Script', 'NewBehaviourScript', 'Class name'); if (n) f = await this.createScript(folder, n.replace(/\W/g, '')); return f ? f.path : null; }
      case 'Scene': { const data = templates()[P.settings.is2D ? 1 : 0].make('x').files['Assets/Scenes/SampleScene.unity']; f = await P.createFile(`${folder}/${name || 'New Scene'}.unity`, data); break; }
      case 'Material': f = await P.createFile(`${folder}/${name || 'New Material'}.mat`, JSON.stringify({ ...Assets.DEFAULT_MATERIAL_DATA }, null, 2)); break;
      case 'PhysicMaterial': f = await P.createFile(`${folder}/${name || 'New Physic Material'}.physicMaterial`, JSON.stringify({ dynamicFriction: 0.6, staticFriction: 0.6, bounciness: 0 }, null, 2)); break;
      case 'AnimatorController': f = await P.createFile(`${folder}/${name || 'New Animator Controller'}.controller`, JSON.stringify({ parameters: [], states: [], transitions: [], defaultState: '' }, null, 2)); break;
      case 'Text': f = await P.createFile(`${folder}/${name || 'New Text'}.txt`, ''); break;
      default: throw new Error('Unknown asset kind ' + kind);
    }
    await this.afterAssetsChanged(); if (f) this.selectAsset(f);
    return f ? f.path : null;
  }
  async createMaterial(folder, fromTex) {
    const d = { ...Assets.DEFAULT_MATERIAL_DATA, mainTex: fromTex ? fromTex.guid : null };
    const f = await this.project.createFile(`${folder}/${fromTex ? Assets.baseName(fromTex.path) : 'New Material'}.mat`, JSON.stringify(d, null, 2));
    await this.afterAssetsChanged(); this.selectAsset(f); this.post({ t: 'reveal', path: f.path }); return f.path;
  }
  async createSpriteFromTexture(f) {
    f.meta.import = { ...(f.meta.import || {}), textureType: 'Sprite' }; await this.project.writeMeta(f.path);
    this.engine.assets.invalidate(f.guid); this.engine.assets.add({ guid: f.guid, path: f.path, type: f.type, meta: f.meta });
    const tex = await this.engine.assets.load(f.guid); this.recordUndo('Create Sprite');
    const go = new GameObject(Assets.baseName(f.path)); const sr = go.AddComponent(T('SpriteRenderer')); sr.sprite = tex.sprite;
    this.markDirty(); this.select(go); this.pushHier();
  }
  async renameAsset(path, newName) {
    const f = this.project.files.get(path); if (!f) return null;
    const name = path.split('/').pop(); const dot = f.dir ? -1 : name.lastIndexOf('.');
    const base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
    const n = cleanName(newName); if (!n || n === base) return path;
    const res = await this.project.rename(path, path.slice(0, path.length - name.length) + n + ext);
    if (f.type === 'MonoScript') await this.renameScriptClass(res, base, n);
    if (this.engine.sceneInfo.path === path) { this.engine.sceneInfo.path = res; this.engine.sceneInfo.name = Assets.baseName(res); }
    if (this.project.settings.lastScene === path) this.project.settings.lastScene = res;
    await this.afterAssetsChanged(f.type === 'MonoScript'); this.pushState();
    if (this.selectedAsset && this.selectedAsset.path === res) this.selectAsset(this.project.files.get(res));
    return res;
  }
  async moveAsset(path, folder) {
    const f = this.project.files.get(path); if (!f || path === folder || folder.startsWith(path + '/')) return null;
    const res = await this.project.rename(path, folder + '/' + path.split('/').pop());
    if (this.engine.sceneInfo.path === path) this.engine.sceneInfo.path = res;
    await this.afterAssetsChanged(f.type === 'MonoScript'); return res;
  }
  async deleteAssets(paths) {
    let scripts = false;
    for (const p of paths) { const f = this.project.files.get(p); if (!f || p === 'Assets') continue; if (f.type === 'MonoScript' || f.dir) scripts = true; await this.project.remove(p); if (this.selectedAsset && (this.selectedAsset.path === p || this.selectedAsset.path.startsWith(p + '/'))) this.selectedAsset = null; }
    await this.afterAssetsChanged(scripts);
  }
  async openAsset(path) {
    const f = this.project.files.get(path); if (!f) return;
    switch (f.type) {
      case 'Scene': return this.openScene(f.path);
      case 'MonoScript': case 'TextAsset': return this.openScript(f.path);
      case 'Prefab': return this.openPrefab(f.guid);
      case 'Model': return this.instantiateAsset(f);
      case 'AnimatorController': this.post({ t: 'openAnimator', path: f.path }); return;
      default: this.selectAsset(f);
    }
  }

  /* ================================================================ play mode */
  async play() {
    const eng = this.engine; if (eng.playing) return;
    if (this.prefabMode) { toast('Close prefab mode before playing.'); return; }
    if (this.compileErrors.length) { this.log({ type: 'error', msg: 'All compiler errors have to be fixed before you can enter playmode!', stack: '' }); this.flushLogs(); this.post({ t: 'showConsole' }); toast('Fix compile errors first', 'err'); return; }
    if (this.consoleOpts.clearOnPlay) this.clearConsole(false);
    this.selSid = this.selected && this.selected.$sid;
    eng.editSceneInfo = { ...eng.sceneInfo };
    await eng.preloadResources();
    eng.settings = this.project.settings; Time.fixedDeltaTime = this.project.settings.fixedTimestep || 0.02;
    this.setMode('game');
    eng.startPlay();
    Input.attach(this.view); Input.uiBlocks = (e) => !!(e.target && e.target.closest && e.target.closest('.ui-hit'));
    const mc = this.project.settings.mobileControls; if (mc && mc.enabled) this.controls = createMobileControls(this.view, mc);
    this.selected = this.selSid ? eng.resolveRef(this.selSid) : null; this.refreshAll();
  }
  stop() {
    const eng = this.engine; if (!eng.playing) return;
    eng.paused = false; eng.stopPlay(); Input.detach(); resetUIPointers();
    if (this.controls) { this.controls.destroy(); this.controls = null; }
    this.overlay.innerHTML = '';
    for (const c of eng.findComponents('Canvas')) if (c.root && !c.root.parentNode) this.overlay.appendChild(c.root);
    this.selected = this.selSid ? eng.resolveRef(this.selSid) : null;
    this.setMode('scene'); this.refreshAll(); this.post({ t: 'sel', sid: this.selected ? this.selected.$sid : null, path: null });
  }
  setPaused(p) { this.engine.paused = p; this.pushState(); }

  /* ================================================================ build */
  async bundle() {
    if (this.engine.playing) this.stop();
    if (this.prefabMode) await this.closePrefab(true);
    if (this.dirty && this.engine.sceneInfo.path) await this.saveScene();
    const S = this.project.settings;
    if (!S.scenes.length && this.engine.sceneInfo.path) { S.scenes.push(this.engine.sceneInfo.path); await this.project.saveSettings(); }
    const entries = [];
    for (const f of this.project.files.values()) { if (f.dir) continue; const e = { path: f.path, guid: f.guid, meta: f.meta }; if (f.type === 'MonoScript') e.text = await this.project.readText(f.path); entries.push(e); }
    const b = makeBundle(entries, S, Object.keys(this.engine.U));
    if (!b.ok) return { ok: false, errors: b.errors.map(e => `${e.file}(${e.line}): ${e.message}`) };
    const iconFile = S.icon ? this.project.byGuid(S.icon) : null;
    return { ok: true, projectDir: this.project.dir, projectJson: JSON.stringify(b.project), files: b.files, scenes: b.project.settings.scenes, icon: iconFile ? iconFile.path : null,
      packageName: S.packageName, label: S.productName || this.project.name, versionName: String(S.version || '1.0'), versionCode: +S.versionCode || 1, orientation: S.orientation || 'Landscape',
      fileName: cleanName(S.productName || this.project.name).replace(/\s+/g, '_') + '.apk' };
  }
  buildDone(res) { if (res && res.ok) Debug.Log(`Build completed with a result of 'Succeeded' — ${res.publicPath || res.path}`); else this.log({ type: 'error', msg: 'Build failed: ' + (res && res.error || 'unknown error'), stack: '' }); }

  /* ================================================================ app lifecycle */
  async onAppPause(paused) {
    if (paused && this.project && this.dirty && !this.engine.playing && !this.prefabMode && this.engine.sceneInfo.path) { await this.saveScene(); this.autoSaved = true; }
    if (!paused && this.autoSaved) { this.autoSaved = false; toast('Your scene was saved automatically.'); }
  }
}
function cleanName(s) { return String(s ?? '').trim().replace(/[\/\\:*?"<>|]/g, '').slice(0, 60); }
function nextName(name, taken) { const m = /^(.*?)(?: \((\d+)\))?$/.exec(name); const base = m[1]; for (let i = (+m[2] || 0) + 1; ; i++) { const n = `${base} (${i})`; if (!taken.includes(n)) return n; } }

window.__editor = new EditorCore();
