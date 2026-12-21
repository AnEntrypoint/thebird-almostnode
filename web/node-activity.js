import { fetchLocalServer, setServerOwnerCallback } from './engine/shims/http.js';

const native = {
  setTimeout: globalThis.setTimeout.bind(globalThis),
  clearTimeout: globalThis.clearTimeout.bind(globalThis),
  setInterval: globalThis.setInterval.bind(globalThis),
  clearInterval: globalThis.clearInterval.bind(globalThis),
  fetch: globalThis.fetch?.bind(globalThis),
};

let current = null;
let installed = false;
const timers = new Map();
const intervals = new Map();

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

const enter = (scope) => {
  const previous = current;
  current = scope;
  native.setTimeout(() => {
    if (current === scope) current = previous;
  }, 0);
};

const install = () => {
  if (installed) return;
  installed = true;
  setServerOwnerCallback((server) => {
    if (!current) return;
    current.servers.add(server);
    server._held = current.holds === true;
  });
  globalThis.setTimeout = (callback, delay, ...args) => {
    const scope = current;
    if (typeof callback !== 'function' || !scope) return native.setTimeout(callback, delay, ...args);
    if (scope.dead) return 0;
    scope.pending += 1;
    const id = native.setTimeout(() => {
      timers.delete(id);
      scope.pending -= 1;
      enter(scope);
      guarded(scope, callback, args);
    }, delay);
    timers.set(id, scope);
    return id;
  };
  globalThis.setInterval = (callback, delay, ...args) => {
    const scope = current;
    if (typeof callback !== 'function' || !scope) return native.setInterval(callback, delay, ...args);
    if (scope.dead) return 0;
    const id = native.setInterval(() => {
      enter(scope);
      guarded(scope, callback, args);
    }, delay);
    intervals.set(id, scope);
    return id;
  };
  globalThis.clearInterval = (id) => {
    intervals.delete(id);
    return native.clearInterval(id);
  };
  globalThis.clearTimeout = (id) => {
    const scope = timers.get(id);
    if (scope) {
      timers.delete(id);
      scope.pending -= 1;
    }
    return native.clearTimeout(id);
  };
  if (native.fetch) {
    globalThis.fetch = (...args) => {
      const scope = current;
      const request = fetchLocalServer(args[0], args[1], { refuse: scope !== null }).then((reply) => reply ?? native.fetch(...args));
      if (!scope) return request;
      scope.pending += 1;
      const settled = () => {
        scope.pending -= 1;
      };
      request.then(settled, settled);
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
      if (current === scope) current = scope.outer?.dead === false ? scope.outer : null;
      for (const [id, owner] of timers) {
        if (owner !== scope) continue;
        timers.delete(id);
        native.clearTimeout(id);
      }
      for (const [id, owner] of intervals) {
        if (owner !== scope) continue;
        intervals.delete(id);
        native.clearInterval(id);
      }
    },
    run: (work) => {
      scope.outer = current;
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
