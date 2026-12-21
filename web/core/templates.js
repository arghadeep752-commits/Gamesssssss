// New-project templates (Hub > New project). Each returns { files: {path: text}, settings }.
export function newGuid() { const a = new Uint8Array(16); (globalThis.crypto || require('crypto')).getRandomValues(a); return [...a].map(b => b.toString(16).padStart(2, '0')).join(''); }
let idc = 1;
const T = (p = [0, 0, 0], e = [0, 0, 0], s = [1, 1, 1]) => { const q = euler(e); return { type: 'Transform', p, r: q, s, e }; };
function euler([x, y, z]) {
  const d = Math.PI / 360; const cx = Math.cos(x * d), sx = Math.sin(x * d), cy = Math.cos(y * d), sy = Math.sin(y * d), cz = Math.cos(z * d), sz = Math.sin(z * d);
  return [cy * sx * cz + sy * cx * sz, sy * cx * cz - cy * sx * sz, cy * cx * sz - sy * sx * cz, cy * cx * cz + sy * sx * sz];
}
function go(name, comps, opts = {}) { return { id: 'g' + (idc++), name, active: opts.active !== false, tag: opts.tag || 'Untagged', layer: opts.layer || 0, components: comps, children: opts.children || [] }; }
const camera = (o = {}) => go('Main Camera', [T(o.p || [0, 1, -10], o.e || [0, 0, 0]), { type: 'Camera', enabled: true, clearFlags: o.clear || 'Skybox', backgroundColor: [0.192, 0.302, 0.475, 0], projection: o.ortho ? 'Orthographic' : 'Perspective', fieldOfView: 60, orthographicSize: 5, nearClipPlane: 0.3, farClipPlane: 1000, rect: [0, 0, 1, 1], depth: -1 }, { type: 'AudioListener', enabled: true }, ...(o.extra || [])], { tag: 'MainCamera' });
function lightGO() { return go('Directional Light', [T([0, 3, 0], [50, -30, 0]), { type: 'Light', enabled: true, lightType: 'Directional', intensity: 1, color: [1, 0.957, 0.839, 1], range: 10, spotAngle: 30, shadows: 'Soft' }]); }
const meta = (guid, extra = {}) => JSON.stringify({ guid, ...extra }, null, 2);
function scene(name, objects, lighting) { return JSON.stringify({ version: 1, name, lighting, nextId: idc + 10, objects }, null, 1); }
const defaultSettings = (name, extra = {}) => ({
  productName: name, companyName: 'DefaultCompany', packageName: 'com.defaultcompany.' + name.toLowerCase().replace(/[^a-z0-9]/g, '') || 'game', version: '1.0', versionCode: 1,
  orientation: 'Landscape', icon: null, scenes: ['Assets/Scenes/SampleScene.unity'],
  tags: ['Untagged', 'Respawn', 'Finish', 'EditorOnly', 'MainCamera', 'Player', 'GameController'], layers: ['Default', 'TransparentFX', 'Ignore Raycast', '', 'Water', 'UI', '', ''],
  gravity: [0, -9.81, 0], quality: 'High', splashSeconds: 1200, showErrors: false,
  mobileControls: { enabled: false, joystick: true, look: false, lookSensitivity: 0.12, buttons: [{ label: 'Jump', key: 'Space' }] }, ...extra,
});

export function templates() {
  return [
    { id: '3d', name: '3D (Core)', desc: 'An empty 3D project with a camera and a directional light.', make: make3D },
    { id: '2d', name: '2D (Core)', desc: 'An empty 2D project with an orthographic camera.', make: make2D },
    // a complete sample project stored as files under web/templates/<folder> (models, sounds, scripts, scenes)
    { id: 'obby', name: 'Obby Adventure (No Code)', desc: 'A whole 3D platformer made without code: Game Kit prefabs, ready-made behaviours and Visual Events.', folder: 'templates/obby' },
    { id: 'tps', name: 'Third Person Shooter (Sample)', desc: 'A complete mobile third-person shooter: player, weapon, enemies with NavMesh AI, waves, HUD and touch controls.', folder: 'templates/tps' },
  ];
}
function base(name, sceneJson, extraFiles = {}, settingsExtra = {}) {
  const sg = newGuid();
  const files = { 'Assets/Scenes/SampleScene.unity': sceneJson, 'Assets/Scenes/SampleScene.unity.meta': meta(sg), ...extraFiles };
  return { files, settings: defaultSettings(name, settingsExtra) };
}
function make3D(name) { idc = 1; return base(name, scene('SampleScene', [camera(), lightGO()])); }
function make2D(name) {
  idc = 1;
  const lighting = { skybox: { type: 'Color', color: [0.192, 0.302, 0.475] }, ambientMode: 'Color', ambientColor: [1, 1, 1], ambientIntensity: 1 };
  return base(name, scene('SampleScene', [camera({ ortho: true, clear: 'SolidColor', p: [0, 0, -10] })], lighting), {}, { is2D: true, mobileControls: { enabled: false, joystick: true, joystickAxis: 'Horizontal', look: false, buttons: [{ label: 'Jump', key: 'Space' }] } });
}

