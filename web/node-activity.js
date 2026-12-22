import { NODE_FETCH_HEADERS, fetchLocalServer } from './engine/shims/http.js';
import { setIoHooks } from './engine/shims/io-scope.js';
import { soon } from './soon.js';
import { captureStores } from './engine/shims/async_hooks.js';
import * as timersPromises from './engine/shims/timers_promises.js';
import { callbackArg } from './node-errors.js';

const native = {
  setTimeout: globalThis.setTimeout.bind(globalThis),
  clearTimeout: globalThis.clearTimeout.bind(globalThis),
  setInterval: globalThis.setInterval.bind(globalThis),
  clearInterval: globalThis.clearInterval.bind(globalThis),
  fetch: globalThis.fetch?.bind(globalThis),
  queueMicrotask: globalThis.queueMicrotask.bind(globalThis),
};

const PROMISIFY = Symbol.for('nodejs.util.promisify.custom');
const TIMEOUT_MAX = 2 ** 31 - 1;
const delayOf = (delay) => {
  const wait = Number(delay);
  return wait >= 1 && wait <= TIMEOUT_MAX ? Math.trunc(wait) : 1;
};

const checkCallback = (callback) => callbackArg(callback, 'callback');

let current = null;
let installed = false;
const handles = new Map();
let nextHandle = 2 ** 30;
const scopes = [];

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

const ticks = [];
let running = 0;
let draining = false;
let armed = false;

const runIn = (scope, stores, callback, args) => {
  if (scope.dead) return;
  if (current !== scope) enter(scope);
  if (stores) stores(() => guarded(scope, callback, args));
  else guarded(scope, callback, args);
};

const drainTicks = () => {
  if (draining) return;
  draining = true;
  try {
    for (let tick = ticks.shift(); tick; tick = ticks.shift()) {
      if (tick.scope.dead) continue;
      tick.scope.pending -= 1;
      runIn(tick.scope, tick.stores, tick.callback, tick.args);
    }
  } finally {
    draining = false;
  }
};

const phase = (work) => {
  running += 1;
  try {
    return work();
  } finally {
    running -= 1;
    if (running === 0) drainTicks();
  }
};

const armTicks = () => {
  if (armed) return;
  armed = true;
  soon(() => {
    armed = false;
    drainTicks();
  });
};

export const nextTick = (callback, ...args) => {
  checkCallback(callback);
  const scope = current;
  if (!scope || scope.dead) {
    native.queueMicrotask(() => callback(...args));
    return;
  }
  scope.pending += 1;
  ticks.push({ scope, callback, args, stores: captureStores() });
  if (running === 0) armTicks();
};

export const ioCallback = (callback) => {
  const scope = current;
  if (!scope || scope.dead) {
    native.queueMicrotask(callback);
    return;
  }
  const stores = captureStores();
  const fire = () => {
    if (scope.dead) return;
    scope.pending -= 1;
    drainTicks();
    phase(() => runIn(scope, stores, callback, []));
  };
  scope.pending += 1;
  if (scope.starting) scope.starting.io.push(fire);
  else soon(() => soon(fire));
};

const started = (scope) => {
  const { immediates, io, timers } = scope.starting;
  scope.starting = null;
  if (immediates.length === 0 && io.length === 0) return;
  const release = () => {
    for (const fire of [...immediates, ...io]) soon(fire);
  };
  if (timers || immediates.length > 0) native.setTimeout(release, 1);
  else release();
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

const lingering = (scope, work) => {
  const previous = current;
  current = scope;
  try {
    return work();
  } finally {
    if (current === scope) current = living(previous);
  }
};

export const adopt = (callback) => {
  const scope = current;
  if (!scope) return callback;
  return (...args) => {
    if (!scope.dead) enter(scope);
    return callback(...args);
  };
};

const outside = (scope, stores, callback, args) => {
  const previous = current;
  current = null;
  try {
    if (stores) stores(() => callback(...args));
    else callback(...args);
  } catch (error) {
    if (!scope) throw error;
    scope.lingering(error);
  } finally {
    current = previous;
  }
};

const holdIn = (scope) => {
  if (!scope || scope.dead) return () => {};
  scope.pending += 1;
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    if (!scope.dead) scope.pending -= 1;
  };
};

const ioFor = (scope) => {
  const stores = captureStores();
  return {
    run: (callback, ...args) => {
      if (scope && !scope.dead) {
        drainTicks();
        phase(() => runIn(scope, stores, callback, args));
      } else if (!scope || scope.lingering) outside(scope, stores, callback, args);
    },
    hold: () => holdIn(scope),
    onEnd: (callback) => {
      scope?.endings.add(callback);
      return () => scope?.endings.delete(callback);
    },
  };
};

