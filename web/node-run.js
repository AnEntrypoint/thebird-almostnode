import { Runtime, moduleStack } from './engine/index.js';
import { extendFsShim } from './node-fs.js';
import { createScope, nativeSetTimeout, nextTick } from './node-activity.js';
import { consoleWriter, installStdio } from './node-stdio.js';
import { rmSync } from './shims/fs.js';
import { installBuiltins, patchProcess } from './node-builtins.js';
import { format, inspect, resetInspectDefaults } from './engine/shims/util.js';
import * as osShim from './engine/shims/os.js';
import { createTestModule, createTotals, findTestFiles, reportTests } from './node-test.js';
import { createChildProcess } from './node-child.js';
import { createWorkers } from './node-workers.js';
import { stdinBytes } from './shell-bytes.js';
import { hasProcess, signalProcess } from './shell-live.js';

export const NODE_VERSION = 'v20.0.0';
const NODE_PATH = '/usr/bin/node';
const GRACE_MS = 30;
const EXIT_PREFIX = 'Process exited with code';
const isExit = (error) => error instanceof Error && error.message.startsWith(EXIT_PREFIX);
globalThis.addEventListener?.('unhandledrejection', (event) => {
  if (isExit(event.reason)) event.preventDefault();
});
let evalCount = 0;
const TEST_VALUE_FLAGS = new Set(['--test-reporter', '--test-reporter-destination', '--test-concurrency', '--test-timeout', '--test-skip-pattern', '--test-shard']);

const tick = (ms) => new Promise((resolve) => nativeSetTimeout(resolve, ms));

const formatError = (error) => {
  if (!error || typeof error !== 'object' || !error.stack) return String(error);
  const lines = moduleStack(error.stack).split('\n').filter((line) => !/https?:\/\/[^\s)]*\/web\//.test(line));
  return lines.join('\n');
};

const printExpression = (code) => `const __value = eval(${JSON.stringify(code)}); if (__value !== undefined) console.log(typeof __value === 'string' ? __value : require('util').inspect(__value));`;

export const parseNodeArgs = (argv) => {
  const flags = { eval: null, print: false, version: false, check: false, script: null, rest: [], execArgv: argv, test: false, testFiles: [], testPatterns: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-v' || arg === '--version') flags.version = true;
    else if ((arg === '-c' || arg === '--check') && flags.script === null) flags.check = true;
    else if (arg === '--test') flags.test = true;
    else if (arg.startsWith('--test-name-pattern')) flags.testPatterns.push(arg.includes('=') ? arg.slice(arg.indexOf('=') + 1) : argv[++i]);
    else if (TEST_VALUE_FLAGS.has(arg)) i += 1;
    else if (flags.test && flags.eval === null && !arg.startsWith('-')) flags.testFiles.push(arg);
    else if ((arg === '-e' || arg === '--eval' || arg === '-p' || arg === '--print') && i + 1 < argv.length) {
      flags.eval = argv[++i];
      flags.print = arg === '-p' || arg === '--print';
    } else if (arg === '--') {
      flags.rest = argv.slice(i + 1);
      flags.execArgv = argv.slice(0, i);
      break;
    } else if (arg.startsWith('-') && flags.script === null) continue;
    else if (flags.eval !== null) {
      flags.rest = argv.slice(i);
      flags.execArgv = argv.slice(0, i);
      break;
    } else {
      flags.script = arg;
      flags.rest = argv.slice(i + 1);
      flags.execArgv = argv.slice(0, i);
      break;
    }
  }
  return flags;
};

const rejectionText = (reason) => {
  if (reason instanceof Error) return formatError(reason);
  const shown = typeof reason === 'string' ? reason : inspect(reason);
  return `[UnhandledPromiseRejection: This error originated either by throwing inside of an async function without a catch block, or by rejecting a promise which was not handled with .catch(). The promise rejected with the reason "${shown}".] {\n  code: 'ERR_UNHANDLED_REJECTION'\n}`;
};

