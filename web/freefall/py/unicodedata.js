import * as T from './unicode_tables.js';
import { TypeError, ValueError, takeKw } from './core.js';

const CODES = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ+-*/';
const number = (text) => parseInt(text, 32);
const once = (make) => {
  let value;
  return () => value ?? (value = make());
};

const runTable = (text) => {
  const starts = [];
  const values = [];
  let at = 0;
  let digits = '';
  for (const c of text) {
    const code = CODES.indexOf(c);
    if (code < 0) {
      digits += c;
      continue;
    }
    starts.push(at);
    values.push(code);
    at += number(digits);
    digits = '';
  }
  return { starts: Int32Array.from(starts), values: Uint8Array.from(values) };
};

const upTo = (sorted, cp) => {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle] <= cp) low = middle + 1;
    else high = middle;
  }
  return low;
};

const runValue = (table, cp) => table.values[upTo(table.starts, cp) - 1];

const setTable = (text) => {
  const out = [];
  let at = 0;
  const parts = text ? text.split(' ') : [];
  for (let i = 0; i < parts.length; i += 2) {
    at += number(parts[i]);
    out.push(at);
    at += number(parts[i + 1]);
    out.push(at);
  }
  return Int32Array.from(out);
};
const member = (make) => {
  const table = once(() => setTable(make));
  return (cp) => (upTo(table(), cp) & 1) === 1;
};

const caseTable = (single, multi) => {
  const out = new Map();
  let at = 0;
  for (const entry of single.split(' ')) {
    const [gap, count, stride, delta] = entry.split(',').map(number);
    at += gap;
    for (let k = 0; k < count; k++) out.set(at + k * stride, String.fromCodePoint(at + k * stride + delta));
  }
  for (const entry of multi.split(';')) {
    const [c, ...to] = entry.split(',').map(number);
    out.set(c, String.fromCodePoint(...to));
  }
  return out;
};
const lowers = once(() => caseTable(T.LOWER, T.LOWER_MULTI));
const uppers = once(() => caseTable(T.UPPER, T.UPPER_MULTI));
const titles = once(() => caseTable(T.TITLE, T.TITLE_MULTI));
const folds = once(() => caseTable(T.FOLD, T.FOLD_MULTI));

const CATEGORIES = T.CATEGORIES.split(' ');
const code = (name) => CATEGORIES.indexOf(name);
const general = once(() => runTable(T.GENERAL));
const plane = once(() => {
  const { starts, values } = general();
  const out = new Uint8Array(0x10000);
  for (let i = 0; i < starts.length && starts[i] < 0x10000; i++) out.fill(values[i], starts[i], Math.min(0x10000, starts[i + 1] ?? 0x10000));
  return out;
});
const categoryCode = (cp) => (cp < 0x10000 ? plane()[cp] : runValue(general(), cp));
const bits = (names) => names.split(' ').reduce((all, name) => all | (1 << code(name)), 0);
const within = (mask) => (cp) => ((mask >>> categoryCode(cp)) & 1) === 1;

const isAlpha = within(bits('Lm Lt Lu Ll Lo'));
const isDecimal = within(bits('Nd'));
const isTitle = within(bits('Lt'));
const digitExtra = member(T.DIGIT_EXTRA);
const isDigit = (cp) => isDecimal(cp) || digitExtra(cp);
const isNumeric = member(T.NUMERIC);
const isAlnum = (cp) => isAlpha(cp) || isDigit(cp) || isNumeric(cp);
const isSpace = member(T.SPACE);
const hidden = within(bits('Cc Cf Cs Co Cn Zl Zp Zs'));
const isPrintable = (cp) => cp === 32 || !hidden(cp);
const upperLetter = within(bits('Lu'));
const lowerLetter = within(bits('Ll'));
const otherUpper = member(T.OTHER_UPPER);
const otherLower = member(T.OTHER_LOWER);
const isUpper = (cp) => upperLetter(cp) || otherUpper(cp);
const isLower = (cp) => lowerLetter(cp) || otherLower(cp);
const isCased = (cp) => isUpper(cp) || isLower(cp) || isTitle(cp);
const ignorableCategory = within(bits('Mn Me Cf Lm Sk'));
const ignorableExtra = member(T.IGNORABLE_EXTRA);
const isCaseIgnorable = (cp) => ignorableCategory(cp) || ignorableExtra(cp);
const isXidStart = member(T.XID_START);
const isXidContinue = member(T.XID_CONTINUE);
const isUnassigned = within(bits('Cn'));

