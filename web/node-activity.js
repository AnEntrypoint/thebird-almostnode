import { fetchLocalServer, setServerOwnerCallback } from './engine/shims/http.js';
import { captureStores } from './engine/shims/async_hooks.js';

const native = {
  setTimeout: globalThis.setTimeout.bind(globalThis),
  clearTimeout: globalThis.clearTimeout.bind(globalThis),
  setInterval: globalThis.setInterval.bind(globalThis),
  clearInterval: globalThis.clearInterval.bind(globalThis),
  fetch: globalThis.fetch?.bind(globalThis),
};

let current = null;
let installed = false;
const handles = new Map();
let nextHandle = 2 ** 30;

const fail = (scope, error) => {
  if (!scope.onError) throw error;
  scope.onError(error);
};

const guarded = (scope, callback, args) => {
  try {
    callback(...args);
  } catch (error) {
    fail(scope, error);
  }
};

export const guard = (callback) => {
  const scope = current;
  return scope ? (...args) => guarded(scope, callback, args) : callback;
};

const living = (scope) => {
  const seen = new Set();
  let at = scope;
  while (at?.dead && !seen.has(at)) {
    seen.add(at);
    at = at.outer;
  }
  return at?.dead ? null : at ?? null;
};

const enter = (scope) => {
  const previous = current;
  current = scope;
  native.setTimeout(() => {
    if (current === scope) current = living(previous);
  }, 0);
};

export const adopt = (callback) => {
  const scope = current;
  if (!scope) return callback;
  return (...args) => {
    if (!scope.dead) enter(scope);
    return callback(...args);
  };
};

const install = () => {
  if (installed) return;
  installed = true;
  setServerOwnerCallback((server) => {
    if (!current) return;
    current.servers.add(server);
    server._held = current.holds === true;
  });
  const release = (entry) => {
    if (!entry.counted) return;
    entry.counted = false;
    if (!entry.scope.dead) entry.scope.pending -= 1;
  };
  const retain = (entry) => {
    if (entry.counted || !entry.live || entry.scope.dead) return;
    entry.counted = true;
    entry.scope.pending += 1;
  };
  const stop = (entry) => {
    entry.live = false;
    release(entry);
    handles.delete(entry.key);
    (entry.every ? native.clearInterval : native.clearTimeout)(entry.native);
  };
  const schedule = (callback, delay, args, every) => {
    const scope = current;
    const stores = captureStores();
    const key = nextHandle++;
    const entry = { key, scope, live: true, counted: false, every, native: null };
    const fire = () => {
      if (!every) {
        entry.live = false;
        release(entry);
        handles.delete(key);
      }
      enter(scope);
      if (stores) stores(() => guarded(scope, callback, args));
      else guarded(scope, callback, args);
    };
    const start = () => {
      entry.native = every ? native.setInterval(fire, delay) : native.setTimeout(fire, delay);
    };
    const handle = {
      _id: key,
      ref: () => {
        retain(entry);
        return handle;
      },
      unref: () => {
        release(entry);
        return handle;
      },
      hasRef: () => entry.counted,
      refresh: () => {
        if (!entry.live) return handle;
        (every ? native.clearInterval : native.clearTimeout)(entry.native);
        start();
        return handle;
      },
      close: () => {
        if (entry.live) stop(entry);
        return handle;
      },
      [Symbol.toPrimitive]: () => key,
    };
    entry.handle = handle;
    handles.set(key, entry);
    retain(entry);
    start();
    return handle;
  };
  const cancel = (fallback) => (timer) => {
    const key = typeof timer === 'object' && timer !== null ? timer._id : timer;
    const entry = handles.get(key);
    if (entry) stop(entry);
    else fallback(timer);
  };
  globalThis.setTimeout = (callback, delay, ...args) => {
    const scope = current;
    if (typeof callback !== 'function' || !scope) return native.setTimeout(callback, delay, ...args);
    if (scope.dead) return 0;
    return schedule(callback, delay, args, false);
  };
  globalThis.setInterval = (callback, delay, ...args) => {
    const scope = current;
    if (typeof callback !== 'function' || !scope) return native.setInterval(callback, delay, ...args);
    if (scope.dead) return 0;
    return schedule(callback, delay, args, true);
  };
  globalThis.clearInterval = cancel(native.clearInterval);
  globalThis.clearTimeout = cancel(native.clearTimeout);
  if (native.fetch) {
    globalThis.fetch = (...args) => {
      const scope = current;
      const request = fetchLocalServer(args[0], args[1], { refuse: scope !== null }).then((reply) => reply ?? native.fetch(...args));
      if (!scope) return request;
      scope.pending += 1;
      let held = true;
      const settled = () => {
        if (!held) return;
        held = false;
        if (!scope.dead) scope.pending -= 1;
      };
      request.then((response) => (response?._thebirdFinished ? response._thebirdFinished.then(settled) : settled()), settled);
      return request;
    };
  }
};

export const createScope = (onError, { holds = false } = {}) => {
  install();
  const scope = { pending: 0, dead: false, outer: null, onError, servers: new Set(), holds };
  return {
    dispose: () => {
      scope.dead = true;
      scope.pending = 0;
      if (current === scope) current = living(scope.outer);
      for (const entry of [...handles.values()]) {
        if (entry.scope !== scope) continue;
        entry.live = false;
        entry.counted = false;
        handles.delete(entry.key);
        (entry.every ? native.clearInterval : native.clearTimeout)(entry.native);
      }
    },
    run: (work) => {
      if (current !== scope) scope.outer = current;
      enter(scope);
      return work();
    },
    idle: () => scope.pending === 0,
    pending: () => scope.pending,
    serving: () => [...scope.servers].some((server) => server.listening),
    release: () => {
      for (const server of scope.servers) {
        if (server.listening) server.close();
      }
      scope.servers.clear();
    },
  };
};

export const hold = () => {
  const scope = current;
  if (!scope || scope.dead) return () => {};
  scope.pending += 1;
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    if (!scope.dead) scope.pending -= 1;
  };
};

export const nativeSetTimeout = native.setTimeout;
