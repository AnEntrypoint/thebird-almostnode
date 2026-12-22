import { decodeBytes, encodeText, wholeText } from './byte-text.js';
import { shellQuote } from './shell-quote.js';
import { textResult } from './shell-bytes.js';
import { MERGED_VARIABLE } from './shell-order.js';

const MERGED_ERROR = '\uffff';
const USAGE = 'printf: usage: printf [-v var] format [arguments]\n';
const SIMPLE = { a: '\x07', b: '\b', e: '\x1b', E: '\x1b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', '\\': '\\' };
const INT_MAX = (1n << 63n) - 1n;
const UINT_MAX = (1n << 64n) - 1n;
const MANTISSA_BITS = 64;
const DECIMAL_LIMIT = 4950;
const DEFAULT_PRECISION = 6;

const settled = (stdout, stderr = '', exitCode = 0) => textResult(stdout, { stderr, exitCode, internalStdinConsumed: 0 });
const refused = (stderr, exitCode) => ({ stdout: '', stderr, exitCode, internalStdinConsumed: 0 });

const byteOf = (code) => String.fromCharCode(code < 0x80 ? code : 0xdc00 + code);
const sizeOf = (text) => (/^[\x00-\x7f]*$/.test(text) ? text.length : encodeText(text).length);
const firstBytes = (text, count) => (/^[\x00-\x7f]*$/.test(text) ? text.slice(0, count) : decodeBytes(encodeText(text).slice(0, count)));
const codePoint = (hex) => (parseInt(hex, 16) <= 0x10ffff ? String.fromCodePoint(parseInt(hex, 16)) : '');

