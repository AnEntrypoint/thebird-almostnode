import { asStdin, stdinBytes, textBytes } from './shell-bytes.js';
import { gnuQuote, quotef } from './shell-errors.js';
import { failed, parseOptions, sizeOf } from './shell-options.js';
import { hintFor, inputs, linesIn, reasonOf } from './shell-report.js';
import { bytesResult } from './shell-sort.js';

const ALPHABETS = { letters: 'abcdefghijklmnopqrstuvwxyz', digits: '0123456789', hex: '0123456789abcdef' };
const DEFAULT_LINES = 1000;
const KINDS = { l: 'lines', b: 'bytes', C: 'lines', n: 'chunks' };

class Exhausted extends Error {}

const namer = ({ prefix, alphabet, length, start, grows, extra }) => {
  let lead = prefix;
  let size = length;
  let index = start;
  return () => {
    const base = alphabet.length;
    if (grows && index >= (base - 1) * base ** (size - 1)) {
      lead += alphabet.at(-1);
      size++;
      index = 0;
    }
    if (index >= base ** size) throw new Exhausted('output file suffixes exhausted');
    const suffix = Array.from({ length: size }, (_, at) => alphabet[Math.floor(index / base ** (size - 1 - at)) % base]).join('');
    index++;
    return `${lead}${suffix}${extra}`;
  };
};

const chunkEnds = (size, count) => Array.from({ length: count }, (_, at) => (at + 1) * Math.floor(size / count) + Math.min(at + 1, size % count));

const splitChunks = (text, how, count, ending) => {
  if (how === 'r') {
    const chunks = Array.from({ length: count }, () => []);
    linesIn(text, ending).forEach((line, at) => chunks[at % count].push(line + ending));
    return chunks.map((lines) => lines.join(''));
  }
  let from = 0;
  return chunkEnds(text.length, count).map((end, at) => {
    let to = end;
    if (how === 'l') {
      if (at === count - 1) to = text.length;
      else if (end <= from) to = from;
      else {
        const next = text.indexOf(ending, end - 1);
        to = next === -1 ? text.length : next + 1;
      }
    }
    const chunk = text.slice(from, to);
    from = to;
    return chunk;
  });
};

const splitLines = (text, count, ending) => {
  const chunks = [];
  let from = 0;
  while (from < text.length) {
    let to = from;
    for (let line = 0; line < count && to < text.length; line++) {
      const next = text.indexOf(ending, to);
      to = next === -1 ? text.length : next + 1;
    }
    chunks.push(text.slice(from, to));
    from = to;
  }
  return chunks;
};

const splitBytes = (text, size, ending = null) => {
  const chunks = [];
  let from = 0;
  while (from < text.length) {
    let to = Math.min(text.length, from + size);
    if (ending !== null && to < text.length) {
      const cut = text.lastIndexOf(ending, to - 1) + 1;
      if (cut > from) to = cut;
    }
    chunks.push(text.slice(from, to));
    from = to;
  }
  return chunks;
};

