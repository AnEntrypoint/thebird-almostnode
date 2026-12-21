import { builtinModules } from './engine/index.js';
import { extendUtil } from './node-util.js';
import { umaskSync } from './shims/fs.js';

const SIGNALS = { SIGHUP: 1, SIGINT: 2, SIGQUIT: 3, SIGILL: 4, SIGTRAP: 5, SIGABRT: 6, SIGBUS: 7, SIGFPE: 8, SIGKILL: 9, SIGUSR1: 10, SIGSEGV: 11, SIGUSR2: 12, SIGPIPE: 13, SIGALRM: 14, SIGTERM: 15, SIGCHLD: 17, SIGCONT: 18, SIGSTOP: 19, SIGTSTP: 20, SIGTTIN: 21, SIGTTOU: 22, SIGWINCH: 28 };
const FS = { UV_FS_SYMLINK_DIR: 1, UV_FS_SYMLINK_JUNCTION: 2, O_RDONLY: 0, O_WRONLY: 1, O_RDWR: 2, UV_DIRENT_UNKNOWN: 0, UV_DIRENT_FILE: 1, UV_DIRENT_DIR: 2, UV_DIRENT_LINK: 3, UV_DIRENT_FIFO: 4, UV_DIRENT_SOCKET: 5, UV_DIRENT_CHAR: 6, UV_DIRENT_BLOCK: 7, S_IFMT: 61440, S_IFREG: 32768, S_IFDIR: 16384, S_IFCHR: 8192, S_IFBLK: 24576, S_IFIFO: 4096, S_IFLNK: 40960, S_IFSOCK: 49152, O_CREAT: 64, O_EXCL: 128, UV_FS_O_FILEMAP: 0, O_NOCTTY: 256, O_TRUNC: 512, O_APPEND: 1024, O_DIRECTORY: 65536, O_NOATIME: 262144, O_NOFOLLOW: 131072, O_SYNC: 1052672, O_DSYNC: 4096, O_DIRECT: 16384, O_NONBLOCK: 2048, S_IRWXU: 448, S_IRUSR: 256, S_IWUSR: 128, S_IXUSR: 64, S_IRWXG: 56, S_IRGRP: 32, S_IWGRP: 16, S_IXGRP: 8, S_IRWXO: 7, S_IROTH: 4, S_IWOTH: 2, S_IXOTH: 1, F_OK: 0, R_OK: 4, W_OK: 2, X_OK: 1, UV_FS_COPYFILE_EXCL: 1, COPYFILE_EXCL: 1, UV_FS_COPYFILE_FICLONE: 2, COPYFILE_FICLONE: 2, UV_FS_COPYFILE_FICLONE_FORCE: 4, COPYFILE_FICLONE_FORCE: 4 };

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
  define('constants', { ...FS, ...SIGNALS, ...builtinModules.os?.constants?.signals });
  define('dns/promises', builtinModules.dns?.promises);
  define('readline/promises', builtinModules.readline?.promises ? { ...builtinModules.readline, ...builtinModules.readline.promises } : undefined);
  define('stream/promises', builtinModules.stream?.promises);
  define('stream/web', webStreams());
  define('stream/consumers', consumers());
  if (builtinModules.util && !builtinModules.util.styleText) builtinModules.util = extendUtil(builtinModules.util, assert);
  define('sys', builtinModules.util);
  define('punycode', punycode);
  const zlib = builtinModules.zlib;
  if (zlib && !zlib.createZstdDecompress) {
    const unsupported = () => {
      throw new Error('zstd is not available in the page');
    };
    const { Transform } = builtinModules.stream;
    const codec = (name, run) => {
      const Codec = class extends Transform {
        constructor(options) {
          super(options);
          this.options = options;
          this.parts = [];
        }

        _transform(chunk, encoding, callback) {
          this.parts.push(typeof chunk === 'string' ? globalThis.Buffer.from(chunk, encoding) : chunk);
          callback();
        }

        _flush(callback) {
          try {
            callback(null, run(globalThis.Buffer.concat(this.parts), this.options));
          } catch (error) {
            callback(error);
          }
        }
      };
      Object.defineProperty(Codec, 'name', { value: name });
      return Codec;
    };
    const classes = {
      Gzip: codec('Gzip', zlib.gzipSync),
      Gunzip: codec('Gunzip', zlib.gunzipSync),
      Deflate: codec('Deflate', zlib.deflateSync),
      Inflate: codec('Inflate', zlib.inflateSync),
      DeflateRaw: codec('DeflateRaw', zlib.deflateRawSync),
      InflateRaw: codec('InflateRaw', zlib.inflateRawSync),
      Unzip: codec('Unzip', (data) => (data[0] === 0x1f && data[1] === 0x8b ? zlib.gunzipSync(data) : zlib.inflateSync(data))),
      BrotliCompress: codec('BrotliCompress', zlib.brotliCompressSync),
      BrotliDecompress: codec('BrotliDecompress', zlib.brotliDecompressSync),
    };
    const factories = Object.fromEntries(Object.entries(classes).map(([name, Class]) => [`create${name}`, (options) => new Class(options)]));
    builtinModules.zlib = { ...zlib, ...classes, ...factories, constants: { ZSTD_c_compressionLevel: 100, ZSTD_d_windowLogMax: 100, ...zlib.constants }, createZstdCompress: unsupported, createZstdDecompress: unsupported, zstdCompress: unsupported, zstdDecompress: unsupported, zstdCompressSync: unsupported, zstdDecompressSync: unsupported };
  }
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

