import { TypeError, ValueError, OverflowError, KeyError, KW, Tuple, Dict, DefaultDict, PySet, FrozenSet, identity, getitem, typeName } from './core.js';
import { ucd } from './unicodedata.js';

const hex = (n, width) => n.toString(16).padStart(width, '0');
const escapePoint = (cp) => (cp < 0x100 ? `\\x${hex(cp, 2)}` : cp < 0x10000 ? `\\u${hex(cp, 4)}` : `\\U${hex(cp, 8)}`);
const NAMED = { '\t': '\\t', '\n': '\\n', '\r': '\\r', '\\': '\\\\' };
const NEEDS = /[^ -\x7e]|\\/;

const quoted = (s) => {
  const quote = s.includes("'") && !s.includes('"') ? '"' : "'";
  if (!NEEDS.test(s) && !s.includes(quote)) return quote + s + quote;
  let out = '';
  for (const c of s) {
    const cp = c.codePointAt(0);
    if (c === quote) out += `\\${c}`;
    else if (Object.hasOwn(NAMED, c)) out += NAMED[c];
    else if (cp >= 32 && cp < 127) out += c;
    else if (ucd.isPrintable(cp)) out += c;
    else out += escapePoint(cp);
  }
  return quote + out + quote;
};

const bytesRepr = (data) => {
  const quote = data.includes(39) && !data.includes(34) ? '"' : "'";
  let out = '';
  for (const b of data) {
    const c = String.fromCharCode(b);
    if (c === quote) out += `\\${c}`;
    else if (Object.hasOwn(NAMED, c)) out += NAMED[c];
    else if (b >= 32 && b < 127) out += c;
    else out += `\\x${hex(b, 2)}`;
  }
  return `b${quote}${out}${quote}`;
};

const isWhole = (x) => Number.isSafeInteger(x) && !Object.is(x, -0);

const shortest = (x) => {
  const [mantissa, exponent] = Math.abs(x).toExponential().split('e');
  return { digits: mantissa.replace('.', ''), exponent: Number(exponent) };
};
const exponentText = (e) => `${e < 0 ? '-' : '+'}${String(Math.abs(e)).padStart(2, '0')}`;
const negative = (x) => x < 0 || Object.is(x, -0);
const floatBody = (x) => {
  const { digits, exponent } = shortest(x);
  if (x !== 0 && (exponent < -4 || exponent >= 16)) return `${digits[0]}${digits.length > 1 ? `.${digits.slice(1)}` : ''}e${exponentText(exponent)}`;
  if (exponent < 0) return `0.${'0'.repeat(-exponent - 1)}${digits}`;
  if (digits.length <= exponent + 1) return `${digits}${'0'.repeat(exponent + 1 - digits.length)}.0`;
  return `${digits.slice(0, exponent + 1)}.${digits.slice(exponent + 1)}`;
};
const numberText = (x) => {
  if (isWhole(x)) return String(x);
  if (Number.isNaN(x)) return 'nan';
  if (!Number.isFinite(x)) return x < 0 ? '-inf' : 'inf';
  return (negative(x) ? '-' : '') + floatBody(x);
};

const active = new Set();
const nested = (value, marker, build) => {
  if (active.has(value)) return marker;
  active.add(value);
  try {
    return build();
  } finally {
    active.delete(value);
  }
};
const joined = (items) => {
  const out = [];
  for (const item of items) out.push(repr(item));
  return out.join(', ');
};
const pairsText = (entries) => {
  const out = [];
  for (const [key, value] of entries) out.push(`${repr(key)}: ${repr(value)}`);
  return `{${out.join(', ')}}`;
};

