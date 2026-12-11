import { abs, decode, parseOpts } from './util.js';

class JqError extends Error {
  constructor(value) {
    super(typeof value === 'string' ? value : JSON.stringify(value));
    this.value = value;
  }
}

class BreakSignal {
  constructor(label) {
    this.label = label;
  }
}

const INVALID = Symbol('invalid-path');
const KEYWORDS = new Set(['def', 'if', 'then', 'elif', 'else', 'end', 'as', 'reduce', 'foreach', 'try', 'catch', 'label', 'import', 'include', 'and', 'or', 'not_kw', '__loc__']);

const lex = (src) => {
  const tokens = [];
  let i = 0;
  const n = src.length;
  const readString = (start) => {
    const parts = [];
    let cur = '';
    let j = start + 1;
    while (j < n && src[j] !== '"') {
      if (src[j] === '\\') {
        const d = src[j + 1];
        j += 2;
        if (d === 'n') cur += '\n';
        else if (d === 't') cur += '\t';
        else if (d === 'r') cur += '\r';
        else if (d === 'b') cur += '\b';
        else if (d === 'f') cur += '\f';
        else if (d === '/') cur += '/';
        else if (d === '\\') cur += '\\';
        else if (d === '"') cur += '"';
        else if (d === 'u') {
          cur += String.fromCharCode(parseInt(src.slice(j, j + 4), 16));
          j += 4;
        } else if (d === '(') {
          let depth = 1;
          let k = j;
          while (k < n && depth > 0) {
            if (src[k] === '"') {
              k = readString(k).end;
              continue;
            }
            if (src[k] === '(') depth++;
            else if (src[k] === ')') depth--;
            k++;
          }
          if (cur) parts.push(cur);
          cur = '';
          parts.push({ expr: src.slice(j, k - 1) });
          j = k;
        } else throw new JqError(`invalid escape \\${d}`);
      } else cur += src[j++];
    }
    if (j >= n) throw new JqError('unterminated string literal');
    if (cur || !parts.length) parts.push(cur);
    return { parts, end: j + 1 };
  };
  while (i < n) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (c === '#') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (c === '"') {
      const r = readString(i);
      tokens.push({ t: 'str', parts: r.parts });
      i = r.end;
      continue;
    }
    if (c === '.' && src[i + 1] === '.') {
      tokens.push({ t: '..' });
      i += 2;
      continue;
    }
    if (c === '.' && /[A-Za-z_]/.test(src[i + 1] ?? '')) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i + 1));
      tokens.push({ t: 'field', v: m[0] });
      i += 1 + m[0].length;
      continue;
    }
    if (c === '.' && src[i + 1] === '"') {
      const r = readString(i + 1);
      tokens.push({ t: 'fieldstr', parts: r.parts });
      i = r.end;
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] ?? ''))) {
      const m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i));
      tokens.push({ t: 'num', v: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if (c === '$') {
      const m = /^\$(?:__loc__|[A-Za-z_][A-Za-z0-9_]*(?:::[A-Za-z_][A-Za-z0-9_]*)*)/.exec(src.slice(i));
      if (!m) throw new JqError('syntax error: bad variable');
      tokens.push({ t: 'var', v: m[0].slice(1) });
      i += m[0].length;
      continue;
    }
    if (c === '@') {
      const m = /^@[A-Za-z0-9_]+/.exec(src.slice(i));
      tokens.push({ t: 'format', v: m[0] });
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*(?:::[A-Za-z_][A-Za-z0-9_]*)*/.exec(src.slice(i));
      tokens.push(KEYWORDS.has(m[0]) ? { t: m[0] } : { t: 'id', v: m[0] });
      i += m[0].length;
      continue;
    }
    const ops = ['?//', '|=', '+=', '-=', '*=', '/=', '%=', '//=', '==', '!=', '<=', '>=', '//', 'and', 'or'];
    const three = src.slice(i, i + 3);
    const two = src.slice(i, i + 2);
    if (three === '//=') {
      tokens.push({ t: '//=' });
      i += 3;
    } else if (three === '?//') {
      tokens.push({ t: '?//' });
      i += 3;
    } else if (ops.includes(two)) {
      tokens.push({ t: two });
      i += 2;
    } else {
      tokens.push({ t: c });
      i++;
    }
  }
  tokens.push({ t: 'eof' });
  return tokens;
};

