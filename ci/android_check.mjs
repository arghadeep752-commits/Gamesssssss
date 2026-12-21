// Drives Gravity Game Maker on the emulator through the WebView DevTools socket (forwarded to :9222):
// opens a project from a template, selects, plays, opens the code editor and builds an APK on the device.
import { connect } from './cdp.mjs';
import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const shot = (n) => { try { fs.writeFileSync(`/tmp/shots/${n}.png`, execSync('adb exec-out screencap -p', { maxBuffer: 64 << 20 })); } catch (e) { console.log('shot failed', e.message); } };
const wait = (ms) => new Promise(r => setTimeout(r, ms));
let target;
for (let i = 0; i < 60 && !target; i++) { try { const l = await (await fetch('http://127.0.0.1:9222/json/list')).json(); target = l.find(t => t.type === 'page' && /viewport/.test(t.url)); } catch {} if (!target) await wait(1000); }
if (!target) { console.log('FAIL no WebView devtools target'); process.exit(1); }
const c = await connect(target.webSocketDebuggerUrl);
let fail = 0;
const check = async (name, fn, test) => { try { const r = await fn(); const good = test ? test(r) : true; console.log((good ? 'ok   ' : 'FAIL ') + name, JSON.stringify(r ?? null).slice(0, 300)); if (!good) fail++; return r; } catch (e) { console.log('FAIL ' + name, e.message.slice(0, 400)); fail++; } };
const call = (cmd, args = {}) => c.eval(`window.gravity.core.dispatch(null, ${JSON.stringify(cmd)}, ${JSON.stringify(args)}).then(v => JSON.parse(JSON.stringify(v ?? null)))`);
const toDart = (m) => c.eval(`window.GravityHost.postMessage(${JSON.stringify(JSON.stringify(m))}), true`);
const last = (t, f) => c.eval(`(() => { const l = window.__hostLog.filter(m => m.t === ${JSON.stringify(t)} ${f ? '&& ' + f : ''}); return l[l.length - 1] || null; })()`);
await c.eval('window.__hostLog = []; true');
await check('engine in WebView', () => c.eval(`({ ua: navigator.userAgent, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, host: !!window.GravityHost })`), r => r.host);
shot('1_hub');
await toDart({ t: 'cmd', cmd: 'openProject', name: 'My Shooter', template: 'tps', orientation: 'Landscape' });
let hier = null;
for (let i = 0; i < 60 && !(hier && hier.nodes.length > 5); i++) { await wait(1000); hier = await last('hier'); }
await check('project opened from the Hub', () => hier, h => h && h.nodes.length >= 8);
await wait(2500); shot('2_editor');
const player = hier && hier.nodes.find(n => n.n === 'Player');
if (player) { await call('select', { sid: player.i }); await wait(1500); shot('3_inspector'); }
await check('inspector', () => last('form', "m.name === 'inspector'"), f => f && f.items.length > 5);

