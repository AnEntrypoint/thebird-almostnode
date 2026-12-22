import { argTypeError, codedError, described, rangeError } from '../../arg-errors.js';
import { EventEmitter } from './events.js';
import { ioScope, nextTick, ownServer, soon } from './io-scope.js';
import { Buffer, Duplex } from './stream.js';

const WINDOW = 1024 * 1024;
const FIRST_EPHEMERAL = 32768;
const LAST_EPHEMERAL = 60999;
const END = Symbol('end of input');
const kLink = Symbol('link');
const kNormal = Symbol('normalized arguments');
const kScope = Symbol('scope');
const kSockets = Symbol('sockets');

export const kWeb = Symbol.for('thebird.web');
export const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0', '::', '[::]']);

const listening = new Map();
let webGateway = null;
let lastPort = FIRST_EPHEMERAL + Math.floor(Math.random() * 20000);

export const isListening = (port) => listening.has(port);

export const setWebGateway = (accept) => {
  webGateway = accept;
};

const V4_PART = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
const V4 = `(?:${V4_PART}\\.){3}${V4_PART}`;
const V6_PART = '[0-9a-fA-F]{1,4}';
const IPV4 = new RegExp(`^${V4}$`);
const IPV6 = new RegExp(`^(?:(?:${V6_PART}:){7}(?:${V6_PART}|:)|(?:${V6_PART}:){6}(?:${V4}|:${V6_PART}|:)|(?:${V6_PART}:){5}(?::${V4}|(?::${V6_PART}){1,2}|:)|(?:${V6_PART}:){4}(?:(?::${V6_PART}){0,1}:${V4}|(?::${V6_PART}){1,3}|:)|(?:${V6_PART}:){3}(?:(?::${V6_PART}){0,2}:${V4}|(?::${V6_PART}){1,4}|:)|(?:${V6_PART}:){2}(?:(?::${V6_PART}){0,3}:${V4}|(?::${V6_PART}){1,5}|:)|(?:${V6_PART}:){1}(?:(?::${V6_PART}){0,4}:${V4}|(?::${V6_PART}){1,6}|:)|(?::(?:(?::${V6_PART}){0,5}:${V4}|(?::${V6_PART}){1,7}|:)))(?:%[0-9a-zA-Z-.:]{1,})?$`);

export const isIPv4 = (input) => IPV4.test(`${input}`);
export const isIPv6 = (input) => IPV6.test(`${input}`);
export const isIP = (input) => (isIPv4(input) ? 4 : isIPv6(input) ? 6 : 0);

const systemError = (syscall, code, errno, details = {}) => {
  const { address, port } = details;
  const where = address === undefined ? '' : ` ${address}${port === undefined ? '' : `:${port}`}`;
  const said = code === 'EADDRINUSE' ? `${code}: address already in use` : code;
  return Object.assign(new Error(`${syscall} ${said}${where}`), { errno, code, syscall }, details);
};

const bare = (host) => String(host).replace(/^\[(.*)\]$/, '$1');

export const connectionRefused = (host, port) => {
  const name = bare(host);
  return systemError('connect', 'ECONNREFUSED', -111, { address: name === 'localhost' || name === '0.0.0.0' ? '127.0.0.1' : name, port: Number(port) });
};

const missingSocket = (path) => systemError('connect', 'ENOENT', -2, { address: path });
const addressInUse = (address, port) => systemError('listen', 'EADDRINUSE', -98, port === undefined ? { address } : { address, port });
const noRawTcp = (host, port) => Object.assign(systemError('connect', 'EHOSTUNREACH', -113, { address: host, port: Number(port) }), { message: `connect EHOSTUNREACH ${host}:${port} - the in-page network has no raw TCP; reach HTTP servers with fetch or http.request` });
const resetByPeer = () => systemError('read', 'ECONNRESET', -104);
const brokenPipe = () => systemError('write', 'EPIPE', -32);

