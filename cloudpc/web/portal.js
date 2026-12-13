// Cloud PC portal page: setup progress + touch desktop for the Windows PC.
//
// Runs in the Cloud PC Windows app (Android WebView, bridge: window.CloudPCApp)
// or in any browser. The desktop part is a touch UI on top of the noVNC core
// (MPL-2.0); its phone-keyboard handling follows noVNC's own mobile UI.
import RFB from './novnc/core/rfb.js';
import keysyms from './novnc/core/input/keysymdef.js';

// ============================================================================
// environment
// ============================================================================
const app = (window.CloudPCApp && typeof window.CloudPCApp === 'object') ? window.CloudPCApp : null;
const inApp = !!app;
if (!inApp) document.body.classList.add('browser');

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// True when the app offers this bridge method. (Its void methods return
// undefined, so the return value cannot tell whether the call happened.)
function appHas(name) {
  try { return !!(app && typeof app[name] === 'function'); } catch (e) { return false; }
}

function appCall(name, ...args) {
  try {
    if (app && typeof app[name] === 'function') return app[name](...args);
  } catch (e) { /* the app may be older or gone */ }
  return undefined;
}

function store(key, value) {
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem('cpcw.' + key) || 'null');
    if (value === null) localStorage.removeItem('cpcw.' + key);
    else localStorage.setItem('cpcw.' + key, JSON.stringify(value));
  } catch (e) { return null; }
  return value;
}

function fmtBytes(n) {
  n = Number(n) || 0;
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i += 1; }
  return (i <= 1 ? Math.round(n) : n.toFixed(n >= 100 ? 0 : 1)) + ' ' + u[i];
}

function fmtDuration(sec) {
  sec = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h) return `${h} h ${m} min`;
  if (m) return `${m} min`;
  return `${sec} s`;
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ============================================================================
// device profiles (low-end to high-end phones)
// ============================================================================
const PROFILES = {
  lite: {
    id: 'lite', label: 'Lite', q: 2, c: 7, w: 1280, h: 720, sound: false, poll: 6000,
    note: 'For low-end phones and slow or mobile data: smaller screen, lighter picture, no effects.',
  },
  balanced: {
    id: 'balanced', label: 'Balanced', q: 5, c: 4, w: 1366, h: 768, sound: true, poll: 4000,
    note: 'Good picture and smooth on most phones.',
  },
  sharp: {
    id: 'sharp', label: 'Sharp', q: 7, c: 2, w: 1600, h: 900, sound: true, poll: 3000,
    note: 'Crisp text and more space for Unity. Best on fast phones with Wi-Fi.',
  },
  ultra: {
    id: 'ultra', label: 'Ultra', q: 9, c: 1, w: 1920, h: 1080, sound: true, poll: 3000,
    note: 'Full HD at the best quality. For flagships and tablets on fast Wi-Fi.',
  },
};

function deviceInfo() {
  let info = {};
  try {
    const raw = appCall('deviceInfo');
    if (raw) info = JSON.parse(raw) || {};
  } catch (e) { info = {}; }
  const nav = navigator;
  const conn = nav.connection || {};
  const dpr = window.devicePixelRatio || 1;
  const sw = Math.round((window.screen && window.screen.width) || window.innerWidth) * dpr;
  const sh = Math.round((window.screen && window.screen.height) || window.innerHeight) * dpr;
  return {
    memGb: info.ramMb ? info.ramMb / 1024 : (nav.deviceMemory || 4),
    lowRam: !!info.lowRam,
    cores: info.cores || nav.hardwareConcurrency || 4,
    shortPx: info.screenShort || Math.min(sw, sh),
    longPx: info.screenLong || Math.max(sw, sh),
    perfClass: info.perfClass || 0,
    net: info.network || conn.type || '',
    metered: info.metered === true,
    saveData: !!conn.saveData || info.dataSaver === true,
    effectiveType: conn.effectiveType || '',
    model: info.model || '',
  };
}

function autoProfileId(d) {
  const slowNet = /(^|-)2g$|^3g$/.test(d.effectiveType) || d.saveData;
  if (d.lowRam || d.memGb <= 3 || slowNet) return 'lite';
  if (d.memGb <= 4 && d.shortPx <= 800) return 'lite';
  if (d.cores <= 4 && d.perfClass === 0) return 'lite';
  const cellular = d.net === 'cellular' || d.metered;
  if (!cellular && d.memGb >= 8 && (d.shortPx >= 1400 || d.perfClass >= 33)) return 'ultra';
  if (!cellular && d.memGb >= 6 && d.shortPx >= 1080) return 'sharp';
  return 'balanced';
}

let device = deviceInfo();
let profileChoice = store('profile') || 'auto';
let profile = PROFILES[profileChoice === 'auto' ? autoProfileId(device) : profileChoice] || PROFILES.balanced;

function applyProfileClass() {
  document.body.classList.toggle('lite', profile.id === 'lite');
}
applyProfileClass();

// ============================================================================
// portal API
// ============================================================================
async function api(path, { method = 'GET', body, timeout = 15000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(path, {
      method,
      cache: 'no-store',
      credentials: 'same-origin',
      signal: ctrl.signal,
      headers: method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-CloudPC': '1' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (!res.ok) throw new Error((data && data.error) || `HTTP ${res.status}`);
    return data;
  } finally {
    clearTimeout(timer);
  }
}

async function command(cmd, args = {}) {
  const r = await api('/api/command', { method: 'POST', body: { cmd, args } });
  return r.id;
}

async function waitCommand(id, ms = 4000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      const r = await api('/api/command/' + id, { timeout: 4000 });
      if (r.done) return r.result;
    } catch (e) { /* retry */ }
    await sleep(350);
  }
  return null;
}

// ============================================================================
// status / setup view
// ============================================================================
const STEP_MINUTES = { download: 4, install: 20, windows: 8, hub: 3, editor: 18, apps: 5 };
let status = null;
let statusTimer = null;
let mode = 'setup';
let userLeftDesktop = false;
let lastPhase = null;

async function pollStatus() {
  clearTimeout(statusTimer);
  try {
    status = await api('/api/status', { timeout: 10000 });
    renderStatus(status);
    onStatus(status);
  } catch (e) {
    renderOffline(e);
  }
  const hidden = document.visibilityState === 'hidden';
  const starting = status && ['starting', 'preparing', 'booting'].includes(status.phase);
  const every = hidden ? 20000 : starting ? 1500 : (mode === 'desktop' ? Math.max(profile.poll, 5000) : profile.poll);
  statusTimer = setTimeout(pollStatus, every);
}

function setRing(progress, text) {
  const ring = document.querySelector('.ring');
  const fg = $('ring-fg');
  const total = 326.7;
  if (progress == null) {
    ring.classList.add('indeterminate');
  } else {
    ring.classList.remove('indeterminate');
    fg.style.strokeDashoffset = String(total * (1 - clamp(progress, 0, 1)));
  }
  $('ring-text').textContent = text;
}

