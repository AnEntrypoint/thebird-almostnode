import { builtinModules } from './engine/index.js';
import { extendUtil } from './node-util.js';
import { FS_CONSTANTS } from './node-fs-values.js';

const SIGNALS = { SIGHUP: 1, SIGINT: 2, SIGQUIT: 3, SIGILL: 4, SIGTRAP: 5, SIGABRT: 6, SIGBUS: 7, SIGFPE: 8, SIGKILL: 9, SIGUSR1: 10, SIGSEGV: 11, SIGUSR2: 12, SIGPIPE: 13, SIGALRM: 14, SIGTERM: 15, SIGCHLD: 17, SIGCONT: 18, SIGSTOP: 19, SIGTSTP: 20, SIGTTIN: 21, SIGTTOU: 22, SIGWINCH: 28 };

const collect = (stream) => new Promise((resolve, reject) => {
  const chunks = [];
  stream.on('data', (chunk) => chunks.push(chunk));
  stream.on('end', () => resolve(chunks));
  stream.on('error', reject);
});

const toBytes = (chunks) => {
  const parts = chunks.map((chunk) => (typeof chunk === 'string' ? new TextEncoder().encode(chunk) : chunk));
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.byteLength, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
};

const consumers = () => {
  const text = async (stream) => new TextDecoder().decode(toBytes(await collect(stream)));
  return {
    text,
    json: async (stream) => JSON.parse(await text(stream)),
    buffer: async (stream) => globalThis.Buffer.from(toBytes(await collect(stream))),
    arrayBuffer: async (stream) => toBytes(await collect(stream)).buffer,
    blob: async (stream) => new Blob([toBytes(await collect(stream))]),
  };
};

const webStreams = () => ({
  ReadableStream: globalThis.ReadableStream,
  ReadableStreamDefaultReader: globalThis.ReadableStreamDefaultReader,
  WritableStream: globalThis.WritableStream,
  WritableStreamDefaultWriter: globalThis.WritableStreamDefaultWriter,
  TransformStream: globalThis.TransformStream,
  ByteLengthQueuingStrategy: globalThis.ByteLengthQueuingStrategy,
  CountQueuingStrategy: globalThis.CountQueuingStrategy,
  TextEncoderStream: globalThis.TextEncoderStream,
  TextDecoderStream: globalThis.TextDecoderStream,
  CompressionStream: globalThis.CompressionStream,
  DecompressionStream: globalThis.DecompressionStream,
});


const BASE = 36;
const T_MIN = 1;
const T_MAX = 26;
const SKEW = 38;
const DAMP = 700;
const INITIAL_BIAS = 72;
const INITIAL_N = 128;

const adapt = (delta, numPoints, firstTime) => {
  let k = 0;
  delta = firstTime ? Math.floor(delta / DAMP) : delta >> 1;
  delta += Math.floor(delta / numPoints);
  for (; delta > ((BASE - T_MIN) * T_MAX) >> 1; k += BASE) delta = Math.floor(delta / (BASE - T_MIN));
  return Math.floor(k + ((BASE - T_MIN + 1) * delta) / (delta + SKEW));
};

const digitToBasic = (digit) => digit + 22 + 75 * (digit < 26);

const ucs2decode = (string) => {
  const output = [];
  for (let index = 0; index < string.length;) {
    const value = string.charCodeAt(index++);
    if (value >= 0xd800 && value <= 0xdbff && index < string.length) {
      const extra = string.charCodeAt(index++);
      if ((extra & 0xfc00) === 0xdc00) output.push(((value & 0x3ff) << 10) + (extra & 0x3ff) + 0x10000);
      else {
        output.push(value);
        index--;
      }
    } else output.push(value);
  }
  return output;
};

const punycodeEncode = (input) => {
  const codes = ucs2decode(input);
  const output = [];
  let n = INITIAL_N;
  let delta = 0;
  let bias = INITIAL_BIAS;
  for (const code of codes) if (code < 0x80) output.push(String.fromCharCode(code));
  const basicLength = output.length;
  let handled = basicLength;
  if (basicLength) output.push('-');
  while (handled < codes.length) {
    let m = 0x7fffffff;
    for (const code of codes) if (code >= n && code < m) m = code;
    delta += (m - n) * (handled + 1);
    n = m;
    for (const code of codes) {
      if (code < n) delta++;
      if (code === n) {
        let q = delta;
        for (let k = BASE; ; k += BASE) {
          const t = k <= bias ? T_MIN : k >= bias + T_MAX ? T_MAX : k - bias;
          if (q < t) break;
          output.push(String.fromCharCode(digitToBasic(t + ((q - t) % (BASE - t)))));
          q = Math.floor((q - t) / (BASE - t));
        }
        output.push(String.fromCharCode(digitToBasic(q)));
        bias = adapt(delta, handled + 1, handled === basicLength);
        delta = 0;
        handled++;
      }
    }
    delta++;
    n++;
  }
  return output.join('');
};

