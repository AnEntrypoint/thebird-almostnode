import { durationMs, failed, parseOptions } from './shell-options.js';
import { JOB_PID_VARIABLE } from './shell-jobs.js';
import { PARENT_PID, PROCESS_GROUP, nextPid, processControl, registerProcess } from './shell-live.js';
import { SHELL_PID, SHELL_PPID, openShell } from './shell-process.js';
import { signalNumber } from './shell-trap.js';
import { childInput, inputText, isInputPath } from './shell-stdin.js';
import { MISSING, look } from './shell-paths.js';
import { passedReader } from './shell-reader.js';
import { withoutAborted } from './shell-errors.js';

export const JUST_BASH_VERSION = '3.6.5';

const GRACE_MS = 250;
const HARD_STOP_MS = GRACE_MS * 4;
const YIELD_EVERY = 64;
const STOPPED = { stdout: '', stderr: '', exitCode: 124 };
const INTERNAL = /^__thebird_/;
const NEVER = new Promise(() => {});
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const after = (ms, value) => new Promise((resolve) => setTimeout(resolve, ms, value));

export const SETTLE_MS = 2000;

const MAX_TIMER_MS = 2147483647;

export const createRun = (signal) => {
  const live = new Map();
  const waiters = new Set();
  let next = 0;
  const run = { signal: undefined, children: undefined, aborted: false, stopped: null, hardStop: NEVER, noops: 0, cancelled: 0, release() {}, live };
  const report = () => ({ settled: live.size === 0, running: [...live.values()] });
  run.track = (name, work) => {
    const id = next++;
    live.set(id, name);
    const clear = () => {
      live.delete(id);
      for (const check of [...waiters]) check();
    };
    work.then(clear, clear);
    return work;
  };
  run.settle = (ms = SETTLE_MS) => new Promise((resolve) => {
    if (live.size === 0) return resolve(report());
    const check = () => {
      if (live.size > 0) return;
      clearTimeout(timer);
      waiters.delete(check);
      resolve(report());
    };
    const timer = setTimeout(() => {
      waiters.delete(check);
      resolve(report());
    }, ms);
    waiters.add(check);
  });
  run.wake = new Set();
  run.sleep = (ms, stop) => new Promise((resolve) => {
    if (run.aborted || stop?.aborted) return resolve();
    const wake = () => {
      clearTimeout(timer);
      run.wake.delete(wake);
      stop?.removeEventListener('abort', wake);
      resolve();
    };
    const timer = setTimeout(wake, Math.min(ms, MAX_TIMER_MS));
    run.wake.add(wake);
    stop?.addEventListener('abort', wake, { once: true });
  });
  if (!signal) return run;
  const interpreter = new AbortController();
  const children = new AbortController();
  run.signal = interpreter.signal;
  run.children = children.signal;
  let stop;
  run.stopped = new Promise((resolve) => {
    stop = () => {
      if (run.aborted) return;
      run.aborted = true;
      run.cancelled = live.size;
      for (const wake of [...run.wake]) wake();
      children.abort();
      resolve(STOPPED);
      setTimeout(() => interpreter.abort(), GRACE_MS);
    };
  });
  run.hardStop = run.stopped.then(() => after(HARD_STOP_MS, STOPPED));
  run.release = () => signal.removeEventListener('abort', stop);
  if (signal.aborted) stop();
  else signal.addEventListener('abort', stop, { once: true });
  return run;
};

export const abortGate = (run) => (name, execute) => async (args, ctx) => {
  if (!run.stopped) return execute(args, ctx);
  if (run.aborted) {
    if (++run.noops % YIELD_EVERY === 0) await tick();
    return STOPPED;
  }
  return Promise.race([run.track(name, (async () => execute(args, ctx))()), run.stopped]);
};

const encoder = new TextEncoder();
const outputBytes = (text, bytes) => (bytes ? text.length : encoder.encode(text).length);

export const sanitizedAccounting = (name, execute) => async (args, ctx) => {
  const result = await execute(args, ctx);
  const counted = result?.internalOutputAccounting;
  if (!counted) return result;
  const stdout = Math.min(counted.stdout ?? 0, outputBytes(result.stdout ?? '', result.stdoutKind === 'bytes' || result.stdoutEncoding === 'binary'));
  const stderr = Math.min(counted.stderr ?? 0, outputBytes(result.stderr ?? '', false));
  if (stdout === counted.stdout && stderr === counted.stderr) return result;
  return { ...result, internalOutputAccounting: { stdout, stderr } };
};

