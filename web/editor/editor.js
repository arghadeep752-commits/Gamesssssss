// Uni Mobile editor: Hub + editor window (Scene/Game views, Hierarchy, Inspector, Project, Console),
// play mode, undo, prefabs, scripts, import and APK build.
import { h, icon, showMenu, menuAt, closeMenus, modal, prompt, confirmDlg, choose, toast, longPress, debounce } from './ui-kit.js';
import { fs, isNative, nativeCall } from './fs.js';
import { Project, listProjects, createProject, deleteProject, renameProject, ROOT } from './project.js';
import { templates, newGuid } from './templates.js';
import { Engine, modelGOData, DEFAULT_LIGHTING } from '../engine/engine.js';
import { Input, Time, GameObject, ComponentTypes, Transform, PlayerPrefs, Application, Debug } from '../engine/core.js';
import * as Assets from '../engine/assets.js';
import { Vector3, Vector2, Quaternion, Color } from '../engine/math.js';
import { SceneView } from './sceneview.js';
import { Inspector } from './inspector.js';
import { Hierarchy, ProjectWindow, Console } from './panels.js';
import { CodeEditor } from './codeeditor.js';
import * as D from './dialogs.js';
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

class Editor {
  constructor() {
    this.prefs = Object.assign({ cameraPreview: true, maximizeOnPlay: false, stats: false, viewH: 45, sideW: 42 }, JSON.parse(localStorage.getItem('uni.editor.prefs') || '{}'));
    this.mode = 'scene'; this.selected = null; this.dirty = false; this.undoStack = []; this.redoStack = []; this.activeDock = 'hierarchy'; this.compileErrors = []; this.gameAspect = 9 / 16;
    this.code = new CodeEditor(this);
    window.__uniBack = () => this.onBack();
    window.__uniPause = (p) => this.onAppPause(p);
    window.addEventListener('keydown', (e) => this.onKey(e));
    window.addEventListener('error', (e) => { if (this.console) this.console.add({ type: 'error', msg: 'Editor error: ' + e.message, stack: '' }); });
  }
  savePrefs() { localStorage.setItem('uni.editor.prefs', JSON.stringify(this.prefs)); }

  /* ================================================================ HUB */
  async showHub() {
    document.body.innerHTML = '';
    const list = h('div');
    const hub = h('div', { id: 'hub' },
      h('div', { class: 'hub-top' }, h('span', { class: 'hub-logo', html: logoSvg() }), h('div', {}, h('div', { class: 'hub-title' }, 'Uni Mobile Hub'), h('div', { class: 'hub-sub' }, 'Unofficial fan-made mobile game engine')), h('div', { class: 'grow' }), h('button', { class: 'icon-btn', html: icon('more'), onclick: (e) => menuAt(e.currentTarget, [{ label: 'Scripting Reference', action: () => D.scriptingReference() }, { label: 'About Uni Mobile', action: () => D.about() }]) })),
      h('div', { class: 'hub-body' },
        h('div', { class: 'hub-actions' }, h('button', { class: 'btn primary', html: icon('plus') + ' New project', onclick: () => this.newProjectDialog() }), isNative ? h('button', { class: 'btn', html: icon('import') + ' Import project (.zip)', onclick: () => this.importProjectZip() }) : null),
        h('div', { class: 'hub-h' }, 'Projects'), list),
      h('div', { class: 'hub-foot' }, 'Not affiliated with Unity Technologies.'));
    document.body.appendChild(hub);
    const projects = await listProjects();
    if (!projects.length) list.appendChild(h('div', { class: 'insp-msg' }, 'No projects yet. Tap "New project" to start — try the Roll-a-Ball sample!'));
    for (const p of projects) {
      const row = h('div', { class: 'proj', onclick: () => this.openProject(p.name) }, h('div', { class: 'proj-ic', html: icon('hub') }), h('div', { class: 'grow' }, h('div', { class: 'proj-name' }, p.name), h('div', { class: 'proj-meta' }, `${p.settings.template === '2d' ? '2D' : '3D'} • ${p.modified ? new Date(p.modified).toLocaleString() : ''}`)),
        h('button', { class: 'icon-btn', html: icon('more'), onclick: (e) => { e.stopPropagation(); menuAt(e.currentTarget, this.projectMenu(p.name)); } }));
      longPress(row, (e) => showMenu(this.projectMenu(p.name), e.clientX, e.clientY, { title: p.name }));
      list.appendChild(row);
    }
  }
  projectMenu(name) {
    return [
      { label: 'Open', action: () => this.openProject(name) },
      { label: 'Rename', action: async () => { const n = await prompt('Rename project', name); if (n && n !== name) { await renameProject(name, cleanName(n)); this.showHub(); } } },
      isNative ? { label: 'Export as .zip', action: async () => { toast('Exporting…'); const r = await nativeCall('exportProjectZip', [`${ROOT}/${name}`, name]); if (r && r.ok) this.fileDone('Project exported', r.path, r.publicPath, 'application/zip'); else toast('Export failed: ' + (r && r.error), 'err'); } } : null,
      { label: 'Delete', action: async () => { if (await confirmDlg('Delete project', `Delete "${name}" and all its files? This cannot be undone.`, 'Delete', true)) { await deleteProject(name); this.showHub(); } } },
    ];
  }
  async newProjectDialog() {
    let chosen = 'rollaball';
    const name = h('input', { class: 'inp', value: 'My project' });
    const tpls = h('div', { class: 'tpls' });
    const render = () => { tpls.innerHTML = ''; for (const t of templates()) tpls.appendChild(h('div', { class: 'tpl' + (t.id === chosen ? ' on' : ''), onclick: () => { chosen = t.id; if (/^My project/.test(name.value) || templates().some(x => name.value === x.name)) name.value = t.id === 'rollaball' ? 'Roll-a-Ball' : 'My project'; render(); } }, h('div', { class: 'tpl-art', html: icon(t.id === '2d' ? 'texture' : t.id === 'rollaball' ? 'material' : 'cube') }), h('div', { class: 'tpl-name' }, t.name), h('div', { class: 'tpl-desc' }, t.desc))); };
    name.value = 'Roll-a-Ball'; render();
    const r = await modal('New project', h('div', { class: 'col' }, h('div', { class: 'lbl' }, 'Templates'), tpls, h('div', { class: 'lbl' }, 'Project name'), name), [{ label: 'Cancel', value: null }, { label: 'Create project', primary: true, value: 'ok' }], { wide: true });
    if (r !== 'ok') return;
    const n = cleanName(name.value) || 'My project';
    try { let final = n; const existing = (await listProjects()).map(p => p.name); for (let i = 1; existing.includes(final); i++) final = `${n} ${i}`; await createProject(final, chosen); await this.openProject(final); }
    catch (e) { toast(e.message, 'err'); }
  }
  async importProjectZip() { const r = await nativeCall('importProjectZip', [ROOT]); if (r && r.ok) { toast('Imported ' + r.name, 'ok'); this.showHub(); } else if (r && r.error) toast(r.error, 'err'); }

