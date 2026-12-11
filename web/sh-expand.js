import { tokenize } from './shell-parse.js';

export const PE_PREFIX = '__TBPE';
const PE_TABLE = [];
const PE_INDEX = new Map();

export const peNode = (name) => (name.startsWith(PE_PREFIX) ? PE_TABLE[Number(name.slice(PE_PREFIX.length))] : undefined);

const BREAK_CHARS = new Set([' ', '\t', ';', '&', '|', '<', '>', '(', ')']);
const MAGIC = /[*?[]/;
const EXT_MAGIC = /[@+!*?]\(/;

export const escapeGlob = (text) => text.replace(/[\\*?[\]()|!@+]/g, '\\$&');

export const unescapeGlob = (text) => text.replace(/\\([^])/g, '$1');

const skipSingle = (src, i) => src.indexOf("'", i + 1);

const skipDouble = (src, i) => {
  for (let j = i + 1; j < src.length; j++) {
    const c = src[j];
    if (c === '\\') j++;
    else if (c === '"') return j;
    else if (c === '$' && src[j + 1] === '(') {
      const close = skipParen(src, j + 1);
      if (close < 0) return -1;
      j = close;
    } else if (c === '$' && src[j + 1] === '{') {
      const close = braceClose(src, j + 2);
      if (close < 0) return -1;
      j = close;
    }
  }
  return -1;
};

function skipParen(src, start) {
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') i++;
    else if (c === "'") {
      const end = skipSingle(src, i);
      if (end < 0) return -1;
      i = end;
    } else if (c === '"') {
      const end = skipDouble(src, i);
      if (end < 0) return -1;
      i = end;
    } else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i;
  }
  return -1;
}

function braceClose(src, from) {
  let depth = 1;
  for (let i = from; i < src.length; i++) {
    const c = src[i];
    if (c === '\\') i++;
    else if (c === "'") {
      const end = skipSingle(src, i);
      if (end < 0) return -1;
      i = end;
    } else if (c === '"') {
      const end = skipDouble(src, i);
      if (end < 0) return -1;
      i = end;
    } else if (c === '$' && src[i + 1] === '(') {
      const end = skipParen(src, i + 1);
      if (end < 0) return -1;
      i = end;
    } else if (c === '`') {
      const end = src.indexOf('`', i + 1);
      if (end < 0) return -1;
      i = end;
    } else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return i;
  }
  return -1;
}

export const evalEscapes = (text, { zeroOctal = false } = {}) => {
  let out = '';
  let stop = false;
  const simple = { n: '\n', t: '\t', r: '\r', a: '\x07', b: '\b', f: '\f', v: '\v', e: '\x1b', E: '\x1b', '\\': '\\', "'": "'", '"': '"', '?': '?' };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c !== '\\' || i === text.length - 1) {
      out += c;
      continue;
    }
    const n = text[++i];
    if (n in simple) out += simple[n];
    else if (n === 'c') {
      stop = true;
      break;
    } else if (n === 'x') {
      const m = /^[0-9a-fA-F]{1,2}/.exec(text.slice(i + 1));
      if (m) {
        out += String.fromCharCode(parseInt(m[0], 16));
        i += m[0].length;
      } else out += '\\x';
    } else if (n === 'u' || n === 'U') {
      const m = new RegExp(`^[0-9a-fA-F]{1,${n === 'u' ? 4 : 8}}`).exec(text.slice(i + 1));
      if (m) {
        out += String.fromCodePoint(parseInt(m[0], 16));
        i += m[0].length;
      } else out += '\\' + n;
    } else if (n >= '0' && n <= '7') {
      if (zeroOctal && n !== '0') out += '\\' + n;
      else {
        const m = zeroOctal ? /^[0-7]{0,3}/.exec(text.slice(i + 1)) : /^[0-7]{1,3}/.exec(text.slice(i));
        out += String.fromCharCode(parseInt(m[0] || '0', 8) & 255);
        i += zeroOctal ? m[0].length : m[0].length - 1;
      }
    } else out += '\\' + n;
  }
  return { text: out, stop };
};

export const quoteShell = (value) => {
  if (value === '') return "''";
  if (/^[A-Za-z0-9_@%+=:,./-]+$/.test(value)) return value;
  if (/[\x00-\x1f\x7f]/.test(value)) {
    const body = [...value].map((ch) => {
      if (ch === "'") return "\\'";
      if (ch === '\\') return '\\\\';
      if (ch === '\n') return '\\n';
      if (ch === '\t') return '\\t';
      if (ch === '\r') return '\\r';
      if (ch === '\x1b') return '\\E';
      const code = ch.charCodeAt(0);
      if (code < 32 || code === 127) return '\\' + code.toString(8).padStart(3, '0');
      return ch;
    }).join('');
    return `$'${body}'`;
  }
  return "'" + value.replace(/'/g, "'\\''") + "'";
};

export const quoteSingle = (value) => "'" + value.replace(/'/g, "'\\''") + "'";

const ansiC = (src, i) => {
  let j = i + 2;
  while (j < src.length && src[j] !== "'") j += src[j] === '\\' ? 2 : 1;
  if (j >= src.length) return null;
  const { text } = evalEscapes(src.slice(i + 2, j));
  return { text: quoteSingle(text), end: j + 1 };
};

const parseWordText = (text) => {
  if (text === '') return [];
  const prepared = scanSource(text, false);
  const tokens = tokenize(escapeBreaks(prepared));
  return tokens.flatMap((token) => token.parts ?? []);
};

const escapeBreaks = (text) => {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') {
      out += text.slice(i, i + 2);
      i++;
    } else if (c === "'") {
      const end = skipSingle(text, i);
      const stop = end < 0 ? text.length - 1 : end;
      out += text.slice(i, stop + 1);
      i = stop;
    } else if (c === '"') {
      const end = skipDouble(text, i);
      const stop = end < 0 ? text.length - 1 : end;
      out += text.slice(i, stop + 1);
      i = stop;
    } else if (c === '$' && text[i + 1] === '(') {
      const end = skipParen(text, i + 1);
      const stop = end < 0 ? text.length - 1 : end;
      out += text.slice(i, stop + 1);
      i = stop;
    } else if (c === '$' && text[i + 1] === '{') {
      const end = braceClose(text, i + 2);
      const stop = end < 0 ? text.length - 1 : end;
      out += text.slice(i, stop + 1);
      i = stop;
    } else if (c === '`') {
      const end = text.indexOf('`', i + 1);
      const stop = end < 0 ? text.length - 1 : end;
      out += text.slice(i, stop + 1);
      i = stop;
    } else if (c === '\n') out += "$'\\n'";
    else if (BREAK_CHARS.has(c) || (c === '#' && i === 0)) out += '\\' + c;
    else out += c;
  }
  return out;
};

