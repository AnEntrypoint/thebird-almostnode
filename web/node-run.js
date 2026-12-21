import { Runtime, moduleStack } from './engine/index.js';
import { extendFsShim } from './node-fs.js';
import { createScope, nativeSetTimeout } from './node-activity.js';
import { rmSync } from './shims/fs.js';
import { installBuiltins, patchProcess } from './node-builtins.js';
import { format } from './engine/shims/util.js';
import * as osShim from './engine/shims/os.js';
import { createTestModule, createTotals, findTestFiles, reportTests } from './node-test.js';
import { createChildProcess } from './node-child.js';
import { createWorkers } from './node-workers.js';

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
  const flags = { eval: null, print: false, version: false, check: false, script: null, rest: [], test: false, testFiles: [], testPatterns: [] };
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
      break;
    } else if (arg.startsWith('-') && flags.script === null) continue;
    else if (flags.eval !== null) {
      flags.rest = argv.slice(i);
      break;
    } else {
      flags.script = arg;
      flags.rest = argv.slice(i + 1);
      break;
    }
  }
  return flags;
};

const encodingOf = (options) => (typeof options === 'string' ? options : options?.encoding) ?? null;

const installStdin = (proc, fsShim, text) => {
  const stream = proc.stdin;
  let encoding = null;
  let scheduled = false;
  const payload = () => (encoding ? text : globalThis.Buffer.from(text));
  const deliver = () => {
    if (text !== '') stream.emit('data', payload());
    stream.emit('end');
    stream.emit('close');
  };
  const arm = () => {
    if (scheduled) return;
    scheduled = true;
    setTimeout(deliver, 0);
  };
  const on = stream.on.bind(stream);
  const FLOWING = new Set(['data', 'readable', 'end', 'close']);
  const listen = (event, listener) => {
    on(event, listener);
    if (FLOWING.has(event)) arm();
    return stream;
  };
  stream.on = listen;
  stream.addListener = listen;
  stream.once = (event, listener) => {
    const wrapped = (...args) => {
      stream.removeListener(event, wrapped);
      listener(...args);
    };
    return listen(event, wrapped);
  };
  stream.setEncoding = (name) => {
    encoding = name ?? 'utf8';
    return stream;
  };
  stream.resume = () => {
    arm();
    return stream;
  };
  stream[Symbol.asyncIterator] = async function* () {
    if (text !== '') yield payload();
  };
  const read = fsShim.readFileSync.bind(fsShim);
  fsShim.readFileSync = (target, options) => {
    if (target !== 0 && target !== '/dev/stdin') return read(target, options);
    return encodingOf(options) ? text : globalThis.Buffer.from(text);
  };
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

const SIGNAL_NUMBERS = { SIGHUP: 1, SIGINT: 2, SIGQUIT: 3, SIGKILL: 9, SIGUSR1: 10, SIGUSR2: 12, SIGPIPE: 13, SIGALRM: 14, SIGTERM: 15 };
const UNCATCHABLE = new Set(['SIGKILL', 'SIGSTOP']);

export const runNodeProgram = async ({ vfs, file, source, argv = [file], cwd, env, stdin = '', signal: outer, onChunk, keepAlive, testRun, exec, pid, control }) => {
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
  const children = exec ? createChildProcess({ run: exec, cwd: () => proc.cwd(), env: () => proc.env }) : null;
  const enterScope = (work) => {
    try {
      return scope.run(work);
    } catch (error) {
      uncaught(error);
    }
  };
  const workers = createWorkers({ enter: enterScope, cwd: () => proc.cwd(), env: () => proc.env, launch: (spec) => launchWorker({ vfs, exec, out, err, pid, cwd: proc.cwd(), ...spec }) });
  const runtime = new Runtime(vfs, {
    cwd,
    env,
    modules: { test: tests.module, os: osFor(() => proc.env), worker_threads: workers.module, ...(children ? { child_process: children.module } : {}) },
    onConsole: (method, values) => {
      const line = `${format(...values)}\n`;
      if (method === 'error' || method === 'warn') err(line);
      else out(line);
    },
    onStdout: out,
    onStderr: err,
  });
  installBuiltins();
  const proc = runtime.getProcess();
  patchProcess(proc);
  extendFsShim(runtime.fsShim, vfs, () => proc.cwd());
  checkedChdir(proc, runtime.fsShim);
  let finish = () => {};
  let settling = false;
  const finished = new Promise((resolve) => {
    finish = resolve;
  });
  proc.exit = (code) => {
    if (exitCode === null) {
      exitCode = Number(code ?? proc.exitCode) || 0;
      try {
        proc.emit('exit', exitCode);
      } finally {
        exited = true;
        finish();
      }
    } else if (exited) return;
    throw new Error(`${EXIT_PREFIX} ${exitCode}`);
  };
  proc.execPath = NODE_PATH;
  proc.argv = [NODE_PATH, ...argv];
  proc.pid = pid ?? 1;
  proc.ppid = pid ? 1 : 0;
  installStdin(proc, runtime.fsShim, stdin);
  const uncaught = (error) => {
    if (isExit(error)) return;
    if (proc.listenerCount('uncaughtException') > 0) {
      proc.emit('uncaughtException', error, 'uncaughtException');
      return;
    }
    err(`${formatError(error)}\n`);
    if (exitCode === null) exitCode = 1;
    finish();
  };
  const rejected = (event) => {
    const reason = event.reason;
    if (isExit(reason)) {
      event.preventDefault();
      return;
    }
    event.preventDefault();
    err(`Uncaught ${formatError(reason)}\n`);
    if (exitCode === null) exitCode = 1;
    finish();
  };
  globalThis.addEventListener?.('unhandledrejection', rejected);
  signal.addEventListener('abort', scope.dispose, { once: true });
  if (signal.aborted) scope.dispose();
  const detach = control?.({
    kill: (name) => {
      if (exitCode !== null || signal.aborted) return false;
      if (!UNCATCHABLE.has(name) && proc.listenerCount(name) > 0) {
        enterScope(() => proc.emit(name, name));
        return 'handled';
      }
      killedBy = name;
      killer.abort();
      return 'terminated';
    },
  });
  try {
    scope.run(() => {
      try {
        const ran = source !== undefined ? runtime.execute(source, file) : runtime.runFile(file);
        if (ran.done) {
          settling = true;
          ran.done.then(() => {
            settling = false;
          }, (error) => {
            settling = false;
            if (isExit(error)) return;
            err(`${formatError(error)}\n`);
            if (exitCode === null) exitCode = 1;
            finish();
          });
        }
      } catch (error) {
        if (isExit(error)) return;
        err(`${formatError(error)}\n`);
        if (exitCode === null) exitCode = 1;
        finish();
      }
    });
    let quiet = 0;
    const idle = () => scope.idle() && !keepAlive?.(scope) && !tests.busy() && !children?.busy() && !workers.busy() && !settling;
    while (exitCode === null && !signal?.aborted) {
      await Promise.race([finished, tick(GRACE_MS)]);
      if (exitCode !== null) break;
      if (idle()) quiet += 1;
      else quiet = 0;
      if (quiet < 2) continue;
      if (proc.listenerCount('beforeExit') === 0) break;
      enterScope(() => proc.emit('beforeExit', Number(proc.exitCode) || 0));
      await tick(0);
      if (exitCode !== null || idle()) break;
      quiet = 0;
    }
    if (exitCode === null && !signal?.aborted) {
      if (tests.used() && tests.finish() && !Number(proc.exitCode)) proc.exitCode = 1;
      exitCode = Number(proc.exitCode) || 0;
      try {
        proc.emit('exit', exitCode);
      } catch (error) {
        if (!isExit(error)) err(`${formatError(error)}\n`);
      }
    }
  } finally {
    detach?.();
    outer?.removeEventListener('abort', forward);
    workers.stopAll();
    signal?.removeEventListener('abort', scope.dispose);
    if (signal?.aborted || keepAlive?.(scope)) scope.release();
    scope.dispose();
    globalThis.removeEventListener?.('unhandledrejection', rejected);
  }
  if (killedBy) return { stdout, stderr, exitCode: 128 + (SIGNAL_NUMBERS[killedBy] ?? 15) };
  if (signal?.aborted) return { stdout, stderr: `${stderr}cancelled\n`, exitCode: 130 };
  return { stdout, stderr, exitCode: exitCode ?? 0 };
};

const launchWorker = ({ vfs, exec, out, err, pid, cwd, file, source, argv, env, context, online, error: failed, exit }) => {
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
  const children = exec ? createChildProcess({ run: exec, cwd: () => proc.cwd(), env: () => proc.env }) : null;
  const nested = createWorkers({ enter, context, cwd: () => proc.cwd(), env: () => proc.env, launch: (spec) => launchWorker({ vfs, exec, out, err, pid, cwd: proc.cwd(), ...spec }) });
  const runtime = new Runtime(vfs, {
    cwd,
    env,
    modules: { os: osFor(() => proc.env), worker_threads: nested.module, ...(children ? { child_process: children.module } : {}) },
    onConsole: (method, values) => {
      const line = `${format(...values)}\n`;
      if (method === 'error' || method === 'warn') err(line);
      else out(line);
    },
    onStdout: out,
    onStderr: err,
  });
  installBuiltins();
  const proc = runtime.getProcess();
  patchProcess(proc);
  extendFsShim(runtime.fsShim, vfs, () => proc.cwd());
  checkedChdir(proc, runtime.fsShim);
  proc.execPath = NODE_PATH;
  proc.argv = [NODE_PATH, file, ...argv];
  proc.pid = pid ?? 1;
  proc.ppid = pid ? 1 : 0;
  installStdin(proc, runtime.fsShim, '');
  const finish = (code) => {
    if (done) return;
    done = true;
    try {
      proc.emit('exit', code);
    } catch (problem) {
      if (!isExit(problem)) err(`${formatError(problem)}\n`);
    }
    nested.stopAll();
    scope.dispose();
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

export const runNode = async ({ vfs, argv, cwd, env, stdin, signal, onChunk, keepAlive, exec, pid, control }) => {
  const flags = parseNodeArgs(argv);
  if (flags.version) return { stdout: `${NODE_VERSION}\n`, stderr: '', exitCode: 0 };
  if (flags.test && flags.eval === null) return runTests({ vfs, cwd, env, signal, onChunk, keepAlive, exec, pid, files: flags.testFiles, patterns: flags.testPatterns });
  if (flags.eval !== null) {
    const file = `${cwd}/.thebird-eval-${evalCount++}.js`;
    const source = flags.print ? printExpression(flags.eval) : flags.eval;
    try {
      return await runNodeProgram({ vfs, file, source, argv: flags.rest, cwd, env, stdin, signal, onChunk, keepAlive, exec, pid, control });
    } finally {
      rmSync(file, { force: true });
    }
  }
  if (flags.script !== null) {
    const path = flags.script.startsWith('/') ? flags.script : `${cwd}/${flags.script}`.replace(/\/+/g, '/');
    if (!vfs.existsSync(path)) return { stdout: '', stderr: `Error: Cannot find module '${path}'\n`, exitCode: 1 };
    if (flags.check) return checkSyntax(vfs, path, cwd);
    return runNodeProgram({ vfs, file: path, argv: [path, ...flags.rest], cwd, env, stdin, signal, onChunk, keepAlive, exec, pid, control });
  }
  if (stdin) {
    const file = `${cwd}/.thebird-stdin-${evalCount++}.js`;
    try {
      return await runNodeProgram({ vfs, file, source: stdin, argv: [], cwd, env, signal, onChunk, keepAlive, exec, pid, control });
    } finally {
      rmSync(file, { force: true });
    }
  }
  return { stdout: '', stderr: 'node: the interactive REPL is not available; pass a script, -e <code> or -p <code>\n', exitCode: 1 };
};

const absolute = (cwd, path) => (path.startsWith('/') ? path : `${cwd}/${path}`).replace(/\/+/g, '/').replace(/(.)\/$/, '$1');

const runTests = async ({ vfs, cwd, env, signal, onChunk, keepAlive, exec, pid, files, patterns }) => {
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
    const result = await runNodeProgram({ vfs, file, argv: [file], cwd, env, signal, onChunk, keepAlive, exec, pid, testRun: { totals, patterns } });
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
