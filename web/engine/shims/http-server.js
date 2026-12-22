import { argTypeError, codedError, described } from '../../arg-errors.js';
import { IncomingMessage, OutgoingMessage, connReset, joinUnique, outgoingFields } from './http-messages.js';
import { MessageParser, isHeaderValue } from './http-parser.js';
import { STATUS_CODES } from './http-status.js';
import { nextTick } from './io-scope.js';
import { Server as NetServer } from './net.js';

const kState = Symbol('http server connections');
const CRLF = '\r\n';

export function ServerResponse(request, options) {
  OutgoingMessage.call(this, options);
  if (request.method === 'HEAD') this._hasBody = false;
  Object.assign(this, { req: request, sendDate: true, _sent100: false, _expect_continue: false, statusCode: 200, statusMessage: undefined });
  if (request.httpVersionMajor < 1 || request.httpVersionMinor < 1) {
    this.useChunkedEncodingByDefault = /chunked/i.test(request.headers.te);
    this.shouldKeepAlive = false;
  }
}
Object.setPrototypeOf(ServerResponse.prototype, OutgoingMessage.prototype);
Object.setPrototypeOf(ServerResponse, OutgoingMessage);

function responseClosed() {
  if (this._httpMessage) closed(this._httpMessage);
}

const closed = (response) => {
  response.destroyed = true;
  if (response._closed) return;
  response._closed = true;
  response.emit('close');
};

ServerResponse.prototype.assignSocket = function (socket) {
  if (socket._httpMessage) throw codedError(Error, 'ERR_HTTP_SOCKET_ASSIGNED', 'ServerResponse has an already assigned socket');
  socket._httpMessage = this;
  socket.on('close', responseClosed);
  this.socket = socket;
  this.emit('socket', socket);
  this._flush();
};

ServerResponse.prototype.detachSocket = function (socket) {
  socket.removeListener('close', responseClosed);
  socket._httpMessage = null;
  this.socket = null;
};

ServerResponse.prototype.writeContinue = function (callback) {
  this._writeRaw(`HTTP/1.1 100 Continue${CRLF}${CRLF}`, 'latin1', callback);
  this._sent100 = true;
};

ServerResponse.prototype.writeProcessing = function (callback) {
  this._writeRaw(`HTTP/1.1 102 Processing${CRLF}${CRLF}`, 'latin1', callback);
};

ServerResponse.prototype.writeEarlyHints = function (hints, callback) {
  if (typeof hints !== 'object' || hints === null) throw argTypeError('hints', 'of type object', hints);
  if (!hints.link || hints.link.length === 0) return;
  let head = `HTTP/1.1 103 Early Hints${CRLF}Link: ${[hints.link].flat().join(', ')}${CRLF}`;
  for (const [name, value] of Object.entries(hints)) if (name !== 'link') head += `${name}: ${value}${CRLF}`;
  this._writeRaw(head + CRLF, 'latin1', callback);
};

ServerResponse.prototype._implicitHeader = function () {
  this.writeHead(this.statusCode);
};

ServerResponse.prototype.writeHead = function (status, reason, given) {
  if (this._header) throw codedError(Error, 'ERR_HTTP_HEADERS_SENT', 'Cannot write headers after they are sent to the client');
  const original = status;
  const statusCode = status | 0;
  if (statusCode < 100 || statusCode > 999) throw codedError(RangeError, 'ERR_HTTP_INVALID_STATUS_CODE', `Invalid status code: ${original}`);
  let headers = given;
  if (typeof reason === 'string') this.statusMessage = reason;
  else {
    this.statusMessage ||= STATUS_CODES[statusCode] || 'unknown';
    headers ??= reason;
  }
  this.statusCode = statusCode;
  let fields = headers;
  if (outgoingFields(this)) {
    if (Array.isArray(headers)) {
      const pairs = Array.isArray(headers[0]) ? headers : headers.flatMap((name, index) => (index % 2 === 0 ? [[name, headers[index + 1]]] : []));
      if (headers.length > 0 && !Array.isArray(headers[0]) && headers.length % 2 !== 0) throw codedError(TypeError, 'ERR_INVALID_ARG_VALUE', `The argument 'headers' is invalid. Received ${described(headers)}`);
      for (const [name] of pairs) this.removeHeader(name);
      for (const [name, value] of pairs) if (name) this.appendHeader(name, value);
    } else for (const name of Object.keys(headers ?? {})) if (name) this.setHeader(name, headers[name]);
    fields = outgoingFields(this);
  }
  if (!isHeaderValue(this.statusMessage)) throw codedError(TypeError, 'ERR_INVALID_CHAR', 'Invalid character in statusMessage');
  if (statusCode === 204 || statusCode === 304 || statusCode < 200) this._hasBody = false;
  if (this._expect_continue && !this._sent100) this.shouldKeepAlive = false;
  this._storeHeader(`HTTP/1.1 ${statusCode} ${this.statusMessage}${CRLF}`, fields);
  return this;
};