const parse = (src) => {
  const tokens = lex(src);
  let pos = 0;
  const peek = () => tokens[pos];
  const is = (t) => tokens[pos].t === t;
  const next = () => tokens[pos++];
  const accept = (t) => (is(t) ? (pos++, true) : false);
  const expect = (t) => {
    if (!is(t)) throw new JqError(`syntax error: expected '${t}' but got '${tokens[pos].t}${tokens[pos].v !== undefined ? ' ' + tokens[pos].v : ''}'`);
    return next();
  };
  const strNode = (parts, format) => ({ t: 'string', format, parts: parts.map((p) => (typeof p === 'string' ? p : parse(p.expr))) });

  const parsePipe = () => {
    if (is('def')) {
      const def = parseDef();
      return { t: 'def', def, body: parsePipe() };
    }
    const left = parseComma();
    if (accept('|')) return { t: 'pipe', l: left, r: parsePipe() };
    return left;
  };
  const parseDef = () => {
    expect('def');
    const name = next();
    if (name.t !== 'id' && !KEYWORDS.has(name.t)) throw new JqError('syntax error: bad function name');
    const params = [];
    if (accept('(')) {
      do {
        const p = next();
        params.push(p.t === 'var' ? '$' + p.v : p.v);
      } while (accept(';'));
      expect(')');
    }
    expect(':');
    const body = parsePipe();
    expect(';');
    return { name: name.v ?? name.t, params, body };
  };
  const parseComma = () => {
    let left = parseAlt();
    while (accept(',')) left = { t: 'comma', l: left, r: parseAlt() };
    return left;
  };
  const parseAlt = () => {
    const left = parseAssign();
    if (accept('//')) return { t: 'alt', l: left, r: parseAlt() };
    return left;
  };
  const parseAssign = () => {
    const left = parseOr();
    const t = peek().t;
    if (['=', '|=', '+=', '-=', '*=', '/=', '%=', '//='].includes(t)) {
      pos++;
      return { t: 'assign', op: t, l: left, r: parseAlt() };
    }
    return left;
  };
  const parseOr = () => {
    let left = parseAnd();
    while (accept('or')) left = { t: 'or', l: left, r: parseAnd() };
    return left;
  };
  const parseAnd = () => {
    let left = parseCompare();
    while (accept('and')) left = { t: 'and', l: left, r: parseCompare() };
    return left;
  };
  const parseCompare = () => {
    const left = parseAdd();
    const t = peek().t;
    if (['==', '!=', '<', '<=', '>', '>='].includes(t)) {
      pos++;
      return { t: 'bin', op: t, l: left, r: parseAdd() };
    }
    return left;
  };
  const parseAdd = () => {
    let left = parseMul();
    while (is('+') || is('-')) {
      const op = next().t;
      left = { t: 'bin', op, l: left, r: parseMul() };
    }
    return left;
  };
  const parseMul = () => {
    let left = parseUnary();
    while (is('*') || is('/') || is('%')) {
      const op = next().t;
      left = { t: 'bin', op, l: left, r: parseUnary() };
    }
    return left;
  };
  const parseUnary = () => {
    if (accept('-')) return { t: 'neg', e: parseUnary() };
    return parsePostfix();
  };
  const parsePatterns = () => {
    const first = parsePattern();
    const alts = [first];
    while (accept('?//')) alts.push(parsePattern());
    return alts;
  };
  const parsePattern = () => {
    if (is('var')) return { t: 'pvar', name: next().v };
    if (accept('[')) {
      const items = [];
      do items.push(parsePattern()); while (accept(','));
      expect(']');
      return { t: 'parr', items };
    }
    if (accept('{')) {
      const entries = [];
      do {
        const tok = next();
        if (tok.t === 'var') {
          let sub = null;
          if (accept(':')) sub = parsePattern();
          entries.push({ keyVar: tok.v, key: { t: 'lit', v: tok.v }, sub });
        } else {
          let key;
          if (tok.t === 'id' || KEYWORDS.has(tok.t)) key = { t: 'lit', v: tok.v ?? tok.t };
          else if (tok.t === 'str') key = strNode(tok.parts, null);
          else if (tok.t === '(') {
            key = parsePipe();
            expect(')');
          } else throw new JqError('syntax error: bad object pattern');
          expect(':');
          entries.push({ key, sub: parsePattern() });
        }
      } while (accept(','));
      expect('}');
      return { t: 'pobj', entries };
    }
    throw new JqError('syntax error: bad pattern');
  };
  const parsePostfix = () => {
    let term = parseTerm();
    for (;;) {
      if (is('field')) term = { t: 'index', e: term, k: { t: 'lit', v: next().v } };
      else if (is('fieldstr')) term = { t: 'index', e: term, k: strNode(next().parts, null) };
      else if (is('.') && tokens[pos + 1].t === 'str') {
        pos++;
        term = { t: 'index', e: term, k: strNode(next().parts, null) };
      } else if (is('.') && tokens[pos + 1].t === '[') pos++;
      else if (is('[')) {
        pos++;
        if (accept(']')) term = { t: 'iter', e: term };
        else if (accept(':')) {
          const to = parsePipe();
          expect(']');
          term = { t: 'slice', e: term, from: null, to };
        } else {
          const idx = parsePipe();
          if (accept(':')) {
            const to = is(']') ? null : parsePipe();
            expect(']');
            term = { t: 'slice', e: term, from: idx, to };
          } else {
            expect(']');
            term = { t: 'index', e: term, k: idx };
          }
        }
      } else if (accept('?')) term = { t: 'try', e: term, c: null };
      else if (is('as')) {
        pos++;
        const patterns = parsePatterns();
        expect('|');
        return { t: 'as', source: term, patterns, body: parsePipe() };
      } else break;
    }
    return term;
  };
  const parseTerm = () => {
    const tok = next();
    switch (tok.t) {
      case 'num': return { t: 'lit', v: tok.v };
      case 'str': return strNode(tok.parts, null);
      case 'format':
        if (is('str')) return strNode(next().parts, tok.v);
        return { t: 'format', name: tok.v };
      case '.':
        if (is('str')) return { t: 'index', e: { t: 'identity' }, k: strNode(next().parts, null) };
        if (is('[')) return { t: 'identity' };
        return { t: 'identity' };
      case '..': return { t: 'recurse' };
      case 'field': return { t: 'index', e: { t: 'identity' }, k: { t: 'lit', v: tok.v } };
      case 'fieldstr': return { t: 'index', e: { t: 'identity' }, k: strNode(tok.parts, null) };
      case 'var':
        if (tok.v === '__loc__') return { t: 'lit', v: { file: '<top-level>', line: 1 } };
        return { t: 'var', name: tok.v };
      case '(': {
        const e = parsePipe();
        expect(')');
        return { t: 'paren', e };
      }
      case '[': {
        if (accept(']')) return { t: 'array', e: null };
        const e = parsePipe();
        expect(']');
        return { t: 'array', e };
      }
      case '{': return parseObject();
      case 'if': {
        const cond = parsePipe();
        expect('then');
        const then = parsePipe();
        let otherwise = null;
        if (is('elif')) {
          tokens[pos] = { t: 'if' };
          otherwise = parseTerm();
          return { t: 'if', cond, then, otherwise };
        }
        if (accept('else')) otherwise = parsePipe();
        expect('end');
        return { t: 'if', cond, then, otherwise };
      }
      case 'try': {
        const e = parsePostfixNoTry();
        let c = null;
        if (accept('catch')) c = parsePostfixNoTry();
        return { t: 'try', e, c };
      }
      case 'reduce': {
        const source = parsePostfixNoAs();
        expect('as');
        const patterns = parsePatterns();
        expect('(');
        const init = parsePipe();
        expect(';');
        const update = parsePipe();
        expect(')');
        return { t: 'reduce', source, patterns, init, update };
      }
      case 'foreach': {
        const source = parsePostfixNoAs();
        expect('as');
        const patterns = parsePatterns();
        expect('(');
        const init = parsePipe();
        expect(';');
        const update = parsePipe();
        let extract = null;
        if (accept(';')) extract = parsePipe();
        expect(')');
        return { t: 'foreach', source, patterns, init, update, extract };
      }
      case 'label': {
        const name = expect('var').v;
        expect('|');
        return { t: 'label', name, body: parsePipe() };
      }
      case 'def': {
        pos--;
        const def = parseDef();
        return { t: 'def', def, body: parsePipe() };
      }
      case 'id': {
        if (tok.v === 'break' && is('var')) return { t: 'break', name: next().v };
        if (!is('(') && tok.v === 'null') return { t: 'lit', v: null };
        if (!is('(') && tok.v === 'true') return { t: 'lit', v: true };
        if (!is('(') && tok.v === 'false') return { t: 'lit', v: false };
        const args = [];
        if (accept('(')) {
          do args.push(parsePipe()); while (accept(';'));
          expect(')');
        }
        return { t: 'call', name: tok.v, args };
      }
      case '-': return { t: 'neg', e: parsePostfix() };
      default:
        throw new JqError(`syntax error: unexpected '${tok.t}${tok.v !== undefined ? ' ' + tok.v : ''}'`);
    }
  };
  const parsePostfixNoAs = () => {
    let term = parseTerm();
    for (;;) {
      if (is('field')) term = { t: 'index', e: term, k: { t: 'lit', v: next().v } };
      else if (is('[')) {
        pos++;
        if (accept(']')) term = { t: 'iter', e: term };
        else {
          const idx = parsePipe();
          expect(']');
          term = { t: 'index', e: term, k: idx };
        }
      } else if (accept('?')) term = { t: 'try', e: term, c: null };
      else break;
    }
    return term;
  };
  const parsePostfixNoTry = () => parsePostfixNoAs();
  const parseObject = () => {
    const entries = [];
    if (accept('}')) return { t: 'object', entries };
    do {
      const tok = next();
      let key;
      let value = null;
      if (tok.t === 'var') {
        key = { t: 'lit', v: tok.v };
        value = { t: 'var', name: tok.v };
      } else if (tok.t === 'id' || KEYWORDS.has(tok.t)) key = { t: 'lit', v: tok.v ?? tok.t };
      else if (tok.t === 'num') key = { t: 'lit', v: String(tok.v) };
      else if (tok.t === 'str') key = strNode(tok.parts, null);
      else if (tok.t === 'format') key = is('str') ? strNode(next().parts, tok.v) : { t: 'format', name: tok.v };
      else if (tok.t === '(') {
        key = parsePipe();
        expect(')');
      } else throw new JqError(`syntax error: bad object key '${tok.t}'`);
      if (accept(':')) {
        value = parseAlt();
        while (accept('|')) value = { t: 'pipe', l: value, r: parseAlt() };
      } else if (!value) value = { t: 'index', e: { t: 'identity' }, k: key };
      entries.push({ key, value });
    } while (accept(','));
    expect('}');
    return { t: 'object', entries };
  };
  const tree = parsePipe();
  if (!is('eof')) throw new JqError(`syntax error: unexpected '${peek().t}'`);
  return tree;
};

const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v === 'boolean' ? 'boolean' : typeof v);

const ORDER = { null: 0, boolean: 1, number: 3, string: 4, array: 5, object: 6 };

const compare = (a, b) => {
  const ta = typeOf(a);
  const tb = typeOf(b);
  if (ta === 'boolean' && tb === 'boolean') return a === b ? 0 : a ? 1 : -1;
  const oa = ta === 'boolean' ? (a ? 2 : 1) : ORDER[ta];
  const ob = tb === 'boolean' ? (b ? 2 : 1) : ORDER[tb];
  if (oa !== ob) return oa < ob ? -1 : 1;
  if (ta === 'number') return a < b ? -1 : a > b ? 1 : 0;
  if (ta === 'string') return a < b ? -1 : a > b ? 1 : 0;
  if (ta === 'array') {
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      const r = compare(a[i], b[i]);
      if (r) return r;
    }
    return a.length - b.length < 0 ? -1 : a.length > b.length ? 1 : 0;
  }
  if (ta === 'object') {
    const ka = Object.keys(a).sort();
    const kb = Object.keys(b).sort();
    const r = compare(ka, kb);
    if (r) return r;
    for (const k of ka) {
      const c = compare(a[k], b[k]);
      if (c) return c;
    }
  }
  return 0;
};

const deepEqual = (a, b) => compare(a, b) === 0;
const truthy = (v) => v !== null && v !== false;

const show = (v) => {
  const text = JSON.stringify(v) ?? 'null';
  return text.length > 11 ? text.slice(0, 10) + '...' : text;
};

const add = (a, b) => {
  if (a === null) return b;
  if (b === null) return a;
  const ta = typeOf(a);
  const tb = typeOf(b);
  if (ta === 'number' && tb === 'number') return a + b;
  if (ta === 'string' && tb === 'string') return a + b;
  if (ta === 'array' && tb === 'array') return [...a, ...b];
  if (ta === 'object' && tb === 'object') return { ...a, ...b };
  throw new JqError(`${ta} (${show(a)}) and ${tb} (${show(b)}) cannot be added`);
};

const deepMerge = (a, b) => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = typeOf(out[k]) === 'object' && typeOf(v) === 'object' ? deepMerge(out[k], v) : v;
  return out;
};

