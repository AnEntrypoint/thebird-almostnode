import { shellQuote } from './shell-quote.js';
import { gnuQuote } from './shell-errors.js';
import { failed, parseOptions } from './shell-options.js';
import { launch } from './shell-run.js';
import { derived } from './shell-stdin.js';

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const READONLY = new Set(['SHELLOPTS', 'BASHOPTS']);
const HINT = "Try 'env --help' for more information.\n";
const SPEC = {
  short: 'i0u:C:vS:',
  long: { 'ignore-environment': 'i', null: '0', unset: 'u:', chdir: 'C:', debug: 'v', 'split-string': 'S:', 'block-signal': 'signal::', 'default-signal': 'signal::', 'ignore-signal': 'signal::', 'list-signal-handling': 'signal' },
  stop: true,
  status: 125,
  usage: 'env [OPTION]... [-] [NAME=VALUE]... [COMMAND [ARG]...]',
};
const ESCAPES = { f: '\f', n: '\n', r: '\r', t: '\t', v: '\v', '#': '#', $: '$', '"': '"', "'": "'", '\\': '\\', _: ' ' };

class SplitError extends Error {}

export const splitString = (text, env) => {
  const words = [];
  let word = null;
  let quote = null;
  for (let at = 0; at < text.length; at++) {
    const char = text[at];
    if (quote === "'" && char === '\\' && (text[at + 1] === "'" || text[at + 1] === '\\')) word += text[++at];
    else if (quote ? char === quote : char === '"' || char === "'") {
      quote = quote ? null : char;
      word ??= '';
    } else if (quote === "'") word += char;
    else if (char === '\\') {
      const next = text[++at];
      if (next === undefined) throw new SplitError('invalid backslash at end of string in -S');
      if (next === 'c') {
        if (quote) throw new SplitError("'\\c' must not appear in double-quoted -S string");
        break;
      }
      if (!Object.hasOwn(ESCAPES, next)) throw new SplitError(`invalid sequence '\\${next}' in -S`);
      if (next === '_' && !quote) {
        if (word !== null) words.push(word);
        word = null;
      } else word = (word ?? '') + ESCAPES[next];
    } else if (char === '$') {
      const named = /^\$\{([A-Za-z_][A-Za-z0-9_]*)\}/.exec(text.slice(at));
      if (!named) throw new SplitError(`only \${VARNAME} expansion is supported, error at: ${text.slice(at)}`);
      const value = env.get(named[1]);
      if (value !== undefined) word = (word ?? '') + value;
      at += named[0].length - 1;
    } else if (!quote && /\s/.test(char)) {
      if (word !== null) words.push(word);
      word = null;
    } else if (!quote && char === '#' && word === null) break;
    else word = (word ?? '') + char;
  }
  if (quote) throw new SplitError('no terminating quote in -S string');
  if (word !== null) words.push(word);
  return words;
};

const expanded = (args, env) => {
  const kept = [];
  for (let at = 0; at < args.length; at++) {
    const arg = args[at];
    const attached = /^(-[i0v]*)S(.*)$/s.exec(arg);
    const long = /^--split-string=(.*)$/s.exec(arg);
    if (attached || long || (arg === '--split-string' && at + 1 < args.length)) {
      if (attached && attached[1] !== '-') kept.push(attached[1]);
      const inline = long?.[1] ?? attached?.[2];
      if (!inline && !long && at + 1 >= args.length) return [...kept, '-S'];
      const text = inline || long ? inline : args[++at];
      return expanded([...kept, ...splitString(text, env), ...args.slice(at + 1)], env);
    }
    kept.push(arg);
    if (/^-[i0v]*[uC]$/.test(arg) || arg === '--unset' || arg === '--chdir') {
      if (at + 1 < args.length) kept.push(args[++at]);
    } else if (arg === '--' || arg === '-' || !arg.startsWith('-')) return [...kept, ...args.slice(at + 1)];
  }
  return kept;
};

export const envCommand = async (given, ctx) => {
  let args;
  try {
    args = expanded(given, ctx.env);
  } catch (error) {
    if (!(error instanceof SplitError)) throw error;
    return failed(`env: ${error.message}\n`, 125);
  }
  const parsed = parseOptions('env', args, SPEC);
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const words = [...parsed.operands];
  const clear = parsed.has('i') || words[0] === '-';
  if (words[0] === '-') words.shift();
  const vars = new Map(clear ? [] : Object.entries(ctx.exportedEnv ?? {}));
  for (const [flag, value] of parsed.flags) {
    if (flag !== 'u') continue;
    if (value === '' || value.includes('=')) return failed(`env: cannot unset ${gnuQuote(value)}: Invalid argument\n`, 125);
    vars.delete(value);
  }
  while (words[0]?.includes('=')) {
    const pair = words.shift();
    const cut = pair.indexOf('=');
    if (cut === 0) return failed(`env: cannot set ${gnuQuote('')}: Invalid argument\n`, 125);
    vars.set(pair.slice(0, cut), pair.slice(cut + 1));
  }
  const chosen = [...vars].filter(([key]) => !key.startsWith('__thebird_'));
  if (!words.length) {
    if (parsed.has('C')) return failed(`env: must specify command with --chdir (-C)\n${HINT}`, 125);
    return { stdout: chosen.map(([key, value]) => `${key}=${value}${parsed.has('0') ? '\0' : '\n'}`).join(''), stderr: '', exitCode: 0 };
  }
  if (parsed.has('0')) return failed(`env: cannot specify --null (-0) with command\n${HINT}`, 125);
  let { cwd } = ctx;
  if (parsed.has('C')) {
    cwd = ctx.fs.resolvePath(ctx.cwd, parsed.get('C'));
    const info = await ctx.fs.stat(cwd).catch(() => null);
    if (!info?.isDirectory) return failed(`env: cannot change directory to ${gnuQuote(parsed.get('C'))}: ${info ? 'Not a directory' : 'No such file or directory'}\n`, 125);
  }
  const own = new Map([...ctx.env].filter(([key]) => key.startsWith('__thebird_')));
  const prefix = chosen.filter(([key]) => NAME.test(key) && !READONLY.has(key)).map(([key, value]) => `${key}=${shellQuote(value)} `).join('');
  return launch('env', words, derived(ctx, { env: own, cwd }), { prefix, replaceEnv: true });
};
