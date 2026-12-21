// A subset of Unity's Input System package (UnityEngine.InputSystem), the default input in Unity 6:
//   Keyboard.current.spaceKey.wasPressedThisFrame, Keyboard.current[Key.W].isPressed
//   Mouse.current.leftButton.isPressed, Mouse.current.delta.ReadValue(), Mouse.current.position.ReadValue()
//   Touchscreen.current.primaryTouch.position.ReadValue(), Pointer.current
//   Gamepad.current (null: no gamepad), InputAction with bindings and 2D vector composites,
//   action.performed += ctx => ...; action.ReadValue<Vector2>(); InputValue for PlayerInput-style messages.
// It reads the same input as the old Input class, so both can be used in one project.
import { Input, KeyCode } from './core.js';
import { Vector2 } from './math.js';

const keyName = (k) => { const m = /^digit(\d)$/i.exec(k); if (m) return 'Alpha' + m[1]; const n = /^numpad(\d)$/i.exec(k); if (n) return 'Keypad' + n[1];
  const map = { space: 'Space', enter: 'Return', escape: 'Escape', tab: 'Tab', backspace: 'Backspace', leftshift: 'LeftShift', rightshift: 'RightShift', leftctrl: 'LeftControl', rightctrl: 'RightControl', leftalt: 'LeftAlt', rightalt: 'RightAlt',
    uparrow: 'UpArrow', downarrow: 'DownArrow', leftarrow: 'LeftArrow', rightarrow: 'RightArrow', delete: 'Delete', home: 'Home', end: 'End', pageup: 'PageUp', pagedown: 'PageDown', insert: 'Insert', comma: 'Comma', period: 'Period', slash: 'Slash', semicolon: 'Semicolon', quote: 'Quote', minus: 'Minus', equals: 'Equals', backquote: 'BackQuote', leftbracket: 'LeftBracket', rightbracket: 'RightBracket', backslash: 'Backslash', capslock: 'CapsLock', numpadenter: 'KeypadEnter' };
  const l = String(k).toLowerCase(); if (map[l]) return map[l]; if (/^[a-z]$/.test(l)) return l.toUpperCase(); if (/^f\d+$/.test(l)) return l.toUpperCase(); return k; };

export class InputControl {
  constructor(name, read) { this.name = name; this.$read = read; }
  ReadValue() { return this.$read(); }
  get displayName() { return this.name; }
}
export class ButtonControl extends InputControl {
  constructor(name, key) { super(name, () => (this.isPressed ? 1 : 0)); this.$key = key; }
  get isPressed() { return typeof this.$key === 'function' ? this.$key('held') : Input.GetKey(this.$key); }
  get wasPressedThisFrame() { return typeof this.$key === 'function' ? this.$key('down') : Input.GetKeyDown(this.$key); }
  get wasReleasedThisFrame() { return typeof this.$key === 'function' ? this.$key('up') : Input.GetKeyUp(this.$key); }
  IsPressed() { return this.isPressed; }
}
export class Vector2Control extends InputControl {
  get x() { return { ReadValue: () => this.ReadValue().x }; } get y() { return { ReadValue: () => this.ReadValue().y }; }
}

// Key enum: Key.W, Key.Space, Key.Digit1 ...
export const Key = {};
for (const k of 'A B C D E F G H I J K L M N O P Q R S T U V W X Y Z Space Enter Tab Backquote Quote Semicolon Comma Period Slash Backslash LeftBracket RightBracket Minus Equals Digit1 Digit2 Digit3 Digit4 Digit5 Digit6 Digit7 Digit8 Digit9 Digit0 LeftShift RightShift LeftAlt RightAlt LeftCtrl RightCtrl Escape LeftArrow RightArrow UpArrow DownArrow Backspace PageDown PageUp Home End Insert Delete CapsLock Numpad0 Numpad1 Numpad2 Numpad3 Numpad4 Numpad5 Numpad6 Numpad7 Numpad8 Numpad9 NumpadEnter F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12'.split(' ')) Key[k] = k;

