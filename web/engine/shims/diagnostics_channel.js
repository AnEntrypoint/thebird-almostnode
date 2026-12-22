import { argTypeError } from '../../node-errors.js';
import { nextTick } from './io-scope.js';

const EVENTS = ['start', 'end', 'asyncStart', 'asyncEnd', 'error'];
const channels = new Map();

const checkFunction = (value, name) => {
  if (typeof value !== 'function') throw argTypeError(name, 'of type function', value);
};

const later = (error) => nextTick(() => {
  throw error;
});

const storeRun = (store, data, next, transform = (value) => value) => () => {
  let context;
  try {
    context = transform(data);
  } catch (error) {
    later(error);
    return next();
  }
  return store.run(context, next);
};

export class Channel {
  constructor(name) {
    this._subscribers = undefined;
    this._stores = undefined;
    this.name = name;
    channels.set(name, this);
  }

  static [Symbol.hasInstance](instance) {
    const prototype = instance === null || instance === undefined ? null : Object.getPrototypeOf(instance);
    return prototype === Channel.prototype || prototype === ActiveChannel.prototype;
  }

  subscribe(subscription) {
    checkFunction(subscription, 'subscription');
    activate(this);
    this.subscribe(subscription);
  }

  unsubscribe() {
    return false;
  }

  bindStore(store, transform) {
    activate(this);
    this.bindStore(store, transform);
  }

  unbindStore() {
    return false;
  }

  get hasSubscribers() {
    return false;
  }

  publish() {}

  runStores(data, fn, thisArg, ...args) {
    return Reflect.apply(fn, thisArg, args);
  }
}

class ActiveChannel {
  subscribe(subscription) {
    checkFunction(subscription, 'subscription');
    this._subscribers = [...this._subscribers, subscription];
  }

  unsubscribe(subscription) {
    const at = this._subscribers.indexOf(subscription);
    if (at === -1) return false;
    this._subscribers = this._subscribers.toSpliced(at, 1);
    settle(this);
    return true;
  }

  bindStore(store, transform) {
    this._stores.set(store, transform);
  }

  unbindStore(store) {
    if (!this._stores.delete(store)) return false;
    settle(this);
    return true;
  }

  get hasSubscribers() {
    return true;
  }

  publish(data) {
    for (const subscriber of this._subscribers ?? []) {
      try {
        subscriber(data, this.name);
      } catch (error) {
        later(error);
      }
    }
  }

  runStores(data, fn, thisArg, ...args) {
    let run = () => {
      this.publish(data);
      return Reflect.apply(fn, thisArg, args);
    };
    for (const [store, transform] of this._stores) run = storeRun(store, data, run, transform);
    return run();
  }
}

const activate = (channel) => {
  Object.setPrototypeOf(channel, ActiveChannel.prototype);
  channel._subscribers = [];
  channel._stores = new Map();
};

const settle = (channel) => {
  if (channel._subscribers.length > 0 || channel._stores.size > 0) return;
  Object.setPrototypeOf(channel, Channel.prototype);
  channel._subscribers = undefined;
  channel._stores = undefined;
};

export function channel(name) {
  const known = channels.get(name);
  if (known) return known;
  if (typeof name !== 'string' && typeof name !== 'symbol') throw argTypeError('channel', 'one of type string or symbol', name);
  return new Channel(name);
}

export function hasSubscribers(name) {
  return channels.get(name)?.hasSubscribers ?? false;
}

export function subscribe(name, subscription) {
  return channel(name).subscribe(subscription);
}

export function unsubscribe(name, subscription) {
  return channel(name).unsubscribe(subscription);
}

const tracedChannel = (source, name) => {
  if (typeof source === 'string') return channel(`tracing:${source}:${name}`);
  if (typeof source !== 'object' || source === null) throw argTypeError('nameOrChannels', 'of type string or an instance of Object or TracingChannel', source);
  if (!(source[name] instanceof Channel)) throw argTypeError(`nameOrChannels.${name}`, 'an instance of Channel', source[name]);
  return source[name];
};

class TracingChannel {
  constructor(source) {
    for (const name of EVENTS) Object.defineProperty(this, name, { value: tracedChannel(source, name) });
  }

  get hasSubscribers() {
    return EVENTS.some((name) => this[name].hasSubscribers);
  }

  subscribe(handlers) {
    for (const name of EVENTS) if (handlers[name]) this[name].subscribe(handlers[name]);
  }

  unsubscribe(handlers) {
    let done = true;
    for (const name of EVENTS) if (handlers[name] && !this[name].unsubscribe(handlers[name])) done = false;
    return done;
  }

  traceSync(fn, context = Object.create(null), thisArg, ...args) {
    if (!this.hasSubscribers) return Reflect.apply(fn, thisArg, args);
    const { start, end, error } = this;
    return start.runStores(context, () => {
      try {
        context.result = Reflect.apply(fn, thisArg, args);
        return context.result;
      } catch (thrown) {
        context.error = thrown;
        error.publish(context);
        throw thrown;
      } finally {
        end.publish(context);
      }
    });
  }

  tracePromise(fn, context = Object.create(null), thisArg, ...args) {
    if (!this.hasSubscribers) return Reflect.apply(fn, thisArg, args);
    const { start, end, asyncStart, asyncEnd, error } = this;
    const resolved = (result) => {
      context.result = result;
      asyncStart.publish(context);
      asyncEnd.publish(context);
      return result;
    };
    const rejected = (reason) => {
      context.error = reason;
      error.publish(context);
      asyncStart.publish(context);
      asyncEnd.publish(context);
      return Promise.reject(reason);
    };
    return start.runStores(context, () => {
      try {
        const made = Reflect.apply(fn, thisArg, args);
        return (made instanceof Promise ? made : Promise.resolve(made)).then(resolved, rejected);
      } catch (thrown) {
        context.error = thrown;
        error.publish(context);
        throw thrown;
      } finally {
        end.publish(context);
      }
    });
  }

  traceCallback(fn, position = -1, context = Object.create(null), thisArg, ...args) {
    if (!this.hasSubscribers) return Reflect.apply(fn, thisArg, args);
    const { start, end, asyncStart, asyncEnd, error } = this;
    const callback = args.at(position);
    checkFunction(callback, 'callback');
    function wrapped(failure, result, ...rest) {
      if (failure) {
        context.error = failure;
        error.publish(context);
      } else context.result = result;
      const given = [failure, result, ...rest].slice(0, arguments.length);
      asyncStart.runStores(context, () => {
        try {
          return Reflect.apply(callback, this, given);
        } finally {
          asyncEnd.publish(context);
        }
      });
    }
    args.splice(position, 1, wrapped);
    return start.runStores(context, () => {
      try {
        return Reflect.apply(fn, thisArg, args);
      } catch (thrown) {
        context.error = thrown;
        error.publish(context);
        throw thrown;
      } finally {
        end.publish(context);
      }
    });
  }
}

export function tracingChannel(source) {
  return new TracingChannel(source);
}

export default { channel, hasSubscribers, subscribe, tracingChannel, unsubscribe, Channel };
