import { Dict, FrozenSet, PySet, Tuple, toTuple } from './core.js';

export const copy = (value) => {
  if (value instanceof Tuple || value instanceof FrozenSet || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return [...value];
  if (value instanceof Dict || value instanceof PySet) return value.copy();
  return Object.assign(Object.create(Object.getPrototypeOf(value)), value);
};
export const deepcopy = (value, memo = new Map()) => {
  if (value === null || typeof value !== 'object') return value;
  if (memo.has(value)) return memo.get(value);
  if (value instanceof Tuple) return toTuple(value.map((v) => deepcopy(v, memo)));
  if (Array.isArray(value)) {
    const out = [];
    memo.set(value, out);
    for (const v of value) out.push(deepcopy(v, memo));
    return out;
  }
  if (value instanceof Dict) {
    const out = value.empty();
    memo.set(value, out);
    for (const [k, v] of value.items()) out.set(deepcopy(k, memo), deepcopy(v, memo));
    return out;
  }
  if (value instanceof PySet) return new value.constructor([...value].map((v) => deepcopy(v, memo)));
  if (value instanceof Uint8Array) return value.slice();
  const out = Object.create(Object.getPrototypeOf(value));
  memo.set(value, out);
  for (const [k, v] of Object.entries(value)) out[k] = deepcopy(v, memo);
  return out;
};
