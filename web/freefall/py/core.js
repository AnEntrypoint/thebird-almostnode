import { repr, str } from './format.js';
import * as S from './str.js';

export class KW {
  constructor(o) {
    this.o = o;
  }
}
export const kw = (o) => new KW(o);
export const takeKw = (args) => (args.length && args[args.length - 1] instanceof KW ? args.pop().o : null);

function textOf() {
  if (this.__str__) return this.__str__();
  return this.__repr__ ? this.__repr__() : Object.prototype.toString.call(this);
}

const callableInstance = (instance) => {
  let proxy = null;
  proxy = new Proxy(() => {}, {
    apply: (target, self, args) => instance.__call__.apply(proxy, args),
    get: (target, key, receiver) => Reflect.get(instance, key, receiver),
    set: (target, key, value, receiver) => Reflect.set(instance, key, value, receiver),
    has: (target, key) => Reflect.has(instance, key),
    defineProperty: (target, key, descriptor) => Reflect.defineProperty(instance, key, { ...descriptor, configurable: true }),
    deleteProperty: (target, key) => Reflect.deleteProperty(instance, key),
    getPrototypeOf: () => Reflect.getPrototypeOf(instance),
  });
  return proxy;
};

const unboundCache = new WeakMap();
export const unbound = (C, name) => {
  let method;
  for (let at = C.prototype; at && method === undefined; at = Object.getPrototypeOf(at)) method = Object.getOwnPropertyDescriptor(at, name)?.value;
  if (typeof method !== 'function') return method;
  let own = unboundCache.get(C.prototype);
  if (!own) unboundCache.set(C.prototype, (own = new Map()));
  let found = own.get(name);
  if (!found || found.$unbound !== method) {
    found = (self, ...args) => method.apply(self, args);
    found.$unbound = method;
    found.__get__ = (instance) => method.bind(instance);
    Object.defineProperty(found, '__name__', { value: name, configurable: true, writable: true });
    own.set(name, found);
  }
  return found;
};
const unboundStatics = (klass) => {
  for (const name of Object.getOwnPropertyNames(klass.prototype)) {
    if (name in Function.prototype || Object.hasOwn(klass, name) || typeof Object.getOwnPropertyDescriptor(klass.prototype, name).value !== 'function') continue;
    Object.defineProperty(klass, name, {
      configurable: true,
      get() {
        return unbound(this, name);
      },
      set(value) {
        Object.defineProperty(this, name, { value, writable: true, configurable: true, enumerable: true });
      },
    });
  }
  if (!('__new__' in klass.prototype) && !Object.hasOwn(klass, '__new__')) Object.defineProperty(klass, '__new__', { value: (C) => Object.create(C.prototype), writable: true, configurable: true });
};

const delegating = (instance) =>
  new Proxy(instance, {
    get(target, name, receiver) {
      if (typeof name !== 'string' || name.startsWith('__') || name === 'then' || name in target) return Reflect.get(target, name, receiver);
      try {
        return Reflect.apply(target.__getattr__, receiver, [name]);
      } catch (error) {
        if (error instanceof AttributeError) return undefined;
        throw error;
      }
    },
  });

const qualify = (klass) => {
  for (const name of Object.getOwnPropertyNames(klass.prototype)) {
    const method = Object.getOwnPropertyDescriptor(klass.prototype, name).value;
    if (Object.prototype.toString.call(method) !== '[object GeneratorFunction]') continue;
    Object.defineProperties(method.prototype, {
      __name__: { value: name, configurable: true },
      __qualname__: { value: `${klass.name}.${name}`, configurable: true },
    });
  }
};

function resolutionOrder() {
  const out = [];
  for (let at = this.prototype; at && at !== Object.prototype; at = Object.getPrototypeOf(at)) out.push(Object.hasOwn(at, '__class__') ? at.__class__ : at.constructor);
  return tup(...out);
}

const inheritIntrinsics = (klass) => {
  for (const name of ['name', 'length']) {
    for (let at = Object.getPrototypeOf(klass); at && at !== Function.prototype; at = Object.getPrototypeOf(at)) {
      const found = Object.getOwnPropertyDescriptor(at, name);
      if (!found || !(found.writable || found.get)) continue;
      const parent = at;
      Object.defineProperty(klass, name, {
        get: () => parent[name],
        set(value) {
          Object.defineProperty(klass, name, { value, writable: true, configurable: true, enumerable: true });
        },
        configurable: true,
      });
      break;
    }
  }
};

