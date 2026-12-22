import { posix } from 'gm-lib';
import { SPECIAL } from './awk-compile.js';
import { formatWith, generalText, special, TooFew } from './awk-format.js';
import { awkString } from './awk-parse.js';
import { awkRegex } from './awk-regex.js';
import { decodeBytes, encodeText, wholeText } from './byte-text.js';
import { fileBytes, stdinBytes } from './shell-bytes.js';
import { runDate } from './shell-date.js';
import { MERGED_VARIABLE } from './shell-order.js';
import { infoOf, pathOf } from './shell-paths.js';
import { readerOf } from './shell-reader.js';

const MOST_OUTPUT = 50_000_000;
const MOST_PATTERNS = 500;
const EXACT = 2 ** 53;
const NUMERIC = /^[ \t\n\r\f\v]*[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/;
const WHOLE = /^[ \t\n\r\f\v]*[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?[ \t\n\r\f\v]*$/;
const ASTRAL = /[\ud800-\udbff]/;
const GAPS = /[ \t\n]+/;
const STREAMS = { '/dev/stdout': 'out', '-': 'out', '/dev/stderr': 'err', '/dev/null': 'none', '/dev/tty': 'out' };
const DATE_FORMAT = '%a %b %e %H:%M:%S %Z %Y';

export class AwkStop extends Error {
  constructor(status, message = '') {
    super(message);
    this.status = status;
  }
}

class StrNum {
  constructor(text, value) {
    this.s = text;
    this.n = value;
  }
}

const look = (text) => {
  const code = text.charCodeAt(0);
  if (!(code <= 57 && (code >= 48 || (code >= 43 && code <= 46) || code === 32 || (code >= 9 && code <= 13)))) return text;
  return WHOLE.test(text) ? new StrNum(text, Number(text)) : text;
};
export const lookNumeric = look;

const n = (value) => {
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return Number(NUMERIC.exec(value)?.[0] ?? 0);
  return value === undefined ? 0 : value.n;
};

const seeded = (seed) => {
  let state = Math.trunc(seed) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
};

const size = (text) => (ASTRAL.test(text) ? Array.from(text).length : text.length);
const rounded = (value) => {
  const floor = Math.floor(value);
  const over = value - floor;
  return over > 0.5 || (over === 0.5 && floor % 2 !== 0) ? floor + 1 : floor;
};
const cased = (text, change) => (/^[\x00-\x7f]*$/.test(text) ? text[change]() : Array.from(text, (char) => (char[change]().length === char.length ? char[change]() : char)).join(''));

export const createRuntime = (ctx, { inPlace = false } = {}) => {
  const merged = ctx.env.get(MERGED_VARIABLE) === '1';
  const reader = readerOf(ctx);
  const limit = Math.min(ctx.limits?.maxOutputSize ?? MOST_OUTPUT, MOST_OUTPUT);
  const settled = [];
  let waiting = [];
  let stderr = '';
  let written = 0;
  let edited = null;
  const files = new Map();
  const pipes = new Map();
  const readers = new Map();
  const compiled = new Map();

  const fail = (message) => new AwkStop(2, `awk: ${message}\n`);
  const run = (message) => fail(`run time error: ${message}\n\tFILENAME="${R.FILENAME === undefined ? '' : s(R.FILENAME)}" FNR=${n(R.FNR)} NR=${n(R.NR)}`);

  const numberText = (value, format) => {
    if (Number.isInteger(value)) return Math.abs(value) < EXACT ? String(value + 0) : BigInt(value).toString();
    if (!Number.isFinite(value)) return special(value);
    const spec = s(format);
    return spec === '%.6g' ? generalText(value) : plainFormat(spec, [value]);
  };
  const s = (value) => {
    if (typeof value === 'string') return value;
    if (typeof value === 'number') return numberText(value, R.CONVFMT);
    return value === undefined ? '' : value.s;
  };
  const p = (value) => (typeof value === 'number' ? numberText(value, R.OFMT) : s(value));
  const t = (value) => {
    if (typeof value === 'string') return value !== '';
    if (typeof value === 'number') return value !== 0;
    return value !== undefined && value.n !== 0;
  };
  const k = (value) => (typeof value === 'number' && Number.isInteger(value) ? String(value + 0) : s(value));
  const at = (map, key) => {
    const value = map.get(key);
    if (value === undefined && !map.has(key)) map.set(key, undefined);
    return value;
  };
  const put = (map, key, value) => {
    map.set(key, value);
    return value;
  };
  const cmp = (one, two) => {
    if (typeof one !== 'string' && typeof two !== 'string') {
      const [left, right] = [n(one), n(two)];
      return left < right ? -1 : left > right ? 1 : left === right ? 0 : NaN;
    }
    const [left, right] = [s(one), s(two)];
    return left < right ? -1 : left > right ? 1 : 0;
  };
  const rx = (text) => {
    const key = t(R.IGNORECASE) ? `i${text}` : `c${text}`;
    let made = compiled.get(key);
    if (!made) {
      if (compiled.size > MOST_PATTERNS) compiled.clear();
      made = awkRegex(text, key[0] === 'i');
      compiled.set(key, made);
    }
    return made;
  };
  const slice = (text, from, count) => (ASTRAL.test(text) ? Array.from(text).slice(from, from + count).join('') : text.slice(from, from + count));
  const plainFormat = formatWith({ toNumber: n, toText: s, sizeOf: size, firstOf: (text, count) => slice(text, 0, count) });

  const count = (text) => {
    written += text.length;
    if (reader?.left(text)) throw new AwkStop(141, '');
    if (written > limit) throw new AwkStop(2, `awk: stopped after ${limit} characters of output, the most the in-page shell collects\n`);
  };
  const settle = () => {
    if (waiting.length) settled.push(waiting.join(''));
    waiting = [];
  };
  const out = (text) => {
    if (edited) {
      edited.push(text);
      return;
    }
    waiting.push(text);
    count(text);
  };
  const complain = (text) => {
    if (text === '') return;
    if (written <= limit) count(text);
    if (merged) settled.push(text);
    else stderr += text;
  };

  const splitText = (text, separator) => {
    if (typeof separator !== 'string') {
      const parts = [];
      const seams = [];
      if (text === '') return { parts, seams };
      let from = 0;
      let search = 0;
      while (search <= text.length) {
        const found = separator.exec(text, search);
        if (!found) break;
        if (found.end === found.index) {
          search = found.index + 1;
          continue;
        }
        parts.push(text.slice(from, found.index));
        seams.push(found.groups[0]);
        from = found.end;
        search = found.end;
      }
      parts.push(text.slice(from));
      return { parts, seams };
    }
    if (text === '') return { parts: [], seams: [] };
    if (separator === ' ') {
      const parts = text.split(GAPS);
      if (parts[0] === '') parts.shift();
      if (parts.at(-1) === '') parts.pop();
      return { parts, seams: null };
    }
    if (separator === '') return { parts: Array.from(text), seams: null };
    return { parts: text.split(separator), seams: null };
  };
  const separatorOf = (text) => (text === ' ' || text === '' || (size(text) === 1 && text !== '\\' && !(t(R.IGNORECASE) && /[a-z]/i.test(text))) ? text : text === '\\' ? text : rx(text));
  const matchesOf = (text, pattern) => {
    const [parts, seams] = [[], []];
    let search = 0;
    let from = 0;
    while (search <= text.length) {
      const found = pattern.exec(text, search);
      if (!found) break;
      if (found.end === found.index) {
        search = found.index + 1;
        if (found.index !== from || parts.length === 0) {
          seams.push(text.slice(from, found.index));
          parts.push('');
          from = found.index;
        }
        continue;
      }
      seams.push(text.slice(from, found.index));
      parts.push(found.groups[0]);
      from = found.end;
      search = found.end;
    }
    return { parts, seams };
  };

  let record = '';
  let fields = [];
  let pending = null;
  let stale = false;
  const chooser = () => {
    if (R.FPAT !== undefined && R.chosen === 'FPAT') return { pattern: rx(s(R.FPAT)) };
    if (R.FIELDWIDTHS !== undefined && R.chosen === 'FIELDWIDTHS') return { widths: s(R.FIELDWIDTHS).trim().split(/\s+/).map(Number) };
    const text = s(R.FS);
    return { text, paragraph: s(R.RS) === '' && text !== ' ' };
  };
  const setRecord = (text) => {
    record = text;
    fields = [];
    pending = chooser();
    stale = false;
  };
  const divide = () => {
    if (!pending) return;
    const { pattern, widths, text, paragraph } = pending;
    pending = null;
    if (pattern) fields = matchesOf(record, pattern).parts;
    else if (widths) {
      let from = 0;
      fields = [];
      for (const width of widths) {
        if (from >= record.length) break;
        fields.push(slice(record, from, width));
        from += width;
      }
    } else if (paragraph) fields = splitText(record, rx(size(text) === 1 && text !== ' ' ? `[${text === '\\' || text === '^' ? `\\${text}` : text}\n]` : `(${text})|\n`)).parts;
    else fields = splitText(record, separatorOf(text)).parts;
  };
  const rebuilt = () => {
    if (stale) {
      record = fields.join(s(R.OFS));
      stale = false;
    }
    return record;
  };
  const slotOf = (number) => {
    const index = Math.trunc(number);
    if (index < 0 || Number.isNaN(index)) throw run(`negative field index $${index}`);
    return index;
  };
  const fld = (number) => {
    if (number === 0) return rebuilt();
    const index = slotOf(number);
    if (index === 0) return rebuilt();
    if (pending) divide();
    return fields[index - 1] ?? '';
  };
  const setf = (number, value) => {
    const index = slotOf(number);
    const text = s(value);
    if (index === 0) {
      setRecord(text);
      return value;
    }
    if (pending) divide();
    while (fields.length < index - 1) fields.push('');
    fields[index - 1] = text;
    stale = true;
    return value;
  };

  const createReader = (text, name = '') => ({ text, at: 0, name });
  const nextOf = (reader) => {
    const separator = s(R.RS);
    const { text } = reader;
    if (separator === '') while (text[reader.at] === '\n') reader.at++;
    if (reader.at >= text.length) return null;
    const from = reader.at;
    let stop;
    let next;
    if (separator !== '' && size(separator) === 1) {
      stop = text.indexOf(separator, from);
      next = stop + separator.length;
    } else {
      const found = (separator === '' ? rx('\n\n+') : rx(separator)).exec(text, from);
      const useful = found && found.end > found.index ? found : null;
      stop = useful ? useful.index : -1;
      next = useful ? useful.end : 0;
    }
    if (stop === -1) {
      reader.at = text.length;
      R.RT = '';
      return separator === '' ? text.slice(from).replace(/\n$/, '') : text.slice(from);
    }
    reader.at = next;
    if (separator !== '\n') R.RT = text.slice(stop, next);
    else R.RT = separator;
    return text.slice(from, stop);
  };

  let stdinUsed = false;
  const standardInput = () => {
    if (stdinUsed) return '';
    stdinUsed = true;
    return decodeBytes(stdinBytes(ctx.stdin ?? ''));
  };
  const contentOf = async (name) => {
    if (name === '-' || name === '/dev/stdin') return { text: standardInput() };
    const { bytes, error } = await fileBytes(name, ctx);
    return error ? { error } : { text: decodeBytes(bytes) };
  };

  const store = async (file) => {
    if (file.stored && !file.parts.length) return;
    const bytes = encodeText(wholeText(file.parts.join('')));
    file.parts = [];
    if (file.stored || file.append) await ctx.fs.appendFile(file.path, bytes);
    else await ctx.fs.writeFile(file.path, bytes);
    file.stored = true;
  };
  const storeAll = async () => {
    for (const file of files.values()) await store(file);
  };
  const absorb = (ran) => {
    const text = ran.stdoutKind === 'bytes' ? decodeBytes(stdinBytes(ran.stdout)) : ran.stdout;
    return { text, errors: ran.stderr ?? '', status: ran.exitCode };
  };
  const shell = async (command, input) => {
    settle();
    await storeAll();
    return absorb(await ctx.exec(`sh -c '${command.replaceAll("'", "'\\''")}'`, { cwd: ctx.cwd, env: Object.fromEntries(ctx.env), stdin: input, stdinKind: 'bytes', signal: ctx.signal }));
  };
  const show = ({ text, errors }) => {
    if (text) {
      count(text.length);
      settled.push(text);
    }
    if (errors) complain(errors);
  };
  const finishPipe = async (command) => {
    const { parts } = pipes.get(command);
    pipes.delete(command);
    const early = waiting;
    waiting = [];
    const ran = await shell(command, Buffer.from(encodeText(wholeText(parts.join('')))).toString('latin1'));
    waiting = early;
    show(ran);
    return ran.status;
  };

  let queue = null;
  let current = null;
  let position = 1;
  let opened = false;
  let skipped = null;
  const finishEdit = async () => {
    if (!edited) return;
    const [path, parts] = [current.path, edited];
    edited = null;
    await ctx.fs.writeFile(path, encodeText(wholeText(parts.join(''))));
  };
  const openNext = async () => {
    while (position < Math.trunc(n(R.ARGC))) {
      const name = s(R.ARGV.get(String(position++)));
      if (name === '') continue;
      const [, key, value] = /^([A-Za-z_]\w*)=([^]*)$/.exec(name) ?? [];
      if (key) {
        R.bind(key, look(awkString(value)));
        continue;
      }
      opened = true;
      const { text, error } = await contentOf(name);
      if (error) throw fail(error === 'Is a directory' ? `read error (${error})` : `cannot open "${name}" (${error})`);
      R.FILENAME = name;
      R.FNR = 0;
      current = { ...createReader(text, name), path: pathOf(ctx, name) };
      if (inPlace) edited = [];
      await R.started?.();
      return true;
    }
    if (opened) return false;
    opened = true;
    current = createReader(standardInput());
    R.FILENAME = '';
    R.FNR = 0;
    await R.started?.();
    return true;
  };
  const advance = async () => {
    for (;;) {
      if (current) {
        const text = nextOf(current);
        if (text !== null) return text;
        await R.ended?.();
        await finishEdit();
        current = null;
      }
      if (!(await openNext())) return null;
    }
  };

  const replacementOf = (() => {
    let last = null;
    let parts = [];
    return (text) => {
      if (text === last) return parts;
      last = text;
      parts = [];
      let literal = '';
      for (let index = 0; index < text.length; index++) {
        if (text[index] === '\\' && (text[index + 1] === '&' || (text[index + 1] === '\\' && text[index + 2] === '&'))) literal += text[++index];
        else if (text[index] === '&') {
          parts.push(literal, null);
          literal = '';
        } else literal += text[index];
      }
      parts.push(literal);
      return parts;
    };
  })();
  const eachMatch = (pattern, text, change, every) => {
    const pieces = [];
    let from = 0;
    let search = 0;
    let made = 0;
    let after = -1;
    while (search <= text.length) {
      const found = pattern.exec(text, search);
      if (!found) break;
      const empty = found.end === found.index;
      if (empty && found.index === after) {
        search = found.index + 1;
        after = -1;
        continue;
      }
      made++;
      const swapped = change(found, made);
      if (swapped !== null) {
        pieces.push(text.slice(from, found.index), swapped);
        from = found.end;
        if (!every) break;
      }
      after = found.end;
      search = empty ? found.end + 1 : found.end;
    }
    pieces.push(text.slice(from));
    return { made, text: pieces.join('') };
  };

  let previousSeed = Date.now() % 1_000_000;
  let random = seeded(previousSeed);
  const fill = (map, parts) => {
    map.clear();
    parts.forEach((part, index) => map.set(String(index + 1), part === undefined ? '' : look(part)));
  };
  const orderOf = (name) => {
    const kinds = /^@(ind|val)_(num|str|type)_(asc|desc)$/.exec(name);
    if (!kinds) return null;
    const [, side, kind, way] = kinds;
    const compare = kind === 'num' ? (one, two) => n(one) - n(two) : kind === 'str' ? (one, two) => (s(one) < s(two) ? -1 : s(one) > s(two) ? 1 : 0) : cmp;
    const index = side === 'ind' ? 0 : 1;
    return (one, two) => (compare(one[index], two[index]) || (one[0] < two[0] ? -1 : 1)) * (way === 'asc' ? 1 : -1);
  };

  const R = {
    NR: 0, FNR: 0, FS: ' ', OFS: ' ', ORS: '\n', RS: '\n', RT: '', SUBSEP: '\x1c', CONVFMT: '%.6g', OFMT: '%.6g', FILENAME: undefined, RSTART: 0, RLENGTH: -1, ARGC: 0, IGNORECASE: 0, FPAT: undefined, FIELDWIDTHS: undefined,
    ARGV: new Map(), ENVIRON: new Map(), PROCINFO: new Map(), chosen: 'FS', result: '',
    NEXT: new AwkStop(0, 'next'),
    NEXTFILE: new AwkStop(0, 'nextfile'),
    n, s, p, t, k, at, put, look, cmp, size, rx, out, fld, setf,
    get NF() {
      return R.count();
    },
    count: () => {
      if (pending) divide();
      return fields.length;
    },
    resize: (value) => {
      const length = Math.trunc(n(value));
      if (length < 0) throw run('negative value assigned to NF');
      if (pending) divide();
      while (fields.length < length) fields.push('');
      fields.length = length;
      stale = true;
      return value;
    },
    assign: (name, value) => {
      R[name] = value;
      if (name === 'FS' || name === 'FPAT' || name === 'FIELDWIDTHS') R.chosen = name;
      return value;
    },
    bind: (name, value) => {
      if (name === 'NF') R.resize(value);
      else if (SPECIAL.has(name)) R.assign(name, value);
      else R.vars?.[name]?.(value);
    },
    sub3: (text, from, length) => {
      const start = rounded(from);
      const wide = ASTRAL.test(text);
      const all = wide ? Array.from(text) : text;
      const stop = length === undefined ? Infinity : start + rounded(length);
      if (Number.isNaN(start) || Number.isNaN(stop)) return '';
      const part = all.slice(Math.max(0, start - 1), Math.max(0, stop - 1));
      return wide ? part.join('') : part;
    },
    index: (text, part) => {
      const found = text.indexOf(part);
      return found < 1 ? found + 1 : size(text.slice(0, found)) + 1;
    },
    tolower: (text) => cased(text, 'toLowerCase'),
    toupper: (text) => cased(text, 'toUpperCase'),
    format: (format, args, name) => {
      try {
        return plainFormat(format, args);
      } catch (error) {
        if (!(error instanceof TooFew)) throw error;
        if (name === 'printf') out(error.partial);
        throw run(`not enough arguments passed to ${name}("${format}")`);
      }
    },
    split: (text, map, separator, seams) => {
      const how = separator === undefined ? s(R.FS) : separator;
      const made = splitText(text, typeof how === 'string' ? separatorOf(how) : how);
      fill(map, made.parts);
      if (seams) {
        const found = made.seams ?? (how === ' ' ? text.match(/[ \t\n]+/g)?.slice(/^[ \t\n]/.test(text) ? 1 : 0) ?? [] : made.parts.slice(1).map(() => how));
        fill(seams, found.slice(0, Math.max(0, made.parts.length - 1)));
      }
      return made.parts.length;
    },
    patsplit: (text, map, pattern, seams) => {
      const made = matchesOf(text, pattern ?? rx(s(R.FPAT ?? '[^ \t\n]+')));
      fill(map, made.parts);
      if (seams) fill(seams, made.seams.slice(1));
      return made.parts.length;
    },
    match: (text, pattern, map) => {
      const found = pattern.exec(text, 0);
      map?.clear();
      if (!found) {
        [R.RSTART, R.RLENGTH] = [0, -1];
        return 0;
      }
      R.RSTART = size(text.slice(0, found.index)) + 1;
      R.RLENGTH = size(found.groups[0]);
      if (map) {
        let search = found.index;
        for (let index = 0; index < found.groups.length; index++) {
          const part = found.groups[index];
          if (part === undefined) continue;
          const start = index === 0 ? found.index : text.indexOf(part, search);
          if (index) search = start;
          map.set(String(index), look(part));
          map.set(`${index}${s(R.SUBSEP)}start`, size(text.slice(0, start)) + 1);
          map.set(`${index}${s(R.SUBSEP)}length`, size(part));
        }
      }
      return R.RSTART;
    },
    replace: (pattern, replacement, text, every) => {
      const parts = replacementOf(replacement);
      const made = eachMatch(pattern, text, (found) => (parts.length === 1 ? parts[0] : parts.map((part) => part ?? found.groups[0]).join('')), every);
      R.result = made.text;
      return made.made;
    },
    gensub: (pattern, replacement, how, text) => {
      const every = /^[gG]/.test(s(how));
      const wanted = Math.max(1, Math.trunc(n(how)));
      return eachMatch(pattern, text, (found, number) => (every || number === wanted ? replacement.replace(/\\([0-9&\\])|&/g, (whole, char) => (char === undefined ? found.groups[0] : /\d/.test(char) ? found.groups[Number(char)] ?? '' : char)) : null), every).text;
    },
    keys: (map) => {
      const order = R.PROCINFO.size ? orderOf(s(R.PROCINFO.get('sorted_in'))) : null;
      return order ? [...map].sort(order).map(([key]) => key) : [...map.keys()];
    },
    sorted: (from, to, how, byKey) => {
      const items = [...from].sort(orderOf(how) ?? (byKey ? orderOf('@ind_str_asc') : (one, two) => {
        const texts = (typeof one[1] === 'string') - (typeof two[1] === 'string');
        return texts || cmp(one[1], two[1]);
      }));
      const target = to ?? from;
      target.clear();
      items.forEach(([key, value], index) => target.set(String(index + 1), byKey ? key : value));
      return items.length;
    },
    kind: (value) => (value === undefined ? 'untyped' : typeof value === 'number' ? 'number' : typeof value === 'string' ? 'string' : 'strnum'),
    strtonum: (text) => (/^\s*0x[0-9a-f]+/i.test(text) ? Number.parseInt(text, 16) : /^\s*0[0-7]+(?![\d.])/.test(text) ? Number.parseInt(text, 8) : n(text)),
    bits: (name, values) => {
      const whole = values.map((value) => BigInt.asUintN(64, BigInt(Math.trunc(Number.isFinite(value) ? value : 0))));
      const act = { and: (one, two) => one & two, or: (one, two) => one | two, xor: (one, two) => one ^ two, lshift: (one, two) => one << two, rshift: (one, two) => one >> two };
      return Number(name === 'compl' ? BigInt.asUintN(53, ~whole[0]) : BigInt.asUintN(64, whole.reduce(act[name])));
    },
    rand: () => random(),
    srand: (value) => {
      const before = previousSeed;
      previousSeed = value === undefined ? Math.trunc(Date.now() / 1000) : n(value);
      random = seeded(previousSeed);
      return before;
    },
    systime: () => Math.trunc(Date.now() / 1000),
    strftime: async (format = DATE_FORMAT, stamp = Math.trunc(Date.now() / 1000), utc = false) => {
      const ran = await runDate([...(utc ? ['-u'] : []), '-d', `@${Math.trunc(stamp)}`, `+${format}`], Object.fromEntries(ctx.env));
      return ran.stdout.replace(/\n$/, '');
    },
    mktime: async (text) => {
      const parts = text.trim().split(/\s+/).map(Number);
      if (parts.length < 6 || parts.some(Number.isNaN)) return -1;
      const moment = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], parts[3], parts[4], parts[5]));
      if (Number.isNaN(moment.getTime())) return -1;
      const ran = await runDate(['-d', moment.toISOString().slice(0, 19).replace('T', ' '), '+%s'], Object.fromEntries(ctx.env));
      return ran.exitCode ? -1 : Number(ran.stdout);
    },
    rest: async () => {
      await new Promise((resolve) => setTimeout(resolve));
      if (ctx.signal?.aborted) throw new AwkStop(130);
    },
    exit: (status) => {
      if (status !== undefined) R.status = Math.trunc(status) & 0xff;
      return new AwkStop(R.status, 'exit');
    },
    status: 0,
    send: (mode, name, text) => {
      if (mode === '|') {
        if (!pipes.has(name)) {
          settle();
          pipes.set(name, { parts: [] });
        }
        count(text.length);
        pipes.get(name).parts.push(text);
        return;
      }
      const stream = Object.hasOwn(STREAMS, name) ? STREAMS[name] : null;
      if (stream === 'none') return;
      if (stream) {
        (stream === 'out' ? out : complain)(text);
        return;
      }
      if (!files.has(name)) {
        const path = pathOf(ctx, name);
        const folder = infoOf(posix.dirname(path));
        const reason = name === '' || !folder ? 'No such file or directory' : infoOf(path)?.isDirectory() ? 'Is a directory' : folder.isDirectory() ? null : 'Not a directory';
        if (reason) throw fail(`cannot open "${name}" for output (${reason})`);
        files.set(name, { path, append: mode === '>>', stored: false, parts: [] });
      }
      count(text.length);
      files.get(name).parts.push(text);
    },
    readMain: async (kept) => {
      const text = await advance();
      if (text === null) return 0;
      R.NR = n(R.NR) + 1;
      R.FNR = n(R.FNR) + 1;
      if (kept) R.result = text;
      else setRecord(text);
      return 1;
    },
    nextRecord: async () => {
      const text = current ? nextOf(current) ?? (await advance()) : await advance();
      if (text === null) return false;
      R.NR = n(R.NR) + 1;
      R.FNR = n(R.FNR) + 1;
      setRecord(text);
      return true;
    },
    skipFile: () => {
      if (current) current.at = current.text.length;
    },
    readFile: async (name, kept) => {
      if (!readers.has(name)) {
        if (files.has(name)) await store(files.get(name));
        const { text, error } = await contentOf(name);
        if (error) return -1;
        readers.set(name, createReader(text));
      }
      return R.readFrom(readers.get(name), kept);
    },
    readCommand: async (command, kept) => {
      const name = `|${command}`;
      if (!readers.has(name)) {
        const ran = await shell(command, '');
        if (ran.errors) complain(ran.errors);
        readers.set(name, { ...createReader(ran.text), status: ran.status });
      }
      const got = R.readFrom(readers.get(name), kept);
      if (got) R.NR = n(R.NR) + 1;
      return got;
    },
    readFrom: (reader, kept) => {
      const text = nextOf(reader);
      if (text === null) return 0;
      if (kept) R.result = text;
      else setRecord(text);
      return 1;
    },
    system: async (command) => {
      const ran = await shell(command, stdinUsed ? '' : ctx.stdin ?? '');
      show(ran);
      return ran.status;
    },
    close: async (name) => {
      if (pipes.has(name)) return finishPipe(name);
      if (files.has(name)) {
        await store(files.get(name));
        files.delete(name);
        return 0;
      }
      for (const key of [name, `|${name}`]) {
        if (!readers.has(key)) continue;
        const { status = 0 } = readers.get(key);
        readers.delete(key);
        return status;
      }
      return -1;
    },
    fflush: async () => {
      settle();
      await storeAll();
      return 0;
    },
    finish: async () => {
      await finishEdit();
      await storeAll();
      for (const command of [...pipes.keys()]) await finishPipe(command);
      settle();
    },
    complain,
    takeInput: () => {
      stdinUsed = true;
    },
    results: () => ({ stdout: settled.join(''), stderr, stdinUsed }),
  };
  return R;
};
