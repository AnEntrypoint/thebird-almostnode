import { Exception, TypeError, ValueError, IndexError, OverflowError, Tuple, Dict, KW, tup, typeName } from './core.js';
import { ucd } from './unicodedata.js';
import { repr } from './format.js';

export const TEMPLATE = 1;
export const IGNORECASE = 2;
export const LOCALE = 4;
export const MULTILINE = 8;
export const DOTALL = 16;
export const UNICODE = 32;
export const VERBOSE = 64;
export const DEBUG = 128;
export const ASCII = 256;
export const NOFLAG = 0;
export const I = IGNORECASE;
export const L = LOCALE;
export const M = MULTILINE;
export const S = DOTALL;
export const U = UNICODE;
export const X = VERBOSE;
export const A = ASCII;
const TYPE_FLAGS = ASCII | LOCALE | UNICODE;
const FLAG_LETTERS = { i: IGNORECASE, L: LOCALE, m: MULTILINE, s: DOTALL, x: VERBOSE, a: ASCII, u: UNICODE };

export class PatternError extends Exception {
  __init__(msg, pattern = null, pos = null) {
    this.msg = msg;
    this.pattern = pattern;
    this.pos = pos;
    this.lineno = null;
    this.colno = null;
    let text = msg;
    if (pattern !== null && pos !== null) {
      const before = Array.from(pattern).slice(0, pos);
      this.lineno = before.filter((c) => c === '\n').length + 1;
      this.colno = pos - before.lastIndexOf('\n');
      text = `${msg} at position ${pos}`;
      if (pattern.includes('\n')) text += ` (line ${this.lineno}, column ${this.colno})`;
    }
    this.args = tup(text);
  }
}
export const error = PatternError;

const EXTRA_CASES = [
  [0x69, 0x131], [0x73, 0x17f], [0xb5, 0x3bc], [0x345, 0x3b9, 0x1fbe], [0x390, 0x1fd3], [0x3b0, 0x1fe3], [0x3b2, 0x3d0], [0x3b5, 0x3f5],
  [0x3b8, 0x3d1], [0x3ba, 0x3f0], [0x3c0, 0x3d6], [0x3c1, 0x3f1], [0x3c2, 0x3c3], [0x3c6, 0x3d5], [0x432, 0x1c80], [0x434, 0x1c81],
  [0x43e, 0x1c82], [0x441, 0x1c83], [0x442, 0x1c84, 0x1c85], [0x44a, 0x1c86], [0x463, 0x1c87], [0x1c88, 0xa64b], [0x1e61, 0x1e9b],
  [0xfb05, 0xfb06],
];
const FIXES = new Map(EXTRA_CASES.flatMap((group) => group.map((c) => [c, group.filter((d) => d !== c)])));

const MAXREPEAT = 4294967295;
const DIGITS = '0123456789';
const OCTDIGITS = '01234567';
const HEXDIGITS = '0123456789abcdefABCDEF';
const LETTERS = /^[A-Za-z]$/;
const WHITESPACE = ' \t\n\r\v\f';
const SPECIAL = '.\\[{()*+?^$|';
const ESCAPES = { '\\a': 7, '\\b': 8, '\\f': 12, '\\n': 10, '\\r': 13, '\\t': 9, '\\v': 11, '\\\\': 92 };
const CATEGORIES = { '\\d': ['digit', false], '\\D': ['digit', true], '\\s': ['space', false], '\\S': ['space', true], '\\w': ['word', false], '\\W': ['word', true] };
const ANCHORS = { '\\A': 'start', '\\b': 'boundary', '\\B': 'inside', '\\Z': 'end' };
const has = (set, c) => c !== null && c.length > 0 && set.includes(c);

class Source {
  constructor(pattern) {
    this.pattern = pattern;
    this.chars = Array.from(pattern);
    this.index = 0;
    this.advance();
  }
  advance() {
    let c = this.chars[this.index];
    if (c === undefined) {
      this.next = null;
      return;
    }
    if (c === '\\') {
      const d = this.chars[++this.index];
      if (d === undefined) throw new PatternError('bad escape (end of pattern)', this.pattern, this.chars.length - 1);
      c += d;
    }
    this.index++;
    this.next = c;
  }
  get() {
    const c = this.next;
    this.advance();
    return c;
  }
  match(c) {
    if (this.next !== c) return false;
    this.advance();
    return true;
  }
  getwhile(most, set) {
    let out = '';
    for (let i = 0; i < most; i++) {
      if (!has(set, this.next)) break;
      out += this.get();
    }
    return out;
  }
  getuntil(end, what) {
    let out = '';
    let size = 0;
    for (;;) {
      const c = this.get();
      if (c === null) {
        if (!out) throw this.error(`missing ${what}`);
        throw this.error(`missing ${end}, unterminated name`, size);
      }
      if (c === end) {
        if (!out) throw this.error(`missing ${what}`, 1);
        return out;
      }
      out += c;
      size += Array.from(c).length;
    }
  }
  tell() {
    return this.index - (this.next === null ? 0 : Array.from(this.next).length);
  }
  seek(index) {
    this.index = index;
    this.advance();
  }
  error(msg, back = 0) {
    return new PatternError(msg, this.pattern, this.tell() - back);
  }
}

const checkName = (source, name) => {
  const chars = Array.from(name);
  const valid = chars.every((c, i) => (i === 0 ? c === '_' || ucd.isXidStart(c.codePointAt(0)) : ucd.isXidContinue(c.codePointAt(0))));
  if (!valid) throw source.error(`bad character in group name ${repr(name)}`, chars.length + 1);
};

const widthOf = (nodes, state) => {
  let low = 0;
  let high = 0;
  for (const node of nodes) {
    switch (node.t) {
      case 'lit':
      case 'notlit':
      case 'set':
      case 'any':
        low++;
        high++;
        break;
      case 'branch': {
        const sizes = node.alts.map((alt) => widthOf(alt, state));
        low += Math.min(...sizes.map((w) => w[0]));
        high += Math.max(...sizes.map((w) => w[1]));
        break;
      }
      case 'group':
      case 'atomic': {
        const [i, j] = widthOf(node.body, state);
        low += i;
        high += j;
        break;
      }
      case 'repeat': {
        const [i, j] = widthOf(node.body, state);
        low += i * node.min;
        high += node.max === MAXREPEAT && j ? Infinity : j * node.max;
        break;
      }
      case 'ref': {
        const [i, j] = state.widths[node.group];
        low += i;
        high += j;
        break;
      }
      case 'cond': {
        const [i, j] = widthOf(node.yes, state);
        const [k, l] = node.no ? widthOf(node.no, state) : [0, 0];
        low += Math.min(i, k);
        high += Math.max(j, l);
        break;
      }
      default:
    }
  }
  return [low, high];
};

