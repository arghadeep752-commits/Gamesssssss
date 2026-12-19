// Small DOM toolkit for the editor: element builder, icons, menus, dialogs, prompts, toasts.
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v; else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v; else if (k === 'text') el.textContent = v;
    else if (k in el && typeof v !== 'string') el[k] = v; else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) { if (c === null || c === undefined || c === false) continue; el.appendChild(c instanceof Node ? c : document.createTextNode(String(c))); }
  return el;
}
const P = {
  menu: '<path d="M3 5h14M3 10h14M3 15h14"/>',
  hand: '<path d="M7 10V4.5a1.2 1.2 0 0 1 2.4 0V9m0-5.5a1.2 1.2 0 0 1 2.4 0V9m0-4a1.2 1.2 0 0 1 2.4 0v5.5m0-3a1.2 1.2 0 0 1 2.4 0V12a6 6 0 0 1-6 6h-.6a5 5 0 0 1-4.1-2.2L3.4 12a1.2 1.2 0 0 1 1.9-1.4L7 12"/>',
  move: '<path d="M10 2v16M2 10h16M10 2 7.5 4.5M10 2l2.5 2.5M10 18l-2.5-2.5M10 18l2.5-2.5M2 10l2.5-2.5M2 10l2.5 2.5M18 10l-2.5-2.5M18 10l-2.5 2.5"/>',
  rotate: '<path d="M16 10a6 6 0 1 1-2-4.5M16 3.5V6h-2.5"/>',
  scale: '<path d="M3 17V9h8v8zM9 3h8v8M13 7l4-4M14 3h3v3"/>',
  rect: '<rect x="4" y="5" width="12" height="10" rx="1"/><circle cx="4" cy="5" r="1.3"/><circle cx="16" cy="15" r="1.3"/>',
  play: '<path d="M6 4l10 6-10 6z" fill="currentColor"/>', pause: '<path d="M6 4h3v12H6zM11 4h3v12h-3z" fill="currentColor"/>', step: '<path d="M4 4l8 6-8 6zM13 4h3v12h-3z" fill="currentColor"/>',
  stop: '<rect x="5" y="5" width="10" height="10" fill="currentColor"/>',
  save: '<path d="M4 3h10l3 3v11H3V3zM6 3v5h7V3M6 17v-5h8v5"/>', build: '<path d="M10 2 17 6v8l-7 4-7-4V6zM3 6l7 4 7-4M10 10v8"/>',
  cube: '<path d="M10 2 17 6v8l-7 4-7-4V6zM3 6l7 4 7-4M10 10v8"/>', folder: '<path d="M2 5h6l2 2h8v9H2z" fill="currentColor" fill-opacity=".85"/>',
  script: '<path d="M5 2h7l4 4v12H5z"/><path d="M12 2v4h4"/><text x="10.5" y="15" font-size="6" text-anchor="middle" fill="currentColor" stroke="none" font-family="sans-serif" font-weight="700">C#</text>',
  material: '<circle cx="10" cy="10" r="7" fill="currentColor" fill-opacity=".25"/><circle cx="10" cy="10" r="7"/><circle cx="7.5" cy="7.5" r="2" fill="currentColor" stroke="none" opacity=".7"/>',
  scene: '<path d="M10 2 17.5 6.3v7.4L10 18l-7.5-4.3V6.3z"/><path d="M6.5 7.6v4.2a3.5 3.5 0 0 0 7 0V7.6"/>',
  prefab: '<path d="M10 2 17 6v8l-7 4-7-4V6z" fill="#4a9de6" fill-opacity=".5"/><path d="M10 2 17 6v8l-7 4-7-4V6zM3 6l7 4 7-4M10 10v8"/>',
  texture: '<rect x="3" y="3" width="14" height="14" rx="1"/><path d="M3 14l4-4 3 3 3-4 4 5"/><circle cx="7" cy="7" r="1.5"/>',
  model: '<path d="M10 2 17 6v8l-7 4-7-4V6z" fill="currentColor" fill-opacity=".15"/><path d="M10 2 17 6v8l-7 4-7-4V6zM3 6l7 4 7-4M10 10v8M6.5 4l7 4M13.5 4l-7 4"/>',
  audio: '<path d="M4 8h3l4-4v12l-4-4H4z" fill="currentColor"/><path d="M13.5 7a4 4 0 0 1 0 6M15.5 5a7 7 0 0 1 0 10"/>',
  text: '<path d="M5 2h7l4 4v12H5z"/><path d="M8 9h6M8 12h6M8 15h4"/>', font: '<path d="M4 16 9 4h2l5 12M6.5 11h7"/>',
  camera: '<rect x="2" y="6" width="11" height="9" rx="1"/><path d="M13 9l5-3v9l-5-3z"/>', light: '<circle cx="10" cy="9" r="4"/><path d="M8 15h4M8.5 17.5h3M10 1v1.5M3.5 3.5l1 1M16.5 3.5l-1 1M1.5 9H3M17 9h1.5"/>',
  info: '<circle cx="10" cy="10" r="8" fill="#9a9a9a" stroke="none"/><path d="M10 9v5M10 6v.5" stroke="#222" stroke-width="2"/>',
  warn: '<path d="M10 2 19 18H1z" fill="#e5b400" stroke="none"/><path d="M10 8v5M10 15v.5" stroke="#222" stroke-width="2"/>',
  error: '<circle cx="10" cy="10" r="8" fill="#e5484d" stroke="none"/><path d="M7 7l6 6M13 7l-6 6" stroke="#fff" stroke-width="2"/>',
  plus: '<path d="M10 4v12M4 10h12"/>', search: '<circle cx="8.5" cy="8.5" r="5"/><path d="M12.5 12.5 17 17"/>', more: '<circle cx="10" cy="4.5" r="1.4" fill="currentColor"/><circle cx="10" cy="10" r="1.4" fill="currentColor"/><circle cx="10" cy="15.5" r="1.4" fill="currentColor"/>',
  close: '<path d="M5 5l10 10M15 5 5 15"/>', back: '<path d="M12 4 6 10l6 6"/>', chevron: '<path d="M7 5l5 5-5 5"/>', down: '<path d="M5 8l5 5 5-5"/>',
  import: '<path d="M10 3v10M6 9l4 4 4-4M3 15v2h14v-2"/>', picker: '<circle cx="10" cy="10" r="7"/><circle cx="10" cy="10" r="2.5" fill="currentColor"/>',
  eye: '<path d="M1.5 10S5 4 10 4s8.5 6 8.5 6-3.5 6-8.5 6S1.5 10 1.5 10z"/><circle cx="10" cy="10" r="2.5"/>', settings: '<circle cx="10" cy="10" r="2.8"/><path d="M10 1.5v3M10 15.5v3M1.5 10h3M15.5 10h3M4 4l2.1 2.1M13.9 13.9 16 16M4 16l2.1-2.1M13.9 6.1 16 4"/>',
  undo: '<path d="M7 5 3 9l4 4M3 9h9a5 5 0 0 1 0 10h-2"/>', redo: '<path d="M13 5l4 4-4 4M17 9H8a5 5 0 0 0 0 10h2"/>',
  maximize: '<path d="M3 8V3h5M12 3h5v5M17 12v5h-5M8 17H3v-5"/>', grid: '<path d="M3 7h14M3 13h14M7 3v14M13 3v14"/>',
  hub: '<path d="M10 2 17.5 6.3v7.4L10 18l-7.5-4.3V6.3z"/><path d="M6.5 7.6v4.2a3.5 3.5 0 0 0 7 0V7.6"/>', share: '<circle cx="15" cy="4.5" r="2.5"/><circle cx="5" cy="10" r="2.5"/><circle cx="15" cy="15.5" r="2.5"/><path d="M7.2 8.8l5.6-3M7.2 11.2l5.6 3"/>',
  android: '<path d="M5 8h10v7a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zM5 7a5 4 0 0 1 10 0zM7 2.5l1 2M13 2.5l-1 2M3 9v4M17 9v4M8 16v2M12 16v2"/>',
  anim: '<circle cx="5" cy="10" r="2.5"/><circle cx="15" cy="5" r="2.5"/><circle cx="15" cy="15" r="2.5"/><path d="M7.3 9l5.4-3M7.3 11l5.4 3"/>',
  particles: '<circle cx="5" cy="14" r="1.5" fill="currentColor"/><circle cx="10" cy="8" r="2" fill="currentColor"/><circle cx="15" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="3.5" r="1" fill="currentColor"/><circle cx="6" cy="5" r="1" fill="currentColor"/>',
  physics: '<circle cx="10" cy="7" r="4"/><path d="M3 17h14M10 11v3"/>', ui: '<rect x="2" y="4" width="16" height="12" rx="1.5"/><path d="M5 8h10M5 12h6"/>',
  check: '<path d="M4 10l4 4 8-9"/>', copy: '<rect x="6" y="6" width="11" height="11" rx="1"/><path d="M3 13V3h10"/>', trash: '<path d="M4 6h12M8 6V3h4v3M5 6l1 11h8l1-11"/>',
};
export function icon(name, cls = '') { return `<svg class="ic ${cls}" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${P[name] || P.cube}</svg>`; }
export function iconEl(name, cls) { const s = document.createElement('span'); s.className = 'icw'; s.innerHTML = icon(name, cls); return s; }

