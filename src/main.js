import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Pose, screenFov } from './pose.js';
import { FX, glowMat, canvas, R } from './fx.js';
import { Hand } from './hand.js';
import { audio } from './audio.js';

const $ = id => document.getElementById(id), body = document.body, video = $('cam');
const store = { get(k, d) { try { return localStorage.getItem('arp.' + k) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('arp.' + k, v); } catch { /* private window */ } } };
const qs = new URLSearchParams(location.search);
const LOW = qs.has('low') || (navigator.deviceMemory || 4) <= 4 && /Android|iPhone/.test(navigator.userAgent);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), UP = new T.Vector3(0, 1, 0), FLOOR = -1.4;
const SIZES = { Small: 2.3, Medium: 3.0, Large: 4.2 };
const buzz = p => { try { navigator.vibrate && navigator.vibrate(p); } catch { /* not allowed yet */ } };

// ---------- renderer ----------
const renderer = new T.WebGLRenderer({ canvas: $('gl'), alpha: true, antialias: !LOW, powerPreference: 'high-performance' });
renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08; renderer.setClearColor(0, 0);
const scene = new T.Scene(), camera = new T.PerspectiveCamera(66, 1, 0.03, 30); scene.add(camera);
const pmrem = new T.PMREMGenerator(renderer); let envRT = pmrem.fromScene(new RoomEnvironment(), 0.04); scene.environment = envRT.texture;
const sun = new T.DirectionalLight(0xfff1de, 1.5); sun.position.set(0.6, 2, 0.8); scene.add(sun);
const fx = new FX(scene, LOW), pose = new Pose(video), hand = new Hand(video, camera);
let SW = 1, SH = 1, pr = Math.min(devicePixelRatio || 1, LOW ? 1.25 : 2), zoom = 1, room = SIZES[store.get('room', 'Medium')] || 3;

function resize() { SW = innerWidth; SH = innerHeight; renderer.setPixelRatio(pr); renderer.setSize(SW, SH, false); camera.aspect = SW / SH; }
addEventListener('resize', resize); resize();

// ---------- models ----------
const proto = {}, loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
const DIR = qs.get('m') || (LOW ? 'm1' : 'm2');
async function loadModels(onP) {
  const names = ['scout', 'stinger', 'pistol', 'hornet', 'rifle']; let done = 0;
  await Promise.all(names.map(async n => {
    const g = await loader.loadAsync(`models/${DIR}/${n}.glb`); const root = g.scene.getObjectByName(n) || g.scene; root.position.set(0, 0, 0);
    root.traverse(o => { if (!o.isMesh) return; o.frustumCulled = false; const m = o.material; if (/eye|led/.test(o.name)) o.material = new T.MeshBasicMaterial({ color: 0xff4a1c, toneMapped: false }); else { m.envMapIntensity = 1.15; if (m.map) m.map.anisotropy = LOW ? 2 : 8; if (m.normalMap) m.normalScale.setScalar(1.1); } });
    proto[n] = root; onP(++done / names.length);
  }));
}
const discTex = canvas(256, 256, (c, w) => { const m = w / 2, im = c.createImageData(w, w); for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const r = Math.hypot(x - m, y - m) / m, a = Math.atan2(y - m, x - m), o = (y * w + x) * 4, tip = r > 0.86 && r < 0.985, v = r < 0.985 ? (0.20 + 0.10 * Math.sin(a * 3 + r * 3) + (tip ? 0.22 : 0)) * Math.min(1, r * 4) * Math.min(1, (0.985 - r) * 40) : 0; im.data[o] = tip ? 236 : 46; im.data[o + 1] = tip ? 96 : 46; im.data[o + 2] = tip ? 52 : 50; im.data[o + 3] = v * 255; } c.putImageData(im, 0, 0); });
const discGeo = new T.CircleGeometry(1, 40), discMat = new T.MeshBasicMaterial({ map: discTex, transparent: true, depthWrite: false, side: T.DoubleSide, toneMapped: false }); discGeo.rotateX(-Math.PI / 2);
const shMat = new T.MeshBasicMaterial({ map: fx.shadowTex, transparent: true, depthWrite: false, toneMapped: false }), shGeo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

// ---------- enemies ----------
const TYPES = {
  scout: { m: 'scout', hp: 62, s: 1.05, r: 0.17, eye: [0, -0.06, 0.13], er: 0.085, pts: 100, sp: 1.5, acc: 4.2, hum: 168, size: 1, rotor: 0.09 },
  stinger: { m: 'stinger', hp: 30, s: 1.35, r: 0.15, eye: [0, -0.02, 0.08], er: 0.07, pts: 150, sp: 2.1, acc: 7, hum: 262, size: 0.9, rotor: 0.0655 },
  hornet: { m: 'hornet', hp: 360, s: 0.82, r: 0.27, eye: [0, -0.098, 0.24], er: 0.10, pts: 600, sp: 0.8, acc: 1.9, hum: 92, size: 1.9, rotor: 0.168 },
  boss: { m: 'hornet', hp: 1700, s: 1.35, r: 0.28, eye: [0, -0.098, 0.24], er: 0.10, pts: 4000, sp: 0.6, acc: 1.4, hum: 58, size: 3.2, rotor: 0.168, boss: true }
};
const foes = [], shots = [], wreck = [], v1 = new T.Vector3(), v2 = new T.Vector3(), v3 = new T.Vector3(), eye = new T.Vector3(), fwd = new T.Vector3(), m4 = new T.Matrix4(), q1 = new T.Quaternion();