const portArg = (value, name, allowZero = true) => {
  const valid = (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) && +value === +value >>> 0 && +value <= 0xffff && (allowZero || +value !== 0);
  if (!valid) throw codedError(RangeError, 'ERR_SOCKET_BAD_PORT', `${name} should be ${allowZero ? '>=' : '>'} 0 and < 65536. Received ${described(value)}.`);
  return +value;
};

const toNumber = (value) => {
  const number = Number(value);
  return number >= 0 ? number : false;
};

const normalized = (args) => {
  if (args.length === 1 && Array.isArray(args[0]) && args[0][kNormal]) return args[0];
  const [first, second] = args;
  let options = {};
  if (args.length > 0) {
    if (typeof first === 'object' && first !== null) options = first;
    else if (typeof first === 'string' && toNumber(first) === false) options.path = first;
    else {
      options.port = first;
      if (args.length > 1 && typeof second === 'string') options.host = second;
    }
  }
  const last = args.at(-1);
  return Object.assign([options, typeof last === 'function' ? last : null], { [kNormal]: true });
};

const freshLink = () => ({ peer: null, scope: null, release: null, inbox: [], queued: 0, waiting: [], wanting: false, closed: false, ended: false, reset: false, unrefed: false, sent: 0, received: 0, pending: null, timer: null, touched: 0, offEnd: null, local: null, remote: null });

const touch = (socket) => {
  socket[kLink].touched = performance.now();
};

const relax = (link) => {
  if (link.queued >= WINDOW) return;
  for (const next of link.waiting.splice(0)) next();
};

function writeAfterEnd(chunk, encoding, callback) {
  if (!this.writableEnded) return Duplex.prototype.write.call(this, chunk, encoding, callback);
  const told = typeof encoding === 'function' ? encoding : callback;
  const error = Object.assign(new Error('This socket has been ended by the other party'), { code: 'EPIPE' });
  if (typeof told === 'function') nextTick(told, error);
  this.destroy(error);
  return false;
}

const pump = (socket) => {
  const link = socket[kLink];
  if (!link.wanting || link.inbox.length === 0 || link.closed) return;
  link.wanting = false;
  const item = link.inbox.shift();
  if (item === END) {
    if (!socket.allowHalfOpen) socket.write = writeAfterEnd;
    socket.push(null);
    socket.read(0);
    return;
  }
  link.queued -= item.length;
  link.received += item.length;
  touch(socket);
  socket.push(item);
  relax(link);
};

const deliver = (socket, item) => {
  const link = socket[kLink];
  if (link.closed) return;
  link.inbox.push(item);
  link.scope.run(() => pump(socket));
};

const letGo = (link) => {
  link.release?.();
  link.release = null;
};

const adoptScope = (socket, scope) => {
  const link = socket[kLink];
  link.scope = scope;
  letGo(link);
  if (!link.unrefed) link.release = scope.hold();
  link.offEnd?.();
  link.offEnd = scope.onEnd(() => sever(socket));
};

const hangUp = (socket, reset) => {
  const link = socket[kLink];
  if (link.closed) return;
  if (reset) link.scope.run(() => socket.destroy(resetByPeer()));
  else deliver(socket, END);
};

const part = (link) => {
  const { peer } = link;
  if (peer === null) return;
  const { reset, ended } = link;
  soon(() => {
    if (reset || !ended) hangUp(peer, reset);
    for (const next of link.waiting.splice(0)) next(brokenPipe());
  });
};

const sever = (socket) => {
  const link = socket[kLink];
  if (link.closed) return;
  link.closed = true;
  letGo(link);
  part(link);
};

export const failPeer = (socket, error) => {
  const link = socket[kLink];
  const { peer } = link;
  if (link.closed || peer === null) return;
  link.ended = true;
  soon(() => {
    if (!peer[kLink].closed) peer[kLink].scope.run(() => peer.destroy(error));
  });
  socket.destroy();
};

