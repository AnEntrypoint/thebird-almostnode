import { Runtime } from './engine/index.js';
import { NODE_VERSION } from './engine/node-version.js';
import { setArrow } from './engine/stack-frames.js';
import { captureOf } from './engine/shims/process.js';
import { extendFsShim } from './node-fs.js';
import { createScope, nativeSetTimeout, nextTick } from './node-activity.js';
import { enterGlobals, shareGlobals } from './node-globals.js';
import { consoleWriter, installStdio } from './node-stdio.js';
import { installBuiltins } from './node-builtins.js';
import { format, resetInspectDefaults } from './engine/shims/util.js';
import * as osShim from './engine/shims/os.js';
import { createTestModule, createTotals, findTestFiles, reportTests } from './node-test.js';
import { createChildProcess } from './node-child.js';
import { joinChannel } from './child-channel.js';
import { shellQuote } from './shell-quote.js';
import { asInput } from './process-input.js';
import { HARMLESS_SIGNALS, SIGNALS, signalNamed } from './signals.js';
import { resolve as resolvePath } from './engine/shims/path.js';
import { createWorkers } from './node-workers.js';
import { hasProcess, signalProcess } from './shell-live.js';
import { parseNodeArgs } from './node-args.js';
import { parseEnv } from './node-dotenv.js';
import { REJECTION_ARROW, fatalText, formatError, unhandledRejection } from './node-report.js';

const GRACE_MS = 30;
const STALLED_MS = 1500;
const UNSETTLED_EXIT = 13;
const EXIT_PREFIX = 'Process exited with code';
const isExit = (error) => error instanceof Error && error.message.startsWith(EXIT_PREFIX);
globalThis.addEventListener?.('unhandledrejection', (event) => {
  if (isExit(event.reason)) event.preventDefault();
});

const tick = (ms) => new Promise((resolve) => nativeSetTimeout(resolve, ms));

const readerOf = (vfs) => (path) => {
  try {
    return vfs.readFileSync(path, 'utf8');
  } catch {
    return undefined;
  }
};

const osFor = (env) => ({
  ...osShim,
  homedir: () => env().HOME || osShim.homedir(),
  tmpdir: () => (env().TMPDIR || env().TMP || env().TEMP || osShim.tmpdir()).replace(/(.)\/$/, '$1'),
});

const UNCATCHABLE = new Set(['SIGKILL', 'SIGSTOP']);

const NO_FLAGS = parseNodeArgs([]);

const noShell = async (line) => ({ stdout: '', stderr: `${line}: no shell is available here\n`, exitCode: 127 });

