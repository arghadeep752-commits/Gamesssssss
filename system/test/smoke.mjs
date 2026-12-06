// Smoke test for the Cloud PC system image, run by CI against a container
// started from the image with --network host. It drives the same
// cloudpc.html page the Android app shows, through the same window.cpc API.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const OUT = process.env.OUT || 'qa';
const PASS = process.env.CPC_PASSWORD || 'cpctest1';
const BASE = process.env.BASE || 'http://127.0.0.1:6080';
const CONTAINER = process.env.CONTAINER || 'cpc';

fs.mkdirSync(OUT, { recursive: true });
const results = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function record(name, ok, detail = '', critical = false) {
  results.push({ name, ok: !!ok, detail: String(detail), critical });
  console.log(`${ok ? 'PASS' : critical ? 'FAIL' : 'WARN'}  ${name}  ${String(detail).slice(0, 300)}`);
}

function sh(cmd, timeout = 60000) {
  try {
    // The same session environment start-desktop gives programs on the desktop.
    return execFileSync('docker', ['exec', '-e', 'DISPLAY=:1', '-e', 'DBUS_SESSION_BUS_ADDRESS=unix:path=/tmp/runtime-root/bus',
      '-e', 'MOZ_CRASHREPORTER_DISABLE=1', CONTAINER, 'bash', '-c', cmd],
      { encoding: 'utf8', timeout }).trim();
  } catch (e) {
    return `ERR ${(e.stdout || '').trim()} ${(e.stderr || '').trim()}`.trim();
  }
}

async function waitFor(fn, ms, step = 500) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await fn()) return Date.now() - t0;
    await sleep(step);
  }
  return -1;
}

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
const msgs = [];
await page.exposeFunction('__cpcPost', (m) => { try { msgs.push(JSON.parse(m)); } catch (e) { msgs.push({ raw: m }); } });
await page.addInitScript(() => { window.CloudPC = { postMessage: (m) => window.__cpcPost(m) }; });
page.on('console', (m) => console.log('[page]', m.type(), m.text()));
page.on('pageerror', (e) => console.log('[pageerror]', e.message));

