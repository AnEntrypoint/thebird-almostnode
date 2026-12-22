import { argTypeError, codedError } from '../../arg-errors.js';
import { nextTick } from './io-scope.js';
import { isHeaderValue, isToken } from './http-parser.js';
import { Buffer, Readable } from './stream.js';
import Stream from './stream.js';

export const connReset = (message) => codedError(Error, 'ECONNRESET', message);

const BODILESS = new Set([204, 304]);
const SINGLE = new Set(['age', 'authorization', 'content-length', 'content-type', 'etag', 'expires', 'from', 'host', 'if-modified-since', 'if-unmodified-since', 'last-modified', 'location', 'max-forwards', 'proxy-authorization', 'referer', 'retry-after', 'server', 'user-agent']);

const kHeaders = Symbol('kHeaders');
const kDistinct = Symbol('kHeadersDistinct');
const kTrailers = Symbol('kTrailers');
const kTrailersDistinct = Symbol('kTrailersDistinct');

const gathered = (raw, joinAll) => {
  const headers = {};
  for (let i = 0; i < raw.length; i += 2) {
    const name = raw[i].toLowerCase();
    const value = raw[i + 1];
    if (name === 'set-cookie') {
      if (headers[name] === undefined) headers[name] = [value];
      else headers[name].push(value);
    } else if (headers[name] === undefined) headers[name] = value;
    else if (name === 'cookie') headers[name] += `; ${value}`;
    else if (joinAll || !SINGLE.has(name)) headers[name] += `, ${value}`;
  }
  return headers;
};

const distinct = (raw) => {
  const headers = Object.create(null);
  for (let i = 0; i < raw.length; i += 2) (headers[raw[i].toLowerCase()] ??= []).push(raw[i + 1]);
  return headers;
};

export function IncomingMessage(socket) {
  Readable.call(this, { highWaterMark: socket?.readableHighWaterMark });
  this._readableState.readingMore = true;
  Object.assign(this, { socket, httpVersionMajor: null, httpVersionMinor: null, httpVersion: null, complete: false, rawHeaders: [], rawTrailers: [], joinDuplicateHeaders: false, aborted: false, upgrade: null, url: '', method: null, statusCode: null, statusMessage: null, client: socket, _consuming: false, _dumped: false });
  for (const slot of [kHeaders, kDistinct, kTrailers, kTrailersDistinct]) this[slot] = null;
}
Object.setPrototypeOf(IncomingMessage.prototype, Readable.prototype);
Object.setPrototypeOf(IncomingMessage, Readable);

const lazily = (slot, make) => ({ configurable: true, enumerable: true, get() {
  this[slot] ??= make(this);
  return this[slot];
}, set(value) {
  this[slot] = value;
} });

Object.defineProperties(IncomingMessage.prototype, {
  connection: { configurable: true, get() {
    return this.socket;
  }, set(value) {
    this.socket = value;
  } },
  headers: lazily(kHeaders, (message) => gathered(message.rawHeaders, message.joinDuplicateHeaders)),
  headersDistinct: lazily(kDistinct, (message) => distinct(message.rawHeaders)),
  trailers: lazily(kTrailers, (message) => gathered(message.rawTrailers, message.joinDuplicateHeaders)),
  trailersDistinct: lazily(kTrailersDistinct, (message) => distinct(message.rawTrailers)),
});

IncomingMessage.prototype.setTimeout = function (msecs, callback) {
  if (callback) this.on('timeout', callback);
  this.socket.setTimeout(msecs);
  return this;
};

IncomingMessage.prototype._read = function () {
  if (!this._consuming) {
    this._readableState.readingMore = false;
    this._consuming = true;
  }
  if (this.socket?.readable) this.socket.resume();
};

IncomingMessage.prototype._destroy = function (error, callback) {
  const settle = () => callback(this.listenerCount('error') === 0 ? null : error);
  if (!this.readableEnded || !this.complete) {
    this.aborted = true;
    this.emit('aborted');
  }
  if (this.socket && !this.socket.destroyed && this.aborted) {
    this.socket.destroy(error);
    const { socket } = this;
    if (socket.closed) nextTick(settle);
    else socket.once('close', () => nextTick(settle));
  } else if (!error && !this.aborted) callback();
  else nextTick(settle);
};

IncomingMessage.prototype._dump = function () {
  if (this._dumped) return;
  this._dumped = true;
  this.removeAllListeners('data');
  this.resume();
};