const literal = (cp) => ({ t: 'lit', cp });
const category = (name) => {
  const [kind, negate] = CATEGORIES[name];
  return { t: 'set', negate: false, items: [['cat', kind, negate]] };
};

const numericEscape = (source, escape) => {
  const c = escape[1];
  const size = c === 'x' ? 2 : c === 'u' ? 4 : c === 'U' ? 8 : 0;
  if (size) {
    const text = source.getwhile(size, HEXDIGITS);
    if (text.length !== size) throw source.error(`incomplete escape ${escape}${text}`, 2 + text.length);
    const value = parseInt(text, 16);
    if (value > 0x10ffff) throw source.error(`bad escape ${escape}${text}`, 2 + text.length);
    return value;
  }
  if (c === 'N') throw source.error('named unicode escapes are not supported', 2);
  return null;
};
const plainEscape = (source, escape) => {
  const chars = Array.from(escape);
  if (LETTERS.test(chars[1])) throw source.error(`bad escape ${escape}`, chars.length);
  return chars[1].codePointAt(0);
};

const classEscape = (source, escape) => {
  if (Object.hasOwn(ESCAPES, escape)) return ['lit', ESCAPES[escape]];
  if (Object.hasOwn(CATEGORIES, escape)) return category(escape).items[0];
  const value = numericEscape(source, escape);
  if (value !== null) return ['lit', value];
  const c = escape[1];
  if (OCTDIGITS.includes(c)) {
    const text = c + source.getwhile(2, OCTDIGITS);
    const code = parseInt(text, 8);
    if (code > 0o377) throw source.error(`octal escape value \\${text} outside of range 0-0o377`, text.length + 1);
    return ['lit', code];
  }
  if (DIGITS.includes(c)) throw source.error(`bad escape ${escape}`, 2);
  return ['lit', plainEscape(source, escape)];
};

const checkClosed = (source, state, group, size) => {
  if (!state.widths[group]) throw source.error('cannot refer to an open group', size);
};
const checkLookbehindGroup = (source, state, group) => {
  if (state.lookbehind === null) return;
  if (!state.widths[group]) throw source.error('cannot refer to an open group');
  if (group >= state.lookbehind) throw source.error('cannot refer to group defined in the same lookbehind subpattern');
};

const atomEscape = (source, escape, state) => {
  if (Object.hasOwn(ANCHORS, escape)) return { t: 'at', kind: ANCHORS[escape] };
  if (Object.hasOwn(CATEGORIES, escape)) return category(escape);
  if (Object.hasOwn(ESCAPES, escape)) return literal(ESCAPES[escape]);
  const value = numericEscape(source, escape);
  if (value !== null) return literal(value);
  const c = escape[1];
  if (c === '0') {
    const text = c + source.getwhile(2, OCTDIGITS);
    return literal(parseInt(text, 8));
  }
  if (DIGITS.includes(c)) {
    let text = c;
    if (has(DIGITS, source.next)) {
      text += source.get();
      if (OCTDIGITS.includes(text[0]) && OCTDIGITS.includes(text[1]) && has(OCTDIGITS, source.next)) {
        text += source.get();
        const code = parseInt(text, 8);
        if (code > 0o377) throw source.error(`octal escape value \\${text} outside of range 0-0o377`, text.length + 1);
        return literal(code);
      }
    }
    const group = Number(text);
    if (group < state.groups) {
      checkClosed(source, state, group, text.length + 1);
      checkLookbehindGroup(source, state, group);
      return { t: 'ref', group };
    }
    throw source.error(`invalid group reference ${group}`, text.length);
  }
  return literal(plainEscape(source, escape));
};

const parseFlags = (source, state, first) => {
  let c = first;
  let add = 0;
  let del = 0;
  if (c !== '-') {
    for (;;) {
      const flag = FLAG_LETTERS[c];
      if (c === 'L') throw source.error("bad inline flags: cannot use 'L' flag with a str pattern");
      add |= flag;
      if (flag & TYPE_FLAGS && (add & TYPE_FLAGS) !== flag) throw source.error("bad inline flags: flags 'a', 'u' and 'L' are incompatible");
      c = source.get();
      if (c === null) throw source.error('missing -, : or )');
      if (c === ')' || c === '-' || c === ':') break;
      if (!Object.hasOwn(FLAG_LETTERS, c)) throw source.error(ucd.isAlpha(c.codePointAt(0)) ? 'unknown flag' : 'missing -, : or )', c.length);
    }
  }
  if (c === ')') {
    state.flags |= add;
    return null;
  }
  if (add & DEBUG) throw source.error('bad inline flags: cannot turn on global flag', 1);
  if (c === '-') {
    c = source.get();
    if (c === null) throw source.error('missing flag');
    if (!Object.hasOwn(FLAG_LETTERS, c)) throw source.error(ucd.isAlpha(c.codePointAt(0)) ? 'unknown flag' : 'missing flag', c.length);
    for (;;) {
      const flag = FLAG_LETTERS[c];
      if (flag & TYPE_FLAGS) throw source.error("bad inline flags: cannot turn off flags 'a', 'u' and 'L'");
      del |= flag;
      c = source.get();
      if (c === null) throw source.error('missing :');
      if (c === ':') break;
      if (!Object.hasOwn(FLAG_LETTERS, c)) throw source.error(ucd.isAlpha(c.codePointAt(0)) ? 'unknown flag' : 'missing :', c.length);
    }
  }
  if (add & del) throw source.error('bad inline flags: flag turned on and off', 1);
  return [add, del];
};

const parseSet = (source) => {
  const here = source.tell() - 1;
  const items = [];
  const negate = source.match('^');
  const unterminated = () => source.error('unterminated character set', source.tell() - here);
  for (;;) {
    let c = source.get();
    if (c === null) throw unterminated();
    if (c === ']' && items.length) break;
    const first = c[0] === '\\' ? classEscape(source, c) : ['lit', c.codePointAt(0)];
    if (!source.match('-')) {
      items.push(first);
      continue;
    }
    const that = source.get();
    if (that === null) throw unterminated();
    if (that === ']') {
      items.push(first, ['lit', 45]);
      break;
    }
    const second = that[0] === '\\' ? classEscape(source, that) : ['lit', that.codePointAt(0)];
    if (first[0] !== 'lit' || second[0] !== 'lit' || second[1] < first[1]) throw source.error(`bad character range ${c}-${that}`, Array.from(c).length + 1 + Array.from(that).length);
    items.push(['range', first[1], second[1]]);
  }
  if (items.length === 1 && items[0][0] === 'lit') return { t: negate ? 'notlit' : 'lit', cp: items[0][1] };
  return { t: 'set', negate, items };
};

const parseSub = (source, state, verbose, nested) => {
  const alts = [];
  for (;;) {
    alts.push(parseSequence(source, state, verbose, nested + 1, !nested && !alts.length));
    if (!source.match('|')) break;
    if (!nested) verbose = state.flags & VERBOSE;
  }
  return alts.length === 1 ? alts[0] : [{ t: 'branch', alts }];
};

