import { compare, takeKw } from './core.js';

const search = (items, x, args, right) => {
  const named = takeKw(args) ?? {};
  const key = named.key ?? ((v) => v);
  let lo = args[0] ?? named.lo ?? 0;
  let hi = args[1] ?? named.hi ?? items.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const order = compare(key(items[mid]), x);
    if (order < 0 || (right && order === 0)) lo = mid + 1;
    else hi = mid;
  }
  return lo;
};
export const bisect_left = (items, x, ...args) => search(items, x, args, false);
export const bisect_right = (items, x, ...args) => search(items, x, args, true);
export const bisect = bisect_right;
export const insort = (items, x, ...args) => {
  items.splice(search(items, x, args, true), 0, x);
};