export const repr = (x) => {
  if (x === null || x === undefined) return 'None';
  switch (typeof x) {
    case 'string':
      return quoted(x);
    case 'number':
      return numberText(x);
    case 'boolean':
      return x ? 'True' : 'False';
    case 'bigint':
      return String(x);
    case 'symbol':
      return x.description?.replace(/^python\./, '') ?? 'symbol';
    case 'function': {
      const name = x.__name__ ?? x.name ?? '?';
      return Object.hasOwn(x, '__name__') || /^class\b/.test(Function.prototype.toString.call(x)) ? `<class '${name}'>` : `<function ${name} at 0x${hex(identity(x), 12)}>`;
    }
    default:
  }
  if (typeof x.__repr__ === 'function') return x.__repr__();
  if (x instanceof String) return quoted(x.valueOf());
  if (x instanceof Tuple) return nested(x, '(...)', () => (x.length === 1 ? `(${repr(x[0])},)` : `(${joined(x)})`));
  if (Array.isArray(x)) return nested(x, '[...]', () => `[${joined(x)}]`);
  if (x instanceof Uint8Array) return bytesRepr(x);
  if (x instanceof DefaultDict) return nested(x, '...', () => `defaultdict(${repr(x.default_factory)}, ${pairsText(x.items())})`);
  if (x instanceof Dict) return nested(x, '{...}', () => pairsText(x.items()));
  if (x instanceof FrozenSet) return x.size ? `frozenset({${joined(x)}})` : 'frozenset()';
  if (x instanceof PySet) return nested(x, 'set(...)', () => (x.size ? `{${joined(x)}}` : 'set()'));
  if (x instanceof Map) return nested(x, '{...}', () => pairsText(x));
  if (x instanceof Set) return x.size ? `{${joined(x)}}` : 'set()';
  return `<${x.constructor?.name ?? 'object'} object at 0x${hex(identity(x), 12)}>`;
};

export const str = (x) => {
  if (typeof x === 'string') return x;
  if (x === null || x === undefined) return 'None';
  if (typeof x === 'object') {
    if (typeof x.__str__ === 'function') return x.__str__();
    if (x instanceof String && typeof x.__repr__ !== 'function') return x.valueOf();
  }
  return repr(x);
};

export const ascii = (x) => repr(x).replace(/[^\x00-\x7f]/gu, (c) => escapePoint(c.codePointAt(0)));

const converted = (value, conversion) => {
  if (conversion === undefined || conversion === null || conversion === '') return value;
  if (conversion === 'r' || conversion === 114) return repr(value);
  if (conversion === 's' || conversion === 115) return str(value);
  if (conversion === 'a' || conversion === 97) return ascii(value);
  throw new ValueError(`Unknown conversion specifier ${conversion}`);
};

