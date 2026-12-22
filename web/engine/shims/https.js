import { Agent as HttpAgent, ClientRequest, globals } from './http-client.js';
import { Server as HttpServer } from './http-server.js';
import tls from './tls.js';

const NAME_PARTS = ['ca', 'cert', 'clientCertEngine', 'ciphers', 'key', 'pfx', 'rejectUnauthorized', 'servername', 'minVersion', 'maxVersion', 'secureProtocol', 'crl', 'honorCipherOrder', 'ecdhCurve', 'dhparam', 'secureOptions', 'sessionIdContext', 'sigalgs', 'privateKeyIdentifier', 'privateKeyEngine', 'secureContext', 'allowPartialTrustChain', 'ALPNProtocols', 'certificateCompression', 'minDHSize', 'pskCallback', 'requestOCSP', 'session'];

export function Agent(options) {
  if (!(this instanceof Agent)) return new Agent(options);
  HttpAgent.call(this, { __proto__: null, defaultPort: 443, protocol: 'https:', ...options });
  this.maxCachedSessions = this.options.maxCachedSessions ?? 100;
}
Object.setPrototypeOf(Agent.prototype, HttpAgent.prototype);
Object.setPrototypeOf(Agent, HttpAgent);

Agent.prototype.createConnection = (...args) => tls.connect(...args);

Agent.prototype.getName = function (options = {}) {
  let name = HttpAgent.prototype.getName.call(this, options);
  for (const part of NAME_PARTS) name += `:${part === 'servername' && options.servername === options.host ? '' : options[part] ?? ''}`;
  return name;
};

globals.https = new Agent({ keepAlive: true, scheduling: 'lifo', timeout: 5000 });

export function Server(options, listener) {
  if (!(this instanceof Server)) return new Server(options, listener);
  HttpServer.call(this, options, listener);
  this.prependListener('connection', (socket) => Object.assign(socket, { encrypted: true, authorized: false, alpnProtocol: false, servername: false }));
  this.on('connection', (socket) => this.emit('secureConnection', socket));
}
Object.setPrototypeOf(Server.prototype, HttpServer.prototype);
Object.setPrototypeOf(Server, HttpServer);
Server.prototype.setSecureContext = () => {};

export const createServer = (options, listener) => new Server(options, listener);

export const request = (...args) => {
  let options = {};
  if (typeof args[0] === 'string' || args[0] instanceof URL || (args[0]?.href && args[0].protocol && args[0].path === undefined)) {
    const url = new ClientUrl(args.shift());
    options = url.options;
  }
  if (args[0] && typeof args[0] !== 'function') Object.assign(options, args.shift());
  options._defaultAgent = globals.https;
  return new ClientRequest(options, ...args);
};

class ClientUrl {
  constructor(given) {
    const url = given instanceof URL ? given : new URL(String(given.href ?? given));
    this.options = { protocol: url.protocol, hostname: url.hostname.replace(/^\[(.*)\]$/, '$1'), hash: url.hash, search: url.search, pathname: url.pathname, path: `${url.pathname}${url.search}`, href: url.href };
    if (url.port !== '') this.options.port = Number(url.port);
    if (url.username || url.password) this.options.auth = `${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}`;
  }
}

export const get = (...args) => {
  const made = request(...args);
  made.end();
  return made;
};

const https = { Agent, Server, createServer, get, request };
Object.defineProperty(https, 'globalAgent', { configurable: true, enumerable: true, get: () => globals.https, set: (agent) => {
  globals.https = agent;
} });

export default https;
