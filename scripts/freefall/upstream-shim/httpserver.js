import { Server as NodeServer, createServer } from 'node:http';
import * as $ from '../../../web/freefall/py/rt.js';
import * as time from '../../../web/freefall/py/time.js';
import { NotRunnable, touched } from './bridge.js';

const LONGEST_BLOCK_S = 1;
const PHRASES = { 200: 'OK', 204: 'No Content', 400: 'Bad Request', 401: 'Unauthorized', 402: 'Payment Required', 403: 'Forbidden', 404: 'Not Found', 408: 'Request Timeout', 413: 'Content Too Large', 422: 'Unprocessable Content', 429: 'Too Many Requests', 500: 'Internal Server Error', 501: 'Not Implemented', 502: 'Bad Gateway', 503: 'Service Unavailable', 504: 'Gateway Timeout', 529: 'Overloaded' };

class Headers {
  constructor(raw) {
    this.pairs = [];
    for (let i = 0; i < raw.length; i += 2) this.pairs.push([raw[i], raw[i + 1]]);
  }
  get(name, fallback = null) {
    const wanted = String(name).toLowerCase();
    const found = this.pairs.find(([key]) => key.toLowerCase() === wanted);
    return found ? found[1] : fallback;
  }
  get_all(name, fallback = null) {
    const wanted = String(name).toLowerCase();
    const found = this.pairs.filter(([key]) => key.toLowerCase() === wanted).map(([, value]) => value);
    return found.length ? found : fallback;
  }
  __getitem__(name) {
    return this.get(name);
  }
  __contains__(name) {
    return this.get(name) !== null;
  }
  keys() {
    return this.pairs.map(([key]) => key);
  }
  items() {
    return this.pairs.map(([key, value]) => $.tup(key, value));
  }
}

const reader = (body) => {
  let at = 0;
  return {
    read: (size = -1) => {
      const end = size === null || size < 0 ? body.length : Math.min(body.length, at + size);
      const out = body.slice(at, end);
      at = end;
      return out;
    },
  };
};

export const BaseHTTPRequestHandler = $.cls(class BaseHTTPRequestHandler extends $.PyObject {
  __init__(request, client_address, server) {
    this.request = request;
    this.client_address = client_address;
    this.server = server;
    this.command = request.req.method;
    this.path = request.req.url;
    this.request_version = `HTTP/${request.req.httpVersion}`;
    this.headers = new Headers(request.req.rawHeaders);
    this.rfile = reader(request.body);
    const res = request.res;
    let status = 200;
    let reason;
    const headers = [];
    const open = () => {
      if (!res.headersSent && !res.destroyed) res.writeHead(status, reason, headers);
    };
    this.wfile = {
      write: (data) => {
        open();
        if (!res.destroyed && data.length) res.write(data);
        return data.length;
      },
      flush: () => {},
    };
    this.$status = (code, message) => {
      status = code;
      reason = message;
    };
    this.$header = (name, value) => headers.push(name, value);
    this.$end = open;
    const method = this[`do_${this.command}`];
    if (typeof method === 'function') method.call(this);
    else this.send_error(501, `Unsupported method (${this.command})`);
  }
  send_response(code, message = null) {
    this.log_request(code);
    this.$status(Number(code), message ?? PHRASES[Number(code)] ?? '');
  }
  send_response_only(code, message = null) {
    this.$status(Number(code), message ?? PHRASES[Number(code)] ?? '');
  }
  send_header(keyword, value) {
    this.$header(String(keyword), String($.str(value)));
    if (String(keyword).toLowerCase() === 'connection') this.close_connection = String(value).toLowerCase() === 'close';
  }
  end_headers() {
    this.$end();
  }
  flush_headers() {}
  send_error(code, message = null) {
    this.send_response(code, message);
    this.send_header('Content-Type', 'text/html;charset=utf-8');
    this.send_header('Connection', 'close');
    this.end_headers();
    this.wfile.write(new TextEncoder().encode(`Error code: ${Number(code)}`));
  }
  log_request() {}
  log_error() {}
  log_message() {}
});
$.classattr(BaseHTTPRequestHandler, 'protocol_version', 'HTTP/1.0');

const serve = (server, req, res, body) => {
  const original = time.sleep;
  time.$patch('sleep', (seconds) => {
    if (seconds <= LONGEST_BLOCK_S) return original(seconds);
    touched.add('a server thread that blocks');
    throw NotRunnable('needs a server thread that blocks');
  });
  try {
    if (server.RequestHandlerClass.protocol_version === 'HTTP/1.0') res.shouldKeepAlive = false;
    const address = $.tup(req.socket.remoteAddress, req.socket.remotePort);
    server.RequestHandlerClass({ req, res, body }, address, server);
    if (!res.destroyed) res.end();
  } catch (error) {
    res.destroy();
    process.stderr.write(`Exception occurred during processing of request: ${String(error?.stack ?? error)}\n`);
  } finally {
    time.$patch('sleep', original);
  }
};

export const TCPServer = $.cls(class TCPServer extends $.PyObject {
  __init__(server_address, RequestHandlerClass, bind_and_activate = true) {
    this.server_address = server_address;
    this.RequestHandlerClass = RequestHandlerClass;
    const node = createServer((req, res) => {
      const chunks = [];
      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', () => serve(this, req, res, new Uint8Array(Buffer.concat(chunks))));
      res.on('error', () => {});
    });
    Object.defineProperty(this, '$node', { value: node });
    if (bind_and_activate) this.server_bind();
  }
  server_bind() {
    const [host, port] = [...this.server_address];
    if (!(this.$node instanceof NodeServer)) throw $.OSError('not a server');
    this.$node._listen2(host === 'localhost' || host === '' ? '127.0.0.1' : host, port, 4, 511);
    const bound = this.$node.address();
    if (!bound) throw $.OSError(`could not bind ${host}:${port}`);
    this.$node.unref();
    this.server_address = $.tup(bound.address, bound.port);
  }
  serve_forever() {}
  shutdown() {
    this.$node.close();
    this.$node.closeAllConnections();
  }
  server_close() {
    if (this.$node.listening) this.shutdown();
  }
  fileno() {
    return this.$node._handle?.fd ?? -1;
  }
  __enter__() {
    return this;
  }
  __exit__() {
    this.server_close();
  }
});

export const HTTPServer = $.cls(class HTTPServer extends TCPServer {
  server_bind() {
    TCPServer.prototype.server_bind.call(this);
    const [host, port] = [...this.server_address];
    this.server_name = host;
    this.server_port = port;
  }
});

export const ThreadingHTTPServer = $.cls(class ThreadingHTTPServer extends HTTPServer {});
