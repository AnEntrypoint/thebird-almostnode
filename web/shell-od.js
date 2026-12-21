import { fileBytes, stdinBytes } from './shell-bytes.js';

const INTEGER_WIDTHS = { o: { 1: 3, 2: 6, 4: 11, 8: 22 }, u: { 1: 3, 2: 5, 4: 10, 8: 20 }, d: { 1: 4, 2: 6, 4: 11, 8: 20 }, x: { 1: 2, 2: 4, 4: 8, 8: 16 } };
const FLOAT_WIDTHS = { 4: 15, 8: 24 };
const INTEGER_LETTERS = { C: 1, S: 2, I: 4, L: 8 };
const FLOAT_LETTERS = { F: 4, D: 8 };
const LEGACY = { a: 'a', b: 'o1', c: 'c', d: 'u2', f: 'fF', i: 'dI', l: 'dL', o: 'o2', s: 'd2', x: 'x2' };
const RADIX_WIDTHS = { o: 7, d: 7, x: 6, n: 0 };
const NAMES = ['nul', 'soh', 'stx', 'etx', 'eot', 'enq', 'ack', 'bel', 'bs', 'ht', 'nl', 'vt', 'ff', 'cr', 'so', 'si', 'dle', 'dc1', 'dc2', 'dc3', 'dc4', 'nak', 'syn', 'etb', 'can', 'em', 'sub', 'esc', 'fs', 'gs', 'rs', 'us', 'sp'];
const ESCAPES = { 0: '\\0', 7: '\\a', 8: '\\b', 9: '\\t', 10: '\\n', 11: '\\v', 12: '\\f', 13: '\\r' };
const HINT = "Try 'od --help' for more information.\n";
const SIZE = /^(0x[0-9a-f]+|0[0-7]*|[1-9]\d*)(b|k|K|kB|KB|KiB|m|M|MB|MiB|G|GB|GiB)?$/i;
const UNITS = { b: 512, k: 1024, K: 1024, KiB: 1024, kB: 1000, KB: 1000, m: 1048576, M: 1048576, MiB: 1048576, MB: 1000000, G: 1073741824, GiB: 1073741824, GB: 1000000000 };

class OdError extends Error {}

const sizeOf = (text) => {
  const match = SIZE.exec(text ?? '');
  if (!match) return null;
  const digits = match[1];
  const value = /^0x/i.test(digits) ? parseInt(digits, 16) : digits.length > 1 && digits.startsWith('0') ? parseInt(digits, 8) : Number(digits);
  return value * (match[2] ? UNITS[match[2]] ?? UNITS[match[2].toLowerCase()] ?? 1 : 1);
};

const specsOf = (text) => {
  const specs = [];
  let at = 0;
  while (at < text.length) {
    const kind = text[at++];
    if (kind === 'a' || kind === 'c') specs.push({ kind, size: 1, width: 3 });
    else if ('doux'.includes(kind)) {
      let size = 4;
      const digits = /^\d+/.exec(text.slice(at));
      if (digits) {
        size = Number(digits[0]);
        at += digits[0].length;
      } else if (INTEGER_LETTERS[text[at]]) size = INTEGER_LETTERS[text[at++]];
      if (!INTEGER_WIDTHS[kind][size]) throw new OdError(`od: invalid type string '${text}';\nthis system doesn't provide a ${size}-byte integral type\n`);
      specs.push({ kind, size, width: INTEGER_WIDTHS[kind][size] });
    } else if (kind === 'f') {
      let size = 8;
      const digits = /^\d+/.exec(text.slice(at));
      if (digits) {
        size = Number(digits[0]);
        at += digits[0].length;
      } else if (FLOAT_LETTERS[text[at]]) size = FLOAT_LETTERS[text[at++]];
      if (!FLOAT_WIDTHS[size]) throw new OdError(`od: invalid type string '${text}';\nthis system doesn't provide a ${size}-byte floating point type\n`);
      specs.push({ kind, size, width: FLOAT_WIDTHS[size] });
    } else throw new OdError(`od: invalid character '${kind}' in type string '${text}'\n`);
    if (text[at] === 'z') {
      specs.at(-1).trailer = true;
      at += 1;
    }
  }
  return specs;
};

const exponential = (value, precision) => {
  const [mantissa, exponent] = value.toExponential(precision - 1).split('e');
  const trimmed = mantissa.includes('.') ? mantissa.replace(/\.?0+$/, '') : mantissa;
  const power = Number(exponent);
  return `${trimmed}e${power < 0 ? '-' : '+'}${String(Math.abs(power)).padStart(2, '0')}`;
};

