import * as $ from '../../../web/freefall/py/rt.js';
import * as asyncio from '../../../web/freefall/py/asyncio.js';
import { repr } from '../../../web/freefall/py/format.js';
import { MonkeyPatch } from './pytest.js';
import { ORIGIN, UNWRAP, member, module, unavailableName } from './bridge.js';

export const DEFAULT = Symbol('DEFAULT');
export const ANY = { __eq__: () => true, __repr__: () => '<ANY>' };

const makeCall = (args, kwargs, name = null) => {
  const positional = $.tup(...args);
  const named = $.dictOf(...Object.entries(kwargs));
  const call = name === null ? $.tup(positional, named) : $.tup(name, positional, named);
  call.args = positional;
  call.kwargs = named;
  call.__repr__ = () => `call(${[...positional.map((a) => repr(a)), ...Object.entries(kwargs).map(([k, v]) => `${k}=${repr(v)}`)].join(', ')})`;
  return call;
};
export const call = (...args) => {
  const kwargs = $.takeKw(args) ?? {};
  return makeCall(args, kwargs);
};

const RESERVED = new Set(['then', '__eq__', '__bool__', '__len__', '__hashkey__', '__str__', '__repr__', '__iter__', '__await__', '__class__', '__getattr__', '__lt__', '__getitem__', '__setitem__', '__contains__', '$sig', '$fixture', '$marks', '$mark', 'prototype', 'caller', 'arguments', 'constructor', 'of', 'o', 'js', 'args_', '$unbound', '$patch']);

const assertion = (message) => $.AssertionError(message);

const MAGIC = new Map([
  ['__len__', () => 0],
  ['__bool__', () => true],
  ['__int__', () => 1],
  ['__float__', () => 1],
  ['__index__', () => 1],
  ['__contains__', () => false],
  ['__iter__', () => []],
  ['__exit__', () => false],
  ...['__enter__', '__getitem__', '__setitem__', '__delitem__', '__truediv__', '__rtruediv__', '__add__', '__radd__', '__sub__', '__rsub__', '__mul__', '__rmul__', '__floordiv__', '__mod__', '__aenter__', '__aexit__'].map((name) => [name, undefined]),
]);

const equalCall = (a, b) => $.eq(a.args, b.args) && $.eq(a.kwargs, b.kwargs);
const showCalls = (list) => `[${list.map((c) => c.__repr__()).join(', ')}]`;

const sideEffect = (state, args, exhausted) => {
  const effect = state.side_effect;
  if (effect === null || effect === undefined) return DEFAULT;
  if (typeof effect === 'function' && effect.prototype?.__class__ && $.issubclass(effect, $.BaseException)) throw $.thrown(effect);
  if (effect instanceof $.BaseException) throw effect;
  if (typeof effect === 'function') return effect(...args);
  if (!state.iterator) state.iterator = $.iter(effect)[Symbol.iterator]();
  const next = state.iterator.next();
  if (next.done) throw exhausted();
  const value = next.value;
  if (value instanceof $.BaseException) throw value;
  if (typeof value === 'function' && value.prototype?.__class__ && $.issubclass(value, $.BaseException)) throw $.thrown(value);
  return value;
};

