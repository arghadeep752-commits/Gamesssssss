// node --experimental-strip-types test/relay_test.ts
import assert from 'node:assert/strict';
import { fileName, kind, type Kept } from '../relay/supabase/functions/jodi/pictures.ts';
import { type Bus, type Call, handle, linkId } from '../relay/supabase/functions/jodi/core.ts';
const calls = new Map<string, Call[]>(), answers = new Map<string, unknown>(), phones = new Set<string>(), waits = new Map<string, Set<() => void>>();
const kept: Kept[] = [];
const bus: Bus = {
  hello: async (l) => !!phones.add(l), touch: async () => {}, phone: async (l) => (phones.has(l) ? { online: true, state: {} } : null), setState: async () => {},
  push: async (l, c) => { calls.set(l, [...(calls.get(l) ?? []), c]); }, take: async (l) => { const c = calls.get(l) ?? []; calls.delete(l); return c; },
  answer: async (_l, id, r) => { answers.set(id, r); }, result: async (_l, id) => answers.get(id), drop: async (_l, id) => { answers.delete(id); },
  keep: async (_l, p, f) => { kept.push({ ...p, url: 'https://x/1.png', at: '2027-01-02T06:00:00.000Z' }); return p.bytes === f.length ? { url: 'https://x/1.png' } : { error: 'size' }; }, pictures: async () => kept,
  signal: async (t) => { for (const w of [...(waits.get(t) ?? [])]) w(); },
  wait(t, ms) { let end = (_: boolean) => {}; const done = new Promise<boolean>((r) => (end = r)); const s = waits.get(t) ?? new Set(); waits.set(t, s); const fin = (v: boolean) => { clearTimeout(timer); s.delete(wake); end(v); }; const wake = () => fin(true); const timer = setTimeout(() => fin(false), ms); s.add(wake); return { done, cancel: () => fin(false) }; },
};
const secret = 'S'.repeat(43), link = await linkId(secret), opt = { streamMs: 3000, callMs: 2500 };
const rpc = async (method: string, params = {}, l = link) => (await (await handle(new Request('https://h/', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }), `/c/${l}/mcp`, bus, opt)).json());
assert.equal((await handle(new Request('https://h/'), '/c/short/mcp', bus, opt)).status, 404);
assert.equal((await handle(new Request('https://h/'), '/phone/stream', bus, opt)).status, 401);
assert.equal((await rpc('tools/list')).result.tools.length, 4);
assert.equal((await rpc('initialize', { protocolVersion: '2025-06-18' })).result.serverInfo.name, 'jodi');
assert.match((await rpc('resources/read', { uri: 'ui://jodi/picture' })).result.contents[0].text, /ontoolresult/);
assert.match((await rpc('tools/call', { name: 'get_status' })).result.content[0].text, /not connected/);
const head = { 'x-jodi-secret': secret };
const stream = await handle(new Request('https://h/', { headers: head }), '/phone/stream', bus, opt);
const reader = stream.body!.pipeThrough(new TextDecoderStream()).getReader();
const asked = rpc('tools/call', { name: 'create_image_in_chatgpt', arguments: { prompt: 'a red boat' } });
let seen = '';
while (!seen.includes('event: command')) { const r = await reader.read(); assert.ok(!r.done); seen += r.value; }
const call = JSON.parse(seen.slice(seen.indexOf('data: ', seen.indexOf('event: command')) + 6).split('\n')[0]);
assert.equal(call.args.prompt, 'a red boat');
await handle(new Request('https://h/', { method: 'POST', headers: head, body: JSON.stringify({ id: call.id, result: { ok: true, content: [{ type: 'text', text: 'in the box' }] } }) }), '/phone/result', bus, opt);
assert.equal((await asked).result.content[0].text, 'in the box');
await reader.cancel();
const send = (body: Uint8Array, headers: Record<string, string> = head) => handle(new Request('https://h/?width=10&height=20', { method: 'POST', headers: { ...headers, 'x-jodi-prompt': encodeURIComponent('লাল নৌকা') }, body: body as BodyInit }), '/phone/picture', bus, opt);
const file = new Uint8Array([0x89, 80, 78, 71, 13, 10, 26, 10, 0]);
assert.match((await rpc('tools/call', { name: 'list_images_from_chatgpt' })).result.content[0].text, /No pictures yet/);
assert.equal((await send(file, {})).status, 401);
assert.equal((await send(new TextEncoder().encode('<html>'))).status, 400);
assert.equal((await (await send(file)).json()).url, 'https://x/1.png');
assert.match((await rpc('tools/call', { name: 'list_images_from_chatgpt', arguments: { count: 5 } })).result.content[0].text, /https:\/\/x\/1\.png\n {3}10 x 20, image\/png[\s\S]*লাল নৌকা/);
assert.match(await fileName(link, 'image/png'), /^[0-9a-f]{20}\/[0-9a-f]{32}\.png$/);
assert.equal(kind(new Uint8Array([0xff, 0xd8, 0xff])), 'image/jpeg');
console.log('relay test passed');
process.exit(0);
