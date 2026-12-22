import { fileBytes, stdinBytes } from './shell-bytes.js';
import { failed, parseOptions, sizeOf } from './shell-options.js';

const CANONICAL = ['"%08.8_Ax\n"', '"%08.8_ax  " 8/1 "%02x " "  " 8/1 "%02x " ', '"  |" 16/1 "%_p" "|\n"'];
const PRESETS = {
  '': ['"%07.7_Ax\n"', '"%07.7_ax " 8/2 "%04x " "\n"'],
  b: ['"%07.7_Ax\n"', '"%07.7_ax " 16/1 "%03o " "\n"'],
  c: ['"%07.7_Ax\n"', '"%07.7_ax " 16/1 "%3_c " "\n"'],
  C: CANONICAL,
  d: ['"%07.7_Ax\n"', '"%07.7_ax " 8/2 "  %05u " "\n"'],
  o: ['"%07.7_Ax\n"', '"%07.7_ax " 8/2 " %06o " "\n"'],
  x: ['"%07.7_Ax\n"', '"%07.7_ax " 8/2 "   %04x " "\n"'],
};
const ESCAPES = { n: '\n', t: '\t', r: '\r', a: '\x07', b: '\b', f: '\f', v: '\v', 0: '\0' };
const CHARACTERS = { 0: '\\0', 7: '\\a', 8: '\\b', 12: '\\f', 10: '\\n', 13: '\\r', 9: '\\t', 11: '\\v' };
const NAMES = ['nul', 'soh', 'stx', 'etx', 'eot', 'enq', 'ack', 'bel', 'bs', 'ht', 'lf', 'vt', 'ff', 'cr', 'so', 'si', 'dle', 'dc1', 'dc2', 'dc3', 'dc4', 'nak', 'syn', 'etb', 'can', 'em', 'sub', 'esc', 'fs', 'gs', 'rs', 'us'];
const DEFAULT_BYTES = { c: 1, d: 4, i: 4, o: 4, u: 4, x: 4, X: 4, e: 8, E: 8, f: 8, g: 8, G: 8 };

class BadFormat extends Error {}

const piecesOf = (text, bytes) => {
  const pieces = [];
  let rest = text;
  while (rest) {
    const match = /^([^%]*)%(?:(%)|([-+ #0]*)(\d*)(?:\.(\d+))?(_[aA][dox]|_[cpu]|[cdiouxXeEfgGs]))/.exec(rest);
    if (!match) {
      if (rest.includes('%')) throw new BadFormat(`hexdump: bad conversion character %${rest.split('%')[1][0] ?? ''}\n`);
      pieces.push({ text: rest });
      break;
    }
    const [whole, before, percent, flags, width, precision, kind] = match;
    if (before || percent) pieces.push({ text: before + (percent ?? '') });
    if (!percent) {
      const size = kind.startsWith('_a') || kind.startsWith('_A') ? 0 : kind.startsWith('_') ? 1 : kind === 's' ? Number(precision ?? bytes ?? 1) : bytes ?? DEFAULT_BYTES[kind];
      pieces.push({ kind, flags, width: Number(width || 0), precision: precision === undefined ? null : Number(precision), size });
    }
    rest = rest.slice(whole.length);
  }
  return pieces;
};

const unitsOf = (format) => {
  const units = [];
  let rest = format.trim();
  while (rest) {
    const match = /^(?:(\d+)?(?:\/(\d+))?\s*)?"((?:[^"\\]|\\[^])*)"\s*/.exec(rest);
    if (!match) throw new BadFormat(`hexdump: bad format {${format}}\n`);
    const [whole, count, bytes, body] = match;
    const pieces = piecesOf(body.replace(/\\([^])/g, (_, char) => ESCAPES[char] ?? char), bytes === undefined ? undefined : Number(bytes));
    units.push({ repeat: Number(count ?? 1), fixed: count !== undefined, size: pieces.reduce((sum, piece) => sum + (piece.size ?? 0), 0), pieces });
    rest = rest.slice(whole.length);
  }
  return { units, final: units.some((unit) => unit.pieces.some((piece) => piece.kind?.startsWith('_A'))) };
};

const sized = (text, { flags, width }) => (flags.includes('-') ? text.padEnd(width) : flags.includes('0') ? text.padStart(width, '0') : text.padStart(width));

const addressText = (piece, address) => sized(address.toString({ d: 10, o: 8, x: 16 }[piece.kind[2]]).padStart(piece.precision ?? 0, '0'), piece);

