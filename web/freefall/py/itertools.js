import { KW, iter, tup } from './core.js';

export const count = (start = 0, step = 1) =>
  (function* () {
    for (let n = start; ; n += step) yield n;
  })();
export const chain = (...sources) =>
  (function* () {
    for (const source of sources) yield* iter(source);
  })();
export const islice = (source, a, b) =>
  (function* () {
    const start = b === undefined ? 0 : a;
    const stop = b === undefined ? a : b;
    let i = 0;
    if (stop === 0) return;
    for (const item of iter(source)) {
      if (i >= start) yield item;
      i++;
      if (stop !== null && i >= stop) return;
    }
  })();
export const product = (...sources) => {
  const repeat = sources.at(-1) instanceof KW ? (sources.pop().o.repeat ?? 1) : 1;
  const pools = sources.map((source) => [...iter(source)]);
  const all = Array.from({ length: repeat }, () => pools).flat();
  return (function* () {
    if (all.some((pool) => !pool.length)) return;
    const at = all.map(() => 0);
    for (;;) {
      yield tup(...all.map((pool, i) => pool[at[i]]));
      let i = all.length - 1;
      while (i >= 0 && ++at[i] === all[i].length) at[i--] = 0;
      if (i < 0) return;
    }
  })();
};
export const zip_longest = (...sources) =>
  (function* () {
    const lists = sources.map((s) => [...iter(s)]);
    for (let i = 0; i < Math.max(0, ...lists.map((l) => l.length)); i++) yield tup(...lists.map((l) => (i < l.length ? l[i] : null)));
  })();
