// Uses the real app on an Android emulator through the real relay, the way Claude does.
// node test/e2e.mjs <apk> <results folder>
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';

const [apk, out, mode = 'full'] = process.argv.slice(2);
const APP = 'com.arghadeep.gmcp';
const RELAY = 'https://sfiwtrkmyzewdthdztbv.supabase.co/functions/v1/gmcp';
mkdirSync(out, { recursive: true });
const lines = [];
const log = (t) => { console.log(t); lines.push(t); writeFileSync(`${out}/log.txt`, lines.join('\n')); };
const adb = (...a) => execFileSync('adb', a, { maxBuffer: 1 << 28, timeout: 300000 });
const sh = (c) => adb('shell', c).toString().trim();
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
let shots = 0;
const screen = (name) => { try { writeFileSync(`${out}/${String(++shots).padStart(2, '0')}-${name}.png`, adb('exec-out', 'screencap', '-p')); } catch (e) { log(`screencap failed: ${e.message}`); } };
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; log(`${ok ? 'PASS' : 'FAIL <<<<'} ${name}${detail ? `\n    ${detail.slice(0, 1500).replaceAll('\n', '\n    ')}` : ''}`); };

/** Taps a view of the app by its text or description. */
async function tapText(text) {
  for (let i = 0; i < 4; i++) {
    sh('uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; true');
    const xml = sh('cat /sdcard/ui.xml 2>/dev/null || true');
    const m = xml.match(new RegExp(`(?:text|content-desc)="${text}"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`));
    if (m) { const [x1, y1, x2, y2] = m.slice(1).map(Number); sh(`input tap ${(x1 + x2) >> 1} ${(y1 + y2) >> 1}`); await sleep(1); return true; }
    await sleep(2);
  }
  return false;
}
const top = () => sh("dumpsys activity activities | grep -E 'ResumedActivity|topResumedActivity' | head -3");
const PREFS = `/data/data/${APP}/shared_prefs/gmcp.xml`;
function setPrefs(changes) {
  let xml = sh(`cat ${PREFS}`);
  for (const [name, value] of Object.entries(changes)) {
    xml = xml.replace(new RegExp(`\\s*<(string|boolean) name="${name}"[^>]*?(/>|>[^<]*</string>)`), '');
    xml = xml.replace('</map>', `${typeof value === 'boolean' ? `<boolean name="${name}" value="${value}" />` : `<string name="${name}">${value}</string>`}</map>`);
  }
  writeFileSync('/tmp/gmcp.xml', xml);
  adb('push', '/tmp/gmcp.xml', '/data/local/tmp/gmcp.xml');
  sh(`cat /data/local/tmp/gmcp.xml > ${PREFS}`);
}

let rpcId = 0;
async function rpc(url, method, params = {}) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-11-25' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method, params }),
  });
  const text = await r.text();
  try { return JSON.parse(text); } catch { return { error: { message: `HTTP ${r.status} ${text.slice(0, 300)}` } }; }
}
let url;
async function tool(name, args = {}, want = true, contains = '') {
  const t = Date.now();
  const r = await rpc(url, 'tools/call', { name, arguments: args });
  const content = r.result?.content ?? [];
  let text = r.error ? `RPC ERROR ${r.error.message}` : '';
  for (const c of content) {
    if (c.type === 'image') { writeFileSync(`${out}/${String(++shots).padStart(2, '0')}-tool-${args.target ?? name}.jpg`, Buffer.from(c.data, 'base64')); text += `[image ${c.data.length}] `; } else text += c.text;
  }
  check(`${name} (${((Date.now() - t) / 1000).toFixed(1)} s)`, !r.error && !r.result.isError === want && text.includes(contains), text);
  return text;
}

