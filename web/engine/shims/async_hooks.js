const instances = new Set();
const storesNow = () => {
  const pairs = [];
  for (const ref of instances) {
    const instance = ref.deref();
    if (!instance) instances.delete(ref);
    else if (instance.store !== void 0) pairs.push([instance, instance.store]);
  }
  return pairs;
};
const runWith = (pairs, fn) => {
  const previous = [...instances].map((ref) => ref.deref()).filter(Boolean).map((instance) => [instance, instance.store]);
  for (const [instance] of previous) instance.store = void 0;
  for (const [instance, store] of pairs) instance.store = store;
  try {
    return fn();
  } finally {
    for (const [instance, store] of previous) instance.store = store;
  }
};
const captureStores = () => {
  const pairs = storesNow();
  return pairs.length === 0 ? null : (fn) => runWith(pairs, fn);
};
class AsyncResource {
  #pairs;
  constructor(_type, _options) {
    this.#pairs = storesNow();
  }

  runInAsyncScope(fn, thisArg, ...args) {
    return runWith(this.#pairs, () => fn.apply(thisArg, args));
  }
  bind(fn, thisArg) {
    const resource = this;
    return function (...args) {
      return resource.runInAsyncScope(fn, thisArg ?? this, ...args);
    };
  }
  emitDestroy() {
    return this;
  }
  asyncId() {
    return 0;
  }
  triggerAsyncId() {
    return 0;
  }

  static bind(fn, _type, thisArg) {
    return new AsyncResource(_type).bind(fn, thisArg);
  }
}
class AsyncLocalStorage {
  store;
  constructor() {
    instances.add(new WeakRef(this));
  }
  static snapshot() {
    const pairs = storesNow();
    return (fn, ...args) => runWith(pairs, () => fn(...args));
  }
  static bind(fn) {
    return AsyncResource.bind(fn);
  }
  disable() {
    this.store = void 0;
  }
  getStore() {
    return this.store;
  }
  run(store, callback) {
    const prev = this.store;
    this.store = store;
    try {
      return callback();
    } finally {
      this.store = prev;
    }
  }
  exit(callback) {
    const prev = this.store;
    this.store = void 0;
    try {
      return callback();
    } finally {
      this.store = prev;
    }
  }
  enterWith(store) {
    this.store = store;
  }
}
function createHook(_callbacks) {
  return {
    enable() {
      return this;
    },
    disable() {
      return this;
    }
  };
}
function executionAsyncId() {
  return 0;
}
function executionAsyncResource() {
  return {};
}
function triggerAsyncId() {
  return 0;
}
var stdin_default = {
  AsyncResource,
  AsyncLocalStorage,
  createHook,
  executionAsyncId,
  executionAsyncResource,
  triggerAsyncId
};
export {
  captureStores,
  AsyncLocalStorage,
  AsyncResource,
  createHook,
  stdin_default as default,
  executionAsyncId,
  executionAsyncResource,
  triggerAsyncId
};
