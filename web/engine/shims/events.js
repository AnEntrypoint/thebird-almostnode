import { EventEmitterBase } from "../../vendor/engine-deps/deps.js";
const EventEmitter = EventEmitterBase;
EventEmitter.errorMonitor = EventEmitter.errorMonitor ??  Symbol("events.errorMonitor");
EventEmitter.captureRejectionSymbol = EventEmitter.captureRejectionSymbol ??  Symbol.for("nodejs.rejection");
EventEmitter.getEventListeners = (emitter, event) => emitter.listeners(event);
EventEmitter.setMaxListeners = (count, ...targets) => {
  for (const target of targets) target.setMaxListeners?.(count);
};
EventEmitter.addAbortListener = (signal, listener) => {
  signal.addEventListener("abort", listener, { once: true });
  return { [Symbol.dispose ??  Symbol.for("Symbol.dispose")]: () => signal.removeEventListener("abort", listener) };
};
EventEmitter.on = (emitter, event) => {
  const queue = [];
  const waiting = [];
  emitter.on(event, (...args) => {
    const next = waiting.shift();
    if (next) next({ value: args, done: false });
    else queue.push(args);
  });
  return {
    next: () => queue.length ? Promise.resolve({ value: queue.shift(), done: false }) : new Promise((resolve) => waiting.push(resolve)),
    return: () => Promise.resolve({ value: void 0, done: true }),
    [Symbol.asyncIterator]() {
      return this;
    }
  };
};
var stdin_default = EventEmitter;
export {
  EventEmitter,
  stdin_default as default
};