const parseRepeat = (source, out, c) => {
  const here = source.tell();
  let min = 0;
  let max = MAXREPEAT;
  if (c === '?') max = 1;
  else if (c === '+') min = 1;
  else if (c === '{') {
    if (source.next === '}') {
      out.push(literal(123));
      return;
    }
    const low = source.getwhile(Infinity, DIGITS);
    const high = source.match(',') ? source.getwhile(Infinity, DIGITS) : low;
    if (!source.match('}')) {
      out.push(literal(123));
      source.seek(here);
      return;
    }
    if (low) {
      min = Number(low);
      if (min >= MAXREPEAT) throw new OverflowError('the repetition number is too large');
    }
    if (high) {
      max = Number(high);
      if (max >= MAXREPEAT) throw new OverflowError('the repetition number is too large');
      if (max < min) throw source.error('min repeat greater than max repeat', source.tell() - here);
    }
  }
  let item = out[out.length - 1];
  if (!item || item.t === 'at') throw source.error('nothing to repeat', source.tell() - here + 1);
  if (item.t === 'repeat') throw source.error('multiple repeat', source.tell() - here + 1);
  const body = item.t === 'group' && item.group === null && !item.add && !item.del ? item.body : [item];
  const kind = source.match('?') ? 'lazy' : source.match('+') ? 'possessive' : 'greedy';
  out[out.length - 1] = { t: 'repeat', min, max, kind, body };
};

const parseSequence = (source, state, verbose, nested, first) => {
  const out = [];
  for (;;) {
    let c = source.next;
    if (c === null || c === '|' || c === ')') break;
    source.get();
    if (verbose) {
      if (has(WHITESPACE, c)) continue;
      if (c === '#') {
        for (;;) {
          c = source.get();
          if (c === null || c === '\n') break;
        }
        continue;
      }
    }
    if (c[0] === '\\') out.push(atomEscape(source, c, state));
    else if (!SPECIAL.includes(c)) out.push(literal(c.codePointAt(0)));
    else if (c === '[') out.push(parseSet(source));
    else if (c === '*' || c === '+' || c === '?' || c === '{') parseRepeat(source, out, c);
    else if (c === '.') out.push({ t: 'any' });
    else if (c === '^') out.push({ t: 'at', kind: 'begin' });
    else if (c === '$') out.push({ t: 'at', kind: 'finish' });
    else {
      const start = source.tell() - 1;
      let capture = true;
      let atomic = false;
      let name = null;
      let add = 0;
      let del = 0;
      const close = () => {
        if (!source.match(')')) throw source.error('missing ), unterminated subpattern', source.tell() - start);
      };
      if (source.match('?')) {
        let d = source.get();
        if (d === null) throw source.error('unexpected end of pattern');
        if (d === 'P') {
          if (source.match('<')) {
            name = source.getuntil('>', 'group name');
            checkName(source, name);
          } else if (source.match('=')) {
            const wanted = source.getuntil(')', 'group name');
            checkName(source, wanted);
            const group = state.names.get(wanted);
            if (group === undefined) throw source.error(`unknown group name ${repr(wanted)}`, Array.from(wanted).length + 1);
            checkClosed(source, state, group, Array.from(wanted).length + 1);
            checkLookbehindGroup(source, state, group);
            out.push({ t: 'ref', group });
            continue;
          } else {
            d = source.get();
            if (d === null) throw source.error('unexpected end of pattern');
            throw source.error(`unknown extension ?P${d}`, d.length + 2);
          }
        } else if (d === ':') capture = false;
        else if (d === '#') {
          for (;;) {
            if (source.next === null) throw source.error('missing ), unterminated comment', source.tell() - start);
            if (source.get() === ')') break;
          }
          continue;
        } else if (d === '=' || d === '!' || d === '<') {
          let ahead = true;
          let outer = null;
          if (d === '<') {
            d = source.get();
            if (d === null) throw source.error('unexpected end of pattern');
            if (d !== '=' && d !== '!') throw source.error(`unknown extension ?<${d}`, d.length + 2);
            ahead = false;
            outer = state.lookbehind;
            if (outer === null) state.lookbehind = state.groups;
          }
          const body = parseSub(source, state, verbose, nested + 1);
          if (!ahead && outer === null) state.lookbehind = null;
          close();
          let width = null;
          if (!ahead) {
            const [low, high] = widthOf(body, state);
            if (low !== high) throw new PatternError('look-behind requires fixed-width pattern');
            width = low;
          }
          out.push({ t: 'assert', ahead, negate: d === '!', body, width });
          continue;
        } else if (d === '(') {
          const wanted = source.getuntil(')', 'group name');
          let group;
          if (/^[0-9]+$/.test(wanted)) {
            group = Number(wanted);
            if (!group) throw source.error('bad group number', wanted.length + 1);
          } else {
            checkName(source, wanted);
            group = state.names.get(wanted);
            if (group === undefined) throw source.error(`unknown group name ${repr(wanted)}`, Array.from(wanted).length + 1);
          }
          checkLookbehindGroup(source, state, group);
          const yes = parseSequence(source, state, verbose, nested + 1, false);
          let no = null;
          if (source.match('|')) {
            no = parseSequence(source, state, verbose, nested + 1, false);
            if (source.next === '|') throw source.error('conditional backref with more than two branches');
          }
          close();
          out.push({ t: 'cond', group, yes, no });
          continue;
        } else if (d === '>') {
          capture = false;
          atomic = true;
        } else if (Object.hasOwn(FLAG_LETTERS, d) || d === '-') {
          const flags = parseFlags(source, state, d);
          if (flags === null) {
            if (!first || out.length) throw source.error('global flags not at the start of the expression', source.tell() - start);
            verbose = state.flags & VERBOSE;
            continue;
          }
          [add, del] = flags;
          capture = false;
        } else throw source.error(`unknown extension ?${d}`, d.length + 1);
      }
      let group = null;
      if (capture) {
        group = state.groups++;
        state.widths.push(null);
        if (name !== null) {
          if (state.names.has(name)) throw source.error(`redefinition of group name ${repr(name)} as group ${group}; was group ${state.names.get(name)}`, Array.from(name).length + 1);
          state.names.set(name, group);
        }
      }
      const inner = Boolean((verbose || add & VERBOSE) && !(del & VERBOSE));
      const body = parseSub(source, state, inner, nested + 1);
      close();
      if (group !== null) state.widths[group] = widthOf(body, state);
      out.push(atomic ? { t: 'atomic', body } : { t: 'group', group, add, del, body });
    }
  }
  for (let i = out.length - 1; i >= 0; i--) {
    const node = out[i];
    if (node.t === 'group' && node.group === null && !node.add && !node.del) out.splice(i, 1, ...node.body);
  }
  return out;
};

