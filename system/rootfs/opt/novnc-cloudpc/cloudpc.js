// Cloud PC desktop client — touch UI on top of the noVNC core.
//
// Loaded by the Cloud PC app (WebView) or any browser. Settings come from
// the URL hash (#password=..&w=..&h=..&quality=..) or window.CPC_CONFIG.
// The app talks to the page through window.cpc and receives events through
// the "CloudPC" JavaScript channel. The phone-keyboard handling follows
// noVNC's own mobile UI (app/ui.js, MPL-2.0).
import RFB from './core/rfb.js';
import keysyms from './core/input/keysymdef.js';

// ---- configuration ----------------------------------------------------------
const hash = new URLSearchParams(location.hash.length > 1 ? location.hash.slice(1) : location.search.slice(1));
const cfg = Object.assign({
  password: hash.get('password') || '',
  width: parseInt(hash.get('w') || '0', 10) || 0,
  height: parseInt(hash.get('h') || '0', 10) || 0,
  quality: clampInt(hash.get('quality'), 0, 9, 6),
  path: hash.get('path') || 'websockify',
  host: '',
}, window.CPC_CONFIG || {});

const inApp = !!(window.CloudPC && typeof window.CloudPC.postMessage === 'function');
if (!inApp) document.body.classList.add('browser');

const $ = (id) => document.getElementById(id);
const screenEl = $('screen');
const stageEl = $('stage');
const statusEl = $('status');
const statusText = $('status-text');
const kbd = $('kbd');
const fab = $('fab');
const tip = $('tip');
const keysBar = $('keys');
const menu = $('menu');
const scrim = $('scrim');
const dialog = $('dialog');
const toastEl = $('toast');

// ---- state ----------------------------------------------------------------------
let rfb = null;
let connected = false;
let attempts = 0;
let retryTimer = null;
let wantedSize = cfg.width && cfg.height ? { w: cfg.width, h: cfg.height } : null;
let resizeTimer = null;
let lastReportedSize = '';
let appInset = 0;
let shift = 0;
let lastPointerY = null;
let kbdVisible = false;
let lastKbdValue = '';
const mods = new Map(); // keysym name -> 'on' | 'lock'

const KEYS = {
  Escape: 0xff1b, Tab: 0xff09, BackSpace: 0xff08, Return: 0xff0d,
  Delete: 0xffff, Insert: 0xff63, Home: 0xff50, End: 0xff57,
  Page_Up: 0xff55, Page_Down: 0xff56,
  Left: 0xff51, Up: 0xff52, Right: 0xff53, Down: 0xff54,
  Control_L: 0xffe3, Shift_L: 0xffe1, Alt_L: 0xffe9, Super_L: 0xffeb,
  Menu: 0xff67, Print: 0xff61,
  F1: 0xffbe, F2: 0xffbf, F3: 0xffc0, F4: 0xffc1, F5: 0xffc2, F6: 0xffc3,
  F7: 0xffc4, F8: 0xffc5, F9: 0xffc6, F10: 0xffc7, F11: 0xffc8, F12: 0xffc9,
};

const DOM_KEYS = { // KeyboardEvent.key -> keysym name, for keys a keyboard sends as real key events
  Enter: 'Return', Tab: 'Tab', Escape: 'Escape', Delete: 'Delete', Insert: 'Insert',
  Home: 'Home', End: 'End', PageUp: 'Page_Up', PageDown: 'Page_Down',
  ArrowLeft: 'Left', ArrowUp: 'Up', ArrowRight: 'Right', ArrowDown: 'Down',
  F1: 'F1', F2: 'F2', F3: 'F3', F4: 'F4', F5: 'F5', F6: 'F6',
  F7: 'F7', F8: 'F8', F9: 'F9', F10: 'F10', F11: 'F11', F12: 'F12',
};

function clampInt(v, lo, hi, dflt) {
  const n = parseInt(v ?? '', 10);
  return Number.isNaN(n) ? dflt : Math.max(lo, Math.min(hi, n));
}

function post(msg) {
  if (!inApp) return;
  try { window.CloudPC.postMessage(JSON.stringify(msg)); } catch (e) { /* app gone */ }
}

