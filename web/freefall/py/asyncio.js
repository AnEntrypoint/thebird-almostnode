import { BaseException, CancelledError, Dict, Exception, GeneratorExit, KW, KeyboardInterrupt, NotImplementedError, PySet, RuntimeError, StopAsyncIteration, StopIteration, SystemExit, TimeoutError, TypeError as PyTypeError, ValueError, AssertionError, cls, exc, iter, t, takeKw, thrown, tup } from './core.js';

export { CancelledError, TimeoutError };

export const InvalidStateError = cls(class InvalidStateError extends Exception {});
export const QueueEmpty = cls(class QueueEmpty extends Exception {});
export const QueueFull = cls(class QueueFull extends Exception {});
export const IncompleteReadError = cls(class IncompleteReadError extends Exception {});
export const LimitOverrunError = cls(class LimitOverrunError extends Exception {
  __init__(message, consumed = 0) {
    super.__init__(message);
    this.consumed = consumed;
  }
});

export const FIRST_COMPLETED = 'FIRST_COMPLETED';
export const FIRST_EXCEPTION = 'FIRST_EXCEPTION';
export const ALL_COMPLETED = 'ALL_COMPLETED';

const PENDING = 'PENDING';
const CANCELLED = 'CANCELLED';
const FINISHED = 'FINISHED';
const CLOCK_RESOLUTION = 1e-6;
const LONGEST_DELAY_MS = 2147483647;
const EXECUTOR_SHUTDOWN_MS = 300000;

const options = (args, names) => {
  const named = { ...takeKw(args) };
  args.forEach((value, i) => {
    if (i < names.length) named[names[i]] = value;
  });
  return named;
};
const drop = (list, value) => {
  const at = list.indexOf(value);
  if (at >= 0) list.splice(at, 1);
};
const tag = (value) => Object.prototype.toString.call(value);
const isFatal = (error) => error instanceof KeyboardInterrupt || error instanceof SystemExit;
const caused = (error, cause) => {
  error.__cause__ = cause;
  error.__context__ = cause;
  return error;
};

const boundMethods = new WeakMap();
export const python = (klass) => {
  for (const name of Object.getOwnPropertyNames(klass.prototype)) {
    if (name === 'constructor' || (name.startsWith('_') && !name.startsWith('__'))) continue;
    const { value: method } = Object.getOwnPropertyDescriptor(klass.prototype, name);
    if (typeof method !== 'function') continue;
    Object.defineProperty(klass.prototype, name, {
      configurable: true,
      get() {
        let own = boundMethods.get(this);
        if (!own) boundMethods.set(this, (own = new Map()));
        let found = own.get(method);
        if (!found) own.set(method, (found = method.bind(this)));
        return found;
      },
      set(value) {
        Object.defineProperty(this, name, { value, writable: true, configurable: true, enumerable: true });
      },
    });
  }
  return cls(klass);
};

const scheduler = () => {
  if (typeof globalThis.setImmediate === 'function' && globalThis.process?.versions?.node && typeof globalThis.window === 'undefined') return (fn) => void globalThis.setImmediate(fn);
  if (typeof globalThis.MessageChannel !== 'function') return (fn) => void setTimeout(fn, 0);
  const queue = [];
  let channel = null;
  return (fn) => {
    if (channel === null) {
      channel = new MessageChannel();
      channel.port1.onmessage = () => queue.shift()?.();
    }
    queue.push(fn);
    channel.port2.postMessage(0);
  };
};
const post = scheduler();

let running = null;
let fallback = null;
const mains = [];
const currentLoop = () => running ?? mains[mains.length - 1] ?? (fallback ??= new EventLoop());
const unretrieved =
  typeof globalThis.FinalizationRegistry === 'function'
    ? new FinalizationRegistry(({ loop, message, exception }) => {
        if (exception !== null) loop.call_exception_handler(new Dict([['message', message], ['exception', exception]]));
      })
    : null;

const Handle = python(class Handle {
  constructor(callback, args, loop) {
    this._callback = callback;
    this._args = args;
    this._loop = loop;
    this._cancelled = false;
  }
  cancel() {
    this._cancelled = true;
    this._callback = null;
    this._args = null;
  }
  cancelled() {
    return this._cancelled;
  }
  _run() {
    try {
      this._callback(...this._args);
    } catch (error) {
      this._loop._callbackError(error);
    }
  }
});

const TimerHandle = python(class TimerHandle extends Handle {
  constructor(when, callback, args, loop) {
    super(callback, args, loop);
    this._when = when;
  }
  when() {
    return this._when;
  }
  cancel() {
    if (this._cancelled) return;
    super.cancel();
    this._loop._dropTimer(this);
  }
});

