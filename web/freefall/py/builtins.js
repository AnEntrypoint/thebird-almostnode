import * as $aio from './asyncio.js';
import * as sys from './sys.js';
import { ByteArray, bytearrayOf, AssertionError, AttributeError, BaseException, CancelledError, Dict, FrozenSet, KW, KeyError, PySet, StopIteration, TypeError, Tuple, ValueError, ZeroDivisionError, IndexError, StopAsyncIteration, OSError, OverflowError, NotImplementedError, bounds, cls, compare, eq, getitem, setitem, has, identity, iter, t, takeKw, toTuple, tup, typeName, len as lengthOf, unbound, ModuleNotFoundError } from './core.js';
import { repr as reprOf, str as strOf, fmt } from './format.js';
import * as S from './str.js';
import * as dispatched from './methods.js';
import { intFromBytes } from './ints.js';
import { module, registered } from './registry.js';
import { openFile } from './os.js';
import { array as arrayOf } from './array.js';

export { module };
export { len } from './core.js';
export const moduleSpec = (name) => (name ? { name, origin: name } : null);
export const Ellipsis = Symbol.for('python.Ellipsis');
export const NotImplemented = Symbol.for('python.NotImplemented');
export const in_ = (item, container) => has(container, item);
export const call = (f, ...args) => f(...args);

const CHECK = Symbol('isinstance');
const type_ = (name, fn, check) => {
  Object.defineProperty(fn, '__name__', { value: name });
  fn[CHECK] = check;
  return fn;
};

export class PyObject {
  constructor(...args) {
    this.__init__(...args);
  }
  __init__() {}
  toString() {
    return reprOf(this);
  }
}
Object.defineProperty(PyObject, '__name__', { value: 'object', configurable: true, writable: true });

export class ListSubclass extends Array {
  static get [Symbol.species]() {
    return Array;
  }
  constructor(...args) {
    super();
    this.__init__(...args);
  }
  __init__(source) {
    if (source !== undefined) for (const item of iter(source)) this.push(item);
  }
  toString() {
    return reprOf(this);
  }
}
Object.defineProperty(ListSubclass, '__name__', { value: 'list', configurable: true, writable: true });

export class StrSubclass extends String {
  constructor(...args) {
    const made = new.target.prototype.__new__ ? null : args[0];
    super(made ?? '');
    if (new.target.prototype.__new__) return new.target.prototype.__new__.call(this, new.target, ...args);
  }
  __new__(klass, value = '') {
    const out = Object.create(klass.prototype);
    return Object.assign(Reflect.construct(String, [strOf(value)], klass), out);
  }
  __eq__(other) {
    return (typeof other === 'string' || other instanceof String) && this.valueOf() === other.valueOf();
  }
  __hashkey__() {
    return this.valueOf();
  }
  __str__() {
    return this.valueOf();
  }
}

