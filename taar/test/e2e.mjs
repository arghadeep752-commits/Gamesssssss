// Runs the real app on an Android emulator and uses it like Claude does. The emulator plays both
// phones: the app connects to the debugging service of the same Android. A small server here plays
// the relay, a download page and a bootloader.
// node --experimental-strip-types test/e2e.mjs <app.apk> <small test.apk> <results folder> [release.apk]
// MUST_ASK=1 when this Android has to ask "Allow USB debugging?".
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { Readable } from 'node:stream';
import { handle } from '../relay/supabase/functions/taar/core.ts';
import { memoryBus } from './memory_bus.ts';

const [apk, testApk, out, releaseApk] = process.argv.slice(2);
const APP = 'com.arghadeep.taar';
mkdirSync(out, { recursive: true });
const lines = [];
const log = (t) => { console.log(t); lines.push(t); writeFileSync(`${out}/log.txt`, lines.join('\n')); };
const adb = (...a) => execFileSync('adb', a, { maxBuffer: 1 << 28, timeout: 120000 });
const sh = (c) => adb('shell', c).toString().trim();
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
let shots = 0;
const screen = (name) => { try { writeFileSync(`${out}/${String(++shots).padStart(2, '0')}-${name}.png`, adb('exec-out', 'screencap', '-p')); } catch (e) { log(`screencap failed: ${e.message}`); } };
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; log(`${ok ? 'PASS' : 'FAIL <<<<'} ${name}${detail ? `\n    ${String(detail).slice(0, 1200).replaceAll('\n', '\n    ')}` : ''}`); };

// ------------------------------------------------ the relay and the download page
const bus = memoryBus();
const image = Buffer.concat([randomBytes(3_000_000), Buffer.alloc(9_000_000), randomBytes(5_000_000)]);
const small = randomBytes(700_000);
let cutOnce = true;
const files = { '/test.apk': readFileSync(testApk), '/system.img': image, '/boot.img': small };
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://10.0.2.2');
  if (files[url.pathname]) {
    const data = files[url.pathname];
    const from = Number(req.headers.range?.match(/bytes=(\d+)-/)?.[1] ?? 0);
    res.writeHead(from ? 206 : 200, { 'content-length': data.length - from });
    // The first download breaks off in the middle, like on a bad connection.
    if (url.pathname === '/system.img' && cutOnce) { cutOnce = false; res.write(data.subarray(0, 6_000_000), () => setTimeout(() => res.destroy(), 300)); return; }
    return res.end(data.subarray(from));
  }
  const path = url.pathname.replace('/functions/v1/taar', '');
  const stop = new AbortController();
  res.on('close', () => stop.abort());
  const body = req.method === 'POST' ? Readable.toWeb(req) : undefined;
  const answer = await handle(new Request(url, { method: req.method, headers: req.headers, body, duplex: 'half', signal: stop.signal }), path, bus);
  res.writeHead(answer.status, Object.fromEntries(answer.headers));
  res.flushHeaders();
  if (answer.body) for await (const part of answer.body) res.write(part);
  res.end();
}).listen(8787);

// ------------------------------------------------ a bootloader (fastboot over TCP)
const flashed = [];
const heard = [];
net.createServer((s) => {
  let buf = Buffer.alloc(0), hello = false, want = 0, got = [], last = null;
  const say = (t) => { const b = Buffer.alloc(8 + t.length); b.writeBigUInt64BE(BigInt(t.length)); b.write(t, 8); s.write(b); };
  const vars = { product: 'testphone', unlocked: 'yes', 'max-download-size': '0x400000', 'has-slot:boot': 'yes', 'current-slot': 'a' };
  s.on('error', () => {});
  s.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    if (!hello && buf.length >= 4) { hello = true; buf = buf.subarray(4); s.write('FB01'); }
    while (hello && buf.length >= 8) {
      const n = Number(buf.readBigUInt64BE());
      if (buf.length < 8 + n) return;
      const m = buf.subarray(8, 8 + n); buf = buf.subarray(8 + n);
      if (want > 0) { got.push(Buffer.from(m)); want -= n; if (want === 0) { last = Buffer.concat(got); say('OKAY'); } continue; }
      const c = m.toString(); heard.push(c);
      if (c.startsWith('getvar:')) say(vars[c.slice(7)] ? `OKAY${vars[c.slice(7)]}` : 'FAILunknown');
      else if (c.startsWith('download:')) { want = parseInt(c.slice(9), 16); got = []; say(want > 0x400000 ? 'FAILtoo large' : `DATA${c.slice(9)}`); }
      else if (c.startsWith('flash:')) { flashed.push([c.slice(6), last]); say('INFOwriting'); say('OKAY'); }
      else say('OKAY');
    }
  });
}).listen(8788);