const general = (value, precision) => {
  if (value === 0) return Object.is(value, -0) ? '-0' : '0';
  const power = Math.floor(Math.log10(Math.abs(Number(value.toPrecision(precision)))));
  if (power < -4 || power >= precision) return exponential(value, precision);
  const fixed = value.toFixed(Math.max(0, precision - 1 - power));
  return fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed;
};

const shortest = (value, single) => {
  if (Number.isNaN(value)) return 'nan';
  if (!Number.isFinite(value)) return value < 0 ? '-inf' : 'inf';
  for (let precision = 1; precision <= (single ? 9 : 17); precision++) {
    const shown = general(value, precision);
    const back = Number(shown);
    if (single ? Math.fround(back) === value : back === value) return shown;
  }
  return general(value, single ? 9 : 17);
};

const fieldText = (spec, view, at, little) => {
  if (spec.kind === 'c') {
    const byte = view.getUint8(at);
    return ESCAPES[byte] ?? (byte >= 0x20 && byte < 0x7f ? String.fromCharCode(byte) : byte.toString(8).padStart(3, '0'));
  }
  if (spec.kind === 'a') {
    const byte = view.getUint8(at) & 0x7f;
    return byte === 0x7f ? 'del' : NAMES[byte] ?? String.fromCharCode(byte);
  }
  if (spec.kind === 'f') return shortest(spec.size === 4 ? view.getFloat32(at, little) : view.getFloat64(at, little), spec.size === 4);
  const signed = spec.kind === 'd';
  const value = spec.size === 8 ? (signed ? view.getBigInt64(at, little) : view.getBigUint64(at, little))
    : spec.size === 4 ? (signed ? view.getInt32(at, little) : view.getUint32(at, little))
      : spec.size === 2 ? (signed ? view.getInt16(at, little) : view.getUint16(at, little))
        : signed ? view.getInt8(at) : view.getUint8(at);
  if (spec.kind === 'o') return value.toString(8).padStart(spec.width, '0');
  if (spec.kind === 'x') return value.toString(16).padStart(spec.width, '0');
  return value.toString();
};

const trailerOf = (bytes) => `  >${Array.from(bytes, (byte) => (byte >= 0x20 && byte < 0x7f ? String.fromCharCode(byte) : '.')).join('')}<`;

const parseArgs = (args) => {
  const options = { types: [], radix: 'o', skip: 0, count: null, verbose: false, width: 16, strings: null, little: true, names: [] };
  const take = (flag, attached, at) => {
    if (attached !== '') return [attached, at];
    if (at + 1 >= args.length) throw new OdError(`od: option requires an argument -- '${flag}'\n${HINT}`);
    return [args[at + 1], at + 1];
  };
  const apply = (flag, value) => {
    if (flag === 'A') {
      if (!(value in RADIX_WIDTHS) || value.length !== 1) throw new OdError(`od: invalid output address radix '${value}'; it must be one character from [doxn]\n`);
      options.radix = value;
    } else if (flag === 't') options.types.push(...specsOf(value));
    else if (flag === 'j' || flag === 'N') {
      const size = sizeOf(value);
      if (size === null) throw new OdError(`od: invalid -${flag} argument '${value}'\n`);
      if (flag === 'j') options.skip = size;
      else options.count = size;
    } else if (flag === 'w') {
      const size = value === null ? 32 : sizeOf(value);
      if (!size) throw new OdError(`od: invalid -w argument '${value}'\n`);
      options.width = size;
    } else if (flag === 'S') {
      const size = value === null ? 3 : sizeOf(value);
      if (size === null) throw new OdError(`od: invalid -S argument '${value}'\n`);
      options.strings = size;
    }
  };
  const LONG = { '--address-radix': 'A', '--skip-bytes': 'j', '--read-bytes': 'N', '--format': 't', '--width': 'w', '--strings': 'S' };
  let operandsOnly = false;
  for (let at = 0; at < args.length; at++) {
    const arg = args[at];
    if (operandsOnly || arg === '-' || !arg.startsWith('-')) {
      options.names.push(arg);
      continue;
    }
    if (arg === '--') {
      operandsOnly = true;
      continue;
    }
    if (arg.startsWith('--')) {
      const [name, value] = arg.includes('=') ? [arg.slice(0, arg.indexOf('=')), arg.slice(arg.indexOf('=') + 1)] : [arg, null];
      if (name === '--output-duplicates') options.verbose = true;
      else if (name === '--endian') {
        if (value !== 'big' && value !== 'little') throw new OdError(`od: invalid argument '${value ?? ''}' for '--endian'\nValid arguments are:\n  - 'big'\n  - 'little'\n${HINT}`);
        options.little = value === 'little';
      } else if (LONG[name]) {
        const optional = name === '--width' || name === '--strings';
        if (value === null && !optional) {
          if (at + 1 >= args.length) throw new OdError(`od: option '${name}' requires an argument\n${HINT}`);
          apply(LONG[name], args[++at]);
        } else apply(LONG[name], value);
      } else throw new OdError(`od: unrecognized option '${arg}'\n${HINT}`);
      continue;
    }
    for (let index = 1; index < arg.length; index++) {
      const flag = arg[index];
      const rest = arg.slice(index + 1);
      if ('AtjN'.includes(flag)) {
        const [value, next] = take(flag, rest, at);
        apply(flag, value);
        at = next;
        break;
      }
      if (flag === 'w' || flag === 'S') {
        apply(flag, rest === '' ? null : rest);
        break;
      }
      if (flag === 'v') options.verbose = true;
      else if (LEGACY[flag]) options.types.push(...specsOf(LEGACY[flag]));
      else throw new OdError(`od: invalid option -- '${flag}'\n${HINT}`);
    }
  }
  if (!options.types.length) options.types = specsOf('o2');
  return options;
};