const intText = (text, base) => {
  let s = S.strip(String(text));
  let sign = 1;
  if (s[0] === '+' || s[0] === '-') {
    if (s[0] === '-') sign = -1;
    s = s.slice(1);
  }
  const prefix = { 16: /^0x_?/i, 8: /^0o_?/i, 2: /^0b_?/i }[base];
  if (prefix) s = s.replace(prefix, '');
  if (base === 0) {
    const found = /^0([xob])_?/i.exec(s);
    base = found ? { x: 16, o: 8, b: 2 }[found[1].toLowerCase()] : 10;
    if (found) s = s.slice(found[0].length);
  }
  const digits = '0123456789abcdefghijklmnopqrstuvwxyz'.slice(0, base);
  if (base === 10) s = s.replace(/\p{Nd}/gu, (d) => S.digitValue(d));
  if (!new RegExp(`^[${digits}](?:_?[${digits}])*$`, 'i').test(s)) return null;
  return sign * parseInt(s.replaceAll('_', ''), base);
};
export const int = type_(
  'int',
  (...args) => {
    const named = takeKw(args);
    const base = args.length > 1 ? args[1] : (named?.base ?? null);
    const x = args.length ? args[0] : 0;
    if (typeof x === 'number') {
      if (Number.isNaN(x)) throw new ValueError('cannot convert float NaN to integer');
      if (!Number.isFinite(x)) throw new OverflowError('cannot convert float infinity to integer');
      return Math.trunc(x);
    }
    if (typeof x === 'boolean') return Number(x);
    if (typeof x === 'string' || x instanceof String || x instanceof Uint8Array) {
      const value = intText(x instanceof Uint8Array ? new TextDecoder().decode(x) : x, base ?? 10);
      if (value === null) throw new ValueError(`invalid literal for int() with base ${base ?? 10}: ${reprOf(x)}`);
      return value;
    }
    if (x?.__int__) return x.__int__();
    throw new TypeError(`int() argument must be a string or a number, not '${typeName(x)}'`);
  },
  (x) => Number.isInteger(x) || typeof x === 'boolean',
);
int.from_bytes = intFromBytes;
export const close = (x) => (Object.prototype.toString.call(x) === '[object Generator]' ? void x.return() : x.close());
export const installed = (name) => {
  if (!registered(name)) throw new ModuleNotFoundError(`No module named '${name}'`);
  return module(name);
};
export class DeclaredFloat extends Number {}
export const declared = (value, owner, name) => (Number.isInteger(value) && owner?.__floats__?.includes(name) ? new DeclaredFloat(value) : value);
export const float = type_(
  'float',
  (x = 0) => {
    if (typeof x === 'number') return x;
    if (typeof x === 'boolean') return Number(x);
    if (typeof x === 'string' || x instanceof String) {
      let s = S.strip(String(x)).replace(/\p{Nd}/gu, (d) => S.digitValue(d)).toLowerCase();
      if (/^[+-]?(inf|infinity)$/.test(s)) return s[0] === '-' ? -Infinity : Infinity;
      if (/^[+-]?nan$/.test(s)) return NaN;
      if (/^[+-]?(\d(_?\d)*(\.(\d(_?\d)*)?)?|\.\d(_?\d)*)(e[+-]?\d(_?\d)*)?$/.test(s)) return Number(s.replaceAll('_', ''));
      throw new ValueError(`could not convert string to float: ${reprOf(x)}`);
    }
    if (x?.__float__) return x.__float__();
    throw new TypeError(`float() argument must be a string or a number, not '${typeName(x)}'`);
  },
  (x) => typeof x === 'number' || x instanceof DeclaredFloat,
);
export const bool = type_('bool', (x = false) => t(x), (x) => typeof x === 'boolean');
export const str = type_(
  'str',
  (...args) => {
    const named = takeKw(args);
    if (!args.length) return named?.object === undefined ? '' : strOf(named.object);
    if (args.length > 1 || named?.encoding) return S.decode(args[0], args[1] ?? named.encoding, args[2] ?? named?.errors);
    return strOf(args[0]);
  },
  (x) => typeof x === 'string' || x instanceof String,
);
for (const name of ['split', 'strip', 'lower', 'upper', 'casefold', 'isdigit', 'isalpha', 'isalnum', 'isspace', 'isprintable', 'isupper', 'islower', 'join', 'maketrans', 'translate', 'replace', 'startswith', 'endswith', 'rstrip', 'lstrip', 'title', 'isdecimal', 'isascii', 'count', 'find', 'format']) str[name] = (...args) => S[name](...args);

