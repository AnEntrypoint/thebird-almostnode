import EventEmitter from 'npm:events';

export const once = EventEmitter.once;
export const on = (emitter, name, { signal } = {}) => {
  const queue = [];
  let wake;
  let failure;
  const push = (...args) => {
    queue.push(args);
    wake?.();
  };
  const fail = (error) => {
    failure = error;
    wake?.();
  };
  emitter.on(name, push);
  if (name !== 'error') emitter.on('error', fail);
  signal?.addEventListener('abort', () => fail(signal.reason), { once: true });
  return (async function* () {
    try {
      for (;;) {
        while (queue.length) yield queue.shift();
        if (failure) throw failure;
        await new Promise((resolve) => {
          wake = resolve;
        });
      }
    } finally {
      emitter.off(name, push);
      emitter.off('error', fail);
    }
  })();
};
export const defaultMaxListeners = EventEmitter.defaultMaxListeners;
export const setMaxListeners = (count, ...targets) => targets.forEach((target) => target.setMaxListeners?.(count));
export const getEventListeners = (target, name) => target.listeners?.(name) ?? [];
export const errorMonitor = Symbol('events.errorMonitor');
export const captureRejectionSymbol = Symbol.for('nodejs.rejection');
EventEmitter.on = on;
EventEmitter.setMaxListeners = setMaxListeners;
EventEmitter.getEventListeners = getEventListeners;
export { EventEmitter };
export default EventEmitter;