const parse = (pattern, flags) => {
  const source = new Source(pattern);
  const state = { flags, names: new Map(), groups: 1, widths: [null], lookbehind: null };
  const body = parseSub(source, state, flags & VERBOSE, 0);
  if (state.flags & LOCALE) throw new ValueError('cannot use LOCALE flag with a str pattern');
  if (!(state.flags & ASCII)) state.flags |= UNICODE;
  else if (state.flags & UNICODE) throw new ValueError('ASCII and UNICODE flags are incompatible');
  if (source.next !== null) throw source.error('unbalanced parenthesis');
  return { body, state };
};

const subBodies = (node) => (node.t === 'branch' ? node.alts : node.t === 'cond' ? [node.yes, node.no ?? []] : node.body ? [node.body] : []);

const capturesIn = (nodes, optional, out) => {
  for (const node of nodes) {
    if (node.t === 'group' && node.group !== null) out.push([node.group, optional]);
    const skippable = optional || node.t === 'branch' || node.t === 'cond' || (node.t === 'repeat' && node.min === 0) || (node.t === 'assert' && node.negate);
    for (const body of subBodies(node)) capturesIn(body, skippable, out);
  }
  return out;
};

const analyse = (nodes, info, skippable) => {
  for (const node of nodes) {
    if (node.t === 'cond') throw new PatternError('conditional groups are not supported');
    if (node.t === 'ref') {
      info.refs.add(node.group);
      if (info.optional.has(node.group)) throw new PatternError('backreference to a group that may not have matched is not supported');
    }
    if (node.t === 'group' && node.group !== null) {
      info.order.push(node.group);
      if (skippable) info.optional.add(node.group);
    }
    if (node.t === 'repeat' && node.max > 1) {
      if (widthOf(node.body, info.state)[0] === 0) throw new PatternError('repeating a pattern that can match an empty string is not supported');
      const loose = capturesIn(node.body, false, []).filter(([, optional]) => optional);
      if (loose.length) {
        if (node.kind === 'possessive') info.replays.push({ node, groups: loose.map(([group]) => group) });
        else for (const [group] of loose) info.unreliable.add(group);
      }
    }
    const inner = skippable || node.t === 'branch' || (node.t === 'repeat' && node.min === 0) || (node.t === 'assert' && node.negate);
    for (const body of subBodies(node)) analyse(body, info, inner);
  }
};
const postOrder = (nodes, out) => {
  for (const node of nodes) {
    for (const body of subBodies(node)) postOrder(body, out);
    if (node.t === 'group' && node.group !== null) out.push(node.group);
  }
  return out;
};

const CATEGORY_TESTS = {
  digit: (cp) => ucd.isDecimal(cp),
  space: (cp) => ucd.isSpace(cp),
  word: (cp) => cp === 95 || ucd.isAlnum(cp),
};
const ASCII_TESTS = {
  digit: (cp) => cp >= 48 && cp <= 57,
  space: (cp) => cp === 32 || (cp >= 9 && cp <= 13),
  word: (cp) => (cp >= 48 && cp <= 57) || (cp >= 65 && cp <= 90) || cp === 95 || (cp >= 97 && cp <= 122),
};
const asciiLower = (cp) => (cp >= 65 && cp <= 90 ? cp + 32 : cp);
const upperOf = (cp) => ucd.upperFull(cp).codePointAt(0);

const charset = (node, flags) => {
  const ignore = flags & IGNORECASE;
  const ascii = flags & ASCII;
  const out = { literals: new Set(), ranges: [], cats: [], folded: [], negate: false, lower: null, ascii };
  const cased = ascii ? (cp) => cp < 128 && LETTERS.test(String.fromCharCode(cp)) : (cp) => ucd.isCasedSimple(cp);
  const lower = ascii ? asciiLower : ucd.simpleLower;
  const addLiteral = (cp) => {
    out.literals.add(cp);
    if (!ascii) for (const other of FIXES.get(cp) ?? []) out.literals.add(other);
  };
  if (node.t === 'lit' || node.t === 'notlit') {
    out.negate = node.t === 'notlit';
    if (ignore && cased(node.cp)) {
      out.lower = lower;
      addLiteral(lower(node.cp));
    } else out.literals.add(node.cp);
    return out;
  }
  out.negate = node.negate;
  let hasCased = false;
  for (const [kind, first, second] of node.items) {
    if (kind === 'cat') out.cats.push([first, second]);
    else if (!ignore) {
      if (kind === 'lit') out.literals.add(first);
      else out.ranges.push([first, second]);
    } else if (kind === 'lit') {
      const value = lower(first);
      if (value > 0xffff) out.literals.add(value);
      else addLiteral(value);
      if (cased(value)) hasCased = true;
    } else {
      for (let cp = first; cp <= Math.min(second, 0xffff); cp++) {
        addLiteral(lower(cp));
        if (!hasCased && cased(cp)) hasCased = true;
      }
      if (second > 0xffff) {
        if (ascii) {
          out.ranges.push([Math.max(first, 0x10000), second]);
          for (let cp = Math.max(first, 0x10000); !hasCased && cp <= second; cp++) if (cased(cp)) hasCased = true;
        } else {
          out.folded.push([first, second]);
          hasCased = true;
        }
      }
    }
  }
  if (ignore && hasCased) out.lower = lower;
  return out;
};

const inside = (ranges, cp) => ranges.some(([low, high]) => cp >= low && cp <= high);
const baseTest = (set, cp) => {
  if (set.literals.has(cp) || inside(set.ranges, cp)) return true;
  const tests = set.ascii ? ASCII_TESTS : CATEGORY_TESTS;
  for (const [name, negate] of set.cats) if (tests[name](cp) !== negate) return true;
  return set.folded.length > 0 && (inside(set.folded, cp) || inside(set.folded, upperOf(cp)));
};
const matches = (set, cp) => baseTest(set, set.lower ? set.lower(cp) : cp) !== set.negate;

const SYNTAX = '^$\\.*+?()[]{}|/';
const plainChar = (cp) => {
  const c = String.fromCharCode(cp);
  if (cp >= 32 && cp < 127) return SYNTAX.includes(c) ? `\\${c}` : c;
  return `\\u{${cp.toString(16)}}`;
};
const classChar = (cp) => (cp >= 48 && cp <= 122 && /[0-9A-Za-z]/.test(String.fromCharCode(cp)) ? String.fromCharCode(cp) : cp >= 0x80 && (cp < 0xd800 || cp > 0xdfff) ? String.fromCodePoint(cp) : `\\u{${cp.toString(16)}}`);
const render = (ranges) => {
  if (!ranges.length) return '(?!)';
  if (ranges.length === 1 && ranges[0][0] === ranges[0][1]) return plainChar(ranges[0][0]);
  let out = '[';
  for (const [low, high] of ranges) out += low === high ? classChar(low) : high === low + 1 ? classChar(low) + classChar(high) : `${classChar(low)}-${classChar(high)}`;
  return `${out}]`;
};

