import { asStdin, fileBytes, stdinBytes, textBytes } from './shell-bytes.js';
import { gnuQuote, quotef } from './shell-errors.js';
import { MERGED_VARIABLE } from './shell-order.js';
import { failed, parseOptions } from './shell-options.js';

const ORDERS = 'bdfghiMnRrV';
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const UNITS = 'KMGTPEZYRQ';
const SPEC = {
  short: 'bcCdfghik:mMno:rRsS:t:T:uVz',
  long: { 'ignore-leading-blanks': 'b', 'dictionary-order': 'd', 'ignore-case': 'f', 'general-numeric-sort': 'g', 'human-numeric-sort': 'h', 'ignore-nonprinting': 'i', 'month-sort': 'M', 'numeric-sort': 'n', 'random-sort': 'R', reverse: 'r', 'version-sort': 'V', sort: 'sort:', key: 'k:', merge: 'm', output: 'o:', stable: 's', 'buffer-size': 'S:', 'field-separator': 't:', 'temporary-directory': 'T:', unique: 'u', 'zero-terminated': 'z', check: 'check::', debug: 'debug', parallel: 'parallel:', 'random-source': 'random-source:', 'batch-size': 'batch-size:', 'compress-program': 'compress-program:', 'files0-from': 'files0-from:' },
  status: 2,
};
const WORDS = { 'general-numeric': 'g', 'human-numeric': 'h', month: 'M', numeric: 'n', random: 'R', version: 'V' };

const blank = (char) => char === ' ' || char === '\t' || char === '\n';
const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const decimal = (text) => {
  const [, minus, whole = '', part = ''] = /^[ \t\n]*(-?)(\d*)(?:\.(\d*))?/.exec(text);
  const digits = whole.replace(/^0+/, '');
  const rest = part.replace(/0+$/, '');
  return { sign: digits || rest ? (minus ? -1 : 1) : 0, digits, rest };
};

const compareDecimals = (a, b) => {
  if (a.sign !== b.sign) return order(a.sign, b.sign);
  return a.sign * (order(a.digits.length, b.digits.length) || order(a.digits, b.digits) || order(a.rest, b.rest));
};

const unitOf = (text) => {
  const [whole, minus] = /^[ \t\n]*(-?)\d*(?:\.\d*)?/.exec(text);
  if (!/[1-9]/.test(whole)) return 0;
  const power = UNITS.indexOf(text[whole.length] === 'k' ? 'K' : text[whole.length] ?? '-') + 1;
  return minus ? -power : power;
};

const general = (text) => {
  const match = /^[ \t\n]*([+-]?(?:0[xX][0-9a-fA-F]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|inf(?:inity)?|nan))/i.exec(text);
  if (!match) return { rank: 0, value: 0 };
  const word = match[1].toLowerCase();
  if (word.includes('nan')) return { rank: 1, value: 0 };
  const value = word.includes('inf') ? (word.startsWith('-') ? -Infinity : Infinity) : /^[+-]/.test(word) ? (word[0] === '-' ? -1 : 1) * Number(word.slice(1)) : Number(word);
  return { rank: 2, value };
};

const charRank = (char) => {
  if (char === undefined || /\d/.test(char)) return 0;
  if (char === '~') return -1;
  return /[A-Za-z]/.test(char) ? char.charCodeAt(0) : char.charCodeAt(0) + 256;
};

const versionParts = (a, b) => {
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    while ((i < a.length && !/\d/.test(a[i])) || (j < b.length && !/\d/.test(b[j]))) {
      const difference = charRank(a[i]) - charRank(b[j]);
      if (difference) return Math.sign(difference);
      i++;
      j++;
    }
    const x = /^\d*/.exec(a.slice(i))[0];
    const y = /^\d*/.exec(b.slice(j))[0];
    const [p, q] = [x.replace(/^0+/, ''), y.replace(/^0+/, '')];
    const found = order(p.length, q.length) || order(p, q);
    if (found) return found;
    i += x.length;
    j += y.length;
  }
  return 0;
};

const bareVersion = (text) => text.replace(/(?:\.[A-Za-z~][A-Za-z0-9~]*)*$/, '');