const create = (kind, options = {}) => {
  const state = { return_value: DEFAULT, side_effect: null, wraps: null, iterator: null, calls: [], awaits: [], spec: null, name: null };
  const { return_value = DEFAULT, side_effect = null, wraps = null, spec = null, name = null, spec_set = null, ...attributes } = options;
  Object.assign(state, { return_value, side_effect, wraps, spec: spec ?? spec_set, name });
  const target = function mock() {};
  delete target.name;
  delete target.length;

  const result = (args) => {
    const effect = sideEffect(state, args, kind === 'async' ? $.StopAsyncIteration : $.StopIteration);
    if (effect !== DEFAULT) return effect;
    if (state.return_value !== DEFAULT) return state.return_value;
    if (state.wraps !== null) return state.wraps(...args);
    return proxy.return_value;
  };
  const invoke = (args) => {
    const list = [...args];
    const kwargs = $.takeKw(list) ?? {};
    const record = makeCall(list, kwargs);
    state.calls.push(record);
    if (kind !== 'async') return result(args);
    return (function* () {
      state.awaits.push(record);
      let value = result(args);
      if (asyncio.iscoroutine(value)) value = yield* value;
      return value;
    })();
  };

  const checks = (prefix, verb, list) => ({
    [`assert_${prefix}`]: () => {
      if (!list().length) throw assertion(`Expected mock to have been ${verb}.`);
    },
    [`assert_not_${prefix}`]: () => {
      if (list().length) throw assertion(`Expected mock to not have been ${verb}. ${verb} ${list().length} times. Calls: ${showCalls(list())}`);
    },
    [`assert_${prefix}_once`]: () => {
      if (list().length !== 1) throw assertion(`Expected mock to have been ${verb} once. ${verb} ${list().length} times.`);
    },
    [`assert_${prefix}_with`]: (...args) => {
      const wanted = call(...args);
      const last = list()[list().length - 1];
      if (!last || !equalCall(wanted, last)) throw assertion(`expected ${wanted.__repr__()}, actual ${last ? last.__repr__() : 'not called'}`);
    },
    [`assert_${prefix}_once_with`]: (...args) => {
      const wanted = call(...args);
      if (list().length !== 1) throw assertion(`Expected mock to be ${verb} once. ${verb} ${list().length} times.`);
      if (!equalCall(wanted, list()[0])) throw assertion(`expected ${wanted.__repr__()}, actual ${list()[0].__repr__()}`);
    },
    [`assert_any_${prefix === 'called' ? 'call' : 'await'}`]: (...args) => {
      const wanted = call(...args);
      if (!list().some((c) => equalCall(wanted, c))) throw assertion(`${wanted.__repr__()} not found in ${showCalls(list())}`);
    },
  });

  const methods = {
    ...checks('called', 'called', () => state.calls),
    ...(kind === 'async' ? checks('awaited', 'awaited', () => state.awaits) : {}),
    reset_mock: (...args) => {
      const kwargs = $.takeKw(args) ?? {};
      state.calls = [];
      state.awaits = [];
      if (kwargs.return_value) state.return_value = DEFAULT;
      if (kwargs.side_effect) state.side_effect = null;
    },
    configure_mock: (...args) => {
      for (const [key, value] of Object.entries($.takeKw(args) ?? {})) proxy[key] = value;
    },
  };

  const views = {
    return_value: () => {
      if (state.return_value === DEFAULT) state.return_value = create(kind === 'magic' ? 'magic' : 'plain');
      return state.return_value;
    },
    side_effect: () => state.side_effect,
    called: () => state.calls.length > 0,
    call_count: () => state.calls.length,
    call_args: () => state.calls[state.calls.length - 1] ?? null,
    call_args_list: () => [...state.calls],
    mock_calls: () => [...state.calls],
    await_count: () => state.awaits.length,
    await_args: () => state.awaits[state.awaits.length - 1] ?? null,
    await_args_list: () => [...state.awaits],
  };

  const magic = (key) => {
    const made =
      key === '__aenter__' || key === '__aexit__'
        ? create('async', key === '__aexit__' ? { return_value: false } : {})
        : create('magic', MAGIC.get(key) === undefined ? {} : { return_value: MAGIC.get(key)() });
    Object.defineProperty(target, key, { value: made, writable: true, configurable: true, enumerable: true });
    return made;
  };

  const child = (key) => {
    let made;
    const original = state.wraps !== null ? state.wraps[key] : undefined;
    if (kind === 'async' && key.startsWith('assert_')) return undefined;
    if (original !== undefined) made = create('plain', { wraps: typeof original === 'function' ? original.bind(state.wraps) : original });
    else made = create(kind === 'magic' ? 'magic' : kind === 'async' ? 'async' : 'plain');
    Object.defineProperty(target, key, { value: made, writable: true, configurable: true, enumerable: true });
    return made;
  };

  const proxy = new Proxy(target, {
    get(_, key) {
      if (typeof key === 'symbol') return key === Symbol.toStringTag ? 'Mock' : undefined;
      if (Object.hasOwn(target, key)) return target[key];
      if (Object.hasOwn(views, key)) return views[key]();
      if (Object.hasOwn(methods, key)) return methods[key];
      if (kind !== 'plain' && MAGIC.has(key)) return magic(key);
      if (RESERVED.has(key) || key.startsWith('__')) return undefined;
      if (state.spec !== null && !$.hasattr(state.spec, key)) throw $.AttributeError(`Mock object has no attribute '${key}'`);
      return child(key);
    },
    set(_, key, value) {
      if (key === 'return_value') state.return_value = value;
      else if (key === 'side_effect') {
        state.side_effect = value;
        state.iterator = null;
      } else Object.defineProperty(target, key, { value, writable: true, configurable: true, enumerable: true });
      return true;
    },
    apply: (_, self, args) => invoke(args),
    construct: (_, args) => invoke(args),
  });
  for (const [key, value] of Object.entries(attributes)) {
    if (key.includes('.')) {
      const parts = key.split('.');
      let at = proxy;
      for (const part of parts.slice(0, -1)) at = at[part];
      at[parts[parts.length - 1]] = value;
    } else proxy[key] = value;
  }
  return proxy;
};

