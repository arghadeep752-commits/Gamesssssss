// Turns a project (files + settings) into the game bundle that ships inside an exported APK:
// game/project.json (settings, asset table, compiled scripts) + the asset files themselves.
import { compileProject } from '../engine/csharp.js';
import { assetTypeOf } from '../engine/assettypes.js';

// files: Map(path -> {text?, meta?}); only Assets/** entries are considered
export function makeBundle(entries, settings, globals) {
  const scripts = entries.filter(e => e.path.endsWith('.cs')).map(e => ({ path: e.path, source: e.text }));
  const res = compileProject(scripts, { globals });
  if (!res.ok) return { ok: false, errors: res.errors };
  const assets = entries.filter(e => !e.path.endsWith('.cs') && !e.path.endsWith('.meta') && e.guid).map(e => ({ guid: e.guid, path: e.path, type: assetTypeOf(e.path), meta: e.meta || {} }));
  const scenes = (settings.scenes || []).filter(p => entries.some(e => e.path === p));
  const fallback = entries.filter(e => e.path.endsWith('.unity')).map(e => e.path);
  const project = { format: 1, settings: { ...settings, scenes: scenes.length ? scenes : fallback.slice(0, 1) }, assets, scripts: { js: res.js, meta: res.classes, lineMap: res.lineMap, lineOffset: res.lineOffset } };
  return { ok: true, project, files: assets.map(a => a.path), warnings: res.warnings };
}