export const cls = (klass) => {
  unboundStatics(klass);
  qualify(klass);
  Object.defineProperty(klass, '__mro__', { get: resolutionOrder, configurable: true });
  const built = (instance) => {
    const made = typeof klass.prototype.__call__ === 'function' ? callableInstance(instance) : instance;
    return typeof klass.prototype.__getattr__ === 'function' ? delegating(made) : made;
  };
  const wrapped = new Proxy(klass, {
    apply: (target, self, args) => built(Reflect.construct(target, args)),
    construct: (target, args, newTarget) => {
      const instance = Reflect.construct(target, args, newTarget);
      return newTarget === wrapped ? built(instance) : instance;
    },
  });
  Object.defineProperty(klass, '__name__', { value: klass.name, configurable: true, writable: true });
  inheritIntrinsics(klass);
  Object.defineProperty(klass.prototype, '__class__', {
    get: () => wrapped,
    set(other) {
      Object.setPrototypeOf(this, other.prototype);
    },
    configurable: true,
  });
  if (klass.prototype.toString === Object.prototype.toString)
    Object.defineProperty(klass.prototype, 'toString', { value: textOf, configurable: true, writable: true });
  return wrapped;
};

class BaseError extends Error {
  constructor(...args) {
    super();
    this.args = tup();
    this.__cause__ = null;
    this.__context__ = null;
    this.__init__(...args);
  }
  __init__(...args) {
    takeKw(args);
    this.args = tup(...args);
  }
  __str__() {
    if (this.args.length === 0) return '';
    if (this.args.length === 1) return str(this.args[0]);
    return repr(this.args);
  }
  __repr__() {
    return `${this.constructor.__name__}(${[...this.args].map((a) => repr(a)).join(', ')})`;
  }
  get message() {
    return this.__str__();
  }
  set message(value) {
    Object.defineProperty(this, 'message', { value, writable: true, configurable: true, enumerable: true });
  }
  toString() {
    return `${this.constructor.__name__}: ${this.__str__()}`;
  }
}
export const BaseException = cls(BaseError);
Object.defineProperty(BaseError, 'name', { value: 'BaseException', configurable: true });
BaseError.__name__ = 'BaseException';
export const Exception = cls(class Exception extends BaseException {});
export const GeneratorExit = cls(class GeneratorExit extends BaseException {});
export const KeyboardInterrupt = cls(class KeyboardInterrupt extends BaseException {});
export const SystemExit = cls(class SystemExit extends BaseException {});
export const CancelledError = cls(class CancelledError extends BaseException {});
export const ArithmeticError = cls(class ArithmeticError extends Exception {});
export const ZeroDivisionError = cls(class ZeroDivisionError extends ArithmeticError {});
export const OverflowError = cls(class OverflowError extends ArithmeticError {});
export const AssertionError = cls(class AssertionError extends Exception {});
export const AttributeError = cls(class AttributeError extends Exception {});
export const EOFError = cls(class EOFError extends Exception {});
export const ImportError = cls(class ImportError extends Exception {});
export const ModuleNotFoundError = cls(class ModuleNotFoundError extends ImportError {});
export const LookupError = cls(class LookupError extends Exception {});
export const IndexError = cls(class IndexError extends LookupError {});
export const KeyError = cls(
  class KeyError extends LookupError {
    __str__() {
      return this.args.length === 1 ? repr(this.args[0]) : super.__str__();
    }
  },
);
export const MemoryError = cls(class MemoryError extends Exception {});
export const NameError = cls(class NameError extends Exception {});
export const OSError = cls(
  class OSError extends Exception {
    __init__(...args) {
      takeKw(args);
      this.args = tup(...args);
      this.errno = args.length > 1 ? args[0] : null;
      this.strerror = args.length > 1 ? args[1] : null;
      this.filename = args.length > 2 ? args[2] : null;
    }
    __str__() {
      if (this.errno === null) return super.__str__();
      return `[Errno ${this.errno}] ${this.strerror}${this.filename === null ? '' : `: ${repr(this.filename)}`}`;
    }
  },
);
export const BlockingIOError = cls(class BlockingIOError extends OSError {});
export const ChildProcessError = cls(class ChildProcessError extends OSError {});
export const ConnectionError = cls(class ConnectionError extends OSError {});
export const BrokenPipeError = cls(class BrokenPipeError extends ConnectionError {});
export const ConnectionAbortedError = cls(class ConnectionAbortedError extends ConnectionError {});
export const ConnectionRefusedError = cls(class ConnectionRefusedError extends ConnectionError {});
export const ConnectionResetError = cls(class ConnectionResetError extends ConnectionError {});
export const FileExistsError = cls(class FileExistsError extends OSError {});
export const FileNotFoundError = cls(class FileNotFoundError extends OSError {});
export const InterruptedError = cls(class InterruptedError extends OSError {});
export const IsADirectoryError = cls(class IsADirectoryError extends OSError {});
export const NotADirectoryError = cls(class NotADirectoryError extends OSError {});
export const PermissionError = cls(class PermissionError extends OSError {});
export const ProcessLookupError = cls(class ProcessLookupError extends OSError {});
export const TimeoutError = cls(class TimeoutError extends OSError {});
export const RuntimeError = cls(class RuntimeError extends Exception {});
export const NotImplementedError = cls(class NotImplementedError extends RuntimeError {});
export const RecursionError = cls(class RecursionError extends RuntimeError {});
export const StopIteration = cls(
  class StopIteration extends Exception {
    get value() {
      return this.args.length ? this.args[0] : null;
    }
  },
);
export const StopAsyncIteration = cls(class StopAsyncIteration extends Exception {});
export const SyntaxError = cls(class SyntaxError extends Exception {});
export const TypeError = cls(class TypeError extends Exception {});
export const ValueError = cls(class ValueError extends Exception {});
export const UnicodeError = cls(class UnicodeError extends ValueError {});
export const UnicodeDecodeError = cls(class UnicodeDecodeError extends UnicodeError {});
export const UnicodeEncodeError = cls(class UnicodeEncodeError extends UnicodeError {});

