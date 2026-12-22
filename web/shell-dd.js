import { posix } from 'gm-lib';
import { fileBytes, stdinBytes } from './shell-bytes.js';
import { look } from './shell-paths.js';

const HINT = "Try 'dd --help' for more information.\n";
const FACTOR = /^(\d+)(?:([bcw])|([kKMGTPEZYRQ])(iB|B)?)?$/;
const BLOCKS = { b: 512, c: 1, w: 2 };
const POWERS = 'KMGTPEZYRQ';
const OPERANDS = new Set(['if', 'of', 'bs', 'ibs', 'obs', 'count', 'skip', 'iseek', 'seek', 'oseek', 'conv', 'iflag', 'oflag', 'status']);
const NUMERIC = new Set(['bs', 'ibs', 'obs', 'count', 'skip', 'iseek', 'seek', 'oseek']);
const CONVERSIONS = new Set(['ucase', 'lcase', 'sync', 'notrunc', 'noerror', 'fsync', 'fdatasync', 'excl', 'nocreat']);
const INPUT_FLAGS = new Set(['skip_bytes', 'count_bytes', 'fullblock', 'direct', 'dsync', 'sync', 'nonblock', 'noatime', 'nocache', 'noctty', 'nofollow']);
const OUTPUT_FLAGS = new Set(['seek_bytes', 'append', 'direct', 'dsync', 'sync', 'nonblock', 'noatime', 'nocache', 'noctty', 'nofollow']);
const STATUSES = new Set(['none', 'noxfer', 'progress']);
const GENERATED = new Set(['/dev/zero', '/dev/urandom', '/dev/random']);
const SI = ['B', 'kB', 'MB', 'GB', 'TB', 'PB'];
const IEC = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'];

class DdError extends Error {}

const human = (value, base, units) => {
  let power = 0;
  let scaled = value;
  while (scaled >= base && power < units.length - 1) {
    scaled /= base;
    power += 1;
  }
  if (scaled < 10) {
    const tenths = Math.ceil(scaled * 10 - 1e-9) / 10;
    return tenths >= 10 ? `10 ${units[power]}` : `${tenths.toFixed(1)} ${units[power]}`;
  }
  return `${Math.ceil(scaled - 1e-9)} ${units[power]}`;
};

const seconds = (value) => {
  const shown = value.toPrecision(6);
  const number = Number(shown);
  if (number !== 0 && (Math.abs(number) < 1e-4 || Math.abs(number) >= 1e6)) {
    const [mantissa, exponent] = number.toExponential(5).split('e');
    return `${mantissa.replace(/\.?0+$/, '')}e${exponent[0] === '-' ? '-' : '+'}${exponent.replace(/^[-+]/, '').padStart(2, '0')}`;
  }
  return String(number);
};

const factorOf = (text) => {
  const match = FACTOR.exec(text);
  if (!match) return null;
  const [, digits, block, power, base] = match;
  if (block) return Number(digits) * BLOCKS[block];
  if (!power) return Number(digits);
  return Number(digits) * (base === 'B' ? 1000 : 1024) ** (POWERS.indexOf(power.toUpperCase()) + 1);
};

const numberOf = (text) => {
  const value = text.split('x').reduce((product, part) => {
    const factor = product === null ? null : factorOf(part);
    return factor === null ? null : product * factor;
  }, 1);
  if (value === null) throw new DdError(`dd: invalid number: '${text}'\n`);
  if (!Number.isSafeInteger(value)) throw new DdError(`dd: invalid number: '${text}': Value too large for defined data type\n`);
  return value;
};

const listOf = (key, text, allowed) => {
  const items = text.split(',').filter(Boolean);
  for (const item of items) {
    if (!allowed.has(item)) throw new DdError(`dd: invalid ${key === 'conv' ? 'conversion' : key === 'status' ? 'status level' : 'input flag'}: '${item}'\n${HINT}`);
  }
  return new Set(items);
};

const parse = (args) => {
  const options = { ibs: 512, obs: 512, count: null, skip: 0, seek: 0, conv: new Set(), iflag: new Set(), oflag: new Set(), status: 'default' };
  for (const arg of args) {
    const equals = arg.indexOf('=');
    const key = equals === -1 ? arg : arg.slice(0, equals);
    if (equals === -1 || !OPERANDS.has(key)) throw new DdError(`dd: unrecognized operand '${arg}'\n${HINT}`);
    const value = arg.slice(equals + 1);
    if (NUMERIC.has(key)) {
      const number = numberOf(value);
      if (key === 'bs') [options.ibs, options.obs] = [number, number];
      else if (key === 'iseek') options.skip = number;
      else if (key === 'oseek') options.seek = number;
      else options[key] = number;
      if ((key === 'bs' || key === 'ibs' || key === 'obs') && number === 0) throw new DdError(`dd: invalid number: '${value}'\n`);
    } else if (key === 'conv') options.conv = new Set([...options.conv, ...listOf(key, value, CONVERSIONS)]);
    else if (key === 'iflag') options.iflag = new Set([...options.iflag, ...listOf(key, value, INPUT_FLAGS)]);
    else if (key === 'oflag') options.oflag = new Set([...options.oflag, ...listOf(key, value, OUTPUT_FLAGS)]);
    else if (key === 'status') {
      if (!STATUSES.has(value)) throw new DdError(`dd: invalid status level: '${value}'\n${HINT}`);
      options.status = value;
    } else options[key] = value;
  }
  return options;
};

