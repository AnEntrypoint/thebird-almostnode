import { gnuQuote } from './shell-errors.js';
import { failed, parseOptions } from './shell-options.js';
import { textBytes } from './shell-bytes.js';
import { MERGED_VARIABLE } from './shell-order.js';
import { bytesResult } from './shell-sort.js';
import { readText } from './shell-text.js';

const UNITS = { b: 512n, kB: 1000n, K: 1024n, k: 1024n };
for (const [at, unit] of [...'MGTPEZYRQ'].entries()) {
  UNITS[unit] = 1024n ** BigInt(at + 2);
  UNITS[`${unit}B`] = 1000n ** BigInt(at + 2);
  UNITS[`${unit}iB`] = UNITS[unit];
}
UNITS.KiB = 1024n;
UNITS.KB = 1000n;
UNITS.m = UNITS.M;
const LARGEST = 2n ** 64n - 1n;

const SPEC = { short: 'c:n:qvzV', long: { bytes: 'c:', lines: 'n:', quiet: 'q', silent: 'q', verbose: 'v', 'zero-terminated': 'z', version: 'V' }, numbers: true };
const TAIL_SPEC = { ...SPEC, short: `${SPEC.short}fFs:`, long: { ...SPEC.long, follow: 'f::', retry: 'retry', pid: 'pid:', 'sleep-interval': 's:', 'max-unchanged-stats': 'max-unchanged-stats:' } };

const amountOf = (name, unit, text) => {
  const [, sign, digits, suffix] = /^([-+]?)(\d*)([\s\S]*)$/.exec(text);
  const noun = unit === 'c' ? 'bytes' : 'lines';
  if ((!digits && !Object.hasOwn(UNITS, suffix)) || (suffix && !Object.hasOwn(UNITS, suffix))) return { error: failed(`${name}: invalid number of ${noun}: ${gnuQuote(text.replace(/^-/, ''))}\n`) };
  const value = BigInt(digits || 1) * (suffix ? UNITS[suffix] : 1n);
  if (value > LARGEST) return { error: failed(`${name}: invalid number of ${noun}: ${gnuQuote(digits + suffix)}: Value too large for defined data type\n`) };
  return { unit, sign, count: Number(value) };
};

const lineStart = (text, ending, count) => {
  let at = 0;
  for (let line = 0; line < count; line++) {
    const next = text.indexOf(ending, at);
    if (next === -1) return text.length;
    at = next + 1;
  }
  return at;
};

const lastLines = (text, ending, count) => {
  if (count === 0) return text.length;
  let at = text.endsWith(ending) ? text.length - 1 : text.length;
  for (let line = 0; line < count; line++) {
    if (at === 0) return 0;
    at = text.lastIndexOf(ending, at - 1);
    if (at === -1) return 0;
  }
  return at + 1;
};

const headEnd = (text, { unit, sign, count }, ending) => {
  if (sign !== '-') return unit === 'c' ? Math.min(count, text.length) : lineStart(text, ending, count);
  return unit === 'c' ? Math.max(0, text.length - count) : lastLines(text, ending, count);
};

const tailStart = (text, { unit, sign, count }, ending) => {
  if (sign === '+') return unit === 'c' ? Math.min(Math.max(0, count - 1), text.length) : lineStart(text, ending, Math.max(0, count - 1));
  return unit === 'c' ? Math.max(0, text.length - count) : lastLines(text, ending, count);
};

const OLD_HEAD = /^-(\d+)([bkm]?)([cqvzl]*)$/;
const OLD_TAIL = /^([-+])(\d*)([bcl]?)(f?)$/;