export const compareVersions = (a, b) => {
  if (a === b) return 0;
  for (const special of ['', '.', '..']) {
    if (a === special) return -1;
    if (b === special) return 1;
  }
  if (a[0] === '.' && b[0] !== '.') return -1;
  if (a[0] !== '.' && b[0] === '.') return 1;
  const [p, q] = [bareVersion(a), bareVersion(b)];
  return p === q ? versionParts(a, b) : versionParts(p, q) || versionParts(a, b);
};

const randomRank = () => {
  const salt = crypto.getRandomValues(new Uint32Array(1))[0];
  const kept = new Map();
  return (text) => {
    if (!kept.has(text)) {
      let hash = salt;
      for (let at = 0; at < text.length; at++) hash = Math.imul(hash ^ text.charCodeAt(at), 0x01000193) ^ (hash >>> 13);
      kept.set(text, hash >>> 0);
    }
    return kept.get(text);
  };
};

const comparerOf = (flags, rank) => {
  const shape = (text) => {
    let kept = text;
    if (flags.has('d')) kept = kept.replace(/[^A-Za-z0-9 \t]/g, '');
    else if (flags.has('i')) kept = kept.replace(/[^\x20-\x7e]/g, '');
    return flags.has('f') ? kept.replace(/[a-z]+/g, (letters) => letters.toUpperCase()) : kept;
  };
  if (flags.has('n')) return { read: decimal, compare: compareDecimals };
  if (flags.has('h')) return { read: (text) => ({ unit: unitOf(text), number: decimal(text) }), compare: (a, b) => order(a.unit, b.unit) || compareDecimals(a.number, b.number) };
  if (flags.has('g')) return { read: general, compare: (a, b) => order(a.rank, b.rank) || order(a.value, b.value) };
  if (flags.has('M')) return { read: (text) => MONTHS.indexOf(text.replace(/^[ \t]+/, '').slice(0, 3).toUpperCase()), compare: order };
  if (flags.has('R')) return { read: (text) => ({ text: shape(text), rank: rank(shape(text)) }), compare: (a, b) => order(a.rank, b.rank) || order(a.text, b.text) };
  if (flags.has('V')) return { read: shape, compare: compareVersions };
  return { read: shape, compare: order };
};

const clash = (flags) => {
  const kinds = ['n', 'g', 'h', 'M', 'R', 'V'].filter((one) => flags.has(one));
  const text = flags.has('d') || flags.has('i');
  if (kinds.length > 1 && !(kinds.length === 2 && kinds.includes('R') && kinds.includes('V'))) return [...ORDERS].filter((one) => flags.has(one) && !'bfr'.includes(one)).join('');
  if (text && kinds.some((one) => 'nghM'.includes(one))) return [...ORDERS].filter((one) => flags.has(one) && !'bfr'.includes(one)).join('');
  return null;
};

const parseKey = (text) => {
  const bad = (message) => ({ error: `sort: ${message}: invalid field specification ${gnuQuote(text)}\n` });
  const count = (at, where) => {
    const digits = /^\d+/.exec(text.slice(at))?.[0];
    return digits ? { value: Number(digits), next: at + digits.length } : { error: `sort: invalid number ${where}: invalid count at start of ${gnuQuote(text.slice(at))}\n` };
  };
  const flags = new Set();
  const key = { word: 0, char: 0, endWord: Infinity, endChar: 0, skipStart: false, skipEnd: false };
  const letters = (from, end) => {
    let at = from;
    for (; at < text.length && ORDERS.includes(text[at]); at++) {
      if (text[at] === 'b') key[end ? 'skipEnd' : 'skipStart'] = true;
      else flags.add(text[at]);
    }
    return at;
  };
  const start = count(0, 'at field start');
  if (start.error) return start;
  if (start.value === 0) return bad('field number is zero');
  key.word = start.value - 1;
  let at = start.next;
  if (text[at] === '.') {
    const found = count(at + 1, "after '.'");
    if (found.error) return found;
    if (found.value === 0) return bad('character offset is zero');
    key.char = found.value - 1;
    at = found.next;
  }
  at = letters(at, false);
  if (text[at] === ',') {
    const end = count(at + 1, "after ','");
    if (end.error) return end;
    if (end.value === 0) return bad('field number is zero');
    key.endWord = end.value - 1;
    at = end.next;
    if (text[at] === '.') {
      const found = count(at + 1, "after '.'");
      if (found.error) return found;
      key.endChar = found.value;
      at = found.next;
    }
    at = letters(at, true);
  }
  if (at < text.length) return bad('stray character in field spec');
  return { ...key, flags };
};

