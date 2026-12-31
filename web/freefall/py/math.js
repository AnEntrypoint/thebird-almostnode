import { OverflowError, ValueError, iter } from './core.js';

export const nextafter = (x, toward) => {
  if (Number.isNaN(x) || Number.isNaN(toward)) return NaN;
  if (x === toward) return toward;
  if (x === 0) return toward > 0 ? Number.MIN_VALUE : -Number.MIN_VALUE;
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  view.setBigInt64(0, view.getBigInt64(0) + (toward > x === x > 0 ? 1n : -1n));
  return view.getFloat64(0);
};
export const inf = Infinity;
export const nan = NaN;
export const pi = Math.PI;
export const isfinite = Number.isFinite;
export const isnan = Number.isNaN;
export const isinf = (x) => x === Infinity || x === -Infinity;
const whole = (f) => (x) => {
  if (Number.isNaN(x)) throw new ValueError('cannot convert float NaN to integer');
  if (!Number.isFinite(x)) throw new OverflowError('cannot convert float infinity to integer');
  return f(x) + 0;
};
export const ceil = whole(Math.ceil);
export const floor = whole(Math.floor);
export const trunc = whole(Math.trunc);
export const sqrt = (x) => {
  if (x < 0) throw new ValueError('math domain error');
  return Math.sqrt(x);
};
export const log = (x, base) => {
  if (x <= 0) throw new ValueError('math domain error');
  return base === undefined ? Math.log(x) : Math.log(x) / Math.log(base);
};
export const log10 = (x) => {
  if (x <= 0) throw new ValueError('math domain error');
  return Math.log10(x);
};
export const log2 = (x) => Math.log2(x);
export const exp = Math.exp;
export const pow = Math.pow;
export const fabs = Math.abs;
export const hypot = Math.hypot;
export const atan2 = Math.atan2;
export const cos = Math.cos;
export const sin = Math.sin;
export const radians = (d) => (d * Math.PI) / 180;
export const degrees = (r) => (r * 180) / Math.PI;
export const copysign = (x, y) => (y < 0 || Object.is(y, -0) ? -Math.abs(x) : Math.abs(x));
export const sumprod = (a, b) => {
  const left = [...iter(a)];
  const right = [...iter(b)];
  if (left.length !== right.length) throw new ValueError('Inputs are not the same length');
  return left.reduce((total, v, i) => total + v * right[i], 0);
};
export const isclose = (a, b, rel_tol = 1e-9, abs_tol = 0) => Math.abs(a - b) <= Math.max(rel_tol * Math.max(Math.abs(a), Math.abs(b)), abs_tol);
