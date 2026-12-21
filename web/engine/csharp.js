// Gravity Game Maker C# compiler: compiles Unity-style C# scripts (a large subset of C# 9) to JavaScript
// that runs on the Gravity Game Maker engine. Pure JS, no dependencies.
//   compileProject(files, {globals}) -> {ok, js, classes, errors, warnings, lineMap}
//   files: [{path, source}]

/* ----------------------------------------------------------------------------- lexer */
const KEYWORDS = new Set(('abstract as base bool break byte case catch char checked class const continue decimal default ' +
  'delegate do double else enum event explicit extern false finally fixed float for foreach goto if implicit in int interface ' +
  'internal is lock long namespace new null object operator out override params private protected public readonly ref return ' +
  'sbyte sealed short sizeof stackalloc static string struct switch this throw true try typeof uint ulong unchecked unsafe ushort ' +
  'using virtual void volatile while').split(' '));
const PREDEF = new Set('bool byte char decimal double float int long object sbyte short string uint ulong ushort void'.split(' '));
const NUMERIC = new Set(['int', 'long', 'short', 'byte', 'sbyte', 'uint', 'ulong', 'ushort', 'float', 'double', 'decimal', 'char']);
const INTEGRAL = new Set(['int', 'long', 'short', 'byte', 'sbyte', 'uint', 'ulong', 'ushort', 'char']);
const STRUCTS = new Set(['Vector2', 'Vector3', 'Vector4', 'Vector2Int', 'Vector3Int', 'Quaternion', 'Color', 'Color32', 'Rect', 'Bounds', 'Ray', 'RaycastHit', 'Matrix4x4']);
const OPS = ['??=', '<<=', '=>', '==', '!=', '<=', '>=', '&&', '||', '++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<', '??', '?.', '::',
  '{', '}', '(', ')', '[', ']', ';', ',', '.', ':', '?', '+', '-', '*', '/', '%', '&', '|', '^', '!', '~', '=', '<', '>', '@'];
const JS_RESERVED = new Set(('await break case catch class const continue debugger default delete do else enum export extends false finally for function ' +
  'if import in instanceof let new null return super switch this throw true try typeof var void while with yield arguments eval undefined NaN Infinity ' +
  'implements package private protected public static interface').split(' '));

export class CompileError extends Error {
  constructor(code, msg, line, col) { super(msg); this.code = code; this.line = line; this.col = col; }
}

function lex(src) {
  const toks = []; let i = 0, line = 1, col = 1; const n = src.length;
  const adv = (k) => { for (let j = 0; j < k; j++) { if (src[i] === '\n') { line++; col = 1; } else col++; i++; } };
  let ws = true;
  while (i < n) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\r' || c === '\n' || c === '\uFEFF') { adv(1); ws = true; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') adv(1); ws = true; continue; }
    if (c === '/' && src[i + 1] === '*') { adv(2); while (i < n && !(src[i] === '*' && src[i + 1] === '/')) adv(1); adv(2); ws = true; continue; }
    if (c === '#' && (col === 1 || /^\s*$/.test(src.slice(src.lastIndexOf('\n', i - 1) + 1, i)))) { while (i < n && src[i] !== '\n') adv(1); ws = true; continue; }
    const L = line, C = col; const tok = (k, v, extra) => { toks.push(Object.assign({ k, v, line: L, col: C, ws }, extra)); ws = false; };
    // strings (regular, verbatim, interpolated)
    if (c === '"' || ((c === '@' || c === '$') && (src[i + 1] === '"' || ((src[i + 1] === '@' || src[i + 1] === '$') && src[i + 2] === '"')))) {
      let verbatim = false, interp = false;
      while (src[i] !== '"') { if (src[i] === '@') verbatim = true; if (src[i] === '$') interp = true; adv(1); }
      adv(1);
      const parts = []; let buf = '';
      for (;;) {
        if (i >= n) throw new CompileError('CS1010', 'Newline in constant', L, C);
        const ch = src[i];
        if (ch === '"') { if (verbatim && src[i + 1] === '"') { buf += '"'; adv(2); continue; } adv(1); break; }
        if (!verbatim && ch === '\n') throw new CompileError('CS1010', 'Newline in constant', L, C);
        if (!verbatim && ch === '\\') { buf += unescape(src[i + 1], src, i); adv(src[i + 1] === 'u' ? 6 : 2); continue; }
        if (interp && ch === '{') {
          if (src[i + 1] === '{') { buf += '{'; adv(2); continue; }
          parts.push(buf); buf = ''; adv(1);
          let depth = 0, code = '', inStr = false; const eL = line, eC = col;
          while (i < n) {
            const d = src[i];
            if (inStr) { code += d; if (d === '\\') { code += src[i + 1]; adv(2); continue; } if (d === '"') inStr = false; adv(1); continue; }
            if (d === '"') { inStr = true; code += d; adv(1); continue; }
            if (d === '(' || d === '[' || d === '{') depth++;
            if (d === ')' || d === ']') depth--;
            if (d === '}') { if (depth === 0) break; depth--; }
            code += d; adv(1);
          }
          adv(1);
          let fmt = null, align = null;
          const m = splitFormat(code);
          parts.push({ code: m.expr, fmt: m.fmt, align: m.align, line: eL, col: eC });
          continue;
        }
        if (interp && ch === '}' && src[i + 1] === '}') { buf += '}'; adv(2); continue; }
        buf += ch; adv(1);
      }
      parts.push(buf);
      if (interp) tok('istr', parts); else tok('str', parts.join(''));
      continue;
    }
    if (c === "'") {
      adv(1); let v;
      if (src[i] === '\\') { v = unescape(src[i + 1], src, i); adv(src[i + 1] === 'u' ? 6 : 2); } else { v = src[i]; adv(1); }
      if (src[i] !== "'") throw new CompileError('CS1012', 'Too many characters in character literal', L, C);
      adv(1); tok('char', v); continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      let s = '', isFloat = false, isHex = false;
      if (c === '0' && (src[i + 1] === 'x' || src[i + 1] === 'X')) { isHex = true; s = '0x'; adv(2); while (/[0-9a-fA-F_]/.test(src[i] || '')) { if (src[i] !== '_') s += src[i]; adv(1); } }
      else {
        while (/[0-9_]/.test(src[i] || '')) { if (src[i] !== '_') s += src[i]; adv(1); }
        if (src[i] === '.' && /[0-9]/.test(src[i + 1] || '')) { isFloat = true; s += '.'; adv(1); while (/[0-9_]/.test(src[i] || '')) { if (src[i] !== '_') s += src[i]; adv(1); } }
        if ((src[i] === 'e' || src[i] === 'E') && /[0-9+-]/.test(src[i + 1] || '')) { isFloat = true; s += 'e'; adv(1); if (src[i] === '+' || src[i] === '-') { s += src[i]; adv(1); } while (/[0-9]/.test(src[i] || '')) { s += src[i]; adv(1); } }
      }
      let type = isFloat ? 'double' : 'int';
      const suf = (src[i] || '').toLowerCase();
      if (!isHex && (suf === 'f')) { type = 'float'; adv(1); }
      else if (!isHex && (suf === 'd')) { type = 'double'; adv(1); }
      else if (!isHex && (suf === 'm')) { type = 'decimal'; adv(1); }
      else if (suf === 'l' || suf === 'u') { type = 'long'; adv(1); if (/[lLuU]/.test(src[i] || '')) adv(1); }
      if (s.startsWith('.')) s = '0' + s;
      tok('num', s, { type }); continue;
    }
    if (/[A-Za-z_@\u00C0-\uFFFF]/.test(c)) {
      let s = ''; if (c === '@') { adv(1); }
      while (i < n && /[A-Za-z0-9_\u00C0-\uFFFF]/.test(src[i])) { s += src[i]; adv(1); }
      if (c !== '@' && KEYWORDS.has(s)) tok('kw', s); else tok('id', s);
      continue;
    }
    let op = null;
    for (const o of OPS) if (src.startsWith(o, i)) { op = o; break; }
    if (!op) throw new CompileError('CS1056', `Unexpected character '${c}'`, L, C);
    adv(op.length); tok('op', op);
  }
  toks.push({ k: 'eof', v: '<end of file>', line, col, ws: true });
  return toks;
}
function unescape(ch, src, i) {
  switch (ch) {
    case 'n': return '\n'; case 't': return '\t'; case 'r': return '\r'; case '0': return '\0'; case '\\': return '\\';
    case '"': return '"'; case "'": return "'"; case 'a': return '\x07'; case 'b': return '\b'; case 'f': return '\f'; case 'v': return '\v';
    case 'u': return String.fromCharCode(parseInt(src.substr(i + 2, 4), 16));
    default: return ch;
  }
}
function splitFormat(code) {
  // "expr,align:fmt" at depth 0, ignoring ?: ternaries in parens
  let depth = 0, fmtAt = -1, alignAt = -1, q = 0, inStr = false;
  for (let k = 0; k < code.length; k++) {
    const d = code[k];
    if (inStr) { if (d === '\\') k++; else if (d === '"') inStr = false; continue; }
    if (d === '"') { inStr = true; continue; }
    if (d === '(' || d === '[') depth++; else if (d === ')' || d === ']') depth--;
    else if (depth === 0 && d === '?') q++;
    else if (depth === 0 && d === ':' && code[k + 1] !== ':') { if (q > 0) q--; else { fmtAt = k; break; } }
    else if (depth === 0 && d === ',' && alignAt < 0) alignAt = k;
  }
  let expr = code, fmt = null, align = null;
  if (fmtAt >= 0) { fmt = code.slice(fmtAt + 1); expr = code.slice(0, fmtAt); }
  if (alignAt >= 0 && (fmtAt < 0 || alignAt < fmtAt)) { align = parseInt(expr.slice(alignAt + 1)); expr = expr.slice(0, alignAt); }
  return { expr, fmt, align };
}

/* ----------------------------------------------------------------------------- parser */
class Parser {
  constructor(toks) { this.t = toks; this.p = 0; }
  get cur() { return this.t[this.p]; }
  la(k = 1) { return this.t[Math.min(this.p + k, this.t.length - 1)]; }
  is(v, k = 0) { const t = this.la(k); return (t.k === 'op' || t.k === 'kw') && t.v === v; }
  isId(k = 0) { return this.la(k).k === 'id'; }
  next() { const t = this.cur; if (this.p < this.t.length - 1) this.p++; return t; }
  accept(v) { if (this.is(v)) { return this.next(); } return null; }
  err(code, msg, t = this.cur) { throw new CompileError(code, msg, t.line, t.col); }
  expect(v) {
    if (this.is(v)) return this.next();
    const codes = { ';': 'CS1002', ')': 'CS1026', '}': 'CS1513', '{': 'CS1514', ']': 'CS1003', '(': 'CS1003' };
    // like the C# compiler, report a missing ; or ) right after the previous token
    const prev = this.t[this.p - 1];
    if ((v === ';' || v === ')') && prev) { const len = String(prev.k === 'str' ? JSON.stringify(prev.v) : prev.v).length; throw new CompileError(codes[v], `${v} expected`, prev.line, prev.col + len); }
    this.err(codes[v] || 'CS1003', `${v} expected`, this.cur);
  }
  ident() {
    const t = this.cur;
    if (t.k === 'id') { this.next(); return t.v; }
    this.err('CS1001', 'Identifier expected');
  }
  try(fn) { const save = this.p; try { return fn(); } catch (e) { if (!(e instanceof CompileError)) throw e; this.p = save; return null; } }

  /* --- compilation unit --- */
  parseFile() {
    const types = [];
    this.parseNamespaceBody(types, true);
    return types;
  }
  parseNamespaceBody(types, top) {
    while (this.cur.k !== 'eof' && !(this.is('}') && !top)) {
      if (this.is('using')) { this.next(); while (!this.is(';') && this.cur.k !== 'eof') this.next(); this.expect(';'); continue; }
      if (this.is('namespace')) {
        this.next(); while (!this.is('{') && !this.is(';')) this.next();
        if (this.accept(';')) continue;
        this.expect('{'); this.parseNamespaceBody(types, false); this.expect('}'); continue;
      }
      if (this.is(';')) { this.next(); continue; }
      const d = this.parseTypeDecl();
      if (d) types.push(d);
    }
  }
  parseAttributes() {
    const attrs = [];
    while (this.is('[')) {
      this.next();
      if (this.isId() && this.is(':', 1)) { this.next(); this.next(); }
      do {
        const t = this.cur; let name = this.ident();
        while (this.accept('.')) name = this.ident();
        const args = [];
        if (this.accept('(')) {
          if (!this.is(')')) do {
            if (this.isId() && (this.is('=', 1) || this.is(':', 1))) { this.next(); this.next(); }
            args.push(this.parseExpr());
          } while (this.accept(','));
          this.expect(')');
        }
        attrs.push({ name: name.replace(/Attribute$/, ''), args, line: t.line });
      } while (this.accept(','));
      this.expect(']');
    }
    return attrs;
  }
  parseMods() {
    const mods = new Set();
    const MODS = ['public', 'private', 'protected', 'internal', 'static', 'readonly', 'const', 'virtual', 'override', 'abstract', 'sealed', 'new', 'extern', 'unsafe', 'volatile', 'partial', 'async', 'event'];
    for (;;) {
      const t = this.cur;
      if ((t.k === 'kw' || t.k === 'id') && MODS.includes(t.v)) {
        if ((t.v === 'partial' || t.v === 'async') && !(this.la(1).k === 'kw' || this.la(1).k === 'id')) break;
        if (t.v === 'new' && this.is('(', 1)) break;
        mods.add(t.v); this.next();
      } else break;
    }
    return mods;
  }
  parseTypeDecl(outerAttrs) {
    const attrs = outerAttrs || this.parseAttributes();
    const mods = this.parseMods();
    const t = this.cur;
    if (this.is('class') || this.is('struct') || this.is('interface')) {
      const kind = this.next().v; const name = this.ident();
      const generics = this.parseTypeParams();
      const bases = [];
      if (this.accept(':')) do bases.push(this.parseType()); while (this.accept(','));
      while (this.cur.v === 'where') { while (!this.is('{')) this.next(); }
      this.expect('{');
      const members = [];
      while (!this.is('}')) { if (this.cur.k === 'eof') this.expect('}'); const m = this.parseMember(name, kind); if (m) members.push(m); }
      this.expect('}'); this.accept(';');
      return { k: 'class', kind, name, generics, bases, members, mods, attrs, line: t.line, col: t.col };
    }
    if (this.is('enum')) {
      this.next(); const name = this.ident();
      if (this.accept(':')) this.parseType();
      this.expect('{');
      const members = [];
      while (!this.is('}')) {
        this.parseAttributes();
        const mt = this.cur; const mname = this.ident(); let value = null;
        if (this.accept('=')) value = this.parseExpr();
        members.push({ name: mname, value, line: mt.line });
        if (!this.accept(',')) break;
      }
      this.expect('}'); this.accept(';');
      return { k: 'enum', name, members, mods, attrs, line: t.line, col: t.col };
    }
    if (this.is('delegate')) {
      this.next(); this.parseType(); const name = this.ident(); this.parseTypeParams(); this.parseParams(); this.expect(';');
      return { k: 'delegate', name, line: t.line };
    }
    this.err('CS1022', 'Type or namespace definition, or end-of-file expected');
  }
  parseTypeParams() {
    const gs = [];
    if (this.is('<')) { this.next(); do { this.parseAttributes(); if (this.cur.v === 'in' || this.cur.v === 'out') this.next(); gs.push(this.ident()); } while (this.accept(',')); this.expect('>'); }
    return gs;
  }
  parseMember(className, kind) {
    const attrs = this.parseAttributes();
    const t0 = this.cur;
    if (this.is(';')) { this.next(); return null; }
    const save = this.p;
    const mods = this.parseMods();
    if (this.is('class') || this.is('struct') || this.is('interface') || this.is('enum') || this.is('delegate')) { this.p = save; return this.parseTypeDecl(attrs); }
    const isEvent = mods.has('event');
    if (this.is('~')) { this.next(); this.ident(); this.parseParams(); this.parseBodyOrSemi(); return null; }
    // constructor
    if (this.isId() && this.cur.v === className && this.is('(', 1)) {
      const line = this.cur.line; this.next();
      const params = this.parseParams();
      let init = null;
      if (this.accept(':')) { const which = this.next().v; this.expect('('); const args = this.parseArgs(')'); init = { which, args }; }
      const body = this.parseBodyOrSemi();
      return { k: 'ctor', mods, attrs, params, init, body, line };
    }
    // operators
    if (this.is('implicit') || this.is('explicit')) {
      this.next(); this.expect('operator'); const type = this.parseType(); const params = this.parseParams(); const body = this.parseBodyOrSemi();
      return { k: 'conversion', type, params, body, mods, line: t0.line };
    }
    const type = this.parseType();
    if (this.is('operator')) {
      this.next(); let op = this.next().v;
      if (op === '>' && this.is('>') && !this.cur.ws) { this.next(); op = '>>'; }
      const params = this.parseParams(); const body = this.parseBodyOrSemi();
      return { k: 'operator', op, type, params, body, mods, line: t0.line };
    }
    if (this.is('this')) { // indexer
      this.next(); this.expect('['); const params = []; do { const pt = this.parseType(); params.push({ type: pt, name: this.ident() }); } while (this.accept(',')); this.expect(']');
      const acc = this.parseAccessors();
      return { k: 'indexer', type, params, acc, mods, line: t0.line };
    }
    const nameTok = this.cur; let name = this.ident();
    while (this.is('.') && this.isId(1)) { this.next(); name = this.ident(); } // explicit interface impl
    if (this.is('(') || (this.is('<') && !isEvent)) {
      const generics = this.parseTypeParams();
      const params = this.parseParams();
      while (this.cur.v === 'where') { while (!this.is('{') && !this.is('=>') && !this.is(';')) this.next(); }
      let body = null, exprBody = null;
      if (this.accept('=>')) { exprBody = this.parseExpr(); this.expect(';'); }
      else body = this.parseBodyOrSemi();
      return { k: 'method', mods, attrs, ret: type, name, generics, params, body, exprBody, line: nameTok.line, col: nameTok.col };
    }
    if (this.is('{') && !isEvent) {
      const acc = this.parseAccessors(); let init = null;
      if (this.accept('=')) { init = this.parseVarInit(); this.expect(';'); }
      return { k: 'prop', mods, attrs, type, name, acc, init, line: nameTok.line };
    }
    if (this.is('=>')) {
      this.next(); const e = this.parseExpr(); this.expect(';');
      return { k: 'prop', mods, attrs, type, name, acc: { get: { expr: e } }, line: nameTok.line };
    }
    if (isEvent && this.is('{')) { this.parseAccessors(); return { k: 'field', mods, attrs, type, decls: [{ name, init: null, line: nameTok.line }], isEvent: true, line: nameTok.line }; }
    // field(s)
    const decls = [];
    let dname = name, dline = nameTok.line;
    for (;;) {
      let init = null;
      if (this.is('[')) { this.next(); this.expect(']'); } // fixed buffers etc. not supported; ignore
      if (this.accept('=')) init = this.parseVarInit();
      decls.push({ name: dname, init, line: dline });
      if (!this.accept(',')) break;
      dline = this.cur.line; dname = this.ident();
    }
    this.expect(';');
    return { k: 'field', mods, attrs, type, decls, isEvent, line: t0.line };
  }
  parseAccessors() {
    this.expect('{'); const acc = {};
    while (!this.is('}')) {
      this.parseAttributes();
      const m = this.parseMods();
      const which = this.ident();
      if (which !== 'get' && which !== 'set' && which !== 'init' && which !== 'add' && which !== 'remove') this.err('CS1014', 'A get or set accessor expected');
      const key = which === 'init' ? 'set' : which;
      if (this.accept(';')) acc[key] = { auto: true };
      else if (this.accept('=>')) { acc[key] = { expr: this.parseExpr() }; this.expect(';'); }
      else acc[key] = { body: this.parseBlock() };
      if (m.has('private') || m.has('protected')) acc[key].private = true;
    }
    this.expect('}');
    return acc;
  }
  parseBodyOrSemi() { if (this.accept(';')) return null; return this.parseBlock(); }
  parseParams() {
    this.expect('('); const ps = [];
    if (!this.is(')')) do {
      this.parseAttributes();
      let mode = null, isThis = false;
      while (['out', 'ref', 'in', 'params', 'this'].includes(this.cur.v) && (this.cur.k === 'kw')) { const v = this.next().v; if (v !== 'this') mode = v; else isThis = true; }
      const type = this.parseType(); const name = this.ident(); let def = null;
      if (this.accept('=')) def = this.parseExpr();
      ps.push({ mode, type, name, def, isThis });
    } while (this.accept(','));
    this.expect(')');
    return ps;
  }

