// Runs ci/fixtures/ApiCoverage.cs (common Unity code: C# features, math, GameObjects, physics, coroutines,
// PlayerPrefs, JsonUtility, UI...) in the engine and reports every check that fails.
import { launchChrome } from './cdp.mjs';
import { startDevServer } from './dev_server.mjs';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
fs.rmSync('/tmp/gravity-api', { recursive: true, force: true });
const srv = await startDevServer({ webRoot: path.join(root, 'web'), dataRoot: '/tmp/gravity-api', port: 8099 });
const c = await launchChrome({ width: 800, height: 450, port: 9349, mobile: false });
let fails = [];
try {
  await c.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__hostLog = [];' });
  await c.goto('http://127.0.0.1:8099/core/viewport.html');
  await c.waitFor('!!(window.gravity && window.gravity.core)', 20000);
  const call = (cmd, args = {}) => c.eval(`window.gravity.core.dispatch(null, ${JSON.stringify(cmd)}, ${JSON.stringify(args)}).then(v => JSON.parse(JSON.stringify(v ?? null)))`);
  const E = (js) => c.eval(`(async () => { const core = window.gravity.core, eng = core.engine, U = eng.U; ${js} })()`);
  await call('open', { name: 'Api', template: '3d' });
  const SRC = process.argv[2] || path.join(root, 'ci/fixtures/ApiCoverage.cs'); const CLS = path.basename(SRC, '.cs');
  await fetch(`http://127.0.0.1:8099/files/projects/Api/Assets/Scripts/${CLS}.cs`, { method: 'PUT', body: fs.readFileSync(SRC) });
  await call('imported', { folder: 'Assets/Scripts', names: [CLS + '.cs'] });
  const comp = await call('scriptSaved', { path: `Assets/Scripts/${CLS}.cs` });
  if (!comp || !comp.ok) { console.log('FAIL compile', JSON.stringify(comp).slice(0, 3000)); const hl = await c.eval(`(window.__hostLog || []).filter(m => m.t === 'log' || m.t === 'compiled').map(m => JSON.stringify(m).slice(0, 600))`); console.log(hl.join('\n')); process.exitCode = 1; }
  else {
    // every MonoBehaviour in the file that keeps a static 'results' list is a set of checks
    const classes = await E(`return Object.keys(eng.scriptClasses).filter(n => n.startsWith(${JSON.stringify(CLS)}));`);
    await E(`const g = new U.GameObject('Tester'); for (const n of ${JSON.stringify(classes)}) g.AddComponent(eng.scriptClasses[n]); core.markDirty(); return true;`);
    await call('play');
    let res = [], pressed = false;
    const read = () => E(`return ${JSON.stringify(classes)}.flatMap(n => (eng.scriptClasses[n].results || []).map(r => r));`);
    for (let i = 0; i < 80; i++) {
      await new Promise(r => setTimeout(r, 400)); res = await read();
      if (res.includes('PRESS') && !pressed) { pressed = true; await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 }); await new Promise(r => setTimeout(r, 120)); await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 }); }
      if (res.filter(r => r === 'DONE').length >= classes.length) break;
    }
    res = res.filter(r => r !== 'PRESS');
    for (const r of res) console.log(r);
    fails = res.filter(r => !r.startsWith('ok') && r !== 'DONE');
    if (res.filter(r => r === 'DONE').length < classes.length) fails.push('did not finish');
    const logs = await c.eval(`(window.__hostLog || []).filter(m => m.t === 'log').flatMap(m => m.entries).filter(e => e.type !== 'log').map(e => e.type + ': ' + e.msg).slice(0, 10)`);
    if (logs.length) console.log('console:', logs);
  }
} finally { c.close(); srv.close(); }
if (fails.length || process.exitCode) { console.log(fails.length + ' API checks failed'); process.exit(1); } else console.log('API TEST PASSED');