const modern = (name, args) => {
  const first = args[0] ?? '';
  if (name === 'head') {
    const old = OLD_HEAD.exec(first);
    if (!old) return args;
    const [, digits, multiple, letters] = old;
    const unit = /[cl](?=[^cl]*$)/.exec(letters)?.[0] ?? (multiple ? 'c' : 'l');
    return [unit === 'c' ? '-c' : '-n', digits + multiple, ...[...letters].filter((letter) => 'qvz'.includes(letter)).map((letter) => `-${letter}`), ...args.slice(1)];
  }
  const old = OLD_TAIL.exec(first);
  if (!old || first === '-' || first === '-f' || first === '-c' || args.length > 2 + (args[1] === '--' ? 1 : 0)) return args;
  const [, sign, digits, unit, follow] = old;
  const count = String(BigInt(digits || 10) * (unit === 'b' ? 512n : 1n));
  return [unit === 'b' || unit === 'c' ? '-c' : '-n', sign + count, ...(follow ? ['-f'] : []), ...args.slice(1)];
};

const endsCommand = (name, cut) => async (given, ctx) => {
  const args = modern(name, given);
  const parsed = parseOptions(name, args, name === 'head' ? { ...SPEC, usage: 'head [OPTION]... [FILE]...' } : { ...TAIL_SPEC, usage: 'tail [OPTION]... [FILE]...' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  if (parsed.has('V')) return { stdout: `${name} (GNU coreutils) 9.4\n`, stderr: '', exitCode: 0 };
  const odd = parsed.operands.findIndex((operand) => /^-\d/.test(operand));
  if (odd !== -1 && !args.includes('--')) return failed(`${name}: ${name === 'head' ? `invalid trailing option -- ${parsed.operands[odd].replace(/^-\d+/, '')[0] ?? ''}` : `option used in invalid context -- ${parsed.operands[odd][1]}`}\n`);
  let amount = { unit: 'n', sign: '', count: 10 };
  for (const [key, value] of parsed.flags) {
    if (key !== 'n' && key !== 'c') continue;
    amount = amountOf(name, key, value);
    if (amount.error) return amount.error;
  }
  const files = parsed.operands.length ? parsed.operands : ['-'];
  const loud = [...parsed.flags].reverse().find(([key]) => key === 'q' || key === 'v')?.[0] ?? (files.length > 1 ? 'v' : 'q');
  const ending = parsed.has('z') ? '\0' : '\n';
  let stdout = '';
  let stderr = '';
  let exitCode = 0;
  let used = 0;
  let headed = false;
  const say = (message) => {
    if (ctx.env.get(MERGED_VARIABLE) === '1') stdout += textBytes(`${name}: ${message}\n`);
    else stderr += `${name}: ${message}\n`;
  };
  if (parsed.has('retry') && !parsed.has('f') && !parsed.has('F')) say('warning: --retry ignored; --retry is useful only when following');
  for (const file of files) {
    const own = file === '-';
    const shown = own ? 'standard input' : file;
    const read = await readText(file, ctx);
    if (own) read.text = read.text.slice(used);
    const heading = loud === 'v' ? `${headed ? '\n' : ''}==> ${textBytes(shown)} <==\n` : '';
    if (!read.error || read.error === 'Is a directory') headed = true;
    else exitCode = 1;
    if (read.error === 'Is a directory') {
      stdout += heading;
      say(`error reading ${gnuQuote(shown)}: ${read.error}`);
      exitCode = 1;
      continue;
    }
    if (read.error) {
      say(`cannot open ${gnuQuote(shown)} for reading: ${read.error}`);
      continue;
    }
    const { piece, taken } = cut(read.text, amount, ending);
    stdout += heading + piece;
    if (own) used += taken;
  }
  return bytesResult(stdout, { stderr, exitCode, internalStdinConsumed: used });
};

export const headCommand = endsCommand('head', (text, amount, ending) => {
  const end = headEnd(text, amount, ending);
  return { piece: text.slice(0, end), taken: end };
});

export const tailCommand = endsCommand('tail', (text, amount, ending) => ({ piece: text.slice(tailStart(text, amount, ending)), taken: text.length }));