const SPOOF = { uid: 1000, gid: 1000 };

const warningsOf = (proc) => {
  let hinted = false;
  const flagged = (flag) => Array.isArray(proc.execArgv) && proc.execArgv.includes(flag);
  const print = (warning) => {
    if (!(warning instanceof Error) || flagged('--no-warnings') || proc.env?.NODE_NO_WARNINGS === '1') return;
    const deprecation = warning.name === 'DeprecationWarning';
    if (deprecation && (proc.noDeprecation || flagged('--no-deprecation'))) return;
    const trace = flagged('--trace-warnings') || (deprecation && (proc.traceDeprecation || flagged('--trace-deprecation')));
    let message = `(node:${proc.pid}) ${warning.code ? `[${warning.code}] ` : ''}${trace && warning.stack ? warning.stack : String(warning)}`;
    if (typeof warning.detail === 'string') message += `\n${warning.detail}`;
    if (!trace && !hinted) {
      message += `\n(Use \`node ${deprecation ? '--trace-deprecation' : '--trace-warnings'} ...\` to show where the warning was created)`;
      hinted = true;
    }
    proc.stderr.write(`${message}\n`);
  };
  proc.on('warning', print);
  return function emitWarning(warning, type, code, ctor) {
    let detail;
    if (type !== null && typeof type === 'object' && !Array.isArray(type)) {
      ctor = type.ctor;
      code = type.code;
      if (typeof type.detail === 'string') detail = type.detail;
      type = type.type || 'Warning';
    } else if (typeof type === 'function') {
      ctor = type;
      code = undefined;
      type = 'Warning';
    }
    if (typeof code === 'function') {
      ctor = code;
      code = undefined;
    }
    if (typeof warning === 'string') {
      const made = new Error(warning);
      made.name = String(type || 'Warning');
      if (code !== undefined) made.code = code;
      if (detail !== undefined) made.detail = detail;
      Error.captureStackTrace?.(made, ctor || emitWarning);
      warning = made;
    } else if (!(warning instanceof Error)) throw invalidArg('warning', warning);
    if (warning.name === 'DeprecationWarning') {
      if (proc.noDeprecation || flagged('--no-deprecation')) return;
      if (proc.throwDeprecation || flagged('--throw-deprecation')) throw warning;
    }
    proc.nextTick(() => proc.emit('warning', warning));
  };
};

const invalidArg = (name, value) => Object.assign(new TypeError(`The "${name}" argument must be of type string or an instance of Error. Received ${value === null ? 'null' : typeof value}`), { code: 'ERR_INVALID_ARG_TYPE' });

export const patchProcess = (proc) => {
  if (!proc.arch) proc.arch = 'x64';
  for (const [name, fd] of [['stdin', 0], ['stdout', 1], ['stderr', 2]]) if (proc[name] && proc[name].fd === undefined) proc[name].fd = fd;
  if (!proc.release) proc.release = { name: 'node', lts: 'Iron' };
  if (!proc.getuid) proc.getuid = () => SPOOF.uid;
  if (!proc.geteuid) proc.geteuid = () => SPOOF.uid;
  if (!proc.getgid) proc.getgid = () => SPOOF.gid;
  if (!proc.getegid) proc.getegid = () => SPOOF.gid;
  if (!proc.umask) proc.umask = (mask) => umaskSync(mask === undefined ? undefined : typeof mask === 'string' ? parseInt(mask, 8) : mask);
  if (!proc.features) proc.features = { inspector: false, debug: false, uv: true, ipv6: true, tls_alpn: true, tls_sni: true, tls_ocsp: false, tls: true, require_module: false, typescript: false };
  if (!proc.constrainedMemory) proc.constrainedMemory = () => 0;
  if (!proc.availableMemory) proc.availableMemory = () => 2 * 1024 * 1024 * 1024;
  if (!proc.config) proc.config = { target_defaults: { cflags: [], default_configuration: 'Release', defines: [], include_dirs: [], libraries: [] }, variables: { napi_build_version: 9, node_module_version: 115, node_prefix: '/usr', node_shared: false, v8_enable_i18n_support: 1, host_arch: 'x64', target_arch: 'x64' } };
  if (!proc.setSourceMapsEnabled) proc.setSourceMapsEnabled = () => {};
  if (!proc.report) proc.report = { getReport: () => ({ header: { glibcVersionRuntime: '2.35' }, sharedObjects: [] }) };
  proc.emitWarning = warningsOf(proc);
};
