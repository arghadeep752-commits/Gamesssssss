// Uses the real app on an Android emulator through the real relay, the way Claude does.
// node test/e2e.mjs <apk> <results folder> [full|chrome|background] [old.apk]
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';

const [apk, out, mode = 'full', oldApk] = process.argv.slice(2);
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
    const said = sh('rm -f /sdcard/ui.xml; uiautomator dump /sdcard/ui.xml 2>&1; true');
    const xml = sh('cat /sdcard/ui.xml 2>/dev/null || true');
    if (!xml) log(`    no view of the screen: ${said}`);
    const m = xml.match(new RegExp(`(?:text|content-desc)="${text}"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`));
    if (m) { const [x1, y1, x2, y2] = m.slice(1).map(Number); sh(`input tap ${(x1 + x2) >> 1} ${(y1 + y2) >> 1}`); await sleep(1); return true; }
    await sleep(2);
  }
  return false;
}
const has = (text) => { sh('rm -f /sdcard/ui.xml; uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; true'); return sh('cat /sdcard/ui.xml 2>/dev/null || true').includes(text); };
/** Share of the Godot side that is not black. */
const godotShows = () => {
  const raw = adb('exec-out', 'screencap');
  const w = raw.readUInt32LE(0), h = raw.readUInt32LE(4), start = raw.length - w * h * 4;
  let lit = 0, all = 0;
  for (let y = 20; y < h - 40; y += 7) for (let x = Math.round(w * 0.47); x < w - 10; x += 7) { const at = start + (y * w + x) * 4; all++; if (raw[at] + raw[at + 1] + raw[at + 2] > 24) lit++; }
  return lit / all;
};
const mainPid = () => sh(`pidof ${APP} || true`);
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
  sh('logcat -c; settings put global hide_error_dialogs 1');
  if (mode === 'background' && oldApk) {
    // An update must keep the login, the link of this phone and everything else in the app.
    log(`Installing the old version: ${adb('install', '-g', oldApk).toString().trim()}`);
    const owner = sh(`stat -c %u /data/data/${APP}`);
    sh(`mkdir -p /data/data/${APP}/shared_prefs /data/data/${APP}/app_webview && echo kept > /data/data/${APP}/app_webview/test && echo '<?xml version="1.0" encoding="utf-8" standalone="yes" ?><map><string name="secret">${'A'.repeat(43)}</string><string name="last_page">https://claude.ai/chat/test</string></map>' > ${PREFS} && chown -R ${owner}:${owner} /data/data/${APP}/shared_prefs /data/data/${APP}/app_webview && restorecon -R /data/data/${APP}`);
    log(`Updating: ${adb('install', '-r', '-g', apk).toString().trim()}`);
    check('the update keeps the data of the app', sh(`cat ${PREFS}`).includes('A'.repeat(43)) && sh(`cat /data/data/${APP}/app_webview/test`) === 'kept');
    sh(`pm uninstall ${APP}`);
  }
  log(`Installing: ${adb('install', '-g', apk).toString().trim()}`);
  sh(`appops set ${APP} MANAGE_EXTERNAL_STORAGE allow`);
  sh(`am start -W -n ${APP}/org.godotengine.editor.ProjectManager`);
  await sleep(35);
  screen('first-start');
  const size = sh("dumpsys window displays | grep -m1 -oE 'cur=[0-9]+x[0-9]+'");
  check('opens side by side in landscape', size === 'cur=1600x720', size);
  check('nothing covers the first screen', /GodotEditor|ProjectManager/.test(sh('dumpsys window | grep mCurrentFocus')) && !has('Connect Godot to Claude'));
  check('the start page is there', has('Your games') && has('New game'));
  check('app is running', sh(`pidof ${APP} || true`) !== '');

  const prefs = sh(`cat /data/data/${APP}/shared_prefs/gmcp.xml`);
  const secret = prefs.match(/name="secret">([^<]+)</)?.[1];
  check('the phone made a secret', /^[\w-]{43}$/.test(secret ?? ''), prefs);
  if (!secret) throw new Error('nothing works without the secret');
  url = `${RELAY}/c/${createHash('sha256').update('gmcp-connector:' + secret).digest('base64url')}/mcp?forceFunctionRegion=ap-south-1`;

  const init = await rpc(url, 'initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } });
  check('initialize', init.result?.protocolVersion === '2025-11-25', init.error?.message);
  check('tools/list', (await rpc(url, 'tools/list')).result?.tools?.length > 30);
  await tool('get_status', {}, true, 'No project is open');
  await tool('get_scene_tree', {}, false, 'No project');
  if (mode === 'chrome') return await chromeTest();
  if (mode === 'background') return await backgroundTest();
  if (mode === 'vulkan') return await vulkanTest();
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
  await tool('open_project', { path: '/storage/emulated/0/Documents/Gmcp Runner' }, true, 'already open');
  await tool('create_project', { name: 'Second', orientation: 'portrait' }, true, 'Second');
  await tool('open_project', { path: '/storage/emulated/0/Documents/Gmcp Runner' }, true, 'ready');
  await tool('open_scene', { path: 'res://main.tscn' }, true, 'is open');
  await tool('get_scene_tree', {}, true, 'Player');
  screen('reopened');
  // The Claude side: sign-in page, keyboard, connector page, sizes
  sh('settings put secure show_ime_with_hard_keyboard 1');
  check('start button', await tapText('Start')); await sleep(20); screen('sign-in-page');
  check('menu', await tapText('More')); await sleep(1); screen('menu');
  check('connection', await tapText('Connection to Claude')); await sleep(1); screen('connection');
  check('add the connector', await tapText('Add the connector(?: again)?')); await sleep(14); screen('connect-page');
  await tool('get_status', {}, true, 'ready');
  check('back to split', await tapText('Show Godot next to Claude')); await sleep(3); screen('back-to-split');
  check('start page over Godot', await tapText('Your games')); await sleep(4); screen('home');
  check('new game dialog', await tapText('New game')); await sleep(2); screen('new-game'); check('cancel', await tapText('Cancel')); await sleep(1);
  check('backups', await tapText('Backups')); await sleep(2); screen('backups');
  check('copy now', await tapText('Copy now')); await sleep(6); screen('copied');
  check('ok', await tapText('OK')); await sleep(1); sh('input keyevent 4'); await sleep(2); screen('home-closed');
  check('back closes the start page', !has('More games'));
  check('about', await tapText('More') && await tapText('About')); await sleep(1); screen('about'); sh('input keyevent 4'); await sleep(2); screen('about-closed');
  check('back closes a dialog', !has('Version 1'));
  check('hide Claude', await tapText('Hide Claude')); await sleep(3); screen('claude-hidden');
  await tool('take_screenshot', { target: 'editor' });
  check('show Claude', await tapText('Show Claude')); await sleep(4); screen('claude-back');
  check('app is still running', sh(`pidof ${APP} || true`) !== '');
  // Keyboard: a page with a text box at the bottom, like a chat. claude.ai itself asks this test machine to prove it is human.
  const page = "data:text/html,%3Cmeta%20name=viewport%20content='width=device-width'%3E%3Cbody%20style='margin:0;height:100vh;display:flex;flex-direction:column'%3E%3Cbutton%20style='height:80px;font-size:20px'%20onclick=%22window.open('https://accounts.google.com/o/oauth2/v2/auth?client_id=test','g','width=500,height=600')%22%3EContinue%20with%20Google%3C/button%3E%3Cdiv%20style='flex:1;background:lightblue'%3Echat%3C/div%3E%3Ctextarea%20style='height:44px'%3E%3C/textarea%3E";
  sh(`am force-stop ${APP}`); await sleep(2);
  setPrefs({ last_page: page.replaceAll("'", '&apos;') });
  sh(`am start -W -n ${APP}/org.godotengine.editor.ProjectManager`); await sleep(6); screen('opening-again'); await sleep(24);
  screen('asks-about-background');
  check('asks once about the background', await tapText('Not now')); await sleep(1);
  screen('chat-page');
  sh('input tap 330 690'); await sleep(5); screen('keyboard');
  sh('input text hello'); await sleep(2); screen('typed');
  sh('input keyevent 4'); await sleep(3); screen('keyboard-closed');
  await tool('get_status', {}, true, 'Gmcp Runner. The editor is ready');
  // Continue with Google: Android's list of the accounts on this phone (this test phone has none)
  sh('input tap 330 160'); await sleep(8); screen('google-accounts');
  const now = top();
  check('Android shows its account list', /gms|account/i.test(now), now);
  sh('input keyevent 4'); await sleep(3); screen('after-accounts');
  sh('input keyevent 4'); await sleep(2);

  const cfg = sh('cat "/storage/emulated/0/Documents/Gmcp Runner/project.godot"');
  check('project file is clean', cfg.includes('addons/gmcp/plugin.cfg') && !cfg.includes('GmcpRuntime'), cfg);
}

