// Keeps everything in memory, in place of the database.
import type { Bus, Call } from '../relay/supabase/functions/taar/core.ts';

export function memoryBus(): Bus {
  const phones = new Map<string, { seen: number; stream: string; state: Record<string, unknown> }>();
  const calls = new Map<string, { link: string; call: Call; taken: boolean; response?: unknown }>();
  const waiters = new Map<string, Set<() => void>>();
  return {
    async hello(l, stream) {
      phones.set(l, { seen: Date.now(), stream, state: phones.get(l)?.state ?? {} });
      for (const c of calls.values()) if (c.link === l && c.response === undefined) c.taken = false;
      return true;
    },
    async touch(l) { phones.get(l)!.seen = Date.now(); },
    async phone(l) { const p = phones.get(l); return p ? { online: Date.now() - p.seen < 30000, state: p.state } : null; },
    async setState(l, s) { const p = phones.get(l); if (p) { p.state = s; p.seen = Date.now(); } },
    async push(link, call) { calls.set(call.id, { link, call, taken: false }); },
    async take(l, stream) { if (phones.get(l)?.stream !== stream) return null; const out: Call[] = []; for (const c of calls.values()) if (c.link === l && !c.taken) { c.taken = true; out.push(c.call); } return out; },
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
