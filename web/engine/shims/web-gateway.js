import { Server } from './http-server.js';
import { outsideScope } from './io-scope.js';
import { failPeer, setWebGateway } from './net.js';
import { createHash } from './crypto.js';
import { Buffer } from './stream.js';

const kTarget = Symbol('target');
const HOP_BY_HOP = new Set(['host', 'connection', 'content-length', 'transfer-encoding', 'keep-alive', 'upgrade', 'expect', 'te', 'trailer', 'accept-encoding', 'proxy-connection', 'proxy-authorization']);
const DECODED = new Set(['content-encoding', 'content-length', 'transfer-encoding', 'connection', 'keep-alive']);
const DEFAULT_PORTS = { 'http:': 80, 'https:': 443 };
const WEBSOCKET_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const CLOSE_ABNORMAL = 1006;
const NO_STATUS = 1005;
const [TEXT, BINARY, CLOSE, PING, PONG] = [1, 2, 8, 9, 10];

const originOf = ({ protocol, host, port }) => `${protocol}//${host.includes(':') ? `[${host}]` : host}${port === DEFAULT_PORTS[protocol] ? '' : `:${port}`}`;

const corsProxy = () => (typeof localStorage === 'undefined' ? null : localStorage.getItem('__corsProxyUrl'));

const unreachable = (target, error) => {
  if (error?.cause?.code) return error.cause;
  const { host, port } = target;
  return Object.assign(new Error(`connect EHOSTUNREACH ${host}:${port} - the page could not fetch ${originOf(target)}, which must send CORS headers to this page (${error?.message ?? error})`), { errno: -113, code: 'EHOSTUNREACH', syscall: 'connect', address: host, port });
};

const sendable = (request) => {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) if (!HOP_BY_HOP.has(name)) headers.set(name, value);
  return headers;
};

const answer = async (response, outgoing) => {
  const headers = [];
  for (const [name, value] of response.headers) if (!DECODED.has(name)) headers.push(name, value);
  const length = response.headers.get('content-length');
  if (length !== null && !response.headers.has('content-encoding')) headers.push('content-length', length);
  outgoing.writeHead(response.status, response.statusText, headers);
  const reader = response.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    if (outgoing.destroyed) {
      reader.cancel().catch(() => {});
      return;
    }
    if (!outgoing.write(value)) await new Promise((resolve) => {
      outgoing.once('drain', resolve);
      outgoing.once('close', resolve);
    });
  }
  outgoing.end();
};

const relay = (request, outgoing) => {
  const target = request.socket[kTarget];
  const { socket } = request;
  const chunks = [];
  request.on('data', (chunk) => chunks.push(chunk));
  request.on('end', () => {
    const url = /^https?:\/\//.test(request.url) ? request.url : `${originOf(target)}${request.url}`;
    const proxy = corsProxy();
    const stop = new AbortController();
    outgoing.on('close', () => stop.abort());
    const body = chunks.length > 0 && request.method !== 'GET' && request.method !== 'HEAD' ? Buffer.concat(chunks) : undefined;
    globalThis.fetch(proxy ? proxy + encodeURIComponent(url) : url, { method: request.method, headers: sendable(request), body, signal: stop.signal }).then((response) => answer(response, outgoing)).catch((error) => {
      if (!stop.signal.aborted) failPeer(socket, unreachable(target, error));
    });
  });
};

const frame = (opcode, payload) => {
  const { length } = payload;
  const head = length < 126 ? [length] : length < 65536 ? [126, length >> 8, length & 255] : [127, 0, 0, 0, 0, ...[24, 16, 8, 0].map((shift) => (length >>> shift) & 255)];
  return Buffer.concat([Buffer.from([128 | opcode, ...head]), payload]);
};