export const list = type_('list', (x) => (x === undefined ? [] : [...iter(x)]), (x) => Array.isArray(x) && !(x instanceof Tuple));
export const tuple = type_('tuple', (x) => toTuple(x), (x) => x instanceof Tuple);
export const dict = type_(
  'dict',
  (...args) => {
    const named = takeKw(args);
    const out = new Dict();
    if (args.length) out.update(args[0]);
    if (named) for (const [key, value] of Object.entries(named)) out.set(key, value);
    return out;
  },
  (x) => x instanceof Dict,
);
dict.fromkeys = (keys, value = null) => {
  const out = new Dict();
  for (const key of iter(keys)) out.set(key, value);
  return out;
};
export const setOf_ = type_('set', (x) => new PySet(x), (x) => x instanceof PySet && !(x instanceof FrozenSet));
export const frozenset = type_('frozenset', (x) => (x instanceof FrozenSet ? x : new FrozenSet(x)), (x) => x instanceof FrozenSet);
export const setOf = (...items) => new PySet(items);
export const dictOf = (...pairs) => {
  const out = new Dict();
  for (const [key, value] of pairs) out.set(key, value);
  return out;
};
export const pairs = (mapping) => {
  if (mapping instanceof Dict) return mapping.items();
  return [...iter(mapping.keys())].map((key) => [key, getitem(mapping, key)]);
};
export const obj = (mapping) => Object.fromEntries(pairs(mapping));
export const bytes = type_(
  'bytes',
  (x, encoding) => {
    if (x === undefined) return new Uint8Array(0);
    if (typeof x === 'number') return new Uint8Array(x);
    if (typeof x === 'string') return S.encode(x, encoding);
    if (x instanceof Uint8Array) return new Uint8Array(x);
    return Uint8Array.from(iter(x));
  },
  (x) => x instanceof Uint8Array,
);
export const bytearray = type_('bytearray', (x, encoding) => bytearrayOf(bytes(x, encoding)), (x) => x instanceof ByteArray);
export const bytesLit = (latin1) => Uint8Array.from(latin1, (c) => c.charCodeAt(0));
class MemoryView extends Uint8Array {
  static get [Symbol.species]() {
    return Uint8Array;
  }
  cast(format) {
    const out = arrayOf(format);
    if (this.length % out.itemsize) throw new TypeError('memoryview: length is not a multiple of itemsize');
    out.frombytes(this);
    return out;
  }
  tobytes() {
    return Uint8Array.prototype.slice.call(this);
  }
}

const viewOf = (x) => {
  if (!(x instanceof Uint8Array)) throw new TypeError(`memoryview: a bytes-like object is required, not '${typeName(x)}'`);
  return new MemoryView(x.buffer, x.byteOffset, x.byteLength);
};
export const memoryview = type_('memoryview', viewOf, (x) => x instanceof Uint8Array);
export const object = type_('object', (...args) => new PyObject(...args), () => true);
object.__new__ = (C) => Object.create(C.prototype);
object.__setattr__ = (o, name, value) => void Object.defineProperty(o, name, { value, writable: true, configurable: true, enumerable: true });

const NoneType = type_('NoneType', () => null, (x) => x === null || x === undefined);
const makeType = (name, bases, attributes) => {
  const Base = bases.length ? bases[0] : PyObject;
  const made = cls({ [name]: class extends Base {} }[name]);
  for (const [key, value] of attributes.items()) {
    if (typeof value === 'function' && !value.prototype?.__class__) Object.defineProperty(made.prototype, key, { value(...args) { return value(this, ...args); }, writable: true, configurable: true });
    else classattr(made, key, value);
  }
  return made;
};
export const type = type_(
  'type',
  (x, bases, attributes) => {
    if (bases !== undefined) return makeType(x, bases, attributes);
    if (x === null || x === undefined) return NoneType;
    if (typeof x === 'string') return str;
    if (typeof x === 'boolean') return bool;
    if (typeof x === 'number') return Number.isInteger(x) ? int : float;
    if (x instanceof Tuple) return tuple;
    if (Array.isArray(x)) return list;
    if (x instanceof Dict && x.constructor === Dict) return dict;
    if (x instanceof FrozenSet) return frozenset;
    if (x instanceof PySet) return setOf_;
    if (x instanceof Uint8Array) return bytes;
    return x.__class__ ?? x.constructor;
  },
  (x) => typeof x === 'function',
);