class Foe {
  constructor(kind, pos, n) {
    const t = this.t = TYPES[kind]; this.kind = kind; this.hp = this.max = t.hp * (1 + game.wave * 0.035); this.g = proto[t.m].clone(true); this.g.scale.setScalar(t.s); this.rot = []; this.arms = []; this.glow = [];
    this.g.traverse(o => { if (/rotor/.test(o.name) && o.isMesh) this.rot.push(o); else if (/arm/.test(o.name) && o.isMesh) this.arms.push(o); else if (/eye|led/.test(o.name) && o.isMesh) { o.material = o.material.clone(); this.glow.push(o.material); } else if (/body/.test(o.name)) this.body = o; });
    if (t.boss) { const mat = this.body.material.clone(); mat.color.setRGB(0.50, 0.42, 0.42); for (const o of [this.body, ...this.arms]) o.material = mat; }
    this.discs = this.rot.map(r => { const d = new T.Mesh(discGeo, discMat); d.scale.setScalar(t.rotor); d.position.copy(r.position); d.position.y += 0.002; r.parent.add(d); return d; });
    this.pos = pos.clone(); this.vel = n.clone().multiplyScalar(1.5); this.tilt = new T.Quaternion(); this.born = 0; this.yaw = 0; this.spin = 0.25; this.flash = 0; this.state = 'enter'; this.tm = 0; this.cool = R(1.1, 2.2); this.goal = new T.Vector3(); this.pick(); this.ph = R(0, 9); this.handAt = 0; this.smoke = 0;
    this.sh = new T.Mesh(shGeo, shMat); this.sh.renderOrder = -3; scene.add(this.g, this.sh); this.snd = audio.hum(t.hum, t.size); this.acc = new T.Vector3(); this.sx = 0; this.sy = 0; this.sr = 0;
  }
  pick(near) {
    // stay where the player can find it: mostly ahead, sometimes round the side
    const k = this.t, base = Math.atan2(-fwd.x, -fwd.z), wide = Math.min(2.6, 0.45 + game.wave * 0.16) * (this.t.boss ? 0.6 : 1), a = base + R(-wide, wide), d = k.boss ? R(2.5, 3) : k === TYPES.hornet ? R(2.0, 2.7) : R(1.35, Math.min(2.6, room * 0.85)), h = k.boss ? R(0.0, 0.35) : R(-0.35, 0.62);
    this.goal.set(eye.x - Math.sin(a) * d, h, eye.z - Math.cos(a) * d); this.hold = R(1.3, 3.0);
  }
  update(dt) {
    const t = this.t; this.born += dt; this.tm += dt; this.flash = Math.max(0, this.flash - dt * 7); const to = v1.copy(eye).sub(this.pos), dist = to.length(); to.normalize();
    let want = v2.copy(this.goal).sub(this.pos), sp = t.sp, acc = t.acc;
    if (this.kind === 'stinger') {
      if (this.state === 'enter' && this.born > R(1.6, 2.6)) { this.state = 'arm'; this.tm = 0; this.beep = 0; }
      if (this.state === 'arm') { this.beep -= dt; if (this.beep < 0) { this.beep = 0.28; audio.play('arm', { gain: 0.5, pan: this.pan }); } want.copy(this.pos).addScaledVector(to, -0.4).sub(this.pos); if (this.tm > 0.95) { this.state = 'dive'; this.tm = 0; } }
      if (this.state === 'dive') { sp = Math.min(4.2, 1.5 + this.tm * 2.1 + game.wave * 0.05); acc = 11; v3.crossVectors(to, UP).normalize(); want.copy(to).multiplyScalar(2).addScaledVector(v3, Math.sin(this.tm * 6 + this.ph) * 0.5); this.beep -= dt; if (this.beep < 0) { this.beep = clamp(dist * 0.11, 0.06, 0.3); audio.play('arm', { gain: 0.6, pan: this.pan }); } if (dist < 0.48) { fx.boom(v3.copy(this.pos), 0.8); audio.play('boom', { gain: 0.9 }); hurt(19, this.pos); this.gone = true; return; } }
    } else {
      this.hold -= dt; if (this.state === 'enter' && this.born > 1.1) this.state = 'fly'; if (this.hold < 0 || want.length() < 0.12 && this.hold < 1) this.pick();
      if (this.state === 'fly') { this.cool -= dt; if (this.cool < 0) { this.state = 'aim'; this.tm = 0; this.n = 0; audio.play('blip', { gain: 0.5, pan: this.pan }); } }
      if (this.state === 'aim') {
        sp *= 0.35; const wait = t.boss ? 0.5 : 0.62, every = this.kind === 'scout' ? 0.17 : 0.13, shotsN = this.kind === 'scout' ? 2 + (game.wave > 5) : t.boss ? 9 : 5;
        if (this.tm > wait + this.n * every) { this.n++; fire(this); if (this.n >= shotsN) { this.state = 'fly'; this.cool = R(1.5, 2.9) * Math.max(0.55, 1 - game.wave * 0.035) * (t.boss ? 0.6 : 1); if (this.kind !== 'scout' && Math.random() < 0.5) { rocket(this); if (t.boss) setTimeout(() => !this.gone && rocket(this), 260); } } }
      }
      if (t.boss && (this.call = (this.call ?? 7) - dt) < 0) { this.call = R(7, 10); if (foes.length < cap() + 1) spawn('stinger'); }
    }
    want.x += Math.sin(this.born * 1.7 + this.ph) * 0.12; want.y += Math.sin(this.born * 2.3 + this.ph * 2) * 0.08; if (want.length() > 1) want.normalize(); want.multiplyScalar(sp);
    this.acc.copy(want).sub(this.vel).multiplyScalar(3.2).clampLength(0, acc); this.vel.addScaledVector(this.acc, dt); this.pos.addScaledVector(this.vel, dt); this.pos.y = clamp(this.pos.y, FLOOR + 0.25, 1.15);
    // drones lean into the way they accelerate, then level off
    const face = Math.atan2(to.x, to.z); let dy = face - this.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.yaw = this.born < 0.05 ? face : this.yaw + dy * Math.min(1, dt * 5); v3.set(this.acc.x, 14, this.acc.z).addScaledVector(this.vel, 1.1).normalize(); v3.y = Math.abs(v3.y); q1.setFromUnitVectors(UP, v3.normalize()); this.tilt.slerp(q1, Math.min(1, dt * 8));
    q1.setFromAxisAngle(UP, this.yaw); this.g.quaternion.copy(this.tilt).multiply(q1); if (this.kind === 'stinger' && this.state === 'dive') this.g.rotateX(0.5); this.g.position.copy(this.pos); const k = Math.min(1, 0.15 + this.born * 2.4); this.g.scale.setScalar(t.s * k * (1 + this.flash * 0.03));
    this.spin = Math.min(1, this.spin + dt); this.rot.forEach((r, i) => { r.rotation.y += dt * (i % 2 ? 1 : -1) * 46; r.visible = false; this.discs[i].rotation.y = r.rotation.y * 0.23; });
    const hot = this.state === 'aim' || this.state === 'arm' || this.state === 'dive' ? 1.5 + Math.sin(this.tm * 34) : 1; for (const m of this.glow) m.color.setRGB(1 * hot + this.flash * 2, 0.20 * hot + this.flash * 2, 0.05 * hot + this.flash * 2);
    this.sh.position.set(this.pos.x, FLOOR, this.pos.z); this.sh.scale.setScalar(t.r * t.s * 5.5);
    if (this.hp < this.max * 0.45 && (this.smoke -= dt) < 0) { this.smoke = 0.09; fx.puff(this.pos, { s0: 0.04, s1: 0.2, d: 0.9, col: 0x2d2a27, a: 0.5, up: 0.4, j: 0.05 }); if (Math.random() < 0.3) fx.spark(this.pos, 3, 1.3, 0xffb060, null, 1, 0.4); }
    // where it is on the screen
    v3.copy(this.pos).applyMatrix4(camera.matrixWorldInverse); this.front = v3.z < -0.05; this.cx = v3.x; this.cz = v3.z; const f = SH / 2 / Math.tan(camera.fov * Math.PI / 360); this.sx = SW / 2 + v3.x / -v3.z * f; this.sy = SH / 2 - v3.y / -v3.z * f; this.sr = t.r * t.s / Math.max(0.2, -v3.z) * f; this.pan = clamp(v3.x / Math.max(0.5, dist), -1, 1); this.dist = dist; this.snd.set(dist, this.pan, 0.9 + this.vel.length() * 0.10 + (this.state === 'dive' ? this.tm * 0.35 : 0));
  }
  eyePos(o) { return o.fromArray(this.t.eye).multiplyScalar(this.t.s).applyQuaternion(this.g.quaternion).add(this.pos); }
  hit(d, p, crit, how) {
    if (this.gone) return; this.hp -= d; this.flash = 1; game.dealt += d; fx.spark(p, crit ? 16 : 9, 2.6, crit ? 0xffd9a0 : 0xffa555, v3.copy(eye).sub(p).normalize(), 0.9, 0.4); audio.play('hit' + (Math.random() * 3 | 0), { gain: crit ? 0.9 : 0.6, pan: this.pan, rate: crit ? 1.25 : 1 });
    if (this.hp <= 0) this.die(how, crit); else { mark(false); if (this.kind === 'scout' && Math.random() < 0.3) this.pick(); }
  }
  die(how, crit) {
    this.gone = true; const t = this.t, big = t.size > 1.5; fx.boom(this.pos, t.boss ? 2.6 : big ? 1.6 : 0.95); audio.play('boom', { gain: big ? 1 : 0.8, pan: this.pan, rate: big ? 0.82 : 1.1 }); shake(big ? 12 : 5); buzz(big ? [60, 30, 90] : 35); mark(true);
    game.chain = game.time - game.lastKill < 3.2 ? Math.min(8, game.chain + 1) : 1; game.lastKill = game.time; game.best = Math.max(game.best, game.chain); const pts = Math.round(t.pts * game.chain * (how === 'hand' ? 1.5 : 1) * (crit ? 1.25 : 1)); game.score += pts; game.kills++; if (how === 'hand') game.smashed++; pop('+' + pts, this.sx, this.sy);
    // break it into its real parts
    this.g.updateMatrixWorld(true); const push = v1.copy(this.pos).sub(eye).normalize().multiplyScalar(how === 'hand' ? 2.6 : 1.2);
    for (const o of [this.body, ...this.arms]) { if (LOW && o !== this.body && Math.random() < 0.4) continue; const c = new T.Mesh(o.geometry, o.material); o.matrixWorld.decompose(c.position, c.quaternion, c.scale); if (o !== this.body) { const i = this.arms.indexOf(o), r = this.rot[i]; if (r && Math.random() < 0.7) { const b = new T.Mesh(r.geometry, r.material); b.position.copy(r.position); c.add(b); } } c.frustumCulled = false; scene.add(c); const out = v2.copy(c.position).sub(this.pos); if (o !== this.body) out.normalize().multiplyScalar(R(0.8, 2.2)); wreck.push({ m: c, v: out.add(push).add(v3.set(R(-0.6, 0.6), R(0.6, 2.2), R(-0.6, 0.6))).clone(), w: new T.Vector3(R(-9, 9), R(-9, 9), R(-9, 9)), t: 0, r: o === this.body ? 0.06 : 0.02, s: c.scale.x, smoke: o === this.body, own: t.boss }); }
  }
  remove() { scene.remove(this.g, this.sh); this.snd.stop(); for (const m of this.glow) m.dispose(); }
}