function renderStatus(s) {
  const pill = $('phase-pill');
  const labels = {
    starting: 'Starting', preparing: 'Preparing', downloading: 'Downloading', installing: 'Installing',
    finishing: 'Finishing', setup: 'Setting up', booting: 'Starting Windows', ready: 'Ready', error: 'Problem',
  };
  pill.textContent = labels[s.phase] || s.phase;
  pill.className = 'pill' + (s.phase === 'ready' ? ' ok' : s.phase === 'error' ? ' err' : s.error ? ' warn' : '');

  $('s-title').textContent = s.title || '';
  $('s-detail').textContent = s.detail || '';

  const steps = s.steps || [];
  const done = steps.filter((x) => x.state === 'done').length;
  if (s.phase === 'ready') setRing(1, '✓');
  else if (s.progress != null) setRing(s.progress, Math.round(s.progress * 100) + '%');
  else setRing(null, steps.length ? `${done}/${steps.length}` : '…');

  const ol = $('steps');
  ol.textContent = '';
  for (const st of steps) {
    const li = document.createElement('li');
    li.className = st.state;
    const mark = st.state === 'done' ? '✓' : (st.state === 'error' || st.state === 'warning') ? '!' : '';
    li.innerHTML = `<span class="mark">${mark}</span><span>${escapeHtml(st.label)}</span>`;
    ol.appendChild(li);
  }

  // Rough time left, from typical step durations.
  let left = 0;
  for (const st of steps) {
    if (st.state === 'pending') left += STEP_MINUTES[st.id] || 3;
    else if (st.state === 'active') left += (STEP_MINUTES[st.id] || 3) * (1 - (s.progress != null ? s.progress : 0.4));
  }
  $('s-eta').textContent = s.phase === 'ready' || s.phase === 'error' || !steps.length ? ''
    : left >= 1 ? `About ${Math.round(left)} min left` : 'Almost there';

  const err = $('s-error');
  if (s.error) {
    err.hidden = false;
    err.textContent = s.phase === 'error'
      ? `Windows could not start: ${s.error}. Restarting the codespace usually fixes it.`
      : `Some extras did not install: ${s.error}. Your PC still works.`;
  } else {
    err.hidden = true;
  }

  $('f-elapsed').textContent = fmtDuration(s.uptime);
  if (s.disk && s.disk.total) {
    const gb = (n) => Math.round(n / 1073741824);
    $('f-disk').textContent = `${gb(s.disk.used)} of ${gb(s.disk.total)} GB`;
  }
  $('f-profile').textContent = profile.label + (profileChoice === 'auto' ? ' (auto)' : '');

  const running = s.windows && s.windows.running;
  $('btn-watch').hidden = !running || s.phase === 'ready';
  $('btn-watch').textContent = s.phase === 'setup' ? 'Use Windows now (Unity keeps installing)' : 'Watch the screen';
  $('btn-watch').classList.toggle('primary', s.phase === 'setup');
  $('btn-open').hidden = s.phase !== 'ready';

  // Busy pill on the desktop while setup still runs or the agent is busy.
  const agentBusy = s.agent && s.agent.busy;
  const busyText = s.phase === 'setup'
    ? `${s.detail || 'Setting up'}${s.progress != null ? ' · ' + Math.round(s.progress * 100) + '%' : ''}`
    : (agentBusy || '');
  $('busy').hidden = !busyText || mode !== 'desktop';
  $('busy-text').textContent = busyText;

  const dot = document.querySelector('.menu .dot');
  if (dot) dot.classList.toggle('off', !(s.agent && s.agent.alive));
}

function renderOffline(e) {
  $('phase-pill').textContent = 'Offline';
  $('phase-pill').className = 'pill warn';
  $('s-title').textContent = 'Waiting for your Cloud PC…';
  $('s-detail').textContent = 'The codespace is starting or not reachable right now. This page retries by itself.';
  setRing(null, '…');
}

function onStatus(s) {
  if (s.phase !== lastPhase) {
    const was = lastPhase;
    lastPhase = s.phase;
    appCall('onPhase', s.phase, s.title || '');
    if (s.phase === 'ready' && was && was !== 'ready') toast('Your PC is ready');
  }
  // An installed PC that is starting: show Windows right away (it boots in front of you).
  const installed = s.windows && s.windows.installed && s.windows.running;
  const setupDone = s.setup && (s.setup.state === 'done' || s.setup.state === 'error');
  if (mode === 'setup' && !userLeftDesktop && (s.phase === 'ready' || (s.phase === 'booting' && installed && setupDone))) showDesktop();
  if (s.agent && s.agent.alive) onAgentAlive(s.agent);
  if (s.phase === 'ready' && s.agent && s.agent.version === '1.0.0') warnOldSetup();
}

// PCs set up by agent 1.0.0 never activate the Windows evaluation (so Windows
// switches itself off about an hour after it starts), their Unity install
// failed, and their agent cannot update itself. Only a new Cloud PC fixes that.
let oldSetupWarned = false;
function warnOldSetup() {
  if (oldSetupWarned) return;
  oldSetupWarned = true;
  showDialog('Please make a new Cloud PC', `
    <p>This Cloud PC was set up by an older version with two bugs: Windows switches itself off about an hour after it starts, and Unity did not install. Both are fixed for new Cloud PCs, and new ones keep themselves up to date.</p>
    <p><b>1.</b> Delete this old one: tap <b>Open My codespaces</b>, then <b>⋯</b> next to it, then <b>Delete</b>.</p>
    <p><b>2.</b> Back in the app, tap <b>Forget this PC</b>, then <b>Create my Cloud PC</b>. Setting it up takes about 20–25 minutes, once.</p>`,
  [
    { label: 'Later' },
    {
      label: 'Open My codespaces',
      onClick: () => {
        if (appHas('openCodespaces')) { appCall('openCodespaces'); return; }
        window.open('https://github.com/codespaces', '_blank');
      },
    },
  ]);
}

function showSetup() {
  mode = 'setup';
  document.body.classList.remove('mode-desktop');
  document.body.classList.add('mode-setup');
  $('desktop').hidden = true;
  closeMenu();
  closeSheet();
  disconnect();
  stopSound();
  appCall('setDesktopMode', false);
  pollStatus();
}

function showDesktop() {
  mode = 'desktop';
  userLeftDesktop = false;
  document.body.classList.remove('mode-setup');
  document.body.classList.add('mode-desktop');
  $('desktop').hidden = false;
  appCall('setDesktopMode', true);
  placeFab();
  updateShift();
  attempts = 0;
  connect();
  if (store('sound') ?? profile.sound) wantSound = true;
}

$('btn-watch').addEventListener('click', showDesktop);
$('btn-open').addEventListener('click', showDesktop);
$('conn-back').addEventListener('click', () => { userLeftDesktop = true; showSetup(); });

// ============================================================================
// desktop connection
// ============================================================================
const screenEl = $('screen');
const stageEl = $('stage');
const connEl = $('conn');
const connText = $('conn-text');
const kbd = $('kbd');
const fab = $('fab');
const tip = $('tip');
const keysBar = $('keys');
const menu = $('menu');
const scrim = $('scrim');
const dialog = $('dialog');
const toastEl = $('toast');

let rfb = null;
let connected = false;
let attempts = 0;
let retryTimer = null;
let appInset = 0;
let shift = 0;
let lastPointerY = null;
let kbdVisible = false;
let lastKbdValue = '';
let frames = 0;
let lastInput = 0;
const mods = new Map(); // keysym name -> 'on' | 'lock'

// Received bytes, for the speed display.
let wsBytes = 0;
const NativeWebSocket = window.WebSocket;

function countBytes(e) {
  const d = e.data;
  wsBytes += (d && (d.byteLength || d.size || d.length)) || 0;
}

function hookSocket(r, tries = 0) {
  const raw = r && r._sock && r._sock._websocket;
  if (raw && raw.addEventListener) raw.addEventListener('message', countBytes);
  else if (tries < 20 && r === rfb) setTimeout(() => hookSocket(r, tries + 1), 50);
}

