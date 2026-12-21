// Core Unity-style object model: UObject, GameObject, Component, Transform, Behaviour, MonoBehaviour,
// plus Time, Debug, Input, PlayerPrefs, Application, Screen, coroutine yield instructions.
import * as THREE from './lib/three/three.module.js';
import { Vector3, Vector2, Quaternion, Color, Rect, Mathf } from './math.js';
import { $str, $isnull, $is, NullReferenceException, MissingReferenceException, ArgumentException, List, toCsException, formatFloat } from './bcl.js';

export const ctx = { engine: null };          // the running engine (set by Engine)
export const ComponentTypes = new Map();     // name -> class (built-in components)
export function registerComponent(cls, opts = {}) {
  cls.$typeName = opts.name || cls.name; cls.$menu = opts.menu || null; cls.$single = opts.single !== false && opts.single !== undefined ? true : !!opts.single;
  if (opts.requires) cls.$requires = opts.requires;
  if (opts.icon) cls.$icon = opts.icon;
  ComponentTypes.set(cls.$typeName, cls);
  return cls;
}
export function typeNameOf(c) { return c.constructor.$typeName || c.constructor.name; }

/* ------------------------------------------------------------------ Time */
export const Time = {
  time: 0, deltaTime: 0, unscaledDeltaTime: 0, unscaledTime: 0, fixedDeltaTime: 0.02, fixedUnscaledDeltaTime: 0.02, fixedTime: 0,
  timeScale: 1, frameCount: 0, realtimeSinceStartup: 0, timeSinceLevelLoad: 0, smoothDeltaTime: 0, maximumDeltaTime: 0.3333333, inFixedTimeStep: false,
  get realtimeSinceStartupAsDouble() { return this.realtimeSinceStartup; }, get timeAsDouble() { return this.time; },
};
Mathf.$time = Time;

/* ------------------------------------------------------------------ Debug */
export const LogType = { Error: 0, Assert: 1, Warning: 2, Log: 3, Exception: 4 };
function logMsg(m) { if (m === null || m === undefined) return 'Null'; if (m && m.$destroyed) return 'null'; return $str(m); }
export const Debug = {
  sink: null, isDebugBuild: true, developerConsoleVisible: false, unityLogger: { logEnabled: true },
  _emit(type, msg, ctxObj, stack) { if (this.sink) this.sink(type, msg, ctxObj, stack); else (type === 'error' ? console.error : type === 'warning' ? console.warn : console.log)(msg); },
  Log(m, c) { this._emit('log', logMsg(m), c, new Error().stack); },
  LogWarning(m, c) { this._emit('warning', logMsg(m), c, new Error().stack); },
  LogError(m, c) { this._emit('error', logMsg(m), c, new Error().stack); },
  LogException(e, c) { const x = toCsException(e); this._emit('error', `${x.name}: ${x.message}`, c, x.stack); },
  LogFormat(f, ...a) { this.Log(ctx.engine ? ctx.engine.U.String_.Format(f, ...a) : f); },
  LogWarningFormat(f, ...a) { this.LogWarning(ctx.engine ? ctx.engine.U.String_.Format(f, ...a) : f); },
  LogErrorFormat(f, ...a) { this.LogError(ctx.engine ? ctx.engine.U.String_.Format(f, ...a) : f); },
  Assert(cond, msg) { if (!cond) this._emit('error', 'Assertion failed' + (msg ? ': ' + $str(msg) : ''), null, new Error().stack); },
  DrawLine(a, b, color = Color.white, duration = 0) { ctx.engine && ctx.engine.debugLine(a, b, color, duration); },
  DrawRay(o, d, color = Color.white, duration = 0) { ctx.engine && ctx.engine.debugLine(o, Vector3.op_Addition(o, d), color, duration); },
  Break() { ctx.engine && ctx.engine.requestPause && ctx.engine.requestPause(); },
  ClearDeveloperConsole() {},
};
export function print(m) { Debug.Log(m); }

/* ------------------------------------------------------------------ yield instructions */
export class YieldInstruction {}
export class WaitForSeconds extends YieldInstruction { constructor(s) { super(); this.seconds = s; } }
export class WaitForSecondsRealtime extends YieldInstruction { constructor(s) { super(); this.waitTime = s; } }
export class WaitForEndOfFrame extends YieldInstruction {}
export class WaitForFixedUpdate extends YieldInstruction {}
export class CustomYieldInstruction extends YieldInstruction { get keepWaiting() { return false; } }
export class WaitUntil extends CustomYieldInstruction { constructor(f) { super(); this.f = f; } get keepWaiting() { return !this.f(); } }
export class WaitWhile extends CustomYieldInstruction { constructor(f) { super(); this.f = f; } get keepWaiting() { return !!this.f(); } }
export class Coroutine extends YieldInstruction { constructor(gen, owner) { super(); this.gen = gen; this.owner = owner; this.done = false; this.wait = null; this.waitKind = null; } }
export class AsyncOperation extends YieldInstruction { constructor() { super(); this.isDone = false; this.progress = 0; this.allowSceneActivation = true; this.priority = 0; this.completed = null; } }

/* ------------------------------------------------------------------ input */
export const KeyCode = {};
for (const k of ('None Backspace Delete Tab Clear Return Pause Escape Space Keypad0 Keypad1 Keypad2 Keypad3 Keypad4 Keypad5 Keypad6 Keypad7 Keypad8 Keypad9 KeypadPeriod KeypadDivide KeypadMultiply KeypadMinus KeypadPlus KeypadEnter KeypadEquals ' +
  'UpArrow DownArrow RightArrow LeftArrow Insert Home End PageUp PageDown F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12 Alpha0 Alpha1 Alpha2 Alpha3 Alpha4 Alpha5 Alpha6 Alpha7 Alpha8 Alpha9 ' +
  'Exclaim DoubleQuote Hash Dollar Percent Ampersand Quote LeftParen RightParen Asterisk Plus Comma Minus Period Slash Colon Semicolon Less Equals Greater Question At LeftBracket Backslash RightBracket Caret Underscore BackQuote ' +
  'A B C D E F G H I J K L M N O P Q R S T U V W X Y Z Numlock CapsLock ScrollLock RightShift LeftShift RightControl LeftControl RightAlt LeftAlt LeftCommand RightCommand LeftWindows RightWindows Menu ' +
  'Mouse0 Mouse1 Mouse2 Mouse3 Mouse4 JoystickButton0 JoystickButton1 JoystickButton2 JoystickButton3').split(' ')) KeyCode[k] = k;
