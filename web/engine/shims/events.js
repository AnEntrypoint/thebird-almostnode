const captureRejectionSymbol = Symbol.for('nodejs.rejection');
const errorMonitor = Symbol('events.errorMonitor');
const kMaxEventTargetListeners = Symbol('events.maxEventTargetListeners');
let defaultMaxListeners = 10;

const invalid = (name, expected, value) => Object.assign(new TypeError(`The "${name}" argument must be ${expected}. Received ${value === null ? 'null' : typeof value}`), { code: 'ERR_INVALID_ARG_TYPE' });

const checkListener = (listener) => {
  if (typeof listener !== 'function') throw invalid('listener', 'of type function', listener);
};

const checkMax = (n, name = 'defaultMaxListeners') => {
  if (typeof n !== 'number' || n < 0 || Number.isNaN(n)) throw Object.assign(new RangeError(`The value of "${name}" is out of range. It must be a non-negative number. Received ${String(n)}`), { code: 'ERR_OUT_OF_RANGE' });
};

const abortError = (signal) => Object.assign(new Error('The operation was aborted', { cause: signal?.reason }), { name: 'AbortError', code: 'ABORT_ERR' });

function EventEmitter(options) {
  EventEmitter.init.call(this, options);
}

EventEmitter.prototype._events = undefined;
EventEmitter.prototype._eventsCount = 0;
EventEmitter.prototype._maxListeners = undefined;

EventEmitter.init = function (options) {
  if (this._events === undefined || this._events === Object.getPrototypeOf(this)._events) {
    this._events = Object.create(null);
    this._eventsCount = 0;
  }
  this._maxListeners = this._maxListeners ?? undefined;
  if (options?.captureRejections) this[captureRejectionSymbol] = true;
};

Object.defineProperty(EventEmitter, 'defaultMaxListeners', {
  enumerable: true,
  get: () => defaultMaxListeners,
  set(value) {
    checkMax(value);
    defaultMaxListeners = value;
  },
});

const maxOf = (emitter) => emitter._maxListeners ?? defaultMaxListeners;

const warnLeak = (emitter, type, count) => {
  const name = typeof type === 'symbol' ? type.toString() : String(type);
  const text = `Possible EventEmitter memory leak detected. ${count} ${name} listeners added to ${emitter.constructor?.name ?? 'EventEmitter'}. MaxListeners is ${maxOf(emitter)}. Use emitter.setMaxListeners() to increase limit`;
  const warning = Object.assign(new Error(text), { name: 'MaxListenersExceededWarning', emitter, type, count });
  if (typeof process !== 'undefined' && process.emitWarning) process.emitWarning(warning);
  else console.warn(text);
};

const addListener = (emitter, type, listener, prepend) => {
  checkListener(listener);
  let events = emitter._events;
  if (events === undefined) {
    events = emitter._events = Object.create(null);
    emitter._eventsCount = 0;
  } else if (events.newListener !== undefined) {
    emitter.emit('newListener', type, listener.listener ?? listener);
    events = emitter._events;
  }
  const existing = events[type];
  if (existing === undefined) {
    events[type] = listener;
    emitter._eventsCount += 1;
    return emitter;
  }
  if (typeof existing === 'function') events[type] = prepend ? [listener, existing] : [existing, listener];
  else if (prepend) existing.unshift(listener);
  else existing.push(listener);
  const max = maxOf(emitter);
  const list = events[type];
  if (max > 0 && list.length > max && !list.warned) {
    list.warned = true;
    warnLeak(emitter, type, list.length);
  }
  return emitter;
};

const onceWrapper = function (...args) {
  if (this.fired) return undefined;
  this.target.removeListener(this.type, this.wrapFn);
  this.fired = true;
  return Reflect.apply(this.listener, this.target, args);
};

const wrapOnce = (target, type, listener) => {
  const state = { fired: false, wrapFn: undefined, target, type, listener };
  const wrapped = onceWrapper.bind(state);
  wrapped.listener = listener;
  state.wrapFn = wrapped;
  return wrapped;
};

const handleRejection = (emitter, type, args) => (result) => {
  if (!result || typeof result.then !== 'function') return;
  result.then(undefined, (error) => queueMicrotask(() => {
    if (typeof emitter[captureRejectionSymbol] === 'function') emitter[captureRejectionSymbol](error, type, ...args);
    else {
      const previous = emitter[captureRejectionSymbol];
      try {
        emitter[captureRejectionSymbol] = false;
        emitter.emit('error', error);
      } finally {
        emitter[captureRejectionSymbol] = previous;
      }
    }
  }));
};

const unhandled = (value) => {
  if (value instanceof Error) return value;
  const shown = typeof value === 'string' ? `'${value}'` : String(value);
  return Object.assign(new Error(`Unhandled error. (${shown})`), { code: 'ERR_UNHANDLED_ERROR', context: value });
};