// ------------------------------------------------ helpers
const ui = () => { for (let i = 0; i < 4; i++) { sh('rm -f /sdcard/ui.xml; uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; true'); const x = sh('cat /sdcard/ui.xml 2>/dev/null || true'); if (x) return x; } return ''; };
async function tapText(text, tries = 6) {
  for (let i = 0; i < tries; i++) {
    const m = ui().match(new RegExp(`(?:text|content-desc)="(?:${text})"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`, 'i'));
    if (m) { const [x1, y1, x2, y2] = m.slice(1).map(Number); sh(`input tap ${(x1 + x2) >> 1} ${(y1 + y2) >> 1}`); await sleep(1); return true; }
    await sleep(1);
  }
  return false;
}
let url, id = 0;
async function rpc(method, params = {}) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'mcp-protocol-version': '2025-11-25' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
  return await r.json();
}
async function tool(name, args = {}, want = true, contains = '') {
  const t = Date.now();
  const r = await rpc('tools/call', { name, arguments: args });
  let text = r.error ? `RPC ERROR ${r.error.message}` : '';
  for (const c of r.result?.content ?? []) if (c.type === 'image') { writeFileSync(`${out}/${String(++shots).padStart(2, '0')}-claude-sees.jpg`, Buffer.from(c.data, 'base64')); text += `[picture ${c.data.length}] `; } else text += c.text;
  check(`${name} ${JSON.stringify(args).slice(0, 90)} (${((Date.now() - t) / 1000).toFixed(1)} s)`, !r.error && !r.result.isError === want && text.includes(contains), text);
  return text;
}
const start = (extra = '') => sh(`am start -n ${APP}/.MainActivity ${extra}`);

