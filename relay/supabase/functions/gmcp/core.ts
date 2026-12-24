// The relay between Claude (MCP over HTTPS) and the Gmcp app on the phone.
//
// The phone makes a random secret. SHA-256 of it is the "link id" that goes into the connector
// URL, so somebody who has the connector URL cannot pretend to be the phone.
//
//   Claude  POST /c/<link id>/mcp      MCP Streamable HTTP, JSON answers, no sessions
//   Phone   GET  /phone/stream         Server-Sent Events with the commands (Bearer secret)
//   Phone   POST /phone/result         the answer to one command
//   Phone   POST /phone/state          what the app is doing right now
import { INSTRUCTIONS, TOOLS } from './tools.ts';

export interface Call {
  id: string;
  tool: string;
  args: unknown;
}
export interface PhoneState {
  project?: string | null;
  editor_ready?: boolean;
  foreground?: boolean;
  [key: string]: unknown;
}
export interface Phone {
  online: boolean;
  state: PhoneState;
}
export interface Bus {
  /** Registers the phone. False when the relay is full. */
  hello(link: string): Promise<boolean>;
  touch(link: string): Promise<void>;
  phone(link: string): Promise<Phone | null>;
  setState(link: string, state: PhoneState): Promise<void>;
  push(link: string, call: Call): Promise<void>;
  take(link: string): Promise<Call[]>;
  answer(link: string, id: string, result: unknown): Promise<void>;
  result(link: string, id: string): Promise<unknown | undefined>;
  drop(link: string, id: string): Promise<void>;
  /** Wakes waiters for this topic on every instance of the relay. */
  signal(topic: string): Promise<void>;
  /** Resolves with true on the next signal for the topic, with false after ms or cancel. */
  wait(topic: string, ms: number): { done: Promise<boolean>; cancel(): void };
}

export interface Options {
  streamMs: number;
  callMs: number;
  openMs: number;
}
export const DEFAULTS: Options = { streamMs: 130_000, callMs: 110_000, openMs: 100_000 };

const MODERN = ['2026-07-28'];
const LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26'];
const SERVER_INFO = { name: 'gmcp', title: 'Gmcp: Godot on your phone', version: '1.2.0' };
const META_VERSION = 'io.modelcontextprotocol/protocolVersion';
const MAX_MCP_BODY = 2_000_000;
const MAX_RESULT_BODY = 8_000_000;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const TOOL_NAMES = new Set(TOOLS.map((t) => t.name));

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
const empty = (status: number, headers: Record<string, string> = {}): Response => new Response(null, { status, headers });

export async function linkId(secret: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('gmcp-connector:' + secret));
  return btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

async function readJson(req: Request, limit: number): Promise<unknown> {
  if (Number(req.headers.get('content-length') ?? '0') > limit) throw new RangeError('too large');
  const text = await req.text();
  if (text.length > limit) throw new RangeError('too large');
  return JSON.parse(text);
}

export async function handle(req: Request, path: string, bus: Bus, opt: Options = DEFAULTS): Promise<Response> {
  if (path === '/' || path === '') return new Response('Gmcp relay is running.\n', { headers: { 'Content-Type': 'text/plain' } });
  const mcp = path.match(/^\/c\/([^/]+)\/mcp\/?$/);
  if (mcp) return TOKEN.test(mcp[1]) ? await handleMcp(req, mcp[1], bus, opt) : json({ error: 'not_found' }, 404);
  if (path.startsWith('/phone/')) return await handlePhone(req, path, bus, opt);
  return json({ error: 'not_found' }, 404);
}

// ---------------------------------------------------------------- phone side

async function handlePhone(req: Request, path: string, bus: Bus, opt: Options): Promise<Response> {
  const secret = (req.headers.get('x-gmcp-secret') ?? '').trim();
  if (!TOKEN.test(secret)) return json({ error: 'unauthorized' }, 401);
  const link = await linkId(secret);

  if (path === '/phone/stream' && req.method === 'GET') {
    if (!(await bus.hello(link))) return json({ error: 'relay_full' }, 503);
    // A phone with nothing to do sleeps longer when it hears less often from the relay.
    const beatMs = new URL(req.url).searchParams.get('idle') === '1' ? 50_000 : 12_000;
    return phoneStream(req, link, bus, opt, beatMs);
  }
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  let body: Record<string, unknown>;
  try {
    body = (await readJson(req, MAX_RESULT_BODY)) as Record<string, unknown>;
  } catch (e) {
    return json({ error: e instanceof RangeError ? 'too_large' : 'bad_json' }, e instanceof RangeError ? 413 : 400);
  }
  if (path === '/phone/result') {
    if (typeof body.id !== 'string') return json({ error: 'bad_request' }, 400);
    await bus.answer(link, body.id, body.result);
    await bus.signal(`r:${body.id}`);
    return json({ ok: true });
  }
  if (path === '/phone/state') {
    await bus.setState(link, body as PhoneState);
    await bus.signal(`s:${link}`);
    return json({ ok: true });
  }
  return json({ error: 'not_found' }, 404);
}