export class InputDevice { get enabled() { return true; } MakeCurrent() {} }
export class Keyboard extends InputDevice {
  constructor() {
    super(); this.$keys = new Map();
    for (const k of Object.keys(Key)) { const prop = k.charAt(0).toLowerCase() + k.slice(1) + 'Key'; const c = new ButtonControl(k, keyName(k)); this.$keys.set(k, c); Object.defineProperty(this, prop, { value: c }); }
    this.anyKey = new ButtonControl('anyKey', (m) => m === 'held' ? Input.anyKey : m === 'down' ? Input.anyKeyDown : false);
    this.shiftKey = new ButtonControl('shift', (m) => ['LeftShift', 'RightShift'].some(k => m === 'held' ? Input.GetKey(k) : m === 'down' ? Input.GetKeyDown(k) : Input.GetKeyUp(k)));
    this.ctrlKey = new ButtonControl('ctrl', (m) => ['LeftControl', 'RightControl'].some(k => m === 'held' ? Input.GetKey(k) : m === 'down' ? Input.GetKeyDown(k) : Input.GetKeyUp(k)));
    this.altKey = new ButtonControl('alt', (m) => ['LeftAlt', 'RightAlt'].some(k => m === 'held' ? Input.GetKey(k) : m === 'down' ? Input.GetKeyDown(k) : Input.GetKeyUp(k)));
  }
  get_Item(k) { return this.$keys.get(k) || new ButtonControl(String(k), keyName(k)); } // Keyboard.current[Key.W]
  static get current() { return KEYBOARD; }
}
export class Pointer extends InputDevice {
  constructor() {
    super();
    this.position = new Vector2Control('position', () => { const p = Input.mousePosition; return new Vector2(p.x, p.y); });
    this.delta = new Vector2Control('delta', () => Input._mouseDelta ? Input._mouseDelta.clone() : new Vector2());
    this.press = new ButtonControl('press', 'Mouse0');
  }
  static get current() { return MOUSE; }
}
export class Mouse extends Pointer {
  constructor() {
    super();
    this.leftButton = new ButtonControl('leftButton', 'Mouse0'); this.rightButton = new ButtonControl('rightButton', 'Mouse1'); this.middleButton = new ButtonControl('middleButton', 'Mouse2');
    this.scroll = new Vector2Control('scroll', () => { const s = Input.mouseScrollDelta; return new Vector2(s.x * 120, s.y * 120); });
  }
  WarpCursorPosition() {}
  static get current() { return MOUSE; }
}
export class TouchControl {
  constructor(i) {
    const t = () => (Input._touches || [])[i] || null;
    this.position = new Vector2Control('position', () => { const x = t(); return x ? x.position.clone() : new Vector2(); });
    this.delta = new Vector2Control('delta', () => { const x = t(); return x ? x.deltaPosition.clone() : new Vector2(); });
    this.press = new ButtonControl('press', (m) => { const x = t(); if (m === 'held') return !!x && x.phase !== 3 && x.phase !== 4; if (m === 'down') return !!x && x.phase === 0; return !!x && (x.phase === 3 || x.phase === 4); });
    this.touchId = { ReadValue: () => { const x = t(); return x ? x.fingerId + 1 : 0; } };
    this.phase = { ReadValue: () => { const x = t(); return x ? [1, 2, 3, 4, 5][x.phase] : 0; } };
    this.isInProgress = false; Object.defineProperty(this, 'isInProgress', { get: () => { const x = t(); return !!x && x.phase !== 3 && x.phase !== 4; } });
  }
}
export class Touchscreen extends Pointer {
  constructor() { super(); this.primaryTouch = new TouchControl(0); this.touches = Array.from({ length: 10 }, (_, i) => new TouchControl(i)); this.press = this.primaryTouch.press; this.position = this.primaryTouch.position; this.delta = this.primaryTouch.delta; }
  static get current() { return TOUCH; }
}
export class Gamepad extends InputDevice { static get current() { return null; } static get all() { return []; } }
const KEYBOARD = new Keyboard(), MOUSE = new Mouse(), TOUCH = new Touchscreen();

