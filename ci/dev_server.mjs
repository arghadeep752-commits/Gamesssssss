// Same HTTP API as the app's built-in server (gravity-app/lib/server.dart), for tests in Chrome:
//   static files from web/, GET/PUT /files/<path> and POST /api/fs from a data folder.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const MIME = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', wav: 'audio/wav', mp3: 'audio/mpeg', ogg: 'audio/ogg', glb: 'model/gltf-binary', txt: 'text/plain', cs: 'text/plain' };
export function startDevServer({ webRoot, dataRoot, port = 8095, extra = {} }) {
  fs.mkdirSync(dataRoot, { recursive: true });
  const safe = (root, rel) => { const p = path.resolve(root, '.' + path.sep + decodeURIComponent(rel)); if (!p.startsWith(path.resolve(root))) throw new Error('bad path'); return p; };
  const tree = (dir, base = '') => { const out = []; if (!fs.existsSync(dir)) return out; for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const rel = base ? base + '/' + e.name : e.name; const full = path.join(dir, e.name); if (e.isDirectory()) { out.push({ path: rel, dir: true }); out.push(...tree(full, rel)); } else { const it = { path: rel, dir: false, size: fs.statSync(full).size }; if (e.name.endsWith('.meta')) it.meta = fs.readFileSync(full, 'utf8'); out.push(it); } } return out; };
  const srv = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x'); let p = url.pathname;
      const body = async () => { const chunks = []; for await (const c of req) chunks.push(c); return Buffer.concat(chunks); };
      const send = (code, data, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data)); };
      if (p === '/api/fs' && req.method === 'POST') {
        const { op, path: rel, to } = JSON.parse((await body()).toString() || '{}'); const f = safe(dataRoot, rel || '');
        switch (op) {
          case 'list': return send(200, fs.existsSync(f) ? fs.readdirSync(f, { withFileTypes: true }).map(e => ({ name: e.name, dir: e.isDirectory() })) : []);
          case 'tree': return send(200, tree(f));
          case 'delete': fs.rmSync(f, { recursive: true, force: true }); return send(200, true);
          case 'rename': { const t = safe(dataRoot, to); if (!fs.existsSync(f)) return send(200, false); fs.mkdirSync(path.dirname(t), { recursive: true }); fs.renameSync(f, t); return send(200, true); }
          case 'copy': { const t = safe(dataRoot, to); fs.cpSync(f, t, { recursive: true }); return send(200, true); }
          case 'mkdirs': fs.mkdirSync(f, { recursive: true }); return send(200, true);
          case 'exists': return send(200, fs.existsSync(f));
        }
        return send(400, { error: 'bad op' });
      }
      if (p.startsWith('/files/')) {
        const f = safe(dataRoot, p.slice(7));
        if (req.method === 'PUT') { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, await body()); return send(200, true); }
        if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return send(404, 'not found', 'text/plain');
        return send(200, fs.readFileSync(f), MIME[f.split('.').pop().toLowerCase()] || 'application/octet-stream');
      }
      for (const [pre, dir] of Object.entries(extra)) if (p.startsWith(pre)) { const f = safe(dir, p.slice(pre.length)); if (fs.existsSync(f)) return send(200, fs.readFileSync(f), MIME[f.split('.').pop()] || 'application/octet-stream'); }
      if (p === '/') p = '/core/viewport.html';
      const f = safe(webRoot, p.slice(1));
      if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return send(404, 'not found', 'text/plain');
      return send(200, fs.readFileSync(f), MIME[f.split('.').pop().toLowerCase()] || 'application/octet-stream');
    } catch (e) { res.writeHead(500); res.end(String(e)); }
  });
  return new Promise(r => srv.listen(port, () => r(srv)));
}
if (import.meta.url === `file://${process.argv[1]}`) { const s = await startDevServer({ webRoot: path.resolve('web'), dataRoot: path.resolve(process.argv[2] || '/tmp/gravity-data'), port: +(process.argv[3] || 8095) }); console.log('dev server on', s.address().port); }