const kOut = Symbol('kOutHeaders');
const kNeedDrain = Symbol('kNeedDrain');
const kErrored = Symbol('errored');
const kUnique = Symbol('kUniqueHeaders');
const kCorked = Symbol('corked');
const kChunks = Symbol('kChunkedBuffer');
const kEnders = Symbol('kEndCallbacks');
const kFinished = Symbol('kWritableFinished');
const kFlushError = Symbol('kFlushError');
const kWritten = Symbol('kBytesWritten');
const kRejects = Symbol('kRejectNonStandardBodyWrites');

const HIGH_WATER = 65536;

const bufferedLength = (message) => message[kChunks].reduce((sum, { length }) => sum + length, 0);

export function OutgoingMessage(options) {
  Stream.call(this);
  Object.assign(this, { outputData: [], outputSize: 0, writable: true, destroyed: false, _last: false, chunkedEncoding: false, shouldKeepAlive: true, maxRequestsOnConnectionReached: false, _defaultKeepAlive: true, useChunkedEncodingByDefault: true, sendDate: false, _removedConnection: false, _removedContLen: false, _removedTE: false, strictContentLength: false, _contentLength: null, _hasBody: true, _trailer: '', finished: false, _headerSent: false, _closed: false, socket: null, _header: null, _keepAliveTimeout: 0, _onPendingData: () => {} });
  Object.defineProperties(this, { [kOut]: { value: null, writable: true }, [kNeedDrain]: { value: false, writable: true }, [kErrored]: { value: null, writable: true }, [kUnique]: { value: null, writable: true }, [kCorked]: { value: 0, writable: true }, [kChunks]: { value: [], writable: true }, [kEnders]: { value: [] }, [kFinished]: { value: false, writable: true }, [kFlushError]: { value: null, writable: true }, [kWritten]: { value: 0, writable: true }, [kRejects]: { value: options?.rejectNonStandardBodyWrites === true } });
}
Object.setPrototypeOf(OutgoingMessage.prototype, Stream.prototype);
Object.setPrototypeOf(OutgoingMessage, Stream);

Object.defineProperties(OutgoingMessage.prototype, {
  errored: { configurable: true, get() {
    return this[kErrored];
  } },
  closed: { configurable: true, get() {
    return this._closed;
  } },
  writableFinished: { configurable: true, get() {
    return this[kFinished];
  } },
  writableObjectMode: { configurable: true, get: () => false },
  writableLength: { configurable: true, get() {
    const buffered = bufferedLength(this);
    const framed = buffered === 0 ? 0 : buffered + buffered.toString(16).length + 4 + (!this._headerSent && this._header ? this._header.length : 0);
    return this.outputSize + framed + (this.socket ? this.socket.writableLength : 0);
  } },
  writableHighWaterMark: { configurable: true, get() {
    return this.socket ? this.socket.writableHighWaterMark : HIGH_WATER;
  } },
  writableCorked: { configurable: true, get() {
    return this[kCorked];
  } },
  writableEnded: { configurable: true, get() {
    return this.finished;
  } },
  writableNeedDrain: { configurable: true, get() {
    return !this.destroyed && !this.finished && this[kNeedDrain];
  } },
  headersSent: { configurable: true, enumerable: true, get() {
    return Boolean(this._header);
  } },
  connection: { configurable: true, get() {
    return this.socket;
  }, set(value) {
    this.socket = value;
  } },
  _headers: { configurable: true, get() {
    return this.getHeaders();
  } },
});

export const validateHeaderName = (name, label) => {
  if (!isToken(name)) throw codedError(TypeError, 'ERR_INVALID_HTTP_TOKEN', `${label || 'Header name'} must be a valid HTTP token ["${name}"]`);
};

export const validateHeaderValue = (name, value) => {
  if (value === undefined) throw codedError(TypeError, 'ERR_HTTP_INVALID_HEADER_VALUE', `Invalid value "${value}" for header "${name}"`);
  if (!isHeaderValue(`${value}`)) throw codedError(TypeError, 'ERR_INVALID_CHAR', `Invalid character in header content ["${name}"]`);
};

const sentAlready = (verb) => codedError(Error, 'ERR_HTTP_HEADERS_SENT', `Cannot ${verb} headers after they are sent to the client`);

const nameArg = (name) => {
  if (typeof name !== 'string') throw argTypeError('name', 'of type string', name);
  return name.toLowerCase();
};