EventEmitter.prototype.setMaxListeners = function setMaxListeners(n) {
  checkMax(n, 'n');
  this._maxListeners = n;
  return this;
};

EventEmitter.prototype.getMaxListeners = function getMaxListeners() {
  return maxOf(this);
};

EventEmitter.prototype.emit = function emit(type, ...args) {
  const events = this._events;
  let failing = type === 'error';
  if (events !== undefined) {
    if (failing && events[errorMonitor] !== undefined) this.emit(errorMonitor, ...args);
    failing = failing && events.error === undefined;
  } else if (!failing) return false;
  if (failing) throw unhandled(args[0]);
  const handler = events[type];
  if (handler === undefined) return false;
  const capture = this[captureRejectionSymbol] === true || typeof this[captureRejectionSymbol] === 'function';
  const call = (fn) => {
    const result = Reflect.apply(fn, this, args);
    if (capture) handleRejection(this, type, args)(result);
  };
  if (typeof handler === 'function') call(handler);
  else for (const fn of handler.slice()) call(fn);
  return true;
};

EventEmitter.prototype.addListener = function addListener_(type, listener) {
  return addListener(this, type, listener, false);
};
EventEmitter.prototype.on = EventEmitter.prototype.addListener;

EventEmitter.prototype.prependListener = function prependListener(type, listener) {
  return addListener(this, type, listener, true);
};

EventEmitter.prototype.once = function once(type, listener) {
  checkListener(listener);
  return this.on(type, wrapOnce(this, type, listener));
};

EventEmitter.prototype.prependOnceListener = function prependOnceListener(type, listener) {
  checkListener(listener);
  return this.prependListener(type, wrapOnce(this, type, listener));
};

EventEmitter.prototype.removeListener = function removeListener(type, listener) {
  checkListener(listener);
  const events = this._events;
  const list = events?.[type];
  if (list === undefined) return this;
  if (list === listener || list.listener === listener) {
    this._eventsCount -= 1;
    if (this._eventsCount === 0) this._events = Object.create(null);
    else {
      delete events[type];
      if (events.removeListener) this.emit('removeListener', type, list.listener ?? listener);
    }
    return this;
  }
  if (typeof list === 'function') return this;
  const at = list.findLastIndex((fn) => fn === listener || fn.listener === listener);
  if (at < 0) return this;
  const [removed] = list.splice(at, 1);
  if (list.length === 1) events[type] = list[0];
  if (events.removeListener !== undefined) this.emit('removeListener', type, removed.listener ?? listener);
  return this;
};
EventEmitter.prototype.off = EventEmitter.prototype.removeListener;

EventEmitter.prototype.removeAllListeners = function removeAllListeners(type) {
  const events = this._events;
  if (events === undefined) return this;
  if (events.removeListener === undefined) {
    if (arguments.length === 0) {
      this._events = Object.create(null);
      this._eventsCount = 0;
    } else if (events[type] !== undefined) {
      if (--this._eventsCount === 0) this._events = Object.create(null);
      else delete events[type];
    }
    return this;
  }
  if (arguments.length === 0) {
    for (const key of Reflect.ownKeys(events)) if (key !== 'removeListener') this.removeAllListeners(key);
    this.removeAllListeners('removeListener');
    this._events = Object.create(null);
    this._eventsCount = 0;
    return this;
  }
  const list = events[type];
  if (typeof list === 'function') this.removeListener(type, list);
  else if (list !== undefined) for (let i = list.length - 1; i >= 0; i--) this.removeListener(type, list[i]);
  return this;
};

const listenersOf = (emitter, type, unwrap) => {
  const list = emitter._events?.[type];
  if (list === undefined) return [];
  if (typeof list === 'function') return unwrap ? [list.listener ?? list] : [list];
  return unwrap ? list.map((fn) => fn.listener ?? fn) : list.slice();
};

EventEmitter.prototype.listeners = function listeners(type) {
  return listenersOf(this, type, true);
};

EventEmitter.prototype.rawListeners = function rawListeners(type) {
  return listenersOf(this, type, false);
};

const countOf = function (type, listener) {
  const list = this._events?.[type];
  if (list === undefined) return 0;
  if (typeof list === 'function') return listener == null || list === listener || list.listener === listener ? 1 : 0;
  return listener == null ? list.length : list.filter((fn) => fn === listener || fn.listener === listener).length;
};

EventEmitter.prototype.listenerCount = countOf;

EventEmitter.prototype.eventNames = function eventNames() {
  return this._eventsCount > 0 ? Reflect.ownKeys(this._events) : [];
};

EventEmitter.listenerCount = (emitter, type) => (typeof emitter.listenerCount === 'function' ? emitter.listenerCount(type) : countOf.call(emitter, type));