  /* --- types --- */
  parseType() {
    const t = this.cur; let ty;
    if (this.is('(')) { // tuple type
      this.next(); const items = []; do { items.push(this.parseType()); if (this.isId()) this.next(); } while (this.accept(',')); this.expect(')');
      ty = { n: 'ValueTuple', a: items, r: 0 };
    } else {
      let name;
      if (t.k === 'kw' && PREDEF.has(t.v)) { this.next(); name = t.v; }
      else if (t.k === 'id') {
        name = this.next().v;
        if (this.is('::')) { this.next(); name = this.ident(); }
        const parts = [name]; let args = [];
        for (;;) {
          if (this.is('<')) args = this.parseTypeArgs();
          if (this.is('.') && this.isId(1)) { this.next(); parts.push(this.ident()); args = []; continue; }
          break;
        }
        ty = { n: stripNs(parts), a: args, r: 0, full: parts.join('.') };
      } else this.err('CS1031', 'Type expected');
      if (!ty) ty = { n: name, a: [], r: 0 };
    }
    if (this.is('?') && !this.is('?', 1) && this.la(1).k !== 'eof' && (this.la(1).k === 'id' || this.is('[', 1) || this.is(')', 1) || this.is('>', 1) || this.is(',', 1))) { this.next(); ty.q = true; }
    while (this.is('[') && (this.is(']', 1) || this.is(',', 1))) { this.next(); let rank = 1; while (this.accept(',')) rank++; this.expect(']'); ty.r++; ty.rank = rank; }
    return ty;
  }
  parseTypeArgs() {
    this.expect('<'); const args = [];
    if (this.is('>')) { this.next(); return args; }
    do args.push(this.parseType()); while (this.accept(','));
    this.expect('>');
    return args;
  }
  tryTypeArgsInExpr() {
    // generic disambiguation per C# spec 6.2.5
    return this.try(() => {
      const args = this.parseTypeArgs();
      const nx = this.cur;
      const ok = (nx.k === 'op' && ['(', ')', ']', '}', ':', ';', ',', '.', '?', '==', '!=', '|', '^', '&&', '||', '&', '['].includes(nx.v)) || nx.k === 'eof';
      if (!ok) throw new CompileError('X', 'not generic', 0, 0);
      return args;
    });
  }

  /* --- statements --- */
  parseBlock() {
    const t = this.expect('{'); const body = [];
    while (!this.is('}')) { if (this.cur.k === 'eof') this.expect('}'); body.push(this.parseStatement()); }
    this.expect('}');
    return { k: 'block', body, line: t.line };
  }
  parseEmbedded() { return this.parseStatement(); }
  parseStatement() {
    const t = this.cur; const line = t.line;
    if (this.is('{')) return this.parseBlock();
    if (this.is(';')) { this.next(); return { k: 'empty', line }; }
    if (t.k === 'kw') {
      switch (t.v) {
        case 'if': { this.next(); this.expect('('); const c = this.parseExpr(); this.expect(')'); const th = this.parseEmbedded(); let el = null; if (this.accept('else')) el = this.parseEmbedded(); return { k: 'if', c, t: th, f: el, line }; }
        case 'while': { this.next(); this.expect('('); const c = this.parseExpr(); this.expect(')'); return { k: 'while', c, body: this.parseEmbedded(), line }; }
        case 'do': { this.next(); const body = this.parseEmbedded(); this.expect('while'); this.expect('('); const c = this.parseExpr(); this.expect(')'); this.expect(';'); return { k: 'do', c, body, line }; }
        case 'for': {
          this.next(); this.expect('('); let init = null, cond = null; const iter = [];
          if (!this.is(';')) { init = this.tryLocalDecl(); if (!init) { const es = []; do es.push(this.parseExpr()); while (this.accept(',')); init = { k: 'exprs', es }; } }
          this.expect(';'); if (!this.is(';')) cond = this.parseExpr(); this.expect(';');
          if (!this.is(')')) do iter.push(this.parseExpr()); while (this.accept(','));
          this.expect(')');
          return { k: 'for', init, cond, iter, body: this.parseEmbedded(), line };
        }
        case 'foreach': {
          this.next(); this.expect('('); const type = this.parseType(); const name = this.ident(); this.expect('in');
          const e = this.parseExpr(); this.expect(')');
          return { k: 'foreach', type, name, e, body: this.parseEmbedded(), line };
        }
        case 'return': { this.next(); let e = null; if (!this.is(';')) e = this.parseExpr(); this.expect(';'); return { k: 'return', e, line }; }
        case 'break': this.next(); this.expect(';'); return { k: 'break', line };
        case 'continue': this.next(); this.expect(';'); return { k: 'continue', line };
        case 'throw': { this.next(); let e = null; if (!this.is(';')) e = this.parseExpr(); this.expect(';'); return { k: 'throw', e, line }; }
        case 'try': {
          this.next(); const block = this.parseBlock(); const catches = []; let fin = null;
          while (this.is('catch')) {
            this.next(); let type = null, name = null;
            if (this.accept('(')) { type = this.parseType(); if (this.isId()) name = this.ident(); this.expect(')'); }
            if (this.cur.v === 'when') { this.next(); this.expect('('); this.parseExpr(); this.expect(')'); }
            catches.push({ type, name, block: this.parseBlock() });
          }
          if (this.accept('finally')) fin = this.parseBlock();
          return { k: 'try', block, catches, fin, line };
        }
        case 'switch': {
          this.next(); this.expect('('); const e = this.parseExpr(); this.expect(')'); this.expect('{');
          const sections = [];
          while (!this.is('}')) {
            const labels = [];
            while (this.is('case') || this.is('default')) {
              if (this.accept('default')) { labels.push(null); this.expect(':'); continue; }
              this.next();
              const lt = this.cur;
              // type pattern "case Foo f:" not supported, constants/enum members/strings are
              const ex = this.parseExpr();
              if (this.cur.v === 'when') this.err('CS8120', 'Pattern guards (when) in switch are not supported by Gravity Game Maker');
              if (this.isId()) this.err('CS8120', 'Type patterns in switch cases are not supported by Gravity Game Maker', lt);
              labels.push(ex); this.expect(':');
            }
            if (!labels.length) this.err('CS1513', '} expected');
            const body = [];
            while (!this.is('case') && !this.is('default') && !this.is('}')) body.push(this.parseStatement());
            sections.push({ labels, body });
          }
          this.expect('}');
          return { k: 'switch', e, sections, line };
        }
        case 'using': {
          this.next();
          if (this.accept('(')) { const d = this.tryLocalDecl() || { k: 'expr', e: this.parseExpr() }; this.expect(')'); return { k: 'block', body: [d, this.parseEmbedded()], line }; }
          const d = this.tryLocalDecl(); this.expect(';'); return d;
        }
        case 'lock': { this.next(); this.expect('('); this.parseExpr(); this.expect(')'); return this.parseEmbedded(); }
        case 'checked': case 'unchecked': if (this.is('{', 1)) { this.next(); return this.parseBlock(); } break;
        case 'goto': this.err('CS0159', 'goto is not supported by Gravity Game Maker');
        case 'const': { this.next(); const d = this.tryLocalDecl(); if (!d) this.err('CS1001', 'Identifier expected'); this.expect(';'); d.isConst = true; return d; }
      }
    }
    if (t.k === 'id' && t.v === 'yield' && (this.is('return', 1) || this.is('break', 1))) {
      this.next();
      if (this.accept('break')) { this.expect(';'); return { k: 'yieldBreak', line }; }
      this.next(); const e = this.parseExpr(); this.expect(';'); return { k: 'yield', e, line };
    }
    // local function?
    const lf = this.try(() => {
      const mods = this.parseMods();
      const ret = this.parseType(); const name = this.ident();
      if (!this.is('(') && !this.is('<')) throw new CompileError('X', '', 0, 0);
      const generics = this.parseTypeParams();
      const params = this.parseParams();
      if (!this.is('{') && !this.is('=>')) throw new CompileError('X', '', 0, 0);
      let body = null, exprBody = null;
      if (this.accept('=>')) { exprBody = this.parseExpr(); this.expect(';'); } else body = this.parseBlock();
      return { k: 'localfunc', ret, name, params, body, exprBody, line };
    });
    if (lf) return lf;
    const d = this.tryLocalDecl();
    if (d) { this.expect(';'); return d; }
    const e = this.parseExpr();
    if (!['assign', 'call', 'unary', 'new', 'await'].includes(e.k) && !(e.k === 'unary')) {
      this.err('CS0201', 'Only assignment, call, increment, decrement, await, and new object expressions can be used as a statement', t);
    }
    this.expect(';');
    return { k: 'expr', e, line };
  }
  tryLocalDecl() {
    const t = this.cur;
    if (!(t.k === 'id' || (t.k === 'kw' && PREDEF.has(t.v)) || this.is('('))) return null;
    return this.try(() => {
      const type = this.parseType();
      if (!this.isId()) throw new CompileError('X', '', 0, 0);
      const decls = []; let sure = t.k === 'kw' && PREDEF.has(t.v);
      do {
        const nt = this.cur; const name = this.ident(); let init = null;
        if (this.accept('=')) { init = this.parseVarInit(); sure = true; }
        else if (!(this.is(';') || this.is(',') || this.is('in') || this.is(')')) && !sure) throw new CompileError('X', '', 0, 0);
        decls.push({ name, init, line: nt.line });
      } while (this.accept(','));
      // a clear declaration ("int x", "var y = 1") is kept so a missing ';' is reported as CS1002 like Unity does
      if (!(this.is(';') || this.is('in') || this.is(')')) && !sure) throw new CompileError('X', '', 0, 0);
      return { k: 'local', type, decls, line: t.line };
    });
  }
  parseVarInit() {
    if (this.is('{')) { // array initializer
      const t = this.next(); const items = [];
      while (!this.is('}')) { items.push(this.parseVarInit()); if (!this.accept(',')) break; }
      this.expect('}');
      return { k: 'arrayinit', items, line: t.line };
    }
    return this.parseExpr();
  }

