import { Runtime, moduleStack } from './engine/index.js';
import { extendFsShim } from './node-fs.js';
import { createScope, nativeSetTimeout } from './node-activity.js';
import { rmSync } from './shims/fs.js';
import { installBuiltins, patchProcess } from './node-builtins.js';
import { format } from './engine/shims/util.js';

export const NODE_VERSION = 'v20.0.0';
const NODE_PATH = '/usr/bin/node';
const GRACE_MS = 30;
const EXIT_PREFIX = 'Process exited with code';
let evalCount = 0;

const tick = (ms) => new Promise((resolve) => nativeSetTimeout(resolve, ms));

const formatError = (error) => {
  if (!error || typeof error !== 'object' || !error.stack) return String(error);
  const lines = moduleStack(error.stack).split('\n').filter((line) => !/https?:\/\/[^\s)]*\/web\//.test(line));
  return lines.join('\n');
};

const printExpression = (code) => `const __value = eval(${JSON.stringify(code)}); if (__value !== undefined) console.log(typeof __value === 'string' ? __value : require('util').inspect(__value));`;

export const parseNodeArgs = (argv) => {
  const flags = { eval: null, print: false, version: false, script: null, rest: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '-v' || arg === '--version') flags.version = true;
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

export const runNodeProgram = async ({ vfs, file, source, argv = [file], cwd, env, stdin = '', signal, onChunk, keepAlive }) => {
  const scope = createScope();
  let stdout = '';
  let stderr = '';
  let exitCode = null;
  const out = (text) => {
    stdout += text;
    onChunk?.('stdout', text);
  };
  const err = (text) => {
    stderr += text;
    onChunk?.('stderr', text);
  };
  const runtime = new Runtime(vfs, {
    cwd,
    env,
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
  let finish = () => {};
  const finished = new Promise((resolve) => {
    finish = resolve;
  });
  proc.exit = (code) => {
    if (exitCode === null) {
      exitCode = Number(code ?? proc.exitCode) || 0;
      proc.emit('exit', exitCode);
      finish();
    }
    throw new Error(`${EXIT_PREFIX} ${exitCode}`);
  };
  proc.execPath = NODE_PATH;
  proc.argv = [NODE_PATH, ...argv];
  installStdin(proc, runtime.fsShim, stdin);
  const rejected = (event) => {
    const reason = event.reason;
    if (reason instanceof Error && reason.message.startsWith(EXIT_PREFIX)) {
      event.preventDefault();
      return;
    }
    event.preventDefault();
    err(`Uncaught ${formatError(reason)}\n`);
    if (exitCode === null) exitCode = 1;
    finish();
  };
  globalThis.addEventListener?.('unhandledrejection', rejected);
  signal?.addEventListener('abort', scope.dispose, { once: true });
  if (signal?.aborted) scope.dispose();
  try {
    scope.run(() => {
      try {
        if (source !== undefined) runtime.execute(source, file);
        else runtime.runFile(file);
      } catch (error) {
        if (error instanceof Error && error.message.startsWith(EXIT_PREFIX)) return;
        err(`${formatError(error)}\n`);
        if (exitCode === null) exitCode = 1;
        finish();
      }
    });
    let quiet = 0;
    while (exitCode === null && !signal?.aborted) {
      await Promise.race([finished, tick(GRACE_MS)]);
      if (exitCode !== null) break;
      if (scope.idle() && !keepAlive?.()) quiet += 1;
      else quiet = 0;
      if (quiet >= 2) break;
    }
    if (exitCode === null && !signal?.aborted) {
      exitCode = Number(proc.exitCode) || 0;
      try {
        proc.emit('exit', exitCode);
      } catch (error) {
        if (!(error instanceof Error && error.message.startsWith(EXIT_PREFIX))) err(`${formatError(error)}\n`);
      }
    }
  } finally {
    signal?.removeEventListener('abort', scope.dispose);
    scope.dispose();
    globalThis.removeEventListener?.('unhandledrejection', rejected);
  }
  if (signal?.aborted) return { stdout, stderr: `${stderr}cancelled\n`, exitCode: 130 };
  return { stdout, stderr, exitCode: exitCode ?? 0 };
};

export const runNode = async ({ vfs, argv, cwd, env, stdin, signal, onChunk, keepAlive }) => {
  const flags = parseNodeArgs(argv);
  if (flags.version) return { stdout: `${NODE_VERSION}\n`, stderr: '', exitCode: 0 };
  if (flags.eval !== null) {
    const file = `${cwd}/.thebird-eval-${evalCount++}.js`;
    const source = flags.print ? printExpression(flags.eval) : flags.eval;
    try {
      return await runNodeProgram({ vfs, file, source, argv: flags.rest, cwd, env, stdin, signal, onChunk, keepAlive });
    } finally {
      rmSync(file, { force: true });
    }
  }
  if (flags.script !== null) {
    const path = flags.script.startsWith('/') ? flags.script : `${cwd}/${flags.script}`.replace(/\/+/g, '/');
    if (!vfs.existsSync(path)) return { stdout: '', stderr: `Error: Cannot find module '${path}'\n`, exitCode: 1 };
    return runNodeProgram({ vfs, file: path, argv: [path, ...flags.rest], cwd, env, stdin, signal, onChunk, keepAlive });
  }
  if (stdin) {
    const file = `${cwd}/.thebird-stdin-${evalCount++}.js`;
    try {
      return await runNodeProgram({ vfs, file, source: stdin, argv: [], cwd, env, signal, onChunk, keepAlive });
    } finally {
      rmSync(file, { force: true });
    }
  }
  return { stdout: '', stderr: 'node: the interactive REPL is not available; pass a script, -e <code> or -p <code>\n', exitCode: 1 };
};