export const EventLoop = python(class EventLoop {
  constructor() {
    this._ready = [];
    this._timers = [];
    this._tasks = new Set();
    this._jobs = new Set();
    this._agens = new Set();
    this._waiting = new Set();
    this._current = null;
    this._closed = false;
    this._ticking = false;
    this._posted = false;
    this._wake = null;
    this._wakeAt = 0;
    this._handler = null;
    this._tick = this._tick.bind(this);
    this._fire = () => {
      this._wake = null;
      this._tick();
    };
  }
  time() {
    return performance.now() / 1000;
  }
  is_closed() {
    return this._closed;
  }
  is_running() {
    return running === this || mains.includes(this);
  }
  get_debug() {
    return false;
  }
  _check() {
    if (this._closed) throw new RuntimeError('Event loop is closed');
  }
  _push(callback, args) {
    this._check();
    const handle = new Handle(callback, args, this);
    this._ready.push(handle);
    this._arm();
    return handle;
  }
  call_soon(callback, ...args) {
    takeKw(args);
    return this._push(callback, args);
  }
  call_soon_threadsafe(callback, ...args) {
    takeKw(args);
    return this._push(callback, args);
  }
  call_later(delay, callback, ...args) {
    takeKw(args);
    return this.call_at(this.time() + delay, callback, ...args);
  }
  call_at(when, callback, ...args) {
    takeKw(args);
    this._check();
    const handle = new TimerHandle(when, callback, args, this);
    let low = 0;
    let high = this._timers.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (this._timers[middle]._when <= when) low = middle + 1;
      else high = middle;
    }
    this._timers.splice(low, 0, handle);
    this._arm();
    return handle;
  }
  _dropTimer(handle) {
    drop(this._timers, handle);
    this._arm();
  }
  _disarm() {
    if (this._wake === null) return;
    clearTimeout(this._wake);
    this._wake = null;
  }
  _arm() {
    if (this._ticking || this._closed) return;
    if (this._ready.length) {
      this._disarm();
      if (!this._posted) {
        this._posted = true;
        post(this._tick);
      }
      return;
    }
    const head = this._timers[0];
    if (head === undefined) return this._disarm();
    if (this._posted || (this._wake !== null && this._wakeAt === head._when)) return;
    this._disarm();
    this._wakeAt = head._when;
    this._wake = setTimeout(this._fire, Math.min(LONGEST_DELAY_MS, Math.max(0, Math.ceil((head._when - this.time()) * 1000))));
  }
  _tick() {
    this._posted = false;
    if (this._closed) return;
    const end = this.time() + CLOCK_RESOLUTION;
    while (this._timers.length && this._timers[0]._when < end) this._ready.push(this._timers.shift());
    const count = this._ready.length;
    const previous = running;
    running = this;
    this._ticking = true;
    try {
      for (let i = 0; i < count && !this._closed; i++) {
        const handle = this._ready.shift();
        if (!handle._cancelled) handle._run();
      }
    } finally {
      this._ticking = false;
      running = previous;
      this._arm();
    }
  }
  _callbackError(raw) {
    const error = exc(raw);
    if (isFatal(error)) this._abort(error);
    else this.call_exception_handler(new Dict([['message', 'Exception in callback'], ['exception', error]]));
  }
  _abort(error) {
    const waiting = [...this._waiting];
    this._waiting.clear();
    if (!waiting.length) this.call_exception_handler(new Dict([['message', 'Exception in callback'], ['exception', error]]));
    for (const reject of waiting) reject(error);
  }
  set_exception_handler(handler) {
    this._handler = handler;
  }
  call_exception_handler(context) {
    if (this._handler !== null) this._handler(this, context);
    else {
      const error = context.get('exception');
      console.error(context.get('message'), error === null ? '' : error, error?.stack ?? '');
    }
  }
  add_signal_handler() {
    throw new NotImplementedError();
  }
  remove_signal_handler() {
    throw new NotImplementedError();
  }
  create_future() {
    return new Future(this);
  }
  create_task(coro, ...args) {
    const { name = null } = options(args, []);
    this._check();
    return new Task(coro, this, name);
  }
  run_in_executor(executor, func, ...args) {
    const future = this.create_future();
    let settled;
    const job = new Promise((resolve) => {
      settled = resolve;
    });
    this._jobs.add(job);
    const finish = (failed, value) => {
      this._jobs.delete(job);
      settled();
      if (future.done() || this._closed) return;
      if (failed) future.set_exception(value);
      else future.set_result(value ?? null);
    };
    this._push(() => {
      if (future.cancelled()) return finish(false, null);
      let value;
      try {
        value = func(...args);
      } catch (error) {
        finish(true, error);
        return;
      }
      if (typeof value?.then === 'function')
        value.then(
          (result) => finish(false, result),
          (error) => finish(true, error),
        );
      else finish(false, value);
    }, []);
    return future;
  }
  _until(future) {
    return new Promise((resolve, reject) => {
      if (future.done()) return resolve();
      this._waiting.add(reject);
      future.add_done_callback(() => {
        this._waiting.delete(reject);
        resolve();
      });
    });
  }
  _report(task, message) {
    if (!task.cancelled() && task.exception() !== null) this.call_exception_handler(new Dict([['message', message], ['exception', task.exception()]]));
  }
  async _shutdown() {
    const tasks = [...this._tasks].filter((task) => !task.done());
    if (tasks.length) {
      for (const task of tasks) task.cancel();
      await this._until(gather(...tasks, new KW({ return_exceptions: true })));
      for (const task of tasks) this._report(task, 'unhandled exception during asyncio.run() shutdown');
    }
    const generators = [...this._agens].map((ref) => ref.deref()).filter((generator) => generator && !generator._running);
    this._agens.clear();
    await this._until(this.create_task(this._closeGenerators(generators)));
    if (this._jobs.size) {
      let timer;
      await Promise.race([
        Promise.all([...this._jobs]),
        new Promise((resolve) => {
          timer = setTimeout(resolve, EXECUTOR_SHUTDOWN_MS);
        }),
      ]);
      clearTimeout(timer);
    }
    await this._until(this.create_task(this._closeGenerators([])));
  }
  *_closeGenerators(generators) {
    const results = yield* gather(...generators.map((generator) => generator.aclose()), new KW({ return_exceptions: true }));
    for (const result of results) {
      if (result instanceof Exception) this.call_exception_handler(new Dict([['message', 'an error occurred during closing of asynchronous generator'], ['exception', result]]));
    }
  }
  close() {
    this._closed = true;
    this._disarm();
    this._ready = [];
    this._timers = [];
  }
});
export { EventLoop as AbstractEventLoop };