const boltGeo = new T.CapsuleGeometry(0.012, 0.13, 3, 8).rotateX(Math.PI / 2), boltMat = new T.MeshBasicMaterial({ color: 0xffe9d2, toneMapped: false }), halo = glowMat({ map: fx.glowTex, color: 0xff6a2a }), rkGeo = new T.CapsuleGeometry(0.022, 0.15, 4, 12).rotateX(Math.PI / 2), rkMat = new T.MeshStandardMaterial({ color: 0x8f2418, roughness: 0.45, metalness: 0.3 });
function shot(f, kind, from, dir, sp, dmg) { const g = new T.Group(), m = new T.Mesh(kind === 'rocket' ? rkGeo : boltGeo, kind === 'rocket' ? rkMat : boltMat), h = new T.Sprite(new T.SpriteMaterial({ map: fx.glowTex, color: 0xff6a2a, transparent: true, depthWrite: false, toneMapped: false, blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor })); h.scale.setScalar(kind === 'rocket' ? 0.2 : 0.15); if (kind === 'rocket') h.position.z = -0.1; g.add(m, h); g.position.copy(from); scene.add(g); shots.push({ g, kind, v: dir.clone().multiplyScalar(sp), sp, dmg, t: 0, h }); }
function fire(f) { const p = f.eyePos(new T.Vector3()); p.y -= 0.02; const d = v2.copy(eye).sub(p); d.y -= 0.05; d.normalize(); const s = 0.018 + 0.03 * Math.max(0, 1 - game.wave / 8); d.x += R(-s, s); d.y += R(-s, s); d.z += R(-s, s); shot(f, 'bolt', p, d.normalize(), 3.3 + game.wave * 0.1, f.t.boss ? 6 : f.kind === 'hornet' ? 6 : 7); audio.play(f.kind === 'scout' ? 'bolt' : 'cannon', { gain: 0.55, pan: f.pan }); fx.flash(p, 5); fx.puff(p, { fire: true, s0: 0.02, s1: 0.09, d: 0.16, up: 0 }); }
function rocket(f) { const p = v1.copy(f.pos); p.y -= 0.05; const d = v2.copy(eye).sub(p).normalize(); d.x += R(-0.5, 0.5); d.y += R(0.1, 0.5); d.z += R(-0.5, 0.5); shot(f, 'rocket', p, d.normalize(), 1.35, 16); audio.play('rocket', { gain: 0.6, pan: f.pan }); }

