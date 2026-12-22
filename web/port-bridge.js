import { CookieJar } from './curl-cookies.js';
import { fetchLocalServer } from './engine/shims/http.js';

export const createPortBridge = () => {
  const jar = new CookieJar();
  const readers = new Map();
  let last = 0;

  const drop = (id) => {
    const reader = readers.get(id);
    readers.delete(id);
    return reader;
  };

  return {
    async bridge({ port, method, path, headers, body }) {
      const url = new URL(`http://localhost:${port}${path}`);
      const sent = new Headers(headers);
      const cookies = jar.forUrl(url);
      if (cookies !== '') sent.set('cookie', cookies);
      const reply = await fetchLocalServer(url.href, { method, headers: sent, ...(body === null ? {} : { body }) }, { redirect: 'manual' });
      for (const line of reply.headers.getSetCookie()) jar.take(line, url);
      const id = reply.body ? ++last : null;
      if (id !== null) readers.set(id, reply.body.getReader());
      return { status: reply.status, statusText: reply.statusText, headers: [...reply.headers], stream: id };
    },
    async bridgeRead(id) {
      const { done, value } = (await readers.get(id)?.read()) ?? { done: true };
      if (!done) return value;
      drop(id);
      return null;
    },
    async bridgeCancel(id) {
      await drop(id)?.cancel();
    },
  };
};
