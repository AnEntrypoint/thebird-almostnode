import { EventEmitter } from "./events.js";
import { Duplex, Buffer } from "./stream.js";
class Socket extends Duplex {
  _connecting = false;
  _connected = false;
  _destroyed = false;
  _remoteAddress = "";
  _remotePort = 0;
  _localAddress = "127.0.0.1";
  _localPort = 0;
  localAddress = "127.0.0.1";
  localPort = 0;
  remoteAddress;
  remotePort;
  remoteFamily;
  connecting = false;
  destroyed = false;
  readyState = "closed";
  constructor(options) {
    super();
  }
  connect(portOrOptions, hostOrCallback, callback) {
    let port;
    let host = "127.0.0.1";
    let cb;
    if (typeof portOrOptions === "number") {
      port = portOrOptions;
      if (typeof hostOrCallback === "string") {
        host = hostOrCallback;
        cb = callback;
      } else {
        cb = hostOrCallback;
      }
    } else {
      port = portOrOptions.port;
      host = portOrOptions.host || "127.0.0.1";
      cb = typeof hostOrCallback === "function" ? hostOrCallback : callback;
    }
    this._connecting = true;
    this.connecting = true;
    this._remoteAddress = host;
    this._remotePort = port;
    this.remoteAddress = host;
    this.remotePort = port;
    this.remoteFamily = "IPv4";
    this.readyState = "opening";
    const server = LOCAL_HOSTS.has(host) ? listening.get(Number(port)) : null;
    if (!server) {
      setTimeout(() => {
        this._connecting = false;
        this.connecting = false;
        this.destroy(LOCAL_HOSTS.has(host) ? connectionRefused(host, port) : noRawTcp(host, port));
      }, 0);
      return this;
    }
    queueMicrotask(() => {
      const peer = new Socket();
      peer.remoteAddress = this.localAddress;
      peer.remotePort = this.localPort;
      peer._connected = true;
      peer.readyState = "open";
      pair(this, peer);
      pair(peer, this);
      server._handleConnection(peer);
      this._connecting = false;
      this._connected = true;
      this.connecting = false;
      this.readyState = "open";
      this.emit("connect");
      if (cb) cb();
    });
    return this;
  }
  address() {
    if (!this._connected) return null;
    return {
      address: this._localAddress,
      family: "IPv4",
      port: this._localPort
    };
  }
  setEncoding(encoding) {
    return this;
  }
  setTimeout(timeout, callback) {
    if (callback) {
      this.once("timeout", callback);
    }
    return this;
  }
  setNoDelay(noDelay) {
    return this;
  }
  setKeepAlive(enable, initialDelay) {
    return this;
  }
  ref() {
    return this;
  }
  unref() {
    return this;
  }
  destroy(error) {
    if (this._destroyed) return this;
    this._destroyed = true;
    this._connected = false;
    this.destroyed = true;
    this.readyState = "closed";
    if (error) {
      this.emit("error", error);
    }
    queueMicrotask(() => {
      this.emit("close", !!error);
    });
    return this;
  }

  _receiveData(data) {
    const buffer = typeof data === "string" ? Buffer.from(data) : data;
    this.push(buffer);
  }