const generated = (path, size) => {
  const bytes = new Uint8Array(size);
  if (path !== '/dev/zero') for (let at = 0; at < size; at += 65536) crypto.getRandomValues(bytes.subarray(at, Math.min(size, at + 65536)));
  return bytes;
};

const recordsOf = (length, size) => `${Math.floor(length / size)}+${length % size ? 1 : 0}`;

export const ddCommand = async (args, ctx) => {
  const started = performance.now();
  let options;
  try {
    options = parse(args);
  } catch (error) {
    if (error instanceof DdError) return { stdout: '', stderr: error.message, exitCode: 1 };
    throw error;
  }
  const skipBytes = options.iflag.has('skip_bytes') ? options.skip : options.skip * options.ibs;
  const limit = options.count === null ? null : options.iflag.has('count_bytes') ? options.count : options.count * options.ibs;
  let input;
  let taken;
  if (options.if === undefined || options.if === '-') {
    input = stdinBytes(ctx.stdin);
    taken = Math.min(input.length, skipBytes + (limit ?? input.length));
  } else {
    const path = ctx.fs.resolvePath(ctx.cwd, options.if);
    if (GENERATED.has(path) && limit !== null) input = generated(path, skipBytes + limit);
    else {
      const read = await fileBytes(options.if, ctx);
      if (read.error) return { stdout: '', stderr: `dd: failed to open '${options.if}': ${read.error}\n`, exitCode: 1 };
      input = read.bytes;
    }
  }
  const warning = skipBytes > input.length ? `dd: ${options.if ?? "'standard input'"}: cannot skip to specified offset\n` : '';
  let data = input.subarray(skipBytes, limit === null ? undefined : skipBytes + limit);
  const recordsIn = recordsOf(data.length, options.ibs);
  if (options.conv.has('sync') && data.length % options.ibs) {
    const padded = new Uint8Array(data.length + options.ibs - (data.length % options.ibs));
    padded.set(data);
    data = padded;
  }
  if (options.conv.has('ucase') || options.conv.has('lcase')) {
    const upper = options.conv.has('ucase');
    data = data.map((byte) => (upper && byte >= 0x61 && byte <= 0x7a ? byte - 32 : !upper && byte >= 0x41 && byte <= 0x5a ? byte + 32 : byte));
  }
  let stdout = '';
  if (options.of === undefined) stdout = Array.from(data, (byte) => String.fromCharCode(byte)).join('');
  else {
    const path = ctx.fs.resolvePath(ctx.cwd, options.of);
    const { info: existing, reason } = await look(ctx, options.of);
    if (reason === 'File name too long') return { stdout: '', stderr: `dd: failed to open '${options.of}': ${reason}\n`, exitCode: 1 };
    if (existing && options.conv.has('excl')) return { stdout: '', stderr: `dd: failed to open '${options.of}': File exists\n`, exitCode: 1 };
    if (!existing && options.conv.has('nocreat')) return { stdout: '', stderr: `dd: failed to open '${options.of}': No such file or directory\n`, exitCode: 1 };
    if (existing?.isDirectory) return { stdout: '', stderr: `dd: failed to open '${options.of}': Is a directory\n`, exitCode: 1 };
    const parent = await ctx.fs.stat(posix.dirname(path)).catch(() => null);
    if (!existing && !parent?.isDirectory) return { stdout: '', stderr: `dd: failed to open '${options.of}': No such file or directory\n`, exitCode: 1 };
    const before = existing && !existing.isCharacterDevice ? new Uint8Array(await ctx.fs.readFileBuffer(path)) : new Uint8Array(0);
    const at = options.oflag.has('append') ? before.length : options.oflag.has('seek_bytes') ? options.seek : options.seek * options.obs;
    const kept = options.conv.has('notrunc') || options.oflag.has('append') ? before.length : Math.min(before.length, at);
    const written = new Uint8Array(Math.max(kept, at + data.length));
    written.set(before.subarray(0, kept));
    written.set(data, at);
    await ctx.fs.writeFile(path, written);
  }
  const lines = options.status === 'none' ? [] : [`${recordsIn} records in\n`, `${recordsOf(data.length, options.obs)} records out\n`];
  if (options.status === 'default' || options.status === 'progress') {
    const elapsed = Math.max((performance.now() - started) / 1000, 1e-6);
    const sizes = data.length >= 1000 ? ` (${human(data.length, 1000, SI)}, ${human(data.length, 1024, IEC)})` : '';
    lines.push(`${data.length} byte${data.length === 1 ? '' : 's'}${sizes} copied, ${seconds(elapsed)} s, ${data.length ? human(data.length / elapsed, 1000, SI) : '0.0 kB'}/s\n`);
  }
  return { stdout, stderr: warning + lines.join(''), exitCode: 0, internalStdinConsumed: taken, ...(options.of === undefined ? { stdoutKind: 'bytes' } : {}) };
};