OutgoingMessage.prototype._renderHeaders = function () {
  if (this._header) throw sentAlready('render');
  return Object.fromEntries((this[kOut] ? [...this[kOut].values()] : []).map(([name, value]) => [name, value]));
};

OutgoingMessage.prototype.cork = function () {
  this[kCorked] += 1;
  this.socket?.cork();
};

const flushChunks = (message) => {
  const chunks = message[kChunks];
  if (chunks.length === 0) return;
  const size = bufferedLength(message);
  message[kChunks] = [];
  message._send(`${size.toString(16)}\r\n`, 'latin1', null);
  for (const { chunk, encoding } of chunks) message._send(chunk, encoding, null);
  message._send('\r\n', 'latin1', (error) => {
    for (const { done } of chunks) done(error);
  });
};

OutgoingMessage.prototype.uncork = function () {
  if (this[kCorked] > 0) this[kCorked] -= 1;
  if (this[kCorked] === 0) flushChunks(this);
  this.socket?.uncork();
  if (this[kNeedDrain] && this.writableLength === 0) this._drained();
};

OutgoingMessage.prototype.setTimeout = function (msecs, callback) {
  if (callback) this.on('timeout', callback);
  if (this.socket) this.socket.setTimeout(msecs);
  else this.once('socket', (socket) => socket.setTimeout(msecs));
  return this;
};

OutgoingMessage.prototype.destroy = function (error) {
  if (this.destroyed) return this;
  this.destroyed = true;
  this[kErrored] = error;
  if (this.socket) this.socket.destroy(error);
  else this.once('socket', (socket) => socket.destroy(error));
  return this;
};

OutgoingMessage.prototype._send = function (data, encoding, callback) {
  if (!this._headerSent) {
    const header = this._header;
    this._headerSent = true;
    if (this.socket?._httpMessage === this && !this.socket.writableCorked) {
      const { socket } = this;
      socket.cork();
      nextTick(() => socket.uncork());
    }
    this._writeRaw(header, 'latin1', null);
  }
  return this._writeRaw(data, encoding, callback);
};

OutgoingMessage.prototype._writeRaw = function (data, encoding, callback) {
  const { socket } = this;
  if (socket?.destroyed) return false;
  if (socket && socket._httpMessage === this && socket.writable) {
    if (this.outputData.length > 0) this._flushOutput(socket);
    return socket.write(data, encoding, callback ?? undefined);
  }
  this.outputData.push({ data, encoding, callback });
  this.outputSize += data.length;
  this._onPendingData(data.length);
  return this.outputSize < HIGH_WATER;
};

const DATE = /^date$/i;

const noted = (message, state, name, value) => {
  const lower = name.toLowerCase();
  if (lower === 'connection') {
    state.connection = true;
    message._removedConnection = false;
    if (/(?:^|\W)close(?:$|\W)/i.test(value)) message._last = true;
    else message.shouldKeepAlive = true;
  } else if (lower === 'transfer-encoding') {
    state.te = true;
    message._removedTE = false;
    if (/(?:^|\W)chunked(?:$|\W)/i.test(value)) message.chunkedEncoding = true;
  } else if (lower === 'content-length') {
    state.length = true;
    message._contentLength = +value;
    message._removedContLen = false;
  } else if (DATE.test(lower) || lower === 'expect' || lower === 'trailer') state[lower] = true;
  else if (lower === 'keep-alive') message._defaultKeepAlive = false;
};

const addField = (message, state, name, value, checked) => {
  if (checked) {
    validateHeaderName(name);
    validateHeaderValue(name, value);
  }
  const joins = message[kUnique]?.has(name.toLowerCase());
  if (Array.isArray(value) && (value.length < 2 || name.toLowerCase() !== 'cookie') && !joins) {
    for (const one of value) {
      if (checked) validateHeaderValue(name, one);
      state.header += `${name}: ${one}\r\n`;
      noted(message, state, name, String(one));
    }
    return;
  }
  const shown = Array.isArray(value) ? value.join('; ') : value;
  state.header += `${name}: ${shown}\r\n`;
  noted(message, state, name, String(shown));
};