export const runNodeProgram = async ({ vfs, file, source, text, argv = [file], flags = NO_FLAGS, cwd, env, stdin = '', signal: outer, onChunk, keepAlive: held, testRun, exec, pid = 1, ppid = 1, control, channel = null, remaining, died = () => {} }) => {
  let keepAlive = held;
  const killer = new AbortController();
  const signal = killer.signal;
  const forward = () => killer.abort();
  outer?.addEventListener('abort', forward, { once: true });
  if (outer?.aborted) killer.abort();
  let killedBy = null;
  const scope = createScope((error) => uncaught(error), { holds: Boolean(keepAlive) });
  const readText = readerOf(vfs);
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
  const stopped = (name) => {
    if (deliver(name) !== 'terminated') return;
    exited = true;
    throw new Error(`${EXIT_PREFIX} ${name}`);
  };
  const children = createChildProcess({ run: exec ?? noShell, program: () => proc, fs: () => runtime.fsShim, input: () => input, write: { 1: out, 2: err }, remaining, stopped });
  const enterScope = (work) => {
    try {
      return scope.run(work);
    } catch (error) {
      uncaught(error);
    }
  };
  const workers = createWorkers({ enter: enterScope, cwd: () => proc.cwd(), env: () => proc.env, launch: (spec) => launchWorker({ vfs, exec, remaining, stopped, out, err, flags, pid, ppid, cwd: proc.cwd(), ...spec }) });
  const leaveWith = (code) => {
    called = true;
    if (exited) {
      scope.release();
      throw new Error(`${EXIT_PREFIX} ${exitCode}`);
    }
    if (code !== undefined) proc.exitCode = code;
    leave();
    throw new Error(`${EXIT_PREFIX} ${exitCode}`);
  };
  const runtime = new Runtime(vfs, {
    process: { cwd, env, argv: ['/usr/bin/node', ...argv], execArgv: flags.execArgv, flags: flags.options, pid, ppid, nextTick, exit: function exit(code) {
      return leaveWith(code);
    } },
    conditions: flags.conditions,
    modules: { test: tests.module, os: osFor(() => proc.env), worker_threads: workers.module, child_process: children.module },
    onConsole: (method, values) => {
      print(method === 'error' || method === 'warn' ? 'stderr' : 'stdout', `${format(...values)}\n`);
    },
  });
  installBuiltins();
  shareGlobals();
  const leaveGlobals = enterGlobals();
  const proc = runtime.process;
  scope.attach(runtime.program);
  const closeFiles = extendFsShim(runtime.fsShim, { vfs, cwd: () => proc.cwd(), commands: vfs.commands });
  const input = installStdio(proc, runtime.fsShim, { stdin, out, err });
  const print = consoleWriter(proc, { out, err });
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
  let served = () => false;
  const leave = () => {
    if (!exiting) {
      exiting = true;
      proc.emit('exit', Number(proc.exitCode) || 0);
    }
    end();
  };
  const crash = (text, code = 1) => {
    if (exited) return;
    err(text);
    proc.exitCode = code;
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
  resetInspectDefaults();
  const uncaught = (error, origin = 'uncaughtException', arrow = null) => {
    if (isExit(error) || exited) return;
    try {
      proc.emit('uncaughtExceptionMonitor', error, origin);
      const capture = captureOf(proc);
      if (capture) {
        capture(error);
        return;
      }
      if (proc.listenerCount('uncaughtException') > 0) {
        proc.emit('uncaughtException', error, origin);
        return;
      }
    } catch (problem) {
      if (isExit(problem)) return;
      crash(fatalText(problem, readText), 7);
      return;
    }
    if (arrow) setArrow(error, arrow);
    crash(fatalText(error, readText));
  };
  const rejected = (event) => {
    const { reason, promise } = event;
    if (!isExit(reason) && !scope.owning()) return;
    event.preventDefault();
    if (isExit(reason) || exited) return;
    enterScope(() => {
      const mode = flags.options.get('--unhandled-rejections') ?? 'throw';
      if (mode !== 'strict' && proc.listenerCount('unhandledRejection') > 0) {
        proc.emit('unhandledRejection', reason, promise);
        return;
      }
      if (mode === 'none') return;
      if (mode === 'warn' || mode === 'warn-with-error-codes') {
        proc.emitWarning(formatError(reason), 'UnhandledPromiseRejectionWarning');
        if (mode !== 'warn') proc.exitCode = 1;
        return;
      }
      uncaught(unhandledRejection(reason), 'unhandledRejection', reason instanceof Error ? null : REJECTION_ARROW);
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
    if (HARMLESS_SIGNALS.has(name)) return 'handled';
    killedBy = name;
    died(name);
    killer.abort();
    return 'terminated';
  };
  proc.kill = (target, name = 'SIGTERM') => {
    if (target != (target | 0)) throw Object.assign(new TypeError(`The "pid" argument must be of type number. Received ${typeof target === 'string' ? `type string ('${target}')` : String(target)}`), { code: 'ERR_INVALID_ARG_TYPE' });
    const named = name === 0 ? 0 : signalNamed(name);
    if (named === null) throw Object.assign(new TypeError(`Unknown signal: ${name}`), { code: 'ERR_UNKNOWN_SIGNAL' });
    const id = Number(target);
    if (id === proc.pid) {
      if (named !== 0) Promise.resolve().then(() => deliver(named));
      return true;
    }
    if (!hasProcess(id)) throw Object.assign(new Error('kill ESRCH'), { errno: -3, code: 'ESRCH', syscall: 'kill' });
    if (named !== 0) signalProcess(id, named);
    return true;
  };
  const letGo = () => {
    keepAlive = null;
    scope.letGo();
    children.linger();
  };
  const detach = control?.({ kill: deliver, serving: () => served(), linger: letGo });
  if (channel) {
    enterScope(() => joinChannel(proc, channel, { advanced: proc.env.NODE_CHANNEL_SERIALIZATION_MODE === 'advanced', fd: Number(proc.env.NODE_CHANNEL_FD) || 3 }));
    delete proc.env.NODE_CHANNEL_FD;
    delete proc.env.NODE_CHANNEL_SERIALIZATION_MODE;
  }
  try {
    const program = { file, source, text };
    const track = (work) => {
      settling = true;
      work.then(() => {
        settling = false;
      }, (error) => {
        settling = false;
        enterScope(() => uncaught(error));
      });
    };
    const begin = () => {
      const done = runtime.run(program);
      if (done) track(done);
    };
    scope.start(() => {
      try {
        for (const { path, optional } of flags.envFiles) {
          const values = readText(resolvePath(cwd, path));
          if (values === undefined && !optional) throw Object.assign(new Error(`${path}: not found`), { missingEnvFile: true });
          for (const [name, value] of Object.entries(parseEnv(values ?? ''))) if (!Object.hasOwn(proc.env, name)) proc.env[name] = value;
        }
        const loaded = runtime.preload(flags.requires, flags.imports);
        if (loaded) track(loaded.then(() => enterScope(begin)));
        else begin();
      } catch (error) {
        if (error?.missingEnvFile) {
          err(`node: ${error.message}\n`);
          proc.exitCode = 9;
          end();
        } else uncaught(error);
      }
    }, { module: runtime.startsAsModule(program) });
    let quiet = 0;
    const stopped = new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }));
    const resting = () => scope.idle() && !tests.busy() && !workers.busy();
    const quietScope = () => resting() && !keepAlive?.(scope) && !(children.busy() && (keepAlive || !children.serving()));
    const idle = () => quietScope() && !settling;
    served = () => resting() && !settling && (children.busy() ? children.serving() : scope.serving());
    let stalled = 0;
    while (exitCode === null && !signal?.aborted) {
      await Promise.race([finished, tick(GRACE_MS), stopped]);
      if (exitCode !== null) break;
      stalled = settling && quietScope() ? stalled + GRACE_MS : 0;
      if (stalled >= STALLED_MS) {
        proc.exitCode ??= UNSETTLED_EXIT;
        exiting = true;
        enterScope(() => proc.emit('exit', proc.exitCode));
        err(runtime.unsettled());
        end();
        break;
      }
      if (idle()) quiet += 1;
      else quiet = 0;
      if (quiet < 2) continue;
      if (scope.serving() || children.busy()) break;
      if (proc.listenerCount('beforeExit') === 0) break;
      enterScope(() => proc.emit('beforeExit', Number(proc.exitCode) || 0));
      await tick(0);
      if (exitCode !== null || idle()) break;
      quiet = 0;
    }
    if (exitCode === null && !signal?.aborted) {
      if (tests.used() && tests.finish() && !Number(proc.exitCode)) proc.exitCode = 1;
      try {
        if (scope.serving() || children.busy()) {
          end();
          children.linger();
        } else leave();
      } catch (error) {
        uncaught(error);
        end();
      }
    }
  } finally {
    detach?.();
    channel?.close();
    outer?.removeEventListener('abort', forward);
    workers.stopAll();
    signal?.removeEventListener('abort', scope.dispose);
    if (signal?.aborted || called || !scope.serving() || keepAlive?.(scope)) {
      scope.release();
      leaveGlobals();
    } else scope.linger((error) => {
      scope.release();
      if (!isExit(error)) console.error(formatError(error));
    }, leaveGlobals);
    scope.dispose();
    closeFiles();
    globalThis.removeEventListener?.('unhandledrejection', rejected);
  }
  if (killedBy) return { stdout, stderr, exitCode: 128 + (SIGNALS[killedBy] ?? 15) };
  if (signal?.aborted) return { stdout, stderr: `${stderr}cancelled\n`, exitCode: 130 };
  return { stdout, stderr, exitCode: exitCode ?? 0 };
};