const WORD_NODE = { t: 'set', negate: false, items: [['cat', 'word', false]] };

class Emitter {
  constructor(program, alphabet) {
    this.program = program;
    this.info = program.info;
    this.alphabet = alphabet;
    this.count = 0;
    this.map = [0];
    this.cache = new Map();
    this.marks = new Map();
  }
  class(node, flags) {
    const set = this.program.set(node, flags);
    let found = this.cache.get(set);
    if (found === undefined) {
      const ranges = [];
      for (const [cp, exemplar] of this.alphabet) {
        if (!matches(set, exemplar)) continue;
        const last = ranges[ranges.length - 1];
        if (last && last[1] === cp - 1) last[1] = cp;
        else ranges.push([cp, cp]);
      }
      found = render(ranges);
      this.cache.set(set, found);
    }
    return found;
  }
  atomic(build) {
    const number = ++this.count;
    const inner = build();
    return `(?=(${inner}))(?:\\${number})`;
  }
  sequence(nodes, flags) {
    let out = '';
    for (const node of nodes) out += this.node(node, flags);
    return out;
  }
  simple(nodes) {
    return nodes.every((n) => n.t === 'lit' || n.t === 'notlit' || n.t === 'set' || n.t === 'any' || n.t === 'at' || (n.t === 'branch' && n.alts.every((alt) => this.simple(alt))));
  }
  repeat(node, flags) {
    const { min, max, kind, body } = node;
    if (max === 0) return '';
    const quantifier = (min === 0 && max === MAXREPEAT ? '*' : min === 1 && max === MAXREPEAT ? '+' : min === 0 && max === 1 ? '?' : max === MAXREPEAT ? `{${min},}` : min === max ? `{${min}}` : `{${min},${max}}`) + (kind === 'lazy' ? '?' : '');
    const [only] = body;
    const unit = body.length === 1 && (only.t === 'lit' || only.t === 'notlit' || only.t === 'set' || only.t === 'any' || only.t === 'group');
    const nullable = max === 1 && widthOf(body, this.info.state)[0] === 0;
    const iteration = () => {
      const source = this.sequence(body, flags);
      if (unit && !source.startsWith('(?!')) return source;
      return `(?:${source})`;
    };
    const loop = () => {
      if (nullable && min === 1) return `(?:${this.sequence(body, flags)})`;
      if (nullable) return kind === 'lazy' ? `(?:|${this.sequence(body, flags)})` : `(?:${this.sequence(body, flags)}|)`;
      const single = body.length === 1 && (only.t === 'lit' || only.t === 'notlit' || only.t === 'set' || only.t === 'any');
      if (kind === 'possessive' && min > 1 && !single) return `(?:${this.atomic(() => this.sequence(body, flags))})${quantifier}`;
      return iteration() + quantifier;
    };
    if (kind !== 'possessive') return loop();
    const replay = this.info.replays.find((r) => r.node === node);
    if (!replay) return this.atomic(loop);
    return this.atomic(() => {
      const whole = ++this.count;
      const source = loop();
      this.marks.set(replay, { whole, body, flags });
      return `(${source})`;
    });
  }
  node(node, flags) {
    switch (node.t) {
      case 'lit':
      case 'notlit':
      case 'set':
        return this.class(node, flags);
      case 'any':
        return flags & DOTALL ? '[^]' : '[^\\n]';
      case 'at': {
        const many = flags & MULTILINE;
        if (node.kind === 'begin') return many ? '(?<![^\\n])' : '^';
        if (node.kind === 'start') return '^';
        if (node.kind === 'finish') return many ? '(?=\\n|$)' : '(?=\\n?$)';
        if (node.kind === 'end') return '$';
        const w = this.class(WORD_NODE, flags & ASCII);
        if (node.kind === 'boundary') return `(?:(?<=${w})(?!${w})|(?<!${w})(?=${w}))`;
        return `(?:(?<=${w})(?=${w})|(?<!${w})(?!${w})(?!^$))`;
      }
      case 'branch':
        return `(?:${node.alts.map((alt) => this.sequence(alt, flags)).join('|')})`;
      case 'group': {
        if (node.group === null) return `(?:${this.sequence(node.body, (flags & ~((node.add & TYPE_FLAGS ? TYPE_FLAGS : 0) | node.del)) | node.add)})`;
        this.map[node.group] = ++this.count;
        return `(${this.sequence(node.body, flags)})`;
      }
      case 'atomic':
        return this.atomic(() => this.sequence(node.body, flags));
      case 'repeat':
        return this.repeat(node, flags);
      case 'ref':
        if (flags & IGNORECASE) throw new PatternError('case-insensitive backreferences are not supported');
        return `(?:\\${this.map[node.group]})`;
      case 'assert': {
        const not = node.negate ? '!' : '=';
        if (node.ahead) return `(?:(?${not}${this.sequence(node.body, flags)}))`;
        const source = this.sequence(node.body, flags);
        if (this.simple(node.body)) return `(?:(?<${not}${source}))`;
        return `(?:(?<${not}(?=${source})[^]{${node.width}}))`;
      }
      default:
        throw new PatternError(`unsupported construct ${node.t}`);
    }
  }
}

const build = (program, alphabet, mode) => {
  const emitter = new Emitter(program, alphabet);
  let head = '';
  let rest = 0;
  if (mode === 'advance') {
    rest = ++emitter.count;
    head = '(?=([^]*))';
  }
  let source = emitter.sequence(program.body, program.state.flags);
  if (mode === 'full') source = `(?:${source})(?![^])`;
  else if (mode === 'advance') source = `${head}(?:${source})(?!\\${rest}(?![^]))`;
  return { source, map: emitter.map, marks: emitter.marks, emitter };
};

const FLAGSET = { search: 'gu', match: 'yu', full: 'yu', advance: 'yu' };
class Variant {
  constructor(program, alphabet) {
    this.program = program;
    this.alphabet = alphabet;
    this.made = {};
    this.indexed = {};
  }
  get(mode) {
    let found = this.made[mode];
    if (!found) {
      const { source, map, marks, emitter } = build(this.program, this.alphabet, mode);
      found = this.made[mode] = { regex: new RegExp(source, FLAGSET[mode]), map, marks, emitter, mode };
    }
    return found;
  }
  withIndices(made) {
    return (this.indexed[made.mode] ??= new RegExp(made.regex.source, `${FLAGSET[made.mode].replace('g', 'y')}d`));
  }
}

