import { Server as NetServer, Socket, kWeb } from './net.js';
import { Buffer } from './stream.js';

const CIPHERS = ['tls_aes_256_gcm_sha384', 'tls_chacha20_poly1305_sha256', 'tls_aes_128_gcm_sha256'];

export function TLSSocket(socket, options) {
  const settings = { ...options };
  Socket.call(this, settings);
  Object.assign(this, { encrypted: true, authorized: false, authorizationError: null, alpnProtocol: null, servername: settings.servername ?? null });
  if (socket) under(this, socket);
}
Object.setPrototypeOf(TLSSocket.prototype, Socket.prototype);
Object.setPrototypeOf(TLSSocket, Socket);

const under = (secure, socket) => {
  secure._parent = socket;
  secure._write = (chunk, encoding, callback) => socket.write(chunk, encoding, callback);
  secure._writev = null;
  secure._final = (callback) => socket.end(callback);
  secure._read = () => socket.resume();
  secure._destroy = (error, callback) => {
    socket.destroy();
    callback(error);
  };
  socket.on('data', (chunk) => {
    if (!secure.push(chunk)) socket.pause();
  });
  socket.on('end', () => secure.push(null));
  socket.on('error', (error) => secure.destroy(error));
  socket.on('close', () => secure.destroy());
};

const trusted = (socket) => {
  if (socket.destroyed) return;
  socket.authorized = true;
  socket.emit('secure');
  socket.emit('secureConnect');
};

Object.assign(TLSSocket.prototype, {
  getPeerCertificate: () => ({}),
  getCertificate: () => ({}),
  getCipher: () => ({ name: 'TLS_AES_256_GCM_SHA384', standardName: 'TLS_AES_256_GCM_SHA384', version: 'TLSv1.3' }),
  getProtocol: () => 'TLSv1.3',
  getSession: () => undefined,
  isSessionReused: () => false,
  getEphemeralKeyInfo: () => ({}),
  setServername(name) {
    this.servername = name;
  },
  setMaxSendFragment: () => true,
  renegotiate: () => false,
  disableRenegotiation: () => {},
  enableTrace: () => {},
});

export const connect = (...args) => {
  const callback = typeof args.at(-1) === 'function' ? args.pop() : undefined;
  const [first, second, third] = args;
  const options = typeof first === 'object' && first !== null ? { ...first } : { port: first, ...(typeof second === 'string' ? { host: second, ...third } : second) };
  if (options.path && options.port) delete options.path;
  options[kWeb] ??= 'https:';
  const socket = new TLSSocket(options.socket, options);
  if (callback) socket.once('secureConnect', callback);
  if (options.timeout) socket.setTimeout(options.timeout);
  if (options.socket) queueMicrotask(() => trusted(socket));
  else {
    socket.once('connect', () => trusted(socket));
    socket.connect(options);
  }
  return socket;
};

export function Server(options, listener) {
  if (!(this instanceof Server)) return new Server(options, listener);
  const handler = typeof options === 'function' ? options : listener;
  NetServer.call(this, typeof options === 'function' ? {} : options);
  if (handler) this.on('secureConnection', handler);
  this.on('connection', (socket) => {
    Object.assign(socket, { encrypted: true, authorized: false, alpnProtocol: false, servername: false });
    this.emit('secureConnection', socket);
  });
}
Object.setPrototypeOf(Server.prototype, NetServer.prototype);
Object.setPrototypeOf(Server, NetServer);
Object.assign(Server.prototype, { getTicketKeys: () => Buffer.alloc(48), setTicketKeys: () => {}, setSecureContext: () => {}, addContext: () => {} });

export const createServer = (options, listener) => new Server(options, listener);
export class SecureContext {}
export const createSecureContext = () => new SecureContext();

export default {
  CLIENT_RENEG_LIMIT: 3,
  CLIENT_RENEG_WINDOW: 600,
  getCiphers: () => [...CIPHERS],
  rootCertificates: [],
  getCACertificates: () => [],
  convertALPNProtocols: (protocols, out) => {
    if (Array.isArray(protocols)) out.ALPNProtocols = Buffer.concat(protocols.map((name) => Buffer.concat([Buffer.from([name.length]), Buffer.from(name)])));
  },
  checkServerIdentity: () => undefined,
  createSecureContext,
  SecureContext,
  TLSSocket,
  Server,
  createServer,
  connect,
  DEFAULT_CIPHERS: CIPHERS.join(':').toUpperCase(),
  DEFAULT_ECDH_CURVE: 'auto',
  DEFAULT_MIN_VERSION: 'TLSv1.2',
  DEFAULT_MAX_VERSION: 'TLSv1.3',
};
