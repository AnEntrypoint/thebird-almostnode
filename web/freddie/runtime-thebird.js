import { Buffer } from '../shims/buffer.js';
import * as crypto from '../shims/crypto.js';
import { posix } from '../shims/path.js';
import * as os from '../engine/shims/os.js';
import { fileURLToPath, pathToFileURL } from '../engine/shims/url.js';
import { AsyncLocalStorage } from './async-local-storage.js';

const unavailable = (module) => new Proxy({ constants: {} }, {
  get: (target, name) => {
    if (name in target || typeof name === 'symbol') return target[name];
    return () => {
      throw new Error(`${module}.${name} is not available in the page host: go through the thebird file system and shell providers`);
    };
  },
});

let boundHost;
export const bindRuntimeHost = (host) => {
  boundHost = host;
};

const fsOp = (payload) => {
  if (!boundHost) throw new Error('fs/promises is not available before the page host is bound');
  return boundHost.fsOp(payload);
};

const enoent = (path, verb) => Object.assign(new Error(`ENOENT: no such file or directory, ${verb} '${path}'`), { code: 'ENOENT' });

const statOf = async (path) => {
  const info = await fsOp({ op: 'stat', path });
  if (!info.exists) throw enoent(path, 'stat');
  const directory = info.type === 'directory';
  const link = info.type === 'symlink';
  return {
    size: info.size ?? 0,
    mtimeMs: info.mtimeMs ?? 0,
    isDirectory: () => directory,
    isFile: () => info.type === 'file',
    isSymbolicLink: () => link,
  };
};

const fsPromises = {
  stat: statOf,
  lstat: statOf,
  realpath: async (path) => {
    const resolved = posix.resolve('/workspace', String(path));
    await statOf(resolved);
    return resolved;
  },
  mkdir: async (path, options) => {
    await fsOp({ op: 'mkdir', path, recursive: options?.recursive === true });
  },
  opendir: async (path) => {
    const listing = await fsOp({ op: 'list', path });
    const entries = listing.entries.map((entry, at) => {
      const directory = listing.kinds[at] === 'directory';
      return { name: entry.replace(/\/$/, ''), isDirectory: () => directory, isFile: () => !directory, isSymbolicLink: () => false };
    });
    let at = 0;
    return { read: async () => entries[at++] ?? null, close: async () => {} };
  },
  constants: {},
};

const createProcess = () => {
  const listeners = new Map();
  const write = (level) => ({ write: (text) => console[level](String(text).replace(/\n$/, '')), isTTY: false });
  return {
    env: {},
    argv: ['freddie-page-host'],
    execArgv: [],
    execPath: 'freddie-page-host',
    platform: 'browser',
    versions: { node: '0.0.0' },
    pid: 1,
    cwd: () => '/workspace',
    exit: (code) => {
      throw new Error(`process.exit(${code}) called in the page host`);
    },
    nextTick: (callback, ...args) => queueMicrotask(() => callback(...args)),
    hrtime: Object.assign((previous) => {
      const now = performance.now();
      const seconds = Math.floor(now / 1000);
      const nanoseconds = Math.floor((now % 1000) * 1e6);
      return previous ? [seconds - previous[0], nanoseconds - previous[1]] : [seconds, nanoseconds];
    }, { bigint: () => BigInt(Math.floor(performance.now() * 1e6)) }),
    uptime: () => performance.now() / 1000,
    memoryUsage: () => ({ rss: 0, heapTotal: 0, heapUsed: 0, external: 0, arrayBuffers: 0 }),
    stdout: write('log'),
    stderr: write('error'),
    stdin: { isTTY: false },
    on(event, listener) {
      listeners.set(event, [...(listeners.get(event) ?? []), listener]);
      return this;
    },
    off(event, listener) {
      listeners.set(event, (listeners.get(event) ?? []).filter((candidate) => candidate !== listener));
      return this;
    },
    emit(event, ...args) {
      (listeners.get(event) ?? []).forEach((listener) => listener(...args));
      return (listeners.get(event) ?? []).length > 0;
    },
  };
};

export const createThebirdRuntime = () => ({
  buffer: { Buffer, constants: { MAX_LENGTH: 2 ** 32, MAX_STRING_LENGTH: 2 ** 29 - 24 } },
  path: { ...posix, posix, win32: posix, toNamespacedPath: (path) => path },
  crypto,
  os: { ...os, homedir: () => '/workspace' },
  url: { fileURLToPath, pathToFileURL },
  utilTypes: { isPromise: (value) => value instanceof Promise },
  asyncHooks: { AsyncLocalStorage },
  module: { createRequire: () => unavailable('module').createRequire(), stripTypeScriptTypes: unavailable('module').stripTypeScriptTypes },
  fs: unavailable('fs'),
  fsPromises,
  timersPromises: {
    scheduler: { yield: () => new Promise((resolve) => setTimeout(resolve, 0)), wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)) },
    setTimeout: (ms, value) => new Promise((resolve) => setTimeout(resolve, ms, value)),
  },
  childProcess: unavailable('child_process'),
  process: createProcess(),
});