export const isinstance = (x, kind) => {
  if (kind instanceof Tuple || Array.isArray(kind)) return kind.some((k) => isinstance(x, k));
  if (kind === null) return x === null || x === undefined;
  if (Object.hasOwn(kind, CHECK)) return kind[CHECK](x);
  if (Object.hasOwn(kind, '__runtime_protocol__')) return x !== null && x !== undefined && (x instanceof kind || kind.__protocol__.every((member) => member in Object(x)));
  return x instanceof kind;
};
export const issubclass = (a, kind) => {
  if (kind instanceof Tuple) return kind.some((k) => issubclass(a, k));
  return a === kind || a.prototype instanceof kind;
};

const bound = new WeakMap();
const DUNDERS = { __getitem__: (o) => (key) => getitem(o, key), __contains__: (o) => (item) => has(o, item), __len__: (o) => () => lengthOf(o), __eq__: (o) => (other) => eq(o, other), __setitem__: (o) => (key, value) => void setitem(o, key, value) };
export const attr = (o, name) => {
  if (o === null || o === undefined) throw new AttributeError(`'NoneType' object has no attribute '${name}'`);
  if (Object.hasOwn(DUNDERS, name) && o[name] === undefined) return DUNDERS[name](o);
  if (typeof o === 'string') {
    if (!S[name]) throw new AttributeError(`'str' object has no attribute '${name}'`);
    return S[name].bind(null, o);
  }
  const value = o[name];
  if ((Array.isArray(o) || o instanceof Uint8Array) && dispatched.DISPATCHED.includes(name) && (value === undefined || value === Array.prototype[name] || value === Uint8Array.prototype[name])) return (...args) => dispatched[name](o, ...args);
  if (value === undefined && typeof o === 'function' && o.prototype?.__class__) return unbound(o, name);
  if (typeof value !== 'function' || value.prototype?.__class__ || Object.hasOwn(o, name)) {
    if (value === undefined && typeof o.__getattr__ === 'function') return o.__getattr__(name);
    return value;
  }
  let own = bound.get(o);
  if (!own) bound.set(o, (own = new Map()));
  let found = own.get(name);
  if (!found || found.of !== value) {
    found = value.bind(o);
    found.of = value;
    own.set(name, found);
  }
  return found;
};
export const getattr = (o, name, ...fallback) => {
  if (o !== null && o !== undefined) {
    if (typeof o === 'string') {
      if (S[name]) return attr(o, name);
    } else {
      const value = o[name];
      if (value !== undefined) return typeof value === 'function' ? attr(o, name) : value;
      if (typeof o.__getattr__ === 'function') {
        try {
          return o.__getattr__(name);
        } catch (error) {
          if (!(error instanceof AttributeError)) throw error;
        }
      }
    }
  }
  if (fallback.length) return fallback[0];
  throw new AttributeError(`'${typeName(o)}' object has no attribute '${name}'`);
};
export const hasattr = (o, name) => {
  if (o === null || o === undefined) return false;
  if (typeof o === 'string') return Boolean(S[name]);
  return o[name] !== undefined;
};
export const setattr = (o, name, value) => {
  if (o?.[Symbol.toStringTag] === 'Module') (o.$patch ?? o.$set)(name, value);
  else o[name] = value;
};
export const delattr = (o, name) => {
  delete o[name];
};
export const callable = (x) => typeof x === 'function' || typeof x?.__call__ === 'function';
export const vars = (o) => new Dict(Object.entries(o));

