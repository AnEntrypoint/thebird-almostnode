import { decodeBytes } from './byte-text.js';
import { asStdin, fileBytes, stdinBytes, textBytes } from './shell-bytes.js';
import { gnuQuote, quotef } from './shell-errors.js';
import { parseOptions } from './shell-options.js';
import { MERGED_VARIABLE } from './shell-order.js';
import { launch } from './shell-run.js';
import { PATH_COMMAND } from './shell-scripts.js';
import { derived } from './shell-stdin.js';

const HINT = "Try 'xargs --help' for more information.\n";
const LIMIT = 131072;
const SPEC = {
  short: '0a:d:E:e::i::I:l::L:n:prs:txP:o',
  long: { null: '0', 'arg-file': 'a:', delimiter: 'd:', eof: 'e::', replace: 'i::', 'max-lines': 'l::', 'max-args': 'n:', 'open-tty': 'o', interactive: 'p', 'no-run-if-empty': 'r', 'max-chars': 's:', verbose: 't', 'show-limits': 'show', exit: 'x', 'max-procs': 'P:', 'process-slot-var': 'slot:' },
  stop: true,
  usage: 'xargs [OPTION]... COMMAND [INITIAL-ARGS]...',
};
const ESCAPES = { a: '\x07', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', '\\': '\\' };

class XargsError extends Error {}

const delimiterOf = (text) => {
  if ([...text].length === 1) return text;
  if (text.startsWith('\\')) {
    const rest = text.slice(1);
    if (Object.hasOwn(ESCAPES, rest)) return ESCAPES[rest];
    const code = /^x([0-9a-fA-F]{1,2})$/.exec(rest) ? Number.parseInt(rest.slice(1), 16) : /^0?[0-7]{1,3}$/.test(rest) ? Number.parseInt(rest, 8) : null;
    if (code !== null && code < 256) return String.fromCharCode(code);
    throw new XargsError(`Invalid escape sequence ${text} in input delimiter specification.`);
  }
  throw new XargsError(`Invalid input delimiter specification ${text}: the delimiter must be either a single character or an escape sequence starting with \\.`);
};

const delimited = (input, mark) => {
  const items = input.split(mark);
  if (items.at(-1) === '') items.pop();
  return { items: items.map((text) => ({ text, line: true })), error: null };
};

const quoted = (input, { eof, lines }) => {
  const items = [];
  let word = null;
  let quote = null;
  const push = (line) => {
    if (word !== null) {
      if (eof && word === eof) return false;
      items.push({ text: word, line });
      word = null;
    } else if (line && items.length > 0) items.at(-1).line = true;
    return true;
  };
  for (let at = 0; at < input.length; at++) {
    const char = input[at];
    if (quote) {
      if (char === '\n') break;
      if (char === quote) quote = null;
      else word += char;
    } else if (char === '\\') {
      at += 1;
      if (at < input.length) word = (word ?? '') + input[at];
    } else if (char === "'" || char === '"') {
      quote = char;
      word ??= '';
    } else if (char === '\n') {
      if (!push(!/[ \t]/.test(input[at - 1] ?? '') || lines)) return { items, error: null };
    } else if (!lines && (char === ' ' || char === '\t')) {
      if (!push(false)) return { items, error: null };
    } else if (word !== null || (char !== ' ' && char !== '\t')) word = (word ?? '') + char;
  }
  if (quote) return { items, error: `unmatched ${quote === '"' ? 'double' : 'single'} quote; by default quotes are special to xargs unless you use the -0 option` };
  push(true);
  return { items, error: null };
};

const traced = (word) => {
  if (!/[\x00-\x1f\x7f]/.test(word)) return word === '' ? "''" : quotef(word);
  const parts = word.match(/[\x00-\x1f\x7f]+|[^\x00-\x1f\x7f]+/g).map((part) => (/^[\x00-\x1f\x7f]/.test(part) ? `$'${[...part].map((char) => ({ '\n': '\\n', '\t': '\\t', '\r': '\\r' }[char] ?? `\\${char.charCodeAt(0).toString(8).padStart(3, '0')}`)).join('')}'` : gnuQuote(part)));
  return /^\$/.test(parts[0]) ? `''${parts.join('')}` : parts.join('');
};

const sizeOf = (word) => textBytes(word).length + 1;

const modesOf = (parsed) => {
  const modes = { args: null, lines: null, replace: null, warnings: '' };
  const NAMES = { args: '--max-args', lines: '--max-lines', replace: '--replace' };
  const choose = (mode, value, label) => {
    for (const other of ['args', 'lines', 'replace']) {
      if (other === mode || modes[other] === null) continue;
      if (mode === 'args' && other === 'replace' && value === 1) return;
      modes.warnings += `xargs: warning: options ${NAMES[other]} and ${label} are mutually exclusive, ignoring previous ${NAMES[other]} value\n`;
      modes[other] = null;
    }
    modes[mode] = value;
  };
  const number = (flag, text, least) => {
    if (!/^[-+]?\d+$/.test(text)) throw new XargsError(`invalid number "${text}" for -${flag} option\n${HINT}`);
    if (Number(text) < least) throw new XargsError(`value ${text} for -${flag} option should be >= ${least}\n${HINT}`);
    return Number(text);
  };
  for (const [flag, value] of parsed.flags) {
    if (flag === 'n') choose('args', number('n', value, 1), '--max-args/-n');
    else if (flag === 'L') choose('lines', number('L', value, 1), '-L');
    else if (flag === 'l') choose('lines', value === null ? 1 : number('l', value, 1), '--max-lines/-l');
    else if (flag === 'I') choose('replace', value, '--replace/-I/-i');
    else if (flag === 'i') choose('replace', value || '{}', '--replace/-I/-i');
    else if (flag === 'P') modes.procs = number('P', value, 0);
    else if (flag === 's') modes.size = Math.min(LIMIT, number('s', value, 1));
    else if (flag === 'E' || flag === 'e') modes.eof = value || null;
    else if (flag === 'd') modes.mark = delimiterOf(value);
    else if (flag === '0') modes.mark = '\0';
  }
  return modes;
};

const batchesOf = (words, items, { args, lines, size, strict }) => {
  const fixed = words.reduce((sum, word) => sum + (word === PATH_COMMAND ? 0 : sizeOf(word)), 0);
  if (fixed > size) throw new XargsError('cannot fit single argument within argument list size limit\n');
  const batches = [];
  let batch = [];
  let used = fixed;
  let ended = 0;
  const flush = () => {
    batches.push(batch);
    [batch, used, ended] = [[], fixed, 0];
  };
  for (const { text, line } of items) {
    const cost = sizeOf(text);
    if (fixed + cost > size) return { batches: batch.length ? [...batches, batch] : batches, error: 'argument line too long' };
    if (used + cost > size) {
      if (strict && (args !== null || lines !== null)) return { batches, error: 'argument list too long' };
      flush();
    }
    batch.push(text);
    used += cost;
    if (line) ended += 1;
    if (batch.length === args || ended === lines) flush();
  }
  if (batch.length) flush();
  return { batches, error: null };
};

const NO_INPUT = { stdin: '', internalStdinConsumed: undefined };

export const xargsCommand = async (given, ctx) => {
  const parsed = parseOptions('xargs', given, SPEC);
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const merged = ctx.env.get(MERGED_VARIABLE) === '1';
  let stdout = '';
  let stderr = '';
  let consumed;
  const tell = (text) => {
    if (merged) stdout += textBytes(text);
    else stderr += text;
  };
  const finish = (exitCode) => ({ stdout, stderr, exitCode, ...(/[^\x00-\x7f]/.test(stdout) ? { stdoutKind: 'bytes' } : {}), ...(parsed.has('a') ? { internalStdinConsumed: consumed ?? 0 } : {}) });
  try {
    const modes = modesOf(parsed);
    tell(modes.warnings);
    const words = parsed.operands.length ? parsed.operands : ['echo'];
    let raw = ctx.stdin ?? '';
    if (parsed.has('a')) {
      const read = await fileBytes(parsed.get('a'), ctx);
      if (read.error) throw new XargsError(`Cannot open input file ${gnuQuote(parsed.get('a'))}: ${read.error}\n`);
      raw = asStdin(read.bytes);
    }
    const input = decodeBytes(stdinBytes(raw));
    const { items, error } = modes.mark === undefined ? quoted(input, { eof: modes.eof ?? null, lines: modes.replace !== null }) : delimited(input, modes.mark);
    let refused = null;
    let runs;
    if (modes.replace !== null) runs = items.map(({ text }) => words.map((word) => (modes.replace === '' ? word : word.replaceAll(modes.replace, () => text))));
    else {
      const cut = batchesOf(words, items, { args: modes.args, lines: modes.lines, size: modes.size ?? LIMIT, strict: parsed.has('x') });
      refused = cut.error;
      runs = cut.batches.map((batch) => [...words, ...batch]);
      if (!items.length && !error && !parsed.has('r')) runs = [words];
    }
    let status = 0;
    let stopped = false;
    const child = parsed.has('a') ? ctx : derived(ctx, NO_INPUT);
    const run = async (line) => {
      const name = line[0] === PATH_COMMAND ? line[1] : line[0];
      if (parsed.has('t') || parsed.has('p')) tell(`${line.filter((word) => word !== PATH_COMMAND).map(traced).join(' ')}${parsed.has('p') ? ' ?...' : ''}\n`);
      if (parsed.has('p')) return;
      const result = await launch('xargs', line, child, { form: (word, reason) => `xargs: ${word}: ${reason}\n` });
      stdout += result.stdoutKind === 'bytes' ? result.stdout : textBytes(result.stdout ?? '');
      stderr += result.stderr ?? '';
      if (result.internalStdinConsumed !== undefined) consumed = result.internalStdinConsumed;
      const { exitCode } = result;
      if (exitCode === 0) return;
      const stop = (code, text) => {
        if (stopped) return;
        stopped = true;
        status = code;
        tell(text);
      };
      if (result.unrun) stop(exitCode, '');
      else if (exitCode === 255) stop(124, `xargs: ${name}: exited with status 255; aborting\n`);
      else if (!stopped) status = 123;
    };
    const width = modes.procs === 0 ? runs.length : modes.procs ?? 1;
    let next = 0;
    const worker = async () => {
      while (next < runs.length && !stopped && !ctx.signal?.aborted) await run(runs[next++]);
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(width, runs.length)) }, worker));
    if (!stopped && (refused ?? error)) {
      tell(`xargs: ${refused ?? error}\n`);
      status = 1;
    }
    return finish(status);
  } catch (error) {
    if (!(error instanceof XargsError)) throw error;
    const text = `xargs: ${error.message}`;
    tell(text.endsWith('\n') ? text : `${text}\n`);
    return finish(1);
  }
};
