// Inspector parts for the no-code behaviours: variable / tag / scene pickers and the Visual Events rule editor.
import { EVENTS, CONDITIONS, ACTIONS, OPS, NoCodeRules } from '../engine/nocode.js';
import { Vector3, Color } from '../engine/math.js';
import { prompt, toast } from './host.js';

const KEYS = ['E', 'F', 'Q', 'R', 'Space', 'Return', 'LeftShift', 'Tab', 'Escape', 'Alpha1', 'Alpha2', 'Alpha3', 'Mouse0', 'Mouse1', 'Fire1', 'Jump'];
const baseName = (p) => String(p || '').split('/').pop().replace(/\.unity$/, '');

// variables, tags, scenes as dropdowns; returns null for other types
export function nocodeValue(f, core, label, type, get, set, o = {}) {
  const S = core.project.settings;
  const dropdown = (values, labels, onPick) => {
    const cur = get(); let idx = values.indexOf(cur); const vals = [...values], labs = [...labels];
    if (idx < 0 && cur !== undefined && cur !== null && cur !== '') { vals.push(cur); labs.push(String(cur)); idx = vals.length - 1; }
    const id = f.reg(o.key || label, { set: async (i) => { i = +i; if (onPick && i >= vals.length) return onPick(); if (i < 0 || i >= vals.length) return; f.undo(label); set(vals[i]); } });
    return { k: 'enum', id, l: label, v: idx, o: onPick ? [...labs, '+ New...'] : labs };
  };
  switch (type) {
    case 'GameVar': {
      const names = [...new Set(['Score', 'Coins', 'Keys', 'Wave', 'HighScore', ...(S.variables || []).map(v => v.name)])];
      return dropdown(names, names, async () => { const n = await prompt('New Variable', '', 'Name (for example Gems, Kills, Level)'); if (!n) return; const name = n.replace(/[{}]/g, '').trim(); if (!name) return; S.variables ||= []; if (!S.variables.some(v => v.name === name)) { S.variables.push({ name, value: 0, save: false }); core.project.saveSettings(); Object.assign(core.engine.settings, core.project.settings); } f.undo(label); set(name); });
    }
    case 'Tag': {
      const tags = [...(o.any ? ['Any'] : []), ...(S.tags || ['Untagged', 'Player'])];
      return dropdown(tags, tags, async () => { const n = await prompt('New Tag', '', 'Tag name'); if (!n) return; S.tags ||= []; if (!S.tags.includes(n)) { S.tags.push(n); core.project.saveSettings(); Object.assign(core.engine.settings, core.project.settings); } f.undo(label); set(n); });
    }
    case 'Scene': { const sc = (S.scenes || []).map(baseName); return dropdown(['', ...sc], ['(none)', ...sc]); }
    case 'op': return dropdown(OPS, OPS);
    case 'key': return dropdown(KEYS, KEYS);
  }
  return null;
}

