import { Buffer } from './buffer.js';
import { process } from './process.js';

const native = { setTimeout: globalThis.setTimeout.bind(globalThis), setInterval: globalThis.setInterval.bind(globalThis) };
const clear = globalThis.clearTimeout.bind(globalThis);
const handle = (id, again) => ({
  ref() {
    return this;
  },
  unref() {
    return this;
  },
  hasRef: () => true,
  refresh() {
    again?.();
    return this;
  },
  [Symbol.toPrimitive]: () => id(),
});

const timing = (start) => (callback, delay, ...args) => {
  let id = start(callback, delay, ...args);
  return handle(() => id, () => {
    clear(id);
    id = start(callback, delay, ...args);
  });
};

const channel = new MessageChannel();
const queued = new Map();
let last = 0;
channel.port1.onmessage = ({ data }) => {
  const task = queued.get(data);
  queued.delete(data);
  task?.();
};

const setImmediate = (callback, ...args) => {
  const id = last += 1;
  queued.set(id, () => callback(...args));
  channel.port2.postMessage(id);
  return handle(() => id);
};
const clearImmediate = (given) => queued.delete(Number(given));

Object.assign(globalThis, { process, Buffer, global: globalThis, setImmediate, clearImmediate, setTimeout: timing(native.setTimeout), setInterval: timing(native.setInterval) });

export { Buffer, clearImmediate, process, setImmediate };