function store(key, value) {
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem('cpc.' + key) || 'null');
    localStorage.setItem('cpc.' + key, JSON.stringify(value));
  } catch (e) { return null; }
  return value;
}

// ---- connection -------------------------------------------------------------------
function wsUrl() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${cfg.host || location.host}/${cfg.path}`;
}

function setStatus(text) {
  if (text) {
    statusText.textContent = text;
    statusEl.classList.add('show');
  } else {
    statusEl.classList.remove('show');
  }
}

function connect() {
  clearTimeout(retryTimer);
  retryTimer = null;
  if (rfb) {
    try { rfb.disconnect(); } catch (e) { /* closed */ }
    rfb = null;
  }
  setStatus(attempts > 0 ? 'Reconnecting to your PC…' : 'Connecting to your PC…');
  post({ type: 'status', state: 'connecting', attempt: attempts });
  try {
    rfb = new RFB(screenEl, wsUrl(), { credentials: { password: cfg.password }, shared: true });
  } catch (e) {
    scheduleRetry(String(e));
    return;
  }
  rfb.scaleViewport = true;
  rfb.resizeSession = false;
  rfb.clipViewport = false;
  rfb.showDotCursor = true;
  rfb.focusOnClick = !kbdVisible;
  rfb.background = '#000';
  rfb.qualityLevel = cfg.quality;
  rfb.compressionLevel = compressionFor(cfg.quality);

  rfb.addEventListener('connect', onConnect);
  rfb.addEventListener('disconnect', onDisconnect);
  rfb.addEventListener('credentialsrequired', () => rfb.sendCredentials({ password: cfg.password }));
  rfb.addEventListener('securityfailure', (e) => {
    post({ type: 'error', kind: 'auth', detail: (e.detail && (e.detail.reason || e.detail.status)) || 'security failure' });
  });
  rfb.addEventListener('clipboard', (e) => onRemoteClipboard(e.detail.text));
  rfb.addEventListener('bell', () => post({ type: 'bell' }));
}

function onConnect() {
  connected = true;
  attempts = 0;
  setStatus(null);
  post({ type: 'status', state: 'connected' });
  // Keys from a Bluetooth/USB keyboard go to the PC right away.
  if (!kbdVisible) { try { rfb.focus(); } catch (e) { /* not ready */ } }
  if (wantedSize) applyWantedSize(0);
  showTipOnce();
}

function onDisconnect(e) {
  const clean = !!(e && e.detail && e.detail.clean);
  connected = false;
  rfb = null;
  post({ type: 'status', state: 'disconnected', clean });
  scheduleRetry();
}

function scheduleRetry(reason) {
  attempts += 1;
  setStatus('Reconnecting to your PC…');
  if (reason) post({ type: 'status', state: 'retry', detail: reason });
  clearTimeout(retryTimer);
  retryTimer = setTimeout(connect, Math.min(600 * attempts, 4000));
}

function compressionFor(q) {
  return q >= 8 ? 1 : q >= 5 ? 2 : 6;
}

// ---- screen size ------------------------------------------------------------------------
function applyWantedSize(tries) {
  clearTimeout(resizeTimer);
  if (!wantedSize || !rfb || !connected) return;
  const { w, h } = wantedSize;
  if (rfb._fbWidth === w && rfb._fbHeight === h) return;
  if (!rfb._supportsSetDesktopSize) {
    if (tries < 50) resizeTimer = setTimeout(() => applyWantedSize(tries + 1), 150);
    else post({ type: 'warn', detail: 'screen size change not supported' });
    return;
  }
  try {
    RFB.messages.setDesktopSize(rfb._sock, w, h, rfb._screenID, rfb._screenFlags);
  } catch (err) {
    post({ type: 'warn', detail: 'screen size change failed: ' + err });
  }
}

function sizePresets() {
  const vw = Math.max(window.innerWidth, 1);
  const vh = Math.max(window.innerHeight, 1);
  const aspect = Math.min(0.75, Math.max(0.42, Math.min(vw, vh) / Math.max(vw, vh)));
  return [
    { label: 'Big', w: 1024 },
    { label: 'Normal', w: 1280 },
    { label: 'More space', w: 1600 },
    { label: 'Full HD', w: 1920 },
  ].map((p) => {
    let h = Math.max(480, Math.round(p.w * aspect));
    h -= h % 2;
    return { ...p, h };
  });
}

function renderSizes() {
  const box = $('sizes');
  box.textContent = '';
  const cur = rfb ? rfb._fbWidth : (wantedSize ? wantedSize.w : 0);
  for (const p of sizePresets()) {
    const b = document.createElement('button');
    b.className = 'chip' + (p.w === cur ? ' active' : '');
    b.type = 'button';
    b.tabIndex = -1;
    b.innerHTML = `${p.label}<small>${p.w}×${p.h}</small>`;
    b.addEventListener('click', () => {
      setResolution(p.w, p.h);
      post({ type: 'resolution', w: p.w, h: p.h });
      toast(`Screen size ${p.w}×${p.h}`);
      setTimeout(renderSizes, 600);
    });
    box.appendChild(b);
  }
}

function setResolution(w, h) {
  wantedSize = { w: Math.round(w), h: Math.round(h) };
  applyWantedSize(0);
}

function setQuality(q) {
  cfg.quality = clampInt(q, 0, 9, 6);
  if (rfb) {
    rfb.qualityLevel = cfg.quality;
    rfb.compressionLevel = compressionFor(cfg.quality);
  }
  document.querySelectorAll('[data-quality]').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.quality) === cfg.quality);
  });
}

setInterval(() => {
  if (!rfb || !connected) return;
  const s = `${rfb._fbWidth}x${rfb._fbHeight}`;
  if (s !== lastReportedSize && rfb._fbWidth > 0) {
    lastReportedSize = s;
    post({ type: 'size', w: rfb._fbWidth, h: rfb._fbHeight });
  }
}, 1000);

// ---- sending keys --------------------------------------------------------------------------
function sendKeysym(keysym, down) {
  if (rfb && connected && keysym) rfb.sendKey(keysym, null, down);
}

function tap(keysym) {
  sendKeysym(keysym, true);
  sendKeysym(keysym, false);
}

function activeMods(extra) {
  const names = new Set(extra || []);
  for (const name of mods.keys()) names.add(name);
  return [...names];
}

function withMods(names, fn) {
  const held = names.map((n) => KEYS[n]).filter(Boolean);
  held.forEach((k) => sendKeysym(k, true));
  try { fn(); } finally { held.slice().reverse().forEach((k) => sendKeysym(k, false)); }
}

function releaseOneShotMods() {
  let changed = false;
  for (const [name, mode] of mods) {
    if (mode === 'on') { mods.delete(name); changed = true; }
  }
  if (changed) renderMods();
}

function keysymForChar(ch) {
  switch (ch) {
    case '\n': case '\r': return KEYS.Return;
    case '\t': return KEYS.Tab;
    case '\b': return KEYS.BackSpace;
    default: return keysyms.lookup(ch.codePointAt(0));
  }
}

function pressKey(name, extraMods) {
  const k = KEYS[name];
  if (!k) return false;
  withMods(activeMods(extraMods), () => tap(k));
  releaseOneShotMods();
  return true;
}

function typeText(text, extraMods) {
  if (!text) return;
  withMods(activeMods(extraMods), () => {
    for (const ch of text) tap(keysymForChar(ch));
  });
  releaseOneShotMods();
}

// ---- phone keyboard ------------------------------------------------------------------------
const KBD_FILL = 100;

function kbdReset() {
  kbd.value = '_'.repeat(KBD_FILL - 1);
  lastKbdValue = kbd.value;
}

function showKeyboard() {
  kbdReset();
  kbd.focus({ preventScroll: true });
  // Some keyboards need the caret at the end to send backspace.
  try { kbd.setSelectionRange(kbd.value.length, kbd.value.length); } catch (e) { /* ignore */ }
  showKeys(true);
}

function hideKeyboard() {
  kbd.blur();
}

kbd.addEventListener('focus', () => {
  kbdVisible = true;
  if (rfb) rfb.focusOnClick = false;
  post({ type: 'keyboard', visible: true });
  renderMods();
});

kbd.addEventListener('blur', () => {
  kbdVisible = false;
  if (rfb) rfb.focusOnClick = true;
  post({ type: 'keyboard', visible: false });
  renderMods();
});

kbd.addEventListener('input', (event) => {
  if (!rfb) return;
  const newValue = event.target.value;
  if (!lastKbdValue) kbdReset();
  const oldValue = lastKbdValue;
  let newLen;
  try { newLen = Math.max(event.target.selectionStart, newValue.length); } catch (err) { newLen = newValue.length; }
  const oldLen = oldValue.length;
  let inputs = newLen - oldLen;
  let backspaces = inputs < 0 ? -inputs : 0;
  for (let i = 0; i < Math.min(oldLen, newLen); i++) {
    if (newValue.charAt(i) !== oldValue.charAt(i)) {
      inputs = newLen - i;
      backspaces = oldLen - i;
      break;
    }
  }
  const names = activeMods();
  withMods(names, () => {
    for (let i = 0; i < backspaces; i++) tap(KEYS.BackSpace);
    for (let i = newLen - inputs; i < newLen; i++) {
      const ch = newValue.charAt(i);
      if (ch) tap(keysymForChar(ch));
    }
  });
  if (backspaces || inputs > 0) releaseOneShotMods();

  if (newLen > 2 * KBD_FILL) {
    kbdReset();
  } else if (newLen < 1) {
    // Keep text in the field so backspace always has something to delete.
    kbdReset();
    event.target.blur();
    setTimeout(() => event.target.focus({ preventScroll: true }), 0);
  } else {
    lastKbdValue = newValue;
  }
});

kbd.addEventListener('keydown', (e) => {
  const held = [e.ctrlKey && 'Control_L', e.altKey && 'Alt_L', e.shiftKey && 'Shift_L', e.metaKey && 'Super_L'].filter(Boolean);
  const name = DOM_KEYS[e.key];
  if (name) {
    e.preventDefault();
    pressKey(name, held);
    return;
  }
  // Shortcuts from a hardware keyboard (Ctrl+C ...); plain letters arrive through 'input'.
  if ((e.ctrlKey || e.altKey || e.metaKey) && e.key && e.key.length === 1) {
    e.preventDefault();
    withMods(activeMods(held.filter((m) => m !== 'Shift_L')), () => tap(keysymForChar(e.key)));
    releaseOneShotMods();
  }
});

// Keep the phone keyboard open while the user taps on the PC screen.
document.documentElement.addEventListener('mousedown', (event) => {
  if (document.activeElement !== kbd) return;
  if (event.target === kbd) return;
  event.preventDefault();
}, true);

// ---- special keys bar ------------------------------------------------------------------------
const KEY_BUTTONS = [
  { kb: true, label: '⌨', title: 'Phone keyboard' },
  { name: 'Escape', label: 'Esc' }, { name: 'Tab', label: 'Tab' },
  { mod: 'Control_L', label: 'Ctrl' }, { mod: 'Alt_L', label: 'Alt' },
  { mod: 'Shift_L', label: 'Shift' }, { mod: 'Super_L', label: 'Win' },
  { sep: true },
  { name: 'Left', label: '←' }, { name: 'Up', label: '↑' }, { name: 'Down', label: '↓' }, { name: 'Right', label: '→' },
  { sep: true },
  { name: 'BackSpace', label: '⌫' }, { name: 'Return', label: 'Enter' }, { name: 'Delete', label: 'Del' },
  { name: 'Home', label: 'Home' }, { name: 'End', label: 'End' },
  { name: 'Page_Up', label: 'PgUp' }, { name: 'Page_Down', label: 'PgDn' },
  { sep: true },
  ...Array.from({ length: 12 }, (_, i) => ({ name: `F${i + 1}`, label: `F${i + 1}` })),
  { sep: true },
  { close: true, label: '✕', title: 'Hide keys' },
];

function buildKeysBar() {
  for (const k of KEY_BUTTONS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.tabIndex = -1;
    if (k.sep) { b.className = 'key sep'; b.disabled = true; keysBar.appendChild(b); continue; }
    b.className = 'key' + (k.kb ? ' kb' : '');
    b.textContent = k.label;
    if (k.title) b.title = k.title;
    if (k.mod) b.dataset.mod = k.mod;
    b.addEventListener('click', () => {
      if (k.kb) { kbdVisible ? hideKeyboard() : showKeyboard(); return; }
      if (k.close) { showKeys(false); hideKeyboard(); return; }
      if (k.mod) { cycleMod(k.mod); return; }
      pressKey(k.name);
    });
    keysBar.appendChild(b);
  }
}

function cycleMod(name) {
  const mode = mods.get(name);
  if (!mode) mods.set(name, 'on');
  else if (mode === 'on') mods.set(name, 'lock');
  else mods.delete(name);
  renderMods();
}

function renderMods() {
  keysBar.querySelectorAll('[data-mod]').forEach((b) => {
    const mode = mods.get(b.dataset.mod);
    b.classList.toggle('on', mode === 'on');
    b.classList.toggle('lock', mode === 'lock');
  });
  const kb = keysBar.querySelector('.key.kb');
  if (kb) kb.classList.toggle('on', kbdVisible);
  document.querySelector('[data-act="keyboard"]')?.classList.toggle('active', kbdVisible);
}

function showKeys(on) {
  keysBar.classList.toggle('show', on);
  document.documentElement.style.setProperty('--keys-h', on ? '50px' : '0px');
  document.querySelector('[data-act="keys"]')?.classList.toggle('active', on);
  store('keys', on);
  updateShift();
  placeFab();
}

// ---- keep the touched spot visible above the keyboard ---------------------------------
function keyboardHeight() {
  let vv = 0;
  if (window.visualViewport) {
    vv = Math.max(0, window.innerHeight - window.visualViewport.height - window.visualViewport.offsetTop);
  }
  return Math.max(appInset, vv);
}

function updateShift() {
  const kbH = keyboardHeight();
  document.documentElement.style.setProperty('--kb', `${kbH}px`);
  const covered = kbH + (keysBar.classList.contains('show') ? 50 : 0);
  let s = 0;
  if (kbH > 0) {
    const visibleBottom = window.innerHeight - covered - 24;
    const y = lastPointerY == null ? window.innerHeight * 0.7 : lastPointerY;
    if (y > visibleBottom) s = Math.min(y - visibleBottom + 30, covered);
  }
  shift = Math.max(0, Math.round(s));
  stageEl.style.transform = shift ? `translateY(${-shift}px)` : '';
}

function rememberPointer(clientY, target) {
  if (target && (target.closest('.keys') || target.closest('.menu') || target === fab)) return;
  lastPointerY = clientY + shift;
}

document.addEventListener('touchstart', (e) => {
  if (e.touches && e.touches[0]) rememberPointer(e.touches[0].clientY, e.target);
}, { capture: true, passive: true });
document.addEventListener('mousedown', (e) => rememberPointer(e.clientY, e.target), { capture: true, passive: true });
document.addEventListener('contextmenu', (e) => e.preventDefault());
if (window.visualViewport) window.visualViewport.addEventListener('resize', updateShift);
window.addEventListener('resize', () => { updateShift(); placeFab(); });

// ---- floating button ---------------------------------------------------------------------------
let fabPos = store('fab') || { side: 'right', y: 0.38 };
let drag = null;
let suppressFabClick = 0;
let menuOpenedAt = 0;

function placeFab() {
  const size = 46;
  const maxY = window.innerHeight - size - 8 - (keysBar.classList.contains('show') ? 50 : 0) - keyboardHeight();
  const y = Math.max(8, Math.min(maxY, fabPos.y * window.innerHeight));
  fab.style.top = `${y}px`;
  fab.style.left = fabPos.side === 'left' ? '12px' : '';
  fab.style.right = fabPos.side === 'right' ? '12px' : '';
}

fab.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  fab.setPointerCapture(e.pointerId);
});
fab.addEventListener('pointermove', (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 8) return;
  drag.moved = true;
  fab.classList.add('dragging');
  fab.style.left = `${Math.max(4, Math.min(window.innerWidth - 50, e.clientX - 23))}px`;
  fab.style.right = '';
  fab.style.top = `${Math.max(4, Math.min(window.innerHeight - 50, e.clientY - 23))}px`;
});
fab.addEventListener('pointerup', (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  fab.classList.remove('dragging');
  if (drag.moved) {
    fabPos = { side: e.clientX < window.innerWidth / 2 ? 'left' : 'right', y: e.clientY / window.innerHeight };
    store('fab', fabPos);
    placeFab();
    suppressFabClick = Date.now();
  }
  drag = null;
});
// Open the menu on 'click', not 'pointerup': on touch screens the browser
// sends a click after the tap, which would land on the just-opened backdrop.
fab.addEventListener('click', (e) => {
  e.preventDefault();
  if (Date.now() - suppressFabClick < 500) return; // it was a drag
  toggleMenu();
});
fab.addEventListener('pointercancel', () => { drag = null; fab.classList.remove('dragging'); placeFab(); });

function showTipOnce() {
  if (store('tipShown')) return;
  store('tipShown', true);
  const r = fab.getBoundingClientRect();
  tip.style.top = `${r.top + 10}px`;
  if (fabPos.side === 'right') { tip.style.right = `${window.innerWidth - r.left + 10}px`; tip.style.left = ''; }
  else { tip.style.left = `${r.right + 10}px`; tip.style.right = ''; }
  tip.classList.add('show');
  setTimeout(() => tip.classList.remove('show'), 6000);
}

// ---- menu ------------------------------------------------------------------------------------------
function openMenu() {
  renderSizes();
  setQuality(cfg.quality);
  renderMods();
  menu.classList.add('show');
  scrim.classList.add('show');
  tip.classList.remove('show');
  menuOpenedAt = Date.now();
}

function closeMenu() {
  menu.classList.remove('show');
  scrim.classList.remove('show');
}

function toggleMenu() {
  if (menu.classList.contains('show')) closeMenu(); else openMenu();
}

scrim.addEventListener('click', () => {
  if (Date.now() - menuOpenedAt < 400) return; // the tap that opened the menu
  closeMenu();
});

menu.addEventListener('click', (e) => {
  const q = e.target.closest('[data-quality]');
  if (q) {
    setQuality(Number(q.dataset.quality));
    post({ type: 'quality', q: cfg.quality });
    return;
  }
  const act = e.target.closest('[data-act]');
  if (!act) return;
  switch (act.dataset.act) {
    case 'close': closeMenu(); break;
    case 'keyboard':
      closeMenu();
      if (kbdVisible) hideKeyboard(); else showKeyboard();
      break;
    case 'keys': showKeys(!keysBar.classList.contains('show')); break;
    case 'paste': closeMenu(); requestPaste(); break;
    case 'help': closeMenu(); showHelp(); break;
    case 'reconnect': closeMenu(); attempts = 0; connect(); break;
    case 'home': closeMenu(); post({ type: 'action', action: 'home' }); break;
    case 'shutdown': closeMenu(); confirmShutdown(); break;
    default: break;
  }
});

// ---- clipboard ---------------------------------------------------------------------------------
let lastRemoteClip = null;

function onRemoteClipboard(text) {
  if (!text || text === lastRemoteClip) return;
  lastRemoteClip = text;
  if (inApp) {
    post({ type: 'clipboard', text });
  } else if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).catch(() => {});
  }
}

function requestPaste() {
  if (inApp) {
    post({ type: 'action', action: 'paste' });
    return;
  }
  const done = (text) => { if (text) pasteText(text); };
  if (navigator.clipboard && navigator.clipboard.readText) {
    navigator.clipboard.readText().then(done).catch(() => done(window.prompt('Text to paste into the PC:') || ''));
  } else {
    done(window.prompt('Text to paste into the PC:') || '');
  }
}

/** Puts text on the PC clipboard and enters it into the focused program. */
function pasteText(text) {
  if (!rfb || !connected || !text) return;
  lastRemoteClip = text;
  rfb.clipboardPasteFrom(text);
  if (text.length <= 300 && !/[\r\n]/.test(text)) {
    typeText(text);
    toast('Pasted');
  } else {
    setTimeout(() => withMods(['Control_L'], () => tap(keysyms.lookup('v'.codePointAt(0)))), 150);
    toast('Copied to the PC clipboard (Ctrl+V to paste again)');
  }
}

// ---- dialogs and toast ---------------------------------------------------------------------------
function showDialog(title, html, buttons) {
  $('dialog-title').textContent = title;
  $('dialog-body').innerHTML = html;
  const actions = $('dialog-actions');
  actions.textContent = '';
  for (const btn of buttons) {
    const b = document.createElement('button');
    b.type = 'button';
    b.tabIndex = -1;
    b.className = 'btn' + (btn.kind ? ' ' + btn.kind : '');
    b.textContent = btn.label;
    b.addEventListener('click', () => { closeDialog(); if (btn.onClick) btn.onClick(); });
    actions.appendChild(b);
  }
  dialog.classList.add('show');
}

function closeDialog() {
  dialog.classList.remove('show');
}

dialog.addEventListener('click', (e) => { if (e.target === dialog) closeDialog(); });

function showHelp() {
  showDialog('Using your PC with touch', `
    <table>
      <tr><td>Tap</td><td>Left click</td></tr>
      <tr><td>Long press</td><td>Right click (menus)</td></tr>
      <tr><td>Two-finger tap</td><td>Right click</td></tr>
      <tr><td>Drag</td><td>Select text, move windows, drag files</td></tr>
      <tr><td>Two-finger drag</td><td>Scroll</td></tr>
      <tr><td>Pinch</td><td>Zoom in programs that support it</td></tr>
      <tr><td>Round button</td><td>Keyboard, special keys, paste, screen size, shut down. Drag it to move it.</td></tr>
    </table>
    <p>Special keys: tap <b>Ctrl</b>, <b>Alt</b>, <b>Shift</b> or <b>Win</b> once for the next key only, tap again to keep it held, a third time to release.</p>
    <p>Copying text on the PC copies it to your phone too.</p>`,
  [{ label: 'Got it', kind: 'primary' }]);
}

function confirmShutdown() {
  showDialog('Shut down the PC?', '<p>Open programs close. Your files and installed apps are kept.</p>', [
    { label: 'Cancel' },
    { label: 'Shut down', kind: 'danger', onClick: () => post({ type: 'action', action: 'shutdown' }) },
  ]);
}

let toastTimer = null;
function toast(text, ms = 2200, kind = '') {
  toastEl.textContent = text;
  toastEl.classList.toggle('long', String(text).length > 60);
  toastEl.classList.toggle('warn', kind === 'warn');
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), Math.max(1000, Number(ms) || 2200));
}

// ---- API for the app -------------------------------------------------------------------------------
window.cpc = {
  isConnected: () => connected,
  key: (name, extraMods) => pressKey(name, extraMods),
  keyDown: (name) => sendKeysym(KEYS[name], true),
  keyUp: (name) => sendKeysym(KEYS[name], false),
  type: (text, extraMods) => typeText(text, extraMods),
  paste: (text) => { if (rfb && connected) { lastRemoteClip = text; rfb.clipboardPasteFrom(text || ''); } },
  pasteText,
  ctrlAltDel: () => { if (rfb && connected) rfb.sendCtrlAltDel(); },
  setResolution,
  setQuality,
  setKeyboardInset: (px) => { appInset = Math.max(0, Number(px) || 0); updateShift(); placeFab(); },
  showKeys,
  showKeyboard,
  hideKeyboard,
  openMenu,
  closeMenu,
  toggleMenu,
  handleBack: () => {
    if (dialog.classList.contains('show')) closeDialog();
    else if (menu.classList.contains('show')) closeMenu();
    else if (kbdVisible) hideKeyboard();
    else openMenu();
  },
  toast,
  reconnect: () => { attempts = 0; connect(); },
  size: () => (rfb ? { w: rfb._fbWidth, h: rfb._fbHeight } : null),
};

// ---- start ----------------------------------------------------------------------------------------
buildKeysBar();
showKeys(!!store('keys'));
setQuality(cfg.quality);
placeFab();
post({ type: 'ready' });
connect();