// The app is left, closed, killed and the phone is locked, while Claude goes on working.
async function backgroundTest() {
  const DOC = '/storage/emulated/0/Documents';
  const build = async (name, x) => tool('build_nodes', { nodes: [{ type: 'MeshInstance3D', name, properties: { position: [x, 0.5, 0], mesh: { _type: 'BoxMesh', material: { _type: 'StandardMaterial3D', albedo_color: '#ff7a1a' } } } }] }, true, 'Added');
  const testGame = async (where) => {
    await tool('play_game', { wait_seconds: 3 }, true, 'player ready');
    await tool('take_screenshot', { target: 'game' }); log(`    (${where})`);
    await tool('send_game_input', { steps: [{ type: 'action', name: 'right', seconds: 0.5 }] }, true, 'Done');
    await tool('inspect_game', { node: '/root/Main/Player', names: ['position'] }, true);
    await tool('stop_game');
  };
  const service = () => sh(`dumpsys activity services ${APP}`);
  await tool('create_project', { name: 'Night Shift' }, true, 'Night Shift');
  await tool('write_file', { path: 'res://player.gd', content: 'extends CharacterBody3D\n\nfunc _ready() -> void:\n\tprint("player ready")\n\nfunc _physics_process(_delta: float) -> void:\n\tvelocity.x = 3.0 if Input.is_action_pressed("right") else 0.0\n\tmove_and_slide()\n' }, true, 'no errors');
  await tool('add_input_action', { name: 'right', keys: ['Right'] });
  await tool('new_scene', { path: 'res://main.tscn', root_type: 'Node3D' }, true, 'is open');
  await tool('build_nodes', { nodes: [
    { type: 'WorldEnvironment', name: 'Sky', properties: { environment: { _type: 'Environment', background_mode: 'Sky', sky: { _type: 'Sky', sky_material: { _type: 'ProceduralSkyMaterial' } } } } },
    { type: 'DirectionalLight3D', name: 'Sun', properties: { rotation_degrees: [-50, 30, 0] } },
    { type: 'Camera3D', name: 'Camera', properties: { position: [0, 3, 8], rotation_degrees: [-15, 0, 0] } },
    { type: 'CharacterBody3D', name: 'Player', script: 'res://player.gd', children: [ { type: 'MeshInstance3D', name: 'Body', properties: { mesh: { _type: 'CapsuleMesh' } } }, { type: 'CollisionShape3D', name: 'Shape', properties: { shape: { _type: 'CapsuleShape3D' } } } ] },
  ] }, true, 'Added');
  await tool('set_project_settings', { settings: { 'application/run/main_scene': 'res://main.tscn' } });
  await sleep(3); screen('bg-before');
  const first = mainPid();
  check('foreground service', /isForeground=true/.test(service()), service().split('\n').filter((l) => /isForeground|ServiceRecord/.test(l)).join('\n'));

  log('--- another app is on the screen');
  sh('input keyevent 3'); await sleep(6); screen('bg-home');
  await tool('get_status', {}, true, 'keeps working');
  await build('BoxHome', -2);
  await tool('take_screenshot', { target: 'editor_3d' });
  await tool('take_screenshot', { target: 'editor' });
  await testGame('app in the background');

  log('--- the phone is locked');
  sh('input keyevent 223'); await sleep(4);
  check('the screen is off', /mWakefulness=(Asleep|Dozing)/.test(sh('dumpsys power | grep mWakefulness=')), sh('dumpsys power | grep mWakefulness='));
  await build('BoxLocked', 2);
  await testGame('phone locked');
  log('    waiting until Godot rests');
  await sleep(75);
  await build('BoxRested', 4);
  await tool('get_scene_tree', {}, true, 'BoxRested');
  sh('dumpsys battery unplug; dumpsys deviceidle force-idle'); await sleep(20);
  log(`    deep sleep: ${sh('dumpsys deviceidle get deep')}`);
  await tool('get_scene_tree', {}, true, 'BoxLocked');
  await build('BoxDoze', 5);
  sh('dumpsys deviceidle unforce; dumpsys battery reset');
  sh('input keyevent 224'); sh('wm dismiss-keyguard'); await sleep(2);
  sh('cmd statusbar expand-notifications'); await sleep(3); screen('bg-notification');
  const notes = sh(`dumpsys notification --noredact | grep -A60 'pkg=${APP}' | grep -E 'android.title|android.text' | head -4`);
  check('the notification tells what is open', notes.includes('Night Shift'), notes);
  sh('cmd statusbar collapse'); await sleep(2);

  log('--- back in the app');
  sh(`am start -W -n ${APP}/org.godotengine.editor.ProjectManager`); await sleep(6); screen('bg-back');
  check('Godot never stopped', mainPid() === first, `${first} -> ${mainPid()}`);
  await tool('get_status', {}, true, 'on the screen');
  await build('BoxFront', 0);
  await tool('play_game', { wait_seconds: 4 }, true, 'player ready'); screen('bg-game-window');
  await tool('take_screenshot', { target: 'game' });
  sh('input keyevent 3'); await sleep(5);
  await tool('inspect_game', { node: '/root/Main/Player', names: ['position'] }, false, 'Call play_game again');
  await testGame('game window left, then played out of sight');
  sh(`am start -W -n ${APP}/org.godotengine.editor.ProjectManager`); await sleep(4);

  log('--- the app is swiped away');
  const gone = () => !/ActivityRecord\{[^}]*GodotEditor/.test(sh('dumpsys activity activities'));
  sh('input keyevent 187'); await sleep(3); screen('bg-recents');
  const [w, h] = sh("dumpsys window displays | grep -m1 -oE 'cur=[0-9]+x[0-9]+'").match(/\d+/g).map(Number);
  sh(`input swipe ${w >> 1} ${h >> 1} ${w >> 1} 5 150`); await sleep(5);
  if (!gone()) {
    const id = sh('am stack list').match(/taskId=(\d+): [^\n]*gmcp/)?.[1];
    log(`    this launcher did not finish the swipe, removing task ${id} from the home screen`);
    sh('input keyevent 3'); await sleep(4);
    sh(`am stack remove ${id} 2>/dev/null || am task remove ${id} 2>/dev/null || true`); await sleep(4);
  }
  screen('bg-swiped');
  check('the window is gone', gone());
  check('Godot goes on without a window', mainPid() === first, `${first} -> ${mainPid()}`);
  await tool('get_status', {}, true, 'keeps working');
  await tool('get_scene_tree', {}, true, 'BoxFront');
  await build('BoxClosed', -4);
  await tool('take_screenshot', { target: 'editor' });
  await testGame('app closed');
  sh(`am start -W -n ${APP}/org.godotengine.editor.ProjectManager`); await sleep(8); screen('bg-reopened');
  check('the same Godot is back', mainPid() === first, `${first} -> ${mainPid()}`);
  check('Godot is visible in the new window', godotShows() > 0.5, `${godotShows()}`);
  sh('input tap 760 120'); await sleep(2); screen('bg-reopened-tap');
  sh('input keyevent 4'); await sleep(1);

  log('--- a second window opens before the first one is gone');
  const task = () => sh('am stack list').match(/taskId=(\d+): [^\n]*gmcp[^\n]*visible=true/)?.[1];
  const old = task();
  sh(`am start -W -f 0x18000000 -n ${APP}/org.godotengine.editor.ProjectManager`); await sleep(6); screen('bg-second-window');
  check('it shows Godot', godotShows() > 0.5, `${godotShows()}, task ${old} -> ${task()}`);
  sh(`am stack remove ${old}`); await sleep(5); screen('bg-first-window-gone');
  check('Godot stays in the second window', godotShows() > 0.5 && mainPid() === first, `${godotShows()}`);
  await tool('get_status', {}, true, 'on the screen');
  await tool('play_game', { wait_seconds: 3 }, true, 'player ready');
  await tool('stop_game');
  await build('BoxReopened', -5);

  log('--- another project while the app is closed');
  sh('input keyevent 3'); await sleep(3);
  await tool('create_project', { name: 'Second Shift', orientation: 'portrait' }, true, 'Second Shift');
  check('Godot started again', mainPid() !== first && mainPid() !== '', `${first} -> ${mainPid()}`);
  await tool('new_scene', { path: 'res://main.tscn', root_type: 'Node2D' }, true, 'is open');
  await tool('open_project', { path: `${DOC}/Night Shift` }, true, 'ready');
  await tool('open_scene', { path: 'res://main.tscn' }, true, 'is open');
  await tool('get_scene_tree', {}, true, 'BoxReopened');
  await testGame('project opened without a window');

  log('--- Android ends Godot');
  const second = mainPid();
  sh(`kill -9 ${second}`); await sleep(5);
  await tool('get_status', {}, true, 'connected');
  await tool('open_scene', { path: 'res://main.tscn' }, true, 'is open');
  await tool('get_scene_tree', {}, true, 'BoxReopened');
  check('Godot is back by itself', mainPid() !== second && mainPid() !== '', `${second} -> ${mainPid()}`);
  sh(`am start -W -n ${APP}/org.godotengine.editor.ProjectManager`); await sleep(9); screen('bg-window-for-running-godot');
  await tool('get_status', {}, true, 'on the screen');
  check('its picture is there', godotShows() > 0.5, `${godotShows()}`);
  await tool('take_screenshot', { target: 'editor' });

  log('--- stop from the notification, start again');
  sh('input keyevent 3'); await sleep(3);
  sh('cmd statusbar expand-notifications'); await sleep(3);
  if (!has('Save and stop')) { sh('input swipe 800 600 800 200 300'); await sleep(2); }
  screen('bg-stop');
  if (has('Save and stop')) check('stop button', await tapText('Save and stop'));
  else { log('    the shade of this phone hides the button, sending the same intent'); sh(`am startservice -n ${APP}/org.godotengine.editor.gmcp.GmcpCoreService -a com.arghadeep.gmcp.STOP`); }
  await sleep(12);
  sh('cmd statusbar collapse');
  check('everything has stopped', sh(`ps -A | grep ${APP} || true`) === '', sh(`ps -A | grep ${APP} || true`));
  sh(`am start -W -n ${APP}/org.godotengine.editor.ProjectManager`); await sleep(40); screen('bg-continued');
  // Stopping, and opening the app again at once
  sh('input keyevent 3'); await sleep(3);
  sh(`am startservice -n ${APP}/org.godotengine.editor.gmcp.GmcpCoreService -a com.arghadeep.gmcp.STOP`);
  sh(`am start -W -n ${APP}/org.godotengine.editor.ProjectManager`); await sleep(40); screen('bg-stop-and-back');
  await tool('get_status', {}, true, 'Night Shift. The editor is ready');
  await tool('open_scene', { path: 'res://main.tscn' }, true, 'is open');
  await tool('get_scene_tree', {}, true, 'BoxReopened');

  const copies = sh(`ls -la "${DOC}/Gmcp Backups/"*`);
  check('backups were made', /\.zip/.test(copies), copies);
  const zip = sh(`ls "${DOC}/Gmcp Backups/Night Shift/" | head -1`);
  check('a backup has the project', sh(`unzip -l "${DOC}/Gmcp Backups/Night Shift/${zip}"`).includes('Night Shift/project.godot'));
  check('no crash was logged', !/FATAL EXCEPTION/.test(sh('logcat -d -b crash | head -60')), sh('logcat -d -b crash | head -60'));
}