const ASCII_ALPHABET = Array.from({ length: 128 }, (_, i) => [i, i]);
const KEPT = 24;
const NARROW = /[^\x00-\x7f]/;
const EVERY_NARROW = /[^\x00-\x7f]/gu;
const standIn = (index) => (index < 0xd800 - 0x80 ? index + 0x80 : index + 0x880);
const translate = (subject, code) => subject.replace(EVERY_NARROW, (c) => String.fromCharCode(code(c.codePointAt(0))));

class Program {
  constructor(body, state) {
    this.body = body;
    this.state = state;
    const info = { state, refs: new Set(), optional: new Set(), unreliable: new Set(), order: [], replays: [] };
    analyse(body, info, false);
    for (const group of info.refs) if (info.unreliable.has(group)) throw new PatternError('backreference to a group inside a repeat is not supported');
    info.closing = postOrder(body, []);
    this.info = info;
    this.sets = new Map();
    this.current = null;
    this.kept = new Map();
    this.shapes = new Map();
    this.stand = new Map();
    this.exemplars = [];
    this.seeded = false;
  }
  set(node, flags) {
    const key = `${flags & (IGNORECASE | ASCII)}:${JSON.stringify(node)}`;
    let found = this.sets.get(key);
    if (!found) this.sets.set(key, (found = charset(node, flags)));
    return found;
  }
  representative(cp) {
    let found = this.stand.get(cp);
    if (found !== undefined) return found;
    let shape = '';
    for (const set of this.sets.values()) shape += matches(set, cp) ? '1' : '0';
    found = this.shapes.get(shape);
    if (found === undefined) {
      found = standIn(this.exemplars.length);
      this.shapes.set(shape, found);
      this.exemplars.push([found, cp]);
      this.current = null;
    }
    this.stand.set(cp, found);
    return found;
  }
  seed() {
    this.seeded = true;
    for (const set of [...this.sets.values()]) {
      for (const cp of set.literals) if (cp > 127) this.representative(cp);
    }
    for (const cp of [0xe9, 0xc9, 0x661, 0xa0, 0x2019, 0x2014, 0x2028, 0x4e00, 0x1f600, 0x1d400]) this.representative(cp);
  }
  standing() {
    if (!this.current) {
      const alphabet = ASCII_ALPHABET.concat(this.exemplars.slice().sort((a, b) => a[0] - b[0]));
      this.current = new Variant(this, alphabet);
    }
    return this.current;
  }
  literal(subject) {
    const sorted = [...new Set(Array.from(subject.match(EVERY_NARROW) ?? [], (c) => c.codePointAt(0)))].sort((a, b) => a - b);
    const key = sorted.join(',');
    let found = this.kept.get(key);
    if (!found) {
      if (this.kept.size >= KEPT) this.kept.delete(this.kept.keys().next().value);
      const codes = new Map(sorted.map((cp, i) => [cp, standIn(i)]));
      found = { codes, variant: new Variant(this, ASCII_ALPHABET.concat(sorted.map((cp) => [codes.get(cp), cp]))) };
    } else this.kept.delete(key);
    this.kept.set(key, found);
    return found;
  }
  prepare(subject) {
    if (this.info.refs.size) {
      const { codes, variant } = this.literal(subject);
      return { input: translate(subject, (cp) => codes.get(cp)), variant };
    }
    if (!NARROW.test(subject)) return { input: subject, variant: this.standing() };
    this.standing().get('search');
    if (!this.seeded) this.seed();
    const input = translate(subject, (cp) => this.representative(cp));
    return { input, variant: this.standing() };
  }
}

const SURROGATE = /[\ud800-\udfff]/;
class Text {
  constructor(value) {
    this.value = value;
    this.wide = SURROGATE.test(value);
    this.table = null;
  }
  offsets() {
    if (this.table) return this.table;
    const table = [];
    for (let i = 0; i < this.value.length; i += this.value.codePointAt(i) > 0xffff ? 2 : 1) table.push(i);
    table.push(this.value.length);
    return (this.table = table);
  }
  units(position) {
    return this.wide ? this.offsets()[position] : position;
  }
  slice(from, to = this.length) {
    return this.value.slice(this.units(from), this.units(to));
  }
  get length() {
    return this.wide ? this.offsets().length - 1 : this.value.length;
  }
}

const subjectOf = (string) => {
  if (typeof string === 'string') return string;
  if (string instanceof String) return string.valueOf();
  const kind = string === null || string === undefined ? 'NoneType' : typeName(string);
  throw new TypeError(`expected string or bytes-like object, got '${kind}'`);
};

const arrange = (method, args, names) => {
  const named = args.length && args[args.length - 1] instanceof KW ? args.pop().o : null;
  if (args.length > names.length) throw new TypeError(`${method}() takes at most ${names.length} arguments (${args.length} given)`);
  if (named) {
    for (const [key, value] of Object.entries(named)) {
      const at = names.indexOf(key);
      if (at < 0) throw new TypeError(`${method}() got an unexpected keyword argument '${key}'`);
      if (at < args.length && args[at] !== undefined) throw new TypeError(`argument for ${method}() given by name ('${key}') and position (${at + 1})`);
      args[at] = value;
    }
  }
  return args;
};