  _receiveEnd() {
    this.push(null);
  }
}
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]", "0.0.0.0"]);
const listening = new Map();
function connectionRefused(host, port) {
  const address = host === "localhost" ? "127.0.0.1" : host;
  return Object.assign(new Error(`connect ECONNREFUSED ${address}:${port}`), { code: "ECONNREFUSED", errno: -111, syscall: "connect", address, port: Number(port) });
}
function addressInUse(host, port) {
  const address = host === "0.0.0.0" || host === "::" ? "::" : host;
  return Object.assign(new Error(`listen EADDRINUSE: address already in use ${address === "::" ? ":::" : `${address}:`}${port}`), { code: "EADDRINUSE", errno: -98, syscall: "listen", address, port: Number(port) });
}
function noRawTcp(host, port) {
  return Object.assign(new Error(`connect EHOSTUNREACH ${host}:${port} - the in-page network has no raw TCP; reach HTTP servers with fetch or http.request`), { code: "EHOSTUNREACH", errno: -113, syscall: "connect", address: host, port: Number(port) });
}
function pair(from, to) {
  from._write = (chunk, encoding, callback) => {
    to._receiveData(typeof chunk === "string" ? Buffer.from(chunk, encoding) : chunk);
    callback();
  };
  from._final = (callback) => {
    to._receiveEnd();
    callback();
  };
  from._read = () => {};
}
class Server extends EventEmitter {
  _listening = false;
  _address = null;
  _connections =  new Set();
  _maxConnections = Infinity;
  listening = false;
  maxConnections;
  constructor(optionsOrConnectionListener, connectionListener) {
    super();
    let listener;
    if (typeof optionsOrConnectionListener === "function") {
      listener = optionsOrConnectionListener;
    } else {
      listener = connectionListener;
    }
    if (listener) {
      this.on("connection", listener);
    }
  }
  listen(portOrOptions, hostOrCallback, backlogOrCallback, callback) {
    if (typeof portOrOptions === "string" && /^\d+$/.test(portOrOptions)) portOrOptions = Number(portOrOptions);
    let port = 0;
    let host = "0.0.0.0";
    let cb;
    if (typeof portOrOptions === "number") {
      port = portOrOptions;
      if (typeof hostOrCallback === "string") {
        host = hostOrCallback;
        if (typeof backlogOrCallback === "function") {
          cb = backlogOrCallback;
        } else {
          cb = callback;
        }
      } else if (typeof hostOrCallback === "function") {
        cb = hostOrCallback;
      } else if (typeof hostOrCallback === "number") {
        cb = typeof backlogOrCallback === "function" ? backlogOrCallback : callback;
      } else {
        if (typeof backlogOrCallback === "function") {
          cb = backlogOrCallback;
        } else if (typeof callback === "function") {
          cb = callback;
        }
      }
    } else if (portOrOptions) {
      port = portOrOptions.port || 0;
      host = portOrOptions.host || "0.0.0.0";
      cb = typeof hostOrCallback === "function" ? hostOrCallback : callback;
    }
    if (port === 0) {
      do port = 3e3 + Math.floor(Math.random() * 1e3); while (listening.has(port));
    }
    port = Number(port);
    const holder = listening.get(port);
    if (holder && holder !== this && holder._held) {
      setTimeout(() => this.emit("error", addressInUse(host, port)), 0);
      return this;
    }
    if (holder && holder !== this) holder.close();
    this._address = {
      address: host,
      family: "IPv4",
      port
    };
    this._listening = true;
    this.listening = true;
    listening.set(port, this);
    queueMicrotask(() => {
      this.emit("listening");
      if (cb) cb.call(this);
    });
    return this;
  }
  address() {
    return this._address;
  }
  close(callback) {
    if (this._address && listening.get(this._address.port) === this) listening.delete(this._address.port);
    this._listening = false;
    this.listening = false;
    for (const socket of this._connections) {
      socket.destroy();
    }
    this._connections.clear();
    queueMicrotask(() => {
      this.emit("close");
      if (callback) callback();
    });
    return this;
  }
  getConnections(callback) {
    callback(null, this._connections.size);
  }
  ref() {
    return this;
  }
  unref() {
    return this;
  }

  _handleConnection(socket) {
    if (!this._listening) {
      socket.destroy();
      return;
    }
    this._connections.add(socket);
    socket.on("close", () => {
      this._connections.delete(socket);
    });
    this.emit("connection", socket);
  }
}
function createServer(optionsOrConnectionListener, connectionListener) {
  return new Server(optionsOrConnectionListener, connectionListener);
}
function createConnection(portOrOptions, hostOrCallback, callback) {
  const socket = new Socket();
  return socket.connect(portOrOptions, hostOrCallback, callback);
}
const connect = createConnection;
function isIP(input) {
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(input)) {
    return 4;
  }
  if (/^([0-9a-fA-F]{0,4}:){2,7}[0-9a-fA-F]{0,4}$/.test(input)) {
    return 6;
  }
  return 0;
}
function isIPv4(input) {
  return isIP(input) === 4;
}
function isIPv6(input) {
  return isIP(input) === 6;
}
var stdin_default = {
  Socket,
  Server,
  createServer,
  createConnection,
  connect,
  isIP,
  isIPv4,
  isIPv6
};
export {
  connectionRefused,
  Server,
  Socket,
  connect,
  createConnection,
  createServer,
  stdin_default as default,
  isIP,
  isIPv4,
  isIPv6
};
