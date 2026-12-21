import { EventEmitter } from './engine/shims/events.js';
import { hold } from './node-activity.js';
import { posix } from 'gm-lib';

const WATCH_POLL_MS = 100;
const STAT_POLL_MS = 5007;

const optionsOf = (options, listener) => (typeof options === 'function' ? { options: {}, listener: options } : { options: typeof options === 'string' ? { encoding: options } : options ?? {}, listener });

const snapshot = (shim, path, recursive) => {
  let stat;
  try {
    stat = shim.statSync(path);
  } catch {
    return null;
  }
  const key = `${stat.mtimeMs ?? stat.mtime?.getTime?.()}:${stat.size}`;
  if (!stat.isDirectory()) return { key, entries: null };
  const entries = new Map();
  const walk = (dir, prefix) => {
    for (const name of shim.readdirSync(dir)) {
      const child = `${dir}/${name}`.replace(/\/+/g, '/');
      const shown = prefix ? `${prefix}/${name}` : name;
      let info;
      try {
        info = shim.statSync(child);
      } catch {
        continue;
      }
      entries.set(shown, `${info.mtimeMs ?? info.mtime?.getTime?.()}:${info.size}`);
      if (recursive && info.isDirectory()) walk(child, shown);
    }
  };
  walk(path, '');
  return { key, entries };
};

const differences = (before, after, name) => {
  if (before === null && after === null) return [];
  if (before === null || after === null) return [['rename', name]];
  if (!before.entries || !after.entries) return before.key === after.key ? [] : [['change', name]];
  const events = [];
  for (const [entry, key] of after.entries) {
    if (!before.entries.has(entry)) events.push(['rename', entry]);
    else if (before.entries.get(entry) !== key) events.push(['change', entry]);
  }
  for (const entry of before.entries.keys()) if (!after.entries.has(entry)) events.push(['rename', entry]);
  return events;
};

class FSWatcher extends EventEmitter {
  #stop;
  #release = () => {};
  constructor(shim, path, options, listener) {
    super();
    if (listener) this.on('change', listener);
    const name = posix.basename(path);
    const recursive = options.recursive === true;
    let last = snapshot(shim, path, recursive);
    if (last === null) {
      const error = new Error(`ENOENT: no such file or directory, watch '${path}'`);
      Object.assign(error, { errno: -2, code: 'ENOENT', syscall: 'watch', path, filename: path });
      throw error;
    }
    const interval = setInterval(() => {
      const next = snapshot(shim, path, recursive);
      const events = differences(last, next, name);
      last = next;
      for (const [type, file] of events) this.emit('change', type, options.encoding === 'buffer' ? globalThis.Buffer.from(file) : file);
    }, WATCH_POLL_MS);
    interval?.unref?.();
    this.#stop = () => clearInterval(interval);
    if (options.persistent !== false) this.ref();
    if (options.signal) {
      if (options.signal.aborted) queueMicrotask(() => this.close());
      else options.signal.addEventListener('abort', () => this.close(), { once: true });
    }
  }
  close() {
    if (!this.#stop) return;
    this.#stop();
    this.#stop = null;
    this.#release();
    queueMicrotask(() => this.emit('close'));
  }
  ref() {
    if (this.#stop) {
      this.#release();
      this.#release = hold();
    }
    return this;
  }
  unref() {
    this.#release();
    this.#release = () => {};
    return this;
  }
}

class StatWatcher extends EventEmitter {
  #stop;
  #release = () => {};
  constructor(shim, path, options) {
    super();
    const read = () => {
      try {
        return shim.statSync(path);
      } catch {
        return null;
      }
    };
    const empty = () => ({ dev: 0, ino: 0, mode: 0, nlink: 0, uid: 0, gid: 0, size: 0, atimeMs: 0, mtimeMs: 0, ctimeMs: 0, atime: new Date(0), mtime: new Date(0), ctime: new Date(0), isFile: () => false, isDirectory: () => false });
    let last = read() ?? empty();
    const interval = setInterval(() => {
      const next = read() ?? empty();
      if (next.mtimeMs !== last.mtimeMs || next.size !== last.size) {
        const previous = last;
        last = next;
        this.emit('change', next, previous);
      }
    }, options.interval ?? STAT_POLL_MS);
    interval?.unref?.();
    this.#stop = () => clearInterval(interval);
    if (options.persistent !== false) this.#release = hold();
  }
  stop() {
    this.#stop?.();
    this.#stop = null;
    this.#release();
    this.emit('stop');
  }
  ref() {
    return this;
  }
  unref() {
    this.#release();
    this.#release = () => {};
    return this;
  }
}

export const installWatch = (shim, where) => {
  const statWatchers = new Map();
  shim.watch = (path, options, listener) => {
    const parsed = optionsOf(options, listener);
    return new FSWatcher(shim, where(path), parsed.options, parsed.listener);
  };
  shim.watchFile = (path, options, listener) => {
    const parsed = optionsOf(options, listener);
    const target = where(path);
    let watcher = statWatchers.get(target);
    if (!watcher) {
      watcher = new StatWatcher(shim, target, parsed.options);
      statWatchers.set(target, watcher);
    }
    watcher.on('change', parsed.listener);
    return watcher;
  };
  shim.unwatchFile = (path, listener) => {
    const target = where(path);
    const watcher = statWatchers.get(target);
    if (!watcher) return;
    if (listener) watcher.removeListener('change', listener);
    else watcher.removeAllListeners('change');
    if (watcher.listenerCount('change') === 0) {
      watcher.stop();
      statWatchers.delete(target);
    }
  };
  if (shim.promises) {
    shim.promises.watch = (path, options = {}) => {
      const watcher = shim.watch(path, options);
      const queue = [];
      let wake = null;
      let done = false;
      watcher.on('change', (eventType, filename) => {
        queue.push({ eventType, filename });
        wake?.();
      });
      watcher.on('close', () => {
        done = true;
        wake?.();
      });
      return {
        async next() {
          while (queue.length === 0 && !done) await new Promise((resolve) => { wake = resolve; });
          wake = null;
          if (queue.length > 0) return { value: queue.shift(), done: false };
          if (options.signal?.aborted) {
            const error = new Error('The operation was aborted', { cause: options.signal.reason });
            error.name = 'AbortError';
            error.code = 'ABORT_ERR';
            throw error;
          }
          return { value: undefined, done: true };
        },
        async return() {
          watcher.close();
          return { value: undefined, done: true };
        },
        [Symbol.asyncIterator]() {
          return this;
        },
      };
    };
  }
};