OutgoingMessage.prototype._storeHeader = function (firstLine, headers) {
  const state = { connection: false, length: false, te: false, date: false, expect: false, trailer: false, header: firstLine };
  if (headers instanceof Map) for (const [name, value] of headers.values()) addField(this, state, name, value, false);
  else if (Array.isArray(headers)) {
    if (headers.length > 0 && Array.isArray(headers[0])) for (const [name, value] of headers) addField(this, state, name, value, true);
    else {
      if (headers.length % 2 !== 0) throw codedError(TypeError, 'ERR_INVALID_ARG_VALUE', `The argument 'headers' is invalid. Received ${JSON.stringify(headers)}`);
      for (let i = 0; i < headers.length; i += 2) addField(this, state, headers[i], headers[i + 1], true);
    }
  } else for (const name of Object.keys(headers ?? {})) addField(this, state, name, headers[name], true);
  if (this.sendDate && !state.date) state.header += `Date: ${new Date().toUTCString()}\r\n`;
  if (this.chunkedEncoding && BODILESS.has(this.statusCode)) {
    this.chunkedEncoding = false;
    this.shouldKeepAlive = false;
  }
  if (this._removedConnection) {
    this._last = !this.shouldKeepAlive;
  } else if (!state.connection) {
    const stays = this.shouldKeepAlive && (state.length || this.useChunkedEncodingByDefault || this.agent);
    if (stays && this.maxRequestsOnConnectionReached) state.header += 'Connection: close\r\n';
    else if (stays) {
      state.header += 'Connection: keep-alive\r\n';
      if (this._keepAliveTimeout && this._defaultKeepAlive) state.header += `Keep-Alive: timeout=${Math.floor(this._keepAliveTimeout / 1000)}\r\n`;
    } else {
      this._last = true;
      state.header += 'Connection: close\r\n';
    }
  }
  if (!state.length && !state.te) {
    if (!this._hasBody) this.chunkedEncoding = false;
    else if (!this.useChunkedEncodingByDefault) this._last = true;
    else if (!state.trailer && !this._removedContLen && typeof this._contentLength === 'number') state.header += `Content-Length: ${this._contentLength}\r\n`;
    else if (!this._removedTE) {
      state.header += 'Transfer-Encoding: chunked\r\n';
      this.chunkedEncoding = true;
    }
  }
  if (this.chunkedEncoding !== true && state.trailer) throw codedError(Error, 'ERR_HTTP_TRAILER_INVALID', 'Trailers are invalid with this transfer encoding');
  this._header = `${state.header}\r\n`;
  this._headerSent = false;
  if (state.expect) this._send('');
};

OutgoingMessage.prototype.setHeader = function (name, value) {
  if (this._header) throw sentAlready('set');
  validateHeaderName(name);
  validateHeaderValue(name, value);
  this[kOut] ??= new Map();
  this[kOut].set(name.toLowerCase(), [name, value]);
  return this;
};

OutgoingMessage.prototype.setHeaders = function (headers) {
  if (this._header) throw sentAlready('set');
  if (!headers || Array.isArray(headers) || typeof headers.keys !== 'function' || typeof headers.get !== 'function') throw argTypeError('headers', 'an instance of Headers or Map', headers);
  const cookies = [];
  for (const [name, value] of headers) {
    if (name === 'set-cookie') cookies.push(...(Array.isArray(value) ? value : [value]));
    else this.setHeader(name, value);
  }
  if (cookies.length > 0) this.setHeader('set-cookie', cookies);
  return this;
};

OutgoingMessage.prototype.appendHeader = function (name, value) {
  if (this._header) throw sentAlready('append');
  validateHeaderName(name);
  validateHeaderValue(name, value);
  const known = this[kOut]?.get(name.toLowerCase());
  if (!known) return this.setHeader(name, value);
  known[1] = [...(Array.isArray(known[1]) ? known[1] : [known[1]]), ...(Array.isArray(value) ? value : [value])];
  return this;
};

OutgoingMessage.prototype.getHeader = function (name) {
  return this[kOut]?.get(nameArg(name))?.[1];
};

OutgoingMessage.prototype.getHeaderNames = function () {
  return this[kOut] ? [...this[kOut].keys()] : [];
};

OutgoingMessage.prototype.getRawHeaderNames = function () {
  return this[kOut] ? [...this[kOut].values()].map(([name]) => name) : [];
};

OutgoingMessage.prototype.getHeaders = function () {
  return Object.assign(Object.create(null), Object.fromEntries((this[kOut] ? [...this[kOut]] : []).map(([key, [, value]]) => [key, value])));
};

OutgoingMessage.prototype.hasHeader = function (name) {
  return this[kOut]?.has(nameArg(name)) === true;
};