function phoneStream(req: Request, link: string, bus: Bus, opt: Options, beatMs: number): Response {
  const enc = new TextEncoder();
  let open = true;
  let wake: (() => void) | null = null;
  const stop = () => {
    open = false;
    wake?.();
  };
  req.signal?.addEventListener('abort', stop);

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) =>
        controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      const started = Date.now();
      let beat = Date.now();
      let touched = Date.now();
      try {
        send('hello', { link });
        while (open && Date.now() - started < opt.streamMs) {
          // Start waiting before looking, so a command that arrives in between is not missed.
          const cmd = bus.wait(`c:${link}`, 5000);
          const seen = bus.wait(`n:${link}`, 5000);
          wake = () => {
            cmd.cancel();
            seen.cancel();
          };
          for (const call of await bus.take(link)) send('command', call);
          await Promise.race([cmd.done, seen.done]);
          cmd.cancel();
          seen.cancel();
          if (!open) break;
          if (await seen.done) send('claude', { seen: true });
          if (Date.now() - beat > beatMs) {
            beat = Date.now();
            controller.enqueue(enc.encode(': keep-alive\n\n'));
          }
          if (Date.now() - touched > 12_000) {
            touched = Date.now();
            await bus.touch(link);
          }
        }
        if (open) send('again', {});
      } catch (e) {
        console.warn('phone stream ended', String(e));
      } finally {
        open = false;
        try {
          controller.close();
        } catch { /* already closed */ }
      }
    },
    cancel: stop,
  });
  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' },
  });
}

// ---------------------------------------------------------------- Claude side

type Id = string | number | null;
const rpcError = (id: Id, code: number, message: string, data?: unknown) => ({
  jsonrpc: '2.0',
  id,
  error: { code, message, ...(data === undefined ? {} : { data }) },
});

function originAllowed(origin: string | null): boolean {
  if (!origin) return true;
  try {
    const host = new URL(origin).hostname;
    return ['claude.ai', 'claude.com', 'anthropic.com'].some((d) => host === d || host.endsWith('.' + d));
  } catch {
    return false;
  }
}

function headerValue(v: string | null): string | null {
  const m = v?.match(/^=\?base64\?(.*)\?=$/);
  if (!m) return v;
  try {
    return new TextDecoder().decode(Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0)));
  } catch {
    return null;
  }
}

