// Headless Chrome test of the editor core (the part inside the app's WebView) and of an exported game.
import { launchChrome } from './cdp.mjs';
import { startDevServer } from './dev_server.mjs';
import { makeGame } from './make_game.mjs';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.join(root, 'logs', 'smoke'); fs.mkdirSync(shots, { recursive: true });
fs.rmSync('/tmp/gravity-smoke', { recursive: true, force: true });
makeGame('rollaball', '/tmp/gravity-smoke-game');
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
  await check('open Roll-a-Ball template', () => call('open', { name: 'Roll-a-Ball', template: 'rollaball', orientation: 'Portrait' }), r => r === 'Roll-a-Ball');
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
