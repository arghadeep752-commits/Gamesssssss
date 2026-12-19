// Mobile-friendly C# code editor: syntax highlight, line numbers, symbol keys, auto-indent,
// autocomplete, find, undo/redo and inline compile errors.
import { h, icon, choose, toast } from './ui-kit.js';

const KW = new Set('abstract as base bool break byte case catch char checked class const continue decimal default delegate do double else enum event explicit extern false finally fixed float for foreach goto if implicit in int interface internal is lock long namespace new null object operator out override params private protected public readonly ref return sbyte sealed short sizeof stackalloc static string struct switch this throw true try typeof uint ulong unchecked unsafe ushort using virtual void volatile while var get set value yield async await nameof when'.split(' '));
const SNIPPETS = ['void Start()\n{\n    \n}', 'void Update()\n{\n    \n}', 'void FixedUpdate()\n{\n    \n}', 'void OnTriggerEnter(Collider other)\n{\n    \n}', 'void OnCollisionEnter(Collision collision)\n{\n    \n}', 'IEnumerator Routine()\n{\n    yield return new WaitForSeconds(1f);\n}'];
const MEMBERS = 'transform gameObject position localPosition rotation localRotation eulerAngles localEulerAngles localScale forward right up GetComponent AddComponent Translate Rotate LookAt SetActive CompareTag Instantiate Destroy StartCoroutine StopCoroutine Invoke InvokeRepeating velocity angularVelocity AddForce AddTorque MovePosition MoveRotation isKinematic useGravity mass deltaTime fixedDeltaTime time timeScale GetAxis GetAxisRaw GetKey GetKeyDown GetKeyUp GetButton GetButtonDown GetMouseButtonDown GetTouch touchCount mousePosition Log LogWarning LogError text color enabled isGrounded Move SimpleMove Play Stop PlayOneShot SetTrigger SetBool SetFloat SetInteger LoadScene GetActiveScene normalized magnitude Lerp Slerp Distance Clamp Abs Sin Cos Range zero one name tag parent childCount GetChild Find SetParent Raycast OverlapSphere ScreenPointToRay main'.split(' ');