  /* --- expressions --- */
  parseExpr() { return this.parseAssign(); }
  isLambdaAhead() {
    if (this.cur.k === 'id' && this.cur.v === 'async' && (this.isId(1) || this.is('(', 1))) { this.next(); }
    if (this.isId() && this.is('=>', 1)) return true;
    if (!this.is('(')) return false;
    let depth = 0, k = 0;
    for (;;) {
      const t = this.la(k);
      if (t.k === 'eof') return false;
      if (t.k === 'op' && t.v === '(') depth++;
      if (t.k === 'op' && t.v === ')') { depth--; if (depth === 0) return this.is('=>', k + 1); }
      k++;
    }
  }
  parseLambda() {
    const t = this.cur; const params = [];
    if (this.isId()) params.push({ name: this.ident() });
    else {
      this.expect('(');
      if (!this.is(')')) do {
        let mode = null; if (this.is('ref') || this.is('out')) mode = this.next().v;
        if (this.isId() && (this.is(',', 1) || this.is(')', 1))) params.push({ name: this.ident(), mode });
        else { const type = this.parseType(); params.push({ type, name: this.ident(), mode }); }
      } while (this.accept(','));
      this.expect(')');
    }
    this.expect('=>');
    const body = this.is('{') ? this.parseBlock() : this.parseExpr();
    return { k: 'lambda', params, body, line: t.line };
  }
  parseAssign() {
    if (this.isLambdaAhead()) return this.parseLambda();
    const l = this.parseCond();
    const t = this.cur;
    if (t.k === 'op' && ['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '??='].includes(t.v)) {
      this.next(); const r = (t.v === '=' && this.is('{')) ? this.parseVarInit() : this.parseAssign();
      return { k: 'assign', op: t.v, l, r, line: t.line, col: t.col };
    }
    if (this.is('>') && !this.la(1).ws && this.is('>=', 1)) { this.next(); this.next(); const r = this.parseAssign(); return { k: 'assign', op: '>>=', l, r, line: t.line }; }
    return l;
  }
  parseCond() {
    const c = this.parseCoalesce();
    if (this.is('?')) {
      const t = this.next(); const a = this.parseAssign(); this.expect(':'); const b = this.parseAssign();
      return { k: 'cond', c, a, b, line: t.line };
    }
    return c;
  }
  parseCoalesce() {
    const l = this.parseBin(0);
    if (this.is('??')) { const t = this.next(); const r = this.is('throw') ? this.parseThrowExpr() : this.parseCoalesce(); return { k: 'bin', op: '??', l, r, line: t.line }; }
    return l;
  }
  parseThrowExpr() { const t = this.next(); return { k: 'throwexpr', e: this.parseExpr(), line: t.line }; }
  parseBin(level) {
    const LEVELS = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>=', 'is', 'as'], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
    if (level >= LEVELS.length) return this.parseUnary();
    let l = this.parseBin(level + 1);
    for (;;) {
      const t = this.cur; let op = null;
      if (t.k === 'op' || t.k === 'kw') op = t.v;
      if (level === 7 && op === '>' && this.is('>', 1) && !this.la(1).ws && !this.is('>=', 2)) op = '>>';
      if (!op || !LEVELS[level].includes(op)) break;
      if (op === '>' && level === 6 && this.is('>', 1) && !this.la(1).ws) break; // shift, handled lower
      if (op === '>' && level === 6 && this.is('>=', 1) && !this.la(1).ws) break; // >>=
      this.next(); if (op === '>>') this.next();
      if (op === 'is') {
        if (this.is('null')) { this.next(); l = { k: 'bin', op: '==', l, r: { k: 'lit', v: null, type: 'null' }, line: t.line }; continue; }
        if (this.is('not') || this.cur.v === 'not') { this.next(); if (this.accept('null')) { l = { k: 'bin', op: '!=', l, r: { k: 'lit', v: null, type: 'null' }, line: t.line }; continue; } const ty = this.parseType(); l = { k: 'unary', op: '!', e: { k: 'is', e: l, type: ty }, prefix: true }; continue; }
        const ty = this.parseType(); let name = null;
        if (this.isId() && !['and', 'or'].includes(this.cur.v)) name = this.ident();
        l = { k: 'is', e: l, type: ty, name, line: t.line }; continue;
      }
      if (op === 'as') { const ty = this.parseType(); l = { k: 'as', e: l, type: ty, line: t.line }; continue; }
      const r = this.parseBin(level + 1);
      l = { k: 'bin', op, l, r, line: t.line, col: t.col };
    }
    return l;
  }
  parseUnary() {
    const t = this.cur;
    if (t.k === 'op' && ['+', '-', '!', '~', '++', '--'].includes(t.v)) { this.next(); const e = this.parseUnary(); return { k: 'unary', op: t.v, e, prefix: true, line: t.line }; }
    if (t.k === 'id' && t.v === 'await') { this.next(); return this.parseUnary(); }
    if (this.is('(')) {
      const cast = this.try(() => {
        this.next(); const type = this.parseType(); this.expect(')');
        const nx = this.cur;
        const predef = PREDEF.has(type.n) && type.r === 0;
        const ok = predef ? !(nx.k === 'op' && ['.', ')', ';', ',', ']', '}', '=', '==', '!=', '?', ':'].includes(nx.v)) && !(nx.k === 'op' && ['*', '/', '%', '<', '>', '<=', '>=', '&&', '||', '+', '-'].includes(nx.v) && false)
          : (nx.k === 'id' || nx.k === 'num' || nx.k === 'str' || nx.k === 'istr' || nx.k === 'char' || (nx.k === 'kw' && ['this', 'new', 'typeof', 'default', 'base', 'true', 'false', 'null', 'checked', 'unchecked'].includes(nx.v) ) || (nx.k === 'kw' && PREDEF.has(nx.v)) || (nx.k === 'op' && ['(', '!', '~'].includes(nx.v)));
        if (!ok) throw new CompileError('X', '', 0, 0);
        const e = this.parseUnary();
        return { k: 'cast', type, e, line: t.line };
      });
      if (cast) return cast;
    }
    return this.parsePostfix(this.parsePrimary());
  }
  parseArgs(close) {
    const args = [];
    if (!this.is(close)) do {
      if (this.isId() && this.is(':', 1) && !this.is('::', 1)) { this.next(); this.next(); }
      const t = this.cur;
      if ((this.is('out') || this.is('ref') || this.is('in')) && !(this.is('in') && false)) {
        const mode = this.next().v;
        const decl = this.try(() => { const type = this.parseType(); if (!this.isId()) throw new CompileError('X', '', 0, 0); const name = this.ident(); if (!this.is(',') && !this.is(close)) throw new CompileError('X', '', 0, 0); return { type, name }; });
        if (decl) { args.push({ k: 'refarg', mode, decl, line: t.line }); continue; }
        if (this.isId() && this.cur.v === '_' && (this.is(',', 1) || this.is(close, 1))) { this.next(); args.push({ k: 'refarg', mode, discard: true, line: t.line }); continue; }
        args.push({ k: 'refarg', mode, e: this.parseExpr(), line: t.line }); continue;
      }
      args.push(this.parseExpr());
    } while (this.accept(','));
    this.expect(close);
    return args;
  }
  parsePrimary() {
    const t = this.cur;
    switch (t.k) {
      case 'num': this.next(); return { k: 'lit', v: t.v, type: t.type, line: t.line };
      case 'str': this.next(); return { k: 'lit', v: t.v, type: 'string', line: t.line };
      case 'char': this.next(); return { k: 'lit', v: t.v, type: 'char', line: t.line };
      case 'istr': {
        this.next();
        const parts = t.v.map(pt => {
          if (typeof pt === 'string') return pt;
          let sub;
          try { const p = new Parser(lex(pt.code)); sub = p.parseExpr(); if (p.cur.k !== 'eof') p.err('CS1003', 'Syntax error in interpolated string'); }
          catch (e) { if (e instanceof CompileError) throw new CompileError(e.code, e.message, t.line, t.col); throw e; }
          return { e: sub, fmt: pt.fmt, align: pt.align };
        });
        return { k: 'istr', parts, line: t.line };
      }
      case 'id': {
        this.next();
        if (this.is('<')) { const ta = this.tryTypeArgsInExpr(); if (ta) return { k: 'id', name: t.v, typeArgs: ta, line: t.line, col: t.col }; }
        if (t.v === 'nameof' && this.is('(')) { this.next(); const e = this.parseExpr(); this.expect(')'); return { k: 'lit', v: e.name || e.memberName || '', type: 'string', line: t.line }; }
        return { k: 'id', name: t.v, line: t.line, col: t.col };
      }
      case 'kw':
        switch (t.v) {
          case 'true': case 'false': this.next(); return { k: 'lit', v: t.v === 'true', type: 'bool', line: t.line };
          case 'null': this.next(); return { k: 'lit', v: null, type: 'null', line: t.line };
          case 'this': this.next(); return { k: 'this', line: t.line };
          case 'base': this.next(); return { k: 'base', line: t.line };
          case 'typeof': { this.next(); this.expect('('); const type = this.parseType(); this.expect(')'); return { k: 'typeof', type, line: t.line }; }
          case 'sizeof': { this.next(); this.expect('('); const type = this.parseType(); this.expect(')'); return { k: 'lit', v: String({ int: 4, float: 4, double: 8, long: 8, byte: 1, bool: 1, char: 2, short: 2 }[type.n] || 4), type: 'int', line: t.line }; }
          case 'default': { this.next(); let type = null; if (this.accept('(')) { type = this.parseType(); this.expect(')'); } return { k: 'default', type, line: t.line }; }
          case 'checked': case 'unchecked': { this.next(); this.expect('('); const e = this.parseExpr(); this.expect(')'); return e; }
          case 'new': return this.parseNew();
          case 'delegate': {
            this.next(); let params = [];
            if (this.is('(')) params = this.parseParams().map(p => ({ name: p.name, type: p.type }));
            const body = this.parseBlock(); return { k: 'lambda', params, body, line: t.line };
          }
          case 'throw': return this.parseThrowExpr();
          default:
            if (PREDEF.has(t.v)) { this.next(); return { k: 'typeref', type: { n: t.v, a: [], r: 0 }, line: t.line }; }
        }
        break;
      case 'op':
        if (t.v === '(') {
          this.next();
          const e = this.parseExpr();
          if (this.is(',')) { const items = [e]; while (this.accept(',')) items.push(this.parseExpr()); this.expect(')'); return { k: 'tuple', items, line: t.line }; }
          this.expect(')'); return { k: 'paren', e, line: t.line };
        }
        break;
    }
    this.err('CS1525', `Invalid expression term '${t.v}'`);
  }
  parseNew() {
    const t = this.next();
    if (this.is('[')) { this.next(); this.expect(']'); const init = this.parseVarInit(); return { k: 'newarr', type: null, init, line: t.line }; }
    if (this.is('(')) { this.next(); const args = this.parseArgs(')'); let init = null; if (this.is('{')) init = this.parseObjInit(); return { k: 'new', type: null, args, init, line: t.line }; }
    if (this.is('{')) { const init = this.parseObjInit(); return { k: 'anon', init, line: t.line }; }
    // type without array rank
    const tt = this.cur; let type;
    { const save = this.p; type = this.parseType(); if (type.r && !this.is('{')) { this.p = save; type = null; } }
    if (!type) {
      // new T[expr]
      if (this.cur.k === 'kw' && PREDEF.has(this.cur.v)) { type = { n: this.next().v, a: [], r: 0 }; }
      else { let parts = [this.ident()], args = []; for (;;) { if (this.is('<')) args = this.parseTypeArgs(); if (this.is('.') && this.isId(1)) { this.next(); parts.push(this.ident()); continue; } break; } type = { n: stripNs(parts), a: args, r: 0 }; }
    }
    if (type.r) { const init = this.parseVarInit(); return { k: 'newarr', type: { ...type, r: type.r - 1 }, init, line: t.line }; }
    if (this.is('[')) {
      this.next(); const sizes = this.parseArgs(']');
      let extra = 0; while (this.is('[') && (this.is(']', 1) || this.is(',', 1))) { this.next(); while (this.accept(',')); this.expect(']'); extra++; }
      let init = null; if (this.is('{')) init = this.parseVarInit();
      return { k: 'newarr', type: { ...type, r: extra }, sizes, init, line: t.line };
    }
    let args = [];
    if (this.is('(')) { this.next(); args = this.parseArgs(')'); }
    let init = null; if (this.is('{')) init = this.parseObjInit();
    if (!this.la(0) || (!args && !init)) this.err('CS1526', 'A new expression requires (), [], or {} after type', tt);
    return { k: 'new', type, args, init, line: t.line };
  }
  parseObjInit() {
    this.expect('{'); const items = [];
    while (!this.is('}')) {
      if (this.isId() && this.is('=', 1)) { const name = this.ident(); this.next(); const v = this.parseVarInit(); items.push({ kind: 'member', name, v }); }
      else if (this.is('[')) { this.next(); const key = this.parseExpr(); this.expect(']'); this.expect('='); const v = this.parseExpr(); items.push({ kind: 'index', key, v }); }
      else if (this.is('{')) { this.next(); const vals = []; do vals.push(this.parseExpr()); while (this.accept(',')); this.expect('}'); items.push({ kind: 'add', vals }); }
      else items.push({ kind: 'add', vals: [this.parseExpr()] });
      if (!this.accept(',')) break;
    }
    this.expect('}');
    return items;
  }
  parsePostfix(e) {
    for (;;) {
      const t = this.cur;
      if (this.is('.') || this.is('?.')) {
        this.next(); const nt = this.cur; const name = this.ident();
        let typeArgs = null;
        if (this.is('<')) typeArgs = this.tryTypeArgsInExpr();
        e = { k: 'member', obj: e, name, nullCond: t.v === '?.', typeArgs, line: nt.line, col: nt.col };
        continue;
      }
      if (this.is('(')) { this.next(); const args = this.parseArgs(')'); e = { k: 'call', fn: e, args, line: t.line, col: t.col }; continue; }
      if (this.is('[')) { this.next(); const args = this.parseArgs(']'); e = { k: 'index', obj: e, args, line: t.line }; continue; }
      if (this.is('++') || this.is('--')) { this.next(); e = { k: 'unary', op: t.v, e, prefix: false, line: t.line }; continue; }
      if (this.is('!') && (this.is('.', 1) || this.is(')', 1) || this.is(';', 1))) { this.next(); continue; } // null-forgiving
      break;
    }
    return e;
  }
}
const NAMESPACES = new Set(['UnityEngine', 'System', 'Collections', 'Generic', 'UI', 'SceneManagement', 'TMPro', 'Linq', 'Events', 'Text', 'IO', 'EventSystems', 'AI', 'Audio', 'InputSystem', 'Rendering', 'Video', 'Threading', 'Tasks']);
function stripNs(parts) { return parts[parts.length - 1]; }

/* ----------------------------------------------------------------------------- type knowledge */
const MEMBER_TYPES = {
  Vector3: { x: 'float', y: 'float', z: 'float', magnitude: 'float', sqrMagnitude: 'float', normalized: 'Vector3' },
  Vector2: { x: 'float', y: 'float', magnitude: 'float', sqrMagnitude: 'float', normalized: 'Vector2' },
  Vector4: { x: 'float', y: 'float', z: 'float', w: 'float', magnitude: 'float' },
  Vector2Int: { x: 'int', y: 'int' }, Vector3Int: { x: 'int', y: 'int', z: 'int' },
  Quaternion: { x: 'float', y: 'float', z: 'float', w: 'float', eulerAngles: 'Vector3', normalized: 'Quaternion' },
  Color: { r: 'float', g: 'float', b: 'float', a: 'float' },
  Transform: { position: 'Vector3', localPosition: 'Vector3', eulerAngles: 'Vector3', localEulerAngles: 'Vector3', localScale: 'Vector3', lossyScale: 'Vector3', forward: 'Vector3', right: 'Vector3', up: 'Vector3', rotation: 'Quaternion', localRotation: 'Quaternion', parent: 'Transform', root: 'Transform', childCount: 'int' },
  GameObject: { transform: 'Transform', name: 'string', tag: 'string', activeSelf: 'bool', activeInHierarchy: 'bool', layer: 'int', gameObject: 'GameObject' },
  Component: { transform: 'Transform', gameObject: 'GameObject', name: 'string', tag: 'string', enabled: 'bool' },
  Rigidbody: { velocity: 'Vector3', angularVelocity: 'Vector3', position: 'Vector3', rotation: 'Quaternion', mass: 'float', drag: 'float', angularDrag: 'float', useGravity: 'bool', isKinematic: 'bool', centerOfMass: 'Vector3' },
  Rigidbody2D: { velocity: 'Vector2', angularVelocity: 'float', position: 'Vector2', rotation: 'float', mass: 'float', gravityScale: 'float', isKinematic: 'bool' },
  Collision: { gameObject: 'GameObject', transform: 'Transform', collider: 'Collider', relativeVelocity: 'Vector3', rigidbody: 'Rigidbody' },
  Collision2D: { gameObject: 'GameObject', transform: 'Transform', collider: 'Collider2D', relativeVelocity: 'Vector2', rigidbody: 'Rigidbody2D' },
  Collider: { attachedRigidbody: 'Rigidbody', isTrigger: 'bool' },
  RaycastHit: { point: 'Vector3', normal: 'Vector3', distance: 'float', collider: 'Collider', transform: 'Transform', rigidbody: 'Rigidbody' },
  RaycastHit2D: { point: 'Vector2', normal: 'Vector2', distance: 'float', collider: 'Collider2D', transform: 'Transform' },
  Ray: { origin: 'Vector3', direction: 'Vector3' },
  Camera: { fieldOfView: 'float', orthographicSize: 'float', orthographic: 'bool', nearClipPlane: 'float', farClipPlane: 'float', backgroundColor: 'Color' },
  Touch: { position: 'Vector2', deltaPosition: 'Vector2', fingerId: 'int', phase: 'TouchPhase', deltaTime: 'float', tapCount: 'int' },
  CharacterController: { isGrounded: 'bool', velocity: 'Vector3', height: 'float', radius: 'float', center: 'Vector3', stepOffset: 'float' },
  AudioSource: { volume: 'float', pitch: 'float', isPlaying: 'bool', clip: 'AudioClip', time: 'float', loop: 'bool', mute: 'bool' },
  Text: { text: 'string', fontSize: 'int', color: 'Color' }, TextMeshProUGUI: { text: 'string', fontSize: 'float', color: 'Color' },
  Slider: { value: 'float', minValue: 'float', maxValue: 'float' }, Image: { color: 'Color', fillAmount: 'float' },
  Light: { intensity: 'float', color: 'Color', range: 'float', spotAngle: 'float' }, Material: { color: 'Color', mainTextureOffset: 'Vector2', mainTextureScale: 'Vector2' },
  Renderer: { material: 'Material', sharedMaterial: 'Material', enabled: 'bool' }, MeshRenderer: { material: 'Material', enabled: 'bool' },
  SpriteRenderer: { color: 'Color', flipX: 'bool', flipY: 'bool' }, Animator: { speed: 'float' }, NavMeshAgent: { speed: 'float', destination: 'Vector3', remainingDistance: 'float', stoppingDistance: 'float' },
  Bounds: { center: 'Vector3', size: 'Vector3', extents: 'Vector3', min: 'Vector3', max: 'Vector3' }, Rect: { x: 'float', y: 'float', width: 'float', height: 'float' },
  string: { Length: 'int' }, List: { Count: 'int' }, Dictionary: { Count: 'int' }, Array: { Length: 'int' },
};
const STATIC_TYPES = {
  Time: { deltaTime: 'float', time: 'float', fixedDeltaTime: 'float', timeScale: 'float', unscaledDeltaTime: 'float', unscaledTime: 'float', frameCount: 'int', realtimeSinceStartup: 'float', timeSinceLevelLoad: 'float', fixedTime: 'float', smoothDeltaTime: 'float' },
  Mathf: { PI: 'float', Infinity: 'float', NegativeInfinity: 'float', Deg2Rad: 'float', Rad2Deg: 'float', Epsilon: 'float' },
  Screen: { width: 'int', height: 'int', dpi: 'float' },
  Input: { mousePosition: 'Vector3', touchCount: 'int', anyKey: 'bool', anyKeyDown: 'bool', acceleration: 'Vector3', mouseScrollDelta: 'Vector2' },
  Camera: { main: 'Camera' }, Random: { value: 'float', insideUnitSphere: 'Vector3', insideUnitCircle: 'Vector2', onUnitSphere: 'Vector3', rotation: 'Quaternion' },
  Physics: { gravity: 'Vector3' }, Physics2D: { gravity: 'Vector2' }, int: { MaxValue: 'int', MinValue: 'int' }, float: { MaxValue: 'float', MinValue: 'float', Epsilon: 'float', PositiveInfinity: 'float', NegativeInfinity: 'float', NaN: 'float' },
  string: { Empty: 'string' },
};
for (const v of ['zero', 'one', 'up', 'down', 'left', 'right', 'forward', 'back', 'positiveInfinity', 'negativeInfinity']) {
  (STATIC_TYPES.Vector3 ||= {})[v] = 'Vector3'; (STATIC_TYPES.Vector2 ||= {})[v] = 'Vector2'; (STATIC_TYPES.Vector3Int ||= {})[v] = 'Vector3Int'; (STATIC_TYPES.Vector2Int ||= {})[v] = 'Vector2Int';
}
STATIC_TYPES.Quaternion = { identity: 'Quaternion' };
STATIC_TYPES.Color = Object.fromEntries('red green blue white black yellow cyan magenta gray grey clear'.split(' ').map(c => [c, 'Color']));
const RET = {
  'Mathf.RoundToInt': 'int', 'Mathf.FloorToInt': 'int', 'Mathf.CeilToInt': 'int', 'Mathf.Approximately': 'bool', 'Mathf.IsPowerOfTwo': 'bool', 'Mathf.ClosestPowerOfTwo': 'int', 'Mathf.NextPowerOfTwo': 'int',
  'Vector3.Distance': 'float', 'Vector3.Dot': 'float', 'Vector3.Angle': 'float', 'Vector3.SignedAngle': 'float', 'Vector3.Magnitude': 'float', 'Vector3.SqrMagnitude': 'float',
  'Vector2.Distance': 'float', 'Vector2.Dot': 'float', 'Vector2.Angle': 'float', 'Vector2.SignedAngle': 'float',
  'Quaternion.Angle': 'float', 'Quaternion.Dot': 'float', 'Input.GetAxis': 'float', 'Input.GetAxisRaw': 'float', 'Input.GetTouch': 'Touch',
  'Physics.Raycast': 'bool', 'Physics.SphereCast': 'bool', 'Physics.CheckSphere': 'bool', 'Physics.Linecast': 'bool', 'Physics2D.Raycast': 'RaycastHit2D',
  'int.Parse': 'int', 'float.Parse': 'float', 'double.Parse': 'double', 'int.TryParse': 'bool', 'float.TryParse': 'bool', 'string.Format': 'string', 'string.Join': 'string', 'string.Concat': 'string',
  'string.IsNullOrEmpty': 'bool', 'string.IsNullOrWhiteSpace': 'bool', 'PlayerPrefs.GetInt': 'int', 'PlayerPrefs.GetFloat': 'float', 'PlayerPrefs.GetString': 'string', 'PlayerPrefs.HasKey': 'bool',
  'Random.Range': '?range', 'Mathf.Clamp': '?num', 'Mathf.Max': '?num', 'Mathf.Min': '?num', 'Mathf.Abs': '?num', 'Mathf.Sign': 'float', 'Mathf.Clamp01': 'float',
  'Color.Lerp': 'Color', 'Color.HSVToRGB': 'Color', 'Camera.main': 'Camera', 'GameObject.Find': 'GameObject', 'GameObject.FindWithTag': 'GameObject', 'GameObject.FindGameObjectWithTag': 'GameObject',
  'Math.Abs': '?num', 'Math.Max': '?num', 'Math.Min': '?num', 'Math.Round': 'double', 'Math.Floor': 'double', 'Math.Sqrt': 'double', 'Convert.ToInt32': 'int', 'Convert.ToSingle': 'float',
};
const METHOD_RET = { // instance methods by name
  ToString: 'string', CompareTag: 'bool', TransformPoint: 'Vector3', TransformDirection: 'Vector3', InverseTransformPoint: 'Vector3', InverseTransformDirection: 'Vector3', TransformVector: 'Vector3',
  ScreenToWorldPoint: 'Vector3', WorldToScreenPoint: 'Vector3', WorldToViewportPoint: 'Vector3', ViewportToWorldPoint: 'Vector3', ScreenPointToRay: 'Ray', ViewportPointToRay: 'Ray', GetPoint: 'Vector3',
  ToUpper: 'string', ToLower: 'string', Trim: 'string', Substring: 'string', Replace: 'string', Contains: 'bool', StartsWith: 'bool', EndsWith: 'bool', IndexOf: 'int', Equals: 'bool',
  ContainsKey: 'bool', Remove: 'bool', GetChild: 'Transform', Find: 'Transform', IsPlaying: 'bool', GetBool: 'bool', GetFloat: 'float', GetInteger: 'int', IsInvoking: 'bool',
};
const STRUCT_PROPS = new Set(['position', 'localPosition', 'rotation', 'localRotation', 'eulerAngles', 'localEulerAngles', 'localScale', 'velocity', 'angularVelocity', 'center', 'size', 'color', 'backgroundColor', 'mainTextureOffset', 'mainTextureScale', 'anchoredPosition', 'sizeDelta', 'destination']);
const MONO_MEMBERS = new Set(('transform gameObject enabled name tag isActiveAndEnabled GetComponent GetComponents GetComponentInChildren GetComponentsInChildren GetComponentInParent GetComponentsInParent ' +
  'TryGetComponent StartCoroutine StopCoroutine StopAllCoroutines Invoke InvokeRepeating CancelInvoke IsInvoking Destroy DestroyImmediate Instantiate FindObjectOfType FindObjectsOfType FindAnyObjectByType ' +
  'FindFirstObjectByType FindObjectsByType DontDestroyOnLoad print CompareTag SendMessage SendMessageUpwards BroadcastMessage GetInstanceID hideFlags useGUILayout runInEditMode rigidbody').split(' '));
const PRIM_RUNTIME = { int: 'Int32', long: 'Int64', short: 'Int16', byte: 'Byte', sbyte: 'SByte', uint: 'UInt32', ulong: 'UInt64', ushort: 'UInt16', float: 'Single', double: 'Double', decimal: 'Decimal', bool: 'Boolean', string: 'String_', char: 'Char', object: 'Object_', void: 'Void' };
const TYPE_ALIAS = { TextMeshProUGUI: 'Text', TextMeshPro: 'Text', TMP_Text: 'Text', Single: 'float', Int32: 'int', Boolean: 'bool', String: 'string', Double: 'double', UnityAction: 'Action', IEnumerable: 'IEnumerable' };

function typeName(t) { if (!t) return null; let n = TYPE_ALIAS[t.n] || t.n; if (n === 'var' || n === 'dynamic') return null; if (t.a && t.a.length && (n === 'List' || n === 'Dictionary' || n === 'HashSet' || n === 'Queue' || n === 'Stack')) n = `${n}<${t.a.map(typeName).join(',')}>`; return n + '[]'.repeat(t.r || 0); }
function elemTypeOf(t) { if (!t) return null; let m = /^(?:List|IList|IEnumerable|ICollection|HashSet|Queue|Stack|IReadOnlyList)<(.+)>$/.exec(t); if (m) return m[1]; m = /^(.+)\[\]$/.exec(t); return m ? m[1] : null; }
const IMPLICIT_CONV = { 'Vector3>Vector2': 'Vector2.$conv', 'Vector2>Vector3': 'Vector3.$conv', 'Vector3Int>Vector3': 'Vector3.$conv', 'Vector2Int>Vector2': 'Vector2.$conv', 'Vector2Int>Vector3': 'Vector3.$conv', 'Color>Color32': 'Color32.$fromColor', 'Color32>Color': 'Color.$conv', 'Vector4>Vector3': 'Vector3.$conv', 'Vector4>Vector2': 'Vector2.$conv' };
function baseOf(ts) { if (!ts) return null; const m = /^(\w+)(<.*>)?((\[\])*)$/.exec(ts); return m ? (m[3] ? 'Array' : m[1]) : ts; }
function elemOf(ts) {
  if (!ts) return null;
  if (ts.endsWith('[]')) return ts.slice(0, -2);
  const m = /^(List|HashSet|Queue|Stack)<(.*)>$/.exec(ts); if (m) return m[2];
  const d = /^Dictionary<([^,<>]+|[^,]*<[^>]*>),(.*)>$/.exec(ts); if (d) return 'KeyValuePair';
  if (ts === 'Transform') return 'Transform';
  if (ts === 'string') return 'char';
  return null;
}
function dictValue(ts) { const d = /^Dictionary<([^,<>]+|[^,]*<[^>]*>),(.*)>$/.exec(ts || ''); return d ? d[2] : null; }
const isNum = (t) => t && NUMERIC.has(t);
const isInt = (t) => t && INTEGRAL.has(t);
function numResult(a, b) { if (a === 'double' || b === 'double') return 'double'; if (a === 'float' || b === 'float' || a === 'decimal' || b === 'decimal') return 'float'; if (a === 'long' || b === 'long') return 'long'; return 'int'; }

/* ----------------------------------------------------------------------------- code generator */
class Gen {
  constructor(project) { this.P = project; this.out = []; this.lineMap = []; this.ind = 0; this.pending = []; }
  emit(code, csLine) { this.out.push('  '.repeat(this.ind) + code); this.lineMap.push(csLine ? { file: this.file, line: csLine } : null); }
  err(code, msg, node) { throw new CompileError(code, msg, node && node.line || 0, node && node.col || 0); }

