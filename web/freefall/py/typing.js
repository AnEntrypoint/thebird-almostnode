import { Dict, PySet, Tuple, cls } from './core.js';

const check = (test) => {
  class Marker {}
  Object.defineProperty(Marker, Symbol.hasInstance, { value: test });
  return Marker;
};
export const Any = check(() => true);
export const Mapping = check((x) => x instanceof Dict);
export const MutableMapping = Mapping;
export const Sequence = check((x) => Array.isArray(x) || typeof x === 'string' || x instanceof String || x instanceof Uint8Array);
export const Iterable = check((x) => x !== null && x !== undefined && (typeof x === 'string' || typeof x[Symbol.iterator] === 'function'));
export const Set = check((x) => x instanceof PySet);
export const Callable = check((x) => typeof x === 'function');
export const Awaitable = check((x) => x !== null && typeof x === 'object' && (typeof x.throw === 'function' || typeof x.__await__ === 'function' || typeof x.add_done_callback === 'function'));
export const Tuple_ = check((x) => x instanceof Tuple);
export const Union = (...types) => types;
export const Optional = (type) => type;
export const Protocol = cls(class Protocol {});
export const runtime_checkable = (x) => x;
export const TYPE_CHECKING = false;
export const cast = (type, value) => value;
export const Literal = undefined;
