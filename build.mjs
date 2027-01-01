// Bundles the game into dist/. Models are built in Blender and fetched as one archive (see models.json).
import * as esbuild from 'esbuild';
import { cp, mkdir, rm, writeFile, readFile, access } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

const out = 'dist', has = p => access(p).then(() => true, () => false);
await rm(out, { recursive: true, force: true }); await mkdir(out + '/hand/wasm', { recursive: true });
await esbuild.build({ entryPoints: { game: 'src/main.js' }, bundle: true, minify: true, format: 'esm', target: 'es2021', outdir: out, legalComments: 'none' });
await cp('index.html', out + '/index.html'); await cp('src/style.css', out + '/style.css'); await cp('public', out, { recursive: true });

const mp = 'node_modules/@mediapipe/tasks-vision';
if (await has(mp)) {
  await esbuild.build({ entryPoints: { 'hand-worker': 'src/hand-worker.js' }, bundle: true, minify: true, format: 'iife', target: 'es2021', outdir: out, legalComments: 'none' });
  for (const f of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) await cp(`${mp}/wasm/${f}`, `${out}/hand/wasm/${f}`);
  const r = await fetch('https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task'); if (!r.ok) throw new Error('hand model ' + r.status);
  await writeFile(out + '/hand/hand_landmarker.task', Buffer.from(await r.arrayBuffer()));
}
const { url } = JSON.parse(await readFile('models.json', 'utf8'));
if (url && !(await has('public/models'))) {
  const r = await fetch(url); if (!r.ok) throw new Error('models ' + r.status);
  await writeFile('/tmp/models.tar', Buffer.from(await r.arrayBuffer())); execFileSync('tar', ['xf', '/tmp/models.tar', '-C', out]);
}
console.log('built');
