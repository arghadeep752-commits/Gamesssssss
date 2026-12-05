// Cloud PC touch client, built on the noVNC core (served from the PC itself).
//
// The Android app loads  /cloudpc.html#password=..&w=..&h=..&quality=..
// in a WebView and drives it through window.cpc (keys, text, clipboard,
// screen size, keyboard inset). The page reports back through the
// "CloudPC" JavaScript channel when the app provides one.
import RFB from './core/rfb.js';
import keysyms from './core/input/keysymdef.js';

const params = new URLSearchParams(
  location.hash.length > 1 ? location.hash.slice(1) : location.search.slice(1));

const cfg = {
  password: params.get('password') || '',
  width: parseInt(params.get('w') || '0', 10) || 0,
  height: parseInt(params.get('h') || '0', 10) || 0,
  quality: clampInt(params.get('quality'), 0, 9, 6),
  compression: clampInt(params.get('compression'), 0, 9, 2),
  path: params.get('path') || 'websockify',
};

const screenEl = document.getElementById('screen');
const stageEl = document.getElementById('stage');
const statusEl = document.getElementById('status');
const statusText = document.getElementById('status-text');

let rfb = null;
let connected = false;
let attempts = 0;
let retryTimer = null;
let wantedSize = cfg.width && cfg.height ? { w: cfg.width, h: cfg.height } : null;
let resizeTimer = null;
let lastReportedSize = '';
let keyboardInset = 0;
let lastPointerY = null; // in un-shifted page coordinates
let shift = 0;

// X11 keysyms for keys the app's special-keys bar sends.
const KEYS = {
  Escape: 0xff1b, Tab: 0xff09, BackSpace: 0xff08, Return: 0xff0d, Enter: 0xff0d,
  Delete: 0xffff, Insert: 0xff63, Home: 0xff50, End: 0xff57,
  Page_Up: 0xff55, Page_Down: 0xff56,
  Left: 0xff51, Up: 0xff52, Right: 0xff53, Down: 0xff54,
  Control_L: 0xffe3, Control_R: 0xffe4, Shift_L: 0xffe1, Shift_R: 0xffe2,
  Alt_L: 0xffe9, Alt_R: 0xffea, Super_L: 0xffeb, Super_R: 0xffec,
  Menu: 0xff67, Print: 0xff61, Pause: 0xff13, Scroll_Lock: 0xff14, Caps_Lock: 0xffe5,
  F1: 0xffbe, F2: 0xffbf, F3: 0xffc0, F4: 0xffc1, F5: 0xffc2, F6: 0xffc3,
  F7: 0xffc4, F8: 0xffc5, F9: 0xffc6, F10: 0xffc7, F11: 0xffc8, F12: 0xffc9,
};

function clampInt(v, lo, hi, dflt) {
  const n = parseInt(v ?? '', 10);
  if (Number.isNaN(n)) return dflt;
  return Math.max(lo, Math.min(hi, n));
}

function post(msg) {
  try {
    if (window.CloudPC && typeof window.CloudPC.postMessage === 'function') {
      window.CloudPC.postMessage(JSON.stringify(msg));
    }
  } catch (e) { /* the app is not listening */ }
}

function showStatus(text) {
  statusText.textContent = text;
  statusEl.classList.add('show');
}

function hideStatus() {
  statusEl.classList.remove('show');
}