// ---------- weapons ----------
const GUNS = {
  pistol: { name: 'K9 Widow', mag: 12, dmg: 27, gap: 0.17, auto: false, rl: 1.05, kick: 0.030, climb: 0.085, snd: 'pistol', muzzle: [0, 0.040, -0.125], sight: 0.0612, hip: [0.46, -0.43, 0.40], ads: -0.36, spread: 0.010 },
  rifle: { name: 'MX-9 Kestrel', mag: 30, dmg: 15, gap: 0.088, auto: true, rl: 1.55, kick: 0.016, climb: 0.022, snd: 'rifle', muzzle: [0, 0.060, -0.46], sight: 0.1195, hip: [0.50, -0.62, 0.46], ads: -0.27, spread: 0.016 }
};
const arm = new T.Group(); camera.add(arm); const gunLight = new T.Object3D(); arm.add(gunLight);
const flashS = new T.Mesh(new T.PlaneGeometry(1, 1), glowMat({ map: fx.flashTex[0] })); flashS.visible = false; flashS.renderOrder = 7; arm.add(flashS);
let gun = null, guns = {}, ads = 0, wantAds = false, trig = false, trigNew = false, cool = 0, kick = 0, climb = 0, slideT = 1, reload = 0, sway = new T.Vector2(), lastQ = new T.Quaternion(), swapT = 1, handOn = false;
function makeGuns() { for (const k in GUNS) { const g = proto[k].clone(true), G = { ...GUNS[k], k, g, n: GUNS[k].mag }; g.traverse(o => { if (/slide/.test(o.name)) G.slide = o; if (/mag/.test(o.name)) G.magO = o; if (o.isMesh) { o.renderOrder = 2; } }); g.visible = false; arm.add(g); guns[k] = G; } setGun('pistol'); }
function setGun(k) { if (gun) gun.g.visible = false; gun = guns[k]; gun.g.visible = !handOn; swapT = 0; reload = 0; audio.play('reload1', { gain: 0.5 }); ammo(); $('gun').textContent = gun.name; }
function ammo() { $('mag').textContent = gun.n; body.classList.toggle('dry', gun.n <= 3); }
function startReload() { if (reload > 0 || gun.n === gun.mag || handOn) return; reload = gun.rl; audio.play('reload1', { gain: 0.8 }); setTimeout(() => audio.play('reload2', { gain: 0.8 }), gun.rl * 520); setTimeout(() => audio.play('reload3', { gain: 0.8 }), gun.rl * 820); }
const ray = new T.Ray();
function shoot() {
  if (gun.n <= 0) { audio.play('empty'); startReload(); return; } gun.n--; ammo(); cool = gun.gap; kick = 1; slideT = 0; climb += gun.climb; game.shots++; audio.play(gun.snd, { gain: 0.85, wet: 0.4 }); buzz(12); shake(1.6);
  const s = gun.spread * (1 - ads * 0.85); ray.origin.copy(eye); ray.direction.copy(fwd); ray.direction.x += R(-s, s); ray.direction.y += R(-s, s); ray.direction.z += R(-s, s); ray.direction.normalize();
  const mz = v2.fromArray(gun.muzzle).applyMatrix4(gun.g.matrixWorld).clone(); let best = null, bd = 99, crit = false;
  for (const f of foes) { // generous hit shapes: this is played on a moving phone
    const pad = 0.035 + f.dist * 0.016, along = v1.copy(f.pos).sub(ray.origin).dot(ray.direction); if (along < 0 || along > bd) continue; const e = f.eyePos(v3), c = ray.distanceToPoint(e) < f.t.er * f.t.s + pad * 0.5; if (c || ray.distanceToPoint(f.pos) < f.t.r * f.t.s * 1.15 + pad) { best = f; bd = along; crit = c; }
  }
  let rk = null; for (const b of shots) if (b.kind === 'rocket') { const along = v1.copy(b.g.position).sub(ray.origin).dot(ray.direction); if (along > 0 && along < bd && ray.distanceToPoint(b.g.position) < 0.13) { rk = b; bd = along; best = null; } }
  const end = ray.at(Math.min(bd, 12), new T.Vector3());
  if (rk) { rk.dead = true; fx.boom(rk.g.position, 0.6); audio.play('boom', { gain: 0.6, rate: 1.3 }); game.score += 50; game.hits++; mark(true); }
  else if (best) { game.hits++; if (crit) end.copy(best.eyePos(v3)); best.hit(gun.dmg * (crit ? 2.3 : 1) * R(0.92, 1.08), end, crit, 'gun'); }
  else { wallPoint(ray, end); const n = v1.copy(eye).sub(end); if (end.y <= FLOOR + 0.02) n.set(0, 1, 0); else n.y *= 0.15; fx.wallHit(end, n.normalize()); audio.play('wall', { gain: 0.35, delay: 0.03 }); }
  fx.tracer(mz, end); flashS.material.map = fx.flashTex[Math.random() * 3 | 0]; flashS.visible = true; flashS.userData.t = 0.045; flashS.position.fromArray(gun.muzzle).applyMatrix4(gun.g.matrix); flashS.rotation.z = R(0, 6.28); flashS.scale.setScalar(R(0.13, 0.2)); fx.flash(mz, 7);
}
function wallPoint(r, o) { // the room is treated as a round wall with a flat floor
  const d = r.direction, a = d.x * d.x + d.z * d.z || 1e-6, b = 2 * (r.origin.x * d.x + r.origin.z * d.z), c = r.origin.x ** 2 + r.origin.z ** 2 - (room + 0.3) ** 2, k = (-b + Math.sqrt(Math.max(0, b * b - 4 * a * c))) / (2 * a), fl = d.y < 0 ? (FLOOR - r.origin.y) / d.y : 99, ce = d.y > 0 ? (1.3 - r.origin.y) / d.y : 99; return r.at(Math.min(k, fl, ce, 9), o);
}
function posGun(dt) {
  ads += ((wantAds && !handOn && reload <= 0 ? 1 : 0) - ads) * Math.min(1, dt * 13); swapT = Math.min(1, swapT + dt * 3.6); kick *= Math.exp(-dt * 17); climb *= Math.exp(-dt * 9); slideT = Math.min(1, slideT + dt * 11); body.classList.toggle('ads', ads > 0.6); body.classList.toggle('holo', gun.k === 'rifle');
  q1.copy(lastQ).invert().multiply(camera.quaternion); lastQ.copy(camera.quaternion); sway.x += clamp(q1.y * 1.6, -0.06, 0.06); sway.y += clamp(q1.x * 1.6, -0.06, 0.06); sway.multiplyScalar(Math.exp(-dt * 9));
  const d = gun.hip[2], h = Math.tan(camera.fov * Math.PI / 360) * d, w = h * camera.aspect, t = game.time, e = ads * ads * (3 - 2 * ads), bob = clamp(pose.walk * 0.3, 0, 1) * (1 - e);
  const hx = Math.min(w * gun.hip[0], 0.13), hy = camera.aspect < 1 ? h * gun.hip[1] * 0.72 : h * gun.hip[1];
  arm.position.set(T.MathUtils.lerp(hx, 0, e) + sway.x * 0.2 * (1 - e * 0.8) + Math.sin(t * 7) * 0.004 * bob, T.MathUtils.lerp(hy, -gun.sight, e) - sway.y * 0.2 * (1 - e * 0.8) + Math.sin(t * 1.5) * 0.0012 * (1 - e) + Math.abs(Math.sin(t * 7)) * 0.005 * bob - (1 - swapT) * (1 - swapT) * 0.22, T.MathUtils.lerp(-d, gun.ads, e) + kick * gun.kick);
  arm.rotation.set(climb * (1 - e * 0.55) - sway.y * 0.5 * (1 - e) - (1 - swapT) * 0.8, (1 - e) * 0.045 + sway.x * 0.6 * (1 - e), -sway.x * 0.9 * (1 - e));
  if (gun.slide) { const s = gun.n === 0 && reload <= 0 ? 1 : Math.sin(Math.min(1, slideT) * Math.PI); gun.slide.position.z = s * 0.032; }
  if (reload > 0) { reload -= dt; const k = 1 - reload / gun.rl, tip = Math.sin(Math.min(1, k * 1.05) * Math.PI); arm.rotation.z += tip * 0.55; arm.rotation.x += tip * 0.28; arm.position.y += tip * 0.02; if (gun.magO) gun.magO.position.y = k < 0.15 ? 0 : k < 0.45 ? -(k - 0.15) / 0.3 * 0.3 : k < 0.68 ? -(1 - (k - 0.45) / 0.23) * 0.3 : 0; if (reload <= 0) { gun.n = gun.mag; slideT = 0.2; ammo(); if (gun.magO) gun.magO.position.y = 0; } } else if (gun.magO) gun.magO.position.y = 0;
  if (flashS.visible && (flashS.userData.t -= dt) < 0) flashS.visible = false;
}

