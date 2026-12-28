import base from 'unenv:util';

export * from 'unenv:util';

export const inspect = (value, options) => {
  if (typeof value === 'string') return `'${value}'`;
  if (value instanceof Error) return value.stack ?? String(value);
  const seen = new WeakSet();
  return JSON.stringify(value, (_key, each) => {
    if (typeof each === 'bigint') return `${each}n`;
    if (typeof each === 'function') return `[Function ${each.name}]`;
    if (each === null || typeof each !== 'object') return each;
    if (seen.has(each)) return '[Circular]';
    seen.add(each);
    return each instanceof Map ? Object.fromEntries(each) : each instanceof Set ? [...each] : each;
  }, options?.breakLength === Infinity ? 0 : 2) ?? String(value);
};
inspect.custom = Symbol.for('nodejs.util.inspect.custom');
export const format = (first, ...rest) => {
  const values = [...rest];
  const head = typeof first === 'string' ? first.replace(/%[sdifjoOc%]/g, (token) => {
    if (token === '%%') return '%';
    if (!values.length) return token;
    const value = values.shift();
    if (token === '%c') return '';
    if (token === '%d' || token === '%i' || token === '%f') return String(Number(value));
    return typeof value === 'string' ? value : inspect(value);
  }) : inspect(first);
  return [head, ...values.map((value) => (typeof value === 'string' ? value : inspect(value)))].join(' ');
};
export const formatWithOptions = (_options, ...args) => format(...args);
export const isDeepStrictEqual = (left, right) => {
  if (Object.is(left, right)) return true;
  if (typeof left !== 'object' || typeof right !== 'object' || left === null || right === null) return false;
  if (Object.getPrototypeOf(left) !== Object.getPrototypeOf(right)) return false;
  if (left instanceof Date) return left.getTime() === right.getTime();
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => Object.hasOwn(right, key) && isDeepStrictEqual(left[key], right[key]));
};
const ANSI = /\u001b(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007\u001b]*(?:\u0007|\u001b\\)|[@-_])/g;
export const stripVTControlCharacters = (text) => text.replace(ANSI, '');
export const styleText = (_format, text) => text;
export default { ...base, inspect, format, formatWithOptions, isDeepStrictEqual, stripVTControlCharacters, styleText };
