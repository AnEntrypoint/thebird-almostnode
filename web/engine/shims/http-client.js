import { argTypeError, codedError } from '../../arg-errors.js';
import { EventEmitter } from './events.js';
import { IncomingMessage, OutgoingMessage, connReset, joinUnique, outgoingFields } from './http-messages.js';
import { MessageParser, isToken } from './http-parser.js';
import { nextTick } from './io-scope.js';
import { createConnection, kWeb } from './net.js';
import { Buffer } from './stream.js';

const NO_CHUNKS = new Set(['GET', 'HEAD', 'DELETE', 'OPTIONS', 'TRACE', 'CONNECT']);
const DEFAULT_PORTS = { 'http:': 80, 'https:': 443 };
const kFree = Symbol('free since');
const kError = Symbol('kError');

export function Agent(options) {
  if (!(this instanceof Agent)) return new Agent(options);
  EventEmitter.call(this);
  const settings = { __proto__: null, ...options };
  settings.noDelay ??= true;
  settings.path = null;
  Object.assign(this, { options: settings, requests: {}, sockets: {}, freeSockets: {}, keepAliveMsecs: settings.keepAliveMsecs || 1000, keepAlive: settings.keepAlive || false, maxSockets: settings.maxSockets || Infinity, maxFreeSockets: settings.maxFreeSockets || 256, scheduling: settings.scheduling || 'lifo', maxTotalSockets: settings.maxTotalSockets ?? Infinity, totalSocketCount: 0, defaultPort: settings.defaultPort || 80, protocol: settings.protocol || 'http:' });
  this.on('free', (socket, given) => {
    const name = this.getName(given);
    if (!socket.writable) {
      socket.destroy();
      return;
    }
    const waiting = this.requests[name];
    if (waiting?.length > 0) {
      const request = waiting.shift();
      if (waiting.length === 0) delete this.requests[name];
      useSocket(this, request, socket, false);
      return;
    }
    const request = socket._httpMessage;
    const free = this.freeSockets[name] ??= [];
    if (!request?.shouldKeepAlive || !this.keepAlive || free.length >= this.maxFreeSockets || !this.keepSocketAlive(socket)) {
      if (free.length === 0) delete this.freeSockets[name];
      socket.destroy();
      return;
    }
    socket._httpMessage = null;
    socket[kFree] = true;
    this.removeSocket(socket, given);
    free.push(socket);
    this.totalSocketCount += 1;
  });
}
Object.setPrototypeOf(Agent.prototype, EventEmitter.prototype);
Object.setPrototypeOf(Agent, EventEmitter);
Agent.defaultMaxSockets = Infinity;

Agent.prototype.createConnection = createConnection;

Agent.prototype.getName = function (options = {}) {
  let name = `${options.host || 'localhost'}:${options.port || ''}:${options.localAddress || ''}`;
  if (options.family === 4 || options.family === 6) name += `:${options.family}`;
  if (options.socketPath) name += `:${options.socketPath}`;
  return name;
};

const useSocket = (agent, request, socket, reused) => {
  request.reusedSocket = reused;
  if (reused) agent.reuseSocket(socket, request);
  request.onSocket(socket);
  if (request.timeout !== undefined && request.timeout !== (agent.options.timeout || 0)) socket.setTimeout(request.timeout);
};

Agent.prototype.addRequest = function (request, given, port, localAddress) {
  const options = { __proto__: null, ...(typeof given === 'string' ? { host: given, port, localAddress } : given), ...this.options };
  if (options.socketPath) options.path = options.socketPath;
  const name = this.getName(options);
  this.sockets[name] ??= [];
  const free = this.freeSockets[name];
  while (free?.length > 0 && (free[0].destroyed || !free[0].writable)) free.shift();
  const ready = this.scheduling === 'fifo' ? free?.shift() : free?.pop();
  if (free?.length === 0) delete this.freeSockets[name];
  if (ready) {
    ready[kFree] = false;
    this.sockets[name].push(ready);
    useSocket(this, request, ready, true);
    return;
  }
  const using = this.sockets[name].length;
  if (using < this.maxSockets && this.totalSocketCount < this.maxTotalSockets) {
    this.createSocket(request, options, (error, socket) => {
      if (error) request.onSocket(socket, error);
      else useSocket(this, request, socket, false);
    });
    return;
  }
  if (using === 0) delete this.sockets[name];
  (this.requests[name] ??= []).push(request);
};