export class CodeEditor {
  constructor(ed) { this.ed = ed; this.el = null; }
  async open(path, line) {
    if (this.el) await this.close();
    const text = (await this.ed.project.readText(path)) ?? '';
    this.path = path; this.saved = text; this.undo = [[text, 0]]; this.redo = [];
    const name = h('span', { class: 'name' }, path.split('/').pop());
    this.nameEl = name;
    this.ta = h('textarea', { spellcheck: false, autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off', wrap: 'off' });
    this.ta.value = text;
    this.pre = h('pre'); this.gutter = h('div', { class: 'code-gutter' }); this.err = h('div', { class: 'code-err hidden' });
    this.sug = h('div', { class: 'suggest hidden' });
    const area = h('div', { class: 'code-area' }, this.pre, this.ta, this.sug);
    this.find = h('div', { class: 'find-bar hidden' }, this.findInp = h('input', { class: 'inp', placeholder: 'Find', onkeydown: (e) => { if (e.key === 'Enter') this.findNext(); } }), h('button', { class: 'btn small', onclick: () => this.findNext() }, 'Next'), this.replInp = h('input', { class: 'inp', placeholder: 'Replace' }), h('button', { class: 'btn small', onclick: () => this.replaceAll() }, 'All'));
    const keys = ['⇥', '{', '}', '(', ')', ';', '=', '"', '<', '>', '[', ']', '.', ',', '+', '-', '*', '/', '!', '&', '|', ':', '?', '_', "'", '#', '←', '→'];
    const keyBar = h('div', { class: 'code-keys' }, ...keys.map(k => h('button', { onpointerdown: (e) => { e.preventDefault(); this.key(k); } }, k)));
    this.el = h('div', { id: 'code' },
      h('div', { class: 'code-bar' }, h('button', { class: 'icon-btn', html: icon('back'), onclick: () => this.close() }), name,
        h('button', { class: 'icon-btn', html: icon('undo'), onclick: () => this.doUndo() }), h('button', { class: 'icon-btn', html: icon('redo'), onclick: () => this.doRedo() }),
        h('button', { class: 'icon-btn', html: icon('search'), onclick: () => { this.find.classList.toggle('hidden'); this.findInp.focus(); } }),
        h('button', { class: 'btn small primary', onclick: () => this.save() }, 'Save')),
      this.find, h('div', { class: 'code-wrap' }, this.gutter, area), this.err, keyBar);
    document.body.appendChild(this.el);
    this.ta.addEventListener('input', () => { this.onInput(); });
    this.ta.addEventListener('scroll', () => { this.pre.scrollTop = this.ta.scrollTop; this.pre.scrollLeft = this.ta.scrollLeft; this.gutter.scrollTop = this.ta.scrollTop; this.hideSug(); });
    this.ta.addEventListener('keydown', (e) => this.onKey(e));
    this.ta.addEventListener('click', () => this.hideSug());
    this.highlight(); this.showErrors();
    if (line) this.gotoLine(line);
  }
  get dirty() { return this.ta && this.ta.value !== this.saved; }
  onInput() {
    clearTimeout(this.hl); this.hl = setTimeout(() => this.highlight(), 40);
    clearTimeout(this.us); this.us = setTimeout(() => { const v = this.ta.value; if (this.undo[this.undo.length - 1][0] !== v) { this.undo.push([v, this.ta.selectionStart]); if (this.undo.length > 200) this.undo.shift(); this.redo = []; } }, 350);
    this.nameEl.classList.toggle('dirty', this.dirty);
    this.suggest();
  }
  onKey(e) {
    if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); this.save(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); this.doUndo(); return; }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.shiftKey && e.key === 'Z'))) { e.preventDefault(); this.doRedo(); return; }
    if (!this.sug.classList.contains('hidden') && (e.key === 'Enter' || e.key === 'Tab')) { const on = this.sug.querySelector('.on') || this.sug.firstChild; if (on) { e.preventDefault(); on.click(); return; } }
    if (e.key === 'Escape') { this.hideSug(); return; }
    if (e.key === 'Tab') { e.preventDefault(); this.insert('    '); return; }
    if (e.key === 'Enter') { e.preventDefault(); this.newline(); return; }
    if (e.key === '}') { const { value, selectionStart: s } = this.ta; const ls = value.lastIndexOf('\n', s - 1) + 1; if (/^\s+$/.test(value.slice(ls, s)) && s - ls >= 4) { this.ta.setRangeText('', s - 4, s, 'end'); } }
  }
  insert(t, back = 0) { this.ta.focus(); const s = this.ta.selectionStart, e = this.ta.selectionEnd; this.ta.setRangeText(t, s, e, 'end'); if (back) this.ta.selectionStart = this.ta.selectionEnd = this.ta.selectionStart - back; this.onInput(); }
  newline() {
    const { value, selectionStart: s } = this.ta; const ls = value.lastIndexOf('\n', s - 1) + 1; const line = value.slice(ls, s);
    let ind = (/^\s*/.exec(line) || [''])[0]; const prev = line.trimEnd();
    if (prev.endsWith('{')) { const after = value.slice(s).match(/^\s*\}/); if (after) { this.insert('\n' + ind + '    \n' + ind, ind.length + 1); return; } ind += '    '; }
    this.insert('\n' + ind);
  }
  key(k) {
    if (k === '⇥') return this.insert('    ');
    if (k === '←') { this.ta.focus(); const p = Math.max(0, this.ta.selectionStart - 1); this.ta.setSelectionRange(p, p); return; }
    if (k === '→') { this.ta.focus(); const p = this.ta.selectionEnd + 1; this.ta.setSelectionRange(p, p); return; }
    if (k === '(') return this.insert('()', 1); if (k === '[') return this.insert('[]', 1); if (k === '"') return this.insert('""', 1);
    if (k === '{') { const { value, selectionStart: s } = this.ta; const ls = value.lastIndexOf('\n', s - 1) + 1; const ind = (/^\s*/.exec(value.slice(ls, s)) || [''])[0]; return this.insert('{\n' + ind + '    \n' + ind + '}', ind.length + 2); }
    this.insert(k);
  }
  doUndo() { if (this.undo.length < 2 && this.undo[0][0] === this.ta.value) return; const cur = this.ta.value; let top = this.undo[this.undo.length - 1]; if (top[0] === cur) { this.undo.pop(); top = this.undo[this.undo.length - 1] || [this.saved, 0]; if (!this.undo.length) this.undo.push(top); } this.redo.push([cur, this.ta.selectionStart]); this.ta.value = top[0]; this.ta.selectionStart = this.ta.selectionEnd = Math.min(top[1], top[0].length); this.highlight(); this.nameEl.classList.toggle('dirty', this.dirty); }
  doRedo() { const r = this.redo.pop(); if (!r) return; this.undo.push([this.ta.value, this.ta.selectionStart]); this.ta.value = r[0]; this.highlight(); this.nameEl.classList.toggle('dirty', this.dirty); }
  highlight() {
    const src = this.ta.value; const classes = this.ed.knownTypes ? this.ed.knownTypes() : new Set();
    const re = /(\/\/[^\n]*)|(\/\*[\s\S]*?\*\/)|(@?\$?"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?)|(\b\d+(?:\.\d+)?[fFdDmM]?\b)|(\b[A-Za-z_]\w*\b)(\s*\()?|(^[ \t]*#[^\n]*)|(\[[A-Z]\w*)/gm;
    let out = '', last = 0, m; const escH = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    while ((m = re.exec(src))) {
      out += escH(src.slice(last, m.index)); last = re.lastIndex;
      if (m[1] || m[2]) out += `<span class="tk-cm">${escH(m[0])}</span>`;
      else if (m[3]) out += `<span class="tk-st">${escH(m[0])}</span>`;
      else if (m[4]) out += `<span class="tk-nu">${m[0]}</span>`;
      else if (m[5]) { const w = m[5]; const cls = KW.has(w) ? 'tk-kw' : m[6] ? 'tk-fn' : (classes.has(w) || /^[A-Z]/.test(w)) ? 'tk-ty' : ''; out += cls ? `<span class="${cls}">${w}</span>${m[6] || ''}` : w + (m[6] || ''); }
      else if (m[7]) out += `<span class="tk-pp">${escH(m[0])}</span>`;
      else if (m[8]) out += `[<span class="tk-at">${m[0].slice(1)}</span>`;
      else out += escH(m[0]);
    }
    out += escH(src.slice(last));
    this.pre.innerHTML = out + '\n';
    const n = src.split('\n').length; const errLines = new Set((this.errors || []).map(e => e.line));
    let g = ''; for (let i = 1; i <= n; i++) g += errLines.has(i) ? `<span class="errl">${i}</span>\n` : i + '\n';
    this.gutter.innerHTML = g;
    this.pre.scrollTop = this.ta.scrollTop; this.gutter.scrollTop = this.ta.scrollTop;
  }
  showErrors() {
    const errs = (this.ed.compileErrors || []).filter(e => e.file === this.path);
    this.errors = errs;
    this.err.classList.toggle('hidden', !errs.length);
    this.err.innerHTML = ''; for (const e of errs) this.err.appendChild(h('div', { onclick: () => this.gotoLine(e.line, e.col) }, `(${e.line},${e.col}): error ${e.code}: ${e.message}`));
    this.highlight();
  }
  gotoLine(line, col = 1) {
    const lines = this.ta.value.split('\n'); let pos = 0; for (let i = 0; i < Math.min(line - 1, lines.length); i++) pos += lines[i].length + 1; pos += Math.max(0, col - 1);
    this.ta.focus(); this.ta.setSelectionRange(pos, pos); this.ta.scrollTop = Math.max(0, (line - 5) * 19);
  }
  findNext() { const q = this.findInp.value; if (!q) return; const v = this.ta.value; let i = v.indexOf(q, this.ta.selectionEnd); if (i < 0) i = v.indexOf(q); if (i < 0) { toast('Not found'); return; } this.ta.focus(); this.ta.setSelectionRange(i, i + q.length); const line = v.slice(0, i).split('\n').length; this.ta.scrollTop = Math.max(0, (line - 5) * 19); }
  replaceAll() { const q = this.findInp.value; if (!q) return; this.ta.value = this.ta.value.split(q).join(this.replInp.value); this.onInput(); }
  suggest() {
    const { value, selectionStart: s } = this.ta; const before = value.slice(0, s); const m = /([A-Za-z_]\w*)$/.exec(before);
    if (!m || m[1].length < 2) { this.hideSug(); return; }
    const pre = m[1]; const afterDot = before[before.length - pre.length - 1] === '.';
    const pool = new Set(afterDot ? MEMBERS : [...KW, ...(this.ed.apiNames ? this.ed.apiNames() : []), ...MEMBERS]);
    for (const w of value.match(/\b[A-Za-z_]\w{2,}\b/g) || []) pool.add(w);
    const list = [...pool].filter(w => w.startsWith(pre) && w !== pre).sort((a, b) => a.length - b.length).slice(0, 8);
    if (!afterDot && 'void'.startsWith(pre)) for (const sn of SNIPPETS) list.push(sn);
    if (!list.length) { this.hideSug(); return; }
    this.sug.innerHTML = '';
    list.forEach((w, i) => this.sug.appendChild(h('div', { class: i === 0 ? 'on' : '', onpointerdown: (e) => { e.preventDefault(); this.accept(pre, w); } }, w.split('\n')[0], w.includes('\n') ? h('i', {}, 'snippet') : null)));
    const lineIdx = before.split('\n').length - 1; const col = before.length - before.lastIndexOf('\n') - 1;
    const cw = this.charW || (this.charW = measureChar());
    const top = 8 + (lineIdx + 1) * 19 - this.ta.scrollTop, left = Math.max(0, 8 + col * cw - this.ta.scrollLeft - pre.length * cw);
    Object.assign(this.sug.style, { top: Math.min(top, this.ta.clientHeight - 60) + 'px', left: Math.min(left, this.ta.clientWidth - 190) + 'px' });
    this.sug.classList.remove('hidden');
  }
  accept(pre, w) {
    const s = this.ta.selectionStart; this.ta.setSelectionRange(s - pre.length, s);
    if (w.includes('\n')) { const { value } = this.ta; const ls = value.lastIndexOf('\n', s - 1) + 1; const ind = (/^\s*/.exec(value.slice(ls)) || [''])[0]; const t = w.split('\n').join('\n' + ind); const cursor = t.indexOf('\n' + ind + '    \n'); this.insert(t); if (cursor >= 0) { const p = this.ta.selectionStart - t.length + cursor + ind.length + 5; this.ta.setSelectionRange(p, p); } }
    else this.insert(w);
    this.hideSug();
  }
  hideSug() { this.sug.classList.add('hidden'); }
  async save() { await this.ed.project.writeText(this.path, this.ta.value); this.saved = this.ta.value; this.nameEl.classList.remove('dirty'); toast('Saved — compiling…'); await this.ed.onScriptSaved(this.path); this.showErrors(); if (!this.errors.length) toast('Compiled successfully', 'ok'); }
  async close() {
    if (!this.el) return;
    if (this.dirty) { const r = await choose('Unsaved changes', `Save changes to ${this.path.split('/').pop()}?`, [{ label: 'Discard', value: 'discard', danger: true }, { label: 'Cancel', value: null }, { label: 'Save', value: 'save', primary: true }]); if (!r) return; if (r === 'save') await this.save(); }
    this.el.remove(); this.el = null; this.ta = null;
  }
}
function measureChar() { const s = document.createElement('span'); s.style.cssText = 'font:13px ui-monospace,Roboto Mono,Droid Sans Mono,Menlo,Consolas,monospace;position:absolute;visibility:hidden;white-space:pre'; s.textContent = 'MMMMMMMMMM'; document.body.appendChild(s); const w = s.getBoundingClientRect().width / 10; s.remove(); return w || 7.8; }