const splitTop = (text, sep) => {
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') i++;
    else if (c === "'") {
      const end = skipSingle(text, i);
      if (end < 0) return -1;
      i = end;
    } else if (c === '"') {
      const end = skipDouble(text, i);
      if (end < 0) return -1;
      i = end;
    } else if (c === '$' && text[i + 1] === '{') {
      const end = braceClose(text, i + 2);
      if (end < 0) return -1;
      i = end;
    } else if (c === '$' && text[i + 1] === '(') {
      const end = skipParen(text, i + 1);
      if (end < 0) return -1;
      i = end;
    } else if (c === sep) return i;
  }
  return -1;
};

const NAME = /^(?:[A-Za-z_][A-Za-z0-9_]*|[0-9]+|[?#@*$!-])/;

const parsePE = (text) => {
  const node = { k: 'param', name: '', index: undefined, op: null, word: [], repl: [], indirect: false, length: false, keys: false, prefixNames: null, transform: null, off: null, len: null };
  let rest = text;
  if (rest.length > 1 && rest[0] === '!' && /[A-Za-z_]/.test(rest[1])) {
    node.indirect = true;
    rest = rest.slice(1);
  } else if (rest.length > 1 && rest[0] === '#' && /[A-Za-z_0-9@*]/.test(rest[1])) {
    node.length = true;
    rest = rest.slice(1);
  }
  const m = NAME.exec(rest);
  if (!m) throw new Error('bad substitution');
  node.name = m[0];
  rest = rest.slice(m[0].length);
  if (rest[0] === '[') {
    let depth = 0;
    let close = -1;
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === '[') depth++;
      else if (rest[i] === ']' && --depth === 0) {
        close = i;
        break;
      }
    }
    if (close < 0) throw new Error('bad substitution');
    node.index = rest.slice(1, close);
    rest = rest.slice(close + 1);
  }
  if (node.indirect && node.index === undefined && (rest === '*' || rest === '@')) {
    node.prefixNames = rest;
    return node;
  }
  if (rest === '') return node;
  const two = rest.slice(0, 2);
  const ops2 = [':-', ':=', ':?', ':+', '##', '%%', '//', '/#', '/%', '^^', ',,'];
  if (ops2.includes(two)) {
    node.op = two;
    rest = rest.slice(2);
  } else if (['-', '=', '?', '+', '#', '%', '/', '^', ','].includes(rest[0])) {
    node.op = rest[0];
    rest = rest.slice(1);
  } else if (rest[0] === ':') {
    node.op = ':';
    const body = rest.slice(1);
    const cut = splitTop(body, ':');
    node.off = cut < 0 ? body : body.slice(0, cut);
    node.len = cut < 0 ? null : body.slice(cut + 1);
    return node;
  } else if (rest[0] === '@') {
    node.op = '@';
    node.transform = rest.slice(1);
    return node;
  } else throw new Error('bad substitution');
  if (node.op === '/' || node.op === '//' || node.op === '/#' || node.op === '/%') {
    const cut = splitTop(rest, '/');
    node.word = parseWordText(cut < 0 ? rest : rest.slice(0, cut));
    node.repl = cut < 0 ? [] : parseWordText(rest.slice(cut + 1));
  } else node.word = parseWordText(rest);
  return node;
};

const registerPE = (text) => {
  if (PE_INDEX.has(text)) return PE_INDEX.get(text);
  const node = parsePE(text);
  const id = PE_TABLE.length;
  PE_TABLE.push(node);
  const name = PE_PREFIX + id;
  PE_INDEX.set(text, name);
  return name;
};

