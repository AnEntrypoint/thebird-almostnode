import * as $ from '../../../web/freefall/py/rt.js';
import * as re from '../../../web/freefall/py/re.js';
import * as os from '../../../web/freefall/py/os.js';
import { repr } from '../../../web/freefall/py/format.js';
import { Failed, NotRunnable, PropertyMarker, MethodMarker, Skipped, ORIGIN, UNWRAP, absentFrom, member, module, unavailableName } from './bridge.js';

const addMark = (fn, mark) => {
  if (!Object.hasOwn(fn, '$marks')) Object.defineProperty(fn, '$marks', { value: [], configurable: true });
  fn.$marks.push(mark);
  return fn;
};
const APPLY_DIRECTLY = (name, args) => args.length === 1 && typeof args[0] === 'function' && !['parametrize', 'usefixtures', 'skipif', 'timeout_s'].includes(name);

const factory = (name) => {
  const make = (...args) => {
    if (APPLY_DIRECTLY(name, args)) return addMark(args[0], { name, args: [], kwargs: {} });
    const kwargs = $.takeKw(args) ?? {};
    const record = { name, args, kwargs };
    const decorator = (fn) => addMark(fn, record);
    decorator.$mark = record;
    return decorator;
  };
  make.$mark = { name, args: [], kwargs: {} };
  return make;
};
export const mark = new Proxy({}, { get: (target, name) => (typeof name === 'string' ? factory(name) : undefined) });

export const fixture = (...args) => {
  const kwargs = $.takeKw(args) ?? {};
  const apply = (fn) => {
    Object.defineProperty(fn, '$fixture', { value: kwargs, configurable: true });
    return fn;
  };
  return typeof args[0] === 'function' ? apply(args[0]) : apply;
};

export const param = (...values) => {
  const kwargs = $.takeKw(values) ?? {};
  const marks = kwargs.marks === undefined ? [] : Array.isArray(kwargs.marks) ? [...kwargs.marks] : [kwargs.marks];
  return { $param: true, values, id: kwargs.id ?? null, marks: marks.map((decorator) => decorator.$mark) };
};

const names = (kind) => (Array.isArray(kind) ? kind.map(names).join(' or ') : (kind?.__name__ ?? kind?.name ?? String(kind)));

class ExcInfo {
  constructor() {
    this.value = null;
    this.type = null;
    this.traceback = [];
  }
  match(pattern) {
    if (re.search(pattern, $.str(this.value)) === null) throw $.AssertionError(`Regex pattern did not match: ${repr(pattern)} not found in ${repr($.str(this.value))}`);
    return true;
  }
  errisinstance(kind) {
    return $.isinstance(this.value, kind);
  }
  __str__() {
    return `<ExceptionInfo ${repr(this.value)}>`;
  }
}

class Raises {
  constructor(expected, match, check) {
    this.expected = expected;
    this.pattern = match;
    this.check = check;
    this.info = new ExcInfo();
  }
  __enter__() {
    return this.info;
  }
  __exit__(type, value) {
    if (value === null || value === undefined) throw Failed(`DID NOT RAISE ${names(this.expected)}`);
    if (!$.isinstance(value, this.expected)) return false;
    this.info.value = value;
    this.info.type = value.__class__;
    if (this.pattern !== null) this.info.match(this.pattern);
    return true;
  }
}

export const raises = (...args) => {
  const kwargs = $.takeKw(args) ?? {};
  const [expected, fn, ...rest] = args;
  if (fn === undefined) return new Raises(expected, kwargs.match ?? null);
  const context = new Raises(expected, null);
  try {
    fn(...rest, ...(Object.keys(kwargs).length ? [$.kw(kwargs)] : []));
  } catch (error) {
    if (context.__exit__(null, $.exc(error))) return context.info;
    throw error;
  }
  context.__exit__(null, null);
  return context.info;
};

class Approx {
  constructor(expected, rel, abs) {
    this.expected = expected;
    this.rel = rel;
    this.abs = abs;
  }
  __eq__(actual) {
    if (typeof this.expected !== 'number' || (typeof actual !== 'number' && typeof actual !== 'boolean')) return $.eq(actual, this.expected);
    const value = Number(actual);
    if (value === this.expected) return true;
    if (!Number.isFinite(this.expected)) return false;
    const absolute = this.abs ?? 1e-12;
    const tolerance = this.rel === null && this.abs !== null ? absolute : Math.max((this.rel ?? 1e-6) * Math.abs(this.expected), absolute);
    return Math.abs(value - this.expected) <= tolerance;
  }
  __repr__() {
    return `approx(${repr(this.expected)})`;
  }
}