// "When ... / If ... / Do ..." rules, drawn with the Inspector's own fields
export function rulesEditor(f, core, comp) {
  let rules = comp.rules; if (!(rules instanceof NoCodeRules)) { rules = comp.rules = new NoCodeRules([]); }
  const list = rules.rules; const items = [];
  const edit = (label, fn) => { f.undo(label); fn(); };
  const evKeys = Object.keys(EVENTS), cKeys = Object.keys(CONDITIONS), aKeys = Object.keys(ACTIONS);
  const params = (defs, p, scopeKey) => f.scope(scopeKey, () => defs.map(([n, t, l]) => param(f, core, l, t, () => p[n], (v) => { p[n] = v; }, n)).filter(Boolean));
  items.push({ k: 'note', l: list.length ? 'Each rule: WHEN something happens, IF the conditions are true, DO the actions from top to bottom.' : 'No rules yet. Add one: for example "When something enters this (Player) → Add to variable Coins → Destroy this".' });
  list.forEach((r, i) => f.scope('rule' + i, () => {
    const title = `${r.enabled === false ? '(off) ' : ''}When ${EVENTS[r.on] ? EVENTS[r.on].l.toLowerCase() : r.on}${r.do && r.do.length ? ' → ' + r.do.map(a => (ACTIONS[a.a] || { l: a.a }).l.toLowerCase()).join(', ') : ''}`;
    const open = f.isOpen('rule' + i, i === list.length - 1);
    const body = [];
    if (open) {
      body.push({ k: 'enum', id: f.reg('on', { set: (k) => edit('Change Event', () => { r.on = evKeys[+k]; r.p = NoCodeRules.defaultParams(EVENTS[r.on].p); }) }), l: 'When', v: evKeys.indexOf(r.on), o: evKeys.map(k => EVENTS[k].l) });
      body.push(...params(EVENTS[r.on] ? EVENTS[r.on].p : [], r.p ||= {}, 'ev'));
      (r.if ||= []).forEach((c, j) => f.scope('if' + j, () => {
        body.push({ k: 'enum', id: f.reg('c', { set: (k) => edit('Change Condition', () => { c.c = cKeys[+k]; c.p = NoCodeRules.defaultParams(CONDITIONS[c.c].p); }) }), l: j ? 'And If' : 'If', v: cKeys.indexOf(c.c), o: cKeys.map(k => CONDITIONS[k].l) });
        body.push(...params(CONDITIONS[c.c] ? CONDITIONS[c.c].p : [], c.p ||= {}, 'cp'));
        body.push(f.buttons([{ l: 'Remove Condition', click: () => edit('Remove Condition', () => r.if.splice(j, 1)) }]));
      }));
      (r.do ||= []).forEach((a, j) => f.scope('do' + j, () => {
        body.push({ k: 'enum', id: f.reg('a', { set: (k) => edit('Change Action', () => { a.a = aKeys[+k]; a.p = NoCodeRules.defaultParams(ACTIONS[a.a].p); }) }), l: `Do ${j + 1}`, v: aKeys.indexOf(a.a), o: aKeys.map(k => `${ACTIONS[k].g} › ${ACTIONS[k].l}`) });
        body.push(...params(ACTIONS[a.a] ? ACTIONS[a.a].p : [], a.p ||= {}, 'ap'));
        const btn = []; if (j > 0) btn.push({ l: '↑', click: () => edit('Move Action', () => { const t = r.do[j - 1]; r.do[j - 1] = r.do[j]; r.do[j] = t; }) });
        if (j < r.do.length - 1) btn.push({ l: '↓', click: () => edit('Move Action', () => { const t = r.do[j + 1]; r.do[j + 1] = r.do[j]; r.do[j] = t; }) });
        btn.push({ l: 'Remove Action', click: () => edit('Remove Action', () => r.do.splice(j, 1)) }); body.push(f.buttons(btn));
      }));
      body.push(f.buttons([
        { l: '+ Action', primary: true, click: () => edit('Add Action', () => r.do.push({ a: 'addVar', p: NoCodeRules.defaultParams(ACTIONS.addVar.p) })) },
        { l: '+ Condition', click: () => edit('Add Condition', () => r.if.push({ c: 'variable', p: NoCodeRules.defaultParams(CONDITIONS.variable.p) })) },
        { l: r.enabled === false ? 'Turn On' : 'Turn Off', click: () => edit('Toggle Rule', () => { r.enabled = r.enabled === false; }) },
        { l: 'Duplicate', click: () => edit('Duplicate Rule', () => list.splice(i + 1, 0, NoCodeRules.$decode(rules.$encode(x => x), (x, t, s) => s(x)).rules[i])) },
        { l: 'Delete Rule', click: () => edit('Delete Rule', () => list.splice(i, 1)) },
      ]));
    }
    items.push({ k: 'group', id: f.reg('rule' + i, { toggle: () => f.open.set('rule' + i, !open) }), l: title, open, items: body });
  }));
  const quick = (label, rule) => ({ l: label, click: () => edit('Add Rule', () => { list.push(rule()); f.open.set('rule' + (list.length - 1), true); }) });
  const P = NoCodeRules.defaultParams;
  items.push(f.buttons([
    { l: '+ New Rule', primary: true, click: () => edit('Add Rule', () => { list.push({ on: 'enter', p: P(EVENTS.enter.p), if: [], do: [], enabled: true }); f.open.set('rule' + (list.length - 1), true); }) },
    quick('+ Pickup', () => ({ on: 'enter', p: P(EVENTS.enter.p), if: [], do: [{ a: 'addVar', p: { var: 'Coins', value: 1 } }, { a: 'destroy', p: P(ACTIONS.destroy.p) }], enabled: true })),
    quick('+ Tap To Open', () => ({ on: 'tap', p: {}, if: [], do: [{ a: 'move', p: { target: { t: 'self', tag: 'Player', obj: null }, by: new Vector3(0, 3, 0), seconds: 1 } }], enabled: true })),
    quick('+ Every 2s', () => ({ on: 'every', p: { seconds: 2 }, if: [], do: [{ a: 'rotate', p: { target: { t: 'self', tag: 'Player', obj: null }, by: new Vector3(0, 90, 0), seconds: 0.5 } }], enabled: true })),
  ]));
  void toast; void Color;
  return items;
}

function param(f, core, label, type, get, set, key) {
  if (type === 'target') {
    const v = get() || { t: 'self' }; const kinds = ['self', 'other', 'player', 'object', 'tag'];
    const out = [{ k: 'enum', id: f.reg(key, { set: (i) => { f.undo('Change Target'); set({ ...v, t: kinds[+i] }); } }), l: label, v: Math.max(0, kinds.indexOf(v.t)), o: ['This object', 'The other object (from the event)', 'The player', 'An object...', 'All objects with a tag...'] }];
    if (v.t === 'object') out.push(f.value(label + ' Object', 'GameObject', () => v.obj, (x) => { v.obj = x; set(v); }, { key: key + 'o' }));
    if (v.t === 'tag') out.push(nocodeValue(f, core, 'Tag', 'Tag', () => v.tag, (x) => { v.tag = x; set(v); }, { key: key + 't' }));
    return { k: 'group', id: f.reg(key + 'g', { toggle: () => {} }), l: label, open: true, items: out };
  }
  const nc = nocodeValue(f, core, label, type, get, set, { key, any: true }); if (nc) return nc;
  if (type === 'Vector3') return f.value(label, 'Vector3', () => (get() instanceof Vector3 ? get() : new Vector3(...(get() || [0, 0, 0]))), set, { key });
  if (type === 'Color') return f.value(label, 'Color', () => (get() instanceof Color ? get() : new Color(...(get() || [1, 1, 1, 1]))), set, { key });
  return f.value(label, type, get, set, { key });
}
