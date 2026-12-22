import { gnuQuote } from './shell-errors.js';
import { failed, parseOptions } from './shell-options.js';

const SCALE = 'KMGTPEZYRQ';
const words = (ctx) => (ctx.stdin ?? '').split(/\s+/).filter(Boolean);

const gcd = (a, b) => {
  let [x, y] = [a, b];
  while (y) [x, y] = [y, x % y];
  return x;
};

const power = (base, exponent, modulus) => {
  let result = 1n;
  let factor = base % modulus;
  for (let left = exponent; left > 0n; left >>= 1n) {
    if (left & 1n) result = (result * factor) % modulus;
    factor = (factor * factor) % modulus;
  }
  return result;
};

const isPrime = (value) => {
  if (value < 2n) return false;
  const bases = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n];
  for (const base of bases) if (value % base === 0n) return value === base;
  let odd = value - 1n;
  let twos = 0;
  while (!(odd & 1n)) {
    odd >>= 1n;
    twos++;
  }
  return bases.every((base) => {
    let x = power(base, odd, value);
    if (x === 1n || x === value - 1n) return true;
    for (let turn = 1; turn < twos; turn++) {
      x = (x * x) % value;
      if (x === value - 1n) return true;
    }
    return false;
  });
};

const divisorOf = (value) => {
  for (let step = 1n; ; step++) {
    let slow = 2n;
    let fast = 2n;
    let found = 1n;
    while (found === 1n) {
      slow = (slow * slow + step) % value;
      fast = (fast * fast + step) % value;
      fast = (fast * fast + step) % value;
      found = gcd(slow > fast ? slow - fast : fast - slow, value);
    }
    if (found !== value) return found;
  }
};

const factorsOf = (value) => {
  const found = [];
  let left = value;
  for (let prime = 2n; prime < 1000n && prime * prime <= left; prime += prime === 2n ? 1n : 2n) {
    while (left % prime === 0n) {
      found.push(prime);
      left /= prime;
    }
  }
  const split = (part) => {
    if (part === 1n) return;
    if (isPrime(part)) found.push(part);
    else {
      const divisor = divisorOf(part);
      split(divisor);
      split(part / divisor);
    }
  };
  split(left);
  return found.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
};