const converted = new WeakMap();
export const exc = (error) => {
  if (error instanceof BaseException) return error;
  if (error === null || typeof error !== 'object') return new Exception(String(error));
  let out = converted.get(error);
  if (out) return out;
  const message = String(error.message ?? error);
  if (error instanceof globalThis.RangeError) out = /call stack|recursion/i.test(message) ? new RecursionError(message) : new ValueError(message);
  else if (error instanceof globalThis.TypeError) out = /(Cannot read|reading|is not a function|undefined is not|null is not)/.test(message) ? new AttributeError(message) : new TypeError(message);
  else if (error instanceof globalThis.SyntaxError) out = new ValueError(message);
  else out = new Exception(message);
  out.stack = error.stack;
  out.js = error;
  converted.set(error, out);
  return out;
};
export const thrown = (value, cause) => {
  const error = typeof value === 'function' ? new value() : value;
  if (cause !== undefined) error.__cause__ = cause;
  return error;
};

export class Tuple extends Array {
  static get [Symbol.species]() {
    return Array;
  }
}
export function tup(...items) {
  const out = new Tuple();
  for (const item of items) out.push(item);
  return out;
}
export const toTuple = (iterable) => {
  const out = new Tuple();
  if (iterable !== undefined) for (const item of iter(iterable)) out.push(item);
  return out;
};

const identities = new WeakMap();
let nextIdentity = 1;
export const identity = (value) => {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) return hashString(`${typeof value}:${String(value)}`);
  let id = identities.get(value);
  if (id === undefined) identities.set(value, (id = nextIdentity++));
  return id;
};
const hashString = (text) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h | 0;
};

const part = (value) => {
  const k = hkey(value);
  return k !== null && typeof k === 'object' ? `#${identity(k)}` : `${typeof k}:${String(k)}`;
};
export const hkey = (value) => {
  if (value === undefined) return null;
  if (value === null || typeof value !== 'object') return typeof value === 'boolean' ? Number(value) : value;
  if (value instanceof String) return value.valueOf();
  if (value instanceof Tuple) return `\u0000t${value.map(part).join('\u0001')}`;
  if (value instanceof Uint8Array) return `\u0000b${value.join(',')}`;
  if (typeof value.__hashkey__ === 'function') {
    const own = value.__hashkey__();
    return own === value ? value : `\u0000h${part(own)}`;
  }
  return value;
};

export class DictView extends Array {
  static get [Symbol.species]() {
    return Array;
  }
}
const inView = (a, b) => a instanceof DictView || b instanceof DictView;
const asSet = (x) => (x instanceof DictView ? new PySet(x) : x);