export const bindKw = (args, names) => {
  const list = Array.from(args);
  const named = list.pop().o;
  const out = names.map((_, i) => (i < list.length ? list[i] : undefined));
  for (const [key, value] of Object.entries(named)) {
    const i = names.indexOf(key);
    if (i < 0) throw new TypeError(`unexpected keyword argument '${key}'`);
    if (i < list.length) throw new TypeError(`multiple values for argument '${key}'`);
    out[i] = value;
  }
  return out;
};
export const params = (args, positional, vararg, kwonly, kwarg) => {
  const list = [...args];
  const named = takeKw(list) ?? {};
  const rest = { ...named };
  const out = positional.map((name, i) => {
    if (i < list.length) return list[i];
    const value = rest[name];
    delete rest[name];
    return value;
  });
  if (vararg) out.push(toTuple(list.slice(positional.length)));
  else if (list.length > positional.length) throw new TypeError(`takes ${positional.length} positional arguments but ${list.length} were given`);
  for (const name of kwonly) {
    out.push(rest[name]);
    delete rest[name];
  }
  if (kwarg) out.push(new Dict(Object.entries(rest)));
  else if (Object.keys(rest).length) throw new TypeError(`unexpected keyword argument '${Object.keys(rest)[0]}'`);
  return out;
};

class Attrs {
  get __mapping__() {
    return true;
  }
  constructor(owner) {
    this.owner = owner;
  }
  get(name, fallback = null) {
    return Object.hasOwn(this.owner, name) ? this.owner[name] : fallback;
  }
  update(source) {
    for (const [name, value] of source instanceof Dict ? source.items() : source) this.owner[name] = value;
  }
  setdefault(name, fallback = null) {
    if (!Object.hasOwn(this.owner, name)) this.owner[name] = fallback;
    return this.owner[name];
  }
  items() {
    return Object.keys(this.owner).map((name) => tup(name, this.owner[name]));
  }
  __getitem__(name) {
    if (!Object.hasOwn(this.owner, name)) throw new KeyError(name);
    return this.owner[name];
  }
  __setitem__(name, value) {
    this.owner[name] = value;
  }
  __contains__(name) {
    return Object.hasOwn(this.owner, name);
  }
}
export const attrs = (owner) => new Attrs(owner);

export const classattr = (C, name, value) => {
  Object.defineProperty(C, name, { value, writable: true, configurable: true, enumerable: true });
  Object.defineProperty(C.prototype, name, {
    get() {
      const found = this.__class__[name];
      return typeof found === 'function' && found.$unbound ? found.$unbound.bind(this) : found;
    },
    set(other) {
      Object.defineProperty(this, name, { value: other, writable: true, configurable: true, enumerable: true });
    },
    configurable: true,
    enumerable: false,
  });
};
export const staticmethod = (C, name) => {
  Object.defineProperty(C.prototype, name, { value: (...args) => C[name](...args), writable: true, configurable: true });
};
export const classmethod = (C, name) => {
  const own = Object.getOwnPropertyDescriptor(C, name);
  const body = own && 'value' in own ? own.value : C.prototype[name];
  Object.defineProperty(C, name, { value: body, writable: true, configurable: true });
  Object.defineProperty(C.prototype, name, {
    value(...args) {
      return body.apply(this.__class__, args);
    },
    writable: true,
    configurable: true,
  });
};
export const decorate = (C, name, decorator) => {
  const inner = C.prototype[name];
  Object.defineProperty(C.prototype, name, {
    value(...args) {
      return decorator(inner.bind(this))(...args);
    },
    writable: true,
    configurable: true,
  });
};

