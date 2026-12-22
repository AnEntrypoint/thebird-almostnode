import { floatDirective } from './shell-printf.js';

const DIRECTIVE = /%([-+ #0']*)(\*|\d+)?(\.(\*|\d+)?)?[hlLqjzt]*([a-zA-Z%])/g;
const PLACES = 2 ** 20;
const EXACT = 2 ** 53;
const KNOWN = new Set('diouxXeEfFgGaAcs%');

const trimmed = (digits) => (digits.includes('.') ? digits.replace(/\.?0+$/, '') : digits);

export const generalText = (value, significant = 6) => {
  if (value === 0) return '0';
  if (Number.isInteger(value * PLACES)) return floatDirective({ flags: new Set(), width: 0, precision: significant, conversion: 'g' }, String(value));
  const [digits, power] = value.toExponential(significant - 1).split('e');
  const scale = Number(power);
  if (scale < -4 || scale >= significant) return `${trimmed(digits)}e${scale < 0 ? '-' : '+'}${String(Math.abs(scale)).padStart(2, '0')}`;
  return trimmed(value.toFixed(significant - 1 - scale));
};

export const special = (value) => (Number.isNaN(value) ? '-nan' : value > 0 ? 'inf' : '-inf');

const compiled = new Map();
const tokensOf = (format) => {
  if (compiled.has(format)) return compiled.get(format);
  const tokens = [];
  let from = 0;
  for (const found of format.matchAll(DIRECTIVE)) {
    const [whole, flags, width, dot, precision, conversion] = found;
    if (!KNOWN.has(conversion)) continue;
    if (found.index > from) tokens.push(format.slice(from, found.index));
    from = found.index + whole.length;
    if (conversion === '%') tokens.push('%');
    else tokens.push({ flags: new Set(flags), width: width ?? '0', precision: dot ? precision ?? '0' : null, conversion });
  }
  if (from < format.length) tokens.push(format.slice(from));
  if (compiled.size > 500) compiled.clear();
  compiled.set(format, tokens);
  return tokens;
};

const padded = (text, width, flags, size) => {
  const missing = width - size;
  if (missing <= 0) return text;
  return flags.has('-') ? text + ' '.repeat(missing) : ' '.repeat(missing) + text;
};

const wholeNumber = (value, { flags, width, precision, conversion }) => {
  if (!Number.isFinite(value)) return padded(special(value), width, flags, special(value).length);
  const signed = conversion === 'd' || conversion === 'i';
  let amount = Math.abs(value) < EXACT ? Math.trunc(value) : BigInt(Math.trunc(value));
  const negative = signed && amount < 0;
  if (amount < 0) amount = signed ? -amount : BigInt.asUintN(64, BigInt(amount));
  let digits = amount.toString({ o: 8, x: 16, X: 16 }[conversion] ?? 10);
  if (conversion === 'X') digits = digits.toUpperCase();
  if (precision !== null) digits = precision === 0 && digits === '0' ? '' : digits.padStart(precision, '0');
  if (flags.has("'") && signed) digits = digits.replace(/\B(?=(?:\d{3})+$)/g, ',');
  let prefix = negative ? '-' : signed && flags.has('+') ? '+' : signed && flags.has(' ') ? ' ' : '';
  if (flags.has('#') && value !== 0) {
    if (conversion === 'x' || conversion === 'X') prefix = `0${conversion}`;
    else if (conversion === 'o' && !digits.startsWith('0')) digits = `0${digits}`;
  }
  if (flags.has('0') && !flags.has('-') && precision === null) digits = digits.padStart(width - prefix.length, '0');
  return padded(prefix + digits, width, flags, prefix.length + digits.length);
};

const decimal = (value, directive) => {
  const { flags, width, precision, conversion } = directive;
  if (!Number.isFinite(value)) return padded(special(value), width, flags, special(value).length);
  const places = precision ?? 6;
  const doubled = value * 10 ** places * 2;
  if (conversion !== 'f' || flags.size || places > 20 || Math.abs(value) >= 1e21 || (Number.isInteger(doubled) && doubled % 2 !== 0)) return floatDirective(directive, Object.is(value, -0) ? '-0' : String(value));
  const text = Object.is(value, -0) ? `-${value.toFixed(places)}` : value.toFixed(places);
  return padded(text, width, flags, text.length);
};

export class TooFew extends Error {
  constructor(partial) {
    super('too few');
    this.partial = partial;
  }
}

export const formatWith = ({ toNumber, toText, sizeOf, firstOf }) => (format, args) => {
  let next = 0;
  let out = '';
  const take = () => {
    if (next >= args.length) throw new TooFew(out);
    return args[next++];
  };
  for (const token of tokensOf(format)) {
    if (typeof token === 'string') {
      out += token;
      continue;
    }
    const flags = new Set(token.flags);
    let width = token.width === '*' ? Math.trunc(toNumber(take())) : Number(token.width);
    if (width < 0) {
      flags.add('-');
      width = -width;
    }
    let precision = token.precision === '*' ? Math.trunc(toNumber(take())) : token.precision === null ? null : Number(token.precision);
    if (precision !== null && precision < 0) precision = null;
    const value = take();
    const { conversion } = token;
    const directive = { flags, width, precision, conversion };
    if (conversion === 's') {
      const text = precision === null ? toText(value) : firstOf(toText(value), precision);
      out += width ? padded(text, width, flags, sizeOf(text)) : text;
    } else if (conversion === 'c') {
      const code = typeof value === 'string' || value === undefined ? null : Math.trunc(toNumber(value));
      const text = code === null ? firstOf(toText(value), 1) : code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
      out += padded(text, width, flags, text ? 1 : 0);
    } else if ('diouxX'.includes(conversion)) out += wholeNumber(toNumber(value), directive);
    else out += decimal(toNumber(value), directive);
  }
  return out;
};