export function get_running_loop() {
  if (running === null) throw new RuntimeError('no running event loop');
  return running;
}
export function get_event_loop() {
  return currentLoop();
}

export const Future = python(class Future {
  constructor(...args) {
    const { loop = null } = options(args, ['loop']);
    this._loop = loop ?? currentLoop();
    this._state = PENDING;
    this._result = null;
    this._exception = null;
    this._callbacks = [];
    this._cancelMessage = null;
    this._cancelledExc = null;
    this._unread = null;
  }
  get_loop() {
    return this._loop;
  }
  done() {
    return this._state !== PENDING;
  }
  cancelled() {
    return this._state === CANCELLED;
  }
  _makeCancelledError() {
    const saved = this._cancelledExc;
    if (saved !== null) {
      this._cancelledExc = null;
      return saved;
    }
    return this._cancelMessage === null ? new CancelledError() : new CancelledError(this._cancelMessage);
  }
  cancel(...args) {
    const { msg = null } = options(args, ['msg']);
    return this._cancelSelf(msg);
  }
  _cancelSelf(msg) {
    if (this._state !== PENDING) return false;
    this._state = CANCELLED;
    this._cancelMessage = msg;
    this._scheduleCallbacks();
    return true;
  }
  _scheduleCallbacks() {
    const callbacks = this._callbacks;
    if (!callbacks.length) return;
    this._callbacks = [];
    for (const callback of callbacks) this._loop._push(callback, [this]);
  }
  _retrieve() {
    if (this._unread === null) return;
    this._unread.exception = null;
    this._unread = null;
  }
  result() {
    if (this._state === CANCELLED) throw this._makeCancelledError();
    if (this._state !== FINISHED) throw new InvalidStateError('Result is not ready.');
    this._retrieve();
    if (this._exception !== null) throw this._exception;
    return this._result;
  }
  exception() {
    if (this._state === CANCELLED) throw this._makeCancelledError();
    if (this._state !== FINISHED) throw new InvalidStateError('Exception is not set.');
    this._retrieve();
    return this._exception;
  }
  add_done_callback(callback, ...args) {
    takeKw(args);
    if (this._state !== PENDING) this._loop._push(callback, [this]);
    else this._callbacks.push(callback);
  }
  remove_done_callback(callback) {
    const kept = this._callbacks.filter((other) => other !== callback);
    const removed = this._callbacks.length - kept.length;
    this._callbacks = kept;
    return removed;
  }
  set_result(result) {
    if (this._state !== PENDING) throw new InvalidStateError(`${this._state}: ${this.constructor.name}`);
    this._result = result;
    this._state = FINISHED;
    this._scheduleCallbacks();
  }
  set_exception(exception) {
    if (this._state !== PENDING) throw new InvalidStateError(`${this._state}: ${this.constructor.name}`);
    let error = exc(thrown(exception));
    if (error instanceof StopIteration) error = caused(new RuntimeError('StopIteration interacts badly with generators and cannot be raised into a Future'), error);
    this._exception = error;
    this._state = FINISHED;
    if (unretrieved) {
      void error?.stack;
      this._unread = { loop: this._loop, message: `${this.constructor.name} exception was never retrieved`, exception: error };
      unretrieved.register(this, this._unread);
    }
    this._scheduleCallbacks();
  }
  *[Symbol.iterator]() {
    if (!this.done()) yield this;
    if (!this.done()) throw new RuntimeError("await wasn't used with future");
    return this.result();
  }
  __await__() {
    return this[Symbol.iterator]();
  }
});

let taskNames = 0;