const isModuleEntry = (vfs, file, source, execArgv) => {
  if (file.endsWith('.mjs') || execArgv.includes('--input-type=module')) return true;
  if (file.endsWith('.cjs')) return false;
  let text = source;
  try {
    text ??= vfs.readFileSync(file, 'utf8');
  } catch {
    return false;
  }
  return /^\s*(import\s*[\w{*'"]|export\s+[\w{*])/m.test(text);
};

const checkedChdir = (proc, fsShim) => {
  const move = proc.chdir.bind(proc);
  proc.chdir = (directory) => {
    const target = String(directory).startsWith('/') ? String(directory) : `${proc.cwd()}/${directory}`;
    let stat = null;
    try {
      stat = fsShim.statSync(target);
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
    if (!stat || !stat.isDirectory()) {
      const code = stat ? 'ENOTDIR' : 'ENOENT';
      const error = new Error(`${code}: ${stat ? 'not a directory' : 'no such file or directory'}, chdir ${proc.cwd()} -> '${directory}'`);
      Object.assign(error, { errno: stat ? -20 : -2, code, syscall: 'chdir', path: proc.cwd(), dest: String(directory) });
      throw error;
    }
    move(directory);
  };
};

const osFor = (env) => ({
  ...osShim,
  homedir: () => env().HOME || osShim.homedir(),
  tmpdir: () => (env().TMPDIR || env().TMP || env().TEMP || osShim.tmpdir()).replace(/(.)\/$/, '$1'),
});

const SIGNAL_NUMBERS = { SIGHUP: 1, SIGINT: 2, SIGQUIT: 3, SIGABRT: 6, SIGKILL: 9, SIGUSR1: 10, SIGUSR2: 12, SIGPIPE: 13, SIGALRM: 14, SIGTERM: 15, SIGCHLD: 17, SIGCONT: 18, SIGSTOP: 19, SIGTSTP: 20, SIGTTIN: 21, SIGTTOU: 22, SIGURG: 23, SIGWINCH: 28 };
const SIGNAL_NAMES = Object.fromEntries(Object.entries(SIGNAL_NUMBERS).map(([name, number]) => [number, name]));
const UNCATCHABLE = new Set(['SIGKILL', 'SIGSTOP']);
const IGNORED_BY_DEFAULT = new Set(['SIGCHLD', 'SIGCONT', 'SIGURG', 'SIGWINCH', 'SIGSTOP', 'SIGTSTP', 'SIGTTIN', 'SIGTTOU']);

export const runNodeProgram = async ({ vfs, file, source, argv = [file], execArgv = [], cwd, env, stdin = '', signal: outer, onChunk, keepAlive, testRun, exec, pid, ppid, control }) => {
  const killer = new AbortController();
  const signal = killer.signal;
  const forward = () => killer.abort();
  outer?.addEventListener('abort', forward, { once: true });
  if (outer?.aborted) killer.abort();
  let killedBy = null;
  const scope = createScope((error) => uncaught(error), { holds: Boolean(keepAlive) });
  let stdout = '';
  let stderr = '';
  let exitCode = null;
  let exiting = false;
  let exited = false;
  const out = (text) => {
    if (exited) return;
    stdout += text;
    onChunk?.('stdout', text);
  };
  const err = (text) => {
    if (exited) return;
    stderr += text;
    onChunk?.('stderr', text);
  };
  const tests = createTestModule({ out, formatError, run: testRun });
  const children = exec ? createChildProcess({ run: exec, cwd: () => proc.cwd(), env: () => proc.env, pid: () => proc.pid }) : null;
  const enterScope = (work) => {
    try {
      return scope.run(work);
    } catch (error) {
      uncaught(error);
    }
  };
  const workers = createWorkers({ enter: enterScope, cwd: () => proc.cwd(), env: () => proc.env, launch: (spec) => launchWorker({ vfs, exec, out, err, pid, ppid, cwd: proc.cwd(), ...spec }) });
  const runtime = new Runtime(vfs, {
    cwd,
    env,
    modules: { test: tests.module, os: osFor(() => proc.env), worker_threads: workers.module, ...(children ? { child_process: children.module } : {}) },
    onConsole: (method, values) => {
      print(method === 'error' || method === 'warn' ? 'stderr' : 'stdout', `${format(...values)}\n`);
    },
    onStdout: out,
    onStderr: err,
  });
  installBuiltins();
  const proc = runtime.getProcess();
  patchProcess(proc);
  proc.nextTick = nextTick;
  const closeFiles = extendFsShim(runtime.fsShim, { vfs, cwd: () => proc.cwd(), commands: vfs.commands });
  installStdio(proc, runtime.fsShim, { stdin, out, err });
  const print = consoleWriter(proc, { out, err });
  checkedChdir(proc, runtime.fsShim);
  let finish = () => {};
  let settling = false;
  const finished = new Promise((resolve) => {
    finish = resolve;
  });
  const codeNow = () => Number(proc.exitCode) & 255;
  const end = () => {
    if (exited) return;
    exitCode = codeNow();
    exited = true;
    finish();
  };
  let called = false;
  const leave = () => {
    if (!exiting) {
      exiting = true;
      proc.emit('exit', Number(proc.exitCode) || 0);
    }
    end();
  };
  const crash = (text) => {
    if (exited) return;
    err(text);
    proc.exitCode = 1;
    try {
      leave();
    } catch (error) {
      if (!isExit(error)) err(`${formatError(error)}\n`);
      end();
    }
  };
  proc.exit = (code) => {
    called = true;
    if (exited) {
      scope.release();
      throw new Error(`${EXIT_PREFIX} ${exitCode}`);
    }
    if (code !== undefined) proc.exitCode = code;
    leave();
    throw new Error(`${EXIT_PREFIX} ${exitCode}`);
  };
  proc.execPath = NODE_PATH;
  proc.argv = [NODE_PATH, ...argv];
  proc.execArgv = [...execArgv];
  resetInspectDefaults();
  proc.pid = pid ?? 1;
  proc.ppid = ppid ?? 1;
  const uncaught = (error) => {
    if (isExit(error)) return;
    if (proc.listenerCount('uncaughtException') > 0) {
      proc.emit('uncaughtException', error, 'uncaughtException');
      return;
    }
    crash(`${formatError(error)}\n`);
  };
  const rejected = (event) => {
    const { reason, promise } = event;
    if (!isExit(reason) && !scope.owning()) return;
    event.preventDefault();
    if (isExit(reason) || exited) return;
    enterScope(() => {
      if (proc.listenerCount('unhandledRejection') > 0) proc.emit('unhandledRejection', reason, promise);
      else if (proc.listenerCount('uncaughtException') > 0) proc.emit('uncaughtException', reason, 'unhandledRejection');
      else crash(`${rejectionText(reason)}\n`);
    });
  };
  globalThis.addEventListener?.('unhandledrejection', rejected);
  signal.addEventListener('abort', scope.dispose, { once: true });
  if (signal.aborted) scope.dispose();
  const deliver = (name) => {
    if (exitCode !== null || signal.aborted) return false;
    if (!UNCATCHABLE.has(name) && proc.listenerCount(name) > 0) {
      enterScope(() => proc.emit(name, name));
      return 'handled';
    }
    if (IGNORED_BY_DEFAULT.has(name)) return 'handled';
    killedBy = name;
    killer.abort();
    return 'terminated';
  };
  proc.kill = (target, name = 'SIGTERM') => {
    if (target != (target | 0)) throw Object.assign(new TypeError(`The "pid" argument must be of type number. Received ${typeof target === 'string' ? `type string ('${target}')` : String(target)}`), { code: 'ERR_INVALID_ARG_TYPE' });
    const named = name === 0 ? 0 : typeof name === 'number' ? SIGNAL_NAMES[name] : name;
    if (named === undefined || (named !== 0 && !Object.hasOwn(SIGNAL_NUMBERS, named))) throw Object.assign(new TypeError(`Unknown signal: ${name}`), { code: 'ERR_UNKNOWN_SIGNAL' });
    const id = Number(target);
    if (id === proc.pid) {
      if (named !== 0) Promise.resolve().then(() => deliver(named));
      return true;
    }
    if (!hasProcess(id)) throw Object.assign(new Error('kill ESRCH'), { errno: -3, code: 'ESRCH', syscall: 'kill' });
    if (named !== 0) signalProcess(id, named);
    return true;
  };
  const detach = control?.({ kill: deliver });
  try {
    scope.start(() => {
      try {
        const ran = source !== undefined ? runtime.execute(source, file) : runtime.runFile(file);
        if (ran.done) {
          settling = true;
          ran.done.then(() => {
            settling = false;
          }, (error) => {
            settling = false;
            uncaught(error);
          });
        }
      } catch (error) {
        uncaught(error);
      }
    }, { module: isModuleEntry(vfs, file, source, execArgv) });
    let quiet = 0;
    const stopped = new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
    const idle = () => scope.idle() && !keepAlive?.(scope) && !tests.busy() && !children?.busy() && !workers.busy() && !settling;
    while (exitCode === null && !signal?.aborted) {
      await Promise.race([finished, tick(GRACE_MS), stopped]);
      if (exitCode !== null) break;
      if (idle()) quiet += 1;
      else quiet = 0;
      if (quiet < 2) continue;
      if (scope.serving()) break;
      if (proc.listenerCount('beforeExit') === 0) break;
      enterScope(() => proc.emit('beforeExit', Number(proc.exitCode) || 0));
      await tick(0);
      if (exitCode !== null || idle()) break;
      quiet = 0;
    }
    if (exitCode === null && !signal?.aborted) {
      if (tests.used() && tests.finish() && !Number(proc.exitCode)) proc.exitCode = 1;
      try {
        if (scope.serving()) end();
        else leave();
      } catch (error) {
        uncaught(error);
        end();
      }
    }
  } finally {
    detach?.();
    outer?.removeEventListener('abort', forward);
    workers.stopAll();
    signal?.removeEventListener('abort', scope.dispose);
    if (signal?.aborted || called || !scope.serving() || keepAlive?.(scope)) scope.release();
    else scope.linger((error) => {
      scope.release();
      if (!isExit(error)) console.error(formatError(error));
    });
    scope.dispose();
    closeFiles();
    globalThis.removeEventListener?.('unhandledrejection', rejected);
  }
  if (killedBy) return { stdout, stderr, exitCode: 128 + (SIGNAL_NUMBERS[killedBy] ?? 15) };
  if (signal?.aborted) return { stdout, stderr: `${stderr}cancelled\n`, exitCode: 130 };
  return { stdout, stderr, exitCode: exitCode ?? 0 };
};

const launchWorker = ({ vfs, exec, out, err, pid, ppid, cwd, file, source, argv, env, context, online, error: failed, exit }) => {
  let done = false;
  let settling = false;
  const scope = createScope((problem) => fail(problem));
  const enter = (work) => {
    try {
      return scope.run(work);
    } catch (problem) {
      fail(problem);
    }
  };
  context.parentPort.enterWith = enter;
  const children = exec ? createChildProcess({ run: exec, cwd: () => proc.cwd(), env: () => proc.env, pid: () => proc.pid }) : null;
  const nested = createWorkers({ enter, context, cwd: () => proc.cwd(), env: () => proc.env, launch: (spec) => launchWorker({ vfs, exec, out, err, pid, ppid, cwd: proc.cwd(), ...spec }) });
  const runtime = new Runtime(vfs, {
    cwd,
    env,
    modules: { os: osFor(() => proc.env), worker_threads: nested.module, ...(children ? { child_process: children.module } : {}) },
    onConsole: (method, values) => {
      print(method === 'error' || method === 'warn' ? 'stderr' : 'stdout', `${format(...values)}\n`);
    },
    onStdout: out,
    onStderr: err,
  });
  installBuiltins();
  const proc = runtime.getProcess();
  patchProcess(proc);
  proc.nextTick = nextTick;
  const closeFiles = extendFsShim(runtime.fsShim, { vfs, cwd: () => proc.cwd(), commands: vfs.commands });
  installStdio(proc, runtime.fsShim, { stdin: '', out, err });
  const print = consoleWriter(proc, { out, err });
  checkedChdir(proc, runtime.fsShim);
  proc.execPath = NODE_PATH;
  proc.argv = [NODE_PATH, file, ...argv];
  proc.pid = pid ?? 1;
  proc.ppid = ppid ?? 1;
  const finish = (code) => {
    if (done) return;
    done = true;
    try {
      proc.emit('exit', code);
    } catch (problem) {
      if (!isExit(problem)) err(`${formatError(problem)}\n`);
    }
    nested.stopAll();
    globalThis.removeEventListener?.('unhandledrejection', rejected);
    scope.dispose();
    closeFiles();
    exit(code);
  };
  const fail = (problem) => {
    if (isExit(problem) || done) return;
    if (proc.listenerCount('uncaughtException') > 0) {
      proc.emit('uncaughtException', problem, 'uncaughtException');
      return;
    }
    failed(problem);
    finish(1);
  };
  const rejected = (event) => {
    if (done || isExit(event.reason) || !scope.owning()) return;
    event.preventDefault();
    fail(event.reason);
  };
  globalThis.addEventListener?.('unhandledrejection', rejected);
  proc.exit = (code) => {
    const value = Number(code ?? proc.exitCode) || 0;
    finish(value);
    throw new Error(`${EXIT_PREFIX} ${value}`);
  };
  enter(() => {
    online();
    const ran = source !== null ? runtime.evaluate(source, file, true) : runtime.runFile(file);
    if (ran?.done) {
      settling = true;
      ran.done.then(() => {
        settling = false;
      }, (problem) => {
        settling = false;
        fail(problem);
      });
    }
  });
  (async () => {
    let quiet = 0;
    while (!done) {
      await tick(GRACE_MS);
      if (done) break;
      if (scope.idle() && !context.parentPort.holding() && !nested.busy() && !children?.busy() && !settling) quiet += 1;
      else quiet = 0;
      if (quiet >= 2) finish(Number(proc.exitCode) || 0);
    }
  })();
  return { terminate: () => finish(1) };
};

const checkSyntax = (vfs, path, cwd) => {
  try {
    new Runtime(vfs, { cwd }).check(path);
    return { stdout: '', stderr: '', exitCode: 0 };
  } catch (error) {
    return { stdout: '', stderr: `${formatError(error)}\n`, exitCode: 1 };
  }
};

export const runNode = async ({ vfs, argv, cwd, env, stdin, signal, onChunk, keepAlive, exec, pid, ppid, control }) => {
  const flags = parseNodeArgs(argv);
  if (flags.version) return { stdout: `${NODE_VERSION}\n`, stderr: '', exitCode: 0 };
  if (flags.test && flags.eval === null) return runTests({ vfs, cwd, env, signal, onChunk, keepAlive, exec, pid, ppid, files: flags.testFiles, patterns: flags.testPatterns });
  if (flags.eval !== null) {
    const file = `${cwd}/.thebird-eval-${evalCount++}.js`;
    const source = flags.print ? printExpression(flags.eval) : flags.eval;
    try {
      return await runNodeProgram({ vfs, file, source, argv: flags.rest, execArgv: flags.execArgv, cwd, env, stdin, signal, onChunk, keepAlive, exec, pid, ppid, control });
    } finally {
      rmSync(file, { force: true });
    }
  }
  if (flags.script !== null) {
    const path = flags.script.startsWith('/') ? flags.script : `${cwd}/${flags.script}`.replace(/\/+/g, '/');
    if (!vfs.existsSync(path)) return { stdout: '', stderr: `Error: Cannot find module '${path}'\n`, exitCode: 1 };
    if (flags.check) return checkSyntax(vfs, path, cwd);
    return runNodeProgram({ vfs, file: path, argv: [path, ...flags.rest], execArgv: flags.execArgv, cwd, env, stdin, signal, onChunk, keepAlive, exec, pid, ppid, control });
  }
  const program = typeof stdin === 'function' ? stdin() : stdin;
  if (program) {
    const file = `${cwd}/.thebird-stdin-${evalCount++}.js`;
    try {
      return await runNodeProgram({ vfs, file, source: new TextDecoder().decode(stdinBytes(program)), argv: [], execArgv: flags.execArgv, cwd, env, signal, onChunk, keepAlive, exec, pid, ppid, control });
    } finally {
      rmSync(file, { force: true });
    }
  }
  return { stdout: '', stderr: 'node: the interactive REPL is not available; pass a script, -e <code> or -p <code>\n', exitCode: 1 };
};

const absolute = (cwd, path) => (path.startsWith('/') ? path : `${cwd}/${path}`).replace(/\/+/g, '/').replace(/(.)\/$/, '$1');

const runTests = async ({ vfs, cwd, env, signal, onChunk, keepAlive, exec, pid, ppid, files, patterns }) => {
  let stdout = '';
  let stderr = '';
  const out = (text) => {
    stdout += text;
    onChunk?.('stdout', text);
  };
  const targets = [];
  for (const entry of files.length ? files : [cwd]) {
    const path = absolute(cwd, entry);
    if (!vfs.existsSync(path)) return { stdout, stderr: `Could not find '${path}'\n`, exitCode: 1 };
    if (vfs.statSync(path).isDirectory()) targets.push(...findTestFiles(vfs, path));
    else targets.push(path);
  }
  const totals = createTotals();
  for (const file of targets) {
    if (signal?.aborted) break;
    const failedBefore = totals.fail;
    const result = await runNodeProgram({ vfs, file, argv: [file], cwd, env, signal, onChunk, keepAlive, exec, pid, ppid, testRun: { totals, patterns } });
    stdout += result.stdout;
    stderr += result.stderr;
    if (result.exitCode !== 0 && totals.fail === failedBefore) {
      const line = `✖ ${file.startsWith(`${cwd}/`) ? file.slice(cwd.length + 1) : file}\n  'test failed'\n`;
      totals.tests += 1;
      totals.fail += 1;
      totals.failures.push(line);
      out(line);
    }
  }
  if (signal?.aborted) return { stdout, stderr: `${stderr}cancelled\n`, exitCode: 130 };
  reportTests(totals, out);
  return { stdout, stderr, exitCode: totals.fail > 0 ? 1 : 0 };
};