function wsUrl(path) {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${location.host}/${path}`;
}

function setConn(text, showBack) {
  if (text) {
    connText.textContent = text;
    connEl.classList.add('show');
    $('conn-back').hidden = !showBack;
  } else {
    connEl.classList.remove('show');
  }
}

let quality = clamp(store('quality') ?? profile.q, 0, 9);
let autoQuality = store('autoq') ?? true;

function compressionFor(q) {
  return q >= 8 ? 1 : q >= 6 ? 2 : q >= 4 ? 4 : 7;
}

function connect() {
  clearTimeout(retryTimer);
  retryTimer = null;
  if (mode !== 'desktop') return;
  if (rfb) {
    try { rfb.disconnect(); } catch (e) { /* closed */ }
    rfb = null;
  }
  const running = status && status.windows && status.windows.running;
  setConn(attempts > 0 ? 'Reconnecting to your PC…' : 'Connecting to your PC…', attempts >= 3 || (status && !running));
  try {
    rfb = new RFB(screenEl, wsUrl('websockify'), { shared: true });
  } catch (e) {
    scheduleRetry();
    return;
  }
  rfb.scaleViewport = true;
  rfb.resizeSession = false;
  rfb.clipViewport = false;
  rfb.showDotCursor = true;
  rfb.focusOnClick = !kbdVisible;
  rfb.background = '#000';
  rfb.qualityLevel = quality;
  rfb.compressionLevel = compressionFor(quality);
  rfb.addEventListener('connect', onConnect);
  rfb.addEventListener('disconnect', onDisconnect);
  rfb.addEventListener('bell', () => appCall('vibrate', 30));
  hookSocket(rfb);
  // Frame counter for the speed display.
  const display = rfb._display;
  if (display && typeof display.flip === 'function') {
    const flip = display.flip.bind(display);
    display.flip = (fromQueue) => {
      if (!fromQueue) frames += 1;
      return flip(fromQueue);
    };
  }
}

function disconnect() {
  clearTimeout(retryTimer);
  if (rfb) {
    try { rfb.disconnect(); } catch (e) { /* closed */ }
  }
  rfb = null;
  connected = false;
}

function onConnect() {
  connected = true;
  attempts = 0;
  setConn(null);
  appCall('onDesktop', 'connected');
  if (!kbdVisible) { try { rfb.focus(); } catch (e) { /* not ready */ } }
  showTipOnce();
  if (trackpad) centerCursor();
  if (wantSound) startSound();
}

function onDisconnect() {
  connected = false;
  rfb = null;
  appCall('onDesktop', 'disconnected');
  if (mode === 'desktop' && !pausedForBackground) scheduleRetry();
}

function scheduleRetry() {
  attempts += 1;
  const running = status && status.windows && status.windows.running;
  const msg = running === false ? 'Windows is starting…' : 'Reconnecting to your PC…';
  setConn(msg, attempts >= 3);
  clearTimeout(retryTimer);
  retryTimer = setTimeout(connect, Math.min(700 * attempts, 5000));
}

// ============================================================================
// picture: profile, quality, auto-adjust, screen size
// ============================================================================
function setQuality(q, { remember = false } = {}) {
  quality = clamp(Math.round(q), 0, 9);
  if (remember) store('quality', quality);
  if (rfb) {
    rfb.qualityLevel = quality;
    rfb.compressionLevel = compressionFor(quality);
  }
  renderQualities();
}

function setProfile(id) {
  profileChoice = id;
  store('profile', id);
  device = deviceInfo();
  profile = PROFILES[id === 'auto' ? autoProfileId(device) : id] || PROFILES.balanced;
  applyProfileClass();
  store('quality', null);
  setQuality(profile.q);
  if (!store('size')) applyScreenSize(profile.w, profile.h, { quiet: true });
  renderProfiles();
  renderSizes();
  if (status) renderStatus(status);
}

// Auto quality: lower the picture when the phone cannot keep up (frames pile
// up waiting to be drawn) or the network is slow; raise it again when things
// are smooth, up to the profile's level.
let rtt = 0;
let smoothChecks = 0;
let lastAutoChange = 0;

async function measurePing() {
  if (mode !== 'desktop' || document.visibilityState === 'hidden') return;
  const t0 = performance.now();
  try {
    await api('/api/ping', { timeout: 5000 });
    const ms = performance.now() - t0;
    rtt = rtt ? rtt * 0.7 + ms * 0.3 : ms;
  } catch (e) { /* offline */ }
}

function autoAdjust() {
  if (!autoQuality || !rfb || !connected) return;
  const backlog = (rfb._display && rfb._display._renderQ) ? rfb._display._renderQ.length : 0;
  const now = Date.now();
  if (now - lastAutoChange < 6000) return;
  const max = profile.q;
  if ((backlog > 8 || rtt > 320) && quality > 1) {
    setQuality(quality - (backlog > 25 ? 2 : 1));
    lastAutoChange = now;
    smoothChecks = 0;
  } else if (backlog <= 1 && rtt && rtt < 160) {
    smoothChecks += 1;
    if (smoothChecks >= 4 && quality < max) {
      setQuality(quality + 1);
      lastAutoChange = now;
      smoothChecks = 0;
    }
  } else {
    smoothChecks = 0;
  }
}

function screenSizes() {
  const vw = Math.max(window.innerWidth, 1);
  const vh = Math.max(window.innerHeight, 1);
  const aspect = clamp(Math.max(vw, vh) / Math.min(vw, vh), 1.25, 2.4);
  const fitH = profile.h;
  let fitW = Math.round((fitH * aspect) / 8) * 8;
  fitW = clamp(fitW, 1024, 2560);
  const list = [
    { label: 'HD', w: 1280, h: 720 },
    { label: 'Laptop', w: 1366, h: 768 },
    { label: 'HD+', w: 1600, h: 900 },
    { label: 'Full HD', w: 1920, h: 1080 },
  ];
  if (!list.some((p) => p.w === fitW && p.h === fitH)) list.push({ label: 'Fit phone', w: fitW, h: fitH });
  return list;
}

function currentScreen() {
  const a = status && status.agent;
  if (a && a.screen && a.screen.w) return a.screen;
  if (rfb && rfb._fbWidth) return { w: rfb._fbWidth, h: rfb._fbHeight };
  return null;
}

async function applyScreenSize(w, h, { quiet = false } = {}) {
  if (!(status && status.agent && status.agent.alive)) {
    if (!quiet) toast('Screen size can be changed once Windows has started', 3000, 'warn');
    return;
  }
  try {
    const id = await command('resolution', { w, h });
    if (!quiet) toast(`Changing screen to ${w}×${h}…`);
    const res = await waitCommand(id, 8000);
    if (!quiet && res) toast(res.ok ? (res.message || `Screen is now ${w}×${h}`) : (res.message || 'That size is not available'), 2600, res.ok ? '' : 'warn');
    setTimeout(renderSizes, 800);
  } catch (e) {
    if (!quiet) toast('Could not change the screen size: ' + e.message, 3000, 'warn');
  }
}

let agentChecked = false;
function onAgentAlive(agent) {
  if (agentChecked || mode !== 'desktop' || !connected) return;
  agentChecked = true;
  // Windows follows the phone's time zone.
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  const lastTz = store('tz');
  if (tz && lastTz !== tz) {
    command('timezone', { iana: tz, offset: -new Date().getTimezoneOffset() }).then(() => store('tz', tz)).catch(() => {});
  }
  // First connection on this phone: pick the screen size that suits it.
  const wanted = store('size') || { w: profile.w, h: profile.h };
  const cur = agent.screen;
  if (cur && cur.w && (cur.w !== wanted.w || cur.h !== wanted.h) && !store('sizeApplied')) {
    store('sizeApplied', true);
    applyScreenSize(wanted.w, wanted.h, { quiet: true });
  }
}

// ============================================================================
// keys
// ============================================================================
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

const DOM_KEYS = {
  Enter: 'Return', Tab: 'Tab', Escape: 'Escape', Delete: 'Delete', Insert: 'Insert',
  Home: 'Home', End: 'End', PageUp: 'Page_Up', PageDown: 'Page_Down',
  ArrowLeft: 'Left', ArrowUp: 'Up', ArrowRight: 'Right', ArrowDown: 'Down',
  F1: 'F1', F2: 'F2', F3: 'F3', F4: 'F4', F5: 'F5', F6: 'F6',
  F7: 'F7', F8: 'F8', F9: 'F9', F10: 'F10', F11: 'F11', F12: 'F12',
};

function sendKeysym(keysym, down) {
  if (rfb && connected && keysym) rfb.sendKey(keysym, null, down);
}

function tapKey(keysym) {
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
  for (const [name, m] of mods) {
    if (m === 'on') { mods.delete(name); changed = true; }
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
  withMods(activeMods(extraMods), () => tapKey(k));
  releaseOneShotMods();
  return true;
}

function pressCombo(modNames, ch) {
  withMods(activeMods(modNames), () => tapKey(keysymForChar(ch)));
  releaseOneShotMods();
}

function typeText(text, extraMods) {
  if (!text) return;
  withMods(activeMods(extraMods), () => {
    for (const ch of text) {
      if (ch === '\r') continue;
      tapKey(keysymForChar(ch));
    }
  });
  releaseOneShotMods();
}

// ---- phone keyboard ----------------------------------------------------------
const KBD_FILL = 100;

function kbdReset() {
  kbd.value = '_'.repeat(KBD_FILL - 1);
  lastKbdValue = kbd.value;
}

function showKeyboard() {
  kbdReset();
  kbd.focus({ preventScroll: true });
  try { kbd.setSelectionRange(kbd.value.length, kbd.value.length); } catch (e) { /* ignore */ }
  if (!keysBar.classList.contains('show')) showKeys(true);
}

function hideKeyboard() {
  kbd.blur();
}

kbd.addEventListener('focus', () => {
  kbdVisible = true;
  if (rfb) rfb.focusOnClick = false;
  appCall('onKeyboard', true);
  renderMods();
});

kbd.addEventListener('blur', () => {
  kbdVisible = false;
  if (rfb) rfb.focusOnClick = true;
  appCall('onKeyboard', false);
  renderMods();
});

kbd.addEventListener('input', (event) => {
  if (!rfb) return;
  lastInput = Date.now();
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
  withMods(activeMods(), () => {
    for (let i = 0; i < backspaces; i++) tapKey(KEYS.BackSpace);
    for (let i = newLen - inputs; i < newLen; i++) {
      const ch = newValue.charAt(i);
      if (ch) tapKey(keysymForChar(ch));
    }
  });
  if (backspaces || inputs > 0) releaseOneShotMods();
  if (newLen > 2 * KBD_FILL) {
    kbdReset();
  } else if (newLen < 1) {
    kbdReset();
    event.target.blur();
    setTimeout(() => event.target.focus({ preventScroll: true }), 0);
  } else {
    lastKbdValue = newValue;
  }
});

kbd.addEventListener('keydown', (e) => {
  lastInput = Date.now();
  const held = [e.ctrlKey && 'Control_L', e.altKey && 'Alt_L', e.shiftKey && 'Shift_L', e.metaKey && 'Super_L'].filter(Boolean);
  const name = DOM_KEYS[e.key];
  if (name) {
    e.preventDefault();
    pressKey(name, held);
    return;
  }
  if ((e.ctrlKey || e.altKey || e.metaKey) && e.key && e.key.length === 1) {
    e.preventDefault();
    withMods(activeMods(held.filter((m) => m !== 'Shift_L')), () => tapKey(keysymForChar(e.key)));
    releaseOneShotMods();
  }
});

document.documentElement.addEventListener('mousedown', (event) => {
  if (document.activeElement !== kbd) return;
  if (event.target === kbd) return;
  event.preventDefault();
}, true);

// ---- special keys bars (general and Unity) --------------------------------------
const KEY_SETS = {
  keys: [
    { kb: true, label: '⌨', title: 'Phone keyboard' },
    { name: 'Escape', label: 'Esc' }, { name: 'Tab', label: 'Tab' },
    { mod: 'Control_L', label: 'Ctrl' }, { mod: 'Alt_L', label: 'Alt' },
    { mod: 'Shift_L', label: 'Shift' }, { mod: 'Super_L', label: 'Win' },
    { pan: true, label: '✋ Move view' },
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
  ],
  unity: [
    { kb: true, label: '⌨', title: 'Phone keyboard' },
    { combo: ['Control_L'], ch: 'p', label: '▶ Play', unity: true },
    { combo: ['Control_L', 'Shift_L'], ch: 'p', label: '⏸ Pause', unity: true },
    { combo: ['Control_L'], ch: 's', label: 'Save', unity: true },
    { combo: ['Control_L'], ch: 'z', label: 'Undo', unity: true },
    { combo: ['Control_L'], ch: 'y', label: 'Redo', unity: true },
    { combo: ['Control_L'], ch: 'd', label: 'Duplicate', unity: true },
    { name: 'Delete', label: 'Delete' },
    { sep: true },
    { combo: [], ch: 'q', label: 'Q Hand', unity: true },
    { combo: [], ch: 'w', label: 'W Move', unity: true },
    { combo: [], ch: 'e', label: 'E Rotate', unity: true },
    { combo: [], ch: 'r', label: 'R Scale', unity: true },
    { combo: [], ch: 't', label: 'T Rect', unity: true },
    { combo: [], ch: 'f', label: 'F Focus', unity: true },
    { sep: true },
    { mod: 'Alt_L', label: 'Alt (orbit)' }, { mod: 'Control_L', label: 'Ctrl' }, { mod: 'Shift_L', label: 'Shift' },
    { pan: true, label: '✋ Move view' },
    { sep: true },
    { combo: ['Control_L', 'Shift_L'], ch: 'b', label: 'Build profiles', unity: true },
    { combo: ['Control_L'], ch: 'b', label: 'Build and Run', unity: true },
    { sep: true },
    { close: true, label: '✕', title: 'Hide keys' },
  ],
};
let keySet = store('keyset') || 'keys';

function buildKeysBar() {
  keysBar.textContent = '';
  for (const k of KEY_SETS[keySet]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.tabIndex = -1;
    if (k.sep) { b.className = 'key sep'; b.disabled = true; keysBar.appendChild(b); continue; }
    b.className = 'key' + (k.kb ? ' kb' : '') + (k.unity ? ' unity' : '');
    b.textContent = k.label;
    if (k.title) b.title = k.title;
    if (k.mod) b.dataset.mod = k.mod;
    if (k.pan) { b.dataset.pan = '1'; b.hidden = zoom <= 1; }
    b.addEventListener('click', () => {
      lastInput = Date.now();
      if (k.kb) { kbdVisible ? hideKeyboard() : showKeyboard(); return; }
      if (k.close) { showKeys(false); hideKeyboard(); return; }
      if (k.mod) { cycleMod(k.mod); return; }
      if (k.pan) { setPanning(!panning); return; }
      if (k.ch) { pressCombo(k.combo || [], k.ch); return; }
      pressKey(k.name);
    });
    keysBar.appendChild(b);
  }
  renderMods();
}

function cycleMod(name) {
  const m = mods.get(name);
  if (!m) mods.set(name, 'on');
  else if (m === 'on') mods.set(name, 'lock');
  else mods.delete(name);
  renderMods();
}

function renderMods() {
  keysBar.querySelectorAll('[data-mod]').forEach((b) => {
    const m = mods.get(b.dataset.mod);
    b.classList.toggle('on', m === 'on');
    b.classList.toggle('lock', m === 'lock');
  });
  keysBar.querySelectorAll('[data-pan]').forEach((b) => { b.classList.toggle('lock', panning); b.hidden = zoom <= 1; });
  const kb = keysBar.querySelector('.key.kb');
  if (kb) kb.classList.toggle('on', kbdVisible);
  document.querySelector('[data-act="keyboard"]')?.classList.toggle('active', kbdVisible);
}

function showKeys(on, set) {
  if (set && set !== keySet) {
    keySet = set;
    store('keyset', set);
    buildKeysBar();
  }
  keysBar.classList.toggle('show', on);
  document.documentElement.style.setProperty('--keys-h', on ? '50px' : '0px');
  document.querySelector('[data-act="keys"]')?.classList.toggle('active', on && keySet === 'keys');
  document.querySelector('[data-act="unitykeys"]')?.classList.toggle('active', on && keySet === 'unity');
  store('keys', on);
  updateShift();
  placeFab();
}

// ---- keep the touched spot visible above the keyboard -----------------------------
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
  if (mode === 'desktop') { lastInput = Date.now(); unlockSound(); }
}, { capture: true, passive: true });
document.addEventListener('mousedown', (e) => {
  rememberPointer(e.clientY, e.target);
  if (mode === 'desktop') { lastInput = Date.now(); unlockSound(); }
}, { capture: true, passive: true });
document.addEventListener('keydown', () => { if (mode === 'desktop') lastInput = Date.now(); }, true);
document.addEventListener('contextmenu', (e) => { if (mode === 'desktop') e.preventDefault(); });
if (window.visualViewport) window.visualViewport.addEventListener('resize', updateShift);
window.addEventListener('resize', () => { updateShift(); placeFab(); if (trackpad) placeCursor(); });

// ============================================================================
// zoom, panning and trackpad mode
// ============================================================================
const pad = $('pad');
const tcursor = $('tcursor');
let zoom = clamp(Number(store('zoom')) || 1, 1, 2.5);
let panning = false;
let trackpad = store('touchmode') === 'trackpad';
const tp = { x: 0, y: 0, mask: 0 };

function canvasRect() {
  const c = screenEl.querySelector('canvas');
  return c ? c.getBoundingClientRect() : null;
}

function fbSize() {
  return rfb && rfb._fbWidth ? { w: rfb._fbWidth, h: rfb._fbHeight } : null;
}

function setZoom(z) {
  zoom = clamp(z, 1, 2.5);
  store('zoom', zoom);
  document.body.classList.toggle('zoomed', zoom > 1);
  document.documentElement.style.setProperty('--zoom', String(zoom));
  if (zoom <= 1) {
    setPanning(false);
    stageEl.scrollLeft = 0;
    stageEl.scrollTop = 0;
  }
  renderMods();
  renderZooms();
  setTimeout(() => (trackpad ? followCursor(true) : centerView()), 120);
}

function centerView() {
  stageEl.scrollLeft = (stageEl.scrollWidth - stageEl.clientWidth) / 2;
  stageEl.scrollTop = (stageEl.scrollHeight - stageEl.clientHeight) / 2;
}

function setPanning(on) {
  panning = !!on && zoom > 1;
  document.body.classList.toggle('panning', panning && !trackpad);
  renderMods();
}

function setTrackpad(on) {
  trackpad = !!on;
  store('touchmode', trackpad ? 'trackpad' : 'direct');
  document.body.classList.toggle('trackpad', trackpad);
  document.body.classList.toggle('panning', panning && !trackpad);
  if (trackpad) centerCursor();
  renderTouchModes();
}

function centerCursor() {
  const fb = fbSize();
  if (!fb) return;
  if (!tp.x && !tp.y) { tp.x = Math.round(fb.w / 2); tp.y = Math.round(fb.h / 2); }
  placeCursor();
}

function placeCursor() {
  const r = canvasRect();
  const fb = fbSize();
  if (!r || !fb) return;
  const x = r.left + (tp.x * r.width) / fb.w;
  const y = r.top + (tp.y * r.height) / fb.h;
  tcursor.style.transform = `translate(${x - 3}px, ${y - 2}px)`;
}

function followCursor(center) {
  if (zoom <= 1) return;
  const r = canvasRect();
  const fb = fbSize();
  if (!r || !fb) return;
  const x = r.left + (tp.x * r.width) / fb.w;
  const y = r.top + (tp.y * r.height) / fb.h;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const mx = center ? vw / 2 : vw * 0.2;
  const my = center ? vh / 2 : vh * 0.2;
  if (center) {
    stageEl.scrollLeft += x - vw / 2;
    stageEl.scrollTop += y - vh / 2;
  } else {
    if (x < mx) stageEl.scrollLeft -= mx - x;
    else if (x > vw - mx) stageEl.scrollLeft += x - (vw - mx);
    if (y < my) stageEl.scrollTop -= my - y;
    else if (y > vh - my) stageEl.scrollTop += y - (vh - my);
  }
}

function sendPointer(mask) {
  if (!rfb || !connected || !rfb._sock) return;
  tp.mask = mask;
  RFB.messages.pointerEvent(rfb._sock, Math.round(tp.x), Math.round(tp.y), mask);
  lastInput = Date.now();
}

function clickButton(bit, times = 1) {
  for (let i = 0; i < times; i++) {
    sendPointer(tp.mask | bit);
    sendPointer(tp.mask & ~bit);
  }
}

function wheel(dir) {
  const bit = dir === 'up' ? 8 : dir === 'down' ? 16 : dir === 'left' ? 32 : 64;
  sendPointer(tp.mask | bit);
  sendPointer(tp.mask & ~bit);
}

// Touch handling on the pad layer: trackpad gestures, or panning a zoomed view.
const touch = {
  start: 0, moved: 0, last: null, count: 0, longTimer: null, dragging: false,
  lastTapEnd: 0, lastTapPos: null, scrollAcc: 0, hScrollAcc: 0, maxCount: 0, panLast: null,
};

function touchCentroid(list) {
  let x = 0; let y = 0;
  for (const t of list) { x += t.clientX; y += t.clientY; }
  return { x: x / list.length, y: y / list.length };
}

pad.addEventListener('touchstart', (e) => {
  e.preventDefault();
  lastInput = Date.now();
  const n = e.touches.length;
  touch.count = n;
  touch.maxCount = Math.max(touch.maxCount, n);
  const c = touchCentroid(e.touches);
  touch.last = c;
  if (n === 1) {
    touch.start = Date.now();
    touch.moved = 0;
    touch.maxCount = 1;
    touch.panLast = c;
    if (!trackpad) return; // panning only
    // Double tap and hold = drag with the left button.
    const near = touch.lastTapPos && Math.hypot(c.x - touch.lastTapPos.x, c.y - touch.lastTapPos.y) < 40;
    if (Date.now() - touch.lastTapEnd < 320 && near) {
      touch.dragging = true;
      tcursor.classList.add('drag');
      sendPointer(tp.mask | 1);
    }
    clearTimeout(touch.longTimer);
    touch.longTimer = setTimeout(() => {
      if (touch.moved < 10 && touch.count === 1 && !touch.dragging) {
        clickButton(4); // right click
        appCall('vibrate', 20);
        touch.start = 0;
      }
    }, 550);
  } else {
    clearTimeout(touch.longTimer);
    touch.scrollAcc = 0;
    touch.hScrollAcc = 0;
  }
}, { passive: false });

pad.addEventListener('touchmove', (e) => {
  e.preventDefault();
  const n = e.touches.length;
  const c = touchCentroid(e.touches);
  const dx = c.x - touch.last.x;
  const dy = c.y - touch.last.y;
  touch.last = c;
  touch.moved += Math.abs(dx) + Math.abs(dy);
  if (!trackpad || (panning && n === 1 && !touch.dragging)) {
    // Move the zoomed view.
    stageEl.scrollLeft -= dx;
    stageEl.scrollTop -= dy;
    if (trackpad) placeCursor();
    return;
  }
  const fb = fbSize();
  const r = canvasRect();
  if (!fb || !r) return;
  if (n === 1) {
    const scale = fb.w / r.width;
    const speed = Math.hypot(dx, dy);
    const accel = 1 + Math.min(2.2, speed / 9);
    const sens = Number(store('tpspeed')) || 1.2;
    tp.x = clamp(tp.x + dx * scale * accel * sens, 0, fb.w - 1);
    tp.y = clamp(tp.y + dy * scale * accel * sens, 0, fb.h - 1);
    sendPointer(tp.mask);
    placeCursor();
    followCursor(false);
  } else if (n === 2) {
    touch.scrollAcc += dy;
    touch.hScrollAcc += dx;
    while (touch.scrollAcc > 26) { wheel('up'); touch.scrollAcc -= 26; }
    while (touch.scrollAcc < -26) { wheel('down'); touch.scrollAcc += 26; }
    while (touch.hScrollAcc > 40) { wheel('left'); touch.hScrollAcc -= 40; }
    while (touch.hScrollAcc < -40) { wheel('right'); touch.hScrollAcc += 40; }
  }
}, { passive: false });

pad.addEventListener('touchend', (e) => {
  e.preventDefault();
  const n = e.touches.length;
  if (n > 0) {
    touch.count = n;
    touch.last = touchCentroid(e.touches);
    return;
  }
  clearTimeout(touch.longTimer);
  const short = touch.start && Date.now() - touch.start < 260 && touch.moved < 12;
  if (trackpad) {
    if (touch.dragging) {
      touch.dragging = false;
      tcursor.classList.remove('drag');
      sendPointer(tp.mask & ~1);
    } else if (short && touch.maxCount === 2) {
      clickButton(4); // two-finger tap = right click
    } else if (short && touch.maxCount === 1) {
      clickButton(1);
      touch.lastTapEnd = Date.now();
      touch.lastTapPos = touch.last;
    }
  }
  touch.count = 0;
  touch.maxCount = 0;
}, { passive: false });

pad.addEventListener('touchcancel', () => {
  clearTimeout(touch.longTimer);
  if (touch.dragging) { touch.dragging = false; tcursor.classList.remove('drag'); sendPointer(tp.mask & ~1); }
  touch.count = 0;
});

// Show the real Windows cursor shape in trackpad mode.
let cursorCanvas = null;
setInterval(() => {
  if (!trackpad || !rfb || !rfb._cursor || !rfb._cursor._canvas) return;
  const src = rfb._cursor._canvas;
  if (src.width <= 6 || src.height <= 6) { tcursor.querySelector('svg').style.display = ''; if (cursorCanvas) cursorCanvas.style.display = 'none'; return; }
  if (!cursorCanvas) {
    cursorCanvas = document.createElement('canvas');
    cursorCanvas.style.position = 'absolute';
    tcursor.appendChild(cursorCanvas);
  }
  const hs = rfb._cursor._hotSpot || { x: 0, y: 0 };
  if (cursorCanvas.width !== src.width || cursorCanvas.height !== src.height) {
    cursorCanvas.width = src.width;
    cursorCanvas.height = src.height;
  }
  const g = cursorCanvas.getContext('2d');
  g.clearRect(0, 0, src.width, src.height);
  g.drawImage(src, 0, 0);
  cursorCanvas.style.left = `${3 - hs.x}px`;
  cursorCanvas.style.top = `${2 - hs.y}px`;
  cursorCanvas.style.display = '';
  tcursor.querySelector('svg').style.display = 'none';
}, 400);

// ============================================================================
// floating button
// ============================================================================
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
fab.addEventListener('click', (e) => {
  e.preventDefault();
  if (Date.now() - suppressFabClick < 500) return;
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

// ============================================================================
// menu
// ============================================================================
function chip(label, small, active, onClick) {
  const b = document.createElement('button');
  b.className = 'chip' + (active ? ' active' : '');
  b.type = 'button';
  b.tabIndex = -1;
  b.innerHTML = escapeHtml(label) + (small ? `<small>${escapeHtml(small)}</small>` : '');
  b.addEventListener('click', onClick);
  return b;
}

function renderProfiles() {
  const box = $('profiles');
  box.textContent = '';
  const autoId = autoProfileId(device);
  box.appendChild(chip('Auto', PROFILES[autoId].label, profileChoice === 'auto', () => setProfile('auto')));
  for (const p of Object.values(PROFILES)) {
    box.appendChild(chip(p.label, '', profileChoice === p.id, () => setProfile(p.id)));
  }
  $('profile-note').textContent = profile.note;
  $('t-autoq').checked = autoQuality;
}

function renderSizes() {
  const box = $('sizes');
  box.textContent = '';
  const cur = currentScreen();
  for (const p of screenSizes()) {
    const active = cur && cur.w === p.w && cur.h === p.h;
    box.appendChild(chip(p.label, `${p.w}×${p.h}`, active, () => {
      store('size', { w: p.w, h: p.h });
      applyScreenSize(p.w, p.h);
    }));
  }
}

function renderQualities() {
  const box = $('qualities');
  if (!box) return;
  box.textContent = '';
  const opts = [['Light', 2, 0, 3], ['Normal', 5, 4, 5], ['Sharp', 7, 6, 7], ['Best', 9, 8, 9]];
  for (const [label, q, lo, hi] of opts) {
    const active = quality >= lo && quality <= hi;
    box.appendChild(chip(label, '', active, () => {
      autoQuality = false;
      store('autoq', false);
      $('t-autoq').checked = false;
      setQuality(q, { remember: true });
    }));
  }
}

function renderTouchModes() {
  const box = $('touchmodes');
  box.textContent = '';
  box.appendChild(chip('Direct touch', 'tap = click', !trackpad, () => setTrackpad(false)));
  box.appendChild(chip('Trackpad', 'precise', trackpad, () => setTrackpad(true)));
}

function renderZooms() {
  const box = $('zooms');
  box.textContent = '';
  for (const [label, z] of [['Fit', 1], ['1.5×', 1.5], ['2×', 2]]) {
    box.appendChild(chip(label === 'Fit' ? 'Fit screen' : 'Zoom ' + label, '', Math.abs(zoom - z) < 0.01, () => setZoom(z)));
  }
}

function openMenu() {
  renderProfiles();
  renderSizes();
  renderQualities();
  renderTouchModes();
  renderZooms();
  renderMods();
  $('t-sound').checked = !!wantSound;
  $('t-stats').checked = !!store('stats');
  menu.classList.add('show');
  scrim.classList.add('show');
  document.body.classList.add('overlay-open');
  tip.classList.remove('show');
  menuOpenedAt = Date.now();
}

function closeMenu() {
  menu.classList.remove('show');
  scrim.classList.remove('show');
  if (!sheet.classList.contains('show')) document.body.classList.remove('overlay-open');
}

function toggleMenu() {
  if (menu.classList.contains('show')) closeMenu(); else openMenu();
}

scrim.addEventListener('click', () => {
  if (Date.now() - menuOpenedAt < 400) return;
  closeMenu();
});

$('t-autoq').addEventListener('change', (e) => {
  autoQuality = e.target.checked;
  store('autoq', autoQuality);
  if (autoQuality) setQuality(profile.q);
});
$('t-sound').addEventListener('change', (e) => {
  store('sound', e.target.checked);
  if (e.target.checked) { wantSound = true; startSound(); } else { wantSound = false; stopSound(); }
});
$('t-stats').addEventListener('change', (e) => {
  store('stats', e.target.checked);
  $('stats').hidden = !e.target.checked;
});

menu.addEventListener('click', (e) => {
  const act = e.target.closest('[data-act]');
  if (!act) return;
  switch (act.dataset.act) {
    case 'close': closeMenu(); break;
    case 'keyboard':
      closeMenu();
      if (kbdVisible) hideKeyboard(); else showKeyboard();
      break;
    case 'keys': showKeys(!(keysBar.classList.contains('show') && keySet === 'keys'), 'keys'); break;
    case 'unitykeys': showKeys(!(keysBar.classList.contains('show') && keySet === 'unity'), 'unity'); break;
    case 'paste': closeMenu(); requestPaste(); break;
    case 'files': closeMenu(); openFiles(''); break;
    case 'apps': closeMenu(); openApps(); break;
    case 'unityhub': closeMenu(); openApp('unityhub', 'Opening Unity Hub…'); break;
    case 'cad': closeMenu(); if (rfb && connected) rfb.sendCtrlAltDel(); break;
    case 'help': closeMenu(); showHelp(); break;
    case 'reconnect': closeMenu(); attempts = 0; connect(); break;
    case 'status': closeMenu(); userLeftDesktop = true; showSetup(); break;
    case 'home': closeMenu(); appCall('home'); break;
    case 'restart': closeMenu(); confirmRestart(); break;
    case 'poweroff': closeMenu(); showPowerOff(); break;
    default: break;
  }
});

async function openApp(appId, text) {
  if (!(status && status.agent && status.agent.alive)) { toast('Windows is still starting', 2500, 'warn'); return; }
  try {
    await command('open', { app: appId });
    toast(text || 'Opening…');
  } catch (e) {
    toast('Could not open it: ' + e.message, 3000, 'warn');
  }
}

// ============================================================================
// clipboard
// ============================================================================
let clipSeq = Number(store('clipSeq')) || 0;
let eventsTimer = null;

async function pollEvents() {
  clearTimeout(eventsTimer);
  if (mode === 'desktop' && document.visibilityState !== 'hidden') {
    try {
      const ev = await api('/api/events?since=' + clipSeq, { timeout: 8000 });
      if (ev.clipboard && ev.clipboard.seq > clipSeq) {
        const first = clipSeq === 0;
        clipSeq = ev.clipboard.seq;
        store('clipSeq', clipSeq);
        if (!first) copyToPhone(ev.clipboard.text);
      }
      if (ev.agent && status) status.agent = Object.assign({}, status.agent, ev.agent);
      if (sheetKind === 'apps') renderApps();
    } catch (e) { /* offline */ }
  }
  eventsTimer = setTimeout(pollEvents, profile.id === 'lite' ? 3000 : 2000);
}

function copyToPhone(text) {
  if (!text) return;
  if (inApp) {
    appCall('setClipboard', text);
    toast('Copied to your phone');
  } else if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => toast('Copied to your phone')).catch(() => {});
  }
}

async function readPhoneClipboard() {
  if (inApp) {
    const t = appCall('getClipboard');
    if (typeof t === 'string') return t;
  }
  if (navigator.clipboard && navigator.clipboard.readText) {
    try { return await navigator.clipboard.readText(); } catch (e) { /* not allowed */ }
  }
  return null;
}

async function requestPaste() {
  let text = await readPhoneClipboard();
  if (text == null) {
    text = await askText('Paste into your PC', 'Paste or type the text to send:');
  }
  if (text) pasteText(text);
}

async function pasteText(text) {
  if (!rfb || !connected || !text) return;
  if (status && status.agent && status.agent.alive) {
    try {
      const id = await command('clipboard', { text });
      const res = await waitCommand(id, 4000);
      if (res && res.ok) {
        withMods(['Control_L'], () => tapKey(keysymForChar('v')));
        toast('Pasted');
        return;
      }
    } catch (e) { /* fall back to typing */ }
  }
  if (text.length > 4000) { toast('Text is too long to type. Wait for Windows to finish starting.', 3500, 'warn'); return; }
  typeText(text);
  toast('Typed');
}

function askText(title, label) {
  return new Promise((resolve) => {
    showDialog(title, `<p>${escapeHtml(label)}</p><textarea id="ask-text"></textarea>`, [
      { label: 'Cancel', onClick: () => resolve(null) },
      { label: 'Send', kind: 'primary', onClick: () => resolve(($('ask-text') && $('ask-text').value) || '') },
    ]);
    setTimeout(() => $('ask-text') && $('ask-text').focus(), 50);
  });
}

// ============================================================================
// sheets: files and apps
// ============================================================================
let sheetKind = null;
let filesPath = '';
let appsCatalog = null;
const sheet = $('sheet');

function openSheet(kind, title) {
  sheetKind = kind;
  $('sheet-title').textContent = title;
  $('sheet-tools').textContent = '';
  $('sheet-body').textContent = '';
  sheet.classList.add('show');
  document.body.classList.add('overlay-open');
  hideKeyboard();
}

function closeSheet() {
  sheet.classList.remove('show');
  sheetKind = null;
  if (!menu.classList.contains('show')) document.body.classList.remove('overlay-open');
}
$('sheet-close').addEventListener('click', closeSheet);
sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); });

async function openFiles(path) {
  filesPath = path || '';
  openSheet('files', 'Files');
  const tools = $('sheet-tools');
  const up = document.createElement('button');
  up.className = 'btn small primary';
  up.textContent = 'Upload';
  up.addEventListener('click', () => $('file-input').click());
  const nf = document.createElement('button');
  nf.className = 'btn small';
  nf.textContent = 'New folder';
  nf.addEventListener('click', newFolder);
  tools.append(nf, up);
  await renderFiles();
}

async function renderFiles() {
  const body = $('sheet-body');
  body.innerHTML = '<div class="empty">Loading…</div>';
  let data;
  try {
    data = await api('/api/files?path=' + encodeURIComponent(filesPath));
  } catch (e) {
    body.innerHTML = `<div class="empty">Could not open the folder: ${escapeHtml(e.message)}</div>`;
    return;
  }
  body.textContent = '';
  const crumbs = document.createElement('div');
  crumbs.className = 'crumbs';
  const parts = filesPath ? filesPath.split('/') : [];
  const rootBtn = document.createElement('button');
  rootBtn.textContent = 'Shared (Z:)';
  rootBtn.addEventListener('click', () => { filesPath = ''; renderFiles(); });
  crumbs.appendChild(rootBtn);
  parts.forEach((p, i) => {
    crumbs.append(' › ');
    const b = document.createElement('button');
    b.textContent = p;
    b.addEventListener('click', () => { filesPath = parts.slice(0, i + 1).join('/'); renderFiles(); });
    crumbs.appendChild(b);
  });
  body.appendChild(crumbs);
  const prog = document.createElement('div');
  prog.className = 'progress';
  prog.id = 'upload-progress';
  prog.hidden = true;
  prog.innerHTML = '<i></i>';
  body.appendChild(prog);
  const list = document.createElement('div');
  list.className = 'flist';
  if (!data.entries.length) {
    list.innerHTML = `<div class="empty">This folder is empty.<br>In Windows it is the <b>Shared</b> folder on the desktop (drive Z:). Put files there to download them to your phone, or tap Upload.</div>`;
  }
  for (const en of data.entries) {
    const b = document.createElement('button');
    b.className = 'fitem';
    b.type = 'button';
    const icon = en.dir
      ? '<svg viewBox="0 0 24 24"><path d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8z"/></svg>'
      : '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zm4 18H6V4h7v5h5z"/></svg>';
    const when = new Date(en.mtime * 1000).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    b.innerHTML = `<span class="fi${en.dir ? ' dir' : ''}">${icon}</span><span class="fn"><b>${escapeHtml(en.name)}</b><small>${en.dir ? 'Folder' : fmtBytes(en.size)} · ${escapeHtml(when)}</small></span>`;
    b.addEventListener('click', () => {
      const rel = (filesPath ? filesPath + '/' : '') + en.name;
      if (en.dir) { filesPath = rel; renderFiles(); } else downloadFile(rel, en.name);
    });
    list.appendChild(b);
  }
  body.appendChild(list);
}

function downloadFile(rel, name) {
  const url = new URL('/api/files/download?path=' + encodeURIComponent(rel), location.href).toString();
  if (inApp && appCall('download', url, name) !== undefined) {
    toast(`Downloading ${name} to your phone…`);
    return;
  }
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

$('file-input').addEventListener('change', async (e) => {
  const files = [...e.target.files];
  e.target.value = '';
  for (const f of files) {
    // eslint-disable-next-line no-await-in-loop
    await uploadFile(f);
  }
  if (sheetKind === 'files') renderFiles();
});

function uploadFile(file) {
  return new Promise((resolve) => {
    const prog = $('upload-progress');
    const bar = prog ? prog.querySelector('i') : null;
    if (prog) prog.hidden = false;
    const target = filesPath || 'Phone uploads';
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/files/upload?path=${encodeURIComponent(target)}&name=${encodeURIComponent(file.name)}`);
    xhr.setRequestHeader('X-CloudPC', '1');
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.upload.onprogress = (ev) => { if (bar && ev.lengthComputable) bar.style.width = `${(ev.loaded / ev.total) * 100}%`; };
    xhr.onload = () => {
      if (prog) prog.hidden = true;
      let res = null;
      try { res = JSON.parse(xhr.responseText); } catch (err) { res = null; }
      if (xhr.status === 200 && res && res.ok) toast(`Sent ${res.name} to your PC (${target})`, 2600);
      else toast(`Upload failed: ${(res && res.error) || xhr.status}`, 3500, 'warn');
      resolve();
    };
    xhr.onerror = () => { if (prog) prog.hidden = true; toast('Upload failed', 3000, 'warn'); resolve(); };
    toast(`Sending ${file.name} (${fmtBytes(file.size)})…`, 2000);
    xhr.send(file);
  });
}