// ---------- hand ----------
let pushAt = 0, gunAt = 0;
function useHand(now) {
  if (!handOn) return; hand.send(); pose.hand = hand.mask(); if (!hand.px) { if (hand.state === 'ready' && game.time - (game.handHint || -9) > 5 && now - hand.seen > 2500) { game.handHint = game.time; hint('Hold your hand up in front of the camera', 2.4); } return; } game.handSeen = true;
  for (const f of foes) if (f.front && f.born > 0.25 && now - f.handAt > 330 && hand.touches(f.sx, f.sy, f.sr * 0.8)) { f.handAt = now; const big = f.t.size > 1.5; audio.play('swish', { gain: 0.5 }); audio.play('smash', { gain: 1, pan: f.pan }); buzz(45); shake(7); f.vel.addScaledVector(v1.copy(f.pos).sub(eye).normalize(), 2.4); f.hit(big ? (f.t.boss ? 85 : 95) + Math.min(60, hand.speed * 30) : 999, f.pos, false, 'hand'); }
  for (const b of shots) { if (b.dead || b.mine) continue; v3.copy(b.g.position).applyMatrix4(camera.matrixWorldInverse); if (v3.z > -0.1 || v3.z < -1.9) continue; const k = SH / 2 / Math.tan(camera.fov * Math.PI / 360) / -v3.z; if (hand.touches(SW / 2 + v3.x * k, SH / 2 - v3.y * k, 16)) { b.mine = true; b.v.multiplyScalar(-1.9); const f = foes[0]; if (f) b.v.copy(f.pos).sub(b.g.position).normalize().multiplyScalar(6); fx.spark(b.g.position, 12, 2, 0xffd0a0); audio.play('hit1', { gain: 0.8, rate: 1.4 }); game.score += 20; buzz(20); } }
  if (hand.pose === 'gun' && foes.length && now - gunAt > 230) { // finger gun
    gunAt = now; const a = hand.px[5], b = hand.px[8]; aimRay(b[0] + (b[0] - a[0]) * 0.35, b[1] + (b[1] - a[1]) * 0.35); let best = null, bd = 99; for (const f of foes) { const al = v1.copy(f.pos).sub(eye).dot(ray.direction); if (al > 0 && al < bd && ray.distanceToPoint(f.pos) < f.t.r * f.t.s * 1.3 + 0.10 + f.dist * 0.05) { best = f; bd = al; } } const end = ray.at(Math.min(bd, 9), new T.Vector3()); aimRay(b[0], b[1], v2); const from = v2.copy(eye).addScaledVector(v2.copy(ray.direction), 0.45).clone(); audio.play('bolt', { gain: 0.7, rate: 0.8 }); fx.spark(from, 5, 0.8, 0xffb060, null, 1, 0.2); if (best) best.hit(20, end, false, 'hand'); else { aimRay(b[0], b[1]); wallPoint(ray, end); fx.wallHit(end, v1.copy(eye).sub(end).normalize()); } fx.tracer(from, end, 0xff8a40, 0.014);
  }
  if (hand.pose === 'open' && hand.growth > 1.5 && hand.size > 0.24 && now - pushAt > 3500) { pushAt = now; audio.play('push'); buzz([30, 20, 70]); shake(10); fx.ring.position.copy(eye).addScaledVector(fwd, 1.2); fx.ring.visible = true; fx.rt = 0; fx.rs = 1.5; for (const b of shots) b.dead = true; for (const f of [...foes]) if (f.front) { f.vel.addScaledVector(v1.copy(f.pos).sub(eye).normalize(), 3.5); f.hit(85, f.pos, false, 'hand'); } }
}
function aimRay(x, y) { const k = Math.tan(camera.fov * Math.PI / 360); ray.origin.copy(eye); ray.direction.set((x / SW * 2 - 1) * k * camera.aspect, -(y / SH * 2 - 1) * k, -1).normalize().applyQuaternion(camera.quaternion); }
function setHand(on) { handOn = on; wantAds = false; $('baim').classList.remove('on'); $('bhand').classList.toggle('on', on); body.classList.toggle('hand', on); gun.g.visible = !on; flashS.visible = false; if (on) { hand.load(new URL('hand/', document.baseURI).href); if (hand.state === 'ready') hint('Swipe to smash. Point to shoot. Push to blast.', 3.2); else hint('Starting hand tracking', 20); } else { pose.hand = null; swapT = 0; hint('', 0); } }

// ---------- game ----------
const game = { on: false, wave: 0, score: 0, hp: 100, time: 0, queue: [], chain: 1, lastKill: -9, kills: 0, shots: 0, hits: 0, smashed: 0, best: 1, dealt: 0 };
const cap = () => Math.min(LOW ? 3 : 4, 1 + Math.ceil(game.wave / 2));
function spawn(kind) { const near = game.wave < 3 ? 0.35 : Math.min(2.7, 0.5 + game.wave * 0.2), base = Math.atan2(-fwd.x, -fwd.z), a = base + R(-near, near), r = room + 0.15, p = new T.Vector3(-Math.sin(a) * r, R(-0.15, 0.55), -Math.cos(a) * r), n = new T.Vector3(Math.sin(a), 0, Math.cos(a)); const big = TYPES[kind].size > 1.5; fx.breach(p, n, big ? 1.35 : 0.85); audio.play('boom', { gain: big ? 0.9 : 0.55, rate: 1.35 }); shake(big ? 8 : 3); foes.push(new Foe(kind, p.addScaledVector(n, 0.12), n)); }
function nextWave() {
  const w = ++game.wave, q = game.queue = []; game.gap = 2.3; const add = (k, n) => { for (let i = 0; i < n; i++) q.push(k); }; const boss = w % 5 === 0;
  if (boss) { add('boss', Math.ceil(w / 10)); add('stinger', 1); } else { add('scout', Math.min(7, 1 + Math.ceil(w * 0.8))); if (w >= 2) add('stinger', Math.min(6, Math.floor(w / 2) + (w > 2))); if (w >= 3) add('hornet', Math.min(3, Math.ceil((w - 2) / 3))); for (let i = q.length - 1; i > 1; i--) { const j = 1 + Math.random() * i | 0; [q[i], q[j]] = [q[j], q[i]]; } }
  $('wave').textContent = 'Wave ' + w; say(boss ? 'Warlord' : 'Wave ' + w, boss ? 'Aim for the eye' : w === 1 ? 'One is coming through your wall' : ''); audio.play('wave', { gain: 0.6 });
  if (w === 1) setTimeout(() => hint('Move your phone to aim. Hold Fire.', 4), 2600); if (w === 2) setTimeout(() => game.on && hint('Tap Hand, then hit a drone with your real hand', 5), 2800); if (w === 3) setTimeout(() => game.on && hint('Swap to the rifle for big drones', 4), 2800);
}
function start() {
  for (const f of foes.splice(0)) f.remove(); for (const b of shots.splice(0)) scene.remove(b.g); for (const w of wreck.splice(0)) scene.remove(w.m); fx.clear(); Object.assign(game, { on: true, wave: Math.max(0, (+qs.get('wave') || 1) - 1), score: 0, hp: 100, queue: [], chain: 1, lastKill: -9, kills: 0, shots: 0, hits: 0, smashed: 0, best: 1, rest: 1.2, t0: game.time });
  for (const k in guns) guns[k].n = guns[k].mag; setHand(false); setGun('pistol'); setHp(); $('score').textContent = '0'; shown = 0; body.className = 'play'; pose.pos.set(0, 0, 0);
}
function hurt(d, from) { if (!game.on) return; game.hp -= d; setHp(); audio.play('hurt', { gain: 0.9 }); buzz([50, 30, 50]); shake(9); $('hurt').style.opacity = 1; hurtT = 0.45; game.chain = 1; if (game.hp <= 0) end(); }
function setHp() { const h = Math.max(0, Math.round(game.hp)); $('hpn').textContent = h; $('hpn').previousElementSibling.firstElementChild.style.width = h + '%'; body.classList.toggle('low', h <= 30); }
function end() {
  game.on = false; trig = false; const b = +store.get('best', 0), rec = game.score > b; if (rec) store.set('best', game.score); for (const f of foes) f.snd.stop(); audio.play('boom', { gain: 0.9, rate: 0.7 });
  setTimeout(() => { for (const f of foes.splice(0)) f.remove(); body.className = 'over'; $('ot').textContent = rec ? 'New best' : 'Down'; const acc = game.shots ? Math.round(game.hits / game.shots * 100) + '%' : '0%'; $('stats').innerHTML = [['Score', game.score.toLocaleString('en-IN')], ['Wave', game.wave], ['Drones down', game.kills], ['Hand smashes', game.smashed], ['Accuracy', acc], ['Best chain', '×' + game.best]].map(([k, v]) => `<div><b>${v}</b><span>${k}</span></div>`).join(''); best(); }, 900);
}
const best = () => { const b = +store.get('best', 0); $('best').textContent = b ? 'Best ' + b.toLocaleString('en-IN') : ''; };

