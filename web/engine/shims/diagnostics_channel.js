class Channel {
  name;
  _subscribers =  new Set();
  constructor(name) {
    this.name = name;
  }
  get hasSubscribers() {
    return this._subscribers.size > 0;
  }
  publish(message) {
    for (const subscriber of this._subscribers) {
      try {
        subscriber(message, this.name);
      } catch (err) {
        console.error("Error in diagnostics channel subscriber:", err);
      }
    }
  }
  subscribe(onMessage) {
    this._subscribers.add(onMessage);
  }
  unsubscribe(onMessage) {
    return this._subscribers.delete(onMessage);
  }
  bindStore(store, transform) {
  }
  unbindStore(store) {
    return false;
  }
}
const channels =  new Map();
function channel(name) {
  let ch = channels.get(name);
  if (!ch) {
    ch = new Channel(name);
    channels.set(name, ch);
  }
  return ch;
}
function hasSubscribers(name) {
  const ch = channels.get(name);
  return ch ? ch.hasSubscribers : false;
}
function subscribe(name, onMessage) {
  channel(name).subscribe(onMessage);
}
function unsubscribe(name, onMessage) {
  const ch = channels.get(name);
  return ch ? ch.unsubscribe(onMessage) : false;
}
class TracingChannel {
  channels;
  constructor(nameOrChannels) {
    if (typeof nameOrChannels === "string") {
      this.channels = {
        start: channel(`tracing:${nameOrChannels}:start`),
        end: channel(`tracing:${nameOrChannels}:end`),
        asyncStart: channel(`tracing:${nameOrChannels}:asyncStart`),
        asyncEnd: channel(`tracing:${nameOrChannels}:asyncEnd`),
        error: channel(`tracing:${nameOrChannels}:error`)
      };
    } else {
      this.channels = nameOrChannels;
    }
  }
  get hasSubscribers() {
    return Object.values(this.channels).some((ch) => ch.hasSubscribers);
  }
  subscribe(handlers) {
    if (handlers.start) this.channels.start.subscribe(handlers.start);
    if (handlers.end) this.channels.end.subscribe(handlers.end);
    if (handlers.asyncStart) this.channels.asyncStart.subscribe(handlers.asyncStart);
    if (handlers.asyncEnd) this.channels.asyncEnd.subscribe(handlers.asyncEnd);
    if (handlers.error) this.channels.error.subscribe(handlers.error);
  }
  unsubscribe(handlers) {
    if (handlers.start) this.channels.start.unsubscribe(handlers.start);
    if (handlers.end) this.channels.end.unsubscribe(handlers.end);
    if (handlers.asyncStart) this.channels.asyncStart.unsubscribe(handlers.asyncStart);
    if (handlers.asyncEnd) this.channels.asyncEnd.unsubscribe(handlers.asyncEnd);
    if (handlers.error) this.channels.error.unsubscribe(handlers.error);
  }
  traceSync(fn, context, thisArg) {
    this.channels.start.publish(context);
    try {
      const result = fn.call(thisArg);
      this.channels.end.publish(context);
      return result;
    } catch (error) {
      this.channels.error.publish({ error, ...context });
      throw error;
    }
  }
  async tracePromise(fn, context, thisArg) {
    this.channels.start.publish(context);
    try {
      const result = await fn.call(thisArg);
      this.channels.asyncEnd.publish(context);
      return result;
    } catch (error) {
      this.channels.error.publish({ error, ...context });
      throw error;
    }
  }
  traceCallback(fn, position, context, thisArg) {
    return fn;
  }
}
function tracingChannel(name) {
  return new TracingChannel(name);
}
var stdin_default = {
  channel,
  hasSubscribers,
  subscribe,
  unsubscribe,
  tracingChannel,
  Channel,
  TracingChannel
};
export {
  Channel,
  TracingChannel,
  channel,
  stdin_default as default,
  hasSubscribers,
  subscribe,
  tracingChannel,
  unsubscribe
};