export const dataclass = (C, spec, options = {}) => {
  const proto = C.prototype;
  const fields = [...(proto.__fields__ ?? [])];
  for (const [name, value, factory, flags] of spec) {
    const entry = { name, value, factory: factory ?? null, required: value === undefined && !factory, compare: flags?.compare !== false, repr: flags?.repr !== false, init: flags?.init !== false };
    const at = fields.findIndex((f) => f.name === name);
    if (at < 0) fields.push(entry);
    else fields[at] = entry;
    if (!entry.required && !entry.factory) classattr(C, name, value);
  }
  Object.defineProperty(proto, '__fields__', { value: fields, configurable: true, writable: true });
  const table = new Dict(fields.map((f) => [f.name, { name: f.name, default: f.value, init: f.init, compare: f.compare, repr: f.repr }]));
  for (const target of [proto, C]) Object.defineProperty(target, '__dataclass_fields__', { value: table, configurable: true, writable: true });
  if (options.floats) Object.defineProperty(proto, '__floats__', { value: [...(proto.__floats__ ?? []), ...options.floats], configurable: true });
  if (!Object.hasOwn(proto, '__init__')) {
    proto.__init__ = function (...args) {
      const named = takeKw(args) ?? {};
      let used = 0;
      const accepted = new Set();
      for (const field of fields) {
        let value;
        if (field.init && used < args.length) value = args[used++];
        else if (field.init && Object.hasOwn(named, field.name)) value = named[field.name];
        else if (field.factory) value = field.factory();
        else if (!field.required) value = field.value;
        else throw new TypeError(`${C.__name__}() missing required argument: '${field.name}'`);
        accepted.add(field.name);
        this[field.name] = value;
      }
      if (used < args.length) throw new TypeError(`${C.__name__}() takes too many positional arguments`);
      for (const key of Object.keys(named)) if (!accepted.has(key)) throw new TypeError(`${C.__name__}() got an unexpected keyword argument '${key}'`);
      if (this.__post_init__) this.__post_init__();
    };
  }
  if (options.eq !== false && !Object.hasOwn(proto, '__eq__')) {
    proto.__eq__ = function (other) {
      return other?.constructor === this.constructor && fields.every((f) => !f.compare || eq(this[f.name], other[f.name]));
    };
    if (options.frozen)
      proto.__hashkey__ = function () {
        return tup(C.__name__, identity(C), ...fields.filter((f) => f.compare).map((f) => this[f.name]));
      };
  }
  if (options.order && !Object.hasOwn(proto, '__lt__'))
    proto.__lt__ = function (other) {
      return compare(toTuple(fields.map((f) => this[f.name])), toTuple(fields.map((f) => other[f.name]))) < 0;
    };
  if (options.repr !== false && !Object.hasOwn(proto, '__repr__'))
    proto.__repr__ = function () {
      return `${C.__name__}(${fields.filter((f) => f.repr).map((f) => `${f.name}=${reprOf(this[f.name])}`).join(', ')})`;
    };
};

export const repr = (x) => reprOf(x);
export const format = (x, spec = '') => fmt(x, spec);
export const ascii = (x) => reprOf(x).replace(/[^\x20-\x7e]/gu, (c) => {
  const n = c.codePointAt(0);
  return n < 0x100 ? `\\x${n.toString(16).padStart(2, '0')}` : n < 0x10000 ? `\\u${n.toString(16).padStart(4, '0')}` : `\\U${n.toString(16).padStart(8, '0')}`;
});

export const print = (...args) => {
  const named = takeKw(args) ?? {};
  const text = args.map((a) => strOf(a)).join(named.sep ?? ' ') + (named.end ?? '\n');
  if (named.file) {
    named.file.write(text);
    if (named.flush) named.file.flush?.();
  } else {
    sys.stdout.write(text);
    if (named.flush) sys.stdout.flush();
  }
};
export const input = () => {
  throw new OSError('there is no standard input here');
};