// ---------- hud ----------
let shown = 0, hurtT = 0, shk = 0, sayT = 0, hintT = 0, markT = 0;
function shake(n) { shk = Math.max(shk, n); }
function say(a, b) { $('say').firstElementChild.textContent = a; $('say').lastElementChild.textContent = b; $('say').classList.add('on'); sayT = 2.1; }
function hint(s, t) { const h = $('hint'); if (s) h.textContent = s; h.classList.toggle('on', !!s); hintT = t; }
function mark(k) { const m = $('mark'); m.className = k ? 'k' : ''; m.style.opacity = handOn ? 0 : 1; markT = k ? 0.28 : 0.11; }
function pop(s, x, y) { const e = document.createElement('span'); e.textContent = s; e.style.transform = `translate(${clamp(x, 40, SW - 70)}px,${clamp(y, 80, SH - 200)}px) translate(-50%,-50%)`; $('pops').append(e); requestAnimationFrame(() => requestAnimationFrame(() => { e.style.transform = `translate(${clamp(x, 40, SW - 70)}px,${clamp(y, 80, SH - 200) - 46}px) translate(-50%,-50%)`; e.style.opacity = 0; })); setTimeout(() => e.remove(), 800); }
const arrows = Array.from({ length: 7 }, () => $('arrows').appendChild(document.createElement('b')));
function drawArrows() {
  let i = 0; const put = (x, z, sx, sy, front, cls) => { if (i >= arrows.length) return; const m = 30; if (front && sx > m && sx < SW - m && sy > m && sy < SH - m) return; let dx = front ? sx - SW / 2 : x, dy = front ? sy - SH / 2 : 0; if (!front) { dx = x >= 0 ? 1 : -1; dy = 0.15; } const k = Math.min((SW / 2 - 26) / Math.abs(dx || 1e-4), (SH / 2 - 150) / Math.abs(dy || 1e-4)), e = arrows[i++]; e.style.display = 'block'; e.className = cls; e.style.transform = `translate(${SW / 2 + dx * k}px,${SH / 2 + dy * k}px) rotate(${Math.atan2(dy, dx) + Math.PI / 2}rad)`; };
  for (const f of foes) put(f.cx, f.cz, f.sx, f.sy, f.front, f.state === 'dive' || f.state === 'aim' ? 'shot' : ''); for (; i < arrows.length; i++) arrows[i].style.display = 'none';
}

// ---------- room scan: the camera paints a picture of the room, and the drones reflect it ----------
const pano = document.createElement('canvas'); pano.width = 512; pano.height = 256; const px = pano.getContext('2d'); let scanT = 0;
function panoStart() { const g = px.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#b9b4ab'); g.addColorStop(0.45, '#8d867c'); g.addColorStop(0.62, '#5f574d'); g.addColorStop(1, '#37312b'); px.fillStyle = g; px.fillRect(0, 0, 512, 256); }
function panoPaint() {
  if (!video.videoWidth) return; v1.set(0, 0, -1).applyQuaternion(camera.quaternion); const yaw = Math.atan2(v1.z, v1.x), pit = Math.asin(clamp(v1.y, -1, 1)), L = Math.max(video.videoWidth, video.videoHeight), w = 66 * video.videoWidth / L / 360 * 512, h = 66 * video.videoHeight / L / 180 * 256, x = (yaw / (2 * Math.PI) + 0.5) * 512, y = (0.5 - pit / Math.PI) * 256; px.globalAlpha = 0.5;
  for (const o of [-512, 0, 512]) px.drawImage(video, x + o - w / 2, y - h / 2, w, h); px.globalAlpha = 1;
}
function panoUse() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const k = c.getContext('2d'); k.filter = 'blur(1.5px)'; k.drawImage(pano, 0, 0, 256, 128); const t = new T.CanvasTexture(c); t.mapping = T.EquirectangularReflectionMapping; t.colorSpace = T.SRGBColorSpace;
  const n = pmrem.fromEquirectangular(t); t.dispose(); envRT.dispose(); envRT = n; scene.environment = n.texture;
  // the brightest part of the room becomes the key light
  const d = k.getImageData(0, 0, 256, 128).data; let b = 0, bx = 128, by = 20, br = 255, bg = 240, bb = 220; for (let y = 4; y < 80; y += 4) for (let x = 0; x < 256; x += 4) { const o = (y * 256 + x) * 4, l = d[o] * 0.3 + d[o + 1] * 0.6 + d[o + 2] * 0.1; if (l > b) { b = l; bx = x; by = y; br = d[o]; bg = d[o + 1]; bb = d[o + 2]; } }
  const a = (bx / 256 - 0.5) * 2 * Math.PI, p = (0.5 - by / 128) * Math.PI, m = Math.max(br, bg, bb, 1); sun.position.set(Math.cos(a) * Math.cos(p), Math.max(0.5, Math.sin(p)), Math.sin(a) * Math.cos(p)).multiplyScalar(4); sun.color.setRGB(br / m, bg / m, bb / m);
}

