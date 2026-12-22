import { gnuQuote } from './shell-errors.js';
import { failed, parseOptions } from './shell-options.js';
import { floatDirective } from './shell-printf.js';
import { hintFor } from './shell-report.js';

const MOST_OUTPUT = 64_000_000;
const ENDLESS_LINES = 200_000;
const YIELD_EVERY = 100_000;
const NUMBER = /^[-+]?(?:0x[0-9a-f]+(?:\.[0-9a-f]*)?(?:p[-+]?\d+)?|(?=\.?\d)\d*(?:\.\d*)?(?:e[-+]?\d+)?|inf(?:inity)?)$/i;

const scan = (given) => {
  const text = given.replace(/^[\s+]+/, '');
  if (/^[-+]?nan/i.test(text)) return { error: `invalid 'not-a-number' argument: ${gnuQuote(given)}` };
  if (!NUMBER.test(text)) return { error: `invalid floating point argument: ${gnuQuote(given)}` };
  const negative = text[0] === '-';
  const sign = negative ? -1n : 1n;
  if (/inf/i.test(text)) return { infinite: negative ? -1 : 1, precision: 0, width: text.length };
  const hex = /^-?0x([0-9a-f]*)(?:\.([0-9a-f]*))?(?:p([-+]?\d+))?$/i.exec(text);
  if (hex) {
    const [, whole, part = '', power = '0'] = hex;
    const shift = Number(power) - part.length * 4;
    const digits = sign * BigInt(`0x${whole}${part}`);
    return { digits: shift >= 0 ? digits << BigInt(shift) : digits * 5n ** BigInt(-shift), scale: Math.max(0, -shift), precision: /[.p]/i.test(text) ? null : 0, width: text.length };
  }
  const [, whole, point, part = '', exponentText = '0'] = /^-?(\d*)(\.?)(\d*)(?:e([-+]?\d+))?$/i.exec(text);
  const exponent = Number(exponentText);
  const scale = part.length - exponent;
  const digits = sign * BigInt(`${whole}${part}` || 0) * 10n ** BigInt(Math.max(0, -scale));
  const precision = Math.max(0, scale);
  const size = Math.max(1, whole.length + Math.max(0, exponent - part.length)) + (precision ? precision + 1 : 0) + (negative ? 1 : 0);
  return { digits, scale: Math.max(0, scale), precision, width: exponent < 0 && !point && !part ? Math.max(size, whole.length + 1) : size };
};

const decimal = (digits, scale) => {
  const negative = digits < 0n;
  const text = String(negative ? -digits : digits).padStart(scale + 1, '0');
  return `${negative ? '-' : ''}${scale ? `${text.slice(0, -scale)}.${text.slice(-scale)}` : text}`;
};

const rounded = (digits, scale, places) => {
  if (places >= scale) return decimal(digits * 10n ** BigInt(places - scale), places);
  const by = 10n ** BigInt(scale - places);
  const size = digits < 0n ? -digits : digits;
  const whole = (size + by / 2n) / by;
  return decimal(digits < 0n ? -whole : whole, places);
};

