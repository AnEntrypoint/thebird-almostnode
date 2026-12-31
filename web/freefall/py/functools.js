import { Dict, KW, hkey, takeKw, toTuple } from './core.js';

const memo = (fn, limit) => {
  const found = new Map();
  const cached = (...args) => {
    const key = hkey(toTuple(args.map((a) => (a instanceof KW ? toTuple(Object.entries(a.o).map((e) => toTuple(e))) : a))));
    if (found.has(key)) {
      const value = found.get(key);
      found.delete(key);
      found.set(key, value);
      return value;
    }
    const value = fn(...args);
    found.set(key, value);
    if (limit !== null && found.size > limit) found.delete(found.keys().next().value);
    return value;
  };
  cached.cache_clear = () => found.clear();
  return cached;
};
export const cache = (fn) => memo(fn, null);
export const lru_cache = (first = 128) => {
  if (typeof first === 'function') return memo(first, 128);
  const limit = first?.o ? (first.o.maxsize ?? null) : first;
  return (fn) => memo(fn, limit);
};
export const partial = (fn, ...first) => {
  const named = takeKw(first) ?? {};
  return (...args) => {
    const more = takeKw(args);
    const merged = { ...named, ...more };
    return Object.keys(merged).length ? fn(...first, ...args, new KW(merged)) : fn(...first, ...args);
  };
};
export const reduce = (fn, items, ...initial) => {
  const all = [...items];
  let out = initial.length ? initial[0] : all.shift();
  for (const item of all) out = fn(out, item);
  return out;
};
export const wraps = () => (fn) => fn;
export const total_ordering = (C) => C;
export const cached_property = (fn) => fn;
export { Dict };