async function newFolder() {
  const name = await askText('New folder', 'Folder name:');
  if (!name) return;
  try {
    await api('/api/files/mkdir', { method: 'POST', body: { path: filesPath, name } });
    renderFiles();
  } catch (e) {
    toast('Could not create the folder: ' + e.message, 3000, 'warn');
  }
}

async function openApps() {
  openSheet('apps', 'Get apps');
  $('sheet-body').innerHTML = '<div class="empty">Loading…</div>';
  try {
    const r = await api('/api/apps');
    appsCatalog = r.apps || [];
  } catch (e) {
    $('sheet-body').innerHTML = `<div class="empty">Could not load the app list: ${escapeHtml(e.message)}</div>`;
    return;
  }
  renderApps();
}

function renderApps() {
  if (!appsCatalog) return;
  const body = $('sheet-body');
  const agent = (status && status.agent) || {};
  const states = agent.apps || {};
  const scroll = body.scrollTop;
  body.textContent = '';
  const intro = document.createElement('div');
  intro.className = 'callout';
  intro.innerHTML = agent.busy
    ? `<b>Working:</b> ${escapeHtml(agent.busy)}`
    : 'Tap Install and the app installs inside Windows by itself. Free disk space: '
      + escapeHtml(status && status.disk ? fmtBytes(status.disk.free) : '–') + '.';
  body.appendChild(intro);
  let group = null;
  for (const a of appsCatalog) {
    if (a.category !== group) {
      group = a.category;
      const h = document.createElement('div');
      h.className = 'app-group';
      h.textContent = group;
      body.appendChild(h);
    }
    const row = document.createElement('div');
    row.className = 'app';
    const st = states[a.id] || (a.preinstalled ? 'installed' : '');
    const stateText = { installed: 'Installed', installing: 'Installing…', queued: 'Waiting…', failed: 'Failed – retry' }[st] || '';
    row.innerHTML = `<span class="ai" style="background:${escapeHtml(a.color || '#334155')}">${escapeHtml(a.icon || a.name[0])}</span>
      <span class="an"><b>${escapeHtml(a.name)}</b><small>${escapeHtml(a.desc || '')}${a.size ? ' · ' + escapeHtml(a.size) : ''}</small></span>`;
    if (st === 'installed') {
      const s = document.createElement('span');
      s.className = 'state ok';
      s.textContent = 'Installed';
      row.appendChild(s);
      if (a.open) {
        const ob = document.createElement('button');
        ob.className = 'btn small';
        ob.textContent = 'Open';
        ob.addEventListener('click', () => { closeSheet(); openApp(a.open, `Opening ${a.name}…`); });
        row.appendChild(ob);
      }
    } else if (st === 'installing' || st === 'queued') {
      const s = document.createElement('span');
      s.className = 'state';
      s.textContent = stateText;
      row.appendChild(s);
    } else {
      const b = document.createElement('button');
      b.className = 'btn small primary';
      b.textContent = st === 'failed' ? 'Retry' : 'Install';
      b.addEventListener('click', async () => {
        if (!(status && status.agent && status.agent.alive)) { toast('Windows is still starting', 2500, 'warn'); return; }
        b.disabled = true;
        try {
          await command('install', { app: a.id });
          states[a.id] = 'queued';
          if (status && status.agent) status.agent.apps = Object.assign({}, states);
          toast(`${a.name} will install in the background`);
          renderApps();
        } catch (e) {
          toast('Could not start the install: ' + e.message, 3000, 'warn');
          b.disabled = false;
        }
      });
      row.appendChild(b);
    }
    body.appendChild(row);
  }
  body.scrollTop = scroll;
}