export function Socket(options) {
  if (!(this instanceof Socket)) return new Socket(options);
  const settings = typeof options === 'object' && options !== null ? options : {};
  const { highWaterMark, readableHighWaterMark, writableHighWaterMark, signal } = settings;
  Duplex.call(this, { highWaterMark, readableHighWaterMark, writableHighWaterMark, signal, allowHalfOpen: Boolean(settings.allowHalfOpen), emitClose: false, autoDestroy: true });
  Object.assign(this, { connecting: false, _hadError: false, _handle: null, _parent: null, _host: null, _pendingData: null, _pendingEncoding: '', server: null, _server: null, timeout: 0 });
  Object.defineProperty(this, kLink, { value: freshLink(), writable: true });
}
Object.setPrototypeOf(Socket.prototype, Duplex.prototype);
Object.setPrototypeOf(Socket, Duplex);

const addressParts = (at) => (at === null ? {} : { address: at.address, port: at.port, family: isIPv6(at.address) ? 'IPv6' : 'IPv4' });
const sideGetters = (side, prefix) => Object.fromEntries(['address', 'port', 'family'].map((name) => [`${prefix}${name[0].toUpperCase()}${name.slice(1)}`, { configurable: true, enumerable: true, get() {
  return addressParts(this[kLink][side])[name];
} }]));

Object.defineProperties(Socket.prototype, {
  ...sideGetters('local', 'local'),
  ...sideGetters('remote', 'remote'),
  _connecting: { configurable: true, get() {
    return this.connecting;
  } },
  pending: { configurable: true, enumerable: true, get() {
    return !this._handle || this.connecting;
  } },
  readyState: { configurable: true, enumerable: true, get() {
    if (this.connecting) return 'opening';
    if (this.readable && this.writable) return 'open';
    if (this.readable) return 'readOnly';
    return this.writable ? 'writeOnly' : 'closed';
  } },
  bufferSize: { configurable: true, get() {
    return this._handle ? this.writableLength : undefined;
  } },
  bytesRead: { configurable: true, enumerable: true, get() {
    return this[kLink].received;
  } },
  bytesWritten: { configurable: true, enumerable: true, get() {
    return this[kLink].sent + this.writableLength;
  } },
});

const join = (socket, peer, near, far, scope) => {
  const link = socket[kLink];
  const other = peer[kLink];
  Object.assign(link, { peer, local: near, remote: far });
  Object.assign(other, { peer: socket, local: far, remote: near });
  peer._handle = {};
  adoptScope(peer, scope);
  touch(peer);
};

const opened = (socket) => {
  const link = socket[kLink];
  socket.connecting = false;
  touch(socket);
  const { pending } = link;
  link.pending = null;
  socket.emit('connect');
  socket.emit('ready');
  pending?.();
  if (!socket.isPaused()) socket.read(0);
};

const nextLocalPort = () => {
  do lastPort = lastPort >= LAST_EPHEMERAL ? FIRST_EPHEMERAL : lastPort + 1; while (listening.has(lastPort));
  return lastPort;
};

const establish = (socket, options, { host, port, path }) => {
  if (socket.destroyed) return;
  const name = path === null ? bare(host) : null;
  const local = path !== null || LOCAL_HOSTS.has(host);
  const server = path !== null ? listening.get(path) : local ? listening.get(port) : undefined;
  if (path === null && isIP(name) === 0) socket.emit('lookup', null, local ? '127.0.0.1' : name, 4, name);
  const web = local ? null : options[kWeb] && webGateway?.({ protocol: options[kWeb], host: name, port });
  if (!server && !web) {
    socket.destroy(path !== null ? missingSocket(path) : local ? connectionRefused(name, port) : noRawTcp(name, port));
    return;
  }
  const six = name !== null && isIPv6(name);
  const near = path === null ? { address: six ? '::1' : '127.0.0.1', port: nextLocalPort() } : null;
  const far = path === null ? { address: local ? near.address : name, port } : null;
  const peer = new Socket({ allowHalfOpen: server ? server.allowHalfOpen : true, highWaterMark: server?.highWaterMark });
  join(socket, peer, near, far, server ? server[kScope] : web.scope);
  socket._handle = {};
  if (server) {
    const mapped = path === null && !six && server._handle.address === '::';
    if (mapped) Object.assign(peer[kLink], { local: { address: `::ffff:${far.address}`, port }, remote: { address: `::ffff:${near.address}`, port: near.port } });
    soon(() => server[kScope].run(() => received(server, peer)));
  } else soon(() => web.scope.run(() => web.accept(peer)));
  opened(socket);
};