/* ------------------------------------------------------------ menus */
let openMenu = null;
export function closeMenus() { if (openMenu) { openMenu.remove(); openMenu = null; } }
// items: [{label, action, disabled, checked, sub:[...], sep:true, shortcut}]
export function showMenu(items, x, y, opts = {}) {
  closeMenus();
  const back = h('div', { class: 'menu-back', onpointerdown: (e) => { if (e.target === back) { e.preventDefault(); closeMenus(); } } });
  const stack = [];
  const render = (list, title) => {
    const m = h('div', { class: 'menu' });
    if (title) m.appendChild(h('div', { class: 'menu-title', onclick: () => { stack.pop(); render(stack.length ? stack[stack.length - 1].items : items, stack.length ? stack[stack.length - 1].title : opts.title); } }, h('span', { html: icon('back') }), title));
    else if (opts.title) m.appendChild(h('div', { class: 'menu-head' }, opts.title));
    for (const it of list) {
      if (!it) continue;
      if (it.sep) { m.appendChild(h('div', { class: 'menu-sep' })); continue; }
      const row = h('div', { class: 'menu-item' + (it.disabled ? ' disabled' : '') },
        h('span', { class: 'mi-check', html: it.checked ? icon('check') : '' }), it.icon ? h('span', { class: 'mi-icon', html: icon(it.icon) }) : null, h('span', { class: 'mi-label' }, it.label),
        it.shortcut ? h('span', { class: 'mi-short' }, it.shortcut) : null, it.sub ? h('span', { class: 'mi-sub', html: icon('chevron') }) : null);
      row.addEventListener('click', (e) => {
        e.stopPropagation(); if (it.disabled) return;
        if (it.sub) { stack.push({ items: typeof it.sub === 'function' ? it.sub() : it.sub, title: it.label }); render(stack[stack.length - 1].items, it.label); return; }
        closeMenus(); if (it.action) setTimeout(() => it.action(), 0);
      });
      m.appendChild(row);
    }
    back.innerHTML = ''; back.appendChild(m);
    requestAnimationFrame(() => {
      const W = window.innerWidth, H = window.innerHeight; const r = m.getBoundingClientRect();
      let left = Math.min(x, W - r.width - 4), top = y; if (top + r.height > H - 4) top = Math.max(4, H - r.height - 4);
      m.style.left = Math.max(4, left) + 'px'; m.style.top = top + 'px';
    });
  };
  render(items);
  document.body.appendChild(back); openMenu = back;
}
export function menuAt(el, items, opts) { const r = el.getBoundingClientRect(); showMenu(items, r.left, r.bottom + 2, opts); }

