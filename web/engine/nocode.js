// No-code behaviours: ready-made MonoBehaviours (written in JS) that anyone adds from Add Component > No Code
// or gets by dropping Game Kit prefabs into the scene, and set up in the Inspector without writing code.
// They work like C# scripts (Awake/Start/Update, triggers, coroutines) and are saved in scenes as
// { type: 'Script', script: 'Gravity.<Name>' }. Visual Events ("When ... do ...") is the logic part.
import { MonoBehaviour, GameObject, Time, Input, Debug, UObject, WaitForSeconds, Application, PlayerPrefs, LayerMask, ComponentTypes } from './core.js';
import { Vector3, Vector2, Quaternion, Color, Mathf, Random } from './math.js';
import { Physics, CharacterController, Rigidbody, Collider } from './physics.js';
import { Animator, AudioSource, Camera, Renderer, ParticleSystem } from './components.js';
import { Text, Image, Button, Canvas, RectTransform, Slider, TextMeshProUGUI, pointerOverUI } from './ui.js';
import { NavMeshAgent } from './navmesh.js';
import { createMobileControls } from './controls.js';
import { $ref } from './bcl.js';

const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const add = (a, b) => Vector3.op_Addition(a, b), sub = (a, b) => Vector3.op_Subtraction(a, b), mul = (a, s) => Vector3.op_Multiply(a, s);
const flat = (v) => V(v.x, 0, v.z);
const qm = (a, b) => Quaternion.op_Multiply(a, b); // q * v, q * q
const isTouch = () => typeof navigator !== 'undefined' && (navigator.maxTouchPoints > 0 || 'ontouchstart' in (typeof window !== 'undefined' ? window : {}));
const alive = (o) => !!o && !o.$destroyed && (!o.gameObject || !o.gameObject.$destroyed);
const rootOf = (go) => { let t = go.transform; while (t.parent) t = t.parent; return t.gameObject; };
const outHit = () => { let h = null; const r = $ref(() => h, (x) => { h = x; }); return { r, get hit() { return h; } }; };