export const Task = python(class Task extends Future {
  constructor(coro, ...args) {
    const { loop = null, name = null } = options(args, ['loop', 'name']);
    super(loop ?? get_running_loop());
    if (!iscoroutine(coro)) throw new PyTypeError(`a coroutine was expected, got ${String(coro)}`);
    this._coro = coro;
    this._name = name === null ? `Task-${++taskNames}` : String(name);
    this._requests = 0;
    this._mustCancel = false;
    this._waiter = null;
    this._wakeup = this._wakeup.bind(this);
    this._loop._push(() => this._step(), []);
    this._loop._tasks.add(this);
  }
  get_coro() {
    return this._coro;
  }
  get_name() {
    return this._name;
  }
  set_name(value) {
    this._name = String(value);
  }
  set_result() {
    throw new RuntimeError('Task does not support set_result operation');
  }
  set_exception() {
    throw new RuntimeError('Task does not support set_exception operation');
  }
  cancel(...args) {
    const { msg = null } = options(args, ['msg']);
    if (this.done()) return false;
    this._requests++;
    if (this._waiter !== null && this._waiter.cancel(msg)) return true;
    this._mustCancel = true;
    this._cancelMessage = msg;
    return true;
  }
  cancelling() {
    return this._requests;
  }
  uncancel() {
    if (this._requests > 0) {
      this._requests--;
      if (this._requests === 0) this._mustCancel = false;
    }
    return this._requests;
  }
  _step(error) {
    if (this.done()) throw new InvalidStateError(`_step(): already done: ${this._name}`);
    if (this._mustCancel) {
      if (!(error instanceof CancelledError)) error = this._makeCancelledError();
      this._mustCancel = false;
    }
    this._waiter = null;
    const loop = this._loop;
    const previous = loop._current;
    loop._current = this;
    try {
      this._advance(error);
    } finally {
      loop._current = previous;
      if (this.done()) loop._tasks.delete(this);
    }
  }
  _advance(error) {
    let step;
    try {
      step = error === undefined ? this._coro.next() : this._coro.throw(error);
    } catch (raw) {
      let failure = exc(raw);
      if (failure instanceof CancelledError) {
        this._cancelledExc = failure;
        this._cancelSelf(null);
        return;
      }
      if (failure instanceof StopIteration) failure = caused(new RuntimeError('coroutine raised StopIteration'), failure);
      super.set_exception(failure);
      if (isFatal(failure)) throw failure;
      return;
    }
    if (step.done) {
      if (this._mustCancel) {
        this._mustCancel = false;
        this._cancelSelf(this._cancelMessage);
      } else super.set_result(step.value === undefined ? null : step.value);
      return;
    }
    const awaited = step.value;
    if (awaited instanceof Future) {
      if (awaited._loop !== this._loop) this._resume(new RuntimeError(`Task ${this._name} got Future attached to a different loop`));
      else if (awaited === this) this._resume(new RuntimeError(`Task cannot await on itself: ${this._name}`));
      else {
        awaited.add_done_callback(this._wakeup);
        this._waiter = awaited;
        if (this._mustCancel && awaited.cancel(this._cancelMessage)) this._mustCancel = false;
      }
    } else if (awaited === undefined || awaited === null) this._resume();
    else this._resume(new RuntimeError(`Task got bad yield: ${String(awaited)}`));
  }
  _resume(error) {
    this._loop._push(() => this._step(error), []);
  }
  _wakeup(future) {
    let failure;
    try {
      future.result();
    } catch (error) {
      failure = error;
    }
    this._step(failure);
  }
});

export function isfuture(value) {
  return value instanceof Future;
}
export function iscoroutine(value) {
  return tag(value) === '[object Generator]';
}
export function iscoroutinefunction(value) {
  return tag(value) === '[object GeneratorFunction]';
}

function* wrapAwaitable(awaitable) {
  return yield* typeof awaitable[Symbol.iterator] === 'function' ? awaitable : awaitable.__await__();
}

export function ensure_future(awaitable, ...args) {
  const { loop = null } = options(args, ['loop']);
  if (awaitable instanceof Future) {
    if (loop !== null && loop !== awaitable._loop) throw new ValueError('The future belongs to a different loop than the one specified as the loop argument');
    return awaitable;
  }
  let coro = awaitable;
  if (!iscoroutine(coro)) {
    if (typeof coro?.__await__ !== 'function') throw new PyTypeError('An asyncio.Future, a coroutine or an awaitable is required');
    coro = wrapAwaitable(coro);
  }
  return (loop ?? currentLoop()).create_task(coro);
}

export function create_task(coro, ...args) {
  return get_running_loop().create_task(coro, ...args);
}

export function current_task(...args) {
  const { loop = null } = options(args, ['loop']);
  return (loop ?? get_running_loop())._current;
}
export function all_tasks(...args) {
  const { loop = null } = options(args, ['loop']);
  return new PySet([...(loop ?? get_running_loop())._tasks].filter((task) => !task.done()));
}

const releaseWaiter = (waiter) => {
  if (!waiter.done()) waiter.set_result(null);
};
const setUnlessCancelled = (future, result) => {
  if (!future.cancelled()) future.set_result(result);
};

export function* sleep(...args) {
  const { delay, result = null } = options(args, ['delay', 'result']);
  if (delay <= 0) {
    yield;
    return result;
  }
  if (Number.isNaN(delay)) throw new ValueError('Invalid delay: NaN (not a number)');
  const loop = get_running_loop();
  const future = loop.create_future();
  const handle = loop.call_later(delay, setUnlessCancelled, future, result);
  try {
    return yield* future;
  } finally {
    handle.cancel();
  }
}

const GatheringFuture = python(class GatheringFuture extends Future {
  constructor(children, loop) {
    super(loop);
    this._children = children;
    this._cancelRequested = false;
  }
  cancel(...args) {
    const { msg = null } = options(args, ['msg']);
    if (this.done()) return false;
    let cancelled = false;
    for (const child of this._children) if (child.cancel(msg)) cancelled = true;
    if (cancelled) this._cancelRequested = true;
    return cancelled;
  }
});

export function gather(...args) {
  const returnExceptions = t(takeKw(args)?.return_exceptions ?? false);
  if (!args.length) {
    const empty = currentLoop().create_future();
    empty.set_result([]);
    return empty;
  }
  const byArg = new Map();
  const children = [];
  const finishedAlready = [];
  let finished = 0;
  let loop = null;
  let outer = null;
  const onDone = (future) => {
    finished++;
    if (outer === null || outer.done()) {
      if (!future.cancelled()) future.exception();
      return;
    }
    if (!returnExceptions) {
      if (future.cancelled()) return outer.set_exception(future._makeCancelledError());
      const error = future.exception();
      if (error !== null) return outer.set_exception(error);
    }
    if (finished !== byArg.size) return;
    const results = children.map((child) => {
      if (child.cancelled()) return new CancelledError(child._cancelMessage === null ? '' : child._cancelMessage);
      const error = child.exception();
      return error === null ? child.result() : error;
    });
    if (outer._cancelRequested) outer.set_exception(children[children.length - 1]._makeCancelledError());
    else outer.set_result(results);
  };
  for (const arg of args) {
    let future = byArg.get(arg);
    if (future === undefined) {
      future = ensure_future(arg, loop);
      loop ??= future._loop;
      byArg.set(arg, future);
      if (future.done()) finishedAlready.push(future);
      else future.add_done_callback(onDone);
    }
    children.push(future);
  }
  outer = new GatheringFuture(children, loop);
  for (const future of finishedAlready) onDone(future);
  return outer;
}