const readFrame = (bytes) => {
  if (bytes.length < 2) return null;
  let length = bytes[1] & 127;
  let at = 2;
  if (length === 126) {
    if (bytes.length < 4) return null;
    length = bytes.readUInt16BE(2);
    at = 4;
  } else if (length === 127) {
    if (bytes.length < 10) return null;
    length = Number(bytes.readBigUInt64BE(2));
    at = 10;
  }
  const mask = (bytes[1] & 128) === 0 ? null : bytes.subarray(at, at + 4);
  if (mask) at += 4;
  if (bytes.length < at + length) return null;
  const payload = Buffer.from(bytes.subarray(at, at + length));
  if (mask) for (let i = 0; i < length; i++) payload[i] ^= mask[i & 3];
  return { final: (bytes[0] & 128) !== 0, opcode: bytes[0] & 15, payload, size: at + length };
};

const closeFrame = (code, reason) => {
  if (code === NO_STATUS || code === CLOSE_ABNORMAL) return frame(CLOSE, Buffer.alloc(0));
  return frame(CLOSE, Buffer.concat([Buffer.from([code >> 8, code & 255]), Buffer.from(reason ?? '')]));
};

const bridge = (request, socket) => {
  const target = socket[kTarget];
  const NativeSocket = globalThis.WebSocket;
  if (typeof NativeSocket !== 'function' || String(request.headers.upgrade).toLowerCase() !== 'websocket') {
    failPeer(socket, unreachable(target, new Error('only WebSocket upgrades leave the page')));
    return;
  }
  const { run } = outsideScope();
  const asked = (request.headers['sec-websocket-protocol'] ?? '').split(',').map((name) => name.trim()).filter(Boolean);
  const native = new NativeSocket(`${originOf(target).replace(/^http/, 'ws')}${request.url}`, asked);
  native.binaryType = 'arraybuffer';
  let open = false;
  let rest = Buffer.alloc(0);
  let parts = [];
  let kind = TEXT;
  native.onopen = () => run(() => {
    open = true;
    const accept = createHash('sha1').update(request.headers['sec-websocket-key'] + WEBSOCKET_GUID).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n${native.protocol ? `Sec-WebSocket-Protocol: ${native.protocol}\r\n` : ''}\r\n`);
  });
  native.onmessage = ({ data }) => run(() => socket.write(typeof data === 'string' ? frame(TEXT, Buffer.from(data)) : frame(BINARY, Buffer.from(data))));
  native.onclose = ({ code, reason }) => run(() => {
    if (open && socket.writable) socket.end(closeFrame(code, reason));
    else if (!open) failPeer(socket, unreachable(target, new Error(`the WebSocket was refused with code ${code}`)));
  });
  const taken = ({ final, opcode, payload }) => {
    if (opcode === CLOSE) {
      const code = payload.length >= 2 ? payload.readUInt16BE(0) : undefined;
      native.close(code === 1000 || (code >= 3000 && code < 5000) ? code : undefined, payload.length > 2 ? payload.subarray(2).toString() : undefined);
    } else if (opcode === PING) socket.write(frame(PONG, payload));
    else if (opcode !== PONG) {
      if (opcode !== 0) kind = opcode;
      parts.push(payload);
      if (!final) return;
      const whole = Buffer.concat(parts);
      parts = [];
      native.send(kind === TEXT ? whole.toString() : new Uint8Array(whole));
    }
  };
  socket.on('data', (chunk) => {
    rest = Buffer.concat([rest, chunk]);
    for (let next = readFrame(rest); next; next = readFrame(rest)) {
      rest = rest.subarray(next.size);
      taken(next);
    }
  });
  socket.on('error', () => {});
  socket.on('close', () => native.close());
};

const server = new Server({ requireHostHeader: false }, relay);
server.keepAliveTimeout = 0;
server.on('upgrade', bridge);
server.on('clientError', (error, socket) => failPeer(socket, error));

export const openGateway = () => setWebGateway((target) => ({
  scope: outsideScope(),
  accept: (socket) => {
    socket[kTarget] = target;
    socket.on('error', () => {});
    server.emit('connection', socket);
  },
}));
