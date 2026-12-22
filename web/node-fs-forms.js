import { ioCallback } from './node-activity.js';
import { abortError, callbackArg, codedError } from './node-errors.js';
import { createFileHandles } from './node-fs-handles.js';
import { copyWith } from './node-fs-copy.js';
import { fsError } from './node-fs-values.js';

const PROMISIFY = Symbol.for('nodejs.util.promisify.custom');
const PROMISED = ['access', 'copyFile', 'glob', 'mkdir', 'mkdtemp', 'readdir', 'readlink', 'rename', 'rm', 'rmdir', 'stat', 'statfs', 'symlink', 'truncate', 'unlink', 'link', 'lstat', 'chmod', 'chown', 'lchown', 'utimes', 'lutimes'];
const READ_SIZE = 16384;

const named = (name, length, fn) => Object.defineProperties(fn, { name: { value: name, configurable: true }, length: { value: length, configurable: true } });
const isArgumentError = (error) => (error instanceof TypeError || error instanceof RangeError) && String(error.code).startsWith('ERR_');

const settled = (work) => {
  try {
    return { value: work() };
  } catch (error) {
    return { error };
  }
};

export const promised = (work, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) {
    reject(abortError(signal));
    return;
  }
  const outcome = settled(work);
  ioCallback(() => {
    if (signal?.aborted) reject(abortError(signal));
    else if ('error' in outcome) reject(outcome.error);
    else resolve(outcome.value);
  });
});

const deliver = (work, done, extra) => {
  const outcome = settled(work);
  if (isArgumentError(outcome.error)) throw outcome.error;
  ioCallback(() => {
    if ('error' in outcome) done(outcome.error);
    else if (extra) done(null, outcome.value, extra());
    else if (outcome.value === undefined) done(null);
    else done(null, outcome.value);
  });
};

const split = (args) => {
  const given = [...args];
  while (given.length > 0 && given.at(-1) === undefined) given.pop();
  const done = typeof given.at(-1) === 'function' ? given.pop() : undefined;
  return { given, done };
};

const withCallback = (shim, name) => (...args) => {
  const { given, done } = split(args);
  const settings = given[1];
  const signal = name === 'readFile' ? settings?.signal : name === 'writeFile' || name === 'appendFile' ? given[2]?.signal : undefined;
  callbackArg(done);
  if (signal?.aborted) ioCallback(() => done(abortError(signal)));
  else deliver(() => shim[`${name}Sync`](...given), done);
};

const SHAPES = {
  exists: (shim) => (path, done) => {
    callbackArg(done);
    ioCallback(() => done(shim.existsSync(path)));
  },
  close: (shim) => (fd, done = (error) => { if (error) throw error; }) => deliver(() => shim.closeSync(fd), callbackArg(done)),
  read: (shim) => (fd, ...args) => {
    const { given: [buffer, ...rest], done } = split(args);
    callbackArg(done);
    const whole = !ArrayBuffer.isView(buffer);
    const target = whole ? buffer?.buffer ?? globalThis.Buffer.alloc(READ_SIZE) : buffer;
    deliver(() => shim.readSync(fd, target, ...(whole ? [buffer ?? {}] : rest)), done, () => target);
  },
  write: (shim) => (fd, data, ...args) => {
    const { given, done } = split(args);
    deliver(() => shim.writeSync(fd, data, ...given), callbackArg(done), () => data);
  },
  readv: (shim) => (fd, buffers, ...args) => {
    const { given, done } = split(args);
    deliver(() => shim.readvSync(fd, buffers, ...given), callbackArg(done), () => buffers);
  },
  writev: (shim) => (fd, buffers, ...args) => {
    const { given, done } = split(args);
    deliver(() => shim.writevSync(fd, buffers, ...given), callbackArg(done), () => buffers);
  },
};

const customPromises = (shim) => {
  const pair = (name, count, held) => {
    const start = shim[name];
    Object.defineProperty(start, PROMISIFY, { configurable: true, value: (...args) => new Promise((resolve, reject) => start(...args, (error, amount, data) => (error ? reject(error) : resolve({ [count]: amount, [held]: data })))) });
  };
  pair('read', 'bytesRead', 'buffer');
  pair('write', 'bytesWritten', 'buffer');
  pair('readv', 'bytesRead', 'buffers');
  pair('writev', 'bytesWritten', 'buffers');
  Object.defineProperty(shim.exists, PROMISIFY, { configurable: true, value: (path) => new Promise((resolve) => shim.exists(path, resolve)) });
};

export const addCallbacks = (shim) => {
  const SKIPPED = new Set(['mkdtempDisposable']);
  for (const syncName of Object.keys(shim)) {
    const name = syncName.slice(0, -4);
    if (!syncName.endsWith('Sync') || typeof shim[syncName] !== 'function' || SKIPPED.has(name)) continue;
    if (!shim[syncName].name.endsWith('Sync')) named(syncName, shim[syncName].length, shim[syncName]);
    shim[name] = named(name, shim[syncName].length + 1, (SHAPES[name] ?? ((held) => withCallback(held, name)))(shim));
  }
  shim.realpath.native = named('native', 3, (...args) => {
    const { given, done } = split(args);
    deliver(() => shim.realpathSync.native(...given), callbackArg(done));
  });
  shim.openAsBlob = named('openAsBlob', 1, (path, options = {}) => promised(() => new Blob([shim.readFileSync(path)], { type: options.type ?? '' })));
  customPromises(shim);
};

export const addPromises = (shim, where) => {
  const { promises } = shim;
  const define = (name, length, fn) => {
    promises[name] = named(name, length, fn);
  };
  for (const name of PROMISED) define(name, shim[`${name}Sync`].length, (...args) => promised(() => shim[`${name}Sync`](...args)));
  define('realpath', 2, (...args) => promised(() => shim.realpathSync.native(...args)));
  define('opendir', 2, (path, options) => promised(() => {
    try {
      return shim.opendirSync(path, options);
    } catch (error) {
      throw error.syscall === 'opendir' ? fsError(error.code, 'opendir', String(path)) : error;
    }
  }));
  define('mkdtempDisposable', 2, (prefix, options) => promised(() => {
    const { path, remove } = shim.mkdtempDisposableSync(prefix, options);
    const later = async () => remove();
    return { path, remove: later, [Symbol.asyncDispose]: later };
  }));
  define('cp', 3, (...args) => promised(() => copyWith(shim, where, true)(...args)));
  define('glob', 2, async function* (patterns, options) {
    yield* await promised(() => shim.globSync(patterns, options));
  });
  const { open, readFile, writeFile, appendFile } = createFileHandles(shim, promised);
  define('open', 3, open);
  define('readFile', 2, readFile);
  define('writeFile', 3, writeFile);
  define('appendFile', 3, appendFile);
  define('lchmod', 2, async () => {
    throw codedError(Error, 'ERR_METHOD_NOT_IMPLEMENTED', 'The lchmod() method is not implemented');
  });
  promises.constants = shim.constants;
};
