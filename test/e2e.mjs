// Uses the real app on an Android emulator through the real relay. This script plays Claude and the user.
// A small page on this computer stands in for ChatGPT, because a test must not use somebody's account.
// node test/e2e.mjs <test apk> <release apk> <results folder>
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { deflateSync, crc32 } from 'node:zlib';

const [testApk, releaseApk, out] = process.argv.slice(2);
const APP = 'com.arghadeep.jodi';
const RELAY = 'https://sfiwtrkmyzewdthdztbv.supabase.co/functions/v1/jodi';
mkdirSync(out, { recursive: true });
const lines = [];
const log = (t) => { console.log(t); lines.push(t); writeFileSync(`${out}/log.txt`, lines.join('\n')); };
const adb = (...a) => execFileSync('adb', a, { maxBuffer: 1 << 28, timeout: 180000 });
const sh = (c) => adb('shell', c).toString().trim();
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
let shots = 0, failed = 0;
const screen = (name) => { try { writeFileSync(`${out}/${String(++shots).padStart(2, '0')}-${name}.png`, adb('exec-out', 'screencap', '-p')); } catch (e) { log(`screencap failed: ${e.message}`); } };
const check = (name, ok, detail = '') => { if (!ok) failed++; log(`${ok ? 'PASS' : 'FAIL <<<<'} ${name}${detail ? `\n    ${String(detail).slice(0, 900).replaceAll('\n', '\n    ')}` : ''}`); };
const dump = () => { sh('rm -f /sdcard/ui.xml; uiautomator dump /sdcard/ui.xml > /dev/null 2>&1; true'); return sh('cat /sdcard/ui.xml 2>/dev/null || true'); };
async function find(text, tries = 6) {
  for (let i = 0; i < tries; i++) {
    const m = dump().match(new RegExp(`(?:text|content-desc)="${text}"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`));
    if (m) { const [a, b, c, d] = m.slice(1).map(Number); if (c > a && d > b) return [(a + c) >> 1, (b + d) >> 1]; }
    await sleep(1.5);
  }
  return null;
}
async function tap(text) { const p = await find(text); if (!p) { check(`can tap "${text}"`, false); screen('missing'); return false; } sh(`input tap ${p[0]} ${p[1]}`); await sleep(1); return true; }
async function hold(text) { const p = await find(text); if (!p) { check(`can hold "${text}"`, false); screen('missing'); return false; } sh(`input swipe ${p[0]} ${p[1]} ${p[0]} ${p[1]} 1100`); await sleep(1.5); return true; }