const arith = (op, a, b) => {
  const ta = typeOf(a);
  const tb = typeOf(b);
  switch (op) {
    case '+': return add(a, b);
    case '-':
      if (ta === 'number' && tb === 'number') return a - b;
      if (ta === 'array' && tb === 'array') return a.filter((x) => !b.some((y) => deepEqual(x, y)));
      throw new JqError(`${ta} (${show(a)}) and ${tb} (${show(b)}) cannot be subtracted`);
    case '*':
      if (ta === 'number' && tb === 'number') return a * b;
      if (ta === 'string' && tb === 'number') return b > 0 ? a.repeat(Math.ceil(b)) : null;
      if (ta === 'number' && tb === 'string') return a > 0 ? b.repeat(Math.ceil(a)) : null;
      if (ta === 'object' && tb === 'object') return deepMerge(a, b);
      throw new JqError(`${ta} (${show(a)}) and ${tb} (${show(b)}) cannot be multiplied`);
    case '/':
      if (ta === 'number' && tb === 'number') {
        if (b === 0) throw new JqError(`${ta} (${show(a)}) and ${tb} (${show(b)}) cannot be divided because the divisor is zero`);
        return a / b;
      }
      if (ta === 'string' && tb === 'string') return a === '' ? [] : b === '' ? [...a] : a.split(b);
      throw new JqError(`${ta} (${show(a)}) and ${tb} (${show(b)}) cannot be divided`);
    case '%':
      if (ta === 'number' && tb === 'number') {
        const x = Math.trunc(a);
        const y = Math.trunc(b);
        if (y === 0) throw new JqError(`${ta} (${show(a)}) and ${tb} (${show(b)}) cannot be divided because the divisor is zero`);
        return x % y;
      }
      throw new JqError(`${ta} (${show(a)}) and ${tb} (${show(b)}) cannot be divided`);
    case '==': return deepEqual(a, b);
    case '!=': return !deepEqual(a, b);
    case '<': return compare(a, b) < 0;
    case '<=': return compare(a, b) <= 0;
    case '>': return compare(a, b) > 0;
    case '>=': return compare(a, b) >= 0;
    default: throw new JqError(`unknown operator ${op}`);
  }
};

const getIndex = (v, k) => {
  const tv = typeOf(v);
  const tk = typeOf(k);
  if (tv === 'object' && tk === 'string') return Object.prototype.hasOwnProperty.call(v, k) ? v[k] : null;
  if (tv === 'array' && tk === 'number') {
    const i = Math.floor(k);
    return v[i < 0 ? v.length + i : i] ?? null;
  }
  if (tv === 'null' && (tk === 'string' || tk === 'number' || tk === 'null')) return null;
  if (tv === 'array' && tk === 'object') return sliceOf(v, k.start ?? null, k.end ?? null);
  if (tv === 'array' && tk === 'array') return indicesOf(v, k);
  if (tk === 'string') throw new JqError(`Cannot index ${tv} with "${k}"`);
  throw new JqError(`Cannot index ${tv} with ${tk}`);
};

const sliceOf = (v, from, to) => {
  if (v === null) return null;
  const len = v.length;
  const norm = (x, d) => {
    if (x === null) return d;
    let i = Math.floor(x);
    if (i < 0) i += len;
    return Math.max(0, Math.min(len, i));
  };
  const a = norm(from, 0);
  const b = to === null ? len : Math.max(0, Math.min(len, Math.ceil(to < 0 ? to + len : to)));
  if (typeof v === 'string') return [...v].slice(a, b).join('');
  if (!Array.isArray(v)) throw new JqError(`Cannot index ${typeOf(v)} with object`);
  return v.slice(a, Math.max(a, b));
};

const indicesOf = (v, k) => {
  if (typeof v === 'string') {
    if (k === '') return null;
    const out = [];
    let from = 0;
    for (;;) {
      const at = v.indexOf(k, from);
      if (at < 0) break;
      out.push(at);
      from = at + 1;
    }
    return out;
  }
  if (v === null) return null;
  if (!Array.isArray(v)) throw new JqError(`Cannot determine indices of ${typeOf(v)}`);
  if (!Array.isArray(k)) return v.map((x, i) => (deepEqual(x, k) ? i : -1)).filter((i) => i >= 0);
  const out = [];
  for (let i = 0; i + k.length <= v.length; i++) if (k.every((x, j) => deepEqual(v[i + j], x))) out.push(i);
  return out;
};

const getPath = (v, path) => {
  let cur = v;
  for (const k of path) {
    if (cur === null) return null;
    cur = getIndex(cur, k);
  }
  return cur;
};

const setPath = (v, path, value) => {
  if (!path.length) return value;
  const [k, ...rest] = path;
  const tv = typeOf(v);
  if (typeOf(k) === 'string') {
    if (tv !== 'object' && tv !== 'null') throw new JqError(`Cannot index ${tv} with "${k}"`);
    return { ...(v ?? {}), [k]: setPath(v === null ? null : v[k] ?? null, rest, value) };
  }
  if (typeOf(k) === 'number') {
    if (tv !== 'array' && tv !== 'null') throw new JqError(`Cannot index ${tv} with number`);
    const arr = v ? [...v] : [];
    let i = Math.floor(k);
    if (i < 0) {
      i += arr.length;
      if (i < 0) throw new JqError('Out of bounds negative array index');
    }
    while (arr.length < i) arr.push(null);
    arr[i] = setPath(arr[i] ?? null, rest, value);
    return arr;
  }
  if (typeOf(k) === 'object') {
    const arr = v ? [...v] : [];
    const a = k.start === null || k.start === undefined ? 0 : k.start < 0 ? Math.max(0, arr.length + k.start) : k.start;
    const b = k.end === null || k.end === undefined ? arr.length : k.end < 0 ? Math.max(0, arr.length + k.end) : Math.min(arr.length, k.end);
    const replacement = setPath(arr.slice(a, b), rest, value);
    return [...arr.slice(0, a), ...replacement, ...arr.slice(Math.max(a, b))];
  }
  throw new JqError(`Invalid path component ${show(k)}`);
};

const deletePaths = (v, paths) => {
  const sorted = [...paths].sort(compare).reverse();
  let cur = v;
  for (const path of sorted) cur = deletePath(cur, path);
  return cur;
};

const deletePath = (v, path) => {
  if (!path.length) return null;
  if (v === null) return null;
  const [k, ...rest] = path;
  if (rest.length) {
    const child = getIndex(v, k);
    if (child === null) return v;
    return setPath(v, [k], deletePath(child, rest));
  }
  if (typeOf(v) === 'object' && typeof k === 'string') {
    const out = { ...v };
    delete out[k];
    return out;
  }
  if (Array.isArray(v) && typeof k === 'number') {
    const i = k < 0 ? v.length + k : Math.floor(k);
    return v.filter((_, idx) => idx !== i);
  }
  if (Array.isArray(v) && typeOf(k) === 'object') {
    const a = k.start === null ? 0 : k.start < 0 ? Math.max(0, v.length + k.start) : k.start;
    const b = k.end === null ? v.length : k.end < 0 ? Math.max(0, v.length + k.end) : k.end;
    return [...v.slice(0, a), ...v.slice(Math.max(a, b))];
  }
  throw new JqError(`Cannot delete field at ${typeOf(k)} index of ${typeOf(v)}`);
};

const keysOf = (v) => {
  if (Array.isArray(v)) return v.map((_, i) => i);
  if (typeOf(v) === 'object') return Object.keys(v).sort();
  throw new JqError(`${typeOf(v)} (${show(v)}) has no keys`);
};

const containsDeep = (a, b) => {
  const ta = typeOf(a);
  if (ta !== typeOf(b)) throw new JqError(`${ta} (${show(a)}) and ${typeOf(b)} (${show(b)}) cannot have their containment checked`);
  if (ta === 'object') return Object.entries(b).every(([k, v]) => Object.prototype.hasOwnProperty.call(a, k) && containsDeep(a[k], v));
  if (ta === 'array') return b.every((x) => a.some((y) => typeOf(x) === typeOf(y) && containsDeep(y, x)));
  if (ta === 'string') return a.includes(b);
  return deepEqual(a, b);
};

const tostring = (v) => (typeof v === 'string' ? v : JSON.stringify(v));