const basicToDigit = (code) => (code >= 0x30 && code < 0x3a ? 26 + (code - 0x30) : code >= 0x41 && code < 0x5b ? code - 0x41 : code >= 0x61 && code < 0x7b ? code - 0x61 : BASE);

const punycodeDecode = (input) => {
  const output = [];
  let basic = input.lastIndexOf('-');
  if (basic < 0) basic = 0;
  for (let j = 0; j < basic; ++j) output.push(input.charCodeAt(j));
  let n = INITIAL_N;
  let i = 0;
  let bias = INITIAL_BIAS;
  for (let index = basic > 0 ? basic + 1 : 0; index < input.length;) {
    const oldi = i;
    for (let w = 1, k = BASE; ; k += BASE) {
      if (index >= input.length) throw new RangeError('Invalid input');
      const digit = basicToDigit(input.charCodeAt(index++));
      if (digit >= BASE) throw new RangeError('Invalid input');
      i += digit * w;
      const t = k <= bias ? T_MIN : k >= bias + T_MAX ? T_MAX : k - bias;
      if (digit < t) break;
      w *= BASE - t;
    }
    const out = output.length + 1;
    bias = adapt(i - oldi, out, oldi === 0);
    n += Math.floor(i / out);
    i %= out;
    output.splice(i++, 0, n);
  }
  return String.fromCodePoint(...output);
};

const mapLabels = (domain, fn) => {
  const parts = domain.split('@');
  let prefix = '';
  if (parts.length > 1) {
    prefix = `${parts[0]}@`;
    domain = parts[1];
  }
  return prefix + domain.replace(/[。．｡]/g, '.').split('.').map(fn).join('.');
};

const punycode = {
  version: '2.1.0',
  ucs2: { decode: ucs2decode, encode: (codes) => String.fromCodePoint(...codes) },
  encode: punycodeEncode,
  decode: punycodeDecode,
  toASCII: (domain) => mapLabels(domain, (label) => (/[^\0-\x7f]/.test(label) ? `xn--${punycodeEncode(label)}` : label)),
  toUnicode: (domain) => mapLabels(domain, (label) => (label.startsWith('xn--') ? punycodeDecode(label.slice(4).toLowerCase()) : label)),
};

let installed = false;

export const installBuiltins = () => {
  if (installed) return;
  installed = true;
  const assert = builtinModules.assert;
  const define = (id, value) => {
    if (!builtinModules[id]) builtinModules[id] = value;
  };
  define('assert/strict', assert.strict ?? assert);
  define('constants', { ...FS_CONSTANTS, ...SIGNALS, ...builtinModules.os?.constants?.signals });
  define('dns/promises', builtinModules.dns?.promises);
  define('readline/promises', builtinModules.readline?.promises ? { ...builtinModules.readline, ...builtinModules.readline.promises } : undefined);
  define('stream/promises', builtinModules.stream?.promises);
  define('stream/web', webStreams());
  define('stream/consumers', consumers());
  if (builtinModules.util && !builtinModules.util.styleText) builtinModules.util = extendUtil(builtinModules.util, assert);
  define('sys', builtinModules.util);
  define('punycode', punycode);
  const workerThreads = builtinModules.worker_threads;
  if (workerThreads && !workerThreads.markAsUncloneable) {
    builtinModules.worker_threads = { ...workerThreads, markAsUncloneable: () => {}, markAsUntransferable: () => {}, isMarkedAsUntransferable: () => false };
  }
  const tls = builtinModules.tls;
  if (tls?.TLSSocket && !('_handle' in tls.TLSSocket.prototype)) {
    const slot = Symbol('handle');
    class JSStreamSocket {}
    Object.defineProperty(tls.TLSSocket.prototype, '_handle', { configurable: true, get() { return this[slot] ?? { _parentWrap: { constructor: JSStreamSocket } }; }, set(value) { this[slot] = value; } });
  }
  define('repl', { start: () => { throw new Error('repl is not available in the page'); }, REPLServer: class REPLServer {}, builtinModules: [] });
};
