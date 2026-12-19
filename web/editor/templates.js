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
  orientation: 'AutoRotation', icon: null, scenes: ['Assets/Scenes/SampleScene.unity'],
  tags: ['Untagged', 'Respawn', 'Finish', 'EditorOnly', 'MainCamera', 'Player', 'GameController'], layers: ['Default', 'TransparentFX', 'Ignore Raycast', '', 'Water', 'UI', '', ''],
  gravity: [0, -9.81, 0], quality: 'High', splashSeconds: 1200, showErrors: false,
  mobileControls: { enabled: false, joystick: true, look: false, lookSensitivity: 0.12, buttons: [{ label: 'Jump', key: 'Space' }] }, ...extra,
});

export function templates() {
  return [
    { id: '3d', name: '3D (Core)', desc: 'An empty 3D project with a camera and a directional light.', make: make3D },
    { id: '2d', name: '2D (Core)', desc: 'An empty 2D project with an orthographic camera.', make: make2D },
    { id: 'rollaball', name: 'Roll-a-Ball (Sample)', desc: 'The classic beginner game: roll a ball, collect cubes, C# scripts included.', make: makeRollABall },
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

const PLAYER_CS = `using UnityEngine;
using UnityEngine.UI;

public class PlayerController : MonoBehaviour
{
    public float speed = 10f;
    public Text countText;
    public GameObject winText;

    private Rigidbody rb;
    private int count;

    void Start()
    {
        rb = GetComponent<Rigidbody>();
        count = 0;
        SetCountText();
        winText.SetActive(false);
    }

    void FixedUpdate()
    {
        float moveHorizontal = Input.GetAxis("Horizontal");
        float moveVertical = Input.GetAxis("Vertical");

        Vector3 movement = new Vector3(moveHorizontal, 0.0f, moveVertical);
        rb.AddForce(movement * speed);
    }

    void OnTriggerEnter(Collider other)
    {
        if (other.gameObject.CompareTag("PickUp"))
        {
            other.gameObject.SetActive(false);
            count = count + 1;
            SetCountText();
        }
    }

    void SetCountText()
    {
        countText.text = "Count: " + count.ToString();
        if (count >= 12)
        {
            winText.SetActive(true);
        }
    }
}
`;
const CAMERA_CS = `using UnityEngine;

public class CameraController : MonoBehaviour
{
    public GameObject player;
    private Vector3 offset;

    void Start()
    {
        offset = transform.position - player.transform.position;
    }

    void LateUpdate()
    {
        transform.position = player.transform.position + offset;
    }
}
`;
const ROTATOR_CS = `using UnityEngine;

public class Rotator : MonoBehaviour
{
    void Update()
    {
        transform.Rotate(new Vector3(15, 30, 45) * Time.deltaTime);
    }
}
`;
function mat(color, extra = {}) { return JSON.stringify({ shader: 'Standard', color, mainTex: null, metallic: 0, smoothness: 0.5, normalMap: null, normalScale: 1, emission: false, emissionColor: [0, 0, 0, 1], emissionMap: null, tiling: [1, 1], offset: [0, 0], renderingMode: 'Opaque', alphaCutoff: 0.5, doubleSided: false, ...extra }, null, 2); }
function makeRollABall(name) {
  idc = 1;
  const g = { ground: newGuid(), player: newGuid(), pickup: newGuid(), wall: newGuid(), pc: newGuid(), cc: newGuid(), rot: newGuid() };
  const mr = (m) => ({ type: 'MeshRenderer', materials: undefined, sharedMaterials: [{ asset: m }], castShadows: 'On', receiveShadows: true });
  const mf = (m) => ({ type: 'MeshFilter', sharedMesh: { builtin: m } });
  const player = go('Player', [T([0, 0.5, 0]), mf('Sphere'), mr(g.player), { type: 'SphereCollider', isTrigger: false, material: null, center: [0, 0, 0], radius: 0.5 }, { type: 'Rigidbody', mass: 1, drag: 0, angularDrag: 0.05, useGravity: true, isKinematic: false, interpolation: 0, collisionDetectionMode: 0, constraints: 0 }], { tag: 'Player' });
  const ground = go('Ground', [T([0, 0, 0], [0, 0, 0], [2, 1, 2]), mf('Plane'), mr(g.ground), { type: 'MeshCollider', convex: false, isTrigger: false, material: null }]);
  const wall = (n, p, s) => go(n, [T(p, [0, 0, 0], s), mf('Cube'), mr(g.wall), { type: 'BoxCollider', isTrigger: false, material: null, center: [0, 0, 0], size: [1, 1, 1] }]);
  const walls = go('Walls', [T()], { children: [wall('West Wall', [-10, 0.5, 0], [0.5, 2, 20.5]), wall('East Wall', [10, 0.5, 0], [0.5, 2, 20.5]), wall('North Wall', [0, 0.5, 10], [20.5, 2, 0.5]), wall('South Wall', [0, 0.5, -10], [20.5, 2, 0.5])] });
  const pickups = [];
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; pickups.push(go('PickUp' + (i ? ` (${i})` : ''), [T([+(Math.cos(a) * 6).toFixed(2), 0.5, +(Math.sin(a) * 6).toFixed(2)], [45, 45, 45], [0.5, 0.5, 0.5]), mf('Cube'), mr(g.pickup), { type: 'BoxCollider', isTrigger: true, material: null, center: [0, 0, 0], size: [1, 1, 1] }, { type: 'Script', script: 'Rotator', enabled: true, fields: {} }], { tag: 'PickUp' })); }
  const pickParent = go('PickUps', [T()], { children: pickups });
  const rt = (pos, size, aMin, aMax, pivot) => ({ type: 'RectTransform', anchoredPosition: pos, sizeDelta: size, anchorMin: aMin, anchorMax: aMax, pivot });
  const countText = go('CountText', [T(), rt([40, -40], [600, 90], [0, 1], [0, 1], [0, 1]), { type: 'Text', enabled: true, text: 'Count: 0', font: null, fontStyle: 'Bold', fontSize: 56, lineSpacing: 1, richText: true, alignment: 'UpperLeft', horizontalOverflow: 'Wrap', color: [1, 1, 1, 1], raycastTarget: false }], { layer: 5 });
  const winText = go('WinText', [T(), rt([0, 120], [900, 160], [0.5, 0.5], [0.5, 0.5], [0.5, 0.5]), { type: 'Text', enabled: true, text: 'You Win!', font: null, fontStyle: 'Bold', fontSize: 110, lineSpacing: 1, richText: true, alignment: 'MiddleCenter', horizontalOverflow: 'Overflow', color: [1, 0.85, 0.1, 1], raycastTarget: false }], { layer: 5 });
  const canvas = go('Canvas', [T(), rt([0, 0], [0, 0], [0, 0], [0, 0], [0, 0]), { type: 'Canvas', enabled: true, renderMode: 'ScreenSpaceOverlay', sortingOrder: 0, uiScaleMode: 'ScaleWithScreenSize', scaleFactor: 1, referenceResolution: [1080, 1920], matchWidthOrHeight: 0.5 }], { layer: 5, children: [countText, winText] });
  const eventSystem = go('EventSystem', [T(), { type: 'EventSystem', enabled: true }, { type: 'StandaloneInputModule', enabled: true }]);
  player.components.push({ type: 'Script', script: 'PlayerController', enabled: true, fields: { speed: 10, countText: { go: countText.id, comp: 'Text' }, winText: { go: winText.id } } });
  const cam = camera({ p: [0, 10, -10], e: [45, 0, 0], extra: [{ type: 'Script', script: 'CameraController', enabled: true, fields: { player: { go: player.id } } }] });
  const objs = [cam, lightGO(), ground, walls, player, pickParent, canvas, eventSystem];
  const files = {
    'Assets/Scripts/PlayerController.cs': PLAYER_CS, 'Assets/Scripts/PlayerController.cs.meta': meta(g.pc),
    'Assets/Scripts/CameraController.cs': CAMERA_CS, 'Assets/Scripts/CameraController.cs.meta': meta(g.cc),
    'Assets/Scripts/Rotator.cs': ROTATOR_CS, 'Assets/Scripts/Rotator.cs.meta': meta(g.rot),
    'Assets/Materials/Ground.mat': mat([0.25, 0.42, 0.55, 1]), 'Assets/Materials/Ground.mat.meta': meta(g.ground),
    'Assets/Materials/Player.mat': mat([0.95, 0.95, 0.95, 1], { smoothness: 0.8 }), 'Assets/Materials/Player.mat.meta': meta(g.player),
    'Assets/Materials/PickUp.mat': mat([1, 0.85, 0.1, 1], { emission: true, emissionColor: [0.35, 0.25, 0, 1] }), 'Assets/Materials/PickUp.mat.meta': meta(g.pickup),
    'Assets/Materials/Wall.mat': mat([0.55, 0.55, 0.6, 1]), 'Assets/Materials/Wall.mat.meta': meta(g.wall),
  };
  const r = base(name, scene('SampleScene', objs), files, { mobileControls: { enabled: true, joystick: true, look: false, lookSensitivity: 0.12, buttons: [] } });
  r.settings.tags.push('PickUp');
  return r;
}