// what a control path reads: "<Keyboard>/space", "<Mouse>/delta", "<Touchscreen>/primaryTouch/position", "<Pointer>/press"
function controlFor(path) {
  const m = /^<(\w+)>\/(.+)$/.exec(String(path || '').trim()); if (!m) return null;
  const dev = m[1].toLowerCase(), ctl = m[2];
  if (dev === 'keyboard') { if (ctl === 'anyKey') return KEYBOARD.anyKey; const k = Object.keys(Key).find(x => x.toLowerCase() === ctl.toLowerCase()); return k ? KEYBOARD.$keys.get(k) : new ButtonControl(ctl, keyName(ctl)); }
  if (dev === 'mouse' || dev === 'pointer') return { leftbutton: MOUSE.leftButton, rightbutton: MOUSE.rightButton, middlebutton: MOUSE.middleButton, delta: MOUSE.delta, position: MOUSE.position, scroll: MOUSE.scroll, press: MOUSE.leftButton }[ctl.toLowerCase()] || null;
  if (dev === 'touchscreen') { const p = ctl.split('/'); const t = p[0] === 'primaryTouch' ? TOUCH.primaryTouch : /^touch(\d)$/.test(p[0]) ? TOUCH.touches[+p[0].slice(5)] : null; if (p[0] === 'press') return TOUCH.press; if (p[0] === 'position') return TOUCH.position; if (p[0] === 'delta') return TOUCH.delta; return t && p[1] ? t[p[1]] || null : t ? t.press : null; }
  return null; // gamepads are not connected
}
const val = (c) => { if (!c) return 0; const v = c.ReadValue(); return v; };
const mag = (v) => typeof v === 'number' ? Math.abs(v) : v ? Math.hypot(v.x, v.y) : 0;