export const approx = (...args) => {
  const kwargs = $.takeKw(args) ?? {};
  const [expected, relArg, absArg] = args;
  const rel = kwargs.rel ?? relArg ?? null;
  const abs = kwargs.abs ?? absArg ?? null;
  const wrap = (value) => {
    if (Array.isArray(value)) {
      const items = value.map(wrap);
      return value instanceof $.tuple().constructor ? $.tup(...items) : items;
    }
    if (value?.items && value?.set) return $.dictOf(...[...value.items()].map(([k, v]) => [k, wrap(v)]));
    return new Approx(value, rel, abs);
  };
  return wrap(expected);
};

export const skip = (...args) => {
  const kwargs = $.takeKw(args) ?? {};
  throw Skipped(args[0] ?? kwargs.reason ?? '');
};
export const fail = (...args) => {
  const kwargs = $.takeKw(args) ?? {};
  throw Failed(args[0] ?? kwargs.reason ?? '');
};
export const xfail = (reason = '') => {
  throw Skipped(`xfail: ${reason}`);
};
export const importorskip = (name) => {
  throw NotRunnable(`needs the Python package ${name}`);
};

const envName = (name) => String(name);

const classLike = (target) => typeof target === 'function' && Boolean(target.prototype?.__class__);

const classValue = (C, value) => {
  if (value instanceof PropertyMarker) return { get: value.fget && function () { return value.fget(this); }, set: value.fset ? function (v) { value.fset(this, v); } : undefined, configurable: true };
  const data = (v) => ({ value: v, writable: true, configurable: true, enumerable: false });
  if (value instanceof MethodMarker) return data(value.kind === 'static' ? (...args) => value.fn(...args) : (...args) => value.fn(C, ...args));
  if (typeof value === 'function' && value.$unbound) return data(value.$unbound);
  if (typeof value === 'function' && !classLike(value) && value.of === undefined && !value.name.startsWith('bound ')) return data(function (...args) { return value(this, ...args); });
  return data(value);
};

const resolvePath = (path) => {
  const parts = path.split('.');
  let at = null;
  let used = 0;
  for (let i = parts.length; i > 0; i--) {
    const found = module(parts.slice(0, i).join('.'));
    if (!unavailableName(found)) {
      at = found;
      used = i;
      break;
    }
  }
  if (at === null) return module(path);
  for (const part of parts.slice(used)) at = member(at, part, parts.slice(0, used).join('.'));
  return at;
};

