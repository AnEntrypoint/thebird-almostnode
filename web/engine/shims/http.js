import { Agent, ClientRequest, get, globals, request } from './http-client.js';
import { IncomingMessage, OutgoingMessage, validateHeaderName, validateHeaderValue } from './http-messages.js';
import { METHODS, isHeaderValue, isToken } from './http-parser.js';
import { Server, ServerResponse, createServer } from './http-server.js';
import { STATUS_CODES } from './http-status.js';
import { openGateway } from './web-gateway.js';

openGateway();

const http = {
  METHODS: [...METHODS],
  STATUS_CODES,
  Agent,
  ClientRequest,
  IncomingMessage,
  OutgoingMessage,
  Server,
  ServerResponse,
  createServer,
  _connectionListener(socket) {
    this.emit('connection', socket);
  },
  isValidHeaderName: (name) => typeof name === 'string' && isToken(name),
  isValidHeaderValue: (value) => value !== undefined && typeof value !== 'symbol' && isHeaderValue(`${value}`),
  validateHeaderName,
  validateHeaderValue,
  get,
  request,
  setMaxIdleHTTPParsers: () => {},
  setGlobalProxyFromEnv: () => () => {},
  maxHeaderSize: 16384,
};

Object.defineProperty(http, 'globalAgent', { configurable: true, enumerable: true, get: () => globals.http, set: (agent) => {
  globals.http = agent;
} });
for (const name of ['WebSocket', 'CloseEvent', 'MessageEvent']) Object.defineProperty(http, name, { configurable: true, enumerable: true, get: () => globalThis[name] });

export const internals = {
  _http_agent: { Agent, globalAgent: globals.http },
  _http_client: { ClientRequest },
  _http_common: { methods: [...METHODS], _checkIsHttpToken: (text) => /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(text), _checkInvalidHeaderChar: (text) => /[^\t\x20-\x7e\x80-\xff]/.test(text), CRLF: '\r\n' },
  _http_incoming: { IncomingMessage },
  _http_outgoing: { OutgoingMessage, validateHeaderName, validateHeaderValue },
  _http_server: { STATUS_CODES, Server, ServerResponse },
};

export { fetchLocalServer, NODE_FETCH_HEADERS } from './local-fetch.js';
export { getAllServers, getServer, setServerCloseCallback, setServerListenCallback } from './http-server.js';
export default http;