// ---------------------------------------------------------------- a picture and the stand-in page
function png(w, h) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * (w * 3 + 1) + 1 + x * 3; raw[i] = 232 - (y * 120) / h; raw[i + 1] = 117 + (x * 60) / w; raw[i + 2] = 79 + (y * 100) / h; }
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), n = Buffer.alloc(4), c = Buffer.alloc(4); n.writeUInt32BE(d.length); c.writeUInt32BE(crc32(b) >>> 0); return Buffer.concat([n, b, c]); };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const PIC = png(1024, 1536);
const seen = { q: [], sent: [], box: '' };
const PAGE = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font:16px sans-serif;margin:0;padding:10px}button{padding:12px;margin:4px}#prompt-textarea{border:1px solid #888;min-height:44px;padding:8px}img{width:70px}</style></head><body>
<b>Stand-in page</b> <button id="login">LogMeIn</button><div id="prompt-textarea" contenteditable="true"></div><button id="send">SendPrompt</button><div id="out"></div><script>
const box=document.getElementById('prompt-textarea'),tell=(p,t)=>fetch(p,{method:'POST',body:t});box.textContent=new URLSearchParams(location.search).get('q')||'';
box.addEventListener('input',()=>tell('/box',box.textContent));
document.getElementById('login').onclick=()=>{document.cookie='session-token=test; path=/';location.href='/'};
document.getElementById('send').onclick=()=>{tell('/sent',box.textContent);box.textContent='';history.pushState({},'','/c/test');const o=document.getElementById('out');
o.innerHTML='<img alt="GeneratedPicture" src="/pic.png"><button id="blob">DownloadBlob</button><a id="link" href="/pic.png?download" download="x.png"><button>DownloadLink</button></a>';
document.getElementById('blob').onclick=async()=>{const u=URL.createObjectURL(await(await fetch('/pic.png')).blob());const a=document.createElement('a');a.href=u;a.download='x.png';document.body.append(a);a.click();a.remove();URL.revokeObjectURL(u)}};
</script></body></html>`;
createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (req.method === 'POST') { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { if (u.pathname === '/sent') seen.sent.push(b); if (u.pathname === '/box') seen.box = b; res.end('ok'); }); return; }
  if (u.pathname === '/pic.png') { res.setHeader('content-type', 'image/png'); if (u.search) res.setHeader('content-disposition', 'attachment; filename=x.png'); return res.end(PIC); }
  if (u.searchParams.get('q')) seen.q.push(u.searchParams.get('q'));
  res.setHeader('content-type', 'text/html'); res.end(PAGE);
}).listen(8099, '0.0.0.0');

// ---------------------------------------------------------------- Claude
let n = 0, url;
async function rpc(method, params = {}) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-11-25' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++n, method, params }) });
  const t = await r.text(); try { return JSON.parse(t); } catch { return { error: { message: `HTTP ${r.status} ${t.slice(0, 200)}` } }; }
}
async function tool(name, args = {}) {
  const t = Date.now(), r = await rpc('tools/call', { name, arguments: args }), c = r.result?.content ?? [];
  const pic = c.find((x) => x.type === 'image');
  return { ok: !r.error && !r.result?.isError, text: r.error?.message ?? c.filter((x) => x.type === 'text').map((x) => x.text).join(' '), pic, secs: (Date.now() - t) / 1000, size: JSON.stringify(r).length };
}
const gallery = () => sh('ls /sdcard/Pictures/Jodi 2>/dev/null || true').split('\n').filter(Boolean);
function picture(name, r) {
  if (r.pic) writeFileSync(`${out}/${String(++shots).padStart(2, '0')}-claude-got-${name}.jpg`, Buffer.from(r.pic.data, 'base64'));
  check(`${name}: Claude gets the picture (${r.secs.toFixed(1)} s, ${r.size} characters)`, r.ok && !!r.pic && r.size < 150000 && r.text.includes('1024 x 1536'), r.text);
}

async function main() {
  adb('wait-for-device'); adb('root'); await sleep(4); adb('wait-for-device');
  sh('wm size 720x1612; wm density 320');
  // Only after a restart does everything, the status bar too, use the new size.
  adb('reboot'); await sleep(15); adb('wait-for-device'); for (let i = 0; i < 60 && sh('getprop sys.boot_completed || true') !== '1'; i++) await sleep(3);
  adb('root'); await sleep(5); adb('wait-for-device'); await sleep(20); sh('input keyevent 82; true');
  sh('settings put system accelerometer_rotation 0; settings put system user_rotation 0; settings put global hide_error_dialogs 1; logcat -c');
  log(adb('install', '-r', testApk).toString().trim());
  sh(`am start -W -n ${APP}/.MainActivity`); await sleep(6); screen('first-start');
  const secret = sh(`cat /data/data/${APP}/shared_prefs/jodi.xml`).match(/name="secret">([^<]+)</)?.[1];
  check('the phone made a secret', /^[\w-]{43}$/.test(secret ?? ''));
  url = `${RELAY}/c/${createHash('sha256').update('jodi-connector:' + secret).digest('base64url')}/mcp?forceFunctionRegion=ap-south-1`;
  let r = await tool('get_status'); check('get_status before setup', r.ok, r.text);
  r = await tool('create_image_in_chatgpt', { prompt: 'x' }); check('asks to finish the setup first', !r.ok && r.text.includes('tap Start'), r.text);
  await tap('Start'); await sleep(12); screen('claude-full');
  check('initialize', (await rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'e2e', version: '1' } })).result?.serverInfo?.name === 'jodi');
  const count = (await rpc('tools/list')).result?.tools?.length; check('the tools are there', count === 4 || count === 3, `${count}`);
  const links = count === 4; if (!links) log('SKIP the links to full pictures: the relay online is older than this app');
  check('the viewer is there', (await rpc('resources/read', { uri: 'ui://jodi/picture' })).result?.contents?.[0]?.mimeType === 'text/html;profile=mcp-app');
  await sleep(2); screen('after-connect'); if (await find('Later', 2)) await tap('Later');

  r = await tool('create_image_in_chatgpt', { prompt: 'waits for the login' });
  check('0: asks for the login first', r.ok && r.text.includes('not signed in') && seen.q.length === 0, r.text); await sleep(2); screen('login-first');
  r = await tool('get_image_from_chatgpt', { wait_seconds: 1 }); check('0: still waits for the login', r.text.includes('not signed in'), r.text);
  await tap('LogMeIn'); await sleep(4); screen('after-login');
  check('0: the prompt appears after the login', seen.q.at(-1) === 'Create an image: waits for the login' && seen.sent.length === 0, seen.q.join(' | '));
  r = await tool('create_image_in_chatgpt', { prompt: 'একটা লাল নৌকা, a red boat & "JODI"', shape: 'vertical' });
  check('1: the prompt goes into the box', r.ok && r.text.includes('message box'), r.text);
  await sleep(3); screen('prompt-written');
  check('1: ChatGPT got the exact words', seen.q.at(-1) === 'Create an image: একটা লাল নৌকা, a red boat & "JODI"\nVertical, 9:16.', seen.q.at(-1));
  check('1: nothing is sent without the user', seen.sent.length === 0);
  r = await tool('get_image_from_chatgpt', { wait_seconds: 1 }); check('1: says that Send is missing', !r.pic && r.text.includes('not tapped Send'), r.text);
  let want = tool('get_image_from_chatgpt');
  await tap('SendPrompt'); await sleep(2); screen('sent');
  check('1: the user sent it', seen.sent.length === 1);
  await hold('GeneratedPicture'); screen('held'); await tap('Give to Claude');
  r = await want; picture('1-held', r); await sleep(1); screen('given');
  if (links) {
  const link = r.text.match(/Full file: (https:\S+)/)?.[1]; const full = link ? await fetch(link) : null;
  check('1: the link gives the full picture, byte for byte', !!full?.ok && full.headers.get('content-type') === 'image/png' && Buffer.from(await full.arrayBuffer()).equals(PIC), link);
  r = await tool('list_images_from_chatgpt'); check('1: the list has the picture and its prompt', r.ok && r.text.includes(link) && r.text.includes('একটা লাল নৌকা') && r.text.includes('1024 x 1536'), r.text);
  }
  check('1: the full picture is in the gallery', gallery().length === 1, gallery().join(' '));
  check('1: in full quality', Number(sh(`stat -c %s "/sdcard/Pictures/Jodi/${gallery()[0]}"`)) === PIC.length);

  for (const how of ['DownloadBlob', 'DownloadLink']) {
    await tool('create_image_in_chatgpt', { prompt: `test ${how}` }); await sleep(3);
    want = tool('get_image_from_chatgpt'); await tap('SendPrompt'); await sleep(1); await tap(how); await sleep(2); screen(how); picture(`2-${how}`, await want);
  }
  const before = gallery().length; await tap('DownloadBlob'); await sleep(4);
  check('3: a download that Claude did not ask for is only saved', gallery().length === before + 1 && (await find('Saved in your gallery, in the folder Jodi.', 2)) !== null);

  r = await tool('create_image_in_chatgpt', { prompt: 'Make the boat blue', new_chat: false }); await sleep(2); screen('same-chat');
  check('4: writes into the open chat', r.ok && seen.box === 'Make the boat blue', `${r.text} | box: ${seen.box}`);
  check('4: and does not send it', seen.sent.length === 3);

  const long = 'শব্দ '.repeat(500); r = await tool('create_image_in_chatgpt', { prompt: long }); await sleep(2);
  check('5: a prompt too long for an address', r.ok && seen.box.length > 2000, `${r.text} | ${seen.box.length}`);

  const id = sh("content query --uri content://media/external/images/media --projection _id | tail -1").match(/_id=(\d+)/)?.[1];
  want = tool('get_image_from_chatgpt');
  sh(`am start -a android.intent.action.SEND -t image/png --eu android.intent.extra.STREAM content://media/external/images/media/${id} --grant-read-uri-permission -n ${APP}/.MainActivity`);
  picture('6-shared-from-an-app', await want);

  sh('input keyevent KEYCODE_HOME'); await sleep(1); r = await tool('get_status'); check('7: knows that it is not on the screen', r.text.includes('not on the screen'), r.text);
  sh(`am start -n ${APP}/.MainActivity`); await sleep(2);
  sh('settings put system user_rotation 1'); await sleep(4); screen('landscape');
  sh('settings put system user_rotation 0'); await sleep(3); check('no keyboard is left open', !/mInputShown=true/.test(sh('dumpsys input_method | grep mInputShown')));
  await tap('ChatGPT menu'); screen('menu'); sh('input keyevent KEYCODE_BACK'); await sleep(1);
  await tap('Make ChatGPT bigger'); screen('chatgpt-full'); await tap('Show both chats');
  const box = await find('Stand-in page'); sh(`input tap ${box[0]} ${box[1] + 60}`); await sleep(3); screen('typing'); sh('input keyevent KEYCODE_BACK'); await sleep(2); screen('typing-done');
  check('the app never crashed', !sh('logcat -d -b crash').includes(APP), sh('logcat -d -b crash | tail -40'));

  // The real build with the real pages, only to see that they open.
  sh(`pm uninstall ${APP}`); log(adb('install', '-r', releaseApk).toString().trim());
  sh(`am start -W -n ${APP}/.MainActivity`); await sleep(4); screen('release-start');
  await tap('Start'); await sleep(20); screen('release-claude'); await tap('Show both chats'); await sleep(6); screen('release-both');
  await tap('Make ChatGPT bigger'); await sleep(8); screen('release-chatgpt');
  check('the release runs', sh(`pidof ${APP} || true`) !== '' && !sh('logcat -d -b crash').includes(APP), sh('logcat -d -b crash | tail -40'));
  const s2 = sh(`cat /data/data/${APP}/shared_prefs/jodi.xml`).match(/name="secret">([^<]+)</)?.[1];
  url = `${RELAY}/c/${createHash('sha256').update('jodi-connector:' + s2).digest('base64url')}/mcp?forceFunctionRegion=ap-south-1`;
  r = await tool('create_image_in_chatgpt', { prompt: 'a small red boat on a calm river' }); check('the release takes a command', r.ok, r.text);
  check('the release asks for the login first', r.text.includes('not signed in'), r.text); await sleep(8); screen('release-prompt');
  // Only looks at the login page. Nothing is typed.
  if (await tap('Log in')) { await sleep(10); screen('release-login'); if (await find('Continue with Google', 3)) { await tap('Continue with Google'); await sleep(8); screen('release-google'); } }
}
main().catch((e) => { check('the test ran to the end', false, e.stack); screen('error'); }).finally(() => {
  try { writeFileSync(`${out}/logcat.txt`, adb('logcat', '-d', '-s', 'Jodi', 'JodiChat', 'JodiRelay', 'AndroidRuntime')); } catch {}
  log(failed ? `${failed} failed` : 'everything passed'); process.exit(failed ? 1 : 0);
});