export class Dict {
  constructor(entries) {
    this.m = new Map();
    this.k = new Map();
    if (entries) for (const [key, value] of entries) this.set(key, value);
  }
  get size() {
    return this.m.size;
  }
  has(key) {
    return this.m.has(hkey(key));
  }
  get(key, ...rest) {
    const h = hkey(key);
    if (this.m.has(h)) return this.m.get(h);
    const named = takeKw(rest);
    if (rest.length) return rest[0];
    return named && 'default' in named ? named.default : this.missing();
  }
  missing() {
    return null;
  }
  getitem(key) {
    const h = hkey(key);
    if (this.m.has(h)) return this.m.get(h);
    if (this.__missing__) return this.__missing__(key);
    throw new KeyError(key);
  }
  set(key, value) {
    const h = hkey(key);
    if (h !== key && !this.m.has(h)) this.k.set(h, key);
    this.m.set(h, value);
    return this;
  }
  delitem(key) {
    if (!this.delete(key)) throw new KeyError(key);
  }
  delete(key) {
    const h = hkey(key);
    this.k.delete(h);
    return this.m.delete(h);
  }
  keyAt(h) {
    return this.k.has(h) ? this.k.get(h) : h;
  }
  *[Symbol.iterator]() {
    const size = this.m.size;
    for (const h of this.m.keys()) {
      yield this.keyAt(h);
      if (this.m.size !== size) throw new RuntimeError('dictionary changed size during iteration');
    }
  }
  keys() {
    return DictView.from(this.m.keys(), (h) => this.keyAt(h));
  }
  values() {
    return [...this.m.values()];
  }
  items() {
    const out = new DictView();
    for (const [h, value] of this.m) out.push(tup(this.keyAt(h), value));
    return out;
  }
  pop(key, ...rest) {
    const h = hkey(key);
    if (this.m.has(h)) {
      const value = this.m.get(h);
      this.delete(key);
      return value;
    }
    const named = takeKw(rest);
    if (rest.length) return rest[0];
    if (named && 'default' in named) return named.default;
    throw new KeyError(key);
  }
  popitem(...args) {
    const named = takeKw(args);
    const last = args.length ? t(args[0]) : named && 'last' in named ? t(named.last) : true;
    if (!this.m.size) throw new KeyError('popitem(): dictionary is empty');
    const all = [...this.m.keys()];
    const h = last ? all[all.length - 1] : all[0];
    const pair = tup(this.keyAt(h), this.m.get(h));
    this.m.delete(h);
    this.k.delete(h);
    return pair;
  }
  move_to_end(key, ...args) {
    const named = takeKw(args);
    const last = args.length ? t(args[0]) : named && 'last' in named ? t(named.last) : true;
    const h = hkey(key);
    if (!this.m.has(h)) throw new KeyError(key);
    const value = this.m.get(h);
    this.m.delete(h);
    if (last) this.m.set(h, value);
    else this.m = new Map([[h, value], ...this.m]);
  }
  setdefault(key, value = null) {
    const h = hkey(key);
    if (this.m.has(h)) return this.m.get(h);
    this.set(key, value);
    return value;
  }
  update(...args) {
    const named = takeKw(args);
    if (args.length) {
      const other = args[0];
      if (other instanceof Dict) for (const [key, value] of other.items()) this.set(key, value);
      else if (typeof other?.keys === 'function' && typeof other.__getitem__ === 'function') for (const key of iter(other.keys())) this.set(key, other.__getitem__(key));
      else for (const pair of iter(other)) this.set(pair[0], pair[1]);
    }
    if (named) for (const [key, value] of Object.entries(named)) this.set(key, value);
    return null;
  }
  clear() {
    this.m.clear();
    this.k.clear();
  }
  copy() {
    const out = this.empty();
    out.m = new Map(this.m);
    out.k = new Map(this.k);
    return out;
  }
  empty() {
    return new this.constructor();
  }
  __eq__(other) {
    if (!(other instanceof Dict) || other.size !== this.size) return false;
    for (const [h, value] of this.m) if (!other.m.has(h) || !eq(value, other.m.get(h))) return false;
    return true;
  }
}

export class DefaultDict extends Dict {
  constructor(factory = null) {
    super();
    this.default_factory = factory;
  }
  __missing__(key) {
    if (this.default_factory === null) throw new KeyError(key);
    const value = this.default_factory();
    this.set(key, value);
    return value;
  }
  empty() {
    return new DefaultDict(this.default_factory);
  }
}

export class PySet {
  constructor(iterable) {
    this.m = new Map();
    if (iterable !== undefined) for (const item of iter(iterable)) this.put(item);
  }
  put(item) {
    const h = hkey(item);
    if (!this.m.has(h)) this.m.set(h, item);
  }
  get size() {
    return this.m.size;
  }
  has(item) {
    return this.m.has(hkey(item));
  }
  add(item) {
    this.put(item);
  }
  delete(item) {
    return this.m.delete(hkey(item));
  }
  discard(item) {
    this.delete(item);
  }
  remove(item) {
    if (!this.delete(item)) throw new KeyError(item);
  }
  pop() {
    if (!this.m.size) throw new KeyError('pop from an empty set');
    const [h, value] = this.m.entries().next().value;
    this.m.delete(h);
    return value;
  }
  clear() {
    this.m.clear();
  }
  *[Symbol.iterator]() {
    const size = this.m.size;
    for (const value of this.m.values()) {
      yield value;
      if (this.m.size !== size) throw new RuntimeError('Set changed size during iteration');
    }
  }
  make(items) {
    return new this.constructor(items);
  }
  copy() {
    return this.make(this.m.values());
  }
  union(...others) {
    const out = [...this.m.values()];
    for (const other of others) for (const item of iter(other)) out.push(item);
    return this.make(out);
  }
  intersection(...others) {
    const sets = others.map((o) => (o instanceof PySet ? o : new PySet(o)));
    return this.make([...this.m.values()].filter((v) => sets.every((s) => s.has(v))));
  }
  difference(...others) {
    const sets = others.map((o) => (o instanceof PySet ? o : new PySet(o)));
    return this.make([...this.m.values()].filter((v) => !sets.some((s) => s.has(v))));
  }
  symmetric_difference(other) {
    const set = other instanceof PySet ? other : new PySet(other);
    return this.make([...[...this.m.values()].filter((v) => !set.has(v)), ...[...set.m.values()].filter((v) => !this.has(v))]);
  }
  update(...others) {
    for (const other of others) for (const item of iter(other)) this.put(item);
  }
  difference_update(...others) {
    for (const other of others) for (const item of iter(other)) this.delete(item);
  }
  intersection_update(...others) {
    this.m = this.intersection(...others).m;
  }
  issubset(other) {
    const set = other instanceof PySet ? other : new PySet(other);
    return [...this.m.values()].every((v) => set.has(v));
  }
  issuperset(other) {
    for (const item of iter(other)) if (!this.has(item)) return false;
    return true;
  }
  isdisjoint(other) {
    for (const item of iter(other)) if (this.has(item)) return false;
    return true;
  }
  __eq__(other) {
    return other instanceof PySet && other.size === this.size && this.issubset(other);
  }
}

