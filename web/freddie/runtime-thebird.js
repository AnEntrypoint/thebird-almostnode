import { sha1 } from '@noble/hashes/legacy.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { Buffer } from 'buffer/index.js';
import inspect from 'object-inspect';
import { posix } from 'gm-lib';
import { AsyncLocalStorage } from './async-local-storage.js';
import { WORKSPACE, entriesOf, typeOf } from './host-fs.js';

const unavailable = (module, present = {}) => new Proxy({ constants: {}, ...present }, {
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

const coded = async (run) => {
  try {
    return await run();
  } catch (error) {
    const code = /^(ENOENT|ENOTDIR|EACCES)\b/.exec(String(error?.message))?.[1];
    throw code && !error.code ? Object.assign(error, { code }) : error;
  }
};

const statOf = async (path) => {
  const info = await fsOp({ op: 'stat', path });
  if (!info.exists) throw Object.assign(new Error(`ENOENT: no such file or directory, stat '${path}'`), { code: 'ENOENT' });
  const type = typeOf(info);
  return { size: info.size ?? 0, mtimeMs: info.mtimeMs ?? 0, isDirectory: () => type === 'directory', isFile: () => type === 'file', isSymbolicLink: () => type === 'symlink' };
};

const fsPromises = {
  stat: statOf,
  lstat: statOf,
  realpath: async (path) => {
    const resolved = posix.resolve(WORKSPACE, String(path));
    await statOf(resolved);
    return resolved;
  },
  mkdir: async (path, options) => {
    await fsOp({ op: 'mkdir', path, recursive: options?.recursive === true });
  },
  readFile: async (path, options) => {
    const encoding = typeof options === 'string' ? options : options?.encoding;
    const resolved = posix.resolve(WORKSPACE, String(path));
    const result = await coded(() => fsOp({ op: 'read', path: resolved, maxBytes: 16 * 1024 * 1024 }));
    if (result.binary) {
      const { base64 } = await fsOp({ op: 'readBase64', path: resolved });
      const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
      return encoding ? new TextDecoder().decode(bytes) : bytes;
    }
    return encoding ? result.text : new TextEncoder().encode(result.text);
  },
  statfs: async () => {
    const estimate = await globalThis.navigator?.storage?.estimate?.();
    if (!estimate?.quota) throw Object.assign(new Error('ENOSYS: function not implemented, statfs'), { code: 'ENOSYS' });
    const bsize = 4096;
    return { bsize, blocks: Math.floor(estimate.quota / bsize), bavail: Math.floor(Math.max(0, estimate.quota - (estimate.usage ?? 0)) / bsize) };
  },
  opendir: async (path) => {
    const listing = await coded(() => fsOp({ op: 'list', path }));
    const entries = entriesOf(listing).map(({ name, directory }) => ({ name, isDirectory: () => directory, isFile: () => !directory, isSymbolicLink: () => false }));
    let at = 0;
    return { read: async () => entries[at++] ?? null, close: async () => {} };
  },
};

const HASHES = { sha1, sha256 };

const crypto = {
  createHash(name) {
    const hash = HASHES[name].create();
    return {
      update(data, encoding) {
        hash.update(Buffer.from(data, encoding));
        return this;
      },
      digest(encoding) {
        const bytes = Buffer.from(hash.digest());
        return encoding ? bytes.toString(encoding) : bytes;
      },
    };
  },
  randomBytes: (size) => Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(size))),
  randomUUID: () => globalThis.crypto.randomUUID(),
};

const cores = () => globalThis.navigator?.hardwareConcurrency ?? 1;

const os = {
  constants: { signals: {} },
  availableParallelism: cores,
  cpus: () => Array.from({ length: cores() }, () => ({ model: 'browser', speed: 0, times: { user: 0, nice: 0, sys: 0, idle: 0, irq: 0 } })),
  freemem: () => 0,
  homedir: () => WORKSPACE,
  loadavg: () => [0, 0, 0],
  networkInterfaces: () => ({}),
  platform: () => 'browser',
  release: () => '0.0.0',
  tmpdir: () => '/tmp',
  totalmem: () => 0,
};

