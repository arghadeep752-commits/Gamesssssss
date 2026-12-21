// Plays the Third Person Shooter sample in headless Chrome: the project is created from the template,
// the scripts compile, the player runs and shoots, enemies come in waves and find their way on the NavMesh,
// they shoot back, and the game ends and restarts. Screenshots go to logs/tps_*.png.
import { launchChrome } from './cdp.mjs';
import { startDevServer } from './dev_server.mjs';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
fs.rmSync('/tmp/gravity-tps', { recursive: true, force: true }); fs.mkdirSync(path.join(root, 'logs'), { recursive: true });
const srv = await startDevServer({ webRoot: path.join(root, 'web'), dataRoot: '/tmp/gravity-tps', port: 8097 });
let fail = 0;
const check = async (name, fn, test) => {
  try { const r = await fn(); const good = test ? test(r) : true; console.log((good ? 'ok   ' : 'FAIL ') + name, JSON.stringify(r ?? null).slice(0, 600)); if (!good) fail++; return r; }
  catch (e) { console.log('FAIL ' + name, e.message.slice(0, 800)); fail++; }
};
const W = +(process.env.TPS_W || 960), H = +(process.env.TPS_H || 540);
const c = await launchChrome({ width: W, height: H, port: 9347, mobile: false });
try {
  await c.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__hostLog = [];' });
  await c.goto('http://127.0.0.1:8097/core/viewport.html');
  await c.waitFor('!!(window.gravity && window.gravity.core)', 20000);
  const call = (cmd, args = {}) => c.eval(`window.gravity.core.dispatch(null, ${JSON.stringify(cmd)}, ${JSON.stringify(args)}).then(v => JSON.parse(JSON.stringify(v ?? null)))`);
  const E = (js) => c.eval(`(async () => { const core = window.gravity.core, eng = core.engine, U = eng.U; const sleep = (ms) => new Promise(r => setTimeout(r, ms)); ${js} })()`);
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const shot = (n) => c.shot(path.join(root, 'logs', `tps_${n}.png`));
  await check('create the project from the template', () => call('open', { name: 'My Shooter', template: 'tps' }), r => r === 'My Shooter');
  await wait(1500);
  await check('scene and scripts load', () => E(`await sleep(500); const missing = []; eng.walk && eng.roots.forEach(r => eng.walk(r, g => g.components.forEach(c => { if (c.constructor.name === 'MissingScript') missing.push(g.name + ':' + (c.data && (c.data.script || c.data.type))); })));
    const comp = (window.__hostLog || []).filter(m => m.t === 'compiled').pop();
    return { scene: eng.sceneInfo.name, roots: eng.roots.map(g => g.name), missing, scripts: Object.keys(eng.scriptClasses || {}).length, compiled: comp && comp.ok, compileMsgs: comp && comp.entries.map(e => e.msg).slice(0, 5) };`),
    r => r.scene === 'Arena' && r.missing.length === 0 && r.scripts >= 14 && r.compiled);
  await shot('editor');
  await call('play'); await wait(2500);
  await check('play mode starts', () => E(`const p = eng.findByName('Player'); const a = p.GetComponentInChildren(U.Animator); const w = p.GetComponentInChildren(U.Weapon || eng.scriptClasses.Weapon);
    return { playing: eng.playing, y: +p.transform.position.y.toFixed(2), state: a && a.state, ammo: w && w.AmmoInMagazine, cam: eng.mainCamera && eng.mainCamera.gameObject.name };`),
    r => r.playing && r.state === 'Locomotion' && r.ammo === 30 && Math.abs(r.y) < 0.3);
  await shot('start');
  await check('frame rate (headless, software rendering)', () => E(`let n = 0; const t0 = performance.now(); const tt0 = U.Time.time; await new Promise(res => { const f = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); }); return { fps: n, gameTimePerSecond: +(U.Time.time - tt0).toFixed(2) };`));
  await check('the joystick moves the player', () => E(`const p = eng.findByName('Player'); const inp = p.GetComponent(eng.scriptClasses.PlayerInputs); const z0 = p.transform.position.z; const t0 = U.Time.time;
    inp.MoveInput(new U.Vector2(0, 1)); await sleep(1500); const a = p.GetComponentInChildren(U.Animator); const mz = a.GetFloat('MoveZ'); const dz = p.transform.position.z - z0, dt = U.Time.time - t0; inp.MoveInput(U.Vector2.zero); await sleep(400);
    return { dz: +dz.toFixed(2), speed: +(dz / dt).toFixed(2), moveZ: +mz.toFixed(2), grounded: p.GetComponent(eng.scriptClasses.ThirdPersonController).Grounded };`),
    r => r.dz > 1 && r.speed > 3.5 && r.moveZ > 0.5 && r.grounded);
  await check('jump', () => E(`const p = eng.findByName('Player'); const inp = p.GetComponent(eng.scriptClasses.PlayerInputs); const y0 = p.transform.position.y; inp.JumpInput(true); let top = y0; for (let i = 0; i < 60; i++) { await sleep(40); const y = p.transform.position.y; top = Math.max(top, y); if (top - y0 > 0.3 && y < top - 0.25) break; } await sleep(1200);
    return { top: +(top - y0).toFixed(2), back: +p.transform.position.y.toFixed(2) };`), r => r.top > 0.6 && Math.abs(r.back) < 0.2);
  await check('enemies spawn in the first wave', () => E(`for (let i = 0; i < 40 && U.GameObject.FindGameObjectsWithTag('Enemy').length < 2; i++) await sleep(250); const es = U.GameObject.FindGameObjectsWithTag('Enemy');
    const sp = eng.findByName('Game Manager').GetComponent(eng.scriptClasses.WaveSpawner); return { count: es.length, wave: sp.Wave, msg: eng.findByName('Message').GetComponent(U.Text).text };`),
    r => r.count >= 2 && r.wave === 1);
  await check('enemies walk to the player on the NavMesh', () => E(`const p = eng.findByName('Player'); const es = U.GameObject.FindGameObjectsWithTag('Enemy'); const d0 = es.map(e => U.Vector3.Distance(e.transform.position, p.transform.position)); await sleep(2500);
    const d1 = es.map(e => e && !e.$destroyed ? U.Vector3.Distance(e.transform.position, p.transform.position) : 0); const ag = es[0].GetComponent(U.NavMeshAgent);
    return { d0: d0.map(x => +x.toFixed(1)), d1: d1.map(x => +x.toFixed(1)), state: es.map(e => e.GetComponent(eng.scriptClasses.EnemyAI).state), anim: es[0].GetComponentInChildren(U.Animator).state, nav: eng.$nav && eng.$nav.walkable, y: es.map(e => +e.transform.position.y.toFixed(2)) };`),
    r => r.d1.some((d, i) => d < r.d0[i] - 1) && r.y.every(y => Math.abs(y) < 0.3));
  await shot('enemies');
  // aim at the nearest enemy and hold fire through PlayerInputs, like the Fire button does
  await check('shooting an enemy hurts it and the hit marker shows', () => E(`const p = eng.findByName('Player'); const inp = p.GetComponent(eng.scriptClasses.PlayerInputs); const cam = eng.findByName('Main Camera').GetComponent(eng.scriptClasses.ThirdPersonCamera);
    const hud = eng.findByName('Canvas').GetComponent(eng.scriptClasses.HUD); const w = p.GetComponentInChildren(eng.scriptClasses.Weapon);
    let hits = 0; w.HitDamageable = U.$delegateAdd ? w.HitDamageable : w.HitDamageable; let best = null, bd = 1e9; let marker = false; const hp0 = {};
    for (const e of U.GameObject.FindGameObjectsWithTag('Enemy')) { const d = U.Vector3.Distance(e.transform.position, p.transform.position); if (d < bd) { bd = d; best = e; } }
    const h = best.GetComponent(eng.scriptClasses.Health); const before = h.Current;
    inp.AimInput(true); const t0 = performance.now(); let shots0 = w.AmmoInMagazine;
    while (performance.now() - t0 < 4000 && !h.IsDead) {
      const to = U.Vector3.op_Subtraction(U.Vector3.op_Addition(best.transform.position, new U.Vector3(0, 1.1, 0)), cam.transform.position);
      cam.yaw = Math.atan2(to.x, to.z) * 180 / Math.PI; cam.pitch = -Math.atan2(to.y, Math.hypot(to.x, to.z)) * 180 / Math.PI;
      inp.fire = true; await sleep(50); if (eng.findByName('Hit Marker').GetComponent(U.Image).enabled) marker = true;
    }
    inp.fire = false; inp.AimInput(true);
    return { before, after: h.Current, dead: h.IsDead, fired: shots0 - w.AmmoInMagazine + (w.IsReloading ? 30 : 0), marker, score: eng.findByName('Score').GetComponent(U.Text).text };`),
    r => r.after < r.before && r.marker);
  await shot('shooting');
  await check('killing enemies scores points', () => E(`await sleep(500); const gm = eng.findByName('Game Manager').GetComponent(eng.scriptClasses.GameManager); return { score: gm.Score, kills: gm.Kills, text: eng.findByName('Score').GetComponent(U.Text).text };`), r => r.kills >= 1 && r.score >= 100 && /SCORE/.test(r.text));
  await check('enemies shoot back', () => E(`const p = eng.findByName('Player'); const h = p.GetComponent(eng.scriptClasses.Health); const h0 = h.Current; for (let i = 0; i < 60 && h.Current === h0; i++) await sleep(200); return { h0, h1: h.Current };`), r => r.h1 < r.h0);
  await check('dying shows Game Over', () => E(`const p = eng.findByName('Player'); const h = p.GetComponent(eng.scriptClasses.Health); h.invulnerableTime = 0; h.TakeDamage(1000, p.transform.position, U.Vector3.forward); await sleep(2600);
    const panel = eng.findByName('Canvas').transform.Find('Game Over').gameObject; return { dead: h.IsDead, panel: panel.activeInHierarchy, text: eng.findByName('Final Score').GetComponent(U.Text).text, timeScale: U.Time.timeScale, anim: p.GetComponentInChildren(U.Animator).state };`),
    r => r.dead && r.panel && r.timeScale === 1 && r.anim === 'Death');
  await shot('gameover');
  await check('Play Again restarts the level', () => E(`const b = eng.findByName('Restart Button').GetComponent(U.Button); b.onClick.Invoke(); await sleep(1500); const p = eng.findByName('Player'); const h = p.GetComponent(eng.scriptClasses.Health);
    return { hp: h.Current, panel: eng.findByName('Canvas').transform.Find('Game Over').gameObject.activeInHierarchy, enemies: U.GameObject.FindGameObjectsWithTag('Enemy').length, timeScale: U.Time.timeScale };`), r => r.hp === 100 && !r.panel && r.timeScale === 1);
  await call('play'); await wait(500);
  const errs = c.logs.filter(l => (l.type === 'exception' || l.type === 'error') && !/favicon|redirector|net::ERR/.test(l.text));
  await check('no errors in the console', () => errs.map(e => e.text.slice(0, 300)), r => r.length === 0);
  const host = await c.eval(`(window.__hostLog || []).filter(m => m.t === 'log').flatMap(m => m.entries).filter(e => e.type === 'error' || e.type === 'exception' || e.type === 'warning').map(e => e.type + ': ' + e.msg).slice(0, 8)`);
  await check('no errors in the Console window', () => host, r => r.length === 0);
} finally { c.close(); srv.close(); }
if (fail) { console.log(fail + ' TPS test failures'); process.exit(1); } else console.log('TPS TEST PASSED');