const formatOf = (text) => {
  const pattern = /%(?:%|([-+#0 ']*)(\d*)(?:\.(\d*))?(?:L)?([\s\S]?))/g;
  const literal = (part) => part.replaceAll('%%', '%');
  let directive = null;
  for (const found of text.matchAll(pattern)) {
    if (found[0] === '%%') continue;
    if (found[4] === '') return { error: `format ${gnuQuote(text)} ends in %` };
    if (!/[aefgAEFG]/.test(found[4])) return { error: `format ${gnuQuote(text)} has unknown %${found[4]} directive` };
    if (directive) return { error: `format ${gnuQuote(text)} has too many % directives` };
    directive = { flags: new Set(found[1]), width: Number(found[2] || 0), precision: found[3] === undefined ? null : Number(found[3] || 0), conversion: found[4], before: literal(text.slice(0, found.index)), after: found.index + found[0].length };
  }
  if (!directive) return { error: `format ${gnuQuote(text)} has no % directive` };
  const after = literal(text.slice(directive.after));
  return { show: (value) => `${directive.before}${floatDirective(directive, value)}${after}` };
};

export const seqCommand = async (args, ctx) => {
  const firstNumber = args.findIndex((arg) => /^-[.\d]/.test(arg));
  const options = firstNumber === -1 ? args : args.slice(0, firstNumber);
  const parsed = parseOptions('seq', options, { short: 'f:s:w', long: { format: 'f:', separator: 's:', 'equal-width': 'w' }, stop: true, usage: 'seq [OPTION]... LAST\n  or:  seq [OPTION]... FIRST LAST\n  or:  seq [OPTION]... FIRST INCREMENT LAST' });
  if (parsed.help ?? parsed.failure) return parsed.help ?? parsed.failure;
  const operands = [...parsed.operands, ...(firstNumber === -1 ? [] : args.slice(firstNumber))];
  const refuse = (message) => failed(`seq: ${message}\n${hintFor('seq')}\n`);
  if (!operands.length) return refuse('missing operand');
  if (operands.length > 3) return refuse(`extra operand ${gnuQuote(operands[3])}`);
  const format = parsed.has('f') ? formatOf(parsed.get('f')) : null;
  if (format?.error) return failed(`seq: ${format.error}\n`);
  if (format && parsed.has('w')) return refuse('format string may not be specified when printing equal width strings');
  const numbers = operands.map(scan);
  const bad = numbers.find((number) => number.error);
  if (bad) return refuse(bad.error);
  const one = { digits: 1n, scale: 0, precision: 0, width: 1 };
  const last = numbers.at(-1);
  const first = numbers.length > 1 ? numbers[0] : one;
  const step = numbers.length > 2 ? numbers[1] : one;
  if (step.digits === 0n) return refuse(`invalid Zero increment value: ${gnuQuote(operands[1])}`);
  const done = (stdout, rest = {}) => ({ stdout, stderr: '', exitCode: 0, internalStdinConsumed: 0, ...rest });
  if (first.infinite || step.infinite) return done('');
  const scale = Math.max(first.scale, step.scale, last.scale ?? 0);
  const at = ({ digits, scale: own }) => digits * 10n ** BigInt(scale - own);
  const [start, by] = [at(first), at(step)];
  const end = last.infinite ? null : at(last);
  if (last.infinite ? (last.infinite > 0) !== (by > 0n) : by > 0n ? start > end : start < end) return done('');
  const general = [first, step, last].some((number) => number.precision === null);
  const places = general ? 0 : Math.max(first.precision, step.precision);
  const pad = !parsed.has('w') || general ? 0 : Math.max(first.width + places - first.precision + (places && !first.precision ? 1 : 0), last.infinite ? last.width : last.width + places - last.precision + (places && !last.precision ? 1 : 0) - (!places && last.precision ? 1 : 0));
  const widened = (text) => (text.length >= pad ? text : text[0] === '-' ? `-${text.slice(1).padStart(pad - 1, '0')}` : text.padStart(pad, '0'));
  const show = format ? (digits) => format.show(decimal(digits, scale)) : general ? (digits) => floatDirective({ flags: new Set(), width: 0, precision: null, conversion: 'g' }, decimal(digits, scale)) : (digits) => widened(rounded(digits, scale, places));
  const separator = parsed.has('s') ? parsed.get('s') : '\n';
  const parts = [];
  let size = 0;
  for (let value = start; end === null || (by > 0n ? value <= end : value >= end); value += by) {
    const text = show(value);
    parts.push(text);
    size += text.length + separator.length;
    if (end === null && parts.length >= ENDLESS_LINES) return done(`${parts.join(separator)}\n`, { exitCode: 141 });
    if (size > MOST_OUTPUT) return done(`${parts.join(separator)}\n`, { stderr: `seq: stopped after ${parts.length} numbers, the most output the in-page shell collects\n`, exitCode: 1 });
    if (parts.length % YIELD_EVERY === 0) {
      await new Promise((resolve) => setTimeout(resolve));
      if (ctx.signal?.aborted) return done('', { exitCode: 130 });
    }
  }
  return done(`${parts.join(separator)}\n`);
};