// ---- real touches on the device (adb input), like a user's fingers ----
const adb = (cmd) => execSync('adb shell ' + cmd, { stdio: 'pipe' }).toString();
const dpr = await c.eval('devicePixelRatio');
await c.eval(`window.__ptr = []; window.gravity.core.view.addEventListener('pointerdown', e => window.__ptr.push([e.clientX, e.clientY]), true); true`);
await call('select', { sid: null }); await wait(500);
adb('input tap 720 262'); await wait(900);
const p0 = await c.eval('window.__ptr[0] || null');
const off = p0 ? { x: 720 / dpr - p0[0], y: 262 / dpr - p0[1] } : { x: 0, y: 0 };
await check('touch reaches the Scene view', () => ({ p0, off, dpr }), r => !!r.p0);
const scr = (x, y) => [Math.round((x + off.x) * dpr), Math.round((y + off.y) * dpr)];
// where an object (or a point above it) is in the Scene view, in WebView pixels
const onScreen = (expr, up = 0) => c.eval(`(() => { const core = window.gravity.core; const sv = core.sceneView; const go = ${expr}; const v = go.obj3d.getWorldPosition(sv.cam.position.clone()); v.y += ${up}; v.project(sv.activeCam); const r = sv.host.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; })()`);
const playerOnScreen = () => onScreen(`core.engine.findByName('Player')`, 1);
await check('one-finger orbit', async () => { const y0 = await c.eval('window.gravity.core.sceneView.yaw'); adb('input swipe 640 262 820 262 450'); await wait(900); const y1 = await c.eval('window.gravity.core.sceneView.yaw'); return { y0, y1 }; }, r => Math.abs(r.y1 - r.y0) > 0.3);
await call('select', { sid: null }); await call('frame', { sid: player && player.i }); await wait(700);
// the first tap on a model selects the model object (like Unity); the player or its Model child are both fine
await check('tap selects an object', async () => { const p = await playerOnScreen(); const [sx, sy] = scr(p[0], p[1]); adb(`input tap ${sx} ${sy}`); await wait(1000); const sel = await c.eval(`(() => { const g = window.gravity.core.selected; return g ? g.name : null; })()`); return { p, sel }; }, r => r.sel === 'Player' || r.sel === 'Model');
await check('drag the Move gizmo', async () => {
  const pos = () => c.eval(`(() => { const p = window.gravity.core.selected.transform.position; return [p.x, p.y, p.z]; })()`);
  const a = await pos(); const p = await onScreen(`core.selected`); const [sx, sy] = scr(p[0], p[1]);
  adb(`input swipe ${sx} ${sy} ${sx + 160} ${sy} 600`); await wait(1000);
  const b = await pos(); return { a, b, d: Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) };
}, r => r.d > 0.2);
shot('3b_touch');
await call('undo'); await wait(500);
await check('hierarchy drag & drop (long-press, move, release)', async () => {
  await call('deselectAll'); await wait(600); // nothing selected: no particle preview running while we drag
  const rowY = (i) => Math.round((104 + 22 * i + 11) * 2);
  const parentOf = (h, name) => { let par = null; const walk = (ns, p) => { for (const n of ns) { if (n.n === name) par = p; walk(n.c || [], n.n); } }; walk(h.nodes, '(root)'); return par; };
  const drag = async (from, to, hold) => {
    adb(`input motionevent DOWN 200 ${rowY(from)}`); await wait(hold);
    for (let k = 1; k <= 8; k++) { adb(`input motionevent MOVE 200 ${Math.round(rowY(from) + (rowY(to) - rowY(from)) * k / 8)}`); await wait(60); }
    await wait(300); adb(`input motionevent UP 200 ${rowY(to)}`); await wait(1200);
  };
  const h = await last('hier'); const iCam = h.nodes.findIndex(n => n.n === 'Main Camera'); const iP = h.nodes.findIndex(n => n.n === 'Player');
  await drag(iCam, iP, 900);
  const camParent = parentOf(await last('hier'), 'Main Camera');
  if (camParent === 'Player') return { iCam, iP, camParent };
  // rows below an open object move, so try again with the top two rows (nothing above them can open or close)
  if (camParent !== '(root)') { await call('undo'); await wait(800); }
  const h3 = await last('hier'); const iL = h3.nodes.findIndex(n => n.n === 'Directional Light'), iC = h3.nodes.findIndex(n => n.n === 'Main Camera');
  await drag(iL, iC, 1200);
  return { iCam, iP, camParent, top: h3.nodes.slice(0, 5).map(n => n.n + (n.c && n.c.length ? '(' + n.c.length + ')' : '')), lightParent: parentOf(await last('hier'), 'Directional Light') };
}, r => r.camParent === 'Player' || r.lightParent === 'Main Camera');
shot('3c_dragdrop');
await call('undo'); await wait(500);
const playerZ = () => c.eval(`window.gravity.core.engine.findByName('Player').transform.position.z`);
// a UI object's center on the device screen
const uiCenter = async (name) => { const r = await c.eval(`(() => { const g = window.gravity.core.engine.findByName(${JSON.stringify(name)}); const el = g && g.GetComponent(window.gravity.core.engine.U.RectTransform).el; if (!el) return null; const b = el.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`); return r ? scr(r[0], r[1]) : null; };
await check('play mode', async () => { await call('play'); await wait(2500); const z0 = await playerZ(); await c.eval('window.gravity.core.engine.U.Input._virtualAxes.v = 1'); await wait(2500); await c.eval('window.gravity.core.engine.U.Input._virtualAxes.v = 0'); shot('4_play'); return { z0, z1: await playerZ() }; }, r => r.z1 - r.z0 > 3);
await check('touch the on-screen joystick', async () => {
  const j = await uiCenter('Joystick'); const z0 = await playerZ();
  adb(`input motionevent DOWN ${j[0]} ${j[1]}`); for (let k = 1; k <= 6; k++) { adb(`input motionevent MOVE ${j[0]} ${j[1] - k * 12}`); await wait(40); }
  await wait(1800); shot('4b_joystick'); adb(`input motionevent UP ${j[0]} ${j[1] - 72}`); await wait(400);
  return { j, dz: (await playerZ()) - z0 };
}, r => r.dz > 2);
await check('hold the Fire button', async () => {
  const f = await uiCenter('Fire Button'); const ammo = () => c.eval(`(() => { const e = window.gravity.core.engine; return e.findByName('Rifle').GetComponent(e.scriptClasses.Weapon).AmmoInMagazine; })()`);
  const a0 = await ammo(); const hold = spawn('adb', ['shell', `input swipe ${f[0]} ${f[1]} ${f[0]} ${f[1]} 1800`]);
  await wait(1000); shot('4c_fire'); await new Promise(r => hold.on('exit', r)); await wait(300);
  return { f, a0, a1: await ammo() };
}, r => r.a1 < r.a0);
await call('stop'); await wait(800);
await call('setMode', { mode: 'scene' });
await c.eval(`window.gravity.core.openScript('Assets/Scripts/Player/ThirdPersonController.cs', 60), true`); await wait(2500); shot('5_code');
execSync('adb shell input keyevent 4'); await wait(1500);
await toDart({ t: 'cmd', cmd: 'buildSettings' }); await wait(2000); shot('6_build_settings');
execSync('adb shell input keyevent 4'); await wait(1000);
await toDart({ t: 'cmd', cmd: 'build' });
let built = null;
for (let i = 0; i < 60 && !built; i++) { await wait(1000); built = (await c.eval(`window.__hostLog.filter(m => m.t === 'log').flatMap(m => m.entries).map(e => e.msg).find(m => /Build completed|Build failed/.test(m)) || null`)); }
shot('7_built');
await check('APK built on the phone', () => built, b => b && /Build completed/.test(b));
fs.writeFileSync('/tmp/built_pkg.txt', 'com.defaultcompany.myshooter');

