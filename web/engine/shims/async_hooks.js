class AsyncResource {
  constructor(_type, _options) {
  }

  runInAsyncScope(fn, thisArg, ...args) {
    return fn.apply(thisArg, args);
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

  static bind(fn, _type) {
    return fn;
  }
}
class AsyncLocalStorage {
  store;
  disable() {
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
  AsyncLocalStorage,
  AsyncResource,
  createHook,
  stdin_default as default,
  executionAsyncId,
  executionAsyncResource,
  triggerAsyncId
};