const sliceOf = (key, separator) => (line) => {
  const size = line.length;
  const skip = (from) => {
    let at = from;
    while (at < size && blank(line[at])) at++;
    return at;
  };
  const past = (from) => {
    let at = skip(from);
    while (at < size && !blank(line[at])) at++;
    return at;
  };
  let start = 0;
  for (let left = key.word; left > 0 && start < size; left--) {
    if (separator === null) start = past(start);
    else {
      const found = line.indexOf(separator, start);
      start = found === -1 ? size : found + 1;
    }
  }
  if (key.skipStart) start = skip(start);
  start = Math.min(size, start + key.char);
  if (key.endWord === Infinity) return line.slice(start);
  let end = 0;
  for (let left = key.endWord + (key.endChar === 0 ? 1 : 0); left > 0 && end < size; left--) {
    if (separator === null) end = past(end);
    else {
      const found = line.indexOf(separator, end);
      end = found === -1 ? size : found + (left > 1 || key.endChar ? 1 : 0);
    }
  }
  if (key.endChar) {
    if (key.skipEnd) end = skip(end);
    end = Math.min(size, end + key.endChar);
  }
  return line.slice(start, Math.max(start, end));
};

const separatorOf = (text) => {
  if (text === '') return { error: 'sort: empty tab\n' };
  if (text === '\\0') return { value: '\0' };
  const bytes = textBytes(text);
  return bytes.length > 1 ? { error: `sort: multi-character tab ${gnuQuote(text)}\n` } : { value: bytes };
};

const linesOf = (bytes, ending) => {
  const text = asStdin(bytes);
  const lines = text.split(ending);
  if (lines.at(-1) === '') lines.pop();
  return lines;
};

export const bytesResult = (text, rest = {}) => ({ stdout: text, stderr: '', exitCode: 0, ...(/[^\x00-\x7f]/.test(text) ? { stdoutKind: 'bytes' } : {}), ...rest });