export class FrozenSet extends PySet {
  __hashkey__() {
    return [...this.m.keys()].map((k) => `${typeof k}:${typeof k === 'object' && k !== null ? identity(k) : String(k)}`).sort().join('\u0001');
  }
}

export const t = (x) => {
  if (x === null || x === undefined || x === false || x === 0 || x === '') return false;
  if (x === true) return true;
  if (typeof x !== 'object') return true;
  if (Array.isArray(x) || x instanceof Uint8Array || x instanceof String) return x.length > 0;
  if (x instanceof Dict || x instanceof PySet) return x.size > 0;
  if (typeof x.__bool__ === 'function') return t(x.__bool__());
  if (typeof x.__len__ === 'function') return x.__len__() !== 0;
  return true;
};

const isText = (x) => typeof x === 'string' || x instanceof String;

export const eq = (a, b) => {
  if (a === b) return true;
  if (a === null || a === undefined) return b === null || b === undefined;
  if (b === null || b === undefined) return false;
  if (inView(a, b)) {
    const x = asSet(a);
    const y = asSet(b);
    return x instanceof PySet && y instanceof PySet && x.size === y.size && x.issubset(y);
  }
  if (typeof a !== 'object' && typeof b !== 'object') {
    if (typeof a === 'boolean' && typeof b === 'number') return Number(a) === b;
    if (typeof b === 'boolean' && typeof a === 'number') return Number(b) === a;
    return false;
  }
  if (isText(a) || isText(b)) return isText(a) && isText(b) && a.valueOf() === b.valueOf();
  if (typeof a !== 'object') return typeof b.__eq__ === 'function' ? b.__eq__(a) : false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a instanceof Tuple !== b instanceof Tuple || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && !eq(a[i], b[i])) return false;
    return true;
  }
  if (a instanceof Uint8Array) return b instanceof Uint8Array && a.length === b.length && a.every((v, i) => v === b[i]);
  if (typeof a.__eq__ === 'function') return t(a.__eq__(b));
  return false;
};

export const iter = (x) => {
  if (x === null || x === undefined) throw new TypeError("'NoneType' object is not iterable");
  if (typeof x === 'string') return x;
  if (typeof x[Symbol.iterator] === 'function') return x;
  if (typeof x.__iter__ === 'function') return iter(x.__iter__());
  throw new TypeError(`'${x.constructor?.name ?? typeof x}' object is not iterable`);
};
export const spread = (x) => (Array.isArray(x) ? x : [...iter(x)]);
export const unpack = (value, count) => {
  const items = spread(value);
  if (items.length !== count) throw new ValueError(items.length > count ? `too many values to unpack (expected ${count})` : `not enough values to unpack (expected ${count}, got ${items.length})`);
  return items;
};
export const unpackStar = (value, before, after) => {
  const items = [...iter(value)];
  if (items.length < before + after) throw new ValueError('not enough values to unpack');
  return [...items.slice(0, before), items.slice(before, items.length - after), ...items.slice(items.length - after)];
};

export function* starred(items, before, after) {
  for (const item of items) yield unpackStar(item, before, after);
}

export const len = (x) => {
  if (typeof x === 'string') return S.length(x);
  if (x === null || x === undefined) throw new TypeError("object of type 'NoneType' has no len()");
  if (x instanceof String) return S.length(x.valueOf());
  if (Array.isArray(x) || x instanceof Uint8Array) return x.length;
  if (x instanceof Dict || x instanceof PySet) return x.size;
  if (typeof x.__len__ === 'function') return x.__len__();
  if (x instanceof Map || x instanceof Set) return x.size;
  throw new TypeError(`object of type '${x.constructor?.name}' has no len()`);
};

export const has = (container, item) => {
  if (typeof container === 'string') {
    if (!isText(item)) throw new TypeError("'in <string>' requires string as left operand");
    return container.includes(item.valueOf());
  }
  if (container === null || container === undefined) throw new TypeError("argument of type 'NoneType' is not iterable");
  if (container instanceof Dict || container instanceof PySet) return container.has(item);
  if (Array.isArray(container)) return container.some((v) => v === item || eq(v, item));
  if (container instanceof String) return container.valueOf().includes(item);
  if (container instanceof Uint8Array) {
    if (typeof item === 'number') return container.includes(item);
    return S.findBytes(container, item, 0) >= 0;
  }
  if (typeof container.__contains__ === 'function') return t(container.__contains__(item));
  for (const v of iter(container)) if (eq(v, item)) return true;
  return false;
};

