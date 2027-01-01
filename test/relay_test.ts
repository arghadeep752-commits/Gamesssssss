// Runs the relay logic with an in-memory bus: node --experimental-strip-types test/relay_test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TOOLS } from '../relay/functions/palax/tools.ts';
import { memoryBus } from './memory_bus.ts';
import { handle, linkId } from '../relay/functions/palax/core.ts';

const bus = memoryBus();
const opt = { streamMs: 3000, callMs: 1200 };
const secret = 'S'.repeat(43);
const link = await linkId(secret);
const base = 'https://relay.test';
const mcp = (body: unknown, headers: Record<string, string> = {}, l = link) =>
  handle(new Request(`${base}/c/${l}/mcp`, { method: 'POST', body: JSON.stringify(body), headers }), `/c/${l}/mcp`, bus, opt);
const phonePost = (what: string, body: unknown, s = secret) =>
  handle(new Request(`${base}/phone/${what}`, { method: 'POST', body: JSON.stringify(body), headers: { 'x-palax-secret': s } }), `/phone/${what}`, bus, opt);

// legacy handshake
let r = await (await mcp({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } })).json();
assert.equal(r.result.protocolVersion, '2025-06-18');
assert.ok(r.result.instructions.length > 100);
assert.equal((await mcp({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
r = await (await mcp({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, { 'mcp-protocol-version': '2025-06-18' })).json();
assert.ok(r.result.tools.length >= 18 && !('resultType' in r.result));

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
const stream = await handle(new Request(`${base}/phone/stream`, { headers: { 'x-palax-secret': secret } }), '/phone/stream', bus, opt);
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
    }
  }
})();
await new Promise((r) => setTimeout(r, 50));
const call = (name: string, args = {}) => mcp({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name, arguments: args, ...meta } }, mh('tools/call', name)).then((x) => x.json());
r = await call('get_status');
assert.equal(r.result.content[0].text, 'hi');
const many = await Promise.all([1, 2, 3, 4, 5].map(() => call('get_status')));
assert.ok(many.every((m) => m.result.content[0].text === 'hi'));
r = await call('tap', { x: 1, y: 2 }); // the fake phone ignores this one
assert.ok(r.result.isError && r.result.content[0].text.includes('did not answer'));
await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
await phone;
assert.ok(events.includes('hello') && events.includes('claude') && events.at(-1) === 'again', events.join());

// a phone that changes its network: the old stream is dead, but the relay does not know it yet
const third = 'U'.repeat(43), thirdLink = await linkId(third);
const listen = async () => {
  const s = await handle(new Request(`${base}/phone/stream`, { headers: { 'x-palax-secret': third } }), '/phone/stream', bus, opt);
  const got: string[] = []; let ended = false;
  (async () => { const dec = new TextDecoder(); for await (const c of s.body!) got.push(...[...dec.decode(c as Uint8Array).matchAll(/"id":"([^"]+)"/g)].map((m) => m[1])); ended = true; })();
  return { got, ended: () => ended };
};
const before = await listen();
await new Promise((r) => setTimeout(r, 30));
const pending = mcp({ jsonrpc: '2.0', id: 11, method: 'tools/call', params: { name: 'get_status' } }, {}, thirdLink).then((x) => x.json());
await new Promise((r) => setTimeout(r, 50));
assert.equal(before.got.length, 1);
const after = await listen();
await new Promise((r) => setTimeout(r, 50));
assert.deepEqual(after.got, before.got, 'a lost command goes out again on the new stream');
assert.ok(before.ended(), 'the old stream ends');
await phonePost('result', { id: after.got[0], result: { ok: true, content: [{ type: 'text', text: 'late' }] } }, third);
assert.equal((await pending).result.content[0].text, 'late');

// another phone never sees or answers the commands of this one
const other = 'T'.repeat(43);
assert.notEqual(await linkId(other), link);
r = await (await mcp({ jsonrpc: '2.0', id: 10, method: 'tools/call', params: { name: 'get_status' } }, {}, await linkId(other))).json();
assert.ok(r.result.isError);

// the relay answers the guide itself, without a phone
r = await (await mcp({ jsonrpc: '2.0', id: 12, method: 'tools/call', params: { name: 'get_guide', arguments: { topic: 'project_xml' } } }, {}, await linkId(other))).json();
assert.ok(!r.result.isError && r.result.content[0].text.includes('<scene'));
r = await (await mcp({ jsonrpc: '2.0', id: 13, method: 'tools/call', params: { name: 'get_guide', arguments: { topic: 'nope' } } })).json();
assert.ok(r.result.isError && r.result.content[0].text.includes('editing'));

// the app knows every tool but the guide, and no others
const kotlin = readFileSync(new URL('../android/app/src/main/java/com/arghadeep/autopalax/Tools.kt', import.meta.url), 'utf8');
const part = kotlin.slice(kotlin.indexOf('private fun call('), kotlin.indexOf('// ---'));
const inApp = [...new Set([...part.matchAll(/^ {8}"([a-z_]+)" -> /gm)].map((m) => m[1]))].sort();
assert.deepEqual(TOOLS.map((t) => t.name).filter((n) => n !== 'get_guide').sort(), inApp);
console.log('relay ok', events.join(' '));
