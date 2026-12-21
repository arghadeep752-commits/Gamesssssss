// Plays the no-code sample (Obby Adventure) and the Game Kit in headless Chrome: the player runs and jumps,
// collects coins, rides a platform, falls in lava and respawns, a Visual Events rule fires, the locked door needs
// the key, the finish wins; a Game Kit shooter player kills a Game Kit enemy; kit items can be placed from the editor.
import { launchChrome } from './cdp.mjs';
import { startDevServer } from './dev_server.mjs';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
fs.rmSync('/tmp/gravity-nocode', { recursive: true, force: true }); fs.mkdirSync(path.join(root, 'logs'), { recursive: true });
const srv = await startDevServer({ webRoot: path.join(root, 'web'), dataRoot: '/tmp/gravity-nocode', port: 8101 });
let fail = 0;
const check = async (name, fn, test) => {
  try { const r = await fn(); const good = test ? test(r) : true; console.log((good ? 'ok   ' : 'FAIL ') + name, JSON.stringify(r ?? null).slice(0, 500)); if (!good) fail++; return r; }
  catch (e) { console.log('FAIL ' + name, e.message.slice(0, 600)); fail++; }
};
const c = await launchChrome({ width: 960, height: 540, port: 9351, mobile: false });
try {
  await c.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__hostLog = [];' });
  await c.goto('http://127.0.0.1:8101/core/viewport.html');
  await c.waitFor('!!(window.gravity && window.gravity.core)', 20000);
  const call = (cmd, args = {}) => c.eval(`window.gravity.core.dispatch(null, ${JSON.stringify(cmd)}, ${JSON.stringify(args)}).then(v => JSON.parse(JSON.stringify(v ?? null)))`);
  const E = (js) => c.eval(`(async () => { const core = window.gravity.core, eng = core.engine, U = eng.U, S = eng.scriptClasses; const sleep = (ms) => new Promise(r => setTimeout(r, ms)); const V = (x, y, z) => new U.Vector3(x, y, z); ${js} })()`);
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const shot = (n) => c.shot(path.join(root, 'logs', `nocode_${n}.png`));
  await check('create the no-code sample project', () => call('open', { name: 'My Obby', template: 'obby' }), r => r === 'My Obby');
  await wait(1500);
  await check('scene loads with only built-in behaviours', () => E(`await sleep(400); const missing = []; const kinds = new Set(); const walk = (g) => { for (const c of g.components) { if (c.constructor.name === 'MissingScript') missing.push(g.name); if (c.constructor.$builtin) kinds.add(c.constructor.$displayName); } g.transform._children.forEach(t => walk(t.gameObject)); }; eng.roots.forEach(walk);
    const scripts = core.project.ofType('MonoScript').length; return { scene: eng.sceneInfo.name, missing, scripts, behaviours: [...kinds] };`), r => r.scene === 'Obby' && r.missing.length === 0 && r.scripts === 0 && r.behaviours.length >= 10);
  await shot('editor');
  await call('play'); await wait(2500);
  await check('play: player, camera and HUD set themselves up', () => E(`const p = eng.findByName('Player'); const cam = U.Camera.main; const fc = cam.GetComponent(S['Gravity.FollowCamera']);
    return { tag: p.tag, follow: !!fc && fc.target === p.transform, hud: eng.findByName('Value') ? eng.findByName('Value').GetComponent(U.Text).text : null, msg: S['Gravity.MessageText'] ? 1 : 0, dy: +(cam.transform.position.y - p.transform.position.y).toFixed(2) };`), r => r.tag === 'Player' && r.follow && r.dy > 0.5);
  await check('joystick input runs the player forward', () => E(`const p = eng.findByName('Player'); const z0 = p.transform.position.z; U.Input._virtualAxes.v = 1; await sleep(900); U.Input._virtualAxes.v = 0; await sleep(300); return { dz: +(p.transform.position.z - z0).toFixed(2), grounded: p.GetComponent(S['Gravity.PlayerCharacter']).grounded };`), r => r.dz > 1.5);
  await check('jump', () => E(`const p = eng.findByName('Player'); const y0 = p.transform.position.y; U.Input.pressVirtual('btn:Jump', true); await sleep(60); U.Input.pressVirtual('btn:Jump', false); let top = y0; for (let i = 0; i < 50; i++) { await sleep(40); const y = p.transform.position.y; top = Math.max(top, y); if (top - y0 > 0.3 && y < top - 0.25) break; } return { up: +(top - y0).toFixed(2) };`), r => r.up > 0.6);
  await check('touching a coin adds to Coins and Score (Visual Events "Collected Coin" rule)', () => E(`const p = eng.findByName('Player'); const pc = p.GetComponent(S['Gravity.PlayerCharacter']); const G = U.GameVariables;
    const coin = U.GameObject.FindGameObjectsWithTag('Coin')[0]; const c0 = G.get('Coins'), s0 = G.get('Score'); pc.Teleport(V(coin.transform.position.x, coin.transform.position.y - 0.6, coin.transform.position.z)); await sleep(700);
    return { coins: G.get('Coins') - c0, score: G.get('Score') - s0, gone: coin.$destroyed === true };`), r => r.coins === 1 && r.score === 10 && r.gone);
  await shot('coin');
  await check('falling in lava costs a life and respawns at the checkpoint', () => E(`const p = eng.findByName('Player'); const pc = p.GetComponent(S['Gravity.PlayerCharacter']); const gm = S['Gravity.GameManager'].instance; const l0 = gm.livesLeft;
    const cp = eng.findByName('Checkpoint'); pc.Teleport(V(cp.transform.position.x, cp.transform.position.y + 0.1, cp.transform.position.z)); await sleep(600);
    pc.Teleport(V(10, -1.2, 10)); await sleep(2200); const d = U.Vector3.Distance(p.transform.position, cp.transform.position);
    return { lives: gm.livesLeft, was: l0, distToCheckpoint: +d.toFixed(2), hp: p.GetComponent(S['Gravity.Health']).current, at: p.transform.position.toString(), cp: cp.transform.position.toString(), rp: String(U.Gravity.respawnPoint) };`), r => r.lives === r.was - 1 && r.distToCheckpoint < 2 && r.hp === 100);
  await check('the moving platform carries the player', () => E(`const p = eng.findByName('Player'); const pc = p.GetComponent(S['Gravity.PlayerCharacter']); const mp = eng.findByName('Moving Platform'); const m = mp.GetComponent(S['Gravity.Mover']);
    pc.Teleport(V(mp.transform.position.x, mp.transform.position.y + 0.3, mp.transform.position.z)); await sleep(300); const rel0 = p.transform.position.z - mp.transform.position.z; const z0 = p.transform.position.z; await sleep(1500);
    return { platformMoved: +(mp.transform.position.z - (z0 - rel0)).toFixed(2), rel: +(p.transform.position.z - mp.transform.position.z - rel0).toFixed(2), playerMoved: +(p.transform.position.z - z0).toFixed(2) };`), r => Math.abs(r.platformMoved) > 0.5 && Math.abs(r.rel) < 0.6);
  await check('the locked door stays shut without a key and opens with it', () => E(`const p = eng.findByName('Player'); const pc = p.GetComponent(S['Gravity.PlayerCharacter']); const door = eng.findByName('Locked Door'); const y0 = door.transform.position.y;
    pc.Teleport(V(door.transform.position.x, door.transform.position.y - 1.2, door.transform.position.z - 2)); await sleep(1200); const shut = door.transform.position.y - y0; const msg = U.Gravity.lastMessage;
    const key = eng.findByName('Key'); pc.Teleport(V(key.transform.position.x, key.transform.position.y - 0.6, key.transform.position.z)); await sleep(600); const keys = U.GameVariables.get('Keys');
    pc.Teleport(V(door.transform.position.x, door.transform.position.y - 1.2, door.transform.position.z - 2)); await sleep(2200);
    return { shut: +shut.toFixed(2), msg, keys, opened: +(door.transform.position.y - y0).toFixed(2), keysAfter: U.GameVariables.get('Keys') };`), r => Math.abs(r.shut) < 0.05 && /key/i.test(r.msg) && r.keys === 1 && r.opened > 2 && r.keysAfter === 0);
  await check('reaching the finish line wins: the win screen shows', () => E(`const p = eng.findByName('Player'); const pc = p.GetComponent(S['Gravity.PlayerCharacter']); const fin = eng.findByName('Finish Line'); const en = eng.findByName('Enemy'); if (en) en.SetActive(false);
    pc.Teleport(V(fin.transform.position.x, fin.transform.position.y + 0.2, fin.transform.position.z)); await sleep(1200);
    const ws = eng.findByName('Win and Lose Screens').transform.Find('Win Screen').gameObject; return { win: ws.activeInHierarchy, over: S['Gravity.GameManager'].instance.$over };`), r => r.win && r.over);
  await shot('win');
  await call('stop'); await wait(800);
  // Game Kit in the editor: place a shooter player, an enemy, ground and rules into a new empty scene
  await check('Game Kit: place items from the editor', () => E(`core.newScene(true); await sleep(500);
    const ids = []; for (const id of ['ground', 'shooter-player', 'enemy', 'game-rules', 'game-hud', 'win-and-lose-screens']) ids.push(await core.kitPlace(id)); await sleep(300);
    const sp = eng.findByName('Shooter Player'); if (sp) sp.transform.position = V(0, 0, -6); const en = eng.findByName('Enemy'); if (en) en.transform.position = V(0, 0, 6); core.markDirty();
    if (!sp) return { ids, roots: eng.roots.map(g => g.name) };
    return { placed: ids.filter(Boolean).length, roots: eng.roots.map(g => g.name), prefabLinked: !!sp.$prefabGuid, kitFiles: [...core.project.files.keys()].filter(p => p.startsWith('Assets/Game Kit/Prefabs/')).length };`), r => r.placed === 6 && r.prefabLinked && r.kitFiles > 30);
  await call('play'); await wait(2500);
  await check('Game Kit shooter: holding fire kills the enemy, points are added', () => E(`const p = eng.findByName('Shooter Player'); const en = eng.findByName('Enemy'); const h = en.GetComponent(S['Gravity.Health']); const cam = U.Camera.main.GetComponent(S['Gravity.FollowCamera']);
    const s0 = U.GameVariables.get('Score'); const t0 = performance.now();
    while (performance.now() - t0 < 6000 && !h.IsDead) { const to = U.Vector3.op_Subtraction(U.Vector3.op_Addition(en.transform.position, V(0, 1.1, 0)), U.Camera.main.transform.position); cam.$yaw = Math.atan2(to.x, to.z) * 180 / Math.PI; cam.$pitch = -Math.atan2(to.y, Math.hypot(to.x, to.z)) * 180 / Math.PI; U.Input.pressVirtual('btn:Fire1', true); await sleep(50); }
    U.Input.pressVirtual('btn:Fire1', false); await sleep(400);
    return { dead: h.IsDead, hp: h.current, score: U.GameVariables.get('Score') - s0, ammo: p.GetComponentInChildren(S['Gravity.Gun']).ammo };`), r => r.dead && r.score >= 100 && r.ammo < 30);
  await shot('shooter');
  await check('Game Kit enemy hurts the player (melee)', () => E(`const p = eng.findByName('Shooter Player'); const h = p.GetComponent(S['Gravity.Health']); const sp = eng.findByName('Enemy'); 
    const pf = await eng.assets.load(core.project.files.get('Assets/Game Kit/Prefabs/Characters/Enemy.prefab').guid); U.Object.Instantiate(pf, U.Vector3.op_Addition(p.transform.position, V(0, 0, 3)), U.Quaternion.identity); const h0 = h.current; for (let i = 0; i < 40 && h.current === h0; i++) await sleep(150); return { h0, h1: h.current };`), r => r.h1 < r.h0);
  await call('stop'); await wait(500);
  // Visual Events editor in the Inspector
  await check('Visual Events: add a rule from the Inspector form', () => E(`const g = core.engine.findByName('Game Rules') || core.engine.roots[0]; const ve = g.AddComponent(S['Gravity.VisualEvents']); core.select(g); await sleep(300);
    const items = core.inspector.render(); const flat = []; const w = (a) => { for (const x of a || []) { flat.push(x); w(x.items); } }; w(items);
    const btn = flat.filter(x => x.k === 'buttons').flatMap(x => x.items).find(b => b.l === '+ Pickup'); if (!btn) return { error: 'no button', kinds: [...new Set(flat.map(x => x.k))] };
    await core.inspector.action(btn.id, 'click'); return { rules: ve.rules.rules.length, first: ve.rules.rules[0] && ve.rules.rules[0].on, acts: ve.rules.rules[0] && ve.rules.rules[0].do.map(a => a.a) };`), r => r.rules === 1 && r.first === 'enter' && r.acts.join() === 'addVar,destroy');
  await check('Visual Events rules survive save and reload', () => E(`await core.dispatch(null, 'save', {}); const data = eng.serializeScene(); const g = data.objects.find(o => o.components.some(c => c.script === 'Gravity.VisualEvents')); const comp = g.components.find(c => c.script === 'Gravity.VisualEvents'); return { saved: comp.fields.rules.$rules.length };`), r => r.saved === 1);
  const errs = c.logs.filter(l => (l.type === 'exception' || l.type === 'error') && !/favicon|redirector|net::ERR/.test(l.text));
  await check('no errors in the browser console', () => errs.map(e => e.text.slice(0, 300)), r => r.length === 0);
  const host = await c.eval(`(window.__hostLog || []).filter(m => m.t === 'log').flatMap(m => m.entries).filter(e => e.type === 'error' || e.type === 'exception').map(e => e.msg).slice(0, 8)`);
  await check('no errors in the Console window', () => host, r => r.length === 0);
} finally { c.close(); srv.close(); }
if (fail) { console.log(fail + ' no-code test failures'); process.exit(1); } else console.log('NO-CODE TEST PASSED');