export const sleepCommand = (run) => async (args, ctx) => {
  const parsed = parseOptions('sleep', args, { usage: 'sleep NUMBER[SUFFIX]...' });
  if (parsed.help ?? parsed.failure) return parsed.help ?? parsed.failure;
  const refuse = (message) => failed(`${message}Try 'sleep --help' for more information.\n`);
  if (!parsed.operands.length) return refuse('sleep: missing operand\n');
  const bad = parsed.operands.filter((operand) => durationMs(operand) === null);
  if (bad.length) return refuse(bad.map((operand) => `sleep: invalid time interval '${operand}'\n`).join(''));
  const ms = parsed.operands.reduce((sum, operand) => sum + durationMs(operand), 0);
  const group = ctx?.env?.get(PROCESS_GROUP);
  if (!group) {
    await run.sleep(ms, ctx?.signal);
    return { stdout: '', stderr: '', exitCode: 0 };
  }
  const controller = new AbortController();
  let stoppedBy = null;
  const release = registerProcess(`g${group}`, {
    kill: (name) => {
      stoppedBy = signalNumber(name);
      controller.abort();
      return 'terminated';
    },
  });
  try {
    await run.sleep(ms, ctx.signal ? AbortSignal.any([ctx.signal, controller.signal]) : controller.signal);
  } finally {
    release();
  }
  return { stdout: '', stderr: '', exitCode: stoppedBy === null ? 0 : 128 + stoppedBy };
};

const WRITES = ['writeFile', 'appendFile', 'mkdir', 'rm', 'cp', 'mv', 'chmod', 'symlink', 'link', 'utimes', 'lutimes'];

export const commandSignal = (run, ctx) => (ctx?.signal ? AbortSignal.any([run.children, ctx.signal]) : run.children);

export const writeGate = (adapter, run) => {
  for (const name of WRITES) {
    const write = adapter[name].bind(adapter);
    adapter[name] = async (...args) => (run.aborted ? undefined : write(...args));
  }
  return adapter;
};

const VFS_WRITES = new Set(['writeFileSync', 'mkdirSync', 'unlinkSync', 'rmdirSync', 'renameSync', 'copyFileSync', 'symlinkSync', 'linkSync', 'chmodSync', 'utimesSync', 'lutimesSync', 'appendFileSync']);

export const gateVfs = (vfs, run, commands) => new Proxy(vfs, {
  get(target, key) {
    if (key === 'stopped') return () => run.aborted;
    if (key === 'commands') return commands;
    const value = target[key];
    if (typeof value !== 'function') return value;
    if (VFS_WRITES.has(key)) return (...args) => (run.aborted ? undefined : value.apply(target, args));
    return value.bind(target);
  },
});

const SELF_VERSIONED = new Set(['node', 'npm', 'npx', 'qjs', 'git', 'python3', 'pip', 'gm', 'sqlite3', 'echo', 'printf', 'which']);
const COREUTILS = 'b2sum base32 base64 basename basenc cat chmod chown cksum comm cp csplit cut date dd df dirname du env expand expr factor fmt fold head hostid id install join link ln ls md5sum mkdir mkfifo mktemp mv nice nl nohup nproc numfmt od paste pathchk pr printenv ptx readlink realpath rm rmdir seq sha1sum sha224sum sha256sum sha384sum sha512sum shred shuf sleep sort split stat stdbuf sum sync tac tail tee timeout touch tr truncate tsort tty uname unexpand uniq unlink uptime users vdir wc who whoami yes'.split(' ');
const GNU_VERSIONS = {
  ...Object.fromEntries(COREUTILS.map((name) => [name, `${name} (GNU coreutils) 9.4`])),
  bash: 'GNU bash, version 5.1.0(1)-release (x86_64-pc-linux-gnu)',
  cmp: 'cmp (GNU diffutils) 3.10',
  diff: 'diff (GNU diffutils) 3.10',
  find: 'find (GNU findutils) 4.9.0',
  grep: 'grep (GNU grep) 3.11',
  gzip: 'gzip 1.12',
  patch: 'GNU patch 2.7.6',
  sed: 'sed (GNU sed) 4.9',
  tar: 'tar (GNU tar) 1.35',
  xargs: 'xargs (GNU findutils) 4.9.0',
};
const VERSION_FLAGS = { rg: ['--version', '-V'], grep: ['--version', '-V'] };

export const versionProbe = (version = JUST_BASH_VERSION) => (name, execute) => {
  if (SELF_VERSIONED.has(name)) return execute;
  const flags = VERSION_FLAGS[name] ?? ['--version'];
  return (args, ctx) => (args.length === 1 && flags.includes(args[0]) ? { stdout: `${Object.hasOwn(GNU_VERSIONS, name) ? `${GNU_VERSIONS[name]}\n` : ''}${name} (in-page shell, just-bash ${version})\n`, stderr: '', exitCode: 0 } : execute(args, ctx));
};

const SHELLS = new Set(['bash', 'sh']);
const PASSED_THROUGH = new Set(['--help', '--version']);
const IGNORED_LETTERS = new Set(['i', 'l', 'r', 'D']);
const IGNORED_LONG = new Set(['--login', '--norc', '--noprofile', '--noediting', '--restricted', '--debugger', '--dump-strings']);
const VALUED_LONG = new Set(['--rcfile', '--init-file']);
const LONG_SETS = { '--posix': ['-o', 'posix'], '--verbose': ['-v'] };
const SOURCE_VARIABLE = '__thebird_source';
const shellWord = (text) => `'${String(text).replaceAll("'", "'\\''")}'`;

const NO_INPUT = { input: { stdin: '' } };
const fromInput = ({ internalStdinConsumed, ...result }) => result;

