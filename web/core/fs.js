// File system used by the editor core. Files live in the app's private storage and are served by
// the app's local web server (Flutter on the phone, ci/dev_server.mjs in tests):
//   GET/PUT /files/<path>          read / write a file
//   POST /api/fs {op, path, to}    list, tree, delete, rename, copy, mkdirs, exists
const enc = (p) => p.split('/').map(encodeURIComponent).join('/');
async function api(op, path, to) {
  const r = await fetch('/api/fs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op, path, to }) });
  if (!r.ok) throw new Error(`fs.${op} ${path}: HTTP ${r.status}`);
  return r.json();
}
class HttpFS {
  async list(dir) { return api('list', dir); }
  async tree(dir) { return api('tree', dir); }
  async readText(p) { const r = await fetch('/files/' + enc(p), { cache: 'no-store' }); if (!r.ok) return null; return r.text(); }
  async readBytes(p) { const r = await fetch('/files/' + enc(p), { cache: 'no-store' }); if (!r.ok) return null; return r.arrayBuffer(); }
  async writeText(p, t) { const r = await fetch('/files/' + enc(p), { method: 'PUT', body: String(t) }); return r.ok; }
  async writeBinary(p, buf) { const r = await fetch('/files/' + enc(p), { method: 'PUT', body: buf }); return r.ok; }
  async remove(p) { return api('delete', p); }
  async rename(a, b) { return api('rename', a, b); }
  async copy(a, b) { return api('copy', a, b); }
  async mkdirs(p) { return api('mkdirs', p); }
  async exists(p) { return api('exists', p); }
  url(p) { return '/files/' + enc(p); }
}
export const fs = new HttpFS();
export async function assetUrl(p) { return fs.url(p); }
export function mime(p) { const e = p.split('.').pop().toLowerCase(); return { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', glb: 'model/gltf-binary', gltf: 'model/gltf+json' }[e] || 'application/octet-stream'; }