  /* scopes */
  pushScope() { this.scopes.push(new Map()); }
  popScope() { this.scopes.pop(); }
  declare(name, type, kind = 'local', nullable = false) { this.scopes[this.scopes.length - 1].set(name, { type, kind, nullable }); }
  // int? x, float? y ... (Nullable<T>): x.HasValue, x.Value, x.GetValueOrDefault()
  isNullable(e) {
    if (e.k === 'id') { const l = this.lookupLocal(e.name); if (l) return !!l.nullable; const cm = this.cls && this.classMember(this.cls, e.name); return !!(cm && cm.m.nullable); }
    if (e.k === 'member' && e.obj.k === 'this') { const cm = this.cls && this.classMember(this.cls, e.name); return !!(cm && cm.m.nullable); }
    return false;
  }
  lookupLocal(name) { for (let i = this.scopes.length - 1; i >= 0; i--) { const v = this.scopes[i].get(name); if (v) return v; } return null; }
  jsName(name) { return JS_RESERVED.has(name) ? name + '$' : name; }

  classMember(cls, name) {
    for (let c = cls; c; c = this.P.classes.get(c.baseName)) {
      const m = c.members.get(name); if (m) return { cls: c, m };
      if (c.nested.has(name)) return { cls: c, m: { kind: 'type', static: true, type: name } };
    }
    if (cls && cls.outer) return this.classMember(cls.outer, name);
    return null;
  }
  isMonoClass(cls) { for (let c = cls; c; c = this.P.classes.get(c.baseName)) if (c.baseName === 'MonoBehaviour' || c.baseName === 'StateMachineBehaviour') return true; return false; }

  /* type inference */
  typeOf(e) {
    if (!e) return null;
    switch (e.k) {
      case 'lit': return e.type === 'null' ? null : e.type;
      case 'istr': return 'string';
      case 'paren': return this.typeOf(e.e);
      case 'cast': return typeName(e.type);
      case 'new': return e.type ? typeName(e.type) : null;
      case 'newarr': return e.type ? typeName(e.type) + '[]' : null;
      case 'typeref': return null;
      case 'this': return this.cls ? this.cls.name : null;
      case 'assign': return this.typeOf(e.l);
      case 'cond': return this.typeOf(e.a) || this.typeOf(e.b);
      case 'is': return 'bool';
      case 'as': return typeName(e.type);
      case 'default': return e.type ? typeName(e.type) : null;
      case 'unary': return e.op === '!' ? 'bool' : this.typeOf(e.e);
      case 'id': {
        const l = this.lookupLocal(e.name); if (l) return l.type;
        const cm = this.cls && this.classMember(this.cls, e.name);
        if (cm && cm.m.kind !== 'method' && cm.m.kind !== 'type') return cm.m.type;
        if (this.cls && this.isMonoClass(this.cls)) { if (e.name === 'transform') return 'Transform'; if (e.name === 'gameObject') return 'GameObject'; if (e.name === 'name' || e.name === 'tag') return 'string'; if (e.name === 'enabled') return 'bool'; }
        return null;
      }
      case 'member': {
        const tn = this.typeRefName(e.obj);
        if (tn) {
          if (STATIC_TYPES[tn] && STATIC_TYPES[tn][e.name]) return STATIC_TYPES[tn][e.name];
          const uc = this.P.classes.get(tn); if (uc) { const cm = this.classMember(uc, e.name); if (cm && cm.m.kind !== 'method') return cm.m.type; }
          const en = this.P.enums.get(tn); if (en) return tn;
          return null;
        }
        const ot = this.typeOf(e.obj);
        if (!ot) { if (e.name === 'transform') return 'Transform'; if (e.name === 'gameObject') return 'GameObject'; return null; }
        const b = baseOf(ot);
        const uc = this.P.classes.get(b);
        if (uc) { const cm = this.classMember(uc, e.name); if (cm && cm.m.kind !== 'method') return cm.m.type; if (this.isMonoClass(uc)) return MEMBER_TYPES.Component[e.name] || null; return null; }
        const tbl = MEMBER_TYPES[b]; if (tbl && tbl[e.name]) return tbl[e.name];
        if (MEMBER_TYPES.Component[e.name] && !STRUCTS.has(b)) return MEMBER_TYPES.Component[e.name];
        if (e.name === 'Count') return 'int';
        if (e.name === 'Length') return 'int';
        return null;
      }
      case 'index': {
        const ot = this.typeOf(e.obj); if (!ot) return null;
        const dv = dictValue(ot); if (dv) return dv;
        const el = elemOf(ot); if (el && el !== 'KeyValuePair') return el;
        return null;
      }
      case 'call': {
        const f = e.fn;
        if (f.k === 'member' || f.k === 'id') {
          const name = f.k === 'member' ? f.name : f.name;
          const ta = f.typeArgs;
          if (ta && ta.length && /^(GetComponent|GetComponentInChildren|GetComponentInParent|AddComponent|FindObjectOfType|FindAnyObjectByType|FindFirstObjectByType|Load|Instantiate)$/.test(name)) return typeName(ta[0]);
          if (ta && ta.length && /^(GetComponents|GetComponentsInChildren|FindObjectsOfType|FindObjectsByType|LoadAll)$/.test(name)) return typeName(ta[0]) + '[]';
          if (f.k === 'member') {
            const tn = this.typeRefName(f.obj);
            if (tn) {
              const key = `${tn}.${name}`; let r = RET[key];
              if (r === '?range' || r === '?num') { const ts = e.args.map(a => this.typeOf(a)); return ts.every(isInt) ? 'int' : 'float'; }
              if (r) return r;
              if (tn === 'Mathf') return 'float';
              if (['Vector3', 'Vector2', 'Quaternion', 'Color'].includes(tn)) return tn;
              const uc = this.P.classes.get(tn); if (uc) { const cm = this.classMember(uc, name); if (cm && cm.m.kind === 'method') return cm.m.type; }
              return null;
            }
            const ot = this.typeOf(f.obj); const b = baseOf(ot);
            const uc = b && this.P.classes.get(b);
            if (uc) { const cm = this.classMember(uc, name); if (cm && cm.m.kind === 'method') return cm.m.type; }
            if (name === 'Instantiate' && e.args[0]) return this.typeOf(e.args[0]);
            return METHOD_RET[name] || null;
          }
          if (this.lookupLocal(name)) return null;
          const cm = this.cls && this.classMember(this.cls, name);
          if (cm && cm.m.kind === 'method') return cm.m.type;
          if (name === 'Instantiate' && e.args[0]) return this.typeOf(e.args[0]) || 'GameObject';
          return METHOD_RET[name] || null;
        }
        return null;
      }
      case 'bin': {
        const op = e.op;
        if (['==', '!=', '<', '>', '<=', '>=', '&&', '||'].includes(op)) return 'bool';
        const a = this.typeOf(e.l), b = this.typeOf(e.r);
        if (op === '+' && (a === 'string' || b === 'string')) return 'string';
        if (op === '??') return a || b;
        if (isNum(a) && isNum(b)) return ['<<', '>>', '&', '|', '^'].includes(op) ? a : numResult(a, b);
        if ((a === 'bool' && b === 'bool') && ['&', '|', '^'].includes(op)) return 'bool';
        if (a === 'Quaternion' && b === 'Vector3' && op === '*') return 'Vector3';
        if (STRUCTS.has(a)) return a;
        if (STRUCTS.has(b)) return b;
        return null;
      }
      case 'lambda': return null;
      case 'raw': return e.type || null;
    }
    return null;
  }
  // If expression names a type (Vector3, Mathf, a user class, int...), return its simple name.
  typeRefName(e) {
    if (e.k === 'typeref') return e.type.n;
    if (e.k === 'id' && !e.typeArgs) {
      if (this.lookupLocal(e.name)) return null;
      if (this.cls && this.classMember(this.cls, e.name)) { const cm = this.classMember(this.cls, e.name); return cm.m.kind === 'type' ? e.name : null; }
      if (this.cls && this.isMonoClass(this.cls) && MONO_MEMBERS.has(e.name)) return null;
      if (this.P.classes.has(e.name) || this.P.enums.has(e.name)) return e.name;
      if (STATIC_TYPES[e.name] || /^[A-Z]/.test(e.name)) return TYPE_ALIAS[e.name] && PRIM_RUNTIME[TYPE_ALIAS[e.name]] ? TYPE_ALIAS[e.name] : e.name;
    }
    if (e.k === 'member' && !e.typeArgs) { const chain = memberChain(e); if (chain && NAMESPACES.has(chain[0]) && !this.lookupLocal(chain[0])) { const rest = chain.filter(p => !NAMESPACES.has(p)); if (rest.length === 1) return rest[0]; } }
    return null;
  }

