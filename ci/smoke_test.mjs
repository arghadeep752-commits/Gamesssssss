// Headless Chrome walkthrough of the editor and of an exported game (runs in CI before the Android build).
import { serve, launchChrome } from './cdp.mjs';
import { makeGame } from './make_game.mjs';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.join(root, 'logs', 'smoke'); fs.mkdirSync(shots, { recursive: true });
makeGame('rollaball', '/tmp/uni-smoke-game');
const srv = await serve(path.join(root, 'web'), 8094, { '/game/': '/tmp/uni-smoke-game' });
let fail = 0;
const check = async (c, name, fn, test) => {
  try { const r = await fn(); const good = test ? test(r) : true; console.log((good ? 'ok   ' : 'FAIL ') + name, JSON.stringify(r).slice(0, 300)); if (!good) fail++; }
  catch (e) { console.log('FAIL ' + name, e.message.slice(0, 500)); fail++; }
};
const wait = ms => `await new Promise(r=>setTimeout(r,${ms}));`;
// --- editor
let c = await launchChrome({ width: 400, height: 800, port: 9344 });
try {
  await c.goto('http://127.0.0.1:8094/editor/index.html');
  await c.waitFor('document.querySelector("#hub")', 20000);
  await c.shot(path.join(shots, 'hub.png'));
  await check(c, 'create Roll-a-Ball project', () => c.eval(`(async()=>{ document.querySelector('.hub-actions .btn.primary').click(); ${wait(300)} document.querySelector('.dlg .btn.primary').click(); return true })()`));
  await c.waitFor('window.__editor.project && window.__editor.engine && window.__editor.engine.roots.length > 3', 40000);
  await new Promise(r => setTimeout(r, 1500));
  await check(c, 'scene loaded, scripts compiled', () => c.eval(`(()=>{const e=window.__editor; return {roots:e.engine.roots.length, errors:e.compileErrors.length, classes:Object.keys(e.engine.scriptClasses)}})()`), r => r.roots > 5 && r.errors === 0 && r.classes.includes('PlayerController'));
  await c.shot(path.join(shots, 'scene.png'));
  await check(c, 'inspector shows Player components', () => c.eval(`(async()=>{const e=window.__editor; e.select(e.engine.findByName('Player')); e.setDock('inspector'); ${wait(500)} return document.querySelectorAll('.comp').length})()`), n => n >= 5);
  await c.shot(path.join(shots, 'inspector.png'));
  await check(c, 'play mode: ball rolls and collects', () => c.eval(`(async()=>{const e=window.__editor; await e.play(); ${wait(1200)} e.engine.U.Input._virtualAxes.v=1; ${wait(2500)} e.engine.U.Input._virtualAxes.v=0; return {playing:e.engine.playing, z:e.engine.findByName('Player').transform.position.z, text: document.querySelector('#overlay').innerText}})()`), r => r.playing && r.z > 3);
  await c.shot(path.join(shots, 'play.png'));
  await check(c, 'stop restores scene', () => c.eval(`(async()=>{const e=window.__editor; e.stop(); ${wait(800)} return {playing:e.engine.playing, z:e.engine.findByName('Player').transform.position.z}})()`), r => !r.playing && Math.abs(r.z) < 0.01);
  await check(c, 'code editor + compile error + fix', () => c.eval(`(async()=>{const e=window.__editor; await e.openScript('Assets/Scripts/PlayerController.cs'); ${wait(400)} const ta=document.querySelector('#code textarea'); ta.value = ta.value.replace('count = 0;','count = 0'); await e.code.save(); ${wait(300)} const errs=e.compileErrors.map(x=>x.code); ta.value = ta.value.replace('count = 0\\n','count = 0;\\n'); await e.code.save(); const after=e.compileErrors.length; await e.code.close(); return {errs, after}})()`), r => r.errs.includes('CS1002') && r.after === 0);
  await check(c, 'create UI button, cube, new script', () => c.eval(`(async()=>{const e=window.__editor; e.createGO('UI:Button'); e.createGO('Cube'); await e.createScript('Assets/Scripts','Spinner'); e.engine.addComponent(e.selected, e.engine.scriptClasses.Spinner); await e.saveScene(); return e.selected.components.map(c=>c.constructor.$typeName||c.constructor.name)})()`), r => r.includes('Spinner'));
  await c.shot(path.join(shots, 'created.png'));
  await check(c, 'undo', () => c.eval(`(()=>{const e=window.__editor; const n=e.engine.allObjects().length; e.undo(); return [n, e.engine.allObjects().length]})()`), r => r[1] < r[0]);
  const errs = c.logs.filter(l => l.type === 'error' || /Uncaught|TypeError|ReferenceError/.test(l.text));
  console.log((errs.length ? 'FAIL ' : 'ok   ') + 'editor console errors: ' + errs.length, errs.slice(0, 5).map(l => l.text.slice(0, 200)));
  if (errs.length) fail++;
} catch (e) { console.log('FAIL editor', e.message); fail++; }
c.close();
// --- exported game player
c = await launchChrome({ width: 400, height: 760, port: 9345 });
try {
  await c.goto('http://127.0.0.1:8094/player/index.html');
  await c.waitFor('window.__engine && window.__engine.roots.length > 3', 30000);
  await new Promise(r => setTimeout(r, 2500));
  await c.key('keyDown', 'w', 'KeyW', 'w'); await new Promise(r => setTimeout(r, 2000)); await c.key('keyUp', 'w', 'KeyW', 'w');
  await check(c, 'player runs the game', () => c.eval(`(()=>{const e=window.__engine; return {z:e.findByName('Player').transform.position.z, frames:e.U.Time.frameCount}})()`), r => r.z > 2 && r.frames > 30);
  await c.shot(path.join(shots, 'player.png'));
} catch (e) { console.log('FAIL player', e.message); fail++; }
c.close(); srv.close();
if (fail) { console.log(fail + ' smoke test failures'); process.exit(1); }
console.log('SMOKE TEST PASSED');