try {
  await page.goto(`${BASE}/cloudpc.html#password=${PASS}&w=1280&h=720&quality=6`);
  const connectMs = await waitFor(() => msgs.some((m) => m.type === 'status' && m.state === 'connected'), 120000);
  record('desktop connects through cloudpc.html', connectMs >= 0, `${connectMs} ms`, true);

  const panelMs = await waitFor(() => sh('pgrep -x xfce4-panel >/dev/null && pgrep -x xfdesktop >/dev/null && echo yes') === 'yes', 90000, 1000);
  record('taskbar and desktop running', panelMs >= 0, `${panelMs} ms`, true);
  await sleep(12000);
  await page.screenshot({ path: `${OUT}/01-desktop.png` });
  record('window manager running', sh('pgrep -x xfwm4 >/dev/null && echo yes') === 'yes', '', true);
  record('desktop icon layout', true, sh('cat /root/.config/xfce4/desktop/icons.screen*.yaml /root/.config/xfce4/desktop/icons.screen*.rc 2>/dev/null | head -60'));
  record('desktop files', true, sh('ls -la /root/Desktop'));
  // Processes of the idle desktop (Android 12+ stops an app above 32).
  const idle = sh("ps -eo comm --no-headers | grep -vE '^(ps|sh|bash|sort|uniq|grep|wc|head)$' | sort | uniq -c | sort -rn");
  record('processes at idle', true, `${idle.split('\n').reduce((n, l) => n + (parseInt(l, 10) || 0), 0)} | ${idle.replace(/\s+/g, ' ')}`);
  record('panel plugins in their own process', true, sh('pgrep -c -x wrapper-2.0 || true'));
  record('session bus', sh('pgrep -x dbus-daemon >/dev/null && echo yes') === 'yes', sh('pgrep -a dbus || true').replace(/\n/g, ' | '), true);

  // Tap the first desktop icon like a user would (single-click launch).
  await page.mouse.click(48, 52);
  await sleep(15000);
  await page.screenshot({ path: `${OUT}/02-icon-click.png` });
  const winList = sh("for w in $(xdotool search --onlyvisible --name . 2>/dev/null); do xdotool getwindowname $w; done | sort -u | head -40");
  record('windows after tapping first icon', true, winList.replace(/\n/g, ' | '));
  sh('pkill -x synaptic; pkill -x mousepad; pkill -f "libreoffice"; true');

  // Keyboard: open a terminal and type into it through the page API.
  sh('setsid xfce4-terminal >/dev/null 2>&1 < /dev/null &');
  const termMs = await waitFor(() => /^\d+/.test(sh('xdotool search --onlyvisible --class xfce4-terminal | head -1')), 30000, 1000);
  record('terminal opens', termMs >= 0, `${termMs} ms`, true);
  await sleep(2500);
  await page.evaluate(() => window.cpc.type('echo CPC_TYPED_OK > /tmp/typed.txt\n'));
  await sleep(2500);
  const typed = sh('cat /tmp/typed.txt 2>/dev/null');
  record('typing reaches apps', typed.includes('CPC_TYPED_OK'), typed, true);
  await page.evaluate(() => window.cpc.type('l', ['Control_L']));
  await page.evaluate(() => window.cpc.type('echo hello from cloud pc: नमस्ते\n'));
  await sleep(1500);
  await page.screenshot({ path: `${OUT}/03-terminal.png` });

  // Clipboard both ways.
  await page.evaluate(() => window.cpc.paste('cpc-clip-123'));
  await sleep(1500);
  const clip = sh('timeout 5 xclip -o -selection clipboard 2>/dev/null');
  record('clipboard phone -> PC', clip === 'cpc-clip-123', clip, true);
  sh("printf 'from-pc-456' | timeout 5 xclip -selection clipboard -loops 3 >/dev/null 2>&1 &");
  const clipBack = await waitFor(() => msgs.some((m) => m.type === 'clipboard' && m.text === 'from-pc-456'), 8000);
  record('clipboard PC -> phone', clipBack >= 0, `${clipBack} ms`);

  // In-page controls: menu button, menu, special keys bar.
  const fabBox = await page.locator('#fab').boundingBox();
  record('menu button visible', !!fabBox, JSON.stringify(fabBox), true);
  if (fabBox) {
    await page.mouse.click(fabBox.x + fabBox.width / 2, fabBox.y + fabBox.height / 2);
    await sleep(800);
    record('menu opens', await page.evaluate(() => document.getElementById('menu').classList.contains('show')), '', true);
    await page.screenshot({ path: `${OUT}/08-menu.png` });
    await page.click('[data-act="keys"]');
    await sleep(400);
    record('special keys bar shows', await page.evaluate(() => document.getElementById('keys').classList.contains('show')), '', true);
    await page.click('[data-act="close"]');
    await sleep(500);
  }

  // Phone keyboard path: text typed into the hidden field, Enter from the keys bar.
  await page.evaluate(() => window.cpc.showKeyboard());
  await sleep(300);
  await page.keyboard.type('echo KBD_PATH_OK > /tmp/kbd.txt');
  await page.locator('#keys .key', { hasText: 'Enter' }).click();
  await sleep(2000);
  const kbdText = sh('cat /tmp/kbd.txt 2>/dev/null');
  record('phone keyboard path reaches apps', kbdText.includes('KBD_PATH_OK'), kbdText, true);
  await page.keyboard.type('echo backspace-test-ok-X');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.type(' > /tmp/bs.txt');
  await page.keyboard.press('Enter');
  await sleep(2000);
  const bsText = sh('cat /tmp/bs.txt 2>/dev/null');
  record('backspace from phone keyboard', bsText.trim() === 'backspace-test-ok', bsText);
  await page.screenshot({ path: `${OUT}/09-keys-bar.png` });
  await page.evaluate(() => { window.cpc.hideKeyboard(); window.cpc.showKeys(false); });

  // Screen size change.
  await page.evaluate(() => window.cpc.setResolution(1600, 900));
  const resized = await waitFor(() => sh("xdpyinfo | awk '/dimensions/{print $2}'") === '1600x900', 10000, 500);
  record('screen size change', resized >= 0, sh("xdpyinfo | awk '/dimensions/{print $2}'"), true);
  await sleep(2500);
  await page.screenshot({ path: `${OUT}/04-resized.png` });
  await page.evaluate(() => window.cpc.setResolution(1280, 720));
  await sleep(2500);
  sh('pkill -x xfce4-terminal; true');

  // Firefox.
  sh('setsid firefox-esr https://example.com > /tmp/cloudpc/firefox.log 2>&1 < /dev/null &');
  const ffMs = await waitFor(() => /^\d+/.test(sh('xdotool search --onlyvisible --class firefox | head -1')), 90000, 2000);
  record('firefox opens', ffMs >= 0, `${ffMs} ms`, true);
  await sleep(20000);
  await page.screenshot({ path: `${OUT}/05-firefox.png` });
  record('firefox processes', true, `${sh('pgrep -c -f firefox-esr')} | ${sh("ps -eo comm,args --no-headers | grep -i '[f]irefox' | cut -c1-150").replace(/\n/g, ' | ')}`);
  sh('setsid firefox-esr about:processes > /dev/null 2>&1 < /dev/null &');
  await sleep(8000);
  await page.screenshot({ path: `${OUT}/05b-firefox-processes.png` });
  sh('pkill -f firefox-esr; true');
  await sleep(3000);

  // LibreOffice Writer.
  if (sh('command -v libreoffice') !== '' && !sh('command -v libreoffice').startsWith('ERR')) {
    sh('setsid libreoffice --writer > /tmp/cloudpc/lo.log 2>&1 < /dev/null &');
    const loMs = await waitFor(() => /^\d+/.test(sh("xdotool search --onlyvisible --name 'LibreOffice Writer' | head -1")), 120000, 2000);
    record('libreoffice writer opens', loMs >= 0, `${loMs} ms`);
    await sleep(8000);
    await page.screenshot({ path: `${OUT}/06-writer.png` });
    sh('pkill -f soffice; true');
  }

  // Start menu.
  await sleep(2000);
  await page.mouse.click(40, 700);
  await sleep(3000);
  await page.screenshot({ path: `${OUT}/07-start-menu.png` });
  await page.keyboard.press('Escape');

  // Windows programs through Wine (Box64 on arm64). Not critical for the release.
  const t0 = Date.now();
  const install = sh('/opt/cloudpc/bin/cloudpc-windows --install --yes > /tmp/cloudpc/win-install.log 2>&1; echo "exit=$?"', 900000);
  record('windows support installs', install.includes('exit=0'), `${Math.round((Date.now() - t0) / 1000)} s | ${sh('tail -n 4 /tmp/cloudpc/win-install.log').replace(/\n/g, ' | ')}`);
  record('windows support status', true, sh('/opt/cloudpc/bin/cloudpc-windows --status').replace(/\n/g, ' | '));
  if (install.includes('exit=0')) {
    sh('setsid /opt/cloudpc/bin/cloudpc-windows --run notepad > /tmp/cloudpc/notepad64.log 2>&1 < /dev/null &');
    const np64 = await waitFor(() => /^\d+/.test(sh("xdotool search --onlyvisible --name 'Notepad' | head -1")), 180000, 3000);
    record('64-bit Windows program runs (notepad)', np64 >= 0, `${np64} ms ${sh('tail -n 3 /tmp/cloudpc/notepad64.log').replace(/\n/g, ' | ')}`);
    await sleep(4000);
    await page.screenshot({ path: `${OUT}/10-windows-notepad.png` });
    // A real downloaded program, opened the way Files and Firefox open it.
    sh('mkdir -p /root/Downloads && curl -fsSL --retry 3 -o /root/Downloads/putty.exe https://the.earth.li/~sgtatham/putty/latest/w64/putty.exe; true', 120000);
    record('exe files open with Windows support', true, sh('command -v xdg-mime >/dev/null && xdg-mime query default application/x-msdownload || grep -h "x-msdownload" /etc/xdg/mimeapps.list'));
    sh('setsid exo-open /root/Downloads/putty.exe > /tmp/cloudpc/putty.log 2>&1 < /dev/null &');
    const putty = await waitFor(() => /^\d+/.test(sh("xdotool search --onlyvisible --name 'PuTTY' | head -1")), 180000, 3000);
    record('downloaded Windows program opens (PuTTY)', putty >= 0, `${putty} ms ${sh('tail -n 3 /tmp/cloudpc/putty.log /tmp/cloudpc/windows-start.log 2>/dev/null').replace(/\n/g, ' | ')}`);
    await sleep(3000);
    await page.screenshot({ path: `${OUT}/12-windows-putty.png` });
    sh("for w in $(xdotool search --name 'PuTTY'); do xdotool windowclose $w; done; true");
    const dn0 = Date.now();
    const dotnet = sh('/opt/cloudpc/bin/cloudpc-windows --dotnet --yes > /tmp/cloudpc/win-dotnet.log 2>&1; echo "exit=$?"', 1200000);
    record('.NET support sets up', dotnet.includes('exit=0'), `${Math.round((Date.now() - dn0) / 1000)} s | ${sh('tail -n 3 /tmp/cloudpc/win-dotnet.log').replace(/\n/g, ' | ')}`);
    record('.NET support (Wine Mono)', true, sh('timeout 120 /opt/cloudpc/bin/cloudpc-windows --run reg query "HKLM\\\\Software\\\\Microsoft\\\\NET Framework Setup\\\\NDP\\\\v4\\\\Full" 2>&1 | tr -d "\\r" | grep -i -E "version|error" | head -3', 150000));
    {
    sh('setsid /opt/cloudpc/bin/cloudpc-windows --run "C:\\\\windows\\\\syswow64\\\\winver.exe" > /tmp/cloudpc/winver32.log 2>&1 < /dev/null &');
    const wv32 = await waitFor(() => /^\d+/.test(sh("xdotool search --onlyvisible --name 'About Wine' | head -1")), 180000, 3000);
    record('32-bit Windows program runs (winver)', wv32 >= 0, `${wv32} ms ${sh('tail -n 3 /tmp/cloudpc/winver32.log').replace(/\n/g, ' | ')}`);
    await sleep(3000);
    await page.screenshot({ path: `${OUT}/11-windows-32bit.png` });
    }
    sh('pkill -f wineserver; pkill -f "wine"; true');
  }

  record('process count (desktop idle)', true, sh('ps -e --no-headers | wc -l'));
  record('process list', true, sh('ps -eo comm --no-headers | sort | uniq -c | sort -rn | head -40').replace(/\n/g, ' | '));
  record('memory used', true, sh("free -m | awk '/Mem:/{print $3\" MB used of \"$2}'"));
  record('disk used', true, sh('du -sh --exclude=/proc --exclude=/sys / 2>/dev/null | cut -f1'));
} catch (e) {
  record('test crashed', false, e.stack || String(e), true);
  try { await page.screenshot({ path: `${OUT}/99-crash.png` }); } catch (_) { /* ignore */ }
}

fs.writeFileSync(`${OUT}/results.json`, JSON.stringify({ results, pageMessages: msgs.slice(-80) }, null, 2));
await browser.close();
const critical = results.filter((r) => r.critical && !r.ok);
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} checks passed, ${critical.length} critical failures`);
process.exit(critical.length ? 1 : 0);