// ---- Animation window, Profiler, layouts ----
execSync('adb shell input keyevent 4'); await wait(1200); // close the Build window
shot('7b_after_build');
await call('create', { kind: 'Cube' }); await wait(600);
await toDart({ t: 'cmd', cmd: 'animation' }); await wait(1500);
await check('Animation window: create a clip and key it', async () => {
  await call('anim', { op: 'createClip', name: 'Spin' }); await wait(800);
  await call('anim', { op: 'addProp', path: '', type: 'Transform', base: 'localEulerAngles' }); await wait(500);
  await call('anim', { op: 'time', t: 0.5 }); const a = await last('anim'); const ky = a.props.find(p => p.prop === 'localEulerAngles.y');
  await call('anim', { op: 'setValue', key: ky.key, v: 180 }); await wait(800);
  const b = await last('anim'); return b.props.map(p => p.prop + ':' + p.keys.length).join(',');
}, r => /localEulerAngles\.y:3/.test(r));
shot('9_animation');
await toDart({ t: 'cmd', cmd: 'profiler' }); await call('play'); await wait(3000); shot('a_profiler');
await check('profiler samples while playing', () => last('prof'), p => p && p.fps > 0);
await call('stop'); await wait(800);
await toDart({ t: 'cmd', cmd: 'layout', preset: 'tall' }); await wait(1200); shot('b_tall');
await call('setTool', { tool: 'rect' }); await call('setPref', { key: 'drawMode', value: 'shadedWireframe' }); await wait(800); shot('c_rect_wire');
await call('setTool', { tool: 'move' }); await call('setPref', { key: 'drawMode', value: 'shaded' });
await toDart({ t: 'cmd', cmd: 'layout', preset: 'default' }); await wait(800);
await toDart({ t: 'cmd', cmd: 'settings', page: 'Physics' }); await wait(1500); shot('d_physics');
execSync('adb shell input keyevent 4'); await wait(800);
await toDart({ t: 'cmd', cmd: 'showTab', tab: 'project' }); await wait(600);
await call('selectAsset', { path: 'Assets/Scripts/Player/ThirdPersonController.cs' }); await wait(1200); shot('e_project');
const errs = c.logs.filter(l => l.type === 'error' || l.type === 'exception');
console.log((errs.length ? 'WARN ' : 'ok   ') + 'web console errors: ' + errs.length, errs.slice(0, 5).map(l => l.text.slice(0, 300)));
c.close();
console.log(fail ? `ANDROID CHECK: ${fail} failures` : 'ANDROID CHECK PASSED');
process.exit(fail ? 1 : 0);