const addressOf = (radix, value) => (radix === 'o' ? value.toString(8).padStart(7, '0') : radix === 'd' ? String(value).padStart(7, '0') : radix === 'x' ? value.toString(16).padStart(6, '0') : '');

const dump = (data, start, options) => {
  const { types, radix, width, verbose, little } = options;
  const blockWidth = Math.max(...types.map((spec) => (spec.width + 1) * Math.floor(width / spec.size)));
  const indent = ' '.repeat(RADIX_WIDTHS[radix]);
  const lines = [];
  let previous = null;
  let starred = false;
  for (let at = 0; at < data.length; at += width) {
    const block = data.subarray(at, at + width);
    if (!verbose && previous && block.length === width && previous.length === width && block.every((byte, index) => byte === previous[index])) {
      if (!starred) lines.push('*\n');
      starred = true;
      continue;
    }
    starred = false;
    previous = block;
    types.forEach((spec, index) => {
      const fields = Math.floor(width / spec.size);
      const present = Math.ceil(block.length / spec.size);
      const padded = new Uint8Array(present * spec.size);
      padded.set(block);
      const view = new DataView(padded.buffer);
      const pad = blockWidth - spec.width * fields;
      let remaining = pad;
      let text = '';
      for (let field = fields; field > fields - present; field--) {
        const next = Math.floor((pad * (field - 1)) / fields);
        text += fieldText(spec, view, (fields - field) * spec.size, little).padStart(remaining - next + spec.width);
        remaining = next;
      }
      if (spec.trailer) text += ' '.repeat(blockWidth - text.length) + trailerOf(block);
      lines.push(`${index === 0 ? addressOf(radix, start + at) : indent}${text}\n`);
    });
  }
  if (radix !== 'n') lines.push(`${addressOf(radix, start + data.length)}\n`);
  return lines.join('');
};

const strings = (data, start, options) => {
  const lines = [];
  let begin = 0;
  for (let at = 0; at < data.length; at++) {
    const byte = data[at];
    if (byte >= 0x20 && byte < 0x7f) continue;
    if (byte === 0 && at - begin >= options.strings) {
      const text = Array.from(data.subarray(begin, at), (code) => String.fromCharCode(code)).join('');
      lines.push(options.radix === 'n' ? `${text}\n` : `${addressOf(options.radix, start + begin)} ${text}\n`);
    }
    begin = at + 1;
  }
  return lines.join('');
};

export const odCommand = async (args, ctx) => {
  let options;
  try {
    options = parseArgs(args);
  } catch (error) {
    if (error instanceof OdError) return { stdout: '', stderr: error.message, exitCode: 1 };
    throw error;
  }
  const parts = [];
  let stderr = '';
  for (const name of options.names.length ? options.names : ['-']) {
    if (name === '-') {
      parts.push(stdinBytes(ctx.stdin));
      continue;
    }
    const read = await fileBytes(name, ctx);
    if (read.error) stderr += `od: ${name}: ${read.error}\n`;
    else parts.push(read.bytes);
  }
  if (!parts.length) return { stdout: '', stderr, exitCode: 1 };
  const joined = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  parts.reduce((at, part) => (joined.set(part, at), at + part.length), 0);
  if (options.skip > joined.length) return { stdout: '', stderr: `${stderr}od: cannot skip past end of combined input\n`, exitCode: 1 };
  const data = joined.subarray(options.skip, options.count === null ? undefined : options.skip + options.count);
  const stdout = options.strings !== null ? strings(data, options.skip, options) : dump(data, options.skip, options);
  return { stdout, stderr, exitCode: stderr ? 1 : 0 };
};

export const odFront = (name, execute) => {
  if (name !== 'od') return execute;
  return (args, ctx) => (args[0] === '--help' || args[0] === '--version' ? execute(args, ctx) : odCommand(args, ctx));
};