async function main() {
  adb('wait-for-device');
  adb('root'); await sleep(4); adb('wait-for-device');
  sh('wm size 720x1600'); sh('wm density 300');
  sh('settings put system accelerometer_rotation 0; settings put system user_rotation 1');
  sh('wm user-rotation lock 1 2>/dev/null || wm set-user-rotation lock 1 2>/dev/null || cmd window user-rotation lock 1 2>/dev/null || true');
  sh('logcat -c');
  log(`Installing: ${adb('install', '-g', apk).toString().trim()}`);
  sh(`appops set ${APP} MANAGE_EXTERNAL_STORAGE allow`);
  sh(`am start -W -n ${APP}/org.godotengine.editor.ProjectManager`);
  await sleep(35);
  screen('first-start');
  const size = sh("dumpsys window displays | grep -m1 -oE 'cur=[0-9]+x[0-9]+'");
  check('opens side by side in landscape', size === 'cur=1600x720', size);
  check('nothing covers the first screen', /GodotEditor|ProjectManager/.test(sh('dumpsys window | grep mCurrentFocus')) && !sh('uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; cat /sdcard/ui.xml').includes('Connect Godot to Claude'));
  check('app is running', sh(`pidof ${APP} || true`) !== '');

  const prefs = sh(`cat /data/data/${APP}/shared_prefs/gmcp.xml`);
  const secret = prefs.match(/name="secret">([^<]+)</)?.[1];
  check('the phone made a secret', /^[\w-]{43}$/.test(secret ?? ''));
  url = `${RELAY}/c/${createHash('sha256').update('gmcp-connector:' + secret).digest('base64url')}/mcp?forceFunctionRegion=ap-south-1`;

  const init = await rpc(url, 'initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } });
  check('initialize', init.result?.protocolVersion === '2025-11-25', init.error?.message);
  check('tools/list', (await rpc(url, 'tools/list')).result?.tools?.length > 30);
  await tool('get_status', {}, true, 'No project is open');
  await tool('get_scene_tree', {}, false, 'No project');
  if (mode === 'chrome') return await chromeTest();
  await tool('list_projects', {}, true);
  await tool('create_project', { name: 'Gmcp Runner' }, true, 'Gmcp Runner');
  await sleep(3); screen('project-open');
  await tool('get_status', {}, true, 'The editor is ready');
  await tool('list_projects', {}, true, 'open now');
  await tool('write_file', { path: 'res://player.gd', content: 'extends CharacterBody3D\n\nfunc _ready() -> void:\n\tprint("player ready")\n\nfunc _physics_process(delta: float) -> void:\n\tvar x := Input.get_axis("left", "right")\n\tvelocity.x = x * 5.0\n\tif not is_on_floor():\n\t\tvelocity.y -= 18.0 * delta\n\tmove_and_slide()\n\nfunc jump() -> void:\n\tif is_on_floor():\n\t\tvelocity.y = 8.0\n\t\tprint("jump")\n' }, true, 'no errors');
  await tool('add_input_action', { name: 'left', keys: ['Left', 'A'] });
  await tool('add_input_action', { name: 'right', keys: ['Right', 'D'] });
  await tool('new_scene', { path: 'res://main.tscn', root_type: 'Node3D' }, true, 'is open');
  await tool('build_nodes', { nodes: [
    { type: 'WorldEnvironment', name: 'Sky', properties: { environment: { _type: 'Environment', background_mode: 'Sky', sky: { _type: 'Sky', sky_material: { _type: 'ProceduralSkyMaterial' } } } } },
    { type: 'DirectionalLight3D', name: 'Sun', properties: { rotation_degrees: [-50, 30, 0], light_energy: 0.8 } },
    { type: 'Camera3D', name: 'Camera', properties: { position: [0, 3, 8], rotation_degrees: [-12, 0, 0] } },
    { type: 'StaticBody3D', name: 'Floor', children: [
      { type: 'MeshInstance3D', name: 'Mesh', properties: { position: [0, -0.5, 0], mesh: { _type: 'BoxMesh', size: [20, 1, 20], material: { _type: 'StandardMaterial3D', albedo_color: '#3f7d4f' } } } },
      { type: 'CollisionShape3D', name: 'Shape', properties: { position: [0, -0.5, 0], shape: { _type: 'BoxShape3D', size: [20, 1, 20] } } } ] },
    { type: 'CharacterBody3D', name: 'Player', script: 'res://player.gd', properties: { position: [0, 2, 0] }, children: [
      { type: 'MeshInstance3D', name: 'Body', properties: { mesh: { _type: 'CapsuleMesh', material: { _type: 'StandardMaterial3D', albedo_color: '#e07a5f' } } } },
      { type: 'CollisionShape3D', name: 'Shape', properties: { shape: { _type: 'CapsuleShape3D' } } } ] },
    { type: 'CanvasLayer', name: 'UI', children: [ { type: 'Button', name: 'Jump', layout: 'bottom_right', properties: { text: 'JUMP', size: [240, 140], position: [-30, -30] } } ] },
  ] }, true, 'Added');
  await tool('connect_signal', { from: 'UI/Jump', signal: 'pressed', to: 'Player', method: 'jump' });
  await tool('set_project_settings', { settings: { 'application/run/main_scene': 'res://main.tscn' } });
  await tool('take_screenshot', { target: 'editor_3d' });
  screen('scene-built');
  await tool('play_game', { wait_seconds: 6 }, true, 'player ready');
  screen('game-running');
  await tool('take_screenshot', { target: 'game' });
  await tool('send_game_input', { steps: [{ type: 'tap', position: [0.88, 0.85] }, { type: 'action', name: 'right', seconds: 0.6 }] }, true, 'tap');
  await tool('get_log', {}, true, 'jump');
  await tool('inspect_game', { node: '/root/Main/Player', names: ['position'] }, true);
  // Typing to Claude hides the game window. The next screenshot must bring it back.
  sh('input tap 300 500'); await sleep(3); screen('tapped-claude');
  await tool('take_screenshot', { target: 'game' });
  await tool('stop_game');
  await sleep(2); screen('stopped');
  sh('input tap 1240 36'); await sleep(1);
  await tool('open_project', { path: '/storage/emulated/0/Documents/Gmcp Runner' }, true, 'already open');
  await tool('create_project', { name: 'Second', orientation: 'portrait' }, true, 'Second');
  await tool('open_project', { path: '/storage/emulated/0/Documents/Gmcp Runner' }, true, 'ready');
  await tool('open_scene', { path: 'res://main.tscn' }, true, 'is open');
  await tool('get_scene_tree', {}, true, 'Player');
  screen('reopened');
  // The Claude side: sign-in page, keyboard, connector page, sizes
  sh('settings put secure show_ime_with_hard_keyboard 1');
  check('start button', await tapText('Start')); await sleep(20); screen('sign-in-page');
  sh('input tap 405 38'); await sleep(14); screen('connect-page');
  await tool('get_status', {}, true, 'ready');
  sh('input tap 1570 38'); await sleep(2); screen('menu'); sh('input keyevent 4'); await sleep(1);
  sh('input tap 1424 38'); await sleep(3); screen('back-to-split');
  sh('input tap 557 38'); await sleep(3); screen('claude-hidden');
  await tool('take_screenshot', { target: 'editor' });
  sh('input tap 18 360'); await sleep(4); screen('claude-back');
  check('app is still running', sh(`pidof ${APP} || true`) !== '');
  // Keyboard: a page with a text box at the bottom, like a chat. claude.ai itself asks this test machine to prove it is human.
  const page = "data:text/html,%3Cmeta%20name=viewport%20content='width=device-width'%3E%3Cbody%20style='margin:0;height:100vh;display:flex;flex-direction:column'%3E%3Cbutton%20style='height:80px;font-size:20px'%20onclick=%22window.open('https://accounts.google.com/o/oauth2/v2/auth?client_id=test','g','width=500,height=600')%22%3EContinue%20with%20Google%3C/button%3E%3Cdiv%20style='flex:1;background:lightblue'%3Echat%3C/div%3E%3Ctextarea%20style='height:44px'%3E%3C/textarea%3E";
  sh(`am force-stop ${APP}`); await sleep(2);
  setPrefs({ last_page: page.replaceAll("'", '&apos;') });
  sh(`am start -W -n ${APP}/org.godotengine.editor.ProjectManager`); await sleep(20);
  screen('chat-page');
  sh('input tap 330 695'); await sleep(5); screen('keyboard');
  sh('input text hello'); await sleep(2); screen('typed');
  sh('input keyevent 4'); await sleep(3); screen('keyboard-closed');
  await tool('get_status', {}, true, 'No project is open');
  // Continue with Google: Android's list of the accounts on this phone (this test phone has none)
  sh('input tap 330 140'); await sleep(8); screen('google-accounts');
  const now = top();
  check('Android shows its account list', /gms|account/i.test(now), now);
  sh('input keyevent 4'); await sleep(3); screen('after-accounts');
  sh('input keyevent 4'); await sleep(2);

  const cfg = sh('cat "/storage/emulated/0/Documents/Gmcp Runner/project.godot"');
  check('project file is clean', cfg.includes('addons/gmcp/plugin.cfg') && !cfg.includes('GmcpRuntime'), cfg);
}

// Claude in Chrome as a sheet next to Godot. Needs a phone image with Chrome 120 or newer.
async function chromeTest() {
  const chrome = sh('dumpsys package com.android.chrome | grep versionName | head -1');
  log(`Chrome: ${chrome}`);
  sh(`echo "chrome --disable-fre --no-default-browser-check --no-first-run" > /data/local/tmp/chrome-command-line; am set-debug-app --persistent com.android.chrome`);
  check('choose Chrome', await tapText('Use Claude in Chrome next to Godot')); await sleep(20); screen('chrome-first');
  await tool('create_project', { name: 'Chrome Test' }, true, 'Chrome Test');
  await sleep(15); screen('chrome-with-project');
  const windows = sh("dumpsys activity activities | grep -E 'Hist|ResumedActivity' | head -12");
  check('Chrome is open next to Godot', /chrome/i.test(windows), windows);
  await tool('new_scene', { path: 'res://main.tscn', root_type: 'Node2D' }, true, 'is open');
  await tool('build_nodes', { nodes: [{ type: 'Label', name: 'Hello', properties: { text: 'Hello from Claude', position: [300, 200], 'theme_override_font_sizes/font_size': 60 } }] }, true, 'Added');
  await sleep(2); screen('chrome-scene');
  // Godot must still react to touch while the sheet is open
  sh('input tap 790 22'); await sleep(2); screen('chrome-tap-in-godot'); sh('input tap 1300 400'); await sleep(1);
  await tool('set_project_settings', { settings: { 'application/run/main_scene': 'res://main.tscn' } });
  await tool('play_game', { wait_seconds: 4 }, true, 'running'); screen('chrome-game');
  await tool('take_screenshot', { target: 'game' });
  await tool('stop_game'); await sleep(2); screen('chrome-stopped');
  sh('input keyevent 4'); await sleep(3); screen('chrome-closed');
  check('app is still running', sh(`pidof ${APP} || true`) !== '');
}

try {
  await main();
} catch (e) {
  failed++;
  log(`STOPPED: ${e.stack}`);
  screen('stopped-by-error');
}
try {
  writeFileSync(`${out}/logcat.txt`, adb('logcat', '-d', '-v', 'time', '-t', '6000'));
  writeFileSync(`${out}/memory.txt`, sh(`dumpsys meminfo ${APP} | head -40`));
} catch (e) { log(`logcat failed: ${e.message}`); }
log(`DONE, ${failed} failed`);
process.exit(failed ? 1 : 0);