// ============================================================================
// sound (the PC's audio, streamed over a WebSocket as 16-bit PCM)
// ============================================================================
let wantSound = false;
let audio = null;

function soundQuality() {
  return profile.id === 'sharp' || profile.id === 'ultra' ? 'high' : 'low';
}

function startSound() {
  if (audio || mode !== 'desktop' || !connected) return;
  const q = soundQuality();
  const rate = q === 'high' ? 48000 : 24000;
  const channels = q === 'high' ? 2 : 1;
  let ctx;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: rate, latencyHint: 'interactive' });
  } catch (e) {
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (err) { return; }
  }
  const ws = new NativeWebSocket(wsUrl('audio?q=' + q));
  ws.binaryType = 'arraybuffer';
  const st = { ctx, ws, next: 0, leftover: new Uint8Array(0), rate, channels };
  audio = st;
  ws.onmessage = (ev) => {
    if (audio !== st) return;
    wsBytes += ev.data.byteLength;
    let bytes = new Uint8Array(ev.data);
    if (st.leftover.length) {
      const m = new Uint8Array(st.leftover.length + bytes.length);
      m.set(st.leftover);
      m.set(bytes, st.leftover.length);
      bytes = m;
    }
    const frameBytes = 2 * channels;
    const usable = bytes.length - (bytes.length % frameBytes);
    st.leftover = bytes.slice(usable);
    if (!usable) return;
    const samples = new Int16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + usable));
    const nFrames = usable / frameBytes;
    const buf = ctx.createBuffer(channels, nFrames, rate);
    for (let c = 0; c < channels; c++) {
      const out = buf.getChannelData(c);
      for (let i = 0, j = c; i < nFrames; i++, j += channels) out[i] = samples[j] / 32768;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    const now = ctx.currentTime;
    // Keep latency low: if we fell far behind, skip ahead.
    if (st.next < now || st.next - now > 0.6) st.next = now + 0.12;
    src.start(st.next);
    st.next += buf.duration;
  };
  ws.onclose = () => {
    if (audio !== st) return;
    audio = null;
    try { ctx.close(); } catch (e) { /* closed */ }
    if (wantSound && mode === 'desktop' && connected) setTimeout(startSound, 3000);
  };
  ws.onerror = () => { /* onclose follows */ };
}

