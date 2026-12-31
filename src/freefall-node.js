import { chmodSync, linkSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { WebSocket, WebSocketServer } from 'ws';
import * as $ from '../web/freefall/py/rt.js';
import * as $aio from '../web/freefall/py/asyncio.js';
import * as websockets from '../web/freefall/py/websockets.js';

const FAILURES = {
  ENOENT: [$.FileNotFoundError, 2, 'No such file or directory'],
  EEXIST: [$.FileExistsError, 17, 'File exists'],
  EACCES: [$.PermissionError, 13, 'Permission denied'],
  EPERM: [$.PermissionError, 1, 'Operation not permitted'],
  EISDIR: [$.IsADirectoryError, 21, 'Is a directory'],
  ENOTDIR: [$.NotADirectoryError, 20, 'Not a directory'],
  ENOTEMPTY: [$.OSError, 39, 'Directory not empty'],
  EADDRINUSE: [$.OSError, 98, 'Address already in use'],
  EADDRNOTAVAIL: [$.OSError, 99, 'Cannot assign requested address'],
  ECONNREFUSED: [$.ConnectionRefusedError, 111, 'Connection refused'],
  ECONNRESET: [$.ConnectionResetError, 104, 'Connection reset by peer'],
  EPIPE: [$.BrokenPipeError, 32, 'Broken pipe'],
};
const failure = (error, path) => {
  const [Kind, errno, text] = FAILURES[error.code] ?? [$.OSError, Math.abs(error.errno ?? 5), error.message];
  return path === undefined ? Kind(errno, text) : Kind(errno, text, String(path));
};
const guard = (path, run) => {
  try {
    return run();
  } catch (error) {
    if (!error.code) throw error;
    throw failure(error, path);
  }
};
const statWith = (read) => (path) => {
  try {
    const s = read(path);
    return { dir: s.isDirectory(), file: s.isFile(), symlink: s.isSymbolicLink(), socket: s.isSocket(), size: s.size, mode: s.mode & 0o7777, mtime: s.mtimeMs / 1000, uid: s.uid, gid: s.gid, nlink: s.nlink, ino: s.ino, dev: s.dev };
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw failure(error, path);
  }
};

const held = new Set();
const drop = (marker) => {
  held.delete(marker);
  rmSync(marker, { force: true });
};
process.on('exit', () => held.forEach(drop));
const alive = (marker) => {
  let pid;
  try {
    pid = Number(readFileSync(marker, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};
const take = (marker) => {
  const mine = `${marker}.${process.pid}`;
  writeFileSync(mine, String(process.pid), { mode: 0o600 });
  try {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        linkSync(mine, marker);
        held.add(marker);
        return () => drop(marker);
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
      }
      if (alive(marker)) break;
      rmSync(marker, { force: true });
    }
    return null;
  } finally {
    rmSync(mine, { force: true });
  }
};
export const nodeFs = {
  lock: (path) => guard(path, () => take(`${path}.held`)),
  getuid: () => process.getuid?.(),
  stat: statWith(statSync),
  lstat: statWith(lstatSync),
  read: (path) => guard(path, () => new Uint8Array(readFileSync(path))),
  write: (path, data, mode) => guard(path, () => writeFileSync(path, data, mode === undefined ? {} : { mode })),
  mkdir: (path, mode) => guard(path, () => mkdirSync(path, { mode })),
  list: (path) => guard(path, () => readdirSync(path)),
  unlink: (path) => guard(path, () => unlinkSync(path)),
  rmdir: (path) => guard(path, () => rmdirSync(path)),
  rename: (from, to) => guard(from, () => renameSync(from, to)),
  chmod: (path, mode) => guard(path, () => chmodSync(path, mode)),
  realpath: (path) => {
    try {
      return realpathSync(path);
    } catch (error) {
      if (['ENOENT', 'ENOTDIR', 'ELOOP', 'EACCES'].includes(error.code)) return null;
      throw failure(error, path);
    }
  },
};

const headersOf = (raw) => {
  const all = (name) => {
    const found = [];
    for (let i = 0; i < raw.length; i += 2) if (raw[i].toLowerCase() === name.toLowerCase()) found.push(raw[i + 1]);
    return found;
  };
  return { get_all: all, get: (name, fallback = null) => all(name)[0] ?? fallback };
};

class Closed {
  constructor(code, reason) {
    this.code = code;
    this.reason = reason;
  }
  error() {
    const Kind = this.code === 1000 || this.code === 1001 ? websockets.exceptions.ConnectionClosedOK : websockets.exceptions.ConnectionClosedError;
    return Kind({ code: this.code, reason: this.reason }, null);
  }
}

class Connection {
  constructor(socket, request, closeMs) {
    this.socket = socket;
    this.closeMs = closeMs;
    this.request = request;
    this.inbox = new $aio.Queue();
    this.done = new Promise((resolve) => {
      socket.once('close', (code, reason) => {
        this.inbox.put_nowait(new Closed(code, reason.toString()));
        resolve();
      });
    });
    socket.on('message', (data, binary) => this.inbox.put_nowait(binary ? new Uint8Array(data) : data.toString('utf8')));
    socket.on('error', (error) => console.warn(`freefall: connection: ${error.message}`));
  }
  *recv() {
    const item = yield* this.inbox.get();
    if (!(item instanceof Closed)) return item;
    this.inbox.put_nowait(item);
    throw item.error();
  }
  __aiter__() {
    const connection = this;
    return $aio.agen(
      (function* () {
        for (;;) {
          const item = yield* connection.inbox.get();
          if (item instanceof Closed) {
            connection.inbox.put_nowait(item);
            if (item.code === 1000 || item.code === 1001) return;
            throw item.error();
          }
          yield $aio.item(item);
        }
      })(),
    );
  }
  *send(data) {
    if (this.socket.readyState !== WebSocket.OPEN) throw new Closed(1006, '').error();
    const payload = data instanceof $.StrSubclass ? String(data) : data;
    const written = new Promise((resolve, reject) => this.socket.send(payload, (error) => (error ? reject(new Closed(1006, error.message).error()) : resolve())));
    if (this.socket.bufferedAmount > 32768) yield* $aio.fromPromise(written);
    else written.catch(() => this.socket.terminate());
  }
  *close(code = 1000, reason = '') {
    if (this.socket.readyState === WebSocket.CLOSED) return;
    this.socket.close(code, reason);
    const timer = setTimeout(() => this.socket.terminate(), this.closeMs);
    yield* $aio.fromPromise(this.done.then(() => clearTimeout(timer)));
  }
  *__aenter__() {
    return this;
  }
  *__aexit__() {
    yield* this.close();
    return false;
  }
}

const refusal = (named, request) => {
  if (named.origins && !named.origins.includes(request.headers.origin ?? null)) return { status: 403, body: 'Forbidden\n', headers: {} };
  if (!named.process_request) return null;
  const connection = { respond: (status, body) => ({ status: Number(status), body, headers: new $.Dict() }) };
  const response = named.process_request(connection, { path: request.url, headers: headersOf(request.rawHeaders) });
  return response && { status: response.status, body: response.body, headers: Object.fromEntries(response.headers.items()) };
};

const serve = (...args) => {
  const named = $.takeKw(args) ?? {};
  const [handler, host, port] = args;
  const closeMs = (named.close_timeout ?? 10) * 1000;
  const running = new Set();
  let server = null;
  return {
    get sockets() {
      return [{ getsockname: () => $.tup(server.address().address, server.address().port) }];
    },
    *__aenter__() {
      server = new WebSocketServer({
        host,
        port,
        maxPayload: named.max_size ?? 1 << 20,
        verifyClient: ({ req }, accept) => {
          const refused = refusal(named, req);
          if (refused) accept(false, refused.status, refused.body, refused.headers);
          else accept(true);
        },
      });
      yield* $aio.fromPromise(
        new Promise((resolve, reject) => {
          server.once('listening', resolve);
          server.once('error', (error) => reject(failure(error)));
        }),
      );
      server.on('error', (error) => console.error(`freefall: server: ${error.message}`));
      server.on('connection', (socket, req) => {
        const task = $aio.ensure_future(handler(new Connection(socket, { path: req.url, headers: headersOf(req.rawHeaders) }, closeMs)));
        running.add(task);
        task.add_done_callback(() => {
          running.delete(task);
          if (!task.cancelled() && task.exception() !== null) console.error('freefall: connection handler failed', task.exception());
          socket.close();
        });
      });
      return this;
    },
    *__aexit__() {
      for (const client of server.clients) client.close(1001);
      const stopped = new Promise((resolve) => server.close(resolve));
      const timer = setTimeout(() => {
        for (const client of server.clients) client.terminate();
      }, closeMs);
      yield* $aio.fromPromise(stopped.then(() => clearTimeout(timer)));
      return false;
    },
  };
};

const connect = (...args) => {
  const named = $.takeKw(args) ?? {};
  const [url] = args;
  const open = function* () {
    const headers = named.additional_headers ? Object.fromEntries(named.additional_headers.items()) : {};
    const socket = new WebSocket(url, { headers, maxPayload: named.max_size ?? 1 << 20, handshakeTimeout: (named.open_timeout ?? 10) * 1000 });
    const connection = new Connection(socket, { path: new URL(url).pathname }, (named.close_timeout ?? 10) * 1000);
    yield* $aio.fromPromise(
      new Promise((resolve, reject) => {
        socket.once('open', resolve);
        socket.once('error', (error) => reject(error.code ? failure(error) : websockets.exceptions.InvalidHandshake(error.message)));
        socket.once('unexpected-response', (request, response) => {
          request.destroy();
          reject(websockets.exceptions.InvalidStatus(`server rejected WebSocket connection: HTTP ${response.statusCode}`));
        });
      }),
      () => socket.terminate(),
    );
    return connection;
  };
  let connection = null;
  return {
    *[Symbol.iterator]() {
      return yield* open();
    },
    *__aenter__() {
      connection = yield* open();
      return connection;
    },
    *__aexit__() {
      yield* connection.close();
      return false;
    },
  };
};

const pipes = (socket, limit) => {
  const chunks = [];
  let size = 0;
  let ended = false;
  let wake = null;
  const signal = () => {
    wake?.();
    wake = null;
  };
  socket.on('data', (chunk) => {
    chunks.push(chunk);
    size += chunk.length;
    if (size > limit) socket.pause();
    signal();
  });
  for (const event of ['end', 'close'])
    socket.on(event, () => {
      ended = true;
      signal();
    });
  socket.on('error', (error) => console.warn(`freefall: control: ${error.message}`));
  const reader = {
    *readline() {
      for (;;) {
        const all = Buffer.concat(chunks);
        const end = all.indexOf(10);
        if (end >= 0 || ended) {
          const cut = end >= 0 ? end + 1 : all.length;
          chunks.length = 0;
          chunks.push(all.subarray(cut));
          size = all.length - cut;
          socket.resume();
          return new Uint8Array(all.subarray(0, cut));
        }
        if (all.length > limit) throw $.ValueError('Separator is not found, and chunk exceed the limit');
        yield* $aio.fromPromise(
          new Promise((resolve) => {
            wake = resolve;
          }),
        );
      }
    },
  };
  const writer = {
    write: (data) => void socket.write(data),
    *drain() {
      if (!socket.writableNeedDrain) return;
      yield* $aio.fromPromise(new Promise((resolve) => socket.once('drain', resolve)));
    },
    close: () => void socket.destroySoon(),
    *wait_closed() {},
  };
  return [reader, writer];
};

const listener = (handler, where, limit) => {
  const running = new Set();
  const server = createServer({ allowHalfOpen: true }, (socket) => {
    const task = $aio.ensure_future(handler(...pipes(socket, limit)));
    running.add(task);
    task.add_done_callback(() => {
      running.delete(task);
      if (!task.cancelled() && task.exception() !== null) console.error('freefall: control request failed', task.exception());
      socket.end();
    });
  });
  const closed = new Promise((resolve) => server.once('close', resolve));
  const api = {
    get sockets() {
      return [{ getsockname: () => $.tup(server.address().address, server.address().port) }];
    },
    close: () => void server.close(),
    *wait_closed() {
      yield* $aio.fromPromise(closed);
    },
    *__aenter__() {
      return api;
    },
    *__aexit__() {
      server.close();
      yield* api.wait_closed();
      return false;
    },
  };
  return function* () {
    yield* $aio.fromPromise(
      new Promise((resolve, reject) => {
        server.once('error', (error) => reject(failure(error)));
        server.listen(where, resolve);
      }),
    );
    return api;
  };
};

const stale = (path) =>
  new Promise((resolve) => {
    const probe = createConnection({ path });
    probe.once('connect', () => {
      probe.destroy();
      resolve(false);
    });
    probe.once('error', () => resolve(true));
  });

const start_unix_server = function* (handler, path, ...args) {
  const named = $.takeKw(args) ?? {};
  const where = String(path);
  const info = statWith(statSync)(where);
  if (info && !info.dir && (yield* $aio.fromPromise(stale(where)))) nodeFs.unlink(where);
  return yield* listener(handler, where, named.limit ?? 1 << 16)();
};
const start_server = function* (handler, host, port, ...args) {
  const named = $.takeKw(args) ?? {};
  return yield* listener(handler, { host, port }, named.limit ?? 1 << 16)();
};

export const installNodeHost = () => {
  websockets.setHost({ serve, connect });
  $aio.setStreamHost({ start_server, start_unix_server });
};