  /* runtime type reference for a parsed type */
  typeExpr(t) {
    if (!t) return 'null';
    const n = TYPE_ALIAS[t.n] && !PRIM_RUNTIME[t.n] ? TYPE_ALIAS[t.n] : t.n;
    if (t.r) return 'Array';
    if (PRIM_RUNTIME[n]) return PRIM_RUNTIME[n];
    if (this.cls) { const cm = this.classMember(this.cls, n); if (cm && cm.m.kind === 'type') return `${cm.cls.name}.${n}`; }
    if (this.cls && this.cls.generics && this.cls.generics.includes(n)) return 'Object_';
    if (this.method && this.method.generics && this.method.generics.includes(n)) return 'Object_';
    this.useGlobal(n, t);
    return n;
  }
  useGlobal(name, node) {
    if (this.P.classes.has(name) || this.P.enums.has(name)) return;
    if (this.P.globals && !this.P.globals.has(name) && !this.P.delegates.has(name)) this.err('CS0246', `The type or namespace name '${name}' could not be found (are you missing a using directive or an assembly reference?)`, node);
  }
  // Unity's serializer never leaves these serialized fields null: lists, arrays, UnityEvents, [Serializable] classes, strings
  unitySerialized(ci, f) {
    const has = (n) => f.attrs && f.attrs.some(a => a.name === n);
    if (f.mods.has('static') || f.mods.has('const') || f.mods.has('readonly') || f.isEvent || has('NonSerialized')) return false;
    if (!(f.mods.has('public') || has('SerializeField'))) return false;
    let so = false; for (let c = ci, g = 0; c && g < 50; c = this.P.classes.get(c.baseName), g++) if (c.baseName === 'ScriptableObject') so = true;
    return ci.isMono || so || (ci.decl.attrs || []).some(a => a.name === 'Serializable');
  }
  serializedDefault(t, ci) {
    if (!t) return null; const b = baseOf(t);
    if (b === 'UnityEvent') return 'new UnityEvent()';
    if (/^List</.test(t)) return 'new List()';
    if (/^[^\[]+\[\]$/.test(t)) return '[]';
    if (t === 'string') return '""';
    if (b === 'AnimationCurve') return 'new AnimationCurve()'; if (b === 'Gradient') return 'new Gradient()';
    const uc = this.P.classes.get(b); if (uc && uc !== ci && uc.kind === 'class' && (uc.decl.attrs || []).some(a => a.name === 'Serializable') && !uc.isMono) return `new ${uc.jsName}()`;
    return null;
  }
  defaultValue(ts) {
    if (!ts) return 'null';
    if (isNum(ts)) return '0';
    if (ts === 'bool') return 'false';
    if (ts === 'char') return "'\\0'";
    const b = baseOf(ts);
    if (STRUCTS.has(b) && b !== 'RaycastHit' && b !== 'Ray') return `new ${b}()`;
    const uc = this.P.classes.get(b); if (uc && uc.kind === 'struct') return `new ${uc.jsName}()`;
    if (this.P.enums.has(b)) return '0';
    return 'null';
  }

  /* ---- expressions ---- */
  expr(e, want) {
    switch (e.k) {
      case 'lit':
        if (e.type === 'string' || e.type === 'char') return JSON.stringify(e.v);
        if (e.type === 'null') return 'null';
        if (e.type === 'bool') return e.v ? 'true' : 'false';
        return e.v;
      case 'istr': {
        let s = '`';
        for (const p of e.parts) {
          if (typeof p === 'string') s += p.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
          else s += '${' + (p.fmt || p.align != null ? `$fmt(${this.expr(p.e)}, ${JSON.stringify(p.fmt)}, ${p.align ?? 'null'})` : this.strOf(p.e)) + '}';
        }
        return s + '`';
      }
      case 'paren': return '(' + this.expr(e.e) + ')';
      case 'tuple': return '$tuple(' + e.items.map(x => this.expr(x)).join(', ') + ')';
      case 'this': return 'this';
      case 'base': return 'super';
      case 'typeref': return PRIM_RUNTIME[e.type.n] || e.type.n;
      case 'typeof': return this.typeExpr(e.type);
      case 'default': return e.type ? this.defaultValue(typeName(e.type)) : (want ? this.defaultValue(want) : 'null');
      case 'throwexpr': return `$throw(${this.expr(e.e)})`;
      case 'id': return this.idExpr(e, false);
      case 'member': return this.memberExpr(e, false);
      case 'call': return this.callExpr(e);
      case 'index': {
        const ot = this.typeOf(e.obj); const b = baseOf(ot);
        const o = this.expr(e.obj);
        if (e.args.length > 1) return `${o}${e.args.map(a => `[${this.expr(a)}]`).join('')}`;
        if (b === 'Array' || (ot && /^List</.test(ot)) || ot === 'string') return `${o}[${this.expr(e.args[0])}]`;
        return `$gi(${o}, ${this.expr(e.args[0])})`;
      }
      case 'new': return this.newExpr(e);
      case 'newarr': {
        if (e.init) return this.arrayInit(e.init, e.type ? typeName(e.type) : null);
        const et = typeName(e.type); const d = this.defaultValue(et);
        const mk = (sizes) => sizes.length === 1 ? (d === 'null' || d === '0' || d === 'false' ? `$newArr(${this.expr(sizes[0])}, ${d})` : `$newArr(${this.expr(sizes[0])}, () => ${d})`) : `$newArr(${this.expr(sizes[0])}, () => ${mk(sizes.slice(1))})`;
        return mk(e.sizes);
      }
      case 'arrayinit': return this.arrayInit(e, want ? elemOf(want) : null);
      case 'anon': return '({' + e.init.map(i => `${i.name}: ${this.expr(i.v)}`).join(', ') + '})';
      case 'cast': {
        const t = typeName(e.type); const inner = this.expr(e.e); const it = this.typeOf(e.e);
        if (isInt(t) && t !== 'char') { if (isInt(it)) return inner; if (t === 'byte') return `($int(${inner}) & 255)`; return `$int(${inner})`; }
        if (t === 'char') return `$char(${inner})`;
        if (isNum(t) || t === 'bool' || t === 'string' || t === 'object') return inner;
        if (this.P.enums.has(t)) return inner;
        if (IMPLICIT_CONV[`${it}>${t}`]) return `${IMPLICIT_CONV[`${it}>${t}`]}(${inner})`;
        return inner;
      }
      case 'is': {
        if (e.name) { this.declare(e.name, typeName(e.type)); this.pending.push(`let ${this.jsName(e.name)};`); return `$is(${this.jsName(e.name)} = ${this.expr(e.e)}, ${this.typeExpr(e.type)})`; }
        return `$is(${this.expr(e.e)}, ${this.typeExpr(e.type)})`;
      }
      case 'as': return `$as(${this.expr(e.e)}, ${this.typeExpr(e.type)})`;
      case 'cond': return `(${this.expr(e.c)} ? ${this.expr(e.a, want)} : ${this.expr(e.b, want)})`;
      case 'lambda': return this.lambda(e);
      case 'unary': {
        const t = this.typeOf(e.e);
        if (e.op === '-' && !isNum(t) && t !== null) return `$neg(${this.expr(e.e)})`;
        if (e.op === '-' && t === null) return `$neg(${this.expr(e.e)})`;
        if (e.op === '++' || e.op === '--') { this.checkStructAssign(e.e); const tgt = this.lvalue(e.e); return e.prefix ? `${e.op}${tgt}` : `${tgt}${e.op}`; }
        return e.op + this.expr(e.e);
      }
      case 'bin': return this.binExpr(e);
      case 'assign': return this.assignExpr(e);
      case 'refarg': return this.refArg(e);
      case 'raw': return e.code;
    }
    this.err('CS1525', `Unsupported expression (${e.k})`, e);
  }
  arrayInit(init, et) {
    if (init.k !== 'arrayinit') return this.expr(init);
    return '[' + init.items.map(i => i.k === 'arrayinit' ? this.arrayInit(i, et && elemOf(et)) : this.copyIfStruct(i, et)).join(', ') + ']';
  }
  lambda(e) {
    // a lambda is its own function: 'return x;' inside it is fine even in an iterator (coroutine) method
    const savedIter = this.iterMethod, savedRet = this.retType; this.iterMethod = false; this.retType = null;
    try { return this.lambdaBody(e); } finally { this.iterMethod = savedIter; this.retType = savedRet; }
  }
  lambdaBody(e) {
    this.pushScope();
    const ps = e.params.map(p => { this.declare(p.name, p.type ? typeName(p.type) : null, p.mode ? 'ref' : 'local'); return this.jsName(p.name); });
    let body;
    if (e.body.k === 'block') { const saved = this.out; const savedMap = this.lineMap; this.out = []; this.lineMap = []; const savedInd = this.ind; this.ind = 0; this.blockBody(e.body); body = '{ ' + this.out.map(s => s.trim()).join(' ') + ' }'; this.out = saved; this.lineMap = savedMap; this.ind = savedInd; }
    else body = this.expr(e.body);
    this.popScope();
    if (e.body.k !== 'block' && body.startsWith('{')) body = `(${body})`;
    return `((${ps.join(', ')}) => ${body})`;
  }
  idExpr(e, asCallee) {
    const name = e.name;
    const l = this.lookupLocal(name);
    if (l) return l.kind === 'ref' ? `${this.jsName(name)}.v` : this.jsName(name);
    if (this.cls) {
      const cm = this.classMember(this.cls, name);
      if (cm) {
        const m = cm.m;
        if (m.kind === 'type') return `${cm.cls.jsName}.${name}`;
        if (m.static) return `${cm.cls.jsName}.${name}`;
        if (this.staticCtx) this.err('CS0120', `An object reference is required for the non-static field, method, or property '${this.cls.name}.${name}'`, e);
        if (m.kind === 'method' && !asCallee) return `$bind(this, ${JSON.stringify(name)})`;
        return `this.${name}`;
      }
      if (this.isMonoClass(this.cls) && MONO_MEMBERS.has(name)) {
        if (this.staticCtx) { if (/^(Destroy|Instantiate|FindObjectOfType|FindObjectsOfType|DontDestroyOnLoad|print|FindAnyObjectByType|FindFirstObjectByType|DestroyImmediate)$/.test(name)) return `MonoBehaviour.${name}`; }
        if (!asCallee && /^(GetComponent|StartCoroutine|Invoke)/.test(name)) return `$bind(this, ${JSON.stringify(name)})`;
        return `this.${name}`;
      }
    }
    if (this.P.classes.has(name)) return this.P.classes.get(name).jsName;
    if (this.P.enums.has(name)) return name;
    if (name === 'value' && this.inSetter) return 'value';
    const alias = TYPE_ALIAS[name];
    if (alias && !PRIM_RUNTIME[alias]) return alias;
    if (alias && PRIM_RUNTIME[alias]) return PRIM_RUNTIME[alias];
    if (NAMESPACES.has(name)) return name; // handled by member
    if (this.P.globals && !this.P.globals.has(name) && !this.P.delegates.has(name)) this.err('CS0103', `The name '${name}' does not exist in the current context`, e);
    return name;
  }
  memberExpr(e, asCallee) {
    // namespace-qualified names: UnityEngine.Random.Range -> Random.Range
    const chain = memberChain(e);
    if (chain && NAMESPACES.has(chain[0]) && !this.lookupLocal(chain[0]) && !(this.cls && this.classMember(this.cls, chain[0]))) {
      const rest = chain.filter((p, i) => !(NAMESPACES.has(p) && chain.slice(0, i).every(q => NAMESPACES.has(q))));
      if (rest.length) { let s = this.idExpr({ k: 'id', name: rest[0], line: e.line, col: e.col }, rest.length === 1 && asCallee); for (const r of rest.slice(1)) s += '.' + r; return s; }
    }
    const tn = this.typeRefName(e.obj);
    let obj;
    if (tn && PRIM_RUNTIME[tn]) obj = PRIM_RUNTIME[tn];
    else obj = this.expr(e.obj);
    if (/^-?\d+(\.\d+)?(e-?\d+)?$/i.test(obj)) obj = `(${obj})`; // 7.ToString() -> (7).ToString()
    // Nullable<T>: x.HasValue, x.Value
    if ((e.name === 'HasValue' || e.name === 'Value') && this.isNullable(e.obj)) return e.name === 'HasValue' ? `!$isnull(${obj})` : `$nv(${obj})`;
    if (e.obj.k === 'base') obj = 'super';
    // method group from a user class instance used as a delegate
    if (!asCallee && !tn) {
      const ot = this.typeOf(e.obj); const uc = ot && this.P.classes.get(baseOf(ot));
      if (uc) { const cm = this.classMember(uc, e.name); if (cm && cm.m.kind === 'method' && !cm.m.static) return `$bind(${obj}, ${JSON.stringify(e.name)})`; }
    }
    return `${obj}${e.nullCond ? '?.' : '.'}${e.name}`;
  }
  refArg(a) {
    if (a.discard) return '$ref(() => undefined, () => {})';
    if (a.decl) {
      const t = typeName(a.decl.type); this.declare(a.decl.name, t);
      const n = this.jsName(a.decl.name);
      this.pending.push(`let ${n}${t ? ' = ' + this.defaultValue(t) : ''};`);
      return `$ref(() => ${n}, ($v) => ${n} = $v)`;
    }
    const tgt = this.lvalue(a.e);
    if (a.e.k === 'id' && this.lookupLocal(a.e.name) && this.lookupLocal(a.e.name).kind === 'ref') return this.jsName(a.e.name);
    return `$ref(() => ${tgt}, ($v) => ${tgt} = $v)`;
  }
  args(list, paramTypes) {
    return list.map((a, i) => a.k === 'refarg' ? this.refArg(a) : this.copyIfStruct(a, paramTypes && paramTypes[i])).join(', ');
  }
  callExpr(e) {
    const f = e.fn;
    let callee, typeArgs = f.typeArgs || null;
    if (f.k === 'id') {
      const name = f.name;
      const l = this.lookupLocal(name);
      if (l) callee = l.kind === 'ref' ? `${this.jsName(name)}.v` : this.jsName(name);
      else callee = this.idExpr(f, true);
      if (name === 'nameof') return JSON.stringify((e.args[0] && (e.args[0].name || e.args[0].memberName)) || '');
    } else if (f.k === 'member') {
      const tn = this.typeRefName(f.obj);
      if (tn === 'Random' && f.name === 'Range' && e.args.length === 2) {
        const ts = e.args.map(a => this.typeOf(a));
        if (ts.every(isInt)) return `Random.RangeInt(${this.args(e.args)})`;
      }
      if ((tn === 'Mathf' || tn === 'Math') && /^(Max|Min|Clamp|Abs)$/.test(f.name)) {
        const ts = e.args.map(a => this.typeOf(a));
        if (ts.every(isInt)) return `$int(${tn}.${f.name}(${this.args(e.args)}))`;
      }
      const rt = !tn ? this.typeOf(f.obj) : null;
      // Nullable<T>: x.GetValueOrDefault()
      if (f.name === 'GetValueOrDefault' && this.isNullable(f.obj)) return `(${this.expr(f.obj)} ?? ${e.args.length ? this.expr(e.args[0]) : this.defaultValue(rt)})`;
      // TryGetComponent(out T x) / TryGetComponent(out var x): T comes from the out variable
      if (f.name === 'TryGetComponent' && !(typeArgs && typeArgs.length) && e.args.length === 1 && e.args[0].k === 'refarg') {
        const a = e.args[0]; const ot = a.decl ? typeName(a.decl.type) : a.e ? this.typeOf(a.e) : null;
        if (ot && ot !== 'var') typeArgs = [{ n: ot }];
      }
      if (f.name === 'ToString' && !e.args.length && rt && this.enumRef(rt)) return `$enumStr(${this.enumRef(rt)}, ${this.expr(f.obj)})`;
      // LINQ Count(predicate) / Count() on a collection (List.Count is a property)
      if (f.name === 'Count' && !this.userMember(rt, 'Count')) return `$linqCount(${this.expr(f.obj)}${e.args.length ? ', ' + this.args(e.args) : ''})`;
      // FirstOrDefault() of numbers or bools is 0 / false when nothing matches
      if (/^(FirstOrDefault|LastOrDefault|SingleOrDefault|ElementAtOrDefault)$/.test(f.name)) {
        const el = elemTypeOf(rt); if (el && (isNum(el) || el === 'bool' || STRUCTS.has(el))) return `(${this.memberExpr(f, true)}(${this.args(e.args)}) ?? ${this.defaultValue(el)})`;
      }
      const ext = !tn && this.extensionFor(f);
      if (ext) {
        let rest = this.args(e.args); if (typeArgs && typeArgs.length) rest = [rest, ...typeArgs.map(t => this.typeExpr(t))].filter(Boolean).join(', ');
        return `${ext.cls}.${f.name}(${[this.expr(f.obj), rest].filter(Boolean).join(', ')})`;
      }
      // user overloaded instance/static methods: fine (dispatcher)
      callee = this.memberExpr(f, true);
      // Dictionary.TryGetValue etc. handled at runtime via refs
    } else callee = this.expr(f);
    let args = this.args(e.args);
    if (typeArgs && typeArgs.length) args = [args, ...typeArgs.map(t => this.typeExpr(t))].filter(Boolean).join(', ');
    return `${callee}(${args})`;
  }
  // string of a value; an enum value gives its name like in C# ("Hard", not 2)
  strOf(e, js) {
    const t = this.typeOf(e); const x = js || this.expr(e);
    const en = t && this.enumRef(t); if (en) return `$enumStr(${en}, ${x})`;
    return `$str(${x})`;
  }
  enumRef(t) {
    const b = baseOf(t); if (!b || !this.P.enums.has(b)) return null;
    for (const ci of this.P.classes.values()) if (ci.nestedEnums && ci.nestedEnums.has(b)) return `${ci.jsName}.${b}`;
    return b;
  }
  userMember(t, name) { for (let c = t ? this.P.classes.get(baseOf(t) || t) : null; c; c = c.baseName ? this.P.classes.get(c.baseName) : null) if (c.members.has(name)) return true; return false; }
  // obj.Name(...) is a call to an extension method when no instance member is called Name and an extension
  // method for the receiver's type (or for any type, when the receiver's type is not known) exists
  extensionFor(f) {
    const cands = this.P.ext.get(f.name); if (!cands || !cands.length) return null;
    const rt = this.typeOf(f.obj); const rb = rt ? (baseOf(rt) || rt) : null;
    if (rb) {
      for (let c = this.P.classes.get(rb); c; c = c.baseName ? this.P.classes.get(c.baseName) : null) { const m = c.members.get(f.name); if (m && !m.static) return null; }
      const chain = [rb]; for (let c = this.P.classes.get(rb); c; c = c.baseName ? this.P.classes.get(c.baseName) : null) { if (c.baseName) chain.push(c.baseName); chain.push(...(c.interfaces || [])); }
      const hit = cands.find(x => chain.includes(baseOf(x.thisType) || x.thisType) || (TYPE_ALIAS[rb] && TYPE_ALIAS[rb] === x.thisType));
      if (hit) return hit;
      return cands.find(x => x.thisType === 'object' || /^[A-Z]$/.test(x.thisType)) || null;
    }
    return cands.length === 1 ? cands[0] : null;
  }
  newExpr(e) {
    let t = e.type; const tn = t ? (TYPE_ALIAS[t.n] && !PRIM_RUNTIME[TYPE_ALIAS[t.n]] ? TYPE_ALIAS[t.n] : t.n) : null;
    let ctor;
    if (!t) ctor = 'Object';
    else if (PRIM_RUNTIME[tn]) return this.defaultValue(tn);
    else ctor = this.typeExpr({ ...t, n: tn });
    let s = `new ${ctor}(${this.args(e.args || [])})`;
    if (e.init && e.init.length) {
      if (e.init[0].kind === 'member') s = `$init(${s}, {${e.init.map(i => `${JSON.stringify(i.name)}: ${this.expr(i.v)}`).join(', ')}})`;
      else if (e.init[0].kind === 'index') s = `$coll(${s}, [${e.init.map(i => `[${this.expr(i.key)}, ${this.expr(i.v)}]`).join(', ')}], true)`;
      else s = `$coll(${s}, [${e.init.map(i => i.vals.length === 1 ? this.expr(i.vals[0]) : `[${i.vals.map(v => this.expr(v)).join(', ')}]`).join(', ')}])`;
    }
    return s;
  }
  copyIfStruct(e, declType) {
    const s = this.expr(e, declType);
    // C# implicit conversions between Unity structs: Vector2 v = transform.position; Color32 c = Color.red;
    if (declType && IMPLICIT_CONV[`${this.typeOf(e)}>${baseOf(declType) || declType}`]) return `${IMPLICIT_CONV[`${this.typeOf(e)}>${baseOf(declType) || declType}`]}(${s})`;
    if (e.k === 'id' || e.k === 'member' || e.k === 'index') {
      const t = this.typeOf(e);
      const b = baseOf(declType) || baseOf(t);
      if (b && (STRUCTS.has(b) || (this.P.classes.get(b) && this.P.classes.get(b).kind === 'struct'))) return `$cp(${s})`;
      if (!t && !declType) return `$cp(${s})`;
    }
    return s;
  }
  binExpr(e) {
    const op = e.op;
    if (op === '==' || op === '!=') {
      const lnull = e.l.k === 'lit' && e.l.type === 'null', rnull = e.r.k === 'lit' && e.r.type === 'null';
      if (lnull || rnull) { const x = this.expr(lnull ? e.r : e.l); return op === '==' ? `$isnull(${x})` : `!$isnull(${x})`; }
      const a = this.typeOf(e.l), b = this.typeOf(e.r);
      const simple = (t) => t && (isNum(t) || t === 'bool' || t === 'string' || this.P.enums.has(t));
      if (simple(a) || simple(b)) return `(${this.expr(e.l)} ${op}= ${this.expr(e.r)})`;
      return op === '==' ? `$eq(${this.expr(e.l)}, ${this.expr(e.r)})` : `!$eq(${this.expr(e.l)}, ${this.expr(e.r)})`;
    }
    if (op === '&&' || op === '||' || op === '<' || op === '>' || op === '<=' || op === '>=' || op === '??' || op === '<<' || op === '>>') {
      return `(${this.expr(e.l)} ${op} ${this.expr(e.r)})`;
    }
    const a = this.typeOf(e.l), b = this.typeOf(e.r);
    const L = this.expr(e.l), R = this.expr(e.r);
    if (op === '&' || op === '|' || op === '^') { if (a === 'bool' || b === 'bool') return `$bool(${L} ${op} ${R})`; return `(${L} ${op} ${R})`; }
    if (isNum(a) && isNum(b)) {
      if (op === '/' && isInt(a) && isInt(b)) return `$idiv(${L}, ${R})`;
      return `(${L} ${op} ${R})`;
    }
    if (op === '+') {
      if (a === 'string' || b === 'string') return `(${a === 'string' ? L : this.strOf(e.l, L)} + ${b === 'string' ? R : this.strOf(e.r, R)})`;
      return `$add(${L}, ${R})`;
    }
    const fn = { '-': '$sub', '*': '$mul', '/': '$div', '%': '$mod' }[op];
    if (fn) return `${fn}(${L}, ${R})`;
    this.err('CS0019', `Operator '${op}' is not supported`, e);
  }
  lvalue(e) {
    if (e.k === 'id') { const l = this.lookupLocal(e.name); if (l) return l.kind === 'ref' ? `${this.jsName(e.name)}.v` : this.jsName(e.name); return this.idExpr(e, true); }
    if (e.k === 'member') return this.memberExpr(e, true);
    if (e.k === 'index') return this.expr(e);
    if (e.k === 'paren') return this.lvalue(e.e);
    if (e.k === 'tuple') return '[' + e.items.map(x => this.lvalue(x)).join(', ') + ']';
    this.err('CS0131', 'The left-hand side of an assignment must be a variable, property or indexer', e);
  }
  checkStructAssign(l) {
    // CS1612: transform.position.x = 5 -> cannot modify the return value of a property
    if (l.k === 'member' && l.obj.k === 'member' && STRUCT_PROPS.has(l.obj.name)) {
      const holder = this.typeOf(l.obj.obj);
      const uc = holder && this.P.classes.get(baseOf(holder));
      const isUserField = uc ? (() => { const cm = this.classMember(uc, l.obj.name); return cm && cm.m.kind === 'field'; })() : false;
      if (!isUserField && !(l.obj.obj.k === 'this' && this.cls && this.classMember(this.cls, l.obj.name))) {
        const owner = baseOf(holder) || 'Transform';
        this.err('CS1612', `Cannot modify the return value of '${owner}.${l.obj.name}' because it is not a variable`, l);
      }
    }
  }
  assignExpr(e) {
    const { op, l, r } = e;
    this.checkStructAssign(l);
    const lt = this.typeOf(l);
    if (l.k === 'index') {
      const ot = this.typeOf(l.obj); const b = baseOf(ot);
      const native = b === 'Array' || (ot && /^List</.test(ot));
      if (!native) {
        const o = this.expr(l.obj), k = this.expr(l.args[0]);
        if (op === '=') return `$si(${o}, ${k}, ${this.copyIfStruct(r, lt)})`;
        const bop = op.slice(0, -1);
        return `$si(${o}, ${k}, ${this.binExpr({ k: 'bin', op: bop, l: { k: 'raw', code: `$gi(${o}, ${k})`, type: lt }, r })})`;
      }
    }
    const tgt = this.lvalue(l);
    if (op === '=') {
      if (r.k === 'arrayinit') return `${tgt} = ${this.arrayInit(r, lt)}`;
      return `${tgt} = ${this.copyIfStruct(r, lt)}`;
    }
    if (op === '??=') return `${tgt} ??= ${this.expr(r)}`;
    const rt = this.typeOf(r);
    const isDelegate = (lt && /^(Action|Func|UnityAction|EventHandler|Predicate)/.test(lt)) || this.P.delegates.has(baseOf(lt)) || (this.isEventTarget(l)) || r.k === 'lambda' || (r.k === 'id' && this.cls && (this.classMember(this.cls, r.name) || {}).m?.kind === 'method');
    if ((op === '+=' || op === '-=') && isDelegate && lt !== 'string' && !isNum(lt)) return `${tgt} = ${op === '+=' ? '$dadd' : '$drem'}(${tgt}, ${this.expr(r)})`;
    const bop = op.slice(0, -1);
    if (isNum(lt) && isNum(rt)) {
      if (bop === '/' && isInt(lt) && isInt(rt)) return `${tgt} = $idiv(${tgt}, ${this.expr(r)})`;
      if (isInt(lt) && !isInt(rt) && bop !== '/') return `${tgt} = $int(${tgt} ${bop} ${this.expr(r)})`;
      return `${tgt} ${op} ${this.expr(r)}`;
    }
    if (lt === 'string' && bop === '+') return `${tgt} += ${rt === 'string' ? this.expr(r) : `$str(${this.expr(r)})`}`;
    if (isInt(lt) && rt === null) return `${tgt} = $int(${this.binExpr({ k: 'bin', op: bop, l: { k: 'raw', code: tgt, type: lt }, r })})`;
    return `${tgt} = ${this.binExpr({ k: 'bin', op: bop, l: { k: 'raw', code: tgt, type: lt }, r })}`;
  }
  isEventTarget(l) {
    const name = l.k === 'id' ? l.name : l.k === 'member' ? l.name : null;
    if (!name) return false;
    if (l.k === 'id' && this.cls) { const cm = this.classMember(this.cls, name); return cm && cm.m.isEvent; }
    if (l.k === 'member') { const ot = this.typeOf(l.obj); const uc = ot && this.P.classes.get(baseOf(ot)); if (uc) { const cm = this.classMember(uc, name); return cm && cm.m.isEvent; } const tn = this.typeRefName(l.obj); const sc = tn && this.P.classes.get(tn); if (sc) { const cm = this.classMember(sc, name); return cm && cm.m.isEvent; } }
    return false;
  }

  /* ---- statements ---- */
  stmtExpr(e) { return this.expr(e); }
  flushPending() { const p = this.pending; this.pending = []; return p; }
  emitWithPending(code, line) { const p = this.flushPending(); for (const d of p) this.emit(d, line); this.emit(code, line); }
  blockBody(b) {
    // hoist local functions so they can be called before their declaration (like C#)
    for (const s of b.body) if (s.k === 'localfunc') this.declare(s.name, typeName(s.ret), 'func');
    for (const s of b.body) if (s.k === 'localfunc') this.stmt(s);
    for (const s of b.body) if (s.k !== 'localfunc') this.stmt(s);
  }
  stmt(s) {
    switch (s.k) {
      case 'block': this.emit('{', s.line); this.ind++; this.pushScope(); this.blockBody(s); this.popScope(); this.ind--; this.emit('}'); return;
      case 'empty': return;
      case 'expr': { const c = this.stmtExpr(s.e); this.emitWithPending(c + ';', s.line); return; }
      case 'local': {
        const t = typeName(s.type);
        const parts = s.decls.map(d => {
          let init;
          if (d.init) init = d.init.k === 'arrayinit' ? this.arrayInit(d.init, t) : this.copyIfStruct(d.init, t);
          const it = t || (d.init ? this.typeOf(d.init) : null);
          this.declare(d.name, it, 'local', !!(s.type && s.type.q));
          return `${this.jsName(d.name)}${init !== undefined ? ' = ' + init : (t ? ' = ' + this.defaultValue(t) : '')}`;
        });
        this.emitWithPending(`let ${parts.join(', ')};`, s.line); return;
      }
      case 'if': {
        const c = this.expr(s.c);
        this.emitWithPending(`if (${c}) {`, s.line); this.ind++; this.pushScope(); this.inner(s.t); this.popScope(); this.ind--;
        let f = s.f;
        while (f && f.k === 'if') {
          const saveOut = this.out.length; const c2 = this.expr(f.c); const pend = this.flushPending();
          if (pend.length) { this.emit('} else {'); this.ind++; for (const d of pend) this.emit(d, f.line); this.emit(`if (${c2}) {`, f.line); this.ind++; this.pushScope(); this.inner(f.t); this.popScope(); this.ind--; if (f.f) { this.emit('} else {'); this.ind++; this.pushScope(); this.inner(f.f); this.popScope(); this.ind--; } this.emit('}'); this.ind--; this.emit('}'); return; }
          this.emit(`} else if (${c2}) {`, f.line); this.ind++; this.pushScope(); this.inner(f.t); this.popScope(); this.ind--; f = f.f;
        }
        if (f) { this.emit('} else {'); this.ind++; this.pushScope(); this.inner(f); this.popScope(); this.ind--; }
        this.emit('}'); return;
      }
      case 'while': { const c = this.expr(s.c); const p = this.flushPending(); if (p.length) { for (const d of p) this.emit(d, s.line); this.emit(`while (true) {`, s.line); this.ind++; this.emit(`if (!(${this.expr(s.c)})) break;`, s.line); this.flushPending(); } else { this.emit(`while (${c}) {`, s.line); this.ind++; } this.pushScope(); this.inner(s.body); this.popScope(); this.ind--; this.emit('}'); return; }
      case 'do': { this.emit('do {', s.line); this.ind++; this.pushScope(); this.inner(s.body); this.popScope(); this.ind--; const c = this.expr(s.c); this.emitWithPending(`} while (${c});`, s.line); return; }
      case 'for': {
        this.pushScope();
        let init = '';
        if (s.init) {
          if (s.init.k === 'local') { const t = typeName(s.init.type); init = 'let ' + s.init.decls.map(d => { const v = d.init ? this.copyIfStruct(d.init, t) : this.defaultValue(t); this.declare(d.name, t || (d.init ? this.typeOf(d.init) : null)); return `${this.jsName(d.name)} = ${v}`; }).join(', '); }
          else init = s.init.es.map(x => this.expr(x)).join(', ');
        }
        const cond = s.cond ? this.expr(s.cond) : '';
        const iter = s.iter.map(x => this.expr(x)).join(', ');
        this.emitWithPending(`for (${init}; ${cond}; ${iter}) {`, s.line); this.ind++; this.pushScope(); this.inner(s.body); this.popScope(); this.ind--; this.emit('}'); this.popScope(); return;
      }
      case 'foreach': {
        const coll = this.expr(s.e); const ct = this.typeOf(s.e);
        let et = typeName(s.type) || elemOf(ct);
        if (et === 'KeyValuePair' || /^KeyValuePair/.test(et || '')) et = null;
        this.pushScope(); this.declare(s.name, et);
        this.emitWithPending(`for (const ${this.jsName(s.name)} of $iter(${coll})) {`, s.line); this.ind++; this.pushScope(); this.inner(s.body); this.popScope(); this.ind--; this.emit('}'); this.popScope(); return;
      }
      case 'return': {
        if (this.iterMethod && s.e) this.err('CS1622', 'Cannot return a value from an iterator. Use the yield return statement to return a value, or yield break to end the iteration.', s);
        if (!s.e) { this.emit('return;', s.line); return; }
        const c = this.copyIfStruct(s.e, this.retType); this.emitWithPending(`return ${c};`, s.line); return;
      }
      case 'break': this.emit('break;', s.line); return;
      case 'continue': this.emit('continue;', s.line); return;
      case 'throw': this.emitWithPending(s.e ? `throw ${this.expr(s.e)};` : 'throw $e;', s.line); return;
      case 'yield': if (!this.iterMethod) this.err('CS1624', `The body of '${this.method ? this.method.name : ''}' cannot be an iterator block because 'void' is not an iterator interface type`, s); this.emitWithPending(`yield ${this.expr(s.e)};`, s.line); return;
      case 'yieldBreak': this.emit('return;', s.line); return;
      case 'try': {
        this.emit('try {', s.line); this.ind++; this.pushScope(); this.blockBody(s.block); this.popScope(); this.ind--;
        if (s.catches.length) {
          this.emit('} catch ($e) {'); this.ind++;
          s.catches.forEach((c, i) => {
            const cond = !c.type || /^(Exception|System\.Exception)$/.test(c.type.n) ? 'true' : `$exIs($e, ${JSON.stringify(c.type.n)})`;
            this.emit(`${i ? '} else ' : ''}if (${cond}) {`); this.ind++;
            this.pushScope(); if (c.name) { this.declare(c.name, typeName(c.type)); this.emit(`const ${this.jsName(c.name)} = $wrapEx($e);`); } this.blockBody(c.block); this.popScope(); this.ind--;
          });
          this.emit('} else { throw $e; }'); this.ind--;
        }
        if (s.fin) { this.emit('} finally {'); this.ind++; this.pushScope(); this.blockBody(s.fin); this.popScope(); this.ind--; }
        this.emit('}'); return;
      }
      case 'switch': {
        this.emitWithPending(`switch (${this.expr(s.e)}) {`, s.line); this.ind++;
        for (const sec of s.sections) {
          for (const lb of sec.labels) this.emit(lb === null ? 'default:' : `case ${this.expr(lb)}:`, lb && lb.line);
          this.ind++; this.emit('{'); this.ind++; this.pushScope(); this.blockBody({ body: sec.body }); this.popScope(); this.ind--; this.emit('}'); this.ind--;
        }
        this.ind--; this.emit('}'); return;
      }
      case 'localfunc': {
        const iter = /^(IEnumerator|IEnumerable)/.test(s.ret.n);
        this.pushScope();
        const ps = this.params(s.params);
        const savedIter = this.iterMethod, savedRet = this.retType; this.iterMethod = iter; this.retType = typeName(s.ret);
        if (iter) this.emit(`const ${this.jsName(s.name)} = (function* (${ps}) {`, s.line); else this.emit(`const ${this.jsName(s.name)} = (${ps}) => {`, s.line);
        this.ind++; this.paramPrologue(s.params);
        if (s.exprBody) this.emit(`return ${this.expr(s.exprBody)};`, s.line); else this.blockBody(s.body);
        this.ind--; this.emit(iter ? '}).bind(this);' : '};');
        this.iterMethod = savedIter; this.retType = savedRet;
        this.popScope(); return;
      }
    }
    this.err('CS1525', `Unsupported statement (${s.k})`, s);
  }
  inner(s) { if (s.k === 'block') this.blockBody(s); else this.stmt(s); }
  params(ps) {
    return ps.map(p => {
      const t = typeName(p.type);
      this.declare(p.name, p.mode === 'params' ? (t || null) : t, p.mode === 'out' || p.mode === 'ref' ? 'ref' : 'local', !!(p.type && p.type.q));
      const n = this.jsName(p.name);
      if (p.mode === 'params') return '...' + n;
      if (p.def) return `${n} = ${this.expr(p.def, t)}`;
      return n;
    }).join(', ');
  }
  paramPrologue(ps) {
    // struct parameters are copied on entry (value semantics)
    for (const p of ps) { const t = typeName(p.type); if (!p.mode && STRUCTS.has(baseOf(t)) && p.type.r === 0) this.emit(`${this.jsName(p.name)} = $cp(${this.jsName(p.name)});`); }
  }

  /* ---- declarations ---- */
  genEnum(en, owner) {
    let next = 0; const entries = [];
    for (const m of en.members) {
      let v;
      if (m.value) { this.scopes = [new Map(Object.entries(Object.fromEntries(entries.map(([k]) => [k, { type: 'int', kind: 'local' }]))))]; v = this.expr(m.value); const num = Number(v); next = Number.isFinite(num) ? num + 1 : next + 1; }
      else { v = String(next); next++; }
      entries.push([m.name, v]);
    }
    const body = `$enum(${JSON.stringify(en.name)}, {${entries.map(([k, v]) => `${JSON.stringify(k)}: ${v}`).join(', ')}})`;
    if (owner) this.emit(`${owner}.${en.name} = ${body};`, en.line);
    else this.emit(`const ${en.name} = ${body};`, en.line);
  }
  genClass(ci) {
    const c = ci.decl; this.cls = ci; this.file = ci.file;
    const ext = ci.baseName ? ` extends ${this.P.classes.has(ci.baseName) ? this.P.classes.get(ci.baseName).jsName : ci.baseName}` : '';
    this.emit(`class ${ci.jsName}${ext} {`, c.line); this.ind++;
    // constructor: field initialisers + user ctor
    const instFields = c.members.filter(m => (m.k === 'field' && !m.mods.has('static') && !m.mods.has('const')) || (m.k === 'prop' && !m.mods.has('static') && isAutoProp(m)));
    const ctors = c.members.filter(m => m.k === 'ctor' && !m.mods.has('static'));
    const genFieldInits = () => {
      this.scopes = [new Map()];
      for (const f of instFields) {
        const t = typeName(f.type);
        if (f.k === 'field') for (const d of f.decls) this.emit(`this.${d.name} = ${d.init ? (d.init.k === 'arrayinit' ? this.arrayInit(d.init, t) : this.copyIfStruct(d.init, t)) : (this.unitySerialized(ci, f) && this.serializedDefault(t, ci)) || this.defaultValue(t)};`, d.line);
        else this.emit(`this.${f.name} = ${f.init ? this.expr(f.init, t) : this.defaultValue(t)};`, f.line);
      }
      if (this.pending.length) this.err('CS0236', 'A field initializer cannot declare variables', c);
    };
    if (ctors.length <= 1) {
      const ct = ctors[0];
      this.scopes = [new Map()];
      const ps = ct ? this.params(ct.params) : (ci.baseName ? '...$a' : '');
      this.emit(`constructor(${ps}) {`, ct ? ct.line : c.line); this.ind++;
      if (ci.baseName) {
        if (ct && ct.init && ct.init.which === 'base') this.emit(`super(${this.args(ct.init.args)});`, ct.line);
        else if (ct) this.emit('super();'); else this.emit('super(...$a);');
      }
      const saveScopes = this.scopes; genFieldInits(); this.scopes = saveScopes;
      if (ct && ct.body) { this.method = ct; this.retType = null; this.iterMethod = false; this.paramPrologue(ct.params); this.blockBody(ct.body); }
      this.ind--; this.emit('}');
    } else {
      this.emit('constructor(...$a) {', c.line); this.ind++;
      if (ci.baseName) this.emit('super();');
      genFieldInits();
      this.emit('const $n = $a.length;');
      ctors.forEach((ct, i) => { this.emit(`${i ? 'else ' : ''}if ($n === ${ct.params.length}${ct.params.length ? ` && $argsMatch($a, ${JSON.stringify(ct.params.map(p => typeName(p.type)))})` : ''}) this.$ctor${i}(...$a);`); });
      this.emit(`else this.$ctor${ctors.length - 1}(...$a);`);
      this.ind--; this.emit('}');
      ctors.forEach((ct, i) => {
        this.scopes = [new Map()]; this.method = ct; this.iterMethod = false; this.retType = null;
        this.emit(`$ctor${i}(${this.params(ct.params)}) {`, ct.line); this.ind++;
        if (ct.init && ct.init.which === 'this') { const target = ctors.findIndex(o => o !== ct && o.params.length === ct.init.args.length); this.emit(`this.$ctor${target}(${this.args(ct.init.args)});`, ct.line); }
        this.paramPrologue(ct.params);
        if (ct.body) this.blockBody(ct.body);
        this.ind--; this.emit('}');
      });
    }
    // methods (with overload dispatch)
    const methods = c.members.filter(m => m.k === 'method' && (m.body || m.exprBody));
    const groups = new Map();
    for (const m of methods) { const key = (m.mods.has('static') ? 'static ' : '') + m.name; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(m); }
    for (const [key, ms] of groups) {
      if (ms.length === 1) this.genMethod(ms[0], ms[0].name);
      else {
        const isStatic = ms[0].mods.has('static');
        ms.forEach((m, i) => this.genMethod(m, `${m.name}$${i}`));
        this.emit(`${isStatic ? 'static ' : ''}${ms[0].name}(...$a) {`, ms[0].line); this.ind++;
        const sorted = ms.map((m, i) => ({ m, i })).sort((a, b) => b.m.params.length - a.m.params.length);
        for (const { m, i } of sorted) {
          const req = m.params.filter(p => !p.def && p.mode !== 'params').length;
          const types = m.params.map(p => typeName(p.type));
          this.emit(`if ($a.length >= ${req} && $a.length <= ${m.params.some(p => p.mode === 'params') ? 999 : m.params.length} && $argsMatch($a, ${JSON.stringify(types)})) return this.${m.name}$${i}(...$a);`);
        }
        this.emit(`return this.${ms[0].name}$0(...$a);`);
        this.ind--; this.emit('}');
      }
    }
    // properties
    for (const p of c.members.filter(m => m.k === 'prop' && !isAutoProp(m))) {
      const st = p.mods.has('static') ? 'static ' : '';
      this.staticCtx = !!st;
      const t = typeName(p.type);
      if (p.acc.get) {
        this.scopes = [new Map()]; this.method = p; this.retType = t; this.iterMethod = false;
        this.emit(`${st}get ${p.name}() {`, p.line); this.ind++;
        if (p.acc.get.expr) this.emitWithPending(`return ${this.copyIfStruct(p.acc.get.expr, t)};`, p.line);
        else if (p.acc.get.body) this.blockBody(p.acc.get.body);
        else this.emit(`return this.$${p.name};`);
        this.ind--; this.emit('}');
      }
      if (p.acc.set) {
        this.scopes = [new Map([['value', { type: t, kind: 'local' }]])]; this.inSetter = true; this.iterMethod = false;
        this.emit(`${st}set ${p.name}(value) {`, p.line); this.ind++;
        if (p.acc.set.expr) this.emitWithPending(this.expr(p.acc.set.expr) + ';', p.line);
        else if (p.acc.set.body) this.blockBody(p.acc.set.body);
        else this.emit(`this.$${p.name} = value;`);
        this.ind--; this.emit('}'); this.inSetter = false;
      }
      this.staticCtx = false;
    }
    // operators -> static op_X
    const OPN = { '+': 'op_Addition', '-': 'op_Subtraction', '*': 'op_Multiply', '/': 'op_Division', '%': 'op_Modulus', '==': 'op_Equality', '!=': 'op_Inequality', '<': 'op_LessThan', '>': 'op_GreaterThan', '<=': 'op_LessThanOrEqual', '>=': 'op_GreaterThanOrEqual', '!': 'op_LogicalNot', '++': 'op_Increment', '--': 'op_Decrement' };
    for (const o of c.members.filter(m => m.k === 'operator')) {
      const name = o.op === '-' && o.params.length === 1 ? 'op_UnaryNegation' : OPN[o.op];
      if (!name) continue;
      this.scopes = [new Map()]; this.staticCtx = true; this.retType = typeName(o.type); this.iterMethod = false;
      this.emit(`static ${name}(${this.params(o.params)}) {`, o.line); this.ind++; this.blockBody(o.body); this.ind--; this.emit('}');
      this.staticCtx = false;
    }
    if (ci.kind === 'struct') this.emit(`clone() { return $structClone(this); }`); // 'Object' is UnityEngine.Object in scripts
    this.ind--; this.emit('}', c.line);
    if (ci.kind === 'struct') this.emit(`${ci.jsName}.prototype.$struct = true;`);
    // static fields, consts, auto static props
    for (const f of c.members) {
      if (f.k === 'field' && (f.mods.has('static') || f.mods.has('const'))) {
        const t = typeName(f.type);
        for (const d of f.decls) { this.scopes = [new Map()]; this.staticCtx = true; this.emit(`${ci.jsName}.${d.name} = ${d.init ? (d.init.k === 'arrayinit' ? this.arrayInit(d.init, t) : this.expr(d.init, t)) : this.defaultValue(t)};`, d.line); this.staticCtx = false; }
      }
      if (f.k === 'prop' && f.mods.has('static') && isAutoProp(f)) { this.scopes = [new Map()]; this.staticCtx = true; this.emit(`${ci.jsName}.${f.name} = ${f.init ? this.expr(f.init) : this.defaultValue(typeName(f.type))};`, f.line); this.staticCtx = false; }
      if (f.k === 'enum') this.genEnum(f, ci.jsName);
    }
    const sctor = c.members.find(m => m.k === 'ctor' && m.mods.has('static'));
    if (sctor && sctor.body) { this.scopes = [new Map()]; this.staticCtx = true; this.emit('(() => {', sctor.line); this.ind++; this.blockBody(sctor.body); this.ind--; this.emit('})();'); this.staticCtx = false; }
    this.emit(`${ci.jsName}.$meta = ${JSON.stringify(ci.meta)};`);
    if (ci.interfaces.length) this.emit(`$implements(${ci.jsName}, [${ci.interfaces.map(i => JSON.stringify(i)).join(', ')}]);`);
    this.cls = null;
  }
  genMethod(m, jsName) {
    this.scopes = [new Map()]; this.method = m;
    const isStatic = m.mods.has('static'); this.staticCtx = isStatic;
    const iter = /^(IEnumerator|IEnumerable)$/.test(m.ret.n);
    this.iterMethod = iter; this.retType = typeName(m.ret);
    const ps = this.params(m.params);
    this.emit(`${isStatic ? 'static ' : ''}${iter ? '*' : ''}${jsName}(${ps}) {`, m.line); this.ind++;
    this.paramPrologue(m.params);
    if (m.exprBody) { const c = m.ret.n === 'void' ? this.expr(m.exprBody) + ';' : `return ${this.copyIfStruct(m.exprBody, this.retType)};`; this.emitWithPending(c, m.line); }
    else this.blockBody(m.body);
    this.ind--; this.emit('}');
    this.staticCtx = false; this.method = null;
  }
}
function isAutoProp(p) { return p.acc && p.acc.get && p.acc.get.auto && (!p.acc.set || p.acc.set.auto); }
function memberChain(e) { const parts = []; while (e.k === 'member') { if (e.nullCond || e.typeArgs) return null; parts.unshift(e.name); e = e.obj; } if (e.k !== 'id' || e.typeArgs) return null; parts.unshift(e.name); return parts; }

/* ----------------------------------------------------------------------------- inspector metadata */
export function nicify(name) {
  let n = name.replace(/^m_/, '').replace(/^_+/, '').replace(/^k(?=[A-Z])/, '');
  n = n.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/_/g, ' ');
  return n.charAt(0).toUpperCase() + n.slice(1);
}
function attrArg(a, i) { const x = a.args[i]; if (!x) return null; if (x.k === 'lit') return x.type === 'string' ? x.v : Number(x.v); if (x.k === 'unary' && x.op === '-' && x.e.k === 'lit') return -Number(x.e.v); return null; }
function buildMeta(P, ci) {
  const fields = [];
  const serializable = ci.isMono || ci.decl.attrs.some(a => a.name === 'Serializable') || ci.kind === 'struct';
  let pendingHeader = null;
  for (const m of ci.decl.members) {
    if (m.k !== 'field' && !(m.k === 'prop' && m.attrs.some(a => a.name === 'SerializeField'))) continue;
    const attrs = m.attrs;
    const has = (n) => attrs.find(a => a.name === n);
    for (const h of attrs.filter(a => a.name === 'Header')) pendingHeader = attrArg(h, 0);
    if (m.k === 'field' && (m.mods.has('static') || m.mods.has('const') || m.mods.has('readonly') || m.isEvent)) continue;
    const isPublic = m.mods.has('public');
    if (!(isPublic || has('SerializeField')) || has('NonSerialized')) continue;
    const t = typeName(m.type); if (!t) continue;
    const names = m.k === 'field' ? m.decls.map(d => d.name) : [m.name];
    for (const name of names) {
      const f = { name, type: t, label: nicify(name) };
      if (has('HideInInspector')) f.hidden = true;
      const r = has('Range'); if (r) f.range = [attrArg(r, 0), attrArg(r, 1)];
      const mn = has('Min'); if (mn) f.min = attrArg(mn, 0);
      const tt = has('Tooltip'); if (tt) f.tooltip = attrArg(tt, 0);
      if (has('TextArea') || has('Multiline')) f.multiline = true;
      if (has('Space')) f.space = true;
      if (pendingHeader) { f.header = pendingHeader; pendingHeader = null; }
      const et = baseOf(elemOf(t) || t);
      const en = P.enums.get(et) || (ci.nestedEnums && ci.nestedEnums.get(et));
      if (en) f.enumValues = en;
      fields.push(f);
    }
  }
  const req = ci.decl.attrs.filter(a => a.name === 'RequireComponent').flatMap(a => a.args.filter(x => x.k === 'typeof').map(x => TYPE_ALIAS[x.type.n] || x.type.n));
  const methods = ci.decl.members.filter(m => m.k === 'method' && m.mods.has('public') && !m.mods.has('static') && m.params.length <= 1).map(m => m.name);
  return { name: ci.name, base: ci.baseName, mono: ci.isMono, serializable, kind: ci.kind, fields, require: req, file: ci.file, publicMethods: methods, disallowMultiple: ci.decl.attrs.some(a => a.name === 'DisallowMultipleComponent') };
}

/* ----------------------------------------------------------------------------- project compile */
/* ----------------------------------------------------------------------------- preprocessor */
// Scripting define symbols, like Unity's Player Settings > Scripting Define Symbols for Android.
export const DEFINE_SYMBOLS = ['UNITY_ANDROID', 'UNITY_5_3_OR_NEWER', 'UNITY_2017_1_OR_NEWER', 'UNITY_2018_1_OR_NEWER', 'UNITY_2019_1_OR_NEWER',
  'UNITY_2020_1_OR_NEWER', 'UNITY_2021_1_OR_NEWER', 'UNITY_2022_1_OR_NEWER', 'UNITY_2022_3_OR_NEWER', 'UNITY_2023_1_OR_NEWER', 'UNITY_6000_0_OR_NEWER',
  'ENABLE_LEGACY_INPUT_MANAGER', 'CSHARP_7_3_OR_NEWER', 'NET_STANDARD_2_1', 'NET_STANDARD', 'PLATFORM_ANDROID', 'GRAVITY_GAME_MAKER'];
// #if / #elif / #else / #endif / #define / #undef / #region / #pragma / #error / #warning.
// Lines that are compiled out become blank so error line numbers stay right.
export function preprocess(src, symbols = DEFINE_SYMBOLS) {
  const defs = new Set(symbols); const lines = String(src).split('\n'); const stack = []; // {parentOn, taken, on}
  const active = () => stack.every(f => f.on);
  const evalCond = (expr, ln) => {
    const toks = expr.replace(/\/\/.*$/, '').match(/&&|\|\||==|!=|[()!]|[A-Za-z_][A-Za-z0-9_]*/g) || []; let i = 0;
    const prim = () => { const t = toks[i++]; if (t === '!') return !prim(); if (t === '(') { const v = or(); i++; return v; } if (t === 'true') return true; if (t === 'false') return false; if (t === undefined) throw new CompileError('CS1517', 'Invalid preprocessor expression', ln, 1); return defs.has(t); };
    const eq = () => { let v = prim(); while (toks[i] === '==' || toks[i] === '!=') { const o = toks[i++]; const r = prim(); v = o === '==' ? v === r : v !== r; } return v; };
    const and = () => { let v = eq(); while (toks[i] === '&&') { i++; const r = eq(); v = v && r; } return v; };
    const or = () => { let v = and(); while (toks[i] === '||') { i++; const r = and(); v = v || r; } return v; };
    return or();
  };
  for (let n = 0; n < lines.length; n++) {
    const m = /^\s*#\s*(\w+)\s*(.*)$/.exec(lines[n]);
    if (!m) { if (!active()) lines[n] = ''; continue; }
    const d = m[1], arg = m[2].trim(); const ln = n + 1; lines[n] = '';
    if (d === 'if') { const parentOn = active(); const v = parentOn && evalCond(arg, ln); stack.push({ parentOn, taken: v, on: v }); }
    else if (d === 'elif') { const f = stack[stack.length - 1]; if (!f) throw new CompileError('CS1028', 'Unexpected preprocessor directive', ln, 1); const v = f.parentOn && !f.taken && evalCond(arg, ln); f.on = v; if (v) f.taken = true; }
    else if (d === 'else') { const f = stack[stack.length - 1]; if (!f) throw new CompileError('CS1028', 'Unexpected preprocessor directive', ln, 1); f.on = f.parentOn && !f.taken; f.taken = true; }
    else if (d === 'endif') { if (!stack.length) throw new CompileError('CS1028', 'Unexpected preprocessor directive', ln, 1); stack.pop(); }
    else if (!active()) continue;
    else if (d === 'define') defs.add(arg.split(/\s/)[0]);
    else if (d === 'undef') defs.delete(arg.split(/\s/)[0]);
    else if (d === 'error') throw new CompileError('CS1029', '#error: ' + arg, ln, 1);
    // region, endregion, pragma, warning, nullable, line: ignored
  }
  if (stack.length) throw new CompileError('CS1027', '#endif directive expected', lines.length, 1);
  return lines.join('\n');
}

export function compileProject(files, opts = {}) {
  const errors = [], warnings = [];
  const P = { classes: new Map(), enums: new Map(), delegates: new Set(), ext: new Map(), globals: opts.globals ? new Set(opts.globals) : null };
  const parsed = [];
  for (const f of files) {
    try {
      const toks = lex(preprocess(f.source, opts.defines || DEFINE_SYMBOLS));
      const types = new Parser(toks).parseFile();
      parsed.push({ file: f.path, types });
    } catch (e) {
      if (e instanceof CompileError) errors.push({ file: f.path, line: e.line, col: e.col, code: e.code, message: e.message });
      else errors.push({ file: f.path, line: 0, col: 0, code: 'CS0000', message: 'Internal compiler error: ' + e.message });
    }
  }
  // collect declarations
  const registerClass = (d, file, outer) => {
    if (P.classes.has(d.name)) { errors.push({ file, line: d.line, col: d.col || 0, code: 'CS0101', message: `The namespace '<global namespace>' already contains a definition for '${d.name}'` }); return; }
    const ci = { name: d.name, jsName: d.name, decl: d, file, kind: d.kind, members: new Map(), nested: new Set(), nestedEnums: new Map(), outer, generics: d.generics };
    ci.bases = d.bases.map(b => TYPE_ALIAS[b.n] || b.n);
    for (const m of d.members) {
      if (m.k === 'field') for (const dd of m.decls) ci.members.set(dd.name, { kind: 'field', type: typeName(m.type), static: m.mods.has('static') || m.mods.has('const'), isEvent: m.isEvent, nullable: !!(m.type && m.type.q) });
      else if (m.k === 'prop') ci.members.set(m.name, { kind: 'prop', type: typeName(m.type), static: m.mods.has('static'), nullable: !!(m.type && m.type.q) });
      else if (m.k === 'method') {
        const prev = ci.members.get(m.name); ci.members.set(m.name, { kind: 'method', type: typeName(m.ret), static: m.mods.has('static'), overloads: (prev ? prev.overloads : 0) + 1 });
        // extension method: static method whose first parameter has 'this'  (static int Twice(this int x))
        if (m.mods.has('static') && m.params && m.params[0] && m.params[0].isThis) { if (!P.ext.has(m.name)) P.ext.set(m.name, []); P.ext.get(m.name).push({ cls: d.name, thisType: typeName(m.params[0].type) }); }
      }
      else if (m.k === 'class') { ci.nested.add(m.name); registerClass(m, file, ci); }
      else if (m.k === 'enum') { ci.nested.add(m.name); ci.nestedEnums.set(m.name, m.members.map(x => x.name)); P.enums.set(m.name, m.members.map(x => x.name)); }
      else if (m.k === 'delegate') P.delegates.add(m.name);
    }
    P.classes.set(d.name, ci);
  };
  for (const pf of parsed) for (const d of pf.types) {
    if (d.k === 'class') registerClass(d, pf.file, null);
    else if (d.k === 'enum') P.enums.set(d.name, d.members.map(m => m.name));
    else if (d.k === 'delegate') P.delegates.add(d.name);
  }
  for (const ci of P.classes.values()) {
    ci.interfaces = [];
    ci.baseName = null;
    for (const b of ci.bases) {
      const uc = P.classes.get(b);
      if (uc) { if (uc.kind === 'interface') ci.interfaces.push(b); else if (!ci.baseName) ci.baseName = b; }
      else if (/^I[A-Z]/.test(b)) { /* external interface (IPointerClickHandler...) */ ci.interfaces.push(b); }
      else if (!ci.baseName) ci.baseName = b;
    }
    if (ci.kind === 'struct' || ci.kind === 'interface') ci.baseName = null;
  }
  for (const ci of P.classes.values()) {
    let c = ci, guard = 0; ci.isMono = false;
    while (c && guard++ < 50) { if (c.baseName === 'MonoBehaviour' || c.baseName === 'StateMachineBehaviour') { ci.isMono = true; break; } c = P.classes.get(c.baseName); }
    if (ci.baseName && !P.classes.has(ci.baseName) && P.globals && !P.globals.has(ci.baseName)) errors.push({ file: ci.file, line: ci.decl.line, col: ci.decl.col || 0, code: 'CS0246', message: `The type or namespace name '${ci.baseName}' could not be found (are you missing a using directive or an assembly reference?)` });
  }
  // nested classes: expose as Outer.Inner too
  // order classes so base classes come first
  const ordered = []; const seen = new Set();
  const visit = (ci) => { if (seen.has(ci.name)) return; seen.add(ci.name); const b = P.classes.get(ci.baseName); if (b) visit(b); ordered.push(ci); };
  for (const ci of P.classes.values()) visit(ci);
  for (const ci of ordered) ci.meta = buildMeta(P, ci);

  const g = new Gen(P);
  // top-level enums first
  for (const pf of parsed) for (const d of pf.types) if (d.k === 'enum') { g.file = pf.file; try { g.genEnum(d); } catch (e) { pushErr(e, pf.file); } }
  function pushErr(e, file) { if (e instanceof CompileError) errors.push({ file, line: e.line, col: e.col, code: e.code, message: e.message }); else errors.push({ file, line: 0, col: 0, code: 'CS0000', message: 'Internal compiler error: ' + e.message + (e.stack ? ' ' + e.stack.split('\n')[1] : '') }); }
  for (const ci of ordered) if (ci.kind === 'interface') { g.file = ci.file; g.emit(`const ${ci.jsName} = $interface(${JSON.stringify(ci.name)});`, ci.decl.line); }
  for (const ci of ordered) {
    if (ci.kind === 'interface') continue;
    const start = g.out.length;
    try { g.pending = []; g.genClass(ci); }
    catch (e) { g.out.length = start; g.lineMap.length = start; g.ind = 0; pushErr(e, ci.file); }
  }
  for (const ci of ordered) if (ci.outer && ci.kind !== 'interface') g.emit(`${ci.outer.jsName}.${ci.name} = ${ci.jsName};`);
  // Unity's rule: a MonoBehaviour must live in a file with the same name.
  for (const ci of ordered) if (ci.isMono && !ci.outer) {
    const base = ci.file.split('/').pop().replace(/\.cs$/, '');
    if (base !== ci.name && ![...P.classes.values()].some(o => o.isMono && o.name === base)) warnings.push({ file: ci.file, line: ci.decl.line, col: 0, code: 'UM0001', message: `The class '${ci.name}' should be in a file named '${ci.name}.cs' to be added to a GameObject.` });
  }
  const exportsList = ordered.filter(c => !c.outer).map(c => c.jsName).concat([...P.enums.keys()].filter(n => parsed.some(pf => pf.types.some(d => d.k === 'enum' && d.name === n))));
  const header = ['/*@U*/']; // replaced at load time by `const {...API names} = U;` (keeps line numbers stable)
  const js = header.join('\n') + '\n' + g.out.join('\n') + `\nreturn {${exportsList.join(', ')}};\n//# sourceURL=uni-scripts.js`;
  const lineMap = [...header.map(() => null), ...g.lineMap];
  const classes = {}; for (const ci of ordered) classes[ci.name] = ci.meta;
  const enums = {}; for (const [k, v] of P.enums) enums[k] = v;
  return { ok: errors.length === 0, js, errors, warnings, lineMap, classes, enums, lineOffset: 2 };
}

export function formatError(e) { return `${e.file}(${e.line},${e.col}): ${e.code.startsWith('UM') ? 'warning' : 'error'} ${e.code}: ${e.message}`; }