export const InputActionType = { Value: 0, Button: 1, PassThrough: 2 };
export const InputActionPhase = { Disabled: 0, Waiting: 1, Started: 2, Performed: 3, Canceled: 4 };
export class CallbackContext {
  constructor(action, phase) { this.action = action; this.phase = phase; this.time = performance.now() / 1000; this.control = null; }
  get started() { return this.phase === InputActionPhase.Started; } get performed() { return this.phase === InputActionPhase.Performed; } get canceled() { return this.phase === InputActionPhase.Canceled; }
  ReadValue(T) { return this.action.ReadValue(T); } ReadValueAsButton() { return this.action.IsPressed(); } ReadValueAsObject() { return this.action.ReadValue(); }
}
class CompositeSyntax { constructor(binding) { this.b = binding; } With(part, path) { this.b.parts[part.toLowerCase()] = controlFor(path); return this; } }
const ACTIVE = new Set();
export class InputAction {
  // new InputAction("Jump", InputActionType.Button, "<Keyboard>/space") or new InputAction(binding: "<Keyboard>/space")
  constructor(name = '', type = InputActionType.Value, binding = null, interactions, processors, expectedControlType) {
    if (name && typeof name === 'object') { const o = name; name = o.name || ''; type = o.type ?? InputActionType.Value; binding = o.binding || null; }
    this.name = name; this.type = type; this.bindings = []; this.enabled = false; this.started = null; this.performed = null; this.canceled = null;
    this.$value = 0; this.$pressed = false; this.$down = false; this.$up = false; this.$phase = InputActionPhase.Disabled;
    if (binding) this.AddBinding(binding);
  }
  AddBinding(path) { this.bindings.push({ control: controlFor(path), path }); return this; }
  AddCompositeBinding(kind) { const b = { composite: String(kind).toLowerCase(), parts: {} }; this.bindings.push(b); return new CompositeSyntax(b); }
  Enable() { this.enabled = true; this.$phase = InputActionPhase.Waiting; ACTIVE.add(this); } Disable() { this.enabled = false; this.$phase = InputActionPhase.Disabled; ACTIVE.delete(this); this.$value = 0; this.$pressed = false; }
  Dispose() { this.Disable(); }
  get phase() { return this.$phase; } get triggered() { return this.$down; } get activeControl() { return null; }
  // ReadValue<Vector2>() (scripts pass the type last) / ReadValue<float>()
  ReadValue(T) { const v = this.$value; if (T === Vector2 && typeof v === 'number') return new Vector2(); if (typeof T === 'function' && T !== Vector2 && v && typeof v === 'object') return Math.hypot(v.x, v.y); return v && v.clone ? v.clone() : v; }
  ReadValueAsObject() { return this.$value; }
  IsPressed() { return this.$pressed; } WasPressedThisFrame() { return this.$down; } WasReleasedThisFrame() { return this.$up; } WasPerformedThisFrame() { return this.$down || (this.type !== InputActionType.Button && this.$changed && mag(this.$value) > 0); }
  $read() {
    let best = this.bindings.some(b => b.composite === '2dvector' || b.composite === 'dpad' || (b.control instanceof Vector2Control)) ? new Vector2() : 0;
    for (const b of this.bindings) {
      let v;
      if (b.composite === '2dvector' || b.composite === 'dpad') { const p = b.parts; const g = (k) => (p[k] ? (mag(val(p[k])) > 0.5 ? 1 : 0) : 0); v = new Vector2(g('right') - g('left'), g('up') - g('down')); if (v.x && v.y) { v.x *= Math.SQRT1_2; v.y *= Math.SQRT1_2; } }
      else if (b.composite === '1daxis' || b.composite === 'axis') { const p = b.parts; v = (p.positive ? mag(val(p.positive)) : 0) - (p.negative ? mag(val(p.negative)) : 0); }
      else v = b.control ? val(b.control) : 0;
      if (mag(v) > mag(best)) best = v;
    }
    return best;
  }
  $update() {
    const v = this.$read(); const was = this.$pressed; const now = mag(v) > 0.5 || (this.type !== InputActionType.Button && mag(v) > 0);
    const changed = typeof v === 'number' ? v !== this.$value : !(this.$value && this.$value.x === v.x && this.$value.y === v.y);
    this.$value = v; this.$pressed = now; this.$down = now && !was; this.$up = !now && was; this.$changed = changed;
    const fire = (cb, phase) => { if (cb) cb(new CallbackContext(this, phase)); };
    if (this.$down) { this.$phase = InputActionPhase.Started; fire(this.started, InputActionPhase.Started); this.$phase = InputActionPhase.Performed; fire(this.performed, InputActionPhase.Performed); }
    else if (now && changed && this.type !== InputActionType.Button) fire(this.performed, InputActionPhase.Performed);
    if (this.$up) { this.$phase = InputActionPhase.Canceled; fire(this.canceled, InputActionPhase.Canceled); this.$phase = InputActionPhase.Waiting; }
  }
}
InputAction.CallbackContext = CallbackContext;
export class InputValue { constructor(v) { this.$v = v; } Get() { return this.$v; } get isPressed() { return mag(this.$v) > 0.5; } }
export const InputSystem = { get devices() { return [KEYBOARD, MOUSE, TOUCH]; }, settings: {}, Update() { for (const a of [...ACTIVE]) a.$update(); } };

// update the enabled actions once a frame, right after the old Input class has read the frame's events
const begin = Input.beginFrame.bind(Input);
Input.beginFrame = function () { begin(); try { InputSystem.Update(); } catch (e) { console.error(e); } };
void KeyCode;
