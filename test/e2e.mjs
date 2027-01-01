// Runs the real app on an Android emulator: pairs it through Android's own settings like the user
// does, then uses it like Claude does. A small stand-in app takes the place of Alight Motion.
// node --experimental-strip-types test/e2e.mjs <folder with the apks and media> <results folder>
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { Readable } from 'node:stream';
import { handle } from '../relay/functions/palax/core.ts';
import { memoryBus } from './memory_bus.ts';

const [files, out] = process.argv.slice(2);
const APP = 'com.arghadeep.autopalax';
mkdirSync(out, { recursive: true });
const lines = [];
const log = (t) => { console.log(t); lines.push(t); writeFileSync(`${out}/log.txt`, lines.join('\n')); };
const adb = (...a) => execFileSync('adb', a, { maxBuffer: 1 << 28, timeout: 120000 });
const sh = (c) => adb('shell', c).toString().trim();
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
let shots = 0;
const num = () => String(++shots).padStart(2, '0');
const screen = (name) => { try { writeFileSync(`${out}/${num()}-${name}.png`, adb('exec-out', 'screencap', '-p')); } catch (e) { log(`screencap failed: ${e.message}`); } };
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; log(`${ok ? 'PASS' : 'FAIL <<<<'} ${name}${detail ? `\n    ${String(detail).slice(0, 1500).replaceAll('\n', '\n    ')}` : ''}`); return ok; };
const note = (name, detail) => log(`NOTE ${name}: ${String(detail).slice(0, 1500)}`);

// ------------------------------------------------ the relay
const bus = memoryBus();
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://10.0.2.2');
  if (url.pathname === '/picture.jpg') { const d = readFileSync(`${files}/picture.jpg`); res.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': d.length }); return res.end(d); }
  if (url.pathname === '/page') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<html>'); }
  const stop = new AbortController();
  res.on('close', () => stop.abort());
  const body = req.method === 'POST' ? Readable.toWeb(req) : undefined;
  const answer = await handle(new Request(url, { method: req.method, headers: req.headers, body, duplex: 'half', signal: stop.signal }), url.pathname.replace('/functions/v1/palax', ''), bus);
  res.writeHead(answer.status, Object.fromEntries(answer.headers));
  res.flushHeaders();
  if (answer.body) for await (const part of answer.body) res.write(part);
  res.end();
}).listen(8787);

// ------------------------------------------------ helpers
const ui = () => { for (let i = 0; i < 4; i++) { sh('rm -f /sdcard/ui.xml; uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; true'); const x = sh('cat /sdcard/ui.xml 2>/dev/null || true'); if (x) return x; } return ''; };
async function tapText(text, tries = 8) {
  for (let i = 0; i < tries; i++) {
    const m = ui().match(new RegExp(`(?:text|content-desc)="(?:${text})"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`, 'i'));
    if (m) { const [x1, y1, x2, y2] = m.slice(1).map(Number); sh(`input tap ${(x1 + x2) >> 1} ${(y1 + y2) >> 1}`); await sleep(1.2); return true; }
    await sleep(1);
  }
  return false;
}
let url, id = 0;
async function rpc(method, params = {}) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'mcp-protocol-version': '2025-11-25' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
  return await r.json();
}
async function raw(name, args = {}) {
  const t = Date.now();
  const r = await rpc('tools/call', { name, arguments: args });
  let text = r.error ? `RPC ERROR ${r.error.message}` : '';
  let pictures = 0;
  for (const c of r.result?.content ?? []) if (c.type === 'image') { const f = `${num()}-claude-${name}.jpg`; writeFileSync(`${out}/${f}`, Buffer.from(c.data, 'base64')); text += `[${f}] `; pictures++; } else text += c.text;
  return { ok: !r.error && !r.result.isError, text, pictures, s: ((Date.now() - t) / 1000).toFixed(1) };
}
async function tool(name, args = {}, want = true, contains = '') {
  const r = await raw(name, args);
  check(`${name} ${JSON.stringify(args).slice(0, 110)} (${r.s} s)`, r.ok === want && r.text.includes(contains), r.text);
  return r.text;
}
const where = (text, label) => { const m = text.match(new RegExp(`\\((\\d+), (\\d+)\\) "?[^\\n]*${label}`)); return m ? { x: +m[1], y: +m[2] } : null; };
const start = (extra = '') => sh(`am start -n ${APP}/.MainActivity ${extra}`);
const layers = async () => Number((await raw('read_screen')).text.match(/Layers: (\d+)/)?.[1] ?? -1);
const api = Number(sh('getprop ro.build.version.sdk'));