ServerResponse.prototype.writeHeader = ServerResponse.prototype.writeHead;

export function Server(options, listener) {
  if (!(this instanceof Server)) return new Server(options, listener);
  const settings = typeof options === 'function' || options === undefined || options === null ? {} : options;
  if (typeof settings !== 'object') throw argTypeError('options', 'of type object', options);
  const handler = typeof options === 'function' ? options : listener;
  NetServer.call(this, { allowHalfOpen: true, highWaterMark: settings.highWaterMark });
  Object.assign(this, { httpAllowHalfOpen: false, timeout: 0, maxHeadersCount: null, maxRequestsPerSocket: 0, keepAliveTimeout: settings.keepAliveTimeout ?? 5000, headersTimeout: settings.headersTimeout ?? 60000, requestTimeout: settings.requestTimeout ?? 300000, maxHeaderSize: settings.maxHeaderSize, requireHostHeader: settings.requireHostHeader ?? true, joinDuplicateHeaders: settings.joinDuplicateHeaders });
  Object.defineProperty(this, kState, { value: { sockets: new Map(), Request: settings.IncomingMessage ?? IncomingMessage, Response: settings.ServerResponse ?? ServerResponse, unique: settings.uniqueHeaders } });
  if (handler) this.on('request', handler);
  this.on('connection', (socket) => connected(this, socket));
  this.on('listening', () => registered(this));
}
Object.setPrototypeOf(Server.prototype, NetServer.prototype);
Object.setPrototypeOf(Server, NetServer);

Server.prototype.setTimeout = function (msecs, callback) {
  this.timeout = msecs;
  if (callback) this.on('timeout', callback);
  return this;
};

Server.prototype.closeIdleConnections = function () {
  for (const [socket, state] of this[kState].sockets) if (state.outgoing.length === 0 && !socket._httpMessage && state.request === null && state.served) socket.destroy();
};

Server.prototype.closeAllConnections = function () {
  for (const socket of [...this[kState].sockets.keys()]) socket.destroy();
};

Server.prototype.close = function (callback) {
  const address = this.address();
  this.closeIdleConnections();
  NetServer.prototype.close.call(this, callback);
  if (address && typeof address === 'object') unregistered(this, address.port);
  return this;
};

const registry = new Map();
const watchers = { listen: null, close: null };

const registered = (server) => {
  const address = server.address();
  if (!address || typeof address !== 'object') return;
  registry.set(address.port, server);
  watchers.listen?.(address.port, server);
};

const unregistered = (server, port) => {
  if (registry.get(port) !== server) return;
  registry.delete(port);
  watchers.close?.(port);
};

Server.prototype._drop = function () {
  const address = this.address();
  NetServer.prototype._drop.call(this);
  if (address && typeof address === 'object') unregistered(this, address.port);
};

export const getServer = (port) => registry.get(port);
export const getAllServers = () => new Map(registry);
export const setServerListenCallback = (callback) => {
  watchers.listen = callback;
};
export const setServerCloseCallback = (callback) => {
  watchers.close = callback;
};

const BAD_REQUEST = { HPE_HEADER_OVERFLOW: '431 Request Header Fields Too Large', HPE_CHUNK_EXTENSIONS_OVERFLOW: '413 Payload Too Large', ERR_HTTP_REQUEST_TIMEOUT: '408 Request Timeout' };

const failed = (server, socket, error) => {
  if (server.emit('clientError', error, socket)) return;
  if (socket.writable && !socket._httpMessage?._headerSent) socket.write(`HTTP/1.1 ${BAD_REQUEST[error.code] ?? '400 Bad Request'}${CRLF}Connection: close${CRLF}${CRLF}`, 'latin1');
  socket.destroySoon();
};

const answered = (server, socket, state, request, response) => {
  state.incoming.shift();
  if (!request._consuming && !request._readableState.resumeScheduled) request._dump();
  response.detachSocket(socket);
  nextTick(closed, response);
  state.served = true;
  if (response._last) {
    socket.destroySoon();
    return;
  }
  const next = state.outgoing.shift();
  if (next) {
    next.assignSocket(socket);
    return;
  }
  if (!server.listening && socket.server === server) {
    socket.destroySoon();
    return;
  }
  if (server.keepAliveTimeout > 0) {
    socket.setTimeout(server.keepAliveTimeout + 1000);
    state.waiting = true;
  }
};