Agent.prototype.createSocket = function (request, given, callback) {
  const options = { __proto__: null, ...given, ...this.options };
  if (options.socketPath) options.path = options.socketPath;
  const name = this.getName(options);
  options._agentKey = name;
  options.encoding = null;
  const timeout = request.timeout || this.options.timeout;
  if (timeout) options.timeout = timeout;
  let done = false;
  const created = (error, socket) => {
    if (done) return;
    done = true;
    if (error) {
      callback(error);
      return;
    }
    (this.sockets[name] ??= []).push(socket);
    this.totalSocketCount += 1;
    watch(this, socket, options);
    callback(null, socket);
  };
  const made = this.createConnection(options, created);
  if (made) created(null, made);
};

const watch = (agent, socket, options) => {
  socket.on('free', () => agent.emit('free', socket, options));
  socket.on('close', () => agent.removeSocket(socket, options));
  socket.on('timeout', () => {
    if (socket[kFree]) socket.destroy();
  });
  socket.on('agentRemove', function remove() {
    agent.removeSocket(socket, options);
    socket.removeListener('agentRemove', remove);
  });
};

Agent.prototype.removeSocket = function (socket, options) {
  const name = this.getName(options);
  for (const pool of socket.writable ? [this.sockets] : [this.sockets, this.freeSockets]) {
    const at = pool[name]?.indexOf(socket) ?? -1;
    if (at === -1) continue;
    pool[name].splice(at, 1);
    if (pool[name].length === 0) delete pool[name];
    this.totalSocketCount -= 1;
  }
  const waiting = this.requests[name];
  if (!(waiting?.length > 0) || (this.sockets[name]?.length ?? 0) >= this.maxSockets) return;
  const request = waiting.shift();
  if (waiting.length === 0) delete this.requests[name];
  this.createSocket(request, options, (error, next) => {
    if (error) request.onSocket(next, error);
    else useSocket(this, request, next, false);
  });
};

Agent.prototype.keepSocketAlive = function (socket) {
  socket.setKeepAlive(true, this.keepAliveMsecs);
  socket.unref();
  const hint = /^timeout=(\d+)/.exec(socket._httpMessage?.res?.headers['keep-alive'] ?? '')?.[1];
  const limit = hint === undefined ? Infinity : Number(hint) * 1000 - 1000;
  if (limit <= 0) return false;
  const wait = Math.min(this.options.timeout || 0, limit);
  if (socket.timeout !== wait) socket.setTimeout(wait);
  return true;
};

Agent.prototype.reuseSocket = function (socket) {
  socket.ref();
};

Agent.prototype.destroy = function () {
  for (const pool of [this.freeSockets, this.sockets]) for (const sockets of Object.values(pool)) for (const socket of [...sockets]) socket.destroy();
};

export const globals = { http: new Agent({ keepAlive: true, scheduling: 'lifo', timeout: 5000 }), https: null };

const hostArg = (value, name) => {
  if (value !== null && value !== undefined && typeof value !== 'string') throw argTypeError(`options.${name}`, 'of type string or one of undefined or null', value);
  return value;
};

const fromUrl = (url) => {
  const options = { __proto__: null, protocol: url.protocol, hostname: url.hostname.startsWith('[') ? url.hostname.slice(1, -1) : url.hostname, hash: url.hash, search: url.search, pathname: url.pathname, path: `${url.pathname || ''}${url.search || ''}`, href: url.href };
  if (url.port !== '') options.port = Number(url.port);
  if (url.username || url.password) options.auth = `${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}`;
  return options;
};

const parsedUrl = (text) => {
  try {
    return new URL(text);
  } catch {
    throw codedError(TypeError, 'ERR_INVALID_URL', 'Invalid URL', { input: text });
  }
};

const isUrl = (value) => value instanceof URL || (value?.href && value.protocol && value.auth === undefined && value.path === undefined);