// A game with the Vulkan renderer: the editor moves to an invisible surface and back.
async function vulkanTest() {
  log(`Vulkan: ${sh("pm list features | grep vulkan || true")}`);
  await tool('create_project', { name: 'Vulkan Test', renderer: 'mobile' }, true, 'Vulkan Test');
  const pid = mainPid();
  log(sh("logcat -d | grep -iE 'renderingDevice|renderer:|Vulkan 1|OpenGL API' | tail -6"));
  await tool('new_scene', { path: 'res://main.tscn', root_type: 'Node2D' }, true, 'is open');
  const label = (name, y) => tool('build_nodes', { nodes: [{ type: 'Label', name, properties: { text: name, position: [100, y], 'theme_override_font_sizes/font_size': 60 } }] }, true, 'Added');
  await label('OnScreen', 80);
  await tool('set_project_settings', { settings: { 'application/run/main_scene': 'res://main.tscn' } });
  await sleep(2); screen('vk-before');
  for (const round of [1, 2]) {
    sh('input keyevent 3'); await sleep(5);
    await label(`Hidden${round}`, 80 + round * 150);
    await tool('take_screenshot', { target: 'editor' });
    await tool('play_game', { wait_seconds: 3 }, true, 'running');
    await tool('take_screenshot', { target: 'game' });
    await tool('stop_game');
    sh(`am start -W -n ${APP}/org.godotengine.editor.ProjectManager`); await sleep(6); screen(`vk-back-${round}`);
    await label(`Back${round}`, 500 + round * 100);
  }
  check('Godot never stopped', mainPid() === pid, `${pid} -> ${mainPid()}`);
}

// Claude in Chrome as a sheet next to Godot. Needs a phone image with Chrome 120 or newer.
async function chromeTest() {
  const chrome = sh('dumpsys package com.android.chrome | grep versionName | head -1');
  log(`Chrome: ${chrome}`);
  sh(`echo "chrome --disable-fre --no-default-browser-check --no-first-run" > /data/local/tmp/chrome-command-line; am set-debug-app --persistent com.android.chrome`);
  check('choose Chrome', await tapText('Use Claude in Chrome')); await sleep(20); screen('chrome-first');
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
  writeFileSync(`${out}/logcat.txt`, adb('logcat', '-d', '-v', 'time', '-t', '20000'));
  writeFileSync(`${out}/memory.txt`, sh(`dumpsys meminfo ${APP} | head -40`));
} catch (e) { log(`logcat failed: ${e.message}`); }
log(`DONE, ${failed} failed`);
process.exit(failed ? 1 : 0);