async function pairLikeAUser() {
  sh('settings put global development_settings_enabled 1');
  start(); await sleep(3);
  check('tapped Set up', await tapText('Set up'));
  await sleep(1); screen('guide');
  sh('settings put global adb_wifi_enabled 1'); await sleep(2);
  screen('wifi-question');
  await tapText('Always allow on this network', 3);
  await tapText('Allow', 3);
  sh("am start -a android.settings.APPLICATION_DEVELOPMENT_SETTINGS --es ':settings:fragment_args_key' toggle_adb_wireless"); await sleep(3);
  screen('developer-options');
  check('opened Wireless debugging', await tapText('Wireless debugging'));
  await sleep(2); screen('wireless-debugging');
  check('opened the pairing window', await tapText('Pair device with pairing code'));
  await sleep(3);
  const code = ui().match(/text="(\d{6})"/)?.[1];
  screen('pairing-window');
  if (!check('Android shows a code', !!code)) return false;
  sh('cmd statusbar expand-notifications'); await sleep(3);
  screen('notification');
  check('the notification asks for the code', await tapText('Enter the code'));
  await sleep(1);
  sh(`input text ${code}`); await sleep(1); screen('code-typed');
  if (!(await tapText('Send', 2))) sh('input keyevent 66');
  await sleep(1);
  sh('cmd statusbar collapse');
  return true;
}
async function waitFor(what, seconds, test) {
  for (let i = 0; i < seconds; i++) { const r = await raw('get_status'); if (test(r.text)) { check(`${what} (after ${i} s)`, true, r.text); return true; } await sleep(1); }
  return check(what, false, (await raw('get_status')).text + '\n' + sh('tail -c 1500 /data/local/tmp/auto_palax.log 2>/dev/null; logcat -d -s AutoPalaxStarter AutoPalaxHelper AutoPalaxTest AndroidRuntime | tail -40'));
}