export function ClientRequest(input, options, callback) {
  OutgoingMessage.call(this);
  let base = null;
  if (typeof input === 'string') base = fromUrl(parsedUrl(input));
  else if (isUrl(input)) base = fromUrl(input);
  else [callback, options] = [options, input];
  let listener = callback;
  let settings = options;
  if (typeof settings === 'function') [listener, settings] = [settings, null];
  settings = Object.assign(base ?? { __proto__: null }, settings);
  const defaults = settings._defaultAgent || globals.http;
  let { agent } = settings;
  if (agent === false) agent = new defaults.constructor();
  else if (agent === null || agent === undefined) agent = typeof settings.createConnection === 'function' ? undefined : defaults;
  else if (typeof agent.addRequest !== 'function') throw argTypeError('options.agent', 'one of Agent-like Object, undefined, or false', agent);
  this.agent = agent;
  const protocol = settings.protocol || defaults.protocol;
  const expected = this.agent?.protocol ?? defaults.protocol;
  if (settings.path) {
    const path = String(settings.path);
    if (/[^\u0021-\u00ff]/.test(path)) throw codedError(TypeError, 'ERR_UNESCAPED_CHARACTERS', 'Request path contains unescaped characters');
  }
  if (protocol !== expected) throw codedError(TypeError, 'ERR_INVALID_PROTOCOL', `Protocol "${protocol}" not supported. Expected "${expected}"`);
  const defaultPort = settings.defaultPort || this.agent?.defaultPort;
  settings.port = settings.port || defaultPort || DEFAULT_PORTS[protocol] || 80;
  const { port } = settings;
  const host = settings.host = hostArg(settings.hostname, 'hostname') || hostArg(settings.host, 'host') || 'localhost';
  const setHost = settings.setHost !== undefined ? Boolean(settings.setHost) : settings.setDefaultHeaders !== false;
  this.socketPath = settings.socketPath;
  if (settings.timeout !== undefined) this.timeout = timeoutArg(settings.timeout);
  if (settings.signal) {
    const { signal } = settings;
    const abort = () => this.destroy(Object.assign(new Error('The operation was aborted', { cause: signal.reason }), { name: 'AbortError', code: 'ABORT_ERR' }));
    if (signal.aborted) nextTick(abort);
    else {
      signal.addEventListener('abort', abort, { once: true });
      this.once('close', () => signal.removeEventListener('abort', abort));
    }
  }
  const { method } = settings;
  if (method !== null && method !== undefined && typeof method !== 'string') throw argTypeError('options.method', 'of type string', method);
  if (method && !isToken(method)) throw codedError(TypeError, 'ERR_INVALID_HTTP_TOKEN', `Method must be a valid HTTP token ["${method}"]`);
  this.method = method ? method.toUpperCase() : 'GET';
  Object.assign(this, { maxHeaderSize: settings.maxHeaderSize, insecureHTTPParser: settings.insecureHTTPParser, joinDuplicateHeaders: settings.joinDuplicateHeaders, path: settings.path || '/' });
  if (listener) this.once('response', listener);
  this.useChunkedEncodingByDefault = !NO_CHUNKS.has(this.method);
  Object.assign(this, { _ended: false, res: null, aborted: false, timeoutCb: null, upgradeOrConnect: false, parser: null, maxHeadersCount: null, reusedSocket: false, host, protocol });
  if (this.agent) {
    if (!this.agent.keepAlive && !Number.isFinite(this.agent.maxSockets)) {
      this._last = true;
      this.shouldKeepAlive = false;
    } else {
      this._last = false;
      this.shouldKeepAlive = true;
    }
  }
  const list = Array.isArray(settings.headers);
  if (!list) {
    if (settings.headers) for (const name of Object.keys(settings.headers)) this.setHeader(name, settings.headers[name]);
    if (host && !this.getHeader('host') && setHost) {
      const shown = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
      this.setHeader('Host', port && +port !== (defaultPort ?? DEFAULT_PORTS[protocol]) ? `${shown}:${port}` : shown);
    }
    if (settings.auth && !this.getHeader('Authorization')) this.setHeader('Authorization', `Basic ${Buffer.from(settings.auth).toString('base64')}`);
    if (this.getHeader('expect')) {
      if (this._header) throw codedError(Error, 'ERR_HTTP_HEADERS_SENT', 'Cannot render headers after they are sent to the client');
      this._storeHeader(startLine(this), outgoingFields(this));
    }
  } else this._storeHeader(startLine(this), settings.headers);
  joinUnique(this, settings.uniqueHeaders);
  settings[kWeb] ??= protocol;
  if (this.agent) {
    this.agent.addRequest(this, settings);
    return;
  }
  this._last = true;
  this.shouldKeepAlive = false;
  let given = false;
  const connect = (error, socket) => {
    if (given) return;
    given = true;
    if (error) nextTick(() => this.emit('error', error));
    else this.onSocket(socket);
  };
  const made = typeof settings.createConnection === 'function' ? settings.createConnection(settings, connect) : createConnection(settings);
  if (made) connect(null, made);
}
Object.setPrototypeOf(ClientRequest.prototype, OutgoingMessage.prototype);
Object.setPrototypeOf(ClientRequest, OutgoingMessage);