const SPEC = /^(?:([\s\S])?([<>=^]))?([+\- ])?(z)?(#)?(0)?(\d+)?([,_])?(?:\.(\d+))?([\s\S])?$/u;
const parseSpec = (spec, value) => {
  const found = SPEC.exec(spec);
  if (!found) throw new ValueError(`Invalid format specifier '${spec}' for object of type '${typeName(value)}'`);
  const [, fill, align, sign, zed, alternate, zero, width, grouping, precision, type = ''] = found;
  return {
    fill: fill ?? (zero ? '0' : ' '),
    filled: fill !== undefined,
    align,
    sign,
    zed: Boolean(zed),
    alternate: Boolean(alternate),
    zero: Boolean(zero),
    width: width === undefined ? 0 : Number(width),
    grouping,
    precision: precision === undefined ? null : Number(precision),
    type,
  };
};

const codePoints = (s) => {
  let n = 0;
  for (const _ of s) n++;
  return n;
};
const pad = (body, size, fill, align, width) => {
  const gap = width - size;
  if (gap <= 0) return body;
  if (align === '<') return body + fill.repeat(gap);
  if (align === '^') {
    const left = Math.floor(gap / 2);
    return fill.repeat(left) + body + fill.repeat(gap - left);
  }
  return fill.repeat(gap) + body;
};

const formatText = (value, spec) => {
  if (spec.type !== '' && spec.type !== 's') throw new ValueError(`Unknown format code '${spec.type}' for object of type 'str'`);
  if (spec.sign === ' ') throw new ValueError('Space not allowed in string format specifier');
  if (spec.sign) throw new ValueError('Sign not allowed in string format specifier');
  if (spec.zed) throw new ValueError('Negative zero coercion (z) not allowed in string format specifier');
  if (spec.alternate) throw new ValueError('Alternate form (#) not allowed in string format specifier');
  if (spec.align === '=') throw new ValueError("'=' alignment not allowed in string format specifier");
  if (spec.grouping) throw new ValueError(`Cannot specify '${spec.grouping}' with 's'.`);
  let body = value;
  let size = codePoints(value);
  if (spec.precision !== null && size > spec.precision) {
    body = Array.from(value).slice(0, spec.precision).join('');
    size = spec.precision;
  }
  return pad(body, size, spec.fill, spec.align ?? '<', spec.width);
};

const grouped = (digits, size, separator, minimum) => {
  let n = digits.length;
  while (n + Math.floor((n - 1) / size) < minimum) n++;
  const all = digits.padStart(n, '0');
  let out = all.slice(0, n % size || size);
  for (let i = n % size || size; i < n; i += size) out += separator + all.slice(i, i + size);
  return out;
};

const layout = (spec, sign, prefix, digits, rest, size = 3) => {
  const align = spec.align ?? (spec.zero && !spec.filled ? '=' : '>');
  let body = digits;
  if (spec.grouping && digits) {
    const minimum = align === '=' && spec.fill === '0' ? spec.width - sign.length - prefix.length - rest.length : 0;
    body = grouped(digits, size, spec.grouping, minimum);
  }
  const length = sign.length + prefix.length + body.length + rest.length;
  if (align === '=') return sign + prefix + spec.fill.repeat(Math.max(0, spec.width - length)) + body + rest;
  return pad(sign + prefix + body + rest, length, spec.fill, align, spec.width);
};

const signText = (spec, minus) => (minus ? '-' : spec.sign === '+' ? '+' : spec.sign === ' ' ? ' ' : '');

const rational = (x) => {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, Math.abs(x));
  const bits = view.getBigUint64(0);
  const exponent = Number(bits >> 52n);
  const fraction = bits & ((1n << 52n) - 1n);
  const mantissa = exponent ? fraction | (1n << 52n) : fraction;
  const shift = (exponent || 1) - 1075;
  return shift >= 0 ? [mantissa << BigInt(shift), 1n] : [mantissa, 1n << BigInt(-shift)];
};
const divideEven = (num, den) => {
  const q = num / den;
  const twice = (num - q * den) * 2n;
  return twice > den || (twice === den && (q & 1n) === 1n) ? q + 1n : q;
};
const scaled = (x, power) => {
  const [num, den] = rational(x);
  return power >= 0 ? divideEven(num * 10n ** BigInt(power), den) : divideEven(num, den * 10n ** BigInt(-power));
};
const fixed = (x, precision) => {
  const digits = String(scaled(x, precision)).padStart(precision + 1, '0');
  return [digits.slice(0, digits.length - precision), digits.slice(digits.length - precision)];
};
const significant = (x, count) => {
  if (x === 0) return { digits: '0'.repeat(count), exponent: 0 };
  let exponent = Number(Math.abs(x).toExponential(100).split('e')[1]);
  let n = scaled(x, count - 1 - exponent);
  if (n >= 10n ** BigInt(count)) {
    n /= 10n;
    exponent++;
  }
  return { digits: String(n), exponent };
};

const floatParts = (x, spec) => {
  let { type, precision } = spec;
  const upper = type === 'E' || type === 'F' || type === 'G';
  if (upper) type = type.toLowerCase();
  if (type === 'n') type = 'g';
  let value = x;
  let suffix = '';
  if (type === '%') {
    value = x * 100;
    type = 'f';
    suffix = '%';
  }
  if (!Number.isFinite(value)) {
    const word = Number.isNaN(value) ? 'nan' : 'inf';
    return { minus: value < 0, whole: '', rest: (upper ? word.toUpperCase() : word) + suffix };
  }
  let whole;
  let fraction = '';
  let exponent = null;
  if (type === '' && precision === null) {
    const body = floatBody(value);
    const [mantissa, power] = body.split('e');
    [whole, fraction = ''] = mantissa.split('.');
    if (power !== undefined) exponent = Number(power);
    if (spec.alternate && power !== undefined && !fraction) fraction = '';
  } else if (type === 'f') [whole, fraction] = fixed(value, precision ?? 6);
  else if (type === 'e') {
    const found = significant(value, (precision ?? 6) + 1);
    whole = found.digits[0];
    fraction = found.digits.slice(1);
    exponent = found.exponent;
  } else {
    const count = precision === null ? 6 : precision || 1;
    const found = significant(value, count);
    const limit = type === '' ? count - 1 : count;
    if (found.exponent < -4 || found.exponent >= limit) {
      whole = found.digits[0];
      fraction = found.digits.slice(1);
      exponent = found.exponent;
    } else if (found.exponent < 0) {
      whole = '0';
      fraction = '0'.repeat(-found.exponent - 1) + found.digits;
    } else {
      whole = found.digits.slice(0, found.exponent + 1);
      fraction = found.digits.slice(found.exponent + 1);
    }
    if (!spec.alternate) fraction = fraction.replace(/0+$/, '');
    if (type === '' && exponent === null && !fraction) fraction = '0';
  }
  let rest = fraction ? `.${fraction}` : spec.alternate ? '.' : '';
  if (exponent !== null) rest += `${upper ? 'E' : 'e'}${exponentText(exponent)}`;
  let minus = negative(value);
  if (minus && spec.zed && !/[1-9]/.test(whole + fraction)) minus = false;
  return { minus, whole, rest: rest + suffix };
};