// ---------- main loop ----------
let last = performance.now(), slow = 0, frames = 0, paused = false, lightT = 0;
function tick(now) {
  requestAnimationFrame(tick); const raw = (now - last) / 1000; last = now; if (paused || document.hidden) return; const dt = Math.min(0.05, raw); game.time += dt;
  if (!video.requestVideoFrameCallback && video.readyState > 2 && video.currentTime !== tick.vt) { tick.vt = video.currentTime; pose.onFrame(now); }
  const scanOrPlay = body.classList.contains('play') || body.classList.contains('scan') || body.classList.contains('over'); pose.update(dt); camera.quaternion.copy(pose.q); pose.eye(eye); camera.position.copy(eye);
  const z = 1 + ads * (gun && gun.k === 'rifle' ? 0.75 : 0.5); zoom = z; camera.fov = screenFov(video.videoWidth, video.videoHeight, SW, SH, z); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true); camera.matrixWorldInverse.copy(camera.matrixWorld).invert(); fwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
  video.style.transform = z > 1.002 ? `scale(${z.toFixed(4)})` : '';
  if ((lightT -= dt) < 0 && video.videoWidth) { lightT = 0.4; if (pose.mode !== 'camera') { if (pose.mode === 'gyro') pose._grab(); } const L = clamp((pose.light ?? 120) / 125, 0.3, 1.5); scene.environmentIntensity += (0.55 + 0.75 * L - scene.environmentIntensity) * 0.4; sun.intensity += (0.5 + 1.7 * L - sun.intensity) * 0.4; }
  arm.visible = game.on;
  if (body.classList.contains('scan')) { scanT += dt; if ((tick.p = (tick.p || 0) - dt) < 0) { tick.p = 0.12; panoPaint(); } const k = Math.max(pose.turned / 3.6, scanT / 14); $('scan').querySelector('i').style.width = Math.min(100, k * 100) + '%'; if (k >= 1) { panoUse(); start(); } }
  if (game.on) step(dt, now); if (scanOrPlay) { if (!game.on) for (const f of foes) f.update(dt * 0.3); rest(dt); hand.update(dt, handOn && game.on, mapPx, SW, SH); renderer.render(scene, camera); }
  // keep it smooth on weak phones by lowering sharpness first
  if (raw < 0.5) { slow += (raw - slow) * 0.05; if (++frames > 90) { frames = 0; const lo = LOW ? 0.6 : 0.8, hi = Math.min(devicePixelRatio || 1, LOW ? 1.25 : 2); if (slow > 0.030 && pr > lo) { pr = Math.max(lo, pr * 0.85); resize(); } else if (slow < 0.0185 && pr < hi) { pr = Math.min(hi, pr * 1.08); resize(); } } }
}
const mapPx = (x, y) => { const w = video.videoWidth, h = video.videoHeight, k = Math.max(SW / w, SH / h) * zoom; return [SW / 2 + (x - 0.5) * w * k, SH / 2 + (y - 0.5) * h * k]; };
function step(dt, now) {
  if (foes.length === 0 && game.queue.length === 0) { if (game.rest === undefined) { game.rest = 2.6; audio.play('clear', { gain: 0.5 }); game.hp = Math.min(100, game.hp + 25); setHp(); say('Clear', '+25 health'); game.score += game.wave * 100; } game.rest -= dt; if (game.rest < 0) { game.rest = undefined; nextWave(); } }
  if (game.queue.length && foes.length < cap() && (game.gap -= dt) < 0) { spawn(game.queue.shift()); game.gap = R(1.0, 2.2); }
  for (const f of foes) f.update(dt); cool -= dt; posGun(dt); camera.updateMatrixWorld(true);
  if (reload > 0 || handOn) trigNew = false; if (!handOn && (trig || trigNew) && cool <= 0 && reload <= 0 && swapT > 0.6) { // a quick tap between two frames still counts
    if (gun.auto || trigNew || cool < -0.09) { shoot(); trigNew = false; } } if (!handOn && gun.n === 0 && reload <= 0 && cool < -0.15) startReload(); useHand(now);
  let hot = false; if (!handOn) { ray.origin.copy(eye); ray.direction.copy(fwd); for (const f of foes) if (f.front && ray.distanceToPoint(f.pos) < f.t.r * f.t.s + 0.07) hot = true; } body.classList.toggle('hot', hot);
  for (const b of shots) { b.t += dt; const p = b.g.position; if (b.kind === 'rocket' && !b.mine) { v1.copy(eye).sub(p).normalize().multiplyScalar(b.sp + b.t * 0.5); b.v.lerp(v1, Math.min(1, dt * 1.9)); if ((b.s = (b.s || 0) - dt) < 0) { b.s = 0.045; fx.puff(p, { s0: 0.025, s1: 0.13, d: 0.8, col: 0xb5b0a8, a: 0.4, up: 0.08 }); } } p.addScaledVector(b.v, dt); b.g.lookAt(v2.copy(p).add(b.v));
    if (b.mine) { for (const f of foes) if (!b.dead && f.pos.distanceTo(p) < f.t.r * f.t.s + 0.12) { b.dead = true; f.hit(b.kind === 'rocket' ? 120 : 30, p, false, 'hand'); } } else { const d = v1.copy(p).sub(eye).length(); if (d < (b.kind === 'rocket' ? 0.34 : 0.24)) { b.dead = true; if (b.kind === 'rocket') { fx.boom(p, 0.5); audio.play('boom', { gain: 0.7, rate: 1.2 }); } hurt(b.dmg, p); } else if (b.was !== undefined && d > b.was + 0.02 && b.was < 0.8 && !b.wz) { b.wz = true; audio.play('swish', { gain: 0.5, rate: 1.5 }); } b.was = d; } if (b.t > 7 || Math.hypot(p.x, p.z) > room + 1.5 || p.y < FLOOR) b.dead = true; }
  for (let i = shots.length - 1; i >= 0; i--) if (shots[i].dead) { scene.remove(shots[i].g); shots[i].h.material.dispose(); shots.splice(i, 1); } for (let i = foes.length - 1; i >= 0; i--) if (foes[i].gone) { foes[i].remove(); foes.splice(i, 1); }
  drawArrows(); if (shown !== game.score) { shown += Math.ceil((game.score - shown) * Math.min(1, dt * 14)); $('score').textContent = shown.toLocaleString('en-IN'); } const ch = game.time - game.lastKill < 3.2 && game.chain > 1 ? '×' + game.chain + ' chain' : ''; if (ch !== tick.ch) $('combo').textContent = tick.ch = ch;
  const bs = foes.find(f => f.t.boss); $('boss').style.display = bs ? 'block' : 'none'; if (bs) $('boss').firstElementChild.style.width = Math.max(0, bs.hp / bs.max * 100) + '%';
  if (hand.state === 'ready' && handOn && !tick.hr) { tick.hr = 1; hint('Swipe to smash. Point to shoot. Push to blast.', 3.6); } if (hand.state === 'failed' && handOn) { setHand(false); $('bhand').disabled = true; hint('Hand tracking does not work on this phone', 3); }
}
function rest(dt) {
  for (let i = wreck.length - 1; i >= 0; i--) { const w = wreck[i], m = w.m; w.t += dt; w.v.y -= 7.5 * dt; m.position.addScaledVector(w.v, dt); q1.setFromEuler(new T.Euler(w.w.x * dt, w.w.y * dt, w.w.z * dt)); m.quaternion.premultiply(q1); if (m.position.y < FLOOR + w.r) { m.position.y = FLOOR + w.r; if (w.v.y < -0.8) fx.spark(m.position, 4, 1.4, 0xffb060, UP, 0.8, 0.3); w.v.y *= -0.34; w.v.x *= 0.6; w.v.z *= 0.6; w.w.multiplyScalar(0.45); } if (w.smoke && (w.s2 = (w.s2 || 0) - dt) < 0 && w.t < 1.8) { w.s2 = 0.06; fx.puff(m.position, { s0: 0.05, s1: 0.24, d: 1, col: 0x2b2825, a: 0.5, up: 0.4, fire: w.t < 0.5 && Math.random() < 0.5 }); } if (w.t > 2.4) m.scale.setScalar(w.s * Math.max(0.001, 1 - (w.t - 2.4) / 0.5)); if (w.t > 2.9) { scene.remove(m); wreck.splice(i, 1); } }
  fx.update(dt, eye); if (hurtT > 0) { hurtT -= dt; $('hurt').style.opacity = Math.max(0, hurtT / 0.45); } if (sayT > 0 && (sayT -= dt) <= 0) $('say').classList.remove('on'); if (hintT > 0 && (hintT -= dt) <= 0) $('hint').classList.remove('on'); if (markT > 0 && (markT -= dt) <= 0) $('mark').style.opacity = 0;
  shk *= Math.exp(-dt * 11); const s = $('stage'); s.style.transform = shk > 0.3 ? `translate(${R(-1, 1) * Math.min(9, shk)}px,${R(-1, 1) * Math.min(9, shk)}px)` : '';
}