const show = (piece, bytes) => {
  const { kind, flags } = piece;
  const byte = bytes[0];
  if (kind === '_p' || kind === 'c') return sized(byte >= 0x20 && byte < 0x7f ? String.fromCharCode(byte) : kind === 'c' ? String.fromCharCode(byte) : '.', piece);
  if (kind === '_c') return sized(CHARACTERS[byte] ?? (byte >= 0x20 && byte < 0x7f ? String.fromCharCode(byte) : byte.toString(8).padStart(3, '0')), piece);
  if (kind === '_u') return sized(NAMES[byte] ?? (byte === 0x7f ? 'del' : byte < 0x7f ? String.fromCharCode(byte) : byte.toString(16)), piece);
  if (kind === 's') return sized(String.fromCharCode(...bytes).replace(/\0[^]*$/, ''), piece);
  const view = new DataView(Uint8Array.from(bytes).buffer);
  if ('eEfgG'.includes(kind)) {
    const value = bytes.length === 4 ? view.getFloat32(0, true) : view.getFloat64(0, true);
    const digits = piece.precision ?? 6;
    const text = kind === 'f' ? value.toFixed(digits) : kind.toLowerCase() === 'e' ? value.toExponential(digits).replace(/e([+-])(\d)$/, 'e$10$2') : String(Number(value.toPrecision(digits || 1)));
    return sized(kind === kind.toUpperCase() ? text.toUpperCase() : text, piece);
  }
  let value = [...bytes].reduceRight((sum, one) => sum * 256n + BigInt(one), 0n);
  if (kind === 'd' || kind === 'i') value = BigInt.asIntN(bytes.length * 8, value);
  const digits = (value < 0n ? -value : value).toString({ o: 8, x: 16, X: 16 }[kind] ?? 10).padStart(piece.precision ?? 0, '0');
  const prefix = value < 0n ? '-' : flags.includes('#') && value ? { o: '0', x: '0x', X: '0X' }[kind] ?? '' : flags.includes('+') && 'di'.includes(kind) ? '+' : '';
  return sized(prefix + (kind === 'X' ? digits.toUpperCase() : digits), piece);
};

const renderBlock = ({ units }, data, offset, start, size) => {
  let text = '';
  let at = start;
  for (const unit of units) {
    for (let turn = 0; turn < unit.repeat; turn++) {
      const last = turn === unit.repeat - 1 && unit.repeat > 1;
      for (const [index, piece] of unit.pieces.entries()) {
        if (piece.text !== undefined) text += last && index === unit.pieces.length - 1 ? piece.text.replace(/[ \t]+$/, '') : piece.text;
        else if (piece.kind.startsWith('_a')) text += addressText(piece, offset + at);
        else if (at >= data.length) {
          text += ' '.repeat(piece.width);
          at += piece.size;
        } else {
          const bytes = Uint8Array.from({ length: piece.size }, (_, step) => data[at + step] ?? 0);
          text += show(piece, bytes);
          at += piece.size;
        }
      }
    }
  }
  return at - start <= size ? text : text;
};

export const hexdumpCommand = (name) => async (args, ctx) => {
  const parsed = parseOptions(name, args, { short: 'bcCdoxe:f:n:s:v', long: { 'one-byte-octal': 'b', 'one-byte-char': 'c', canonical: 'C', 'two-bytes-decimal': 'd', 'two-bytes-octal': 'o', 'two-bytes-hex': 'x', format: 'e:', 'format-file': 'f:', length: 'n:', skip: 's:', 'no-squeezing': 'v' }, usage: `${name} [options] <file>...` });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const lines = parsed.flags.flatMap(([flag, value]) => (flag === 'e' ? [value] : PRESETS[flag] && flag !== '' ? PRESETS[flag] : []));
  let formats;
  try {
    formats = (lines.length ? lines : PRESETS[name === 'hd' ? 'C' : '']).map(unitsOf);
  } catch (error) {
    if (error instanceof BadFormat) return failed(error.message);
    throw error;
  }
  const [skip, limit] = [parsed.has('s') ? sizeOf(parsed.get('s')) : 0, parsed.has('n') ? sizeOf(parsed.get('n')) : Infinity];
  if (skip === null || limit === null) return failed(`${name}: failed to parse ${skip === null ? 'offset' : 'length'}: '${parsed.get(skip === null ? 's' : 'n')}'\n`);
  const chunks = [];
  let stderr = '';
  for (const file of parsed.operands.length ? parsed.operands : ['-']) {
    const read = file === '-' ? { bytes: stdinBytes(ctx.stdin) } : await fileBytes(file, ctx);
    if (read.error) stderr += `${name}: ${file}: ${read.error}\n`;
    else chunks.push(...read.bytes);
  }
  if (stderr && !chunks.length && parsed.operands.length) return failed(`${stderr}${name}: all input file arguments failed\n`);
  const data = Uint8Array.from(chunks).subarray(skip, limit === Infinity ? undefined : skip + limit);
  const bodies = formats.filter((format) => !format.final);
  const sizes = bodies.map(({ units }) => units.reduce((sum, unit) => sum + unit.repeat * unit.size, 0));
  const size = Math.max(1, ...sizes);
  bodies.forEach(({ units }, at) => {
    const tail = units.findLast((unit) => unit.size);
    if (tail && !tail.fixed && sizes[at] < size) tail.repeat += Math.floor((size - sizes[at]) / tail.size);
  });
  let stdout = '';
  let squeezed = false;
  for (let start = 0; start < data.length; start += size) {
    const same = !parsed.has('v') && start >= size && start + size <= data.length && data.subarray(start, start + size).every((byte, at) => byte === data[start - size + at]);
    if (same) {
      if (!squeezed) stdout += '*\n';
      squeezed = true;
      continue;
    }
    squeezed = false;
    for (const body of bodies) stdout += renderBlock(body, data, skip, start, size);
  }
  const final = formats.filter((format) => format.final).at(-1);
  if (final && data.length) stdout += final.units.flatMap((unit) => unit.pieces).map((piece) => (piece.text !== undefined ? piece.text : piece.kind.startsWith('_A') ? addressText(piece, skip + data.length) : '')).join('');
  return { stdout, stderr, exitCode: stderr ? 1 : 0 };
};
