// Headless Chrome test of the editor core (the part inside the app's WebView) and of an exported game.
import { launchChrome } from './cdp.mjs';
import { startDevServer } from './dev_server.mjs';
import { makeGame, templateFiles } from './make_game.mjs';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.join(root, 'logs', 'smoke'); fs.mkdirSync(shots, { recursive: true });
fs.rmSync('/tmp/gravity-smoke', { recursive: true, force: true });
makeGame('rollaball', '/tmp/gravity-smoke-game');
// the Roll-a-Ball test project (a fixture, not a template in the app)
{ const { files, settings } = templateFiles('rollaball'); const dir = '/tmp/gravity-smoke/projects/Roll-a-Ball';
  for (const [p, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, p)), { recursive: true }); fs.writeFileSync(path.join(dir, p), t); }
  fs.mkdirSync(path.join(dir, 'ProjectSettings'), { recursive: true }); fs.writeFileSync(path.join(dir, 'ProjectSettings/ProjectSettings.json'), JSON.stringify({ ...settings, productName: 'Roll-a-Ball', orientation: 'Portrait' }, null, 2)); }
const srv = await startDevServer({ webRoot: path.join(root, 'web'), dataRoot: '/tmp/gravity-smoke', port: 8094, extra: { '/game/': '/tmp/gravity-smoke-game' } });
let fail = 0;
const check = async (name, fn, test) => {
  try { const r = await fn(); const good = test ? test(r) : true; console.log((good ? 'ok   ' : 'FAIL ') + name, JSON.stringify(r ?? null).slice(0, 300)); if (!good) fail++; return r; }
  catch (e) { console.log('FAIL ' + name, e.message.slice(0, 500)); fail++; }
};
let c = await launchChrome({ width: 640, height: 360, port: 9344, mobile: false });
try {
  await c.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__hostLog = [];' });
  await c.goto('http://127.0.0.1:8094/core/viewport.html');
  await c.waitFor('!!(window.gravity && window.gravity.core)', 20000);
  const call = (cmd, args = {}) => c.eval(`window.gravity.core.dispatch(null, ${JSON.stringify(cmd)}, ${JSON.stringify(args)}).then(v => JSON.parse(JSON.stringify(v ?? null)))`);
  const last = (t, f) => c.eval(`(() => { const l = window.__hostLog.filter(m => m.t === ${JSON.stringify(t)} ${f ? '&& ' + f : ''}); return l[l.length - 1] || null; })()`);
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  await check('open the Roll-a-Ball test project', () => call('open', { name: 'Roll-a-Ball' }), r => r === 'Roll-a-Ball');
  await wait(1200);
  const hier = await check('hierarchy pushed', () => last('hier'), r => r && r.nodes.length >= 8);
  await check('state pushed', () => last('state'), r => r && r.errors === 0 && r.settings.orientation === 'Portrait');
  await check('project files pushed', () => last('files'), r => r && r.files.some(f => f.p === 'Assets/Scripts/PlayerController.cs'));
  const player = hier.nodes.find(n => n.n === 'Player');
  await call('select', { sid: player.i });
  const insp = await check('inspector for Player', () => last('form', "m.name === 'inspector'"), r => r && r.items.filter(i => i.k === 'comp').length >= 6);
  const pos = insp.items.find(i => i.k === 'comp' && i.l === 'Transform').items[0];
  await call('formAction', { form: 'inspector', id: pos.id, op: 'set', value: ['1', '2*2', 3] });
  await check('edit a field (math expression)', () => last('form', "m.name === 'inspector'").then(f => f.items.find(i => i.k === 'comp' && i.l === 'Transform').items[0].v), v => v[0] === 1 && v[1] === 4 && v[2] === 3);
  await check('undo', async () => { await call('undo'); await wait(200); return (await last('form', "m.name === 'inspector'")).items.find(i => i.k === 'comp' && i.l === 'Transform').items[0].v; }, v => v[0] === 0 && v[1] === 0.5);
  await check('add component', async () => { await call('addComponent', { value: 'AudioSource' }); return (await last('form', "m.name === 'inspector'")).items.filter(i => i.k === 'comp').map(i => i.l); }, l => l.includes('Audio Source'));
  await check('create objects', async () => { await call('create', { kind: 'Cube' }); await call('create', { kind: 'UI:Button' }); await wait(300); return (await last('hier')).nodes.map(n => n.n); }, n => n.includes('Cube'));
  await check('create script + compile', async () => { const p = await call('createScript', { folder: 'Assets/Scripts', name: 'Spinner' }); const comp = await call('completions'); return { p, has: comp.classes.includes('Spinner') }; }, r => r.p === 'Assets/Scripts/Spinner.cs' && r.has);
  await check('compile error reported', async () => { const t = await call('readText', { path: 'Assets/Scripts/Spinner.cs' }); await fetch('http://127.0.0.1:8094/files/projects/Roll-a-Ball/Assets/Scripts/Spinner.cs', { method: 'PUT', body: t.replace('void Start()\n    {', 'void Start()\n    {\n        int x = 1\n') }); return call('scriptSaved', { path: 'Assets/Scripts/Spinner.cs' }); }, r => !r.ok && r.errors[0].code === 'CS1002');
  await check('fix compile error', async () => { const t = await call('readText', { path: 'Assets/Scripts/Spinner.cs' }); await fetch('http://127.0.0.1:8094/files/projects/Roll-a-Ball/Assets/Scripts/Spinner.cs', { method: 'PUT', body: t.replace('int x = 1\n', '') }); return call('scriptSaved', { path: 'Assets/Scripts/Spinner.cs' }); }, r => r.ok);
  await call('select', { sid: player.i });
  await check('play mode', async () => { await call('play'); await wait(1000); await c.eval(`window.gravity.core.engine.U.Input._virtualAxes.v = 1`); await wait(2500); await c.eval(`window.gravity.core.engine.U.Input._virtualAxes.v = 0`); const st = await last('state'); const z = await c.eval(`window.gravity.core.engine.findByName('Player').transform.position.z`); return { playing: st.playing, z }; }, r => r.playing && r.z > 3);
  await c.shot(path.join(shots, 'play.png'));
  await check('stop restores the scene', async () => { await call('stop'); await wait(400); return c.eval(`window.gravity.core.engine.findByName('Player').transform.position.z`); }, z => Math.abs(z) < 0.01);
  await check('settings form', async () => { await call('form', { form: 'settings', page: 'Player' }); return last('form', "m.name === 'settings'"); }, f => f && f.items.some(i => i.l === 'Default Orientation'));
  await check('lighting form', async () => { await call('form', { form: 'lighting' }); return last('form', "m.name === 'lighting'"); }, f => f && f.items.length > 10);
  await check('save scene', async () => { await call('save'); return (await last('state')).dirty; }, d => d === false);
  await check('asset ops', async () => { const p = await call('createAsset', { kind: 'Material', folder: 'Assets/Materials' }); const r = await call('renameAsset', { path: p, name: 'Red' }); return r; }, r => r === 'Assets/Materials/Red.mat');
  // --- Unity-style editor features ---
  const mouse = async (type, x, y) => c.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'mouse' });
  await check('multi-selection', async () => { const h = await last('hier'); const ids = h.nodes.filter(n => /Ground|Player/.test(n.n)).map(n => n.i); await call('select', { sids: ids }); const st = await last('state'); const sel = await last('sel'); const f = await last('form', "m.name === 'inspector'"); return { n: st.selCount, sids: sel.sids.length, note: !!f.items.find(i => i.k === 'note' && /selected/.test(i.l)) }; }, r => r.n === 2 && r.sids === 2 && r.note);
  await check('multi-edit transform', async () => { const f = await last('form', "m.name === 'inspector'"); const tr = f.items.find(i => i.k === 'comp' && i.l === 'Transform'); await call('formAction', { form: 'inspector', id: tr.items[2].id, op: 'set', value: ['2', '1', '1'] }); return c.eval(`['Ground','Player'].map(n => window.gravity.core.engine.findByName(n).transform.localScale.x)`); }, r => r[0] === 2 && r[1] === 2);
  await check('undo history', async () => { await call('undo'); return call('undoHistory'); }, r => r && Array.isArray(r.undo) && r.redo.length >= 1);
  await check('scene tools and draw modes render', async () => {
    for (const t of ['rect', 'transform', 'scale', 'rotate', 'move']) { await call('setTool', { tool: t }); await wait(120); }
    for (const [k, v] of [['drawMode', 'wireframe'], ['drawMode', 'shadedWireframe'], ['sceneLighting', false], ['sceneFx', false], ['pivotMode', 'center'], ['snap', true], ['gridAxis', 'X']]) { await call('setPref', { key: k, value: v }); await wait(150); }
    for (const [k, v] of [['drawMode', 'shaded'], ['sceneLighting', true], ['sceneFx', true], ['pivotMode', 'pivot'], ['snap', false], ['gridAxis', 'Y']]) await call('setPref', { key: k, value: v });
    await call('toggleHidden', {}); await wait(150); const h = await last('hier'); const hid = h.nodes.filter(n => n.h).length; await call('showAll'); await call('setLayerMask', { mask: 1 }); await wait(150); await call('setLayerMask', { mask: -1 });
    return { hid, errs: c.logs.filter(l => l.type === 'error' || l.type === 'exception').length };
  }, r => r.hid === 2 && r.errs === 0);
  await c.shot(path.join(shots, 'tools.png'));
  await check('create empty parent + center on children', async () => { await call('createEmptyParent'); await call('centerOnChildren'); await wait(200); const h = await last('hier'); const p = h.nodes.find(n => n.n === 'GameObject'); return p ? p.c.map(x => x.n) : null; }, r => r && r.includes('Ground') && r.includes('Player'));
  await call('undo'); await call('undo'); await wait(200);
  await check('drag & drop: object into the Project makes a prefab', async () => { const h = await last('hier'); const cube = h.nodes.find(n => n.n === 'Cube'); await call('dropOnProject', { payload: { kind: 'go', sid: cube.i }, folder: 'Assets' }); await wait(300); return (await last('files')).files.some(f => f.p === 'Assets/Cube.prefab'); }, r => r);
  await check('drag & drop: prefab from Project into the Hierarchy', async () => { const files = (await last('files')).files; const pf = files.find(f => f.t === 'Prefab'); const before = (await last('hier')).nodes.length; await call('dropOnHierarchy', { payload: { kind: 'asset', path: pf.p } }); await wait(300); return (await last('hier')).nodes.length - before; }, d => d === 1);
  await check('drag & drop: object onto an object field', async () => {
    await call('create', { kind: 'Camera' }); await wait(200); const h = await last('hier'); const player2 = h.nodes.find(n => n.n === 'Player');
    const f = await last('form', "m.name === 'inspector'"); await call('addComponent', { value: 'AudioSource' }); const f2 = await last('form', "m.name === 'inspector'");
    const audio = f2.items.find(i => i.k === 'comp' && i.l === 'Audio Source'); const clip = audio.items.find(i => i.k === 'obj');
    await call('formAction', { form: 'inspector', id: clip.id, op: 'drop', value: { kind: 'go', sid: player2.i } }); // wrong type: rejected
    return (await last('toast')).msg;
  }, m => /Type mismatch/.test(m));
  await check('Animation window: create clip, add property, keys', async () => {
    await call('create', { kind: 'Cube' }); await wait(200); const st0 = await last('state');
    await call('anim', { op: 'open' }); const path2 = await call('anim', { op: 'createClip', name: 'Bounce' });
    await call('anim', { op: 'addProp', path: '', type: 'Transform', base: 'localPosition' });
    await call('anim', { op: 'time', t: 0.5 }); const info0 = await last('anim');
    const ky = info0.props.find(p => p.prop === 'localPosition.y');
    await call('anim', { op: 'setValue', key: ky.key, v: 3 });
    const info = await last('anim');
    return { path2, props: info.props.length, keys: info.props.find(p => p.prop === 'localPosition.y').keys.length, len: info.length, sel: st0.selected };
  }, r => r.path2 === 'Assets/Animations/Bounce.anim' && r.props === 3 && r.keys === 3);
  await check('record mode keys inspector edits', async () => {
    await call('anim', { op: 'record', on: true }); await call('anim', { op: 'time', t: 0.25 });
    const f = await last('form', "m.name === 'inspector'"); const tr = f.items.find(i => i.k === 'comp' && i.l === 'Transform');
    await call('formAction', { form: 'inspector', id: tr.items[1].id, op: 'set', value: ['0', '45', '0'] });
    const info = await last('anim'); await wait(250);
    const f2 = await last('form', "m.name === 'inspector'"); const tr2 = f2.items.find(i => i.k === 'comp' && i.l === 'Transform');
    const tint = tr2.items.map(i => i.anim || '-').join(',');
    await call('anim', { op: 'record', on: false }); await call('anim', { op: 'preview', on: false });
    return info.props.map(p => p.prop + ':' + p.keys.length).join(',') + ' tint=' + tint;
  }, r => /localEulerAngles\.y:1/.test(r) && /localPosition\.y:3/.test(r) && /tint=rec,rec,-/.test(r));
  await check('animated clip plays in Play mode', async () => {
    await call('play'); await wait(700); const y = await c.eval(`(() => { const g = [...window.gravity.core.engine.gos].filter(o => o.name === 'Cube').pop(); return g ? g.transform.localPosition.y : null; })()`); await call('stop'); await wait(300); return y;
  }, y => y !== null && y > 0.3);
  await check('profiler samples', async () => { await call('profiler', { on: true }); await call('setPref', { key: 'stats', value: false }); await wait(1200); await call('profiler', { on: false }); return last('prof'); }, p => p && typeof p.cpu === 'number' && p.gos > 5);
  await check('Game view UI editing (drag a button)', async () => {
    const h = await last('hier'); const canvas = h.nodes.find(n => n.n === 'Canvas'); const btn = canvas && canvas.c.find(n => n.n === 'Button'); if (!btn) return 'no button';
    await call('select', { sid: btn.i }); await call('setMode', { mode: 'game' }); await wait(400);
    const r = await c.eval(`(() => { const g = window.gravity.core.engine.resolveRef(${JSON.stringify(btn.i)}); const b = g.$rect.el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, p: g.$rect.anchoredPosition.x }; })()`);
    await mouse('mousePressed', r.x, r.y); await mouse('mouseMoved', r.x + 30, r.y); await mouse('mouseMoved', r.x + 60, r.y); await mouse('mouseReleased', r.x + 60, r.y); await wait(200);
    const p2 = await c.eval(`window.gravity.core.engine.resolveRef(${JSON.stringify(btn.i)}).$rect.anchoredPosition.x`); await call('setMode', { mode: 'scene' });
    return { before: r.p, after: p2 };
  }, r => r && r.after > r.before + 20);
  await check('settings pages', async () => { const out = {}; for (const pg of ['Physics', 'Time', 'Audio', 'Input Manager', 'Editor']) { await call('form', { form: 'settings', page: pg }); out[pg] = (await last('form', "m.name === 'settings'")).items.length; } return out; }, o => o.Physics >= 3 && o['Input Manager'] >= 8);
  await check('bundle for APK export', () => call('bundle'), b => b.ok && b.files.length >= 4 && b.orientation === 'Portrait' && b.projectDir === 'projects/Roll-a-Ball');
  await c.shot(path.join(shots, 'scene.png'));
  const errs = c.logs.filter(l => l.type === 'error' || l.type === 'exception');
  console.log((errs.length ? 'FAIL ' : 'ok   ') + 'browser console errors: ' + errs.length, errs.slice(0, 5).map(l => l.text.slice(0, 200)));
  if (errs.length) fail++;
} catch (e) { console.log('FAIL core', e.message); fail++; }
c.close();
c = await launchChrome({ width: 400, height: 760, port: 9345 });
try {
  await c.goto('http://127.0.0.1:8094/player/index.html');
  await c.waitFor('!!(window.__engine && window.__engine.roots.length > 3)', 30000);
  await new Promise(r => setTimeout(r, 2500));
  await c.key('keyDown', 'w', 'KeyW', 'w'); await new Promise(r => setTimeout(r, 2000)); await c.key('keyUp', 'w', 'KeyW', 'w');
  await check('exported game runs', () => c.eval(`(()=>{const e=window.__engine; return {z:e.findByName('Player').transform.position.z, frames:e.U.Time.frameCount}})()`), r => r.z > 2 && r.frames > 30);
  await c.shot(path.join(shots, 'player.png'));
} catch (e) { console.log('FAIL player', e.message); fail++; }
c.close(); srv.close();
if (fail) { console.log(fail + ' smoke test failures'); process.exit(1); }
console.log('SMOKE TEST PASSED'); process.exit(0);
