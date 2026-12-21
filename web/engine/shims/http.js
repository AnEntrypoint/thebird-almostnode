import { EventEmitter } from "./events.js";
import { Readable, Writable, Buffer } from "./stream.js";
import { Socket, Server as NetServer, connectionRefused } from "./net.js";
import { createHash } from "./crypto.js";
const _isBrowser = typeof window !== "undefined" && typeof window.document !== "undefined";
const _BrowserWebSocket = _isBrowser && typeof globalThis.WebSocket === "function" ? globalThis.WebSocket : null;
class IncomingMessage extends Readable {
  httpVersion = "1.1";
  httpVersionMajor = 1;
  httpVersionMinor = 1;
  complete = false;
  headers = {};
  rawHeaders = [];
  trailers = {};
  rawTrailers = [];
  method;
  url;
  statusCode;
  statusMessage;
  socket;
  _body = null;
  constructor(socket) {
    super();
    this.socket = socket || new Socket();
  }
  setTimeout(msecs, callback) {
    if (callback) {
      this.once("timeout", callback);
    }
    return this;
  }
  destroy(error) {
    super.destroy(error);
    return this;
  }

  _setBody(body) {
    if (body === null) {
      this._body = null;
    } else {
      this._body = typeof body === "string" ? Buffer.from(body) : body;
    }
    if (this._body) {
      this.push(this._body);
    }
    this.push(null);
    this.complete = true;
  }

  static fromRequest(method, url, headers, body) {
    const msg = new IncomingMessage();
    msg.method = method;
    msg.url = url;
    msg.headers = { ...headers };
    for (const [key, value] of Object.entries(headers)) {
      msg.rawHeaders.push(key, value);
    }
    if (body) {
      msg._setBody(body);
    } else {
      msg.push(null);
      msg.complete = true;
    }
    return msg;
  }
}
class ServerResponse extends Writable {
  statusCode = 200;
  statusMessage;
  headersSent = false;
  finished = false;
  sendDate = true;
  socket;
  _headers =  new Map();
  _body = [];
  _resolve;
  constructor(req) {
    super();
    this.socket = req.socket;
  }

  _setResolver(resolve) {
    this._resolve = resolve;
  }
  setHeader(name, value) {
    if (this.headersSent) {
      throw new Error("Cannot set headers after they are sent");
    }
    this._headers.set(name.toLowerCase(), String(value));
    return this;
  }
  getHeader(name) {
    return this._headers.get(name.toLowerCase());
  }
  getHeaders() {
    const headers = {};
    for (const [key, value] of this._headers) {
      headers[key] = value;
    }
    return headers;
  }
  getHeaderNames() {
    return [...this._headers.keys()];
  }
  hasHeader(name) {
    return this._headers.has(name.toLowerCase());
  }
  removeHeader(name) {
    if (this.headersSent) {
      throw new Error("Cannot remove headers after they are sent");
    }
    this._headers.delete(name.toLowerCase());
  }
  writeHead(statusCode, statusMessageOrHeaders, headers) {
    this.statusCode = statusCode;
    if (typeof statusMessageOrHeaders === "string") {
      this.statusMessage = statusMessageOrHeaders;
      if (headers) {
        for (const [key, value] of Object.entries(headers)) {
          this.setHeader(key, value);
        }
      }
    } else if (statusMessageOrHeaders) {
      for (const [key, value] of Object.entries(statusMessageOrHeaders)) {
        this.setHeader(key, value);
      }
    }
    return this;
  }
  _setStreamer(streamer) {
    this._streamer = streamer;
  }
  _replyHead(streamed, length) {
    const headers = {};
    for (const [key, value] of this._headers) {
      headers[key] = Array.isArray(value) ? value.join(", ") : value;
    }
    if (this.sendDate && !("date" in headers)) headers.date = new Date().toUTCString();
    if (!("connection" in headers)) {
      headers.connection = "keep-alive";
      if (!("keep-alive" in headers)) headers["keep-alive"] = `timeout=${Math.floor((this._keepAliveTimeout ?? 5e3) / 1e3)}`;
    }
    if (!BODILESS_STATUSES.has(this.statusCode) && !("content-length" in headers) && !("transfer-encoding" in headers)) {
      if (streamed) headers["transfer-encoding"] = "chunked";
      else headers["content-length"] = String(length);
    }
    return { statusCode: this.statusCode, statusMessage: this.statusMessage || STATUS_CODES[this.statusCode] || "unknown", headers };
  }
  flushHeaders() {
    this.headersSent = true;
    if (this._streamer && !this._headSent) {
      this._headSent = true;
      this._streamer.head(this._replyHead(true));
    }
  }
  write(chunk, encodingOrCallback, callback) {
    if (!this.finished) this._streamed = true;
    const buffer = typeof chunk === "string" ? Buffer.from(chunk, typeof encodingOrCallback === "string" ? encodingOrCallback : void 0) : chunk;
    if (this._streamer) {
      this.flushHeaders();
      this._streamer.chunk(buffer);
    } else {
      this.headersSent = true;
      this._body.push(buffer);
    }
    const cb = typeof encodingOrCallback === "function" ? encodingOrCallback : callback;
    if (cb) {
      queueMicrotask(() => cb(null));
    }
    return true;
  }
  end(chunkOrCallback, encodingOrCallback, callback) {
    if (typeof chunkOrCallback === "function") {
      callback = chunkOrCallback;
    } else if (chunkOrCallback !== void 0 && chunkOrCallback !== null) {
      const last = typeof chunkOrCallback === "string" ? Buffer.from(chunkOrCallback, typeof encodingOrCallback === "string" ? encodingOrCallback : void 0) : chunkOrCallback;
      if (this._streamer && this._headSent) this._streamer.chunk(last);
      else this._body.push(last);
    }
    if (typeof encodingOrCallback === "function") {
      callback = encodingOrCallback;
    }
    if (this.finished) return this;
    this.headersSent = true;
    this.finished = true;
    if (this._streamer) {
      const body = Buffer.concat(this._body);
      if (!this._headSent) {
        this._headSent = true;
        this._streamer.head(this._replyHead(false, body.length));
      }
      if (body.length > 0) this._streamer.chunk(body);
      this._streamer.done();
    } else if (this._resolve) {
      const body = Buffer.concat(this._body);
      this._resolve({ ...this._replyHead(this._streamed, body.length), body });
    }
    queueMicrotask(() => {
      this.emit("finish");
      if (callback) callback();
    });
    return this;
  }