function wsUrl() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${location.host}/${cfg.path}`;
}

function connect() {
  clearTimeout(retryTimer);
  retryTimer = null;
  if (rfb) {
    try { rfb.disconnect(); } catch (e) { /* already closed */ }
    rfb = null;
  }
  showStatus(attempts > 0 ? 'Reconnecting to your PC…' : 'Connecting to your PC…');
  post({ type: 'status', state: 'connecting', attempt: attempts });
  try {
    rfb = new RFB(screenEl, wsUrl(), {
      credentials: { password: cfg.password },
      shared: true,
    });
  } catch (e) {
    scheduleRetry(String(e));
    return;
  }
  rfb.scaleViewport = true;
  rfb.resizeSession = false;
  rfb.clipViewport = false;
  rfb.showDotCursor = true;
  rfb.focusOnClick = true;
  rfb.background = '#000';
  rfb.qualityLevel = cfg.quality;
  rfb.compressionLevel = cfg.compression;

  rfb.addEventListener('connect', onConnect);
  rfb.addEventListener('disconnect', onDisconnect);
  rfb.addEventListener('credentialsrequired', () => {
    rfb.sendCredentials({ password: cfg.password });
  });
  rfb.addEventListener('securityfailure', (e) => {
    post({ type: 'error', kind: 'auth', detail: (e.detail && (e.detail.reason || e.detail.status)) || 'security failure' });
  });
  rfb.addEventListener('clipboard', (e) => {
    post({ type: 'clipboard', text: e.detail.text });
  });
  rfb.addEventListener('bell', () => post({ type: 'bell' }));
  rfb.addEventListener('desktopname', (e) => post({ type: 'name', name: e.detail.name }));
}

function onConnect() {
  connected = true;
  attempts = 0;
  hideStatus();
  post({ type: 'status', state: 'connected' });
  if (wantedSize) applyWantedSize(0);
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
  const delay = Math.min(600 * attempts, 4000);
  showStatus('Reconnecting to your PC…');
  if (reason) post({ type: 'status', state: 'retry', detail: reason });
  clearTimeout(retryTimer);
  retryTimer = setTimeout(connect, delay);
}

// ---- screen size ------------------------------------------------------------

function applyWantedSize(tries) {
  clearTimeout(resizeTimer);
  if (!wantedSize || !rfb || !connected) return;
  const { w, h } = wantedSize;
  if (rfb._fbWidth === w && rfb._fbHeight === h) return;
  if (!rfb._supportsSetDesktopSize) {
    // The server announces resize support with its first screen update.
    if (tries < 40) resizeTimer = setTimeout(() => applyWantedSize(tries + 1), 150);
    else post({ type: 'warn', detail: 'resize not supported by server' });
    return;
  }
  try {
    RFB.messages.setDesktopSize(rfb._sock, w, h, rfb._screenID, rfb._screenFlags);
  } catch (err) {
    post({ type: 'warn', detail: 'resize failed: ' + err });
  }
}

setInterval(() => {
  if (!rfb || !connected) return;
  const s = `${rfb._fbWidth}x${rfb._fbHeight}`;
  if (s !== lastReportedSize && rfb._fbWidth > 0) {
    lastReportedSize = s;
    post({ type: 'size', w: rfb._fbWidth, h: rfb._fbHeight });
  }
}, 1000);

// ---- keyboard ----------------------------------------------------------------

function sendKeysym(keysym, down) {
  if (!rfb || !connected || !keysym) return;
  rfb.sendKey(keysym, null, down);
}

function withModifiers(mods, fn) {
  const held = (mods || []).map((m) => KEYS[m]).filter(Boolean);
  held.forEach((k) => sendKeysym(k, true));
  try { fn(); } finally {
    held.slice().reverse().forEach((k) => sendKeysym(k, false));
  }
}

function tapKeysym(keysym) {
  sendKeysym(keysym, true);
  sendKeysym(keysym, false);
}

function keysymForChar(ch) {
  switch (ch) {
    case '\n': case '\r': return KEYS.Return;
    case '\t': return KEYS.Tab;
    case '\b': return KEYS.BackSpace;
    default: return keysyms.lookup(ch.codePointAt(0));
  }
}

// ---- keyboard inset: keep the touched spot above the phone keyboard -----

function updateShift() {
  let s = 0;
  if (keyboardInset > 0) {
    const vh = window.innerHeight;
    const visibleBottom = vh - keyboardInset - 28;
    const y = lastPointerY == null ? vh * 0.75 : lastPointerY;
    if (y > visibleBottom) s = Math.min(y - visibleBottom + 32, keyboardInset);
  }
  shift = Math.max(0, Math.round(s));
  stageEl.style.transform = shift ? `translateY(${-shift}px)` : '';
}

function rememberPointer(clientY) {
  lastPointerY = clientY + shift;
}

document.addEventListener('touchstart', (e) => {
  if (e.touches && e.touches[0]) rememberPointer(e.touches[0].clientY);
}, { capture: true, passive: true });
document.addEventListener('mousedown', (e) => rememberPointer(e.clientY), { capture: true, passive: true });
document.addEventListener('contextmenu', (e) => e.preventDefault());

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !connected && !retryTimer) connect();
});

// ---- API for the app ---------------------------------------------------------

window.cpc = {
  isConnected: () => connected,
  key(name, mods) {
    const k = KEYS[name];
    if (!k) return false;
    withModifiers(mods, () => tapKeysym(k));
    return true;
  },
  keyDown(name) { sendKeysym(KEYS[name], true); },
  keyUp(name) { sendKeysym(KEYS[name], false); },
  type(text, mods) {
    if (!text) return;
    withModifiers(mods, () => {
      for (const ch of text) tapKeysym(keysymForChar(ch));
    });
  },
  paste(text) {
    if (rfb && connected) rfb.clipboardPasteFrom(text || '');
  },
  ctrlAltDel() {
    if (rfb && connected) rfb.sendCtrlAltDel();
  },
  setResolution(w, h) {
    wantedSize = { w: Math.round(w), h: Math.round(h) };
    applyWantedSize(0);
  },
  setQuality(q) {
    cfg.quality = clampInt(q, 0, 9, 6);
    cfg.compression = cfg.quality >= 8 ? 1 : cfg.quality >= 5 ? 2 : 6;
    if (rfb) {
      rfb.qualityLevel = cfg.quality;
      rfb.compressionLevel = cfg.compression;
    }
  },
  setKeyboardInset(px) {
    keyboardInset = Math.max(0, Number(px) || 0);
    updateShift();
  },
  focus() { if (rfb) rfb.focus(); },
  blur() { if (rfb) rfb.blur(); },
  reconnect() { attempts = 0; connect(); },
  size: () => (rfb ? { w: rfb._fbWidth, h: rfb._fbHeight } : null),
};

post({ type: 'ready' });
connect();
