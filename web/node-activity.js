const native = {
  setTimeout: globalThis.setTimeout.bind(globalThis),
  clearTimeout: globalThis.clearTimeout.bind(globalThis),
  fetch: globalThis.fetch?.bind(globalThis),
};

let current = null;
let installed = false;
const timers = new Map();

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
  globalThis.setTimeout = (callback, delay, ...args) => {
    const scope = current;
    if (typeof callback !== 'function' || !scope) return native.setTimeout(callback, delay, ...args);
    scope.pending += 1;
    const id = native.setTimeout(() => {
      timers.delete(id);
      scope.pending -= 1;
      enter(scope);
      callback(...args);
    }, delay);
    timers.set(id, scope);
    return id;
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
      const request = native.fetch(...args);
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

export const createScope = () => {
  install();
  const scope = { pending: 0 };
  return {
    run: (work) => {
      enter(scope);
      return work();
    },
    idle: () => scope.pending === 0,
    pending: () => scope.pending,
  };
};

export const nativeSetTimeout = native.setTimeout;
