import { Dict, OSError, tup } from './core.js';

export const getsource = () => {
  throw new OSError('inspect.getsource is not available on this platform');
};
export const isclass = (x) => typeof x === 'function' && Boolean(x.prototype) && Object.getOwnPropertyNames(x.prototype).length > 0 && (x.prototype.__class__ !== undefined || /^class\b/.test(Function.prototype.toString.call(x)));
export const getmembers = (object, predicate = null) =>
  Object.keys(object)
    .sort()
    .map((name) => tup(name, object[name]))
    .filter(([, value]) => !predicate || predicate(value));
export const signature = (target) => ({ parameters: new Dict((target.__params__ ?? []).map((name) => [name, { name }])) });
export const isawaitable = (x) => x !== null && typeof x === 'object' && (typeof x.throw === 'function' || typeof x[Symbol.iterator] === 'function' && typeof x.done === 'function');
