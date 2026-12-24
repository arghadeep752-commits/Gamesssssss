// Supabase Edge Function "gmcp". Deployed with verify_jwt = false because Claude cannot send a
// Supabase token. Every route checks its own secret instead: the phone secret or the link id.
import postgres from 'npm:postgres@3.4.7';
import { type Bus, type Call, handle, type Phone, type PhoneState } from './core.ts';

const URL_BASE = Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, {
  max: 2,
  idle_timeout: 20,
  connect_timeout: 10,
  prepare: false,
  onnotice: () => {},
});

// --- signals between relay instances, over Postgres LISTEN/NOTIFY
const waiters = new Map<string, Set<() => void>>();
let listening: Promise<unknown> | null = null;
function listen(): Promise<unknown> {
  listening ??= sql
    .listen('gmcp', (topic: string) => {
      for (const wake of [...(waiters.get(topic) ?? [])]) wake();
    })
    .catch((e: unknown) => {
      listening = null;
      throw e;
    });
  return listening!;
}

// A free Supabase database goes to sleep. A direct connection does not wake it, an API call does.
async function ready(): Promise<void> {
  for (let i = 0; ; i++) {
    try {
      await listen();
      return;
    } catch (e) {
      if (i >= 4) throw e;
      await fetch(`${URL_BASE}/rest/v1/`, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } })
        .then((r) => r.body?.cancel())
        .catch(() => {});
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
}

const bus: Bus = {
  async hello(link) {
    const [row] = await sql`select gmcp.hello(${link}) as ok`;
    return row.ok === true;
  },
  async touch(link) {
    await sql`update gmcp.phones set seen_at = now() where link = ${link}`;
  },
  async phone(link): Promise<Phone | null> {
    const [row] = await sql`
      select seen_at > now() - interval '30 seconds' as online, state from gmcp.phones where link = ${link}`;
    return row ? { online: row.online, state: (row.state ?? {}) as PhoneState } : null;
  },
  async setState(link, state) {
    await sql`update gmcp.phones set seen_at = now(), state = ${sql.json(state as never)} where link = ${link}`;
  },
  async push(link, call) {
    await sql`insert into gmcp.calls (id, link, request) values (${call.id}, ${link}, ${sql.json(call as never)})`;
  },
  async take(link): Promise<Call[]> {
    const rows = await sql`
      update gmcp.calls set taken_at = now()
      where link = ${link} and taken_at is null and created_at > now() - interval '70 seconds'
      returning request, created_at`;
    return rows.sort((a, b) => +a.created_at - +b.created_at).map((r) => r.request as Call);
  },
  async answer(link, id, result) {
    if (!/^[0-9a-f-]{36}$/.test(id)) return;
    await sql`
      update gmcp.calls set response = ${sql.json((result ?? {}) as never)}
      where id = ${id} and link = ${link} and response is null`;
  },
  async result(link, id) {
    const [row] = await sql`select response from gmcp.calls where id = ${id} and link = ${link}`;
    return row?.response ?? undefined;
  },
  async drop(link, id) {
    await sql`delete from gmcp.calls where id = ${id} and link = ${link}`;
  },
  async signal(topic) {
    await sql`select pg_notify('gmcp', ${topic})`;
  },
  wait(topic, ms) {
    let finish: (v: boolean) => void = () => {};
    const done = new Promise<boolean>((r) => (finish = r));
    const set = waiters.get(topic) ?? new Set();
    waiters.set(topic, set);
    const end = (v: boolean) => {
      clearTimeout(timer);
      set.delete(wake);
      if (set.size === 0 && waiters.get(topic) === set) waiters.delete(topic);
      finish(v);
    };
    const wake = () => end(true);
    const timer = setTimeout(() => end(false), ms);
    set.add(wake);
    return { done, cancel: () => end(false) };
  },
};

Deno.serve(async (req) => {
  const path = new URL(req.url).pathname.replace(/^(\/functions\/v1)?\/gmcp/, '');
  try {
    if (path !== '' && path !== '/') await ready();
    return await handle(req, path, bus);
  } catch (e) {
    // Log the route without the link id.
    console.error('relay error', req.method, path.replace(/\/c\/[^/]+/, '/c/…'), String(e));
    return new Response(JSON.stringify({ error: 'relay_error' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json', 'Retry-After': '3' },
    });
  }
});
