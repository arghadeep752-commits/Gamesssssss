// Bridge between the editor core (running in the WebView) and the Flutter app around it.
// Messages go out through the GravityHost JavaScript channel; Flutter calls window.gravity.call(...)
// for commands and window.gravity.answer(...) to answer dialogs the core asked for.
const CH = typeof window !== 'undefined' ? window.GravityHost : null;
let askSeq = 1; const pending = new Map();
const g = (typeof window !== 'undefined') ? (window.gravity = window.gravity || {}) : {};
g.answer = (id, value) => { const f = pending.get(id); if (f) { pending.delete(id); f(value); } };

export const host = {
  native: !!CH,
  post(msg) {
    if (CH) { try { CH.postMessage(JSON.stringify(msg)); } catch (e) { console.error('post failed', e); } }
    if (typeof window !== 'undefined' && window.__hostLog) window.__hostLog.push(msg);
  },
  ask(kind, data) {
    return new Promise((resolve) => {
      const id = askSeq++; pending.set(id, resolve);
      if (CH) host.post({ t: 'ask', id, kind, ...data });
      else { // headless tests: answer automatically
        const auto = window.__testAsk ? window.__testAsk(kind, data) : undefined;
        setTimeout(() => g.answer(id, auto !== undefined ? auto : defaultAnswer(kind, data)), 0);
      }
    });
  },
};
function defaultAnswer(kind, d) {
  if (kind === 'prompt') return d.value ?? '';
  if (kind === 'confirm') return true;
  if (kind === 'choose') { const i = d.buttons.findIndex(b => b.primary); return i < 0 ? 0 : i; }
  if (kind === 'pick') return d.items.length ? 0 : -1;
  return null;
}
export const toast = (msg, kind = '') => host.post({ t: 'toast', msg: String(msg), kind });
export const prompt = (title, value = '', placeholder = '') => host.ask('prompt', { title, value: String(value ?? ''), placeholder }).then(v => (v === null || v === undefined) ? null : String(v));
export const confirmDlg = (title, text, ok = 'OK', danger = false) => host.ask('confirm', { title, text, ok, danger }).then(v => !!v);
export const choose = (title, text, buttons) => host.ask('choose', { title, text, buttons: buttons.map(b => ({ label: b.label, primary: !!b.primary, danger: !!b.danger })) })
  .then(i => (typeof i !== 'number' || i < 0 || i >= buttons.length) ? null : buttons[i].value);
export const pickList = (title, items) => host.ask('pick', { title, items: items.map(i => ({ label: String(i.label), sub: i.sub || '', icon: i.icon || '' })) })
  .then(i => (typeof i !== 'number' || i < 0 || i >= items.length) ? undefined : items[i]);
export function debounce(f, ms) { let t = null; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; }