OutgoingMessage.prototype.removeHeader = function (name) {
  const key = nameArg(name);
  if (this._header) throw sentAlready('remove');
  if (key === 'connection') this._removedConnection = true;
  else if (key === 'content-length') this._removedContLen = true;
  else if (key === 'transfer-encoding') this._removedTE = true;
  else if (key === 'date') this.sendDate = false;
  this[kOut]?.delete(key);
};

export const outgoingFields = (message) => message[kOut];
export const joinUnique = (message, names) => {
  if (Array.isArray(names)) message[kUnique] = new Set(names.flat().map((name) => name.toLowerCase()));
};

OutgoingMessage.prototype._implicitHeader = function () {
  throw codedError(Error, 'ERR_METHOD_NOT_IMPLEMENTED', 'The _implicitHeader() method is not implemented');
};

const raise = (message, error, callback) => {
  nextTick(() => {
    callback(error);
    if (!message.destroyed) {
      message[kErrored] = error;
      message.emit('error', error);
    }
  });
};

const chunkError = (chunk) => argTypeError('chunk', 'of type string or an instance of Buffer or Uint8Array', chunk);
const strict = (message) => message.strictContentLength && message._contentLength !== null && message._hasBody && !message._removedContLen && !message.chunkedEncoding && !message.hasHeader('transfer-encoding');
const lengthMismatch = (message, size) => codedError(Error, 'ERR_HTTP_CONTENT_LENGTH_MISMATCH', `Response body's content-length of ${size} byte(s) does not match the content-length of ${message._contentLength} byte(s) set in header`);
const afterEnd = () => codedError(Error, 'ERR_STREAM_WRITE_AFTER_END', 'write after end');

const writeTo = (message, chunk, encoding, callback, last) => {
  const done = typeof callback === 'function' ? callback : () => {};
  if (chunk === null) throw codedError(TypeError, 'ERR_STREAM_NULL_VALUES', 'May not write null values to stream');
  if (typeof chunk !== 'string' && !(chunk instanceof Uint8Array)) throw chunkError(chunk);
  if (message.finished) {
    raise(message, afterEnd(), done);
    return false;
  }
  if (message.destroyed) {
    nextTick(done, codedError(Error, 'ERR_STREAM_DESTROYED', 'Cannot call write after a stream was destroyed'));
    return false;
  }
  const length = typeof chunk === 'string' ? Buffer.byteLength(chunk, encoding) : chunk.byteLength;
  if (message.strictContentLength) {
    const total = message[kWritten] + length;
    if (strict(message) && (last ? total !== message._contentLength : total > message._contentLength)) throw lengthMismatch(message, total);
    message[kWritten] = total;
  }
  if (!message._header) {
    if (last) message._contentLength = length;
    message._implicitHeader();
  }
  if (!message._hasBody) {
    if (message[kRejects]) throw codedError(Error, 'ERR_HTTP_BODY_NOT_ALLOWED', 'Adding content for this request method or response status is not allowed.');
    nextTick(done);
    return true;
  }
  if (!last && message.socket && !message.socket.writableCorked) {
    message.cork();
    nextTick(() => {
      if (message[kCorked] > 0) message.uncork();
    });
  }
  let more;
  if (message.chunkedEncoding && length !== 0 && message[kCorked] > 0) {
    message[kChunks].push({ chunk, encoding, done, length });
    more = message.writableLength < message.writableHighWaterMark;
  } else if (message.chunkedEncoding && length !== 0) {
    message._send(`${length.toString(16)}\r\n`, 'latin1', null);
    message._send(chunk, encoding, null);
    more = message._send('\r\n', 'latin1', done);
  } else more = message._send(chunk, encoding, done);
  if (!more) message[kNeedDrain] = true;
  return more;
};

OutgoingMessage.prototype.write = function (chunk, encoding, callback) {
  if (typeof encoding === 'function') return writeTo(this, chunk, undefined, encoding, false);
  return writeTo(this, chunk, encoding, callback, false);
};

OutgoingMessage.prototype.addTrailers = function (headers) {
  this._trailer = '';
  for (const [name, value] of Array.isArray(headers) ? headers : Object.entries(headers)) {
    validateHeaderName(name, 'Trailer name');
    if (!isHeaderValue(`${value}`)) throw codedError(TypeError, 'ERR_INVALID_CHAR', `Invalid character in trailer content ["${name}"]`);
    this._trailer += `${name}: ${value}\r\n`;
  }
};

