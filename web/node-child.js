import { builtinModules } from './engine/index.js';
import { ioScope, nextTick, soon } from './engine/shims/io-scope.js';
import { nativeSetTimeout } from './node-activity.js';
import { PARENT_PID, nextPid, openSink, registerProcess } from './shell-live.js';
import { JOB_PID_VARIABLE } from './shell-jobs.js';
import { MERGED_VARIABLE } from './shell-order.js';
import { encodeText, wholeText } from './byte-text.js';
import { asStdin } from './shell-bytes.js';
import { commandLineOf } from './shell-quote.js';
import { InputPipe, fileInput, lendInput } from './process-input.js';
import { attachChannel, openChannel } from './child-channel.js';
import { MAX_BUFFER, arrayArg, createSpawnOptions, execArgs, execFileArgs, forkArgs, limitOptions, objectArg, runOptions, stdioPlan, stringArg, validSignal } from './child-options.js';
import { abortError, argValueError, codedError } from './node-errors.js';
import { HARMLESS_SIGNALS } from './signals.js';
import { closeSync, duplicate, writeSync } from './shims/fs.js';

const PROMISIFY = Symbol.for('nodejs.util.promisify.custom');
const ERRNO = { ENOENT: -2, EACCES: -13 };
const NAMES = Object.fromEntries(Object.entries(ERRNO).map(([name, errno]) => [errno, name]));
const DEFAULT_PATH = '/usr/bin:/bin';
const STUB = /^\/(?:usr\/)?bin\/([^/]+)$/;
const SHELL = /^(?:.*\/)?(?:sh|bash|dash)$/;
const NODE_SHEBANG = /^#!.*\bnode\b/;
const PLAIN_NODE = /^\s*(?:exec\s+)?(?:\/usr\/bin\/)?node\s[^|;&<>()`$\n]*$/;
const HEAD = 128;
const SERIALIZATIONS = [undefined, 'json', 'advanced'];

const bufferOf = (text) => globalThis.Buffer.from(encodeText(text));

const blocking = (name, instead) => {
  throw new Error(`child_process.${name} is not available in the in-page node: a page program cannot wait for a command synchronously, so use ${instead === 'spawn' ? 'spawn, which runs' : `${instead} or util.promisify(${instead}), which run`} the command in the calling shell`);
};

const findProgram = (fs, file, path, cwd) => {
  const { resolve } = builtinModules.path;
  const problem = (where) => {
    const info = fs.statSync(where, { throwIfNoEntry: false });
    if (!info) return 'ENOENT';
    if (info.isDirectory()) return 'EACCES';
    try {
      fs.accessSync(where, fs.constants.X_OK);
      return null;
    } catch {
      return 'EACCES';
    }
  };
  if (file.includes('/')) {
    const where = resolve(cwd, file);
    return { where, code: problem(where) };
  }
  let code = 'ENOENT';
  for (const folder of (path ?? DEFAULT_PATH).split(':')) {
    const where = resolve(cwd, folder || '.', file);
    const found = problem(where);
    if (found === null) return { where, code: null };
    if (found === 'EACCES') code = found;
  }
  return { where: null, code };
};

const remaining = (shown, whole) => {
  if (shown === '') return whole;
  const seen = wholeText(shown);
  if (whole.startsWith(seen)) return whole.slice(seen.length);
  const at = whole.indexOf(seen);
  return at === -1 ? '' : whole.slice(0, at) + whole.slice(at + seen.length);
};

export const createChildProcess = ({ run, program, fs, input, write }) => {
  const { EventEmitter } = builtinModules.events;
  const { Duplex, Readable, Writable } = builtinModules.stream;
  const { spawnOptions } = createSpawnOptions(program);
  const running = new Set();
  const piped = new WeakSet();

  class Handle {
    #child;
    counted = true;
    live = false;
    kill = () => false;

    constructor(child) {
      this.#child = child;
    }

    get [Symbol.toStringTag]() {
      return 'Process';
    }

    ref() {
      this.counted = true;
    }

    unref() {
      this.counted = false;
    }

    onexit(code, signal) {
      const child = this.#child;
      running.delete(this);
      if (signal) child.signalCode = signal;
      else child.exitCode = code;
      child.stdin?.destroy();
      child._handle = null;
      if (code < 0) {
        const name = NAMES[code];
        const syscall = child.spawnfile ? `spawn ${child.spawnfile}` : 'spawn';
        const error = Object.assign(new Error(`${syscall} ${name}`), { errno: code, code: name, syscall }, child.spawnfile ? { path: child.spawnfile } : {}, { spawnargs: child.spawnargs.slice(1) });
        child.emit('error', error);
      } else child.emit('exit', child.exitCode, child.signalCode);
      nextTick(flushStdio, child);
      maybeClose(child);
    }
  }

  const maybeClose = (child) => {
    child._closesGot += 1;
    if (child._closesGot === child._closesNeeded) child.emit('close', child.exitCode, child.signalCode);
  };

  const flushStdio = (child) => {
    for (const stream of child.stdio ?? []) if (stream?.readable) stream.resume();
  };

  const shared = (stream) => {
    piped.add(stream);
    for (const name of ['ref', 'unref']) Object.defineProperty(stream, name, { value: () => stream, configurable: true, writable: true });
    return stream;
  };

  const closing = (stream) => (error, done) => {
    done(error);
    nextTick(() => stream().emit('close', Boolean(error)));
  };

  class Socket extends Readable {
    constructor() {
      super({ read() {}, emitClose: false, destroy: closing(() => this) });
      shared(this);
    }
  }

  const pipeOut = (stream, scope) => {
    const queue = [];
    const flush = () => {
      for (const text of queue.splice(0)) if (!stream.destroyed) stream.push(text === null ? null : bufferOf(text));
    };
    const add = (text) => {
      queue.push(text);
      if (queue.length === 1) soon(() => scope.run(flush));
    };
    return { write: add, end: () => add(null) };
  };

  const outputTo = (entry, stream, scope) => {
    if (entry.type === 'pipe') return pipeOut(stream, scope);
    if (entry.type === 'stream') return { write: (text) => entry.stream.write(bufferOf(text)), end: () => {} };
    if (entry.type !== 'fd') return { write: () => {}, end: () => {} };
    if (entry.fd <= 2) return { write: write[entry.fd] ?? (() => {}), end: () => {} };
    if (fs().fstatSync(entry.fd).isCharacterDevice()) return { write: () => {}, end: () => {} };
    const fd = duplicate(entry.fd);
    return { write: (text) => writeSync(fd, bufferOf(text)), end: () => closeSync(fd) };
  };

  const inputFrom = (entry, child) => {
    if (entry.type === 'fd') return entry.fd === 0 ? input() : entry.fd <= 2 ? null : fileInput(duplicate(entry.fd));
    if (entry.type === 'ignore' || entry.type === 'ipc') return null;
    const pipe = new InputPipe();
    if (entry.type === 'stream') {
      entry.stream.on('data', (chunk) => pipe.write(globalThis.Buffer.from(chunk)));
      entry.stream.on('end', () => pipe.end());
      return pipe;
    }
    const stream = shared(new Writable({
      emitClose: false,
      write: (chunk, encoding, next) => {
        pipe.write(globalThis.Buffer.from(chunk));
        next();
      },
      final: (next) => {
        pipe.end();
        next();
      },
      destroy: (error, next) => {
        pipe.end();
        closing(() => stream)(error, next);
      },
    }));
    child.stdin = stream;
    Object.defineProperty(stream, 'constructor', { value: Socket, enumerable: false, configurable: true });
    return pipe;
  };

  const showsLive = (where, args) => {
    if (/^\/(?:usr\/)?bin\/node$/.test(where)) return true;
    if (SHELL.test(where)) return args[1] === '-c' && PLAIN_NODE.test(args[2] ?? '');
    if (STUB.test(where)) return false;
    return NODE_SHEBANG.test(fs().readFileSync(where).subarray(0, HEAD).toString('latin1'));
  };

  const lineFor = (file, where, args) => {
    const words = args.slice(1).map(String);
    const stub = STUB.exec(where)?.[1];
    if (stub && SHELL.test(stub) && file !== stub && words[0] === '-c' && words.length === 2) words.push(file);
    return commandLineOf([stub ?? (file.includes('/') ? file : where), ...words]);
  };

  const start = (child, handle, { options, plan, channel, cwd, env, where, scope, streams }) => {
    const pid = nextPid();
    const targets = [1, 2].map((fd) => outputTo(plan[fd], streams[fd], scope));
    const given = inputFrom(plan[0], child);
    const shown = { stdout: '', stderr: '' };
    const live = showsLive(where, options.args);
    const receive = (stream, text) => {
      shown[stream] += text;
      targets[stream === 'stdout' ? 0 : 1].write(text);
    };
    const sink = openSink(live ? receive : null, { channel });
    const aborter = new AbortController();
    let finished = false;
    let endedBy = null;
    let stop;
    const stopped = new Promise((resolve) => {
      stop = () => resolve({ stdout: shown.stdout, stderr: shown.stderr, exitCode: 0 });
    });
    const end = (name) => {
      endedBy = name;
      aborter.abort();
      stop();
      return 'terminated';
    };
    handle.pid = pid;
    handle.live = true;
    running.add(handle);
    handle.kill = (name) => {
      if (finished || endedBy) return false;
      if (name === 0) return true;
      const outcome = sink.kill(name);
      if (outcome === 'handled' || (!outcome && HARMLESS_SIGNALS.has(name))) return true;
      if (outcome === 'terminated') endedBy = name;
      else end(name);
      return true;
    };
    const forgets = [registerProcess(pid, { kill: end }, { fallback: true })];
    if (options.detached) forgets.push(registerProcess(`-${pid}`, { kill: (name) => (handle.kill(name) ? 'terminated' : false) }));
    const loan = given ? lendInput(given) : null;
    const merged = plan[1].type === 'fd' && plan[2].type === 'fd' && plan[1].fd === plan[2].fd;
    const hidden = env.PWD === undefined && !SHELL.test(where) ? 'export -n PWD; ' : '';
    const line = `${hidden}${lineFor(options.file, where, options.args)}${merged && !live ? ' 2>&1' : ''}`;
    const work = async () => {
      await new Promise((resolve) => nativeSetTimeout(resolve, 0));
      if (endedBy) return { stdout: '', stderr: '', exitCode: 0 };
      const whole = given instanceof InputPipe && given.closed;
      return run(line, {
        cwd,
        env: { ...env, ...(whole ? {} : loan?.env), ...sink.env, [JOB_PID_VARIABLE]: String(pid), [PARENT_PID]: String(program().pid), [MERGED_VARIABLE]: '' },
        stdin: whole ? asStdin(given.take()) : loan?.token ?? '',
        stdinKind: 'bytes',
        signal: aborter.signal,
        detached: options.detached,
      });
    };
    const settle = (result) => {
      finished = true;
      sink.close();
      loan?.release();
      given?.release?.();
      for (const forget of forgets) forget();
      const by = endedBy ?? sink.endedBy();
      targets.forEach((target, at) => {
        const name = at === 0 ? 'stdout' : 'stderr';
        const rest = remaining(shown[name], wholeText(result[name] ?? ''));
        if (rest) target.write(rest);
      });
      soon(() => {
        scope.run(() => handle.onexit(by ? null : result.exitCode, by));
        for (const target of targets) target.end();
        scope.run(() => {
          for (const stream of streams.slice(3)) if (stream && !stream.destroyed) stream.push(null);
        });
      });
    };
    Promise.race([work(), stopped]).then(settle, (error) => settle({ stdout: error?.stdout ?? '', stderr: error?.stderr || `${error?.message ?? error}\n`, exitCode: error?.exitCode ?? 1 }));
    return pid;
  };

  function ChildProcess() {
    EventEmitter.call(this);
    this._closesNeeded = 1;
    this._closesGot = 0;
    this.connected = false;
    this.signalCode = null;
    this.exitCode = null;
    this.killed = false;
    this.spawnfile = null;
    this._handle = new Handle(this);
    const channel = builtinModules.diagnostics_channel.channel('child_process');
    if (channel.hasSubscribers) channel.publish({ process: this });
  }
  Object.setPrototypeOf(ChildProcess.prototype, EventEmitter.prototype);
  Object.setPrototypeOf(ChildProcess, EventEmitter);

  Object.assign(ChildProcess.prototype, {
    spawn: function spawn(options) {
      objectArg(options, 'options');
      const { plan, channel: channelAt } = stdioPlan(options.stdio || 'pipe', { inspect: builtinModules.util.inspect, isStream: (item) => piped.has(item) || item instanceof builtinModules.net.Socket });
      options.stdio = plan;
      if (!SERIALIZATIONS.includes(options.serialization)) throw argValueError('options.serialization', options.serialization, "must be one of: undefined, 'json', 'advanced'");
      const pairs = options.envPairs === undefined ? Object.entries(program().env).map(([name, value]) => `${name}=${value}`) : arrayArg(options.envPairs, 'options.envPairs');
      const serialization = options.serialization || 'json';
      if (channelAt !== null) pairs.push(`NODE_CHANNEL_FD=${channelAt}`, `NODE_CHANNEL_SERIALIZATION_MODE=${serialization}`);
      stringArg(options.file, 'options.file');
      this.spawnfile = options.file;
      this.spawnargs = options.args === undefined ? [] : arrayArg(options.args, 'options.args');
      const env = Object.fromEntries(pairs.map((pair) => [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)]));
      const cwd = options.cwd == null ? program().cwd() : builtinModules.path.resolve(program().cwd(), options.cwd);
      const missing = options.cwd != null && fs().statSync(cwd, { throwIfNoEntry: false })?.isDirectory() !== true;
      const { where, code } = missing ? { where: null, code: 'ENOENT' } : findProgram(fs(), options.file, env.PATH, cwd);
      const scope = ioScope();
      const streams = plan.map((entry, at) => {
        if (entry.type === 'ipc') this._closesNeeded += 1;
        if (entry.type !== 'pipe' || at === 0) return null;
        this._closesNeeded += 1;
        const stream = at < 3 ? new Socket() : shared(new Duplex({ read() {}, write: (chunk, encoding, next) => next(), allowHalfOpen: false }));
        stream.on('close', () => maybeClose(this));
        return stream;
      });
      this.stdin = null;
      const handle = this._handle;
      const [own, remote] = channelAt === null ? [null, null] : openChannel();
      if (code) {
        inputFrom(plan[0].type === 'pipe' ? plan[0] : { type: 'ignore' }, this);
        nextTick(() => {
          for (const stream of streams.slice(1)) stream?.push(null);
          remote?.close();
          handle.onexit(ERRNO[code]);
        });
      } else {
        this.pid = start(this, handle, { options, plan, channel: remote, cwd, env, where, scope, streams });
        nextTick(() => this.emit('spawn'));
      }
      streams[0] = this.stdin;
      [, this.stdout, this.stderr] = streams;
      this.stdio = streams;
      if (own) attachChannel(this, own, { advanced: serialization === 'advanced', fd: channelAt, holding: true, ended: () => maybeClose(this) });
      return code ? ERRNO[code] : 0;
    },
    kill: function kill(signal) {
      const name = signal === 0 ? signal : validSignal(signal === undefined ? 'SIGTERM' : signal);
      if (!this._handle?.kill(name)) return false;
      this.killed = true;
      return true;
    },
    ref: function ref() {
      this._handle?.ref();
    },
    unref: function unref() {
      this._handle?.unref();
    },
  });
  ChildProcess.prototype[Symbol.dispose ?? Symbol.for('nodejs.dispose')] = function () {
    if (!this.killed) this.kill();
  };

  const abortChild = (child, killSignal, signal) => {
    try {
      if (child.kill(killSignal)) child.emit('error', abortError(signal));
    } catch (error) {
      child.emit('error', error);
    }
  };

  function spawn(file, args, options) {
    const settings = spawnOptions(file, args, options);
    const killSignal = runOptions(settings);
    const child = new ChildProcess();
    child.spawn(settings);
    if (settings.timeout > 0) {
      const timer = setTimeout(() => child.kill(killSignal), settings.timeout);
      child.once('close', () => clearTimeout(timer));
    }
    const { signal } = settings;
    if (signal) {
      const abort = () => abortChild(child, killSignal, signal);
      if (signal.aborted) nextTick(abort);
      else {
        signal.addEventListener('abort', abort, { once: true });
        child.once('exit', () => signal.removeEventListener('abort', abort));
      }
    }
    return child;
  }

  const gather = (child, name, { encoding, maxBuffer }, tooMuch) => {
    const chunks = [];
    const stream = child[name];
    let size = 0;
    if (encoding) stream?.setEncoding(encoding);
    stream?.on('data', (chunk) => {
      const shown = stream.readableEncoding;
      const length = shown ? globalThis.Buffer.byteLength(chunk, shown) : chunk.length;
      size += length;
      if (size <= maxBuffer) {
        chunks.push(chunk);
        return;
      }
      chunks.push(chunk.slice(0, maxBuffer - (size - length)));
      tooMuch(codedError(RangeError, 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER', `${name} maxBuffer length exceeded`));
    });
    return () => (encoding || stream?.readableEncoding ? chunks.join('') : globalThis.Buffer.concat(chunks));
  };

  function execFile(...given) {
    const { file, args, options, callback } = execFileArgs(...given);
    const settings = { __proto__: null, encoding: 'utf8', timeout: 0, maxBuffer: MAX_BUFFER, killSignal: 'SIGTERM', cwd: null, env: null, shell: false, ...options };
    const killSignal = limitOptions(settings);
    const child = spawn(file, args, { cwd: settings.cwd, env: settings.env, gid: settings.gid, shell: settings.shell, signal: settings.signal, uid: settings.uid, windowsHide: Boolean(settings.windowsHide), windowsVerbatimArguments: Boolean(settings.windowsVerbatimArguments) });
    const encoding = settings.encoding !== 'buffer' && globalThis.Buffer.isEncoding(settings.encoding) ? settings.encoding : null;
    let failure = null;
    let killed = false;
    let exited = false;
    let timer = null;
    const closeOutput = () => {
      child.stdout?.destroy();
      child.stderr?.destroy();
    };
    const done = (code, signal) => {
      if (exited) return;
      exited = true;
      clearTimeout(timer);
      if (!callback) return;
      const stdout = output();
      const stderr = errors();
      if (!failure && code === 0 && signal === null) {
        callback(null, stdout, stderr);
        return;
      }
      const cmd = [file, ...args].join(' ');
      failure ||= Object.assign(new Error(`Command failed: ${cmd}\n${stderr}`), { code, killed: child.killed || killed, signal });
      failure.cmd = cmd;
      callback(failure, stdout, stderr);
    };
    const kill = () => {
      closeOutput();
      killed = true;
      child.kill(killSignal);
    };
    const tooMuch = (error) => {
      failure = error;
      kill();
    };
    if (settings.timeout > 0) timer = setTimeout(kill, settings.timeout);
    const limits = { encoding, maxBuffer: settings.maxBuffer };
    const output = gather(child, 'stdout', limits, tooMuch);
    const errors = gather(child, 'stderr', limits, tooMuch);
    child.on('close', done);
    child.on('error', (error) => {
      failure = error;
      closeOutput();
      done();
    });
    return child;
  }

  function exec(command, options, callback) {
    const parsed = execArgs(command, options, callback);
    return module.execFile(parsed.file, parsed.options, parsed.callback);
  }

  function fork(modulePath, args = [], options = undefined) {
    const parsed = forkArgs(modulePath, args, options, program());
    return spawn(parsed.file, parsed.args, parsed.options);
  }

  const promised = (start) => Object.defineProperty((...args) => {
    const { promise, resolve, reject } = Promise.withResolvers();
    promise.child = start(...args, (error, stdout, stderr) => (error === null ? resolve({ stdout, stderr }) : reject(Object.assign(error, { stdout, stderr }))));
    return promise;
  }, 'name', { value: start.name });
  for (const start of [exec, execFile]) Object.defineProperty(start, PROMISIFY, { value: promised(start), enumerable: false });

  function execFileSync(file, args, options) {
    spawnOptions(file, args, options);
    blocking('execFileSync', 'execFile');
  }
  function execSync(command, options) {
    execArgs(command, options);
    blocking('execSync', 'exec');
  }
  function spawnSync(file, args, options) {
    spawnOptions(file, args, options);
    blocking('spawnSync', 'spawn');
  }

  Object.defineProperty(execFile, 'length', { value: 4 });
  const module = { _forkChild: function _forkChild() {}, ChildProcess, exec, execFile, execFileSync, execSync, fork, spawn, spawnSync };
  return { module, busy: () => [...running].some((handle) => handle.counted) };
};
