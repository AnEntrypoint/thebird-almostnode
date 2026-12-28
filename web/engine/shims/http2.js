import { EventEmitter } from "./events.js";
class Http2Session extends EventEmitter {
  close(_callback) {
    if (_callback) setTimeout(_callback, 0);
  }
  destroy(_error, _code) {
  }
  get destroyed() {
    return false;
  }
  get encrypted() {
    return false;
  }
  get closed() {
    return false;
  }
  ping(_callback) {
    return false;
  }
  ref() {
  }
  unref() {
  }
  setTimeout(_msecs, _callback) {
  }
}
class ClientHttp2Session extends Http2Session {
}
class ServerHttp2Session extends Http2Session {
}
class Http2Stream extends EventEmitter {
  close(_code, _callback) {
  }
  get id() {
    return 0;
  }
  get pending() {
    return false;
  }
  get destroyed() {
    return false;
  }
  get closed() {
    return false;
  }
  priority(_options) {
  }
  setTimeout(_msecs, _callback) {
  }
  end(_data, _encoding, _callback) {
  }
}
class Http2ServerRequest extends EventEmitter {
}
class Http2ServerResponse extends EventEmitter {
  writeHead(_statusCode, _headers) {
    return this;
  }
  end(_data) {
  }
}
function createServer(_options, _onRequestHandler) {
  return new EventEmitter();
}
function createSecureServer(_options, _onRequestHandler) {
  return new EventEmitter();
}
function connect(_authority, _options, _listener) {
  return new ClientHttp2Session();
}
const constants = {
  NGHTTP2_SESSION_SERVER: 0,
  NGHTTP2_SESSION_CLIENT: 1,
  HTTP2_HEADER_STATUS: ":status",
  HTTP2_HEADER_METHOD: ":method",
  HTTP2_HEADER_AUTHORITY: ":authority",
  HTTP2_HEADER_SCHEME: ":scheme",
  HTTP2_HEADER_PATH: ":path",
  HTTP_STATUS_OK: 200,
  HTTP_STATUS_NOT_FOUND: 404
};
function getDefaultSettings() {
  return {};
}
function getPackedSettings(_settings) {
  return Buffer.from("");
}
function getUnpackedSettings(_buf) {
  return {};
}
const sensitiveHeaders =  Symbol("sensitiveHeaders");
var stdin_default = {
  Http2Session,
  ClientHttp2Session,
  ServerHttp2Session,
  Http2Stream,
  Http2ServerRequest,
  Http2ServerResponse,
  createServer,
  createSecureServer,
  connect,
  constants,
  getDefaultSettings,
  getPackedSettings,
  getUnpackedSettings,
  sensitiveHeaders
};
export {
  ClientHttp2Session,
  Http2ServerRequest,
  Http2ServerResponse,
  Http2Session,
  Http2Stream,
  ServerHttp2Session,
  connect,
  constants,
  createSecureServer,
  createServer,
  stdin_default as default,
  getDefaultSettings,
  getPackedSettings,
  getUnpackedSettings,
  sensitiveHeaders
};