/* ================================================================== game variables */
// Game-wide values (Score, Coins, Keys, Wave ...) that behaviours, Visual Events and UI texts share.
// Defined in Project Settings > Variables; "Save" ones are kept between sessions (PlayerPrefs).
export const GameVariables = {
  values: new Map(), defs: [], listeners: new Set(),
  reset(defs) {
    this.defs = (defs || []).map(d => ({ ...d })); this.values.clear();
    for (const d of [{ name: 'Score', value: 0 }, { name: 'Coins', value: 0 }, { name: 'Keys', value: 0 }, ...this.defs]) {
      let v = d.value ?? 0; if (d.save) { const k = 'gravity.var.' + d.name; if (PlayerPrefs.HasKey(k)) v = typeof v === 'string' ? PlayerPrefs.GetString(k) : PlayerPrefs.GetFloat(k); }
      this.values.set(d.name, v);
    }
  },
  get(n) { return this.values.has(n) ? this.values.get(n) : 0; },
  has(n) { return this.values.has(n); },
  set(n, v) {
    if (!n) return; const old = this.get(n); if (old === v) return; this.values.set(n, v);
    const d = this.defs.find(x => x.name === n); if (d && d.save) { const k = 'gravity.var.' + n; if (typeof v === 'string') PlayerPrefs.SetString(k, v); else PlayerPrefs.SetFloat(k, +v); }
    for (const f of [...this.listeners]) { try { f(n, v, old); } catch (e) { console.error(e); } }
  },
  add(n, d) { this.set(n, (+this.get(n) || 0) + (+d || 0)); },
  names() { return [...new Set(['Score', 'Coins', 'Keys', ...this.defs.map(d => d.name), ...this.values.keys()])]; },
};
// {Score} {Coins} {Health} ... in texts
export function fillText(fmt) {
  return String(fmt ?? '').replace(/\{([\w ]+)(?::(\w+))?\}/g, (m, name, f) => {
    let v = special(name.trim()); if (v === undefined) v = GameVariables.get(name.trim());
    if (typeof v === 'number') { if (f === 'time' || name === 'Time') { const s = Math.max(0, Math.ceil(v)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; } return String(Math.round(v * 100) / 100); }
    return String(v);
  });
}
function special(n) {
  const p = Gravity.player();
  switch (n) {
    case 'Health': { const h = p && p.GetComponent(Health); return h ? Math.ceil(h.current) : 0; }
    case 'MaxHealth': { const h = p && p.GetComponent(Health); return h ? h.maxHealth : 0; }
    case 'Ammo': { const g = p && p.GetComponentInChildren(Gun); return g ? (g.magazineSize > 0 ? g.ammo : '∞') : 0; }
    case 'Reserve': { const g = p && p.GetComponentInChildren(Gun); return g ? (g.magazineSize > 0 ? g.reserve : '∞') : 0; }
    case 'Lives': return GameManager.instance ? GameManager.instance.livesLeft : 0;
    case 'Time': return GameManager.instance ? GameManager.instance.timeValue() : Time.timeSinceLevelLoad;
    case 'Enemies': return GameObject.FindGameObjectsWithTag('Enemy').length;
    case 'Message': return Gravity.lastMessage;
    case 'HighScore': return GameVariables.get('HighScore');
  }
  return undefined;
}

/* ================================================================== shared helpers */
export const Gravity = {
  lastMessage: '', respawnPoint: null, respawnRot: null,
  player() { const p = GameObject.FindGameObjectWithTag('Player'); return p && !p.$destroyed ? p : null; },
  // damage an object (its Health, or the Health of its parents)
  damage(go, amount, point, normal, from) {
    if (!go || go.$destroyed) return false;
    const h = go.GetComponentInParent(Health) || go.GetComponent(Health); if (!h) return false;
    h.TakeDamage(amount, point, normal, from); return true;
  },
  spawn(prefab, pos, rot, life) {
    if (!prefab) return null; const go = UObject.Instantiate(prefab, pos, rot || Quaternion.identity);
    if (life > 0) UObject.Destroy(go instanceof GameObject ? go : go.gameObject, life); return go;
  },
  sound(clip, pos, vol = 1) { if (clip) try { AudioSource.PlayClipAtPoint(clip, pos || V(), vol); } catch {} },
  // messages: Visual Events "When message ... is received" and Game Rules listen to these
  broadcast(name, from) { for (const e of [...VisualEvents.all]) if (alive(e) && e._enabled) e.$onMessage(name, from); if (name && GameManager.instance) GameManager.instance.$onMessage(name); },
  showMessage(text, seconds = 2.5) { Gravity.lastMessage = fillText(text); Gravity.messageUntil = Time.unscaledTime + seconds; ensureMessageUI(); },
  eng() { return GameManager.instance ? GameManager.instance.$engine : (Gravity.$eng || null); },
  loadScene(name) { const e = Gravity.$eng; if (e) e.requestSceneLoad(name, 0, null); },
  restart() { const e = Gravity.$eng; if (e) e.requestSceneLoad(e.sceneInfo.path || e.sceneInfo.name, 0, null); },
  nextScene() { const e = Gravity.$eng; if (!e) return; const list = e.settings.scenes || []; const i = list.findIndex(p => p === e.sceneInfo.path || p.endsWith('/' + e.sceneInfo.name + '.unity')); const n = list[i + 1] || list[0]; if (n) e.requestSceneLoad(n, 0, null); },
  vibrate(ms = 40) { try { navigator.vibrate && navigator.vibrate(ms); } catch {} },
};

/* ================================================================== base class and registry */
export const NOCODE = {}; // 'Gravity.Name' -> class
// fields: [name, type, label, options]   type: float int bool string Color Vector3 GameObject Transform AudioClip GameVar Tag Scene enum ...
function nocode(cls, name, display, o) {
  Object.defineProperty(cls, 'name', { value: 'Gravity.' + name });
  cls.$builtin = true; cls.$displayName = display; cls.$desc = o.desc || ''; cls.$category = o.cat || 'Gameplay'; cls.$icon = o.icon || 'behaviour';
  const fields = (o.fields || []).map(([n, type, label, x = {}]) => ({ name: n, type, label: label || n, ...x, ...(x.values ? { enumValues: x.values, labels: x.labels || x.values } : {}) }));
  cls.$meta = { name: 'Gravity.' + name, base: 'MonoBehaviour', mono: true, serializable: true, kind: 'class', fields, require: o.require || [], file: null, publicMethods: o.methods || [], disallowMultiple: o.multiple !== true };
  NOCODE['Gravity.' + name] = cls;
  return cls;
}
const E = (values, labels, extra = {}) => ({ values, labels: labels || values, ...extra });

/* ================================================================== Player Character */
export class PlayerCharacter extends MonoBehaviour {
  constructor() {
    super(); this.mode = 'ThirdPerson'; this.moveSpeed = 6; this.sprintSpeed = 9; this.jumpHeight = 1.4; this.gravity = -22; this.turnSpeed = 12; this.canJump = true; this.doubleJump = false;
    this.autoCamera = true; this.touchControls = 'Auto'; this.jumpSound = null; this.lookSensitivity = 1;
    this.$vel = V(); this.$vy = 0; this.$speed = 0; this.$jumps = 0; this.aiming = false; this.$dead = false; this.$yaw = 0;
  }
  Awake() { this.cc = this.GetComponent(CharacterController); this.anim = this.GetComponentInChildren(Animator); this.health = this.GetComponent(Health); }
  Start() {
    if (this.gameObject.tag === 'Untagged') this.gameObject.tag = 'Player';
    this.$yaw = this.transform.eulerAngles.y; Gravity.respawnPoint ||= this.transform.position.clone(); Gravity.respawnRot ||= this.transform.rotation.clone();
    if (this.health) this.health.$on('died', () => { this.$dead = true; this.trig('Die'); }), this.health.$on('respawned', () => { this.$dead = false; });
    if (this.autoCamera) this.setupCamera();
    this.setupTouch();
  }
  setupCamera() {
    const cam = Camera.main; if (!cam) return; let f = cam.GetComponent(FollowCamera);
    if (!f) { f = cam.gameObject.AddComponent(FollowCamera); f.target = this.transform; f.mode = 'Auto'; }
    else if (!f.target) f.target = this.transform;
  }
  setupTouch() {
    const want = this.touchControls === 'Always' || (this.touchControls === 'Auto' && isTouch()); if (!want) return;
    const eng = this.$engine; if (!eng || !eng.overlay || (eng.settings.mobileControls && eng.settings.mobileControls.enabled)) return;
    const gun = this.GetComponentInChildren(Gun); const buttons = [];
    if (gun) buttons.push({ label: 'FIRE', key: 'Mouse0', button: 'Fire1' }, { label: 'R', key: 'R' });
    if (this.canJump) buttons.push({ label: 'JUMP', key: 'Space' });
    const look = this.mode === 'ThirdPerson' || this.mode === 'FirstPerson';
    this.$controls = createMobileControls(eng.overlay, { joystick: true, look, lookSensitivity: 0.16 * this.lookSensitivity, buttons });
  }
  OnDestroy() { if (this.$controls) { this.$controls.destroy(); this.$controls = null; } }
  OnDisable() { if (this.$controls) { this.$controls.destroy(); this.$controls = null; } }
  OnEnable() { if (this.$started && !this.$controls) this.setupTouch(); }
  set(n, v) { const a = this.anim; if (a && a.HasParameter && a.HasParameter(n)) { if (typeof v === 'boolean') a.SetBool(n, v); else a.SetFloat(n, v); } }
  trig(n) { const a = this.anim; if (a && a.HasParameter && a.HasParameter(n)) a.SetTrigger(n); }
  get grounded() { return !!(this.cc && this.cc.isGrounded) || this.$groundHit; }
  Update() {
    const dt = Time.deltaTime; if (!this.cc || dt <= 0) return;
    let h = this.$dead ? 0 : Input.GetAxisRaw('Horizontal'), v = this.$dead ? 0 : Input.GetAxisRaw('Vertical');
    const mag = Math.min(1, Math.hypot(h, v)); const sprint = Input.GetKey('LeftShift');
    const cam = Camera.main; let dir = V();
    const camYaw = cam ? cam.transform.eulerAngles.y : this.$yaw;
    if (this.mode === 'FirstPerson') {
      const look = FollowCamera.lookDelta(this.lookSensitivity); this.$yaw += look.x; this.transform.rotation = Quaternion.Euler(0, this.$yaw, 0);
      dir = add(mul(this.transform.forward, v), mul(this.transform.right, h));
    } else if (this.mode === 'SideScroller') { dir = V(h, 0, 0); if (Math.abs(v) > 0.5 && !this.canJump) dir.z = v; }
    else if (this.mode === 'TopDown') dir = V(h, 0, v);
    else { const q = Quaternion.Euler(0, camYaw, 0); dir = add(mul(qm(q, V(0, 0, 1)), v), mul(qm(q, V(1, 0, 0)), h)); }
    if (dir.sqrMagnitude > 1) dir = dir.normalized;
    const target = (sprint ? this.sprintSpeed : this.moveSpeed) * mag;
    this.$speed = Mathf.Lerp(this.$speed, target, 1 - Math.exp(-12 * dt));
    // face the move direction, or the camera when aiming
    if (this.mode !== 'FirstPerson') {
      let face = null;
      if (this.aiming && cam && this.mode === 'ThirdPerson') face = camYaw;
      else if (dir.sqrMagnitude > 0.01) face = Math.atan2(dir.x, dir.z) * Mathf.Rad2Deg;
      if (face !== null) { const cur = this.transform.eulerAngles.y; const y = Mathf.LerpAngle(cur, face, 1 - Math.exp(-this.turnSpeed * dt)); this.transform.rotation = Quaternion.Euler(0, y, 0); }
    }
    // ground and jump
    const grounded = this.grounded;
    if (grounded) { this.$jumps = 0; if (this.$vy < 0) this.$vy = -2; }
    if (!this.$dead && this.canJump && Input.GetButtonDown('Jump') && (grounded || (this.doubleJump && this.$jumps < 2))) {
      this.$vy = Math.sqrt(this.jumpHeight * -2 * this.gravity); this.$jumps = grounded ? 1 : this.$jumps + 1; this.trig('Jump'); Gravity.sound(this.jumpSound, this.transform.position, 0.8);
    }
    this.$vy += this.gravity * dt; if (this.$vy < -50) this.$vy = -50;
    let motion = add(mul(dir.sqrMagnitude > 0 ? dir.normalized : V(), this.$speed * dt), V(0, this.$vy * dt, 0));
    if (this.$launch) { motion = add(motion, mul(this.$launch, dt)); this.$launch = mul(this.$launch, Math.max(0, 1 - 3 * dt)); if (this.$launch.sqrMagnitude < 0.05) this.$launch = null; }
    // ride moving platforms
    // ride moving platforms: follow how far the platform moved since our last frame (works at any frame rate)
    const plat = this.platformBelow(); if (plat && plat === this.$plat && this.$platPos) motion = add(motion, sub(plat.transform.position, this.$platPos));
    this.$plat = plat; this.$platPos = plat ? plat.transform.position.clone() : null;
    this.cc.Move(motion);
    if (this.mode === 'SideScroller') { const p = this.transform.position; if (Math.abs(p.z - (this.$z0 ??= p.z)) > 0.001) { p.z = this.$z0; this.transform.position = p; } }
    // animation values (Speed 0..1, MoveX/MoveZ in local space, Grounded)
    const local = this.transform.InverseTransformDirection(mul(dir, this.$speed / Math.max(0.01, this.moveSpeed)));
    this.set('Speed', this.$speed / Math.max(0.01, this.moveSpeed)); this.set('MoveX', local.x); this.set('MoveZ', local.z); this.set('Grounded', grounded);
    if (this.transform.position.y < -50 && this.health) this.health.Kill();
  }
  platformBelow() {
    this.$groundHit = false; const ph = this.$engine && this.$engine.physics; if (!ph) return null;
    // ignore the player's own capsule and trigger zones (checkpoints, pickups)
    const h = ph.raycast(add(this.transform.position, V(0, 0.3, 0)), V(0, -1, 0), 0.5, -5, this.gameObject, null, 1);
    if (!h) return null; this.$groundHit = this.$vy <= 0; return h.collider ? h.collider.GetComponentInParent(Mover) : null;
  }
  // jump pads and knockback
  Launch(v) { this.$vy = Math.max(this.$vy, v.y); this.$launch = V(v.x, 0, v.z); }
  Teleport(pos, rot) { if (this.cc) this.cc.enabled = false; this.transform.position = pos; if (rot) { this.transform.rotation = rot; this.$yaw = rot.eulerAngles.y; } this.$vy = 0; if (this.cc) this.cc.enabled = true; }
}
nocode(PlayerCharacter, 'PlayerCharacter', 'Player Character', {
  cat: 'Characters', icon: 'player', require: ['CharacterController'], desc: 'Moves with the joystick or WASD, jumps, and sets up the camera and touch controls by itself.',
  fields: [
    ['mode', 'enum', 'View', E(['ThirdPerson', 'FirstPerson', 'SideScroller', 'TopDown'], ['Third Person', 'First Person', 'Side Scroller (2.5D)', 'Top Down'])],
    ['moveSpeed', 'float', 'Move Speed', { min: 0 }], ['sprintSpeed', 'float', 'Sprint Speed (Shift)', { min: 0 }], ['turnSpeed', 'float', 'Turn Speed', { min: 0 }],
    ['canJump', 'bool', 'Can Jump'], ['jumpHeight', 'float', 'Jump Height', { min: 0 }], ['doubleJump', 'bool', 'Double Jump'], ['gravity', 'float', 'Gravity'],
    ['autoCamera', 'bool', 'Set Up Camera'], ['touchControls', 'enum', 'Touch Controls', E(['Auto', 'Always', 'Never'], ['Auto (phones)', 'Always', 'Never'])], ['lookSensitivity', 'float', 'Look Sensitivity', { range: [0.1, 3] }],
    ['jumpSound', 'AudioClip', 'Jump Sound'],
  ],
});

/* ================================================================== Follow Camera */
export class FollowCamera extends MonoBehaviour {
  constructor() {
    super(); this.target = null; this.mode = 'Auto'; this.distance = 4.5; this.height = 1.6; this.shoulder = 0.6; this.sensitivity = 1; this.minPitch = -35; this.maxPitch = 70; this.smooth = 14; this.avoidWalls = true;
    this.sideDistance = 12; this.topHeight = 14; this.topAngle = 62; this.fov = 60;
    this.$yaw = 0; this.$pitch = 12; this.$shake = 0; this.$shakeT = 0; this.$kick = 0;
  }
  // Mouse X / Mouse Y: dragging with the mouse, or on the look area of the touch controls
  static lookDelta(sens = 1) { return new Vector2(Input.GetAxis('Mouse X') * 2.2 * sens, Input.GetAxis('Mouse Y') * 2.2 * sens); }
  get resolved() {
    if (this.mode !== 'Auto') return this.mode;
    const pc = this.target && this.target.GetComponent(PlayerCharacter); return pc ? pc.mode : 'ThirdPerson';
  }
  Start() {
    if (!this.target) { const p = Gravity.player(); if (p) this.target = p.transform; }
    if (this.target) this.$yaw = this.target.eulerAngles.y;
    const cam = this.GetComponent(Camera); if (cam) cam.fieldOfView = this.fov;
  }
  Shake(amount = 0.3, time = 0.25) { this.$shake = Math.max(this.$shake, amount); this.$shakeT = Math.max(this.$shakeT, time); }
  Kick(deg = 1) { this.$kick += deg; }
  AimRay() { return { origin: this.transform.position, direction: this.transform.forward }; }
  LateUpdate() {
    const t = this.target; if (!t || t.gameObject.$destroyed) { const p = Gravity.player(); if (p) this.target = p.transform; return; }
    const dt = Time.deltaTime; const mode = this.resolved; const pc = t.GetComponent(PlayerCharacter);
    let pos, rot;
    if (mode === 'FirstPerson') {
      const look = FollowCamera.lookDelta(this.sensitivity); this.$pitch = Mathf.Clamp(this.$pitch - look.y, -80, 80);
      pos = add(t.position, V(0, this.height, 0)); rot = Quaternion.Euler(this.$pitch - this.$kick, t.eulerAngles.y, 0);
      for (const r of t.GetComponentsInChildren(Renderer)) if (r.gameObject !== this.gameObject && !r.$fpHidden) { r.$fpHidden = true; r.shadowsOnly = true; }
    } else if (mode === 'SideScroller') {
      pos = add(t.position, V(0, this.height + 1.2, -this.sideDistance)); rot = Quaternion.Euler(6, 0, 0);
    } else if (mode === 'TopDown') {
      const a = this.topAngle * Mathf.Deg2Rad; pos = add(t.position, V(0, this.topHeight, -this.topHeight / Math.tan(a))); rot = Quaternion.Euler(this.topAngle, 0, 0);
    } else if (mode === 'Fixed') { pos = this.transform.position; rot = Quaternion.LookRotation(sub(add(t.position, V(0, 1, 0)), pos)); }
    else {
      const look = FollowCamera.lookDelta(this.sensitivity); this.$yaw += look.x; this.$pitch = Mathf.Clamp(this.$pitch - look.y, this.minPitch, this.maxPitch);
      // drift behind the character while running and not looking
      if (look.x === 0 && pc && pc.$speed > 0.5 && !pc.aiming && !Input.GetMouseButton(1)) this.$yaw = Mathf.LerpAngle(this.$yaw, t.eulerAngles.y, 1 - Math.exp(-0.8 * dt));
      rot = Quaternion.Euler(this.$pitch - this.$kick, this.$yaw, 0);
      const aim = pc && pc.aiming ? 0.55 : 1;
      const pivot = add(add(t.position, V(0, this.height, 0)), qm(rot, V(this.shoulder * (pc && pc.aiming ? 1.25 : 1), 0, 0)));
      let d = this.distance * aim;
      if (this.avoidWalls) { const o = outHit(); const back = qm(rot, V(0, 0, -1)); if (Physics.SphereCast(pivot, 0.25, back, o.r, d, 1) && o.hit && o.hit.collider && !o.hit.collider.transform.IsChildOf(t)) d = Math.max(0.6, o.hit.distance - 0.1); }
      pos = add(pivot, qm(rot, V(0, 0, -d)));
    }
    this.$kick = Mathf.Lerp(this.$kick, 0, 1 - Math.exp(-10 * dt));
    if (this.$shakeT > 0) { this.$shakeT -= dt; const s = this.$shake * Math.max(0, this.$shakeT) * 4; pos = add(pos, V((Math.random() - 0.5) * s, (Math.random() - 0.5) * s, 0)); if (this.$shakeT <= 0) this.$shake = 0; }
    const k = mode === 'ThirdPerson' || mode === 'FirstPerson' ? 1 : 1 - Math.exp(-this.smooth * dt);
    this.transform.position = Vector3.Lerp(this.transform.position, pos, mode === 'FirstPerson' ? 1 : k);
    this.transform.rotation = rot;
  }
}
nocode(FollowCamera, 'FollowCamera', 'Follow Camera', {
  cat: 'Characters', icon: 'camera', desc: 'Follows the player: over the shoulder, first person, side view or from above. Drag on the right side of the screen to look around.',
  fields: [
    ['target', 'Transform', 'Target (empty = Player)'], ['mode', 'enum', 'View', E(['Auto', 'ThirdPerson', 'FirstPerson', 'SideScroller', 'TopDown', 'Fixed'], ['Auto (from the player)', 'Third Person', 'First Person', 'Side Scroller', 'Top Down', 'Fixed (look at)'])],
    ['distance', 'float', 'Distance', { min: 0.5 }], ['height', 'float', 'Height'], ['shoulder', 'float', 'Shoulder Offset'], ['sensitivity', 'float', 'Look Sensitivity', { range: [0.1, 3] }],
    ['minPitch', 'float', 'Look Down Limit'], ['maxPitch', 'float', 'Look Up Limit'], ['avoidWalls', 'bool', 'Avoid Walls'], ['fov', 'float', 'Field Of View', { range: [30, 100] }],
    ['sideDistance', 'float', 'Side View Distance'], ['topHeight', 'float', 'Top Down Height'], ['topAngle', 'float', 'Top Down Angle', { range: [30, 90] }],
  ],
});

/* ================================================================== Health */
export class Health extends MonoBehaviour {
  constructor() {
    super(); this.maxHealth = 100; this.regenPerSecond = 0; this.invulnerableTime = 0.1; this.whenDead = 'Destroy'; this.destroyDelay = 0; this.deathEffect = null; this.hurtSound = null; this.deathSound = null;
    this.scoreOnDeath = 0; this.scoreVariable = 'Score'; this.dropOnDeath = []; this.dropChance = 0.35; this.flashOnHit = true;
    this.current = 100; this.$last = -99; this.$dead = false; this.$ev = {};
  }
  get IsDead() { return this.$dead; } get Current() { return this.current; } get Fraction() { return this.maxHealth > 0 ? this.current / this.maxHealth : 0; }
  $on(ev, f) { (this.$ev[ev] ||= []).push(f); }
  $emit(ev, ...a) { for (const f of this.$ev[ev] || []) { try { f(...a); } catch (e) { console.error(e); } } const ve = this.GetComponent(VisualEvents); if (ve) ve.$onHealth(ev, a[0]); }
  Awake() { this.current = this.maxHealth; }
  Update() { if (this.regenPerSecond > 0 && !this.$dead && this.current < this.maxHealth && Time.time - this.$last > 2) this.current = Math.min(this.maxHealth, this.current + this.regenPerSecond * Time.deltaTime); }
  TakeDamage(amount, point, normal, from) {
    if (this.$dead || amount <= 0 || Time.time - this.$last < this.invulnerableTime) return;
    this.$last = Time.time; this.current = Math.max(0, this.current - amount);
    Gravity.sound(this.hurtSound, this.transform.position, 0.8); if (this.flashOnHit) this.flash();
    const anim = this.GetComponentInChildren(Animator); if (anim && anim.HasParameter && anim.HasParameter('Hit') && this.current > 0) anim.SetTrigger('Hit');
    if (this.gameObject.CompareTag('Player')) { Gravity.vibrate(30); const fc = Camera.main && Camera.main.GetComponent(FollowCamera); if (fc) fc.Shake(0.12, 0.2); }
    this.$emit('damaged', amount, from);
    if (this.current <= 0) this.Die(from);
  }
  Heal(n) { if (this.$dead) return; this.current = Math.min(this.maxHealth, this.current + n); this.$emit('healed', n); }
  Kill() { if (!this.$dead) { this.current = 0; this.Die(); } }
  Die(from) {
    if (this.$dead) return; this.$dead = true; this.current = 0;
    Gravity.sound(this.deathSound, this.transform.position, 1);
    if (this.deathEffect) Gravity.spawn(this.deathEffect, add(this.transform.position, V(0, 1, 0)), Quaternion.identity, 4);
    if (this.scoreOnDeath) GameVariables.add(this.scoreVariable || 'Score', this.scoreOnDeath);
    const drops = (this.dropOnDeath || []).filter(Boolean); if (drops.length && Random.value < this.dropChance) Gravity.spawn(drops[Random.Range(0, drops.length)], add(this.transform.position, V(0, 0.6, 0)), Quaternion.identity);
    const anim = this.GetComponentInChildren(Animator); if (anim && anim.HasParameter && anim.HasParameter('Die')) anim.SetTrigger('Die');
    this.$emit('died', from);
    const isPlayer = this.gameObject.CompareTag('Player');
    switch (this.whenDead) {
      case 'Respawn': this.StartCoroutine(this.respawnLater()); break;
      case 'GameOver': if (GameManager.instance) GameManager.instance.$playerDied(this); else this.StartCoroutine(this.restartLater()); break;
      case 'RestartScene': this.StartCoroutine(this.restartLater()); break;
      case 'Destroy': for (const c of this.GetComponentsInChildren(Collider)) c.enabled = false; UObject.Destroy(this.gameObject, Math.max(0, this.destroyDelay)); break;
    }
    if (isPlayer && this.whenDead !== 'GameOver' && this.whenDead !== 'Respawn' && GameManager.instance) GameManager.instance.$playerDied(this);
  }
  *respawnLater() { yield new WaitForSeconds(1.2); if (GameManager.instance && !GameManager.instance.$canRespawn()) { GameManager.instance.Lose(); return; } this.Respawn(); }
  *restartLater() { yield new WaitForSeconds(1.5); Gravity.restart(); }
  Respawn() {
    this.$dead = false; this.current = this.maxHealth; this.$last = Time.time; const pc = this.GetComponent(PlayerCharacter);
    const p = Gravity.respawnPoint || this.transform.position; if (pc) pc.Teleport(p, Gravity.respawnRot); else this.transform.position = p;
    const anim = this.GetComponentInChildren(Animator); if (anim) { anim.Rebind && anim.Rebind(); anim.Play && anim.Play('Locomotion'); }
    this.$emit('respawned');
  }
  flash() {
    const rs = this.GetComponentsInChildren(Renderer); const t0 = Time.time;
    for (const r of rs) { const m = r.material; if (!m || m.$flash) continue; const c = m.color.clone(); m.$flash = true; m.color = new Color(1, 0.35, 0.3, c.a); setTimeout(() => { try { m.color = c; m.$flash = false; } catch {} }, 90); }
    void t0;
  }
}
nocode(Health, 'Health', 'Health', {
  cat: 'Combat', icon: 'health', desc: 'Lets the object take damage and die. Choose what happens when it dies: disappear, respawn at the last checkpoint, or game over.',
  fields: [
    ['maxHealth', 'float', 'Max Health', { min: 1 }], ['regenPerSecond', 'float', 'Regenerate Per Second', { min: 0 }], ['invulnerableTime', 'float', 'Invulnerable After Hit', { min: 0 }],
    ['whenDead', 'enum', 'When It Dies', E(['Destroy', 'Respawn', 'GameOver', 'RestartScene', 'Nothing'], ['Disappear', 'Respawn at Checkpoint', 'Game Over (Game Rules)', 'Restart Level', 'Nothing'])],
    ['destroyDelay', 'float', 'Disappear After (s)', { min: 0 }], ['deathEffect', 'GameObject', 'Death Effect'], ['hurtSound', 'AudioClip', 'Hurt Sound'], ['deathSound', 'AudioClip', 'Death Sound'],
    ['scoreOnDeath', 'int', 'Points When Killed'], ['scoreVariable', 'GameVar', 'Add Points To'], ['dropOnDeath', 'GameObject[]', 'Drop On Death'], ['dropChance', 'float', 'Drop Chance', { range: [0, 1] }], ['flashOnHit', 'bool', 'Flash When Hit'],
  ],
});

/* ================================================================== Gun */
export class Gun extends MonoBehaviour {
  constructor() {
    super(); this.trigger = 'FireButton'; this.damage = 20; this.fireRate = 8; this.range = 100; this.spread = 1; this.magazineSize = 30; this.reserveAmmo = 150; this.reloadTime = 1.3;
    this.shootMode = 'Hitscan'; this.projectile = null; this.projectileSpeed = 40; this.muzzle = null; this.targetTag = 'Enemy'; this.aimAssist = true;
    this.shotSound = null; this.reloadSound = null; this.emptySound = null; this.impactEffect = null; this.muzzleFlash = null; this.tracer = true; this.tracerColor = new Color(1, 0.85, 0.45, 1); this.recoil = 0.8;
    this.ammo = 30; this.reserve = 150; this.$next = 0; this.$reloading = false;
  }
  get IsReloading() { return this.$reloading; }
  Awake() { this.ammo = this.magazineSize; this.reserve = this.reserveAmmo; this.owner = this.GetComponentInParent(PlayerCharacter); this.ownerRoot = rootOf(this.gameObject); }
  Update() {
    if (!this.owner) this.owner = this.GetComponentInParent(PlayerCharacter);
    const pc = this.owner; const dead = pc && pc.$dead; if (dead) { if (pc) pc.aiming = false; return; }
    let want = false;
    if (this.trigger === 'FireButton') {
      want = Input.GetButton('Fire1') && !(pointerOverUI() && Input.touchCount === 0 && !Input.GetButton('Fire1'));
      if (Input.GetKeyDown('R')) this.Reload();
      if (pc) pc.aiming = want || Input.GetMouseButton(1);
    } else if (this.trigger === 'Auto') { const t = this.findTarget(this.range); want = !!t; if (t) this.$autoTarget = t; }
    if (want) this.TryShoot();
  }
  findTarget(range) {
    let best = null, bd = range; const from = this.muzzleT().position;
    for (const go of GameObject.FindGameObjectsWithTag(this.targetTag || 'Enemy')) { const h = go.GetComponent(Health); if (h && h.IsDead) continue; const p = add(go.transform.position, V(0, 1, 0)); const d = Vector3.Distance(from, p); if (d < bd && !Physics.Linecast(from, p, 1)) { bd = d; best = go; } }
    return best;
  }
  muzzleT() { return this.muzzle || this.transform; }
  Reload() { if (this.$reloading || this.magazineSize <= 0 || this.ammo >= this.magazineSize || this.reserve <= 0) return; this.StartCoroutine(this.reloadRoutine()); }
  *reloadRoutine() { this.$reloading = true; Gravity.sound(this.reloadSound, this.transform.position, 0.9); yield new WaitForSeconds(this.reloadTime); const n = Math.min(this.magazineSize - this.ammo, this.reserve); this.ammo += n; this.reserve -= n; this.$reloading = false; }
  AddAmmo(n) { if (this.magazineSize <= 0) return; this.reserve += n; }
  TryShoot() {
    if (Time.time < this.$next || this.$reloading) return false;
    if (this.magazineSize > 0 && this.ammo <= 0) { this.$next = Time.time + 0.3; if (this.reserve > 0) this.Reload(); else Gravity.sound(this.emptySound, this.transform.position, 0.7); return false; }
    // the player must face where the camera looks before the shot goes out
    const pc = this.owner; if (pc && pc.mode === 'ThirdPerson' && Camera.main) { const d = Mathf.DeltaAngle(pc.transform.eulerAngles.y, Camera.main.transform.eulerAngles.y); if (Math.abs(d) > 30) return false; }
    this.$next = Time.time + 1 / Math.max(0.1, this.fireRate); if (this.magazineSize > 0) this.ammo--;
    this.Shoot(); return true;
  }
  aimPoint() {
    const pc = this.owner; const cam = Camera.main; const m = this.muzzleT();
    if (this.trigger === 'Auto' && this.$autoTarget && !this.$autoTarget.$destroyed) return add(this.$autoTarget.transform.position, V(0, 1, 0));
    if (pc && cam && (pc.mode === 'ThirdPerson' || pc.mode === 'FirstPerson')) {
      const o = outHit(); const origin = add(cam.transform.position, mul(cam.transform.forward, 1)); let p = add(origin, mul(cam.transform.forward, this.range));
      if (Physics.Raycast(origin, cam.transform.forward, o.r, this.range, -5) && o.hit && !o.hit.collider.transform.IsChildOf(this.ownerRoot.transform)) p = o.hit.point;
      // aim assist on phones: pull the shot toward an enemy near the crosshair
      if (this.aimAssist && isTouch()) { const t = this.findTarget(this.range); if (t) { const tp = add(t.transform.position, V(0, 1.1, 0)); const a = Vector3.Angle(cam.transform.forward, sub(tp, cam.transform.position)); if (a < 6) p = tp; } }
      return p;
    }
    const f = pc ? pc.transform.forward : m.forward; return add(m.position, mul(f, this.range));
  }
  Shoot() {
    const m = this.muzzleT(); const from = m.position; const target = this.aimPoint();
    let dir = sub(target, from).normalized; const s = (this.spread || 0) * (this.owner && this.owner.aiming ? 0.4 : 1);
    if (s > 0) dir = qm(qm(Quaternion.LookRotation(dir), Quaternion.Euler(Random.Range(-s, s), Random.Range(-s, s), 0)), V(0, 0, 1));
    Gravity.sound(this.shotSound, from, 0.9);
    if (this.muzzleFlash) Gravity.spawn(this.muzzleFlash, from, Quaternion.LookRotation(dir), 0.3);
    const fc = this.owner && Camera.main && Camera.main.GetComponent(FollowCamera); if (fc && this.recoil) fc.Kick(this.recoil);
    const anim = this.owner && this.owner.anim; if (anim && anim.HasParameter && anim.HasParameter('Shoot')) anim.SetTrigger('Shoot');
    if (this.shootMode === 'Projectile' && this.projectile) {
      const go = Gravity.spawn(this.projectile, from, Quaternion.LookRotation(dir)); const p = go && (go instanceof GameObject ? go : go.gameObject).GetComponent(Projectile);
      if (p) { p.speed = this.projectileSpeed || p.speed; p.damage = this.damage; p.$owner = this.ownerRoot; }
      return;
    }
    fireHitscan(from, dir, this.range, this.damage, this.ownerRoot, this.impactEffect, this.tracer ? this.tracerColor : null);
  }
}
// a bullet that hits at once: damage, impact effect and a short tracer line
export function fireHitscan(from, dir, range, damage, owner, impact, tracerColor) {
  const o = outHit(); let end = add(from, mul(dir, range)); let hitGo = null;
  const hits = Physics.RaycastAll(from, dir, range, -5).sort((a, b) => a.distance - b.distance);
  for (const h of hits) { if (owner && h.collider.transform.IsChildOf(owner.transform)) continue; if (h.collider.isTrigger) continue; end = h.point; hitGo = h.collider.gameObject; o.r.v = h; break; }
  if (hitGo) {
    Gravity.damage(hitGo, damage, end, o.hit ? o.hit.normal : V(0, 1, 0), owner);
    const rb = hitGo.GetComponentInParent(Rigidbody); if (rb && !rb.isKinematic) try { rb.AddForceAtPosition ? rb.AddForceAtPosition(mul(dir, damage * 0.4), end, 1) : rb.AddForce(mul(dir, damage * 0.4), 1); } catch {}
    if (impact) Gravity.spawn(impact, add(end, mul(o.hit ? o.hit.normal : V(0, 1, 0), 0.03)), Quaternion.LookRotation(o.hit ? o.hit.normal : V(0, 1, 0)), 1.5);
  }
  if (tracerColor) drawTracer(from, end, tracerColor);
  return hitGo;
}
function drawTracer(a, b, color) {
  const eng = Gravity.$eng; if (!eng) return;
  const go = new GameObject('Tracer'); go.$hideInHierarchy = true; const lr = go.AddComponent(ComponentTypes.get('LineRenderer'));
  lr.useWorldSpace = true; lr.positionCount = 2; lr.SetPosition(0, a); lr.SetPosition(1, b); lr.startWidth = 0.02; lr.endWidth = 0.045; lr.startColor = color; lr.endColor = color;
  UObject.Destroy(go, 0.05);
}
nocode(Gun, 'Gun', 'Gun', {
  cat: 'Combat', icon: 'gun', desc: 'Shoots when you hold the Fire button (or by itself at targets). Put it on the player, a weapon model in the hand, or a turret.',
  fields: [
    ['trigger', 'enum', 'Shoots', E(['FireButton', 'Auto'], ['When Fire is held', 'By itself at targets in range'])], ['damage', 'float', 'Damage', { min: 0 }], ['fireRate', 'float', 'Shots Per Second', { min: 0.1 }],
    ['range', 'float', 'Range', { min: 1 }], ['spread', 'float', 'Spread (degrees)', { range: [0, 15] }], ['magazineSize', 'int', 'Magazine (0 = no reload)', { min: 0 }], ['reserveAmmo', 'int', 'Spare Ammo', { min: 0 }], ['reloadTime', 'float', 'Reload Time', { min: 0 }],
    ['shootMode', 'enum', 'Bullets', E(['Hitscan', 'Projectile'], ['Instant (hitscan)', 'Projectile prefab'])], ['projectile', 'GameObject', 'Projectile Prefab'], ['projectileSpeed', 'float', 'Projectile Speed'],
    ['muzzle', 'Transform', 'Muzzle (shots start here)'], ['targetTag', 'Tag', 'Target Tag'], ['aimAssist', 'bool', 'Aim Assist on Phones'],
    ['shotSound', 'AudioClip', 'Shot Sound'], ['reloadSound', 'AudioClip', 'Reload Sound'], ['emptySound', 'AudioClip', 'Empty Sound'], ['impactEffect', 'GameObject', 'Impact Effect'], ['muzzleFlash', 'GameObject', 'Muzzle Flash'],
    ['tracer', 'bool', 'Bullet Tracer'], ['tracerColor', 'Color', 'Tracer Color'], ['recoil', 'float', 'Camera Kick'],
  ],
});

/* ================================================================== Projectile */
export class Projectile extends MonoBehaviour {
  constructor() { super(); this.speed = 30; this.damage = 25; this.lifetime = 4; this.gravity = 0; this.damageTag = 'Any'; this.explosionRadius = 0; this.hitEffect = null; this.hitSound = null; this.$vy = 0; this.$owner = null; }
  Start() { UObject.Destroy(this.gameObject, this.lifetime); }
  Update() {
    const dt = Time.deltaTime; this.$vy += this.gravity * dt; const step = add(mul(this.transform.forward, this.speed * dt), V(0, this.$vy * dt, 0)); const d = step.magnitude; if (d <= 0) return;
    const hits = Physics.RaycastAll(this.transform.position, step.normalized, d, -5).sort((a, b) => a.distance - b.distance);
    for (const h of hits) {
      if (h.collider.transform.IsChildOf(this.transform) || (this.$owner && h.collider.transform.IsChildOf(this.$owner.transform)) || h.collider.isTrigger) continue;
      this.hit(h.collider.gameObject, h.point, h.normal); return;
    }
    this.transform.position = add(this.transform.position, step);
  }
  hit(go, point, normal) {
    if (this.explosionRadius > 0) { for (const c of Physics.OverlapSphere(point, this.explosionRadius)) { if (this.ok(c.gameObject)) Gravity.damage(c.gameObject, this.damage, point, normal, this.$owner); } }
    else if (this.ok(go)) Gravity.damage(go, this.damage, point, normal, this.$owner);
    if (this.hitEffect) Gravity.spawn(this.hitEffect, point, Quaternion.LookRotation(normal), 2);
    Gravity.sound(this.hitSound, point, 1);
    if (this.explosionRadius > 0) { const fc = Camera.main && Camera.main.GetComponent(FollowCamera); if (fc) fc.Shake(0.3, 0.3); }
    UObject.Destroy(this.gameObject);
  }
  ok(go) { if (this.damageTag === 'Any' || !this.damageTag) return true; const r = rootOf(go); return go.CompareTag(this.damageTag) || r.CompareTag(this.damageTag); }
}
nocode(Projectile, 'Projectile', 'Projectile', {
  cat: 'Combat', icon: 'projectile', desc: 'Flies forward and damages what it hits: bullets, arrows, fireballs, rockets (with an explosion radius).',
  fields: [['speed', 'float', 'Speed'], ['damage', 'float', 'Damage'], ['lifetime', 'float', 'Lifetime'], ['gravity', 'float', 'Gravity (arc)'], ['damageTag', 'Tag', 'Damages', { any: true }], ['explosionRadius', 'float', 'Explosion Radius', { min: 0 }], ['hitEffect', 'GameObject', 'Hit Effect'], ['hitSound', 'AudioClip', 'Hit Sound']],
});

/* ================================================================== Damage On Touch */
export class DamageOnTouch extends MonoBehaviour {
  constructor() { super(); this.damage = 10; this.targetTag = 'Player'; this.repeatEvery = 1; this.killInstantly = false; this.knockback = 6; this.destroySelf = false; this.sound = null; this.$inside = new Map(); }
  match(go) { const r = rootOf(go); return !this.targetTag || this.targetTag === 'Any' || go.CompareTag(this.targetTag) || r.CompareTag(this.targetTag); }
  hurt(go) {
    const r = rootOf(go); const h = r.GetComponentInChildren(Health) || go.GetComponentInParent(Health); if (!h || h.IsDead) return;
    if (this.killInstantly) h.Kill(); else h.TakeDamage(this.damage, go.transform.position, V(0, 1, 0), this.gameObject);
    Gravity.sound(this.sound, go.transform.position, 0.9);
    const pc = r.GetComponent(PlayerCharacter); if (pc && this.knockback > 0) { const d = flat(sub(r.transform.position, this.transform.position)); const n = d.sqrMagnitude > 0.001 ? d.normalized : r.transform.forward; pc.Launch(add(mul(n, this.knockback), V(0, this.knockback * 0.6, 0))); }
    if (this.destroySelf) UObject.Destroy(this.gameObject);
  }
  OnTriggerEnter(c) { if (!this.match(c.gameObject)) return; this.hurt(c.gameObject); this.$inside.set(rootOf(c.gameObject), Time.time); }
  OnTriggerExit(c) { this.$inside.delete(rootOf(c.gameObject)); }
  OnCollisionEnter(col) { const go = col.gameObject || (col.collider && col.collider.gameObject); if (go && this.match(go)) this.hurt(go); }
  Update() {
    if (this.repeatEvery <= 0) return;
    for (const [go, t] of [...this.$inside]) { if (go.$destroyed) { this.$inside.delete(go); continue; } if (Time.time - t >= this.repeatEvery) { this.$inside.set(go, Time.time); this.hurt(go); } }
  }
}
nocode(DamageOnTouch, 'DamageOnTouch', 'Damage On Touch', {
  cat: 'Combat', icon: 'hazard', desc: 'Hurts what touches it: spikes, lava, saw blades, enemies. Use a trigger collider (Is Trigger) on this object.',
  fields: [['damage', 'float', 'Damage'], ['targetTag', 'Tag', 'Hurts', { any: true }], ['repeatEvery', 'float', 'Again Every (s) While Inside', { min: 0 }], ['killInstantly', 'bool', 'Kill Instantly'], ['knockback', 'float', 'Knockback'], ['destroySelf', 'bool', 'Disappear After Hit'], ['sound', 'AudioClip', 'Sound']],
});

/* ================================================================== Enemy AI */
export class EnemyAI extends MonoBehaviour {
  constructor() {
    super(); this.targetTag = 'Player'; this.behaviour = 'Chase'; this.detectRange = 20; this.giveUpRange = 35; this.moveSpeed = 3.5; this.patrolPoints = []; this.wanderRadius = 8;
    this.attack = 'Melee'; this.attackRange = 2; this.damage = 10; this.attacksPerSecond = 1; this.accuracy = 0.5; this.needsLineOfSight = true; this.attackSound = null; this.muzzle = null; this.tracerColor = new Color(1, 0.4, 0.3, 1);
    this.$state = 'Idle'; this.$next = 0; this.$pi = 0; this.$wander = null; this.$repath = 0; this.$home = null;
  }
  Awake() { this.agent = this.GetComponent(NavMeshAgent); this.anim = this.GetComponentInChildren(Animator); this.health = this.GetComponent(Health); }
  Start() {
    if (this.gameObject.tag === 'Untagged') this.gameObject.tag = 'Enemy';
    this.$home = this.transform.position.clone(); if (this.agent) { this.agent.speed = this.moveSpeed; this.agent.stoppingDistance = Math.max(0.2, (this.attack === 'Melee' ? this.attackRange : this.attackRange * 0.7) * 0.8); }
    if (this.health) this.health.$on('died', () => { this.$state = 'Dead'; if (this.agent) { this.agent.isStopped = true; this.agent.enabled = false; } });
  }
  target() { const go = this.targetTag === 'Player' ? Gravity.player() : GameObject.FindGameObjectWithTag(this.targetTag); if (!go) return null; const h = go.GetComponent(Health); return h && h.IsDead ? null : go; }
  sees(t) { if (!this.needsLineOfSight) return true; const eye = add(this.transform.position, V(0, 1.5, 0)); const p = add(t.transform.position, V(0, 1.2, 0)); const hits = Physics.RaycastAll(eye, sub(p, eye).normalized, Vector3.Distance(eye, p), 1); return !hits.some(h => !h.collider.isTrigger && !h.collider.transform.IsChildOf(this.transform) && !h.collider.transform.IsChildOf(t.transform)); }
  go(p) { if (this.agent && this.agent.enabled) { if (Time.time > this.$repath) { this.agent.SetDestination(p); this.$repath = Time.time + 0.35; } this.agent.isStopped = false; } else { const d = flat(sub(p, this.transform.position)); if (d.magnitude > 0.2) { this.transform.position = add(this.transform.position, mul(d.normalized, this.moveSpeed * Time.deltaTime)); this.face(p, 8); } } }
  stop() { if (this.agent && this.agent.enabled) this.agent.isStopped = true; }
  face(p, speed = 8) { const d = flat(sub(p, this.transform.position)); if (d.sqrMagnitude < 0.001) return; this.transform.rotation = Quaternion.Slerp(this.transform.rotation, Quaternion.LookRotation(d), 1 - Math.exp(-speed * Time.deltaTime)); }
  Update() {
    if (this.$state === 'Dead') return;
    const t = this.target(); const d = t ? Vector3.Distance(this.transform.position, t.transform.position) : Infinity;
    const hunting = this.$state === 'Chase' || this.$state === 'Attack';
    if (t && (d < this.detectRange || (hunting && d < this.giveUpRange)) && this.behaviour !== 'Patrol-Only' && (hunting || this.sees(t))) {
      const canAttack = d <= this.attackRange && (this.attack === 'Melee' || this.sees(t));
      if (canAttack || this.behaviour === 'Turret') { this.$state = 'Attack'; this.stop(); this.face(t.transform.position, 10); if (canAttack && Time.time >= this.$next) { this.$next = Time.time + 1 / Math.max(0.05, this.attacksPerSecond); this.doAttack(t); } }
      else if (this.behaviour !== 'Guard') { this.$state = 'Chase'; this.go(t.transform.position); }
    } else if (this.behaviour === 'Patrol' && this.patrolPoints && this.patrolPoints.filter(Boolean).length) {
      this.$state = 'Patrol'; const pts = this.patrolPoints.filter(Boolean); const p = pts[this.$pi % pts.length].position;
      if (Vector3.Distance(flat(this.transform.position), flat(p)) < 1) this.$pi++; else this.go(p);
    } else if (this.behaviour === 'Wander') {
      this.$state = 'Wander'; if (!this.$wander || Vector3.Distance(flat(this.transform.position), flat(this.$wander)) < 1 || Time.time > this.$wanderUntil) { const r = Random.insideUnitCircle; this.$wander = add(this.$home, V(r.x * this.wanderRadius, 0, r.y * this.wanderRadius)); this.$wanderUntil = Time.time + 6; } this.go(this.$wander);
    } else { this.$state = 'Idle'; this.stop(); }
    const speed = this.agent && this.agent.enabled ? this.agent.velocity.magnitude : (this.$state === 'Chase' ? this.moveSpeed : 0);
    if (this.anim && this.anim.HasParameter && this.anim.HasParameter('Speed')) this.anim.SetFloat('Speed', speed / Math.max(0.1, this.moveSpeed), 0.1, Time.deltaTime);
  }
  doAttack(t) {
    if (this.anim && this.anim.HasParameter) { if (this.anim.HasParameter('Attack')) this.anim.SetTrigger('Attack'); else if (this.anim.HasParameter('Shoot')) this.anim.SetTrigger('Shoot'); }
    Gravity.sound(this.attackSound, this.transform.position, 0.8);
    if (this.attack === 'Melee') { Gravity.damage(t, this.damage, t.transform.position, V(0, 1, 0), this.gameObject); return; }
    const from = this.muzzle ? this.muzzle.position : add(this.transform.position, add(V(0, 1.4, 0), mul(this.transform.forward, 0.6)));
    const aim = add(t.transform.position, V(0, 1.1, 0)); let dir = sub(aim, from).normalized;
    const miss = Random.value > this.accuracy; if (miss) dir = qm(qm(Quaternion.LookRotation(dir), Quaternion.Euler(Random.Range(-7, 7), Random.Range(-9, 9), 0)), V(0, 0, 1));
    fireHitscan(from, dir, this.attackRange * 1.5, this.damage, this.gameObject, null, this.tracerColor);
  }
}
nocode(EnemyAI, 'EnemyAI', 'Enemy AI', {
  cat: 'Characters', icon: 'enemy', require: ['NavMeshAgent'], desc: 'Finds its way to the player around walls (NavMesh), then hits or shoots. Can also patrol, wander, guard a spot or be a turret.',
  fields: [
    ['targetTag', 'Tag', 'Target'], ['behaviour', 'enum', 'Behaviour', E(['Chase', 'Patrol', 'Wander', 'Guard', 'Turret'], ['Chase when it sees the target', 'Patrol points, then chase', 'Wander around, then chase', 'Guard (stay, attack in range)', 'Turret (never moves)'])],
    ['detectRange', 'float', 'Sight Range'], ['giveUpRange', 'float', 'Give Up Range'], ['moveSpeed', 'float', 'Move Speed'], ['patrolPoints', 'Transform[]', 'Patrol Points'], ['wanderRadius', 'float', 'Wander Radius'],
    ['attack', 'enum', 'Attack', E(['Melee', 'Shoot'], ['Melee (hit up close)', 'Shoot'])], ['attackRange', 'float', 'Attack Range'], ['damage', 'float', 'Damage'], ['attacksPerSecond', 'float', 'Attacks Per Second'],
    ['accuracy', 'float', 'Accuracy', { range: [0, 1] }], ['needsLineOfSight', 'bool', 'Needs To See Target'], ['muzzle', 'Transform', 'Muzzle'], ['attackSound', 'AudioClip', 'Attack Sound'], ['tracerColor', 'Color', 'Tracer Color'],
  ],
});

/* ================================================================== Spawner */
export class Spawner extends MonoBehaviour {
  constructor() {
    super(); this.prefab = null; this.spawnPoints = []; this.interval = 3; this.maxAlive = 5; this.totalToSpawn = 0; this.startDelay = 1; this.waves = false; this.firstWave = 3; this.morePerWave = 2; this.timeBetweenWaves = 5;
    this.waveVariable = 'Wave'; this.minPlayerDistance = 8; this.spawnEffect = null; this.waveSound = null;
    this.$alive = []; this.$spawned = 0; this.$wave = 0; this.$left = 0; this.$t = 0; this.$pause = 0;
  }
  get Wave() { return this.$wave; }
  Start() { this.$t = this.startDelay; if (this.waves) this.$pause = this.startDelay; }
  points() { const p = (this.spawnPoints || []).filter(Boolean); return p.length ? p : [this.transform]; }
  pick() {
    const pl = Gravity.player(); const pts = this.points();
    const far = pts.filter(t => !pl || Vector3.Distance(t.position, pl.transform.position) >= this.minPlayerDistance); const list = far.length ? far : pts;
    return list[Random.Range(0, list.length)];
  }
  SpawnOne() {
    if (!this.prefab) return null; const t = this.pick(); const go = Gravity.spawn(this.prefab, t.position, t.rotation); if (!go) return null;
    const g = go instanceof GameObject ? go : go.gameObject; this.$alive.push(g); this.$spawned++;
    if (this.spawnEffect) Gravity.spawn(this.spawnEffect, t.position, Quaternion.identity, 2);
    return g;
  }
  Update() {
    this.$alive = this.$alive.filter(g => g && !g.$destroyed && !(g.GetComponent(Health) && g.GetComponent(Health).IsDead));
    const dt = Time.deltaTime;
    if (this.waves) {
      if (this.$left <= 0 && this.$alive.length === 0) {
        this.$pause -= dt; if (this.$pause > 0) return;
        this.$wave++; this.$left = this.firstWave + (this.$wave - 1) * this.morePerWave; this.$pause = this.timeBetweenWaves; this.$t = 0;
        if (this.waveVariable) GameVariables.set(this.waveVariable, this.$wave); Gravity.showMessage('WAVE ' + this.$wave, 2); Gravity.sound(this.waveSound, this.transform.position, 1); Gravity.broadcast('Wave Started', this.gameObject);
      }
      if (this.$left > 0 && this.$alive.length < this.maxAlive) { this.$t -= dt; if (this.$t <= 0) { this.$t = Math.max(0.2, this.interval * 0.5); if (this.SpawnOne()) this.$left--; } }
      return;
    }
    if (this.totalToSpawn > 0 && this.$spawned >= this.totalToSpawn) return;
    this.$t -= dt; if (this.$t <= 0) { this.$t = this.interval; if (this.$alive.length < this.maxAlive) this.SpawnOne(); }
  }
}
nocode(Spawner, 'Spawner', 'Spawner', {
  cat: 'Gameplay', icon: 'spawner', desc: 'Creates copies of a prefab (enemies, coins, cars ...) every few seconds, or in waves that get bigger.',
  fields: [
    ['prefab', 'GameObject', 'Prefab To Spawn'], ['spawnPoints', 'Transform[]', 'Spawn Points (empty = here)'], ['interval', 'float', 'Every (seconds)', { min: 0.1 }], ['maxAlive', 'int', 'Max At Once', { min: 1 }],
    ['totalToSpawn', 'int', 'Total (0 = no limit)', { min: 0 }], ['startDelay', 'float', 'Start After (s)', { min: 0 }], ['minPlayerDistance', 'float', 'Min Distance From Player'],
    ['waves', 'bool', 'Waves'], ['firstWave', 'int', 'First Wave Size'], ['morePerWave', 'int', 'More Each Wave'], ['timeBetweenWaves', 'float', 'Pause Between Waves'], ['waveVariable', 'GameVar', 'Wave Number In'], ['waveSound', 'AudioClip', 'Wave Sound'], ['spawnEffect', 'GameObject', 'Spawn Effect'],
  ],
});

/* ================================================================== Collectible */
export class Collectible extends MonoBehaviour {
  constructor() { super(); this.collectedBy = 'Player'; this.variable = 'Coins'; this.amount = 1; this.heal = 0; this.ammo = 0; this.sound = null; this.effect = null; this.spin = true; this.bob = true; this.magnetRange = 0; this.respawnAfter = 0; this.message = ''; this.$y = 0; this.$t = Math.random() * 6; this.$done = false; }
  Start() { this.$y = this.transform.localPosition.y; }
  Update() {
    const dt = Time.deltaTime; this.$t += dt;
    if (this.spin) this.transform.Rotate(0, 120 * dt, 0, 0);
    if (this.bob) { const p = this.transform.localPosition; p.y = this.$y + Math.sin(this.$t * 3) * 0.12; this.transform.localPosition = p; }
    if (this.magnetRange > 0) { const pl = Gravity.player(); if (pl) { const tp = add(pl.transform.position, V(0, 1, 0)); const d = Vector3.Distance(this.transform.position, tp); if (d < this.magnetRange) { this.bob = false; this.transform.position = Vector3.MoveTowards(this.transform.position, tp, (14 - d) * dt + 4 * dt); if (d < 0.6) this.Collect(pl); } } }
  }
  OnTriggerEnter(c) { const r = rootOf(c.gameObject); if (this.collectedBy && this.collectedBy !== 'Any' && !r.CompareTag(this.collectedBy) && !c.gameObject.CompareTag(this.collectedBy)) return; this.Collect(r); }
  Collect(by) {
    if (this.$done) return; this.$done = true;
    if (this.variable && this.amount) GameVariables.add(this.variable, this.amount);
    if (this.heal > 0) { const h = by.GetComponentInChildren(Health); if (h) h.Heal(this.heal); }
    if (this.ammo > 0) { const g = by.GetComponentInChildren(Gun); if (g) g.AddAmmo(this.ammo); }
    if (this.message) Gravity.showMessage(this.message, 2);
    Gravity.sound(this.sound, this.transform.position, 0.9); if (this.effect) Gravity.spawn(this.effect, this.transform.position, Quaternion.identity, 2);
    const ve = this.GetComponent(VisualEvents); if (ve) ve.$fire('collected', { other: by });
    Gravity.broadcast('Collected ' + this.gameObject.name.replace(/\s*\(\d+\)$|\(Clone\)/g, '').trim(), this.gameObject);
    if (this.respawnAfter > 0) { this.setShown(false); this.StartCoroutine(this.back()); } else UObject.Destroy(this.gameObject);
  }
  setShown(on) { for (const r of this.GetComponentsInChildren(Renderer)) r.enabled = on; for (const c of this.GetComponentsInChildren(Collider)) c.enabled = on; }
  *back() { yield new WaitForSeconds(this.respawnAfter); this.$done = false; this.setShown(true); }
}
nocode(Collectible, 'Collectible', 'Collectible', {
  cat: 'Gameplay', icon: 'coin', desc: 'Picked up when the player touches it: adds to a variable (Coins, Score, Keys ...), heals or gives ammo. Needs a trigger collider.',
  fields: [
    ['collectedBy', 'Tag', 'Collected By', { any: true }], ['variable', 'GameVar', 'Add To Variable'], ['amount', 'float', 'Amount'], ['heal', 'float', 'Heal'], ['ammo', 'int', 'Ammo'], ['message', 'string', 'Show Message'],
    ['sound', 'AudioClip', 'Sound'], ['effect', 'GameObject', 'Effect'], ['spin', 'bool', 'Spin'], ['bob', 'bool', 'Float Up And Down'], ['magnetRange', 'float', 'Fly To Player Within', { min: 0 }], ['respawnAfter', 'float', 'Come Back After (0 = never)', { min: 0 }],
  ],
});

/* ================================================================== Trigger Zone */
export const ZONE_ACTIONS = ['Win', 'Lose', 'Checkpoint', 'Kill', 'Teleport', 'JumpPad', 'LoadScene', 'NextScene', 'RestartScene', 'ShowMessage', 'SendMessage', 'EnableObject', 'DisableObject'];
export class TriggerZone extends MonoBehaviour {
  constructor() { super(); this.triggeredBy = 'Player'; this.action = 'Checkpoint'; this.target = null; this.scene = ''; this.message = ''; this.launchSpeed = 16; this.once = false; this.sound = null; this.activeColor = new Color(0.25, 0.9, 0.4, 1); this.$used = false; }
  OnTriggerEnter(c) {
    const r = rootOf(c.gameObject); const t = this.triggeredBy; if (t && t !== 'Any' && !r.CompareTag(t) && !c.gameObject.CompareTag(t)) return;
    if (this.once && this.$used) return; if (this.action === 'Checkpoint' && this.$used) return; this.$used = true;
    Gravity.sound(this.sound, this.transform.position, 1); this.run(r);
  }
  run(who) {
    const pc = who.GetComponent(PlayerCharacter);
    switch (this.action) {
      case 'Win': if (GameManager.instance) GameManager.instance.Win(); else Gravity.showMessage(this.message || 'YOU WIN!', 4); break;
      case 'Lose': if (GameManager.instance) GameManager.instance.Lose(); else Gravity.restart(); break;
      case 'Checkpoint': Gravity.respawnPoint = add(this.transform.position, V(0, 0.2, 0)); Gravity.respawnRot = Quaternion.Euler(0, this.transform.eulerAngles.y, 0); Gravity.showMessage(this.message || 'Checkpoint!', 1.6); for (const rr of this.GetComponentsInChildren(Renderer)) if (rr.material) rr.material.color = this.activeColor; break;
      case 'Kill': { const h = who.GetComponentInChildren(Health); if (h) h.Kill(); else if (pc) pc.Teleport(Gravity.respawnPoint || V(), Gravity.respawnRot); break; }
      case 'Teleport': if (this.target) { const t = this.target.transform; if (pc) pc.Teleport(t.position, t.rotation); else who.transform.position = t.position; } break;
      case 'JumpPad': if (pc) pc.Launch(add(mul(this.transform.up, this.launchSpeed), V())); else { const rb = who.GetComponent(Rigidbody); if (rb) rb.velocity = mul(this.transform.up, this.launchSpeed); } this.$used = false; break;
      case 'LoadScene': if (this.scene) Gravity.loadScene(this.scene); break;
      case 'NextScene': Gravity.nextScene(); break;
      case 'RestartScene': Gravity.restart(); break;
      case 'ShowMessage': Gravity.showMessage(this.message, 3); break;
      case 'SendMessage': Gravity.broadcast(this.message, this.gameObject); break;
      case 'EnableObject': if (this.target) this.target.SetActive(true); break;
      case 'DisableObject': if (this.target) this.target.SetActive(false); break;
    }
  }
}
nocode(TriggerZone, 'TriggerZone', 'Trigger Zone', {
  cat: 'Gameplay', icon: 'zone', desc: 'Does something when the player walks in: finish line (Win), checkpoint, lava (Kill), jump pad, teleporter, next level, show a message ... Needs a trigger collider.',
  fields: [
    ['triggeredBy', 'Tag', 'Who Triggers It', { any: true }],
    ['action', 'enum', 'What Happens', E(ZONE_ACTIONS, ['Win the game', 'Lose the game', 'Checkpoint (respawn here)', 'Kill', 'Teleport to Target', 'Jump Pad (launch up)', 'Load Scene', 'Next Level', 'Restart Level', 'Show Message', 'Send Message', 'Turn On Target', 'Turn Off Target'])],
    ['target', 'GameObject', 'Target'], ['scene', 'Scene', 'Scene'], ['message', 'string', 'Message'], ['launchSpeed', 'float', 'Jump Pad Speed'], ['once', 'bool', 'Only Once'], ['sound', 'AudioClip', 'Sound'], ['activeColor', 'Color', 'Checkpoint Color'],
  ],
});

/* ================================================================== Mover (moving platforms, elevators, hazards) and Spin & Float */
export class Mover extends MonoBehaviour {
  constructor() { super(); this.moveBy = V(0, 0, 6); this.duration = 3; this.loop = 'PingPong'; this.waitAtEnds = 0.5; this.smooth = true; this.startOffset = 0; this.$t = 0; this.$a = null; this.$delta = V(); this.$wait = 0; this.$dir = 1; }
  Start() { this.$a = this.transform.position.clone(); this.$t = Mathf.Clamp01(this.startOffset); this.$last = this.transform.position.clone(); }
  FixedUpdate() { this.step(Time.deltaTime); }
  step(dt) {
    if (!this.$a) return; const before = this.transform.position.clone();
    if (this.$wait > 0) this.$wait -= dt;
    else {
      this.$t += this.$dir * dt / Math.max(0.05, this.duration);
      if (this.$t >= 1) { if (this.loop === 'PingPong') { this.$t = 1; this.$dir = -1; this.$wait = this.waitAtEnds; } else if (this.loop === 'Loop') { this.$t = 0; } else { this.$t = 1; this.$dir = 0; } }
      else if (this.$t <= 0) { this.$t = 0; this.$dir = 1; this.$wait = this.waitAtEnds; }
    }
    const k = this.smooth ? Mathf.SmoothStep(0, 1, this.$t) : this.$t;
    this.transform.position = add(this.$a, mul(this.moveBy, k));
    this.$delta = sub(this.transform.position, before);
  }
}
nocode(Mover, 'Mover', 'Moving Platform', {
  cat: 'Gameplay', icon: 'mover', desc: 'Moves back and forth: platforms (the player rides along), elevators, doors, moving hazards.',
  fields: [['moveBy', 'Vector3', 'Move By'], ['duration', 'float', 'Seconds One Way', { min: 0.05 }], ['loop', 'enum', 'Loop', E(['PingPong', 'Loop', 'Once'], ['Back and forth', 'Restart from the start', 'Once'])], ['waitAtEnds', 'float', 'Wait At Ends'], ['smooth', 'bool', 'Ease In/Out'], ['startOffset', 'float', 'Start At', { range: [0, 1] }]],
});
export class SpinAndFloat extends MonoBehaviour {
  constructor() { super(); this.spin = V(0, 90, 0); this.floatHeight = 0; this.floatSpeed = 2; this.$y = 0; this.$t = 0; }
  Start() { this.$y = this.transform.localPosition.y; }
  Update() { const dt = Time.deltaTime; this.$t += dt; if (this.spin.sqrMagnitude > 0) this.transform.Rotate(this.spin.x * dt, this.spin.y * dt, this.spin.z * dt, 1); if (this.floatHeight) { const p = this.transform.localPosition; p.y = this.$y + Math.sin(this.$t * this.floatSpeed) * this.floatHeight; this.transform.localPosition = p; } }
}
nocode(SpinAndFloat, 'SpinAndFloat', 'Spin & Float', { cat: 'Gameplay', icon: 'spin', desc: 'Keeps turning and/or floating up and down: windmills, saw blades, pickups, signs.', fields: [['spin', 'Vector3', 'Spin (degrees/second)'], ['floatHeight', 'float', 'Float Height'], ['floatSpeed', 'float', 'Float Speed']] });

/* ================================================================== Door */
export class Door extends MonoBehaviour {
  constructor() { super(); this.openWhen = 'PlayerNear'; this.range = 3; this.keyVariable = 'Keys'; this.keysNeeded = 1; this.useKey = true; this.message = 'Open'; this.motion = 'Slide'; this.slideBy = V(0, 3, 0); this.swingAngle = 90; this.speed = 2.5; this.autoClose = true; this.sound = null; this.lockedMessage = 'You need a key'; this.$open = 0; this.$want = false; this.$unlocked = false; }
  Start() { this.$p = this.transform.localPosition.clone(); this.$r = this.transform.localRotation.clone(); }
  Open() { if (!this.$want) Gravity.sound(this.sound, this.transform.position, 1); this.$want = true; }
  Close() { if (this.$want) Gravity.sound(this.sound, this.transform.position, 0.8); this.$want = false; }
  $onMessage(m) { if (this.openWhen === 'Message' && m === this.message) this.Open(); }
  Update() {
    const pl = Gravity.player(); const near = pl && Vector3.Distance(pl.transform.position, this.$worldHome()) < this.range;
    if (this.openWhen === 'PlayerNear') { if (near) this.Open(); else if (this.autoClose) this.Close(); }
    else if (this.openWhen === 'Key' && near) {
      if (!this.$unlocked) { if (GameVariables.get(this.keyVariable) >= this.keysNeeded) { this.$unlocked = true; if (this.useKey) GameVariables.add(this.keyVariable, -this.keysNeeded); } else if (!this.$warned) { this.$warned = true; Gravity.showMessage(this.lockedMessage, 2); } }
      if (this.$unlocked) this.Open();
    } else if (this.openWhen === 'Key' && !near) { this.$warned = false; if (this.autoClose && this.$unlocked) this.Close(); }
    const target = this.$want ? 1 : 0; this.$open = Mathf.MoveTowards(this.$open, target, this.speed * Time.deltaTime); const k = Mathf.SmoothStep(0, 1, this.$open);
    if (this.motion === 'Slide') this.transform.localPosition = add(this.$p, mul(this.slideBy, k)); else this.transform.localRotation = qm(this.$r, Quaternion.Euler(0, this.swingAngle * k, 0));
  }
  $worldHome() { const p = this.transform.parent; return p ? p.TransformPoint(this.$p) : this.$p; }
}
nocode(Door, 'Door', 'Door', {
  cat: 'Gameplay', icon: 'door', desc: 'Opens when the player comes close, when they have a key, or when a message is sent (by a button, a lever, Visual Events ...).',
  fields: [['openWhen', 'enum', 'Opens When', E(['PlayerNear', 'Key', 'Message'], ['Player comes near', 'Player has a key', 'A message is sent'])], ['range', 'float', 'Distance'], ['keyVariable', 'GameVar', 'Key Variable'], ['keysNeeded', 'int', 'Keys Needed'], ['useKey', 'bool', 'Uses Up The Key'], ['lockedMessage', 'string', 'Locked Message'], ['message', 'string', 'Message Name'],
    ['motion', 'enum', 'Moves', E(['Slide', 'Swing'])], ['slideBy', 'Vector3', 'Slide By'], ['swingAngle', 'float', 'Swing Angle'], ['speed', 'float', 'Speed'], ['autoClose', 'bool', 'Closes Again'], ['sound', 'AudioClip', 'Sound']],
});

/* ================================================================== Destroy After, Look At */
export class DestroyAfter extends MonoBehaviour { constructor() { super(); this.seconds = 3; this.effect = null; } Start() { this.StartCoroutine(this.run()); } *run() { yield new WaitForSeconds(this.seconds); if (this.effect) Gravity.spawn(this.effect, this.transform.position, Quaternion.identity, 3); UObject.Destroy(this.gameObject); } }
nocode(DestroyAfter, 'DestroyAfter', 'Destroy After', { cat: 'Gameplay', icon: 'timer', desc: 'Removes the object after some seconds (effects, bullets, temporary platforms).', fields: [['seconds', 'float', 'Seconds', { min: 0 }], ['effect', 'GameObject', 'Effect When Gone']] });
export class LookAt extends MonoBehaviour {
  constructor() { super(); this.targetTag = 'Player'; this.target = null; this.onlyTurnSideways = true; this.speed = 6; this.range = 0; }
  Update() { const t = this.target || (this.targetTag === 'Player' ? Gravity.player() : GameObject.FindGameObjectWithTag(this.targetTag)); if (!t) return; const tp = (t.transform || t).position; if (this.range > 0 && Vector3.Distance(tp, this.transform.position) > this.range) return; let d = sub(tp, this.transform.position); if (this.onlyTurnSideways) d = flat(d); if (d.sqrMagnitude < 1e-4) return; this.transform.rotation = Quaternion.Slerp(this.transform.rotation, Quaternion.LookRotation(d), 1 - Math.exp(-this.speed * Time.deltaTime)); }
}
nocode(LookAt, 'LookAt', 'Look At', { cat: 'Gameplay', icon: 'eye', desc: 'Turns to face the player or another object: turrets, signs, characters.', fields: [['targetTag', 'Tag', 'Look At Tag'], ['target', 'GameObject', 'Or This Object'], ['onlyTurnSideways', 'bool', 'Only Turn Sideways'], ['speed', 'float', 'Turn Speed'], ['range', 'float', 'Only Within (0 = always)']] });

/* ================================================================== Game Rules */
export class GameManager extends MonoBehaviour {
  constructor() {
    super(); this.winWhen = 'ReachFinish'; this.winVariable = 'Coins'; this.winValue = 10; this.collectTag = 'Coin'; this.surviveSeconds = 60;
    this.loseWhen = 'PlayerDies'; this.lives = 3; this.timeLimit = 0; this.resetVariables = true; this.music = null; this.musicVolume = 0.45; this.winSound = null; this.loseSound = null; this.nextScene = '';
    this.livesLeft = 3; this.$over = false; this.$t = 0; this.$paused = false;
  }
  static instance = null;
  Awake() { GameManager.instance = this; Gravity.$eng = this.$engine; if (this.resetVariables) GameVariables.reset(this.$engine.settings.variables); this.livesLeft = this.lives; Gravity.respawnPoint = null; Gravity.respawnRot = null; }
  OnDestroy() { if (GameManager.instance === this) GameManager.instance = null; if (this.$music) try { this.$music.Stop(); } catch {} }
  Start() {
    if (this.music) { this.$music = this.gameObject.AddComponent(AudioSource); this.$music.clip = this.music; this.$music.loop = true; this.$music.volume = this.musicVolume; this.$music.Play(); }
    for (const s of UIScreen.find(this.$engine)) if (s.kind === 'Win' || s.kind === 'Lose' || s.kind === 'Pause') s.gameObject.SetActive(false);
    if (this.winWhen === 'CollectAll') this.$total = GameObject.FindGameObjectsWithTag(this.collectTag).length;
  }
  timeValue() { return this.timeLimit > 0 ? Math.max(0, this.timeLimit - this.$t) : this.$t; }
  Update() {
    if (this.$over) return; this.$t += Time.deltaTime;
    switch (this.winWhen) {
      case 'ReachValue': if (GameVariables.get(this.winVariable) >= this.winValue) this.Win(); break;
      case 'CollectAll': if (this.$total > 0 && GameObject.FindGameObjectsWithTag(this.collectTag).length === 0) this.Win(); break;
      case 'DefeatAll': if (this.$t > 2 && GameObject.FindGameObjectsWithTag('Enemy').filter(g => !(g.GetComponent(Health) && g.GetComponent(Health).IsDead)).length === 0 && !this.$spawnersBusy()) this.Win(); break;
      case 'Survive': if (this.$t >= this.surviveSeconds) this.Win(); break;
    }
    if (this.timeLimit > 0 && this.$t >= this.timeLimit && (this.loseWhen === 'TimeUp' || this.loseWhen === 'Both')) this.Lose();
  }
  $spawnersBusy() { return this.$engine.findObjectsOfType(Spawner, false, false).some(s => s._enabled && s.gameObject.activeInHierarchy && (s.waves || s.totalToSpawn === 0 || s.$spawned < s.totalToSpawn)); }
  $canRespawn() { if (this.lives <= 0) return true; this.livesLeft--; return this.livesLeft > 0; }
  $playerDied() { if (this.$over) return; if (this.loseWhen === 'PlayerDies' || this.loseWhen === 'Both') { const h = Gravity.player() && Gravity.player().GetComponent(Health); if (h && h.whenDead === 'Respawn') return; this.StartCoroutine(this.loseLater()); } }
  *loseLater() { yield new WaitForSeconds(1.2); this.Lose(); }
  $onMessage(m) { if (m === 'Win') this.Win(); else if (m === 'Lose') this.Lose(); }
  end(kind) {
    if (this.$over) return; this.$over = true; Gravity.sound(kind === 'Win' ? this.winSound : this.loseSound, Camera.main ? Camera.main.transform.position : V(), 1);
    const best = Math.max(GameVariables.get('HighScore'), GameVariables.get('Score')); if (best > GameVariables.get('HighScore')) { GameVariables.set('HighScore', best); PlayerPrefs.SetFloat('gravity.var.HighScore', best); }
    let shown = false; for (const s of UIScreen.find(this.$engine)) if (s.kind === kind) { s.gameObject.SetActive(true); shown = true; }
    if (!shown) defaultEndScreen(kind, this);
    Gravity.broadcast(kind === 'Win' ? 'Game Won' : 'Game Lost', this.gameObject);
    for (const pc of this.$engine.findObjectsOfType(PlayerCharacter, false, false)) pc.$dead = true;
  }
  Win() { this.end('Win'); } Lose() { this.end('Lose'); }
  Restart() { Time.timeScale = 1; Gravity.restart(); }
  Next() { Time.timeScale = 1; if (this.nextScene) Gravity.loadScene(this.nextScene); else Gravity.nextScene(); }
  Pause() { this.$paused = true; Time.timeScale = 0; for (const s of UIScreen.find(this.$engine)) if (s.kind === 'Pause') s.gameObject.SetActive(true); }
  Resume() { this.$paused = false; Time.timeScale = 1; for (const s of UIScreen.find(this.$engine)) if (s.kind === 'Pause') s.gameObject.SetActive(false); }
}
nocode(GameManager, 'GameManager', 'Game Rules', {
  cat: 'Game', icon: 'rules', desc: 'How the game is won and lost: reach the finish, collect everything, beat all enemies, survive, get a score. Shows the win and game over screens, plays music, counts lives and time.',
  fields: [
    ['winWhen', 'enum', 'Win When', E(['ReachFinish', 'ReachValue', 'CollectAll', 'DefeatAll', 'Survive', 'Never'], ['Player reaches a Win zone', 'A variable reaches a value', 'All objects with a tag are collected', 'All enemies are defeated', 'Player survives for some time', 'Never (endless)'])],
    ['winVariable', 'GameVar', 'Variable'], ['winValue', 'float', 'Value To Reach'], ['collectTag', 'Tag', 'Collect Tag'], ['surviveSeconds', 'float', 'Survive Seconds'],
    ['loseWhen', 'enum', 'Lose When', E(['PlayerDies', 'TimeUp', 'Both', 'Never'], ['The player dies (no lives left)', 'Time runs out', 'Player dies or time runs out', 'Never'])], ['lives', 'int', 'Lives (0 = unlimited)', { min: 0 }], ['timeLimit', 'float', 'Time Limit (0 = none)', { min: 0 }],
    ['resetVariables', 'bool', 'Reset Variables At Start'], ['music', 'AudioClip', 'Music'], ['musicVolume', 'float', 'Music Volume', { range: [0, 1] }], ['winSound', 'AudioClip', 'Win Sound'], ['loseSound', 'AudioClip', 'Lose Sound'], ['nextScene', 'Scene', 'Next Level'],
  ],
});

/* ================================================================== UI: screens, texts, bars, buttons */
export class UIScreen extends MonoBehaviour {
  constructor() { super(); this.kind = 'Win'; }
  // screens are usually hidden, so look them up including inactive objects
  static find(eng) { return eng ? eng.findObjectsOfType(UIScreen, true, false) : []; }
}
nocode(UIScreen, 'UIScreen', 'UI Screen', { cat: 'UI', icon: 'screen', desc: 'Marks a UI panel as the Win, Game Over, Pause or Message screen. Game Rules shows it at the right time.', fields: [['kind', 'enum', 'Screen', E(['Win', 'Lose', 'Pause', 'Message', 'HUD'], ['Win', 'Game Over', 'Pause', 'Message', 'HUD'])]] });
export class ShowText extends MonoBehaviour {
  constructor() { super(); this.text = 'Coins: {Coins}'; this.$last = null; }
  Update() {
    const s = fillText(this.text); if (s === this.$last) return; this.$last = s;
    const t = this.GetComponent(Text) || this.GetComponent(TextMeshProUGUI); if (t) t.text = s;
    if (this.$last !== null && this.$prev !== undefined && this.$prev !== s && /\{(Score|Coins|Keys)\}/.test(this.text)) this.transform.localScale = V(1.18, 1.18, 1);
    this.$prev = s;
  }
  LateUpdate() { const s = this.transform.localScale; if (s.x > 1.001) this.transform.localScale = Vector3.Lerp(s, V(1, 1, 1), 1 - Math.exp(-12 * Time.unscaledDeltaTime)); }
}
nocode(ShowText, 'ShowText', 'Show Text', { cat: 'UI', icon: 'text', desc: 'Shows live values in a UI Text: write {Coins}, {Score}, {Health}, {Ammo}, {Lives}, {Time}, {Wave} or any variable name in braces.', fields: [['text', 'text', 'Text']] });
export class HealthBar extends MonoBehaviour {
  constructor() { super(); this.targetTag = 'Player'; this.target = null; this.full = new Color(0.35, 0.85, 0.45, 1); this.low = new Color(0.9, 0.25, 0.2, 1); this.$v = 1; }
  Update() {
    let h = this.target && this.target.GetComponent(Health); if (!h) { const go = this.targetTag === 'Player' ? Gravity.player() : GameObject.FindGameObjectWithTag(this.targetTag); h = go && go.GetComponent(Health); }
    const f = h ? h.Fraction : 0; this.$v = Mathf.Lerp(this.$v, f, 1 - Math.exp(-10 * Time.unscaledDeltaTime));
    const img = this.GetComponent(Image); if (img) { img.fillAmount = this.$v; img.color = Color.Lerp(this.low, this.full, this.$v); }
    const sl = this.GetComponent(Slider); if (sl) sl.value = this.$v * (sl.maxValue || 1);
  }
}
nocode(HealthBar, 'HealthBar', 'Health Bar', { cat: 'UI', icon: 'bar', desc: 'Shows the health of the player (or another object) in a UI Image set to Filled, or a Slider.', fields: [['targetTag', 'Tag', 'Whose Health'], ['target', 'GameObject', 'Or This Object'], ['full', 'Color', 'Full Color'], ['low', 'Color', 'Low Color']] });
export const BUTTON_ACTIONS = ['Restart', 'NextLevel', 'LoadScene', 'Pause', 'Resume', 'TogglePause', 'Quit', 'SendMessage', 'AddToVariable', 'SetVariable', 'ShowObject', 'HideObject', 'ToggleObject'];
export class ButtonAction extends MonoBehaviour {
  constructor() { super(); this.action = 'Restart'; this.scene = ''; this.message = ''; this.variable = 'Score'; this.value = 1; this.target = null; this.sound = null; }
  Start() { const b = this.GetComponent(Button); if (b) b.onClick.AddListener(() => this.Run()); }
  Run() {
    Gravity.sound(this.sound, Camera.main ? Camera.main.transform.position : V(), 1); const gm = GameManager.instance;
    switch (this.action) {
      case 'Restart': Time.timeScale = 1; Gravity.restart(); break;
      case 'NextLevel': Time.timeScale = 1; if (gm) gm.Next(); else Gravity.nextScene(); break;
      case 'LoadScene': Time.timeScale = 1; if (this.scene) Gravity.loadScene(this.scene); break;
      case 'Pause': if (gm) gm.Pause(); else Time.timeScale = 0; break;
      case 'Resume': if (gm) gm.Resume(); else Time.timeScale = 1; break;
      case 'TogglePause': if (Time.timeScale === 0) { if (gm) gm.Resume(); else Time.timeScale = 1; } else { if (gm) gm.Pause(); else Time.timeScale = 0; } break;
      case 'Quit': Application.Quit(); break;
      case 'SendMessage': Gravity.broadcast(this.message, this.gameObject); break;
      case 'AddToVariable': GameVariables.add(this.variable, this.value); break;
      case 'SetVariable': GameVariables.set(this.variable, this.value); break;
      case 'ShowObject': if (this.target) this.target.SetActive(true); break;
      case 'HideObject': if (this.target) this.target.SetActive(false); break;
      case 'ToggleObject': if (this.target) this.target.SetActive(!this.target.activeSelf); break;
    }
  }
}
nocode(ButtonAction, 'ButtonAction', 'Button Action', {
  cat: 'UI', icon: 'button', desc: 'What a UI Button does when tapped: play again, next level, open a scene, pause, quit, send a message, change a variable, show or hide something.',
  fields: [['action', 'enum', 'On Tap', E(BUTTON_ACTIONS, ['Restart Level', 'Next Level', 'Load Scene', 'Pause', 'Resume', 'Pause / Resume', 'Quit Game', 'Send Message', 'Add To Variable', 'Set Variable', 'Show Object', 'Hide Object', 'Show / Hide Object'])], ['scene', 'Scene', 'Scene'], ['message', 'string', 'Message'], ['variable', 'GameVar', 'Variable'], ['value', 'float', 'Value'], ['target', 'GameObject', 'Object'], ['sound', 'AudioClip', 'Click Sound']],
});
export class Music extends MonoBehaviour {
  constructor() { super(); this.clip = null; this.volume = 0.5; this.keepPlayingInNextScenes = false; }
  Start() { if (!this.clip) return; if (this.keepPlayingInNextScenes) { if (Music.$playing && Music.$playing.clip === this.clip) return; } const a = this.GetComponent(AudioSource) || this.gameObject.AddComponent(AudioSource); a.clip = this.clip; a.loop = true; a.volume = this.volume; a.spatialBlend = 0; a.Play(); if (this.keepPlayingInNextScenes) { UObject.DontDestroyOnLoad(this.gameObject); Music.$playing = a; } }
}
nocode(Music, 'Music', 'Background Music', { cat: 'Audio', icon: 'music', desc: 'Plays a song in a loop while the level runs.', fields: [['clip', 'AudioClip', 'Music'], ['volume', 'float', 'Volume', { range: [0, 1] }], ['keepPlayingInNextScenes', 'bool', 'Keep Playing In Next Levels']] });

// a simple centered message (Show Message) and default Win / Game Over screens, made with the UI system at run time
function uiRoot(name, order) {
  const eng = Gravity.$eng; if (!eng) return null;
  let go = GameObject.Find(name); if (go) return go;
  go = new GameObject(name); go.layer = 5; if (!go.GetComponent(RectTransform)) go.AddComponent(RectTransform); const cv = go.AddComponent(Canvas); cv.renderMode = 'ScreenSpaceOverlay'; cv.sortingOrder = order; cv.uiScaleMode = 'ScaleWithScreenSize'; cv.referenceResolution = new Vector2(1920, 1080); cv.matchWidthOrHeight = 0.6;
  if (!eng.findObjectsOfType(ComponentTypes.get('EventSystem'), false, true).length) { const es = new GameObject('EventSystem'); es.AddComponent(ComponentTypes.get('EventSystem')); es.AddComponent(ComponentTypes.get('StandaloneInputModule')); }
  return go;
}
function uiChild(parent, name, anchorMin, anchorMax, pos, size) {
  const go = new GameObject(name); go.layer = 5; go.transform.SetParent(parent.transform, false); const rt = go.GetComponent(RectTransform) || go.AddComponent(RectTransform);
  rt.anchorMin = new Vector2(...anchorMin); rt.anchorMax = new Vector2(...anchorMax); rt.anchoredPosition = new Vector2(...pos); rt.sizeDelta = new Vector2(...size); return go;
}
function uiText(parent, name, text, size, pos, color, box = [1000, 140]) { const go = uiChild(parent, name, [0.5, 0.5], [0.5, 0.5], pos, box); const t = go.AddComponent(Text); t.text = text; t.fontSize = size; t.alignment = 'MiddleCenter'; t.fontStyle = 'Bold'; t.color = color || Color.white; t.raycastTarget = false; return t; }
function ensureMessageUI() {
  if (Gravity.$msgText && !Gravity.$msgText.$destroyed && !Gravity.$msgText.gameObject.$destroyed) return; const root = uiRoot('Messages', 40); if (!root) return;
  const t = uiText(root, 'Message', '', 70, [0, 220], new Color(1, 0.88, 0.35, 1), [1400, 140]); Gravity.$msgText = t; const st = t.gameObject.AddComponent(MessageText); void st;
}
export class MessageText extends MonoBehaviour { Update() { const t = this.GetComponent(Text); if (!t) return; const on = Time.unscaledTime < (Gravity.messageUntil || 0); t.text = on ? Gravity.lastMessage : ''; } }
nocode(MessageText, 'MessageText', 'Message Text', { cat: 'UI', icon: 'text', desc: 'Shows the latest message (Trigger Zones, Visual Events "Show Message").', fields: [] });
function defaultEndScreen(kind, gm) {
  const root = uiRoot(kind === 'Win' ? 'Win Screen' : 'Game Over Screen', 60); if (!root) return;
  const bg = uiChild(root, 'Panel', [0, 0], [1, 1], [0, 0], [0, 0]); const img = bg.AddComponent(Image); img.color = new Color(0.02, 0.03, 0.06, 0.72);
  uiText(bg, 'Title', kind === 'Win' ? 'YOU WIN!' : 'GAME OVER', 120, [0, 170], kind === 'Win' ? new Color(1, 0.84, 0.3, 1) : new Color(1, 0.35, 0.3, 1), [1400, 180]);
  uiText(bg, 'Score', fillText('Score {Score}   Best {HighScore}'), 46, [0, 30], Color.white, [1400, 90]);
  const btn = (label, x, action) => { const b = uiChild(bg, label, [0.5, 0.5], [0.5, 0.5], [x, -140], [380, 110]); const im = b.AddComponent(Image); im.color = new Color(0.96, 0.62, 0.16, 1); const bt = b.AddComponent(Button); bt.onClick.AddListener(action); uiText(b, 'Label', label, 40, [0, 0], new Color(0.1, 0.08, 0.05, 1), [380, 110]); };
  btn(kind === 'Win' ? 'PLAY AGAIN' : 'TRY AGAIN', kind === 'Win' && (gm.nextScene || (gm.$engine.settings.scenes || []).length > 1) ? -210 : 0, () => gm.Restart());
  if (kind === 'Win' && (gm.nextScene || (gm.$engine.settings.scenes || []).length > 1)) btn('NEXT LEVEL', 210, () => gm.Next());
}

/* ================================================================== Visual Events */
// A rule: { on: 'start', p: {...}, if: [{ c, p }], do: [{ a, p }], enabled: true }. EVENTS/CONDITIONS/ACTIONS describe
// each kind: its label and its parameters ([name, type, label, default]); the editor builds its forms from them.
const TARGET = ['target', 'target', 'Object', { t: 'self' }];
export const EVENTS = {
  start: { l: 'The game starts', p: [] },
  update: { l: 'Every frame', p: [] },
  every: { l: 'Every few seconds', p: [['seconds', 'float', 'Seconds', 2]] },
  after: { l: 'After some seconds', p: [['seconds', 'float', 'Seconds', 3]] },
  tap: { l: 'This object is tapped', p: [] },
  enter: { l: 'Something enters this (trigger)', p: [['tag', 'Tag', 'With Tag', 'Player']] },
  exit: { l: 'Something leaves this (trigger)', p: [['tag', 'Tag', 'With Tag', 'Player']] },
  hit: { l: 'This bumps into something', p: [['tag', 'Tag', 'With Tag', 'Any']] },
  near: { l: 'The player comes near', p: [['distance', 'float', 'Distance', 4]] },
  far: { l: 'The player goes away', p: [['distance', 'float', 'Distance', 6]] },
  key: { l: 'A key or button is pressed', p: [['key', 'key', 'Key / Button', 'E']] },
  click: { l: 'This UI button is clicked', p: [] },
  message: { l: 'A message is received', p: [['message', 'string', 'Message', 'Open']] },
  variable: { l: 'A variable reaches a value', p: [['var', 'GameVar', 'Variable', 'Score'], ['op', 'op', 'Is', '>='], ['value', 'float', 'Value', 10]] },
  damaged: { l: 'This takes damage', p: [] },
  dies: { l: 'This dies', p: [] },
  collected: { l: 'This is collected', p: [] },
  won: { l: 'The game is won', p: [] },
  lost: { l: 'The game is lost', p: [] },
};
export const CONDITIONS = {
  variable: { l: 'Variable compare', p: [['var', 'GameVar', 'Variable', 'Score'], ['op', 'op', 'Is', '>='], ['value', 'float', 'Value', 10]] },
  chance: { l: 'Random chance', p: [['percent', 'float', 'Percent', 50]] },
  count: { l: 'Number of objects with tag', p: [['tag', 'Tag', 'Tag', 'Enemy'], ['op', 'op', 'Is', '=='], ['value', 'float', 'Value', 0]] },
  distance: { l: 'Player is within', p: [['distance', 'float', 'Distance', 5]] },
  health: { l: 'Health of this is', p: [['op', 'op', 'Is', '<='], ['value', 'float', 'Value', 30]] },
  active: { l: 'Object is turned on', p: [['obj', 'GameObject', 'Object', null]] },
  tagIs: { l: 'Other object has tag', p: [['tag', 'Tag', 'Tag', 'Player']] },
};
export const ACTIONS = {
  addVar: { l: 'Add to variable', g: 'Variables', p: [['var', 'GameVar', 'Variable', 'Score'], ['value', 'float', 'Amount', 1]] },
  setVar: { l: 'Set variable', g: 'Variables', p: [['var', 'GameVar', 'Variable', 'Score'], ['value', 'float', 'Value', 0]] },
  destroy: { l: 'Destroy', g: 'Objects', p: [TARGET, ['effect', 'GameObject', 'Effect', null]] },
  spawn: { l: 'Spawn prefab', g: 'Objects', p: [['prefab', 'GameObject', 'Prefab', null], ['at', 'target', 'At', { t: 'self' }], ['offset', 'Vector3', 'Offset', [0, 0, 0]]] },
  show: { l: 'Turn on object', g: 'Objects', p: [['obj', 'GameObject', 'Object', null]] },
  hide: { l: 'Turn off object', g: 'Objects', p: [['obj', 'GameObject', 'Object', null]] },
  move: { l: 'Move by', g: 'Motion', p: [TARGET, ['by', 'Vector3', 'Move By', [0, 1, 0]], ['seconds', 'float', 'Over Seconds', 0.5]] },
  rotate: { l: 'Rotate by', g: 'Motion', p: [TARGET, ['by', 'Vector3', 'Rotate By', [0, 90, 0]], ['seconds', 'float', 'Over Seconds', 0.5]] },
  teleport: { l: 'Teleport to', g: 'Motion', p: [TARGET, ['to', 'GameObject', 'To Object', null]] },
  launch: { l: 'Launch / push', g: 'Motion', p: [TARGET, ['force', 'Vector3', 'Force', [0, 12, 0]]] },
  lookAt: { l: 'Look at player', g: 'Motion', p: [TARGET] },
  damage: { l: 'Damage', g: 'Health', p: [TARGET, ['amount', 'float', 'Amount', 10]] },
  heal: { l: 'Heal', g: 'Health', p: [TARGET, ['amount', 'float', 'Amount', 25]] },
  kill: { l: 'Kill', g: 'Health', p: [TARGET] },
  sound: { l: 'Play sound', g: 'Sound & Effects', p: [['clip', 'AudioClip', 'Sound', null], ['volume', 'float', 'Volume', 1]] },
  effect: { l: 'Play effect', g: 'Sound & Effects', p: [['prefab', 'GameObject', 'Effect Prefab', null], ['at', 'target', 'At', { t: 'self' }]] },
  explode: { l: 'Explode (damage around)', g: 'Health', p: [['radius', 'float', 'Radius', 4], ['damage', 'float', 'Damage', 60], ['effect', 'GameObject', 'Effect', null]] },
  shake: { l: 'Shake camera', g: 'Sound & Effects', p: [['amount', 'float', 'Strength', 0.3], ['seconds', 'float', 'Seconds', 0.3]] },
  vibrate: { l: 'Vibrate phone', g: 'Sound & Effects', p: [] },
  color: { l: 'Change color', g: 'Sound & Effects', p: [TARGET, ['color', 'Color', 'Color', [1, 0.3, 0.3, 1]]] },
  anim: { l: 'Animator trigger', g: 'Sound & Effects', p: [TARGET, ['name', 'string', 'Trigger', 'Attack']] },
  message: { l: 'Show message', g: 'UI', p: [['text', 'string', 'Text', 'Hello! {Coins} coins'], ['seconds', 'float', 'Seconds', 2.5]] },
  setText: { l: 'Set UI text', g: 'UI', p: [['obj', 'GameObject', 'Text Object', null], ['text', 'string', 'Text', 'Score: {Score}']] },
  send: { l: 'Send message', g: 'Game', p: [['message', 'string', 'Message', 'Open']] },
  win: { l: 'Win the game', g: 'Game', p: [] },
  lose: { l: 'Lose the game', g: 'Game', p: [] },
  checkpoint: { l: 'Set checkpoint here', g: 'Game', p: [] },
  loadScene: { l: 'Load scene', g: 'Game', p: [['scene', 'Scene', 'Scene', '']] },
  restart: { l: 'Restart level', g: 'Game', p: [] },
  next: { l: 'Next level', g: 'Game', p: [] },
  pause: { l: 'Pause game', g: 'Game', p: [] },
  slowmo: { l: 'Slow motion', g: 'Game', p: [['speed', 'float', 'Speed', 0.3], ['seconds', 'float', 'Seconds', 1.5]] },
  wait: { l: 'Wait', g: 'Flow', p: [['seconds', 'float', 'Seconds', 1]] },
  log: { l: 'Log to console', g: 'Flow', p: [['text', 'string', 'Text', 'Hello']] },
};
export const OPS = ['==', '!=', '>', '>=', '<', '<='];
const cmp = (a, op, b) => { a = +a; b = +b; switch (op) { case '==': return a === b; case '!=': return a !== b; case '>': return a > b; case '>=': return a >= b; case '<': return a < b; case '<=': return a <= b; } return false; };
// the value of a parameter that holds an object reference, a vector or a color
const PARAM_TYPES = (list) => Object.fromEntries(list.map(([n, t]) => [n, t]));
export class NoCodeRules {
  constructor(rules = []) { this.rules = rules; }
  clone() { return new NoCodeRules(JSON.parse(JSON.stringify(this.rules, (k, v) => (v && (v instanceof GameObject || v.$guid || v instanceof UObject) ? undefined : v)))); }
  static defsFor(kind, key) { return ((kind === 'on' ? EVENTS : kind === 'if' ? CONDITIONS : ACTIONS)[key] || { p: [] }).p; }
  // save: object references through the engine ({go}/{asset}), the rest as it is
  $encode(enc) {
    const encP = (defs, p) => { const o = {}; for (const [n, v] of Object.entries(p || {})) { const t = PARAM_TYPES(defs)[n]; if (t === 'GameObject' || t === 'AudioClip') o[n] = enc(v); else if (t === 'target') o[n] = { t: v && v.t || 'self', tag: v && v.tag, obj: v && v.obj ? enc(v.obj) : null }; else if (v instanceof Vector3) o[n] = [v.x, v.y, v.z]; else if (v instanceof Color) o[n] = [v.r, v.g, v.b, v.a]; else o[n] = v; } return o; };
    return { $rules: this.rules.map(r => ({ on: r.on, p: encP(NoCodeRules.defsFor('on', r.on), r.p), if: (r.if || []).map(c => ({ c: c.c, p: encP(NoCodeRules.defsFor('if', c.c), c.p) })), do: (r.do || []).map(a => ({ a: a.a, p: encP(NoCodeRules.defsFor('do', a.a), a.p) })), enabled: r.enabled !== false, name: r.name || '' })) };
  }
  static $decode(v, dec) {
    const out = new NoCodeRules([]); const list = (v && v.$rules) || (Array.isArray(v) ? v : []);
    const decP = (defs, p) => { const o = {}; for (const [n, x] of Object.entries(p || {})) { const t = PARAM_TYPES(defs)[n]; if (t === 'GameObject' || t === 'AudioClip') { o[n] = null; if (x) dec(x, t, (r) => { o[n] = r; }); } else if (t === 'target') { o[n] = { t: x && x.t || 'self', tag: x && x.tag || 'Player', obj: null }; if (x && x.obj) dec(x.obj, 'GameObject', (r) => { o[n].obj = r; }); } else if (t === 'Vector3' && Array.isArray(x)) o[n] = new Vector3(x[0], x[1], x[2]); else if (t === 'Color' && Array.isArray(x)) o[n] = new Color(x[0], x[1], x[2], x[3] ?? 1); else o[n] = x; } return o; };
    for (const r of list) out.rules.push({ on: r.on || 'start', p: decP(NoCodeRules.defsFor('on', r.on), r.p), if: (r.if || []).map(c => ({ c: c.c, p: decP(NoCodeRules.defsFor('if', c.c), c.p) })), do: (r.do || []).map(a => ({ a: a.a, p: decP(NoCodeRules.defsFor('do', a.a), a.p) })), enabled: r.enabled !== false, name: r.name || '' });
    return out;
  }
  static defaultParams(defs) { const o = {}; for (const [n, t, , d] of defs) o[n] = t === 'Vector3' ? new Vector3(...(d || [0, 0, 0])) : t === 'Color' ? new Color(...(d || [1, 1, 1, 1])) : t === 'target' ? { ...(d || { t: 'self' }), tag: 'Player', obj: null } : d; return o; }
}
export class VisualEvents extends MonoBehaviour {
  constructor() { super(); this.rules = new NoCodeRules([]); this.$timers = new Map(); this.$edges = new Map(); }
  static all = new Set();
  Awake() { VisualEvents.all.add(this); Gravity.$eng = Gravity.$eng || this.$engine; }
  OnDestroy() { VisualEvents.all.delete(this); if (this.$unsub) this.$unsub(); }
  get list() { return (this.rules && this.rules.rules) || []; }
  Start() {
    const b = this.GetComponent(Button); if (b) b.onClick.AddListener(() => this.$fire('click', {}));
    const varRules = this.list.filter(r => r.on === 'variable'); if (varRules.length) { const f = () => this.checkVars(); GameVariables.listeners.add(f); this.$unsub = () => GameVariables.listeners.delete(f); this.checkVars(); }
    this.$fire('start', {});
  }
  checkVars() { for (const r of this.list) if (r.on === 'variable' && r.enabled !== false) { const on = cmp(GameVariables.get(r.p.var), r.p.op, r.p.value); const was = this.$edges.get(r); this.$edges.set(r, on); if (on && !was) this.run(r, {}); } }
  Update() {
    const dt = Time.deltaTime; const pl = Gravity.player();
    for (const r of this.list) {
      if (r.enabled === false) continue;
      switch (r.on) {
        case 'update': this.run(r, {}); break;
        case 'every': { const t = (this.$timers.get(r) || 0) + dt; if (t >= Math.max(0.05, +r.p.seconds || 1)) { this.$timers.set(r, 0); this.run(r, {}); } else this.$timers.set(r, t); break; }
        case 'after': { if (this.$timers.get(r) === -1) break; const t = (this.$timers.get(r) || 0) + dt; if (t >= (+r.p.seconds || 0)) { this.$timers.set(r, -1); this.run(r, {}); } else this.$timers.set(r, t); break; }
        case 'near': case 'far': { if (!pl) break; const d = Vector3.Distance(pl.transform.position, this.transform.position); const on = r.on === 'near' ? d <= (+r.p.distance || 4) : d >= (+r.p.distance || 6); const was = this.$edges.get(r); this.$edges.set(r, on); if (on && was === false) this.run(r, { other: pl }); else if (was === undefined && on && r.on === 'near') this.run(r, { other: pl }); break; }
        case 'key': { const k = String(r.p.key || 'E'); const down = /^(Fire1|Fire2|Jump|Submit|Cancel)$/.test(k) ? Input.GetButtonDown(k) : Input.GetKeyDown(k); if (down) this.run(r, {}); break; }
      }
    }
  }
  OnTriggerEnter(c) { this.$fire('enter', { other: rootOf(c.gameObject), raw: c.gameObject }); }
  OnTriggerExit(c) { this.$fire('exit', { other: rootOf(c.gameObject), raw: c.gameObject }); }
  OnCollisionEnter(col) { const go = col.gameObject || (col.collider && col.collider.gameObject); if (go) this.$fire('hit', { other: rootOf(go), raw: go }); }
  OnControllerColliderHit(h) { const go = h.gameObject || (h.collider && h.collider.gameObject); if (go && !this.$hitSet) { this.$hitSet = new Set(); } if (go && !this.$hitSet.has(go)) { this.$hitSet.add(go); setTimeout(() => this.$hitSet && this.$hitSet.delete(go), 500); this.$fire('hit', { other: rootOf(go), raw: go }); } }
  OnMouseDown() { this.$fire('tap', {}); }
  $onHealth(ev) { if (ev === 'damaged') this.$fire('damaged', {}); else if (ev === 'died') this.$fire('dies', {}); }
  $onMessage(name, from) { for (const r of this.list) if (r.on === 'message' && r.enabled !== false && r.p.message === name) this.run(r, { other: from }); if (name === 'Game Won') this.$fire('won', {}); if (name === 'Game Lost') this.$fire('lost', {}); }
  $fire(on, ctx) {
    for (const r of this.list) {
      if (r.on !== on || r.enabled === false) continue;
      if ((on === 'enter' || on === 'exit' || on === 'hit') && r.p.tag && r.p.tag !== 'Any') { const o = ctx.other, raw = ctx.raw; if (!(o && o.CompareTag(r.p.tag)) && !(raw && raw.CompareTag(r.p.tag))) continue; }
      this.run(r, ctx);
    }
  }
  test(c, ctx) {
    const p = c.p || {};
    switch (c.c) {
      case 'variable': return cmp(GameVariables.get(p.var), p.op, p.value);
      case 'chance': return Random.value * 100 < (+p.percent || 0);
      case 'count': return cmp(GameObject.FindGameObjectsWithTag(p.tag).length, p.op, p.value);
      case 'distance': { const pl = Gravity.player(); return !!pl && Vector3.Distance(pl.transform.position, this.transform.position) <= (+p.distance || 0); }
      case 'health': { const h = this.GetComponent(Health); return !!h && cmp(h.current, p.op, p.value); }
      case 'active': return !!p.obj && !p.obj.$destroyed && p.obj.activeInHierarchy;
      case 'tagIs': return !!ctx.other && (ctx.other.CompareTag(p.tag) || (ctx.raw && ctx.raw.CompareTag(p.tag)));
    }
    return true;
  }
  run(r, ctx) {
    for (const c of r.if || []) if (!this.test(c, ctx)) return;
    const acts = r.do || []; if (!acts.length) return;
    if (acts.some(a => a.a === 'wait' || ((a.a === 'move' || a.a === 'rotate') && +a.p.seconds > 0))) { if (this.gameObject.activeInHierarchy) this.StartCoroutine(this.runSlow(acts, ctx)); return; }
    for (const a of acts) { try { this.act(a, ctx); } catch (e) { Debug.LogError(`Visual Events on ${this.gameObject.name}: ${e.message}`); } }
  }
  *runSlow(acts, ctx) {
    for (const a of acts) {
      if (a.a === 'wait') { yield new WaitForSeconds(+a.p.seconds || 0); continue; }
      if ((a.a === 'move' || a.a === 'rotate') && +a.p.seconds > 0) { for (const t of this.targets(a.p.target, ctx)) this.StartCoroutine(this.tween(t, a.a, a.p.by, +a.p.seconds)); continue; }
      try { this.act(a, ctx); } catch (e) { Debug.LogError(`Visual Events on ${this.gameObject.name}: ${e.message}`); }
      if (this.gameObject.$destroyed) return;
    }
  }
  *tween(go, kind, by, secs) {
    const t = go.transform; const p0 = t.position.clone(), r0 = t.rotation.clone(); let e = 0; const v = by instanceof Vector3 ? by : new Vector3(...(by || [0, 0, 0]));
    while (e < secs) { e += Time.deltaTime; const k = Mathf.SmoothStep(0, 1, Math.min(1, e / secs)); if (go.$destroyed) return; if (kind === 'move') t.position = add(p0, mul(v, k)); else t.rotation = qm(r0, Quaternion.Euler(v.x * k, v.y * k, v.z * k)); yield null; }
  }
  targets(spec, ctx) {
    const s = spec || { t: 'self' };
    switch (s.t) {
      case 'other': return ctx.other ? [ctx.other] : [];
      case 'player': { const p = Gravity.player(); return p ? [p] : []; }
      case 'object': return s.obj && !s.obj.$destroyed ? [s.obj] : [];
      case 'tag': return GameObject.FindGameObjectsWithTag(s.tag || 'Untagged');
      default: return [this.gameObject];
    }
  }
  act(a, ctx) {
    const p = a.p || {}; const T = () => this.targets(p.target, ctx);
    switch (a.a) {
      case 'addVar': GameVariables.add(p.var, +p.value || 0); break;
      case 'setVar': GameVariables.set(p.var, typeof p.value === 'string' && isNaN(+p.value) ? p.value : +p.value); break;
      case 'destroy': for (const g of T()) { if (p.effect) Gravity.spawn(p.effect, g.transform.position, Quaternion.identity, 3); UObject.Destroy(g); } break;
      case 'spawn': { const at = this.targets(p.at, ctx)[0] || this.gameObject; const off = p.offset instanceof Vector3 ? p.offset : V(); Gravity.spawn(p.prefab, add(at.transform.position, at.transform.TransformDirection(off)), at.transform.rotation); break; }
      case 'show': if (p.obj) p.obj.SetActive(true); break;
      case 'hide': if (p.obj) p.obj.SetActive(false); break;
      case 'move': for (const g of T()) { const pc = g.GetComponent(PlayerCharacter); const to = add(g.transform.position, p.by || V()); if (pc) pc.Teleport(to); else g.transform.position = to; } break;
      case 'rotate': for (const g of T()) g.transform.Rotate(p.by ? p.by.x : 0, p.by ? p.by.y : 0, p.by ? p.by.z : 0, 1); break;
      case 'teleport': if (p.to) for (const g of T()) { const pc = g.GetComponent(PlayerCharacter); if (pc) pc.Teleport(p.to.transform.position, p.to.transform.rotation); else g.transform.position = p.to.transform.position; } break;
      case 'launch': for (const g of T()) { const pc = g.GetComponent(PlayerCharacter); const f = p.force || V(0, 10, 0); if (pc) pc.Launch(f); else { const rb = g.GetComponent(Rigidbody); if (rb) rb.AddForce(f, 2); } } break;
      case 'lookAt': { const pl = Gravity.player(); if (pl) for (const g of T()) { const d = flat(sub(pl.transform.position, g.transform.position)); if (d.sqrMagnitude > 1e-4) g.transform.rotation = Quaternion.LookRotation(d); } break; }
      case 'damage': for (const g of T()) Gravity.damage(g, +p.amount || 0, g.transform.position, V(0, 1, 0), this.gameObject); break;
      case 'heal': for (const g of T()) { const h = g.GetComponentInChildren(Health); if (h) h.Heal(+p.amount || 0); } break;
      case 'kill': for (const g of T()) { const h = g.GetComponentInChildren(Health); if (h) h.Kill(); else UObject.Destroy(g); } break;
      case 'sound': Gravity.sound(p.clip, this.transform.position, +p.volume || 1); break;
      case 'effect': { const at = this.targets(p.at, ctx)[0] || this.gameObject; Gravity.spawn(p.prefab, at.transform.position, Quaternion.identity, 3); break; }
      case 'explode': { const c0 = this.transform.position; const seen = new Set(); for (const c of Physics.OverlapSphere(c0, +p.radius || 4)) { const h = c.GetComponentInParent(Health); if (!h || seen.has(h) || h.gameObject === this.gameObject) continue; seen.add(h); h.TakeDamage(+p.damage || 0, c.transform.position, V(0, 1, 0), this.gameObject); const pc = h.GetComponent(PlayerCharacter); if (pc) pc.Launch(add(mul(flat(sub(h.transform.position, c0)).normalized, 8), V(0, 6, 0))); } if (p.effect) Gravity.spawn(p.effect, c0, Quaternion.identity, 3); const fc = Camera.main && Camera.main.GetComponent(FollowCamera); if (fc) fc.Shake(0.45, 0.4); break; }
      case 'shake': { const fc = Camera.main && Camera.main.GetComponent(FollowCamera); if (fc) fc.Shake(+p.amount || 0.3, +p.seconds || 0.3); break; }
      case 'vibrate': Gravity.vibrate(60); break;
      case 'color': for (const g of T()) for (const r of g.GetComponentsInChildren(Renderer)) if (r.material) r.material.color = p.color instanceof Color ? p.color : new Color(...(p.color || [1, 1, 1, 1])); break;
      case 'anim': for (const g of T()) { const an = g.GetComponentInChildren(Animator); if (an) an.SetTrigger(p.name); } break;
      case 'message': Gravity.showMessage(p.text, +p.seconds || 2.5); break;
      case 'setText': if (p.obj) { const t = p.obj.GetComponent(Text) || p.obj.GetComponent(TextMeshProUGUI); if (t) t.text = fillText(p.text); } break;
      case 'send': Gravity.broadcast(p.message, this.gameObject); break;
      case 'win': if (GameManager.instance) GameManager.instance.Win(); else Gravity.showMessage('YOU WIN!', 4); break;
      case 'lose': if (GameManager.instance) GameManager.instance.Lose(); else Gravity.restart(); break;
      case 'checkpoint': Gravity.respawnPoint = this.transform.position.clone(); Gravity.respawnRot = Quaternion.Euler(0, this.transform.eulerAngles.y, 0); break;
      case 'loadScene': if (p.scene) Gravity.loadScene(p.scene); break;
      case 'restart': Time.timeScale = 1; Gravity.restart(); break;
      case 'next': Time.timeScale = 1; Gravity.nextScene(); break;
      case 'pause': if (GameManager.instance) GameManager.instance.Pause(); else Time.timeScale = 0; break;
      case 'slowmo': { Time.timeScale = Mathf.Clamp(+p.speed || 0.3, 0.05, 1); const secs = +p.seconds || 1; setTimeout(() => { if (Time.timeScale !== 0) Time.timeScale = 1; }, secs * 1000); break; }
      case 'log': Debug.Log(fillText(p.text)); break;
    }
  }
}
nocode(VisualEvents, 'VisualEvents', 'Visual Events', {
  cat: 'Logic', icon: 'events', desc: 'Your game logic without code: "When <something happens> (if <...>) do <actions>". Tap "Edit Events" to add rules.',
  fields: [['rules', 'NoCodeRules', 'Rules', { hidden: true }]],
});

/* ================================================================== taps on objects (OnMouseDown) */
// Unity calls OnMouseDown on scripts of the object under the pointer; scripts and "This object is tapped" use it
export function nocodeFrame(engine) {
  Gravity.$eng = engine;
  if (!Input.GetMouseButtonDown(0) || pointerOverUI()) return;
  const cam = Camera.main; if (!cam) return;
  const ray = cam.ScreenPointToRay(Input.mousePosition); const o = outHit();
  if (!Physics.Raycast(ray.origin, ray.direction, o.r, 1000, -5) || !o.hit || !o.hit.collider) return;
  const targets = new Set([o.hit.collider.gameObject]); const rb = o.hit.collider.GetComponentInParent(Rigidbody); if (rb) targets.add(rb.gameObject);
  for (const go of targets) for (const c of [...go.components]) if (c instanceof MonoBehaviour && c._enabled && typeof c.OnMouseDown === 'function') engine.safeCall(c, 'OnMouseDown');
}
// called when Play starts
export function nocodeStart(engine) { Gravity.$eng = engine; GameVariables.reset(engine.settings.variables); Gravity.respawnPoint = null; Gravity.respawnRot = null; Gravity.lastMessage = ''; Gravity.messageUntil = 0; Gravity.$msgText = null; }
void Application; void LayerMask; void ParticleSystem;
