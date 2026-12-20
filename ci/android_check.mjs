// Drives Gravity Game Maker on the emulator through the WebView DevTools socket (forwarded to :9222):
// opens a project from a template, selects, plays, opens the code editor and builds an APK on the device.
import { connect } from './cdp.mjs';
import { execSync } from 'node:child_process';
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
await toDart({ t: 'cmd', cmd: 'openProject', name: 'Roll-a-Ball', template: 'rollaball', orientation: 'Portrait' });
let hier = null;
for (let i = 0; i < 60 && !(hier && hier.nodes.length > 5); i++) { await wait(1000); hier = await last('hier'); }
await check('project opened from the Hub', () => hier, h => h && h.nodes.length >= 8);
await wait(2500); shot('2_editor');
const player = hier && hier.nodes.find(n => n.n === 'Player');
if (player) { await call('select', { sid: player.i }); await wait(1500); shot('3_inspector'); }
await check('inspector', () => last('form', "m.name === 'inspector'"), f => f && f.items.length > 5);
await check('play mode', async () => { await call('play'); await wait(1500); await c.eval('window.gravity.core.engine.U.Input._virtualAxes.v = 1'); await wait(2500); await c.eval('window.gravity.core.engine.U.Input._virtualAxes.v = 0'); shot('4_play'); return c.eval(`window.gravity.core.engine.findByName('Player').transform.position.z`); }, z => z > 3);
await call('stop'); await wait(800);
await call('setMode', { mode: 'scene' });
await c.eval(`window.gravity.core.openScript('Assets/Scripts/PlayerController.cs', 12), true`); await wait(2500); shot('5_code');
execSync('adb shell input keyevent 4'); await wait(1500);
await toDart({ t: 'cmd', cmd: 'buildSettings' }); await wait(2000); shot('6_build_settings');
execSync('adb shell input keyevent 4'); await wait(1000);
await toDart({ t: 'cmd', cmd: 'build' });
let built = null;
for (let i = 0; i < 60 && !built; i++) { await wait(1000); built = (await c.eval(`window.__hostLog.filter(m => m.t === 'log').flatMap(m => m.entries).map(e => e.msg).find(m => /Build completed|Build failed/.test(m)) || null`)); }
shot('7_built');
await check('APK built on the phone', () => built, b => b && /Build completed/.test(b));
fs.writeFileSync('/tmp/built_pkg.txt', 'com.defaultcompany.rollaball');
const errs = c.logs.filter(l => l.type === 'error' || l.type === 'exception');
console.log((errs.length ? 'WARN ' : 'ok   ') + 'web console errors: ' + errs.length, errs.slice(0, 5).map(l => l.text.slice(0, 300)));
c.close();
console.log(fail ? `ANDROID CHECK: ${fail} failures` : 'ANDROID CHECK PASSED');
process.exit(fail ? 1 : 0);