/* ------------------------------------------------------------ dialogs */
export function modal(title, body, buttons = [{ label: 'Close', primary: true }], opts = {}) {
  return new Promise((resolve) => {
    const close = (v) => { wrap.remove(); resolve(v); };
    const footer = h('div', { class: 'dlg-foot' }, ...buttons.map(b => h('button', { class: 'btn' + (b.primary ? ' primary' : '') + (b.danger ? ' danger' : ''), onclick: async () => { if (b.action) { const r = await b.action(); if (r === false) return; } close(b.value !== undefined ? b.value : b.label); } }, b.label)));
    const dlg = h('div', { class: 'dlg' + (opts.wide ? ' wide' : '') + (opts.full ? ' full' : '') }, h('div', { class: 'dlg-head' }, h('span', {}, title), h('button', { class: 'icon-btn', html: icon('close'), onclick: () => close(null) })), h('div', { class: 'dlg-body' }, body), buttons.length ? footer : null);
    const wrap = h('div', { class: 'dlg-back' }, dlg);
    document.body.appendChild(wrap);
    if (opts.onOpen) opts.onOpen(dlg, close);
    const inp = dlg.querySelector('input[autofocus],textarea[autofocus]'); if (inp) setTimeout(() => { inp.focus(); if (inp.select) inp.select(); }, 50);
  });
}
export async function prompt(title, value = '', label = '') {
  const input = h('input', { class: 'inp', value, autofocus: true, onkeydown: (e) => { if (e.key === 'Enter') ok.click(); } });
  let ok;
  const body = h('div', { class: 'col' }, label ? h('label', { class: 'lbl' }, label) : null, input);
  const p = modal(title, body, [{ label: 'Cancel', value: null }, { label: 'OK', primary: true, action: () => { result = input.value; } }]);
  let result = null;
  setTimeout(() => { ok = document.querySelector('.dlg-back:last-child .btn.primary'); }, 0);
  const r = await p; return r === null ? null : result;
}
export async function confirmDlg(title, text, okLabel = 'OK', danger = false) { const r = await modal(title, h('div', { class: 'dlg-text' }, text), [{ label: 'Cancel', value: false }, { label: okLabel, primary: !danger, danger, value: true }]); return r === true; }
export async function choose(title, text, options) { return modal(title, h('div', { class: 'dlg-text' }, text), options.map(o => ({ label: o.label, value: o.value, primary: o.primary, danger: o.danger }))); }
let toastTimer = null;
export function toast(msg, kind = '') { let t = document.querySelector('.toast'); if (!t) { t = h('div', { class: 'toast' }); document.body.appendChild(t); } t.className = 'toast show ' + kind; t.textContent = msg; clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600); }
export function longPress(el, cb, ms = 450) {
  let timer = null, sx = 0, sy = 0, fired = false;
  el.addEventListener('pointerdown', (e) => { if (e.button && e.button !== 0) return; fired = false; sx = e.clientX; sy = e.clientY; timer = setTimeout(() => { fired = true; cb(e); }, ms); });
  el.addEventListener('pointermove', (e) => { if (timer && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) { clearTimeout(timer); timer = null; } });
  const end = () => { clearTimeout(timer); timer = null; };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  el.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!fired) cb(e); });
  el.addEventListener('click', (e) => { if (fired) { e.stopPropagation(); e.preventDefault(); fired = false; } }, true);
}
export function debounce(f, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; }
export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
