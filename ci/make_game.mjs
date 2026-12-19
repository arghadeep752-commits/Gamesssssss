// Creates a game bundle from a template (used by tests): node ci/make_game.mjs <templateId> <outDir>
import fs from 'node:fs'; import path from 'node:path';
import { templates } from '../web/editor/templates.js';
import { makeBundle } from '../web/editor/bundle.js';
export function makeGame(id, out) {
  const t = templates().find(x => x.id === id); const { files, settings } = t.make('Test ' + id);
  const entries = [];
  for (const [p, text] of Object.entries(files)) {
    if (p.endsWith('.meta')) continue;
    const m = files[p + '.meta'] ? JSON.parse(files[p + '.meta']) : {};
    entries.push({ path: p, text, guid: m.guid || (p.endsWith('.cs') ? 'cs' + p : null), meta: m });
  }
  const b = makeBundle(entries, settings, null);
  if (!b.ok) throw new Error(JSON.stringify(b.errors, null, 1));
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'project.json'), JSON.stringify(b.project));
  for (const f of b.files) { fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true }); fs.writeFileSync(path.join(out, f), files[f]); }
  return { out, project: b.project, files };
}
if (process.argv[1] && process.argv[1].endsWith('make_game.mjs')) { const r = makeGame(process.argv[2] || 'rollaball', process.argv[3] || '/tmp/game'); console.log('made', r.out, Object.keys(r.files).length, 'files'); }