const formatValue = (name, v) => {
  switch (name) {
    case '@text': return tostring(v);
    case '@json': return JSON.stringify(v);
    case '@html': return tostring(v).replace(/[<>&'"]/g, (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&#39;', '"': '&quot;' }[ch]));
    case '@uri': return encodeURIComponent(tostring(v)).replace(/[!'()*]/g, (ch) => '%' + ch.charCodeAt(0).toString(16).toUpperCase());
    case '@csv':
    case '@tsv': {
      if (!Array.isArray(v)) throw new JqError(`${typeOf(v)} (${show(v)}) cannot be ${name === '@csv' ? 'csv' : 'tsv'}-formatted, only an array can be`);
      return v.map((x) => {
        if (x === null) return '';
        if (typeof x === 'number') return String(x);
        if (typeof x === 'boolean') return x ? 'true' : 'false';
        if (typeof x === 'string') return name === '@csv' ? '"' + x.replace(/"/g, '""') + '"' : x.replace(/[\\\t\n\r]/g, (ch) => ({ '\\': '\\\\', '\t': '\\t', '\n': '\\n', '\r': '\\r' }[ch]));
        throw new JqError(`${typeOf(x)} (${show(x)}) is not valid in a csv row`);
      }).join(name === '@csv' ? ',' : '\t');
    }
    case '@sh': {
      const one = (x) => (typeof x === 'string' ? "'" + x.replace(/'/g, "'\\''") + "'" : typeof x === 'object' && x !== null ? (() => { throw new JqError(`${typeOf(x)} (${show(x)}) can not be escaped for shell`); })() : JSON.stringify(x));
      return Array.isArray(v) ? v.map(one).join(' ') : one(v);
    }
    case '@base64': return btoa(String.fromCharCode(...new TextEncoder().encode(tostring(v))));
    case '@base64d': {
      try {
        return new TextDecoder().decode(Uint8Array.from(atob(tostring(v)), (c) => c.charCodeAt(0)));
      } catch {
        throw new JqError(`${typeOf(v)} (${show(v)}) is not valid base64 data`);
      }
    }
    default: throw new JqError(`${name.slice(1)} is not a valid format`);
  }
};

const regexOf = (re, flags, global) => {
  let f = global ? 'g' : '';
  let source = re;
  for (const ch of flags ?? '') {
    if (ch === 'i') f += 'i';
    else if (ch === 'x') source = source.replace(/\s+|#.*$/gm, '');
    else if (ch === 's') f += 's';
    else if (ch === 'g') f = f.includes('g') ? f : f + 'g';
    else if (ch === 'n' || ch === 'l' || ch === 'p') f += ch === 'p' ? 's' : '';
  }
  try {
    return new RegExp(source, f);
  } catch (error) {
    throw new JqError(`${re} (at offset 0) is not a valid regex: ${error.message}`);
  }
};

const matchObjects = (input, re, flags, testOnly) => {
  if (typeof input !== 'string') throw new JqError(`${typeOf(input)} (${show(input)}) cannot be matched, as it is not a string`);
  const global = (flags ?? '').includes('g');
  const rx = regexOf(re, flags, true);
  const out = [];
  let m;
  rx.lastIndex = 0;
  while ((m = rx.exec(input)) !== null) {
    if (testOnly) return true;
    const names = m.groups ? Object.keys(m.groups) : [];
    const captures = m.slice(1).map((text, i) => {
      const name = names.find((n) => m.groups[n] === text && m.indices === undefined) ?? null;
      return { offset: text === undefined ? -1 : input.indexOf(text, m.index), length: text === undefined ? 0 : [...text].length, string: text ?? null, name: names[i] !== undefined && m.groups ? names[i] : name };
    });
    out.push({ offset: [...input.slice(0, m.index)].length, length: [...m[0]].length, string: m[0], captures });
    if (!global) break;
    if (m[0] === '') rx.lastIndex++;
  }
  return testOnly ? false : out;
};

const flattenDepth = (arr, depth) => arr.reduce((acc, x) => (Array.isArray(x) && depth > 0 ? acc.concat(flattenDepth(x, depth - 1)) : acc.concat([x])), []);

const toNumber = (v) => {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const n = Number(v);
    if (v.trim() === '' || Number.isNaN(n)) throw new JqError(`Cannot parse '${v}' as number`);
    return n;
  }
  throw new JqError(`${typeOf(v)} (${show(v)}) cannot be parsed as a number`);
};

const PRELUDE = `
def map(f): [.[] | f];
def select(f): if f then . else empty end;
def recurse(f): def r: ., (f | r); r;
def recurse(f; cond): def r: ., (f | select(cond) | r); r;
def to_entries: [keys_unsorted[] as $k | {key: $k, value: .[$k]}];
def from_entries: reduce .[] as $x ({}; . + { ($x | if type == "object" then (if has("key") then .key elif has("k") then .k elif has("name") then .name elif has("Name") then .Name elif has("Key") then .Key else null end) else . end | if type == "string" then . elif type == "null" then "null" else tojson end): ($x | if type == "object" then (if has("value") then .value elif has("v") then .v elif has("Value") then .Value else null end) else null end) });
def with_entries(f): to_entries | map(f) | from_entries;
def map_values(f): .[] |= f;
def values: select(. != null);
def nulls: select(. == null);
def booleans: select(type == "boolean");
def numbers: select(type == "number");
def strings: select(type == "string");
def arrays: select(type == "array");
def objects: select(type == "object");
def iterables: select(type == "array" or type == "object");
def scalars: select(type != "array" and type != "object");
def add: reduce .[] as $x (null; . + $x);
def add(f): reduce f as $x (null; . + $x);
def any: reduce .[] as $x (false; . or $x);
def any(f): reduce (.[] | f) as $x (false; . or $x);
def any(g; f): isempty(first(g | f | select(.))) | not;
def all: reduce .[] as $x (true; . and $x);
def all(f): reduce (.[] | f) as $x (true; . and $x);
def all(g; f): isempty(first(g | f | select(. | not)));
def in(xs): . as $x | xs | has($x);
def inside(xs): . as $x | xs | contains($x);
def first: .[0];
def last: .[-1];
def nth($n): .[$n];
def nth($n; f): last(limit($n + 1; f));
def until(cond; update): def _until: if cond then . else (update | _until) end; _until;
def while(cond; update): def _while: if cond then ., (update | _while) else empty end; _while;
def repeat(f): def _repeat: ., (f | _repeat); _repeat;
def range($x): range(0; $x);
def walk(f): def w: if type == "object" then map_values(w) elif type == "array" then map(w) else . end | f; w;
def env: $ENV;
def paths: path(..) | select(length > 0);
def paths(f): . as $in | paths | select(. as $p | $in | getpath($p) | f);
def leaf_paths: paths(scalars);
def del(f): delpaths([path(f)]);
def todate: strftime("%Y-%m-%dT%H:%M:%SZ");
def tostream: path(def r: (.[]?|r), .; r) as $p | getpath($p) | reduce path(.[]?) as $q ([$p, .]; [$p+$q]);
def fromstream(f): { x: null, e: false } as $init | foreach f as $i ($init; if .e then $init else . end | if $i | length == 2 then setpath(["e"]; $i[0] | length == 0) | setpath(["x"] + $i[0]; $i[1]) else setpath(["e"]; $i[0] | length == 1) end; if .e then .x else empty end);
def pick(pathexps): . as $top | reduce path(pathexps) as $p (null; setpath($p; $top | getpath($p)));
def debug(msg): (msg | debug | empty), .;
def abs: if type == "number" and . < 0 then -. else . end;
def toarray: if type == "array" then . else [.] end;
def finites: select(isinfinite or isnan | not);
def normals: select(isnormal);
def combinations: if length == 0 then [] else .[0][] as $x | (.[1:] | combinations) as $w | [$x] + $w end;
def combinations(n): . as $dot | [range(n)] | map($dot) | combinations;
def todate(f): strftime(f);
def input_line_number: 0;
def halt_error: halt_error(5);
def ltrimstr($x): if type == "string" and ($x|type) == "string" and startswith($x) then .[($x|length):] else . end;
def rtrimstr($x): if type == "string" and ($x|type) == "string" and endswith($x) and ($x|length) > 0 then .[:length - ($x|length)] else . end;
def trim: ltrimstr_ws | rtrimstr_ws;
def join($x): reduce .[] as $i (null; (if . == null then "" else . + $x end) + ($i | if . == null then "" elif type == "string" then . else tojson end)) // "";
def capture(re): capture(re; null);
def capture(re; mods): match(re; mods) | [.captures | .[] | select(.name != null) | { key: .name, value: .string }] | from_entries;
def scan(re): scan(re; null);
def scan(re; $flags): match(re; "g" + $flags) | if (.captures | length) > 0 then [.captures | .[] | .string] else .string end;
def test(re): test(re; null);
def match(re): match(re; null);
def splits($re): splits($re; null);
def splits($re; flags): split($re; flags) | .[];
def sub(re; str): sub(re; str; "");
def gsub(re; str): sub(re; str; "g");
def gsub(re; str; flags): sub(re; str; flags + "g");
def group_by(f): _group_by(map([f]));
def unique_by(f): [group_by(f)[] | .[0]];
def sort_by(f): _sort_by(map([f]));
def min_by(f): _min_by(map([f]));
def max_by(f): _max_by(map([f]));
def limit($n; f): _limit($n; f);
def first(f): label $__first | (f | ., break $__first);
def isempty(g): label $__ie | (g | false, break $__ie), true;
def error(msg): msg | error;
def have_decnum: false;
def have_literal_numbers: true;
def inputs: repeat(input?) | select(. != null);
def ltrimstr_ws: if type == "string" then sub("^\\\\s+"; "") else . end;
def rtrimstr_ws: if type == "string" then sub("\\\\s+$"; "") else . end;
def ltrim: ltrimstr_ws;
def rtrim: rtrimstr_ws;
`;

const callNative = {
  length: (v) => {
    if (v === null) return 0;
    if (typeof v === 'boolean') throw new JqError(`boolean (${v}) has no length`);
    if (typeof v === 'number') return Math.abs(v);
    if (typeof v === 'string') return [...v].length;
    if (Array.isArray(v)) return v.length;
    return Object.keys(v).length;
  },
  utf8bytelength: (v) => new TextEncoder().encode(v).length,
  not: (v) => !truthy(v),
  keys: (v) => keysOf(v),
  keys_unsorted: (v) => (Array.isArray(v) ? v.map((_, i) => i) : typeOf(v) === 'object' ? Object.keys(v) : keysOf(v)),
  floor: (v) => Math.floor(toNumber(v)),
  ceil: (v) => Math.ceil(toNumber(v)),
  round: (v) => Math.sign(toNumber(v)) * Math.round(Math.abs(toNumber(v))),
  sqrt: (v) => Math.sqrt(toNumber(v)),
  fabs: (v) => Math.abs(toNumber(v)),
  exp: (v) => Math.exp(toNumber(v)),
  exp2: (v) => 2 ** toNumber(v),
  exp10: (v) => 10 ** toNumber(v),
  log: (v) => Math.log(toNumber(v)),
  log2: (v) => Math.log2(toNumber(v)),
  log10: (v) => Math.log10(toNumber(v)),
  sin: (v) => Math.sin(v),
  cos: (v) => Math.cos(v),
  tan: (v) => Math.tan(v),
  trunc: (v) => Math.trunc(v),
  tostring: (v) => tostring(v),
  tonumber: (v) => toNumber(v),
  tojson: (v) => JSON.stringify(v),
  fromjson: (v) => {
    try {
      return JSON.parse(v);
    } catch (error) {
      throw new JqError(`${error.message} (while parsing '${v}')`);
    }
  },
  type: (v) => typeOf(v),
  infinite: () => Infinity,
  nan: () => NaN,
  isinfinite: (v) => v === Infinity || v === -Infinity,
  isnan: (v) => Number.isNaN(v),
  isnormal: (v) => Number.isFinite(v) && v !== 0,
  sort: (v) => {
    if (!Array.isArray(v)) throw new JqError(`${typeOf(v)} (${show(v)}) cannot be sorted, as it is not an array`);
    return [...v].sort(compare);
  },
  unique: (v) => {
    const sorted = [...v].sort(compare);
    return sorted.filter((x, i) => i === 0 || compare(sorted[i - 1], x) !== 0);
  },
  min: (v) => (v.length ? v.reduce((a, b) => (compare(b, a) < 0 ? b : a)) : null),
  max: (v) => (v.length ? v.reduce((a, b) => (compare(b, a) >= 0 ? b : a)) : null),
  reverse: (v) => (typeof v === 'string' ? [...v].reverse().join('') : v === null ? [] : [...v].reverse()),
  flatten: (v) => flattenDepth(v, 1e9),
  transpose: (v) => {
    const width = Math.max(0, ...v.map((r) => r.length));
    return Array.from({ length: width }, (_, i) => v.map((r) => r[i] ?? null));
  },
  ascii_downcase: (v) => {
    if (typeof v !== 'string') throw new JqError('ascii_downcase input must be a string');
    return v.replace(/[A-Z]/g, (c) => c.toLowerCase());
  },
  ascii_upcase: (v) => {
    if (typeof v !== 'string') throw new JqError('ascii_upcase input must be a string');
    return v.replace(/[a-z]/g, (c) => c.toUpperCase());
  },
  explode: (v) => [...v].map((c) => c.codePointAt(0)),
  implode: (v) => String.fromCodePoint(...v),
  now: () => Date.now() / 1000,
  fromdate: (v) => Date.parse(v) / 1000,
  fromdateiso8601: (v) => Date.parse(v) / 1000,
  todateiso8601: (v) => new Date(v * 1000).toISOString().replace(/\.\d+Z$/, 'Z'),
  mktime: (v) => Date.UTC(v[0], v[1], v[2], v[3], v[4], v[5]) / 1000,
  gmtime: (v) => {
    const d = new Date(v * 1000);
    return [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds() + (v % 1), d.getUTCDay(), Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000)];
  },
  localtime: (v) => callNative.gmtime(v),
  input_filename: () => null,
  halt: () => {
    throw new BreakSignal('halt');
  },
};

const callNative1 = {
  has: (v, k) => {
    if (Array.isArray(v)) return typeof k === 'number' && k >= 0 && k < v.length;
    if (typeOf(v) === 'object') return typeof k === 'string' && Object.prototype.hasOwnProperty.call(v, k);
    throw new JqError(`Cannot check whether ${typeOf(v)} has a ${typeOf(k)} key`);
  },
  contains: (v, k) => containsDeep(v, k),
  startswith: (v, k) => {
    if (typeof v !== 'string' || typeof k !== 'string') throw new JqError('startswith() requires string inputs');
    return v.startsWith(k);
  },
  endswith: (v, k) => {
    if (typeof v !== 'string' || typeof k !== 'string') throw new JqError('endswith() requires string inputs');
    return v.endsWith(k);
  },
  split: (v, k) => {
    if (typeof v !== 'string' || typeof k !== 'string') throw new JqError('split input and separator must be strings');
    return arith('/', v, k);
  },
  flatten: (v, d) => {
    if (d < 0) throw new JqError('flatten depth must not be negative');
    return flattenDepth(v, d);
  },
  pow: (v, k) => v ** k,
  getpath: (v, p) => {
    try {
      return getPath(v, p);
    } catch {
      return null;
    }
  },
  delpaths: (v, ps) => deletePaths(v, ps),
  indices: (v, k) => indicesOf(v, k),
  index: (v, k) => indicesOf(v, k)?.[0] ?? null,
  rindex: (v, k) => indicesOf(v, k)?.at(-1) ?? null,
  test: (v, re) => matchObjects(v, re, null, true),
  strftime: (v, f) => strftime(v, f),
  strptime: (v) => callNative.gmtime(Date.parse(v) / 1000),
  atan2: (a, b) => Math.atan2(a, b),
  fmin: (a, b) => Math.min(a, b),
  fmax: (a, b) => Math.max(a, b),
  halt_error: (v, code) => {
    throw new BreakSignal({ halt_error: v, code });
  },
  bsearch: (v, t) => {
    let lo = 0;
    let hi = v.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const c = compare(v[mid], t);
      if (c === 0) return mid;
      if (c < 0) lo = mid + 1;
      else hi = mid - 1;
    }
    return -1 - lo;
  },
};

const strftime = (v, format) => {
  const d = new Date((Array.isArray(v) ? Date.UTC(v[0], v[1], v[2], v[3], v[4], v[5]) : v * 1000));
  const two = (n) => String(n).padStart(2, '0');
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return format.replace(/%([A-Za-z%])/g, (all, ch) => ({
    Y: d.getUTCFullYear(), m: two(d.getUTCMonth() + 1), d: two(d.getUTCDate()), H: two(d.getUTCHours()), M: two(d.getUTCMinutes()), S: two(d.getUTCSeconds()), Z: 'UTC', z: '+0000', A: days[d.getUTCDay()], a: days[d.getUTCDay()].slice(0, 3), B: months[d.getUTCMonth()], b: months[d.getUTCMonth()].slice(0, 3), e: String(d.getUTCDate()).padStart(2, ' '), j: String(Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000) + 1).padStart(3, '0'), s: Math.floor(d / 1000), y: two(d.getUTCFullYear() % 100), '%': '%', T: `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}`, F: `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())}`, u: d.getUTCDay() || 7, w: d.getUTCDay(),
  }[ch] ?? all)).toString();
};

const createEngine = ({ env: envVars, inputs, filename }) => {
  const prelude = parse(PRELUDE + ' .');
  const rootFuncs = new Map();
  const inputIter = inputs[Symbol.iterator]();

  const lookupVar = (env, name) => {
    for (let e = env; e; e = e.parent) if (e.vars?.has(name)) return e.vars.get(name);
    if (name === 'ENV') return envVars;
    if (name === '__prog_args') return [];
    throw new JqError(`$${name} is not defined`);
  };
  const lookupFunc = (env, key) => {
    for (let e = env; e; e = e.parent) if (e.funcs?.has(key)) return e.funcs.get(key);
    return rootFuncs.get(key);
  };
  const bind = (env, name, value) => ({ parent: env, vars: new Map([[name, value]]) });

  function* bindPattern(pattern, value, env) {
    if (pattern.t === 'pvar') {
      yield bind(env, pattern.name, value);
    } else if (pattern.t === 'parr') {
      if (value !== null && !Array.isArray(value)) throw new JqError(`Cannot index ${typeOf(value)} with number`);
      let envs = [env];
      pattern.items.forEach((item, i) => {
        const nextEnvs = [];
        for (const e of envs) for (const e2 of bindPattern(item, value === null ? null : value[i] ?? null, e)) nextEnvs.push(e2);
        envs = nextEnvs;
      });
      yield* envs;
    } else {
      let envs = [env];
      for (const entry of pattern.entries) {
        const nextEnvs = [];
        for (const e of envs) {
          const keys = [];
          for (const [k] of ev(entry.key, value, null, e)) keys.push(k);
          for (const key of keys) {
            if (typeof key !== 'string') throw new JqError(`Cannot index ${typeOf(value)} with ${typeOf(key)}`);
            const part = value === null ? null : getIndex(value, key);
            let base = e;
            if (entry.keyVar) base = bind(base, entry.keyVar, part);
            if (entry.sub) for (const e2 of bindPattern(entry.sub, part, base)) nextEnvs.push(e2);
            else nextEnvs.push(base);
          }
        }
        envs = nextEnvs;
      }
      yield* envs;
    }
  }

  function* bindAlternatives(patterns, value, env) {
    if (patterns.length === 1) {
      yield* bindPattern(patterns[0], value, env);
      return;
    }
    for (let i = 0; i < patterns.length; i++) {
      try {
        yield* bindPattern(patterns[i], value, env);
        return;
      } catch (error) {
        if (i === patterns.length - 1 || !(error instanceof JqError)) throw error;
      }
    }
  }

  const pathOf = (p, k) => (p === null ? null : p === INVALID ? INVALID : [...p, k]);
  const lose = (p) => (p === null ? null : INVALID);

  function* ev(node, v, p, env) {
    switch (node.t) {
      case 'identity':
        yield [v, p];
        return;
      case 'paren':
        yield* ev(node.e, v, p, env);
        return;
      case 'lit':
        yield [node.v, lose(p)];
        return;
      case 'string': {
        let combos = [''];
        for (const part of node.parts) {
          if (typeof part === 'string') combos = combos.map((c) => c + part);
          else {
            const next = [];
            const values = [];
            for (const [out] of ev(part, v, null, env)) values.push(out);
            for (const c of combos) for (const out of values) next.push(c + (node.format ? formatValue(node.format, out) : tostring(out)));
            combos = next;
          }
        }
        for (const c of combos) yield [c, lose(p)];
        return;
      }
      case 'format':
        yield [formatValue(node.name, v), lose(p)];
        return;
      case 'recurse': {
        function* walk(x, px) {
          yield [x, px];
          if (Array.isArray(x)) for (let i = 0; i < x.length; i++) yield* walk(x[i], pathOf(px, i));
          else if (typeOf(x) === 'object') for (const k of Object.keys(x)) yield* walk(x[k], pathOf(px, k));
        }
        yield* walk(v, p);
        return;
      }
      case 'var':
        yield [lookupVar(env, node.name), lose(p)];
        return;
      case 'index': {
        for (const [base, bp] of ev(node.e, v, p, env)) {
          for (const [k] of ev(node.k, v, null, env)) {
            if (bp === INVALID) throw new JqError('Invalid path expression');
            yield [getIndex(base, k), pathOf(bp, k)];
          }
        }
        return;
      }
      case 'slice': {
        for (const [base, bp] of ev(node.e, v, p, env)) {
          const froms = node.from ? [...ev(node.from, v, null, env)].map((x) => x[0]) : [null];
          const tos = node.to ? [...ev(node.to, v, null, env)].map((x) => x[0]) : [null];
          for (const to of tos) for (const from of froms) yield [sliceOf(base, from, to), pathOf(bp, { start: from, end: to })];
        }
        return;
      }
      case 'iter': {
        for (const [base, bp] of ev(node.e, v, p, env)) {
          if (Array.isArray(base)) for (let i = 0; i < base.length; i++) yield [base[i], pathOf(bp, i)];
          else if (typeOf(base) === 'object') for (const k of Object.keys(base)) yield [base[k], pathOf(bp, k)];
          else throw new JqError(`Cannot iterate over ${typeOf(base)}${base === null ? '' : ` (${show(base)})`}`);
        }
        return;
      }
      case 'pipe':
        for (const [a, pa] of ev(node.l, v, p, env)) yield* ev(node.r, a, pa, env);
        return;
      case 'comma':
        yield* ev(node.l, v, p, env);
        yield* ev(node.r, v, p, env);
        return;
      case 'neg':
        for (const [a] of ev(node.e, v, null, env)) {
          if (typeof a !== 'number') throw new JqError(`${typeOf(a)} (${show(a)}) cannot be negated`);
          yield [-a, lose(p)];
        }
        return;
      case 'bin': {
        for (const [b] of ev(node.r, v, null, env)) for (const [a] of ev(node.l, v, null, env)) yield [arith(node.op, a, b), lose(p)];
        return;
      }
      case 'and':
        for (const [a] of ev(node.l, v, null, env)) {
          if (!truthy(a)) yield [false, lose(p)];
          else for (const [b] of ev(node.r, v, null, env)) yield [truthy(b), lose(p)];
        }
        return;
      case 'or':
        for (const [a] of ev(node.l, v, null, env)) {
          if (truthy(a)) yield [true, lose(p)];
          else for (const [b] of ev(node.r, v, null, env)) yield [truthy(b), lose(p)];
        }
        return;
      case 'alt': {
        let any = false;
        try {
          for (const [a, pa] of ev(node.l, v, p, env)) {
            if (truthy(a)) {
              any = true;
              yield [a, pa];
            }
          }
        } catch (error) {
          if (!(error instanceof JqError)) throw error;
        }
        if (!any) yield* ev(node.r, v, p, env);
        return;
      }
      case 'cond':
      case 'if':
        for (const [c] of ev(node.cond, v, null, env)) {
          if (truthy(c)) yield* ev(node.then, v, p, env);
          else if (node.otherwise) yield* ev(node.otherwise, v, p, env);
          else yield [v, p];
        }
        return;
      case 'try': {
        try {
          for (const out of ev(node.e, v, p, env)) yield out;
        } catch (error) {
          if (error instanceof BreakSignal) throw error;
          if (!(error instanceof JqError)) throw error;
          if (node.c) yield* ev(node.c, error.value, null, env);
        }
        return;
      }
      case 'array': {
        const out = [];
        if (node.e) for (const [x] of ev(node.e, v, null, env)) out.push(x);
        yield [out, lose(p)];
        return;
      }
      case 'object': {
        let combos = [{}];
        for (const entry of node.entries) {
          const keys = [...ev(entry.key, v, null, env)].map((x) => x[0]);
          const next = [];
          for (const key of keys) {
            if (typeof key !== 'string') throw new JqError(`Object keys must be strings`);
            const values = [...ev(entry.value, v, null, env)].map((x) => x[0]);
            for (const c of combos) for (const value of values) next.push({ ...c, [key]: value });
          }
          combos = next;
        }
        for (const c of combos) yield [c, lose(p)];
        return;
      }
      case 'as': {
        for (const [src] of ev(node.source, v, null, env)) {
          for (const e2 of bindAlternatives(node.patterns, src, env)) yield* ev(node.body, v, p, e2);
        }
        return;
      }
      case 'reduce': {
        for (const [init] of ev(node.init, v, null, env)) {
          let acc = init;
          for (const [src] of ev(node.source, v, null, env)) {
            for (const e2 of bindAlternatives(node.patterns, src, env)) {
              let last = null;
              for (const [out] of ev(node.update, acc, null, e2)) last = out;
              acc = last;
            }
          }
          yield [acc, lose(p)];
        }
        return;
      }
      case 'foreach': {
        for (const [init] of ev(node.init, v, null, env)) {
          let acc = init;
          for (const [src] of ev(node.source, v, null, env)) {
            for (const e2 of bindAlternatives(node.patterns, src, env)) {
              for (const [out] of ev(node.update, acc, null, e2)) {
                acc = out;
                if (node.extract) for (const [x] of ev(node.extract, out, null, e2)) yield [x, lose(p)];
                else yield [out, lose(p)];
              }
            }
          }
        }
        return;
      }
      case 'label': {
        const token = {};
        const e2 = { parent: env, labels: new Map([[node.name, token]]) };
        try {
          yield* ev(node.body, v, p, e2);
        } catch (error) {
          if (!(error instanceof BreakSignal) || error.label !== token) throw error;
        }
        return;
      }
      case 'break': {
        for (let e = env; e; e = e.parent) if (e.labels?.has(node.name)) throw new BreakSignal(e.labels.get(node.name));
        throw new JqError(`$*label-${node.name} is not defined`);
      }
      case 'def': {
        const e2 = { parent: env, funcs: new Map() };
        const fn = { params: node.def.params, body: node.def.body, env: e2 };
        e2.funcs.set(`${node.def.name}/${node.def.params.length}`, fn);
        yield* ev(node.body, v, p, e2);
        return;
      }
      case 'assign': {
        yield* assign(node, v, p, env);
        return;
      }
      case 'call':
        yield* call(node, v, p, env);
        return;
      default:
        throw new JqError(`unknown node ${node.t}`);
    }
  }

  function* assign(node, v, p, env) {
    const pathsOf = (input) => {
      const found = [];
      for (const [, path] of ev(node.l, input, [], env)) {
        if (path === INVALID) throw new JqError('Invalid path expression');
        found.push(path);
      }
      return found;
    };
    if (node.op === '|=') {
      let acc = v;
      for (const path of pathsOf(v)) {
        const cur = getPath(acc, path);
        const first = ev(node.r, cur, null, env).next();
        if (first.done) acc = deletePaths(acc, [path]);
        else acc = setPath(acc, path, first.value[0]);
      }
      yield [acc, lose(p)];
      return;
    }
    for (const [rhs] of ev(node.r, v, null, env)) {
      let acc = v;
      for (const path of pathsOf(v)) {
        const cur = getPath(acc, path);
        let value;
        if (node.op === '=') value = rhs;
        else if (node.op === '//=') value = truthy(cur) ? cur : rhs;
        else value = arith(node.op[0], cur, rhs);
        acc = setPath(acc, path, value);
      }
      yield [acc, lose(p)];
    }
  }

  function* call(node, v, p, env) {
    const { name, args } = node;
    const key = `${name}/${args.length}`;
    const fn = lookupFunc(env, key);
    if (fn) {
      if (fn.closure) {
        yield* ev(fn.closure.node, v, p, fn.closure.env);
        return;
      }
      yield* invoke(fn, args, v, p, env);
      return;
    }
    yield* native(name, args, v, p, env);
  }

  function* invoke(fn, args, v, p, env) {
    const funcs = new Map();
    const e2 = { parent: fn.env, funcs };
    const valueParams = [];
    fn.params.forEach((param, i) => {
      if (param.startsWith('$')) valueParams.push([param.slice(1), args[i]]);
      else funcs.set(`${param}/0`, { closure: { node: args[i], env } });
    });
    if (!valueParams.length) {
      yield* ev(fn.body, v, p, e2);
      return;
    }
    function* expand(i, scope) {
      if (i === valueParams.length) {
        yield* ev(fn.body, v, p, scope);
        return;
      }
      const [pname, argNode] = valueParams[i];
      for (const [val] of ev(argNode, v, null, env)) {
        const bound = { parent: scope, vars: new Map([[pname, val]]), funcs: new Map([[`${pname}/0`, { closure: { node: { t: 'lit', v: val }, env: scope } }]]) };
        yield* expand(i + 1, bound);
      }
    }
    yield* expand(0, e2);
  }

  function* native(name, args, v, p, env) {
    const out = (x) => [x, lose(p)];
    const values = function* (node) {
      for (const [x] of ev(node, v, null, env)) yield x;
    };
    switch (`${name}/${args.length}`) {
      case 'empty/0': return;
      case 'error/0': throw new JqError(v);
      case 'path/1':
        for (const [, path] of ev(args[0], v, [], env)) {
          if (path === INVALID) throw new JqError('Invalid path expression');
          yield out(path);
        }
        return;
      case 'getpath/1':
        for (const path of values(args[0])) {
          let cur;
          try {
            cur = getPath(v, path);
          } catch {
            cur = null;
          }
          yield [cur, p === null || p === INVALID ? lose(p) : [...p, ...path]];
        }
        return;
      case 'setpath/2':
        for (const value of values(args[1])) for (const path of values(args[0])) yield out(setPath(v, path, value));
        return;
      case 'select/1':
        for (const c of values(args[0])) if (truthy(c)) yield [v, p];
        return;
      case 'recurse/0':
        yield* ev({ t: 'recurse' }, v, p, env);
        return;
      case 'range/2':
        for (const to of values(args[1])) for (const from of values(args[0])) for (let i = from; i < to; i++) yield out(i);
        return;
      case 'range/3':
        for (const by of values(args[2])) for (const to of values(args[1])) for (const from of values(args[0])) {
          if (by > 0) for (let i = from; i < to; i += by) yield out(i);
          else if (by < 0) for (let i = from; i > to; i += by) yield out(i);
          else if (from < to) for (;;) yield out(from);
        }
        return;
      case '_limit/2':
        for (const n of values(args[0])) {
          if (n <= 0) continue;
          let count = 0;
          for (const item of ev(args[1], v, p, env)) {
            yield item;
            if (++count >= n) break;
          }
        }
        return;
      case 'last/1': {
        let last;
        let any = false;
        for (const item of ev(args[0], v, p, env)) {
          last = item;
          any = true;
        }
        if (any) yield last;
        return;
      }
      case '_sort_by/1': {
        const keys = [...values(args[0])][0];
        yield out(v.map((x, i) => [keys[i], x]).sort((a, b) => compare(a[0], b[0])).map((x) => x[1]));
        return;
      }
      case '_group_by/1': {
        const keys = [...values(args[0])][0];
        const sorted = v.map((x, i) => [keys[i], x]).sort((a, b) => compare(a[0], b[0]));
        const groups = [];
        for (const item of sorted) {
          if (groups.length && compare(groups.at(-1)[0], item[0]) === 0) groups.at(-1)[1].push(item[1]);
          else groups.push([item[0], [item[1]]]);
        }
        yield out(groups.map((g) => g[1]));
        return;
      }
      case '_min_by/1': {
        const keys = [...values(args[0])][0];
        if (!v.length) yield out(null);
        else yield out(v.reduce((best, x, i) => (compare(keys[i], keys[v.indexOf(best)]) < 0 ? x : best)));
        return;
      }
      case '_max_by/1': {
        const keys = [...values(args[0])][0];
        if (!v.length) yield out(null);
        else {
          let bi = 0;
          v.forEach((_, i) => {
            if (compare(keys[i], keys[bi]) >= 0) bi = i;
          });
          yield out(v[bi]);
        }
        return;
      }
      case 'input/0': {
        const next = inputIter.next();
        if (next.done) throw new JqError('No more inputs');
        yield out(next.value);
        return;
      }
      case 'debug/0':
        engineHooks.debug(v);
        yield [v, p];
        return;
      case 'stderr/0':
        engineHooks.stderr(v);
        yield [v, p];
        return;
      case 'input_filename/0':
        yield out(filename);
        return;
      case 'match/2':
        for (const flags of values(args[1])) for (const re of values(args[0])) {
          const re2 = Array.isArray(re) ? re[0] : re;
          const fl = Array.isArray(re) ? re[1] : flags;
          for (const m of matchObjects(v, re2, fl, false)) yield out(m);
        }
        return;
      case 'test/2':
        for (const flags of values(args[1])) for (const re of values(args[0])) yield out(matchObjects(v, re, flags, true));
        return;
      case 'split/2':
        for (const flags of values(args[1])) for (const re of values(args[0])) {
          const rx = regexOf(re, flags, true);
          const parts = [];
          let last = 0;
          let m;
          while ((m = rx.exec(v)) !== null) {
            parts.push(v.slice(last, m.index));
            last = m.index + m[0].length;
            if (m[0] === '') rx.lastIndex++;
          }
          parts.push(v.slice(last));
          yield out(parts);
        }
        return;
      case 'sub/3':
        for (const flags of values(args[2])) for (const re of values(args[0])) {
          const ms = matchObjects(v, re, flags, false);
          if (!ms.length) {
            yield out(v);
            continue;
          }
          let results = [''];
          let last = 0;
          const chars = [...v];
          for (const m of ms) {
            const prefix = chars.slice(last, m.offset).join('');
            const capture = {};
            for (const c of m.captures) if (c.name) capture[c.name] = c.string;
            const reps = [...ev(args[1], capture, null, env)].map((x) => x[0]);
            const next = [];
            for (const r of results) for (const rep of reps) next.push(r + prefix + rep);
            results = next;
            last = m.offset + m.length;
          }
          const tail = chars.slice(last).join('');
          for (const r of results) yield out(r + tail);
        }
        return;
      case 'env/0':
        yield out(envVars);
        return;
      case 'input_line_number/0':
        yield out(0);
        return;
      default:
    }
    if (args.length === 0 && callNative[name]) {
      yield out(callNative[name](v));
      return;
    }
    if (args.length === 1 && callNative1[name]) {
      for (const a of values(args[0])) yield out(callNative1[name](v, a));
      return;
    }
    throw new JqError(`${name}/${args.length} is not defined`);
  }

  const engineHooks = { debug: () => {}, stderr: () => {} };

  const root = { parent: null, funcs: rootFuncs };
  const loadPrelude = (node) => {
    let cur = node;
    while (cur && cur.t === 'def') {
      const e2 = { parent: root, funcs: new Map() };
      const fn = { params: cur.def.params, body: cur.def.body, env: e2 };
      e2.funcs.set(`${cur.def.name}/${cur.def.params.length}`, fn);
      rootFuncs.set(`${cur.def.name}/${cur.def.params.length}`, fn);
      cur = cur.body;
    }
  };
  loadPrelude(prelude);
  for (const fn of rootFuncs.values()) fn.env = root;

  return {
    hooks: engineHooks,
    run(tree, input) {
      return ev(tree, input, null, root);
    },
    root,
    bindVar: (name, value) => {
      root.vars ??= new Map();
      root.vars.set(name, value);
    },
  };
};

const encodeJson = (v, o, depth = 0) => {
  const indent = o.indent;
  const pretty = indent !== null;
  const pad = (d) => (o.tab ? '\t'.repeat(d) : ' '.repeat(indent * d));
  const esc = (s) => {
    let text = JSON.stringify(s);
    if (o.ascii) text = text.replace(/[\u007f-￿]/g, (ch) => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0'));
    return text;
  };
  const color = (c, text) => (o.color ? `\x1b[${c}m${text}\x1b[0m` : text);
  if (v === null) return color('1;30', 'null');
  if (typeof v === 'boolean') return color('0;39', String(v));
  if (typeof v === 'number') return color('0;39', Number.isFinite(v) ? String(v) : v !== v ? 'null' : v > 0 ? '1.7976931348623157e+308' : '-1.7976931348623157e+308');
  if (typeof v === 'string') return color('0;32', esc(v));
  if (Array.isArray(v)) {
    if (!v.length) return '[]';
    if (!pretty) return '[' + v.map((x) => encodeJson(x, o, depth + 1)).join(',') + ']';
    return '[\n' + v.map((x) => pad(depth + 1) + encodeJson(x, o, depth + 1)).join(',\n') + '\n' + pad(depth) + ']';
  }
  const keys = o.sortKeys ? Object.keys(v).sort() : Object.keys(v);
  if (!keys.length) return '{}';
  const entry = (k) => `${color('34;1', esc(k))}:${pretty ? ' ' : ''}${encodeJson(v[k], o, depth + 1)}`;
  if (!pretty) return '{' + keys.map(entry).join(',') + '}';
  return '{\n' + keys.map((k) => pad(depth + 1) + entry(k)).join(',\n') + '\n' + pad(depth) + '}';
};

const splitJsonValues = (text) => {
  const values = [];
  let i = 0;
  const n = text.length;
  while (i < n) {
    while (i < n && /\s/.test(text[i])) i++;
    if (i >= n) break;
    const start = i;
    const c = text[i];
    if (c === '{' || c === '[') {
      let depth = 0;
      let inString = false;
      for (; i < n; i++) {
        const ch = text[i];
        if (inString) {
          if (ch === '\\') i++;
          else if (ch === '"') inString = false;
        } else if (ch === '"') inString = true;
        else if (ch === '{' || ch === '[') depth++;
        else if (ch === '}' || ch === ']') {
          depth--;
          if (depth === 0) {
            i++;
            break;
          }
        }
      }
      if (depth !== 0) throw new Error('Unfinished JSON term');
    } else if (c === '"') {
      i++;
      while (i < n && text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
      i++;
    } else while (i < n && !/[\s,{}[\]"]/.test(text[i])) i++;
    const chunk = text.slice(start, i);
    if (/^(?:NaN|nan)$/.test(chunk)) values.push(NaN);
    else values.push(JSON.parse(chunk));
  }
  return values;
};

export const jq = async (ctx) => {
  const parsed = parseOpts(ctx.argv, { flags: 'rcsnejRaCMSh', args: 'f', permute: true, long: { '--raw-output': 'r', '--compact-output': 'c', '--slurp': 's', '--null-input': 'n', '--exit-status': 'e', '--join-output': 'j', '--raw-input': 'R', '--ascii-output': 'a', '--color-output': 'C', '--monochrome-output': 'M', '--sort-keys': 'S', '--tab': 'T', '--indent': 'I:', '--arg': 'arg:', '--argjson': 'argjson:', '--slurpfile': 'slurpfile:', '--rawfile': 'rawfile:', '--args': 'args', '--jsonargs': 'jsonargs', '--from-file': 'f:', '--seq': 'q', '--stream': 'stream', '--help': 'h' } });
  if (parsed.error && !/arg|json|file/.test(ctx.argv.join(' '))) {
    ctx.stderr(`jq: ${parsed.error}\n`);
    return 2;
  }
  const argv = ctx.argv;
  const flags = { r: false, c: false, s: false, n: false, e: false, j: false, R: false, a: false, C: false, S: false, tab: false, indent: 2 };
  const named = {};
  const positional = [];
  let filterText = null;
  let fromFile = null;
  let mode = null;
  const files = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--arg') named[argv[i + 1]] = argv[i + 2], i += 2;
    else if (a === '--argjson') {
      try {
        named[argv[i + 1]] = JSON.parse(argv[i + 2]);
      } catch {
        ctx.stderr(`jq: Invalid JSON text passed to --argjson\n`);
        return 2;
      }
      i += 2;
    } else if (a === '--slurpfile' || a === '--rawfile') {
      try {
        const text = decode(ctx.fs.readFileSync(abs(ctx, argv[i + 2])));
        named[argv[i + 1]] = a === '--slurpfile' ? splitJsonValues(text) : text;
      } catch {
        ctx.stderr(`jq: error: Could not open ${argv[i + 2]}\n`);
        return 2;
      }
      i += 2;
    } else if (a === '--args') mode = 'args';
    else if (a === '--jsonargs') mode = 'json';
    else if (a === '-f' || a === '--from-file') fromFile = argv[++i];
    else if (a === '--indent') flags.indent = Number(argv[++i]);
    else if (a === '--tab') flags.tab = true;
    else if (a.startsWith('--') && a.length > 2) {
      const map = { '--raw-output': 'r', '--compact-output': 'c', '--slurp': 's', '--null-input': 'n', '--exit-status': 'e', '--join-output': 'j', '--raw-input': 'R', '--ascii-output': 'a', '--color-output': 'C', '--monochrome-output': 'M', '--sort-keys': 'S' };
      if (map[a]) flags[map[a]] = true;
      else if (!['--seq', '--stream', '--unbuffered'].includes(a)) {
        ctx.stderr(`jq: Unknown option: ${a}\n`);
        return 2;
      }
    } else if (a.startsWith('-') && a.length > 1 && !/^-\d/.test(a)) {
      for (const ch of a.slice(1)) {
        if (ch === 'f') fromFile = argv[++i];
        else if (ch in flags) flags[ch] = true;
        else if (!'hM'.includes(ch)) {
          ctx.stderr(`jq: Unknown option: ${a}\n`);
          return 2;
        }
      }
    } else if (filterText === null && fromFile === null) filterText = a;
    else if (mode === 'args') positional.push(a);
    else if (mode === 'json') {
      try {
        positional.push(JSON.parse(a));
      } catch {
        ctx.stderr(`jq: Invalid JSON text passed to --jsonargs\n`);
        return 2;
      }
    } else files.push(a);
  }
  if (fromFile !== null) {
    try {
      const text = decode(ctx.fs.readFileSync(abs(ctx, fromFile)));
      if (filterText !== null) files.unshift(filterText);
      filterText = text;
    } catch {
      ctx.stderr(`jq: error: Could not open ${fromFile}\n`);
      return 2;
    }
  }
  if (filterText === null) {
    ctx.stderr('Usage:\tjq [OPTIONS] FILTER [FILES...]\n');
    return 2;
  }
  let tree;
  try {
    tree = parse(filterText);
  } catch (error) {
    if (error instanceof JqError) {
      ctx.stderr(`jq: error: ${error.message}\njq: 1 compile error\n`);
      return 3;
    }
    throw error;
  }
  let text = '';
  let filename = null;
  if (files.length) {
    for (const file of files) {
      try {
        text += decode(ctx.fs.readFileSync(abs(ctx, file)));
        filename = file;
      } catch {
        ctx.stderr(`jq: error: Could not open ${file}: No such file or directory\n`);
        return 2;
      }
    }
  } else text = flags.n && ctx.stdin === '' ? '' : ctx.stdin;
  let inputValues;
  let inputError = null;
  if (flags.R) {
    if (flags.s) inputValues = [text];
    else {
      inputValues = text.split('\n');
      if (inputValues.at(-1) === '') inputValues.pop();
    }
  } else {
    try {
      inputValues = splitJsonValues(text);
    } catch (error) {
      inputValues = [];
      inputError = error;
    }
    if (flags.s) inputValues = [inputValues];
  }
  const envObject = { ...ctx.env };
  const engine = createEngine({ env: envObject, inputs: flags.n ? inputValues : inputValues.slice(1), filename });
  engine.hooks.debug = (v) => ctx.stderr(`["DEBUG:",${JSON.stringify(v)}]\n`);
  engine.hooks.stderr = (v) => ctx.stderr(JSON.stringify(v));
  engine.bindVar('ARGS', { positional, named });
  for (const [name, value] of Object.entries(named)) engine.bindVar(name, value);
  const o = { indent: flags.c ? null : flags.tab ? 1 : flags.indent === 0 ? null : flags.indent, tab: flags.tab, ascii: flags.a, sortKeys: flags.S, color: flags.C };
  let status = 0;
  let last;
  let any = false;
  const emit = (value) => {
    any = true;
    last = value;
    if (flags.r && typeof value === 'string') ctx.stdout(value + (flags.j ? '' : '\n'));
    else ctx.stdout(encodeJson(value, o) + (flags.j ? '' : '\n'));
  };
  const runOne = (input, label) => {
    try {
      for (const [out] of engine.run(tree, input)) emit(out);
    } catch (error) {
      if (error instanceof BreakSignal) {
        if (error.label === 'halt') return 'halt';
        if (error.label?.halt_error !== undefined) {
          const v = error.label.halt_error;
          ctx.stderr(typeof v === 'string' ? v : JSON.stringify(v) + '\n');
          return 'halt:' + (error.label.code ?? 5);
        }
        return undefined;
      }
      if (error instanceof JqError) {
        const v = error.value;
        const msg = typeof v === 'string' ? v : typeOf(v) === 'object' || Array.isArray(v) ? `${JSON.stringify(v)} (not a string)` : JSON.stringify(v);
        ctx.stderr(`jq: error (at ${label}): ${msg}\n`);
        status = 5;
        return undefined;
      }
      throw error;
    }
    return undefined;
  };
  const label = filename ?? '<stdin>:0';
  let halted;
  if (flags.n) halted = runOne(null, label);
  else {
    for (let i = 0; i < inputValues.length; i++) {
      halted = runOne(inputValues[i], label.replace(/:0$/, `:${i}`));
      if (halted) break;
      if (flags.s) break;
    }
  }
  if (typeof halted === 'string' && halted.startsWith('halt:')) return Number(halted.slice(5));
  if (inputError) {
    ctx.stderr(`jq: error (at ${label}): ${inputError.message}\n`);
    return 2;
  }
  if (status) return status;
  if (flags.e) return !any ? 4 : last === null || last === false ? 1 : 0;
  return 0;
};

export const jqCommands = { jq };
