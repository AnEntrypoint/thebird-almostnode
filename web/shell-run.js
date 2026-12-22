import { shellQuote } from './shell-quote.js';
import { asStdin, fileBytes, stdinBytes } from './shell-bytes.js';
import { gnuQuote } from './shell-errors.js';
import { failed, parseOptions } from './shell-options.js';
import { EXEC_FORMAT, PATH_COMMAND } from './shell-scripts.js';
import { bytesResult } from './shell-sort.js';
import { childInput, derived } from './shell-stdin.js';

const hint = (name) => `Try '${name} --help' for more information.\n`;

const UNRUN = {
  'Permission denied': 'Permission denied',
  'Is a directory': 'Permission denied',
  [EXEC_FORMAT]: 'Exec format error',
  'command not found': 'No such file or directory',
  'No such file or directory': 'No such file or directory',
  'cannot execute: required file not found': 'No such file or directory',
};

export const refusalOf = (run, word) => {
  if (run.exitCode !== 126 && run.exitCode !== 127) return null;
  const stream = run.stderr ? 'stderr' : 'stdout';
  const [, file, reason] = /^bash: (.*?): ([^:\n]*(?:: [^:\n]*)?)\n$/.exec(run[stream]) ?? [];
  return UNRUN[reason] && (file === word || (!word.includes('/') && file.endsWith(`/${word}`))) ? { stream, reason: UNRUN[reason] } : null;
};

export const launch = async (name, words, ctx, { status = {}, prefix = '', replaceEnv = false, form = (word, reason) => `${name}: ${gnuQuote(word)}: ${reason}\n` } = {}) => {
  const run = await ctx.exec(prefix + words.map(shellQuote).join(' '), { cwd: ctx.cwd, env: Object.fromEntries(ctx.env), ...(replaceEnv ? { replaceEnv } : {}), ...childInput(ctx), signal: ctx.signal });
  const { stdoutKind, internalStdinConsumed } = run;
  const word = words[0] === PATH_COMMAND ? words[1] : words[0];
  const refusal = refusalOf(run, word);
  if (refusal) return { stdout: '', stderr: '', [refusal.stream]: form(word, refusal.reason), exitCode: status[run.exitCode] ?? run.exitCode, internalStdinConsumed, unrun: true };
  return { stdout: run.stdout, stderr: run.stderr, exitCode: run.exitCode, ...(stdoutKind ? { stdoutKind } : {}), internalStdinConsumed };
};

const NICENESS = '__thebird_nice';

