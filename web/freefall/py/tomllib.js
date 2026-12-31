import { Dict, TypeError, ValueError, cls } from './core.js';
import { parseToml } from '../../vendor/freefall-deps/freefall-deps.js';

export const TOMLDecodeError = cls(class TOMLDecodeError extends ValueError {});
const convert = (value) => {
  if (Array.isArray(value)) return value.map(convert);
  if (value && Object.getPrototypeOf(value) === Object.prototype) return new Dict(Object.entries(value).map(([k, v]) => [k, convert(v)]));
  if (value && Object.getPrototypeOf(value) === null) return new Dict(Object.entries(value).map(([k, v]) => [k, convert(v)]));
  return value;
};
export const loads = (text) => {
  if (typeof text !== 'string') throw new TypeError("Expected str object, not 'bytes'");
  try {
    return convert(parseToml(text));
  } catch (error) {
    throw new TOMLDecodeError(String(error.message ?? error));
  }
};
export const load = (file) => loads(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(file.read()));
