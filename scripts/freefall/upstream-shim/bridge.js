import * as $ from '../../../web/freefall/py/rt.js';
import * as asyncio from '../../../web/freefall/py/asyncio.js';
import * as registry from '../../../web/freefall/py/registry.js';

export const NotRunnable = $.cls(class NotRunnable extends $.BaseException {});
export const Skipped = $.cls(class Skipped extends $.BaseException {});
export const Failed = $.cls(class Failed extends $.BaseException {});
export const touched = new Set();

const UNAVAILABLE = Symbol('unavailable');
export const UNWRAP = Symbol('unwrap');
export const ORIGIN = Symbol('origin');

export const unavailable = (name, reason = 'not available') => {
  const fail = () => {
    touched.add(name);
    throw NotRunnable(`needs ${name} (${reason})`);
  };
  const fn = function () {};
  return new Proxy(fn, {
    get(target, key) {
      if (key === UNAVAILABLE) return name;
      if (key === 'then' || key === '$sig' || key === '$fixture' || key === '$marks' || key === '$mark') return undefined;
      if (key === 'prototype') return target.prototype;
      if (typeof key === 'symbol') return key === Symbol.toPrimitive || key === Symbol.iterator || key === Symbol.hasInstance ? fail : undefined;
      return unavailable(`${name}.${key}`, reason);
    },
    apply: fail,
    construct: fail,
    set: fail,
  });
};
export const unavailableName = (value) => (typeof value === 'function' ? value[UNAVAILABLE] : undefined);

export const member = (owner, name, from) => {
  const missing = unavailableName(owner);
  if (missing || owner === undefined) return unavailable(`${from}.${name}`, 'not available');
  if (name in owner) return owner[name];
  if (from === 'freefall.cli') return unavailable(`${from}.${name}`, 'the CLI is not translated');
  const broken = () => {
    throw $.ImportError(`cannot import name '${name}' from '${from}'`);
  };
  return new Proxy(function () {}, {
    get: (target, key) => (key === 'prototype' ? target.prototype : typeof key === 'symbol' || key === 'then' || key.startsWith('$') ? undefined : broken()),
    apply: broken,
    construct: broken,
  });
};

const PARTIAL = { 'freefall.cli': 'the CLI is not translated' };
export const fromImports = new Map();
export const absentFrom = (target, key) => {
  for (const [name, names] of fromImports)
    if (names.includes(key) && registry.registered(name) && registry.module(name) === target) return NotRunnable(`cannot rebind ${name}.${key}, a name brought in with from-import`);
  for (const [name, reason] of Object.entries(PARTIAL)) if (registry.registered(name) && registry.module(name) === target) return NotRunnable(`needs ${name}.${key} (${reason})`);
  return null;
};
const partly = (name, namespace) =>
  new Proxy(
    {},
    {
      get: (_, key) => (key === UNWRAP ? namespace : typeof key === 'symbol' || key === 'then' || key.startsWith('$') || key in namespace ? namespace[key] : unavailable(`${name}.${key}`, PARTIAL[name])),
    },
  );
export const runtimeModules = new Map();
export const lazyPackages = new Map();
const lazy = new Map();
const lazyPackage = (name) => {
  if (!lazy.has(name)) {
    const namespace = registry.module(name);
    const origins = lazyPackages.get(name);
    const origin = (key) => (typeof key === 'string' && Object.hasOwn(origins, key) && namespace[key] === undefined ? registry.module(origins[key]) : null);
    lazy.set(name, new Proxy({}, { get: (_, key) => (key === UNWRAP ? namespace : key === ORIGIN ? origin : (origin(key) ?? namespace)[key]), has: (_, key) => Boolean(origin(key)) || key in namespace }));
  }
  return lazy.get(name);
};
export const module = (name) => (runtimeModules.has(name) ? runtimeModules.get(name) : !registry.registered(name) ? unavailable(name, 'not translated') : name in PARTIAL ? partly(name, registry.module(name)) : lazyPackages.has(name) ? lazyPackage(name) : registry.module(name));

export const dotted = (path) =>
  new Proxy(
    {},
    {
      get(target, key) {
        if (key === UNWRAP) return module(path);
        if (typeof key === 'symbol' || key === 'then') return undefined;
        const child = `${path}.${key}`;
        if (registry.registered(child) || registry.moduleNames().some((name) => name.startsWith(`${child}.`))) return dotted(child);
        return module(path)[key];
      },
    },
  );
export { dotted as package };

export const register = (name, namespace) => registry.register(name, namespace);
export const import_ = (name) => module(name);

export const sig = (fn, meta) => {
  if (typeof fn === 'function' && !Object.hasOwn(fn, '$sig')) Object.defineProperty(fn, '$sig', { value: meta, configurable: true });
  return fn;
};

export const send = (target) => {
  if (Object.prototype.toString.call(target) !== '[object Generator]') return target.send(null);
  const step = target.next(null);
  if (step.done) throw new $.StopIteration(step.value);
  return step.value;
};

export class RunRequest {
  constructor(start) {
    this.start = start;
  }
}
export function* run(coro, ...args) {
  return yield new RunRequest(() => asyncio.run(coro, ...args));
}
export function* runOn(runner, coro, ...args) {
  return yield new RunRequest(() => runner.run(coro, ...args));
}

function* driven(generator, first) {
  let step = first;
  while (!step.done && step.value instanceof RunRequest) {
    let sent;
    try {
      sent = yield step.value;
    } catch (error) {
      step = generator.throw(error);
      continue;
    }
    step = generator.next(sent);
  }
  return step;
}
export function* enterBlocking(manager) {
  const step = yield* driven(manager.gen, manager.gen.next());
  if (step.done) throw $.RuntimeError("generator didn't yield");
  return step.value;
}
export function* exitBlocking(manager, type, value = null) {
  if (type === null || type === undefined) {
    if ((yield* driven(manager.gen, manager.gen.next())).done) return false;
    manager.gen.return();
    throw $.RuntimeError("generator didn't stop");
  }
  const error = value ?? new type();
  try {
    if ((yield* driven(manager.gen, manager.gen.throw(error))).done) return true;
  } catch (raw) {
    if ($.exc(raw) === error) return false;
    throw raw;
  }
  manager.gen.return();
  throw $.RuntimeError("generator didn't stop after throw()");
}

export class PropertyMarker {
  constructor(fget, fset = null) {
    this.fget = fget;
    this.fset = fset;
  }
}
export class MethodMarker {
  constructor(kind, fn) {
    this.kind = kind;
    this.fn = fn;
  }
}
export const builtin = (name) => {
  if (name === 'property') return (fget = null, fset = null) => new PropertyMarker(fget, fset);
  if (name === 'staticmethod') return (fn) => new MethodMarker('static', fn);
  if (name === 'classmethod') return (fn) => new MethodMarker('class', fn);
  return unavailable(name, 'no translation for this builtin');
};

export const untranslated = (error) => {
  throw NotRunnable(`not translatable: ${error}`);
};