Object.freeze(KeyCode);
const DOM_KEY = { ' ': 'Space', Enter: 'Return', Escape: 'Escape', Backspace: 'Backspace', Tab: 'Tab', ArrowUp: 'UpArrow', ArrowDown: 'DownArrow', ArrowLeft: 'LeftArrow', ArrowRight: 'RightArrow', Delete: 'Delete', Insert: 'Insert', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', CapsLock: 'CapsLock', ',': 'Comma', '.': 'Period', '/': 'Slash', ';': 'Semicolon', "'": 'Quote', '[': 'LeftBracket', ']': 'RightBracket', '\\': 'Backslash', '-': 'Minus', '=': 'Equals', '`': 'BackQuote' };
function domToKeyCode(e) {
  if (e.code === 'ShiftLeft') return 'LeftShift'; if (e.code === 'ShiftRight') return 'RightShift'; if (e.code === 'ControlLeft') return 'LeftControl'; if (e.code === 'ControlRight') return 'RightControl';
  if (e.code === 'AltLeft') return 'LeftAlt'; if (e.code === 'AltRight') return 'RightAlt'; if (/^Digit\d$/.test(e.code)) return 'Alpha' + e.code[5]; if (/^Numpad\d$/.test(e.code)) return 'Keypad' + e.code[6];
  if (/^Key[A-Z]$/.test(e.code)) return e.code[3]; if (/^F\d+$/.test(e.key)) return e.key;
  return DOM_KEY[e.key] || null;
}
const NAME_TO_KEY = { space: 'Space', escape: 'Escape', return: 'Return', enter: 'Return', up: 'UpArrow', down: 'DownArrow', left: 'LeftArrow', right: 'RightArrow', 'left shift': 'LeftShift', 'right shift': 'RightShift', 'left ctrl': 'LeftControl', 'right ctrl': 'RightControl', 'left alt': 'LeftAlt', tab: 'Tab', backspace: 'Backspace' };
function normKey(k) { if (typeof k !== 'string') return String(k); if (KeyCode[k]) return k; const l = k.toLowerCase(); if (NAME_TO_KEY[l]) return NAME_TO_KEY[l]; if (/^[a-z]$/.test(l)) return l.toUpperCase(); if (/^[0-9]$/.test(l)) return 'Alpha' + l; return k; }
export const TouchPhase = { Began: 0, Moved: 1, Stationary: 2, Ended: 3, Canceled: 4 };
export class Touch { constructor() { this.fingerId = 0; this.position = new Vector2(); this.rawPosition = new Vector2(); this.deltaPosition = new Vector2(); this.deltaTime = 0; this.tapCount = 1; this.phase = 0; this.pressure = 1; this.radius = 10; this.type = 0; } }
// Input Manager axes (Project Settings > Input Manager), like Unity's defaults
export const DEFAULT_INPUT_AXES = [
  { name: 'Horizontal', neg: 'LeftArrow', pos: 'RightArrow', altNeg: 'A', altPos: 'D', gravity: 3, dead: 0.001, sensitivity: 3, snap: true, invert: false },
  { name: 'Vertical', neg: 'DownArrow', pos: 'UpArrow', altNeg: 'S', altPos: 'W', gravity: 3, dead: 0.001, sensitivity: 3, snap: true, invert: false },
  { name: 'Fire1', neg: '', pos: 'LeftControl', altNeg: '', altPos: 'Mouse0', gravity: 1000, dead: 0.001, sensitivity: 1000, snap: false, invert: false },
  { name: 'Fire2', neg: '', pos: 'LeftAlt', altNeg: '', altPos: 'Mouse1', gravity: 1000, dead: 0.001, sensitivity: 1000, snap: false, invert: false },
  { name: 'Fire3', neg: '', pos: 'LeftShift', altNeg: '', altPos: 'Mouse2', gravity: 1000, dead: 0.001, sensitivity: 1000, snap: false, invert: false },
  { name: 'Jump', neg: '', pos: 'Space', altNeg: '', altPos: '', gravity: 1000, dead: 0.001, sensitivity: 1000, snap: false, invert: false },
  { name: 'Submit', neg: '', pos: 'Return', altNeg: '', altPos: 'Space', gravity: 1000, dead: 0.001, sensitivity: 1000, snap: false, invert: false },
  { name: 'Cancel', neg: '', pos: 'Escape', altNeg: '', altPos: '', gravity: 1000, dead: 0.001, sensitivity: 1000, snap: false, invert: false },
];
let AXES = {}, BUTTONS = {};
function configureAxes(list) {
  AXES = {}; BUTTONS = {};
  for (const a of (Array.isArray(list) && list.length ? list : DEFAULT_INPUT_AXES)) {
    if (!a || !a.name) continue;
    const keys = (...k) => k.filter(Boolean).map(normKey);
    if (a.neg || a.altNeg) {
      const ax = AXES[a.name] ||= { neg: [], pos: [], v: a.name === 'Horizontal' ? 'h' : a.name === 'Vertical' ? 'v' : null, g: 3, s: 3, snap: true, dead: 0.001, inv: false };
      ax.neg.push(...keys(a.neg, a.altNeg)); ax.pos.push(...keys(a.pos, a.altPos));
      ax.g = +a.gravity || 0; ax.s = +a.sensitivity || 0; ax.snap = a.snap !== false; ax.dead = +a.dead || 0; ax.inv = !!a.invert;
    } else (BUTTONS[a.name] ||= []).push(...keys(a.pos, a.altPos));
  }
}
configureAxes(null);
export const Input = {
  _keys: new Set(), _down: new Set(), _up: new Set(), _pendDown: new Set(), _pendUp: new Set(),
  _axisSmooth: {}, _virtualAxes: { h: 0, v: 0 }, _virtualButtons: new Set(), _vDown: new Set(), _vUp: new Set(), _vPendDown: new Set(), _vPendUp: new Set(),
  _mouse: new Vector3(), _mouseDelta: new Vector2(), _lookDelta: new Vector2(), _pendMouseDelta: new Vector2(), _pendLook: new Vector2(), _scroll: new Vector2(), _pendScroll: 0,
  _touches: [], _touchMap: new Map(), _acc: new Vector3(0, -1, 0), _el: null, _pxRatio: 1, _height: 0, uiBlocks: null,
  simulateMouseWithTouches: true, multiTouchEnabled: true, compensateSensors: true, backButtonLeavesApp: false,
  get mousePosition() { return this._mouse.clone(); },
  get mouseScrollDelta() { return this._scroll.clone(); },
  get touchCount() { return this._touches.length; },
  get touches() { return this._touches.map(t => Object.assign(new Touch(), t, { position: t.position.clone(), deltaPosition: t.deltaPosition.clone() })); },
  get touchSupported() { return true; },
  get anyKey() { return this._keys.size > 0 || this._virtualButtons.size > 0; },
  get anyKeyDown() { return this._down.size > 0 || this._vDown.size > 0; },
  get acceleration() { return this._acc.clone(); },
  get inputString() { return this._inputString || ''; },
  get mousePresent() { return true; },
  gyro: { enabled: false, attitude: Quaternion.identity, rotationRate: new Vector3(), gravity: new Vector3(0, -1, 0) },
  compass: { enabled: false, trueHeading: 0, magneticHeading: 0 },
  location: { isEnabledByUser: false, Start() {}, Stop() {} },
  GetTouch(i) { const t = this._touches[i]; if (!t) throw new ArgumentException('Index out of bounds.'); return Object.assign(new Touch(), t, { position: t.position.clone(), deltaPosition: t.deltaPosition.clone() }); },
  GetKey(k) { k = normKey(k); return this._keys.has(k) || this._virtualButtons.has(k); },
  GetKeyDown(k) { k = normKey(k); return this._down.has(k) || this._vDown.has(k); },
  GetKeyUp(k) { k = normKey(k); return this._up.has(k) || this._vUp.has(k); },
  GetMouseButton(b) { return this.GetKey('Mouse' + b); }, GetMouseButtonDown(b) { return this.GetKeyDown('Mouse' + b); }, GetMouseButtonUp(b) { return this.GetKeyUp('Mouse' + b); },
  _btnKeys(name) { const ks = BUTTONS[name] || [normKey(name)]; return ks; },
  GetButton(n) { return this._btnKeys(n).some(k => this.GetKey(k)) || this._virtualButtons.has('btn:' + n); },
  GetButtonDown(n) { return this._btnKeys(n).some(k => this.GetKeyDown(k)) || this._vDown.has('btn:' + n); },
  GetButtonUp(n) { return this._btnKeys(n).some(k => this.GetKeyUp(k)) || this._vUp.has('btn:' + n); },
  configure(list) { configureAxes(list); this._axisSmooth = {}; },
  GetAxisRaw(name) {
    const a = AXES[name];
    if (a) { let v = 0; if (a.pos.some(k => this._keys.has(k))) v += 1; if (a.neg.some(k => this._keys.has(k))) v -= 1; if (a.inv) v = -v; const virt = a.v ? this._virtualAxes[a.v] : 0; return Math.abs(virt) > Math.abs(v) ? virt : v; }
    if (name === 'Mouse X') return this._lookDelta.x; if (name === 'Mouse Y') return this._lookDelta.y;
    if (name === 'Mouse ScrollWheel') return this._scroll.y / 10;
    if (BUTTONS[name]) return this.GetButton(name) ? 1 : 0;
    throw new ArgumentException(`Input Axis ${name} is not setup.\n To change the input settings use: Edit -> Settings -> Input`);
  },
  GetAxis(name) {
    const a = AXES[name];
    if (!a) return this.GetAxisRaw(name);
    const virt = a.v ? this._virtualAxes[a.v] : 0;
    let target = 0; if (a.pos.some(k => this._keys.has(k))) target += 1; if (a.neg.some(k => this._keys.has(k))) target -= 1; if (a.inv) target = -target;
    if (Math.abs(virt) > Math.max(0.001, a.dead) && target === 0) return virt; // analog stick: no smoothing (like a joystick axis)
    let cur = this._axisSmooth[name] || 0; const dt = Time.unscaledDeltaTime || 0.016;
    if (target !== 0) { if (a.snap && Math.sign(cur) !== Math.sign(target) && cur !== 0) cur = 0; cur = Mathf.MoveTowards(cur, target, (a.s || 1000) * dt); }
    else cur = Mathf.MoveTowards(cur, 0, (a.g || 1000) * dt);
    this._axisSmooth[name] = cur; return Math.abs(cur) < a.dead ? 0 : cur;
  },
  ResetInputAxes() { this._axisSmooth = {}; this._keys.clear(); },
  GetJoystickNames() { return []; },
  // --- engine side ---
  attach(el, getHeight) {
    this.detach(); this._el = el; this._getHeight = getHeight;
    const pos = (e) => { const r = el.getBoundingClientRect(); const pr = this._pxRatio; return new Vector2((e.clientX - r.left) * pr, (r.height - (e.clientY - r.top)) * pr); };
    const L = this._listeners = [];
    const on = (t, n, f, o) => { t.addEventListener(n, f, o); L.push([t, n, f, o]); };
    const isUI = (e) => this.uiBlocks && this.uiBlocks(e);
    on(el, 'pointerdown', (e) => {
      if (e.pointerType === 'mouse') { this._pendDown.add('Mouse' + e.button); this._mouse = Vector3.$conv(pos(e)); return; }
      const p = pos(e); const ui = isUI(e);
      const t = { fingerId: this._nextFinger(), id: e.pointerId, position: p, rawPosition: p.clone(), deltaPosition: new Vector2(), phase: TouchPhase.Began, fresh: true, deltaTime: 0, tapCount: 1, ui };
      this._touchMap.set(e.pointerId, t);
      if (this.simulateMouseWithTouches && t.fingerId === 0) { this._pendDown.add('Mouse0'); this._mouse = Vector3.$conv(p); this._mouseTouch = e.pointerId; }
    });
    on(window, 'pointermove', (e) => {
      if (e.pointerType === 'mouse') { const p = pos(e); this._pendMouseDelta.x += e.movementX * 0.1; this._pendMouseDelta.y -= e.movementY * 0.1; if (e.buttons) { this._pendLook.x += e.movementX * 0.1; this._pendLook.y -= e.movementY * 0.1; } this._mouse = Vector3.$conv(p); return; }
      const t = this._touchMap.get(e.pointerId); if (!t) return;
      const p = pos(e); t.pendDelta = (t.pendDelta || new Vector2()); t.pendDelta.x += p.x - t.position.x; t.pendDelta.y += p.y - t.position.y; t.position = p; t.moved = true;
      if (this._mouseTouch === e.pointerId) { this._mouse = Vector3.$conv(p); }
      if (!t.ui && this.touchLook) { this._pendLook.x += (e.movementX || 0) * 0.08; this._pendLook.y -= (e.movementY || 0) * 0.08; }
    });
    const up = (e) => {
      if (e.pointerType === 'mouse') { this._pendUp.add('Mouse' + e.button); return; }
      const t = this._touchMap.get(e.pointerId); if (!t) return;
      t.ended = e.type === 'pointercancel' ? TouchPhase.Canceled : TouchPhase.Ended;
      if (this._mouseTouch === e.pointerId) { this._pendUp.add('Mouse0'); this._mouseTouch = null; }
    };
    on(window, 'pointerup', up); on(window, 'pointercancel', up);
    on(el, 'wheel', (e) => { this._pendScroll += -Math.sign(e.deltaY); }, { passive: true });
    on(window, 'keydown', (e) => { if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return; const k = domToKeyCode(e); if (!k) return; if (!this._keys.has(k)) this._pendDown.add(k); this._inputString = (this._inputString || '') + (e.key.length === 1 ? e.key : ''); if (this.captureKeys) e.preventDefault(); });
    on(window, 'keyup', (e) => { const k = domToKeyCode(e); if (k) this._pendUp.add(k); });
    on(window, 'blur', () => { for (const k of this._keys) this._pendUp.add(k); });
    on(window, 'devicemotion', (e) => { const g = e.accelerationIncludingGravity; if (g && g.x != null) this._acc = new Vector3(-g.x / 9.81, -g.y / 9.81, -g.z / 9.81); });
  },
  detach() { if (this._listeners) for (const [t, n, f, o] of this._listeners) t.removeEventListener(n, f, o); this._listeners = null; this._touchMap.clear(); this._touches = []; this._keys.clear(); },
  _nextFinger() { const used = new Set([...this._touchMap.values()].map(t => t.fingerId)); let i = 0; while (used.has(i)) i++; return i; },
  pressVirtual(key, down) { if (down) { if (!this._virtualButtons.has(key)) this._vPendDown.add(key); this._virtualButtons.add(key); } else { if (this._virtualButtons.has(key)) this._vPendUp.add(key); this._virtualButtons.delete(key); } },
  // called once at the start of every frame
  beginFrame() {
    this._down = this._pendDown; this._up = this._pendUp; this._pendDown = new Set(); this._pendUp = new Set();
    for (const k of this._down) this._keys.add(k); for (const k of this._up) if (!this._pendDown.has(k)) this._keys.delete(k);
    this._vDown = this._vPendDown; this._vUp = this._vPendUp; this._vPendDown = new Set(); this._vPendUp = new Set();
    this._mouseDelta = this._pendMouseDelta; this._pendMouseDelta = new Vector2();
    this._lookDelta = new Vector2(this._pendLook.x, this._pendLook.y); this._pendLook = new Vector2();
    this._scroll = new Vector2(0, this._pendScroll); this._pendScroll = 0;
    this._inputString = '';
    const list = [];
    for (const [id, t] of this._touchMap) {
      if (t.ui && this.hideUITouches) { if (t.ended !== undefined) this._touchMap.delete(id); continue; }
      if (t.ended !== undefined && t.phase === t.ended) { this._touchMap.delete(id); continue; }
      if (t.fresh) { t.phase = TouchPhase.Began; t.fresh = false; t.deltaPosition = new Vector2(); }
      else if (t.ended !== undefined) { t.phase = t.ended; t.deltaPosition = t.pendDelta || new Vector2(); }
      else { t.deltaPosition = t.pendDelta || new Vector2(); t.phase = t.deltaPosition.sqrMagnitude > 0 ? TouchPhase.Moved : TouchPhase.Stationary; }
      t.pendDelta = null; t.deltaTime = Time.unscaledDeltaTime;
      list.push(t);
    }
    this._touches = list;
  },
};
export const Gyroscope = Input.gyro;

/* ------------------------------------------------------------------ PlayerPrefs / Application / Screen / Cursor */
export const PlayerPrefs = {
  prefix: 'gravity.prefs.', store: (() => { try { return window.localStorage; } catch { return null; } })(), mem: new Map(),
  _g(k) { const key = this.prefix + k; if (this.store) return this.store.getItem(key); return this.mem.has(key) ? this.mem.get(key) : null; },
  _s(k, v) { const key = this.prefix + k; if (this.store) this.store.setItem(key, v); else this.mem.set(key, v); },
  SetInt(k, v) { this._s(k, 'i' + Math.trunc(v)); }, SetFloat(k, v) { this._s(k, 'f' + v); }, SetString(k, v) { this._s(k, 's' + v); },
  GetInt(k, d = 0) { const v = this._g(k); return v && v[0] === 'i' ? parseInt(v.slice(1)) : (v && v[0] === 'f' ? Math.trunc(parseFloat(v.slice(1))) : d); },
  GetFloat(k, d = 0) { const v = this._g(k); return v && (v[0] === 'f' || v[0] === 'i') ? parseFloat(v.slice(1)) : d; },
  GetString(k, d = '') { const v = this._g(k); return v && v[0] === 's' ? v.slice(1) : d; },
  HasKey(k) { return this._g(k) !== null; },
  DeleteKey(k) { const key = this.prefix + k; if (this.store) this.store.removeItem(key); else this.mem.delete(key); },
  DeleteAll() { if (this.store) { for (let i = this.store.length - 1; i >= 0; i--) { const k = this.store.key(i); if (k.startsWith(this.prefix)) this.store.removeItem(k); } } else this.mem.clear(); },
  Save() {},
};
export const RuntimePlatform = { Android: 'Android', IPhonePlayer: 'IPhonePlayer', WindowsEditor: 'WindowsEditor', WebGLPlayer: 'WebGLPlayer', LinuxEditor: 'LinuxEditor' };
export const SystemLanguage = { English: 'English', Hindi: 'Hindi', Bengali: 'Bengali', Unknown: 'Unknown' };
export const Application = {
  isEditor: false, isPlaying: false, platform: 'Android', isMobilePlatform: true, productName: 'Game', companyName: 'Company', version: '1.0', identifier: 'com.company.game', unityVersion: 'Gravity Game Maker 1.0',
  persistentDataPath: '/data/user/0/files', dataPath: '/assets', streamingAssetsPath: '/assets/StreamingAssets', temporaryCachePath: '/cache',
  targetFrameRate: -1, runInBackground: false, systemLanguage: 'English', internetReachability: 2, isFocused: true, genuine: true, backgroundLoadingPriority: 0,
  Quit() { ctx.engine && ctx.engine.quit(); },
  OpenURL(url) { if (window.GravityNative && window.GravityNative.openUrl) window.GravityNative.openUrl(String(url)); else window.open(url, '_blank'); },
  logMessageReceived: null, quitting: null, focusChanged: null,
};
export const NetworkReachability = { NotReachable: 0, ReachableViaCarrierDataNetwork: 1, ReachableViaLocalAreaNetwork: 2 };
export const SleepTimeout = { NeverSleep: -1, SystemSetting: -2 };
export const ScreenOrientation = { Portrait: 1, PortraitUpsideDown: 2, LandscapeLeft: 3, LandscapeRight: 4, AutoRotation: 5, Landscape: 3 };
export const FullScreenMode = { ExclusiveFullScreen: 0, FullScreenWindow: 1, MaximizedWindow: 2, Windowed: 3 };
export const Screen = {
  _w: 1, _h: 1, _dpi: 320,
  get width() { return this._w; }, get height() { return this._h; }, get dpi() { return this._dpi; },
  get safeArea() { return new Rect(0, 0, this._w, this._h); },
  get currentResolution() { return { width: this._w, height: this._h, refreshRate: 60 }; },
  fullScreen: true, fullScreenMode: 1, autorotateToPortrait: true, autorotateToLandscapeLeft: true, autorotateToLandscapeRight: true, autorotateToPortraitUpsideDown: false,
  _orientation: 5,
  get orientation() { return this._orientation; }, set orientation(v) { this._orientation = v; if (window.GravityNative && window.GravityNative.setOrientation) window.GravityNative.setOrientation(v); },
  _sleep: -2, get sleepTimeout() { return this._sleep; }, set sleepTimeout(v) { this._sleep = v; if (window.GravityNative && window.GravityNative.keepScreenOn) window.GravityNative.keepScreenOn(v === -1); },
  SetResolution() {},
  get brightness() { return 1; }, set brightness(v) {},
};
export const CursorLockMode = { None: 0, Locked: 1, Confined: 2 };
export const Cursor = { lockState: 0, visible: true, SetCursor() {} };

/* ------------------------------------------------------------------ UObject */
let nextInstanceId = 1000;
export class UObject {
  constructor() { this.$iid = nextInstanceId += 2; this.$destroyed = false; }
  GetInstanceID() { return this.$iid; }
  GetHashCode() { return this.$iid; }
  Equals(o) { return o === this; }
  get hideFlags() { return 0; } set hideFlags(v) {}
  ToString() { return `${this.name} (${this.constructor.$typeName || this.constructor.name})`; }
  toString() { return this.ToString(); }
  static Destroy(obj, t = 0) { if ($isnull(obj)) return; ctx.engine.destroyLater(obj, t || 0); }
  static DestroyImmediate(obj) { if ($isnull(obj)) return; ctx.engine.destroyNow(obj); }
  static DontDestroyOnLoad(obj) { const go = obj instanceof GameObject ? obj : obj.gameObject; if (go) ctx.engine.dontDestroy(go); }
  static Instantiate(original, a, b, c) {
    if ($isnull(original)) throw new ArgumentException('The Object you want to instantiate is null.');
    let parent = null, pos = null, rot = null, worldStays = false;
    if (a instanceof Vector3 || (a && a.x !== undefined && a.z !== undefined && !(a instanceof Transform))) { pos = a; rot = b || Quaternion.identity; parent = c || null; }
    else if (a instanceof Transform) { parent = a; worldStays = !!b; }
    return ctx.engine.instantiate(original, { parent, pos, rot, worldStays });
  }
  static FindObjectOfType(T, includeInactive) { if (typeof T !== 'function' && typeof includeInactive === 'function') [T, includeInactive] = [includeInactive, T]; return ctx.engine.findObjectsOfType(T, includeInactive, true)[0] || null; }
  static FindAnyObjectByType(T, a) { return UObject.FindObjectOfType(typeof T === 'function' ? T : a); }
  static FindFirstObjectByType(T, a) { return UObject.FindObjectOfType(typeof T === 'function' ? T : a); }
  static FindObjectsOfType(T, includeInactive) { if (typeof T !== 'function' && typeof includeInactive === 'function') [T, includeInactive] = [includeInactive, T]; return ctx.engine.findObjectsOfType(T, includeInactive, false); }
  static FindObjectsByType(T, ...rest) { const t = typeof T === 'function' ? T : rest.find(x => typeof x === 'function'); return ctx.engine.findObjectsOfType(t, false, false); }
  static op_Equality(a, b) { return ($isnull(a) && $isnull(b)) || a === b; }
}

/* ------------------------------------------------------------------ Component base */
export class Component extends UObject {
  constructor() { super(); this.gameObject = null; }
  get transform() { this.$check(); return this.gameObject.transform; }
  get name() { this.$check(); return this.gameObject.name; } set name(v) { this.$check(); this.gameObject.name = v; }
  get tag() { this.$check(); return this.gameObject.tag; } set tag(v) { this.gameObject.tag = v; }
  $check() { if (this.$destroyed || !this.gameObject) { const e = new MissingReferenceException(`The object of type '${this.constructor.$typeName || this.constructor.name}' has been destroyed but you are still trying to access it.\nYour script should either check if it is null or you should not destroy the object.`); throw e; } }
  CompareTag(t) { return this.gameObject.CompareTag(t); }
  GetComponent(T) { return this.gameObject.GetComponent(T); }
  GetComponents(T) { return this.gameObject.GetComponents(T); }
  TryGetComponent(T, r) { if (typeof T !== 'function' && typeof r === 'function') [T, r] = [r, T]; const c = this.gameObject.GetComponent(T); if (r) r.v = c; return !$isnull(c); }
  GetComponentInChildren(T, inc) { return this.gameObject.GetComponentInChildren(T, inc); } // (T, bool) or (bool, T) from scripts: sorted by GameObject
  GetComponentsInChildren(T, inc) { return this.gameObject.GetComponentsInChildren(T, inc); }
  GetComponentInParent(T, inc) { return this.gameObject.GetComponentInParent(T, inc); }
  GetComponentsInParent(T, inc) { return this.gameObject.GetComponentsInParent(T, inc); }
  SendMessage(m, v, o) { this.gameObject.SendMessage(m, v, o); }
  SendMessageUpwards(m, v, o) { this.gameObject.SendMessageUpwards(m, v, o); }
  BroadcastMessage(m, v, o) { this.gameObject.BroadcastMessage(m, v, o); }
  Destroy(o, t) { UObject.Destroy(o, t); } DestroyImmediate(o) { UObject.DestroyImmediate(o); }
  Instantiate(...a) { return UObject.Instantiate(...a); }
  DontDestroyOnLoad(o) { UObject.DontDestroyOnLoad(o); }
  FindObjectOfType(T, i) { return UObject.FindObjectOfType(T, i); } FindObjectsOfType(T, i) { return UObject.FindObjectsOfType(T, i); }
  FindAnyObjectByType(T) { return UObject.FindObjectOfType(T); } FindFirstObjectByType(T) { return UObject.FindObjectOfType(T); } FindObjectsByType(T) { return UObject.FindObjectsOfType(T); }
  // engine hooks (built-in components override these)
  onAttach() {} onDetach() {} onActiveChanged(active) {} onEnabledChanged() {} onValidate() {} editorUpdate(dt) {} onPlayStart() {}
  get $engine() { return this.gameObject && this.gameObject.$engine; }
  static get $schema() { return this.schema || []; }
}
export class Behaviour extends Component {
  constructor() { super(); this._enabled = true; }
  get enabled() { return this._enabled; }
  set enabled(v) { v = !!v; if (v === this._enabled) return; this._enabled = v; if (this.gameObject) this.$engine.onBehaviourEnabledChanged(this); }
  get isActiveAndEnabled() { return this._enabled && !!this.gameObject && this.gameObject.activeInHierarchy; }
}
export class MonoBehaviour extends Behaviour {
  get useGUILayout() { return true; } set useGUILayout(v) {}
  get runInEditMode() { return false; } set runInEditMode(v) {}
  StartCoroutine(r, arg) {
    if (typeof r === 'string') { const f = this[r]; if (typeof f !== 'function') { Debug.LogError(`Coroutine '${r}' couldn't be started!`); return null; } r = f.call(this, arg); }
    if (!r || typeof r.next !== 'function') { Debug.LogError('StartCoroutine requires an IEnumerator'); return null; }
    if (!this.gameObject || !this.gameObject.activeInHierarchy) { Debug.LogError(`Coroutine couldn't be started because the the game object '${this.gameObject ? this.gameObject.name : ''}' is inactive!`); return null; }
    return this.$engine.startCoroutine(this, r);
  }
  StopCoroutine(r) { this.$engine.stopCoroutine(this, r); }
  StopAllCoroutines() { this.$engine.stopAllCoroutines(this); }
  Invoke(name, t) { this.$engine.invoke(this, name, t, -1); }
  InvokeRepeating(name, t, rate) { this.$engine.invoke(this, name, t, rate); }
  CancelInvoke(name) { this.$engine.cancelInvoke(this, name); }
  IsInvoking(name) { return this.$engine.isInvoking(this, name); }
  print(m) { Debug.Log(m); }
  static print(m) { Debug.Log(m); }
  ToString() { return `${this.gameObject ? this.gameObject.name : ''} (${this.constructor.name})`; }
}
for (const n of ['Destroy', 'DestroyImmediate', 'Instantiate', 'DontDestroyOnLoad', 'FindObjectOfType', 'FindObjectsOfType', 'FindAnyObjectByType', 'FindFirstObjectByType', 'FindObjectsByType']) { MonoBehaviour[n] = UObject[n]; Component[n] = UObject[n]; }
export class StateMachineBehaviour extends UObject {}
export class ScriptableObject extends UObject { static CreateInstance(T) { return new T(); } }

/* ------------------------------------------------------------------ Transform */
const Q = (q) => q; // marker
export class Transform extends Component {
  constructor() { super(); this._lp = new Vector3(); this._lr = new Quaternion(); this._ls = new Vector3(1, 1, 1); this._le = null; this._parent = null; this._children = []; this.hasChanged = true; }
  get obj3d() { return this.gameObject.obj3d; }
  $sync() {
    const o = this.gameObject.obj3d;
    o.position.set(this._lp.x, this._lp.y, -this._lp.z);
    o.quaternion.set(-this._lr.x, -this._lr.y, this._lr.z, this._lr.w);
    o.scale.set(this._ls.x, this._ls.y, this._ls.z);
    this.hasChanged = true;
    this.$markMoved();
  }
  $markMoved() { this.$moved = true; for (const c of this._children) c.$markMoved(); if (this.gameObject && this.gameObject.$onMoved) this.gameObject.$onMoved(); }
  // local
  get localPosition() { return this._lp.clone(); } set localPosition(v) { this._lp = new Vector3(v.x, v.y, v.z || 0); this.$sync(); }
  get localRotation() { return this._lr.clone(); } set localRotation(q) { this._lr = new Quaternion(q.x, q.y, q.z, q.w); this._le = null; this.$sync(); }
  get localScale() { return this._ls.clone(); } set localScale(v) { this._ls = new Vector3(v.x, v.y, v.z ?? 1); this.$sync(); }
  get localEulerAngles() { if (this._le && Quaternion.Angle(Quaternion.Euler(this._le.x, this._le.y, this._le.z), this._lr) < 1e-3) return this._le.clone(); return Quaternion.ToEuler(this._lr); }
  set localEulerAngles(v) { this._lr = Quaternion.Euler(v.x, v.y, v.z); this._le = new Vector3(v.x, v.y, v.z); this.$sync(); }
  // world
  get position() { const r = this.gameObject && this.gameObject.$rect; if (r && r.el) return r.screenPosition; return this._parent ? this._parent.TransformPoint(this._lp) : this._lp.clone(); }
  set position(v) { const r = this.gameObject && this.gameObject.$rect; if (r && r.el) { r.screenPosition = v; return; } const w = new Vector3(v.x, v.y, v.z || 0); this._lp = this._parent ? this._parent.InverseTransformPoint(w) : w; this.$sync(); }
  get rotation() { return this._parent ? Quaternion.Mul(this._parent.rotation, this._lr) : this._lr.clone(); }
  set rotation(q) { q = new Quaternion(q.x, q.y, q.z, q.w).normalized; this._lr = this._parent ? Quaternion.Mul(Quaternion.Inverse(this._parent.rotation), q) : q; this._le = null; this.$sync(); }
  get eulerAngles() { if (!this._parent) return this.localEulerAngles; return Quaternion.ToEuler(this.rotation); }
  set eulerAngles(v) { if (!this._parent) { this.localEulerAngles = v; return; } this.rotation = Quaternion.Euler(v.x, v.y, v.z); }
  get lossyScale() { const s = this._ls.clone(); if (this._parent) { const p = this._parent.lossyScale; s.x *= p.x; s.y *= p.y; s.z *= p.z; } return s; }
  get forward() { return Quaternion.Rotate(this.rotation, Vector3.forward); } set forward(v) { this.rotation = Quaternion.LookRotation(v); }
  get right() { return Quaternion.Rotate(this.rotation, Vector3.right); } set right(v) { this.rotation = Quaternion.FromToRotation(Vector3.right, v); }
  get up() { return Quaternion.Rotate(this.rotation, Vector3.up); } set up(v) { this.rotation = Quaternion.FromToRotation(Vector3.up, v); }
  SetPositionAndRotation(p, r) { this.position = p; this.rotation = r; }
  SetLocalPositionAndRotation(p, r) { this._lp = Vector3.$conv(p); this._lr = r.clone(); this._le = null; this.$sync(); }
  GetPositionAndRotation(p, r) { p.v = this.position; r.v = this.rotation; }
  TransformPoint(p, y, z) { if (typeof p === 'number') p = new Vector3(p, y, z); const s = this._ls; let v = Quaternion.Rotate(this._lr, new Vector3(p.x * s.x, p.y * s.y, (p.z || 0) * s.z)); v = new Vector3(v.x + this._lp.x, v.y + this._lp.y, v.z + this._lp.z); return this._parent ? this._parent.TransformPoint(v) : v; }
  InverseTransformPoint(p, y, z) { if (typeof p === 'number') p = new Vector3(p, y, z); let w = this._parent ? this._parent.InverseTransformPoint(p) : Vector3.$conv(p); const d = Quaternion.Rotate(Quaternion.Inverse(this._lr), new Vector3(w.x - this._lp.x, w.y - this._lp.y, w.z - this._lp.z)); const s = this._ls; return new Vector3(s.x ? d.x / s.x : 0, s.y ? d.y / s.y : 0, s.z ? d.z / s.z : 0); }
  TransformDirection(d, y, z) { if (typeof d === 'number') d = new Vector3(d, y, z); return Quaternion.Rotate(this.rotation, d); }
  InverseTransformDirection(d, y, z) { if (typeof d === 'number') d = new Vector3(d, y, z); return Quaternion.Rotate(Quaternion.Inverse(this.rotation), d); }
  TransformVector(v) { const o = this.TransformPoint(Vector3.zero); return Vector3.op_Subtraction(this.TransformPoint(v), o); }
  InverseTransformVector(v) { const o = this.InverseTransformPoint(Vector3.zero); return Vector3.op_Subtraction(this.InverseTransformPoint(v), o); }
  Translate(a, b, c, d) {
    let v, rel;
    if (typeof a === 'number') { v = new Vector3(a, b, c); rel = d; } else { v = Vector3.$conv(a); rel = b; }
    if (rel === undefined || rel === Space.Self) v = this.TransformDirection(v);
    else if (rel instanceof Transform) v = rel.TransformDirection(v);
    const p = this.position; this.position = new Vector3(p.x + v.x, p.y + v.y, p.z + v.z);
  }
  Rotate(a, b, c, d) {
    // Rotate(eulers[, space]) | Rotate(x, y, z[, space]) | Rotate(axis, angle[, space])
    let q, space = Space.Self;
    if (typeof a === 'number') { q = Quaternion.Euler(a, b, c); if (d !== undefined) space = d; }
    else if (typeof b === 'number') { q = Quaternion.AngleAxis(b, a); if (c !== undefined) space = c; if (space === Space.Self) { this._lr = Quaternion.Mul(this._lr, q).normalized; this._le = null; this.$sync(); return; } this.rotation = Quaternion.Mul(q, this.rotation); return; }
    else { q = Quaternion.Euler(a.x, a.y, a.z); if (b !== undefined) space = b; }
    if (space === Space.Self) { this._lr = Quaternion.Mul(this._lr, q).normalized; }
    else { this.rotation = Quaternion.Mul(q, this.rotation); return; }
    this._le = null; this.$sync();
  }
  RotateAround(point, axis, angle) { const q = Quaternion.AngleAxis(angle, axis); const p = this.position; const d = Quaternion.Rotate(q, new Vector3(p.x - point.x, p.y - point.y, p.z - point.z)); this.position = new Vector3(point.x + d.x, point.y + d.y, point.z + d.z); this.rotation = Quaternion.Mul(q, this.rotation); }
  LookAt(t, up = Vector3.up) { const tp = t instanceof Transform ? t.position : Vector3.$conv(t); const p = this.position; const dir = new Vector3(tp.x - p.x, tp.y - p.y, tp.z - p.z); if (dir.sqrMagnitude < 1e-12) return; this.rotation = Quaternion.LookRotation(dir, up); }
  // hierarchy
  get parent() { return this._parent; } set parent(p) { this.SetParent(p, true); }
  get root() { let t = this; while (t._parent) t = t._parent; return t; }
  get childCount() { return this._children.length; }
  get hierarchyCount() { let n = 1; for (const c of this._children) n += c.hierarchyCount; return n; }
  GetChild(i) { const c = this._children[i]; if (!c) throw new (class UnityException extends Error {})('Transform child out of bounds'); return c; }
  *$children() { yield* this._children; }
  [Symbol.iterator]() { return this._children[Symbol.iterator](); }
  Find(path) { const parts = String(path).split('/'); let t = this; for (const p of parts) { t = t._children.find(c => c.gameObject.name === p); if (!t) return null; } return t; }
  FindChild(n) { return this.Find(n); }
  IsChildOf(p) { for (let t = this; t; t = t._parent) if (t === p) return true; return false; }
  DetachChildren() { for (const c of [...this._children]) c.SetParent(null, true); }
  GetSiblingIndex() { const list = this._parent ? this._parent._children : this.gameObject.$engine.roots.map(g => g.transform); return list.indexOf(this); }
  SetSiblingIndex(i) { this.gameObject.$engine.setSiblingIndex(this, i); }
  SetAsFirstSibling() { this.SetSiblingIndex(0); } SetAsLastSibling() { this.SetSiblingIndex(1e9); }
  SetParent(p, worldPositionStays = true) {
    if (p && !(p instanceof Transform)) p = p.transform;
    if (p === this._parent) return;
    if (p && p.IsChildOf(this)) { Debug.LogError('Cannot set parent: the new parent is a child of this transform.'); return; }
    const wp = this.position, wr = this.rotation, ws = this.lossyScale;
    this.gameObject.$engine.reparent(this.gameObject, p);
    if (worldPositionStays) {
      this._lp = p ? p.InverseTransformPoint(wp) : wp;
      this._lr = p ? Quaternion.Mul(Quaternion.Inverse(p.rotation), wr) : wr;
      const ps = p ? p.lossyScale : Vector3.one; this._ls = new Vector3(ps.x ? ws.x / ps.x : ws.x, ps.y ? ws.y / ps.y : ws.y, ps.z ? ws.z / ps.z : ws.z);
      this._le = null;
    }
    this.$sync();
  }
  ToString() { return `${this.gameObject.name} (Transform)`; }
}
export const Space = { World: 0, Self: 1 };
registerComponent(Transform, { name: 'Transform' });
// Transform of a node inside an imported model (a bone or a mesh node). It reads and writes the node of the
// model directly, so animation moves it and objects parented to it (a weapon in a hand) follow the animation.
export class NodeTransform extends Transform {
  get _lp() { const n = this.$node; return n ? new Vector3(n.position.x, n.position.y, -n.position.z) : new Vector3(); }
  set _lp(v) { const n = this.$node; if (n && v) n.position.set(v.x, v.y, -(v.z || 0)); }
  get _lr() { const n = this.$node; if (!n) return new Quaternion(); const q = n.quaternion; return new Quaternion(-q.x, -q.y, q.z, q.w); }
  set _lr(q) { const n = this.$node; if (n && q) n.quaternion.set(-q.x, -q.y, q.z, q.w); }
  get _ls() { const n = this.$node; return n ? new Vector3(n.scale.x, n.scale.y, n.scale.z) : new Vector3(1, 1, 1); }
  set _ls(v) { const n = this.$node; if (n && v) n.scale.set(v.x, v.y, v.z ?? 1); }
  $sync() { this.hasChanged = true; this.$markMoved(); }
}
// Unity's HumanBodyBones (Animator.GetBoneTransform)
export const HumanBodyBones = { Hips: 0, LeftUpperLeg: 1, RightUpperLeg: 2, LeftLowerLeg: 3, RightLowerLeg: 4, LeftFoot: 5, RightFoot: 6, Spine: 7, Chest: 8, Neck: 9, Head: 10,
  LeftShoulder: 11, RightShoulder: 12, LeftUpperArm: 13, RightUpperArm: 14, LeftLowerArm: 15, RightLowerArm: 16, LeftHand: 17, RightHand: 18, LeftToes: 19, RightToes: 20, LeftEye: 21, RightEye: 22, Jaw: 23, UpperChest: 54, LastBone: 55 };
const BONE_PARTS = { 0: ['hips', 'hip', 'pelvis'], 1: ['upperleg', 'upleg', 'thigh'], 3: ['lowerleg', 'leg', 'calf', 'shin', 'knee'], 5: ['foot', 'ankle'], 7: ['spine', 'spine0', 'spine00', 'abdomen', 'torso'], 8: ['chest', 'spine1', 'spine01', 'spine001'],
  9: ['neck'], 10: ['head'], 11: ['shoulder', 'clavicle', 'collar'], 13: ['upperarm', 'arm', 'uparm'], 15: ['lowerarm', 'forearm', 'elbow'], 17: ['hand', 'wrist'], 19: ['toes', 'toe', 'toebase', 'ball'], 21: ['eye'], 23: ['jaw'], 54: ['upperchest', 'spine2', 'spine02', 'spine002'] };
export function boneKey(name) {
  // "mixamorig:LeftForeArm" -> {side:'l', base:'forearm'}; "Hand.R" -> {side:'r', base:'hand'}
  let n = String(name).replace(/^.*[:|]/, '').replace(/^(bip0?0?1|def|org|mch|armature)[_\s.-]*/i, '');
  let side = '';
  const m1 = /^(left|right)[_\s.-]?(.*)$/i.exec(n); if (m1) { side = m1[1][0].toLowerCase(); n = m1[2]; }
  const m2 = /^(.*?)[_\s.-]?(left|right)$/i.exec(n); if (!side && m2) { side = m2[2][0].toLowerCase(); n = m2[1]; }
  const m3 = /^(.*?)[_.\s-]([lr])$/i.exec(n); if (!side && m3) { side = m3[2].toLowerCase(); n = m3[1]; }
  const m4 = /^([lr])[_.\s-](.*)$/i.exec(n); if (!side && m4) { side = m4[1].toLowerCase(); n = m4[2]; }
  return { side, base: n.toLowerCase().replace(/[^a-z0-9]/g, '') };
}
export function findHumanBone(rootT, bone) {
  const id = +bone; const sided = { 1: 'l', 2: 'r', 3: 'l', 4: 'r', 5: 'l', 6: 'r', 11: 'l', 12: 'r', 13: 'l', 14: 'r', 15: 'l', 16: 'r', 17: 'l', 18: 'r', 19: 'l', 20: 'r', 21: 'l', 22: 'r' }[id] || '';
  const partId = { 2: 1, 4: 3, 6: 5, 12: 11, 14: 13, 16: 15, 18: 17, 20: 19, 22: 21 }[id] ?? id;
  const parts = BONE_PARTS[partId]; if (!parts) return null;
  const all = []; const walk = (t) => { for (const c of t._children) { if (c.gameObject.$generated) { all.push(c); walk(c); } } }; walk(rootT);
  for (const want of parts) for (const t of all) { const k = boneKey(t.gameObject.name); if (k.base === want && k.side === sided) return t; }
  return null;
}

/* ------------------------------------------------------------------ GameObject */
export class GameObject extends UObject {
  constructor(name = 'New Game Object', ...types) {
    super();
    this._name = String(name); this.tag = 'Untagged'; this.layer = 0; this.isStatic = false; this._activeSelf = true; this._activeH = true;
    this.components = [];
    this.obj3d = new THREE.Group(); this.obj3d.userData.go = this;
    const eng = ctx.engine; this.$engine = eng;
    this.$sid = eng ? eng.newId() : 'g0';
    const t = new Transform(); t.gameObject = this; this.components.push(t); this.transform = t;
    if (eng && !GameObject.$building) eng.registerGameObject(this, null);
    for (const T of types) this.AddComponent(T);
  }
  get name() { return this._name; } set name(v) { this._name = String(v); this.obj3d.name = this._name; if (this.$engine) this.$engine.changed('name'); }
  get gameObject() { return this; }
  get activeSelf() { return this._activeSelf; }
  get activeInHierarchy() { return this._activeH; }
  get scene() { return this.$engine.activeSceneObject(); }
  get rigidbody() { return this.GetComponent(ComponentTypes.get('Rigidbody')); }
  SetActive(v) { v = !!v; if (v === this._activeSelf) return; this._activeSelf = v; this.$engine.refreshActive(this); }
  SetActiveRecursively(v) { this.SetActive(v); }
  get active() { return this._activeSelf; } set active(v) { this.SetActive(v); }
  CompareTag(t) { if (!this.$engine.isTagDefined(t)) { Debug.LogError(`Tag: ${t} is not defined.`); return false; } return this.tag === t; }
  $match(c, T) {
    if (typeof T === 'string') return (c.constructor.$typeName || c.constructor.name) === T || c.constructor.name === T;
    if (!T) return false;
    if (T.$isInterface) return $is(c, T);
    if (T === Component || T === UObject) return true;
    if (c instanceof T) return true;
    return !!(Object.prototype.hasOwnProperty.call(T, '$matches') && T.$matches(c));
  }
  GetComponent(T) { if (T === Transform || T === 'Transform') return this.transform; for (const c of this.components) if (!c.$destroyed && this.$match(c, T)) return c; return null; }
  GetComponents(T) { const r = new List(); for (const c of this.components) if (!c.$destroyed && this.$match(c, T)) r.push(c); return r.ToArray(); }
  TryGetComponent(T, r) { if (typeof T !== 'function' && typeof r === 'function') [T, r] = [r, T]; const c = this.GetComponent(T); if (r) r.v = c; return !!c; } // TryGetComponent<T>(out x): (out, T) from scripts
  GetComponentInChildren(T, includeInactive = false) {
    if (typeof T !== 'function' && typeof T !== 'string' && (typeof includeInactive === 'function' || typeof includeInactive === 'string')) [T, includeInactive] = [includeInactive, T];
    if (!includeInactive && !this._activeH) return null;
    const c = this.GetComponent(T); if (c && (includeInactive || !(c instanceof Behaviour) || c.enabled || true)) return c;
    for (const ch of this.transform._children) { const r = ch.gameObject.GetComponentInChildren(T, includeInactive); if (r) return r; }
    return null;
  }
  GetComponentsInChildren(T, includeInactive = false) { if (typeof T !== 'function' && typeof T !== 'string' && (typeof includeInactive === 'function' || typeof includeInactive === 'string')) [T, includeInactive] = [includeInactive, T]; const out = []; const walk = (g) => { if (!includeInactive && !g._activeH) return; out.push(...g.GetComponents(T)); for (const ch of g.transform._children) walk(ch.gameObject); }; walk(this); return out; }
  GetComponentInParent(T, includeInactive = false) { if (typeof T !== 'function' && typeof T !== 'string' && (typeof includeInactive === 'function' || typeof includeInactive === 'string')) [T, includeInactive] = [includeInactive, T]; for (let t = this.transform; t; t = t._parent) { if (!includeInactive && !t.gameObject._activeH) continue; const c = t.gameObject.GetComponent(T); if (c) return c; } return null; }
  GetComponentsInParent(T, inc) { if (typeof T !== 'function' && typeof T !== 'string' && (typeof inc === 'function' || typeof inc === 'string')) T = inc; const out = []; for (let t = this.transform; t; t = t._parent) out.push(...t.gameObject.GetComponents(T)); return out; }
  AddComponent(T) {
    if (typeof T === 'string') T = ComponentTypes.get(T) || (this.$engine.scriptClasses && this.$engine.scriptClasses[T]);
    if (!T) { Debug.LogError('AddComponent asking for invalid type'); return null; }
    return this.$engine.addComponent(this, T);
  }
  SendMessage(m, v, opts) { let found = false; for (const c of [...this.components]) if (typeof c[m] === 'function' && (!(c instanceof Behaviour) || true)) { found = true; this.$engine.safeCall(c, m, v === undefined ? [] : [v]); } if (!found && opts !== 1 && opts !== 'DontRequireReceiver' && v !== 1) Debug.LogError(`SendMessage ${m} has no receiver!`); }
  SendMessageUpwards(m, v, o) { for (let t = this.transform; t; t = t._parent) t.gameObject.SendMessage(m, v, 1); }
  BroadcastMessage(m, v, o) { const walk = (g) => { if (!g._activeH) return; g.SendMessage(m, v, 1); for (const c of g.transform._children) walk(c.gameObject); }; walk(this); }
  ToString() { return `${this.name} (UnityEngine.GameObject)`; }
  static Find(name) { return ctx.engine.findByName(name); }
  static FindWithTag(tag) { return ctx.engine.findWithTag(tag)[0] || null; }
  static FindGameObjectWithTag(tag) { return GameObject.FindWithTag(tag); }
  static FindGameObjectsWithTag(tag) { return ctx.engine.findWithTag(tag); }
  static CreatePrimitive(type) { return ctx.engine.createPrimitive(type); }
}
GameObject.$building = false;
export const PrimitiveType = { Sphere: 'Sphere', Capsule: 'Capsule', Cylinder: 'Cylinder', Cube: 'Cube', Plane: 'Plane', Quad: 'Quad' };

/* ------------------------------------------------------------------ UnityEvent */
export class UnityEvent {
  constructor() { this.$listeners = []; this.$persistent = []; }
  AddListener(f) { if (typeof f === 'function') this.$listeners.push(f); }
  RemoveListener(f) { const i = this.$listeners.indexOf(f); if (i >= 0) this.$listeners.splice(i, 1); }
  RemoveAllListeners() { this.$listeners = []; }
  GetPersistentEventCount() { return this.$persistent.length; }
  Invoke(...args) {
    const eng = ctx.engine;
    for (const p of this.$persistent) {
      const go = eng && eng.resolveRef && eng.resolveRef(p.target);
      if (!go || go.$destroyed) continue;
      let target = go;
      if (p.component && p.component !== 'GameObject') target = go.GetComponent(eng.typeByName(p.component));
      if (!target) continue;
      const a = p.mode === 'void' || p.arg === undefined ? args : [p.arg];
      if (p.method.startsWith('set_')) { target[p.method.slice(4)] = a[0]; continue; }
      if (typeof target[p.method] === 'function') eng.safeCall(target, p.method, a);
    }
    for (const f of [...this.$listeners]) { try { f(...args); } catch (e) { eng ? eng.reportError(e) : console.error(e); } }
  }
}
export class UnityAction {}

/* ------------------------------------------------------------------ misc runtime helpers */
export const LayerMask = {
  GetMask(...names) { const n = names.flat(); let m = 0; for (const x of n) { const i = ctx.engine.layerIndex(x); if (i >= 0) m |= 1 << i; } return m; },
  NameToLayer(n) { return ctx.engine.layerIndex(n); }, LayerToName(i) { return ctx.engine.layerName(i); },
};
export const QueryTriggerInteraction = { UseGlobal: 0, Ignore: 1, Collide: 2 };
export const ForceMode = { Force: 0, Acceleration: 5, Impulse: 1, VelocityChange: 2 };
export const ForceMode2D = { Force: 0, Impulse: 1 };
export const SendMessageOptions = { RequireReceiver: 0, DontRequireReceiver: 1 };
export const RigidbodyConstraints = { None: 0, FreezePositionX: 2, FreezePositionY: 4, FreezePositionZ: 8, FreezeRotationX: 16, FreezeRotationY: 32, FreezeRotationZ: 64, FreezePosition: 14, FreezeRotation: 112, FreezeAll: 126 };
export const RigidbodyConstraints2D = { None: 0, FreezePositionX: 1, FreezePositionY: 2, FreezeRotation: 4, FreezePosition: 3, FreezeAll: 7 };
export const RigidbodyType2D = { Dynamic: 0, Kinematic: 1, Static: 2 };
export const CollisionFlags = { None: 0, Sides: 1, Above: 2, Below: 4 };
export const FindObjectsSortMode = { None: 0, InstanceID: 1 };
export const HideFlags = { None: 0, HideInHierarchy: 1, HideInInspector: 2, DontSave: 52, HideAndDontSave: 61 };
export const Resources_ = {};
export const JsonUtility = {
  ToJson(obj, pretty) {
    const meta = obj && obj.constructor && obj.constructor.$meta;
    const conv = (v) => { if (v === null || v === undefined) return null; if (v.$struct) { const o = {}; for (const k of Object.keys(v)) o[k] = v[k]; return o; } if (Array.isArray(v)) return v.map(conv); if (typeof v === 'object' && v.constructor && v.constructor.$meta) return JSON.parse(JsonUtility.ToJson(v)); if (v instanceof UObject) return { instanceID: v.$iid }; return v; };
    const out = {};
    const names = meta ? meta.fields.map(f => f.name) : Object.keys(obj).filter(k => !k.startsWith('$') && !k.startsWith('_'));
    for (const n of names) out[n] = conv(obj[n]);
    return JSON.stringify(out, null, pretty ? 4 : 0);
  },
  FromJson(json, T) { const o = new T(); JsonUtility.FromJsonOverwrite(json, o); return o; },
  FromJsonOverwrite(json, obj) {
    const data = JSON.parse(json);
    for (const [k, v] of Object.entries(data)) {
      const cur = obj[k];
      if (cur && cur.$struct && v && typeof v === 'object') { for (const kk of Object.keys(v)) cur[kk] = v[kk]; }
      else if (Array.isArray(v) && cur && cur.$isList) { cur.length = 0; cur.push(...v); }
      else obj[k] = v;
    }
  },
};
export function formatFloatPublic(v) { return formatFloat(v); }