const connected = (server, socket) => {
  const { sockets, Request, Response, unique } = server[kState];
  const state = { incoming: [], outgoing: [], request: null, waiting: false, served: false, count: 0 };
  sockets.set(socket, state);
  socket._httpMessage = null;
  const head = ({ method, url, major, minor, headers, upgrade, keepAlive }) => {
    const request = new Request(socket);
    Object.assign(request, { httpVersionMajor: major, httpVersionMinor: minor, httpVersion: `${major}.${minor}`, joinDuplicateHeaders: server.joinDuplicateHeaders === true, method, url, rawHeaders: headers });
    if (server.maxHeadersCount > 0) request.rawHeaders = headers.slice(0, server.maxHeadersCount * 2);
    if (state.waiting) {
      socket.setTimeout(server.timeout);
      state.waiting = false;
    }
    if (upgrade && server.listenerCount(method === 'CONNECT' ? 'connect' : 'upgrade') > 0) {
      request.upgrade = true;
      state.request = request;
      return 'upgrade';
    }
    request.upgrade = false;
    if (method === 'CONNECT') {
      socket.destroy();
      return 'no-body';
    }
    state.request = request;
    state.incoming.push(request);
    state.count += 1;
    const response = new Response(request);
    response._keepAliveTimeout = server.keepAliveTimeout;
    if (server.maxRequestsPerSocket > 0) response.maxRequestsOnConnectionReached = server.maxRequestsPerSocket <= state.count;
    response.shouldKeepAlive = keepAlive && response.shouldKeepAlive;
    if (unique) joinUnique(response, unique);
    if (socket._httpMessage) state.outgoing.push(response);
    else response.assignSocket(socket);
    response.on('finish', () => answered(server, socket, state, request, response));
    if (server.maxRequestsPerSocket > 0 && server.maxRequestsPerSocket < state.count) {
      server.emit('dropRequest', request, socket);
      response.writeHead(503);
      response.end();
      return undefined;
    }
    state.begin = () => {
      if (server.requireHostHeader && major === 1 && minor === 1 && request.headers.host === undefined) {
        response.writeHead(400, ['Connection', 'close']);
        response.end();
        return;
      }
      if (request.headers.expect !== undefined && major === 1 && minor === 1) {
        if (/^100-continue$/i.test(request.headers.expect)) {
          response._expect_continue = true;
          if (server.listenerCount('checkContinue') > 0) {
            server.emit('checkContinue', request, response);
            return;
          }
          response.writeContinue();
        } else {
          if (server.listenerCount('checkExpectation') > 0) server.emit('checkExpectation', request, response);
          else {
            response.writeHead(417);
            response.end();
          }
          return;
        }
      }
      server.emit('request', request, response);
    };
    state.begin();
    return undefined;
  };
  const body = (bytes) => {
    const { request } = state;
    if (request && !request._dumped && !request.push(bytes)) socket.pause();
  };
  const end = (trailers) => {
    const { request } = state;
    if (!request) return;
    request.complete = true;
    request.rawTrailers = trailers;
    state.request = null;
    request.push(null);
    socket.resume();
  };
  const upgrade = (rest) => {
    const { request } = state;
    for (const [name, listener] of Object.entries(listeners)) socket.removeListener(name, listener);
    sockets.delete(socket);
    socket.readableFlowing = null;
    request.complete = true;
    request.push(null);
    server.emit(request.method === 'CONNECT' ? 'connect' : 'upgrade', request, socket, rest);
  };
  const parser = new MessageParser('request', { head, body, end, upgrade }, { maxHeaderSize: server.maxHeaderSize });
  const listeners = {
    data: (bytes) => {
      const error = parser.feed(bytes);
      if (error) failed(server, socket, error);
    },
    end: () => {
      const error = parser.finish();
      if (error) failed(server, socket, error);
      else if (!server.httpAllowHalfOpen) socket.end();
      else if (state.outgoing.length > 0) state.outgoing.at(-1)._last = true;
      else if (socket._httpMessage) socket._httpMessage._last = true;
      else socket.end();
    },
    close: () => {
      sockets.delete(socket);
      for (const request of state.incoming.splice(0)) request.destroy(connReset('aborted'));
    },
    error: (error) => {
      if (server.emit('clientError', error, socket)) return;
      socket.destroy(error);
    },
    drain: () => socket._httpMessage?._drained(),
    timeout: () => {
      const request = state.incoming[0];
      const response = socket._httpMessage;
      const heard = [request && !request.complete && request.emit('timeout', socket), response?.emit('timeout', socket), server.emit('timeout', socket)];
      if (!heard.some(Boolean)) socket.destroy();
    },
  };
  for (const [name, listener] of Object.entries(listeners)) socket.on(name, listener);
  if (server.timeout) socket.setTimeout(server.timeout);
};

export const createServer = (options, listener) => new Server(options, listener);