const formatFloat = (x, spec) => {
  if (spec.type !== '' && !'eEfFgGn%'.includes(spec.type)) throw new ValueError(`Unknown format code '${spec.type}' for object of type 'float'`);
  if (spec.type === 'n' && spec.grouping) throw new ValueError(`Cannot specify '${spec.grouping}' with 'n'.`);
  const { minus, whole, rest } = floatParts(x, spec);
  return layout(spec, signText(spec, minus), '', whole, rest);
};

const BASES = { b: 2, o: 8, x: 16, X: 16 };
const formatInt = (x, spec) => {
  const { type } = spec;
  if (type !== '' && 'eEfFgG%'.includes(type)) return formatFloat(x, spec);
  if (type !== '' && !'bcdoxXn'.includes(type)) throw new ValueError(`Unknown format code '${type}' for object of type 'int'`);
  if (spec.precision !== null) throw new ValueError('Precision not allowed in integer format specifier');
  if (spec.zed) throw new ValueError('Negative zero coercion (z) not allowed in integer format specifier');
  if (spec.grouping && (type === 'n' || type === 'c' || (spec.grouping === ',' && Object.hasOwn(BASES, type)))) throw new ValueError(`Cannot specify '${spec.grouping}' with '${type}'.`);
  if (type === 'c') {
    if (spec.sign) throw new ValueError("Sign not allowed with integer format specifier 'c'");
    if (spec.alternate) throw new ValueError("Alternate form (#) not allowed with integer format specifier 'c'");
    if (x < 0 || x > 0x10ffff) throw new OverflowError('%c arg not in range(0x110000)');
    return layout({ ...spec, grouping: undefined }, '', '', '', String.fromCodePoint(Number(x)));
  }
  const base = BASES[type] ?? 10;
  const magnitude = typeof x === 'bigint' ? (x < 0n ? -x : x) : BigInt(Math.abs(x));
  let digits = magnitude.toString(base);
  if (type === 'X') digits = digits.toUpperCase();
  const prefix = spec.alternate && base !== 10 ? `0${type}` : '';
  return layout(spec, signText(spec, x < 0), prefix, digits, '', base === 10 ? 3 : 4);
};

const isText = (x) => typeof x === 'string' || x instanceof String;

export const fmt = (value, spec = '', conversion) => {
  const subject = converted(value, conversion);
  const text = spec === undefined || spec === null ? '' : String(spec);
  if (subject !== null && typeof subject === 'object' && typeof subject.__format__ === 'function') return subject.__format__(text);
  if (text === '') return str(subject);
  if (isText(subject)) return formatText(subject.valueOf(), parseSpec(text, subject));
  if (typeof subject === 'boolean') return formatInt(Number(subject), parseSpec(text, subject));
  if (typeof subject === 'bigint') return formatInt(subject, parseSpec(text, subject));
  if (typeof subject === 'number') {
    const parsed = parseSpec(text, subject);
    const whole = isWhole(subject) && !(parsed.precision !== null && parsed.type === '');
    return whole ? formatInt(subject, parsed) : formatFloat(subject, parsed);
  }
  throw new TypeError(`unsupported format string passed to ${typeName(subject)}.__format__`);
};