const signalled = (outcome, number) => ({ stdout: outcome.stdout ?? '', stderr: withoutAborted(outcome.stderr ?? ''), exitCode: 128 + number });

const runScript = async (run, text, zero, operands, ctx, { source = '', input = childInput(ctx), inline = false } = {}) => {
  const pid = Number(ctx.env.get(JOB_PID_VARIABLE)) || nextPid();
  const ppid = Number(ctx.env.get(PARENT_PID) ?? ctx.env.get(SHELL_PID)) || 1;
  const env = { ...(ctx.exportedEnv ?? {}), ...passedReader(ctx), [SOURCE_VARIABLE]: source, [SHELL_PID]: String(pid), [SHELL_PPID]: String(ppid), 0: zero, '#': String(operands.length), '@': operands.join(' '), '*': operands.join(' ') };
  operands.forEach((operand, at) => {
    env[String(at + 1)] = operand;
  });
  const opened = openShell({ name: zero, inline, pid, ppid, attach: processControl(ctx, pid) });
  try {
    const signal = ctx.signal ? AbortSignal.any([ctx.signal, opened.signal]) : opened.signal;
    const outcome = await run(text, { env, replaceEnv: true, cwd: ctx.cwd, ...input, signal, shell: opened.shell });
    return opened.killed() === null ? outcome : signalled(outcome, opened.killed());
  } catch (error) {
    if (opened.killed() === null) throw error;
    return signalled(error, opened.killed());
  } finally {
    opened.close();
  }
};

export const shellOptions = (run) => (name, execute) => {
  if (!SHELLS.has(name)) return execute;
  return async (args, ctx) => {
    if (PASSED_THROUGH.has(args[0])) return execute(args, ctx);
    const sets = [];
    const shopts = [];
    let command = false;
    let fromStdin = false;
    let at = 0;
    for (; at < args.length; at++) {
      const arg = args[at];
      if (arg === '--' || arg === '-') {
        at++;
        break;
      }
      if (IGNORED_LONG.has(arg)) continue;
      if (VALUED_LONG.has(arg)) {
        at++;
        continue;
      }
      if (LONG_SETS[arg]) {
        sets.push(...LONG_SETS[arg]);
        continue;
      }
      if (!/^[-+][A-Za-z]+$/.test(arg)) break;
      const sign = arg[0];
      for (const letter of arg.slice(1)) {
        if (letter === 'c' && sign === '-') command = true;
        else if (letter === 's' && sign === '-') fromStdin = true;
        else if (IGNORED_LETTERS.has(letter)) continue;
        else if (letter === 'o' && at + 1 < args.length) sets.push(`${sign}o`, args[++at]);
        else if (letter === 'O' && at + 1 < args.length) shopts.push(`shopt ${sign === '-' ? '-s' : '-u'} ${shellWord(args[++at])}`);
        else sets.push(`${sign}${letter}`);
      }
    }
    const operands = args.slice(at);
    const prefix = [...(sets.length ? [`set ${sets.map(shellWord).join(' ')}`] : []), ...shopts].map((line) => `${line}; `).join('');
    if (command) {
      if (operands.length === 0) return { stdout: '', stderr: `${name}: -c: option requires an argument\n`, exitCode: 2 };
      return runScript(run, `${prefix}${operands[0]}`, operands[1] ?? name, operands.slice(2), ctx, { inline: true });
    }
    if (fromStdin || operands.length === 0) {
      const text = inputText(ctx.stdin);
      if (!prefix && !fromStdin && !text.trim()) return { stdout: '', stderr: '', exitCode: 0 };
      return fromInput(await runScript(run, `${prefix}${text}`, name, operands, ctx, NO_INPUT));
    }
    if (isInputPath(operands[0])) return fromInput(await runScript(run, `${prefix}${inputText(ctx.stdin)}`, operands[0], operands.slice(1), ctx, NO_INPUT));
    const { path, info, reason } = await look(ctx, operands[0]);
    if (!info) return { stdout: '', stderr: `${name}: ${operands[0]}: ${reason}\n`, exitCode: reason === MISSING ? 127 : 126 };
    const text = await ctx.fs.readFile(path).catch(() => null);
    if (text === null) return { stdout: '', stderr: `${name}: ${operands[0]}: Is a directory\n`, exitCode: 126 };
    return runScript(run, `${prefix}${text}`, operands[0], operands.slice(1), ctx, { source: operands[0] });
  };
};

const OWN_VARIABLE = /^__thebird_[^=\n]*=.*\n/gm;

const withoutOwnVariables = (execute) => async (args, ctx) => {
  const result = await execute(args, ctx);
  return typeof result?.stdout === 'string' ? { ...result, stdout: result.stdout.replace(OWN_VARIABLE, '') } : result;
};

export const envExports = (name, execute) => {
  if (name === 'printenv') return withoutOwnVariables(execute);
  return execute;
};

export const wrapCommands = (bash, wrappers) => {
  for (const [name, command] of [...bash.commands]) {
    if (INTERNAL.test(name)) continue;
    bash.commands.set(name, { ...command, execute: wrappers.reduce((inner, wrap) => wrap(name, inner), command.execute.bind(command)) });
  }
};