async function main() {
  adb('wait-for-device');
  log(`Android ${sh('getprop ro.build.version.release')}, adbd asks: ro.adb.secure=${sh('getprop ro.adb.secure')}`);
  sh('settings put global hide_error_dialogs 1; settings put global verifier_verify_adb_installs 0; settings put system accelerometer_rotation 0; wm density 420; logcat -c');
  log(sh('ss -ltn 2>/dev/null || netstat -ltn 2>/dev/null || true'));
  log(adb('install', '-g', apk).toString().trim());
  start(); await sleep(8);
  screen('first-start');
  check('explains what to do', ui().includes('Connect the other phone'));
  check('the service is running', sh(`dumpsys activity services ${APP}`).includes('isForeground=true'));

  const secret = sh(`run-as ${APP} cat shared_prefs/taar.xml`).match(/name="secret">([^<]+)</)?.[1];
  check('has a secret', /^[\w-]{43}$/.test(secret ?? ''));
  url = `http://127.0.0.1:8787/functions/v1/taar/c/${createHash('sha256').update('taar-connector:' + secret).digest('base64url')}/mcp`;
  check('tools/list', (await rpc('tools/list')).result?.tools?.length === 26);
  await tool('get_status', {}, true, 'No phone is on the cable');
  await tool('take_screenshot', {}, false, 'No phone is on the cable');

  // Old emulators have no port of their own for debugging, only the one on the host.
  const debugPort = /[:.]5555\s/.test(sh('ss -ltn 2>/dev/null; netstat -ltn 2>/dev/null; true')) ? '127.0.0.1:5555' : '10.0.2.2:5555';
  log(`Debugging at ${debugPort}`);
  start(`--es adb ${debugPort}`);
  await sleep(5);
  if (ui().match(/Allow USB debugging|USB debugging\?/)) {
    screen('allow-question');
    await tool('get_status', {}, true, 'Allow USB debugging');
    await tapText('Always allow from this computer');
    check('Allow was tapped', await tapText('Allow|OK'));
  } else check('this Android does not ask for debugging', process.env.MUST_ASK !== '1');
  let status = '';
  for (let i = 0; i < 15 && !status.includes('Connected to'); i++) { await sleep(1); status = (await rpc('tools/call', { name: 'get_status', arguments: {} })).result.content[0].text; }
  check('connected', status.includes('Connected to') && status.includes('Code name') && status.includes('Battery:'), status);
  screen('connected');

  await tool('run_shell', { command: 'echo hi; echo no >&2; exit 4' }, true, '[exit code 4]');
  await tool('run_shell', { command: 'sleep 9', timeout_s: 2 }, true, 'too long');
  await tool('open_app', { package: 'com.android.settings' }, true, 'Opened');
  await sleep(3);
  await tool('take_screenshot', {}, true, '[picture');
  const seen = await tool('read_screen', {}, true, 'App: com.android.settings');
  const row = seen.match(/\((\d+), (\d+)\) "(?:Display|Battery|Sound[^"]*|Storage|Apps[^"]*)"/);
  check('found something to tap', !!row, row?.[0]);
  if (row) { await tool('tap', { x: +row[1], y: +row[2] }); await sleep(2); const next = await tool('read_screen'); check('the tap opened a page', next !== seen); }
  await tool('press_key', { key: 'home' });
  await tool('swipe', { x1: 300, y1: 900, x2: 300, y2: 300 });
  await tool('press_key', { key: 'nonsense' }, false, 'Unknown key');
  await tool('list_apps', { query: 'taar' }, true, APP);

  await tool('write_file', { path: '/sdcard/Download/taar test.txt', content: 'Hello from Claude ü\n' }, true, 'Wrote 21 bytes');
  await tool('read_file', { path: '/sdcard/Download/taar test.txt' }, true, 'Hello from Claude ü');
  await tool('read_file', { path: '/sdcard/none' }, false);
  await tool('copy_from_phone', { path: '/sdcard/Download/taar test.txt' }, true, 'Saved as taar test.txt');
  await tool('copy_to_phone', { file: 'taar test.txt', path: '/sdcard/Download/' }, true, 'Copied');

  const sha = (b) => createHash('sha256').update(b).digest('hex');
  await tool('download_file', { url: 'http://10.0.2.2:8787/test.apk', sha256: sha(files['/test.apk']) }, true, 'as expected');
  await tool('install_app', { file: 'test.apk' }, true, 'Installed');
  check('the app is there', sh('pm list packages test.taar.small').includes('test.taar.small'));
  await tool('download_file', { url: 'http://10.0.2.2:8787/system.img', sha256: sha(image) }, true, 'as expected');
  await tool('download_file', { url: 'http://10.0.2.2:8787/boot.img', name: 'wrong.img', sha256: '0'.repeat(64) }, false, 'was deleted');
  await tool('download_file', { url: 'http://10.0.2.2:8787/boot.img' }, true, 'Saved as boot.img');
  const listed = await tool('list_saved_files', {}, true, 'system.img');
  check('nothing half done is left', !listed.includes('.part') && !listed.includes('wrong.img'));
  await tool('fastboot_flash', { partition: 'boot', file: 'boot.img' }, false, 'not in bootloader mode');
  await tool('sideload', { file: 'boot.img' }, false, 'not waiting for a zip');
  start(); await sleep(2); screen('activity');

  // The key is remembered: a new start of the app must not ask again.
  sh(`am force-stop ${APP}`); await sleep(1);
  start(); await sleep(3); start(`--es adb ${debugPort}`); await sleep(6);
  await tool('get_status', {}, true, 'Connected to');
  if (process.env.MUST_ASK === '1') check('it did not ask a second time', !ui().match(/Allow USB debugging/));

  // Flashing, with the question on the screen.
  start('--es fastboot 10.0.2.2:8788'); await sleep(3);
  await tool('get_status', {}, true, 'testphone');
  await tool('fastboot_command', { command: 'getvar:unlocked' }, true, 'yes');
  screen('bootloader');
  const no = tool('fastboot_command', { command: 'erase:userdata' }, false, 'said no');
  await sleep(3); screen('question');
  check('the question is on the screen', await tapText("Don't allow|Don&apos;t allow"));
  await no;
  check('nothing was erased', !heard.some((c) => c.startsWith('erase')));
  const yes = tool('fastboot_flash', { partition: 'boot', file: 'boot.img' }, true, 'boot_a');
  await sleep(3); await tapText('Do not ask again for 30 minutes'); await tapText('Allow');
  await yes;
  check('the bootloader got the image', flashed.length === 1 && flashed[0][0] === 'boot_a' && flashed[0][1].equals(small));
  flashed.length = 0;
  await tool('fastboot_flash', { partition: 'system', file: 'system.img' }, true, 'to system');
  check('the large image came in parts', flashed.length >= 2, `${flashed.length} parts`);
  if (existsSync('/usr/bin/simg2img')) {
    const names = flashed.map(([, d], i) => { const f = `/tmp/part${i}`; writeFileSync(f, d); return f; });
    execFileSync('simg2img', [...names, '/tmp/whole']);
    const whole = readFileSync('/tmp/whole');
    check('the parts make up the image', whole.subarray(0, image.length).equals(image));
  }
  await tool('reboot', {}, true, 'restarts');

  start(); await sleep(1);
  await tapText('Settings'); await sleep(1); screen('settings');
  sh('input keyevent 4'); await sleep(1);
  sh('cmd uimode night yes'); await sleep(3); screen('dark'); sh('cmd uimode night no');
  const crash = sh(`logcat -d -b crash | grep -A12 ${APP} || true`);
  check('no crash', !crash, crash);
  if (releaseApk) await release();
}