function unlockSound() {
  if (audio && audio.ctx && audio.ctx.state === 'suspended') audio.ctx.resume().catch(() => {});
  if (wantSound && !audio && connected) startSound();
}

function stopSound() {
  const st = audio;
  audio = null;
  if (st) {
    try { st.ws.close(); } catch (e) { /* closed */ }
    try { st.ctx.close(); } catch (e) { /* closed */ }
  }
}

// ============================================================================
// speed display, activity and timers
// ============================================================================
let lastStatsAt = performance.now();
let lastFrames = 0;
let lastBytes = 0;

setInterval(() => {
  const now = performance.now();
  const dt = (now - lastStatsAt) / 1000;
  const fps = (frames - lastFrames) / dt;
  const bps = (wsBytes - lastBytes) / dt;
  lastStatsAt = now;
  lastFrames = frames;
  lastBytes = wsBytes;
  if (!$('stats').hidden && mode === 'desktop') {
    const fb = fbSize();
    $('stats').textContent = `${fps.toFixed(0)} fps  ${fmtBytes(bps)}/s  ${rtt ? Math.round(rtt) + ' ms' : '– ms'}\n`
      + `Q${quality}${autoQuality ? ' auto' : ''}  ${fb ? fb.w + '×' + fb.h : ''}  ${profile.label}`;
  }
}, 1000);