export function shield(arg) {
  const inner = ensure_future(arg);
  if (inner.done()) return inner;
  const outer = inner._loop.create_future();
  const onInner = () => {
    if (outer.cancelled()) {
      if (!inner.cancelled()) inner.exception();
      return;
    }
    if (inner.cancelled()) return void outer.cancel();
    const error = inner.exception();
    if (error !== null) outer.set_exception(error);
    else outer.set_result(inner.result());
  };
  inner.add_done_callback(onInner);
  outer.add_done_callback(() => {
    if (!inner.done()) inner.remove_done_callback(onInner);
  });
  return outer;
}

export function* wait(fs, ...args) {
  const { timeout = null, return_when = ALL_COMPLETED } = takeKw(args) ?? {};
  if (fs instanceof Future || iscoroutine(fs)) throw new PyTypeError(`expect a list of futures, not ${fs.constructor?.name ?? 'coroutine'}`);
  if (!t(fs)) throw new ValueError('Set of Tasks/Futures is empty.');
  if (![FIRST_COMPLETED, FIRST_EXCEPTION, ALL_COMPLETED].includes(return_when)) throw new ValueError(`Invalid return_when value: ${return_when}`);
  const futures = new Set(iter(fs));
  if ([...futures].some(iscoroutine)) throw new PyTypeError('Passing coroutines is forbidden, use tasks explicitly.');
  const loop = get_running_loop();
  const waiter = loop.create_future();
  const handle = timeout === null ? null : loop.call_later(timeout, releaseWaiter, waiter);
  let counter = futures.size;
  const onDone = (future) => {
    counter--;
    if (counter <= 0 || return_when === FIRST_COMPLETED || (return_when === FIRST_EXCEPTION && !future.cancelled() && future.exception() !== null)) {
      handle?.cancel();
      releaseWaiter(waiter);
    }
  };
  for (const future of futures) future.add_done_callback(onDone);
  try {
    yield* waiter;
  } finally {
    handle?.cancel();
    for (const future of futures) future.remove_done_callback(onDone);
  }
  const done = new PySet();
  const pending = new PySet();
  for (const future of futures) (future.done() ? done : pending).add(future);
  return tup(done, pending);
}

const CREATED = 'created';
const ENTERED = 'active';
const EXPIRING = 'expiring';
const EXPIRED = 'expired';
const EXITED = 'finished';

const insertTimeoutError = (error) => {
  const seen = new Set();
  let current = error;
  while (current.__context__ && !seen.has(current)) {
    seen.add(current);
    if (current.__context__ instanceof CancelledError) {
      current.__context__ = caused(new TimeoutError(), current.__context__);
      return;
    }
    current = current.__context__;
  }
};

export const Timeout = python(class Timeout {
  constructor(when = null) {
    this._state = CREATED;
    this._handler = null;
    this._task = null;
    this._when = when;
    this._requests = 0;
  }
  when() {
    return this._when;
  }
  reschedule(when) {
    if (this._state !== ENTERED) {
      if (this._state === CREATED) throw new RuntimeError('Timeout has not been entered');
      throw new RuntimeError(`Cannot change state of ${this._state} Timeout`);
    }
    this._when = when;
    this._handler?.cancel();
    if (when === null) this._handler = null;
    else {
      const loop = get_running_loop();
      const fire = () => this._onTimeout();
      this._handler = when <= loop.time() ? loop.call_soon(fire) : loop.call_at(when, fire);
    }
  }
  expired() {
    return this._state === EXPIRING || this._state === EXPIRED;
  }
  *__aenter__() {
    if (this._state !== CREATED) throw new RuntimeError('Timeout has already been entered');
    const task = current_task();
    if (task === null) throw new RuntimeError('Timeout should be used inside a task');
    this._state = ENTERED;
    this._task = task;
    this._requests = task.cancelling();
    this.reschedule(this._when);
    return this;
  }
  *__aexit__(type, error = null) {
    if (this._state !== ENTERED && this._state !== EXPIRING) throw new AssertionError();
    this._handler?.cancel();
    this._handler = null;
    if (this._state === EXPIRING) {
      this._state = EXPIRED;
      if (this._task.uncancel() <= this._requests && error !== null) {
        if (error instanceof CancelledError) throw caused(new TimeoutError(), error);
        insertTimeoutError(error);
      }
    } else this._state = EXITED;
    return null;
  }
  _onTimeout() {
    this._task.cancel();
    this._state = EXPIRING;
    this._handler = null;
  }
});

export function timeout(...args) {
  const { delay = null } = options(args, ['delay']);
  const loop = get_running_loop();
  return new Timeout(delay === null ? null : loop.time() + delay);
}
export function timeout_at(...args) {
  const { when = null } = options(args, ['when']);
  return new Timeout(when);
}

function* cancelAndWait(future) {
  const waiter = get_running_loop().create_future();
  const release = () => releaseWaiter(waiter);
  future.add_done_callback(release);
  try {
    future.cancel();
    yield* waiter;
  } finally {
    future.remove_done_callback(release);
  }
}

