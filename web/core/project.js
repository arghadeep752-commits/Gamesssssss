// A Gravity Game Maker project on disk: projects/<Name>/{Assets/**, ProjectSettings/ProjectSettings.json}.
// Every asset gets a .meta file with a GUID (like Unity) so references survive renames and moves.
import { fs } from './fs.js';
import { assetTypeOf } from '../engine/assettypes.js';
import { newGuid, templates } from './templates.js';

export const ROOT = 'projects';
const BINARY = new Set(['Texture2D', 'Model', 'AudioClip', 'Font', 'VideoClip']);

export async function listProjects() {
  await fs.mkdirs(ROOT);
  const dirs = (await fs.list(ROOT)).filter(d => d.dir);
  const out = [];
  for (const d of dirs) {
    const s = await fs.readText(`${ROOT}/${d.name}/ProjectSettings/ProjectSettings.json`);
    if (!s) continue;
    let settings = {}; try { settings = JSON.parse(s); } catch {}
    out.push({ name: d.name, settings, modified: settings.lastOpened || 0 });
  }
  return out.sort((a, b) => b.modified - a.modified);
}
// a sample project shipped as files: <folder>/files.json lists every file (Assets/**, ProjectSettings/**)
async function copyFolderTemplate(t, dir, name) {
  const list = await (await fetch(`/${t.folder}/files.json`, { cache: 'no-store' })).json();
  let settings = {};
  for (const rel of list) {
    const r = await fetch(`/${t.folder}/${rel.split('/').map(encodeURIComponent).join('/')}`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`Template file missing: ${rel}`);
    if (rel === 'ProjectSettings/ProjectSettings.json') { settings = JSON.parse(await r.text()); continue; }
    await fs.writeBinary(`${dir}/${rel}`, await r.arrayBuffer());
  }
  settings.productName = name;
  settings.packageName = 'com.defaultcompany.' + (name.toLowerCase().replace(/[^a-z0-9]/g, '') || 'game');
  return settings;
}
export async function createProject(name, templateId) {
  const dir = `${ROOT}/${name}`;
  if (await fs.exists(dir)) throw new Error(`A project named "${name}" already exists.`);
  const t = templates().find(x => x.id === templateId) || templates()[0];
  if (t.folder) {
    await fs.mkdirs(dir + '/Assets'); await fs.mkdirs(dir + '/ProjectSettings');
    const settings = await copyFolderTemplate(t, dir, name);
    settings.created = Date.now(); settings.lastOpened = Date.now(); settings.template = templateId;
    await fs.writeText(`${dir}/ProjectSettings/ProjectSettings.json`, JSON.stringify(settings, null, 2));
    return name;
  }
  const { files, settings } = t.make(name);
  await fs.mkdirs(dir + '/Assets'); await fs.mkdirs(dir + '/ProjectSettings');
  for (const folder of ['Assets/Scenes', 'Assets/Scripts', 'Assets/Materials', 'Assets/Prefabs']) { await fs.mkdirs(`${dir}/${folder}`); await fs.writeText(`${dir}/${folder}.meta`, JSON.stringify({ guid: newGuid(), folder: true })); }
  for (const [p, text] of Object.entries(files)) await fs.writeText(`${dir}/${p}`, text);
  settings.created = Date.now(); settings.lastOpened = Date.now(); settings.template = templateId;
  await fs.writeText(`${dir}/ProjectSettings/ProjectSettings.json`, JSON.stringify(settings, null, 2));
  return name;
}
export async function deleteProject(name) { await fs.remove(`${ROOT}/${name}`); }
export async function renameProject(a, b) { await fs.rename(`${ROOT}/${a}`, `${ROOT}/${b}`); }