const timeoutArg = (msecs) => {
  if (typeof msecs !== 'number') throw argTypeError('timeout', 'of type number', msecs);
  return msecs > 0 && Number.isFinite(msecs) ? msecs : 0;
};

const startLine = (request) => `${request.method} ${request.path} HTTP/1.1\r\n`;

ClientRequest.prototype._implicitHeader = function () {
  if (this._header) throw codedError(Error, 'ERR_HTTP_HEADERS_SENT', 'Cannot render headers after they are sent to the client');
  this._storeHeader(startLine(this), outgoingFields(this) ?? {});
};

ClientRequest.prototype.abort = function () {
  if (this.aborted) return;
  this.aborted = true;
  nextTick(() => this.emit('abort'));
  this.destroy();
};

ClientRequest.prototype.destroy = function (error) {
  if (this.destroyed) return this;
  this.destroyed = true;
  this.res?._dump();
  if (this.writableFinished && this.res?.complete) return this;
  this[kError] = error;
  this.socket?.destroy(error);
  return this;
};

const closed = (request) => {
  request._closed = true;
  request.emit('close');
};

const abandoned = (request, error, socket) => {
  const failure = error ?? (request.aborted ? null : connReset('socket hang up'));
  if (failure && !socket?._hadError) request.emit('error', failure);
  closed(request);
};

ClientRequest.prototype.onSocket = function (socket, error) {
  nextTick(() => {
    if (!this.destroyed && !error) {
      engage(this, socket);
      this._flush();
      return;
    }
    this.destroyed = true;
    const failure = error ?? this[kError];
    if (socket && !error && this.agent && !socket.destroyed) {
      socket.emit('free');
      abandoned(this, failure, null);
    } else if (socket) {
      const over = () => abandoned(this, failure, null);
      socket.on('error', () => {});
      if (socket.closed) over();
      else socket.once('close', over);
      socket.destroy(failure ?? undefined);
    } else abandoned(this, failure, null);
  });
};

