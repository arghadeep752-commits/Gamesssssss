// Editor windows: Build Settings, Project Settings, Lighting, Animator controller, About.
import { h, icon, modal, prompt, toast, confirmDlg, menuAt } from './ui-kit.js';
import { Inspector, pickList } from './inspector.js';
import { Vector3, Color, Vector2 } from '../engine/math.js';

const field = (label, el) => h('div', { class: 'field' }, h('span', { class: 'fl' }, label), h('div', { class: 'fv' }, el));
const sec = (title, ...kids) => h('div', { class: 'section' }, h('div', { class: 'section-h' }, title), ...kids);
function inp(obj, key, type = 'text', onchange) { const i = h('input', { class: 'inp', type, value: obj[key] ?? '', onchange: () => { obj[key] = type === 'number' ? +i.value : i.value; onchange && onchange(); } }); return i; }
function chk(obj, key, onchange) { const c = h('input', { type: 'checkbox', class: 'chk', checked: !!obj[key], onchange: () => { obj[key] = c.checked; onchange && onchange(); } }); return c; }
function sel(obj, key, opts, onchange) { const s = h('select', { class: 'sel', onchange: () => { obj[key] = s.value; onchange && onchange(); } }, ...opts.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return h('option', { value: v, selected: obj[key] === v }, l); })); return s; }