setInterval(measurePing, 5000);
setInterval(autoAdjust, 3000);

// Tell the codespace that someone is using the PC (it stops after 30 idle minutes).
setInterval(() => {
  if (mode === 'desktop' && Date.now() - lastInput < 65000) {
    api('/api/activity', { method: 'POST', body: { kind: 'screen' } }).catch(() => {});
  }
}, 50000);

// Save data and battery when the app is in the background for a while.
let pausedForBackground = false;
let hideTimer = null;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (document.visibilityState === 'hidden' && mode === 'desktop') {
        pausedForBackground = true;
        stopSound();
        disconnect();
      }
    }, 45000);
  } else {
    clearTimeout(hideTimer);
    if (pausedForBackground && mode === 'desktop') {
      pausedForBackground = false;
      attempts = 0;
      connect();
    }
    pollStatus();
  }
});

// ============================================================================
// dialogs, help, power
// ============================================================================
function showDialog(title, htmlBody, buttons) {
  $('dialog-title').textContent = title;
  $('dialog-body').innerHTML = htmlBody;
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
  showDialog('Using your Cloud PC', `
    <h3>Direct touch</h3>
    <table>
      <tr><td>Tap</td><td>Left click</td></tr>
      <tr><td>Long press / two-finger tap</td><td>Right click</td></tr>
      <tr><td>Drag</td><td>Select, move windows, drag files</td></tr>
      <tr><td>Two-finger drag</td><td>Scroll (zoom in Unity's Scene view)</td></tr>
    </table>
    <h3>Trackpad (more precise)</h3>
    <table>
      <tr><td>Slide one finger</td><td>Move the pointer</td></tr>
      <tr><td>Tap</td><td>Click where the pointer is</td></tr>
      <tr><td>Double-tap and hold</td><td>Drag</td></tr>
      <tr><td>Two-finger tap / long press</td><td>Right click</td></tr>
      <tr><td>Two-finger slide</td><td>Scroll</td></tr>
    </table>
    <h3>Unity</h3>
    <p>Open <b>Unity Hub</b> from the menu and sign in once with your Unity account to activate the free license. The <b>Unity keys</b> bar has Play, Save, Undo and the Q/W/E/R/T tools. To orbit in the Scene view, hold <b>Alt</b> (tap it twice to lock) and drag.</p>
    <h3>Files</h3>
    <p><b>Files</b> moves files between your phone and the <b>Shared</b> folder on the Windows desktop (drive Z:). Save a built APK there and download it to your phone.</p>
    <h3>Good to know</h3>
    <p>Windows password: <b>cloudpc</b> (user CloudPC). Your PC switches itself off 30 minutes after you stop using it and keeps everything you saved. The free GitHub plan gives about 15 hours of this PC a month.</p>`,
  [{ label: 'Got it', kind: 'primary' }]);
}

