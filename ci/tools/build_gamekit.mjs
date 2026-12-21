// Builds the Game Kit (web/gamekit: ready-made no-code prefabs that the editor drops into scenes) and the
// "Obby Adventure (No Code)" sample (web/templates/obby), a whole game made only from Game Kit prefabs,
// no-code behaviours and Visual Events.   node ci/tools/build_gamekit.mjs
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const KIT = path.join(root, 'web/gamekit'), OBBY = path.join(root, 'web/templates/obby'), TPS = path.join(root, 'web/templates/tps');
const K = 'Assets/Game Kit';
for (const d of [KIT, OBBY]) fs.rmSync(d, { recursive: true, force: true });

/* ------------------------------------------------------------------ helpers (scene/prefab data like the engine saves it) */
const guid = (ns, p) => crypto.createHash('md5').update(ns + ':' + p).digest('hex');
const kg = (rel) => guid('kit', rel);
const writeTo = (base, rel, data) => { const f = path.join(base, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
const kit = (rel, data, extra = {}) => { writeTo(KIT, rel, data); writeTo(KIT, rel + '.meta', JSON.stringify({ guid: kg(rel), ...extra }, null, 2)); };
const A = (rel) => ({ asset: kg(rel) });
const json = (o) => JSON.stringify(o, null, 1);
function euler([x, y, z]) { const d = Math.PI / 360; const cx = Math.cos(x * d), sx = Math.sin(x * d), cy = Math.cos(y * d), sy = Math.sin(y * d), cz = Math.cos(z * d), sz = Math.sin(z * d); return [cy * sx * cz + sy * cx * sz, sy * cx * cz - cy * sx * sz, cy * cx * sz - sy * sx * cz, cy * cx * cz + sy * sx * sz].map(v => +v.toFixed(6)); }
let idc = 1; const keys = new Map();
const TR = (p = [0, 0, 0], e = [0, 0, 0], s = [1, 1, 1]) => ({ type: 'Transform', p, r: euler(e), s, e });
function go(name, comps, o = {}) { const id = 'g' + (idc++); if (o.key) keys.set(o.key, id); const d = { id, name, active: o.active !== false, tag: o.tag || 'Untagged', layer: o.layer || 0, components: [TR(o.p, o.e, o.s), ...comps], children: o.children || [] }; if (o.static) d.static = true; if (o.bone) d.bone = o.bone; return d; }
const ref = (k, comp) => ({ get go() { return keys.get(k); }, ...(comp ? { comp } : {}) }); // resolved when written, so objects can point at objects made later
const S = (name, fields = {}) => ({ type: 'Script', script: 'Gravity.' + name, enabled: true, fields });
const prim = (kind, mat, shadows = true) => [{ type: 'MeshFilter', sharedMesh: { builtin: kind } }, { type: 'MeshRenderer', sharedMaterials: [A(mat)], castShadows: shadows ? 'On' : 'Off', receiveShadows: true }];
const model = (rel) => [{ type: 'MeshFilter', sharedMesh: A(rel) }, { type: 'MeshRenderer', castShadows: 'On', receiveShadows: true }];
const box = (size = [1, 1, 1], center = [0, 0, 0], trigger = false) => ({ type: 'BoxCollider', isTrigger: trigger, material: null, center, size });
const sphere = (radius = 0.5, center = [0, 0, 0], trigger = false) => ({ type: 'SphereCollider', isTrigger: trigger, material: null, center, radius });
const mesh = () => ({ type: 'MeshCollider', convex: false, isTrigger: false, material: null });
const health = (o = {}) => S('Health', { maxHealth: 100, regenPerSecond: 0, invulnerableTime: 0.1, whenDead: 'Destroy', destroyDelay: 0, deathEffect: null, hurtSound: null, deathSound: null, scoreOnDeath: 0, scoreVariable: 'Score', dropOnDeath: [], dropChance: 0.35, flashOnHit: true, ...o });
const particles = (o) => ({ type: 'ParticleSystem', enabled: true, duration: 0.1, looping: false, startLifetime: 0.6, startSpeed: 5, startSize: 0.3, startColor: [1, 0.8, 0.4, 1], gravityModifier: 0, simulationSpace: 'World', playOnAwake: true, maxParticles: 60, rateOverTime: 0, burstCount: 20, shape: 'Sphere', shapeAngle: 25, shapeRadius: 0.2, colorOverLifetime: true, endColor: [1, 0.3, 0.1, 0], sizeOverLifetime: 0.3, texture: A(`${K}/UI/SoftParticle.png`), blending: 'Additive', ...o });

/* ------------------------------------------------------------------ assets: models, sounds, textures from the shooter sample (new guids) */
const copy = (from, to, extra) => kit(to, fs.readFileSync(path.join(TPS, from)), extra);
copy('Assets/Models/Characters/Player.glb', `${K}/Models/Robot.glb`); copy('Assets/Models/Characters/Enemy.glb', `${K}/Models/Robot Enemy.glb`); copy('Assets/Models/Weapons/Rifle.glb', `${K}/Models/Rifle.glb`);
for (const f of fs.readdirSync(path.join(TPS, 'Assets/Audio')).filter(x => x.endsWith('.wav'))) copy('Assets/Audio/' + f, `${K}/Audio/${f}`);
for (const f of ['Grid.png', 'GridDark.png']) copy('Assets/Textures/' + f, `${K}/Textures/${f}`);
for (const f of fs.readdirSync(path.join(TPS, 'Assets/UI')).filter(x => x.endsWith('.png'))) copy('Assets/UI/' + f, `${K}/UI/${f}`, { import: { textureType: 'Sprite' } });
const snd = (n) => A(`${K}/Audio/${n}.wav`);
// animator controllers (clips are found in each character's own model)
const ctl = (name, d) => kit(`${K}/Animations/${name}.controller`, json(d));
ctl('Player', { parameters: [{ name: 'Speed', type: 'Float', default: 0 }, { name: 'MoveX', type: 'Float', default: 0 }, { name: 'MoveZ', type: 'Float', default: 0 }, { name: 'Grounded', type: 'Bool', default: true }, { name: 'Jump', type: 'Trigger' }, { name: 'Shoot', type: 'Trigger' }, { name: 'Die', type: 'Trigger' }, { name: 'Hit', type: 'Trigger' }],
  defaultState: 'Locomotion', entryPos: [40, 60], anyPos: [40, 200],
  states: [{ name: 'Locomotion', pos: [260, 60], blendTree: { type: 'FreeformDirectional2D', param: 'MoveX', paramY: 'MoveZ', motions: [{ clip: 'Idle', pos: [0, 0] }, { clip: 'Run', pos: [0, 1] }, { clip: 'Run_Back', pos: [0, -1] }, { clip: 'Run_Left', pos: [-1, 0] }, { clip: 'Run_Right', pos: [1, 0] }] } }, { name: 'Jump', pos: [480, 160], clip: 'Jump', loop: false }, { name: 'Death', pos: [480, 260], clip: 'Death', loop: false }],
  transitions: [{ from: 'Locomotion', to: 'Jump', conditions: [{ param: 'Jump', mode: 'If' }], duration: 0.1, hasExitTime: false }, { from: 'Jump', to: 'Locomotion', conditions: [{ param: 'Grounded', mode: 'If' }], duration: 0.15, hasExitTime: true, exitTime: 0.5 }, { from: 'Any', to: 'Death', conditions: [{ param: 'Die', mode: 'If' }], duration: 0.1, hasExitTime: false }] });
ctl('Enemy', { parameters: [{ name: 'Speed', type: 'Float', default: 0 }, { name: 'Attack', type: 'Trigger' }, { name: 'Hit', type: 'Trigger' }, { name: 'Die', type: 'Trigger' }],
  defaultState: 'Locomotion', entryPos: [40, 60], anyPos: [40, 200],
  states: [{ name: 'Locomotion', pos: [260, 60], blendTree: { type: '1D', param: 'Speed', motions: [{ clip: 'Idle', threshold: 0 }, { clip: 'Run', threshold: 1 }] } }, { name: 'Attack', pos: [480, 40], clip: 'Shoot', loop: false }, { name: 'Hit', pos: [480, 140], clip: 'HitReact', loop: false }, { name: 'Death', pos: [480, 240], clip: 'Death', loop: false }],
  transitions: [{ from: 'Locomotion', to: 'Attack', conditions: [{ param: 'Attack', mode: 'If' }], duration: 0.08, hasExitTime: false }, { from: 'Attack', to: 'Locomotion', conditions: [], duration: 0.15, hasExitTime: true, exitTime: 0.85 }, { from: 'Locomotion', to: 'Hit', conditions: [{ param: 'Hit', mode: 'If' }], duration: 0.05, hasExitTime: false }, { from: 'Hit', to: 'Locomotion', conditions: [], duration: 0.15, hasExitTime: true, exitTime: 0.8 }, { from: 'Any', to: 'Death', conditions: [{ param: 'Die', mode: 'If' }], duration: 0.1, hasExitTime: false }] });

/* ------------------------------------------------------------------ materials */
const mat = (name, d) => kit(`${K}/Materials/${name}.mat`, json({ shader: 'Standard', color: [1, 1, 1, 1], mainTex: null, metallic: 0, smoothness: 0.3, normalMap: null, normalScale: 1, emission: false, emissionColor: [0, 0, 0, 1], emissionMap: null, tiling: [1, 1], offset: [0, 0], renderingMode: 'Opaque', alphaCutoff: 0.5, doubleSided: false, ...d, ...(d.mainTex ? { mainTex: kg(d.mainTex) } : {}) }));
const M = (n) => `${K}/Materials/${n}.mat`; const grid = `${K}/Textures/Grid.png`;
mat('Ground', { mainTex: grid, color: [0.46, 0.62, 0.42, 1], tiling: [10, 10], smoothness: 0.1 });
mat('Platform', { mainTex: grid, color: [0.92, 0.93, 0.95, 1], smoothness: 0.2 });
mat('Platform Blue', { mainTex: grid, color: [0.35, 0.62, 0.95, 1], smoothness: 0.25 });
mat('Platform Purple', { mainTex: grid, color: [0.66, 0.45, 0.95, 1], smoothness: 0.25 });
mat('Wall', { mainTex: `${K}/Textures/GridDark.png`, color: [1, 1, 1, 1] });
mat('Crate', { mainTex: grid, color: [0.95, 0.6, 0.25, 1], smoothness: 0.25 });
mat('Coin', { color: [1, 0.78, 0.15, 1], metallic: 0.6, smoothness: 0.75, emission: true, emissionColor: [0.45, 0.3, 0.02, 1] });
mat('Gem', { color: [0.3, 0.9, 1, 1], metallic: 0.2, smoothness: 0.9, emission: true, emissionColor: [0.05, 0.35, 0.45, 1] });
mat('Health', { color: [0.25, 0.85, 0.35, 1], emission: true, emissionColor: [0.05, 0.4, 0.1, 1], smoothness: 0.6 });
mat('Ammo', { color: [0.95, 0.75, 0.2, 1], emission: true, emissionColor: [0.4, 0.28, 0.02, 1], smoothness: 0.6 });
mat('Lava', { color: [1, 0.38, 0.08, 1], emission: true, emissionColor: [1, 0.28, 0.02, 1], smoothness: 0.6 });
mat('Hazard', { color: [0.85, 0.15, 0.15, 1], metallic: 0.3, smoothness: 0.6 });
mat('Metal', { color: [0.6, 0.62, 0.66, 1], metallic: 0.7, smoothness: 0.6 });
mat('Jump Pad', { color: [0.7, 0.3, 1, 1], emission: true, emissionColor: [0.35, 0.1, 0.6, 1] });
mat('Checkpoint', { color: [0.95, 0.95, 0.95, 1], emission: true, emissionColor: [0.2, 0.2, 0.2, 1] });
mat('Finish', { color: [0.2, 0.9, 0.4, 1], emission: true, emissionColor: [0.05, 0.45, 0.15, 1] });
mat('Door', { color: [0.3, 0.42, 0.6, 1], metallic: 0.3, smoothness: 0.5 });
mat('Door Locked', { color: [0.75, 0.25, 0.25, 1], metallic: 0.3, smoothness: 0.5 });
mat('Dark', { color: [0.18, 0.19, 0.22, 1], metallic: 0.4, smoothness: 0.5 });

/* ------------------------------------------------------------------ prefabs */
const CATALOG = [];
function prefab(cat, name, desc, makeRoot) {
  idc = 1; keys.clear(); const rel = `${K}/Prefabs/${cat}/${name}.prefab`; const rootGO = makeRoot(); rootGO.name = name;
  kit(rel, json({ root: rootGO })); CATALOG.push({ id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, cat, desc, prefab: rel, guid: kg(rel) }); return rel;
}
const P = (cat, name) => A(`${K}/Prefabs/${cat}/${name}.prefab`);
const HAND = 'Root/Armature/Hips/Spine/Chest/UpperArm.R/LowerArm.R/Hand.R';
const animator = (c) => ({ type: 'Animator', enabled: true, controller: A(`${K}/Animations/${c}.controller`), applyRootMotion: false, speed: 1 });
const cc = () => ({ type: 'CharacterController', slopeLimit: 45, stepOffset: 0.35, skinWidth: 0.05, minMoveDistance: 0.001, center: [0, 0.9, 0], radius: 0.35, height: 1.8 });
const audio = (spatial = 0) => ({ type: 'AudioSource', enabled: true, clip: null, playOnAwake: false, loop: false, volume: 1, pitch: 1, spatialBlend: spatial, minDistance: 2, maxDistance: 40, mute: false });
const rifle = (k, extra = []) => go('Rifle', [...model(`${K}/Models/Rifle.glb`), ...extra], { key: k, bone: HAND, p: [0, -0.04, -0.1], e: [90, 0, 180], children: [go('Muzzle', [], { key: k + 'Muzzle', p: [0, 0.02, 0.4] })] });

// effects first (other prefabs point to them)
prefab('Effects', 'Explosion', 'A fiery burst with smoke.', () => go('Explosion', [particles({ startSpeed: 7, startLifetime: 0.55, startSize: 0.7, burstCount: 30, startColor: [1, 0.75, 0.3, 1], endColor: [1, 0.2, 0.05, 0], sizeOverLifetime: 1.6 }), S('DestroyAfter', { seconds: 2, effect: null })], { children: [go('Smoke', [particles({ startSpeed: 1.5, startLifetime: 1.4, startSize: 1.2, burstCount: 10, startColor: [0.35, 0.33, 0.32, 0.6], endColor: [0.2, 0.2, 0.2, 0], blending: 'Alpha', sizeOverLifetime: 2.4, gravityModifier: -0.1 })])] }));
prefab('Effects', 'Sparkle', 'Little stars for pickups.', () => go('Sparkle', [particles({ startSpeed: 3, startLifetime: 0.5, startSize: 0.18, burstCount: 16, startColor: [1, 0.95, 0.5, 1], endColor: [1, 0.8, 0.2, 0] }), S('DestroyAfter', { seconds: 1.5, effect: null })]));
prefab('Effects', 'Impact', 'Sparks where a bullet hits.', () => go('Impact', [particles({ startSpeed: 3.5, startLifetime: 0.3, startSize: 0.07, burstCount: 12, gravityModifier: 1.2, shape: 'Cone' })]));
const FX = (n) => P('Effects', n);

// characters
const playerBase = (name, mode, o = {}) => go(name, [cc(), S('PlayerCharacter', { mode, moveSpeed: o.speed || 6, sprintSpeed: 9, turnSpeed: 12, canJump: true, jumpHeight: o.jump || 1.4, doubleJump: !!o.double, gravity: -22, autoCamera: true, touchControls: 'Auto', lookSensitivity: 1, jumpSound: null }),
  health({ whenDead: o.whenDead || 'Respawn', hurtSound: snd('EnemyHurt'), deathSound: snd('GameOver') }), audio()], { tag: 'Player', layer: 8, children: o.children || [] });
prefab('Characters', 'Player', 'A third-person hero: joystick to run, drag to look, Jump button. Respawns at the last checkpoint.', () => playerBase('Player', 'ThirdPerson', { children: [go('Model', [...model(`${K}/Models/Robot.glb`), animator('Player')], { layer: 8 })] }));
prefab('Characters', 'Shooter Player', 'Third-person shooter hero with a rifle: hold FIRE to shoot (aim assist on phones), R to reload.', () => playerBase('Shooter Player', 'ThirdPerson', { whenDead: 'GameOver', children: [go('Model', [...model(`${K}/Models/Robot.glb`), animator('Player')], { layer: 8, children: [rifle('rifle', [S('Gun', { trigger: 'FireButton', damage: 20, fireRate: 8, range: 100, spread: 1, magazineSize: 30, reserveAmmo: 150, reloadTime: 1.3, shootMode: 'Hitscan', projectile: null, projectileSpeed: 40, targetTag: 'Enemy', aimAssist: true, shotSound: snd('Shot'), reloadSound: snd('Reload'), emptySound: snd('Empty'), impactEffect: FX('Impact'), muzzleFlash: null, tracer: true, tracerColor: [1, 0.85, 0.45, 1], recoil: 0.8 })])] })] }));
// fix the Gun's muzzle reference inside the shooter (needs the key after creation) — set below by patching
prefab('Characters', 'First Person Player', 'First-person view with a gun: look by dragging, FIRE to shoot.', () => playerBase('First Person Player', 'FirstPerson', { whenDead: 'GameOver', speed: 5, children: [go('Muzzle', [], { key: 'fpm', p: [0.25, 1.35, 0.5] }), go('Gun', [S('Gun', { trigger: 'FireButton', damage: 25, fireRate: 6, range: 120, spread: 0.6, magazineSize: 20, reserveAmmo: 100, reloadTime: 1.2, shootMode: 'Hitscan', targetTag: 'Enemy', aimAssist: true, shotSound: snd('Shot'), reloadSound: snd('Reload'), emptySound: snd('Empty'), impactEffect: FX('Impact'), tracer: true, tracerColor: [1, 0.85, 0.45, 1], recoil: 1.2 })])] }));
prefab('Characters', 'Side Scroller Player', 'Runs left and right like a platformer (2.5D), with double jump.', () => playerBase('Side Scroller Player', 'SideScroller', { double: true, jump: 1.8, children: [go('Model', [...model(`${K}/Models/Robot.glb`), animator('Player')], { layer: 8 })] }));
prefab('Characters', 'Top Down Shooter', 'Seen from above: move with the joystick, it shoots by itself at enemies in range.', () => playerBase('Top Down Shooter', 'TopDown', { whenDead: 'GameOver', children: [go('Model', [...model(`${K}/Models/Robot.glb`), animator('Player')], { layer: 8, children: [rifle('trifle', [S('Gun', { trigger: 'Auto', damage: 18, fireRate: 5, range: 14, spread: 1, magazineSize: 0, reserveAmmo: 0, shootMode: 'Hitscan', targetTag: 'Enemy', shotSound: snd('Shot'), impactEffect: FX('Impact'), tracer: true, tracerColor: [1, 0.85, 0.45, 1], recoil: 0 })])] })] }));
const enemy = (name, attack) => go(name, [{ type: 'CapsuleCollider', isTrigger: false, material: null, center: [0, 0.9, 0], radius: 0.38, height: 1.8, direction: 1 },
  { type: 'NavMeshAgent', enabled: true, speed: 3.4, angularSpeed: 360, acceleration: 12, stoppingDistance: 1, autoBraking: true, radius: 0.4, height: 1.8, baseOffset: 0, obstacleAvoidanceType: 3, avoidancePriority: 50, autoRepath: true },
  health({ maxHealth: 60, whenDead: 'Destroy', destroyDelay: 3, deathEffect: FX('Explosion'), hurtSound: snd('EnemyHurt'), deathSound: snd('EnemyDeath'), scoreOnDeath: 100, dropOnDeath: [P('Pickups', 'Health Pack'), P('Pickups', 'Ammo Box'), P('Pickups', 'Coin')], dropChance: 0.4 }),
  S('EnemyAI', { targetTag: 'Player', behaviour: 'Chase', detectRange: 22, giveUpRange: 40, moveSpeed: 3.4, patrolPoints: [], wanderRadius: 8, attack, attackRange: attack === 'Melee' ? 1.8 : 14, damage: attack === 'Melee' ? 12 : 7, attacksPerSecond: attack === 'Melee' ? 1 : 0.9, accuracy: 0.45, needsLineOfSight: true, muzzle: null, attackSound: attack === 'Melee' ? snd('EnemyHurt') : snd('EnemyShot'), tracerColor: [1, 0.4, 0.3, 1] }), audio(1)],
  { tag: 'Enemy', layer: 9, children: [go('Model', [...model(`${K}/Models/Robot Enemy.glb`), animator('Enemy')], { layer: 9, children: attack === 'Shoot' ? [rifle('erifle')] : [] })] });
// pickups first (enemies drop them)
const pickup = (name, matN, shape, fields, o = {}) => go(name, [...prim(shape, M(matN)), sphere(0.9, [0, 0, 0], true), S('Collectible', { collectedBy: 'Player', variable: 'Coins', amount: 0, heal: 0, ammo: 0, message: '', sound: snd('Pickup'), effect: FX('Sparkle'), spin: true, bob: true, magnetRange: 0, respawnAfter: 0, ...fields })], { tag: o.tag || 'Untagged', s: o.s || [0.6, 0.6, 0.6], p: [0, 0.9, 0] });
prefab('Pickups', 'Coin', 'Adds 1 to Coins when the player touches it. Flies to the player when close.', () => pickup('Coin', 'Coin', 'Cylinder', { variable: 'Coins', amount: 1, magnetRange: 2.5 }, { tag: 'Coin', s: [0.7, 0.06, 0.7] }));
prefab('Pickups', 'Gem', 'Adds 10 to Score.', () => pickup('Gem', 'Gem', 'Cube', { variable: 'Score', amount: 10 }, { s: [0.45, 0.45, 0.45] }));
prefab('Pickups', 'Health Pack', 'Heals the player by 35.', () => pickup('Health Pack', 'Health', 'Cube', { variable: '', heal: 35, message: '+35 Health' }, { s: [0.5, 0.5, 0.5] }));
prefab('Pickups', 'Ammo Box', 'Gives the player 45 bullets.', () => pickup('Ammo Box', 'Ammo', 'Cube', { variable: '', ammo: 45, message: '+45 Ammo' }, { s: [0.6, 0.4, 0.4] }));
prefab('Pickups', 'Key', 'Adds 1 to Keys: opens a Locked Door.', () => pickup('Key', 'Coin', 'Capsule', { variable: 'Keys', amount: 1, message: 'You found a key!' }, { s: [0.3, 0.45, 0.3] }));
prefab('Characters', 'Enemy', 'A robot that finds its way to the player and hits up close. Worth 100 points.', () => enemy('Enemy', 'Melee'));
prefab('Characters', 'Enemy Shooter', 'A robot with a rifle: chases the player and shoots when it can see them.', () => enemy('Enemy Shooter', 'Shoot'));
prefab('Characters', 'Turret', 'Turns to the player and shoots. Destroy it for 150 points.', () => go('Turret', [...prim('Cylinder', M('Dark')), box([1, 2, 1], [0, 0, 0]), health({ maxHealth: 80, whenDead: 'Destroy', deathEffect: FX('Explosion'), deathSound: snd('EnemyDeath'), hurtSound: snd('EnemyHurt'), scoreOnDeath: 150 }),
  S('EnemyAI', { targetTag: 'Player', behaviour: 'Turret', detectRange: 18, giveUpRange: 24, moveSpeed: 0, patrolPoints: [], attack: 'Shoot', attackRange: 18, damage: 6, attacksPerSecond: 1.2, accuracy: 0.4, needsLineOfSight: true, attackSound: snd('EnemyShot'), tracerColor: [1, 0.3, 0.2, 1] })], { tag: 'Enemy', layer: 9, s: [1, 0.6, 1], p: [0, 0.6, 0], children: [go('Head', [...prim('Cube', M('Hazard'))], { p: [0, 1.4, 0.2], s: [0.7, 0.5, 1.2] })] }));

// level pieces
prefab('Level', 'Ground', 'A big grassy floor, 40 by 40 meters.', () => go('Ground', [...prim('Plane', M('Ground')), mesh()], { s: [4, 1, 4], static: true }));
prefab('Level', 'Platform', 'A 4 x 4 platform to jump on.', () => go('Platform', [...prim('Cube', M('Platform')), box()], { s: [4, 0.5, 4], static: true }));
prefab('Level', 'Moving Platform', 'Moves back and forth; the player rides along.', () => go('Moving Platform', [...prim('Cube', M('Platform Blue')), box(), S('Mover', { moveBy: [0, 0, 6], duration: 3, loop: 'PingPong', waitAtEnds: 0.6, smooth: true, startOffset: 0 })], { s: [3, 0.4, 3] }));
prefab('Level', 'Elevator', 'Goes up and down.', () => go('Elevator', [...prim('Cube', M('Platform Purple')), box(), S('Mover', { moveBy: [0, 5, 0], duration: 3, loop: 'PingPong', waitAtEnds: 1, smooth: true, startOffset: 0 })], { s: [3, 0.4, 3] }));
prefab('Level', 'Wall', 'A wall, 6 m long and 3 m high.', () => go('Wall', [...prim('Cube', M('Wall')), box()], { s: [6, 3, 0.5], p: [0, 1.5, 0], static: true }));
prefab('Level', 'Ramp', 'A slope to walk up.', () => go('Ramp', [...prim('Cube', M('Platform')), box()], { s: [3, 0.4, 6], e: [-20, 0, 0], p: [0, 1, 0], static: true }));
prefab('Level', 'Crate', 'A wooden box that can be pushed and shot.', () => go('Crate', [...prim('Cube', M('Crate')), box(), { type: 'Rigidbody', mass: 2, drag: 0.5, angularDrag: 0.5, useGravity: true, isKinematic: false, interpolation: 'None', collisionDetection: 'Discrete', constraints: 0 }], { s: [1.2, 1.2, 1.2], p: [0, 0.6, 0] }));
prefab('Level', 'Explosive Barrel', 'Blows up when shot, hurting what is near (Visual Events).', () => go('Explosive Barrel', [...prim('Cylinder', M('Hazard')), box([1, 2, 1]), health({ maxHealth: 20, whenDead: 'Destroy', deathEffect: FX('Explosion'), deathSound: snd('EnemyDeath'), flashOnHit: true }),
  S('VisualEvents', { rules: { $rules: [{ on: 'dies', p: {}, if: [], do: [{ a: 'explode', p: { radius: 4.5, damage: 70, effect: null } }], enabled: true, name: 'Boom' }] } })], { s: [0.8, 0.6, 0.8], p: [0, 0.6, 0] }));
prefab('Level', 'Door', 'Slides open when the player comes near.', () => go('Door', [...prim('Cube', M('Door')), box(), S('Door', { openWhen: 'PlayerNear', range: 3.5, keyVariable: 'Keys', keysNeeded: 1, useKey: true, lockedMessage: 'You need a key', message: 'Open', motion: 'Slide', slideBy: [0, 3, 0], swingAngle: 90, speed: 2.5, autoClose: true, sound: snd('Reload') })], { s: [3, 3, 0.4], p: [0, 1.5, 0] }));
prefab('Level', 'Locked Door', 'Opens only when the player has a Key.', () => go('Locked Door', [...prim('Cube', M('Door Locked')), box(), S('Door', { openWhen: 'Key', range: 3.5, keyVariable: 'Keys', keysNeeded: 1, useKey: true, lockedMessage: 'Locked! Find the key.', message: 'Open', motion: 'Slide', slideBy: [0, 3, 0], swingAngle: 90, speed: 2, autoClose: false, sound: snd('Reload') })], { s: [3, 3, 0.4], p: [0, 1.5, 0] }));
prefab('Hazards', 'Spinner', 'A spinning bar that knocks the player off.', () => go('Spinner', [...prim('Cylinder', M('Metal')), box([1, 2, 1])], { s: [0.6, 0.5, 0.6], p: [0, 0.5, 0], static: true, children: [go('Bar', [...prim('Cube', M('Hazard')), box([1, 1, 1], [0, 0, 0], true), S('DamageOnTouch', { damage: 15, targetTag: 'Player', repeatEvery: 1, killInstantly: false, knockback: 9, destroySelf: false, sound: snd('EnemyHurt') })], { p: [0, 0.8, 0], s: [9, 0.5, 0.5] })] }));
const spinnerFix = (rel) => { const f = path.join(KIT, rel); const d = JSON.parse(fs.readFileSync(f, 'utf8')); d.root.components.push({ type: 'Script', script: 'Gravity.SpinAndFloat', enabled: true, fields: { spin: [0, 110, 0], floatHeight: 0, floatSpeed: 2 } }); fs.writeFileSync(f, json(d)); };
spinnerFix(`${K}/Prefabs/Hazards/Spinner.prefab`);
prefab('Hazards', 'Spikes', 'Hurts the player who steps on them.', () => go('Spikes', [...prim('Cube', M('Metal')), box([1, 1, 1], [0, 0.6, 0], true), S('DamageOnTouch', { damage: 25, targetTag: 'Player', repeatEvery: 0.8, killInstantly: false, knockback: 7, destroySelf: false, sound: snd('EnemyHurt') })], { s: [2, 0.25, 2], p: [0, 0.12, 0], children: [0, 1, 2, 3].map(i => go('Spike', [...prim('Cube', M('Hazard'), false)], { p: [-0.25 + (i % 2) * 0.5, 1.2, -0.25 + Math.floor(i / 2) * 0.5], s: [0.12, 2, 0.12], e: [0, 45, 0] })) }));
prefab('Hazards', 'Lava', 'Falling in costs a life: back to the last checkpoint.', () => go('Lava', [...prim('Cube', M('Lava'), false), box([1, 1, 1], [0, 0, 0], true), S('TriggerZone', { triggeredBy: 'Player', action: 'Kill', target: null, scene: '', message: '', launchSpeed: 16, once: false, sound: snd('GameOver'), activeColor: [1, 1, 1, 1] })], { s: [10, 0.5, 10], p: [0, -0.25, 0] }));
prefab('Level', 'Jump Pad', 'Launches the player high into the air.', () => go('Jump Pad', [...prim('Cylinder', M('Jump Pad')), box([1, 4, 1], [0, 1.5, 0], true), S('TriggerZone', { triggeredBy: 'Player', action: 'JumpPad', target: null, scene: '', message: '', launchSpeed: 17, once: false, sound: snd('Wave'), activeColor: [1, 1, 1, 1] }), S('SpinAndFloat', { spin: [0, 60, 0], floatHeight: 0, floatSpeed: 2 })], { s: [1.6, 0.12, 1.6], p: [0, 0.06, 0] }));
prefab('Level', 'Checkpoint', 'The player comes back here after falling or dying. Turns green when reached.', () => go('Checkpoint', [box([3, 4, 3], [0, 2, 0], true), S('TriggerZone', { triggeredBy: 'Player', action: 'Checkpoint', target: null, scene: '', message: 'Checkpoint!', launchSpeed: 16, once: false, sound: snd('Pickup'), activeColor: [0.25, 0.9, 0.4, 1] })], { children: [go('Pole', [...prim('Cylinder', M('Metal'))], { p: [0, 1.25, 0], s: [0.12, 1.25, 0.12] }), go('Flag', [...prim('Cube', M('Checkpoint'))], { p: [0.45, 2.2, 0], s: [0.8, 0.5, 0.05] })] }));
prefab('Level', 'Finish Line', 'Reaching it wins the game.', () => go('Finish Line', [box([4, 4, 1.5], [0, 2, 0], true), S('TriggerZone', { triggeredBy: 'Player', action: 'Win', target: null, scene: '', message: 'YOU WIN!', launchSpeed: 16, once: true, sound: snd('Wave'), activeColor: [1, 1, 1, 1] })], { children: [go('Left Post', [...prim('Cube', M('Finish'))], { p: [-2, 1.75, 0], s: [0.3, 3.5, 0.3] }), go('Right Post', [...prim('Cube', M('Finish'))], { p: [2, 1.75, 0], s: [0.3, 3.5, 0.3] }), go('Banner', [...prim('Cube', M('Finish'))], { p: [0, 3.4, 0], s: [4.3, 0.6, 0.15] })] }));
prefab('Characters', 'Enemy Spawner', 'Sends enemies in waves that get bigger. Put it far from the player.', () => go('Enemy Spawner', [S('Spawner', { prefab: P('Characters', 'Enemy'), spawnPoints: [], interval: 3, maxAlive: 6, totalToSpawn: 0, startDelay: 2, minPlayerDistance: 8, waves: true, firstWave: 3, morePerWave: 2, timeBetweenWaves: 5, waveVariable: 'Wave', waveSound: snd('Wave'), spawnEffect: FX('Sparkle') })], { children: [go('Pad', [...prim('Cylinder', M('Hazard'), false)], { s: [2, 0.05, 2], p: [0, 0.05, 0] })] }));

// game: rules, HUD, screens, logic
prefab('Game', 'Game Rules', 'Wins at the Finish Line; 3 lives; shows the win and game over screens. Change how you win in the Inspector.', () => go('Game Rules', [S('GameManager', { winWhen: 'ReachFinish', winVariable: 'Coins', winValue: 10, collectTag: 'Coin', surviveSeconds: 60, loseWhen: 'PlayerDies', lives: 3, timeLimit: 0, resetVariables: true, music: null, musicVolume: 0.45, winSound: snd('Wave'), loseSound: snd('GameOver'), nextScene: '' })]));
prefab('Game', 'Logic', 'An empty object with Visual Events: add "When ... do ..." rules to it.', () => go('Logic', [S('VisualEvents', { rules: { $rules: [] } })]));
const rt = (pos, size, aMin, aMax, pivot = [0.5, 0.5]) => ({ type: 'RectTransform', anchoredPosition: pos, sizeDelta: size, anchorMin: aMin, anchorMax: aMax, pivot });
const img = (sprite, color = [1, 1, 1, 1], o = {}) => ({ type: 'Image', enabled: true, sprite: sprite ? A(`${K}/UI/${sprite}.png`) : null, color, raycastTarget: o.raycast ?? false, imageType: o.type || 'Simple', fillMethod: 'Horizontal', fillOrigin: 0, fillAmount: 1, preserveAspect: !!o.aspect });
const text = (t, size, color = [1, 1, 1, 1], align = 'MiddleCenter') => ({ type: 'Text', enabled: true, text: t, font: null, fontStyle: 'Bold', fontSize: size, lineSpacing: 1, richText: true, alignment: align, horizontalOverflow: 'Overflow', color, raycastTarget: false });
const ui = (name, comps, o = {}) => go(name, comps, { layer: 5, ...o });
const canvas = (name, order, children) => ui(name, [rt([0, 0], [0, 0], [0, 0], [0, 0], [0, 0]), { type: 'Canvas', enabled: true, renderMode: 'ScreenSpaceOverlay', sortingOrder: order, uiScaleMode: 'ScaleWithScreenSize', scaleFactor: 1, referenceResolution: [1920, 1080], matchWidthOrHeight: 0.6 }], { children });
const pill = (name, pos, anchor, pivot, w, icon, iconColor, txt, extra = []) => ui(name, [rt(pos, [w, 64], anchor, anchor, pivot), img('RoundedPanel', [0, 0, 0, 0.45])], { children: [ui('Icon', [rt([36, 0], [38, 38], [0, 0.5], [0, 0.5]), img(icon, iconColor)]), ui('Value', [rt([-20, 0], [w - 80, 56], [1, 0.5], [1, 0.5], [1, 0.5]), text('', 34, [1, 1, 1, 1], 'MiddleRight'), S('ShowText', { text: txt })]), ...extra] });
const button = (name, label, pos, size, action, color = [0.96, 0.62, 0.16, 1], anchor = [0.5, 0.5]) => ui(name, [rt(pos, size, anchor, anchor), img('RoundedPanel', color, { raycast: true }), { type: 'Button', enabled: true, interactable: true, transition: 'ColorTint', onClick: { persistent: [] } }, S('ButtonAction', { action, scene: '', message: '', variable: 'Score', value: 1, target: null, sound: snd('Pickup') })], { children: [ui('Label', [rt([0, 0], [0, 0], [0, 0], [1, 1]), text(label, Math.round(size[1] * 0.36), [0.1, 0.08, 0.05, 1])])] });
prefab('UI', 'Game HUD', 'Coins, score, health bar, ammo, lives and a pause button. The texts use {Coins}, {Score} ...', () => canvas('Game HUD', 10, [
  ui('Health Bar', [rt([40, -40], [440, 40], [0, 1], [0, 1], [0, 1]), img('RoundedPanel', [0, 0, 0, 0.45])], { children: [ui('Fill', [rt([0, 0], [-12, -12], [0, 0], [1, 1]), img('RoundedPanel', [0.35, 0.85, 0.45, 1], { type: 'Filled' }), S('HealthBar', { targetTag: 'Player', target: null, full: [0.35, 0.85, 0.45, 1], low: [0.9, 0.25, 0.2, 1] })]), ui('Value', [rt([0, 0], [0, 0], [0, 0], [1, 1]), text('', 26), S('ShowText', { text: '{Health}' })])] }),
  pill('Coins', [40, -100], [0, 1], [0, 1], 220, 'IconAmmo', [1, 0.8, 0.2, 1], '{Coins}'),
  pill('Lives', [280, -100], [0, 1], [0, 1], 200, 'IconHealth', [1, 0.4, 0.4, 1], '{Lives}'),
  ui('Score', [rt([0, -46], [600, 70], [0.5, 1], [0.5, 1], [0.5, 1]), text('', 44), S('ShowText', { text: 'SCORE {Score}' })]),
  ui('Ammo', [rt([-180, -46], [320, 70], [1, 1], [1, 1], [1, 1]), text('', 36, [1, 0.9, 0.6, 1], 'MiddleRight'), S('ShowText', { text: '{Ammo} / {Reserve}' })]),
  button('Pause Button', 'II', [-60, -60], [90, 90], 'TogglePause', [0, 0, 0, 0.45], [1, 1]),
]));
prefab('UI', 'Win and Lose Screens', 'The "You win" and "Game over" screens with Play Again / Next Level buttons.', () => canvas('Win and Lose Screens', 50, [
  ui('Win Screen', [rt([0, 0], [0, 0], [0, 0], [1, 1]), img(null, [0.02, 0.05, 0.03, 0.72], { raycast: true }), S('UIScreen', { kind: 'Win' })], { active: false, children: [ui('Title', [rt([0, 160], [1200, 160], [0.5, 0.5], [0.5, 0.5]), text('YOU WIN!', 120, [1, 0.84, 0.3, 1])]), ui('Score', [rt([0, 20], [1200, 90], [0.5, 0.5], [0.5, 0.5]), text('', 46), S('ShowText', { text: 'Coins {Coins}   Score {Score}' })]), button('Play Again', 'PLAY AGAIN', [-220, -140], [400, 110], 'Restart'), button('Next Level', 'NEXT LEVEL', [220, -140], [400, 110], 'NextLevel', [0.35, 0.8, 0.45, 1])] }),
  ui('Lose Screen', [rt([0, 0], [0, 0], [0, 0], [1, 1]), img(null, [0.06, 0.02, 0.02, 0.75], { raycast: true }), S('UIScreen', { kind: 'Lose' })], { active: false, children: [ui('Title', [rt([0, 160], [1200, 160], [0.5, 0.5], [0.5, 0.5]), text('GAME OVER', 120, [1, 0.35, 0.3, 1])]), ui('Score', [rt([0, 20], [1200, 90], [0.5, 0.5], [0.5, 0.5]), text('', 46), S('ShowText', { text: 'Score {Score}   Best {HighScore}' })]), button('Try Again', 'TRY AGAIN', [0, -140], [420, 110], 'Restart')] }),
  ui('Pause Screen', [rt([0, 0], [0, 0], [0, 0], [1, 1]), img(null, [0, 0, 0, 0.6], { raycast: true }), S('UIScreen', { kind: 'Pause' })], { active: false, children: [ui('Title', [rt([0, 120], [1200, 160], [0.5, 0.5], [0.5, 0.5]), text('PAUSED', 110)]), button('Resume', 'RESUME', [0, -60], [400, 110], 'Resume'), button('Restart', 'RESTART', [0, -200], [400, 110], 'Restart', [0.8, 0.8, 0.85, 1])] }),
  ui('Message', [rt([0, 230], [1400, 140], [0.5, 0.5], [0.5, 0.5]), text('', 70, [1, 0.88, 0.35, 1]), S('MessageText', {})]),
]));
prefab('UI', 'Main Menu', 'A title screen with a Play button that loads the next scene.', () => canvas('Main Menu', 20, [ui('Background', [rt([0, 0], [0, 0], [0, 0], [1, 1]), img(null, [0.08, 0.1, 0.16, 1])]), ui('Title', [rt([0, 200], [1400, 200], [0.5, 0.5], [0.5, 0.5]), text('MY GAME', 150, [1, 0.84, 0.3, 1])]), button('Play', 'PLAY', [0, -40], [460, 130], 'NextLevel'), button('Quit', 'QUIT', [0, -200], [460, 110], 'Quit', [0.8, 0.8, 0.85, 1])]));

// shooter: the gun's muzzle (a child of the rifle) is set now that the prefab exists
for (const [n, k] of [['Shooter Player', 'Muzzle'], ['Top Down Shooter', 'Muzzle'], ['First Person Player', 'Muzzle']]) {
  const f = path.join(KIT, `${K}/Prefabs/Characters/${n}.prefab`); const d = JSON.parse(fs.readFileSync(f, 'utf8'));
  const all = []; const walk = (g) => { all.push(g); g.children.forEach(walk); }; walk(d.root);
  const mz = all.find(g => g.name === k); const gun = all.find(g => g.components.some(c => c.script === 'Gravity.Gun'));
  if (mz && gun) gun.components.find(c => c.script === 'Gravity.Gun').fields.muzzle = { go: mz.id, comp: 'Transform' };
  fs.writeFileSync(f, json(d));
}
for (const d of walkDirs(path.join(KIT, K))) writeTo(KIT, d + '.meta', JSON.stringify({ guid: kg(d), folder: true }, null, 2));
writeTo(KIT, `${K}.meta`, JSON.stringify({ guid: kg(K), folder: true }, null, 2));
writeTo(KIT, 'kit.json', JSON.stringify({ version: 1, items: CATALOG }, null, 1));
writeTo(KIT, 'files.json', JSON.stringify(listFiles(KIT).filter(f => f !== 'files.json' && f !== 'kit.json')));
console.log(`game kit: ${CATALOG.length} prefabs, ${listFiles(KIT).length} files`);

function walkDirs(base, rel = '') { const out = []; for (const e of fs.readdirSync(path.join(base, rel), { withFileTypes: true })) if (e.isDirectory()) { const r = rel ? rel + '/' + e.name : e.name; out.push(`${K}/${r}`); out.push(...walkDirs(base, r)); } return out; }
function listFiles(base) { const out = []; const w = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) w(path.join(d, e.name), r); else out.push(r); } }; w(base, ''); return out.sort(); }

