// Builds the "Third Person Shooter" sample project in web/templates/tps from its parts:
// the C# scripts (kept in the template), the models, sounds and textures (assets/), and the scene,
// prefabs, materials and Animator Controllers generated here. Writes files.json for the app.
//   node ci/tools/build_tps.mjs [assetProfile.json]
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const T = path.join(root, 'web/templates/tps');
const P = JSON.parse(fs.readFileSync(process.argv[2] || path.join(root, 'ci/tools/tps_profile.json'), 'utf8'));

/* ---------------------------------------------------------------- helpers */
const guid = (p) => crypto.createHash('md5').update('tps:' + p).digest('hex');
const write = (rel, data) => { const f = path.join(T, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
const meta = (rel, extra = {}) => write(rel + '.meta', JSON.stringify({ guid: guid(rel), ...extra }, null, 2));
const asset = (rel) => ({ asset: guid(rel) });
const json = (o) => JSON.stringify(o, null, 1);
let idc = 1; const ids = new Map();
function euler([x, y, z]) {
  const d = Math.PI / 360; const cx = Math.cos(x * d), sx = Math.sin(x * d), cy = Math.cos(y * d), sy = Math.sin(y * d), cz = Math.cos(z * d), sz = Math.sin(z * d);
  return [cy * sx * cz + sy * cx * sz, sy * cx * cz - cy * sx * sz, cy * cx * sz - sy * sx * cz, cy * cx * cz + sy * sx * sz].map(v => +v.toFixed(6));
}
const TR = (p = [0, 0, 0], e = [0, 0, 0], s = [1, 1, 1]) => ({ type: 'Transform', p, r: euler(e), s, e });
function go(name, comps, opts = {}) {
  const id = 'g' + (idc++); if (opts.key) ids.set(opts.key, id);
  const d = { id, name, active: opts.active !== false, tag: opts.tag || 'Untagged', layer: opts.layer || 0, components: [TR(opts.p, opts.e, opts.s), ...comps], children: opts.children || [] };
  if (opts.static) d.static = true; if (opts.bone) d.bone = opts.bone;
  return d;
}
const ref = (key, comp) => ({ get go() { return ids.get(key); }, ...(comp ? { comp } : {}) }); // resolved when the scene is written, so an object can point at itself or at objects made after it
const script = (name, fields = {}) => ({ type: 'Script', script: name, enabled: true, fields });
const model = (rel, extra = {}) => [{ type: 'MeshFilter', sharedMesh: asset(rel) }, { type: 'MeshRenderer', castShadows: extra.shadows === false ? 'Off' : 'On', receiveShadows: true }];
const prim = (kind, matRel, shadows = true) => [{ type: 'MeshFilter', sharedMesh: { builtin: kind } }, { type: 'MeshRenderer', sharedMaterials: [asset(matRel)], castShadows: shadows ? 'On' : 'Off', receiveShadows: true }];
const box = (size = [1, 1, 1], center = [0, 0, 0], trigger = false) => ({ type: 'BoxCollider', isTrigger: trigger, material: null, center, size });
const audio = (opts = {}) => ({ type: 'AudioSource', enabled: true, clip: null, playOnAwake: false, loop: false, volume: opts.volume ?? 1, pitch: 1, spatialBlend: opts.spatial ?? 0, minDistance: 2, maxDistance: 40, mute: false, ...opts.extra });
function mat(rel, d) {
  write(rel, json({ shader: 'Standard', color: [1, 1, 1, 1], mainTex: null, metallic: 0, smoothness: 0.3, normalMap: null, normalScale: 1, emission: false, emissionColor: [0, 0, 0, 1], emissionMap: null, tiling: [1, 1], offset: [0, 0], renderingMode: 'Opaque', alphaCutoff: 0.5, doubleSided: false, ...d }));
  meta(rel);
}
const files = [];

/* ---------------------------------------------------------------- clean the generated parts */
for (const dir of ['Assets/Scenes', 'Assets/Prefabs', 'Assets/Materials', 'Assets/Animations', 'Assets/Models', 'Assets/Audio', 'Assets/Textures', 'Assets/UI']) fs.rmSync(path.join(T, dir), { recursive: true, force: true });
for (const f of ['ProjectSettings', 'files.json', 'README.txt']) fs.rmSync(path.join(T, f), { recursive: true, force: true });

/* ---------------------------------------------------------------- copy assets */
let SRC = path.join(root, P.assetsDir || 'ci/tps_assets');
if (P.placeholders) {
  SRC = fs.mkdtempSync('/tmp/tps-src-');
  execFileSync('python3', [path.join(root, 'ci/tools/tps_placeholders.py'), SRC]);
  const { makeRobot, makeGun } = await import('./test_robot.mjs');
  fs.writeFileSync(path.join(SRC, 'Player.glb'), makeRobot([0.24, 0.52, 0.86]));
  fs.writeFileSync(path.join(SRC, 'Enemy.glb'), makeRobot([0.86, 0.33, 0.24]));
  fs.writeFileSync(path.join(SRC, 'Rifle.glb'), makeGun());
}
for (const [rel, src] of Object.entries(P.copy || {})) { write(rel, fs.readFileSync(path.join(SRC, src))); meta(rel, P.importSettings && P.importSettings[rel] ? { import: P.importSettings[rel] } : {}); }
// UI sprites
const uiTmp = fs.mkdtempSync('/tmp/tps-ui-'); execFileSync('python3', [path.join(root, 'ci/tools/ui_sprites.py'), uiTmp]);
for (const f of fs.readdirSync(uiTmp)) { write('Assets/UI/' + f, fs.readFileSync(path.join(uiTmp, f))); meta('Assets/UI/' + f, { import: { textureType: 'Sprite' } }); }
for (const s of fs.readdirSync(path.join(T, 'Assets/Scripts'), { recursive: true })) { const rel = 'Assets/Scripts/' + s; if (rel.endsWith('.cs')) meta(rel); }

/* ---------------------------------------------------------------- materials */
const M = P.materials || {};
for (const [name, d] of Object.entries(M)) { const m = { ...d }; for (const k of ['mainTex', 'normalMap', 'emissionMap']) if (typeof m[k] === 'string') m[k] = guid(m[k]); mat(`Assets/Materials/${name}.mat`, m); }
mat('Assets/Materials/HealthPickup.mat', { color: [0.2, 0.85, 0.35, 1], emission: true, emissionColor: [0.05, 0.5, 0.12, 1], smoothness: 0.6 });
mat('Assets/Materials/AmmoPickup.mat', { color: [0.95, 0.75, 0.2, 1], emission: true, emissionColor: [0.45, 0.3, 0.02, 1], smoothness: 0.6 });

/* ---------------------------------------------------------------- animator controllers */
const C = P.clips;
const ctlPlayer = {
  parameters: [{ name: 'MoveX', type: 'Float', default: 0 }, { name: 'MoveZ', type: 'Float', default: 0 }, { name: 'Speed', type: 'Float', default: 0 }, { name: 'Aiming', type: 'Bool', default: false }, { name: 'Grounded', type: 'Bool', default: true }, { name: 'Jump', type: 'Trigger' }, { name: 'Shoot', type: 'Trigger' }, { name: 'Die', type: 'Trigger' }],
  defaultState: 'Locomotion', entryPos: [40, 60], anyPos: [40, 200],
  states: [
    { name: 'Locomotion', pos: [260, 60], blendTree: { type: 'FreeformDirectional2D', param: 'MoveX', paramY: 'MoveZ', motions: [{ clip: C.player.idle, pos: [0, 0] }, { clip: C.player.run, pos: [0, 1] }, { clip: C.player.back, pos: [0, -1] }, { clip: C.player.left, pos: [-1, 0] }, { clip: C.player.right, pos: [1, 0] }] } },
    { name: 'Jump', pos: [480, 160], clip: C.player.jump, loop: false },
    { name: 'Death', pos: [480, 260], clip: C.player.death, loop: false },
  ],
  transitions: [
    { from: 'Locomotion', to: 'Jump', conditions: [{ param: 'Jump', mode: 'If' }], duration: 0.1, hasExitTime: false },
    { from: 'Jump', to: 'Locomotion', conditions: [{ param: 'Grounded', mode: 'If' }], duration: 0.15, hasExitTime: true, exitTime: 0.5 },
    { from: 'Any', to: 'Death', conditions: [{ param: 'Die', mode: 'If' }], duration: 0.1, hasExitTime: false },
  ],
};
write('Assets/Animations/Player.controller', json(ctlPlayer)); meta('Assets/Animations/Player.controller');
const ctlEnemy = {
  parameters: [{ name: 'Speed', type: 'Float', default: 0 }, { name: 'Shoot', type: 'Trigger' }, { name: 'Hit', type: 'Trigger' }, { name: 'Die', type: 'Trigger' }],
  defaultState: 'Locomotion', entryPos: [40, 60], anyPos: [40, 200],
  states: [
    { name: 'Locomotion', pos: [260, 60], blendTree: { type: '1D', param: 'Speed', motions: [{ clip: C.enemy.idle, threshold: 0 }, { clip: C.enemy.run, threshold: 1 }] } },
    { name: 'Shoot', pos: [480, 40], clip: C.enemy.shoot, loop: false },
    { name: 'Hit', pos: [480, 140], clip: C.enemy.hit, loop: false },
    { name: 'Death', pos: [480, 240], clip: C.enemy.death, loop: false },
  ],
  transitions: [
    { from: 'Locomotion', to: 'Shoot', conditions: [{ param: 'Shoot', mode: 'If' }], duration: 0.08, hasExitTime: false },
    { from: 'Shoot', to: 'Locomotion', conditions: [], duration: 0.15, hasExitTime: true, exitTime: 0.85 },
    { from: 'Locomotion', to: 'Hit', conditions: [{ param: 'Hit', mode: 'If' }], duration: 0.05, hasExitTime: false },
    { from: 'Shoot', to: 'Hit', conditions: [{ param: 'Hit', mode: 'If' }], duration: 0.05, hasExitTime: false },
    { from: 'Hit', to: 'Locomotion', conditions: [], duration: 0.15, hasExitTime: true, exitTime: 0.8 },
    { from: 'Any', to: 'Death', conditions: [{ param: 'Die', mode: 'If' }], duration: 0.1, hasExitTime: false },
  ],
};
write('Assets/Animations/Enemy.controller', json(ctlEnemy)); meta('Assets/Animations/Enemy.controller');

/* ---------------------------------------------------------------- prefabs */
const S = P.sounds || {};
const snd = (k) => S[k] ? asset(S[k]) : null;
function prefab(name, rootGO) { const rel = `Assets/Prefabs/${name}.prefab`; write(rel, json({ root: rootGO })); meta(rel); return rel; }
const particles = (o) => ({ type: 'ParticleSystem', enabled: true, duration: 0.05, looping: false, startLifetime: 0.25, startSpeed: 4, startSize: 0.12, startColor: [1, 0.8, 0.4, 1], gravityModifier: 0, simulationSpace: 'World', playOnAwake: true, maxParticles: 30, rateOverTime: 0, burstCount: 12, shape: 'Cone', shapeAngle: 25, shapeRadius: 0.02, colorOverLifetime: true, endColor: [1, 0.3, 0.1, 0], sizeOverLifetime: 0.2, texture: asset('Assets/UI/SoftParticle.png'), blending: 'Additive', ...o });
// bullet impact: sparks + dust
idc = 1000;
const impactRel = prefab('Impact', go('Impact', [particles({ startSpeed: 3.5, startLifetime: 0.35, startSize: 0.07, burstCount: 14, gravityModifier: 1.2, shapeAngle: 35 })], {
  children: [go('Dust', [particles({ startSpeed: 0.6, startLifetime: 0.6, startSize: 0.35, burstCount: 4, startColor: [0.75, 0.72, 0.68, 0.55], endColor: [0.6, 0.58, 0.55, 0], blending: 'Alpha', gravityModifier: -0.05, sizeOverLifetime: 2.2 })])],
}));
const tracer = (name, c0, c1, w) => prefab(name, go(name, [{ type: 'LineRenderer', enabled: true, positions: [[0, 0, 0], [0, 0, 1]], startWidth: w * 0.4, endWidth: w, startColor: c0, endColor: c1, useWorldSpace: true, loop: false }]));
const tracerRel = tracer('Tracer', [1, 0.95, 0.7, 0.9], [1, 0.75, 0.35, 0.9], 0.045);
const enemyTracerRel = tracer('EnemyTracer', [1, 0.6, 0.45, 0.9], [1, 0.3, 0.2, 0.9], 0.05);
const pickup = (name, kind, matRel, prim2) => prefab(name, go(name, [...prim(prim2, matRel), box([1, 1, 1], [0, 0, 0], true), script('Pickup', { kind, healthAmount: 35, ammoAmount: 45, pickupSound: snd('pickup'), lifetime: 25 })], { s: [0.45, 0.45, 0.45] }));
const hpRel = pickup('HealthPickup', 0, 'Assets/Materials/HealthPickup.mat', 'Cube');
const ammoRel = pickup('AmmoPickup', 1, 'Assets/Materials/AmmoPickup.mat', 'Cube');
// muzzle (flash particles + light) shared by player and enemies
const muzzle = (key, colorFlash = [1, 0.85, 0.5, 1]) => go('Muzzle', [particles({ playOnAwake: false, startSpeed: 1.2, startLifetime: 0.06, startSize: 0.32, burstCount: 3, shapeAngle: 8, startColor: colorFlash, endColor: [1, 0.5, 0.1, 0], sizeOverLifetime: 0.6 }),
  { type: 'Light', enabled: false, lightType: 'Point', intensity: 2.2, color: [1, 0.78, 0.45, 1], range: 6, spotAngle: 30, shadows: 'None' }], { key, p: P.gun.muzzle });
// the enemy
idc = 2000;
const E = P.enemy;
const enemyGun = go('Gun', [...model(P.gun.model)], { key: 'enemyGun', bone: E.hand, p: P.gun.inHand.p, e: P.gun.inHand.e, s: P.gun.inHand.s, children: [muzzle('enemyMuzzle')] });
const enemyModel = go('Model', [...model(E.model), { type: 'Animator', enabled: true, controller: asset('Assets/Animations/Enemy.controller'), applyRootMotion: false, speed: 1 }], { key: 'enemyModel', p: [0, 0, 0], e: [0, 0, 0], s: [E.scale, E.scale, E.scale], children: [enemyGun], layer: 9 });
const enemyRoot = go('Enemy', [
  { type: 'CapsuleCollider', isTrigger: false, material: null, center: [0, 0.9, 0], radius: 0.38, height: 1.8, direction: 1 },
  { type: 'NavMeshAgent', enabled: true, speed: 3.4, angularSpeed: 360, acceleration: 12, stoppingDistance: 0.5, autoBraking: true, radius: 0.4, height: 1.8, baseOffset: 0, obstacleAvoidanceType: 3, avoidancePriority: 50, autoRepath: true },
  script('Health', { maxHealth: 60, invulnerableTime: 0, onDied: { persistent: [] } }),
  script('EnemyAI', { attackRange: 15, eyeHeight: 1.5, sightBlockers: 1, damage: 7, fireInterval: 1.1, accuracy: 0.42, muzzle: ref('enemyMuzzle', 'Transform'), tracerPrefab: asset(enemyTracerRel), shotSound: snd('enemyShot'),
    animator: ref('enemyModel', 'Animator'), hurtSound: snd('enemyHurt'), deathSound: snd('enemyDeath'), scoreValue: 100, dropChance: 0.35, dropPrefabs: [asset(hpRel), asset(ammoRel)], state: 0 }),
  audio({ spatial: 1, volume: 1 }),
], { tag: 'Enemy', layer: 9, children: [enemyModel] });
const enemyRel = prefab('Enemy', enemyRoot);

/* ---------------------------------------------------------------- scene */
idc = 1; ids.clear();
const env = [];
for (const o of P.environment) {
  if (o.prim) env.push(go(o.name, [...prim(o.prim, o.mat), box([1, 1, 1])], { p: o.p, e: o.e || [0, 0, 0], s: o.s, static: true }));
  else env.push(go(o.name, [...model(o.model), ...(o.collider ? [box(o.collider.size, o.collider.center)] : [{ type: 'MeshCollider', convex: false, isTrigger: false, material: null }])], { p: o.p, e: o.e || [0, 0, 0], s: o.s || [1, 1, 1], static: true }));
}
const ground = go('Ground', [...prim('Plane', 'Assets/Materials/Ground.mat'), { type: 'MeshCollider', convex: false, isTrigger: false, material: null }], { p: [0, 0, 0], s: [P.arena / 10, 1, P.arena / 10], static: true });
const spawnPoints = P.spawnPoints.map((p, i) => go('Spawn Point ' + (i + 1), [], { key: 'spawn' + i, p, e: [0, Math.round(Math.atan2(-p[0], -p[2]) * 180 / Math.PI), 0] }));
const Pl = P.player;
const playerGun = go('Rifle', [...model(P.gun.model), script('Weapon', {
  damage: 20, fireRate: 9, range: 120, spread: 1.6, aimSpread: 0.35, hitLayers: -5 & ~(1 << 8), magazineSize: 30, reserveAmmo: 150, reloadTime: 1.4,
  muzzle: ref('playerMuzzle', 'Transform'), muzzleFlash: ref('playerMuzzle', 'ParticleSystem'), muzzleLight: ref('playerMuzzle', 'Light'), impactPrefab: asset(impactRel), tracerPrefab: asset(tracerRel), recoilUp: 1.0, recoilSideways: 0.4,
  shotSound: snd('shot'), reloadSound: snd('reload'), emptySound: snd('empty') }), audio()], { key: 'rifle', bone: Pl.hand, p: P.gun.inHand.p, e: P.gun.inHand.e, s: P.gun.inHand.s, layer: 8, children: [muzzle('playerMuzzle')] });
const playerModel = go('Model', [...model(Pl.model), { type: 'Animator', enabled: true, controller: asset('Assets/Animations/Player.controller'), applyRootMotion: false, speed: 1 }], { key: 'playerModel', s: [Pl.scale, Pl.scale, Pl.scale], layer: 8, children: [playerGun] });
const camTarget = go('CameraTarget', [], { key: 'camTarget', p: [0, 1.45, 0], layer: 8 });
const player = go('Player', [
  { type: 'CharacterController', slopeLimit: 45, stepOffset: 0.35, skinWidth: 0.05, minMoveDistance: 0.001, center: [0, 0.9, 0], radius: 0.35, height: 1.8 },
  script('PlayerInputs', { move: [0, 0], look: [0, 0], jump: false, fire: false, aim: false, reload: false, keyboardAndMouse: true, mouseSensitivity: 2 }),
  script('Health', { maxHealth: 100, invulnerableTime: 0.05, onDied: { persistent: [] } }),
  audio(),
], { key: 'player', tag: 'Player', layer: 8, p: Pl.start, e: [0, 0, 0], children: [playerModel, camTarget] });
const camera = go('Main Camera', [
  { type: 'Camera', enabled: true, clearFlags: 'Skybox', backgroundColor: [0.45, 0.62, 0.82, 1], projection: 'Perspective', fieldOfView: 60, orthographicSize: 5, nearClipPlane: 0.1, farClipPlane: 300, rect: [0, 0, 1, 1], depth: -1 },
  { type: 'AudioListener', enabled: true },
], { key: 'camera', tag: 'MainCamera', p: [Pl.start[0], 2.6, Pl.start[2] - 4] });
const sun = go('Directional Light', [{ type: 'Light', enabled: true, lightType: 'Directional', intensity: P.light.intensity, color: P.light.color, range: 10, spotAngle: 30, shadows: 'Soft' }], { p: [0, 10, 0], e: P.light.rotation });
// UI ------------------------------------------------------------
const rt = (pos, size, aMin, aMax, pivot = [0.5, 0.5]) => ({ type: 'RectTransform', anchoredPosition: pos, sizeDelta: size, anchorMin: aMin, anchorMax: aMax, pivot });
const img = (sprite, color = [1, 1, 1, 1], o = {}) => ({ type: 'Image', enabled: true, sprite: sprite ? asset(sprite) : null, color, raycastTarget: o.raycast ?? false, imageType: o.type || 'Simple', fillMethod: o.fillMethod || 'Horizontal', fillOrigin: 0, fillAmount: o.fill ?? 1, preserveAspect: !!o.aspect });
const text = (t, size, color = [1, 1, 1, 1], align = 'MiddleCenter', style = 'Bold') => ({ type: 'Text', enabled: true, text: t, font: null, fontStyle: style, fontSize: size, lineSpacing: 1, richText: true, alignment: align, horizontalOverflow: 'Overflow', color, raycastTarget: false });
const ui = (name, comps, o = {}) => go(name, comps, { layer: 5, ...o });
const button = (key, name, pos, size, iconRel, action, extra = {}) => ui(name, [rt(pos, [size, size], [1, 0], [1, 0]), img('Assets/UI/Button.png', [0.08, 0.09, 0.11, 0.42], { raycast: true }), script('UIVirtualButton', { action, playerInputs: ref('player', 'PlayerInputs'), dragToLook: action === 0, lookSensitivity: 0.13, normalColor: [0.08, 0.09, 0.11, 0.42], pressedColor: [0.96, 0.6, 0.16, 0.75], ...extra })], { key,
  children: [ui('Icon', [rt([0, 0], [size * 0.5, size * 0.5], [0.5, 0.5], [0.5, 0.5]), img(iconRel, [1, 1, 1, 0.95])])] });
const canvas = ui('Canvas', [rt([0, 0], [0, 0], [0, 0], [0, 0], [0, 0]), { type: 'Canvas', enabled: true, renderMode: 'ScreenSpaceOverlay', sortingOrder: 0, uiScaleMode: 'ScaleWithScreenSize', scaleFactor: 1, referenceResolution: [1920, 1080], matchWidthOrHeight: 0.7 }], {
  key: 'canvas', children: [
    ui('Damage Flash', [rt([0, 0], [0, 0], [0, 0], [1, 1]), img('Assets/UI/Vignette.png', [0.8, 0, 0, 0])], { key: 'flash' }),
    ui('Look Area', [rt([0, 0], [0, 0], [0.42, 0], [1, 1]), img(null, [1, 1, 1, 0], { raycast: true }), script('UIVirtualTouchZone', { playerInputs: ref('player', 'PlayerInputs'), sensitivity: 0.15, invertY: false })]),
    ui('Crosshair', [rt([0, 0], [56, 56], [0.5, 0.5], [0.5, 0.5]), img('Assets/UI/Crosshair.png')], { key: 'crosshair', children: [ui('Hit Marker', [rt([0, 0], [56, 56], [0.5, 0.5], [0.5, 0.5]), img('Assets/UI/HitMarker.png', [1, 0.35, 0.3, 1])], { key: 'hitmarker' })] }),
    ui('Joystick', [rt([250, 250], [300, 300], [0, 0], [0, 0]), img('Assets/UI/JoystickBase.png', [1, 1, 1, 0.75], { raycast: true }), script('UIVirtualJoystick', { containerRect: ref('joystick', 'RectTransform'), handleRect: ref('handle', 'RectTransform'), joystickRange: 90, magnitudeMultiplier: 1, playerInputs: ref('player', 'PlayerInputs') })], {
      key: 'joystick', children: [ui('Handle', [rt([0, 0], [130, 130], [0.5, 0.5], [0.5, 0.5]), img('Assets/UI/JoystickHandle.png', [1, 1, 1, 0.8])], { key: 'handle' })] }),
    button('btnFire', 'Fire Button', [-250, 270], 220, 'Assets/UI/IconFire.png', 0),
    button('btnAim', 'Aim Button', [-520, 160], 140, 'Assets/UI/IconAim.png', 1),
    button('btnJump', 'Jump Button', [-150, 540], 130, 'Assets/UI/IconJump.png', 2),
    button('btnReload', 'Reload Button', [-470, 420], 120, 'Assets/UI/IconReload.png', 3),
    ui('Health Bar', [rt([48, -44], [460, 44], [0, 1], [0, 1], [0, 1]), img('Assets/UI/RoundedPanel.png', [0, 0, 0, 0.45])], { children: [
      ui('Icon', [rt([24, 0], [30, 30], [0, 0.5], [0, 0.5]), img('Assets/UI/IconHealth.png', [1, 0.4, 0.4, 1])]),
      ui('Fill', [rt([24, 0], [-62, -14], [0, 0], [1, 1]), img('Assets/UI/RoundedPanel.png', [0.35, 0.85, 0.45, 1], { type: 'Filled', fillMethod: 'Horizontal', fill: 1 })], { key: 'hpFill' }),
      ui('Value', [rt([-14, 0], [80, 40], [1, 0.5], [1, 0.5], [1, 0.5]), text('100', 26, [1, 1, 1, 1], 'MiddleRight')], { key: 'hpText' }),
    ] }),
    ui('Ammo', [rt([-48, -44], [300, 60], [1, 1], [1, 1], [1, 1]), img('Assets/UI/RoundedPanel.png', [0, 0, 0, 0.45])], { children: [
      ui('Icon', [rt([30, 0], [40, 40], [0, 0.5], [0, 0.5]), img('Assets/UI/IconAmmo.png', [1, 0.85, 0.4, 1])]),
      ui('Value', [rt([-20, 0], [220, 50], [1, 0.5], [1, 0.5], [1, 0.5]), text('30 / 150', 32, [1, 1, 1, 1], 'MiddleRight')], { key: 'ammoText' }),
    ] }),
    ui('Score', [rt([0, -44], [420, 60], [0.5, 1], [0.5, 1], [0.5, 1]), text('SCORE 0', 36, [1, 1, 1, 1])], { key: 'scoreText' }),
    ui('Message', [rt([0, 170], [900, 110], [0.5, 0.5], [0.5, 0.5]), text('', 72, [1, 0.86, 0.35, 1])], { key: 'message' }),
    ui('Reloading', [rt([0, -70], [400, 40], [0.5, 0.5], [0.5, 0.5]), text('RELOADING', 26, [1, 0.9, 0.5, 1])], { key: 'reloadText' }),
    ui('Game Over', [rt([0, 0], [0, 0], [0, 0], [1, 1]), img(null, [0.02, 0.02, 0.04, 0.72], { raycast: true })], { key: 'gameOver', active: false, children: [
      ui('Title', [rt([0, 150], [1000, 140], [0.5, 0.5], [0.5, 0.5]), text('GAME OVER', 110, [1, 0.35, 0.3, 1])]),
      ui('Final Score', [rt([0, 10], [900, 130], [0.5, 0.5], [0.5, 0.5]), text('Score 0', 44, [1, 1, 1, 1])], { key: 'finalScore' }),
      ui('Restart Button', [rt([0, -150], [420, 120], [0.5, 0.5], [0.5, 0.5]), img('Assets/UI/RoundedPanel.png', [0.95, 0.62, 0.15, 1], { raycast: true }),
        { type: 'Button', enabled: true, interactable: true, transition: 'ColorTint', onClick: { persistent: [{ target: '__GM__', component: 'GameManager', method: 'Restart', mode: 'void' }] } }], {
        children: [ui('Label', [rt([0, 0], [0, 0], [0, 0], [1, 1]), text('PLAY AGAIN', 44, [0.1, 0.08, 0.05, 1])])] }),
    ] }),
  ] });
const eventSystem = go('EventSystem', [{ type: 'EventSystem', enabled: true }, { type: 'StandaloneInputModule', enabled: true }]);
// scripts that need references to objects made above
const gm = go('Game Manager', [script('GameManager', { playerHealth: ref('player', 'Health'), hud: ref('canvas', 'HUD'), waveSound: snd('wave'), gameOverSound: snd('gameOver') }),
  script('WaveSpawner', { enemyPrefab: asset(enemyRel), spawnPoints: P.spawnPoints.map((_, i) => ref('spawn' + i, 'Transform')), firstWaveSize: 3, extraPerWave: 2, maxAlive: 6, timeBetweenSpawns: 1.2, timeBetweenWaves: 4, minDistanceToPlayer: 12 }),
  audio()], { key: 'gm' });
// fix the Restart button target and add the late references
const gmId = ids.get('gm'); const fixTarget = (o) => { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) { o.forEach(fixTarget); return; } if (o.target === '__GM__') o.target = gmId; for (const k of Object.keys(o)) fixTarget(o[k]); }; fixTarget(canvas);
canvas.components.push(script('HUD', { playerHealth: ref('player', 'Health'), weapon: ref('rifle', 'Weapon'), healthFill: ref('hpFill', 'Image'), healthText: ref('hpText', 'Text'), damageFlash: ref('flash', 'Image'),
  ammoText: ref('ammoText', 'Text'), reloadText: ref('reloadText', 'Text'), crosshair: ref('crosshair', 'Image'), hitMarker: ref('hitmarker', 'Image'), scoreText: ref('scoreText', 'Text'), messageText: ref('message', 'Text'), gameOverPanel: ref('gameOver'), finalScoreText: ref('finalScore', 'Text') }));
player.components.push(
  script('ThirdPersonController', { runSpeed: 5.2, aimSpeed: 2.6, rotationSmoothTime: 0.1, speedChangeRate: 10, jumpHeight: 1.1, gravity: -18, jumpTimeout: 0.35, groundedOffset: -0.1, groundedRadius: 0.3, groundLayers: 1, animator: ref('playerModel', 'Animator'), cameraTransform: ref('camera', 'Transform') }),
  script('PlayerShooter', { weapon: ref('rifle', 'Weapon'), playerCamera: ref('camera', 'ThirdPersonCamera'), controller: ref('player', 'ThirdPersonController'), animator: ref('playerModel', 'Animator'), aimLayers: -5 & ~(1 << 8) }));
camera.components.push(script('ThirdPersonCamera', { target: ref('camTarget', 'Transform'), input: ref('player', 'PlayerInputs'), player: ref('player', 'ThirdPersonController'), distance: 4, aimDistance: 2.2, shoulderOffset: [0.8, 0.2], minPitch: -40, maxPitch: 70, startPitch: 12, normalFieldOfView: 60, aimFieldOfView: 42, collisionRadius: 0.25, collisionLayers: 1 }));
const lighting = { skybox: { type: P.sky.type || 'Procedural', top: P.sky.top, horizon: P.sky.horizon, ground: P.sky.ground, color: P.sky.top, exposure: P.sky.exposure ?? 1, sunSize: 0.035, texture: P.sky.texture ? guid(P.sky.texture) : null },
  ambientMode: 'Skybox', ambientIntensity: P.ambient ?? 1, ambientColor: [0.5, 0.5, 0.5], ambientSky: P.sky.top, ambientGround: P.sky.ground, fog: { enabled: true, color: P.fog.color, mode: 'Exponential', density: P.fog.density, start: 20, end: 120 } };
const objects = [camera, sun, go('Environment', [], { static: true, children: [ground, ...env] }), player, go('Spawn Points', [], { children: spawnPoints }), gm, canvas, eventSystem];
write('Assets/Scenes/Arena.unity', JSON.stringify({ version: 1, name: 'Arena', lighting, nextId: idc + 100, objects }, null, 1)); meta('Assets/Scenes/Arena.unity');

/* ---------------------------------------------------------------- project settings, readme, file list */
const settings = {
  productName: 'Third Person Shooter', companyName: 'DefaultCompany', packageName: 'com.defaultcompany.thirdpersonshooter', version: '1.0', versionCode: 1,
  orientation: 'Landscape', icon: null, scenes: ['Assets/Scenes/Arena.unity'],
  tags: ['Untagged', 'Respawn', 'Finish', 'EditorOnly', 'MainCamera', 'Player', 'GameController', 'Enemy'],
  layers: ['Default', 'TransparentFX', 'Ignore Raycast', '', 'Water', 'UI', '', '', 'Player', 'Enemy'],
  gravity: [0, -9.81, 0], quality: 'High', splashSeconds: 1200, showErrors: false,
  mobileControls: { enabled: false, joystick: true, look: false, lookSensitivity: 0.12, buttons: [] },
  navigation: { agentRadius: 0.4, agentHeight: 1.8, maxSlope: 45, stepHeight: 0.4, cellSize: 0 },
  layerCollisionIgnore: [],
};
write('ProjectSettings/ProjectSettings.json', JSON.stringify(settings, null, 2));
const credits = (P.credits || ['  Models, textures and sounds: made for this template (CC0, free to use in any game).']).join('\n');
write('Assets/README.txt', fs.readFileSync(path.join(root, 'ci/tools/tps_readme.txt'), 'utf8').replace('{{CREDITS}}', credits)); meta('Assets/README.txt');
const folderMetas = (dir, rel) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) if (e.isDirectory()) { const r = rel + '/' + e.name; write(r + '.meta', JSON.stringify({ guid: guid(r), folder: true }, null, 2)); folderMetas(path.join(dir, e.name), r); } };
folderMetas(path.join(T, 'Assets'), 'Assets');
const list = []; const walk = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) walk(path.join(d, e.name), r); else if (r !== 'files.json') list.push(r); } };
walk(T, ''); list.sort();
write('files.json', JSON.stringify(list, null, 0));
let bytes = 0; for (const f of list) bytes += fs.statSync(path.join(T, f)).size;
console.log(`template: ${list.length} files, ${(bytes / 1e6).toFixed(2)} MB`);