async function main() {
  adb('wait-for-device');
  log(`Android ${sh('getprop ro.build.version.release')}, second screens: ${sh('pm list features').includes('activities_on_secondary_displays')}`);
  sh('settings put global hide_error_dialogs 1; settings put global verifier_verify_adb_installs 0; settings put system accelerometer_rotation 0; wm density 320; settings put system screen_off_timeout 1800000; logcat -c');
  log(adb('install', `${files}/test.apk`).toString().trim() + ' ' + adb('install', '-g', `${files}/standin.apk`).toString().trim());
  adb('push', `${files}/clip.mp4`, '/sdcard/Movies/clip.mp4');
  sh('content call --uri content://media --method scan_volume --arg external_primary >/dev/null 2>&1; true');
  sh('input keyevent 82; wm dismiss-keyguard');

  start(); await sleep(7);
  screen('first-start');
  const first = ui();
  check('shows what to do', first.includes('Get ready') && first.includes('Hidden screen'));
  check('the service is running', sh(`dumpsys activity services ${APP}`).includes('isForeground=true'));
  const secret = sh(`run-as ${APP} cat shared_prefs/palax.xml`).match(/name="secret">([^<]+)</)?.[1];
  url = `http://127.0.0.1:8787/functions/v1/palax/c/${createHash('sha256').update('palax-connector:' + secret).digest('base64url')}/mcp`;
  check('tools/list', (await rpc('tools/list')).result?.tools?.length === 20, (await rpc('tools/list')).result?.tools?.length);
  await tool('get_status', {}, true, 'The hidden screen is off');
  await tool('tap', { x: 5, y: 5 }, false, 'hidden screen is off');
  await tool('list_media', {}, false, 'may not see');
  for (const p of api >= 33 ? ['READ_MEDIA_VIDEO', 'READ_MEDIA_IMAGES', 'READ_MEDIA_AUDIO', 'POST_NOTIFICATIONS'] : ['READ_EXTERNAL_STORAGE']) sh(`pm grant ${APP} android.permission.${p}`);

  // ---------------------------------------------- pairing
  await pairLikeAUser();
  if (!(await waitFor('the hidden screen is ready after pairing', 40, (t) => t.includes('Ready. Call open')))) {
    screen('pairing-failed');
    log('Going on without pairing');
    start('--es adb 127.0.0.1:5555'); await sleep(8);
    if (!(await raw('get_status')).text.includes('Ready.')) { start('--es adb 10.0.2.2:5555'); await sleep(8); }
    await waitFor('the helper runs', 20, (t) => t.includes('Ready. Call open'));
  }
  start(); await sleep(2); screen('after-pairing');

  // ---------------------------------------------- working in the editor
  const opened = await tool('open_alight_motion', {}, true, 'hidden screen');
  start(); await sleep(3); screen('side-by-side');
  let text = await tool('read_screen', {}, true, 'Stand-in editor');
  const add = where(text, 'Add layer');
  await tool('tap', { ...add, then: 'text' }, true, 'Layers: 1');
  await tool('tap', { ...add, times: 3, then: 'text' }, true, 'Layers: 4');
  await tool('tap', { ...add, hold_ms: 800, then: 'text' }, true, 'Held');
  await tool('tap', { ...where(text, 'Layer name'), then: 'nothing' });
  await tool('type_text', { text: 'ত্রিপুরা নাচ 2027', then: 'text' }, true, 'ত্রিপুরা নাচ 2027');
  await tool('type_text', { text: '!', add: true, then: 'text' }, true, 'ত্রিপুরা নাচ 2027!');
  const bar = where(text, 'slider');
  await tool('swipe', { x: 60, y: bar.y, to_x: 640, to_y: bar.y, then: 'text' }, true, 'Value: ');
  check('the slider moved', Number((await raw('read_screen')).text.match(/Value: (\d+)/)?.[1]) > 70);
  const preview = where((await raw('read_screen')).text, 'Preview') ?? { x: 360, y: 800 };
  await tool('do_steps', { steps: [{ do: 'pinch', ...preview, scale: 2.5 }, { do: 'tap', ...add }, { do: 'tap', ...add }, { do: 'wait', ms: 300 }], then: 'text' }, true, 'Layers: 6');
  check('pinching zooms', Number((await raw('read_screen')).text.match(/Zoom: ([\d.]+)/)?.[1]) > 1.5, (await raw('read_screen')).text.match(/Zoom: .*/)?.[0]);
  await tool('do_steps', { steps: [{ do: 'tap', ...add }, { do: 'tap', x: 5000, y: 1 }] }, true, 'Step 2 (tap) failed');
  await tool('take_screenshot', {});
  await tool('take_screenshot', { region: [0, 0, 360, 300] }, true, 'Enlarged');
  await tool('swipe', { x: 360, y: 1400, to_x: 360, to_y: 300, then: 'text' }, true, 'Row 1');

  // ---------------------------------------------- project files
  const xml = '<?xml version="1.0" encoding="UTF-8" ?>\n<scene title="Diwali" width="1080" height="1920" totalTime="3000" fps="30">\n<shape id="1" label="Back" startTime="0" endTime="3000"/>\n<text id="2" label="Title" startTime="0" endTime="3000"><content>শুভ দীপাবলি</content></text>\n</scene>';
  await tool('write_project_file', { name: 'diwali', xml: xml.replace('</text>', '') }, true, 'cannot be read');
  await tool('open_project_file', { name: 'diwali' }, false, 'cannot be read');
  await tool('write_project_file', { name: 'diwali', xml }, true, 'No mistakes found');
  await tool('edit_project_file', { name: 'diwali', edits: [{ find: 'title="Diwali"', replace: 'title="Diwali 2"' }] }, true, 'No mistakes found');
  await tool('edit_project_file', { name: 'diwali', edits: [{ find: 'startTime="0"', replace: 'startTime="5"' }] }, false, 'is there 2 times');
  await tool('read_project_file', { name: 'diwali' }, true, 'Diwali 2');
  await tool('open_project_file', { name: 'diwali', then: 'text' }, true, 'Imported: Diwali 2, 2 layers');
  await tool('do_steps', { steps: [{ do: 'key', key: 'back' }, { do: 'swipe', x: 360, y: 400, to_x: 360, to_y: 1500, ms: 200 }], then: 'nothing' });
  await sleep(1);
  text = (await raw('read_screen')).text;
  const share = where(text, 'Share XML');
  if (check('back in the editor', !!share, text)) {
    await tool('tap', { ...share, then: 'screenshot' });
    await sleep(2);
    text = (await raw('read_screen')).text;
    const us = where(text, 'Auto Palax');
    if (check('Auto Palax is in the share list', !!us, text)) { await tool('tap', { ...us, then: 'nothing' }); await sleep(2.5); }
  }
  await tool('list_project_files', {}, true, 'My project');
  await tool('read_project_file', { name: 'My project' }, true, 'From the editor');
  await tool('delete_project_file', { name: 'My project' }, true, 'Deleted');

  // ---------------------------------------------- media
  text = await tool('list_media', { kind: 'video' }, true, 'clip.mp4');
  const clip = text.match(/v\d+/)?.[0];
  await tool('look_at_media', { id: clip, frames: 6 }, true, 'with sound');
  await tool('analyze_sound', { id: clip }, true, 'Tempo: 1');
  await tool('add_media', { url: 'http://10.0.2.2:8787/picture.jpg', name: 'ছবি' }, true, 'Saved');
  await tool('add_media', { url: 'http://10.0.2.2:8787/page' }, false, 'web page');
  const pic = (await raw('list_media', { kind: 'image' })).text.match(/i\d+/)?.[0];
  await tool('look_at_media', { id: pic }, true, '640x360');

  // ---------------------------------------------- in the background
  await raw('open_alight_motion');
  sh('input keyevent 3'); await sleep(2);
  text = (await raw('read_screen')).text;
  const again = where(text, 'Add layer') ?? add;
  let before = await layers();
  await tool('tap', { ...again }, true);
  check('works while the app is closed', (await layers()) === before + 1, `${before} -> ${await layers()}`);
  screen('home-screen');
  sh('am start -a android.settings.SETTINGS'); await sleep(2);
  before = await layers();
  await raw('tap', { ...again, then: 'nothing' });
  check('works while another app is open', (await layers()) === before + 1);
  check('the other app stays in front', sh('dumpsys activity activities').match(/topResumedActivity=.*|mResumedActivity: .*/g)?.join(' ').includes('settings'), sh('dumpsys activity activities | grep -i -E "ResumedActivity"'));

  // Android ends the app.
  const pid = sh(`pidof ${APP}`);
  sh(`run-as ${APP} kill -9 ${pid}`); await sleep(1);
  check('the app was ended', sh(`pidof ${APP} || true`) !== pid);
  await waitFor('comes back by itself', 40, (t) => t.includes('It is open'));
  before = await layers();
  check('the editor went on meanwhile', before > 1, before);
  await raw('tap', { ...again, then: 'nothing' });
  check('works after that', (await layers()) === before + 1);
  await tool('take_screenshot', {});

  // ---------------------------------------------- phone in the pocket
  if (api < 33) {
    sh('input keyevent 223'); await sleep(6);
    note('power button, no lock', sh('dumpsys power | grep -E "mWakefulness=|Display Power|mWakeLocks|AutoPalax"') + ' ' + sh('dumpsys SurfaceFlinger | grep -i -E "powerMode" | head -3; true'));
    before = await layers();
    await raw('tap', { ...again, then: 'nothing' });
    check('goes on after the power button, phone without lock', (await layers()) === before + 1, sh('logcat -d -s AutoPalaxHelper AutoPalaxTest | tail -15'));
    await tool('take_screenshot', {});
    sh('input keyevent 223'); await sleep(4);
    note('pressed again', sh('dumpsys power | grep -E "mWakefulness=|AutoPalax"'));
    screen('light-again');
  }
  sh('locksettings set-pin 1234'); await sleep(1);
  sh('input keyevent 223'); await sleep(20);
  before = await layers();
  const locked = await raw('tap', { ...again });
  const after = await layers();
  if (api >= 33) check('goes on while the phone is locked with a PIN', after === before + 1, locked.text);
  else note('locked with a PIN on this Android', `${before} -> ${after}: ${locked.text}`);
  screen('locked');
  sh('input keyevent 224'); await sleep(1); sh('locksettings clear --old 1234; wm dismiss-keyguard; input keyevent 82'); await sleep(2);

  // ---------------------------------------------- off, on, and a new version
  start(); await sleep(3);
  screen('alight-motion-pane');
  const taken = sh('pidof auto_palax');
  sh(`run-as ${APP} true`);
  log(adb('install', '-r', `${files}/test-newer.apk`).toString().trim()); await sleep(1);
  start();
  await waitFor('a new version takes over', 40, (t) => t.includes('Ready. Call open') || t.includes('It is open') || t.includes('not open now'));
  check('the helper is new as well', sh('pidof auto_palax') !== taken && sh('pidof auto_palax') !== '', `${taken} -> ${sh('pidof auto_palax')}`);
  await tool('open_alight_motion', {}, true, 'hidden screen');
  await tool('read_screen', {}, true, 'Stand-in editor');

  // ---------------------------------------------- phones without second screens
  start('--ez main_only true'); await sleep(1);
  sh(`run-as ${APP} kill -9 $(pidof ${APP})`); await sleep(6); start(); await sleep(4);
  await tool('open_alight_motion', { restart: true }, true, "phone's own screen");
  text = (await raw('read_screen')).text;
  await tool('tap', { ...(where(text, 'Add layer') ?? again), then: 'screenshot' });
  check('works on the own screen', (await layers()) === 1, await layers());
  sh('am start -a android.settings.SETTINGS'); await sleep(2);
  await tool('tap', { ...again }, false, 'another app on the screen');
  screen('own-screen');
}

try { await main(); } catch (e) { failed++; log(`STOPPED ${e.stack}`); screen('stopped'); }
writeFileSync(`${out}/logcat.txt`, adb('logcat', '-d').toString().split('\n').filter((l) => /AutoPalax|palax|AndroidRuntime|FATAL|ADB_WIFI|adbd|DisplayManager|VirtualDisplay/i.test(l)).slice(-1500).join('\n'));
writeFileSync(`${out}/helper.txt`, sh('cat /data/local/tmp/auto_palax.log 2>/dev/null; true'));
log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
process.exit(failed ? 1 : 0);
