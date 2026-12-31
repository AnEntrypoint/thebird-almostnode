import { RuntimeError, StopAsyncIteration, StopIteration, exc, t, takeKw } from './core.js';
import { AsyncGenerator, anext, iscoroutine, python } from './asyncio.js';

const isA = (type, value, classes) => classes.some((klass) => (value === null ? type === klass || type?.prototype instanceof klass : value instanceof klass));
const wrappedBy = (error, value) => error instanceof RuntimeError && error.__cause__ === value && (value instanceof StopIteration || value instanceof StopAsyncIteration);

const GeneratorContextManager = python(class _GeneratorContextManager {
  constructor(generator) {
    this.gen = generator;
  }
  __enter__() {
    const step = this.gen.next();
    if (step.done) throw new RuntimeError("generator didn't yield");
    return step.value;
  }
  __exit__(type, value = null) {
    if (type === null || type === undefined) {
      if (this.gen.next().done) return false;
      try {
        throw new RuntimeError("generator didn't stop");
      } finally {
        this.gen.return();
      }
    }
    const error = value ?? new type();
    let step;
    try {
      step = this.gen.throw(error);
    } catch (raw) {
      const raised = exc(raw);
      if (raised === error || wrappedBy(raised, error)) return false;
      throw raised;
    }
    if (step.done) return true;
    try {
      throw new RuntimeError("generator didn't stop after throw()");
    } finally {
      this.gen.return();
    }
  }
});

const AsyncGeneratorContextManager = python(class _AsyncGeneratorContextManager {
  constructor(generator) {
    this.gen = iscoroutine(generator) ? new AsyncGenerator(generator) : generator;
  }
  *__aenter__() {
    const step = yield* anext(this.gen);
    if (step.done) throw new RuntimeError("generator didn't yield");
    return step.value;
  }
  *__aexit__(type, value = null) {
    if (type === null || type === undefined) {
      const step = yield* anext(this.gen);
      if (step.done) return false;
      try {
        throw new RuntimeError("generator didn't stop");
      } finally {
        yield* this.gen.aclose();
      }
    }
    const error = value ?? new type();
    try {
      yield* this.gen.athrow(error);
    } catch (raw) {
      const raised = exc(raw);
      if (raised instanceof StopAsyncIteration) return raised !== error;
      if (raised === error || wrappedBy(raised, error)) return false;
      throw raised;
    }
    try {
      throw new RuntimeError("generator didn't stop after athrow()");
    } finally {
      yield* this.gen.aclose();
    }
  }
});

const factory = (generatorFunction, Manager) => {
  const wrapped = function (...args) {
    return new Manager(generatorFunction.apply(this, args));
  };
  Object.defineProperty(wrapped, 'name', { value: generatorFunction.name, configurable: true });
  return wrapped;
};

export function contextmanager(generatorFunction) {
  return factory(generatorFunction, GeneratorContextManager);
}

export function asynccontextmanager(generatorFunction) {
  return factory(generatorFunction, AsyncGeneratorContextManager);
}

export const suppress = python(class suppress {
  constructor(...exceptions) {
    takeKw(exceptions);
    this._exceptions = exceptions.flat();
  }
  __enter__() {
    return null;
  }
  __exit__(type, value = null) {
    if (type === null || type === undefined) return false;
    return isA(type, value, this._exceptions);
  }
});

export const nullcontext = python(class nullcontext {
  constructor(...args) {
    const named = takeKw(args);
    this.enter_result = args.length ? args[0] : (named?.enter_result ?? null);
  }
  __enter__() {
    return this.enter_result;
  }
  __exit__() {
    return null;
  }
  *__aenter__() {
    return this.enter_result;
  }
  *__aexit__() {
    return null;
  }
});

export const closing = python(class closing {
  constructor(thing) {
    this.thing = thing;
  }
  __enter__() {
    return this.thing;
  }
  __exit__() {
    if (typeof this.thing.close === 'function') this.thing.close();
    else this.thing.return();
    return null;
  }
});

export const aclosing = python(class aclosing {
  constructor(thing) {
    this.thing = thing;
  }
  *__aenter__() {
    return this.thing;
  }
  *__aexit__() {
    yield* this.thing.aclose();
    return null;
  }
});

const fixContext = (raised, previous) => {
  const seen = new Set();
  let current = raised;
  while (!seen.has(current)) {
    seen.add(current);
    const context = current.__context__ ?? null;
    if (context === previous) return;
    if (context === null) break;
    current = context;
  }
  current.__context__ = previous;
};

const exitOf = (manager) => (type, value, traceback) => manager.__exit__(type, value, traceback);
const asyncExitOf = (manager) =>
  function* (type, value, traceback) {
    return yield* manager.__aexit__(type, value, traceback);
  };

export const AsyncExitStack = python(class AsyncExitStack {
  constructor() {
    this._callbacks = [];
  }
  _add(sync, callback) {
    this._callbacks.push({ sync, callback });
  }
  push(exit) {
    this._add(true, typeof exit?.__exit__ === 'function' ? exitOf(exit) : exit);
    return exit;
  }
  enter_context(manager) {
    const result = manager.__enter__();
    this._add(true, exitOf(manager));
    return result;
  }
  callback(callback, ...args) {
    this._add(true, () => {
      callback(...args);
      return false;
    });
    return callback;
  }
  push_async_exit(exit) {
    this._add(false, typeof exit?.__aexit__ === 'function' ? asyncExitOf(exit) : exit);
    return exit;
  }
  push_async_callback(callback, ...args) {
    this._add(false, function* () {
      yield* callback(...args);
      return false;
    });
    return callback;
  }
  *enter_async_context(manager) {
    const result = yield* manager.__aenter__();
    this._add(false, asyncExitOf(manager));
    return result;
  }
  pop_all() {
    const stack = new this.constructor();
    stack._callbacks = this._callbacks;
    this._callbacks = [];
    return stack;
  }
  *aclose() {
    yield* this.__aexit__(null, null, null);
    return null;
  }
  *__aenter__() {
    return this;
  }
  *__aexit__(type = null, value = null) {
    let error = value ?? (type === null ? null : new type());
    const received = error !== null;
    let suppressed = false;
    let pending = false;
    while (this._callbacks.length) {
      const { sync, callback } = this._callbacks.pop();
      try {
        const details = error === null ? [null, null, null] : [error.constructor, error, null];
        const result = sync ? callback(...details) : yield* callback(...details);
        if (t(result)) {
          suppressed = true;
          pending = false;
          error = null;
        }
      } catch (raw) {
        const raised = exc(raw);
        if (error !== null && raised !== error) fixContext(raised, error);
        pending = true;
        error = raised;
      }
    }
    if (pending) throw error;
    return received && suppressed;
  }
});