export class MonkeyPatch {
  constructor() {
    this.undos = [];
  }
  static context() {
    const patch = new MonkeyPatch();
    return {
      __enter__: () => patch,
      __exit__: () => {
        patch.undo();
        return false;
      },
    };
  }
  context() {
    return MonkeyPatch.context();
  }
  setattr(...args) {
    const kwargs = $.takeKw(args) ?? {};
    const raising = kwargs.raising ?? true;
    let [target, name, value] = args;
    if (typeof target === 'string' && args.length === 2) {
      value = name;
      const cut = target.lastIndexOf('.');
      name = target.slice(cut + 1);
      target = resolvePath(target.slice(0, cut));
    }
    target = target?.[ORIGIN]?.(name) ?? target?.[UNWRAP] ?? target;
    const missing = unavailableName(target);
    if (missing) throw NotRunnable(`needs ${missing}`);
    this.patch(target, String(name), value, raising);
  }
  patch(target, name, value, raising) {
    const absent = () => $.AttributeError(`${typeof target?.__name__ === 'string' ? target.__name__ : (target?.constructor?.name ?? 'object')} has no attribute '${name}'`);
    if (target?.[Symbol.toStringTag] === 'Module') {
      const key = name in target ? name : `${name}$` in target ? `${name}$` : null;
      if (key === null) {
        const untranslated = absentFrom(target, name);
        if (untranslated) throw untranslated;
        if (raising) throw absent();
        throw NotRunnable(`adds the module attribute ${name}, which a JavaScript module cannot do`);
      }
      const old = target[key];
      if (typeof target.$patch !== 'function' || !target.$patch(key, value)) throw NotRunnable(`cannot rebind ${name} in this module`);
      this.undos.push(() => target.$patch(key, old));
      return;
    }
    if (classLike(target)) {
      let found = false;
      for (let at = target.prototype; at; at = Object.getPrototypeOf(at)) if (Object.getOwnPropertyDescriptor(at, name)) found = true;
      const statics = name in target;
      if (raising && !found && !statics) throw absent();
      const own = Object.getOwnPropertyDescriptor(target.prototype, name);
      const ownStatic = Object.getOwnPropertyDescriptor(target, name);
      Object.defineProperty(target.prototype, name, classValue(target, value));
      if (ownStatic || !found) Object.defineProperty(target, name, { value: value instanceof MethodMarker ? value.fn : value, writable: true, configurable: true });
      this.undos.push(() => {
        if (own) Object.defineProperty(target.prototype, name, own);
        else delete target.prototype[name];
        if (ownStatic) Object.defineProperty(target, name, ownStatic);
        else if (!found) delete target[name];
      });
      return;
    }
    if (raising && !(name in target)) throw absent();
    const own = Object.getOwnPropertyDescriptor(target, name);
    if (value instanceof PropertyMarker) Object.defineProperty(target, name, classValue(target, value));
    else {
      const assigned = value instanceof MethodMarker ? value.fn : value;
      if (own && !own.set && !own.writable) Object.defineProperty(target, name, { value: assigned, writable: true, configurable: true, enumerable: own.enumerable });
      else target[name] = assigned;
    }
    this.undos.push(() => {
      if (own) Object.defineProperty(target, name, own);
      else delete target[name];
    });
  }
  delattr(...args) {
    const kwargs = $.takeKw(args) ?? {};
    let [target, name] = args;
    target = target?.[UNWRAP] ?? target;
    if (target?.[Symbol.toStringTag] === 'Module') return this.patch(target, name, undefined, kwargs.raising ?? true);
    const holder = classLike(target) ? target.prototype : target;
    const own = Object.getOwnPropertyDescriptor(holder, name);
    if (!own && !(name in holder)) {
      if (kwargs.raising ?? true) throw $.AttributeError(name);
      return;
    }
    if (own) delete holder[name];
    else Object.defineProperty(holder, name, { value: undefined, writable: true, configurable: true });
    this.undos.push(() => {
      if (own) Object.defineProperty(holder, name, own);
      else delete holder[name];
    });
  }
  setitem(target, name, value) {
    const had = $.in_(name, target);
    const old = had ? $.getitem(target, name) : null;
    $.setitem(target, name, value);
    this.undos.push(() => {
      if (had) $.setitem(target, name, old);
      else if ($.in_(name, target)) $.delitem(target, name);
    });
  }
  delitem(target, name, ...rest) {
    const kwargs = $.takeKw(rest) ?? {};
    if (!$.in_(name, target)) {
      if (kwargs.raising ?? true) throw $.KeyError(name);
      return;
    }
    const old = $.getitem(target, name);
    $.delitem(target, name);
    this.undos.push(() => $.setitem(target, name, old));
  }
  setenv(name, value, ...rest) {
    const kwargs = $.takeKw(rest) ?? {};
    const prepend = kwargs.prepend ?? rest[0] ?? null;
    const key = envName(name);
    let text = $.str(value);
    if (prepend !== null && os.environ.has(key)) text = `${text}${prepend}${os.environ.get(key)}`;
    this.setitem(os.environ, key, text);
  }
  delenv(name, ...rest) {
    const kwargs = $.takeKw(rest) ?? {};
    this.delitem(os.environ, envName(name), $.kw({ raising: kwargs.raising ?? rest[0] ?? true }));
  }
  chdir(path) {
    this.setitem(os.environ, 'PWD', os.resolved ? os.resolved(os.fspath(path)) : os.fspath(path));
  }
  syspath_prepend() {
    throw NotRunnable('changes sys.path');
  }
  undo() {
    for (const undo of this.undos.reverse()) undo();
    this.undos = [];
  }
}

export const Config = unavailable;
export const Item = unavailable;
export const FixtureRequest = unavailable;
export const TempPathFactory = unavailable;
export const hookimpl = () => (fn) => fn;
function unavailable() {}
