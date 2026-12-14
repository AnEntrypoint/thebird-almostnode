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
  os,
  url: { fileURLToPath, pathToFileURL },
  utilTypes: { isPromise: (value) => value instanceof Promise },
  asyncHooks: { AsyncLocalStorage },
  module: { createRequire: () => unavailable('module').createRequire(), stripTypeScriptTypes: unavailable('module').stripTypeScriptTypes },
  fs: unavailable('fs'),
  fsPromises: unavailable('fs/promises'),
  childProcess: unavailable('child_process'),
  process: createProcess(),
});