// The build that people install, with the real relay on the internet.
async function release() {
  sh(`am force-stop ${APP}`);
  adb('uninstall', APP);
  adb('root'); await sleep(3); adb('wait-for-device');
  sh('logcat -c');
  log(adb('install', '-g', releaseApk).toString().trim());
  start(); await sleep(8);
  const secret = sh(`cat /data/data/${APP}/shared_prefs/taar.xml`).match(/name="secret">([^<]+)</)?.[1];
  url = `${process.env.LIVE_RELAY}/c/${createHash('sha256').update('taar-connector:' + secret).digest('base64url')}/mcp`;
  check('live relay: tools/list', (await rpc('tools/list')).result?.tools?.length === 26);
  await tool('get_status', {}, true, 'No phone is on the cable');
  await tool('download_file', { url: 'https://raw.githubusercontent.com/git/git/v2.43.0/COPYING', sha256: '5b2198d1645f767585e8a88ac0499b04472164c0d2da22e75ecf97ef443ab32e' }, true, 'as expected');
  await tool('list_saved_files', {}, true, 'COPYING');
  screen('release');
  check('the release shows that Claude is there', ui().includes('Ready for Claude'));
  const crash = sh(`logcat -d -b crash | grep -A12 ${APP} || true`);
  check('the release does not crash', !crash, crash);
}
main().catch((e) => { failed++; log(`BROKEN ${e.stack}`); screen('broken'); }).finally(() => {
  try { writeFileSync(`${out}/logcat.txt`, sh(`logcat -d | grep -i -E 'taar|AndroidRuntime' | tail -300 || true`)); } catch { /* emulator gone */ }
  log(failed ? `${failed} checks failed` : 'All checks passed');
  process.exit(failed ? 1 : 0);
});