const OCTAL = { format: /^[0-7]{1,3}/, argument: /^(?:0[0-7]{0,3}|[1-7][0-7]{0,2})/, echo: /^0[0-7]{0,3}/ };
const QUOTES = /^['"?]/;

const escapeAt = (text, at, mode) => {
  const rest = text.slice(at, at + 9);
  const octal = OCTAL[mode].exec(rest)?.[0];
  if (octal !== undefined) return [byteOf(parseInt(octal, 8) & 0xff), at + octal.length];
  const hex = /^x([0-9a-f]{1,2})/i.exec(rest);
  if (hex) return [byteOf(parseInt(hex[1], 16)), at + hex[0].length];
  const unicode = /^(?:u([0-9a-f]{1,4})|U([0-9a-f]{1,8}))/i.exec(rest);
  if (unicode && /^[uU]/.test(rest)) return [codePoint(rest[0] === 'u' ? unicode[1] ?? unicode[2].slice(0, 4) : unicode[2] ?? unicode[1]), at + 1 + (rest[0] === 'u' ? (unicode[1] ?? unicode[2].slice(0, 4)).length : (unicode[2] ?? unicode[1]).length)];
  if (Object.hasOwn(SIMPLE, rest[0] ?? '')) return [SIMPLE[rest[0]], at + 1];
  if (mode === 'format' && QUOTES.test(rest)) return [rest[0], at + 1];
  return ['\\', at];
};

const unescaped = (text, mode) => {
  let out = '';
  let at = 0;
  for (;;) {
    const next = text.indexOf('\\', at);
    if (next === -1) return { text: out + text.slice(at), stopped: false };
    out += text.slice(at, next);
    if (text[next + 1] === 'c' && mode !== 'format') return { text: out, stopped: true };
    const [piece, after] = escapeAt(text, next + 1, mode);
    out += piece;
    at = after;
  }
};

const DIRECTIVE = /^([#'\-+ 0]*)(\*|\d*)(?:(\.)(\*|-?\d*))?(?:[hjlLtz]*(?!\()|(?=\())(\([^)]*\)T|[\s\S]?)/u;

const compile = (format) => {
  const tokens = [];
  const warnings = [];
  let text = '';
  let at = 0;
  const flush = () => {
    if (text) tokens.push({ text });
    text = '';
  };
  while (at < format.length) {
    const next = format.slice(at).search(/[\\%]/);
    if (next === -1) {
      text += format.slice(at);
      break;
    }
    text += format.slice(at, at + next);
    at += next;
    if (format[at] === '\\') {
      if (/^\\x(?![0-9a-f])/i.test(format.slice(at, at + 3)) && format[at + 1] === 'x') warnings.push('missing hex digit for \\x');
      const [piece, after] = escapeAt(format, at + 1, 'format');
      text += piece;
      at = after;
    } else if (format[at + 1] === '%') {
      text += '%';
      at += 2;
    } else {
      const [whole, flags, width, dot, precision, conversion] = DIRECTIVE.exec(format.slice(at + 1));
      flush();
      tokens.push({ source: `%${whole}`, flags: new Set(flags), width, precision: dot ? precision || '0' : null, conversion });
      at += 1 + whole.length;
    }
  }
  flush();
  return { tokens, warnings };
};

const bitsOf = (value) => {
  const hex = value.toString(16);
  return hex.length * 4 - Math.clz32(parseInt(hex[0], 16)) + 28;
};
const roundedDivision = (value, by) => {
  const whole = value / by;
  const rest = (value % by) * 2n;
  return rest > by || (rest === by && whole & 1n) ? whole + 1n : whole;
};
const scaled = (value, exponent) => (exponent >= 0 ? value << BigInt(exponent) : value);
const ZERO = { mantissa: 0n, exponent: 0 };

const nearest = (numerator, denominator) => {
  if (numerator === 0n) return ZERO;
  let exponent = bitsOf(numerator) - bitsOf(denominator) - MANTISSA_BITS;
  const quotient = () => roundedDivision(scaled(numerator, -exponent), scaled(denominator, exponent));
  if (scaled(numerator, -exponent) / scaled(denominator, exponent) >= 1n << BigInt(MANTISSA_BITS)) exponent++;
  const mantissa = quotient();
  return mantissa === 1n << BigInt(MANTISSA_BITS) ? { mantissa: mantissa >> 1n, exponent: exponent + 1 } : { mantissa, exponent };
};

const FLOAT = /^\s*([-+]?)(?:(inf(?:inity)?)|(nan(?:\(\w*\))?)|0x(?=\.?[0-9a-f])([0-9a-f]*)(?:\.([0-9a-f]*))?(?:p([-+]?\d+))?|(?=\.?\d)(\d*)(?:\.(\d*))?(?:e([-+]?\d+))?)/i;

const parseFloatText = (text) => {
  const found = FLOAT.exec(text);
  if (!found) return { value: { ...ZERO, negative: false }, rest: text };
  const [all, sign, infinite, nan, hexWhole, hexPart = '', hexExponent = '0', whole = '', part = '', exponent = '0'] = found;
  const negative = sign === '-';
  const rest = text.slice(all.length);
  if (infinite || nan) return { value: { special: infinite ? 'inf' : 'nan', negative }, rest };
  if (hexWhole !== undefined) {
    const power = Number(hexExponent) - hexPart.length * 4;
    const digits = BigInt(`0x${hexWhole}${hexPart || (hexWhole ? '' : '0')}`);
    return { value: { ...nearest(scaled(digits, power), scaled(1n, -power)), negative }, rest };
  }
  const digits = BigInt(`${whole}${part}`);
  const power = Number(exponent) - part.length;
  if (digits !== 0n && String(digits).length + power > DECIMAL_LIMIT) return { value: { special: 'inf', negative }, rest };
  if (digits === 0n || String(digits).length + power < -DECIMAL_LIMIT) return { value: { ...ZERO, negative }, rest };
  return { value: { ...(power >= 0 ? nearest(digits * 10n ** BigInt(power), 1n) : nearest(digits, 10n ** BigInt(-power))), negative }, rest };
};

const timesTen = ({ mantissa, exponent }, power) => {
  const numerator = scaled(mantissa, exponent) * (power >= 0 ? 10n ** BigInt(power) : 1n);
  const denominator = scaled(1n, -exponent) * (power < 0 ? 10n ** BigInt(-power) : 1n);
  return roundedDivision(numerator, denominator);
};

const withPoint = (digits, precision, always) => {
  const text = digits.padStart(precision + 1, '0');
  return precision ? `${text.slice(0, -precision)}.${text.slice(-precision)}` : `${text}${always ? '.' : ''}`;
};
const fixed = (value, precision, always) => withPoint(String(timesTen(value, precision)), precision, always);

const scientificParts = (value, precision) => {
  if (value.mantissa === 0n) return { digits: '0'.repeat(precision + 1), power: 0 };
  let power = Math.floor((bitsOf(value.mantissa) + value.exponent - 1) * Math.LOG10E * Math.LN2);
  for (;;) {
    const digits = String(timesTen(value, precision - power));
    if (digits.length === precision + 1) return { digits, power };
    power += digits.length > precision + 1 ? 1 : -1;
  }
};
const exponentText = (letter, power) => `${letter}${power < 0 ? '-' : '+'}${String(Math.abs(power)).padStart(2, '0')}`;
const mantissaText = (digits, always) => `${digits[0]}${digits.length > 1 || always ? '.' : ''}${digits.slice(1)}`;

const hexFloat = ({ mantissa, exponent }, precision, always) => {
  if (mantissa === 0n) return `0x0${precision ? `.${'0'.repeat(precision)}` : always ? '.' : ''}p+0`;
  let digits = mantissa.toString(16).padStart(MANTISSA_BITS / 4, '0');
  let power = exponent + MANTISSA_BITS - 4;
  if (precision !== null && precision < digits.length - 1) {
    const kept = roundedDivision(mantissa, 1n << BigInt(MANTISSA_BITS - 4 - precision * 4));
    digits = kept.toString(16);
    if (digits.length > precision + 1) {
      digits = digits.slice(0, -1);
      power += 4;
    }
  } else digits = precision === null ? digits.replace(/0+$/, '') : digits.padEnd(precision + 1, '0');
  return `0x${mantissaText(digits, always)}p${power < 0 ? '-' : '+'}${Math.abs(power)}`;
};

const floatText = (value, conversion, precision, always) => {
  const kind = conversion.toLowerCase();
  if (kind === 'a') return hexFloat(value, precision, always);
  const places = precision ?? DEFAULT_PRECISION;
  if (kind === 'f') return fixed(value, places, always);
  if (kind === 'e') {
    const { digits, power } = scientificParts(value, places);
    return mantissaText(digits, always) + exponentText('e', power);
  }
  const significant = places || 1;
  const { digits, power } = scientificParts(value, significant - 1);
  const trimmed = (text) => (always || !text.includes('.') ? text : text.replace(/\.?0+$/, ''));
  if (power < -4 || power >= significant) return trimmed(mantissaText(digits, always)) + exponentText('e', power);
  return trimmed(fixed(value, significant - 1 - power, always));
};

const BACKSLASHED = /[ !"$&'()*,;<>?[\\\]^`{|}]/;
const ANSI = { '\x1b': '\\E', '\x07': '\\a', '\b': '\\b', '\f': '\\f', '\n': '\\n', '\r': '\\r', '\t': '\\t', '\v': '\\v', '\\': '\\\\', "'": "\\'" };
const UNPRINTABLE = /[\p{Cc}\p{Cn}\p{Cs}\p{Zl}\p{Zp}]/u;
const octalOf = (char) => Array.from(encodeText(char), (byte) => `\\${byte.toString(8).padStart(3, '0')}`).join('');

const quoted = (text) => {
  if (text === '') return "''";
  const chars = Array.from(text);
  if (chars.some((char) => UNPRINTABLE.test(char))) return `$'${chars.map((char) => ANSI[char] ?? (UNPRINTABLE.test(char) ? octalOf(char) : char)).join('')}'`;
  return chars.map((char, at) => (BACKSLASHED.test(char) || (char === '#' && at === 0) || (char === '~' && (at === 0 || chars[at - 1] === ':' || chars[at - 1] === '=')) ? `\\${char}` : char)).join('');
};

const invalidNumber = (text) => (/^0\d/.test(text) ? 'invalid octal number' : /^0x/i.test(text) ? 'invalid hex number' : 'invalid number');

const signOf = (negative, flags) => (negative ? '-' : flags.has('+') ? '+' : flags.has(' ') ? ' ' : '');

export const floatDirective = ({ flags, width, precision, conversion }, given) => {
  const { value } = parseFloatText(given);
  const hex = conversion.toLowerCase() === 'a' && !value.special ? '0x' : '';
  const prefix = signOf(value.negative, flags) + hex;
  const body = value.special ?? floatText(value, conversion, precision, flags.has('#')).slice(hex.length);
  const missing = Math.max(0, width - prefix.length - body.length);
  const text = flags.has('-') ? prefix + body + ' '.repeat(missing) : flags.has('0') && !value.special ? prefix + '0'.repeat(missing) + body : ' '.repeat(missing) + prefix + body;
  return /[A-Z]/.test(conversion) ? text.toUpperCase() : text;
};

export const printfCommand = async (args, ctx) => {
  let target = null;
  let at = 0;
  while (at < args.length && /^-./.test(args[at])) {
    if (args[at] === '--') {
      at++;
      break;
    }
    if (args[at] === '--help') return settled(USAGE.replace('printf: usage: ', 'printf: '), '', 0);
    if (args[at][1] !== 'v') return refused(`printf: ${args[at].slice(0, 2)}: invalid option\n${USAGE}`, 2);
    target = args[at].length > 2 ? args[at].slice(2) : args[++at];
    at++;
    if (target === undefined) return refused(`printf: -v: option requires an argument\n${USAGE}`, 2);
    if (!/^[A-Za-z_]\w*(?:\[[\s\S]+\])?$/.test(target)) return refused(`printf: \`${target}': not a valid identifier\n`, 2);
  }
  if (at >= args.length) return refused(USAGE, 2);
  const { tokens, warnings } = compile(args[at]);
  const values = args.slice(at + 1);
  const limit = Math.min(ctx.limits?.maxStringLength ?? Infinity, ctx.limits?.maxOutputSize ?? Infinity);
  let used = 0;
  let out = '';
  let stderr = '';
  let failed = false;
  let shown = '';
  const merged = target === null && ctx.env.get(MERGED_VARIABLE) === '1';

  const say = (message) => {
    if (merged) {
      const lines = out.lastIndexOf('\n') + 1;
      shown += `${out.slice(0, lines)}${MERGED_ERROR}printf: ${message}\n`;
      out = out.slice(lines);
    } else stderr += `printf: ${message}\n`;
  };
  const complain = (message) => {
    say(message);
    failed = true;
  };
  warnings.forEach(say);
  const taken = () => values[used++];
  const integer = (text, low, high) => {
    if (text === undefined) return 0n;
    if (/^['"]/.test(text)) return BigInt(text.length > 1 ? text.codePointAt(1) : 0);
    const [all, sign, hex, octal, decimal] = /^\s*([-+]?)(?:0x([0-9a-f]+)|(0[0-7]*)|([1-9]\d*))/i.exec(text) ?? [''];
    if (all.length < text.length) complain(`${text}: ${invalidNumber(text)}`);
    const size = BigInt(hex ? `0x${hex}` : octal ? `0o${octal.replace(/^0+(?=.)/, '')}` : decimal ?? 0);
    const value = sign === '-' ? -size : size;
    if (value >= low && value <= high) return value;
    say(`warning: ${text}: Numerical result out of range`);
    return value > high ? high : high === UINT_MAX ? UINT_MAX : low;
  };
  const float = (text) => {
    if (text === undefined || text === '') return { ...ZERO, negative: false };
    if (/^['"]/.test(text)) return { ...nearest(BigInt(text.length > 1 ? text.codePointAt(1) : 0), 1n), negative: false };
    const { value, rest } = parseFloatText(text);
    if (rest) complain(`${text}: ${invalidNumber(text)}`);
    return value;
  };
  const measured = (given) => {
    if (given !== '*') return given === '' ? 0 : Number(given);
    return Number(integer(taken(), -INT_MAX, INT_MAX));
  };
  const padded = (text, width, left, zeros = false, prefix = '') => {
    const missing = Math.max(0, width - sizeOf(text) - prefix.length);
    if (sizeOf(out) + missing > limit) throw new RangeError(`printf: output size limit exceeded (${limit} bytes)\n`);
    if (left) return prefix + text + ' '.repeat(missing);
    return zeros ? prefix + '0'.repeat(missing) + text : ' '.repeat(missing) + prefix + text;
  };
  const convert = async ({ source, flags, width: wide, precision: precise, conversion }) => {
    let width = measured(wide);
    let precision = precise === null ? null : measured(precise);
    const left = flags.has('-') || width < 0;
    width = Math.abs(width);
    if (precision < 0) precision = null;
    if (precision > limit) throw new RangeError(`printf: output size limit exceeded (${limit} bytes)\n`);
    const string = (text) => padded(precision === null ? text : firstBytes(text, precision), width, left);
    if (conversion === '') return complain(`\`${source}': missing format character`) ?? null;
    if (conversion.length > 1 && conversion[0] === '(') {
      const given = taken();
      const seconds = given === undefined ? -1n : integer(given, -INT_MAX, INT_MAX);
      const ran = await ctx.exec(`date -d ${seconds < 0n ? 'now' : `@${seconds}`} ${shellQuote(`+${conversion.slice(1, -2) || '%X'}`)}`, { cwd: ctx.cwd, env: Object.fromEntries(ctx.env) });
      return string(ran.stdout.replace(/\n$/, ''));
    }
    if (conversion === 's') return string(taken() ?? '');
    if (conversion === 'c') return padded(taken()?.length ? firstBytes(values[used - 1], 1) : '\0', width, left);
    if (conversion === 'q') return string(quoted(taken() ?? ''));
    if (conversion === 'Q') return padded(quoted(precision === null ? taken() ?? '' : firstBytes(taken() ?? '', precision)), width, left);
    if (conversion === 'b') {
      const { text, stopped } = unescaped(taken() ?? '', 'argument');
      const shown = string(wholeText(text));
      if (!stopped) return shown;
      out += shown;
      return null;
    }
    if (conversion === 'n') {
      const name = taken();
      if (name) await ctx.assignShellVariable?.(name, String(sizeOf(out)));
      return '';
    }
    if (/^[diouxX]$/.test(conversion)) {
      const signed = conversion === 'd' || conversion === 'i';
      const value = signed ? integer(taken(), -INT_MAX - 1n, INT_MAX) : BigInt.asUintN(64, integer(taken(), -UINT_MAX, UINT_MAX));
      const base = conversion === 'o' ? 8 : conversion.toLowerCase() === 'x' ? 16 : 10;
      let digits = (value < 0n ? -value : value).toString(base);
      if (precision !== null) digits = value === 0n && precision === 0 ? '' : digits.padStart(precision, '0');
      let prefix = signed ? signOf(value < 0n, flags) : '';
      if (flags.has('#') && base === 8 && digits[0] !== '0') digits = `0${digits}`;
      if (flags.has('#') && base === 16 && value !== 0n) prefix = '0x';
      const text = padded(digits, width, left, flags.has('0') && precision === null, prefix);
      return conversion === 'X' ? text.toUpperCase() : text;
    }
    if (/^[aAeEfFgG]$/.test(conversion)) {
      const value = float(taken());
      const prefix = signOf(value.negative, flags);
      const hex = conversion.toLowerCase() === 'a' && !value.special ? '0x' : '';
      const body = value.special ?? floatText(value, conversion, precision, flags.has('#')).slice(hex.length);
      const text = padded(body, width, left, flags.has('0') && !value.special, prefix + hex);
      return /[A-Z]/.test(conversion) ? text.toUpperCase() : text;
    }
    return complain(`\`${conversion}': invalid format character`) ?? null;
  };

  const print = async () => {
    do {
      const before = used;
      for (const token of tokens) {
        const piece = token.text ?? await convert(token);
        if (piece === null) return;
        out += piece;
      }
      if (used === before) return;
    } while (used < values.length);
  };
  try {
    await print();
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return refused(error.message, 1);
  }
  if (target === null) return settled(shown + out, stderr, failed ? 1 : 0);
  const [, name, subscript] = /^(\w+)(?:\[([\s\S]+)\])?$/.exec(target);
  const stored = await ctx.assignShellVariable(name, wholeText(out), subscript?.replace(/^(['"])([\s\S]*)\1$/, '$2').replace(/\$(?:\{(\w+)\}|(\w+))/g, (_, braced, bare) => ctx.env.get(braced ?? bare) ?? '')).catch((error) => {
    if (!/readonly variable/.test(error?.message ?? '')) throw error;
    return refused(`bash: ${error.message}\n`, 1);
  });
  if (stored) return stored;
  return refused(stderr, failed ? 1 : 0);
};

export const echoCommand = async (args, ctx) => {
  let newline = '\n';
  let escapes = ctx.xpgEcho ?? false;
  let at = 0;
  for (; at < args.length && /^-[neE]+$/.test(args[at]); at++) {
    for (const letter of args[at].slice(1)) {
      if (letter === 'n') newline = '';
      else escapes = letter === 'e';
    }
  }
  const text = args.slice(at).join(' ');
  if (!escapes || !text.includes('\\')) return settled(text + newline);
  const { text: shown, stopped } = unescaped(text, 'echo');
  return settled(stopped ? shown : shown + newline);
};
