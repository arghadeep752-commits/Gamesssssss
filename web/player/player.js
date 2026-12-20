// Runs an exported Gravity Game Maker game: loads project.json, compiled scripts, assets and the first scene.
import { Engine } from '../engine/engine.js';
import { Input, Debug, Application, Time, Screen } from '../engine/core.js';
import { createMobileControls } from '../engine/controls.js';

const GAME = new URL('../game/', location.href).href;
const errBox = document.getElementById('err');
function showError(msg) { errBox.style.display = 'block'; errBox.textContent += msg + '\n'; }

async function boot() {
  const project = await (await fetch(GAME + 'project.json')).json();
  const s = project.settings || {};
  document.title = s.productName || 'Game';
  const provider = { url: (p) => GAME + p.split('/').map(encodeURIComponent).join('/'), readText: async (p) => (await fetch(GAME + p.split('/').map(encodeURIComponent).join('/'))).text() };
  const canvas = document.getElementById('c'), overlay = document.getElementById('overlay'), gameEl = document.getElementById('game');
  const engine = new Engine({ canvas, overlay, mode: 'player', provider, settings: s });
  Object.assign(Application, { productName: s.productName || 'Game', companyName: s.companyName || '', version: s.version || '1.0', identifier: s.packageName || '', isEditor: false });
  engine.on('log', (l) => { (l.type === 'error' ? console.error : l.type === 'warning' ? console.warn : console.log)(l.msg + (l.stack ? '\n' + l.stack : '')); if (l.type === 'error' && s.showErrors) showError(l.msg); });
  engine.on('quit', () => { if (window.GravityNative && window.GravityNative.quit) window.GravityNative.quit(); });
  engine.assets.setEntries(project.assets || []);
  if (project.scripts && project.scripts.js) engine.loadCompiled(project.scripts.js, project.scripts.meta, project.scripts.lineMap, project.scripts.lineOffset);
  const resize = () => engine.resize(gameEl.clientWidth, gameEl.clientHeight);
  window.addEventListener('resize', resize); resize();
  Input.attach(gameEl);
  Input.uiBlocks = (e) => !!(e.target && e.target.closest && e.target.closest('.ui-hit'));
  window.__gravityBack = () => { Input._pendDown.add('Escape'); setTimeout(() => Input._pendUp.add('Escape'), 60); };
  window.__gravityPause = (p) => { for (const b of engine.behaviours) if (!b.$destroyed && typeof b.OnApplicationPause === 'function') engine.safeCall(b, 'OnApplicationPause', [p]); for (const b of engine.behaviours) if (!b.$destroyed && typeof b.OnApplicationFocus === 'function') engine.safeCall(b, 'OnApplicationFocus', [!p]); const ac = engine.assets.audioCtx; if (ac) p ? ac.suspend() : ac.resume(); };
  const mc = s.mobileControls; if (mc && mc.enabled) createMobileControls(gameEl, mc);
  await engine.preloadResources();
  engine.beginPlayer();
  const first = await engine.loadSceneByRef(0);
  if (!first) { showError('No scenes in build. Add scenes in File > Build Settings.'); return; }
  engine.buildSceneNow(first.data, { name: first.name, path: first.path, index: 0 });
  const splash = document.getElementById('splash');
  setTimeout(() => { splash.style.opacity = '0'; setTimeout(() => splash.remove(), 600); }, s.splashSeconds ?? 1200);
  let last = performance.now(), acc = 0;
  const loop = (now) => {
    requestAnimationFrame(loop);
    const fps = Application.targetFrameRate; let dt = (now - last) / 1000;
    if (fps > 0 && fps < 60) { acc += dt; if (acc < 1 / fps - 0.002) { last = now; return; } dt = acc; acc = 0; }
    last = now;
    engine.frame(dt);
    engine.renderGame();
    engine.endOfFrame();
  };
  requestAnimationFrame(loop);
  window.__engine = engine;
}
boot().catch((e) => { console.error(e); showError('Failed to start: ' + (e && e.stack || e)); });
