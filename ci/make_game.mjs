// Creates a game bundle from a template or a test fixture (used by tests): node ci/make_game.mjs <id> <outDir>
//   ids: rollaball (test fixture), tps (web/templates/tps), 3d, 2d
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { templates } from '../web/core/templates.js';
import { makeBundle } from '../web/core/bundle.js';
import { makeRollABall } from './fixtures/rollaball.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// {files: {path: string|Buffer}, settings}
export function templateFiles(id) {
  if (id === 'rollaball') return makeRollABall('Test rollaball');
  const t = templates().find(x => x.id === id); if (!t) throw new Error('no template ' + id);
  if (!t.folder) return t.make('Test ' + id);
  const dir = path.join(root, 'web', t.folder); const list = JSON.parse(fs.readFileSync(path.join(dir, 'files.json'), 'utf8'));
  const files = {}; let settings = {};
  for (const rel of list) {
    const buf = fs.readFileSync(path.join(dir, rel));
    if (rel === 'ProjectSettings/ProjectSettings.json') { settings = JSON.parse(buf.toString('utf8')); continue; }
    files[rel] = /\.(cs|unity|prefab|mat|controller|anim|meta|json|txt|physicMaterial)$/i.test(rel) ? buf.toString('utf8') : buf;
  }
  return { files, settings };
}
export function makeGame(id, out) {
  const { files, settings } = templateFiles(id);
  const entries = [];
  for (const [p, data] of Object.entries(files)) {
    if (p.endsWith('.meta')) continue;
    const m = files[p + '.meta'] ? JSON.parse(files[p + '.meta']) : {};
    entries.push({ path: p, text: typeof data === 'string' ? data : '', guid: m.guid || (p.endsWith('.cs') ? 'cs' + p : null), meta: m });
  }
  const b = makeBundle(entries, settings, null);
  if (!b.ok) throw new Error(JSON.stringify(b.errors, null, 1));
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'project.json'), JSON.stringify(b.project));
  for (const f of b.files) { fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true }); fs.writeFileSync(path.join(out, f), files[f]); }
  return { out, project: b.project, files };
}
if (process.argv[1] && process.argv[1].endsWith('make_game.mjs')) { const r = makeGame(process.argv[2] || 'rollaball', process.argv[3] || '/tmp/game'); console.log('made', r.out, Object.keys(r.files).length, 'files'); }
