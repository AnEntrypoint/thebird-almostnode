import { argTypeError, codedError, integerArg, rangeError } from '../../arg-errors.js';
import { ioScope, nextTick, soon } from './io-scope.js';
import { Buffer } from './stream.js';
import Stream from './stream.js';
import { BrotliHandle } from './zlib-brotli.js';
import { constants } from './zlib-constants.js';
import { ZlibHandle, crc32Of } from './zlib-handles.js';

const { Transform, finished } = Stream;
const { Z_NO_FLUSH, Z_PARTIAL_FLUSH, Z_SYNC_FLUSH, Z_FULL_FLUSH, Z_FINISH, Z_BLOCK, Z_MIN_CHUNK, Z_MIN_WINDOWBITS, Z_MAX_WINDOWBITS, Z_DEFAULT_WINDOWBITS, Z_MIN_LEVEL, Z_MAX_LEVEL, Z_DEFAULT_COMPRESSION, Z_MIN_MEMLEVEL, Z_MAX_MEMLEVEL, Z_DEFAULT_MEMLEVEL, Z_DEFAULT_STRATEGY, Z_FIXED, Z_DEFAULT_CHUNK, DEFLATE, INFLATE, GZIP, GUNZIP, DEFLATERAW, INFLATERAW, UNZIP, BROTLI_DECODE, BROTLI_ENCODE, BROTLI_OPERATION_PROCESS, BROTLI_OPERATION_FLUSH, BROTLI_OPERATION_FINISH, BROTLI_OPERATION_EMIT_METADATA } = constants;

const MAX_OUTPUT = Number.MAX_SAFE_INTEGER;
const UINT32_MAX = 2 ** 32 - 1;
const BINARY = 'an instance of Buffer, TypedArray, DataView, or ArrayBuffer';
const kFlushFlag = Symbol('kFlushFlag');
const kError = Symbol('kError');
const kOwner = Symbol('owner');
const CODE_NAMES = ['Z_OK', 'Z_STREAM_END', 'Z_NEED_DICT', 'Z_ERRNO', 'Z_STREAM_ERROR', 'Z_DATA_ERROR', 'Z_MEM_ERROR', 'Z_BUF_ERROR', 'Z_VERSION_ERROR'];

export const codes = Object.freeze(Object.fromEntries([...CODE_NAMES.map((name) => [name, constants[name]]), ...CODE_NAMES.map((name) => [constants[name], name])]));

const finite = (value, name) => {
  if (value === undefined) return false;
  if (Number.isFinite(value)) return true;
  if (Number.isNaN(value)) return false;
  if (typeof value !== 'number') throw argTypeError(name, 'of type number', value);
  throw rangeError(name, 'a finite number', value);
};

const within = (value, name, low, high, fallback) => {
  if (!finite(value, name)) return fallback;
  if (value < low || value > high) throw rangeError(name, `>= ${low} and <= ${high}`, value);
  return value;
};

const isShared = (value) => typeof SharedArrayBuffer === 'function' && value instanceof SharedArrayBuffer;
const isAnyArrayBuffer = (value) => value instanceof ArrayBuffer || isShared(value);

const binaryOption = (value, name) => {
  if (value === undefined || ArrayBuffer.isView(value)) return value;
  if (isAnyArrayBuffer(value)) return Buffer.from(value);
  throw argTypeError(name, BINARY, value);
};

