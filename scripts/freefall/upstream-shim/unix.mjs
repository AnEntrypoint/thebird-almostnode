import { createConnection, createServer } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const py = fileURLToPath(new URL('../../../web/freefall/py/', import.meta.url));

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

export const clientStreams = async () => {
  const $ = await import(join(py, 'rt.js'));
  const $aio = await import(join(py, 'asyncio.js'));

  const streams = (socket, limit) => {
    let buffer = Buffer.alloc(0);
    let ended = false;
    let wake = () => {};
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      wake();
    });
    for (const event of ['end', 'close'])
      socket.on(event, () => {
        ended = true;
        wake();
      });
    socket.on('error', () => {});
    const take = (size) => {
      const out = new Uint8Array(buffer.subarray(0, size));
      buffer = buffer.subarray(out.length);
      return out;
    };
    const until = function* (size) {
      let end = size();
      while (end < 0 && !ended) {
        yield* $aio.fromPromise(new Promise((resolve) => (wake = resolve)));
        end = size();
      }
      return end;
    };
    const incomplete = (expected) => {
      const partial = take(buffer.length);
      return Object.assign($aio.IncompleteReadError(`${partial.length} bytes read on a total of ${expected ?? 'undefined'} expected bytes`), { partial, expected });
    };
    const separated = function* (separator, overrun) {
      const found = () => {
        const at = buffer.indexOf(separator);
        return at < 0 ? (buffer.length > limit ? buffer.length : -1) : at + separator.length;
      };
      const end = yield* until(found);
      if (end >= 0 && end - separator.length > limit) throw overrun();
      return end;
    };
    const reader = {
      *readline() {
        const end = yield* separated(Buffer.from('\n'), () => $.ValueError('Separator is found, but chunk is longer than limit'));
        return take(end < 0 ? buffer.length : end);
      },
      *readuntil(separator = Uint8Array.of(10)) {
        const end = yield* separated(Buffer.from(separator), () => $aio.LimitOverrunError('Separator is found, but chunk is longer than limit', 0));
        if (end < 0) throw incomplete(null);
        return take(end);
      },
      *read(n = -1) {
        const end = yield* until(() => (n === 0 ? 0 : n < 0 ? -1 : buffer.length ? Math.min(n, buffer.length) : -1));
        return take(end < 0 ? buffer.length : end);
      },
      *readexactly(n) {
        if ((yield* until(() => (buffer.length >= n ? n : -1))) < 0) throw incomplete(n);
        return take(n);
      },
      at_eof: () => ended && !buffer.length,
    };
    const writer = {
      write: (data) => void socket.write(data),
      *drain() {
        if (!socket.writableNeedDrain || socket.destroyed) return;
        yield* $aio.fromPromise(new Promise((resolve) => ['drain', 'close'].forEach((event) => socket.once(event, resolve))));
      },
      close: () => void socket.destroySoon(),
      *wait_closed() {},
      is_closing: () => socket.destroyed || socket.writableEnded,
      write_eof: () => void socket.end(),
      get_extra_info: (name, fallback = null) => (name === 'peername' && socket.remoteAddress ? $.tup(socket.remoteAddress, socket.remotePort) : fallback),
    };
    return [reader, writer];
  };

  const open = function* (options, limit) {
    const socket = createConnection({ ...options, allowHalfOpen: true });
    const pair = streams(socket, limit);
    yield* $aio.fromPromise(
      new Promise((resolve, reject) => {
        socket.once('connect', resolve);
        socket.once('error', (error) => reject(error.code === 'ENOENT' ? $.FileNotFoundError(error.message) : $.ConnectionRefusedError(error.message)));
      }),
    );
    return pair;
  };

  const start_server = function* (handler, host, port, ...args) {
    const { limit = 1 << 16 } = $.takeKw(args) ?? {};
    const running = new Set();
    const server = createServer({ allowHalfOpen: true }, (socket) => {
      const task = $aio.ensure_future(handler(...streams(socket, limit)));
      running.add(task);
      task.add_done_callback(() => {
        running.delete(task);
        if (!task.cancelled() && task.exception() !== null) {
          console.error('Unhandled exception in client_connected_cb', task.exception());
          socket.destroy();
        }
      });
    });
    const closed = new Promise((resolve) => server.once('close', resolve));
    const api = {
      get sockets() {
        return server.listening ? [{ getsockname: () => $.tup(server.address().address, server.address().port) }] : [];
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
    yield* $aio.fromPromise(
      new Promise((resolve, reject) => {
        server.once('error', (error) => reject($.OSError(error.message)));
        server.listen({ host, port }, resolve);
      }),
    );
    return api;
  };

  const connect = (options, args) => open(options, $.takeKw(args)?.limit ?? 1 << 16);
  $aio.setStreamHost({
    start_server,
    open_connection: (host, port, ...args) => connect({ host, port }, args),
    open_unix_connection: (path, ...args) => connect({ path: String(path) }, args),
  });
};

export const unixWebsockets = async (websockets) => {
  const $ = await import(join(py, 'rt.js'));
  const $aio = await import(join(py, 'asyncio.js'));
  const { serve, connect } = websockets.asyncio;
  const ports = new Map();
  websockets.asyncio.unix_serve = (...args) => {
    const named = $.takeKw(args);
    const [handler, path] = args;
    let inner;
    return {
      *__aenter__() {
        const port = yield* $aio.fromPromise(freePort());
        inner = serve(handler, '127.0.0.1', port, ...(named ? [$.kw(named)] : []));
        const server = yield* inner.__aenter__();
        ports.set(String(path ?? named.path), port);
        return server;
      },
      __aexit__: (...rest) => {
        ports.delete(String(path ?? named.path));
        return inner.__aexit__(...rest);
      },
    };
  };
  websockets.asyncio.unix_connect = (...args) => {
    const { uri = 'ws://localhost/', path: given, additional_headers: extra, ...named } = $.takeKw(args) ?? {};
    const path = String(args[0] ?? given);
    const port = ports.get(path);
    if (port === undefined) throw $.FileNotFoundError(2, 'No such file or directory', path);
    const target = new URL(uri);
    const headers = new $.Dict(extra ? [...extra.items()] : []);
    headers.set('Host', target.host);
    const opening = connect(`ws://127.0.0.1:${port}${target.pathname}${target.search}`, $.kw({ ...named, additional_headers: headers }));
    return {
      *[Symbol.iterator]() {
        return closing(yield* opening);
      },
      *__aenter__() {
        return closing(yield* opening.__aenter__());
      },
      __aexit__: (...rest) => opening.__aexit__(...rest),
    };
  };
};

const closing = (connection) => {
  let code = null;
  let reason = null;
  connection.socket.once('close', (given, why) => {
    code = given;
    reason = why.toString();
  });
  Object.defineProperties(connection, { close_code: { get: () => code }, close_reason: { get: () => reason } });
  return connection;
};