const lowerFull = (cp) => lowers().get(cp) ?? String.fromCodePoint(cp);
const upperFull = (cp) => uppers().get(cp) ?? String.fromCodePoint(cp);
const titleFull = (cp) => titles().get(cp) ?? upperFull(cp);
const foldFull = (cp) => folds().get(cp) ?? lowerFull(cp);
const simpleLower = (cp) => lowers().get(cp)?.codePointAt(0) ?? cp;
const lowerEntries = () => lowers();
const isCasedSimple = (cp) => lowers().has(cp) || uppers().has(cp);

export const ucd = {
  isAlpha, isDecimal, isDigit, isNumeric, isAlnum, isSpace, isPrintable, isUpper, isLower, isTitle, isCased, isCaseIgnorable,
  isXidStart, isXidContinue, isUnassigned, lowerFull, upperFull, titleFull, foldFull, simpleLower, lowerEntries, isCasedSimple,
};

export const unidata_version = T.VERSION;

const text = (value, what) => {
  if (typeof value === 'string') return value;
  if (value instanceof String) return value.valueOf();
  throw new TypeError(`${what} must be str`);
};
const single = (value, what) => {
  const s = text(value, `${what}() argument`);
  const cp = s.codePointAt(0);
  if (cp === undefined || s.length !== (cp > 0xffff ? 2 : 1)) throw new TypeError(`${what}(): need a single Unicode character as parameter`);
  return cp;
};

export const category = (ch) => CATEGORIES[categoryCode(single(ch, 'category'))];

const marks = once(() => {
  const starts = [];
  const ends = [];
  const values = [];
  let at = 0;
  for (const entry of T.COMBINING.split(' ')) {
    const [gap, length, value] = entry.split(',').map(number);
    at += gap;
    starts.push(at);
    at += length;
    ends.push(at);
    values.push(value);
  }
  return { starts, ends, values };
});
export const combining = (ch) => {
  const cp = single(ch, 'combining');
  const { starts, ends, values } = marks();
  const i = upTo(starts, cp) - 1;
  return i >= 0 && cp < ends[i] ? values[i] : 0;
};

const WIDTHS = T.WIDTH_NAMES.split(' ');
const widths = once(() => runTable(T.WIDTH));
export const east_asian_width = (ch) => WIDTHS[runValue(widths(), single(ch, 'east_asian_width'))];

const SCRIPTS = T.SCRIPTS.split(' ');
const names = once(() => runTable(T.NAMES));
export const name = (ch, ...rest) => {
  const named = takeKw(rest);
  if (named) throw new TypeError('name() takes no keyword arguments');
  const kind = runValue(names(), single(ch, 'name'));
  if (kind === 1) return 'OTHER CHARACTER';
  if (kind === 2) return 'OTHER LATIN CHARACTER';
  if (kind > 2) return `${SCRIPTS[kind - 3]} CHARACTER`;
  if (rest.length) return rest[0];
  throw new ValueError('no such name');
};

const FORMS = ['NFC', 'NFD', 'NFKC', 'NFKD'];
export const normalize = (form, unistr) => {
  const kind = text(form, 'normalize() argument 1');
  const s = text(unistr, 'normalize() argument 2');
  if (s === '') return s;
  if (!FORMS.includes(kind)) throw new ValueError('invalid normalization form');
  if (!/[^\x00-\x7f]/.test(s)) return s;
  let out = '';
  let start = 0;
  for (let i = 0; i < s.length; ) {
    const cp = s.codePointAt(i);
    const width = cp > 0xffff ? 2 : 1;
    if (isUnassigned(cp)) {
      out += s.slice(start, i).normalize(kind) + s.slice(i, i + width);
      start = i + width;
    }
    i += width;
  }
  return out + s.slice(start).normalize(kind);
};
