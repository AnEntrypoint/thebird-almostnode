import { soon } from '../../soon.js';

const open = {
  run: (callback, ...args) => callback(...args),
  hold: () => () => {},
  onEnd: () => () => {},
};

const hooks = { scope: () => open, outside: () => open, own: () => {} };

export const setIoHooks = (next) => {
  Object.assign(hooks, next);
};

export const ioScope = () => hooks.scope();
export const outsideScope = () => hooks.outside();
export const ownServer = (server) => hooks.own(server);

export const nextTick = (callback, ...args) => {
  const tick = globalThis[Symbol.for('thebird.nextTick')];
  if (tick) tick(callback, ...args);
  else queueMicrotask(() => callback(...args));
};

export { soon };