export function* wait_for(awaitable, ...args) {
  const { timeout: limit = null } = options(args, ['timeout']);
  if (limit !== null && limit <= 0) {
    const future = ensure_future(awaitable);
    if (future.done()) return future.result();
    yield* cancelAndWait(future);
    try {
      return future.result();
    } catch (error) {
      if (error instanceof CancelledError) throw caused(new TimeoutError(), error);
      throw error;
    }
  }
  const scope = timeout(limit);
  yield* scope.__aenter__();
  let failed = false;
  try {
    return yield* typeof awaitable?.[Symbol.iterator] === 'function' ? awaitable : wrapAwaitable(awaitable);
  } catch (raw) {
    failed = true;
    const error = exc(raw);
    yield* scope.__aexit__(error.constructor, error, null);
    throw error;
  } finally {
    if (!failed) yield* scope.__aexit__(null, null, null);
  }
}

const AsCompleted = python(class AsCompleted {
  constructor(aws, limit) {
    const loop = currentLoop();
    this._done = new Queue();
    this._todo = new Set([...new Set(iter(aws))].map((aw) => ensure_future(aw, loop)));
    this._left = this._todo.size;
    this._handle = null;
    this._onCompletion = (future) => {
      if (!this._todo.size) return;
      this._todo.delete(future);
      this._done.put_nowait(future);
      if (!this._todo.size) this._handle?.cancel();
    };
    for (const future of this._todo) future.add_done_callback(this._onCompletion);
    if (this._todo.size && limit !== null)
      this._handle = loop.call_later(limit, () => {
        for (const future of this._todo) {
          future.remove_done_callback(this._onCompletion);
          this._done.put_nowait(null);
        }
        this._todo.clear();
      });
  }
  *_one(resolve) {
    const future = yield* this._done.get();
    if (future === null) throw new TimeoutError();
    return resolve ? future.result() : future;
  }
  *[Symbol.iterator]() {
    while (this._left) {
      this._left--;
      yield this._one(true);
    }
  }
  __aiter__() {
    return this;
  }
  *__anext__() {
    if (!this._left) throw new StopAsyncIteration();
    this._left--;
    return yield* this._one(false);
  }
});

export function as_completed(aws, ...args) {
  const { timeout: limit = null } = options(args, []);
  if (aws instanceof Future || iscoroutine(aws)) throw new PyTypeError('expects an iterable of awaitables, not a coroutine');
  return new AsCompleted(aws, limit);
}

export function* to_thread(func, ...args) {
  return yield* get_running_loop().run_in_executor(null, func, ...args);
}

export function run(coro, ...args) {
  takeKw(args);
  if (running !== null) throw new RuntimeError('asyncio.run() cannot be called from a running event loop');
  if (!iscoroutine(coro)) throw new ValueError(`a coroutine was expected, got ${String(coro)}`);
  const loop = new EventLoop();
  mains.push(loop);
  return drive(loop, loop.create_task(coro));
}

export const Runner = python(class Runner {
  constructor() {
    this._loop = null;
    this._closed = false;
  }
  get_loop() {
    if (this._closed) throw new RuntimeError('Runner is closed');
    this._loop ??= new EventLoop();
    return this._loop;
  }
  run(coro, ...args) {
    takeKw(args);
    if (running !== null) throw new RuntimeError('Runner.run() cannot be called from a running event loop');
    if (!iscoroutine(coro)) throw new ValueError(`a coroutine was expected, got ${String(coro)}`);
    const loop = this.get_loop();
    mains.push(loop);
    const main = loop.create_task(coro);
    return loop._until(main).then(
      () => {
        drop(mains, loop);
        return main.result();
      },
      (error) => {
        drop(mains, loop);
        throw error;
      },
    );
  }
  close() {
    const loop = this._loop;
    this._closed = true;
    this._loop = null;
    if (loop === null) return;
    mains.push(loop);
    loop
      ._shutdown()
      .catch((error) => loop.call_exception_handler(new Dict([['message', 'error while closing a Runner'], ['exception', error]])))
      .finally(() => {
        drop(mains, loop);
        loop.close();
      });
  }
  __enter__() {
    this.get_loop();
    return this;
  }
  __exit__() {
    this.close();
    return false;
  }
});

async function drive(loop, main) {
  try {
    await loop._until(main);
    return main.result();
  } finally {
    try {
      await loop._shutdown();
    } finally {
      drop(mains, loop);
      loop.close();
    }
  }
}

const bound = (owner) => {
  const loop = get_running_loop();
  if (owner._loop === null) owner._loop = loop;
  else if (owner._loop !== loop) throw new RuntimeError(`${owner.constructor.name} is bound to a different event loop`);
  return loop;
};

export const Lock = python(class Lock {
  constructor() {
    this._waiters = [];
    this._locked = false;
    this._loop = null;
  }
  locked() {
    return this._locked;
  }
  *acquire() {
    if (!this._locked && this._waiters.every((waiter) => waiter.cancelled())) {
      this._locked = true;
      return true;
    }
    const future = bound(this).create_future();
    this._waiters.push(future);
    try {
      try {
        yield* future;
      } finally {
        drop(this._waiters, future);
      }
    } catch (error) {
      if (error instanceof CancelledError && !this._locked) this._wakeUpFirst();
      throw error;
    }
    this._locked = true;
    return true;
  }
  release() {
    if (!this._locked) throw new RuntimeError('Lock is not acquired.');
    this._locked = false;
    this._wakeUpFirst();
  }
  _wakeUpFirst() {
    const first = this._waiters[0];
    if (first && !first.done()) first.set_result(true);
  }
  *__aenter__() {
    yield* this.acquire();
    return null;
  }
  *__aexit__() {
    this.release();
    return null;
  }
});

