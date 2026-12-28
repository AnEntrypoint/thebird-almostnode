import { childSend, startChild } from '../bridge.js';
import { Buffer } from './buffer.js';
import EventEmitter from './events.js';
import { process } from './process.js';
import { Readable, Writable } from './stream.js';

const SIGNALS = { 1: 'SIGHUP', 2: 'SIGINT', 9: 'SIGKILL', 15: 'SIGTERM', 0: null };
const live = new Map();
let fake = 1_000_000;

const gone = (pid) => Object.assign(new Error(`kill ESRCH`), { code: 'ESRCH', errno: -3, syscall: 'kill', pid });

process.kill = (pid, signal = 'SIGTERM') => {
  const child = live.get(Math.abs(pid));
  if (!child) throw gone(pid);
  if (signal === 0) return true;
  child.signal(SIGNALS[signal] ?? signal, pid < 0);
  return true;
};

const unheld = (stream) => Object.assign(stream, { ref: () => stream, unref: () => stream });
const output = () => unheld(new Readable({ read() {} }));

export class ChildProcess extends EventEmitter {
  #cid;
  #stops = [];

  constructor(file, args, options) {
    super();
    this.pid = fake += 1;
    this.exitCode = null;
    this.signalCode = null;
    this.killed = false;
    this.spawnfile = file;
    this.spawnargs = [file, ...args];
    const stdio = typeof options.stdio === 'string' ? [options.stdio, options.stdio, options.stdio] : options.stdio ?? ['pipe', 'pipe', 'pipe'];
    const piped = (at) => (stdio[at] ?? 'pipe') === 'pipe' || stdio[at] === 'overlapped';
    this.stdout = piped(1) ? output() : null;
    this.stderr = piped(2) ? output() : null;
    this.stdin = piped(0) ? unheld(new Writable({
      write: (chunk, encoding, done) => {
        childSend('stdin', this.#cid, { chunk: typeof chunk === 'string' ? Buffer.from(chunk, encoding) : new Uint8Array(chunk) });
        done();
      },
      final: (done) => {
        childSend('stdin-end', this.#cid, {});
        done();
      },
    })) : null;
    this.stdio = [this.stdin, this.stdout, this.stderr];
    const env = Object.fromEntries(Object.entries(options.env ?? process.env).filter(([, value]) => value !== undefined).map(([key, value]) => [key, String(value)]));
    this.#cid = startChild({ file, args: args.map(String), cwd: options.cwd ? String(options.cwd) : process.cwd(), env, user: process.user.name, input: this.stdin !== null }, {
      spawn: () => this.emit('spawn'),
      data: ({ stream, chunk }) => this[stream]?.push(Buffer.from(chunk)),
      exit: ({ code, signal }) => this.#exit(code, signal),
      close: () => this.#close(),
      error: ({ code, message }) => {
        live.delete(this.pid);
        const error = Object.assign(new Error(message), { code, errno: -2, syscall: `spawn ${file}`, path: file, spawnargs: args });
        this.stdout?.push(null);
        this.stderr?.push(null);
        this.emit('error', error);
        this.emit('close', -2, null);
      },
    });
    live.set(this.pid, this);
  }

  #exit(code, signal) {
    this.exitCode = signal ? null : code;
    this.signalCode = signal ?? null;
    this.emit('exit', this.exitCode, this.signalCode);
  }

  #close() {
    live.delete(this.pid);
    let open = 0;
    const closed = () => {
      if ((open -= 1) <= 0) this.emit('close', this.exitCode, this.signalCode);
    };
    for (const stream of [this.stdout, this.stderr]) {
      if (!stream || stream.destroyed || stream.readableEnded) continue;
      open += 1;
      stream.once('close', closed);
      stream.push(null);
    }
    if (open === 0) queueMicrotask(() => this.emit('close', this.exitCode, this.signalCode));
  }

  send() {
    return false;
  }

  kill(signal = 'SIGTERM') {
    if (!live.has(this.pid)) return false;
    this.killed = true;
    this.signal(SIGNALS[signal] ?? signal, false);
    return true;
  }

  signal(signal, group) {
    childSend('kill', this.#cid, { signal, group });
  }

  ref() {}
  unref() {}
  disconnect() {}

  [Symbol.dispose]() {
    this.kill();
  }
}

export function spawn(file, args = [], options = {}) {
  const [list, settings] = Array.isArray(args) ? [args, options] : [[], args ?? {}];
  if (!settings.shell) return new ChildProcess(file, list, settings);
  const shell = typeof settings.shell === 'string' ? settings.shell : '/bin/sh';
  return new ChildProcess(shell, ['-c', [file, ...list].join(' ')], settings);
}

export function execFile(file, args, options, callback) {
  const list = Array.isArray(args) ? args : [];
  const settings = (Array.isArray(args) ? options : args) ?? {};
  const done = [args, options, callback].find((each) => typeof each === 'function');
  const encoding = typeof settings === 'function' || settings.encoding === undefined ? 'utf8' : settings.encoding;
  const child = spawn(file, list, typeof settings === 'function' ? {} : { ...settings, stdio: 'pipe' });
  const chunks = { stdout: [], stderr: [] };
  const limit = settings.maxBuffer ?? 1024 * 1024;
  let size = 0;
  let failed;
  for (const name of ['stdout', 'stderr']) {
    child[name].on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        failed = Object.assign(new RangeError(`${name} maxBuffer length exceeded`), { code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' });
        child.kill();
        return;
      }
      chunks[name].push(chunk);
    });
  }
  child.stdin.end();
  const collected = (name) => {
    const all = Buffer.concat(chunks[name]);
    return encoding && encoding !== 'buffer' ? all.toString(encoding) : all;
  };
  const timer = settings.timeout ? setTimeout(() => child.kill(settings.killSignal ?? 'SIGTERM'), settings.timeout) : undefined;
  child.on('error', (error) => {
    failed = error;
  });
  child.on('close', (code, signal) => {
    clearTimeout(timer);
    const [stdout, stderr] = [collected('stdout'), collected('stderr')];
    let error = failed ?? null;
    if (!error && (code !== 0 || signal)) error = Object.assign(new Error(`Command failed: ${[file, ...list].join(' ')}\n${stderr}`), { code, signal, killed: child.killed, cmd: [file, ...list].join(' ') });
    if (error) Object.assign(error, { stdout, stderr });
    done?.(error, stdout, stderr);
  });
  return child;
}

export const exec = (command, options, callback) => {
  const settings = typeof options === 'function' ? {} : options ?? {};
  return execFile(settings.shell ?? '/bin/sh', ['-c', command], { ...settings, shell: false }, typeof options === 'function' ? options : callback);
};

const promisified = (work) => (...args) => new Promise((resolve, reject) => {
  work(...args, (error, stdout, stderr) => (error ? reject(error) : resolve({ stdout, stderr })));
});
execFile[Symbol.for('nodejs.util.promisify.custom')] = promisified(execFile);
exec[Symbol.for('nodejs.util.promisify.custom')] = promisified(exec);

const absent = (name) => () => {
  throw new Error(`child_process.${name} is not available in the page`);
};
export const spawnSync = absent('spawnSync');
export const execSync = absent('execSync');
export const execFileSync = absent('execFileSync');
export const fork = absent('fork');

export default { ChildProcess, spawn, exec, execFile, spawnSync, execSync, execFileSync, fork };