export class Match {
  constructor(pattern, text, string, subject, result, made, variant, pos, endpos) {
    this.re = pattern;
    this.string = string;
    this.pos = pos;
    this.endpos = endpos;
    this.text = text;
    this.subject = subject;
    this.result = result;
    this.made = made;
    this.variant = variant;
    this.spans = null;
    this.replayed = null;
  }
  number(group) {
    const names = this.re.names;
    if (typeof group === 'number' || typeof group === 'boolean') {
      const n = Number(group);
      if (Number.isInteger(n) && n >= 0 && n <= this.re.groups) return n;
    } else if (typeof group === 'string' || group instanceof String) {
      const found = names.get(group.valueOf());
      if (found !== undefined) return found;
    }
    throw new IndexError('no such group');
  }
  value(n) {
    if (n === 0) return this.text.slice(this.result.index, this.result.index + this.result[0].length);
    if (this.re.program.info.unreliable.has(n)) throw new PatternError(`the value of group ${n} inside a repeat cannot be reproduced`);
    if (this.made.marks.size) {
      const replayed = this.replay();
      if (replayed.has(n)) return this.text.slice(...replayed.get(n));
    }
    const found = this.result[this.made.map[n]];
    if (found === undefined || this.result.input === this.subject) return found;
    return this.text.slice(...this.indices()[this.made.map[n]]);
  }
  indices() {
    if (!this.spans) {
      const regex = this.variant.withIndices(this.made);
      regex.lastIndex = this.result.index;
      this.spans = regex.exec(this.result.input).indices;
    }
    return this.spans;
  }
  replay() {
    if (this.replayed) return this.replayed;
    this.replayed = new Map();
    for (const [replay, { whole, body, flags }] of this.made.marks) {
      const span = this.indices()[whole];
      if (!span) continue;
      const emitter = new Emitter(this.re.program, this.variant.alphabet);
      const source = emitter.sequence(body, flags);
      const regex = new RegExp(source, 'yud');
      const [from, to] = span;
      let at = from;
      while (at < to) {
        regex.lastIndex = at;
        const found = regex.exec(this.result.input);
        if (!found) break;
        for (const group of replay.groups) {
          const index = found.indices[emitter.map[group]];
          if (index) this.replayed.set(group, index);
        }
        at = regex.lastIndex;
      }
    }
    return this.replayed;
  }
  unit(n) {
    if (n === 0) return [this.result.index, this.result.index + this.result[0].length];
    if (this.value(n) === undefined) return null;
    if (this.made.marks.size) {
      const replayed = this.replay();
      if (replayed.has(n)) return replayed.get(n);
    }
    return this.indices()[this.made.map[n]];
  }
  group(...args) {
    const read = (g) => this.value(this.number(g)) ?? null;
    if (!args.length) return this.value(0);
    if (args.length === 1) return read(args[0]);
    return tup(...args.map(read));
  }
  getitem(group) {
    return this.value(this.number(group)) ?? null;
  }
  __getitem__(group) {
    return this.getitem(group);
  }
  groups(...args) {
    const [fallback = null] = arrange('groups', args, ['default']);
    const out = new Tuple();
    for (let n = 1; n <= this.re.groups; n++) out.push(this.value(n) ?? fallback);
    return out;
  }
  groupdict(...args) {
    const [fallback = null] = arrange('groupdict', args, ['default']);
    const out = new Dict();
    for (const [name, n] of this.re.names) out.set(name, this.value(n) ?? fallback);
    return out;
  }
  start(group = 0) {
    const span = this.unit(this.number(group));
    return span ? span[0] : -1;
  }
  end(group = 0) {
    const span = this.unit(this.number(group));
    return span ? span[1] : -1;
  }
  span(group = 0) {
    const span = this.unit(this.number(group));
    return span ? tup(span[0], span[1]) : tup(-1, -1);
  }
  get lastindex() {
    const order = this.re.program.info.closing;
    for (let i = order.length - 1; i >= 0; i--) if (this.value(order[i]) !== undefined) return order[i];
    return null;
  }
  get lastgroup() {
    const index = this.lastindex;
    if (index === null) return null;
    for (const [name, n] of this.re.names) if (n === index) return name;
    return null;
  }
  expand(...args) {
    const [template] = arrange('expand', args, ['template']);
    return fill(this.re.template(subjectOf(template)), this);
  }
  __bool__() {
    return true;
  }
  __repr__() {
    const span = `(${this.start()}, ${this.end()})`;
    return `<re.Match object; span=${span}, match=${Array.from(repr(this.value(0))).slice(0, 50).join('')}>`;
  }
}

const fill = (parts, match) => {
  let out = '';
  for (const part of parts) out += typeof part === 'string' ? part : (match.value(part) ?? '');
  return out;
};

const parseTemplate = (template, pattern) => {
  const source = new Source(template);
  const out = [];
  let text = '';
  const group = (index, back) => {
    if (index > pattern.groups) throw source.error(`invalid group reference ${index}`, back);
    if (text) out.push(text);
    text = '';
    out.push(index);
  };
  for (;;) {
    const token = source.get();
    if (token === null) break;
    if (token[0] !== '\\') {
      text += token;
      continue;
    }
    const c = String.fromCodePoint(token.codePointAt(1));
    if (c === 'g') {
      if (!source.match('<')) throw source.error('missing <');
      const name = source.getuntil('>', 'group name');
      let index;
      if (/^[0-9]+$/.test(name)) index = Number(name);
      else {
        checkName(source, name);
        index = pattern.names.get(name);
        if (index === undefined) throw new IndexError(`unknown group name ${repr(name)}`);
      }
      group(index, name.length + 1);
    } else if (c === '0') {
      const digits = c + source.getwhile(2, OCTDIGITS);
      text += String.fromCharCode(parseInt(digits, 8) & 0xff);
    } else if (DIGITS.includes(c)) {
      let digits = c;
      let octal = false;
      if (has(DIGITS, source.next)) {
        digits += source.get();
        if (OCTDIGITS.includes(c) && OCTDIGITS.includes(digits[1]) && has(OCTDIGITS, source.next)) {
          digits += source.get();
          octal = true;
          const code = parseInt(digits, 8);
          if (code > 0o377) throw source.error(`octal escape value \\${digits} outside of range 0-0o377`, digits.length + 1);
          text += String.fromCharCode(code);
        }
      }
      if (!octal) group(Number(digits), digits.length);
    } else if (Object.hasOwn(ESCAPES, token)) text += String.fromCharCode(ESCAPES[token]);
    else {
      if (LETTERS.test(c)) throw source.error(`bad escape ${token}`, token.length);
      text += token;
    }
  }
  if (text) out.push(text);
  return out;
};

