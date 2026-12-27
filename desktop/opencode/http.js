export const PORT = 7274;
const HEAD_LIMIT = 1 << 16;
const BODY_LIMIT = 1 << 26;
const BODILESS = new Set([101, 204, 205, 304]);
const OWN = new Set(['connection', 'content-length', 'keep-alive', 'transfer-encoding']);
const encoder = new TextEncoder();
const decoder = new TextDecoder();

const joined = (parts) => {
  const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  parts.reduce((at, part) => {
    bytes.set(part, at);
    return at + part.length;
  }, 0);
  return bytes;
};

const lineEnd = (bytes, ending) => {
  for (let at = ending.length - 1; at < bytes.length; at += 1) if (ending.every((byte, back) => bytes[at - ending.length + 1 + back] === byte)) return at + 1;
  return 0;
};
const LINE = [13, 10];
const HEAD = [13, 10, 13, 10];

const requests = (reader) => {
  let held = new Uint8Array();
  let pending;
  const read = () => (pending ??= reader.read());
  const more = async () => {
    const { done, value } = await read();
    pending = undefined;
    if (done) return false;
    held = joined([held, value]);
    return true;
  };
  const take = async (length) => {
    while (held.length < length) if (!await more()) throw new Error('the connection ended inside a request');
    const taken = held.slice(0, length);
    held = held.subarray(length);
    return taken;
  };
  const until = async (ending, limit) => {
    for (;;) {
      const end = lineEnd(held, ending);
      if (end) return decoder.decode(await take(end)).slice(0, -ending.length);
      if (held.length > limit) throw new Error('a request line or header block is too long');
      if (!await more()) return undefined;
    }
  };
  const chunked = async () => {
    const parts = [];
    let total = 0;
    for (;;) {
      const size = parseInt(await until(LINE, HEAD_LIMIT), 16);
      if (!(size >= 0) || (total += size) > BODY_LIMIT) throw new Error('a request body is not readable');
      if (!size) break;
      parts.push(await take(size));
      await take(2);
    }
    while (await until(LINE, HEAD_LIMIT));
    return joined(parts);
  };

  return {
    gone: () => read().then(({ done }) => done, () => true),
    async next() {
      const head = await until(HEAD, HEAD_LIMIT);
      if (head === undefined) return undefined;
      const [first, ...lines] = head.split('\r\n');
      const [method, path] = first.split(' ');
      if (!path?.startsWith('/')) throw new Error('not an HTTP request');
      const headers = lines.map((line) => [line.slice(0, line.indexOf(':')).toLowerCase(), line.slice(line.indexOf(':') + 1).trim()]);
      const header = (name) => headers.find(([each]) => each === name)?.[1];
      const length = Number(header('content-length') ?? 0);
      if (!(length >= 0 && length <= BODY_LIMIT)) throw new Error('a request body is too long');
      const body = header('transfer-encoding')?.includes('chunked') ? await chunked() : await take(length);
      return { method, path, headers, header, body: body.length ? body : undefined };
    },
  };
};

const respond = async (writer, method, response, signal) => {
  const bodiless = method === 'HEAD' || BODILESS.has(response.status) || !response.body;
  const headers = [...response.headers].filter(([name]) => !OWN.has(name));
  headers.push(bodiless ? ['content-length', '0'] : ['transfer-encoding', 'chunked']);
  await writer.write(encoder.encode(`HTTP/1.1 ${response.status} ${response.statusText || 'OK'}\r\n${headers.map(([name, value]) => `${name}: ${value}\r\n`).join('')}\r\n`));
  if (bodiless) return response.body?.cancel();
  const reader = response.body.getReader();
  const stop = () => reader.cancel().catch(() => {});
  signal.addEventListener('abort', stop, { once: true });
  try {
    for (let next = await reader.read(); !next.done; next = await reader.read()) await writer.write(joined([encoder.encode(`${next.value.length.toString(16)}\r\n`), next.value, encoder.encode('\r\n')]));
    if (!signal.aborted) await writer.write(encoder.encode('0\r\n\r\n'));
  } finally {
    signal.removeEventListener('abort', stop);
    stop();
  }
};

export const serveHttp = async (connection, route) => {
  const reader = connection.readable.getReader();
  const writer = connection.writable.getWriter();
  const gone = new AbortController();
  const leave = () => gone.abort();
  connection.closed.then(leave, leave);
  const incoming = requests(reader);
  try {
    for (let request = await incoming.next(); request && !gone.signal.aborted; request = await incoming.next()) {
      incoming.gone().then((ended) => ended && leave());
      await respond(writer, request.method, await route(request, gone.signal), gone.signal);
    }
  } catch (error) {
    if (!gone.signal.aborted) throw error;
  } finally {
    connection.close();
  }
};