const rewriteBrace = (src, i) => {
  const close = braceClose(src, i + 2);
  if (close < 0) return { text: '${', end: i + 2 };
  const inner = src.slice(i + 2, close);
  if (/^(?:[A-Za-z_][A-Za-z0-9_]*|[0-9]+|[?#@*$!]|#[A-Za-z_][A-Za-z0-9_]*)$/.test(inner) || inner.startsWith(PE_PREFIX)) return { text: src.slice(i, close + 1), end: close + 1 };
  try {
    return { text: '${' + registerPE(inner) + '}', end: close + 1 };
  } catch {
    return { text: src.slice(i, close + 1), end: close + 1 };
  }
};

const arithmeticSpan = (src, i) => {
  let depth = 2;
  for (let j = i + 2; j < src.length; j++) {
    if (src[j] === '(') depth++;
    else if (src[j] === ')' && --depth === 0) return src[j - 1] === ')' ? { inner: src.slice(i + 2, j - 1), end: j + 1 } : null;
  }
  return null;
};

const scanBody = (text) => {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') {
      out += text.slice(i, i + 2);
      i++;
    } else if (c === '$' && text[i + 1] === '{') {
      const r = rewriteBrace(text, i);
      out += r.text;
      i = r.end - 1;
    } else out += c;
  }
  return out;
};

const scanDoubleQuoted = (src, i) => {
  let out = '"';
  for (let j = i + 1; j < src.length; j++) {
    const c = src[j];
    if (c === '\\') {
      out += src.slice(j, j + 2);
      j++;
    } else if (c === '"') return { text: out + '"', end: j + 1 };
    else if (c === '$' && src[j + 1] === '{') {
      const r = rewriteBrace(src, j);
      out += r.text;
      j = r.end - 1;
    } else if (c === '$' && src[j + 1] === '(' && src[j + 2] !== '(') {
      const close = skipParen(src, j + 1);
      if (close < 0) return { text: out + src.slice(j), end: src.length };
      out += '$(' + scanSource(src.slice(j + 2, close), true) + ')';
      j = close;
    } else out += c;
  }
  return { text: out, end: src.length };
};

const readHeredocWord = (src, i) => {
  let j = i;
  let delim = '';
  let quoted = false;
  while (j < src.length && !/[\s;&|<>()]/.test(src[j])) {
    const c = src[j];
    if (c === "'") {
      const end = skipSingle(src, j);
      const stop = end < 0 ? src.length : end;
      delim += src.slice(j + 1, stop);
      quoted = true;
      j = stop + 1;
    } else if (c === '"') {
      const end = src.indexOf('"', j + 1);
      const stop = end < 0 ? src.length : end;
      delim += src.slice(j + 1, stop);
      quoted = true;
      j = stop + 1;
    } else if (c === '\\') {
      delim += src[j + 1] ?? '';
      quoted = true;
      j += 2;
    } else {
      delim += c;
      j++;
    }
  }
  return { delim, quoted, end: j };
};

function scanSource(src, heredocs = true) {
  let out = '';
  const pending = [];
  let i = 0;
  const atWordStart = () => i === 0 || /[\s;&|(]/.test(src[i - 1]);
  while (i < src.length) {
    const c = src[i];
    if (c === '\\') {
      out += src.slice(i, i + 2);
      i += 2;
    } else if (c === "'") {
      const end = skipSingle(src, i);
      if (end < 0) {
        out += src.slice(i);
        break;
      }
      out += src.slice(i, end + 1);
      i = end + 1;
    } else if (c === '"') {
      const r = scanDoubleQuoted(src, i);
      out += r.text;
      i = r.end;
    } else if (c === '`') {
      let end = i + 1;
      while (end < src.length && src[end] !== '`') end += src[end] === '\\' ? 2 : 1;
      out += src.slice(i, end + 1);
      i = end + 1;
    } else if (c === '#' && atWordStart()) {
      let end = src.indexOf('\n', i);
      if (end < 0) end = src.length;
      out += src.slice(i, end);
      i = end;
    } else if (c === '$') {
      const d = src[i + 1];
      if (d === '{') {
        const r = rewriteBrace(src, i);
        out += r.text;
        i = r.end;
      } else if (d === "'") {
        const r = ansiC(src, i);
        if (r) {
          out += r.text;
          i = r.end;
        } else {
          out += c;
          i++;
        }
      } else if (d === '(' && src[i + 2] === '(') {
        const close = skipParen(src, i + 1);
        if (close < 0 || src[close - 1] !== ')') {
          out += '$((';
          i += 3;
        } else {
          out += '$((' + scanSource(src.slice(i + 3, close - 1), false) + '))';
          i = close + 1;
        }
      } else if (d === '(') {
        const close = skipParen(src, i + 1);
        if (close < 0) {
          out += '$(';
          i += 2;
        } else {
          out += '$(' + scanSource(src.slice(i + 2, close), true) + ')';
          i = close + 1;
        }
      } else if (d !== undefined && /[#?$!@*\-0-9_]/.test(d)) {
        out += c + d;
        i += 2;
      } else {
        out += c;
        i++;
      }
    } else if (c === '(' && src[i + 1] === '(' && atWordStart()) {
      const span = arithmeticSpan(src, i);
      if (span) {
        out += '((' + scanSource(span.inner, false) + '))';
        i = span.end;
      } else {
        out += c;
        i++;
      }
    } else if (c === '<' && src.startsWith('<<<', i)) {
      out += '<<<';
      i += 3;
    } else if (c === '>' && src[i + 1] === '|') {
      out += '>';
      i += 2;
    } else if (c === '<' && src[i + 1] === '(' && (i === 0 || /[\s=]/.test(src[i - 1]))) {
      const close = skipParen(src, i + 1);
      if (close < 0) {
        out += c;
        i++;
      } else {
        out += `"$(__tbps ${quoteSingle(scanSource(src.slice(i + 2, close), true))})"`;
        i = close + 1;
      }
    } else if (c === '+' && src[i + 1] === '=' && src[i + 2] === '(' && /(^|[\s;&|(])[A-Za-z_][A-Za-z0-9_]*$/.test(out)) {
      out += '=(__TBAPP ';
      i += 3;
    } else if (heredocs && c === '<' && src[i + 1] === '<') {
      let j = i + 2;
      let strip = false;
      if (src[j] === '-') {
        strip = true;
        j++;
      }
      while (src[j] === ' ' || src[j] === '\t') j++;
      const word = readHeredocWord(src, j);
      out += src.slice(i, word.end);
      pending.push({ delim: word.delim, quoted: word.quoted, strip });
      i = word.end;
    } else if (c === '\n') {
      out += c;
      i++;
      while (pending.length) {
        const doc = pending.shift();
        const lines = [];
        let closed = false;
        while (i < src.length) {
          let end = src.indexOf('\n', i);
          if (end < 0) end = src.length;
          const line = src.slice(i, end);
          const bare = doc.strip ? line.replace(/^\t+/, '') : line;
          i = Math.min(src.length, end + 1);
          if (bare === doc.delim) {
            closed = true;
            const body = lines.join('');
            out += (doc.quoted ? body : scanBody(body)) + line + (end < src.length ? '\n' : '');
            break;
          }
          lines.push(line + (end < src.length ? '\n' : ''));
        }
        if (!closed) {
          const body = lines.join('');
          out += doc.quoted ? body : scanBody(body);
        }
      }
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

export const prepareSource = (src) => {
  try {
    return scanSource(src, true);
  } catch {
    return src;
  }
};

const CLASSES = {
  alpha: 'a-zA-Z',
  digit: '0-9',
  alnum: 'a-zA-Z0-9',
  upper: 'A-Z',
  lower: 'a-z',
  space: ' \\t\\n\\r\\f\\v',
  blank: ' \\t',
  punct: '!-\\/:-@\\[-`{-~',
  print: ' -~',
  graph: '!-~',
  cntrl: '\\x00-\\x1f\\x7f',
  xdigit: '0-9A-Fa-f',
  word: 'A-Za-z0-9_',
};

const escapeRe = (ch) => ch.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');

const bracket = (pat, i) => {
  let j = i + 1;
  let negate = false;
  if (pat[j] === '!' || pat[j] === '^') {
    negate = true;
    j++;
  }
  let body = '';
  let first = true;
  while (j < pat.length) {
    const c = pat[j];
    if (c === ']' && !first) {
      return { source: `[${negate ? '^' : ''}${body}]`, end: j + 1 };
    }
    first = false;
    if (c === '[' && pat[j + 1] === ':') {
      const close = pat.indexOf(':]', j + 2);
      if (close > 0) {
        const cls = CLASSES[pat.slice(j + 2, close)];
        if (cls) {
          body += cls;
          j = close + 2;
          continue;
        }
      }
    }
    if (c === '\\' && j + 1 < pat.length) {
      body += escapeRe(pat[j + 1]);
      j += 2;
      continue;
    }
    if (c === '-' && body !== '' && pat[j + 1] !== ']') {
      body += '-';
      j++;
      continue;
    }
    body += escapeRe(c);
    j++;
  }
  return null;
};

const groupEnd = (pat, open) => {
  let depth = 0;
  for (let i = open; i < pat.length; i++) {
    const c = pat[i];
    if (c === '\\') i++;
    else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i;
  }
  return -1;
};

const splitAlternatives = (body) => {
  const out = [];
  let depth = 0;
  let cur = '';
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '\\') {
      cur += body.slice(i, i + 2);
      i++;
    } else if (c === '(') {
      depth++;
      cur += c;
    } else if (c === ')') {
      depth--;
      cur += c;
    } else if (c === '|' && depth === 0) {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out;
};

const globSource = (pat, opts) => {
  let out = '';
  for (let i = 0; i < pat.length; i++) {
    const c = pat[i];
    if (opts.extglob && '@+!*?'.includes(c) && pat[i + 1] === '(') {
      const close = groupEnd(pat, i + 1);
      if (close > 0) {
        const alts = splitAlternatives(pat.slice(i + 2, close)).map((alt) => globSource(alt, opts)).join('|');
        const rest = globSource(pat.slice(close + 1), opts);
        if (c === '@') out += `(?:${alts})`;
        else if (c === '?') out += `(?:${alts})?`;
        else if (c === '*') out += `(?:${alts})*`;
        else if (c === '+') out += `(?:${alts})+`;
        else return out + `(?!(?:${alts})(?:${rest})$)[^]*?` + rest;
        i = close;
        continue;
      }
    }
    if (c === '\\') {
      out += escapeRe(pat[i + 1] ?? '\\');
      i++;
    } else if (c === '*') out += opts.path ? '[^/]*' : '[^]*';
    else if (c === '?') out += opts.path ? '[^/]' : '[^]';
    else if (c === '[') {
      const b = bracket(pat, i);
      if (b) {
        out += b.source;
        i = b.end - 1;
      } else out += '\\[';
    } else out += escapeRe(c);
  }
  return out;
};

const regexCache = new Map();

export const globToRegExp = (pat, { extglob = true, path = false, nocase = false, anchor = true } = {}) => {
  const key = `${pat}\u0000${extglob}${path}${nocase}${anchor}`;
  let re = regexCache.get(key);
  if (!re) {
    const source = globSource(pat, { extglob, path });
    re = new RegExp(anchor ? `^(?:${source})$` : source, nocase ? 'iu' : 'u');
    if (regexCache.size > 500) regexCache.clear();
    regexCache.set(key, re);
  }
  return re;
};

export const matchGlob = (pat, text, opts = {}) => globToRegExp(pat, opts).test(text);

export const hasMagic = (pat, extglob = false) => /(^|[^\\])(\\\\)*[*?[]/.test(pat) || (extglob && EXT_MAGIC.test(pat));

const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export const globFiles = (pattern, env) => {
  const { cwd, fs, dotglob = false, nocase = false, extglob = false, globstar = false } = env;
  const absolute = pattern.startsWith('/');
  const segments = pattern.split(/(?<!\\)\//);
  const trailing = segments.length > 1 && segments.at(-1) === '';
  const parts = segments.filter((segment) => segment !== '');
  let candidates = [{ shown: absolute ? '/' : '', real: absolute ? '/' : cwd }];
  const join = (base, name) => (base === '' ? name : base.endsWith('/') ? base + name : base + '/' + name);
  const realJoin = (base, name) => (base === '/' ? '/' + name : base + '/' + name);
  const isDir = (path) => {
    try {
      return fs.statSync(path).isDirectory();
    } catch {
      return false;
    }
  };
  const exists = (path) => {
    try {
      return fs.existsSync(path) || Boolean(fs.lstatSync(path));
    } catch {
      return false;
    }
  };
  const walkAll = (dir, shown, out) => {
    let names;
    try {
      names = fs.readdirSync(dir);
    } catch {
      return;
    }
    for (const name of names) {
      if (name.startsWith('.') && !dotglob) continue;
      const real = realJoin(dir, name);
      if (isDir(real)) {
        const next = { shown: join(shown, name), real };
        out.push(next);
        walkAll(real, next.shown, out);
      }
    }
  };
  for (let s = 0; s < parts.length; s++) {
    const segment = parts[s];
    const last = s === parts.length - 1;
    const next = [];
    if (globstar && segment === '**') {
      for (const cand of candidates) {
        next.push(cand);
        walkAll(cand.real, cand.shown, next);
      }
      candidates = next;
      continue;
    }
    if (!hasMagic(segment, extglob)) {
      const literal = unescapeGlob(segment);
      for (const cand of candidates) {
        const real = realJoin(cand.real, literal);
        if (exists(real) && (last || isDir(real))) next.push({ shown: join(cand.shown, literal), real });
      }
    } else {
      const re = globToRegExp(segment, { extglob, nocase, path: true });
      const showHidden = dotglob || segment.startsWith('.') || segment.startsWith('\\.');
      for (const cand of candidates) {
        let names;
        try {
          names = fs.readdirSync(cand.real);
        } catch {
          continue;
        }
        for (const name of names) {
          if (name.startsWith('.') && !showHidden) continue;
          if (!re.test(name)) continue;
          const real = realJoin(cand.real, name);
          if (!last && !isDir(real)) continue;
          next.push({ shown: join(cand.shown, name), real });
        }
      }
    }
    candidates = next;
    if (!candidates.length) return [];
  }
  let results = candidates.map((cand) => cand.shown);
  if (trailing) results = candidates.filter((cand) => isDir(cand.real)).map((cand) => cand.shown + '/');
  return [...new Set(results)].sort(compare);
};

const parseRange = (text) => {
  const m = /^(-?\d+)\.\.(-?\d+)(?:\.\.(-?\d+))?$/.exec(text);
  if (m) {
    const from = Number(m[1]);
    const to = Number(m[2]);
    const step = Math.abs(Number(m[3] ?? 1)) || 1;
    const width = /^-?0\d/.test(m[1]) || /^-?0\d/.test(m[2]) ? Math.max(m[1].replace('-', '').length, m[2].replace('-', '').length) : 0;
    const out = [];
    if (from <= to) for (let n = from; n <= to; n += step) out.push(n);
    else for (let n = from; n >= to; n -= step) out.push(n);
    return out.map((n) => (width ? (n < 0 ? '-' : '') + String(Math.abs(n)).padStart(width, '0') : String(n)));
  }
  const l = /^([A-Za-z])\.\.([A-Za-z])(?:\.\.(-?\d+))?$/.exec(text);
  if (l) {
    const from = l[1].charCodeAt(0);
    const to = l[2].charCodeAt(0);
    const step = Math.abs(Number(l[3] ?? 1)) || 1;
    const out = [];
    if (from <= to) for (let n = from; n <= to; n += step) out.push(String.fromCharCode(n));
    else for (let n = from; n >= to; n -= step) out.push(String.fromCharCode(n));
    return out;
  }
  return null;
};

const expandBraceTokens = (tokens) => {
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i] !== '{') continue;
    let depth = 0;
    let close = -1;
    const commas = [];
    for (let j = i; j < tokens.length; j++) {
      const t = tokens[j];
      if (t === '{') depth++;
      else if (t === '}') {
        depth--;
        if (depth === 0) {
          close = j;
          break;
        }
      } else if (t === ',' && depth === 1) commas.push(j);
    }
    if (close < 0) continue;
    const prefix = tokens.slice(0, i);
    const suffix = tokens.slice(close + 1);
    if (commas.length) {
      const bounds = [i, ...commas, close];
      const results = [];
      for (let b = 0; b < bounds.length - 1; b++) {
        const alt = tokens.slice(bounds[b] + 1, bounds[b + 1]);
        for (const variant of expandBraceTokens([...prefix, ...alt, ...suffix])) results.push(variant);
      }
      return results;
    }
    const inner = tokens.slice(i + 1, close);
    if (inner.every((t) => typeof t === 'string')) {
      const seq = parseRange(inner.join(''));
      if (seq) return seq.flatMap((item) => expandBraceTokens([...prefix, ...item.split(''), ...suffix]));
    }
  }
  return [tokens];
};

export const braceExpandParts = (parts) => {
  if (!parts.some((part) => part.k === 'lit' && /[{]/.test(part.s))) return [parts];
  const tokens = [];
  for (const part of parts) {
    if (part.k === 'lit') tokens.push(...part.s.split(''));
    else tokens.push(part);
  }
  const variants = expandBraceTokens(tokens);
  if (variants.length === 1 && variants[0] === tokens) return [parts];
  return variants.map((variant) => {
    const out = [];
    for (const token of variant) {
      if (typeof token === 'string') {
        const last = out.at(-1);
        if (last && last.k === 'lit') last.s += token;
        else out.push({ k: 'lit', s: token });
      } else out.push(token);
    }
    return out;
  });
};

export class ArithError extends Error {}

const ARITH_OPS = ['<<=', '>>=', '**', '++', '--', '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '+=', '-=', '*=', '/=', '%=', '&=', '^=', '|=', '+', '-', '*', '/', '%', '<', '>', '=', '!', '~', '&', '^', '|', '?', ':', ',', '(', ')'];

const arithTokens = (src) => {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const num = /^(?:0[xX][0-9a-fA-F]+|[0-9]+#[0-9a-zA-Z@_]+|[0-9]+)/.exec(src.slice(i));
    if (num) {
      out.push({ t: 'num', text: num[0] });
      i += num[0].length;
      continue;
    }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
    if (id) {
      i += id[0].length;
      if (src[i] === '[') {
        let depth = 0;
        let j = i;
        for (; j < src.length; j++) {
          if (src[j] === '[') depth++;
          else if (src[j] === ']' && --depth === 0) break;
        }
        if (j >= src.length) throw new ArithError(`${src}: syntax error: unterminated subscript`);
        out.push({ t: 'id', name: id[0], raw: src.slice(i + 1, j) });
        i = j + 1;
      } else out.push({ t: 'id', name: id[0] });
      continue;
    }
    const op = ARITH_OPS.find((candidate) => src.startsWith(candidate, i));
    if (!op) throw new ArithError(`${src}: syntax error: operand expected (error token is "${src.slice(i)}")`);
    out.push({ t: 'op', op });
    i += op.length;
  }
  return out;
};

const parseNumber = (text, src) => {
  if (/^0[xX]/.test(text)) return parseInt(text, 16);
  const based = /^([0-9]+)#(.+)$/.exec(text);
  if (based) {
    const base = Number(based[1]);
    if (base < 2 || base > 64) throw new ArithError(`${text}: invalid arithmetic base (error token is "${text}")`);
    let value = 0;
    for (const ch of based[2]) {
      const digit = /[0-9]/.test(ch) ? ch.charCodeAt(0) - 48 : /[a-z]/.test(ch) ? ch.charCodeAt(0) - 87 : /[A-Z]/.test(ch) ? (base <= 36 ? ch.charCodeAt(0) - 55 : ch.charCodeAt(0) - 29) : ch === '@' ? 62 : 63;
      if (digit >= base) throw new ArithError(`${text}: value too great for base (error token is "${text}")`);
      value = value * base + digit;
    }
    return value;
  }
  if (text.length > 1 && text[0] === '0') {
    if (/[89]/.test(text)) throw new ArithError(`${text}: value too great for base (error token is "${text}")`);
    return parseInt(text, 8);
  }
  return Number(text);
};

const wide = (n) => BigInt.asIntN(64, BigInt(Math.trunc(n)));
const narrow = (b) => Number(BigInt.asIntN(64, b));

const parseArith = (tokens, src) => {
  let pos = 0;
  const peek = () => tokens[pos];
  const isOp = (op) => tokens[pos]?.t === 'op' && tokens[pos].op === op;
  const fail = () => {
    const tok = tokens[pos];
    const near = tok ? (tok.t === 'op' ? tok.op : tok.text ?? tok.name) : '';
    throw new ArithError(tok ? `${src}: syntax error in expression (error token is "${near}")` : `${src}: syntax error: operand expected (error token is "${src.trim()}")`);
  };
  const expect = (op) => {
    if (!isOp(op)) fail();
    pos++;
  };
  const primary = () => {
    const tok = peek();
    if (!tok) fail();
    if (tok.t === 'num') {
      pos++;
      return { t: 'num', v: parseNumber(tok.text, src) };
    }
    if (tok.t === 'id') {
      pos++;
      return { t: 'var', name: tok.name, raw: tok.raw };
    }
    if (isOp('(')) {
      pos++;
      const inner = comma();
      expect(')');
      return inner;
    }
    return fail();
  };
  const postfix = () => {
    const node = primary();
    if (node.t === 'var' && (isOp('++') || isOp('--'))) {
      const op = tokens[pos++].op;
      return { t: 'inc', op, prefix: false, target: node };
    }
    return node;
  };
  const unary = () => {
    if (isOp('++') || isOp('--')) {
      const op = tokens[pos++].op;
      const target = unary();
      if (target.t !== 'var') fail();
      return { t: 'inc', op, prefix: true, target };
    }
    if (isOp('!') || isOp('~') || isOp('+') || isOp('-')) {
      const op = tokens[pos++].op;
      return { t: 'un', op, e: unary() };
    }
    return postfix();
  };
  const power = () => {
    const base = unary();
    if (isOp('**')) {
      pos++;
      return { t: 'bin', op: '**', l: base, r: power() };
    }
    return base;
  };
  const level = (ops, next) => () => {
    let left = next();
    while (tokens[pos]?.t === 'op' && ops.includes(tokens[pos].op)) {
      const op = tokens[pos++].op;
      left = { t: 'bin', op, l: left, r: next() };
    }
    return left;
  };
  const mul = level(['*', '/', '%'], power);
  const add = level(['+', '-'], mul);
  const shift = level(['<<', '>>'], add);
  const rel = level(['<', '<=', '>', '>='], shift);
  const eq = level(['==', '!='], rel);
  const band = level(['&'], eq);
  const bxor = level(['^'], band);
  const bor = level(['|'], bxor);
  const land = () => {
    let left = bor();
    while (isOp('&&')) {
      pos++;
      left = { t: 'and', l: left, r: bor() };
    }
    return left;
  };
  const lor = () => {
    let left = land();
    while (isOp('||')) {
      pos++;
      left = { t: 'or', l: left, r: land() };
    }
    return left;
  };
  const ternary = () => {
    const cond = lor();
    if (isOp('?')) {
      pos++;
      const a = assign();
      expect(':');
      const b = assign();
      return { t: 'cond', c: cond, a, b };
    }
    return cond;
  };
  const ASSIGN = ['=', '+=', '-=', '*=', '/=', '%=', '<<=', '>>=', '&=', '^=', '|='];
  function assign() {
    const left = ternary();
    if (left.t === 'var' && tokens[pos]?.t === 'op' && ASSIGN.includes(tokens[pos].op)) {
      const op = tokens[pos++].op;
      return { t: 'assign', op, target: left, e: assign() };
    }
    return left;
  }
  function comma() {
    let left = assign();
    while (isOp(',')) {
      pos++;
      left = { t: 'comma', l: left, r: assign() };
    }
    return left;
  }
  const tree = comma();
  if (pos < tokens.length) fail();
  return tree;
};

const applyBinary = (op, a, b, src) => {
  switch (op) {
    case '+': return a + b;
    case '-': return a - b;
    case '*': return a * b;
    case '/':
      if (b === 0) throw new ArithError(`${src}: division by 0 (error token is "${b}")`);
      return Math.trunc(a / b);
    case '%':
      if (b === 0) throw new ArithError(`${src}: division by 0 (error token is "${b}")`);
      return a % b;
    case '**': return b < 0 ? 0 : a ** b;
    case '<<': return narrow(wide(a) << wide(b));
    case '>>': return narrow(wide(a) >> wide(b));
    case '<': return a < b ? 1 : 0;
    case '<=': return a <= b ? 1 : 0;
    case '>': return a > b ? 1 : 0;
    case '>=': return a >= b ? 1 : 0;
    case '==': return a === b ? 1 : 0;
    case '!=': return a !== b ? 1 : 0;
    case '&': return narrow(wide(a) & wide(b));
    case '^': return narrow(wide(a) ^ wide(b));
    case '|': return narrow(wide(a) | wide(b));
    default: throw new ArithError(`${src}: unsupported operator ${op}`);
  }
};

export const evaluateArith = (src, h, depth = 0) => {
  if (depth > 16) throw new ArithError(`${src}: expression recursion level exceeded`);
  const trimmed = src.trim();
  if (trimmed === '') return 0;
  const tree = parseArith(arithTokens(trimmed), trimmed);
  const read = (node) => {
    const raw = node.raw === undefined ? h.get(node.name) : h.getIdx(node.name, node.raw);
    if (raw === undefined || raw === '') return 0;
    if (/^-?\d+$/.test(raw.trim())) return Number(raw.trim());
    return evaluateArith(raw, h, depth + 1);
  };
  const write = (node, value) => {
    if (node.raw === undefined) h.set(node.name, String(value));
    else h.setIdx(node.name, node.raw, String(value));
    return value;
  };
  const ev = (node) => {
    switch (node.t) {
      case 'num': return node.v;
      case 'var': return read(node);
      case 'un': {
        const v = ev(node.e);
        if (node.op === '!') return v === 0 ? 1 : 0;
        if (node.op === '~') return narrow(~wide(v));
        if (node.op === '-') return -v;
        return v;
      }
      case 'bin': return applyBinary(node.op, ev(node.l), ev(node.r), trimmed);
      case 'and': return ev(node.l) !== 0 && ev(node.r) !== 0 ? 1 : 0;
      case 'or': return ev(node.l) !== 0 || ev(node.r) !== 0 ? 1 : 0;
      case 'cond': return ev(node.c) !== 0 ? ev(node.a) : ev(node.b);
      case 'comma': ev(node.l); return ev(node.r);
      case 'inc': {
        const before = read(node.target);
        const after = node.op === '++' ? before + 1 : before - 1;
        write(node.target, after);
        return node.prefix ? after : before;
      }
      case 'assign': {
        const rhs = ev(node.e);
        if (node.op === '=') return write(node.target, rhs);
        return write(node.target, applyBinary(node.op.slice(0, -1), read(node.target), rhs, trimmed));
      }
      default: throw new ArithError(`${trimmed}: syntax error`);
    }
  };
  return ev(tree);
};

const upperFirst = (s) => (s === '' ? s : [...s][0].toUpperCase() + [...s].slice(1).join(''));
const lowerFirst = (s) => (s === '' ? s : [...s][0].toLowerCase() + [...s].slice(1).join(''));

export const patternRemove = (value, pat, side, longest, opts) => {
  const re = globToRegExp(pat, opts);
  const chars = [...value];
  const n = chars.length;
  if (side === 'prefix') {
    const order = longest ? Array.from({ length: n + 1 }, (_, k) => n - k) : Array.from({ length: n + 1 }, (_, k) => k);
    for (const k of order) if (re.test(chars.slice(0, k).join(''))) return chars.slice(k).join('');
    return value;
  }
  const order = longest ? Array.from({ length: n + 1 }, (_, k) => k) : Array.from({ length: n + 1 }, (_, k) => n - k);
  for (const k of order) if (re.test(chars.slice(k).join(''))) return chars.slice(0, k).join('');
  return value;
};

export const patternReplace = (value, pat, repl, mode, opts) => {
  if (pat === '') return mode === 'start' ? repl + value : mode === 'end' ? value + repl : value;
  const chars = [...value];
  const n = chars.length;
  const re = globToRegExp(pat, opts);
  const longestFrom = (start) => {
    for (let end = n; end >= start; end--) if (re.test(chars.slice(start, end).join(''))) return end;
    return -1;
  };
  if (mode === 'start') {
    const end = longestFrom(0);
    return end < 0 ? value : repl + chars.slice(end).join('');
  }
  if (mode === 'end') {
    for (let start = 0; start <= n; start++) if (re.test(chars.slice(start).join(''))) return chars.slice(0, start).join('') + repl;
    return value;
  }
  let out = '';
  let i = 0;
  let done = false;
  while (i < n) {
    if (!(done && mode === 'first')) {
      const end = longestFrom(i);
      if (end > i) {
        out += repl;
        i = end;
        done = true;
        continue;
      }
    }
    out += chars[i];
    i++;
  }
  return out;
};

export const caseConvert = (value, op, pat, opts) => {
  const filter = pat === '' || pat === undefined ? null : globToRegExp(pat, opts);
  const apply = (ch, up) => (filter && !filter.test(ch) ? ch : up ? ch.toUpperCase() : ch.toLowerCase());
  const chars = [...value];
  if (op === '^^') return chars.map((ch) => apply(ch, true)).join('');
  if (op === ',,') return chars.map((ch) => apply(ch, false)).join('');
  if (op === '^') return chars.length ? apply(chars[0], true) + chars.slice(1).join('') : '';
  return chars.length ? apply(chars[0], false) + chars.slice(1).join('') : '';
};

class Builder {
  constructor(mode, ifs, host) {
    this.mode = mode;
    this.ifs = ifs;
    this.host = host;
    this.fields = [];
    this.cur = { lit: '', pat: '', glob: false, set: false };
  }

  isMagic(text) {
    return MAGIC.test(text) || (this.host.opts().extglob && EXT_MAGIC.test(text));
  }

  quoted(text) {
    const c = this.cur;
    c.lit += text;
    c.pat += this.mode === 'string' ? text : escapeGlob(text);
    c.set = true;
  }

  plain(text) {
    const c = this.cur;
    c.lit += text;
    c.pat += text;
    if (this.mode === 'words' && this.isMagic(text)) c.glob = true;
  }

  push() {
    this.fields.push(this.cur);
    this.cur = { lit: '', pat: '', glob: false, set: false };
  }

  nonEmpty() {
    return this.cur.lit !== '' || this.cur.set;
  }

  unquoted(text) {
    if (text === '') return;
    if (this.mode !== 'words') {
      this.plain(text);
      return;
    }
    const { ifs } = this;
    if (ifs === '') {
      this.plain(text);
      return;
    }
    let buf = '';
    const flush = () => {
      if (buf) {
        this.plain(buf);
        buf = '';
      }
    };
    for (const ch of text) {
      if (!ifs.includes(ch)) {
        buf += ch;
        continue;
      }
      flush();
      if (ch === ' ' || ch === '\t' || ch === '\n') {
        if (this.nonEmpty()) this.push();
      } else this.push();
    }
    flush();
  }

  breakQuoted() {
    if (this.mode === 'words') this.push();
    else this.plain(' ');
  }

  breakPlain() {
    if (this.mode === 'words') {
      if (this.nonEmpty()) this.push();
    } else this.plain(' ');
  }

  finish() {
    if (this.mode === 'pattern') return this.cur.pat;
    if (this.mode === 'string') return this.cur.lit;
    if (this.nonEmpty()) this.push();
    const out = [];
    const opts = this.host.opts();
    for (const field of this.fields) {
      if (field.glob && !opts.noglob) {
        const matches = globFiles(field.pat, this.host.globEnv());
        if (matches.length) out.push(...matches);
        else if (!opts.nullglob) out.push(field.lit);
      } else out.push(field.lit);
    }
    return out;
  }
}

const TILDE = /^~([^/]*)(\/|$)/;

export const createExpander = (host) => {
  const patOpts = () => ({ extglob: true, nocase: host.opts().nocasematch === true });

  const expandText = async (text) => {
    if (!text.includes('$') && !text.includes('`')) return text;
    const prepared = scanSource(text, false);
    const escaped = prepared.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const token = tokenize(`"${escaped}"`)[0];
    return runString(token.parts[0].parts);
  };

  const arithOf = async (src) => {
    const text = await expandText(src);
    return evaluateArith(text, host.arithHost());
  };

  const tildeText = (text) => {
    const m = TILDE.exec(text);
    if (!m) return null;
    const home = host.tilde(m[1]);
    if (home === undefined) return null;
    return home + text.slice(m[0].length - m[2].length);
  };

  const feedParam = async (b, node, quoted) => {
    const result = await paramExpand(node, quoted);
    if (result.list) {
      if (quoted) {
        if (result.star) b.quoted(result.list.join((host.getVar('IFS') ?? ' ')[0] ?? ''));
        else result.list.forEach((value, idx) => {
          if (idx > 0) b.breakQuoted();
          b.quoted(value);
        });
      } else {
        result.list.forEach((value, idx) => {
          if (idx > 0) b.breakPlain();
          b.unquoted(value);
        });
      }
    } else if (quoted) b.quoted(result.text);
    else b.unquoted(result.text);
  };

  const feedDouble = async (b, parts) => {
    if (parts.length === 0) {
      b.quoted('');
      return;
    }
    for (const part of parts) {
      if (part.k === 'sq' || part.k === 'lit') b.quoted(part.s);
      else if (part.k === 'cmd') b.quoted(await host.subst(part.src));
      else if (part.k === 'arith') b.quoted(String(await arithOf(part.src)));
      else if (part.k === 'param') await feedParam(b, part, true);
    }
  };

  const feed = async (b, parts) => {
    for (const part of parts) {
      if (part.k === 'lit') b.plain(part.s);
      else if (part.k === 'sq') b.quoted(part.s);
      else if (part.k === 'dq') await feedDouble(b, part.parts);
      else if (part.k === 'cmd') b.unquoted(await host.subst(part.src));
      else if (part.k === 'arith') b.unquoted(String(await arithOf(part.src)));
      else if (part.k === 'param') await feedParam(b, part, false);
    }
  };

  const prepareParts = (parts) => {
    const first = parts[0];
    if (first?.k === 'lit' && first.s.startsWith('~')) {
      const m = TILDE.exec(first.s);
      if (m && !(m[2] === '' && parts.length > 1)) {
        const home = host.tilde(m[1]);
        if (home !== undefined) {
          const rest = first.s.slice(m[0].length - m[2].length);
          return [{ k: 'sq', s: home }, ...(rest ? [{ k: 'lit', s: rest }] : []), ...parts.slice(1)];
        }
      }
    }
    return parts;
  };

  const prepareAssignment = (parts) => {
    const first = parts[0];
    if (first?.k !== 'lit' || !first.s.includes('~')) return prepareParts(parts);
    const pieces = first.s.split(':');
    const out = [];
    pieces.forEach((piece, idx) => {
      if (idx > 0) out.push({ k: 'lit', s: ':' });
      const m = piece.startsWith('~') ? TILDE.exec(piece) : null;
      const whole = idx === pieces.length - 1 && parts.length > 1;
      if (m && !(m[2] === '' && whole)) {
        const home = host.tilde(m[1]);
        if (home !== undefined) {
          out.push({ k: 'sq', s: home });
          const rest = piece.slice(m[0].length - m[2].length);
          if (rest) out.push({ k: 'lit', s: rest });
          return;
        }
      }
      if (piece) out.push({ k: 'lit', s: piece });
    });
    return [...out, ...parts.slice(1)];
  };

  const runMode = async (parts, mode) => {
    const b = new Builder(mode, host.getVar('IFS') ?? ' \t\n', host);
    await feed(b, parts);
    return b.finish();
  };

  const runString = (parts) => runMode(parts, 'string');

  const words = async (partsList) => {
    const out = [];
    for (const parts of partsList) {
      for (const variant of braceExpandParts(parts)) out.push(...await runMode(prepareParts(variant), 'words'));
    }
    return out;
  };

  const string = (parts) => runMode(prepareParts(parts), 'string');
  const assignment = (parts) => runMode(prepareAssignment(parts), 'string');
  const pattern = (parts) => runMode(prepareParts(parts), 'pattern');
  const body = (parts) => runMode(parts, 'string');

  const lookupTarget = async (node) => {
    let { name, index } = node;
    if (node.indirect) {
      const refName = host.getVar(name);
      if (refName === undefined) return { name, index, unset: true, ref: true };
      const m = /^([A-Za-z_][A-Za-z0-9_]*|[0-9]+|[?#@*$!-])(?:\[(.*)\])?$/.exec(refName);
      if (!m) return { name: refName, index: undefined, unset: true, ref: true };
      name = m[1];
      index = m[2];
    }
    if ((name === '@' || name === '*') && index === undefined) return { name, index, list: host.getList(name), star: name === '*' };
    if (index === '@' || index === '*') return { name, index, list: host.getList(name), star: index === '*' };
    const value = index !== undefined ? host.getElement(name, await indexText(name, index)) : host.getScalar(name);
    return { name, index, value };
  };

  const indexText = async (name, index) => (host.isAssoc(name) ? expandText(index) : String(await arithOf(index)));

  const perElement = (target, fn) => {
    if (target.list) return { list: target.list.map(fn), star: target.star };
    return { text: fn(target.value ?? '') };
  };

  const paramExpand = async (rawNode, quoted) => {
    const node = peNode(rawNode.name) ?? rawNode;
    if (node.prefixNames) {
      const names = host.varNames(node.name);
      return { list: names, star: node.prefixNames === '*' };
    }
    if (node.indirect && (node.index === '@' || node.index === '*')) return { list: host.getKeys(node.name), star: node.index === '*' };
    const target = await lookupTarget(node);
    if (node.length) {
      if (target.list) return { text: String(target.list.length) };
      return { text: String([...(target.value ?? '')].length) };
    }
    const unset = target.list ? target.list.length === 0 : target.value === undefined;
    const emptyish = target.list ? target.list.length === 0 : target.value === undefined || target.value === '';
    const op = node.op;
    if (op === null || op === undefined) {
      if (unset && host.opts().nounset && !['@', '*'].includes(node.name) && node.index !== '@' && node.index !== '*') host.fail(`${node.name}: unbound variable`);
      if (target.list) return { list: target.list, star: target.star };
      return { text: target.value ?? '' };
    }
    const alt = () => runString(node.word);
    const treatNull = op.startsWith(':');
    const isEmpty = treatNull ? emptyish : unset;
        if (op === '-' || op === ':-') {
      if (isEmpty) return { text: await alt() };
      return target.list ? { list: target.list, star: target.star } : { text: target.value ?? '' };
    }
    if (op === '+' || op === ':+') {
      if (isEmpty) return { text: '' };
      return { text: await alt() };
    }
    if (op === '=' || op === ':=') {
      if (isEmpty) {
        const value = await alt();
        if (node.index !== undefined && node.index !== '@' && node.index !== '*') host.setElement(target.name, await indexText(target.name, node.index), value);
        else host.setScalar(target.name, value);
        return { text: value };
      }
      return { text: target.value ?? '' };
    }
    if (op === '?' || op === ':?') {
      if (isEmpty) {
        const message = node.word.length ? await alt() : 'parameter null or not set';
        host.fail(`${node.name}: ${message}`);
      }
      return target.list ? { list: target.list, star: target.star } : { text: target.value ?? '' };
    }
    if (op === '#' || op === '##' || op === '%' || op === '%%') {
      const pat = await pattern(node.word);
      return perElement(target, (value) => patternRemove(value, pat, op[0] === '#' ? 'prefix' : 'suffix', op.length === 2, patOpts()));
    }
    if (op === '/' || op === '//' || op === '/#' || op === '/%') {
      const pat = await pattern(node.word);
      const repl = await runString(node.repl);
      const mode = op === '//' ? 'all' : op === '/#' ? 'start' : op === '/%' ? 'end' : 'first';
      return perElement(target, (value) => patternReplace(value, pat, repl, mode, patOpts()));
    }
    if (op === '^' || op === '^^' || op === ',' || op === ',,') {
      const pat = node.word.length ? await pattern(node.word) : '';
      return perElement(target, (value) => caseConvert(value, op, pat, patOpts()));
    }
    if (op === ':') {
      const offset = await arithOf(node.off);
      const length = node.len === null ? null : await arithOf(node.len);
      if (target.list) {
        let items = target.list;
        let start = offset;
        if (node.name === '@' || node.name === '*') {
          items = offset === 0 ? [host.getScalar('0') ?? '', ...target.list] : target.list;
          start = offset === 0 ? 0 : offset - 1;
        }
        if (start < 0) start = Math.max(0, items.length + start + (node.name === '@' || node.name === '*' ? 1 : 0));
        const end = length === null ? items.length : length < 0 ? items.length + length : start + length;
        return { list: items.slice(start, Math.max(start, end)), star: target.star };
      }
      const chars = [...(target.value ?? '')];
      let start = offset < 0 ? Math.max(0, chars.length + offset) : Math.min(offset, chars.length);
      let end = length === null ? chars.length : length < 0 ? chars.length + length : start + length;
      if (end < start) end = start;
      return { text: chars.slice(start, end).join('') };
    }
    if (op === '@') {
      const t = node.transform;
      const fn = {
        Q: (value) => quoteShell(value),
        U: (value) => value.toUpperCase(),
        L: (value) => value.toLowerCase(),
        u: (value) => upperFirst(value),
        l: (value) => lowerFirst(value),
        E: (value) => evalEscapes(value).text,
        P: (value) => value,
        a: () => '',
        A: (value) => `${target.name}=${quoteShell(value)}`,
        K: (value) => quoteShell(value),
      }[t];
      if (!fn) host.fail(`${node.name}: bad substitution`);
      return perElement(target, fn);
    }
    host.fail(`${node.name}: bad substitution`);
    return { text: '' };
  };

  const splitFields = (text) => {
    const b = new Builder('words', host.getVar('IFS') ?? ' \t\n', host);
    b.unquoted(text);
    if (b.nonEmpty()) b.push();
    return b.fields.map((field) => field.lit);
  };

  return { words, string, assignment, pattern, body, expandText, arith: arithOf, splitFields };
};
