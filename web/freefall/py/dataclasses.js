import { Dict, FrozenSet, KW, PySet, Tuple, TypeError, takeKw, toTuple } from './core.js';

const members = (o) => {
  const found = o?.__fields__;
  if (!found) throw new TypeError('asdict() should be called on dataclass instances');
  return found;
};
export const is_dataclass = (o) => Boolean(o?.__fields__ ?? o?.prototype?.__fields__);
export const fields = (o) => toTuple((o?.__fields__ ?? o?.prototype?.__fields__).map((f) => ({ name: f.name, default: f.value, init: f.init, compare: f.compare, repr: f.repr })));
const deep = (value) => {
  if (value?.__fields__) return asdict(value);
  if (value instanceof Tuple) return toTuple(value.map(deep));
  if (Array.isArray(value)) return value.map(deep);
  if (value instanceof Dict) return new Dict(value.items().map(([k, v]) => [deep(k), deep(v)]));
  if (value instanceof FrozenSet) return new FrozenSet([...value].map(deep));
  if (value instanceof PySet) return new PySet([...value].map(deep));
  return value;
};
export const asdict = (o) => new Dict(members(o).map((f) => [f.name, deep(o[f.name])]));
export const astuple = (o) => toTuple(members(o).map((f) => deep(o[f.name])));
export const replace = (o, ...args) => {
  const named = takeKw(args) ?? {};
  const values = {};
  for (const f of members(o)) {
    if (!f.init) {
      if (f.name in named) throw new TypeError(`field ${f.name} is declared with init=False, it cannot be specified with replace()`);
      continue;
    }
    values[f.name] = f.name in named ? named[f.name] : o[f.name];
  }
  for (const key of Object.keys(named)) if (!(key in values)) values[key] = named[key];
  const out = Object.create(Object.getPrototypeOf(o));
  out.__init__(new KW(values));
  return out;
};