const launchWorker = ({ vfs, exec, remaining, stopped, out, err, flags, pid = 1, ppid = 1, cwd, file, source, argv, env, context, online, error: failed, exit }) => {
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
  const children = createChildProcess({ run: exec ?? noShell, program: () => proc, fs: () => runtime.fsShim, input: () => input, write: { 1: out, 2: err }, remaining, stopped });
  const nested = createWorkers({ enter, context, cwd: () => proc.cwd(), env: () => proc.env, launch: (spec) => launchWorker({ vfs, exec, remaining, stopped, out, err, flags, pid, ppid, cwd: proc.cwd(), ...spec }) });
  const runtime = new Runtime(vfs, {
    process: { cwd, env, argv: ['/usr/bin/node', file, ...argv], execArgv: flags.execArgv, flags: flags.options, pid, ppid, nextTick, exit: function exit(code) {
      const value = Number(code ?? proc.exitCode) || 0;
      finish(value);
      throw new Error(`${EXIT_PREFIX} ${value}`);
    } },
    conditions: flags.conditions,
    modules: { os: osFor(() => proc.env), worker_threads: nested.module, child_process: children.module },
    onConsole: (method, values) => {
      print(method === 'error' || method === 'warn' ? 'stderr' : 'stdout', `${format(...values)}\n`);
    },
  });
  installBuiltins();
  const proc = runtime.process;
  const closeFiles = extendFsShim(runtime.fsShim, { vfs, cwd: () => proc.cwd(), commands: vfs.commands });
  scope.attach(runtime.program);
  const input = installStdio(proc, runtime.fsShim, { stdin: '', out, err });
  const print = consoleWriter(proc, { out, err });
  const finish = (code) => {
    if (done) return;
    done = true;
    try {
      proc.emit('exit', code);
    } catch (problem) {
      if (!isExit(problem)) err(fatalText(problem, readerOf(vfs)));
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
    fail(unhandledRejection(event.reason));
  };
  globalThis.addEventListener?.('unhandledrejection', rejected);
  enter(() => {
    online();
    const started = runtime.run(source === null ? { file } : { source, text: { name: '[worker eval]', print: false, module: null } });
    if (started) {
      settling = true;
      started.then(() => {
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
      if (scope.idle() && !context.parentPort.holding() && !nested.busy() && !children.busy() && !settling) quiet += 1;
      else quiet = 0;
      if (quiet >= 2) finish(Number(proc.exitCode) || 0);
    }
  })();
  return { terminate: () => finish(1) };
};

const checkSyntax = (vfs, path, cwd) => {
  const runtime = new Runtime(vfs, { process: { cwd, nextTick } });
  try {
    runtime.check(path);
    return { stdout: '', stderr: '', exitCode: 0 };
  } catch (error) {
    return { stdout: '', stderr: fatalText(error, readerOf(vfs)), exitCode: 1 };
  }
};

const HELP = `Usage: node [options] [ script.js ] [arguments]

Options:
  -                           script read from stdin (default if no file name is provided)
  --                          indicate the end of node options
  -c, --check                 syntax check script without executing
  -C, --conditions=...        additional user conditions for conditional exports and imports
  -e, --eval=...              evaluate script
  --env-file=...              set environment variables from supplied file
  -h, --help                  print node command line options (currently set)
  --import=...                ES module to preload (option can be repeated)
  --input-type=...            set module type for string input
  -p, --print [...]           evaluate script and print result
  -r, --require=...           CommonJS module to preload (option can be repeated)
  --run=...                   Run a script specified in package.json
  --test                      launch test runner on startup
  --test-name-pattern=...     run tests whose name matches this regular expression
  -v, --version               print Node.js version
`;

const failed = (stderr, exitCode) => ({ stdout: '', stderr, exitCode });

const runScript = async ({ vfs, cwd, env, exec, name, rest }) => {
  const read = readerOf(vfs);
  let folder = cwd;
  while (folder !== '/' && read(`${folder}/package.json`) === undefined) folder = folder.slice(0, folder.lastIndexOf('/')) || '/';
  const path = resolvePath(folder, 'package.json');
  const text = read(path);
  if (text === undefined) return failed(`Can't find package.json for directory ${cwd}\n`, 1);
  const { scripts = {} } = JSON.parse(text);
  if (!Object.hasOwn(scripts, name)) return failed(`Missing script: "${name}" for ${path}\n\nAvailable scripts are:\n${Object.entries(scripts).map(([known, command]) => `  ${known}: ${command}\n`).join('')}`, 1);
  if (!exec) return failed('node: --run needs a shell\n', 1);
  return exec([scripts[name], ...rest.map(shellQuote)].join(' '), { cwd: folder, env: { ...env, NODE_RUN_SCRIPT_NAME: name, NODE_RUN_PACKAGE_JSON_PATH: path, PATH: `${resolvePath(folder, 'node_modules/.bin')}:${env.PATH ?? ''}` } });
};

export const runNode = async ({ vfs, argv, cwd, env, stdin, signal, onChunk, keepAlive, exec, pid, ppid, control, channel, remaining, died }) => {
  const flags = parseNodeArgs(argv, env?.NODE_OPTIONS);
  if (flags.error) return failed(`node: ${flags.error}\n`, 9);
  if (flags.version) return { stdout: `${NODE_VERSION}\n`, stderr: '', exitCode: 0 };
  if (flags.help) return { stdout: HELP, stderr: '', exitCode: 0 };
  if (flags.run !== null) return runScript({ vfs, cwd, env, exec, name: flags.run, rest: flags.rest });
  if (flags.test && flags.eval === null) return runTests({ vfs, cwd, env, signal, onChunk, keepAlive, exec, pid, ppid, flags, files: flags.testFiles, patterns: flags.testPatterns });
  const shared = { vfs, flags, cwd, env, signal, onChunk, keepAlive, exec, pid, ppid, control, channel, remaining, died };
  const inline = { print: flags.print, module: flags.inputType === 'module' ? true : flags.inputType === 'commonjs' ? false : null };
  if (flags.eval !== null) return runNodeProgram({ ...shared, source: flags.eval, text: { ...inline, name: '[eval]' }, argv: flags.rest, stdin });
  if (flags.script !== null) {
    const path = resolvePath(cwd, flags.script);
    if (flags.check) return checkSyntax(vfs, path, cwd);
    return runNodeProgram({ ...shared, file: path, argv: [path, ...flags.rest], stdin });
  }
  const program = new TextDecoder().decode(await asInput(stdin).rest());
  if (program || flags.fromInput) return runNodeProgram({ ...shared, source: program, text: { ...inline, name: '[stdin]' }, argv: flags.rest });
  return failed('node: the interactive REPL is not available; pass a script, -e <code> or -p <code>\n', 1);
};

const runTests = async ({ vfs, cwd, env, signal, onChunk, keepAlive, exec, pid, ppid, flags, files, patterns }) => {
  let stdout = '';
  let stderr = '';
  const out = (text) => {
    stdout += text;
    onChunk?.('stdout', text);
  };
  const targets = [];
  for (const entry of files.length ? files : [cwd]) {
    const path = resolvePath(cwd, entry);
    if (!vfs.existsSync(path)) return { stdout, stderr: `Could not find '${path}'\n`, exitCode: 1 };
    if (vfs.statSync(path).isDirectory()) targets.push(...findTestFiles(vfs, path));
    else targets.push(path);
  }
  const totals = createTotals();
  for (const file of targets) {
    if (signal?.aborted) break;
    const failedBefore = totals.fail;
    const result = await runNodeProgram({ vfs, file, argv: [file], flags, cwd, env, signal, onChunk, keepAlive, exec, pid, ppid, testRun: { totals, patterns } });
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