  /* ================================================================ EDITOR WINDOW */
  async openProject(name) {
    const P = this.project = new Project(name);
    document.body.innerHTML = '';
    document.body.appendChild(h('div', { class: 'view-msg', style: { position: 'fixed' } }, 'Opening ' + name + '…'));
    await P.load();
    const S = P.settings;
    Object.assign(S, Object.assign({ tags: ['Untagged', 'Respawn', 'Finish', 'EditorOnly', 'MainCamera', 'Player', 'GameController'], layers: ['Default', 'TransparentFX', 'Ignore Raycast', '', 'Water', 'UI', '', ''], gravity: [0, -9.81, 0], scenes: [], quality: 'High', mobileControls: { enabled: false, joystick: true, look: false, buttons: [] } }, S));
    this.buildLayout();
    if (!this.engine) this.engine = new Engine({ canvas: this.canvas, overlay: this.overlay, mode: 'editor', provider: P.provider(), settings: S, preserveDrawingBuffer: true });
    const eng = this.engine;
    eng.canvas = this.canvas; eng.overlay = this.overlay;
    eng.assets = new Assets.AssetDB(P.provider()); eng.assets.setEntries(P.assetEntries());
    eng.settings = S; eng.prefabTemplates.clear();
    Application.isEditor = true; Application.productName = S.productName; Application.companyName = S.companyName;
    PlayerPrefs.prefix = 'uni.prefs.' + (S.companyName + '.' + S.productName).replace(/\s+/g, '_') + '.';
    eng.listeners = {};
    eng.on('log', (l) => this.console.add(l));
    eng.on('changed', (k) => { if (k === 'hierarchy' || k === 'active' || k === 'scene') this.hierDirty = true; });
    eng.on('quit', () => { if (eng.playing) this.stop(); });
    this.sceneView = new SceneView(this, this.viewHost);
    this.inspector = new Inspector(this, this.dockBodies.inspector);
    this.hierarchy = new Hierarchy(this, this.dockBodies.hierarchy);
    this.projectWin = new ProjectWindow(this, this.dockBodies.project);
    this.console = new Console(this, this.dockBodies.console);
    await this.recompile(false);
    const scene = (S.lastScene && P.files.has(S.lastScene)) ? S.lastScene : (S.scenes || []).find(s => P.files.has(s)) || (P.ofType('Scene')[0] || {}).path;
    if (scene) await this.openScene(scene, true); else this.newScene(true);
    this.setDock(this.activeDock); this.projectWin.render(); this.setMode('scene'); this.setTool(this.tool);
    if (!this.looping) { this.looping = true; this.last = performance.now(); requestAnimationFrame((t) => this.loop(t)); }
  }
  buildLayout() {
    document.body.innerHTML = '';
    const tool = (name, title) => h('button', { class: 'icon-btn' + (this.tool === name ? ' on' : ''), html: icon(name === 'rect' ? 'rect' : name), title, onclick: () => this.setTool(name) });
    this.tool = this.tool || 'move';
    this.playBtn = h('button', { class: 'icon-btn', html: icon('play'), title: 'Play', onclick: () => this.engine.playing ? this.stop() : this.play() });
    this.pauseBtn = h('button', { class: 'icon-btn', html: icon('pause'), title: 'Pause', onclick: () => this.setPaused(!this.engine.paused) });
    this.stepBtn = h('button', { class: 'icon-btn', html: icon('step'), title: 'Step', onclick: () => { if (this.engine.playing) { this.setPaused(true); this.engine.stepOnce = true; } } });
    this.spaceBtn = h('button', { class: 'btn small', onclick: () => { const g = this.sceneView.space !== 'global'; this.sceneView.setSpace(g ? 'global' : 'local'); this.spaceBtn.textContent = g ? 'Global' : 'Local'; } }, 'Local');
    this.titleEl = h('span', { class: 'tb-title' });
    this.toolsGroup = h('div', { class: 'tb-group' }, tool('hand', 'View'), tool('move', 'Move'), tool('rotate', 'Rotate'), tool('scale', 'Scale'));
    const toolbar = h('div', { id: 'toolbar' },
      h('button', { class: 'icon-btn', html: icon('menu'), onclick: (e) => menuAt(e.currentTarget, this.mainMenu()) }), this.toolsGroup, this.spaceBtn,
      h('div', { class: 'tb-play' }, this.playBtn, this.pauseBtn, this.stepBtn),
      h('button', { class: 'icon-btn', html: icon('undo'), title: 'Undo', onclick: () => this.undo() }), h('button', { class: 'icon-btn', html: icon('redo'), title: 'Redo', onclick: () => this.redo() }),
      h('button', { class: 'icon-btn', html: icon('save'), title: 'Save', onclick: () => this.saveScene() }), h('button', { class: 'icon-btn', html: icon('build'), title: 'Build', onclick: () => D.buildSettings(this) }));
    // view panel
    this.viewTabs = { scene: h('div', { class: 'tab on', html: icon('grid') + 'Scene', onclick: () => this.setMode('scene') }), game: h('div', { class: 'tab', html: icon('play') + 'Game', onclick: () => this.setMode('game') }) };
    this.twoDBtn = h('button', { class: 'btn small', onclick: () => { this.sceneView.set2D(!this.sceneView.mode2D); this.twoDBtn.classList.toggle('primary', this.sceneView.mode2D); } }, '2D');
    this.aspectSel = h('select', { class: 'sel', onchange: () => { this.prefs.aspect = this.aspectSel.value; this.savePrefs(); } }, ...[['free', 'Free Aspect'], ['9:16', '9:16 Portrait'], ['16:9', '16:9 Landscape'], ['9:19.5', '9:19.5 Phone'], ['19.5:9', '19.5:9 Phone'], ['3:4', '3:4'], ['4:3', '4:3']].map(([v, l]) => h('option', { value: v, selected: (this.prefs.aspect || 'free') === v }, l)));
    this.maxBtn = h('button', { class: 'btn small' + (this.prefs.maximizeOnPlay ? ' primary' : ''), onclick: () => { this.prefs.maximizeOnPlay = !this.prefs.maximizeOnPlay; this.maxBtn.classList.toggle('primary', this.prefs.maximizeOnPlay); this.savePrefs(); } }, 'Maximize On Play');
    this.statsBtn = h('button', { class: 'btn small' + (this.prefs.stats ? ' primary' : ''), onclick: () => { this.prefs.stats = !this.prefs.stats; this.statsBtn.classList.toggle('primary', this.prefs.stats); this.savePrefs(); } }, 'Stats');
    this.sceneBar = h('div', { class: 'view-bar' }, this.twoDBtn, h('button', { class: 'btn small', onclick: () => this.frameSelected() }, 'Frame'), h('button', { class: 'btn small', onclick: () => D.lightingWindow(this) }, 'Lighting'), h('div', { class: 'grow' }), h('span', { class: 'lbl' }, 'Persp/Iso: tap gizmo center'));
    this.gameBar = h('div', { class: 'view-bar hidden' }, this.aspectSel, this.maxBtn, this.statsBtn);
    this.canvas = h('canvas', { class: 'main-canvas' }); this.overlay = h('div', { id: 'overlay' });
    this.noCam = h('div', { class: 'view-msg hidden' }, 'Display 1\nNo cameras rendering');
    this.statsEl = h('div', { class: 'stats hidden' });
    this.viewHost = h('div', { class: 'view-host' }, this.canvas, this.overlay, this.noCam, this.statsEl);
    const viewPanel = h('div', { id: 'viewPanel', class: 'panel' }, h('div', { class: 'tabs' }, this.viewTabs.scene, this.viewTabs.game, h('div', { class: 'tabs-fill' })), this.sceneBar, this.gameBar, this.viewHost);
    // dock
    const docks = [['hierarchy', 'Hierarchy', 'menu'], ['inspector', 'Inspector', 'settings'], ['project', 'Project', 'folder'], ['console', 'Console', 'info']];
    this.dockTabs = {}; this.dockBodies = {};
    const dockTabs = h('div', { class: 'tabs' });
    const dockPanel = h('div', { id: 'dockPanel', class: 'panel' }, dockTabs);
    for (const [k, l, ic] of docks) { this.dockTabs[k] = h('div', { class: 'tab', html: icon(ic) + l, onclick: () => this.setDock(k) }); dockTabs.appendChild(this.dockTabs[k]); this.dockBodies[k] = h('div', { class: 'panel-body hidden', style: { display: 'flex', flexDirection: 'column' } }); dockPanel.appendChild(this.dockBodies[k]); }
    this.dockBodies.inspector.style.display = ''; this.dockBodies.inspector.style.overflow = 'auto';
    const splitter = h('div', { id: 'splitter' });
    this.statusEl = h('div', { id: 'status' }, h('span', { class: 'st-msg' }, 'Ready'));
    this.statusEl.addEventListener('click', () => this.setDock('console'));
    this.root = h('div', { id: 'editor' }, toolbar, viewPanel, splitter, dockPanel, this.statusEl);
    document.body.appendChild(this.root);
    this.bindSplitter(splitter);
    const orient = () => { const land = window.innerWidth > window.innerHeight * 1.1; this.root.classList.toggle('landscape', land); this.root.style.setProperty('--viewH', this.prefs.viewH + '%'); this.root.style.setProperty('--sideW', this.prefs.sideW + '%'); };
    window.addEventListener('resize', orient); orient();
  }
  bindSplitter(sp) {
    let on = false;
    sp.addEventListener('pointerdown', (e) => { on = true; sp.setPointerCapture(e.pointerId); });
    sp.addEventListener('pointermove', (e) => {
      if (!on) return; const land = this.root.classList.contains('landscape');
      if (land) { this.prefs.sideW = Math.max(25, Math.min(70, 100 - e.clientX / window.innerWidth * 100)); this.root.style.setProperty('--sideW', this.prefs.sideW + '%'); }
      else { this.prefs.viewH = Math.max(18, Math.min(80, (e.clientY - 40) / window.innerHeight * 100)); this.root.style.setProperty('--viewH', this.prefs.viewH + '%'); }
    });
    sp.addEventListener('pointerup', () => { on = false; this.savePrefs(); });
  }
  setDock(k) {
    this.activeDock = k;
    for (const [n, t] of Object.entries(this.dockTabs)) { t.classList.toggle('on', n === k); this.dockBodies[n].classList.toggle('hidden', n !== k); }
    if (k === 'console') this.console.render(); if (k === 'project') this.projectWin.render(); if (k === 'hierarchy') this.hierarchy.render(); if (k === 'inspector') this.inspector.refresh();
  }
  setMode(m) {
    this.mode = m; closeMenus();
    this.viewTabs.scene.classList.toggle('on', m === 'scene'); this.viewTabs.game.classList.toggle('on', m === 'game');
    this.sceneBar.classList.toggle('hidden', m !== 'scene'); this.gameBar.classList.toggle('hidden', m !== 'game');
    this.overlay.style.display = m === 'game' ? '' : 'none'; this.sceneView.axisCanvas.style.display = m === 'scene' ? '' : 'none';
    this.sceneView.syncGizmo(); this.layoutCanvas();
  }
  setTool(t) { this.tool = t; this.toolsGroup.querySelectorAll('.icon-btn').forEach((b, i) => b.classList.toggle('on', ['hand', 'move', 'rotate', 'scale'][i] === t)); this.sceneView.setTool(t); }
  layoutCanvas() {
    const host = this.viewHost; const W = host.clientWidth, H = host.clientHeight;
    let x = 0, y = 0, w = W, hh = H;
    if (this.mode === 'game' && (this.prefs.aspect || 'free') !== 'free' && !this.maximized) {
      const [a, b] = this.prefs.aspect.split(':').map(Number); const r = a / b;
      if (W / H > r) { w = H * r; x = (W - w) / 2; } else { hh = W / r; y = (H - hh) / 2; }
    }
    for (const el of [this.canvas, this.overlay]) Object.assign(el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: hh + 'px', right: 'auto', bottom: 'auto' });
    this.gameAspect = this.mode === 'game' ? w / Math.max(1, hh) : (this.prefs.aspect && this.prefs.aspect !== 'free' ? eval(this.prefs.aspect.replace(':', '/')) : 9 / 16);
    return { w, h: hh };
  }

  /* ================================================================ main loop */
  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    if (document.hidden || !this.engine || !this.project || !this.sceneView) { this.last = now; return; }
    const eng = this.engine; const dt = Math.min(0.1, (now - this.last) / 1000);
    if (!eng.playing && dt < 1 / 40 && !this.forceRender) return;
    this.last = now; this.forceRender = false;
    try {
      eng.frame(dt);
      const { w, h: hh } = this.layoutCanvas();
      if (this.mode === 'scene') { this.sceneView.render(); this.noCam.classList.add('hidden'); }
      else { eng.resize(w, hh); const ok = eng.renderGame(); this.noCam.classList.toggle('hidden', ok); for (const c of eng.findComponents('Canvas')) c.editorUpdate && !eng.playing && c.editorUpdate(); }
      eng.endOfFrame();
    } catch (e) { console.error(e); if (!this.loopErr) { this.loopErr = true; this.console.add({ type: 'error', msg: 'Render error: ' + e.message, stack: e.stack }); } }
    // UI refresh throttles
    const t = now; if (!this.lastUi || t - this.lastUi > 250) {
      this.lastUi = t; this.console.tick();
      if (this.hierDirty && this.activeDock === 'hierarchy') { this.hierDirty = false; this.hierarchy.render(); }
      if (eng.playing && this.activeDock === 'inspector') this.inspector.live();
      if (this.prefs.stats && this.mode === 'game') { const info = eng.renderer.info; this.statsEl.classList.remove('hidden'); this.statsEl.textContent = `FPS: ${(1 / Math.max(dt, 1e-3)).toFixed(0)}  (${(dt * 1000).toFixed(1)} ms)\nDraw calls: ${info.render.calls}\nTris: ${info.render.triangles}\nGameObjects: ${eng.gos.size}\nScreen: ${eng.U.Screen.width}x${eng.U.Screen.height}`; } else this.statsEl.classList.add('hidden');
    }
  }
  requestRender() { this.forceRender = true; }

  /* ================================================================ menus */
  mainMenu() {
    const eng = this.engine;
    return [
      { label: 'File', sub: [
        { label: 'New Scene', action: () => this.newScene() }, { label: 'Open Scene...', action: () => this.openSceneDialog() },
        { label: 'Save', shortcut: 'Ctrl+S', action: () => this.saveScene() }, { label: 'Save As...', action: () => this.saveSceneAs() }, { sep: true },
        { label: 'Build Settings...', action: () => D.buildSettings(this) }, { label: 'Build And Run', action: () => this.build(true) }, { sep: true },
        { label: 'Close Project (Hub)', action: () => this.closeProject() }] },
      { label: 'Edit', sub: [
        { label: 'Undo', shortcut: 'Ctrl+Z', disabled: !this.undoStack.length, action: () => this.undo() }, { label: 'Redo', shortcut: 'Ctrl+Y', disabled: !this.redoStack.length, action: () => this.redo() }, { sep: true },
        { label: 'Duplicate', shortcut: 'Ctrl+D', disabled: !this.selected, action: () => this.duplicate() }, { label: 'Delete', shortcut: 'Del', disabled: !this.selected, action: () => this.deleteSelected() },
        { label: 'Copy', disabled: !this.selected, action: () => this.copySelected() }, { label: 'Paste', disabled: !this.clipboardGO, action: () => this.paste(null) }, { label: 'Frame Selected', shortcut: 'F', action: () => this.frameSelected() }, { sep: true },
        { label: 'Play', shortcut: 'Ctrl+P', action: () => eng.playing ? this.stop() : this.play() }, { label: 'Pause', action: () => this.setPaused(!eng.paused) }, { sep: true },
        { label: 'Project Settings...', action: () => D.projectSettings(this) }] },
      { label: 'Assets', sub: [{ label: 'Create', sub: () => this.projectWin.createMenu() }, { label: 'Import New Asset...', action: () => this.importAssets(this.projectWin.folder) }, { label: 'Refresh', action: () => this.refreshAssets() }, { label: 'Recompile Scripts', action: () => this.recompile(true) }] },
      { label: 'GameObject', sub: () => [...this.createMenu(null), { sep: true }, { label: 'Align With View', disabled: !this.selected, action: () => { this.recordUndo('Align'); this.sceneView.alignWithView(this.selected); this.markDirty(); this.refreshInspector(); } }, { label: 'Move To View', disabled: !this.selected, action: () => { this.recordUndo('Move'); const p = this.sceneView.pivot; this.selected.transform.position = new Vector3(p.x, p.y, -p.z); this.markDirty(); this.refreshInspector(); } }] },
      { label: 'Component', sub: [{ label: 'Add...', disabled: !this.selected, action: () => this.inspector.addComponentDialog(this.selected) }] },
      { label: 'Window', sub: [{ label: 'Scene', action: () => this.setMode('scene') }, { label: 'Game', action: () => this.setMode('game') }, { label: 'Hierarchy', action: () => this.setDock('hierarchy') }, { label: 'Inspector', action: () => this.setDock('inspector') }, { label: 'Project', action: () => this.setDock('project') }, { label: 'Console', action: () => this.setDock('console') }, { sep: true }, { label: 'Rendering › Lighting', action: () => D.lightingWindow(this) }, { label: 'Animation › Animator', action: async () => { const c = this.project.ofType('AnimatorController')[0]; if (c) this.openAnimator(c); else toast('Create an Animator Controller in the Project window first.'); } }] },
      { label: 'Help', sub: [{ label: 'Scripting Reference', action: () => D.scriptingReference() }, { label: 'About Uni Mobile', action: () => D.about() }] },
    ];
  }
  createMenu(parent) {
    const c = (kind) => () => this.createGO(kind, parent);
    return [
      { label: 'Create Empty', action: c('Empty') },
      { label: '3D Object', sub: ['Cube', 'Sphere', 'Capsule', 'Cylinder', 'Plane', 'Quad'].map(n => ({ label: n, action: c(n) })) },
      { label: '2D Object', sub: [{ label: 'Sprites › Square', action: c('Sprite:Square') }, { label: 'Sprites › Circle', action: c('Sprite:Circle') }, { label: 'Sprites › Triangle', action: c('Sprite:Triangle') }] },
      { label: 'Effects', sub: [{ label: 'Particle System', action: c('ParticleSystem') }, { label: 'Trail', action: c('Trail') }, { label: 'Line', action: c('Line') }] },
      { label: 'Light', sub: [{ label: 'Directional Light', action: c('Light:Directional') }, { label: 'Point Light', action: c('Light:Point') }, { label: 'Spotlight', action: c('Light:Spot') }] },
      { label: 'Audio', sub: [{ label: 'Audio Source', action: c('AudioSource') }] },
      { label: 'UI', sub: ['Text', 'Text - TextMeshPro', 'Image', 'Raw Image', 'Button', 'Slider', 'Toggle', 'Input Field', 'Panel', 'Joystick (Mobile)', 'Canvas', 'Event System'].map(n => ({ label: n, action: c('UI:' + n) })) },
      { label: 'Camera', action: c('Camera') },
    ];
  }

  /* ================================================================ selection & refresh */
  select(go) {
    if (go && go.$destroyed) go = null;
    this.selected = go; this.selectedAsset = null;
    this.inspector.show(go); this.hierarchy.scrollToSel = true; this.hierarchy.render(); this.sceneView.rebuildSelection(); this.requestRender();
    if (go && this.activeDock === 'project') this.setDock('inspector');
  }
  selectAsset(f) { this.selected = null; this.selectedAsset = f; this.sceneView.rebuildSelection(); this.inspector.show({ asset: f }); }
  selectAssetByGuid(g) { const f = this.project.byGuid(g); if (!f) return; this.projectWin.folder = f.path.replace(/\/[^/]+$/, ''); this.projectWin.selected = f.path; this.setDock('project'); this.selectAsset(f); }
  refreshInspector() { this.inspector.refresh(); }
  liveInspector() { const now = performance.now(); if (now - (this.lastLive || 0) > 80) { this.lastLive = now; this.inspector.live(); } }
  refreshAll() { this.hierarchy.render(); this.inspector.refresh(); this.sceneView.rebuildSelection(); this.sceneView.rebuildIcons(); this.updateTitle(); this.requestRender(); }
  markDirty() { if (this.engine.playing) return; if (!this.dirty) { this.dirty = true; this.updateTitle(); this.hierarchy.render(); } this.requestRender(); }
  updateTitle() { this.titleEl.textContent = (this.engine.sceneInfo.name || '') + (this.dirty ? '*' : ''); }
  updateStatus(e) {
    const el = this.statusEl; el.innerHTML = '';
    const errs = this.compileErrors.length;
    const last = e || this.console.entries[this.console.entries.length - 1];
    if (last) el.appendChild(h('span', { html: icon(last.type === 'error' ? 'error' : last.type === 'warning' ? 'warn' : 'info') }));
    el.appendChild(h('span', { class: 'st-msg ' + (last ? (last.type === 'error' ? 'err' : last.type === 'warning' ? 'warn' : '') : '') }, last ? last.msg.split('\n')[0] : 'Ready'));
    if (errs) el.appendChild(h('span', { class: 'err' }, `${errs} compile error${errs > 1 ? 's' : ''}`));
  }

  /* ================================================================ undo */
  recordUndo(label) {
    if (this.engine.playing) return;
    const now = Date.now(); if (this.lastUndo && this.lastUndo.label === label && now - this.lastUndo.t < 600) { this.lastUndo.t = now; return; }
    this.lastUndo = { label, t: now };
    this.undoStack.push({ label, data: JSON.stringify(this.engine.serializeScene()), sel: this.selected && this.selected.$sid });
    if (this.undoStack.length > 60) this.undoStack.shift(); this.redoStack = [];
  }
  restoreSnapshot(s) { const info = { ...this.engine.sceneInfo }; this.engine.buildSceneNow(JSON.parse(s.data), info); this.select(s.sel ? this.engine.resolveRef(s.sel) : null); this.markDirty(); this.refreshAll(); }
  undo() { if (this.engine.playing || !this.undoStack.length) return; const s = this.undoStack.pop(); this.redoStack.push({ label: s.label, data: JSON.stringify(this.engine.serializeScene()), sel: this.selected && this.selected.$sid }); this.lastUndo = null; this.restoreSnapshot(s); toast('Undo ' + s.label); }
  redo() { if (this.engine.playing || !this.redoStack.length) return; const s = this.redoStack.pop(); this.undoStack.push({ label: s.label, data: JSON.stringify(this.engine.serializeScene()), sel: this.selected && this.selected.$sid }); this.lastUndo = null; this.restoreSnapshot(s); toast('Redo ' + s.label); }

  /* ================================================================ GameObjects */
  createGO(kind, parent) {
    const eng = this.engine; this.recordUndo('Create');
    let go;
    const place = (g) => { if (!parent && !g.$rect) { const p = this.sceneView.pivot; g.transform.position = this.sceneView.mode2D ? new Vector3(Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10, 0) : new Vector3(Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10, Math.round(-p.z * 10) / 10); } };
    if (['Cube', 'Sphere', 'Capsule', 'Cylinder', 'Plane', 'Quad'].includes(kind)) { go = eng.createPrimitive(kind); }
    else if (kind === 'Empty') go = new GameObject('GameObject');
    else if (kind === 'Camera') { go = new GameObject('Camera'); go.AddComponent(T('Camera')); go.AddComponent(T('AudioListener')); }
    else if (kind.startsWith('Light:')) { const t = kind.slice(6); go = new GameObject(t === 'Directional' ? 'Directional Light' : t === 'Point' ? 'Point Light' : 'Spot Light'); const l = go.AddComponent(T('Light')); l.type = t; if (t === 'Directional') { l.shadows = 'Soft'; go.transform.eulerAngles = new Vector3(50, -30, 0); } }
    else if (kind === 'AudioSource') { go = new GameObject('Audio Source'); go.AddComponent(T('AudioSource')); }
    else if (kind === 'ParticleSystem') { go = new GameObject('Particle System'); go.AddComponent(T('ParticleSystem')); go.transform.localEulerAngles = new Vector3(-90, 0, 0); }
    else if (kind === 'Trail') { go = new GameObject('Trail'); go.AddComponent(T('TrailRenderer')); }
    else if (kind === 'Line') { go = new GameObject('Line'); go.AddComponent(T('LineRenderer')); }
    else if (kind.startsWith('Sprite:')) { go = new GameObject(kind.slice(7)); const sr = go.AddComponent(T('SpriteRenderer')); sr.sprite = Assets.builtinSprite(kind.slice(7)); }
    else if (kind.startsWith('UI:')) go = this.createUI(kind.slice(3), parent);
    if (!go) return;
    if (parent && !go.transform.parent) go.transform.SetParent(parent.transform, false);
    place(go);
    this.markDirty(); this.select(go); this.sceneView.rebuildIcons(); this.setDock('hierarchy');
    return go;
  }
  ensureCanvas() {
    const eng = this.engine;
    let cv = eng.findComponents('Canvas')[0];
    if (!cv) { const g = new GameObject('Canvas'); g.layer = 5; g.AddComponent(T('RectTransform')); cv = g.AddComponent(T('Canvas')); cv.referenceResolution = new Vector2(1080, 1920); }
    if (!eng.findComponents('EventSystem').length) { const es = new GameObject('EventSystem'); es.AddComponent(T('EventSystem')); es.AddComponent(T('StandaloneInputModule')); }
    return cv.gameObject;
  }
  createUI(kind, parent) {
    const eng = this.engine;
    if (kind === 'Event System') { const es = new GameObject('EventSystem'); es.AddComponent(T('EventSystem')); es.AddComponent(T('StandaloneInputModule')); return es; }
    const canvasGO = this.ensureCanvas(); if (kind === 'Canvas') return canvasGO;
    const host = parent && parent.GetComponent(T('RectTransform')) ? parent : (this.selected && this.selected.GetComponent(T('RectTransform')) && this.selected.transform.IsChildOf(canvasGO.transform) ? this.selected : canvasGO);
    const make = (name, size) => { const g = new GameObject(name); g.layer = 5; const rt = g.AddComponent(T('RectTransform')); rt.sizeDelta = size; g.transform.SetParent(host.transform, false); return g; };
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
  afterAddComponent(go, c) { if (c.constructor.$typeName === 'Light' || c.constructor.$typeName === 'Camera') this.sceneView.rebuildIcons(); }
  duplicate() {
    const go = this.selected; if (!go) return; this.recordUndo('Duplicate');
    const copy = this.engine.instantiate(go, { parent: go.transform.parent, worldStays: true });
    copy.name = nextName(go.name, this.siblingsNames(go));
    if (go.$prefabGuid) copy.$prefabGuid = go.$prefabGuid;
    copy.transform.SetSiblingIndex(go.transform.GetSiblingIndex() + 1);
    copy.transform.localPosition = go.transform.localPosition; copy.transform.localRotation = go.transform.localRotation; copy.transform.localScale = go.transform.localScale;
    this.markDirty(); this.select(copy); this.sceneView.rebuildIcons();
  }
  siblingsNames(go) { return (go.transform.parent ? go.transform.parent._children.map(t => t.gameObject) : this.engine.roots).map(g => g.name); }
  deleteSelected() { const go = this.selected; if (!go) return; this.recordUndo('Delete'); this.engine.destroyNow(go); this.select(null); this.markDirty(); this.sceneView.rebuildIcons(); }
  copySelected() { if (!this.selected) return; const sub = new Set(); this.engine.walk(this.selected, g => sub.add(g)); this.clipboardGO = JSON.stringify(this.engine.serializeGO(this.selected, { mode: 'save', subtree: sub })); toast('Copied ' + this.selected.name); }
  paste(parent) {
    if (!this.clipboardGO) return; this.recordUndo('Paste');
    const data = JSON.parse(this.clipboardGO); const dctx = this.engine.newDctx({});
    const go = this.engine.buildGO(data, parent ? parent.transform : null, dctx); this.engine.finishBuild([go], dctx);
    this.markDirty(); this.select(go);
  }
  frameSelected() { if (this.selected) { this.setMode('scene'); this.sceneView.frame(this.selected); } }

  /* ================================================================ scenes */
  async confirmSave() {
    if (!this.dirty || this.engine.playing) return true;
    const r = await choose('Scene(s) Have Been Modified', `Do you want to save the changes you made in the scene "${this.engine.sceneInfo.name}"?`, [{ label: "Don't Save", value: 'no', danger: true }, { label: 'Cancel', value: null }, { label: 'Save', value: 'save', primary: true }]);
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
  async openSceneDialog() { const { pickList } = await import('./inspector.js'); const it = await pickList('Open Scene', this.project.ofType('Scene').map(f => ({ label: f.path, icon: 'scene', value: f.path }))); if (it && it.value) this.openScene(it.value); }
  newScene(skip) {
    const go = async () => {
      const data = templates()[this.project.settings.is2D ? 1 : 0].make('x').files['Assets/Scenes/SampleScene.unity'];
      this.engine.buildSceneNow(JSON.parse(data), { name: 'Untitled', path: null }); this.dirty = !skip; this.undoStack = []; this.select(null); this.refreshAll();
    };
    if (skip) return go(); this.confirmSave().then(ok => ok && go());
  }
  async saveScene() {
    if (this.engine.playing) { toast('Exit Play mode to save the scene.'); return; }
    if (this.prefabMode) return this.savePrefab();
    let path = this.engine.sceneInfo.path;
    if (!path) return this.saveSceneAs();
    await this.project.writeText(path, JSON.stringify(this.engine.serializeScene(), null, 1));
    this.dirty = false; this.updateTitle(); this.hierarchy.render(); toast('Saved ' + path.split('/').pop(), 'ok');
    if (!this.project.settings.scenes.length) { this.project.settings.scenes.push(path); this.project.saveSettings(); }
  }
  async saveSceneAs() {
    const n = await prompt('Save Scene As', this.engine.sceneInfo.name === 'Untitled' ? 'New Scene' : this.engine.sceneInfo.name + ' 2', 'Scene name'); if (!n) return;
    const path = await this.project.uniquePath(`Assets/Scenes/${cleanName(n)}.unity`);
    this.engine.sceneInfo = { name: Assets.baseName(path), path, index: 0 };
    await this.project.writeText(path, JSON.stringify(this.engine.serializeScene(), null, 1));
    this.dirty = false; this.project.settings.lastScene = path; await this.project.saveSettings(); await this.afterAssetsChanged(); this.updateTitle(); this.hierarchy.render();
  }
  async createSceneAsset(folder) { const data = templates()[this.project.settings.is2D ? 1 : 0].make('x').files['Assets/Scenes/SampleScene.unity']; const f = await this.project.createFile(`${folder}/New Scene.unity`, data); await this.afterAssetsChanged(); this.projectWin.rename(f); }
  addSceneToBuild(path) { const s = this.project.settings.scenes; if (!s.includes(path)) { s.push(path); this.project.saveSettings(); } toast('Added to Build Settings'); }

  /* ================================================================ prefabs */
  async createPrefab(go) {
    const sub = new Set(); this.engine.walk(go, g => sub.add(g));
    const data = this.engine.serializeGO(go, { mode: 'save', subtree: sub }); delete data.prefab;
    await fs.mkdirs(this.project.p('Assets/Prefabs')); await this.project.register('Assets/Prefabs', true);
    const f = await this.project.createFile(`Assets/Prefabs/${cleanName(go.name)}.prefab`, JSON.stringify({ root: data }, null, 1));
    go.$prefabGuid = f.guid; this.engine.assets.add({ guid: f.guid, path: f.path, type: 'Prefab', meta: f.meta });
    await this.engine.assets.load(f.guid);
    this.markDirty(); this.refreshAll(); this.projectWin.render(); toast('Prefab created: ' + f.path, 'ok');
  }
  async instantiateAsset(f) {
    const eng = this.engine; const o = await eng.assets.load(f.guid); if (!o) { toast('Could not load ' + f.path, 'err'); return; }
    this.recordUndo('Instantiate');
    let data; if (f.type === 'Prefab') { await eng.assets.preloadDeep(o.$prefabData); data = JSON.parse(JSON.stringify(o.$prefabData.root)); } else data = modelGOData(o, f.guid);
    const dctx = eng.newDctx({}); const go = eng.buildGO(data, null, dctx); eng.finishBuild([go], dctx);
    if (f.type === 'Prefab') go.$prefabGuid = f.guid;
    const p = this.sceneView.pivot; if (!go.$rect) go.transform.position = new Vector3(p.x, p.y, -p.z);
    this.markDirty(); this.select(go); this.sceneView.rebuildIcons(); this.setDock('hierarchy');
  }
  async openPrefab(guid) {
    if (this.engine.playing) { toast('Exit Play mode first.'); return; }
    const f = this.project.byGuid(guid); if (!f) return;
    const o = await this.engine.assets.load(guid); await this.engine.assets.preloadDeep(o.$prefabData);
    if (!this.prefabMode) this.prefabReturn = { data: this.engine.serializeScene(), info: { ...this.engine.sceneInfo }, dirty: this.dirty };
    this.prefabMode = { guid, name: Assets.baseName(f.path), path: f.path };
    this.engine.buildSceneNow({ objects: [o.$prefabData.root], lighting: DEFAULT_LIGHTING }, { name: this.prefabMode.name, path: null });
    this.undoStack = []; this.select(this.engine.roots[0]); this.refreshAll(); this.sceneView.frame(this.engine.roots[0]); toast('Prefab mode — use the Hierarchy menu ⋮ to go back');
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
    if (!silent) { this.select(null); this.refreshAll(); }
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
  knownTypes() { return new Set([...Object.keys(this.engine.scriptClasses), ...Object.keys(this.engine.U).filter(k => /^[A-Z]/.test(k))]); }
  apiNames() { return Object.keys(this.engine.U).filter(k => /^[A-Z]/.test(k)); }
  async recompile(rebuild = true) {
    const eng = this.engine; const files = await this.project.scriptFiles();
    const snapshot = rebuild && !eng.playing ? eng.serializeScene() : null;
    const res = eng.compileScripts(files);
    this.compileErrors = res.errors.filter(e => !String(e.code).startsWith('UM'));
    this.console.entries = this.console.entries.filter(e => !e.compile);
    for (const e of res.errors) this.console.add({ type: 'error', msg: `${e.file}(${e.line},${e.col}): error ${e.code}: ${e.message}`, compile: true, file: e.file, line: e.line, stack: '' });
    for (const w of res.warnings || []) this.console.add({ type: 'warning', msg: `${w.file}(${w.line},${w.col}): warning ${w.code}: ${w.message}`, compile: true, file: w.file, line: w.line, stack: '' });
    if (res.ok && snapshot) { eng.buildSceneNow(snapshot, { ...eng.sceneInfo }); const sel = this.selected && this.selected.$sid; this.selected = sel ? eng.resolveRef(sel) : null; this.refreshAll(); }
    this.updateStatus(); this.console.render();
    return res.ok;
  }
  async onScriptSaved() { await this.recompile(true); }
  async openScript(path, line) { if (!this.project.files.has(path)) { toast('File not found: ' + path, 'err'); return; } await this.code.open(path, line); }
  openScriptByClass(name) { const f = this.project.ofType('MonoScript').find(x => x.path.endsWith('/' + name + '.cs')); if (f) this.openScript(f.path); else toast('Script file for ' + name + ' not found', 'err'); }
  async createScript(folder, name) {
    if (!name || !/^[A-Za-z_]\w*$/.test(name)) { toast('Invalid class name', 'err'); return null; }
    if (this.project.ofType('MonoScript').some(f => f.path.endsWith('/' + name + '.cs'))) { toast(`A script named ${name} already exists`, 'err'); return null; }
    await fs.mkdirs(this.project.p(folder));
    const f = await this.project.createFile(`${folder}/${name}.cs`, SCRIPT_TEMPLATE(name));
    await this.afterAssetsChanged(true); return f;
  }
  async createScriptAndAdd(go, name) { const f = await this.createScript('Assets/Scripts', name); if (!f) return; const C = this.engine.scriptClasses[name]; const target = this.engine.resolveRef(go.$sid) || go; if (C) { this.recordUndo('Add Component'); this.engine.addComponent(target, C); this.markDirty(); this.select(target); } }
  async renameScriptClass(path, oldName, newName) { const t = await this.project.readText(path); if (t && new RegExp(`class\\s+${oldName}\\b`).test(t)) await this.project.writeText(path, t.replace(new RegExp(`class\\s+${oldName}\\b`), `class ${newName}`)); }

  /* ================================================================ assets */
  async afterAssetsChanged(recompile) { this.engine.assets.setEntries(this.project.assetEntries()); if (recompile) await this.recompile(true); this.projectWin.render(); this.hierarchy.render(); }
  async refreshAssets() { await this.project.scan(); await this.afterAssetsChanged(true); toast('Assets refreshed'); }
  async reimport(f) { this.engine.assets.invalidate(f.guid); this.engine.assets.add({ guid: f.guid, path: f.path, type: f.type, meta: f.meta }); await this.engine.assets.load(f.guid); const data = this.engine.serializeScene(); await this.engine.assets.preloadDeep(data); this.engine.buildSceneNow(data, { ...this.engine.sceneInfo }); this.refreshAll(); }
  async createMaterial(folder, fromTex) {
    const d = { ...Assets.DEFAULT_MATERIAL_DATA, mainTex: fromTex ? fromTex.guid : null };
    const f = await this.project.createFile(`${folder}/${fromTex ? Assets.baseName(fromTex.path) : 'New Material'}.mat`, JSON.stringify(d, null, 2));
    await this.afterAssetsChanged(); this.selectAsset(f); if (!fromTex) this.projectWin.rename(f);
  }
  async createPhysicMaterial(folder) { const f = await this.project.createFile(`${folder}/New Physic Material.physicMaterial`, JSON.stringify({ dynamicFriction: 0.6, staticFriction: 0.6, bounciness: 0 }, null, 2)); await this.afterAssetsChanged(); this.projectWin.rename(f); }
  async createAnimatorController(folder) { const f = await this.project.createFile(`${folder}/New Animator Controller.controller`, JSON.stringify({ parameters: [], states: [], transitions: [], defaultState: '' }, null, 2)); await this.afterAssetsChanged(); this.projectWin.rename(f); }
  openAnimator(f) { D.animatorWindow(this, f); }
  async createSpriteFromTexture(f) {
    f.meta.import = { ...(f.meta.import || {}), textureType: 'Sprite' }; await this.project.writeMeta(f.path);
    const tex = await this.engine.assets.load(f.guid); this.recordUndo('Create Sprite');
    const go = new GameObject(Assets.baseName(f.path)); const sr = go.AddComponent(T('SpriteRenderer')); sr.sprite = tex.sprite;
    this.markDirty(); this.select(go);
  }
  async importAssets(folder) {
    if (isNative) {
      const res = await nativeCall('pickFiles', [this.project.p(folder)]);
      if (!res || !res.files || !res.files.length) return;
      for (const name of res.files) await this.project.register(`${folder}/${name}`);
      await this.afterAssetsChanged(res.files.some(n => n.endsWith('.cs'))); toast(`Imported ${res.files.length} file(s)`, 'ok'); return;
    }
    const inp = h('input', { type: 'file', multiple: true });
    inp.onchange = async () => { for (const file of inp.files) { const isText = /\.(cs|txt|json|csv|xml|md|unity|prefab|mat)$/i.test(file.name); await this.project.importFile(folder, file.name, isText ? await file.text() : await file.arrayBuffer()); } await this.afterAssetsChanged([...inp.files].some(f => f.name.endsWith('.cs'))); toast(`Imported ${inp.files.length} file(s)`, 'ok'); };
    inp.click();
  }

  /* ================================================================ play mode */
  async play() {
    const eng = this.engine; if (eng.playing) return;
    if (this.prefabMode) { toast('Close prefab mode before playing.'); return; }
    if (this.compileErrors.length) { this.console.add({ type: 'error', msg: 'All compiler errors have to be fixed before you can enter playmode!', stack: '' }); this.setDock('console'); toast('Fix compile errors first', 'err'); return; }
    if (this.console.clearOnPlay) this.console.clear(true);
    this.selSid = this.selected && this.selected.$sid;
    eng.editSceneInfo = { ...eng.sceneInfo };
    await eng.preloadResources();
    eng.settings = this.project.settings; Time.fixedDeltaTime = this.project.settings.fixedTimestep || 0.02;
    this.setMode('game');
    eng.startPlay();
    this.root.classList.add('playmode'); this.playBtn.classList.add('on'); this.playBtn.innerHTML = icon('stop');
    Input.attach(this.viewHost); Input.uiBlocks = (e) => !!(e.target && e.target.closest && e.target.closest('.ui-hit'));
    const mc = this.project.settings.mobileControls; if (mc && mc.enabled) this.controls = createMobileControls(this.viewHost, mc);
    if (this.prefs.maximizeOnPlay) this.maximize(true);
    this.selected = this.selSid ? eng.resolveRef(this.selSid) : null; this.refreshAll();
  }
  stop() {
    const eng = this.engine; if (!eng.playing) return;
    this.maximize(false);
    eng.paused = false; eng.stopPlay(); Input.detach(); resetUIPointers();
    if (this.controls) { this.controls.destroy(); this.controls = null; }
    this.root.classList.remove('playmode'); this.playBtn.classList.remove('on'); this.playBtn.innerHTML = icon('play'); this.pauseBtn.classList.remove('on');
    this.overlay.innerHTML = ''; for (const c of eng.findComponents('Canvas')) eng.UISystem ? 0 : 0;
    for (const c of eng.findComponents('Canvas')) if (c.root && !c.root.parentNode) this.overlay.appendChild(c.root);
    this.selected = this.selSid ? eng.resolveRef(this.selSid) : null;
    this.setMode('scene'); this.refreshAll();
  }
  setPaused(p) { this.engine.paused = p; this.pauseBtn.classList.toggle('on', p); }
  maximize(on) {
    const vp = document.getElementById('viewPanel'); this.maximized = on;
    vp.classList.toggle('max-play', on);
    if (on) { this.maxBar = h('div', { class: 'max-bar' }, h('button', { class: 'icon-btn', html: icon('stop'), onclick: () => this.stop() }), h('button', { class: 'icon-btn', html: icon('pause'), onclick: () => this.setPaused(!this.engine.paused) }), h('button', { class: 'icon-btn', html: icon('close'), onclick: () => this.maximize(false) })); document.body.appendChild(this.maxBar); }
    else if (this.maxBar) { this.maxBar.remove(); this.maxBar = null; }
  }

  /* ================================================================ build */
  async build(run) {
    if (this.engine.playing) this.stop();
    if (this.prefabMode) await this.closePrefab();
    if (this.dirty) await this.saveScene();
    if (this.compileErrors.length) { toast('Fix compile errors before building', 'err'); this.setDock('console'); return; }
    const S = this.project.settings;
    if (!S.scenes.length && this.engine.sceneInfo.path) { S.scenes.push(this.engine.sceneInfo.path); await this.project.saveSettings(); }
    const bar = h('div'); const log = h('div', { class: 'build-log' }); const status = h('div', {}, 'Preparing…');
    const lines = []; const say = (m, pct) => { status.textContent = m; if (pct !== undefined) bar.style.width = Math.round(pct) + '%'; lines.push(m); log.textContent = lines.join('\n'); log.scrollTop = 1e9; };
    let closeDlg; const body = h('div', { class: 'col' }, h('b', {}, 'Building Player'), status, h('div', { class: 'progress' }, bar), log);
    const done = h('div', { class: 'row', style: { flexWrap: 'wrap' } });
    body.appendChild(done);
    modal('Build', body, [{ label: 'Close', primary: true }], { onOpen: (d, c) => { closeDlg = c; } });
    try {
      say('Compiling scripts…', 5);
      const entries = [];
      for (const f of this.project.files.values()) { if (f.dir) continue; const e = { path: f.path, guid: f.guid, meta: f.meta }; if (f.type === 'MonoScript') e.text = await this.project.readText(f.path); entries.push(e); }
      const b = makeBundle(entries, S, Object.keys(this.engine.U));
      if (!b.ok) { say('Build failed: script errors'); for (const e of b.errors) say(`${e.file}(${e.line}): ${e.message}`); return; }
      say(`Scenes in build: ${b.project.settings.scenes.join(', ')}`, 10);
      say(`Packing ${b.files.length} asset file(s)…`, 15);
      if (!isNative) { say('APK export runs inside the Uni Mobile Android app. (This is a browser preview.)', 100); return; }
      const iconFile = S.icon ? this.project.byGuid(S.icon) : null;
      const outName = cleanName(S.productName || this.project.name).replace(/\s+/g, '_') + '.apk';
      const res = await nativeCall('exportApk', [this.project.dir, JSON.stringify(b.project), JSON.stringify({ files: b.files, packageName: S.packageName, label: S.productName || this.project.name, versionName: String(S.version || '1.0'), versionCode: +S.versionCode || 1, icon: iconFile ? iconFile.path : null, fileName: outName })], (m, p) => say(m, p));
      if (!res || !res.ok) { say('Build failed: ' + (res && res.error || 'unknown error')); toast('Build failed', 'err'); return; }
      say(`Build completed: ${res.publicPath || res.path}  (${(res.size / 1048576).toFixed(1)} MB)`, 100);
      done.append(h('button', { class: 'btn primary', html: icon('android') + ' Install', onclick: () => window.UniNative.installApk(res.path) }), h('button', { class: 'btn', html: icon('share') + ' Share', onclick: () => window.UniNative.shareFile(res.path, 'application/vnd.android.package-archive') }));
      Debug.Log(`Build completed with a result of 'Succeeded' — ${res.publicPath || res.path}`);
      if (run) window.UniNative.installApk(res.path);
    } catch (e) { say('Build failed: ' + e.message); console.error(e); }
  }
  fileDone(title, path, publicPath, mime) { modal(title, h('div', { class: 'dlg-text' }, `Saved to:\n${publicPath || path}`), [{ label: 'Share', action: () => { window.UniNative.shareFile(path, mime); return false; } }, { label: 'OK', primary: true }]); }

  /* ================================================================ app lifecycle */
  async closeProject() { if (this.engine && this.engine.playing) this.stop(); if (this.prefabMode) await this.closePrefab(true); if (!(await this.confirmSave())) return; this.engine.clearScene(); this.project = null; this.sceneView = null; this.showHub(); }
  onBack() {
    if (document.querySelector('.menu-back')) { closeMenus(); return; }
    const dlg = document.querySelector('.dlg-back:last-of-type'); if (dlg) { const x = dlg.querySelector('.dlg-head .icon-btn'); if (x) x.click(); return; }
    if (this.code.el) { this.code.close(); return; }
    if (this.maximized) { this.maximize(false); return; }
    if (this.engine && this.engine.playing) { this.stop(); return; }
    if (this.prefabMode) { this.closePrefab(); return; }
    if (this.project) { this.closeProject(); return; }
    if (window.UniNative && window.UniNative.quitApp) window.UniNative.quitApp();
  }
  async onAppPause(paused) {
    if (paused && this.project && this.dirty && !this.engine.playing && !this.prefabMode && this.engine.sceneInfo.path) { await this.saveScene(); this.autoSaved = true; }
    if (paused && this.code.el && this.code.dirty) await this.code.save();
    if (!paused && this.autoSaved) { this.autoSaved = false; toast('Your scene was saved automatically.'); }
  }
  onKey(e) {
    if (!this.project || e.target.closest && e.target.closest('input,textarea,select')) return;
    const k = e.key.toLowerCase(); const mod = e.ctrlKey || e.metaKey;
    if (mod && k === 's') { e.preventDefault(); this.saveScene(); } else if (mod && k === 'z') { e.preventDefault(); this.undo(); } else if (mod && k === 'y') { e.preventDefault(); this.redo(); }
    else if (mod && k === 'd') { e.preventDefault(); this.duplicate(); } else if (mod && k === 'p') { e.preventDefault(); this.engine.playing ? this.stop() : this.play(); }
    else if (this.engine.playing) return;
    else if (k === 'delete') this.deleteSelected(); else if (k === 'f') this.frameSelected();
    else if (k === 'q') this.setTool('hand'); else if (k === 'w') this.setTool('move'); else if (k === 'e') this.setTool('rotate'); else if (k === 'r') this.setTool('scale');
  }
}
function cleanName(s) { return String(s).trim().replace(/[\/\\:*?"<>|]/g, '').slice(0, 60); }
function nextName(name, taken) { const m = /^(.*?)(?: \((\d+)\))?$/.exec(name); const base = m[1]; for (let i = (+m[2] || 0) + 1; ; i++) { const n = `${base} (${i})`; if (!taken.includes(n)) return n; } }
export function logoSvg() { return '<svg viewBox="0 0 100 100" width="30" height="30"><g fill="none" stroke="#fff" stroke-width="7" stroke-linejoin="round"><path d="M50 8 88 30v40L50 92 12 70V30z"/><path d="M33 36v20a17 17 0 0 0 34 0V36"/></g></svg>'; }

const editor = window.__editor = new Editor();
editor.showHub();