export const niceCommand = async (given, ctx) => {
  const args = given.map((arg, at) => (at === 0 && /^--?\d+$/.test(arg) ? `-n${arg.slice(1)}` : arg));
  const parsed = parseOptions('nice', args, { short: 'n:', long: { adjustment: 'n:' }, stop: true, status: 125, usage: 'nice [OPTION] [COMMAND [ARG]...]' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const current = Number(ctx.env.get(NICENESS) ?? 0);
  const amount = parsed.get('n') ?? '10';
  if (!/^[-+]?\d+$/.test(amount)) return failed(`nice: invalid adjustment ${gnuQuote(amount)}\n`, 125);
  if (!parsed.operands.length) return parsed.has('n') ? failed(`nice: a command must be given with an adjustment\n${hint('nice')}`, 125) : { stdout: `${current}\n`, stderr: '', exitCode: 0 };
  const env = new Map(ctx.env);
  env.set(NICENESS, String(Math.max(-20, Math.min(19, current + Math.max(0, Number(amount))))));
  const denied = Number(amount) < 0 ? 'nice: cannot set niceness: Permission denied\n' : '';
  const run = await launch('nice', parsed.operands, derived(ctx, { env }));
  return { ...run, stderr: denied + run.stderr };
};

export const ioniceCommand = async (args, ctx) => {
  const parsed = parseOptions('ionice', args, { short: 'c:n:p:P:u:t', long: { class: 'c:', classdata: 'n:', pid: 'p:', ignore: 't' }, stop: true, usage: 'ionice [options] <command>' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  if (!parsed.operands.length) return { stdout: parsed.has('c') ? '' : 'none: prio 0\n', stderr: '', exitCode: 0 };
  return launch('ionice', parsed.operands, ctx, { form: (word, reason) => `ionice: failed to execute ${word}: ${reason}\n` });
};

export const setsidCommand = async (args, ctx) => {
  const parsed = parseOptions('setsid', args, { short: 'cfw', long: { ctty: 'c', fork: 'f', wait: 'w' }, stop: true, usage: 'setsid [options] <program> [arguments ...]' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  if (!parsed.operands.length) return failed(`setsid: no command specified\n${hint('setsid')}`);
  return launch('setsid', parsed.operands, ctx, { form: (word, reason) => `setsid: failed to execute ${word}: ${reason}\n` });
};

export const stdbufCommand = async (args, ctx) => {
  const parsed = parseOptions('stdbuf', args, { short: 'i:o:e:', long: { input: 'i:', output: 'o:', error: 'e:' }, stop: true, status: 125, usage: 'stdbuf OPTION... COMMAND' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const bad = parsed.flags.find(([flag, value]) => !/^(L|\d+[KMGTPE]?B?)$/i.test(value) || (flag === 'i' && /^l$/i.test(value)));
  if (bad) return failed(bad[0] === 'i' && /^l$/i.test(bad[1]) ? `stdbuf: line buffering stdin is meaningless\n${hint('stdbuf')}` : `stdbuf: invalid mode ${gnuQuote(bad[1])}\n`, 125);
  if (!parsed.operands.length) return failed(`stdbuf: missing operand\n${hint('stdbuf')}`, 125);
  if (!parsed.flags.length) return failed(`stdbuf: you must specify a buffering mode option\n${hint('stdbuf')}`, 125);
  return launch('stdbuf', parsed.operands, ctx, { form: (word, reason) => `stdbuf: failed to run command ${gnuQuote(word)}: ${reason}\n` });
};

const held = new Map();

const acquire = (path, limit, signal) => new Promise((resolve) => {
  const started = performance.now();
  const attempt = () => {
    if (!held.has(path)) {
      held.set(path, true);
      resolve(true);
    } else if (signal?.aborted || performance.now() - started >= limit) resolve(false);
    else setTimeout(attempt, 10);
  };
  attempt();
});

export const flockCommand = async (args, ctx) => {
  const command = args.indexOf('-c');
  const parsed = parseOptions('flock', args, { short: 'sxeunow:E:Fc:', long: { shared: 's', exclusive: 'x', unlock: 'u', nonblock: 'n', nb: 'n', timeout: 'w:', wait: 'w:', 'conflict-exit-code': 'E:', 'no-fork': 'F', close: 'o', verbose: 'verbose' }, stop: true, status: 64, usage: 'flock [options] <file>|<directory> <command> [<argument>...]' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const [file, ...rest] = parsed.operands;
  if (file === undefined) return failed(`flock: not enough arguments\n${hint('flock')}`, 64);
  if (!rest.length) return /^\d+$/.test(file) ? { stdout: '', stderr: '', exitCode: 0 } : failed(`flock: bad file descriptor: ${gnuQuote(file)}\n`, 64);
  const words = command !== -1 && (rest[0] === '-c' || rest[0] === '--command') ? ['sh', '-c', ...rest.slice(1)] : rest;
  const path = ctx.fs.resolvePath(ctx.cwd, file);
  if (!(await ctx.fs.exists(path))) {
    try {
      await ctx.fs.writeFile(path, '');
    } catch {
      return failed(`flock: cannot open lock file ${file}: No such file or directory\n`, 66);
    }
  }
  const shared = parsed.has('s');
  const limit = parsed.has('n') ? 0 : parsed.has('w') ? Number(parsed.get('w')) * 1000 : Infinity;
  if (!shared && !(await acquire(path, limit, ctx.signal))) return failed('', Number(parsed.get('E') ?? 1));
  try {
    return await launch('flock', words, ctx, { status: { 126: 69, 127: 69 }, form: (word, reason) => `flock: failed to execute ${word}: ${reason}\n` });
  } finally {
    if (!shared) held.delete(path);
  }
};

export const pagerCommand = (name) => async (args, ctx) => {
  const files = args.filter((arg, at) => arg === '-' || !(/^[-+]/.test(arg) || (args[at - 1] === '-n' && name === 'more')));
  if (!files.length && !ctx.stdin) return failed(name === 'less' ? 'Missing filename ("less --help" for help)\n' : `more: bad usage\nTry 'more --help' for more information.\n`);
  let text = '';
  let stderr = '';
  for (const file of files.length ? files : ['-']) {
    const read = file === '-' ? { bytes: stdinBytes(ctx.stdin) } : await fileBytes(file, ctx);
    if (read.error) {
      stderr += read.error === 'Is a directory' ? (name === 'less' ? `${file} is a directory\n` : `\n*** ${file}: directory ***\n\n`) : `${name === 'more' ? 'more: cannot open ' : ''}${file}: No such file or directory\n`;
      continue;
    }
    if (name === 'more' && files.length > 1) text += `::::::::::::::\n${file}\n::::::::::::::\n`;
    text += asStdin(read.bytes);
  }
  return bytesResult(text, { stderr, exitCode: stderr && name === 'more' ? 1 : 0 });
};
