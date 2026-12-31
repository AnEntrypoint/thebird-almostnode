import { ValueError } from './core.js';

const origin = performance.now();
export const monotonic = () => (performance.now() - origin) / 1000 + 1;
export const perf_counter = monotonic;
export const monotonic_ns = () => Math.round(monotonic() * 1e9);
export const get_clock_info = (name) => {
  if (!['monotonic', 'perf_counter', 'time', 'process_time', 'thread_time'].includes(name)) throw new ValueError('unknown clock');
  const wall = name === 'time';
  return { implementation: wall ? 'Date.now()' : 'performance.now()', monotonic: !wall, adjustable: wall, resolution: wall ? 1e-3 : 1e-6 };
};
export const perf_counter_ns = monotonic_ns;
export const time = () => Date.now() / 1000;
export const time_ns = () => Date.now() * 1e6;
export const sleep = (seconds) => {
  if (seconds < 0) throw new ValueError('sleep length must be non-negative');
  const until = performance.now() + seconds * 1000;
  if (typeof SharedArrayBuffer !== 'undefined') {
    try {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, seconds * 1000);
      return;
    } catch (error) {
      if (!(error instanceof globalThis.TypeError)) throw error;
    }
  }
  while (performance.now() < until);
};
export const strftime = (format, when) => {
  const d = when ?? new Date();
  const pad = (n, w = 2) => String(n).padStart(w, '0');
  const offset = -d.getTimezoneOffset();
  const parts = { Y: d.getFullYear(), m: pad(d.getMonth() + 1), d: pad(d.getDate()), H: pad(d.getHours()), M: pad(d.getMinutes()), S: pad(d.getSeconds()), y: pad(d.getFullYear() % 100), z: `${offset < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(offset) / 60))}${pad(Math.abs(offset) % 60)}`, '%': '%' };
  return format.replace(/%(.)/g, (whole, key) => (key in parts ? String(parts[key]) : whole));
};