Socket.prototype.connect = function (...args) {
  const [options, callback] = normalized(args);
  const path = options.path ? String(options.path) : null;
  if (path === null && options.port === undefined) throw codedError(TypeError, 'ERR_MISSING_ARGS', 'The "options" or "port" or "path" argument must be specified');
  if (path === null && typeof options.port !== 'number' && typeof options.port !== 'string') throw argTypeError('options.port', 'of type number or string', options.port);
  const host = options.host ?? 'localhost';
  const port = path === null ? portArg(options.port, 'Port') : null;
  if (this.destroyed || this[kLink].closed) {
    this._undestroy();
    this[kLink] = freshLink();
  }
  if (callback !== null) this.once('connect', callback);
  this.connecting = true;
  this._host = path === null && isIP(bare(host)) === 0 ? host : null;
  const scope = ioScope();
  adoptScope(this, scope);
  touch(this);
  soon(() => scope.run(() => establish(this, options, { host, port, path })));
  return this;
};

Socket.prototype._read = function () {
  this[kLink].wanting = true;
  pump(this);
};

const transmit = (socket, chunk, callback) => {
  const link = socket[kLink];
  if (socket.connecting) {
    link.unsent = callback;
    link.pending = () => {
      link.unsent = null;
      transmit(socket, chunk, callback);
    };
    return;
  }
  const { peer, scope } = link;
  if (peer === null) {
    callback(codedError(Error, 'ERR_SOCKET_CLOSED', 'Socket is closed'));
    return;
  }
  const bytes = Buffer.from(chunk);
  const other = peer[kLink];
  if (other.closed) {
    callback(brokenPipe());
    return;
  }
  link.sent += bytes.length;
  touch(socket);
  if (bytes.length > 0) {
    other.queued += bytes.length;
    soon(() => deliver(peer, bytes));
  }
  if (other.queued < WINDOW) callback();
  else other.waiting.push((error) => scope.run(callback, error ?? null));
};

Socket.prototype._write = function (chunk, encoding, callback) {
  transmit(this, typeof chunk === 'string' ? Buffer.from(chunk, encoding) : chunk, callback);
};

Socket.prototype._writev = function (chunks, callback) {
  transmit(this, Buffer.concat(chunks.map(({ chunk, encoding }) => (typeof chunk === 'string' ? Buffer.from(chunk, encoding) : chunk))), callback);
};

Socket.prototype._final = function (callback) {
  const link = this[kLink];
  if (this.connecting) {
    link.pending = () => this._final(callback);
    return;
  }
  const { peer } = link;
  link.ended = true;
  if (peer !== null) soon(() => soon(() => hangUp(peer, false)));
  callback();
};

Socket.prototype._destroy = function (error, callback) {
  const link = this[kLink];
  this.connecting = false;
  this._handle = null;
  clearTimeout(link.timer);
  link.timer = null;
  if (!link.closed) {
    link.closed = true;
    part(link);
  }
  link.offEnd?.();
  const waiting = link.unsent;
  link.unsent = null;
  if (waiting) this.once('close', () => waiting(codedError(Error, 'ERR_SOCKET_CLOSED_BEFORE_CONNECTION', 'Socket closed before the connection was established')));
  callback(error);
  const close = () => {
    this.emit('close', Boolean(error));
    if (this._server) departed(this._server, this);
  };
  if (link.scope === null) nextTick(close);
  else soon(() => {
    link.scope.run(close);
    letGo(link);
  });
};

Socket.prototype.destroySoon = function () {
  if (this.writable) this.end();
  if (this.writableFinished) this.destroy();
  else this.once('finish', this.destroy);
};

Socket.prototype.resetAndDestroy = function () {
  if (this.connecting) {
    this.once('connect', () => this.resetAndDestroy());
    return this;
  }
  if (!this._handle) return this.destroy(codedError(Error, 'ERR_SOCKET_CLOSED', 'Socket is closed'));
  this[kLink].reset = true;
  return this.destroy();
};