// ---------- controls ----------
const press = (id, dn, up) => { const b = $(id); b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch { /* fine */ } dn(e); }); if (up) for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, up); };
press('bfire', () => { trig = trigNew = true; $('bfire').classList.add('on'); }, () => { trig = false; $('bfire').classList.remove('on'); });
press('baim', () => { wantAds = !wantAds; $('baim').classList.toggle('on', wantAds); audio.play('tap', { gain: 0.5 }); }); press('brel', startReload); press('bswap', () => { if (handOn) setHand(false); else setGun(gun.k === 'pistol' ? 'rifle' : 'pistol'); }); press('bhand', () => setHand(!handOn));
let drag = null; $('hud').style.pointerEvents = 'auto'; // on a computer, or without a camera, drag to look around
$('hud').addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY]; }); addEventListener('pointermove', e => { if (!drag || pose.mode === 'gyro' || pose.mode === 'camera') return; pose.drag(-(e.clientX - drag[0]) * -0.0042 * -1, (e.clientY - drag[1]) * -0.0042 * -1); drag = [e.clientX, e.clientY]; }); addEventListener('pointerup', () => { drag = null; });
addEventListener('keydown', e => { if (e.repeat || !game.on) return; const k = e.key.toLowerCase(); if (k === ' ') trig = trigNew = true; if (k === 'r') startReload(); if (k === 'q') setGun(gun.k === 'pistol' ? 'rifle' : 'pistol'); if (k === 'h') setHand(!handOn); if (k === 'shift') wantAds = true; if (k === 'escape') pause(true); }); addEventListener('keyup', e => { if (e.key === ' ') trig = false; if (e.key === 'Shift') wantAds = false; });
addEventListener('contextmenu', e => e.preventDefault());
function pause(p) { if (p && !game.on) return; paused = p; body.className = p ? 'paused' : 'play' + (handOn ? ' hand' : ''); trig = false; audio.pause(p); last = performance.now(); if (!p) setHp(); }
press('pause', () => pause(true)); $('resume').onclick = () => pause(false); document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); else last = performance.now(); });
$('snd').onclick = () => { const m = audio.on; audio.mute(m); $('snd').textContent = 'Sound: ' + (m ? 'Off' : 'On'); }; const home = () => { paused = false; audio.pause(false); game.on = false; for (const f of foes.splice(0)) f.remove(); body.className = 'menu'; best(); $('go').firstElementChild.textContent = 'Play'; }; $('quit').onclick = home; $('menu').onclick = home;
$('again').onclick = () => { audio.start(); start(); }; $('skip').onclick = () => { panoUse(); start(); };
$('share').onclick = async () => { const text = `I got ${game.score.toLocaleString('en-IN')} on AR PLAYBOY. My room is the map.`; try { if (navigator.share) await navigator.share({ title: 'AR PLAYBOY', text, url: location.origin }); else { await navigator.clipboard.writeText(text + ' ' + location.origin); $('share').textContent = 'Copied'; } } catch { /* closed */ } };
const sizeLabel = () => { $('size').textContent = 'Room: ' + (Object.keys(SIZES).find(k => SIZES[k] === room) || 'Medium'); }; $('size').onclick = () => { const k = Object.keys(SIZES), i = (k.findIndex(n => SIZES[n] === room) + 1) % 3; room = SIZES[k[i]]; store.set('room', k[i]); sizeLabel(); }; sizeLabel(); best();

let camOn = false, wl = null;
async function openCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('none');
  const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } }); video.srcObject = s; await video.play(); camOn = true;
  if (video.requestVideoFrameCallback) { const f = n => { if (!paused && !body.classList.contains('menu')) pose.onFrame(n); video.requestVideoFrameCallback(f); }; video.requestVideoFrameCallback(f); }
  s.getVideoTracks()[0].onended = () => { camOn = false; };
}
$('go').onclick = async () => {
  audio.start(); const b = $('go'); b.disabled = true; b.firstElementChild.textContent = 'Opening camera'; $('note').className = 'note';
  try { if (document.documentElement.requestFullscreen && /Android/.test(navigator.userAgent)) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); } catch { /* optional */ }
  if (!b.dataset.s) { b.dataset.s = 1; await pose.askSensors(); }
  try { if (!camOn) await openCamera(); } catch (e) {
    b.disabled = false; b.firstElementChild.textContent = 'Try again'; const n = $('note'); n.className = 'note bad'; n.textContent = e.name === 'NotAllowedError' ? 'Camera is blocked. Tap the lock icon next to the address, allow Camera, then try again.' : e.name === 'NotReadableError' ? 'Another app is using the camera. Close it, then try again.' : 'No camera found. Open this page in Chrome on a phone.'; return;
  }
  try { wl = await navigator.wakeLock.request('screen'); } catch { /* optional */ }
  b.disabled = false; panoStart(); pose.turned = 0; scanT = 0; body.className = 'scan'; if (matchMedia('(hover: hover) and (pointer: fine)').matches) pose.drag(0, 0); hand.load(new URL('hand/', document.baseURI).href);
};
window.__arp = { game, foes, shots, pose, hand, fx, scene, camera, renderer, spawn, start, setGun, setHand, guns, T, get pr() { return pr; }, get fps() { return 1 / slow; }, set trig(v) { trig = v; trigNew = v; }, set ads(v) { wantAds = v; } };
requestAnimationFrame(tick);
loadModels(p => { $('go').querySelector('i').style.width = p * 100 + '%'; }).then(() => { makeGuns(); const b = $('go'); b.disabled = false; b.firstElementChild.textContent = 'Play'; b.querySelector('i').style.width = 0; }).catch(e => { console.error(e); const n = $('note'); n.className = 'note bad'; n.textContent = 'The game did not load. Check your internet and reload the page.'; $('go').firstElementChild.textContent = 'Not loaded'; });