/* ------------------------------------------------------------------ the no-code sample: Obby Adventure */
// every object is a Game Kit prefab instance (prefab data copied in, like dropping it in the editor)
let sid = 1;
function inst(cat, name, p = [0, 0, 0], e = [0, 0, 0], s = null, edit) {
  const rel = `${K}/Prefabs/${cat}/${name}.prefab`; const d = JSON.parse(fs.readFileSync(path.join(KIT, rel), 'utf8')).root;
  const map = new Map(); const walk = (g) => { map.set(g.id, 's' + (sid++)); g.children.forEach(walk); }; walk(d);
  const re = (o) => { if (Array.isArray(o)) return o.map(re); if (o && typeof o === 'object') { const r = {}; for (const [k, v] of Object.entries(o)) r[k] = (k === 'id' || k === 'go' || k === 'target') && typeof v === 'string' && map.has(v) ? map.get(v) : re(v); return r; } return o; };
  const g = re(d); g.prefab = kg(rel);
  const t = g.components[0]; t.p = [t.p[0] + p[0], t.p[1] + p[1], t.p[2] + p[2]]; if (e) { t.e = e; t.r = euler(e); } if (s) t.s = s;
  if (edit) edit(g); return g;
}
const script = (g, n) => g.components.find(c => c.script === 'Gravity.' + n);
const objs = [];
objs.push({ id: 's' + (sid++), name: 'Main Camera', active: true, tag: 'MainCamera', layer: 0, components: [TR([0, 4, -26]), { type: 'Camera', enabled: true, clearFlags: 'Skybox', backgroundColor: [0.45, 0.62, 0.82, 1], projection: 'Perspective', fieldOfView: 60, orthographicSize: 5, nearClipPlane: 0.1, farClipPlane: 400, rect: [0, 0, 1, 1], depth: -1 }, { type: 'AudioListener', enabled: true }, S('FollowCamera', { target: null, mode: 'Auto', distance: 5, height: 1.6, shoulder: 0.4, sensitivity: 1, minPitch: -30, maxPitch: 70, smooth: 14, avoidWalls: true, sideDistance: 12, topHeight: 14, topAngle: 62, fov: 62 })], children: [] });
objs.push({ id: 's' + (sid++), name: 'Directional Light', active: true, tag: 'Untagged', layer: 0, components: [TR([0, 10, 0], [48, -35, 0]), { type: 'Light', enabled: true, lightType: 'Directional', intensity: 1.15, color: [1, 0.96, 0.86, 1], range: 10, spotAngle: 30, shadows: 'Soft' }], children: [] });
objs.push(inst('Game', 'Game Rules', [0, 0, 0], null, null, (g) => { const f = script(g, 'GameManager').fields; f.music = null; f.lives = 3; }));
objs.push(inst('UI', 'Game HUD', [0, 0, 0], null, null, (g) => { g.children = g.children.filter(c => c.name !== 'Ammo'); }));
objs.push(inst('UI', 'Win and Lose Screens'));
// the course: start island, lava sea, platforms, movers, spinners, coins, checkpoints, a key and a locked gate, finish
objs.push(inst('Hazards', 'Lava', [0, -1.5, 40], null, [70, 1, 120]));
const level = [];
const plat = (x, y, z, sx = 4, sz = 4, m = 'Platform') => level.push(inst('Level', 'Platform', [x, y, z], null, [sx, 0.5, sz], m === 'Platform' ? null : (g) => { g.components[2].sharedMaterials = [A(M(m))]; }));
plat(0, 0, -20, 12, 12);                                            // start island
objs.push(inst('Characters', 'Player', [0, 0.3, -22]));
plat(0, 0.5, -9, 3, 3, 'Platform Blue'); plat(-3, 1.2, -3, 3, 3, 'Platform Blue'); plat(2, 2, 3, 3, 3, 'Platform Blue');
level.push(inst('Level', 'Moving Platform', [2, 2, 8], null, null, (g) => { script(g, 'Mover').fields.moveBy = [0, 0, 8]; }));
plat(2, 2, 23, 6, 8);                                               // checkpoint 1 island
level.push(inst('Level', 'Checkpoint', [2, 2.25, 20.2]));
level.push(inst('Hazards', 'Spinner', [2, 2.25, 24]));
plat(-6, 3, 30, 3, 3, 'Platform Purple'); plat(-12, 4, 34, 3, 3, 'Platform Purple');
level.push(inst('Level', 'Elevator', [-18, 4, 34], null, null, (g) => { script(g, 'Mover').fields.moveBy = [0, 6, 0]; }));
plat(-18, 10.5, 42, 6, 8);                                          // high island with the key
level.push(inst('Pickups', 'Key', [-18, 10.75, 44]));
level.push(inst('Level', 'Checkpoint', [-18, 10.75, 40]));
level.push(inst('Level', 'Jump Pad', [-18, 10.75, 45.5]));
plat(-10, 4, 56, 10, 8);                                            // landing island with the gate
level.push(inst('Hazards', 'Spikes', [-12, 4.25, 54])); level.push(inst('Hazards', 'Spikes', [-8, 4.25, 57]));
level.push(inst('Level', 'Wall', [-13.5, 4.25, 60], null, null));
level.push(inst('Level', 'Wall', [-6.5, 4.25, 60], null, null, (g) => { g.components[0].s = [3, 3, 0.5]; }));
level.push(inst('Level', 'Locked Door', [-10, 4.25, 60]));
plat(-10, 4, 70, 8, 12);                                            // final run
level.push(inst('Characters', 'Enemy', [-10, 4.25, 72], [0, 180, 0], null, (g) => { const f = script(g, 'EnemyAI').fields; f.behaviour = 'Guard'; f.detectRange = 10; f.attackRange = 1.8; }));
level.push(inst('Level', 'Finish Line', [-10, 4.25, 75]));
// coins along the way
for (const [x, y, z] of [[0, 1.5, -9], [-3, 2.2, -3], [2, 3, 3], [2, 3, 10], [2, 3, 14], [0, 3, 22], [4, 3, 22], [-6, 4, 30], [-12, 5, 34], [-18, 11.5, 40], [-16, 11.5, 42], [-20, 11.5, 42], [-10, 5, 52], [-6, 5, 56], [-14, 5, 57], [-10, 5, 66], [-8, 5, 68], [-12, 5, 68]]) level.push(inst('Pickups', 'Coin', [x, y - 0.9, z]));
level.push(inst('Pickups', 'Gem', [-20, 10.6, 46])); level.push(inst('Pickups', 'Gem', [4, 2.1, 25]));
objs.push({ id: 's' + (sid++), name: 'Level', active: true, tag: 'Untagged', layer: 0, components: [TR()], children: level });
// Visual Events examples: a hint near the gate, a bonus when every coin is collected, a welcome message
objs.push({ id: 's' + (sid++), name: 'Logic', active: true, tag: 'Untagged', layer: 0, components: [TR([-10, 4.25, 58]), S('VisualEvents', { rules: { $rules: [
  { name: 'Welcome', on: 'after', p: { seconds: 1 }, if: [], do: [{ a: 'message', p: { text: 'Reach the green finish line!', seconds: 3 } }], enabled: true },
  { name: 'Gate hint', on: 'near', p: { distance: 5 }, if: [{ c: 'variable', p: { var: 'Keys', op: '==', value: 0 } }], do: [{ a: 'message', p: { text: 'The gate is locked. The key is on the high island!', seconds: 3 } }], enabled: true },
  { name: 'All coins bonus', on: 'variable', p: { var: 'Coins', op: '>=', value: 18 }, if: [], do: [{ a: 'addVar', p: { var: 'Score', value: 500 } }, { a: 'message', p: { text: 'All coins! +500', seconds: 2.5 } }, { a: 'sound', p: { clip: snd('Wave'), volume: 1 } }], enabled: true },
  { name: 'Coins are points', on: 'message', p: { message: 'Collected Coin' }, if: [], do: [{ a: 'addVar', p: { var: 'Score', value: 10 } }], enabled: true },
] } })], children: [] });
const lighting = { skybox: { type: 'Procedural', top: [0.25, 0.48, 0.85], horizon: [0.78, 0.87, 0.95], ground: [0.38, 0.35, 0.32], color: [0.25, 0.48, 0.85], exposure: 1, sunSize: 0.035, texture: null }, ambientMode: 'Skybox', ambientIntensity: 1, ambientColor: [0.5, 0.5, 0.5], ambientSky: [0.25, 0.48, 0.85], ambientGround: [0.38, 0.35, 0.32], fog: { enabled: true, color: [0.76, 0.85, 0.93], mode: 'Exponential', density: 0.008, start: 20, end: 150 } };
// the template = the Game Kit files + the scene + settings
for (const f of listFiles(KIT)) if (f.startsWith('Assets/')) { fs.mkdirSync(path.dirname(path.join(OBBY, f)), { recursive: true }); fs.copyFileSync(path.join(KIT, f), path.join(OBBY, f)); }
writeTo(OBBY, 'Assets/Game Kit/kit.json', fs.readFileSync(path.join(KIT, 'kit.json')));
writeTo(OBBY, 'Assets/Scenes/Obby.unity', JSON.stringify({ version: 1, name: 'Obby', lighting, nextId: sid + 10, objects: objs }, null, 1));
writeTo(OBBY, 'Assets/Scenes/Obby.unity.meta', JSON.stringify({ guid: guid('obby', 'Assets/Scenes/Obby.unity') }, null, 2));
writeTo(OBBY, 'Assets/Scenes.meta', JSON.stringify({ guid: guid('obby', 'Assets/Scenes'), folder: true }, null, 2));
writeTo(OBBY, 'Assets/README.txt', `OBBY ADVENTURE - made without code\n===================================\n\nEverything in this game is a Game Kit prefab with ready-made behaviours (no scripts):\n  Player .............. Player Character + Health (respawns at checkpoints)\n  Platforms ........... Moving Platform / Elevator (Mover), Jump Pad and Checkpoint (Trigger Zone)\n  Coins, Gems, Key .... Collectible (adds to the Coins / Score / Keys variables)\n  Lava, Spikes ........ Trigger Zone (Kill) and Damage On Touch\n  Locked Door ......... Door (opens when Keys >= 1)\n  Game Rules .......... win at the Finish Line, 3 lives, win and game over screens\n  Game HUD ............ texts that show {Coins}, {Score}, {Lives}, {Health}\n  Logic ............... Visual Events: "When ... do ..." rules (select it and look at the Inspector)\n\nMake your own: open the Game Kit (the + Game Kit button), drag things into the Scene, press Play.\nChange anything in the Inspector: speeds, jump height, damage, what a zone does, how you win.\n`);
writeTo(OBBY, 'Assets/README.txt.meta', JSON.stringify({ guid: guid('obby', 'Assets/README.txt') }, null, 2));
writeTo(OBBY, 'ProjectSettings/ProjectSettings.json', JSON.stringify({ productName: 'Obby Adventure', companyName: 'DefaultCompany', packageName: 'com.defaultcompany.obbyadventure', version: '1.0', versionCode: 1, orientation: 'Landscape', icon: null, scenes: ['Assets/Scenes/Obby.unity'],
  tags: ['Untagged', 'Respawn', 'Finish', 'EditorOnly', 'MainCamera', 'Player', 'GameController', 'Enemy', 'Coin'], layers: ['Default', 'TransparentFX', 'Ignore Raycast', '', 'Water', 'UI', '', '', 'Player', 'Enemy'],
  gravity: [0, -9.81, 0], quality: 'High', splashSeconds: 1200, showErrors: false, mobileControls: { enabled: false, joystick: true, look: false, lookSensitivity: 0.12, buttons: [] }, navigation: { agentRadius: 0.4, agentHeight: 1.8, maxSlope: 45, stepHeight: 0.4, cellSize: 0 }, layerCollisionIgnore: [], variables: [{ name: 'Wave', value: 0, save: false }] }, null, 2));
writeTo(OBBY, 'files.json', JSON.stringify(listFiles(OBBY).filter(f => f !== 'files.json')));
console.log(`obby template: ${listFiles(OBBY).length} files`);