const index = (i, length, what) => {
  const at = i < 0 ? i + length : typeof i === 'boolean' ? Number(i) : i;
  if (!(at >= 0 && at < length)) throw new IndexError(`${what} index out of range`);
  return at;
};
export const getitem = (x, key) => {
  if (Array.isArray(x)) return typeof key === 'object' && key instanceof Slice ? slice(x, key.start, key.stop, key.step) : x[index(key, x.length, x instanceof Tuple ? 'tuple' : 'list')];
  if (x instanceof Dict) return x.getitem(key);
  if (typeof x === 'string') return S.charAt(x, key);
  if (x === null || x === undefined) throw new TypeError("'NoneType' object is not subscriptable");
  if (x instanceof String) return S.charAt(x.valueOf(), key);
  if (x instanceof Uint8Array) return x[index(key, x.length, 'byte')];
  if (typeof x.__getitem__ === 'function') return x.__getitem__(key);
  if (typeof x.getitem === 'function') return x.getitem(key);
  throw new TypeError(`'${x.constructor?.name}' object is not subscriptable`);
};
export const setitem = (x, key, value) => {
  if (x instanceof Dict) x.set(key, value);
  else if (Array.isArray(x)) x[index(key, x.length, 'list assignment')] = value;
  else if (x instanceof Uint8Array) x[index(key, x.length, 'bytearray')] = value;
  else if (typeof x?.__setitem__ === 'function') x.__setitem__(key, value);
  else throw new TypeError('object does not support item assignment');
  return value;
};
export const delitem = (x, key) => {
  if (x instanceof Dict) x.delitem(key);
  else if (Array.isArray(x)) x.splice(index(key, x.length, 'list assignment'), 1);
  else if (typeof x?.__delitem__ === 'function') x.__delitem__(key);
  else throw new TypeError('object does not support item deletion');
};

export class Slice {
  constructor(start = null, stop = null, step = null) {
    this.start = start;
    this.stop = stop;
    this.step = step;
  }
}
export const bounds = (length, start, stop, step) => {
  const s = step ?? 1;
  if (s === 0) throw new ValueError('slice step cannot be zero');
  const clamp = (v, low, high) => {
    let at = v < 0 ? v + length : v;
    if (at < low) at = low;
    if (at > high) at = high;
    return at;
  };
  const low = s > 0 ? 0 : -1;
  const high = s > 0 ? length : length - 1;
  const from = start === null || start === undefined ? (s > 0 ? 0 : length - 1) : clamp(start, low, high);
  const to = stop === null || stop === undefined ? (s > 0 ? length : -1) : clamp(stop, low, high);
  return [from, to, s];
};
const picked = (items, from, to, step) => {
  const out = [];
  if (step > 0) for (let i = from; i < to; i += step) out.push(items[i]);
  else for (let i = from; i > to; i += step) out.push(items[i]);
  return out;
};
export const slice = (x, start = null, stop = null, step = null) => {
  if (typeof x === 'string') return S.slice(x, start, stop, step);
  if (x instanceof String) return S.slice(x.valueOf(), start, stop, step);
  if (Array.isArray(x)) {
    const [from, to, s] = bounds(x.length, start, stop, step);
    const out = s === 1 ? Array.prototype.slice.call(x, from, Math.max(from, to)) : picked(x, from, to, s);
    if (x instanceof Tuple) return toTuple(out);
    return x.typecode === undefined ? out : x.constructor.from(out);
  }
  if (x instanceof Uint8Array) {
    const [from, to, s] = bounds(x.length, start, stop, step);
    return s === 1 ? x.slice(from, Math.max(from, to)) : Uint8Array.from(picked(x, from, to, s));
  }
  if (x === null || x === undefined) throw new TypeError("'NoneType' object is not subscriptable");
  return x.__getitem__(new Slice(start, stop, step));
};
const BYTEARRAY_MAX = 64 * 1024 * 1024;
export class ByteArray extends Uint8Array {
  static get [Symbol.species]() {
    return Uint8Array;
  }
  __splice__(from, removed, inserted) {
    const tail = this.slice(from + removed);
    const next = from + inserted.length + tail.length;
    if (next > this.buffer.maxByteLength) throw new MemoryError();
    this.buffer.resize(next);
    this.set(inserted, from);
    this.set(tail, from + inserted.length);
  }
  append(value) {
    this.__splice__(this.length, 0, [value]);
  }
  extend(values) {
    this.__splice__(this.length, 0, values instanceof Uint8Array ? values : Uint8Array.from(iter(values)));
  }
  clear() {
    this.buffer.resize(0);
  }
}
export const bytearrayOf = (source) => {
  const out = new ByteArray(new ArrayBuffer(source.length, { maxByteLength: Math.max(source.length, BYTEARRAY_MAX) }));
  out.set(source);
  return out;
};
const stepped = (length, start, stop, step) => {
  const [from, to, s] = bounds(length, start, stop, step);
  const at = [];
  if (s > 0) for (let i = from; i < to; i += s) at.push(i);
  else for (let i = from; i > to; i += s) at.push(i);
  return at;
};
export const setSlice = (x, start, stop, value, step = null) => {
  const items = [...iter(value)];
  if (step !== null && step !== 1) {
    const at = stepped(x.length, start, stop, step);
    if (items.length !== at.length) throw new ValueError(`attempt to assign sequence of size ${items.length} to extended slice of size ${at.length}`);
    at.forEach((index, n) => {
      x[index] = items[n];
    });
    return;
  }
  const [from, to] = bounds(x.length, start, stop, 1);
  if (x instanceof ByteArray) x.__splice__(from, Math.max(0, to - from), Uint8Array.from(items));
  else x.splice(from, Math.max(0, to - from), ...items);
};
export const delSlice = (x, start, stop, step = null) => {
  if (step !== null && step !== 1) {
    for (const index of stepped(x.length, start, stop, step).sort((a, b) => b - a)) {
      if (x instanceof ByteArray) x.__splice__(index, 1, []);
      else x.splice(index, 1);
    }
    return;
  }
  const [from, to] = bounds(x.length, start, stop, 1);
  if (x instanceof ByteArray) x.__splice__(from, Math.max(0, to - from), []);
  else x.splice(from, Math.max(0, to - from));
};

