// File extension -> Unity asset type (no dependencies so tools can use it in Node).
export const ASSET_TYPES = {
  png: 'Texture2D', jpg: 'Texture2D', jpeg: 'Texture2D', webp: 'Texture2D', gif: 'Texture2D', bmp: 'Texture2D', tga: 'Texture2D',
  glb: 'Model', gltf: 'Model', obj: 'Model', fbx: 'Model',
  mp3: 'AudioClip', wav: 'AudioClip', ogg: 'AudioClip', m4a: 'AudioClip', aac: 'AudioClip', flac: 'AudioClip',
  mat: 'Material', prefab: 'Prefab', unity: 'Scene', cs: 'MonoScript', controller: 'AnimatorController', anim: 'AnimationClip', physicmaterial: 'PhysicMaterial',
  txt: 'TextAsset', json: 'TextAsset', csv: 'TextAsset', xml: 'TextAsset', md: 'TextAsset', bytes: 'TextAsset', html: 'TextAsset', yaml: 'TextAsset',
  ttf: 'Font', otf: 'Font', woff: 'Font', woff2: 'Font', mp4: 'VideoClip', webm: 'VideoClip', shader: 'Shader',
};
export function assetTypeOf(path) { const ext = path.split('.').pop().toLowerCase(); return ASSET_TYPES[ext] || 'DefaultAsset'; }