function confirmRestart() {
  showDialog('Restart Windows?', '<p>Open programs close. Save your work in Unity first.</p>', [
    { label: 'Cancel' },
    {
      label: 'Restart',
      kind: 'danger',
      onClick: async () => {
        try { await command('restart'); toast('Windows is restarting…', 3000); } catch (e) { toast('Could not restart: ' + e.message, 3000, 'warn'); }
      },
    },
  ]);
}

function showPowerOff() {
  showDialog('Turn off your Cloud PC', `
    <p>Your PC switches itself off 30 minutes after you stop using it. Everything you saved stays.</p>
    <p>To save your free hours, you can stop it now on GitHub: tap <b>Stop it now</b>, then <b>⋯ › Stop codespace</b> next to your Cloud PC.</p>`,
  [
    { label: 'Keep it on' },
    {
      label: 'Stop it now',
      kind: 'danger',
      onClick: () => {
        if (appHas('openCodespaces')) { appCall('openCodespaces'); return; }
        window.open('https://github.com/codespaces', '_blank');
      },
    },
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

// ============================================================================
// API for the app (window.cpc)
// ============================================================================
window.cpc = {
  mode: () => mode,
  isConnected: () => connected,
  key: (name, extraMods) => pressKey(name, extraMods),
  type: (text) => typeText(text),
  pasteText,
  ctrlAltDel: () => { if (rfb && connected) rfb.sendCtrlAltDel(); },
  setKeyboardInset: (px) => { appInset = Math.max(0, Number(px) || 0); updateShift(); placeFab(); },
  showKeyboard,
  hideKeyboard,
  openMenu,
  closeMenu,
  toast,
  reconnect: () => { attempts = 0; connect(); },
  deviceChanged: () => { device = deviceInfo(); if (profileChoice === 'auto') setProfile('auto'); },
  handleBack: () => {
    if (dialog.classList.contains('show')) { closeDialog(); return 'handled'; }
    if (sheet.classList.contains('show')) { closeSheet(); return 'handled'; }
    if (menu.classList.contains('show')) { closeMenu(); return 'handled'; }
    if (kbdVisible) { hideKeyboard(); return 'handled'; }
    if (mode === 'desktop') { openMenu(); return 'handled'; }
    return 'exit';
  },
};

// ============================================================================
// start
// ============================================================================
buildKeysBar();
showKeys(!!store('keys'));
setZoom(zoom);
setTrackpad(trackpad);
setQuality(quality);
$('stats').hidden = !store('stats');
placeFab();
appCall('pageReady', 'portal');
pollStatus();
pollEvents();
