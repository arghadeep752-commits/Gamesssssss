// File system used by the editor. On Android it talks to the native bridge (window.UniNative), which
// stores everything in the app's private storage; in a desktop browser (tests) it uses IndexedDB.
const N = typeof window !== 'undefined' ? window.UniNative : null;
const FILE_HOST = 'https://uni.mobile.local/files/';
let cbSeq = 1; const callbacks = new Map();
if (typeof window !== 'undefined') {
  window.__uniCallback = (id, json) => { const f = callbacks.get(id); if (f) { callbacks.delete(id); let v = json; try { v = JSON.parse(json); } catch {} f(v); } };
  window.__uniProgress = (id, msg, pct) => { const f = callbacks.get('p' + id); if (f) f(msg, pct); };
}
export function nativeCall(method, args, onProgress) {
  return new Promise((resolve) => { const id = cbSeq++; callbacks.set(id, resolve); if (onProgress) callbacks.set('p' + id, onProgress); N[method](id, ...args); });
}
export const isNative = !!N;

class NativeFS {
  async list(dir) { return JSON.parse(N.listDir(dir) || '[]'); }
  async readText(p) { const t = N.readText(p); return t === null || t === undefined ? null : t; }
  async writeText(p, t) { return N.writeText(p, t); }
  async writeBinary(p, buf) { return N.writeBase64(p, b64(buf)); }
  async remove(p) { return N.deletePath(p); }
  async rename(a, b) { return N.rename(a, b); }
  async copy(a, b) { return N.copyPath(a, b); }
  async mkdirs(p) { return N.mkdirs(p); }
  async exists(p) { return N.exists(p); }
  url(p) { return FILE_HOST + p.split('/').map(encodeURIComponent).join('/'); }
}
function b64(buf) { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }

class IdbFS {
  constructor() { this.db = null; this.urls = new Map(); }
  async open() { if (this.db) return this.db; this.db = await new Promise((res, rej) => { const r = indexedDB.open('uni-mobile-fs', 1); r.onupgradeneeded = () => r.result.createObjectStore('files'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); await this.loadIndex(); return this.db; }
  async loadIndex() { this.index = new Map(); const keys = await this.tx('readonly', s => s.getAllKeys()); for (const k of keys) this.index.set(k, true); }
  tx(mode, fn) { return new Promise((res, rej) => { const t = this.db.transaction('files', mode); const s = t.objectStore('files'); const r = fn(s); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }); }
  async get(p) { await this.open(); return this.tx('readonly', s => s.get(p)); }
  async put(p, v) { await this.open(); await this.tx('readwrite', s => s.put(v, p)); this.index.set(p, true); const u = this.urls.get(p); if (u) { URL.revokeObjectURL(u); this.urls.delete(p); } }
  async list(dir) {
    await this.open(); const pre = dir.endsWith('/') ? dir : dir + '/'; const out = new Map();
    for (const k of this.index.keys()) { if (!k.startsWith(pre)) continue; const rest = k.slice(pre.length); if (!rest) continue; const i = rest.indexOf('/'); if (i < 0) { if (rest !== '.dir') out.set(rest, { name: rest, dir: false }); } else out.set(rest.slice(0, i), { name: rest.slice(0, i), dir: true }); }
    return [...out.values()];
  }
  async readText(p) { const v = await this.get(p); if (v === undefined) return null; return typeof v === 'string' ? v : new TextDecoder().decode(v); }
  async writeText(p, t) { await this.put(p, String(t)); return true; }
  async writeBinary(p, buf) { await this.put(p, buf instanceof ArrayBuffer ? buf : buf.buffer); return true; }
  async remove(p) { await this.open(); const pre = p + '/'; const keys = [...this.index.keys()].filter(k => k === p || k.startsWith(pre)); for (const k of keys) { await this.tx('readwrite', s => s.delete(k)); this.index.delete(k); } return true; }
  async rename(a, b) { await this.open(); const pre = a + '/'; const keys = [...this.index.keys()].filter(k => k === a || k.startsWith(pre)); for (const k of keys) { const v = await this.get(k); const nk = b + k.slice(a.length); await this.put(nk, v); await this.tx('readwrite', s => s.delete(k)); this.index.delete(k); } return true; }
  async copy(a, b) { await this.open(); const pre = a + '/'; const keys = [...this.index.keys()].filter(k => k === a || k.startsWith(pre)); for (const k of keys) await this.put(b + k.slice(a.length), await this.get(k)); return true; }
  async mkdirs(p) { await this.put(p.replace(/\/$/, '') + '/.dir', ''); return true; }
  async exists(p) { await this.open(); if (this.index.has(p)) return true; const pre = p + '/'; for (const k of this.index.keys()) if (k.startsWith(pre)) return true; return false; }
  url(p) { return 'idb:' + p; }
  async blobUrl(p) { if (this.urls.has(p)) return this.urls.get(p); const v = await this.get(p); if (v === undefined) return ''; const blob = new Blob([v], { type: mime(p) }); const u = URL.createObjectURL(blob); this.urls.set(p, u); return u; }
}
export function mime(p) { const e = p.split('.').pop().toLowerCase(); return { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', glb: 'model/gltf-binary', gltf: 'model/gltf+json', json: 'application/json', txt: 'text/plain', ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2' }[e] || 'application/octet-stream'; }

export const fs = N ? new NativeFS() : new IdbFS();

// URL resolver for the engine's asset loaders. IndexedDB files need blob URLs, which are async, so
// the editor pre-resolves them with prepareUrls() before loading.
export async function assetUrl(p) { return fs.blobUrl ? fs.blobUrl(p) : fs.url(p); }
