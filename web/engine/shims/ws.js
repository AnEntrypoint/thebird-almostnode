import { EventEmitter } from "./events.js";
const CloseEventPolyfill = typeof CloseEvent !== "undefined" ? CloseEvent : class CloseEvent2 extends Event {
  code;
  reason;
  wasClean;
  constructor(type, init) {
    super(type);
    this.code = init?.code ?? 1e3;
    this.reason = init?.reason ?? "";
    this.wasClean = init?.wasClean ?? true;
  }
};
const MessageEventPolyfill = typeof MessageEvent !== "undefined" ? MessageEvent : class MessageEvent2 extends Event {
  data;
  constructor(type, init) {
    super(type);
    this.data = init?.data;
  }
};
let messageChannel = null;
try {
  messageChannel = new BroadcastChannel("vite-ws-channel");
} catch {
}
messageChannel?.unref?.();
const servers =  new Map();
let clientIdCounter = 0;
class WebSocket extends EventEmitter {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  CONNECTING = WebSocket.CONNECTING;
  OPEN = WebSocket.OPEN;
  CLOSING = WebSocket.CLOSING;
  CLOSED = WebSocket.CLOSED;
  readyState = WebSocket.CONNECTING;
  url;
  protocol = "";
  extensions = "";
  bufferedAmount = 0;
  binaryType = "blob";
  _id;
  _server = null;
  _nativeWs = null;

  onopen = null;
  onclose = null;
  onerror = null;
  onmessage = null;
  constructor(url, protocols) {
    super();
    this.url = url;
    this._id = `client-${++clientIdCounter}`;
    if (protocols) {
      this.protocol = Array.isArray(protocols) ? protocols[0] : protocols;
    }
    setTimeout(() => this._connect(), 0);
  }
  _connect() {
    if (this.url.startsWith("internal://")) {
      this.readyState = WebSocket.OPEN;
      this.emit("open");
      if (this.onopen) this.onopen(new Event("open"));
      return;
    }
    if (this.url.startsWith("ws://") || this.url.startsWith("wss://")) {
      this._connectNative();
      return;
    }
    if (!messageChannel) {
      setTimeout(() => {
        this.readyState = WebSocket.OPEN;
        this.emit("open");
        if (this.onopen) this.onopen(new Event("open"));
      }, 0);
      return;
    }
    messageChannel.postMessage({
      type: "connect",
      clientId: this._id,
      url: this.url
    });
    const channel = messageChannel;
    const handler = (event) => {
      const data = event.data;
      if (data.targetClient !== this._id) return;
      switch (data.type) {
        case "connected":
          this.readyState = WebSocket.OPEN;
          this.emit("open");
          if (this.onopen) this.onopen(new Event("open"));
          break;
        case "message":
          const msgEvent = new MessageEventPolyfill("message", { data: data.payload });
          this.emit("message", msgEvent);
          if (this.onmessage) this.onmessage(msgEvent);
          break;
        case "close":
          this.readyState = WebSocket.CLOSED;
          const closeEvent = new CloseEventPolyfill("close", {
            code: data.code || 1e3,
            reason: data.reason || "",
            wasClean: true
          });
          this.emit("close", closeEvent);
          if (this.onclose) this.onclose(closeEvent);
          channel.removeEventListener("message", handler);
          break;
        case "error":
          const errorEvent = new Event("error");
          this.emit("error", errorEvent);
          if (this.onerror) this.onerror(errorEvent);
          break;
      }
    };
    channel.addEventListener("message", handler);
    setTimeout(() => {
      if (this.readyState === WebSocket.CONNECTING) {
        this.readyState = WebSocket.OPEN;
        this.emit("open");
        if (this.onopen) this.onopen(new Event("open"));
      }
    }, 100);
  }
  _connectNative() {
    const isBrowser = typeof window !== "undefined" && typeof window.document !== "undefined";
    const NativeWS = isBrowser && typeof globalThis.WebSocket === "function" && globalThis.WebSocket !== WebSocket ? globalThis.WebSocket : null;
    if (!NativeWS) {
      setTimeout(() => {
        this.readyState = WebSocket.OPEN;
        this.emit("open");
        if (this.onopen) this.onopen(new Event("open"));
      }, 0);
      return;
    }
    try {
      this._nativeWs = new NativeWS(this.url);
      this._nativeWs.binaryType = this.binaryType === "arraybuffer" ? "arraybuffer" : "blob";
    } catch {
      this.readyState = WebSocket.CLOSED;
      const errorEvent = new Event("error");
      this.emit("error", errorEvent);
      if (this.onerror) this.onerror(errorEvent);
      return;
    }
    this._nativeWs.onopen = () => {
      this.readyState = WebSocket.OPEN;
      this.emit("open");
      if (this.onopen) this.onopen(new Event("open"));
    };
    this._nativeWs.onmessage = (event) => {
      const msgEvent = new MessageEventPolyfill("message", { data: event.data });
      this.emit("message", msgEvent);
      if (this.onmessage) this.onmessage(msgEvent);
    };
    this._nativeWs.onclose = (event) => {
      this.readyState = WebSocket.CLOSED;
      this._nativeWs = null;
      const closeEvent = new CloseEventPolyfill("close", {
        code: event.code,
        reason: event.reason,
        wasClean: event.wasClean
      });
      this.emit("close", closeEvent);
      if (this.onclose) this.onclose(closeEvent);
    };
    this._nativeWs.onerror = () => {
      const errorEvent = new Event("error");
      this.emit("error", errorEvent);
      if (this.onerror) this.onerror(errorEvent);
    };
  }
  send(data) {
    if (this.readyState !== WebSocket.OPEN) {
      throw new Error("WebSocket is not open");
    }
    if (this._nativeWs) {
      this._nativeWs.send(data);
      return;
    }
    if (this._server) {
      this._server._handleClientMessage(this, data);
      return;
    }
    if (messageChannel) {
      messageChannel.postMessage({
        type: "message",
        clientId: this._id,
        url: this.url,
        payload: data
      });
    }
  }
  close(code, reason) {
    if (this.readyState === WebSocket.CLOSED || this.readyState === WebSocket.CLOSING) {
      return;
    }
    this.readyState = WebSocket.CLOSING;
    if (this._nativeWs) {
      this._nativeWs.close(code, reason);
      return;
    }
    if (messageChannel) {
      messageChannel.postMessage({
        type: "disconnect",
        clientId: this._id,
        url: this.url,
        code,
        reason
      });
    }
    setTimeout(() => {
      this.readyState = WebSocket.CLOSED;
      const closeEvent = new CloseEventPolyfill("close", {
        code: code || 1e3,
        reason: reason || "",
        wasClean: true
      });
      this.emit("close", closeEvent);
      if (this.onclose) this.onclose(closeEvent);
    }, 0);
  }
  ping() {
  }
  pong() {
  }
  terminate() {
    if (this._nativeWs) {
      this._nativeWs.close();
      this._nativeWs = null;
    }
    this.readyState = WebSocket.CLOSED;
    const closeEvent = new CloseEventPolyfill("close", {
      code: 1006,
      reason: "Connection terminated",
      wasClean: false
    });
    this.emit("close", closeEvent);
    if (this.onclose) this.onclose(closeEvent);
  }

