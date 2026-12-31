import { AttributeError, KeyError, SystemExit, tup } from './core.js';
import { module, moduleNames, register, registered, unregister } from './registry.js';

const stream = (emit) => {
  let pending = '';
  return {
    write(text) {
      const parts = (pending + String(text)).split('\n');
      pending = parts.pop();
      for (const line of parts) emit(line);
      return String(text).length;
    },
    flush() {
      if (pending) emit(pending);
      pending = '';
    },
    isatty: () => false,
    encoding: 'utf-8',
  };
};

export let platform = 'emscripten';
export const setPlatform = (name) => {
  platform = name;
};
export let stdout = stream((line) => console.log(line));
export let stderr = stream((line) => console.warn(line));
export const $set = (name, value) => {
  if (name === 'stdout') stdout = value;
  else if (name === 'stderr') stderr = value;
  else if (name === 'platform') platform = value;
  else throw new AttributeError(name);
};
export const stdin = { isatty: () => false, readline: () => '', fileno: () => 0 };
export const version_info = tup(3, 13, 0);
export const byteorder = 'little';
export const maxsize = Number.MAX_SAFE_INTEGER;
export const executable = '';
export const dont_write_bytecode = true;
export const flags = { isolated: 0 };
export const argv = [];
export const path = [];
export const modules = {
  __getitem__(name) {
    if (!registered(name)) throw new KeyError(name);
    return module(name);
  },
  __contains__: (name) => registered(name),
  __setitem__: (name, value) => void register(name, value),
  __delitem__: (name) => void unregister(name),
  get: (name, fallback = null) => (registered(name) ? module(name) : fallback),
  pop(name, ...fallback) {
    if (registered(name)) {
      const found = module(name);
      unregister(name);
      return found;
    }
    if (fallback.length) return fallback[0];
    throw new KeyError(name);
  },
  keys: () => moduleNames(),
  __len__: () => moduleNames().length,
  [Symbol.iterator]: () => moduleNames()[Symbol.iterator](),
};
export const _getframe = (depth = 0) => {
  const names = new Error().stack
    .split('\n')
    .slice(2)
    .map((line) => /^\s+at (?:async )?(?:new )?([^\s(]+)/.exec(line)?.[1].split('.').pop())
    .filter((name) => name && name !== 'next');
  return { f_code: { co_name: names[depth] ?? '<module>' } };
};
export const exit = (code = 0) => {
  throw new SystemExit(code);
};