const bytesOf = (value) => (value instanceof Uint8Array ? value : new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
const tooLarge = (limit) => codedError(RangeError, 'ERR_BUFFER_TOO_LARGE', `Cannot create a Buffer larger than ${limit} bytes`);
const trailingJunk = () => codedError(TypeError, 'ERR_TRAILING_JUNK_AFTER_STREAM_END', 'Trailing junk found after the end of the compressed stream');
const closeHandle = (engine) => {
  engine._handle?.close();
  engine._handle = null;
};

const ZLIB_FLUSHES = { flush: Z_NO_FLUSH, finishFlush: Z_FINISH, fullFlush: Z_FULL_FLUSH, bounds: [Z_NO_FLUSH, Z_BLOCK] };
const BROTLI_FLUSHES = { flush: BROTLI_OPERATION_PROCESS, finishFlush: BROTLI_OPERATION_FINISH, fullFlush: BROTLI_OPERATION_FLUSH, bounds: [BROTLI_OPERATION_PROCESS, BROTLI_OPERATION_EMIT_METADATA] };

const FLUSH_ORDER = [Z_NO_FLUSH, Z_BLOCK, Z_PARTIAL_FLUSH, Z_SYNC_FLUSH, Z_FULL_FLUSH, Z_FINISH];
const strongerFlush = (one, other) => (FLUSH_ORDER.indexOf(one) > FLUSH_ORDER.indexOf(other) ? one : other);
const FLUSH_CHUNKS = FLUSH_ORDER.map((_, flag) => Object.assign(Buffer.from(new ArrayBuffer(0)), { [kFlushFlag]: flag }));

function ZlibBase(given, handle, { flush: plainFlush, finishFlush: plainFinish, fullFlush, bounds }) {
  let opts = given;
  let chunkSize = Z_DEFAULT_CHUNK;
  let maxOutputLength = MAX_OUTPUT;
  let flush = plainFlush;
  let finishFlush = plainFinish;
  if (opts) {
    chunkSize = opts.chunkSize;
    if (!finite(chunkSize, 'options.chunkSize')) chunkSize = Z_DEFAULT_CHUNK;
    else if (chunkSize < Z_MIN_CHUNK) throw rangeError('options.chunkSize', `>= ${Z_MIN_CHUNK}`, chunkSize);
    flush = within(opts.flush, 'options.flush', ...bounds, flush);
    finishFlush = within(opts.finishFlush, 'options.finishFlush', ...bounds, finishFlush);
    maxOutputLength = within(opts.maxOutputLength, 'options.maxOutputLength', 1, MAX_OUTPUT, MAX_OUTPUT);
    if (opts.rejectGarbageAfterEnd !== undefined && typeof opts.rejectGarbageAfterEnd !== 'boolean') throw argTypeError('options.rejectGarbageAfterEnd', 'of type boolean', opts.rejectGarbageAfterEnd);
    if (opts.encoding || opts.objectMode || opts.writableObjectMode || opts.decodeStrings === false) opts = { ...opts, encoding: null, objectMode: false, writableObjectMode: false, decodeStrings: true };
  }
  Transform.call(this, { autoDestroy: true, ...opts });
  this[kError] = null;
  this.bytesWritten = 0;
  this._handle = handle;
  handle[kOwner] = this;
  this._outBuffer = Buffer.allocUnsafe(chunkSize);
  this._outOffset = 0;
  this._chunkSize = chunkSize;
  this._defaultFlushFlag = flush;
  this._finishFlushFlag = finishFlush;
  this._defaultFullFlushFlag = fullFlush;
  this._flushBounds = bounds;
  this._info = opts?.info;
  this._maxOutputLength = maxOutputLength;
  this._rejectGarbageAfterEnd = opts?.rejectGarbageAfterEnd === true;
}
Object.setPrototypeOf(ZlibBase.prototype, Transform.prototype);
Object.setPrototypeOf(ZlibBase, Transform);

const fail = (engine, { message, errno, code }) => {
  const error = Object.assign(new Error(message), { errno, code });
  engine.destroy(error);
  engine[kError] = error;
  return error;
};

const startWrite = (engine, handle) => {
  const release = ioScope().hold();
  const scope = ioScope();
  const finish = (problem) => soon(() => {
    release();
    scope.run(() => {
      if (engine._handle !== handle && !engine.destroyed) return;
      if (problem) fail(engine, problem);
      else afterWrite(engine, handle);
    });
  });
  const work = () => {
    if (engine._handle !== handle) return finish(null);
    return finish(handle.run(handle.flushFlag, handle.buffer, handle.inOff, handle.availInBefore, engine._outBuffer, engine._outOffset, handle.availOutBefore));
  };
  const preparing = handle.prepare();
  if (preparing) preparing.then(work, (error) => finish({ message: error.message, errno: -4, code: 'Z_MEM_ERROR' }));
  else work();
};

const afterWrite = (engine, handle) => {
  if (engine.destroyed) {
    handle.buffer = null;
    handle.cb();
    return;
  }
  const [availOutAfter, availInAfter] = engine._writeState;
  const used = handle.availInBefore - availInAfter;
  engine.bytesWritten += used;
  const have = handle.availOutBefore - availOutAfter;
  let full = false;
  if (have > 0) {
    const out = engine._outBuffer.subarray(engine._outOffset, engine._outOffset + have);
    engine._outOffset += have;
    full = !engine.push(out);
  }
  if (engine.destroyed) {
    handle.cb();
    return;
  }
  if (availOutAfter === 0 || engine._outOffset >= engine._chunkSize) {
    handle.availOutBefore = engine._chunkSize;
    engine._outOffset = 0;
    engine._outBuffer = Buffer.allocUnsafe(engine._chunkSize);
  }
  if (availOutAfter === 0) {
    handle.inOff += used;
    handle.availInBefore = availInAfter;
    if (!full) {
      startWrite(engine, handle);
      return;
    }
    const read = engine._read;
    engine._read = (size) => {
      engine._read = read;
      startWrite(engine, handle);
      engine._read(size);
    };
    return;
  }
  if (availInAfter > 0) {
    if (engine._rejectGarbageAfterEnd) {
      const error = trailingJunk();
      engine.destroy(error);
      handle.cb(error);
      return;
    }
    engine.push(null);
  }
  handle.buffer = null;
  handle.cb();
};

const processChunk = (engine, chunk, flushFlag, callback) => {
  const handle = engine._handle;
  if (!handle) {
    nextTick(callback);
    return;
  }
  Object.assign(handle, { buffer: chunk, cb: callback, availOutBefore: engine._chunkSize - engine._outOffset, availInBefore: chunk.byteLength, inOff: 0, flushFlag });
  startWrite(engine, handle);
};

const processChunkSync = (engine, chunk, flushFlag) => {
  const handle = engine._handle;
  const { _chunkSize: chunkSize, _writeState: state } = engine;
  const buffers = [];
  let availIn = chunk.byteLength;
  let availOut = chunkSize - engine._outOffset;
  let inOff = 0;
  let total = 0;
  let output = engine._outBuffer;
  let offset = engine._outOffset;
  engine.on('error', () => {});
  handle.prepareSync();
  for (;;) {
    const problem = handle.run(flushFlag, chunk, inOff, availIn, output, offset, availOut);
    if (problem) throw fail(engine, problem);
    const [availOutAfter, availInAfter] = state;
    const have = availOut - availOutAfter;
    if (have > 0) {
      buffers.push(output.subarray(offset, offset + have));
      offset += have;
      total += have;
      if (total > engine._maxOutputLength) {
        closeHandle(engine);
        throw tooLarge(engine._maxOutputLength);
      }
    }
    if (availOutAfter === 0 || offset >= chunkSize) {
      availOut = chunkSize;
      offset = 0;
      output = Buffer.allocUnsafe(chunkSize);
    } else availOut = availOutAfter;
    inOff += availIn - availInAfter;
    availIn = availInAfter;
    if (availOutAfter !== 0) break;
  }
  if (availIn > 0 && engine._rejectGarbageAfterEnd) {
    closeHandle(engine);
    throw trailingJunk();
  }
  engine.bytesWritten = inOff;
  closeHandle(engine);
  return buffers.length === 1 ? buffers[0] : Buffer.concat(buffers, total);
};

Object.defineProperty(ZlibBase.prototype, '_closed', { configurable: true, enumerable: true, get() { return !this._handle; } });

Object.assign(ZlibBase.prototype, {
  reset() {
    if (!this._handle) throw codedError(Error, 'ERR_INTERNAL_ASSERTION', 'zlib binding closed');
    return this._handle.reset();
  },
  _flush(callback) {
    this._transform(Buffer.alloc(0), '', callback);
  },
  _final(callback) {
    callback();
  },
  flush(kind, callback) {
    let flag = kind;
    let done = callback;
    if (typeof flag === 'function' || (flag === undefined && !done)) {
      done = flag;
      flag = this._defaultFullFlushFlag;
    }
    flag = within(flag, 'kind', ...this._flushBounds, this._defaultFullFlushFlag);
    if (this.writableFinished) {
      if (done) nextTick(done);
    } else if (this.writableEnded) {
      if (done) this.once('end', done);
    } else this.write(FLUSH_CHUNKS[flag], '', done);
  },
  close(callback) {
    if (callback) finished(this, callback);
    this.destroy();
  },
  _destroy(error, callback) {
    closeHandle(this);
    callback(error);
  },
  _transform(chunk, encoding, callback) {
    let flag = typeof chunk[kFlushFlag] === 'number' ? chunk[kFlushFlag] : this._defaultFlushFlag;
    if (this.writableEnded && this.writableLength === chunk.byteLength) flag = strongerFlush(flag, this._finishFlushFlag);
    processChunk(this, chunk, flag, callback);
  },
  _processChunk(chunk, flag, callback) {
    if (typeof callback === 'function') return processChunk(this, chunk, flag, callback);
    return processChunkSync(this, chunk, flag);
  },
});

function Zlib(opts, mode) {
  let windowBits = Z_DEFAULT_WINDOWBITS;
  let level = Z_DEFAULT_COMPRESSION;
  let memLevel = Z_DEFAULT_MEMLEVEL;
  let strategy = Z_DEFAULT_STRATEGY;
  let dictionary;
  if (opts) {
    if ((opts.windowBits === undefined || opts.windowBits === null || opts.windowBits === 0) && (mode === INFLATE || mode === GUNZIP || mode === UNZIP)) windowBits = 0;
    else windowBits = within(opts.windowBits, 'options.windowBits', Z_MIN_WINDOWBITS + (mode === GZIP ? 1 : 0), Z_MAX_WINDOWBITS, Z_DEFAULT_WINDOWBITS);
    level = within(opts.level, 'options.level', Z_MIN_LEVEL, Z_MAX_LEVEL, Z_DEFAULT_COMPRESSION);
    memLevel = within(opts.memLevel, 'options.memLevel', Z_MIN_MEMLEVEL, Z_MAX_MEMLEVEL, Z_DEFAULT_MEMLEVEL);
    strategy = within(opts.strategy, 'options.strategy', Z_DEFAULT_STRATEGY, Z_FIXED, Z_DEFAULT_STRATEGY);
    dictionary = binaryOption(opts.dictionary, 'options.dictionary');
  }
  this._writeState = new Uint32Array(2);
  const handle = new ZlibHandle(mode, { windowBits, level, memLevel, strategy, dictionary: dictionary && bytesOf(dictionary) }, this._writeState);
  ZlibBase.call(this, opts, handle, ZLIB_FLUSHES);
  this._level = level;
  this._strategy = strategy;
  this._mode = mode;
}
Object.setPrototypeOf(Zlib.prototype, ZlibBase.prototype);
Object.setPrototypeOf(Zlib, ZlibBase);

Zlib.prototype.params = function params(level, strategy, callback) {
  within(level, 'level', Z_MIN_LEVEL, Z_MAX_LEVEL);
  within(strategy, 'strategy', Z_DEFAULT_STRATEGY, Z_FIXED);
  if (this._level === level && this._strategy === strategy) {
    nextTick(callback);
    return;
  }
  this.flush(Z_SYNC_FLUSH, (error) => {
    if (!error && !this.destroyed && this._handle) {
      this._handle.params(level, strategy);
      this._level = level;
      this._strategy = strategy;
    }
    callback?.(error);
  });
};

const MAX_BROTLI_PARAM = Math.max(...Object.entries(constants).map(([name, value]) => (name.startsWith('BROTLI_PARAM_') ? value : 0)));

function Brotli(opts, mode) {
  const params = new Uint32Array(MAX_BROTLI_PARAM + 1).fill(UINT32_MAX);
  for (const name of Object.keys(opts?.params ?? {})) {
    const key = Number(name);
    if (Number.isNaN(key) || key < 0 || key > MAX_BROTLI_PARAM || params[key] !== UINT32_MAX) throw codedError(RangeError, 'ERR_BROTLI_INVALID_PARAM', `${name} is not a valid Brotli parameter`);
    const value = opts.params[name];
    if (typeof value !== 'number' && typeof value !== 'boolean') throw argTypeError('options.params[key]', 'of type number', value);
    params[key] = value;
  }
  binaryOption(opts?.dictionary, 'options.dictionary');
  this._writeState = new Uint32Array(2);
  ZlibBase.call(this, opts, new BrotliHandle(mode, params, this._writeState), BROTLI_FLUSHES);
}
Object.setPrototypeOf(Brotli.prototype, Zlib.prototype);
Object.setPrototypeOf(Brotli, Zlib);

const warned = new WeakSet();
const instantiated = (Class, opts) => {
  const { process } = globalThis;
  if (process?.emitWarning && !warned.has(process)) {
    warned.add(process);
    process.emitWarning(`Instantiating ${Class.name} without the 'new' keyword has been deprecated.`, 'DeprecationWarning', 'DEP0184');
  }
  return new Class(opts);
};

const engineClass = (name, Base, mode, adjust = (opts) => opts) => {
  const Class = { [name]: function (opts) {
    if (!(this instanceof Class)) return instantiated(Class, opts);
    Base.call(this, adjust(opts), mode);
  } }[name];
  Object.setPrototypeOf(Class.prototype, Base.prototype);
  Object.setPrototypeOf(Class, Base);
  return Class;
};

export const Deflate = engineClass('Deflate', Zlib, DEFLATE);
export const Inflate = engineClass('Inflate', Zlib, INFLATE);
export const Gzip = engineClass('Gzip', Zlib, GZIP);
export const Gunzip = engineClass('Gunzip', Zlib, GUNZIP);
export const DeflateRaw = engineClass('DeflateRaw', Zlib, DEFLATERAW, (opts) => {
  if (opts && opts.windowBits === 8) opts.windowBits = 9;
  return opts;
});
export const InflateRaw = engineClass('InflateRaw', Zlib, INFLATERAW);
export const Unzip = engineClass('Unzip', Zlib, UNZIP);
export const BrotliCompress = engineClass('BrotliCompress', Brotli, BROTLI_ENCODE);
export const BrotliDecompress = engineClass('BrotliDecompress', Brotli, BROTLI_DECODE);

const noZstd = () => {
  throw codedError(Error, 'ERR_FEATURE_UNAVAILABLE_ON_PLATFORM', 'zstd is not available in the page; use gzip, deflate or brotli');
};
export class ZstdCompress {
  constructor() {
    noZstd();
  }
}
export class ZstdDecompress {
  constructor() {
    noZstd();
  }
}

function onData(chunk) {
  this.buffers.push(chunk);
  this.nread += chunk.length;
  if (this.nread <= this._maxOutputLength) return;
  this.close();
  this.removeAllListeners('end');
  this.cb(tooLarge(this._maxOutputLength));
}

function onError(error) {
  this.removeAllListeners('end');
  this.cb(error);
}

function onEnd() {
  const buffer = this.buffers.length === 1 ? this.buffers[0] : Buffer.concat(this.buffers, this.nread);
  this.close();
  this.cb(null, this._info ? { buffer, engine: this } : buffer);
}

const whole = (engine, given, callback) => {
  if (typeof callback !== 'function') throw argTypeError('callback', 'of type function', callback);
  let buffer = given;
  if (ArrayBuffer.isView(buffer) && !(buffer instanceof Uint8Array)) buffer = Buffer.from(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  else if (isAnyArrayBuffer(buffer)) buffer = Buffer.from(buffer);
  Object.assign(engine, { buffers: [], nread: 0, cb: callback });
  engine.on('data', onData);
  engine.on('error', onError);
  engine.on('end', onEnd);
  engine.end(buffer);
};

const wholeSync = (engine, given) => {
  let input = given;
  if (typeof input === 'string' || isAnyArrayBuffer(input)) input = Buffer.from(input);
  else if (!ArrayBuffer.isView(input)) throw argTypeError('buffer', 'of type string or an instance of Buffer, TypedArray, DataView, or ArrayBuffer', input);
  const buffer = processChunkSync(engine, bytesOf(input), engine._finishFlushFlag);
  return engine._info ? { buffer, engine } : buffer;
};

const inOneStep = (Class) => function asyncBufferWrapper(buffer, opts, callback) {
  if (typeof opts === 'function') return whole(new Class({}), buffer, opts);
  return whole(new Class(opts), buffer, callback);
};
const inOneStepSync = (Class) => function syncBufferWrapper(buffer, opts) {
  return wholeSync(new Class(opts), buffer);
};
const factory = (Class) => ({ [`create${Class.name}`]: function (options) {
  return new Class(options);
} })[`create${Class.name}`];

export const crc32 = (data, value = 0) => {
  if (typeof data !== 'string' && !ArrayBuffer.isView(data)) throw argTypeError('data', 'of type string or an instance of Buffer, TypedArray, or DataView', data);
  integerArg(value, 'value', 0, UINT32_MAX);
  return crc32Of(typeof data === 'string' ? Buffer.from(data) : bytesOf(data), value + 0);
};

export const deflate = inOneStep(Deflate);
export const deflateSync = inOneStepSync(Deflate);
export const gzip = inOneStep(Gzip);
export const gzipSync = inOneStepSync(Gzip);
export const deflateRaw = inOneStep(DeflateRaw);
export const deflateRawSync = inOneStepSync(DeflateRaw);
export const unzip = inOneStep(Unzip);
export const unzipSync = inOneStepSync(Unzip);
export const inflate = inOneStep(Inflate);
export const inflateSync = inOneStepSync(Inflate);
export const gunzip = inOneStep(Gunzip);
export const gunzipSync = inOneStepSync(Gunzip);
export const inflateRaw = inOneStep(InflateRaw);
export const inflateRawSync = inOneStepSync(InflateRaw);
export const brotliCompress = inOneStep(BrotliCompress);
export const brotliCompressSync = inOneStepSync(BrotliCompress);
export const brotliDecompress = inOneStep(BrotliDecompress);
export const brotliDecompressSync = inOneStepSync(BrotliDecompress);
export const zstdCompress = inOneStep(ZstdCompress);
export const zstdCompressSync = inOneStepSync(ZstdCompress);
export const zstdDecompress = inOneStep(ZstdDecompress);
export const zstdDecompressSync = inOneStepSync(ZstdDecompress);
export { constants };

const CLASSES = { Deflate, Inflate, Gzip, Gunzip, DeflateRaw, InflateRaw, Unzip, BrotliCompress, BrotliDecompress, ZstdCompress, ZstdDecompress };
const module = {
  crc32,
  ...CLASSES,
  deflate,
  deflateSync,
  gzip,
  gzipSync,
  deflateRaw,
  deflateRawSync,
  unzip,
  unzipSync,
  inflate,
  inflateSync,
  gunzip,
  gunzipSync,
  inflateRaw,
  inflateRawSync,
  brotliCompress,
  brotliCompressSync,
  brotliDecompress,
  brotliDecompressSync,
  zstdCompress,
  zstdCompressSync,
  zstdDecompress,
  zstdDecompressSync,
};
for (const Class of [Deflate, Inflate, DeflateRaw, InflateRaw, Gzip, Gunzip, Unzip, BrotliCompress, BrotliDecompress, ZstdCompress, ZstdDecompress]) {
  Object.defineProperty(module, `create${Class.name}`, { configurable: true, enumerable: true, value: factory(Class) });
}
Object.defineProperty(module, 'constants', { enumerable: true, value: constants });
Object.defineProperty(module, 'codes', { enumerable: true, value: codes });
for (const [name, value] of Object.entries(constants)) if (!name.startsWith('BROTLI')) Object.defineProperty(module, name, { value });

export default module;