const DIRECTIVE = /%(?:\(((?:[^()]|\([^()]*\))*)\))?([#0\- +]*)(\*|\d+)?(?:\.(\*|\d*))?[hlL]?([\s\S])?/g;

const realNumber = (value, type) => {
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return Number(value);
  if (typeof value === 'bigint') return value;
  if (typeof value?.__float__ === 'function') return value.__float__();
  if ('diu'.includes(type)) throw new TypeError(`%${type} format: a real number is required, not ${typeName(value)}`);
  throw new TypeError(`must be real number, not ${typeName(value)}`);
};
const integral = (value, type) => {
  if (typeof value === 'boolean') return Number(value);
  if (typeof value === 'bigint' || (typeof value === 'number' && Number.isInteger(value))) return value;
  if (typeof value?.__index__ === 'function') return value.__index__();
  throw new TypeError(`%${type} format: an integer is required, not ${typeName(value)}`);
};

export const percent = (template, args) => {
  const format = str(template);
  const tuple = args instanceof Tuple;
  const items = tuple ? args : [args];
  const mapping = !tuple && args !== null && typeof args === 'object' && !(args instanceof String);
  let used = 0;
  const take = () => {
    if (used >= items.length) throw new TypeError('not enough arguments for format string');
    return items[used++];
  };
  const star = () => {
    const value = take();
    if (!Number.isInteger(value)) throw new TypeError('* wants int');
    return value;
  };
  const out = format.replace(DIRECTIVE, (whole, key, flags, width, precision, type, at) => {
    if (type === undefined) throw new ValueError('incomplete format');
    if (whole === '%%') return '%';
    if (type === '(' && key === undefined) throw new ValueError('incomplete format key');
    let value;
    if (key !== undefined) {
      if (!mapping) throw new TypeError('format requires a mapping');
      value = getitem(args, key);
      used = items.length;
    }
    let left = flags.includes('-');
    let size = 0;
    if (width === '*') {
      size = star();
      if (size < 0) {
        left = true;
        size = -size;
      }
    } else if (width !== undefined) size = Number(width);
    let digits = null;
    if (precision === '*') digits = Math.max(0, star());
    else if (precision !== undefined) digits = Number(precision);
    if (key === undefined) value = take();
    if (!'sradiuoxXeEfFgGc'.includes(type)) throw new ValueError(`unsupported format character '${type}' (0x${type.codePointAt(0).toString(16)}) at index ${codePoints(format.slice(0, at + whole.length - type.length))}`);
    const spec = {
      fill: ' ', filled: false, align: left ? '<' : '>', sign: flags.includes('+') ? '+' : flags.includes(' ') ? ' ' : undefined,
      zed: false, alternate: flags.includes('#'), zero: false, width: size, grouping: undefined, precision: null, type: '',
    };
    const numeric = !'srac'.includes(type);
    if (numeric && !left && flags.includes('0')) {
      spec.fill = '0';
      spec.align = '=';
    }
    if (type === 's' || type === 'r' || type === 'a') {
      let body = type === 's' ? str(value) : type === 'r' ? repr(value) : ascii(value);
      if (digits !== null) body = Array.from(body).slice(0, digits).join('');
      return pad(body, codePoints(body), ' ', spec.align, size);
    }
    if (type === 'c') {
      let body;
      if (isText(value)) {
        if (codePoints(value.valueOf()) !== 1) throw new TypeError('%c requires int or char');
        body = value.valueOf();
      } else {
        const n = integral(value, type);
        if (n < 0 || n > 0x10ffff) throw new OverflowError('%c arg not in range(0x110000)');
        body = String.fromCodePoint(Number(n));
      }
      return pad(body, 1, ' ', spec.align, size);
    }
    if ('eEfFgG'.includes(type)) {
      spec.type = type;
      spec.precision = digits;
      return formatFloat(Number(realNumber(value, type)), spec);
    }
    let number;
    if ('diu'.includes(type)) {
      number = realNumber(value, type);
      if (typeof number === 'number') {
        if (Number.isNaN(number)) throw new ValueError('cannot convert float NaN to integer');
        if (!Number.isFinite(number)) throw new OverflowError('cannot convert float infinity to integer');
        number = Math.trunc(number) + 0;
      }
    } else number = integral(value, type);
    const base = type === 'o' ? 8 : type === 'x' || type === 'X' ? 16 : 10;
    const big = typeof number === 'bigint' ? number : BigInt(number);
    let body = (big < 0n ? -big : big).toString(base);
    if (type === 'X') body = body.toUpperCase();
    if (digits !== null) body = body.padStart(digits, '0');
    const prefix = spec.alternate && base !== 10 ? `0${type}` : '';
    return layout(spec, signText(spec, big < 0n), prefix, body, '');
  });
  if (used < items.length && !mapping) throw new TypeError('not all arguments converted during string formatting');
  return out;
};