const engage = (request, socket) => {
  request.socket = socket;
  socket._httpMessage = request;
  let response = null;
  const deaf = (...names) => {
    for (const name of names) socket.removeListener(name, listeners[name]);
  };
  const slow = () => request.res?.emit('timeout');
  const kept = () => {
    if (request.timeoutCb) {
      socket.setTimeout(0, request.timeoutCb);
      request.timeoutCb = null;
    }
    deaf('close', 'error', 'data', 'end', 'drain');
    nextTick(() => {
      closed(request);
      request.socket?.emit('free');
    });
    request.destroyed = true;
    if (request.res) request.res.socket = null;
  };
  const answered = () => {
    socket.removeListener('timeout', slow);
    request._ended = true;
    if (!request.shouldKeepAlive) {
      if (socket.writable) socket.destroySoon?.();
    } else if (request.writableFinished && !request.res.aborted) kept();
  };
  const head = ({ statusCode, statusMessage, major, minor, headers, upgrade, keepAlive }) => {
    if (request.res) {
      socket.destroy();
      response = null;
      return 'no-body';
    }
    const message = new IncomingMessage(socket);
    Object.assign(message, { httpVersionMajor: major, httpVersionMinor: minor, httpVersion: `${major}.${minor}`, joinDuplicateHeaders: request.joinDuplicateHeaders === true, statusCode, statusMessage, rawHeaders: headers, upgrade });
    request.res = message;
    response = message;
    if (upgrade || request.method === 'CONNECT') {
      message.upgrade = true;
      return 'upgrade';
    }
    if (statusCode < 200) {
      request.res = null;
      response = null;
      if (statusCode === 100) request.emit('continue');
      request.emit('information', { statusCode, statusMessage, httpVersion: message.httpVersion, httpVersionMajor: major, httpVersionMinor: minor, headers: message.headers, rawHeaders: headers });
      return 'no-body';
    }
    if (request.shouldKeepAlive && !keepAlive && !request.upgradeOrConnect) request.shouldKeepAlive = false;
    message.req = request;
    message.on('end', answered);
    request.on('finish', () => {
      if (request.shouldKeepAlive && request._ended && !request.destroyed) kept();
    });
    socket.on('timeout', slow);
    if (request.aborted || !request.emit('response', message)) message._dump();
    return request.method === 'HEAD' ? 'no-body' : undefined;
  };
  const body = (bytes) => {
    if (response && !response._dumped && !response.push(bytes)) socket.pause();
  };
  const end = (trailers) => {
    if (!response) return;
    response.complete = true;
    response.rawTrailers = trailers;
    response.push(null);
    socket.resume();
  };
  const upgrade = (rest) => {
    const name = request.method === 'CONNECT' ? 'connect' : 'upgrade';
    deaf('data', 'end', 'drain');
    if (request.timeoutCb) socket.removeListener('timeout', request.timeoutCb);
    if (request.listenerCount(name) === 0) {
      socket.destroy();
      return;
    }
    request.upgradeOrConnect = true;
    socket.emit('agentRemove');
    deaf('close', 'error');
    socket._httpMessage = null;
    socket.readableFlowing = null;
    response.complete = true;
    response.push(null);
    request.emit(name, response, socket, rest);
    request.destroyed = true;
    closed(request);
  };
  const parser = new MessageParser('response', { head, body, end, upgrade }, { maxHeaderSize: request.maxHeaderSize });
  const listeners = {
    data: (bytes) => {
      const error = parser.feed(bytes);
      if (!error) return;
      deaf('data', 'end');
      socket.destroy();
      socket._hadError = true;
      request.emit('error', error);
    },
    end: () => {
      if (!request.res && !socket._hadError) {
        socket._hadError = true;
        request.emit('error', connReset('socket hang up'));
      }
      parser.finish();
      socket.destroy();
    },
    error: (error) => {
      socket._hadError = true;
      request.emit('error', error);
      request[kError] ??= error;
      parser.finish();
      deaf('data', 'end');
      socket.destroy();
    },
    close: () => {
      const { res } = request;
      request.destroyed = true;
      if (res) {
        if (!res.complete) res.destroy(Object.assign(connReset('aborted'), request[kError] ? { cause: request[kError] } : {}));
        closed(request);
        if (!res.aborted && res.readable) res.push(null);
      } else {
        if (!socket._hadError) {
          socket._hadError = true;
          request.emit('error', connReset('socket hang up'));
        }
        closed(request);
      }
      request.outputData.length = 0;
      parser.finish();
    },
    drain: () => request._drained(),
  };
  request.parser = parser;
  for (const [name, listener] of Object.entries(listeners)) socket.on(name, listener);
  if (request.timeout !== undefined || request.agent?.options?.timeout) listenTimeout(request);
  request.emit('socket', socket);
};

const listenTimeout = (request) => {
  if (request.timeoutCb) return;
  request.timeoutCb = function () {
    this._httpMessage?.emit('timeout');
  };
  if (request.socket) request.socket.once('timeout', request.timeoutCb);
  else request.on('socket', (socket) => socket.once('timeout', request.timeoutCb));
};

ClientRequest.prototype.setTimeout = function (msecs, callback) {
  if (this._ended) return this;
  listenTimeout(this);
  const wait = timeoutArg(msecs);
  if (callback) this.once('timeout', callback);
  if (this.socket) this.socket.setTimeout(wait);
  else this.once('socket', (socket) => socket.setTimeout(wait));
  return this;
};

for (const name of ['setNoDelay', 'setSocketKeepAlive']) {
  ClientRequest.prototype[name] = function (...args) {
    if (this.socket) this.socket[name === 'setNoDelay' ? name : 'setKeepAlive'](...args);
    else this.once('socket', () => this[name](...args));
  };
}

ClientRequest.prototype.clearTimeout = function (callback) {
  this.setTimeout(0, callback);
};

export const request = (url, options, callback) => new ClientRequest(url, options, callback);

export const get = (url, options, callback) => {
  const made = request(url, options, callback);
  made.end();
  return made;
};