const special = (a, b, name, reflected, symbol) => {
  if (a !== null && a !== undefined && typeof a[name] === 'function') return a[name](b);
  if (b !== null && b !== undefined && reflected && typeof b[reflected] === 'function') return b[reflected](a);
  throw new TypeError(`unsupported operand type(s) for ${symbol}: '${typeName(a)}' and '${typeName(b)}'`);
};
const typeName = (x) => (x === null || x === undefined ? 'NoneType' : typeof x === 'string' ? 'str' : typeof x === 'number' ? (Number.isInteger(x) ? 'int' : 'float') : typeof x === 'boolean' ? 'bool' : (x.constructor?.name ?? typeof x));
export { typeName };
const numeric = (x) => typeof x === 'number' || typeof x === 'boolean';

export const add = (a, b) => {
  if (typeof a === 'number' && typeof b === 'number') return a + b;
  if (typeof a === 'string' && typeof b === 'string') return a + b;
  if (isText(a) && isText(b)) return a.valueOf() + b.valueOf();
  if (Array.isArray(a) && Array.isArray(b) && a instanceof Tuple === b instanceof Tuple) {
    const out = a instanceof Tuple ? new Tuple() : a.typecode === undefined ? [] : new a.constructor();
    for (const v of a) out.push(v);
    for (const v of b) out.push(v);
    return out;
  }
  if (a instanceof Uint8Array && b instanceof Uint8Array) {
    const out = new Uint8Array(a.length + b.length);
    out.set(a);
    out.set(b, a.length);
    return out;
  }
  if (numeric(a) && numeric(b)) return Number(a) + Number(b);
  return special(a, b, '__add__', '__radd__', '+');
};
export const iadd = (a, b) => {
  if (a instanceof ByteArray) {
    a.extend(b);
    return a;
  }
  if (Array.isArray(a) && !(a instanceof Tuple)) {
    for (const v of iter(b)) a.push(v);
    return a;
  }
  return add(a, b);
};
export const sub = (a, b) => {
  if (numeric(a) && numeric(b)) return a - b;
  if (inView(a, b)) return new PySet(a).difference(b);
  if (a instanceof PySet && b instanceof PySet) return a.difference(b);
  return special(a, b, '__sub__', '__rsub__', '-');
};
export const isub = (a, b) => {
  if (a instanceof PySet && !(a instanceof FrozenSet)) {
    a.difference_update(b);
    return a;
  }
  return sub(a, b);
};
const repeated = (seq, n) => {
  if (typeof seq === 'string') return seq.repeat(Math.max(0, n));
  const out = seq instanceof Tuple ? new Tuple() : seq.typecode === undefined ? [] : new seq.constructor();
  for (let i = 0; i < n; i++) for (const v of seq) out.push(v);
  return out;
};
export const mul = (a, b) => {
  if (numeric(a) && numeric(b)) return a * b;
  if ((typeof a === 'string' || Array.isArray(a)) && numeric(b)) return repeated(a, b);
  if ((typeof b === 'string' || Array.isArray(b)) && numeric(a)) return repeated(b, a);
  if (a instanceof Uint8Array && numeric(b)) {
    const out = new Uint8Array(a.length * Math.max(0, b));
    for (let i = 0; i < b; i++) out.set(a, i * a.length);
    return out;
  }
  return special(a, b, '__mul__', '__rmul__', '*');
};
export const truediv = (a, b) => {
  if (numeric(a) && numeric(b)) {
    if (Number(b) === 0) throw new ZeroDivisionError('division by zero');
    return a / b;
  }
  return special(a, b, '__truediv__', '__rtruediv__', '/');
};
export const floordiv = (a, b) => {
  if (numeric(a) && numeric(b)) {
    if (Number(b) === 0) throw new ZeroDivisionError('integer division or modulo by zero');
    return Math.floor(a / b);
  }
  return special(a, b, '__floordiv__', '__rfloordiv__', '//');
};
export const mod = (a, b, percent) => {
  if (typeof a === 'string') return percent(a, b);
  if (numeric(a) && numeric(b)) {
    if (Number(b) === 0) throw new ZeroDivisionError('integer division or modulo by zero');
    const r = a % b;
    return r !== 0 && r < 0 !== b < 0 ? r + Number(b) : r;
  }
  return special(a, b, '__mod__', '__rmod__', '%');
};
const isType = (x) => x === null || typeof x === 'function' || (x instanceof Tuple && x.every(isType));
const isUnionSide = (x) => typeof x === 'function' || (x instanceof Tuple && x.length > 0 && x.every(isType));
export const or_ = (a, b) => {
  if ((isUnionSide(a) && isType(b)) || (isUnionSide(b) && isType(a))) return tup(a, b);
  if (typeof a === 'boolean' && typeof b === 'boolean') return a || b;
  if (numeric(a) && numeric(b)) return Number(BigInt(a) | BigInt(b));
  if (a instanceof PySet && b instanceof PySet) return a.union(b);
  if (inView(a, b)) return new PySet(a).union(b);
  if (a instanceof Dict && b instanceof Dict) {
    const out = a.copy();
    out.update(b);
    return out;
  }
  return special(a, b, '__or__', '__ror__', '|');
};
export const ior = (a, b) => {
  if ((a instanceof PySet && !(a instanceof FrozenSet)) || a instanceof Dict) {
    a.update(b);
    return a;
  }
  return or_(a, b);
};
export const and_ = (a, b) => {
  if (typeof a === 'boolean' && typeof b === 'boolean') return a && b;
  if (numeric(a) && numeric(b)) return Number(BigInt(a) & BigInt(b));
  if (inView(a, b)) return new PySet(a).intersection(b);
  if (a instanceof PySet && b instanceof PySet) return a.intersection(b);
  return special(a, b, '__and__', '__rand__', '&');
};
export const xor = (a, b) => {
  if (typeof a === 'boolean' && typeof b === 'boolean') return a !== b;
  if (numeric(a) && numeric(b)) return Number(BigInt(a) ^ BigInt(b));
  if (inView(a, b)) return new PySet(a).symmetric_difference(b);
  if (a instanceof PySet && b instanceof PySet) return a.symmetric_difference(b);
  return special(a, b, '__xor__', '__rxor__', '^');
};
export const lshift = (a, b) => Number(BigInt(a) << BigInt(b));
export const rshift = (a, b) => Number(BigInt(a) >> BigInt(b));
export const neg = (a) => (numeric(a) ? -a : a.__neg__());
export const invert = (a) => (numeric(a) ? -Number(a) - 1 : a.__invert__());