export const factorCommand = async (args, ctx) => {
  const parsed = parseOptions('factor', args, { short: 'h', long: { exponents: 'h' }, usage: 'factor [OPTION] [NUMBER]...' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const result = { stdout: '', stderr: '', exitCode: 0 };
  for (const word of parsed.operands.length ? parsed.operands : words(ctx)) {
    if (!/^\+?\d+$/.test(word)) {
      result.stderr += `factor: ${gnuQuote(word)} is not a valid positive integer\n`;
      result.exitCode = 1;
      continue;
    }
    const value = BigInt(word.replace('+', ''));
    let shown = value < 2n ? [] : factorsOf(value).map(String);
    if (parsed.has('h')) shown = [...new Set(shown)].map((one) => [one, shown.filter((other) => other === one).length]).map(([one, times]) => (times > 1 ? `${one}^${times}` : one));
    result.stdout += `${[`${value}:`, ...shown].join(' ')}\n`;
  }
  return result;
};

const ROUND = {
  up: (value) => Math.ceil(value),
  down: (value) => Math.floor(value),
  'from-zero': (value) => (value < 0 ? Math.floor(value) : Math.ceil(value)),
  'towards-zero': (value) => Math.trunc(value),
  nearest: (value) => Math.sign(value) * Math.round(Math.abs(value)),
};

const readScaled = (text, from, unit) => {
  const match = /^(-?\d+(?:\.\d+)?)([KkMGTPEZYRQ])?(i)?/.exec(text);
  if (!match) return { error: `invalid number: ${gnuQuote(text)}` };
  const [whole, digits, letter, binary] = match;
  const rest = text.slice(whole.length);
  if (letter && from === 'none') return { error: `rejecting suffix in input: ${gnuQuote(text)} (consider using --from)` };
  if (rest || (binary && from === 'si') || (binary && from === 'iec')) return { error: `invalid suffix in input: ${gnuQuote(text)}` };
  if (from === 'iec-i' && letter && !binary) return { error: `missing 'i' suffix in input: ${gnuQuote(text)} (e.g Ki/Mi/Gi)` };
  const base = from === 'si' || (from === 'auto' && !binary) ? 1000 : 1024;
  const scale = letter ? base ** (SCALE.indexOf(letter.toUpperCase()) + 1) : 1;
  return { value: Number(digits) * scale * unit, precision: letter ? 0 : (digits.split('.')[1] ?? '').length };
};

const showScaled = (value, to, round, precision, formatted) => {
  if (to === 'none') return formatted === null ? (precision ? value.toFixed(precision) : String(ROUND[round](value))) : (ROUND[round](Number((value * 10 ** formatted).toPrecision(15))) / 10 ** formatted).toFixed(formatted);
  const base = to === 'si' ? 1000 : 1024;
  let left = value;
  let step = 0;
  while (Math.abs(left) >= base && step < SCALE.length) {
    left /= base;
    step++;
  }
  const digits = formatted ?? (Math.abs(left) < 10 && step ? 1 : 0);
  let shown = ROUND[round](Number((left * 10 ** digits).toPrecision(15))) / 10 ** digits;
  if (Math.abs(shown) >= base && step < SCALE.length) {
    shown /= base;
    step++;
    return `${shown.toFixed(formatted ?? 1)}${SCALE[step - 1]}${to === 'iec-i' ? 'i' : ''}`;
  }
  return `${shown.toFixed(formatted ?? (Math.abs(shown) < 10 && step ? 1 : 0))}${step ? `${SCALE[step - 1]}${to === 'iec-i' ? 'i' : ''}` : ''}`;
};

const fieldTest = (text) => {
  if (text === '-') return () => true;
  const ranges = text.split(',').map((part) => /^(\d*)(-?)(\d*)$/.exec(part)).map((match) => match && [Number(match[1] || 1), match[2] ? Number(match[3] || Infinity) : Number(match[1])]);
  return ranges.some((range) => !range) ? null : (field) => ranges.some(([from, to]) => field >= from && field <= to);
};

export const numfmtCommand = async (args, ctx) => {
  const parsed = parseOptions('numfmt', args, { short: 'd:z', numbers: true, long: { delimiter: 'd:', 'zero-terminated': 'z', from: 'from:', to: 'to:', 'from-unit': 'from-unit:', 'to-unit': 'to-unit:', padding: 'padding:', suffix: 'suffix:', field: 'field:', format: 'format:', grouping: 'grouping', header: 'header::', invalid: 'invalid:', round: 'round:', debug: 'debug' }, usage: 'numfmt [OPTION]... [NUMBER]...' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const hint = "Try 'numfmt --help' for more information.\n";
  const from = parsed.get('from') ?? 'none';
  const to = parsed.get('to') ?? 'none';
  const round = parsed.get('round') ?? 'from-zero';
  const invalid = parsed.get('invalid') ?? 'abort';
  for (const [option, value, allowed] of [['from', from, ['none', 'auto', 'si', 'iec', 'iec-i']], ['to', to, ['none', 'si', 'iec', 'iec-i']], ['round', round, Object.keys(ROUND)], ['invalid', invalid, ['abort', 'fail', 'warn', 'ignore']]]) {
    if (!allowed.includes(value)) return failed(`numfmt: invalid argument ${gnuQuote(value)} for ${gnuQuote(`--${option}`)}\nValid arguments are:\n${allowed.map((one) => `  - ${gnuQuote(one)}\n`).join('')}${hint}`);
  }
  const chosen = fieldTest(parsed.get('field') ?? '1');
  if (!chosen) return failed(`numfmt: invalid field value ${gnuQuote(parsed.get('field'))}\n${hint}`);
  const padding = parsed.has('padding') ? Number(parsed.get('padding')) : null;
  if (padding !== null && (!Number.isInteger(padding) || padding === 0)) return failed(`numfmt: invalid padding value ${gnuQuote(parsed.get('padding'))}\n`);
  const format = parsed.has('format') ? /^((?:[^%]|%%)*)%(')?(0)?(-?\d+)?(?:\.(\d+))?f((?:[^%]|%%)*)$/.exec(parsed.get('format')) : null;
  if (parsed.has('format') && !format) return failed(`numfmt: invalid format ${gnuQuote(parsed.get('format'))}, directive must be %[0]['][-][N][.][N]f\n`);
  const suffix = parsed.get('suffix') ?? '';
  const units = { SI: 1000, IEC: 1024 };
  const fromUnit = Number(parsed.get('from-unit') ?? 1);
  const toUnit = Number(parsed.get('to-unit') ?? 1);
  if (!(fromUnit > 0) || !(toUnit > 0) || units[from]) return failed(`numfmt: invalid unit size: ${gnuQuote(fromUnit > 0 ? parsed.get('to-unit') : parsed.get('from-unit'))}\n`);
  const delimiter = parsed.get('d');
  const ending = parsed.has('z') ? '\0' : '\n';
  const errors = [];
  const convert = (text, width) => {
    const bare = suffix && text.endsWith(suffix) ? text.slice(0, -suffix.length) : text;
    const read = readScaled(bare, from, fromUnit);
    if (read.error) {
      errors.push(`numfmt: ${read.error}\n`);
      return null;
    }
    const value = read.value / toUnit;
    let shown = `${showScaled(value, to, round, toUnit === 1 && fromUnit === 1 ? read.precision : 0, format?.[5] === undefined ? null : Number(format[5]))}${suffix}`;
    const size = format?.[4] === undefined ? padding ?? width : Number(format[4]);
    if (format?.[3] && size > 0) shown = shown.padStart(size, '0');
    else if (size) shown = size < 0 ? shown.padEnd(-size) : shown.padStart(size);
    return format ? `${format[1].replaceAll('%%', '%')}${shown}${format[6].replaceAll('%%', '%')}` : shown;
  };
  const convertLine = (line) => {
    const parts = delimiter === undefined ? line.match(/\s*\S+|\s+$/g) ?? [''] : line.split(delimiter);
    let bad = false;
    const shown = parts.map((part, at) => {
      if (bad || !chosen(at + 1) || (delimiter === undefined && !part.trim())) return part;
      const text = delimiter === undefined ? part.trimStart() : part;
      const lead = part.length - text.length;
      const done = convert(text, delimiter === undefined && padding === null && at > 0 && lead > 1 ? part.length - 1 : delimiter === undefined && padding === null && at === 0 && lead ? part.length : 0);
      if (done === null) {
        bad = true;
        return part;
      }
      return delimiter === undefined && at > 0 ? ` ${done}` : done;
    });
    return { text: shown.join(delimiter ?? ''), bad };
  };
  const given = parsed.operands.length > 0;
  const lines = given ? parsed.operands : (ctx.stdin ?? '').split(ending);
  if (!given && lines.at(-1) === '') lines.pop();
  const header = !given && parsed.has('header') ? Number(parsed.get('header') ?? 1) : 0;
  let stdout = '';
  let trouble = false;
  for (const [at, line] of lines.entries()) {
    if (at < header) {
      stdout += `${line}${ending}`;
      continue;
    }
    const { text, bad } = convertLine(line);
    trouble ||= bad;
    if (bad && invalid === 'abort') return { stdout, stderr: errors.join(''), exitCode: 2 };
    stdout += `${text}${ending}`;
  }
  return { stdout, stderr: invalid === 'ignore' ? '' : errors.join(''), exitCode: trouble && invalid === 'fail' ? 2 : 0 };
};