const constructorFor = (kind) => (...args) => {
  const kwargs = $.takeKw(args) ?? {};
  if (args.length) kwargs.spec = args[0];
  return create(kind, kwargs);
};
export const Mock = constructorFor('plain');
export const MagicMock = constructorFor('magic');
export const AsyncMock = constructorFor('async');
export const NonCallableMock = Mock;
export const PropertyMock = constructorFor('plain');

const isAsync = (value) => asyncio.iscoroutinefunction(value) || Boolean(value?.$sig?.async);

const patcher = (resolve, replacement, options) => {
  const patch = new MonkeyPatch();
  const start = () => {
    const { target, name } = resolve();
    let made = replacement;
    if (made === DEFAULT) {
      const { new_callable = null, ...rest } = options;
      made = new_callable !== null ? new_callable($.kw(rest)) : create(isAsync(target[name]) ? 'async' : 'magic', rest);
    }
    if (target?.[Symbol.toStringTag] === 'Module' || typeof target === 'function' || typeof target === 'object') patch.setattr(target, name, made);
    return made;
  };
  const stop = () => patch.undo();
  return {
    __enter__: start,
    __exit__: () => {
      stop();
      return false;
    },
    start,
    stop,
  };
};

const locate = (path) => {
  const parts = path.split('.');
  for (let i = parts.length - 1; i > 0; i--) {
    let at = module(parts.slice(0, i).join('.'));
    if (unavailableName(at)) continue;
    for (const part of parts.slice(i, -1)) at = member(at, part, parts.slice(0, i).join('.'));
    return { target: at, name: parts[parts.length - 1] };
  }
  return { target: module(parts.slice(0, -1).join('.')), name: parts[parts.length - 1] };
};

export const patch = (...args) => {
  const kwargs = $.takeKw(args) ?? {};
  const [path, replacement = DEFAULT] = args;
  const { new: given, ...rest } = kwargs;
  return patcher(() => locate(path), given ?? replacement, rest);
};
patch.object = (...args) => {
  const kwargs = $.takeKw(args) ?? {};
  const [target, name, replacement = DEFAULT] = args;
  const { new: given, ...rest } = kwargs;
  return patcher(() => ({ target: target?.[ORIGIN]?.(name) ?? target?.[UNWRAP] ?? target, name }), given ?? replacement, rest);
};
patch.dict = (...args) => {
  const kwargs = $.takeKw(args) ?? {};
  const [given, values = null] = args;
  const { clear = false, ...rest } = kwargs;
  let saved = null;
  let target = given;
  const start = () => {
    if (typeof given === 'string') {
      const found = locate(given);
      target = found.target[found.name];
    }
    saved = [...target.items()];
    if (clear) target.clear();
    if (values !== null) target.update(values);
    for (const [key, value] of Object.entries(rest)) target.set(key, value);
    return target;
  };
  const stop = () => {
    target.clear();
    for (const [key, value] of saved) target.set(key, value);
  };
  return { __enter__: start, __exit__: () => (stop(), false), start, stop };
};
export const seal = () => {};
export const sentinel = new Proxy({}, { get: (cache, key) => (cache[key] ??= { __repr__: () => `sentinel.${String(key)}` }) });
