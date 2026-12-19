// Drives the real Uni Mobile app on the emulator through the WebView DevTools socket (forwarded to :9222 by adb).
// Creates a project, enters play mode, builds an APK on the device with the native exporter.
import { connect } from './cdp.mjs';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
fs.mkdirSync('/tmp/shots', { recursive: true });
const shot = (n) => { try { fs.writeFileSync(`/tmp/shots/${n}.png`, execSync('adb exec-out screencap -p', { maxBuffer: 64 << 20 })); } catch (e) { console.log('shot failed', e.message); } };
let target;
for (let i = 0; i < 60 && !target; i++) { try { const l = await (await fetch('http://127.0.0.1:9222/json/list')).json(); target = l.find(t => t.type === 'page' && /editor/.test(t.url)); } catch {} if (!target) await new Promise(r => setTimeout(r, 1000)); }
if (!target) { console.log('FAIL no WebView devtools target'); process.exit(1); }
const c = await connect(target.webSocketDebuggerUrl);
let fail = 0;
const check = async (name, expr, test) => { try { const r = await c.eval(expr); const good = test ? test(r) : true; console.log((good ? 'ok   ' : 'FAIL ') + name, JSON.stringify(r).slice(0, 400)); if (!good) fail++; return r; } catch (e) { console.log('FAIL ' + name, e.message.slice(0, 400)); fail++; } };
const wait = ms => `await new Promise(r=>setTimeout(r,${ms}));`;
await check('native bridge present', `(()=>({native: !!window.UniNative, version: window.UniNative && UniNative.appVersion(), ua: navigator.userAgent, w: innerWidth, h: innerHeight, dpr: devicePixelRatio}))()`, r => r.native);
await check('create Roll-a-Ball project (saved to app storage)', `(async()=>{ document.querySelector('.hub-actions .btn.primary').click(); ${wait(500)} document.querySelector('.dlg .btn.primary').click(); for (let i=0;i<120;i++){ const e=window.__editor; if (e && e.engine && e.project && e.engine.roots.length>3) break; ${wait(500)} } const e=window.__editor; return {roots:e.engine.roots.length, errors:e.compileErrors.length, onDisk: UniNative.exists(e.project.dir + '/Assets/Scenes/SampleScene.unity'), dir: e.project.dir}})()`, r => r.roots > 5 && r.errors === 0);
await new Promise(r => setTimeout(r, 2500)); shot('1_scene');
await check('inspector', `(async()=>{const e=window.__editor; e.select(e.engine.findByName('Player')); e.setDock('inspector'); ${wait(800)} return document.querySelectorAll('.comp').length})()`, n => n >= 5);
shot('2_inspector');
await check('play mode', `(async()=>{const e=window.__editor; await e.play(); ${wait(1500)} e.engine.U.Input._virtualAxes.v=1; ${wait(3000)} e.engine.U.Input._virtualAxes.v=0; return {playing:e.engine.playing, z:e.engine.findByName('Player').transform.position.z, text: document.querySelector('#overlay').innerText}})()`, r => r.playing && r.z > 3);
shot('3_play');
await check('stop', `(async()=>{const e=window.__editor; e.stop(); ${wait(1000)} return {playing:e.engine.playing}})()`, r => !r.playing);
await check('code editor', `(async()=>{const e=window.__editor; await e.openScript('Assets/Scripts/PlayerController.cs'); ${wait(800)} return !!document.querySelector('#code')})()`, r => r);
shot('4_code');
await check('close code', `(async()=>{const e=window.__editor; await e.code.close(); ${wait(300)} return !document.querySelector('#code')})()`);
const b = await check('build APK on the phone', `(async()=>{const e=window.__editor; const t0=Date.now(); await e.build(false); ${wait(500)} return {log: document.querySelector('.build-log').textContent.split('\\n').slice(-3).join(' | '), secs: (Date.now()-t0)/1000, pkg: e.project.settings.packageName}})()`, r => /Build completed/.test(r.log));
shot('5_build');
if (b && b.pkg) fs.writeFileSync('/tmp/built_pkg.txt', b.pkg);
const errs = c.logs.filter(l => l.type === 'error' || l.type === 'exception');
console.log((errs.length ? 'FAIL ' : 'ok   ') + 'console errors: ' + errs.length, errs.slice(0, 5).map(l => l.text.slice(0, 300)));
if (errs.length) fail++;
c.close();
console.log(fail ? `ANDROID CHECK: ${fail} failures` : 'ANDROID CHECK PASSED');
process.exit(fail ? 1 : 0);