export async function buildSettings(ed) {
  const S = ed.project.settings; S.scenes ||= [];
  const list = h('div', { class: 'scene-list' });
  const render = () => {
    list.innerHTML = '';
    if (!S.scenes.length) list.appendChild(h('div', { class: 'lbl', style: { padding: '10px' } }, 'No scenes. Tap "Add Open Scenes".'));
    S.scenes.forEach((p, i) => list.appendChild(h('div', { class: 'scene-item' }, h('span', { html: icon('scene') }), h('span', { class: 'grow' }, p.replace(/^Assets\//, '')),
      h('button', { class: 'icon-btn', html: '▲', onclick: () => { if (i) { [S.scenes[i - 1], S.scenes[i]] = [S.scenes[i], S.scenes[i - 1]]; save(); } } }),
      h('button', { class: 'icon-btn', html: icon('close'), onclick: () => { S.scenes.splice(i, 1); save(); } }), h('span', { class: 'n' }, i))));
  };
  const save = () => { ed.project.saveSettings(); ed.engine.settings.scenes = S.scenes; render(); };
  render();
  const body = h('div', { class: 'col' },
    sec('Scenes In Build', list, h('div', { class: 'row', style: { justifyContent: 'flex-end' } }, h('button', { class: 'btn small', onclick: async () => { const sc = ed.project.ofType('Scene'); const it = await pickList('Add Scene', sc.map(f => ({ label: f.path, icon: 'scene', value: f.path }))); if (it && it.value && !S.scenes.includes(it.value)) { S.scenes.push(it.value); save(); } } }, 'Add Scene...'), h('button', { class: 'btn small', onclick: async () => { await ed.saveScene(); const p = ed.engine.sceneInfo.path; if (p && !S.scenes.includes(p)) { S.scenes.push(p); save(); } } }, 'Add Open Scenes'))),
    sec('Platform', h('div', { class: 'platforms' },
      h('div', { class: 'platform on' }, h('span', { html: icon('android') }), h('b', {}, 'Android'), h('span', { class: 'lbl', style: { marginLeft: 'auto' } }, 'APK • arm/arm64/x86')),
      ...['PC, Mac & Linux Standalone', 'iOS', 'WebGL'].map(n => h('div', { class: 'platform off' }, h('span', { html: icon('cube') }), n, h('span', { class: 'lbl', style: { marginLeft: 'auto' } }, 'not available on mobile'))))),
    h('div', { class: 'lbl' }, `Package: ${S.packageName}  •  Version ${S.version} (${S.versionCode || 1})`));
  return modal('Build Settings', body, [
    { label: 'Player Settings...', action: () => { projectSettings(ed, 'Player'); return false; } },
    { label: 'Build', action: () => { setTimeout(() => ed.build(false), 50); } },
    { label: 'Build And Run', primary: true, action: () => { setTimeout(() => ed.build(true), 50); } },
  ], { wide: true });
}

export async function projectSettings(ed, tab = 'Player') {
  const S = ed.project.settings; const save = () => { ed.project.saveSettings(); Object.assign(ed.engine.settings, S); };
  S.mobileControls ||= { enabled: false, joystick: true, look: false, buttons: [] };
  const pages = {
    Player: () => {
      const iconBox = h('div', { class: 'row' });
      const paintIcon = () => { iconBox.innerHTML = ''; const f = S.icon && ed.project.byGuid(S.icon); iconBox.append(f ? h('img', { src: ed.project.url(f.path), style: { width: '56px', height: '56px', borderRadius: '12px', objectFit: 'cover' } }) : h('div', { class: 'proj-ic', html: icon('hub') }), h('button', { class: 'btn small', onclick: async () => { const it = await pickList('Default Icon', [{ label: 'None (Uni Mobile icon)', value: null, icon: 'close' }, ...ed.project.ofType('Texture2D').map(f => ({ label: f.path, icon: 'texture', value: f.guid }))]); if (it !== undefined) { S.icon = it ? it.value : null; save(); paintIcon(); } } }, 'Select Icon...')); };
      paintIcon();
      return h('div', { class: 'col' },
        field('Company Name', inp(S, 'companyName', 'text', save)), field('Product Name', inp(S, 'productName', 'text', save)), field('Version', inp(S, 'version', 'text', save)), field('Bundle Version Code', inp(S, 'versionCode', 'number', save)),
        field('Default Icon', iconBox),
        sec('Other Settings', field('Package Name', inp(S, 'packageName', 'text', () => { S.packageName = S.packageName.replace(/[^A-Za-z0-9_.]/g, '').toLowerCase(); save(); })),
          field('Default Orientation', sel(S, 'orientation', [['AutoRotation', 'Auto Rotation'], ['Portrait', 'Portrait'], ['PortraitUpsideDown', 'Portrait Upside Down'], ['LandscapeLeft', 'Landscape Left'], ['LandscapeRight', 'Landscape Right'], ['Landscape', 'Landscape (both)']], save)),
          field('Splash Screen (ms)', inp(S, 'splashSeconds', 'number', save)), field('Show Errors On Screen', chk(S, 'showErrors', save))),
        sec('Mobile Controls (on-screen)', h('div', { class: 'lbl' }, 'Adds a joystick and buttons that drive Input.GetAxis("Horizontal"/"Vertical"), Input.GetButton and Input.GetKey while playing.'),
          field('Enabled', chk(S.mobileControls, 'enabled', save)), field('Joystick (left)', chk(S.mobileControls, 'joystick', save)), field('Joystick Axes', sel(S.mobileControls, 'joystickAxis', [['Both', 'Both'], ['Horizontal', 'Horizontal only']], save)),
          field('Look Area (right, Mouse X/Y)', chk(S.mobileControls, 'look', save)),
          buttonsEditor(S.mobileControls, save)));
    },
    'Tags and Layers': () => {
      const tags = h('div', { class: 'col' }); const renderTags = () => { tags.innerHTML = ''; S.tags.forEach((t, i) => tags.appendChild(h('div', { class: 'row' }, h('span', { class: 'grow' }, t), i >= 7 ? h('button', { class: 'icon-btn', html: icon('trash'), onclick: () => { S.tags.splice(i, 1); save(); renderTags(); } }) : null))); tags.appendChild(h('button', { class: 'btn small', onclick: async () => { const n = await prompt('New Tag', ''); if (n && !S.tags.includes(n)) { S.tags.push(n); save(); renderTags(); } } }, 'Add Tag')); };
      renderTags();
      const layers = h('div', { class: 'col' }); for (let i = 0; i < 32; i++) { const builtin = i < 8 && [0, 1, 2, 4, 5].includes(i); const v = { name: S.layers[i] || '' }; layers.appendChild(field(`${builtin ? 'Builtin' : 'User'} Layer ${i}`, builtin ? h('span', {}, S.layers[i]) : inp(v, 'name', 'text', () => { S.layers[i] = v.name; save(); }))); }
      return h('div', { class: 'col' }, sec('Tags', tags), sec('Layers', layers));
    },
    Physics: () => { const g = { x: S.gravity[0], y: S.gravity[1], z: S.gravity[2] }; const upd = () => { S.gravity = [+g.x, +g.y, +g.z]; save(); }; return h('div', { class: 'col' }, field('Gravity X', inp(g, 'x', 'number', upd)), field('Gravity Y', inp(g, 'y', 'number', upd)), field('Gravity Z', inp(g, 'z', 'number', upd))); },
    Time: () => { S.fixedTimestep ??= 0.02; return h('div', { class: 'col' }, field('Fixed Timestep', inp(S, 'fixedTimestep', 'number', save))); },
    Quality: () => h('div', { class: 'col' }, field('Quality Level', sel(S, 'quality', ['Low', 'Medium', 'High'], save)), h('div', { class: 'lbl' }, 'Low turns off shadows and anti-aliasing for older phones. Applies after reopening the project and in builds.')),
    Editor: () => h('div', { class: 'col' }, field('Camera preview in Scene view', chk(ed.prefs, 'cameraPreview', () => ed.savePrefs())), field('Maximize Game view on Play', chk(ed.prefs, 'maximizeOnPlay', () => ed.savePrefs())), field('Show stats in Game view', chk(ed.prefs, 'stats', () => ed.savePrefs()))),
  };
  const tabs = h('div', { class: 'tabs' }); const content = h('div', { style: { paddingTop: '10px' } });
  const show = (t) => { tabs.querySelectorAll('.tab').forEach(x => x.classList.toggle('on', x.textContent === t)); content.innerHTML = ''; content.appendChild(pages[t]()); };
  for (const t of Object.keys(pages)) tabs.appendChild(h('div', { class: 'tab', onclick: () => show(t) }, t));
  show(tab);
  await modal('Project Settings', h('div', {}, tabs, content), [{ label: 'Close', primary: true }], { wide: true });
  save();
}
function buttonsEditor(mc, save) {
  mc.buttons ||= []; const box = h('div', { class: 'col' });
  const keys = ['Space', 'Mouse0', 'LeftShift', 'LeftControl', 'E', 'F', 'R', 'Q', 'Return', 'Escape', 'Alpha1', 'Alpha2'];
  const render = () => { box.innerHTML = ''; mc.buttons.forEach((b, i) => box.appendChild(h('div', { class: 'row' }, inp(b, 'label', 'text', save), sel(b, 'key', keys, save), h('button', { class: 'icon-btn', html: icon('trash'), onclick: () => { mc.buttons.splice(i, 1); save(); render(); } })))); box.appendChild(h('button', { class: 'btn small', onclick: () => { mc.buttons.push({ label: 'Btn', key: 'E' }); save(); render(); } }, 'Add Button')); };
  render(); return h('div', { class: 'col' }, h('div', { class: 'lbl' }, 'Buttons (label → key; Space = "Jump", Mouse0 = "Fire1")'), box);
}

export async function lightingWindow(ed) {
  const L = ed.engine.lighting; const apply = () => { ed.engine.applyLighting(); ed.markDirty('Lighting'); };
  const ins = new Inspector(ed, h('div'));
  const col = (obj, key, label) => ins.colorField(label, () => Color.fromArray(obj[key]), (c) => { obj[key] = [c.r, c.g, c.b]; apply(); });
  const num = (obj, key, label, range) => ins.valueField(label, 'float', () => obj[key], (v) => { obj[key] = v; apply(); }, range ? { range } : {});
  const body = h('div', { class: 'col' },
    sec('Environment', field('Skybox', sel(L.skybox, 'type', [['Procedural', 'Procedural'], ['Color', 'Solid Color'], ['Texture', 'Panorama Texture']], () => { apply(); })),
      col(L.skybox, 'top', 'Sky Top'), col(L.skybox, 'horizon', 'Sky Horizon'), col(L.skybox, 'ground', 'Ground'), col(L.skybox, 'color', 'Solid Color'),
      num(L.skybox, 'exposure', 'Exposure', [0, 3]), num(L.skybox, 'sunSize', 'Sun Size', [0, 0.3]),
      ins.objectField('Panorama (360°)', 'Texture2D', () => L.skybox.texture ? ed.engine.assets.getLoaded(L.skybox.texture) : null, (t) => { L.skybox.texture = t && t.$guid || null; apply(); })),
    sec('Environment Lighting', field('Source', sel(L, 'ambientMode', ['Skybox', 'Gradient', 'Color'], apply)), num(L, 'ambientIntensity', 'Intensity Multiplier', [0, 8]), col(L, 'ambientColor', 'Ambient Color'), col(L, 'ambientSky', 'Sky Color'), col(L, 'ambientGround', 'Ground Color')),
    sec('Fog', field('Fog', chk(L.fog, 'enabled', apply)), col(L.fog, 'color', 'Color'), field('Mode', sel(L.fog, 'mode', ['Linear', 'Exponential'], apply)), num(L.fog, 'density', 'Density'), num(L.fog, 'start', 'Start'), num(L.fog, 'end', 'End')));
  return modal('Lighting', body, [{ label: 'Close', primary: true }], { wide: true });
}

export async function animatorWindow(ed, file) {
  let d; try { d = JSON.parse(await ed.project.readText(file.path)); } catch { d = {}; }
  d.parameters ||= []; d.states ||= []; d.transitions ||= [];
  const save = () => { ed.project.writeText(file.path, JSON.stringify(d, null, 2)); ed.engine.assets.invalidate(file.guid); };
  const body = h('div', { class: 'col' });
  const render = () => {
    body.innerHTML = '';
    const params = h('div', { class: 'col' });
    d.parameters.forEach((p, i) => params.appendChild(h('div', { class: 'row' }, inp(p, 'name', 'text', save), sel(p, 'type', ['Float', 'Int', 'Bool', 'Trigger'], save), p.type === 'Bool' ? chk(p, 'default', save) : p.type === 'Trigger' ? null : inp(p, 'default', 'number', save), h('button', { class: 'icon-btn', html: icon('trash'), onclick: () => { d.parameters.splice(i, 1); save(); render(); } }))));
    params.appendChild(h('button', { class: 'btn small', onclick: () => { d.parameters.push({ name: 'Param' + d.parameters.length, type: 'Bool', default: false }); save(); render(); } }, 'Add Parameter'));
    const states = h('div', { class: 'col' });
    d.states.forEach((s, i) => states.appendChild(h('div', { class: 'list-box' }, h('div', { class: 'row' }, h('b', {}, 'State'), inp(s, 'name', 'text', save), h('button', { class: 'btn small' + (d.defaultState === s.name ? ' primary' : ''), onclick: () => { d.defaultState = s.name; save(); render(); } }, d.defaultState === s.name ? 'Default' : 'Set Default'), h('button', { class: 'icon-btn', html: icon('trash'), onclick: () => { d.states.splice(i, 1); save(); render(); } })),
      h('div', { class: 'row' }, h('span', { class: 'lbl' }, 'Clip'), inp(s, 'clip', 'text', save), h('span', { class: 'lbl' }, 'Speed'), inp(s, 'speed', 'number', save), h('span', { class: 'lbl' }, 'Loop'), chk(s, 'loop', save)))));
    states.appendChild(h('button', { class: 'btn small', onclick: () => { d.states.push({ name: 'State' + d.states.length, clip: '', speed: 1, loop: true }); if (!d.defaultState) d.defaultState = d.states[0].name; save(); render(); } }, 'Add State'));
    const names = ['Any', ...d.states.map(s => s.name)]; const pnames = d.parameters.map(p => p.name);
    const trans = h('div', { class: 'col' });
    d.transitions.forEach((t, i) => {
      t.conditions ||= [];
      const conds = h('div', { class: 'col' }); t.conditions.forEach((c, j) => conds.appendChild(h('div', { class: 'row' }, sel(c, 'param', pnames, save), sel(c, 'mode', ['If', 'IfNot', 'Greater', 'Less', 'Equals', 'NotEqual'], save), inp(c, 'threshold', 'number', save), h('button', { class: 'icon-btn', html: icon('trash'), onclick: () => { t.conditions.splice(j, 1); save(); render(); } }))));
      trans.appendChild(h('div', { class: 'list-box' }, h('div', { class: 'row' }, sel(t, 'from', names, save), h('span', {}, '→'), sel(t, 'to', names.slice(1), save), h('button', { class: 'icon-btn', html: icon('trash'), onclick: () => { d.transitions.splice(i, 1); save(); render(); } })),
        h('div', { class: 'row' }, h('span', { class: 'lbl' }, 'Has Exit Time'), chk(t, 'hasExitTime', save), h('span', { class: 'lbl' }, 'Exit'), inp(t, 'exitTime', 'number', save), h('span', { class: 'lbl' }, 'Blend s'), inp(t, 'duration', 'number', save)),
        conds, h('button', { class: 'btn small', onclick: () => { t.conditions.push({ param: pnames[0] || '', mode: 'If', threshold: 0 }); save(); render(); } }, 'Add Condition')));
    });
    trans.appendChild(h('button', { class: 'btn small', onclick: () => { d.transitions.push({ from: 'Any', to: d.states[0] ? d.states[0].name : '', conditions: [], duration: 0.25, hasExitTime: false, exitTime: 0.9 }); save(); render(); } }, 'Add Transition'));
    body.append(h('div', { class: 'lbl' }, 'Clip = animation clip name from your imported model (see the model\'s Inspector). Scripts drive it with animator.SetBool / SetFloat / SetTrigger / Play.'), sec('Parameters', params), sec('States', states), sec('Transitions', trans));
  };
  render();
  return modal('Animator — ' + file.path.split('/').pop(), body, [{ label: 'Close', primary: true }], { wide: true });
}

export function about() {
  return modal('About Uni Mobile', h('div', { class: 'col' },
    h('div', { class: 'row' }, h('div', { class: 'proj-ic', html: icon('hub') }), h('div', {}, h('b', {}, 'Uni Mobile'), h('div', { class: 'lbl' }, 'Version ' + (window.UniNative && window.UniNative.appVersion ? window.UniNative.appVersion() : 'dev')))),
    h('div', { class: 'dlg-text' }, 'An unofficial, fan-made mobile game engine with a Unity-style editor and C# scripting. Not affiliated with or endorsed by Unity Technologies. "Unity" is a trademark of Unity Technologies.\n\nRendering: three.js (MIT). Physics: cannon-es (MIT).')), [{ label: 'OK', primary: true }]);
}

export function scriptingReference() {
  const t = `C# features: classes, structs, enums, interfaces, properties, generics calls (GetComponent<T>()), lambdas, events/Action, coroutines (IEnumerator + yield return), out/ref, LINQ basics, string interpolation, switch, try/catch.

MonoBehaviour messages: Awake, OnEnable, Start, FixedUpdate, Update, LateUpdate, OnDisable, OnDestroy, OnTriggerEnter/Stay/Exit (+2D), OnCollisionEnter/Stay/Exit (+2D), OnControllerColliderHit, OnApplicationPause, OnApplicationQuit, OnPointerDown/Up/Click/Enter/Exit, OnBeginDrag/OnDrag/OnEndDrag.

UnityEngine: GameObject, Transform, Vector2/3/4, Quaternion, Mathf, Random, Color, Time, Input (keys, axes, touches, mouse, acceleration), Debug, Physics/Physics2D (Raycast, OverlapSphere, SphereCast...), Rigidbody, Rigidbody2D, Colliders, CharacterController, Camera, Light, AudioSource, AudioClip, Material, Renderer, SpriteRenderer, LineRenderer, TrailRenderer, ParticleSystem, Animator, Animation, NavMeshAgent (simplified), PlayerPrefs, Application, Screen, Resources.Load, JsonUtility, SceneManager, Coroutines/WaitForSeconds/WaitUntil, Invoke/InvokeRepeating.

UI: Canvas (+Canvas Scaler), RectTransform, Text, TextMeshProUGUI, Image, RawImage, Button, Slider, Toggle, InputField, CanvasGroup, Joystick (mobile), EventSystem.

Not yet available: shaders/ShaderGraph, Terrain, real NavMesh baking, Timeline, Addressables, networking, native plugins.`;
  return modal('Scripting Reference', h('div', { class: 'dlg-text', style: { userSelect: 'text' } }, t), [{ label: 'OK', primary: true }], { wide: true });
}