  send(data) {
    if (typeof data === "object" && !Buffer.isBuffer(data)) {
      this.setHeader("Content-Type", "application/json");
      data = JSON.stringify(data);
    }
    if (!this.hasHeader("Content-Type")) {
      this.setHeader("Content-Type", "text/html");
    }
    this.write(typeof data === "string" ? data : data);
    return this.end();
  }

  json(data) {
    this.setHeader("Content-Type", "application/json");
    return this.end(JSON.stringify(data));
  }
  status(code) {
    this.statusCode = code;
    return this;
  }
  redirect(urlOrStatus, url) {
    if (typeof urlOrStatus === "number") {
      this.statusCode = urlOrStatus;
      this.setHeader("Location", url);
    } else {
      this.statusCode = 302;
      this.setHeader("Location", urlOrStatus);
    }
    this.end();
  }

  _getBody() {
    return Buffer.concat(this._body);
  }
  _getBodyAsString() {
    return this._getBody().toString("utf8");
  }
}
class Server extends EventEmitter {
  _netServer;
  _requestListener;
  _pendingRequests =  new Map();
  listening = false;
  maxHeadersCount = null;
  timeout = 0;
  keepAliveTimeout = 5e3;
  headersTimeout = 6e4;
  requestTimeout = 0;
  constructor(requestListener) {
    super();
    this._requestListener = requestListener;
    this._netServer = new NetServer();
    this._netServer.on("listening", () => {
      this.listening = true;
      this.emit("listening");
    });
    this._netServer.on("close", () => {
      this.listening = false;
      this.emit("close");
    });
    this._netServer.on("error", (err) => {
      this.emit("error", err);
    });
  }
  listen(portOrOptions, hostOrCallback, callback) {
    if (typeof portOrOptions === "string" && /^\d+$/.test(portOrOptions)) portOrOptions = Number(portOrOptions);
    let port;
    let host;
    let cb;
    if (typeof portOrOptions === "number") {
      port = portOrOptions;
      if (typeof hostOrCallback === "string") {
        host = hostOrCallback;
        cb = callback;
      } else {
        cb = hostOrCallback;
      }
    } else if (portOrOptions) {
      port = portOrOptions.port;
      host = portOrOptions.host;
      cb = typeof hostOrCallback === "function" ? hostOrCallback : callback;
    }
    const originalCb = cb;
    const self = this;
    if (onServerOwnerCallback) onServerOwnerCallback(this);
    this._netServer._held = this._held === true;
    cb = function() {
      const addr = self._netServer.address();
      if (addr) {
        _registerServer(addr.port, self);
      }
      if (originalCb) originalCb.call(self);
    };
    this._netServer.listen(port, host, cb);
    return this;
  }
  close(callback) {
    const addr = this._netServer.address();
    if (addr && serverRegistry.get(addr.port) === this) {
      _unregisterServer(addr.port);
    }
    this._netServer.close(callback);
    return this;
  }
  address() {
    return this._netServer.address();
  }
  setTimeout(msecs, callback) {
    this.timeout = msecs || 0;
    if (callback) {
      this.on("timeout", callback);
    }
    return this;
  }
  ref() {
    this._netServer.ref();
    return this;
  }
  unref() {
    this._netServer.unref();
    return this;
  }

