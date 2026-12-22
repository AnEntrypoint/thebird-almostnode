import { asStdin, fileBytes, stdinBytes, textBytes } from './shell-bytes.js';
import { gnuQuote, quotef } from './shell-errors.js';
import { failed, parseOptions } from './shell-options.js';
import { MERGED_VARIABLE } from './shell-order.js';
import { bytesResult } from './shell-sort.js';
import { regexSource } from './tar-names.js';
import { reasonOf } from './shell-paths.js';

export const readText = async (file, ctx) => {
  const read = file === '-' ? { bytes: stdinBytes(ctx.stdin) } : await fileBytes(file, ctx);
  return read.error ? read : { text: asStdin(read.bytes) };
};

const write = async (ctx, name, text) => ctx.fs.writeFile(ctx.fs.resolvePath(ctx.cwd, name), stdinBytes(text));

const randomBelow = (limit) => Math.floor((crypto.getRandomValues(new Uint32Array(2)).reduce((sum, word, at) => sum + (at ? (word >>> 11) * 2 ** 32 : word), 0) / 2 ** 53) * limit);

export const shufCommand = async (args, ctx) => {
  const parsed = parseOptions('shuf', args, { short: 'ei:n:o:rz', long: { echo: 'e', 'input-range': 'i:', 'head-count': 'n:', output: 'o:', repeat: 'r', 'zero-terminated': 'z', 'random-source': 'random-source:' }, usage: 'shuf [OPTION]... [FILE]' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const hint = "Try 'shuf --help' for more information.\n";
  const ending = parsed.has('z') ? '\0' : '\n';
  const counts = parsed.flags.filter(([flag]) => flag === 'n').map(([, value]) => value);
  const badCount = counts.find((value) => !/^\d+$/.test(value));
  if (badCount !== undefined) return failed(`shuf: invalid line count: ${gnuQuote(badCount)}\n`);
  if (parsed.has('e') && parsed.has('i')) return failed(`shuf: cannot combine -e and -i options\n${hint}`);
  let lines;
  if (parsed.has('i')) {
    const range = /^(\d+)-(\d+)$/.exec(parsed.get('i'));
    if (!range || Number(range[1]) > Number(range[2]) + 1) return failed(`shuf: invalid input range: ${gnuQuote(parsed.get('i'))}\n`);
    if (parsed.operands.length) return failed(`shuf: extra operand ${gnuQuote(parsed.operands[0])}\n${hint}`);
    lines = Array.from({ length: Number(range[2]) - Number(range[1]) + 1 }, (_, at) => String(Number(range[1]) + at));
  } else if (parsed.has('e')) lines = parsed.operands.map((word) => textBytes(word));
  else {
    if (parsed.operands.length > 1) return failed(`shuf: extra operand ${gnuQuote(parsed.operands[1])}\n${hint}`);
    const read = await readText(parsed.operands[0] ?? '-', ctx);
    if (read.error) return failed(`shuf: ${quotef(parsed.operands[0])}: ${read.error}\n`);
    lines = read.text.split(ending);
    if (lines.at(-1) === '') lines.pop();
  }
  const count = Math.min(...counts.map(Number), Infinity);
  const picked = [];
  if (parsed.has('r')) {
    if (!lines.length && count > 0) return failed('shuf: no lines to repeat\n');
    if (count === Infinity) return failed('shuf: -r without -n COUNT never ends, and the in-page shell collects the output first\n');
    while (picked.length < count) picked.push(lines[randomBelow(lines.length)]);
  } else {
    for (let at = 0; at < Math.min(count, lines.length); at++) {
      const other = at + randomBelow(lines.length - at);
      [lines[at], lines[other]] = [lines[other], lines[at]];
      picked.push(lines[at]);
    }
  }
  const text = picked.map((line) => `${line}${ending}`).join('');
  if (!parsed.has('o')) return bytesResult(text);
  await write(ctx, parsed.get('o'), text);
  return bytesResult('');
};

const repeated = { none: 'none', prepend: 'prepend', separate: 'separate' };
const grouped = { prepend: 'prepend', append: 'append', separate: 'separate', both: 'both' };

export const uniqCommand = async (args, ctx) => {
  const given = args.map((arg) => arg.replace(/^-(\d+)$/, '-f$1'));
  const parsed = parseOptions('uniq', given, { short: 'cdDf:is:uw:z', long: { count: 'c', repeated: 'd', 'all-repeated': 'D::', 'skip-fields': 'f:', group: 'group::', 'ignore-case': 'i', 'skip-chars': 's:', unique: 'u', 'check-chars': 'w:', 'zero-terminated': 'z' }, usage: 'uniq [OPTION]... [INPUT [OUTPUT]]' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const hint = "Try 'uniq --help' for more information.\n";
  if (parsed.operands.length > 2) return failed(`uniq: extra operand ${gnuQuote(parsed.operands[2])}\n${hint}`);
  for (const [flag, what] of [['f', 'fields to skip'], ['s', 'bytes to skip'], ['w', 'bytes to compare']]) if (parsed.has(flag) && !/^\d+$/.test(parsed.get(flag))) return failed(`uniq: ${parsed.get(flag)}: invalid number of ${what}\n`);
  const every = parsed.has('D') ? repeated[parsed.get('D') ?? 'none'] : null;
  const group = parsed.has('group') ? grouped[parsed.get('group') ?? 'separate'] : null;
  if (every === undefined || group === undefined) return failed(`uniq: invalid argument ${gnuQuote(parsed.get(every === undefined ? 'D' : 'group'))} for ${gnuQuote(every === undefined ? '--all-repeated' : '--group')}\nValid arguments are:\n${Object.keys(every === undefined ? repeated : grouped).map((one) => `  - ${gnuQuote(one)}\n`).join('')}${hint}`);
  if (group && ['c', 'd', 'D', 'u'].some((flag) => parsed.has(flag))) return failed(`uniq: --group is mutually exclusive with -c/-d/-D/-u\n${hint}`);
  if (parsed.has('c') && every) return failed(`uniq: printing all duplicated lines and repeat counts is meaningless\n${hint}`);
  const file = parsed.operands[0] ?? '-';
  const read = await readText(file, ctx);
  if (read.error) return failed(`uniq: ${read.error === 'Is a directory' ? `error reading ${gnuQuote(file)}` : quotef(file)}: ${read.error}\n`);
  const ending = parsed.has('z') ? '\0' : '\n';
  const lines = read.text.split(ending);
  if (lines.at(-1) === '') lines.pop();
  const [fields, chars, width] = [Number(parsed.get('f') ?? 0), Number(parsed.get('s') ?? 0), parsed.has('w') ? Number(parsed.get('w')) : undefined];
  const keyOf = (line) => {
    const rest = line.replace(new RegExp(`^(?:[ \\t]*[^ \\t]*){0,${fields}}`), '').slice(chars).slice(0, width);
    return parsed.has('i') ? rest.toLowerCase() : rest;
  };
  const runs = [];
  for (const line of lines) {
    const key = keyOf(line);
    if (runs.length && runs.at(-1).key === key) runs.at(-1).lines.push(line);
    else runs.push({ key, lines: [line] });
  }
  let text = '';
  if (group) {
    text = runs.map((run) => run.lines.map((line) => line + ending).join('')).join(ending);
    if (runs.length && (group === 'prepend' || group === 'both')) text = ending + text;
    if (runs.length && (group === 'append' || group === 'both')) text += ending;
  } else {
    const kept = runs.filter((run) => (run.lines.length > 1 ? !parsed.has('u') : !parsed.has('d') && !every));
    text = kept.map((run, at) => (every ? `${every === 'prepend' || (every === 'separate' && at) ? ending : ''}${run.lines.map((line) => line + ending).join('')}` : `${parsed.has('c') ? `${String(run.lines.length).padStart(7)} ` : ''}${run.lines[0]}${ending}`)).join('');
  }
  if (parsed.operands[1] === undefined || parsed.operands[1] === '-') return bytesResult(text);
  try {
    await write(ctx, parsed.operands[1], text);
  } catch (error) {
    return failed(`uniq: ${quotef(parsed.operands[1])}: ${reasonOf(error)}\n`);
  }
  return bytesResult('');
};

export const tacCommand = async (args, ctx) => {
  const parsed = parseOptions('tac', args, { short: 'brs:', long: { before: 'b', regex: 'r', separator: 's:' }, usage: 'tac [OPTION]... [FILE]...' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const separator = parsed.has('s') ? textBytes(parsed.get('s') || '\0') : '\n';
  const splitter = parsed.has('r') ? new RegExp(regexSource(separator, false), 'g') : null;
  let stdout = '';
  let stderr = '';
  for (const file of parsed.operands.length ? parsed.operands : ['-']) {
    const read = await readText(file, ctx);
    if (read.error) {
      stderr += read.error === 'Is a directory' ? `tac: ${quotef(file)}: read error: Invalid argument\n` : `tac: failed to open ${gnuQuote(file)} for reading: ${read.error}\n`;
      continue;
    }
    const marks = splitter ? [...read.text.matchAll(splitter)].filter((found) => found[0]).map((found) => [found.index, found.index + found[0].length]) : [];
    if (!splitter) for (let at = read.text.indexOf(separator); at !== -1; at = read.text.indexOf(separator, at + separator.length)) marks.push([at, at + separator.length]);
    const cuts = marks.map(([start, end]) => (parsed.has('b') ? start : end));
    const pieces = [0, ...cuts].map((start, at) => read.text.slice(start, cuts[at] ?? undefined));
    stdout += pieces.reverse().join('');
  }
  return bytesResult(stdout, { stderr, exitCode: stderr ? 1 : 0 });
};

const square = (value) => value * value;
const COST = { line: square(70), widow: (size) => square(200) / (size + 2), orphan: (size) => square(150) / (size + 2), sentence: square(50), nobreak: square(600), paren: square(40), punctuation: square(40), credit: square(3) };

const fmtWords = (lines, options) => {
  const words = [];
  for (const line of lines) {
    const found = [...line.matchAll(/(\S+)(\s*)/g)];
    for (const [at, [, text, gap]] of found.entries()) {
      const last = at === found.length - 1;
      const stop = /[.?!]["')\]]*$/.test(text);
      const final = stop && (last || gap.length > 1);
      const column = [...gap].length;
      words.push({ text, paren: '([`\'"'.includes(text[0]), period: stop, punctuation: /[^\w\s]$/.test(text), final, space: options.uniform ? (final ? 2 : 1) : last ? (final ? 2 : 1) : column });
    }
  }
  if (words.length) Object.assign(words.at(-1), { period: true, final: true });
  return words;
};

const baseCost = (words, at) => {
  let cost = COST.line;
  if (at > 0) {
    const before = words[at - 1];
    if (before.period) cost += before.final ? -COST.sentence : COST.nobreak;
    else if (before.punctuation) cost -= COST.punctuation;
    else if (at > 1 && words[at - 2].final) cost += COST.widow(before.text.length);
  }
  if (words[at].paren) cost -= COST.paren;
  else if (words[at].final) cost += COST.orphan(words[at].text.length);
  return cost;
};

const fmtBreaks = (words, { first, other, width, goal }) => {
  const count = words.length;
  const best = Array.from({ length: count + 1 }, () => ({ cost: Infinity, next: count, size: 0 }));
  best[count] = { cost: 0, next: count, size: width };
  for (let start = count - 1; start >= 0; start--) {
    let size = (start === 0 ? first : other) + words[start].text.length;
    let end = start + 1;
    do {
      let cost = 0;
      if (end !== count) {
        cost += square((goal - size) * 10);
        if (best[end].next !== count) cost += square((size - best[end].size) * 10) / 2;
      }
      cost += best[end].cost;
      if (cost < best[start].cost) best[start] = { cost, next: end, size };
      if (end === count) break;
      size += words[end - 1].space + words[end].text.length;
      end++;
    } while (size < width);
    best[start].cost += baseCost(words, start);
  }
  return best;
};

export const fmtCommand = async (given, ctx) => {
  const args = given.map((arg, at) => (at === 0 && /^-\d+$/.test(arg) ? `-w${arg.slice(1)}` : arg));
  const parsed = parseOptions('fmt', args, { short: 'csutp:w:g:', long: { 'crown-margin': 'c', 'split-only': 's', 'tagged-paragraph': 't', 'uniform-spacing': 'u', prefix: 'p:', width: 'w:', goal: 'g:' }, usage: 'fmt [-WIDTH] [OPTION]... [FILE]...' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  for (const key of ['w', 'g']) if (parsed.has(key) && (!/^\d+$/.test(parsed.get(key)) || Number(parsed.get(key)) > 2500)) return failed(`fmt: invalid width: ${gnuQuote(parsed.get(key))}\n`);
  const goalGiven = parsed.has('g') ? Number(parsed.get('g')) : null;
  const width = parsed.has('w') ? Number(parsed.get('w')) : goalGiven === null ? 75 : goalGiven + 10;
  const goal = goalGiven ?? Math.floor((width * 187) / 200);
  const prefix = parsed.get('p') ?? '';
  let stdout = '';
  let stderr = '';
  for (const file of parsed.operands.length ? parsed.operands : ['-']) {
    const read = await readText(file, ctx);
    if (read.error) {
      stderr += `fmt: cannot open ${gnuQuote(file)} for reading: ${read.error}\n`;
      continue;
    }
    const lines = read.text.split('\n');
    if (lines.at(-1) === '') lines.pop();
    const shaped = lines.map((line) => {
      const text = line.replace(/\t/g, (_, at) => ' '.repeat(8 - (at % 8)));
      if (!text.trimStart().startsWith(prefix.trimStart()) || !text.trim()) return { raw: line };
      const lead = /^ */.exec(text)[0].length;
      const body = text.slice(lead + prefix.trim().length);
      const inner = /^ */.exec(body)[0].length;
      return body.trim() ? { raw: line, lead, margin: lead + prefix.trim().length + inner, body: body.trimStart() } : { raw: line };
    });
    for (let at = 0; at < shaped.length;) {
      if (shaped[at].body === undefined) {
        stdout += `${shaped[at++].raw.trim() ? shaped[at - 1].raw : ''}\n`;
        continue;
      }
      const start = at++;
      const second = shaped[at]?.body === undefined ? null : shaped[at].margin;
      const same = (one, margin) => one?.body !== undefined && one.margin === margin;
      if (!parsed.has('s')) {
        if (parsed.has('c') && second !== null) while (same(shaped[at], second)) at++;
        else if (parsed.has('t') && second !== null && second !== shaped[start].margin) while (same(shaped[at], second)) at++;
        else if (!parsed.has('t')) while (same(shaped[at], shaped[start].margin)) at++;
      }
      const first = shaped[start].margin;
      const other = (parsed.has('c') || parsed.has('t')) && at - start > 1 ? second : first;
      const words = fmtWords(shaped.slice(start, at).map((one) => one.body), { uniform: parsed.has('u') });
      const best = fmtBreaks(words, { first, other, width, goal });
      const margin = (size) => (prefix.trim() ? `${' '.repeat(shaped[start].lead)}${prefix.trim()}${' '.repeat(size - shaped[start].lead - prefix.trim().length)}` : ' '.repeat(size));
      for (let word = 0; word < words.length; word = best[word].next) {
        const line = words.slice(word, best[word].next);
        stdout += `${margin(word === 0 ? first : other)}${line.map((one, index) => one.text + (index < line.length - 1 ? ' '.repeat(one.space) : '')).join('')}\n`;
      }
    }
  }
  return bytesResult(stdout, { stderr, exitCode: stderr ? 1 : 0 });
};

const loopClosedBy = (item, loop, links) => {
  const names = [];
  const target = loop;
  for (let at = loop; at; at = links.get(at)) {
    names.push(at.name);
    if (at === item) break;
  }
  item.next.splice(item.next.indexOf(target), 1);
  target.count--;
  return names;
};

const breakLoop = (sorted) => {
  const links = new Map();
  let loop = null;
  for (;;) {
    for (const item of sorted) {
      if (!item.count) continue;
      if (!loop) loop = item;
      else if (item.next.includes(loop)) {
        if (links.has(item)) return loopClosedBy(item, loop, links);
        links.set(item, loop);
        loop = item;
      }
    }
  }
};

export const tsortCommand = async (args, ctx) => {
  const parsed = parseOptions('tsort', args, { short: '', usage: 'tsort [OPTION] [FILE]' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  if (parsed.operands.length > 1) return failed(`tsort: extra operand ${gnuQuote(parsed.operands[1])}\nTry 'tsort --help' for more information.\n`);
  const file = parsed.operands[0] ?? '-';
  const read = await readText(file, ctx);
  if (read.error) return failed(`tsort: ${quotef(file)}: ${read.error === 'Is a directory' ? 'read error: ' : ''}${read.error}\n`);
  const tokens = read.text.split(/[ \t\n]+/).filter(Boolean);
  if (tokens.length % 2) return failed(`tsort: ${quotef(file)}: input contains an odd number of tokens\n`);
  const nodes = new Map();
  const node = (name) => {
    if (!nodes.has(name)) nodes.set(name, { name, count: 0, next: [] });
    return nodes.get(name);
  };
  for (let at = 0; at < tokens.length; at += 2) {
    const [from, to] = [node(tokens[at]), node(tokens[at + 1])];
    if (from === to) continue;
    to.count++;
    from.next.unshift(to);
  }
  const sorted = [...nodes.values()].sort((a, b) => (a.name < b.name ? -1 : 1));
  const left = new Set(sorted);
  const merged = ctx.env.get(MERGED_VARIABLE) === '1';
  let stdout = '';
  let stderr = '';
  let exitCode = 0;
  while (left.size) {
    const queue = sorted.filter((one) => left.has(one) && one.count === 0);
    while (queue.length) {
      const head = queue.shift();
      left.delete(head);
      stdout += `${head.name}\n`;
      for (const next of head.next) if (--next.count === 0) queue.push(next);
    }
    if (!left.size) break;
    const report = [`tsort: ${quotef(file)}: input contains a loop:\n`, ...breakLoop(sorted).map((name) => `tsort: ${name}\n`)].join('');
    if (merged) stdout += report;
    else stderr += report;
    exitCode = 1;
  }
  return bytesResult(stdout, { stderr, exitCode });
};

export const csplitCommand = async (args, ctx) => {
  const parsed = parseOptions('csplit', args, { short: 'b:f:kn:sqz', numbers: true, long: { 'suffix-format': 'b:', prefix: 'f:', 'keep-files': 'k', digits: 'n:', quiet: 's', silent: 's', 'elide-empty-files': 'z', 'suppress-matched': 'suppress-matched' }, usage: 'csplit [OPTION]... FILE PATTERN...' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const hint = "Try 'csplit --help' for more information.\n";
  const [file, ...patterns] = parsed.operands;
  if (file === undefined) return failed(`csplit: missing operand\n${hint}`);
  if (!patterns.length) return failed(`csplit: missing operand after ${gnuQuote(file)}\n${hint}`);
  const read = await readText(file, ctx);
  if (read.error) return failed(`csplit: cannot open ${gnuQuote(file)} for reading: ${read.error}\n`);
  const lines = read.text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const controls = [];
  let before = 0;
  let warning = '';
  for (const text of patterns) {
    const repeat = /^\{(\d+|\*)\}$/.exec(text);
    const regex = /^([/%])([^]*)\1([+-]?\d+)?$/.exec(text);
    if (repeat && controls.length) controls.at(-1).repeat = repeat[1] === '*' ? Infinity : Number(repeat[1]);
    else if (regex) {
      let test;
      try {
        if (/(?:^|[^\\])\[(?!\^?\]?[^\]]*\])/.test(regex[2])) throw new SyntaxError('unmatched [');
        test = new RegExp(regexSource(regex[2], false));
      } catch {
        return failed(`csplit: ${gnuQuote(text)}: invalid regular expression: Invalid regular expression\n`);
      }
      controls.push({ text, test, skip: regex[1] === '%', offset: Number(regex[3] ?? 0), repeat: 0 });
    } else if (/^\d+$/.test(text)) {
      const line = Number(text);
      if (line === 0) return failed(`csplit: ${text}: line number must be greater than zero\n`);
      if (line < before) return failed(`csplit: line number ${gnuQuote(text)} is smaller than preceding line number, ${before}\n`);
      if (line === before) warning += `csplit: warning: line number ${gnuQuote(text)} is the same as preceding line number\n`;
      before = line;
      controls.push({ text, line, repeat: 0 });
    }
    else return failed(/^[/%]/.test(text) ? `csplit: ${text}: closing delimiter '${text[0]}' missing\n` : `csplit: ${gnuQuote(text)}: invalid pattern\n`);
  }
  const pieces = [];
  let at = 0;
  let problem = null;
  const drop = parsed.has('suppress-matched');
  let searched = 0;
  outer: for (const control of controls) {
    for (let turn = 0; turn <= control.repeat; turn++) {
      const suffix = turn ? ` on repetition ${turn}` : '';
      if (control.line !== undefined) {
        const target = control.line * (turn + 1) - 1;
        if (target >= lines.length) {
          problem = `csplit: ${gnuQuote(control.text)}: line number out of range${suffix}\n`;
          pieces.push(lines.slice(at).join(''));
          at = lines.length;
          break outer;
        }
        pieces.push(lines.slice(at, target).join(''));
        at = drop ? target + 1 : target;
        searched = at;
        continue;
      }
      let found = turn || at ? Math.max(searched, at) + (drop || !searched ? 0 : 1) : 0;
      if (turn === 0 && at === 0 && searched === 0) found = 0;
      while (found < lines.length && !control.test.test(lines[found].replace(/\n$/, ''))) found++;
      if (found >= lines.length) {
        if (control.repeat === Infinity) break;
        problem = `csplit: ${gnuQuote(control.text)}: match not found${suffix}\n`;
        if (!control.skip) pieces.push(lines.slice(at).join(''));
        at = lines.length;
        break outer;
      }
      const target = found + control.offset;
      if (target < at || target > lines.length) {
        problem = `csplit: ${gnuQuote(control.text)}: line number out of range${suffix}\n`;
        if (!control.skip) pieces.push(target < at ? '' : lines.slice(at).join(''));
        break outer;
      }
      if (!control.skip) pieces.push(lines.slice(at, target).join(''));
      at = drop ? target + 1 : target;
      searched = drop ? target : found;
      if (searched === 0) searched = -0;
    }
  }
  if (!problem) pieces.push(lines.slice(at).join(''));
  const kept = parsed.has('z') ? pieces.filter(Boolean) : pieces;
  const digits = Number(parsed.get('n') ?? 2);
  const suffix = (index) => (parsed.has('b') ? parsed.get('b').replace(/%(0?)(\d*)([diuxXo])/, (_, zero, size, kind) => (kind === 'x' ? index.toString(16) : kind === 'X' ? index.toString(16).toUpperCase() : kind === 'o' ? index.toString(8) : String(index)).padStart(Number(size || 0), zero || ' ')) : String(index).padStart(digits, '0'));
  const sizes = parsed.has('s') || parsed.has('q') ? [] : kept.map((text) => `${text.length}\n`);
  for (const [index, text] of kept.entries()) {
    const name = `${parsed.get('f') ?? 'xx'}${suffix(index)}`;
    if (!problem || parsed.has('k')) await write(ctx, name, text);
    else await ctx.fs.rm(ctx.fs.resolvePath(ctx.cwd, name), { force: true });
  }
  return { stdout: sizes.join(''), stderr: warning + (problem ?? ''), exitCode: problem ? 1 : 0 };
};

const BASES = {
  base16: { alphabet: '0123456789ABCDEF', bits: 4, group: 1 },
  base32: { alphabet: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', bits: 5, group: 8 },
  base32hex: { alphabet: '0123456789ABCDEFGHIJKLMNOPQRSTUV', bits: 5, group: 8 },
  base64: { alphabet: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', bits: 6, group: 4 },
  base64url: { alphabet: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_', bits: 6, group: 4 },
  base2msbf: { alphabet: '01', bits: 1, group: 1 },
};

const encodeBase = (bytes, { alphabet, bits, group }) => {
  let text = '';
  let held = 0;
  let size = 0;
  for (const byte of bytes) {
    held = (held << 8) | byte;
    size += 8;
    while (size >= bits) {
      size -= bits;
      text += alphabet[(held >> size) & ((1 << bits) - 1)];
    }
    held &= (1 << size) - 1;
  }
  if (size) text += alphabet[(held << (bits - size)) & ((1 << bits) - 1)];
  while (text.length % group) text += '=';
  return text;
};

const decodeBase = (text, { alphabet, bits, group }) => {
  const bytes = [];
  let held = 0;
  let size = 0;
  let bad = text.length % group !== 0;
  for (let at = 0; at < text.length; at++) {
    const char = text[at];
    if (char === '=' && at % group) {
      const end = at + group - (at % group);
      if (/[^=]/.test(text.slice(at, end))) {
        bad = true;
        break;
      }
      [held, size, at] = [0, 0, end - 1];
      continue;
    }
    const value = alphabet.indexOf(char);
    if (value === -1) {
      bad = true;
      break;
    }
    held = (held << bits) | value;
    size += bits;
    if (size >= 8) {
      size -= 8;
      bytes.push((held >> size) & 255);
      held &= (1 << size) - 1;
    }
  }
  return { text: String.fromCharCode(...bytes.slice(0, 0)) + asStdin(Uint8Array.from(bytes)), bad };
};

export const basencCommand = (name) => async (args, ctx) => {
  const kinds = name === 'basenc' ? Object.fromEntries(Object.keys(BASES).map((one) => [one, one])) : {};
  const parsed = parseOptions(name, args, { short: 'diw:', long: { decode: 'd', 'ignore-garbage': 'i', wrap: 'w:', ...kinds }, usage: `${name} [OPTION]... [FILE]` });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const hint = `Try '${name} --help' for more information.\n`;
  const kind = name === 'basenc' ? Object.keys(BASES).filter((one) => parsed.has(one)).at(-1) : name;
  if (!kind) return failed(`basenc: missing encoding type\n${hint}`);
  const wrap = parsed.has('w') ? Number(parsed.get('w')) : 76;
  if (!Number.isInteger(wrap) || wrap < 0) return failed(`${name}: invalid wrap size: ${gnuQuote(parsed.get('w'))}\n`);
  if (parsed.operands.length > 1) return failed(`${name}: extra operand ${gnuQuote(parsed.operands[1])}\n${hint}`);
  const file = parsed.operands[0] ?? '-';
  const read = await readText(file, ctx);
  if (read.error) return failed(read.error === 'Is a directory' ? `${name}: read error: ${read.error}\n` : `${name}: ${quotef(file)}: ${read.error}\n`);
  const base = BASES[kind];
  if (!parsed.has('d')) {
    const text = encodeBase(stdinBytes(read.text), base);
    return bytesResult(wrap && text ? `${text.match(new RegExp(`.{1,${wrap}}`, 'g')).join('\n')}\n` : text);
  }
  const clean = parsed.has('i') ? [...read.text].filter((char) => base.alphabet.includes(char) || char === '=').join('') : read.text.replaceAll('\n', '');
  const { text, bad } = decodeBase(clean, base);
  return bytesResult(text, bad ? { stderr: `${name}: invalid input\n`, exitCode: 1 } : {});
};

const VARIABLE = /\$(?:([A-Za-z_][A-Za-z0-9_]*)|\{([A-Za-z_][A-Za-z0-9_]*)\})/g;

export const envsubstCommand = async (args, ctx) => {
  const parsed = parseOptions('envsubst', args, { short: 'v', long: { variables: 'v' }, usage: 'envsubst [OPTION] [SHELL-FORMAT]' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  if (parsed.operands.length > 1) return failed('envsubst: too many arguments\n');
  const named = parsed.operands.length ? [...parsed.operands[0].matchAll(VARIABLE)].map(([, plain, braced]) => plain ?? braced) : null;
  if (parsed.has('v')) return named === null ? failed('envsubst: missing arguments\n') : bytesResult(named.map((one) => `${one}\n`).join(''));
  const value = (name) => textBytes(ctx.env.get(name) ?? '');
  return bytesResult(asStdin(stdinBytes(ctx.stdin)).replace(VARIABLE, (whole, plain, braced) => (named === null || named.includes(plain ?? braced) ? value(plain ?? braced) : whole)));
};

const ENCODERS = {
  utf8: () => (text) => new TextEncoder().encode(text),
  utf16le: () => (text) => Uint8Array.from([...text].flatMap((char) => Array.from({ length: char.length }, (_, at) => char.charCodeAt(at))).flatMap((unit) => [unit & 255, unit >> 8])),
  utf16be: () => (text) => Uint8Array.from([...text].flatMap((char) => Array.from({ length: char.length }, (_, at) => char.charCodeAt(at))).flatMap((unit) => [unit >> 8, unit & 255])),
  utf16: () => (text) => Uint8Array.from([255, 254, ...ENCODERS.utf16le()(text)]),
  utf32le: () => (text) => Uint8Array.from([...text].flatMap((char) => [0, 8, 16, 24].map((shift) => (char.codePointAt(0) >> shift) & 255))),
  latin1: (limit = 256) => (text, lossy) => {
    const bytes = [];
    let at = 0;
    for (const char of text) {
      const code = char.codePointAt(0);
      if (code < limit) bytes.push(code);
      else if (lossy === 'translit') bytes.push(...new TextEncoder().encode(char.normalize('NFKD').replace(/[^\x00-\x7f]/g, '') || '?'));
      else if (lossy !== 'ignore') return { bytes: Uint8Array.from(bytes), stuck: new TextEncoder().encode([...text].slice(0, at).join('')).length };
      at++;
    }
    return Uint8Array.from(bytes);
  },
};
const ENCODINGS = { utf8: ['utf-8', 'utf8'], utf16: ['utf-16', 'utf16'], ucs2: ['utf-16', 'utf16'], utf16le: ['utf-16le', 'utf16le'], ucs2le: ['utf-16le', 'utf16le'], utf16be: ['utf-16be', 'utf16be'], ucs2be: ['utf-16be', 'utf16be'], utf32le: [null, 'utf32le'], iso88591: ['latin1', 'latin1'], latin1: ['latin1', 'latin1'], cp1252: ['windows-1252', null], windows1252: ['windows-1252', null], ascii: ['latin1', 'ascii'], usascii: ['latin1', 'ascii'], 'ansix3.41968': ['latin1', 'ascii'] };

export const iconvCommand = async (args, ctx) => {
  const parsed = parseOptions('iconv', args, { short: 'f:t:lco:s', long: { 'from-code': 'f:', 'to-code': 't:', list: 'l', output: 'o:', silent: 's' }, usage: 'iconv [OPTION...] [FILE...]' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  if (parsed.has('l')) return bytesResult('ASCII//\nCP1252//\nISO-8859-1//\nUTF-16//\nUTF-16BE//\nUTF-16LE//\nUTF-32LE//\nUTF-8//\n');
  const plain = (name) => name.split('//')[0].toLowerCase().replace(/[-_]/g, '');
  const from = parsed.get('f') ?? 'UTF-8';
  const to = parsed.get('t') ?? 'UTF-8';
  let decoder = ENCODINGS[plain(from)]?.[0];
  if (!decoder) {
    try {
      decoder = new TextDecoder(from.split('//')[0]).encoding;
    } catch {
      return failed(`iconv: conversion from \`${from}' is not supported\nTry \`iconv --help' or \`iconv --usage' for more information.\n`);
    }
  }
  const target = ENCODINGS[plain(to)]?.[1];
  if (!target) return failed(`iconv: conversion to \`${to}' is not supported\nTry \`iconv --help' or \`iconv --usage' for more information.\n`);
  const encode = target === 'ascii' ? ENCODERS.latin1(128) : ENCODERS[target]();
  const lossy = /\/\/translit/i.test(to) ? 'translit' : parsed.has('c') || /\/\/ignore/i.test(to) ? 'ignore' : null;
  let output = '';
  let stderr = '';
  for (const file of parsed.operands.length ? parsed.operands : ['-']) {
    const read = file === '-' ? { bytes: stdinBytes(ctx.stdin) } : await fileBytes(file, ctx);
    if (read.error) {
      stderr += `iconv: ${read.error === 'Is a directory' ? 'unable to read input' : `cannot open input file \`${file}'`}: ${read.error}\n`;
      continue;
    }
    let text;
    if (decoder === 'latin1') text = asStdin(read.bytes);
    else {
      const label = decoder === 'utf-16' && read.bytes[0] === 254 && read.bytes[1] === 255 ? 'utf-16be' : decoder;
      try {
        text = new TextDecoder(label, { fatal: !lossy, ignoreBOM: label === 'utf-8' }).decode(read.bytes);
      } catch {
        let good = read.bytes.length;
        for (let size = 0; size <= read.bytes.length; size++) {
          try {
            new TextDecoder(label, { fatal: true }).decode(read.bytes.subarray(0, size), { stream: true });
          } catch {
            good = size - 1;
            break;
          }
        }
        text = new TextDecoder(label, { ignoreBOM: true }).decode(read.bytes.subarray(0, good));
        const done = encode(text, lossy);
        return bytesResult(output + asStdin(done.bytes ?? done), { stderr: `iconv: ${good === read.bytes.length ? 'incomplete character or shift sequence at end of buffer' : `illegal input sequence at position ${good}`}\n`, exitCode: 1 });
      }
      if (lossy) text = text.replaceAll('\ufffd', '');
    }
    const done = encode(text, lossy);
    output += asStdin(done.bytes ?? done);
    if (done.stuck !== undefined) return bytesResult(output, { stderr: `iconv: illegal input sequence at position ${done.stuck}\n`, exitCode: 1 });
  }
  if (parsed.has('o')) {
    await write(ctx, parsed.get('o'), output);
    output = '';
  }
  return bytesResult(output, { stderr, exitCode: stderr ? 1 : 0 });
};