export class Project {
  constructor(name) { this.name = name; this.dir = `${ROOT}/${name}`; this.files = new Map(); this.urls = new Map(); this.listeners = []; }
  p(rel) { return `${this.dir}/${rel}`; }
  onChange(f) { this.listeners.push(f); } changed() { for (const f of this.listeners) f(); }
  async load() {
    const s = await fs.readText(this.p('ProjectSettings/ProjectSettings.json'));
    this.settings = s ? JSON.parse(s) : {};
    this.settings.lastOpened = Date.now(); await this.saveSettings();
    await this.scan();
  }
  async saveSettings() { await fs.writeText(this.p('ProjectSettings/ProjectSettings.json'), JSON.stringify(this.settings, null, 2)); }
  async scan() {
    this.files.clear();
    // one request returns the whole Assets tree with the .meta contents
    const items = await fs.tree(this.p('Assets'));
    const metas = new Map(items.filter(i => i.path.endsWith('.meta')).map(i => [i.path.slice(0, -5), i.meta]));
    for (const it of items) {
      if (it.path.endsWith('.meta') || it.path.split('/').some(s => s.startsWith('.'))) continue;
      const path = 'Assets/' + it.path;
      let meta = null; const mtxt = metas.get(it.path);
      if (mtxt) { try { meta = JSON.parse(mtxt); } catch {} }
      if (!meta || !meta.guid) { meta = { guid: newGuid(), ...(it.dir ? { folder: true } : {}) }; await fs.writeText(this.p(path + '.meta'), JSON.stringify(meta, null, 2)); }
      this.files.set(path, { path, guid: meta.guid, meta, dir: !!it.dir, type: it.dir ? 'Folder' : assetTypeOf(path) });
    }
  }
  url(rel) { return this.urls.get(rel) || fs.url(this.p(rel)); }
  provider() { return { url: (rel) => this.url(rel), readText: (rel) => fs.readText(this.p(rel)) }; }
  assetEntries() { return [...this.files.values()].filter(f => !f.dir).map(f => ({ guid: f.guid, path: f.path, type: f.type, meta: f.meta })); }
  byGuid(g) { for (const f of this.files.values()) if (f.guid === g) return f; return null; }
  children(folder) { const pre = folder + '/'; return [...this.files.values()].filter(f => f.path.startsWith(pre) && !f.path.slice(pre.length).includes('/')).sort((a, b) => (b.dir - a.dir) || a.path.localeCompare(b.path, undefined, { sensitivity: 'base' })); }
  ofType(t) { return [...this.files.values()].filter(f => f.type === t); }
  async readText(rel) { return fs.readText(this.p(rel)); }
  async writeText(rel, text) { await fs.writeText(this.p(rel), text); if (!this.files.has(rel)) await this.register(rel); }
  async writeMeta(rel) { const f = this.files.get(rel); if (f) await fs.writeText(this.p(rel + '.meta'), JSON.stringify(f.meta, null, 2)); }
  async register(rel, isDir = false) {
    if (this.files.has(rel)) return this.files.get(rel);
    let meta = null; const m = await fs.readText(this.p(rel + '.meta')); if (m) { try { meta = JSON.parse(m); } catch {} }
    if (!meta || !meta.guid) { meta = { guid: newGuid(), ...(isDir ? { folder: true } : {}) }; await fs.writeText(this.p(rel + '.meta'), JSON.stringify(meta, null, 2)); }
    const f = { path: rel, guid: meta.guid, meta, dir: isDir, type: isDir ? 'Folder' : assetTypeOf(rel) }; this.files.set(rel, f);
    this.changed();
    return f;
  }
  async uniquePath(rel) {
    if (!this.files.has(rel) && !(await fs.exists(this.p(rel)))) return rel;
    const dot = rel.lastIndexOf('.'); const slash = rel.lastIndexOf('/');
    const base = dot > slash ? rel.slice(0, dot) : rel, ext = dot > slash ? rel.slice(dot) : '';
    for (let i = 1; ; i++) { const c = `${base} ${i}${ext}`; if (!this.files.has(c) && !(await fs.exists(this.p(c)))) return c; }
  }
  async createFolder(parent, name = 'New Folder') { const rel = await this.uniquePath(`${parent}/${name}`); await fs.mkdirs(this.p(rel)); return this.register(rel, true); }
  async createFile(rel, text) { rel = await this.uniquePath(rel); await fs.writeText(this.p(rel), text); return this.register(rel); }
  async remove(rel) {
    const pre = rel + '/';
    await fs.remove(this.p(rel)); await fs.remove(this.p(rel + '.meta'));
    for (const k of [...this.files.keys()]) if (k === rel || k.startsWith(pre)) { this.urls.delete(k); this.files.delete(k); }
    this.changed();
  }
  async rename(rel, newRel) {
    if (rel === newRel) return;
    newRel = await this.uniquePath(newRel);
    await fs.rename(this.p(rel), this.p(newRel)); await fs.rename(this.p(rel + '.meta'), this.p(newRel + '.meta'));
    const pre = rel + '/';
    for (const [k, f] of [...this.files]) if (k === rel || k.startsWith(pre)) { this.files.delete(k); const nk = newRel + k.slice(rel.length); f.path = nk; if (!f.dir) f.type = assetTypeOf(nk); this.files.set(nk, f); const u = this.urls.get(k); if (u) { this.urls.delete(k); this.urls.set(nk, u); } }
    if (this.settings.scenes) this.settings.scenes = this.settings.scenes.map(s => s === rel ? newRel : s.startsWith(pre) ? newRel + s.slice(rel.length) : s);
    await this.saveSettings();
    this.changed();
    return newRel;
  }
  async duplicate(rel) {
    const f = this.files.get(rel); if (!f) return null;
    const nr = await this.uniquePath(rel);
    await fs.copy(this.p(rel), this.p(nr));
    // new GUIDs for the copy (and everything inside a copied folder)
    const pre = rel + '/';
    for (const [k, ff] of [...this.files]) if (k === rel || k.startsWith(pre)) { const nk = nr + k.slice(rel.length); await fs.writeText(this.p(nk + '.meta'), JSON.stringify({ ...ff.meta, guid: newGuid() }, null, 2)); }
    await this.scan(); this.changed();
    return nr;
  }
  async importFile(folder, name, data) {
    const rel = await this.uniquePath(`${folder}/${name}`);
    if (typeof data === 'string') await fs.writeText(this.p(rel), data); else await fs.writeBinary(this.p(rel), data);
    return this.register(rel);
  }
  async scriptFiles() { const out = []; for (const f of this.files.values()) if (f.type === 'MonoScript') out.push({ path: f.path, source: (await this.readText(f.path)) || '' }); return out; }
}