async function handleMcp(req: Request, link: string, bus: Bus, opt: Options): Promise<Response> {
  if (!originAllowed(req.headers.get('origin'))) return json(rpcError(null, -32000, 'Origin not allowed'), 403);
  if (req.method !== 'POST') return empty(405, { Allow: 'POST' });

  let msg: Record<string, unknown>;
  try {
    msg = (await readJson(req, MAX_MCP_BODY)) as Record<string, unknown>;
  } catch (e) {
    return e instanceof RangeError
      ? json(rpcError(null, -32600, 'Request too large'), 413)
      : json(rpcError(null, -32700, 'Parse error'), 400);
  }
  if (!msg || typeof msg !== 'object' || Array.isArray(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return json(rpcError(null, -32600, 'Invalid request'), 400);
  }
  if (msg.id === undefined) return empty(202);

  const id = msg.id as Id;
  const params = (msg.params ?? {}) as Record<string, unknown>;
  const meta = (params._meta ?? {}) as Record<string, unknown>;
  const headerVersion = req.headers.get('mcp-protocol-version');
  const bodyVersion = meta[META_VERSION];
  const modern = bodyVersion !== undefined || (headerVersion !== null && !LEGACY.includes(headerVersion) && msg.method !== 'initialize');

  if (modern) {
    if (headerVersion !== bodyVersion) {
      return json(rpcError(id, -32020, 'Header mismatch: MCP-Protocol-Version does not match the request body'), 400);
    }
    if (!MODERN.includes(String(bodyVersion))) {
      return json(
        rpcError(id, -32022, 'Unsupported protocol version', { supported: [...MODERN, ...LEGACY], requested: String(bodyVersion) }),
        400,
      );
    }
    if (req.headers.get('mcp-method') !== msg.method) {
      return json(rpcError(id, -32020, 'Header mismatch: Mcp-Method does not match the request body'), 400);
    }
    if (msg.method === 'tools/call' && headerValue(req.headers.get('mcp-name')) !== params.name) {
      return json(rpcError(id, -32020, 'Header mismatch: Mcp-Name does not match the request body'), 400);
    }
  }
  const ok = (result: Record<string, unknown>, cacheMs?: number): Response =>
    json({
      jsonrpc: '2.0',
      id,
      result: modern
        ? {
            resultType: 'complete',
            ...result,
            ...(cacheMs === undefined ? {} : { ttlMs: cacheMs, cacheScope: 'public' }),
            _meta: { 'io.modelcontextprotocol/serverInfo': SERVER_INFO },
          }
        : result,
    });

  switch (msg.method) {
    case 'initialize': {
      const wanted = String(params.protocolVersion ?? '');
      await bus.signal(`n:${link}`);
      return ok({
        protocolVersion: LEGACY.includes(wanted) ? wanted : LEGACY[0],
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
        instructions: INSTRUCTIONS,
      });
    }
    case 'server/discover':
      await bus.signal(`n:${link}`);
      return ok(
        { supportedVersions: [...MODERN, ...LEGACY], capabilities: { tools: {} }, instructions: INSTRUCTIONS },
        300_000,
      );
    case 'ping':
      return ok({});
    case 'tools/list':
      await bus.signal(`n:${link}`);
      return ok({ tools: TOOLS }, 300_000);
    case 'tools/call': {
      const name = String(params.name ?? '');
      if (!TOOL_NAMES.has(name)) return json(rpcError(id, -32602, `Unknown tool: ${name}`));
      return ok(await callTool(req, link, name, (params.arguments ?? {}) as Record<string, unknown>, bus, opt));
    }
    default:
      return json(rpcError(id, -32601, 'Method not found'), modern ? 404 : 200);
  }
}

const failed = (text: string) => ({ content: [{ type: 'text', text }], isError: true });
const OFFLINE =
  'The phone is not connected. Ask the user to open the Gmcp app on the phone and check the internet, then try again. ' +
  'From version 1.2 on, Gmcp also works while the app is closed or the phone is locked, but it has to be opened once after a restart of the phone.';

async function callTool(req: Request, link: string, tool: string, args: Record<string, unknown>, bus: Bus, opt: Options) {
  let phone = await bus.phone(link);
  if (!phone) return failed(OFFLINE);
  // The app reconnects every two minutes and restarts when a project opens. Give it a moment.
  for (let i = 0; i < 8 && !phone?.online; i++) {
    await bus.wait(`s:${link}`, 1000).done;
    phone = await bus.phone(link);
  }
  if (!phone?.online) return failed(OFFLINE);

  const id = crypto.randomUUID();
  let gone = false;
  req.signal?.addEventListener('abort', () => (gone = true));
  await bus.push(link, { id, tool, args });
  await bus.signal(`c:${link}`);

  let result: unknown;
  const until = Date.now() + opt.callMs;
  while (!gone && Date.now() < until) {
    const w = bus.wait(`r:${id}`, 2000);
    result = await bus.result(link, id);
    // Long jobs such as downloads are fine as long as the phone is still there.
    const lost = result === undefined && Date.now() > until - opt.callMs + 20_000 && !(await bus.phone(link))?.online;
    if (result !== undefined || lost) {
      w.cancel();
      break;
    }
    await w.done;
  }
  await bus.drop(link, id);
  if (result === undefined) {
    return failed('The phone did not answer in time. The editor may be busy, or the phone may have lost the internet for a moment. Call get_status to check.');
  }
  const r = result as { ok?: boolean; content?: unknown; wait_for_project?: string };
  if (r.ok !== false && typeof r.wait_for_project === 'string') return await waitForProject(link, r.wait_for_project, bus, opt);
  return { content: Array.isArray(r.content) ? r.content : [{ type: 'text', text: 'Done.' }], isError: r.ok === false };
}

async function waitForProject(link: string, path: string, bus: Bus, opt: Options) {
  const until = Date.now() + opt.openMs;
  while (Date.now() < until) {
    const w = bus.wait(`s:${link}`, 2000);
    const state = (await bus.phone(link))?.state;
    if (state?.editor_ready && state.project === path) {
      w.cancel();
      return { content: [{ type: 'text', text: `The project is open in the editor and ready: ${path}` }], isError: false };
    }
    await w.done;
  }
  return {
    content: [{ type: 'text', text: `${path} is still opening. This can take a while the first time. Call get_status in a few seconds.` }],
    isError: false,
  };
}