const idle = (socket) => {
  const link = socket[kLink];
  const left = link.touched + socket.timeout - performance.now();
  if (left > 0) {
    arm(socket, left);
    return;
  }
  link.timer = null;
  socket.emit('timeout');
};

const arm = (socket, wait) => {
  const link = socket[kLink];
  clearTimeout(link.timer);
  link.timer = setTimeout(idle, Math.ceil(wait), socket);
  link.timer?.unref?.();
};

Socket.prototype.setTimeout = function (msecs, callback) {
  if (this.destroyed) return this;
  if (typeof msecs !== 'number') throw argTypeError('msecs', 'of type number', msecs);
  if (!(msecs >= 0 && Number.isFinite(msecs))) throw rangeError('msecs', 'a non-negative finite number', msecs);
  if (callback !== undefined && typeof callback !== 'function') throw argTypeError('callback', 'of type function', callback);
  this.timeout = msecs;
  clearTimeout(this[kLink].timer);
  this[kLink].timer = null;
  if (msecs === 0) {
    if (callback !== undefined) this.removeListener('timeout', callback);
    return this;
  }
  touch(this);
  arm(this, msecs);
  if (callback !== undefined) this.once('timeout', callback);
  return this;
};

Socket.prototype.ref = function () {
  const link = this[kLink];
  link.unrefed = false;
  if (link.scope && !link.closed) link.release ??= link.scope.hold();
  return this;
};

Socket.prototype.unref = function () {
  const link = this[kLink];
  link.unrefed = true;
  letGo(link);
  return this;
};

Socket.prototype.setNoDelay = function () {
  return this;
};

Socket.prototype.setKeepAlive = function () {
  return this;
};

Socket.prototype.address = function () {
  const { address, port, family } = addressParts(this[kLink].local);
  return address === undefined ? {} : { address, family, port };
};

export function Server(options, listener) {
  if (!(this instanceof Server)) return new Server(options, listener);
  EventEmitter.call(this);
  const settings = typeof options === 'function' ? {} : options ?? {};
  if (typeof settings !== 'object') throw argTypeError('options', 'of type object', options);
  const connected = typeof options === 'function' ? options : listener;
  if (connected !== undefined && connected !== null) this.on('connection', connected);
  Object.assign(this, { _connections: 0, _handle: null, _unref: false, allowHalfOpen: Boolean(settings.allowHalfOpen), pauseOnConnect: Boolean(settings.pauseOnConnect), highWaterMark: settings.highWaterMark });
  Object.defineProperty(this, kSockets, { value: new Set() });
  Object.defineProperty(this, kScope, { value: null, writable: true });
}
Object.setPrototypeOf(Server.prototype, EventEmitter.prototype);
Object.setPrototypeOf(Server, EventEmitter);

Object.defineProperty(Server.prototype, 'listening', { configurable: true, enumerable: true, get() {
  return Boolean(this._handle);
} });

const received = (server, socket) => {
  if (!server._handle || socket.destroyed) {
    socket.destroy();
    return;
  }
  if (server.maxConnections && server._connections >= server.maxConnections) {
    const { localAddress, localPort, localFamily, remoteAddress, remotePort, remoteFamily } = socket;
    socket.destroy();
    server.emit('drop', { localAddress, localPort, localFamily, remoteAddress, remotePort, remoteFamily });
    return;
  }
  server._connections += 1;
  server[kSockets].add(socket);
  Object.assign(socket, { server, _server: server });
  if (server.pauseOnConnect) socket.pause();
  server.emit('connection', socket);
  if (!socket.destroyed && !socket.isPaused()) socket.read(0);
};

const departed = (server, socket) => {
  if (!server[kSockets].delete(socket)) return;
  server._connections -= 1;
  server._emitCloseIfDrained();
};

const listenTarget = (options) => {
  if (options.port !== undefined && options.port !== null) return { port: portArg(options.port, 'options.port'), host: options.host };
  if (options.path) return { path: String(options.path) };
  if (options.port === null || 'port' in options) return { port: 0, host: options.host };
  throw codedError(TypeError, 'ERR_INVALID_ARG_VALUE', `The argument 'options' must have the property "port" or "path". Received ${JSON.stringify(options)}`);
};