export const Event = python(class Event {
  constructor() {
    this._waiters = [];
    this._value = false;
    this._loop = null;
  }
  is_set() {
    return this._value;
  }
  set() {
    if (this._value) return;
    this._value = true;
    for (const future of this._waiters) if (!future.done()) future.set_result(true);
  }
  clear() {
    this._value = false;
  }
  *wait() {
    if (this._value) return true;
    const future = bound(this).create_future();
    this._waiters.push(future);
    try {
      yield* future;
      return true;
    } finally {
      drop(this._waiters, future);
    }
  }
});

export const Condition = python(class Condition {
  constructor(...args) {
    const { lock = null } = options(args, ['lock']);
    this._lock = lock ?? new Lock();
    this._waiters = [];
    this._loop = null;
  }
  locked() {
    return this._lock.locked();
  }
  *acquire() {
    return yield* this._lock.acquire();
  }
  release() {
    this._lock.release();
  }
  *__aenter__() {
    yield* this.acquire();
    return null;
  }
  *__aexit__() {
    this.release();
    return null;
  }
  *wait() {
    if (!this.locked()) throw new RuntimeError('cannot wait on un-acquired lock');
    const future = bound(this).create_future();
    this.release();
    try {
      try {
        this._waiters.push(future);
        try {
          yield* future;
          return true;
        } finally {
          drop(this._waiters, future);
        }
      } finally {
        let cancelled = null;
        for (;;) {
          try {
            yield* this.acquire();
            break;
          } catch (error) {
            if (!(error instanceof CancelledError)) throw error;
            cancelled = error;
          }
        }
        if (cancelled !== null) throw cancelled;
      }
    } catch (error) {
      this._notify(1);
      throw error;
    }
  }
  *wait_for(predicate) {
    let result = predicate();
    while (!t(result)) {
      yield* this.wait();
      result = predicate();
    }
    return result;
  }
  notify(...args) {
    const { n = 1 } = options(args, ['n']);
    if (!this.locked()) throw new RuntimeError('cannot notify on un-acquired lock');
    this._notify(n);
  }
  notify_all() {
    this.notify(this._waiters.length);
  }
  _notify(n) {
    let woken = 0;
    for (const future of this._waiters) {
      if (woken >= n) break;
      if (!future.done()) {
        woken++;
        future.set_result(false);
      }
    }
  }
});

export const Semaphore = python(class Semaphore {
  constructor(...args) {
    const { value = 1 } = options(args, ['value']);
    if (value < 0) throw new ValueError('Semaphore initial value must be >= 0');
    this._waiters = [];
    this._value = value;
    this._loop = null;
  }
  locked() {
    return this._value === 0 || this._waiters.some((waiter) => !waiter.cancelled());
  }
  *acquire() {
    if (!this.locked()) {
      this._value--;
      return true;
    }
    const future = bound(this).create_future();
    this._waiters.push(future);
    try {
      try {
        yield* future;
      } finally {
        drop(this._waiters, future);
      }
    } catch (error) {
      if (error instanceof CancelledError && future.done() && !future.cancelled()) this._value++;
      throw error;
    } finally {
      while (this._value > 0) if (!this._wakeUpNext()) break;
    }
    return true;
  }
  release() {
    this._value++;
    this._wakeUpNext();
  }
  _wakeUpNext() {
    const next = this._waiters.find((waiter) => !waiter.done());
    if (!next) return false;
    this._value--;
    next.set_result(true);
    return true;
  }
  *__aenter__() {
    yield* this.acquire();
    return null;
  }
  *__aexit__() {
    this.release();
    return null;
  }
});

export const BoundedSemaphore = python(class BoundedSemaphore extends Semaphore {
  constructor(...args) {
    const { value = 1 } = options(args, ['value']);
    super(value);
    this._bound = value;
  }
  release() {
    if (this._value >= this._bound) throw new ValueError('BoundedSemaphore released too many times');
    super.release();
  }
});

export const StreamReader = function StreamReader() {
  throw new NotImplementedError('asyncio.StreamReader is not available on this platform');
};
export const Queue = python(class Queue {
  constructor(...args) {
    const { maxsize = 0 } = options(args, ['maxsize']);
    this.maxsize = maxsize;
    this._queue = [];
    this._getters = [];
    this._putters = [];
    this._unfinished = 0;
    this._finished = new Event();
    this._finished.set();
    this._loop = null;
  }
  qsize() {
    return this._queue.length;
  }
  empty() {
    return !this._queue.length;
  }
  full() {
    return this.maxsize > 0 && this.qsize() >= this.maxsize;
  }
  _wakeupNext(waiters) {
    while (waiters.length) {
      const waiter = waiters.shift();
      if (!waiter.done()) {
        waiter.set_result(null);
        break;
      }
    }
  }
  *_park(waiters, ready) {
    const waiter = bound(this).create_future();
    waiters.push(waiter);
    try {
      yield* waiter;
    } catch (error) {
      waiter.cancel();
      drop(waiters, waiter);
      if (ready() && !waiter.cancelled()) this._wakeupNext(waiters);
      throw error;
    }
  }
  *put(item) {
    while (this.full()) yield* this._park(this._putters, () => !this.full());
    return this.put_nowait(item);
  }
  put_nowait(item) {
    if (this.full()) throw new QueueFull();
    this._queue.push(item);
    this._unfinished++;
    this._finished.clear();
    this._wakeupNext(this._getters);
    return null;
  }
  *get() {
    while (this.empty()) yield* this._park(this._getters, () => !this.empty());
    return this.get_nowait();
  }
  get_nowait() {
    if (this.empty()) throw new QueueEmpty();
    const item = this._queue.shift();
    this._wakeupNext(this._putters);
    return item;
  }
  task_done() {
    if (this._unfinished <= 0) throw new ValueError('task_done() called too many times');
    this._unfinished--;
    if (this._unfinished === 0) this._finished.set();
  }
  *join() {
    if (this._unfinished > 0) yield* this._finished.wait();
  }
});

