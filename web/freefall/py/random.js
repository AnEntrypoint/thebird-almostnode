import { IndexError, TypeError, ValueError, cls, iter, takeKw } from './core.js';

const N = 624;
const M = 397;

const twister = () => {
  const mt = new Uint32Array(N);
  let index = N;
  const init = (seed) => {
    mt[0] = seed >>> 0;
    for (let i = 1; i < N; i++) mt[i] = (Math.imul(1812433253, mt[i - 1] ^ (mt[i - 1] >>> 30)) + i) >>> 0;
    index = N;
  };
  const seed = (key) => {
    init(19650218);
    let i = 1;
    let j = 0;
    for (let k = Math.max(N, key.length); k; k--) {
      mt[i] = ((mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1664525)) + key[j] + j) >>> 0;
      i++;
      j++;
      if (i >= N) {
        mt[0] = mt[N - 1];
        i = 1;
      }
      if (j >= key.length) j = 0;
    }
    for (let k = N - 1; k; k--) {
      mt[i] = ((mt[i] ^ Math.imul(mt[i - 1] ^ (mt[i - 1] >>> 30), 1566083941)) - i) >>> 0;
      i++;
      if (i >= N) {
        mt[0] = mt[N - 1];
        i = 1;
      }
    }
    mt[0] = 0x80000000;
  };
  const next = () => {
    if (index >= N) {
      for (let k = 0; k < N; k++) {
        const y = (mt[k] & 0x80000000) | (mt[(k + 1) % N] & 0x7fffffff);
        mt[k] = mt[(k + M) % N] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
      }
      index = 0;
    }
    let y = mt[index++];
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    y ^= y >>> 18;
    return y >>> 0;
  };
  return { seed, next };
};

const words = (value) => {
  let rest = BigInt(value);
  if (rest < 0n) rest = -rest;
  const out = [];
  do {
    out.push(Number(rest & 0xffffffffn));
    rest >>= 32n;
  } while (rest);
  return out;
};

const keyOf = (value) => {
  if (value === null) return Array.from(crypto.getRandomValues(new Uint32Array(8)));
  if (Number.isInteger(value) || typeof value === 'bigint') return words(value);
  if (typeof value === 'string' || value instanceof Uint8Array) {
    const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
    return words(bytes.reduce((hash, byte) => (hash * 1000003n + BigInt(byte)) & 0xffffffffffffffffn, 7n));
  }
  if (typeof value === 'number') return words(Math.trunc(value * 2 ** 20));
  throw new TypeError('The only supported seed types are: None, int, float, str, bytes, and bytearray.');
};

export const Random = cls(
  class Random {
    constructor(seed = null) {
      this.source = twister();
      this.seed(seed);
    }
    seed(value = null) {
      this.source.seed(keyOf(value));
      this.spare = null;
    }
    random() {
      const a = this.source.next() >>> 5;
      const b = this.source.next() >>> 6;
      return (a * 67108864 + b) / 9007199254740992;
    }
    getrandbits(k) {
      if (k < 0) throw new ValueError('number of bits must be non-negative');
      let result = 0;
      for (let i = 0, left = k; left > 0; i++, left -= 32) {
        let word = this.source.next();
        if (left < 32) word >>>= 32 - left;
        result += word * 2 ** (32 * i);
      }
      return result;
    }
    _randbelow(n) {
      const k = n.toString(2).length;
      let r = this.getrandbits(k);
      while (r >= n) r = this.getrandbits(k);
      return r;
    }
    uniform(a, b) {
      return a + (b - a) * this.random();
    }
    randrange(start, stop = null, step = 1) {
      if (stop === null) {
        if (start > 0) return this._randbelow(start);
        throw new ValueError('empty range for randrange()');
      }
      const width = stop - start;
      if (step === 1) {
        if (width > 0) return start + this._randbelow(width);
        throw new ValueError(`empty range in randrange(${start}, ${stop})`);
      }
      if (step === 0) throw new ValueError('zero step for randrange()');
      const count = Math.floor((width + step + (step > 0 ? -1 : 1)) / step);
      if (count <= 0) throw new ValueError(`empty range in randrange(${start}, ${stop}, ${step})`);
      return start + step * this._randbelow(count);
    }
    randint(a, b) {
      return this.randrange(a, b + 1);
    }
    choice(items) {
      if (!items.length) throw new IndexError('Cannot choose from an empty sequence');
      return items[this._randbelow(items.length)];
    }
    choices(population, ...args) {
      const kwargs = takeKw(args) ?? {};
      const [weights = kwargs.weights ?? null, given = kwargs.cum_weights ?? null] = args;
      const k = kwargs.k ?? args[2] ?? 1;
      const items = [...iter(population)];
      let totals = given === null ? null : [...iter(given)];
      if (weights !== null) {
        let sum = 0;
        totals = [...iter(weights)].map((w) => (sum += w));
      }
      if (totals === null) return Array.from({ length: k }, () => items[Math.floor(this.random() * items.length)]);
      const total = totals.at(-1);
      return Array.from({ length: k }, () => {
        const point = this.random() * total;
        let low = 0;
        let high = items.length - 1;
        while (low < high) {
          const mid = (low + high) >> 1;
          if (point < totals[mid]) high = mid;
          else low = mid + 1;
        }
        return items[low];
      });
    }
    shuffle(items) {
      for (let i = items.length - 1; i > 0; i--) {
        const j = this._randbelow(i + 1);
        [items[i], items[j]] = [items[j], items[i]];
      }
    }
    sample(source, ...args) {
      const kwargs = takeKw(args) ?? {};
      const k = kwargs.k ?? args[0];
      const items = [...iter(source)];
      const n = items.length;
      if (k < 0 || k > n) throw new ValueError('Sample larger than population or is negative');
      const out = [];
      const setsize = k > 5 ? 21 + 4 ** Math.ceil(Math.log(k * 3) / Math.log(4)) : 21;
      if (n <= setsize) {
        for (let i = 0; i < k; i++) {
          const j = this._randbelow(n - i);
          out.push(items[j]);
          items[j] = items[n - i - 1];
        }
        return out;
      }
      const taken = new Set();
      for (let i = 0; i < k; i++) {
        let j = this._randbelow(n);
        while (taken.has(j)) j = this._randbelow(n);
        taken.add(j);
        out.push(items[j]);
      }
      return out;
    }
    gauss(mu = 0, sigma = 1) {
      let z = this.spare;
      this.spare = null;
      if (z === null) {
        const angle = this.random() * 2 * Math.PI;
        const radius = Math.sqrt(-2 * Math.log(1 - this.random()));
        z = Math.cos(angle) * radius;
        this.spare = Math.sin(angle) * radius;
      }
      return mu + z * sigma;
    }
  },
);
const shared = new Random();
export const seed = (value = null) => shared.seed(value);
export const random = () => shared.random();
export const getrandbits = (k) => shared.getrandbits(k);
export const uniform = (a, b) => shared.uniform(a, b);
export const randint = (a, b) => shared.randint(a, b);
export const randrange = (...args) => shared.randrange(...args);
export const choice = (items) => shared.choice(items);
export const choices = (...args) => shared.choices(...args);
export const shuffle = (items) => shared.shuffle(items);
export const sample = (...args) => shared.sample(...args);
export const gauss = (mu, sigma) => shared.gauss(mu, sigma);