export class Pattern {
  constructor(pattern, flags) {
    const { body, state } = parse(pattern, flags);
    this.pattern = pattern;
    this.flags = state.flags;
    this.groups = state.groups - 1;
    this.names = state.names;
    this.program = new Program(body, state);
    this.templates = new Map();
    this.program.prepare('').variant.get('search');
  }
  get groupindex() {
    return new Dict(this.names);
  }
  span(string, pos, endpos) {
    const value = subjectOf(string);
    const text = new Text(value);
    if (pos === undefined && endpos === undefined) return { text, subject: value, from: 0, pos: 0, endpos: null };
    const size = text.length;
    const clamp = (v, fallback) => {
      if (v === undefined || v === null) return fallback;
      if (!Number.isInteger(v)) throw new TypeError(`'${typeName(v)}' object cannot be interpreted as an integer`);
      return Math.min(Math.max(v, 0), size);
    };
    const first = clamp(pos, 0);
    const last = clamp(endpos, size);
    const subject = last < size ? value.slice(0, text.units(last)) : value;
    return { text, subject, from: first, pos: first, endpos: last, empty: last < first };
  }
  run(mode, string, pos, endpos) {
    const at = this.span(string, pos, endpos);
    if (at.empty) return null;
    const { input, variant } = this.program.prepare(at.subject);
    const made = variant.get(mode);
    made.regex.lastIndex = at.from;
    const result = made.regex.exec(input);
    return result ? new Match(this, at.text, string, at.subject, result, made, variant, at.pos, at.endpos ?? at.text.length) : null;
  }
  search(...args) {
    const [string, pos, endpos] = arrange('search', args, ['string', 'pos', 'endpos']);
    return this.run('search', string, pos, endpos);
  }
  match(...args) {
    const [string, pos, endpos] = arrange('match', args, ['string', 'pos', 'endpos']);
    return this.run('match', string, pos, endpos);
  }
  fullmatch(...args) {
    const [string, pos, endpos] = arrange('fullmatch', args, ['string', 'pos', 'endpos']);
    return this.run('full', string, pos, endpos);
  }
  *scan(string, at) {
    if (at.empty) return;
    const { input: subject, variant } = this.program.prepare(at.subject);
    const searching = variant.get('search');
    const endpos = at.endpos ?? at.text.length;
    let from = at.from;
    let advance = false;
    for (;;) {
      let made = searching;
      let result = null;
      if (advance) {
        made = variant.get('advance');
        made.regex.lastIndex = from;
        result = made.regex.exec(subject);
        if (!result) {
          if (from >= subject.length) return;
          made = searching;
          made.regex.lastIndex = from + 1;
          result = made.regex.exec(subject);
        }
      } else {
        made.regex.lastIndex = from;
        result = made.regex.exec(subject);
      }
      if (!result) return;
      from = result.index + result[0].length;
      advance = result[0].length === 0;
      yield new Match(this, at.text, string, at.subject, result, made, variant, at.pos, endpos);
    }
  }
  finditer(...args) {
    const [string, pos, endpos] = arrange('finditer', args, ['string', 'pos', 'endpos']);
    return this.scan(string, this.span(string, pos, endpos));
  }
  findall(...args) {
    const [string, pos, endpos] = arrange('findall', args, ['string', 'pos', 'endpos']);
    const out = [];
    for (const match of this.scan(string, this.span(string, pos, endpos))) {
      if (this.groups === 0) out.push(match.value(0));
      else if (this.groups === 1) out.push(match.value(1) ?? '');
      else out.push(match.groups(''));
    }
    return out;
  }
  template(repl) {
    let found = this.templates.get(repl);
    if (!found) {
      found = repl.includes('\\') ? parseTemplate(repl, this) : [repl];
      if (this.templates.size >= 64) this.templates.clear();
      this.templates.set(repl, found);
    }
    return found;
  }
  replace(repl, string, count) {
    let parts;
    if (typeof repl !== 'function' && typeof repl?.__call__ !== 'function') parts = this.template(subjectOf(repl));
    const call = parts ? null : typeof repl === 'function' ? repl : (m) => repl.__call__(m);
    if (count !== undefined && !Number.isInteger(count)) throw new TypeError(`'${typeName(count)}' object cannot be interpreted as an integer`);
    const at = this.span(string);
    const { subject, text } = at;
    let out = '';
    let last = 0;
    let n = 0;
    if (!count || count > 0) {
      for (const match of this.scan(string, at)) {
        const { index } = match.result;
        out += text.slice(last, index);
        if (parts) out += fill(parts, match);
        else {
          const made = call(match);
          if (made !== null && made !== undefined) {
            if (typeof made !== 'string' && !(made instanceof String)) throw new TypeError(`expected str instance, ${typeName(made)} found`);
            out += made;
          }
        }
        last = index + match.result[0].length;
        n++;
        if (count && n >= count) break;
      }
    }
    return [n ? out + text.slice(last) : subject, n];
  }
  sub(...args) {
    const [repl, string, count] = arrange('sub', args, ['repl', 'string', 'count']);
    return this.replace(repl, string, count)[0];
  }
  subn(...args) {
    const [repl, string, count] = arrange('subn', args, ['repl', 'string', 'count']);
    return tup(...this.replace(repl, string, count));
  }
  split(...args) {
    const [string, maxsplit = 0] = arrange('split', args, ['string', 'maxsplit']);
    const at = this.span(string);
    const { text } = at;
    const out = [];
    let last = 0;
    let n = 0;
    if (!maxsplit || maxsplit > 0) {
      for (const match of this.scan(string, at)) {
        const { index } = match.result;
        out.push(text.slice(last, index));
        for (let g = 1; g <= this.groups; g++) out.push(match.value(g) ?? null);
        last = index + match.result[0].length;
        n++;
        if (maxsplit && n >= maxsplit) break;
      }
    }
    out.push(text.slice(last));
    return out;
  }
  __eq__(other) {
    return other instanceof Pattern && other.pattern === this.pattern && other.flags === this.flags;
  }
  __hashkey__() {
    return `re.Pattern\u0000${this.flags}\u0000${this.pattern}`;
  }
  __repr__() {
    const names = [[IGNORECASE, 'IGNORECASE'], [MULTILINE, 'MULTILINE'], [DOTALL, 'DOTALL'], [VERBOSE, 'VERBOSE'], [DEBUG, 'DEBUG'], [ASCII, 'ASCII']];
    const flags = names.filter(([bit]) => this.flags & bit).map(([, name]) => `re.${name}`).join('|');
    return `re.compile(${Array.from(repr(this.pattern)).slice(0, 200).join('')}${flags ? `, ${flags}` : ''})`;
  }
}

const CACHE = new Map();
const compiled = (pattern, flags) => {
  const bits = Number(flags);
  if (pattern instanceof Pattern) {
    if (bits) throw new ValueError('cannot process flags argument with a compiled pattern');
    return pattern;
  }
  if (typeof pattern !== 'string' && !(pattern instanceof String)) throw new TypeError('first argument must be string or compiled pattern');
  const source = pattern.valueOf();
  const key = `${bits}\u0000${source}`;
  let found = CACHE.get(key);
  if (!found) {
    found = new Pattern(source, bits);
    if (CACHE.size >= 1024) CACHE.delete(CACHE.keys().next().value);
    CACHE.set(key, found);
  }
  return found;
};

export const compile = (...args) => {
  const [pattern, flags = 0] = arrange('compile', args, ['pattern', 'flags']);
  return compiled(pattern, flags);
};
const simple = (method) => (...args) => {
  const [pattern, string, flags = 0] = arrange(method, args, ['pattern', 'string', 'flags']);
  return compiled(pattern, flags)[method](string);
};
export const search = simple('search');
export const match = simple('match');
export const fullmatch = simple('fullmatch');
export const findall = simple('findall');
export const finditer = simple('finditer');
export const sub = (...args) => {
  const [pattern, repl, string, count = 0, flags = 0] = arrange('sub', args, ['pattern', 'repl', 'string', 'count', 'flags']);
  return compiled(pattern, flags).sub(repl, string, count);
};
export const subn = (...args) => {
  const [pattern, repl, string, count = 0, flags = 0] = arrange('subn', args, ['pattern', 'repl', 'string', 'count', 'flags']);
  return compiled(pattern, flags).subn(repl, string, count);
};
export const split = (...args) => {
  const [pattern, string, maxsplit = 0, flags = 0] = arrange('split', args, ['pattern', 'string', 'maxsplit', 'flags']);
  return compiled(pattern, flags).split(string, maxsplit);
};
export const purge = () => CACHE.clear();

const ESCAPED = /[()[\]{}?*+\-|^$\\.&~# \t\n\r\v\f]/g;
export const escape = (pattern) => subjectOf(pattern).replace(ESCAPED, '\\$&');