const PromiseFuture = python(class PromiseFuture extends Future {
  constructor(loop, onCancel) {
    super(loop);
    this._onCancel = onCancel;
  }
  cancel(...args) {
    const cancelled = super.cancel(...args);
    if (cancelled && this._onCancel) {
      try {
        this._onCancel();
      } catch (error) {
        this._loop._callbackError(error);
      }
    }
    return cancelled;
  }
});

export function fromPromise(promise, onCancel = null) {
  const future = new PromiseFuture(currentLoop(), onCancel);
  const open = () => !future.done() && !future._loop.is_closed();
  Promise.resolve(promise).then(
    (value) => {
      if (open()) future.set_result(value ?? null);
    },
    (error) => {
      if (open()) future.set_exception(error);
    },
  );
  return future;
}

export function toPromise(awaitable) {
  const future = ensure_future(awaitable, awaitable instanceof Future ? awaitable._loop : currentLoop());
  return new Promise((resolve, reject) => {
    future.add_done_callback(() => {
      try {
        resolve(future.result());
      } catch (error) {
        reject(error);
      }
    });
  });
}

class Item {
  constructor(value) {
    this.value = value;
  }
}
export function item(value = null) {
  return new Item(value);
}

export const AsyncGenerator = python(class AsyncGenerator {
  constructor(generator) {
    this._gen = generator;
    this._running = false;
    this._closed = false;
    this._started = false;
    this._ref = null;
    this._loop = null;
  }
  __aiter__() {
    return this;
  }
  _finish() {
    this._closed = true;
    this._loop?._agens.delete(this._ref);
  }
  *_step(method, input) {
    if (this._running) throw new RuntimeError('asynchronous generator is already running');
    if (this._closed) {
      if (method === 'throw') throw input;
      return { done: true, value: undefined };
    }
    if (!this._started) {
      this._started = true;
      this._loop = currentLoop();
      this._ref = new WeakRef(this);
      this._loop._agens.add(this._ref);
    }
    this._running = true;
    try {
      let step = this._gen[method](input);
      while (!step.done) {
        if (step.value instanceof Item) return { done: false, value: step.value.value };
        let sent;
        let failed = false;
        try {
          sent = yield step.value;
        } catch (error) {
          failed = true;
          sent = error;
        }
        step = failed ? this._gen.throw(sent) : this._gen.next(sent);
      }
    } catch (raw) {
      this._finish();
      const error = exc(raw);
      if (error instanceof StopAsyncIteration || error instanceof StopIteration) throw caused(new RuntimeError(`async generator raised ${error.constructor.name}`), error);
      throw error;
    } finally {
      this._running = false;
    }
    this._finish();
    return { done: true, value: undefined };
  }
  *_value(method, input) {
    const step = yield* this._step(method, input);
    if (step.done) throw new StopAsyncIteration();
    return step.value;
  }
  *__anext__() {
    return yield* this._value('next', null);
  }
  *asend(value) {
    return yield* this._value('next', value);
  }
  *athrow(error) {
    return yield* this._value('throw', thrown(error));
  }
  *aclose() {
    if (this._running) throw new RuntimeError('aclose(): asynchronous generator is already running');
    if (this._closed) return null;
    if (!this._started) {
      this._finish();
      this._gen.return();
      return null;
    }
    try {
      const step = yield* this._step('throw', new GeneratorExit());
      if (!step.done) throw new RuntimeError('async generator ignored GeneratorExit');
    } catch (error) {
      if (!(error instanceof GeneratorExit)) throw error;
    }
    return null;
  }
});

export function agen(source) {
  if (iscoroutine(source)) return new AsyncGenerator(source);
  const wrapped = function (...args) {
    return new AsyncGenerator(source.apply(this, args));
  };
  Object.defineProperty(wrapped, 'name', { value: source.name, configurable: true });
  return wrapped;
}

export function aiter(iterable) {
  return iterable.__aiter__();
}

export function* anext(iterator) {
  if (iterator instanceof AsyncGenerator) return yield* iterator._step('next', null);
  try {
    return { done: false, value: yield* iterator.__anext__() };
  } catch (error) {
    if (error instanceof StopAsyncIteration) return { done: true, value: undefined };
    throw error;
  }
}

let streamHost = null;

export function setStreamHost(host = {}) {
  streamHost = { ...streamHost, ...host };
}

function* delegate(name, args) {
  if (!streamHost?.[name]) throw new NotImplementedError(`asyncio.${name} is not available: no stream host is set`);
  return yield* streamHost[name](...args);
}

export function open_connection(...args) {
  return delegate('open_connection', args);
}

export function open_unix_connection(...args) {
  return delegate('open_unix_connection', args);
}

export function start_server(...args) {
  return delegate('start_server', args);
}

export function start_unix_server(...args) {
  return delegate('start_unix_server', args);
}

export * as asyncio from './asyncio.js';