const install = () => {
  if (installed) return;
  installed = true;
  setIoHooks({
    scope: () => ioFor(current),
    outside: () => ioFor(null),
    own: (server) => {
      if (!current) return;
      current.servers.add(server);
      server._held = current.holds === true;
    },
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
      drainTicks();
      phase(() => runIn(scope, stores, callback, args));
    };
    const wait = delayOf(delay);
    if (wait === 1 && scope.starting) scope.starting.timers = true;
    const start = () => {
      entry.native = every ? native.setInterval(fire, wait) : native.setTimeout(fire, wait);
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
    if (!scope) return native.setTimeout(callback, delay, ...args);
    checkCallback(callback);
    if (scope.dead) return 0;
    return schedule(callback, delay, args, false);
  };
  globalThis.setTimeout[PROMISIFY] = timersPromises.setTimeout;
  globalThis.setInterval = (callback, delay, ...args) => {
    const scope = current;
    if (!scope) return native.setInterval(callback, delay, ...args);
    checkCallback(callback);
    if (scope.dead) return 0;
    return schedule(callback, delay, args, true);
  };
  globalThis.queueMicrotask = (callback) => {
    const scope = current;
    if (!scope) {
      native.queueMicrotask(callback);
      return;
    }
    checkCallback(callback);
    const stores = captureStores();
    native.queueMicrotask(() => runIn(scope, stores, callback, []));
  };
  globalThis.setImmediate = (callback, ...args) => {
    checkCallback(callback);
    const scope = current;
    const stores = captureStores();
    const entry = { live: true, counted: scope !== null && !scope.dead };
    const release = () => {
      if (entry.counted && !scope.dead) scope.pending -= 1;
      entry.counted = false;
    };
    const immediate = {
      ref: () => {
        if (entry.live && !entry.counted && scope && !scope.dead) {
          entry.counted = true;
          scope.pending += 1;
        }
        return immediate;
      },
      unref: () => {
        release();
        return immediate;
      },
      hasRef: () => entry.counted,
      _cancel: () => {
        entry.live = false;
        release();
      },
    };
    if (entry.counted) scope.pending += 1;
    const fire = () => {
      if (!entry.live || scope?.dead) return;
      immediate._cancel();
      if (!scope) {
        callback(...args);
        return;
      }
      drainTicks();
      phase(() => runIn(scope, stores, callback, args));
    };
    if (scope?.starting) scope.starting.immediates.push(fire);
    else soon(fire);
    return immediate;
  };
  globalThis.setImmediate[PROMISIFY] = timersPromises.setImmediate;
  globalThis.clearImmediate = (immediate) => immediate?._cancel?.();
  globalThis[Symbol.for('thebird.nextTick')] = nextTick;
  globalThis.clearInterval = cancel(native.clearInterval);
  globalThis.clearTimeout = cancel(native.clearTimeout);
  if (native.fetch) {
    globalThis.fetch = (...args) => {
      const scope = current;
      const request = fetchLocalServer(args[0], args[1], { refuse: scope !== null, defaults: NODE_FETCH_HEADERS }).then((reply) => reply ?? native.fetch(...args));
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

export const currentProgram = () => (current && !current.dead ? current : scopes.at(-1))?.program ?? null;

export const createScope = (onError, { holds = false } = {}) => {
  install();
  const scope = { pending: 0, dead: false, outer: null, onError, servers: new Set(), endings: new Set(), lingering: null, holds, starting: null, program: null, released: null };
  scopes.push(scope);
  return {
    attach: (program) => {
      scope.program = program;
    },
    letGo: () => {
      scope.holds = false;
      for (const server of scope.servers) server._held = false;
    },
    owning: () => (current && !current.dead ? current : scopes.at(-1)) === scope,
    dispose: () => {
      if (scopes.includes(scope)) scopes.splice(scopes.indexOf(scope), 1);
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
      if (scope.dead) return lingering(scope, work);
      if (current !== scope) scope.outer = current;
      enter(scope);
      return phase(work);
    },
    start: (work, { module = false } = {}) => {
      if (current !== scope) scope.outer = current;
      enter(scope);
      scope.starting = { immediates: [], io: [], timers: false };
      running += 1;
      try {
        return work();
      } finally {
        running -= 1;
        started(scope);
        if (ticks.length > 0) {
          if (module) armTicks();
          else if (running === 0) drainTicks();
        }
      }
    },
    idle: () => scope.pending === 0,
    pending: () => scope.pending,
    serving: () => [...scope.servers].some((server) => server.listening && !server._unref),
    linger: (onError, released) => {
      scope.lingering = onError;
      scope.released = released;
    },
    release: () => {
      scope.lingering = null;
      for (const server of scope.servers) server._drop();
      scope.servers.clear();
      for (const end of [...scope.endings]) end();
      scope.endings.clear();
      scope.released?.();
      scope.released = null;
    },
  };
};

export const hold = () => holdIn(current);

export const nativeSetTimeout = native.setTimeout;