export const splitCommand = async (args, ctx) => {
  const parsed = parseOptions('split', args.map((arg) => (/^-\d+$/.test(arg) ? `-l${arg.slice(1)}` : arg)), { short: 'a:b:C:del:n:t:ux', long: { 'suffix-length': 'a:', 'additional-suffix': 'additional-suffix:', bytes: 'b:', 'line-bytes': 'C:', 'numeric-suffixes': 'd::', 'hex-suffixes': 'x::', 'elide-empty-files': 'e', filter: 'filter:', lines: 'l:', number: 'n:', separator: 't:', unbuffered: 'u', verbose: 'verbose' }, usage: 'split [OPTION]... [FILE [PREFIX]]' });
  if (parsed.help ?? parsed.failure) return parsed.help ?? parsed.failure;
  const { flags, operands, has, get } = parsed;
  const refuse = (message) => failed(`split: ${message}\n${hintFor('split')}\n`);
  const modes = flags.filter(([flag]) => Object.hasOwn(KINDS, flag));
  if (modes.length > 1) return refuse('cannot split in more than one way');
  const [mode, amount] = modes[0] ?? ['l', String(DEFAULT_LINES)];
  const chunks = mode === 'n' ? /^(?:([lr])\/)?(?:(\d+)\/)?(\d+)$/.exec(amount) : null;
  const count = mode === 'n' ? Number(chunks?.[3] ?? 0) : sizeOf(amount);
  if (!count) return failed(`split: invalid number of ${KINDS[mode]}: ${gnuQuote(mode === 'n' && chunks ? chunks[3] : amount)}\n`);
  const picked = chunks?.[2] === undefined ? null : Number(chunks[2]);
  if (picked !== null && (picked < 1 || picked > count)) return failed(`split: invalid chunk number: ${gnuQuote(chunks[2])}\n`);
  const separator = has('t') ? get('t') === '\\0' ? '\0' : textBytes(get('t')) : '\n';
  if (separator === '') return failed('split: empty record separator\n');
  if (separator.length > 1) return failed(`split: multi-character separator ${gnuQuote(get('t'))}\n`);
  if (has('a') && !/^\d+$/.test(get('a'))) return failed(`split: invalid suffix length: ${gnuQuote(get('a'))}\n`);
  if (has('additional-suffix') && get('additional-suffix').includes('/')) return refuse(`invalid suffix ${gnuQuote(get('additional-suffix'))}, contains directory separator`);
  if (operands.length > 2) return refuse(`extra operand ${gnuQuote(operands[2])}`);
  const [numbering, startText] = flags.filter(([flag]) => flag === 'd' || flag === 'x').at(-1) ?? [null, null];
  if (startText !== null && !(numbering === 'x' ? /^[0-9a-fA-F]+$/ : /^\d+$/).test(startText)) return failed(`split: ${gnuQuote(startText)}: invalid start value for ${numbering === 'x' ? 'hexadecimal' : 'numerical'} suffix\n`);
  const alphabet = ALPHABETS[numbering === 'd' ? 'digits' : numbering === 'x' ? 'hex' : 'letters'];
  const start = startText === null ? 0 : parseInt(startText, numbering === 'x' ? 16 : 10);
  const asked = has('a') ? Number(get('a')) : 0;
  let needed = 0;
  if (mode === 'n') for (needed = 1; alphabet.length ** needed < count + (start < count ? start : 0);) needed++;
  if (asked && asked < needed) return failed(`split: the suffix length needs to be at least ${needed}\n`);

  const [file = '-', prefix = 'x'] = operands;
  const { text, error } = await inputs(ctx)(file);
  if (error) return failed(error === 'Is a directory' ? `split: ${quotef(file)}: read error: Is a directory\n` : `split: cannot open ${gnuQuote(file)} for reading: ${error}\n`);
  const pieces = mode === 'n' ? splitChunks(text, chunks[1], count, separator) : mode === 'l' ? splitLines(text, count, separator) : splitBytes(text, count, mode === 'C' ? separator : null);
  if (picked !== null) return bytesResult(pieces[picked - 1]);
  const next = namer({ prefix, alphabet, length: asked || Math.max(2, needed, startText?.length ?? 0), start, grows: !asked && mode !== 'n' && startText === null, extra: get('additional-suffix') ?? '' });
  let stdout = '';
  try {
    for (const piece of pieces) {
      if (piece === '' && has('e')) continue;
      const name = next();
      if (has('filter')) {
        if (has('verbose')) stdout += `executing with FILE=${quotef(name)}\n`;
        const ran = await ctx.exec(get('filter'), { cwd: ctx.cwd, env: { ...Object.fromEntries(ctx.env), FILE: name }, stdin: piece, stdinKind: 'bytes' });
        stdout += asStdin(stdinBytes(ran.stdout));
        if (ran.exitCode) return bytesResult(stdout, { stderr: `${ran.stderr ?? ''}split: with FILE=${quotef(name)}, exit ${ran.exitCode} from command: ${get('filter')}\n`, exitCode: ran.exitCode });
        continue;
      }
      if (has('verbose')) stdout += `creating file ${gnuQuote(name)}\n`;
      try {
        await ctx.fs.writeFile(ctx.fs.resolvePath(ctx.cwd, name), stdinBytes(piece));
      } catch (failure) {
        return bytesResult(stdout, { stderr: `split: ${quotef(name)}: ${reasonOf(failure)}\n`, exitCode: 1 });
      }
    }
  } catch (failure) {
    if (!(failure instanceof Exhausted)) throw failure;
    return bytesResult(stdout, { stderr: `split: ${failure.message}\n`, exitCode: 1 });
  }
  return bytesResult(stdout);
};