const comparator = (key, reverse) => {
  const sign = reverse ? -1 : 1;
  return key === null ? (a, b) => sign * compare(a, b) : (a, b) => sign * compare(a[0], b[0]);
};
export const sortInPlace = (items, key = null, reverse = false) => {
  if (key === null) return items.sort(comparator(null, t(reverse)));
  const decorated = items.map((item) => [key(item), item]).sort(comparator(key, t(reverse)));
  for (let i = 0; i < decorated.length; i++) items[i] = decorated[i][1];
  return items;
};
export const sorted = (...args) => {
  const named = takeKw(args) ?? {};
  return sortInPlace([...iter(args[0])], named.key ?? null, named.reverse ?? false);
};
const extreme = (name, sign) => (...args) => {
  const named = takeKw(args) ?? {};
  const items = args.length === 1 ? [...iter(args[0])] : args;
  if (!items.length) {
    if ('default' in named) return named.default;
    throw new ValueError(`${name}() arg is an empty sequence`);
  }
  const key = named.key ?? ((v) => v);
  let best = items[0];
  let bestKey = key(best);
  for (let i = 1; i < items.length; i++) {
    const k = key(items[i]);
    if (compare(k, bestKey) * sign > 0) {
      best = items[i];
      bestKey = k;
    }
  }
  return best;
};
export const max = extreme('max', 1);
export const min = extreme('min', -1);
export const sum = (...args) => {
  const named = takeKw(args) ?? {};
  let total = args.length > 1 ? args[1] : (named.start ?? 0);
  for (const item of iter(args[0])) {
    if (typeof item === 'number' || typeof item === 'boolean') total += Number(item);
    else total = Array.isArray(item) ? Object.assign(total instanceof Tuple ? toTuple([...total, ...item]) : [...total, ...item]) : total + item;
  }
  return total;
};
export const any = (x) => {
  for (const v of iter(x)) if (t(v)) return true;
  return false;
};
export const all = (x) => {
  for (const v of iter(x)) if (!t(v)) return false;
  return true;
};
export const abs = (x) => (typeof x?.__abs__ === 'function' ? x.__abs__() : Math.abs(x));
export const round = (...args) => {
  const named = takeKw(args) ?? {};
  const [x] = args;
  const digits = args.length > 1 ? args[1] : (named.ndigits ?? null);
  if (typeof x?.__round__ === 'function') return x.__round__(digits);
  if (!Number.isFinite(x)) {
    if (digits === null) throw new ValueError('cannot convert float infinity or NaN to integer');
    return x;
  }
  if (digits === null || digits === 0) {
    const low = Math.floor(x);
    const rest = x - low;
    const out = rest < 0.5 ? low : rest > 0.5 ? low + 1 : low % 2 === 0 ? low : low + 1;
    return out === 0 ? 0 : out;
  }
  if (digits < 0) {
    const scale = 10 ** -digits;
    return round(x / scale) * scale;
  }
  if (Number.isInteger(x) || Math.abs(x) >= 1e21 || digits > 80) return x;
  const exact = Math.abs(x).toFixed(100);
  const point = exact.indexOf('.');
  const keep = exact.slice(0, point + 1 + digits);
  const tail = exact.slice(point + 1 + digits);
  const last = Number(keep[keep.length - 1]);
  const half = '5'.padEnd(tail.length, '0');
  const up = tail > half || (tail === half && last % 2 === 1);
  const out = up ? Number((Number(keep) + 10 ** -digits).toFixed(digits)) : Number(keep);
  return x < 0 ? -out : out;
};
export const pow = (a, b, m = null) => (m === null ? a ** b : Number(BigInt(a) ** BigInt(b) % BigInt(m)));
export const divmod = (a, b) => {
  if (b === 0) throw new ZeroDivisionError('integer division or modulo by zero');
  const q = Math.floor(a / b);
  return tup(q, a - q * b);
};
export const ord = (c) => {
  if (c instanceof Uint8Array) return c[0];
  const points = [...c];
  if (points.length !== 1) throw new TypeError(`ord() expected a character, but string of length ${points.length} found`);
  return points[0].codePointAt(0);
};
export const chr = (n) => {
  if (n < 0 || n > 0x10ffff) throw new ValueError('chr() arg not in range(0x110000)');
  return String.fromCodePoint(n);
};
export const hex = (n) => `${n < 0 ? '-' : ''}0x${Math.abs(n).toString(16)}`;
export const oct = (n) => `${n < 0 ? '-' : ''}0o${Math.abs(n).toString(8)}`;
export const bin = (n) => `${n < 0 ? '-' : ''}0b${Math.abs(n).toString(2)}`;
export const dir = (value) => {
  const names = new Set();
  for (let at = value; at && at !== Object.prototype && at !== Function.prototype; at = Object.getPrototypeOf(at)) for (const name of Object.getOwnPropertyNames(at)) names.add(name);
  return [...names].filter((name) => name !== 'constructor' && !name.startsWith('$')).sort(compare);
};
export const hash = (x) => identity(x);
export const id = (x) => identity(x);