export const sortCommand = async (args, ctx) => {
  const parsed = parseOptions('sort', args, SPEC);
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const shared = new Set();
  const keys = [];
  let separator = null;
  let check = parsed.has('C') ? 'quiet' : parsed.has('c') ? 'loud' : null;
  for (const [flag, value] of parsed.flags) {
    if (ORDERS.includes(flag)) shared.add(flag);
    else if (flag === 'sort') {
      const word = Object.keys(WORDS).find((one) => one.startsWith(value));
      if (!word) return failed(`sort: invalid argument ${gnuQuote(value)} for '--sort'\nValid arguments are:\n${Object.keys(WORDS).map((one) => `  - '${one}'\n`).join('')}Try 'sort --help' for more information.\n`);
      shared.add(WORDS[word]);
    } else if (flag === 'check') check = value === 'quiet' || value === 'silent' ? 'quiet' : 'loud';
    else if (flag === 't') {
      const found = separatorOf(value);
      if (found.error) return failed(found.error, 2);
      if (separator !== null && separator !== found.value) return failed('sort: incompatible tabs\n', 2);
      separator = found.value;
    } else if (flag === 'k') {
      const key = parseKey(value);
      if (key.error) return failed(key.error, 2);
      keys.push(key);
    }
  }
  for (const flags of [shared, ...keys.map((key) => key.flags)]) {
    const wrong = clash(flags);
    if (wrong) return failed(`sort: options '-${wrong}' are incompatible\n`, 2);
  }
  const ending = parsed.has('z') ? '\0' : '\n';
  let files = parsed.operands;
  if (parsed.has('files0-from')) {
    if (files.length) return failed(`sort: extra operand ${gnuQuote(files[0])}\nfile operands cannot be combined with --files0-from\nTry 'sort --help' for more information.\n`, 2);
    const from = parsed.get('files0-from');
    const list = from === '-' ? { bytes: stdinBytes(ctx.stdin) } : await fileBytes(from, ctx);
    if (list.error) return failed(`sort: open failed: ${quotef(from)}: ${list.error}\n`, 2);
    files = new TextDecoder().decode(list.bytes).split('\0').filter(Boolean);
    if (!files.length) return failed(`sort: no input from ${gnuQuote(from)}\n`, 2);
  }
  if (check && files.length > 1) return failed(`sort: extra operand ${gnuQuote(files[1])} not allowed with -${check === 'quiet' ? 'C' : 'c'}\n`, 2);
  if (!files.length) files = ['-'];
  const rank = randomRank();
  const passes = (keys.length ? keys : shared.size && [...shared].some((one) => one !== 'r') ? [{ word: 0, char: 0, endWord: Infinity, endChar: 0, skipStart: shared.has('b'), skipEnd: false, flags: new Set() }] : []).map((key) => {
    const own = key.flags.size || key.skipStart || key.skipEnd;
    const flags = own ? key.flags : shared;
    const slice = sliceOf(own ? key : { ...key, skipStart: shared.has('b'), skipEnd: shared.has('b') }, separator);
    const { read, compare } = comparerOf(flags, rank);
    return { read: (line) => read(slice(line)), compare, sign: flags.has('r') ? -1 : 1 };
  });
  const whole = keys.length === 0 && passes.length === 0;
  const lastSign = shared.has('r') ? -1 : 1;
  const unique = parsed.has('u');
  const lastResort = whole || !(parsed.has('s') || unique);
  const compare = (a, b) => {
    for (let at = 0; at < passes.length; at++) {
      const found = passes[at].compare(a.keys[at], b.keys[at]) * passes[at].sign;
      if (found) return found;
    }
    return lastResort ? order(a.line, b.line) * lastSign : 0;
  };
  const inputs = [];
  for (const file of files) {
    const read = file === '-' ? { bytes: stdinBytes(ctx.stdin) } : await fileBytes(file, ctx);
    if (read.error) return failed(`sort: ${read.error === 'Is a directory' ? 'read failed' : 'cannot read'}: ${quotef(file)}: ${read.error}\n`, 2);
    inputs.push(linesOf(read.bytes, ending));
  }
  const rows = inputs.flat().map((line) => ({ line, keys: passes.map((pass) => pass.read(line)) }));
  if (check) {
    for (let at = 1; at < rows.length; at++) {
      const found = compare(rows[at - 1], rows[at]);
      if (found < 0 || (found === 0 && !unique)) continue;
      const shown = `sort: ${quotef(files[0])}:${at + 1}: disorder: `;
      const message = check === 'quiet' ? '' : `${shown}${new TextDecoder().decode(stdinBytes(rows[at].line))}\n`;
      const merged = ctx.env.get(MERGED_VARIABLE) === '1';
      return merged ? { stdout: message, stderr: '', exitCode: 1 } : failed(message, 1);
    }
    return { stdout: '', stderr: '', exitCode: 0 };
  }
  rows.sort(compare);
  const kept = unique ? rows.filter((row, at) => at === 0 || compare(rows[at - 1], row) !== 0) : rows;
  const text = kept.map((row) => `${row.line}${ending}`).join('');
  if (!parsed.has('o')) return bytesResult(text);
  const target = parsed.get('o');
  try {
    await ctx.fs.writeFile(ctx.fs.resolvePath(ctx.cwd, target), stdinBytes(text));
  } catch (error) {
    const directory = await ctx.fs.stat(ctx.fs.resolvePath(ctx.cwd, target)).then((info) => info.isDirectory, () => false);
    return failed(`sort: open failed: ${quotef(target)}: ${directory ? 'Is a directory' : /EACCES/.test(error?.message ?? '') ? 'Permission denied' : 'No such file or directory'}\n`, 2);
  }
  return { stdout: '', stderr: '', exitCode: 0 };
};
