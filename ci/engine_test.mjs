// Headless Chrome tests of engine features that need a real model: model nodes (bones) as GameObjects,
// a weapon parented to a hand bone (saved and loaded with its bone path), Animator blend trees,
// Animator.GetBoneTransform, and NavMesh pathfinding around obstacles.
import { launchChrome } from './cdp.mjs';
import { startDevServer } from './dev_server.mjs';
import { makeRobot, makeGun } from './tools/test_robot.mjs';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
fs.rmSync('/tmp/gravity-eng', { recursive: true, force: true });
const srv = await startDevServer({ webRoot: path.join(root, 'web'), dataRoot: '/tmp/gravity-eng', port: 8096 });
let fail = 0;
const check = async (name, fn, test) => {
  try { const r = await fn(); const good = test ? test(r) : true; console.log((good ? 'ok   ' : 'FAIL ') + name, JSON.stringify(r ?? null).slice(0, 400)); if (!good) fail++; return r; }
  catch (e) { console.log('FAIL ' + name, e.message.slice(0, 600)); fail++; }
};
const c = await launchChrome({ width: 800, height: 450, port: 9346, mobile: false });
try {
  await c.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__hostLog = [];' });
  await c.goto('http://127.0.0.1:8096/core/viewport.html');
  await c.waitFor('!!(window.gravity && window.gravity.core)', 20000);
  const call = (cmd, args = {}) => c.eval(`window.gravity.core.dispatch(null, ${JSON.stringify(cmd)}, ${JSON.stringify(args)}).then(v => JSON.parse(JSON.stringify(v ?? null)))`);
  const E = (js) => c.eval(`(async () => { const core = window.gravity.core, eng = core.engine, U = eng.U; ${js} })()`);
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  await check('new 3D project', () => call('open', { name: 'EngineTest', template: '3d' }), r => r === 'EngineTest');
  for (const [n, buf] of [['Robot.glb', makeRobot()], ['Blaster.glb', makeGun()]]) await fetch(`http://127.0.0.1:8096/files/projects/EngineTest/Assets/Models/${n}`, { method: 'PUT', body: buf });
  await call('imported', { folder: 'Assets/Models', names: ['Robot.glb', 'Blaster.glb'] }); await wait(500);
  await call('instantiateAsset', { path: 'Assets/Models/Robot.glb' }); await wait(800);
  await check('model nodes are GameObjects', () => E(`const r = eng.findByName('Robot'); const hand = r.transform.Find('Root/Armature/Hips/Spine/Chest/UpperArm.R/LowerArm.R/Hand.R') || null;
    const names = []; eng.walk(r, g => names.push(g.name)); return { count: names.length, hand: !!hand, hips: names.includes('Hips'), bone: (() => { const a = r.GetComponent('Animator'); const t = a && a.GetBoneTransform(18); return t ? t.gameObject.name : null; })() };`),
    r => r.count > 20 && r.hand && r.hips && r.bone === 'Hand.R');
  await check('hierarchy marks model parts', () => E(`core.pushHier(); const h = window.__hostLog.filter(m => m.t === 'hier').pop(); const rb = h.nodes.find(n => n.n === 'Robot'); return { m: rb.m, firstChildGenerated: rb.c[0].g };`), r => r.m && r.firstChildGenerated);
  await call('instantiateAsset', { path: 'Assets/Models/Blaster.glb' }); await wait(600);
  await check('weapon parented to the hand bone', () => E(`const r = eng.findByName('Robot'), gun = eng.findByName('Blaster'); const hand = eng.U.Animator ? r.GetComponent('Animator').GetBoneTransform(18) : null;
    core.reparent(gun.$sid, hand.gameObject.$sid, 'in'); gun.transform.localPosition = new U.Vector3(0, -0.08, 0.05); gun.transform.localRotation = U.Quaternion.Euler(90, 0, 0);
    const d = eng.serializeScene(); const robot = d.objects.find(o => o.name === 'Robot'); const g = robot.children.find(x => x.name === 'Blaster');
    return { saved: !!g, bone: g && g.bone, nodesSaved: robot.children.length };`), r => r.saved && /Hand\.R$/.test(r.bone) && r.nodesSaved === 1);
  await check('bone child survives a reload', () => E(`eng.buildSceneNow(eng.serializeScene(), eng.sceneInfo); const gun = eng.findByName('Blaster'); return { parent: gun.transform.parent && gun.transform.parent.gameObject.name, three: gun.obj3d.parent && gun.obj3d.parent.name };`), r => r.parent === 'Hand.R' && /^Hand\.?R$/.test(r.three));
  await check('model parts cannot be deleted', () => E(`const hips = eng.findByName('Hips'); core.setSelection([hips]); core.deleteSelected(); return !!eng.findByName('Hips');`), r => r === true);
  // blend tree controller
  await E(`await core.project.writeText('Assets/Robot.controller', JSON.stringify({ parameters: [{ name: 'Speed', type: 'Float', default: 0 }, { name: 'Shoot', type: 'Trigger' }], defaultState: 'Locomotion',
    states: [{ name: 'Locomotion', blendTree: { type: '1D', param: 'Speed', motions: [{ clip: 'Idle', threshold: 0 }, { clip: 'Run', threshold: 1 }] } }, { name: 'Shoot', clip: 'Shoot', loop: false }],
    transitions: [{ from: 'Any', to: 'Shoot', conditions: [{ param: 'Shoot', mode: 'If' }], duration: 0.05 }, { from: 'Shoot', to: 'Locomotion', hasExitTime: true, exitTime: 0.9, duration: 0.1, conditions: [] }] }));
    await core.refreshAssets(); const f = core.project.files.get('Assets/Robot.controller'); const ctl = await eng.assets.load(f.guid); const a = eng.findByName('Robot').GetComponent('Animator'); a.controller = ctl; core.markDirty(); return true;`);
  await call('play'); await wait(1200);
  await check('blend tree weights follow the parameter', () => E(`const a = eng.findByName('Robot').GetComponent('Animator'); a.SetFloat('Speed', 0.5); await new Promise(r => setTimeout(r, 300)); const m = a.mcur; return { state: a.state, ws: m && m.ws.map(x => +x.toFixed(2)), clips: m && m.children.map(c => c.clip.name) };`),
    r => r.state === 'Locomotion' && r.ws && Math.abs(r.ws[0] - 0.5) < 0.05 && Math.abs(r.ws[1] - 0.5) < 0.05);
  await check('weapon follows the animated hand', () => E(`const gun = eng.findByName('Blaster'); const p1 = gun.transform.position; await new Promise(r => setTimeout(r, 170)); const p2 = gun.transform.position; const a = eng.findByName('Robot').GetComponent('Animator'); a.SetFloat('Speed', 1); await new Promise(r => setTimeout(r, 250)); const p3 = gun.transform.position; return { moved: U.Vector3.Distance(p1, p3) + U.Vector3.Distance(p2, p3), y: +p3.y.toFixed(2) };`), r => r.moved > 0.005 && r.y > 0.5 && r.y < 2);
  await check('trigger plays a one-shot state and returns', () => E(`const a = eng.findByName('Robot').GetComponent('Animator'); a.SetTrigger('Shoot'); await new Promise(r => setTimeout(r, 80)); const s1 = a.state; await new Promise(r => setTimeout(r, 900)); return { s1, s2: a.state };`), r => r.s1 === 'Shoot' && r.s2 === 'Locomotion');
  await call('play'); await wait(600);
  // NavMesh: a wall between the agent and its goal
  await check('NavMesh path goes around a wall', () => E(`const ground = eng.createPrimitive('Plane'); ground.transform.localScale = new U.Vector3(3, 1, 3);
    const wall = eng.createPrimitive('Cube'); wall.name = 'Wall'; wall.transform.position = new U.Vector3(0, 1, 0); wall.transform.localScale = new U.Vector3(10, 2, 1);
    const agentGO = eng.createPrimitive('Capsule'); agentGO.name = 'Agent'; agentGO.transform.position = new U.Vector3(0, 1, -6); agentGO.AddComponent(U.NavMeshAgent);
    core.markDirty(); return true;`));
  await call('play'); await wait(800);
  await check('agent walks to the goal on the NavMesh', () => E(`const ag = eng.findByName('Agent').GetComponent('NavMeshAgent'); ag.speed = 8; ag.acceleration = 30; const ok = ag.SetDestination(new U.Vector3(0, 0, 6));
    const corners = ag.path.corners.length; const g = eng.$nav; let crossed = false; const t0 = performance.now();
    while (performance.now() - t0 < 6000) { await new Promise(r => setTimeout(r, 100)); const p = ag.transform.position; if (Math.abs(p.z) < 0.6 && Math.abs(p.x) < 5.2) crossed = true; if (ag.remainingDistance < 0.3) break; }
    const p = ag.transform.position; const hit = {}; let hv; const r = U.NavMesh.SamplePosition(new U.Vector3(0, 1, 0), { get v() { return hv; }, set v(x) { hv = x; } }, 2);
    return { ok, corners, crossed, end: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)], cells: g.nx + 'x' + g.nz, walk: g.walkable, bakeMs: +g.bakeMs.toFixed(1), sampleInWall: r, samplePos: hv && [+hv.position.x.toFixed(2), +hv.position.z.toFixed(2)] };`),
    r => r.ok && r.corners >= 3 && !r.crossed && Math.abs(r.end[2] - 6) < 0.5 && Math.abs(r.end[1]) < 0.3 && r.sampleInWall && Math.abs(r.samplePos[1]) > 0.5);
  await c.shot(path.join(root, 'logs', 'engine_test.png'));
  await call('play'); await wait(300);
  const errs = c.logs.filter(l => l.type === 'exception' || l.type === 'error');
  await check('browser console errors', () => errs.map(e => e.text.slice(0, 300)), r => r.length === 0);
} finally { c.close(); srv.close(); }
if (fail) { console.log(fail + ' engine test failures'); process.exit(1); } else console.log('ENGINE TEST PASSED');
