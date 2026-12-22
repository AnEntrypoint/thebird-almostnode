import { CookieJar } from './cookie-jar.js';
import { createReplyStreams } from './reply-streams.js';

export const createPortBridge = (fetchServer) => {
  const jar = new CookieJar();
  const streams = createReplyStreams();
  return {
    async bridge({ port, method, path, headers, body }) {
      const url = new URL(`http://localhost:${port}${path}`);
      const { reply, cookies } = await fetchServer(url.href, { method, headers, redirect: 'manual', ...(body === null ? {} : { body }) }, { cookies: jar.forUrl(url) });
      for (const line of cookies) jar.take(line, url);
      return streams.hold(reply);
    },
    bridgeRead: streams.read,
    bridgeCancel: streams.cancel,
  };
};