Server.prototype.listen = function (...args) {
  const [given, callback] = normalized(args);
  if (this._handle) throw codedError(Error, 'ERR_SERVER_ALREADY_LISTEN', 'Listen method has been called more than once without closing.');
  const target = args.length === 0 || typeof args[0] === 'function' ? { port: 0 } : listenTarget(given);
  if (callback !== null) this.once('listening', callback);
  const scope = ioScope();
  const address = target.path ?? (target.host === undefined || target.host === null || target.host === '' ? '0.0.0.0' : target.host === 'localhost' ? '127.0.0.1' : bare(target.host));
  const key = target.path ?? (target.port === 0 ? nextLocalPort() : target.port);
  const holder = listening.get(key);
  if (holder && holder._held) {
    nextTick(() => this.emit('error', addressInUse(address, target.path === undefined ? key : undefined)));
    return this;
  }
  holder?._stop();
  this[kScope] = scope;
  this._handle = { address, key };
  listening.set(key, this);
  ownServer(this);
  given.signal?.addEventListener('abort', () => this.close(), { once: true });
  nextTick(() => {
    if (this._handle) this.emit('listening');
  });
  return this;
};

Server.prototype.address = function () {
  if (!this._handle) return null;
  const { address, key } = this._handle;
  return typeof key === 'string' ? key : { address, family: isIPv6(address) ? 'IPv6' : 'IPv4', port: key };
};

Server.prototype.getConnections = function (callback) {
  const { run } = ioScope();
  soon(() => run(() => callback(null, this._connections)));
  return this;
};

Server.prototype.close = function (callback) {
  if (typeof callback === 'function') {
    if (this._handle) this.once('close', callback);
    else this.once('close', () => callback(codedError(Error, 'ERR_SERVER_NOT_RUNNING', 'Server is not running.')));
  }
  if (this._handle) {
    if (listening.get(this._handle.key) === this) listening.delete(this._handle.key);
    this._handle = null;
  }
  this._emitCloseIfDrained();
  return this;
};

Server.prototype._emitCloseIfDrained = function () {
  if (this._handle || this._connections > 0) return;
  nextTick(() => {
    if (!this._handle) this.emit('close');
  });
};

Server.prototype._drop = function () {
  if (this._handle && listening.get(this._handle.key) === this) listening.delete(this._handle.key);
  this._handle = null;
};

Server.prototype._stop = function () {
  const sockets = [...this[kSockets]];
  this.close();
  for (const socket of sockets) socket.destroy();
};

Server.prototype.ref = function () {
  this._unref = false;
  return this;
};

Server.prototype.unref = function () {
  this._unref = true;
  return this;
};

Server.prototype[Symbol.asyncDispose ?? Symbol.for('nodejs.asyncDispose')] = function () {
  return this._handle ? new Promise((resolve, reject) => {
    this.close((error) => (error ? reject(error) : resolve()));
  }) : Promise.resolve();
};

export const createServer = (options, listener) => new Server(options, listener);

export const createConnection = (...args) => {
  const given = normalized(args);
  const socket = new Socket(given[0]);
  if (given[0].timeout) socket.setTimeout(given[0].timeout);
  return socket.connect(given);
};

export const connect = createConnection;

let autoSelectFamily = true;
let attemptTimeout = 500;

export default {
  _normalizeArgs: (args) => normalized(args),
  connect,
  createConnection,
  createServer,
  isIP,
  isIPv4,
  isIPv6,
  Server,
  Socket,
  Stream: Socket,
  getDefaultAutoSelectFamily: () => autoSelectFamily,
  setDefaultAutoSelectFamily: (value) => {
    autoSelectFamily = value;
  },
  getDefaultAutoSelectFamilyAttemptTimeout: () => attemptTimeout,
  setDefaultAutoSelectFamilyAttemptTimeout: (value) => {
    attemptTimeout = value;
  },
};