  async handleRequest(method, url, headers, body, { stream = false, signal = null } = {}) {
    return new Promise((resolve, reject) => {
      const req = IncomingMessage.fromRequest(method, url, headers, body);
      const res = new ServerResponse(req);
      res._keepAliveTimeout = this.keepAliveTimeout;
      res._setResolver(resolve);
      if (stream) {
        let controller;
        let open = true;
        let settle;
        const finished = new Promise((done) => {
          settle = done;
        });
        const close = () => {
          open = false;
          settle();
        };
        const body2 = new ReadableStream({
          start(control) {
            controller = control;
          },
          cancel() {
            close();
            res.emit("close");
          }
        });
        const aborted = () => signal.reason ?? new DOMException("This operation was aborted", "AbortError");
        signal?.addEventListener("abort", () => {
          if (!res._headSent) reject(aborted());
          else if (open) {
            controller.error(aborted());
            close();
          }
          res.emit("close");
        }, { once: true });
        res._setStreamer({
          head: (head) => resolve({ ...head, stream: body2, finished }),
          chunk: (bytes) => {
            if (open && bytes.length > 0) controller.enqueue(new Uint8Array(bytes.buffer ? bytes : Buffer.from(bytes)));
          },
          done: () => {
            if (!open) return;
            controller.close();
            close();
          }
        });
      }
      const timeoutId = this.timeout ? setTimeout(() => {
        reject(new Error("Request timeout"));
      }, this.timeout) : null;
      res.on("finish", () => {
        if (timeoutId) clearTimeout(timeoutId);
      });
      try {
        this.emit("request", req, res);
        if (this._requestListener) {
          this._requestListener(req, res);
        }
      } catch (error) {
        if (timeoutId) clearTimeout(timeoutId);
        reject(error);
      }
    });
  }
}
function createServer(requestListener) {
  return new Server(requestListener);
}
const STATUS_CODES = {
  100: "Continue",
  101: "Switching Protocols",
  102: "Processing",
  103: "Early Hints",
  200: "OK",
  201: "Created",
  202: "Accepted",
  203: "Non-Authoritative Information",
  204: "No Content",
  205: "Reset Content",
  206: "Partial Content",
  207: "Multi-Status",
  208: "Already Reported",
  226: "IM Used",
  300: "Multiple Choices",
  301: "Moved Permanently",
  302: "Found",
  303: "See Other",
  304: "Not Modified",
  305: "Use Proxy",
  307: "Temporary Redirect",
  308: "Permanent Redirect",
  400: "Bad Request",
  401: "Unauthorized",
  402: "Payment Required",
  403: "Forbidden",
  404: "Not Found",
  405: "Method Not Allowed",
  406: "Not Acceptable",
  407: "Proxy Authentication Required",
  408: "Request Timeout",
  409: "Conflict",
  410: "Gone",
  411: "Length Required",
  412: "Precondition Failed",
  413: "Payload Too Large",
  414: "URI Too Long",
  415: "Unsupported Media Type",
  416: "Range Not Satisfiable",
  417: "Expectation Failed",
  418: "I'm a Teapot",
  421: "Misdirected Request",
  422: "Unprocessable Entity",
  423: "Locked",
  424: "Failed Dependency",
  425: "Too Early",
  426: "Upgrade Required",
  428: "Precondition Required",
  429: "Too Many Requests",
  431: "Request Header Fields Too Large",
  451: "Unavailable For Legal Reasons",
  500: "Internal Server Error",
  501: "Not Implemented",
  502: "Bad Gateway",
  503: "Service Unavailable",
  504: "Gateway Timeout",
  505: "HTTP Version Not Supported",
  506: "Variant Also Negotiates",
  507: "Insufficient Storage",
  508: "Loop Detected",
  509: "Bandwidth Limit Exceeded",
  510: "Not Extended",
  511: "Network Authentication Required"
};
const METHODS = [
  "GET",
  "POST",
  "PUT",
  "DELETE",
  "PATCH",
  "HEAD",
  "OPTIONS",
  "CONNECT",
  "TRACE"
];
const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "0.0.0.0"]);
function refusesLocally(hostname, port) {
  if (!LOCAL_HOSTNAMES.has(hostname)) return false;
  const page = typeof location === "undefined" ? null : location;
  return !(page && LOCAL_HOSTNAMES.has(page.hostname) && String(page.port || (page.protocol === "https:" ? "443" : "80")) === String(port));
}
function localServerFor(hostname, port) {
  if (!LOCAL_HOSTNAMES.has(hostname)) return null;
  return serverRegistry.get(Number(port)) ?? null;
}
function lowerCaseHeaders(headers) {
  const lowered = {};
  for (const [key, value] of Object.entries(headers ?? {})) lowered[key.toLowerCase()] = Array.isArray(value) ? value.join(", ") : String(value);
  return lowered;
}
function replyBytes(reply) {
  return reply.body instanceof Uint8Array ? reply.body : Buffer.from(String(reply.body ?? ""));
}
function replyToIncomingMessage(reply) {
  const msg = new IncomingMessage();
  msg.statusCode = reply.statusCode;
  msg.statusMessage = reply.statusMessage || STATUS_CODES[reply.statusCode] || "";
  for (const [key, value] of Object.entries(reply.headers ?? {})) {
    msg.headers[key.toLowerCase()] = value;
    msg.rawHeaders.push(key, value);
  }
  msg._setBody(Buffer.from(replyBytes(reply)));
  return msg;
}
const BODILESS_STATUSES = new Set([101, 204, 205, 304]);
const BODY_READERS = ["text", "json", "arrayBuffer", "blob", "formData", "bytes"];
async function fetchLocalServer(input, init = {}, { refuse = true } = {}) {
  const request = typeof Request !== "undefined" && input instanceof Request ? input : null;
  let url;
  try {
    url = new URL(request ? request.url : String(input));
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  const port = url.port || (url.protocol === "https:" ? "443" : "80");
  const server = localServerFor(url.hostname, port);
  if (!server && refuse && refusesLocally(url.hostname, port)) throw new TypeError("fetch failed", { cause: connectionRefused(url.hostname, port) });
  if (!server) return null;
  const method = (init.method ?? request?.method ?? "GET").toUpperCase();
  const headers = {};
  new Headers(init.headers ?? request?.headers ?? {}).forEach((value, key) => {
    headers[key] = value;
  });
  const source = init.body ?? (request && method !== "GET" && method !== "HEAD" ? await request.arrayBuffer() : null);
  if (!("content-type" in headers) && typeof source === "string") headers["content-type"] = "text/plain;charset=UTF-8";
  if (!("content-type" in headers) && typeof URLSearchParams !== "undefined" && source instanceof URLSearchParams) headers["content-type"] = "application/x-www-form-urlencoded;charset=UTF-8";
  const body = source == null ? null : Buffer.from(typeof source === "string" ? source : source instanceof ArrayBuffer ? new Uint8Array(source) : ArrayBuffer.isView(source) ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength) : await new Response(source).arrayBuffer());
  const signal = init.signal ?? request?.signal ?? null;
  if (signal?.aborted) throw signal.reason ?? new DOMException("This operation was aborted", "AbortError");
  const reply = await server.handleRequest(method, url.pathname + url.search, headers, body, { stream: true, signal });
  const replyHeaders = new Headers();
  for (const [key, value] of Object.entries(reply.headers ?? {})) replyHeaders.append(key, String(value));
  const bodiless = method === "HEAD" || BODILESS_STATUSES.has(reply.statusCode);
  if (bodiless) reply.stream.cancel();
  const response = new Response(bodiless ? null : reply.stream, { status: reply.statusCode, statusText: reply.statusMessage || STATUS_CODES[reply.statusCode] || "", headers: replyHeaders });
  Object.defineProperty(response, "_thebirdFinished", { value: reply.finished });
  if (signal) {
    for (const name of BODY_READERS) {
      const read = response[name];
      if (typeof read !== "function") continue;
      Object.defineProperty(response, name, { value: (...args) => read.apply(response, args).catch((error) => {
        throw signal.aborted ? signal.reason : error;
      }) });
    }
  }
  return response;
}
function getCorsProxy() {
  if (typeof localStorage !== "undefined") {
    return localStorage.getItem("__corsProxyUrl") || null;
  }
  return null;
}
class ClientRequest extends Writable {
  method;
  path;
  headers;
  _options;
  _protocol;
  _bodyChunks = [];
  _aborted = false;
  _timeout = null;
  _timeoutId = null;
  _requestEnded = false;
  constructor(options, protocol = "http") {
    super();
    this._options = options;
    this._protocol = protocol;
    this.method = options.method || "GET";
    this.path = options.path || "/";
    this.headers = {};
    if (options.headers) {
      for (const [key, value] of Object.entries(options.headers)) {
        this.headers[key.toLowerCase()] = Array.isArray(value) ? value.join(", ") : value;
      }
    }
  }
  setHeader(name, value) {
    this.headers[name.toLowerCase()] = value;
  }
  getHeader(name) {
    return this.headers[name.toLowerCase()];
  }
  removeHeader(name) {
    delete this.headers[name.toLowerCase()];
  }
  write(chunk, encodingOrCallback, callback) {
    const buffer = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
    this._bodyChunks.push(buffer);
    const cb = typeof encodingOrCallback === "function" ? encodingOrCallback : callback;
    if (cb) {
      queueMicrotask(() => cb(null));
    }
    return true;
  }
  end(dataOrCallback, encodingOrCallback, callback) {
    if (this._requestEnded) return this;
    this._requestEnded = true;
    let finalCallback = callback;
    if (typeof dataOrCallback === "function") {
      finalCallback = dataOrCallback;
    } else if (dataOrCallback !== void 0) {
      this.write(dataOrCallback);
    }
    if (typeof encodingOrCallback === "function") {
      finalCallback = encodingOrCallback;
    }
    this._performRequest().then(() => {
      if (finalCallback) finalCallback();
    }).catch((error) => {
      this.emit("error", error);
    });
    return this;
  }
  abort() {
    this._aborted = true;
    if (this._timeoutId) {
      clearTimeout(this._timeoutId);
    }
    this.emit("abort");
  }
  setTimeout(ms, callback) {
    this._timeout = ms;
    if (callback) {
      this.once("timeout", callback);
    }
    return this;
  }
  async _performRequest() {
    if (this._aborted) return;
    try {
      const protocol = this._protocol === "https" ? "https:" : "http:";
      let hostname = this._options.hostname || "";
      let port = this._options.port ? `:${this._options.port}` : "";
      if (!hostname && this._options.host) {
        const hostParts = this._options.host.split(":");
        hostname = hostParts[0];
        if (!port && hostParts[1]) {
          port = `:${hostParts[1]}`;
        }
      }
      if (!hostname) hostname = "localhost";
      const path = this._options.path || "/";
      const url = `${protocol}//${hostname}${port}${path}`;
      if (this.headers["upgrade"]?.toLowerCase() === "websocket") {
        this._handleWebSocketUpgrade(url);
        return;
      }
      const local = localServerFor(hostname, port.slice(1) || (protocol === "https:" ? "443" : "80"));
      if (!local && refusesLocally(hostname, port.slice(1) || (protocol === "https:" ? "443" : "80"))) {
        const refused = connectionRefused(hostname, port.slice(1) || (protocol === "https:" ? "443" : "80"));
        setTimeout(() => this.emit("error", refused), 0);
        return;
      }
      if (local) {
        const body = this._bodyChunks.length > 0 ? Buffer.concat(this._bodyChunks) : null;
        const reply = await local.handleRequest(this.method, path, lowerCaseHeaders(this.headers), body);
        if (this._aborted) return;
        this.emit("response", replyToIncomingMessage(reply));
        return;
      }
      const corsProxy = getCorsProxy();
      const fetchUrl = corsProxy ? corsProxy + encodeURIComponent(url) : url;
      const fetchOptions = {
        method: this.method,
        headers: this.headers
      };
      if (this._bodyChunks.length > 0 && this.method !== "GET" && this.method !== "HEAD") {
        fetchOptions.body = Buffer.concat(this._bodyChunks);
      }
      const controller = new AbortController();
      fetchOptions.signal = controller.signal;
      if (this._timeout) {
        this._timeoutId = setTimeout(() => {
          controller.abort();
          this.emit("timeout");
        }, this._timeout);
      }
      const response = await fetch(fetchUrl, fetchOptions);
      if (this._timeoutId) {
        clearTimeout(this._timeoutId);
        this._timeoutId = null;
      }
      if (this._aborted) return;
      const incomingMessage = await this._responseToIncomingMessage(response);
      this.emit("response", incomingMessage);
    } catch (error) {
      if (this._timeoutId) {
        clearTimeout(this._timeoutId);
      }
      if (this._aborted) return;
      if (error instanceof Error && error.name === "AbortError") {
        return;
      }
      this.emit("error", error);
    }
  }
  async _responseToIncomingMessage(response) {
    const msg = new IncomingMessage();
    msg.statusCode = response.status;
    msg.statusMessage = response.statusText || STATUS_CODES[response.status] || "";
    response.headers.forEach((value, key) => {
      msg.headers[key.toLowerCase()] = value;
      msg.rawHeaders.push(key, value);
    });
    const body = await response.arrayBuffer();
    msg._setBody(Buffer.from(body));
    return msg;
  }

