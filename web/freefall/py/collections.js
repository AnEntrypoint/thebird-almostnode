import { Dict, IndexError, PySet, ValueError, cls, compare, eq, iter, t, takeKw, tup } from './core.js';
import { repr } from './format.js';

export const OrderedDict = cls(class OrderedDict extends Dict {});
export const defaultdict = cls(
  class defaultdict extends Dict {
    constructor(factory = null) {
      super();
      this.default_factory = factory;
    }
    __missing__(key) {
      if (this.default_factory === null) return super.getitem(key);
      const value = this.default_factory();
      this.set(key, value);
      return value;
    }
    empty() {
      return new this.constructor(this.default_factory);
    }
  },
);
export const Counter = cls(
  class Counter extends Dict {
    constructor(source) {
      super();
      if (source !== undefined) this.update(source);
    }
    getitem(key) {
      return this.get(key, 0);
    }
    missing() {
      return null;
    }
    update(source) {
      if (source instanceof Dict) for (const [k, v] of source.items()) this.set(k, this.get(k, 0) + v);
      else for (const k of iter(source)) this.set(k, this.get(k, 0) + 1);
    }
    subtract(source) {
      if (source instanceof Dict) for (const [k, v] of source.items()) this.set(k, this.get(k, 0) - v);
      else for (const k of iter(source)) this.set(k, this.get(k, 0) - 1);
    }
    most_common(n = null) {
      const sorted = this.items().sort((a, b) => compare(b[1], a[1]));
      return n === null ? sorted : sorted.slice(0, n);
    }
    total() {
      return this.values().reduce((a, b) => a + b, 0);
    }
    elements() {
      return this.items().flatMap(([k, v]) => Array(Math.max(0, v)).fill(k));
    }
    __sub__(other) {
      const out = new Counter();
      for (const [k, v] of this.items()) if (v - other.get(k, 0) > 0) out.set(k, v - other.get(k, 0));
      return out;
    }
    __add__(other) {
      const out = new Counter();
      for (const k of new PySet([...this.keys(), ...other.keys()])) if (this.get(k, 0) + other.get(k, 0) > 0) out.set(k, this.get(k, 0) + other.get(k, 0));
      return out;
    }
    __and__(other) {
      const out = new Counter();
      for (const [k, v] of this.items()) if (Math.min(v, other.get(k, 0)) > 0) out.set(k, Math.min(v, other.get(k, 0)));
      return out;
    }
  },
);

export const deque = cls(
  class deque {
    constructor(...args) {
      const named = takeKw(args) ?? {};
      this.maxlen = args[1] ?? named.maxlen ?? null;
      this.items = [];
      if (args.length) this.extend(args[0]);
    }
    trim(front) {
      while (this.maxlen !== null && this.items.length > this.maxlen) if (front) this.items.shift();
      else this.items.pop();
    }
    append(x) {
      this.items.push(x);
      this.trim(true);
    }
    appendleft(x) {
      this.items.unshift(x);
      this.trim(false);
    }
    extend(source) {
      for (const x of [...iter(source)]) this.append(x);
    }
    pop() {
      if (!this.items.length) throw new IndexError('pop from an empty deque');
      return this.items.pop();
    }
    popleft() {
      if (!this.items.length) throw new IndexError('pop from an empty deque');
      return this.items.shift();
    }
    remove(x) {
      const i = this.items.findIndex((v) => eq(v, x));
      if (i < 0) throw new ValueError('deque.remove(x): x not in deque');
      this.items.splice(i, 1);
    }
    count(x) {
      return this.items.filter((v) => eq(v, x)).length;
    }
    index(x) {
      const i = this.items.findIndex((v) => eq(v, x));
      if (i < 0) throw new ValueError(`${repr(x)} is not in deque`);
      return i;
    }
    clear() {
      this.items.length = 0;
    }
    reverse() {
      this.items.reverse();
    }
    copy() {
      return new deque(this.items, this.maxlen);
    }
    __len__() {
      return this.items.length;
    }
    __bool__() {
      return t(this.items);
    }
    __getitem__(i) {
      if (typeof i !== 'number') return this.items.slice(i.start ?? 0, i.stop ?? this.items.length);
      const at = i < 0 ? i + this.items.length : i;
      if (at < 0 || at >= this.items.length) throw new IndexError('deque index out of range');
      return this.items[at];
    }
    __setitem__(i, v) {
      this.items[i < 0 ? i + this.items.length : i] = v;
    }
    *[Symbol.iterator]() {
      const size = this.items.length;
      for (let i = 0; i < this.items.length; i++) {
        yield this.items[i];
        if (this.items.length !== size) throw new ValueError('deque mutated during iteration');
      }
    }
    __reversed__() {
      return [...this.items].reverse()[Symbol.iterator]();
    }
    __repr__() {
      return `deque(${repr([...this.items])}${this.maxlen === null ? '' : `, maxlen=${this.maxlen}`})`;
    }
  },
);
export const namedtuple = (name, fields) => (...args) => Object.assign(tup(...args), Object.fromEntries(String(fields).split(/[ ,]+/).map((f, i) => [f, args[i]])));