class Range {
  constructor(start, stop, step) {
    this.start = start;
    this.stop = stop;
    this.step = step;
  }
  __len__() {
    return Math.max(0, Math.ceil((this.stop - this.start) / this.step));
  }
  *[Symbol.iterator]() {
    const { start, stop, step } = this;
    if (step > 0) for (let i = start; i < stop; i += step) yield i;
    else for (let i = start; i > stop; i += step) yield i;
  }
  __contains__(x) {
    const at = (x - this.start) / this.step;
    return Number.isInteger(at) && at >= 0 && at < this.__len__();
  }
  __getitem__(i) {
    const n = this.__len__();
    const at = i < 0 ? i + n : i;
    if (at < 0 || at >= n) throw new IndexError('range object index out of range');
    return this.start + at * this.step;
  }
}
export const range = (a, b, step = 1) => {
  if (step === 0) throw new ValueError('range() arg 3 must not be zero');
  return b === undefined ? new Range(0, a, 1) : new Range(a, b, step);
};
export const sliceOf = (a, b, c) => (b === undefined ? { start: null, stop: a, step: null } : { start: a, stop: b, step: c ?? null });

export const enumerate = (...args) => {
  const named = takeKw(args) ?? {};
  const source = iter(args[0]);
  let n = args.length > 1 ? args[1] : (named.start ?? 0);
  return (function* () {
    for (const item of source) yield tup(n++, item);
  })();
};
export const zip = (...args) => {
  const named = takeKw(args) ?? {};
  const iterators = args.map((a) => iter(a)[Symbol.iterator]());
  return (function* () {
    if (!iterators.length) return;
    for (;;) {
      const row = new Tuple();
      for (let i = 0; i < iterators.length; i++) {
        const step = iterators[i].next();
        if (step.done) {
          if (named.strict && (i > 0 || iterators.slice(1).some((it) => !it.next().done))) throw new ValueError('zip() argument lengths differ');
          return;
        }
        row.push(step.value);
      }
      yield row;
    }
  })();
};
export const map = (f, ...sources) => {
  const rows = sources.length === 1 ? null : zip(...sources);
  const source = rows ?? iter(sources[0]);
  return (function* () {
    for (const item of source) yield rows ? f(...item) : f(item);
  })();
};
export const filter = (f, source) => {
  const items = iter(source);
  return (function* () {
    for (const item of items) if (t(f === null ? item : f(item))) yield item;
  })();
};
export const reversed = (x) => {
  if (typeof x?.__reversed__ === 'function') return x.__reversed__();
  const items = x instanceof Dict ? x.keys() : Array.isArray(x) ? x : [...iter(x)];
  return (function* () {
    for (let i = items.length - 1; i >= 0; i--) yield items[i];
  })();
};
export const iterator = (x, sentinel) => {
  if (sentinel !== undefined)
    return (function* () {
      for (let v = x(); !eq(v, sentinel); v = x()) yield v;
    })();
  return iter(x)[Symbol.iterator]();
};
export const next = (it, ...fallback) => {
  if (typeof it.__next__ === 'function') return it.__next__();
  const step = it.next();
  if (!step.done) return step.value;
  if (fallback.length) return fallback[0];
  throw new StopIteration();
};

export const enter = (manager) => manager.__enter__();
export const open = (...args) => openFile(...args);
export const globals = () => {
  throw new NotImplementedError('globals() is not available');
};

export { AssertionError, BaseException, CancelledError, KeyError, StopAsyncIteration, bounds, lengthOf, KW };

export function* anext(iterator, ...fallback) {
  const step = yield* $aio.anext(iterator);
  if (!step.done) return step.value;
  if (fallback.length) return fallback[0];
  throw new StopAsyncIteration();
}

export const aiter = (value) => $aio.aiter(value);