  _handleWebSocketUpgrade(url) {
    const wsUrl = url.replace(/^https:/, "wss:").replace(/^http:/, "ws:");
    const wsKey = this.headers["sec-websocket-key"] || "";
    const NativeWS = _BrowserWebSocket;
    if (!NativeWS) {
      setTimeout(() => {
        this.emit("error", new TypeError("Failed to fetch"));
      }, 0);
      return;
    }
    const GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
    const acceptValue = createHash("sha1").update(wsKey + GUID).digest("base64");
    let nativeWs;
    try {
      nativeWs = new NativeWS(wsUrl);
      nativeWs.binaryType = "arraybuffer";
    } catch (e) {
      setTimeout(() => {
        this.emit("error", e instanceof Error ? e : new Error(String(e)));
      }, 0);
      return;
    }
    const socket = new Socket();
    if (typeof socket.cork !== "function") socket.cork = () => {
    };
    if (typeof socket.uncork !== "function") socket.uncork = () => {
    };
    socket._readableState = { endEmitted: false };
    socket._writableState = { finished: false, errorEmitted: false };
    let writeBuffer = new Uint8Array(0);
    socket.write = ((chunk, encodingOrCallback, callback) => {
      const data = typeof chunk === "string" ? Buffer.from(chunk) : new Uint8Array(chunk);
      const cb = typeof encodingOrCallback === "function" ? encodingOrCallback : callback;
      const newBuf = new Uint8Array(writeBuffer.length + data.length);
      newBuf.set(writeBuffer, 0);
      newBuf.set(data, writeBuffer.length);
      writeBuffer = newBuf;
      while (writeBuffer.length >= 2) {
        const parsed = _parseWsFrame(writeBuffer);
        if (!parsed) break;
        const { opcode, payload, totalLength } = parsed;
        writeBuffer = writeBuffer.slice(totalLength);
        if (nativeWs.readyState !== NativeWS.OPEN) continue;
        if (opcode === 8) {
          nativeWs.close();
        } else if (opcode === 9) {
          nativeWs.send(payload);
        } else if (opcode === 10) {
        } else if (opcode === 1) {
          const text = new TextDecoder().decode(payload);
          nativeWs.send(text);
        } else if (opcode === 2) {
          nativeWs.send(payload);
        }
      }
      if (cb) queueMicrotask(() => cb(null));
      return true;
    });
    nativeWs.onopen = () => {
      const response = new IncomingMessage(socket);
      response.statusCode = 101;
      response.statusMessage = "Switching Protocols";
      response.headers = {
        "upgrade": "websocket",
        "connection": "Upgrade",
        "sec-websocket-accept": acceptValue
      };
      response.complete = true;
      response.push(null);
      this.emit("upgrade", response, socket, Buffer.alloc(0));
    };
    nativeWs.onmessage = (event) => {
      let payload;
      let opcode;
      if (typeof event.data === "string") {
        payload = new TextEncoder().encode(event.data);
        opcode = 1;
      } else if (event.data instanceof ArrayBuffer) {
        payload = new Uint8Array(event.data);
        opcode = 2;
      } else {
        return;
      }
      const frame = _createWsFrame(opcode, payload, false);
      socket._receiveData(Buffer.from(frame));
    };
    nativeWs.onclose = (event) => {
      const code = event.code || 1e3;
      const closePayload = new Uint8Array(2);
      closePayload[0] = code >> 8 & 255;
      closePayload[1] = code & 255;
      const frame = _createWsFrame(8, closePayload, false);
      socket._receiveData(Buffer.from(frame));
      setTimeout(() => {
        socket._readableState.endEmitted = true;
        socket._receiveEnd();
        socket.emit("close", false);
      }, 10);
    };
    nativeWs.onerror = () => {
      socket.emit("error", new Error("WebSocket connection error"));
      socket.destroy();
    };
    const origDestroy = socket.destroy.bind(socket);
    socket.destroy = ((error) => {
      if (nativeWs.readyState === NativeWS.OPEN || nativeWs.readyState === NativeWS.CONNECTING) {
        nativeWs.close();
      }
      return origDestroy(error);
    });
  }
}
function parseRequestArgs(urlOrOptions, optionsOrCallback, callback) {
  let options;
  let cb = callback;
  if (typeof urlOrOptions === "string" || urlOrOptions instanceof URL) {
    const parsed = new URL(urlOrOptions.toString());
    options = {
      hostname: parsed.hostname,
      port: parsed.port ? parseInt(parsed.port) : void 0,
      path: parsed.pathname + parsed.search,
      method: "GET"
    };
    if (typeof optionsOrCallback === "function") {
      cb = optionsOrCallback;
    } else if (optionsOrCallback) {
      options = { ...options, ...optionsOrCallback };
    }
  } else {
    options = urlOrOptions;
    if (typeof optionsOrCallback === "function") {
      cb = optionsOrCallback;
    }
  }
  return { options, callback: cb };
}
function request(urlOrOptions, optionsOrCallback, callback) {
  const { options, callback: cb } = parseRequestArgs(urlOrOptions, optionsOrCallback, callback);
  const req = new ClientRequest(options, "http");
  if (cb) {
    req.once("response", cb);
  }
  return req;
}
function get(urlOrOptions, optionsOrCallback, callback) {
  const { options, callback: cb } = parseRequestArgs(urlOrOptions, optionsOrCallback, callback);
  const req = new ClientRequest({ ...options, method: "GET" }, "http");
  if (cb) {
    req.once("response", cb);
  }
  req.end();
  return req;
}
function _createClientRequest(urlOrOptions, optionsOrCallback, callback, protocol) {
  const { options, callback: cb } = parseRequestArgs(urlOrOptions, optionsOrCallback, callback);
  const req = new ClientRequest(options, protocol);
  if (cb) {
    req.once("response", cb);
  }
  return req;
}
const serverRegistry =  new Map();
let onServerListenCallback = null;
let onServerCloseCallback = null;
let onServerOwnerCallback = null;
function _registerServer(port, server) {
  serverRegistry.set(port, server);
  if (onServerListenCallback) {
    onServerListenCallback(port, server);
  }
}
function _unregisterServer(port) {
  serverRegistry.delete(port);
  if (onServerCloseCallback) {
    onServerCloseCallback(port);
  }
}
function getServer(port) {
  return serverRegistry.get(port);
}
function getAllServers() {
  return new Map(serverRegistry);
}
function setServerListenCallback(callback) {
  onServerListenCallback = callback;
}
function setServerCloseCallback(callback) {
  onServerCloseCallback = callback;
}
function setServerOwnerCallback(callback) {
  onServerOwnerCallback = callback;
}
class Agent extends EventEmitter {
  maxSockets;
  maxFreeSockets;
  maxTotalSockets;
  sockets;
  freeSockets;
  requests;
  options;
  constructor(opts) {
    super();
    this.options = opts || {};
    this.maxSockets = opts?.maxSockets ?? Infinity;
    this.maxFreeSockets = opts?.maxFreeSockets ?? 256;
    this.maxTotalSockets = opts?.maxTotalSockets ?? Infinity;
    this.sockets = {};
    this.freeSockets = {};
    this.requests = {};
  }
  createConnection(_options, callback) {
    const socket = new Socket();
    if (callback) {
      callback(null, socket);
    }
    return socket;
  }
  getName(options) {
    const host = options.host || "localhost";
    const port = options.port || 80;
    return `${host}:${port}:${options.localAddress || ""}`;
  }
  addRequest(_req, _options) {
  }
  destroy() {
    this.sockets = {};
    this.freeSockets = {};
    this.requests = {};
  }
}
const globalAgent = new Agent();
function _parseWsFrame(data) {
  if (data.length < 2) return null;
  const opcode = data[0] & 15;
  const masked = (data[1] & 128) !== 0;
  let payloadLength = data[1] & 127;
  let offset = 2;
  if (payloadLength === 126) {
    if (data.length < 4) return null;
    payloadLength = data[2] << 8 | data[3];
    offset = 4;
  } else if (payloadLength === 127) {
    if (data.length < 10) return null;
    payloadLength = data[6] << 24 | data[7] << 16 | data[8] << 8 | data[9];
    offset = 10;
  }
  if (masked) {
    if (data.length < offset + 4 + payloadLength) return null;
    const maskKey = data.slice(offset, offset + 4);
    offset += 4;
    const payload = new Uint8Array(payloadLength);
    for (let i = 0; i < payloadLength; i++) {
      payload[i] = data[offset + i] ^ maskKey[i % 4];
    }
    return { opcode, payload, totalLength: offset + payloadLength };
  } else {
    if (data.length < offset + payloadLength) return null;
    const payload = data.slice(offset, offset + payloadLength);
    return { opcode, payload, totalLength: offset + payloadLength };
  }
}
function _createWsFrame(opcode, payload, masked) {
  const length = payload.length;
  let headerSize = 2;
  if (length > 125 && length <= 65535) {
    headerSize += 2;
  } else if (length > 65535) {
    headerSize += 8;
  }
  if (masked) {
    headerSize += 4;
  }
  const frame = new Uint8Array(headerSize + length);
  frame[0] = 128 | opcode;
  let offset = 2;
  if (length <= 125) {
    frame[1] = (masked ? 128 : 0) | length;
  } else if (length <= 65535) {
    frame[1] = (masked ? 128 : 0) | 126;
    frame[2] = length >> 8 & 255;
    frame[3] = length & 255;
    offset = 4;
  } else {
    frame[1] = (masked ? 128 : 0) | 127;
    frame[2] = 0;
    frame[3] = 0;
    frame[4] = 0;
    frame[5] = 0;
    frame[6] = length >> 24 & 255;
    frame[7] = length >> 16 & 255;
    frame[8] = length >> 8 & 255;
    frame[9] = length & 255;
    offset = 10;
  }
  if (masked) {
    const maskKey = new Uint8Array(4);
    if (typeof crypto !== "undefined" && crypto.getRandomValues) {
      crypto.getRandomValues(maskKey);
    } else {
      for (let i = 0; i < 4; i++) maskKey[i] = Math.floor(Math.random() * 256);
    }
    frame.set(maskKey, offset);
    offset += 4;
    for (let i = 0; i < length; i++) {
      frame[offset + i] = payload[i] ^ maskKey[i % 4];
    }
  } else {
    frame.set(payload, offset);
  }
  return frame;
}
var stdin_default = {
  Server,
  IncomingMessage,
  ServerResponse,
  ClientRequest,
  createServer,
  request,
  get,
  STATUS_CODES,
  METHODS,
  getServer,
  getAllServers,
  setServerListenCallback,
  setServerCloseCallback,
  _createClientRequest,
  Agent,
  globalAgent,
  _parseWsFrame,
  _createWsFrame
};
export {
  Agent,
  ClientRequest,
  IncomingMessage,
  METHODS,
  STATUS_CODES,
  Server,
  ServerResponse,
  _createClientRequest,
  _createWsFrame,
  _parseWsFrame,
  _registerServer,
  _unregisterServer,
  createServer,
  stdin_default as default,
  get,
  getAllServers,
  getServer,
  globalAgent,
  request,
  setServerCloseCallback,
  setServerListenCallback,
  setServerOwnerCallback,
  fetchLocalServer
};
