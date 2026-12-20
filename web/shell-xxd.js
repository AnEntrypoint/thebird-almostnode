import { fileBytes, stdinBytes } from './shell-bytes.js';

const USAGE = 'usage: xxd [-p] [-u] [-c cols] [-g bytes] [-l len] [-s seek] [infile [outfile]]\n       xxd -r -p [infile [outfile]]\n';
const VALUED = { '-c': 'cols', '-cols': 'cols', '-g': 'group', '-groupsize': 'group', '-l': 'len', '-len': 'len', '-s': 'seek', '-seek': 'seek' };
const PLAIN = new Set(['-p', '-ps', '-plain', '-postscript']);

const done = (stdout, stderr, exitCode, extra = {}) => ({ stdout, stderr, exitCode, ...extra });

const numberOf = (text) => {
  const value = /^0x[0-9a-f]+$/i.test(text ?? '') ? Number.parseInt(text, 16) : /^\d+$/.test(text ?? '') ? Number(text) : Number.NaN;
  return Number.isSafeInteger(value) ? value : null;
};

const bytesOf = async (name, ctx) => {
  if (name === undefined || name === '-') return stdinBytes(ctx.stdin);
  const read = await fileBytes(name, ctx);
  if (read.error) throw new Error(`xxd: ${name}: ${read.error}\n`);
  return read.bytes;
};

const hexOf = (byte, upper) => {
  const text = byte.toString(16).padStart(2, '0');
  return upper ? text.toUpperCase() : text;
};

const dumpOf = (bytes, { cols, group, upper, base }) => {
  const lines = [];
  const size = group > 0 ? group : cols;
  const width = cols * 2 + Math.ceil(cols / size);
  for (let at = 0; at < bytes.length; at += cols) {
    const row = bytes.subarray(at, at + cols);
    let hex = '';
    for (let index = 0; index < row.length; index++) hex += hexOf(row[index], upper) + (index % size === size - 1 ? ' ' : '');
    const text = [...row].map((byte) => (byte >= 0x20 && byte < 0x7f ? String.fromCharCode(byte) : '.')).join('');
    lines.push(`${(base + at).toString(16).padStart(8, '0')}: ${hex.padEnd(width)} ${text}\n`);
  }
  return lines.join('');
};

const plainOf = (bytes, { cols, upper }) => {
  const lines = [];
  for (let at = 0; at < bytes.length; at += cols) lines.push(`${[...bytes.subarray(at, at + cols)].map((byte) => hexOf(byte, upper)).join('')}\n`);
  return lines.join('');
};

const reversedOf = (bytes) => {
  const digits = new TextDecoder().decode(bytes).replace(/[^0-9a-f]/gi, '');
  const out = new Uint8Array(digits.length >> 1);
  for (let at = 0; at < out.length; at++) out[at] = Number.parseInt(digits.slice(at * 2, at * 2 + 2), 16);
  return out;
};

export const xxdCommand = async (args, ctx) => {
  const options = { cols: undefined, group: 2, len: Infinity, seek: 0 };
  let plain = false;
  let reverse = false;
  let upper = false;
  const names = [];
  for (let at = 0; at < args.length; at++) {
    const arg = args[at];
    const attached = /^(-c|-g|-l|-s)(\d.*|0x.*)$/.exec(arg);
    const [flag, given] = attached ? [attached[1], attached[2]] : [arg, undefined];
    if (VALUED[flag]) {
      const value = numberOf(given ?? args[++at]);
      if (value === null || (VALUED[flag] === 'cols' && value < 1)) return done('', `xxd: ${flag} needs a whole number\n${USAGE}`, 1);
      options[VALUED[flag]] = value;
    }
    else if (PLAIN.has(arg)) plain = true;
    else if (arg === '-r' || arg === '-revert') reverse = true;
    else if (arg === '-rp' || arg === '-pr') reverse = plain = true;
    else if (arg === '-u') upper = true;
    else if (arg === '-h' || arg === '--help' || arg === '-help') return done(USAGE, '', 0);
    else if (arg.startsWith('-') && arg !== '-') return done('', `xxd: ${arg} is not supported in the in-page shell\n${USAGE}`, 1);
    else names.push(arg);
  }
  if (names.length > 2) return done('', `xxd: too many arguments\n${USAGE}`, 1);
  if (reverse && !plain) return done('', 'xxd: -r without -p is not supported in the in-page shell; use xxd -r -p to turn plain hex back into bytes\n', 1);
  let bytes;
  try {
    bytes = await bytesOf(names[0], ctx);
  } catch (error) {
    return done('', error.message, 2);
  }
  const output = reverse ? reversedOf(bytes) : null;
  const shown = output ?? bytes.subarray(options.seek, options.seek + options.len);
  const text = reverse ? null : plain ? plainOf(shown, { cols: options.cols ?? 30, upper }) : dumpOf(shown, { cols: options.cols ?? 16, group: options.group, upper, base: options.seek });
  if (names[1] !== undefined && names[1] !== '-') {
    await ctx.fs.writeFile(ctx.fs.resolvePath(ctx.cwd, names[1]), reverse ? output : text);
    return done('', '', 0);
  }
  if (reverse) return done(Array.from(output, (byte) => String.fromCharCode(byte)).join(''), '', 0, { stdoutEncoding: 'binary' });
  return done(text, '', 0);
};
