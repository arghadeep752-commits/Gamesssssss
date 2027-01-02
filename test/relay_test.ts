// node --experimental-strip-types test/relay_test.ts
import assert from 'node:assert/strict';
import { type Bus, type Call, handle, linkId } from '../relay/supabase/functions/jodi/core.ts';
const calls = new Map<string, Call[]>(), answers = new Map<string, unknown>(), phones = new Set<string>(), waits = new Map<string, Set<() => void>>();
const bus: Bus = {
  hello: async (l) => !!phones.add(l), touch: async () => {}, phone: async (l) => (phones.has(l) ? { online: true, state: {} } : null), setState: async () => {},
  push: async (l, c) => { calls.set(l, [...(calls.get(l) ?? []), c]); }, take: async (l) => { const c = calls.get(l) ?? []; calls.delete(l); return c; },
  answer: async (_l, id, r) => { answers.set(id, r); }, result: async (_l, id) => answers.get(id), drop: async (_l, id) => { answers.delete(id); },
  signal: async (t) => { for (const w of [...(waits.get(t) ?? [])]) w(); },
  wait(t, ms) { let end = (_: boolean) => {}; const done = new Promise<boolean>((r) => (end = r)); const s = waits.get(t) ?? new Set(); waits.set(t, s); const fin = (v: boolean) => { clearTimeout(timer); s.delete(wake); end(v); }; const wake = () => fin(true); const timer = setTimeout(() => fin(false), ms); s.add(wake); return { done, cancel: () => fin(false) }; },
};
const secret = 'S'.repeat(43), link = await linkId(secret), opt = { streamMs: 3000, callMs: 2500 };
const rpc = async (method: string, params = {}, l = link) => (await (await handle(new Request('https://h/', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }), `/c/${l}/mcp`, bus, opt)).json());
assert.equal((await handle(new Request('https://h/'), '/c/short/mcp', bus, opt)).status, 404);
assert.equal((await handle(new Request('https://h/'), '/phone/stream', bus, opt)).status, 401);
assert.equal((await rpc('tools/list')).result.tools.length, 3);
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
console.log('relay test passed');
process.exit(0);
