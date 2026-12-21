// A small blocky robot with a skeleton of nodes and Quaternius-style clip names, for engine tests
// (bones as GameObjects, weapons in hands, blend trees). node ci/tools/test_robot.mjs out.glb
import fs from 'node:fs';
import { GlbBuilder, quatX, quatZ } from './glb.mjs';

const mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export function makeRobot(color = [0.25, 0.55, 0.85]) {
  const b = new GlbBuilder();
  const dark = [0.15, 0.16, 0.18], light = color;
  const arm = b.node('Armature');
  const hips = b.node('Hips', { t: [0, 0.95, 0] }, arm); b.box(hips, [0.38, 0.22, 0.24], dark, [0, 0, 0], 'Pelvis');
  const spine = b.node('Spine', { t: [0, 0.12, 0] }, hips);
  const chest = b.node('Chest', { t: [0, 0.22, 0] }, spine); b.box(chest, [0.5, 0.5, 0.3], light, [0, 0.08, 0], 'Torso');
  const head = b.node('Head', { t: [0, 0.42, 0] }, chest); b.box(head, [0.3, 0.3, 0.3], light, [0, 0.12, 0], 'HeadMesh'); b.box(head, [0.22, 0.07, 0.04], [0.1, 0.9, 1], [0, 0.15, 0.15], 'Visor', 0.3);
  const limbs = {};
  for (const [side, sx] of [['R', -1], ['L', 1]]) {
    const ua = b.node('UpperArm.' + side, { t: [sx * 0.33, 0.25, 0] }, chest); b.box(ua, [0.13, 0.32, 0.13], dark, [0, -0.15, 0], 'UpperArmMesh.' + side);
    const la = b.node('LowerArm.' + side, { t: [0, -0.32, 0] }, ua); b.box(la, [0.12, 0.3, 0.12], light, [0, -0.15, 0], 'LowerArmMesh.' + side);
    const hand = b.node('Hand.' + side, { t: [0, -0.32, 0] }, la); b.box(hand, [0.11, 0.11, 0.11], dark, [0, -0.04, 0], 'HandMesh.' + side);
    const ul = b.node('UpperLeg.' + side, { t: [sx * 0.11, -0.08, 0] }, hips); b.box(ul, [0.15, 0.42, 0.15], dark, [0, -0.2, 0], 'UpperLegMesh.' + side);
    const ll = b.node('LowerLeg.' + side, { t: [0, -0.42, 0] }, ul); b.box(ll, [0.14, 0.4, 0.14], light, [0, -0.2, 0], 'LowerLegMesh.' + side);
    const foot = b.node('Foot.' + side, { t: [0, -0.42, 0] }, ll); b.box(foot, [0.14, 0.08, 0.24], dark, [0, -0.02, 0.05], 'FootMesh.' + side);
    limbs[side] = { ua, la, hand, ul, ll, foot };
  }
  const T = (n) => Array.from({ length: n + 1 }, (_, i) => i / n);
  const swing = (node, period, amp, phase, axis = quatX, base = [0, 0, 0, 1]) => { const ts = T(12).map(t => t * period); return { node, path: 'rotation', times: ts, values: ts.map(t => mul(base, axis(amp * Math.sin((t / period + phase) * Math.PI * 2)))) }; };
  const hold = (node, q, len = 1) => ({ node, path: 'rotation', times: [0, len], values: [q, q] });
  const R = limbs.R, L = limbs.L;
  const aim = quatX(-80); // arms forward holding a gun
  const run = (dirAxis, legAmp, phase = 0) => [swing(L.ul, 0.6, legAmp, phase, dirAxis), swing(R.ul, 0.6, legAmp, phase + 0.5, dirAxis), swing(L.ll, 0.6, 20, phase + 0.25), swing(R.ll, 0.6, 20, phase + 0.75), hold(R.ua, aim, 0.6), hold(L.ua, mul(aim, quatZ(-25)), 0.6), { node: hips, path: 'translation', times: T(8).map(t => t * 0.6), values: T(8).map(t => [0, 0.95 + 0.04 * Math.abs(Math.sin(t * Math.PI * 2)), 0]) }];
  b.anim('Idle', [swing(chest, 2, 2, 0), hold(R.ua, aim, 2), hold(L.ua, mul(aim, quatZ(-25)), 2), swing(head, 2, 3, 0.25)]);
  b.anim('Run', run(quatX, 40));
  b.anim('Run_Back', run(quatX, 30, 0.5));
  b.anim('Run_Left', run(quatZ, 25));
  b.anim('Run_Right', run(quatZ, 25, 0.5));
  b.anim('Shoot', [{ node: R.ua, path: 'rotation', times: [0, 0.06, 0.25], values: [aim, mul(aim, quatX(-14)), aim] }, hold(L.ua, mul(aim, quatZ(-25)), 0.25)]);
  b.anim('HitReact', [{ node: chest, path: 'rotation', times: [0, 0.1, 0.4], values: [[0, 0, 0, 1], quatX(-18), [0, 0, 0, 1]] }, hold(R.ua, aim, 0.4)]);
  b.anim('Death', [{ node: hips, path: 'rotation', times: [0, 0.35, 0.8], values: [[0, 0, 0, 1], quatX(-40), quatX(-88)] }, { node: hips, path: 'translation', times: [0, 0.8], values: [[0, 0.95, 0], [0, 0.25, -0.4]] }]);
  b.anim('Jump', [hold(L.ul, quatX(40), 0.5), hold(R.ul, quatX(25), 0.5), hold(L.ll, quatX(-60), 0.5), hold(R.ll, quatX(-40), 0.5), hold(R.ua, aim, 0.5)]);
  return b.toGLB();
}
export function makeGun() {
  const b = new GlbBuilder(); const root = b.node('Blaster');
  b.box(root, [0.06, 0.1, 0.36], [0.2, 0.2, 0.22], [0, 0, 0.1], 'Body', 0.4, 0.6); b.box(root, [0.05, 0.14, 0.07], [0.12, 0.12, 0.12], [0, -0.1, 0], 'Grip'); b.box(root, [0.03, 0.03, 0.12], [0.9, 0.5, 0.1], [0, 0.02, 0.32], 'Barrel', 0.3, 0.8);
  return b.toGLB();
}
if (process.argv[1] && process.argv[1].endsWith('test_robot.mjs')) { fs.writeFileSync(process.argv[2] || '/tmp/robot.glb', makeRobot()); console.log('ok'); }