const fileURLToPath = (url) => decodeURIComponent(new URL(url).pathname);
const pathToFileURL = (path) => new URL(`file://${encodeURI(posix.resolve(WORKSPACE, path)).replace(/[?#]/g, encodeURIComponent)}`);
const promisify = (work) => (...args) => new Promise((resolve, reject) => work(...args, (error, value) => (error ? reject(error) : resolve(value))));

const sleep = (ms, value) => new Promise((resolve) => setTimeout(resolve, ms, value));

const printer = (level) => ({ write: (text) => console[level](String(text).replace(/\n$/, '')), isTTY: false });

const hrtime = Object.assign((previous) => {
  const now = performance.now();
  const seconds = Math.floor(now / 1000);
  const nanoseconds = Math.floor((now % 1000) * 1e6);
  return previous ? [seconds - previous[0], nanoseconds - previous[1]] : [seconds, nanoseconds];
}, { bigint: () => BigInt(Math.floor(performance.now() * 1e6)) });

const listeners = new Map();
const listening = (event) => listeners.get(event) ?? [];

const pageProcess = {
  env: {},
  argv: ['freddie-page-host'],
  execArgv: [],
  execPath: 'freddie-page-host',
  platform: 'browser',
  versions: { node: '0.0.0' },
  pid: 1,
  cwd: () => WORKSPACE,
  exit: (code) => {
    throw new Error(`process.exit(${code}) called in the page host`);
  },
  nextTick: (callback, ...args) => queueMicrotask(() => callback(...args)),
  hrtime,
  uptime: () => performance.now() / 1000,
  memoryUsage: () => ({ rss: 0, heapTotal: 0, heapUsed: 0, external: 0, arrayBuffers: 0 }),
  stdout: printer('log'),
  stderr: printer('error'),
  stdin: { isTTY: false },
  on(event, listener) {
    listeners.set(event, [...listening(event), listener]);
    return this;
  },
  off(event, listener) {
    listeners.set(event, listening(event).filter((candidate) => candidate !== listener));
    return this;
  },
  emit(event, ...args) {
    listening(event).forEach((listener) => listener(...args));
    return listening(event).length > 0;
  },
};

const sameEntries = (left, right, equal) => left.length === right.length && left.every(([key, value], at) => key === right[at][0] && equal(value, right[at][1]));

const isDeepStrictEqual = (left, right) => {
  if (Object.is(left, right)) return true;
  if (typeof left !== 'object' || typeof right !== 'object' || left === null || right === null) return false;
  if (Object.getPrototypeOf(left) !== Object.getPrototypeOf(right)) return false;
  if (left instanceof Date) return Object.is(left.getTime(), right.getTime());
  if (left instanceof Map) return sameEntries([...left], [...right], isDeepStrictEqual);
  if (left instanceof Set) return left.size === right.size && [...left].every((value) => right.has(value));
  const keys = Reflect.ownKeys(left).filter((key) => Object.prototype.propertyIsEnumerable.call(left, key));
  const other = Reflect.ownKeys(right).filter((key) => Object.prototype.propertyIsEnumerable.call(right, key));
  return keys.length === other.length && keys.every((key) => Object.prototype.hasOwnProperty.call(right, key) && isDeepStrictEqual(left[key], right[key]));
};

export const thebirdRuntime = {
  buffer: { Buffer, constants: { MAX_LENGTH: 2 ** 32, MAX_STRING_LENGTH: 2 ** 29 - 24 } },
  path: { ...posix, posix, win32: posix, toNamespacedPath: (path) => path },
  crypto,
  os,
  url: { fileURLToPath, pathToFileURL },
  util: unavailable('util', { TextDecoder, inspect, promisify, isDeepStrictEqual }),
  utilTypes: { isPromise: (value) => value instanceof Promise },
  asyncHooks: { AsyncLocalStorage },
  timersPromises: { scheduler: { yield: () => sleep(0), wait: sleep }, setTimeout: sleep },
  fsPromises: unavailable('fs/promises', fsPromises),
  process: pageProcess,
  fs: unavailable('fs'),
  childProcess: unavailable('child_process'),
  module: unavailable('module'),
  vm: unavailable('vm'),
};