const tellEnded = (message, error) => {
  for (const callback of message[kEnders].splice(0)) callback(error);
};

const whenEnded = (message, callback) => {
  if (typeof callback !== 'function') return;
  if (message[kFinished]) callback(codedError(Error, 'ERR_STREAM_ALREADY_FINISHED', 'Cannot call end after a stream was finished'));
  else if (message[kFlushError] !== null) nextTick(callback, message[kFlushError]);
  else message[kEnders].push(callback);
};

const finished = (message, error) => {
  const { socket } = message;
  if (error || message[kErrored] || socket?.errored || socket?._hadError) {
    message[kFlushError] = error ?? message[kErrored] ?? socket?.errored ?? codedError(Error, 'ERR_STREAM_DESTROYED', 'Cannot call end after a stream was destroyed');
    tellEnded(message, message[kFlushError]);
    return;
  }
  message[kFinished] = true;
  tellEnded(message, null);
  message.emit('finish');
};

OutgoingMessage.prototype.end = function (chunk, encoding, callback) {
  if (typeof chunk === 'function') [chunk, encoding, callback] = [null, null, chunk];
  else if (typeof encoding === 'function') [encoding, callback] = [null, encoding];
  const { socket } = this;
  let sent = false;
  const finish = (error) => finished(this, error);
  if (chunk) {
    if (this.finished) {
      raise(this, afterEnd(), typeof callback === 'function' ? callback : () => {});
      return this;
    }
    if (typeof chunk !== 'string' && !(chunk instanceof Uint8Array)) throw chunkError(chunk);
    socket?.cork();
    if (!this.destroyed && !this.strictContentLength) {
      if (!this._header) {
        this._contentLength = Buffer.byteLength(chunk, encoding);
        this._implicitHeader();
      }
      sent = this._hasBody && !this.chunkedEncoding;
    }
    if (sent) {
      whenEnded(this, callback);
      callback = undefined;
    }
    writeTo(this, chunk, encoding, sent ? finish : null, true);
  } else if (this.finished) {
    whenEnded(this, callback);
    return this;
  } else if (!this._header) {
    socket?.cork();
    this._contentLength = 0;
    this._implicitHeader();
  }
  whenEnded(this, callback);
  if (strict(this) && this[kWritten] !== this._contentLength) throw lengthMismatch(this, this[kWritten]);
  if (this[kChunks].length > 0) {
    socket?.cork();
    this[kCorked] = 1;
    this.uncork();
  }
  if (!sent) {
    if (this._hasBody && this.chunkedEncoding) this._send(`0\r\n${this._trailer}\r\n`, 'latin1', finish);
    else if (!this._headerSent || this.writableLength > 0 || chunk) this._send('', 'latin1', finish);
    else nextTick(finish);
  }
  if (socket) {
    socket._writableState.corked = 1;
    socket.uncork();
  }
  this[kCorked] = 1;
  this.uncork();
  this.finished = true;
  if (this.outputData.length === 0 && this.socket?._httpMessage === this) this._finish();
  return this;
};

OutgoingMessage.prototype._finish = function () {
  this.emit('prefinish');
};

OutgoingMessage.prototype._flush = function () {
  const { socket } = this;
  if (!socket?.writable) return;
  const more = this._flushOutput(socket);
  if (this.finished) this._finish();
  else if (more && this[kNeedDrain]) {
    this[kNeedDrain] = false;
    this.emit('drain');
  }
};

OutgoingMessage.prototype._drained = function () {
  if (!this[kNeedDrain]) return;
  this[kNeedDrain] = false;
  this.emit('drain');
};

OutgoingMessage.prototype._flushOutput = function (socket) {
  const queued = this.outputData.splice(0);
  if (queued.length === 0) return undefined;
  socket.cork();
  let more;
  for (const { data, encoding, callback } of queued) more = socket.write(data, encoding, callback ?? undefined);
  socket.uncork();
  this._onPendingData(-this.outputSize);
  this.outputSize = 0;
  return more;
};

OutgoingMessage.prototype.flushHeaders = function () {
  if (!this._header) this._implicitHeader();
  this._send('');
};

OutgoingMessage.prototype.pipe = function () {
  this.emit('error', codedError(Error, 'ERR_STREAM_CANNOT_PIPE', 'Cannot pipe, not readable'));
};