export const compare = (a, b) => {
  if (typeof a === 'number' && typeof b === 'number') return a < b ? -1 : a > b ? 1 : 0;
  if (typeof a === 'string' && typeof b === 'string') return a === b ? 0 : S.compareText(a, b);
  if (a instanceof Uint8Array && b instanceof Uint8Array) {
    const n = Math.min(a.length, b.length);
    for (let i = 0; i < n; i++) if (a[i] !== b[i]) return Math.sign(a[i] - b[i]);
    return Math.sign(a.length - b.length);
  }
  if (Array.isArray(a) && Array.isArray(b) && a instanceof Tuple === b instanceof Tuple) {
    const n = Math.min(a.length, b.length);
    for (let i = 0; i < n; i++) if (!eq(a[i], b[i])) return compare(a[i], b[i]);
    return a.length - b.length;
  }
  if (numeric(a) && numeric(b)) return Math.sign(a - b);
  if (isText(a) && isText(b)) return S.compareText(a.valueOf(), b.valueOf());
  if (a !== null && typeof a?.__lt__ === 'function') return t(a.__lt__(b)) ? -1 : eq(a, b) ? 0 : 1;
  throw new TypeError(`'<' not supported between instances of '${typeName(a)}' and '${typeName(b)}'`);
};
const ordering = (test, sets) => (a, b) => {
  if (a instanceof PySet || inView(a, b)) return sets(asSet(a), asSet(b));
  if (Number.isNaN(a) || Number.isNaN(b)) return false;
  return test(compare(a, b));
};
export const lt = ordering((c) => c < 0, (a, b) => a.size < b.size && a.issubset(b));
export const gt = ordering((c) => c > 0, (a, b) => a.size > b.size && a.issuperset(b));
export const le = ordering((c) => c <= 0, (a, b) => a.issubset(b));
export const ge = ordering((c) => c >= 0, (a, b) => a.issuperset(b));