  _setServer(server) {
    this._server = server;
  }
  _receiveMessage(data) {
    const msgEvent = new MessageEventPolyfill("message", { data });
    this.emit("message", msgEvent);
    if (this.onmessage) this.onmessage(msgEvent);
  }
}
class WebSocketServer extends EventEmitter {
  clients =  new Set();
  options;
  _path;
  _channelHandler = null;
  constructor(options = {}) {
    super();
    this.options = options;
    this._path = options.path || "/";
    if (!options.noServer) {
      this._setupListener();
    }
    servers.set(this._path, this);
  }
  _setupListener() {
    if (!messageChannel) return;
    const channel = messageChannel;
    this._channelHandler = (event) => {
      const data = event.data;
      if (data.type === "connect") {
        const ws = new WebSocket("internal://" + this._path);
        ws._setServer(this);
        ws._clientId = data.clientId;
        this.clients.add(ws);
        channel.postMessage({
          type: "connected",
          targetClient: data.clientId
        });
        this.emit("connection", ws, { url: data.url });
      }
      if (data.type === "message") {
        for (const client of this.clients) {
          if (client._clientId === data.clientId) {
            client._receiveMessage(data.payload);
            break;
          }
        }
      }
      if (data.type === "disconnect") {
        for (const client of this.clients) {
          if (client._clientId === data.clientId) {
            client.close(data.code, data.reason);
            this.clients.delete(client);
            break;
          }
        }
      }
    };
    channel.addEventListener("message", this._channelHandler);
  }
  _handleClientMessage(client, data) {
    const msgEvent = new MessageEventPolyfill("message", { data });
    client.emit("message", msgEvent);
  }
  handleUpgrade(request, socket, head, callback) {
    const ws = new WebSocket("internal://" + this._path);
    ws._setServer(this);
    if (this.options.clientTracking !== false) {
      this.clients.add(ws);
    }
    setTimeout(() => {
      callback(ws, request);
      this.emit("connection", ws, request);
    }, 0);
  }
  close(callback) {
    for (const client of this.clients) {
      client.close(1001, "Server shutting down");
    }
    this.clients.clear();
    servers.delete(this._path);
    if (this._channelHandler && messageChannel) {
      messageChannel.removeEventListener("message", this._channelHandler);
      this._channelHandler = null;
    }
    this.emit("close");
    if (callback) {
      setTimeout(callback, 0);
    }
  }
  address() {
    return {
      port: this.options.port || 0,
      family: "IPv4",
      address: this.options.host || "0.0.0.0"
    };
  }
}
var stdin_default = WebSocket;
const Server = WebSocketServer;
const createWebSocketStream = () => {
  throw new Error("createWebSocketStream is not supported in browser");
};
export {
  Server,
  WebSocket,
  WebSocketServer,
  createWebSocketStream,
  stdin_default as default
};