const isTarget = (emitter) => typeof emitter?.addEventListener === 'function' && typeof emitter.on !== 'function';

EventEmitter.getEventListeners = (emitter, type) => {
  if (typeof emitter.listeners === 'function') return emitter.listeners(type);
  if (isTarget(emitter) || typeof emitter?.addEventListener === 'function') return emitter[Symbol.for('nodejs.event_target.listeners')]?.(type) ?? [];
  throw invalid('emitter', 'an instance of EventEmitter or EventTarget', emitter);
};

EventEmitter.getMaxListeners = (emitter) => {
  if (typeof emitter?.getMaxListeners === 'function') return emitter.getMaxListeners();
  if (isTarget(emitter)) return emitter[kMaxEventTargetListeners] ?? defaultMaxListeners;
  throw invalid('emitter', 'an instance of EventEmitter or EventTarget', emitter);
};

EventEmitter.setMaxListeners = (n = defaultMaxListeners, ...targets) => {
  checkMax(n, 'n');
  if (targets.length === 0) defaultMaxListeners = n;
  else for (const target of targets) {
    if (typeof target.setMaxListeners === 'function') target.setMaxListeners(n);
    else target[kMaxEventTargetListeners] = n;
  }
};

EventEmitter.addAbortListener = (signal, listener) => {
  if (signal.aborted) queueMicrotask(() => listener());
  else signal.addEventListener('abort', listener, { once: true });
  return { [Symbol.dispose ?? Symbol.for('Symbol.dispose')]: () => signal.removeEventListener('abort', listener) };
};

const subscribe = (emitter, type, handler, once) => {
  if (typeof emitter.on === 'function') {
    emitter[once ? 'once' : 'on'](type, handler);
    return () => emitter.removeListener(type, handler);
  }
  emitter.addEventListener(type, handler, { once });
  return () => emitter.removeEventListener(type, handler);
};

EventEmitter.once = (emitter, name, options = {}) => new Promise((resolve, reject) => {
  const { signal } = options;
  if (signal?.aborted) return reject(abortError(signal));
  const cleanups = [];
  const finish = (settle, value) => {
    for (const cleanup of cleanups) cleanup();
    settle(value);
  };
  cleanups.push(subscribe(emitter, name, (...args) => finish(resolve, args), true));
  if (name !== 'error' && typeof emitter.on === 'function') cleanups.push(subscribe(emitter, 'error', (error) => finish(reject, error), true));
  if (signal) {
    const onAbort = () => finish(reject, abortError(signal));
    signal.addEventListener('abort', onAbort, { once: true });
    cleanups.push(() => signal.removeEventListener('abort', onAbort));
  }
});

EventEmitter.on = (emitter, event, options = {}) => {
  const { signal, close = [] } = options;
  if (signal?.aborted) throw abortError(signal);
  const queue = [];
  const waiting = [];
  let failure = null;
  let done = false;
  const push = (...args) => {
    const next = waiting.shift();
    if (next) next.resolve({ value: args, done: false });
    else queue.push(args);
  };
  const fail = (error) => {
    done = true;
    const next = waiting.shift();
    if (next) next.reject(error);
    else failure = error;
    iterator.return();
  };
  const cleanups = [subscribe(emitter, event, push, false)];
  if (event !== 'error') cleanups.push(subscribe(emitter, 'error', fail, false));
  for (const name of [].concat(close)) cleanups.push(subscribe(emitter, name, () => iterator.return(), false));
  if (signal) {
    const onAbort = () => fail(abortError(signal));
    signal.addEventListener('abort', onAbort, { once: true });
    cleanups.push(() => signal.removeEventListener('abort', onAbort));
  }
  const iterator = {
    next() {
      if (queue.length) return Promise.resolve({ value: queue.shift(), done: false });
      if (failure) {
        const error = failure;
        failure = null;
        return Promise.reject(error);
      }
      if (done) return Promise.resolve({ value: undefined, done: true });
      return new Promise((resolve, reject) => waiting.push({ resolve, reject }));
    },
    return() {
      done = true;
      for (const cleanup of cleanups.splice(0)) cleanup();
      for (const next of waiting.splice(0)) next.resolve({ value: undefined, done: true });
      return Promise.resolve({ value: undefined, done: true });
    },
    throw(error) {
      failure = error;
      return Promise.resolve({ value: undefined, done: true });
    },
    [Symbol.asyncIterator]() {
      return this;
    },
  };
  return iterator;
};

EventEmitter.EventEmitter = EventEmitter;
EventEmitter.usingDomains = false;
EventEmitter.captureRejectionSymbol = captureRejectionSymbol;
EventEmitter.errorMonitor = errorMonitor;
Object.defineProperty(EventEmitter, 'captureRejections', { enumerable: true, value: false, writable: true });

export { EventEmitter };
export default EventEmitter;
