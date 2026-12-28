import { EventEmitter } from "./events.js";
class TLSSocket extends EventEmitter {
  authorized = false;
  encrypted = true;
  constructor(_socket, _options) {
    super();
  }
  getPeerCertificate(_detailed) {
    return {};
  }
  getCipher() {
    return null;
  }
  getProtocol() {
    return null;
  }
  setServername(_name) {
  }
  renegotiate(_options, _callback) {
    return false;
  }
}
class Server extends EventEmitter {
  constructor(_options, _connectionListener) {
    super();
  }
  listen(..._args) {
    return this;
  }
  close(_callback) {
    return this;
  }
  address() {
    return null;
  }
  getTicketKeys() {
    return Buffer.from("");
  }
  setTicketKeys(_keys) {
  }
  setSecureContext(_options) {
  }
}
function createServer(_options, _connectionListener) {
  return new Server(_options, _connectionListener);
}
function connect(_options, _callback) {
  const socket = new TLSSocket();
  if (_callback) {
    setTimeout(_callback, 0);
  }
  return socket;
}
const createSecureContext = (_options) => ({});
const getCiphers = () => ["TLS_AES_256_GCM_SHA384", "TLS_AES_128_GCM_SHA256"];
const DEFAULT_ECDH_CURVE = "auto";
const DEFAULT_MAX_VERSION = "TLSv1.3";
const DEFAULT_MIN_VERSION = "TLSv1.2";
const rootCertificates = [];
var stdin_default = {
  TLSSocket,
  Server,
  createServer,
  connect,
  createSecureContext,
  getCiphers,
  DEFAULT_ECDH_CURVE,
  DEFAULT_MAX_VERSION,
  DEFAULT_MIN_VERSION,
  rootCertificates
};
export {
  DEFAULT_ECDH_CURVE,
  DEFAULT_MAX_VERSION,
  DEFAULT_MIN_VERSION,
  Server,
  TLSSocket,
  connect,
  createSecureContext,
  createServer,
  stdin_default as default,
  getCiphers,
  rootCertificates
};
