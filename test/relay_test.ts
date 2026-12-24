// Runs the relay logic with an in-memory bus: node --experimental-strip-types test/relay_test.ts
import assert from 'node:assert/strict';
import { type Bus, type Call, handle, linkId } from '../relay/supabase/functions/gmcp/core.ts';

function memoryBus(): Bus {
  const phones = new Map<string, { seen: number; state: Record<string, unknown> }>();
  const calls = new Map<string, { link: string; call: Call; taken: boolean; response?: unknown }>();
  const waiters = new Map<string, Set<() => void>>();
  return {
    async hello(l) { phones.set(l, { seen: Date.now(), state: phones.get(l)?.state ?? {} }); return true; },
    async touch(l) { phones.get(l)!.seen = Date.now(); },
    async phone(l) { const p = phones.get(l); return p ? { online: Date.now() - p.seen < 30000, state: p.state } : null; },
    async setState(l, s) { const p = phones.get(l); if (p) { p.state = s; p.seen = Date.now(); } },
    async push(link, call) { calls.set(call.id, { link, call, taken: false }); },
    async take(l) { const out: Call[] = []; for (const c of calls.values()) if (c.link === l && !c.taken) { c.taken = true; out.push(c.call); } return out; },
    async answer(l, id, r) { const c = calls.get(id); if (c && c.link === l) c.response = r; },
    async result(l, id) { return calls.get(id)?.response; },
    async drop(_l, id) { calls.delete(id); },
    async signal(t) { for (const w of [...(waiters.get(t) ?? [])]) w(); },
    wait(t, ms) {
      let fin: (v: boolean) => void = () => {};
      const done = new Promise<boolean>((r) => (fin = r));
      const set = waiters.get(t) ?? new Set(); waiters.set(t, set);
      const wake = () => { clearTimeout(timer); set.delete(wake); fin(true); };
      const cancel = () => { clearTimeout(timer); set.delete(wake); fin(false); };
      const timer = setTimeout(cancel, ms);
      set.add(wake);
      return { done, cancel };
    },
  };
}

const bus = memoryBus();
const opt = { streamMs: 4000, callMs: 1500, openMs: 3000 };
const secret = 'S'.repeat(43);
const link = await linkId(secret);
const base = 'https://relay.test';
const mcp = (body: unknown, headers: Record<string, string> = {}, l = link) =>
  handle(new Request(`${base}/c/${l}/mcp`, { method: 'POST', body: JSON.stringify(body), headers }), `/c/${l}/mcp`, bus, opt);
const phonePost = (what: string, body: unknown, s = secret) =>
  handle(new Request(`${base}/phone/${what}`, { method: 'POST', body: JSON.stringify(body), headers: { 'x-gmcp-secret': s } }), `/phone/${what}`, bus, opt);

// legacy handshake
let r = await (await mcp({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } })).json();
assert.equal(r.result.protocolVersion, '2025-06-18');
assert.ok(r.result.instructions.length > 100);
assert.equal((await mcp({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
r = await (await mcp({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, { 'mcp-protocol-version': '2025-06-18' })).json();
assert.ok(r.result.tools.length >= 30 && !('resultType' in r.result));

// modern requests
const meta = { _meta: { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {} } };
const mh = (m: string, n?: string) => ({ 'mcp-protocol-version': '2026-07-28', 'mcp-method': m, ...(n ? { 'mcp-name': n } : {}) });
r = await (await mcp({ jsonrpc: '2.0', id: 3, method: 'server/discover', params: meta }, mh('server/discover'))).json();
assert.deepEqual(r.result.supportedVersions.slice(0, 1), ['2026-07-28']);
assert.equal(r.result.resultType, 'complete');
assert.equal(r.result.cacheScope, 'public');
let res = await mcp({ jsonrpc: '2.0', id: 4, method: 'tools/list', params: meta }, mh('tools/call'));
assert.equal(res.status, 400); assert.equal((await res.json()).error.code, -32020);
res = await mcp({ jsonrpc: '2.0', id: 5, method: 'tools/list', params: { _meta: { 'io.modelcontextprotocol/protocolVersion': '2099-01-01' } } }, { 'mcp-protocol-version': '2099-01-01', 'mcp-method': 'tools/list' });
assert.equal(res.status, 400); assert.equal((await res.json()).error.code, -32022);
res = await mcp({ jsonrpc: '2.0', id: 6, method: 'nope', params: meta }, mh('nope'));
assert.equal(res.status, 404);
assert.equal((await handle(new Request(`${base}/c/${link}/mcp`), `/c/${link}/mcp`, bus, opt)).status, 405);
assert.equal((await mcp({ jsonrpc: '2.0', id: 7, method: 'ping' }, { origin: 'https://evil.example' })).status, 403);
assert.equal((await mcp({ jsonrpc: '2.0', id: 7, method: 'ping' }, { origin: 'https://claude.ai' })).status, 200);

// offline phone
r = await (await mcp({ jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'get_status' } })).json();
assert.ok(r.result.isError && r.result.content[0].text.includes('not connected'));

// auth on the phone side
assert.equal((await phonePost('result', { id: 'x' }, 'short')).status, 401);
assert.equal((await phonePost('result', { id: 'x' }, link)).status, 200); // a link id is only ever its own, empty phone

// online phone: answers commands from the stream
const stream = await handle(new Request(`${base}/phone/stream`, { headers: { 'x-gmcp-secret': secret } }), '/phone/stream', bus, opt);
const events: string[] = [];
const phone = (async () => {
  const dec = new TextDecoder(); let buf = '';
  for await (const chunk of stream.body!) {
    buf += dec.decode(chunk as Uint8Array, { stream: true });
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const block = buf.slice(0, i); buf = buf.slice(i + 2);
      const event = block.match(/^event: (.*)$/m)?.[1]; const data = block.match(/^data: (.*)$/m)?.[1];
      if (!event) continue;
      events.push(event);
      if (event !== 'command') continue;
      const c = JSON.parse(data!);
      if (c.tool === 'get_status') await phonePost('result', { id: c.id, result: { ok: true, content: [{ type: 'text', text: 'hi' }] } });
      if (c.tool === 'open_project') {
        await phonePost('result', { id: c.id, result: { ok: true, wait_for_project: c.args.path } });
        setTimeout(() => phonePost('state', { project: c.args.path, editor_ready: true }), 300);
      }
    }
  }
})();
await new Promise((r) => setTimeout(r, 50));
const call = (name: string, args = {}) => mcp({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name, arguments: args, ...meta } }, mh('tools/call', name)).then((x) => x.json());
r = await call('get_status');
assert.equal(r.result.content[0].text, 'hi');
const many = await Promise.all([1, 2, 3, 4, 5].map(() => call('get_status')));
assert.ok(many.every((m) => m.result.content[0].text === 'hi'));
r = await call('open_project', { path: '/p/x' });
assert.ok(r.result.content[0].text.includes('ready: /p/x'));
r = await call('save_scene'); // the fake phone ignores this one
assert.ok(r.result.isError && r.result.content[0].text.includes('did not answer'));
await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
await phone;
assert.ok(events.includes('hello') && events.includes('claude') && events.at(-1) === 'again', events.join());
console.log('relay ok', events.join(' '));
