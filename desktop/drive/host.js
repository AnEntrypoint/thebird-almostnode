import { createArchive } from './archive-fs.js';

export const PORT = 7270;
const PROBE = 'https://www.googleapis.com/discovery/v1/apis?name=drive&preferred=true&fields=kind';
const CHANGES = 'https://www.googleapis.com/drive/v3/changes?pageSize=1000&spaces=drive&fields=newStartPageToken,nextPageToken,changes(fileId)&pageToken=';
const WATCH_MS = 5000;
const FACTS_MS = 300_000;
const ANSWER_MS = 20_000;

const pageFetch = async ({ env, stdin, stdout, stderr, signal }) => {
  const { url, method, headers } = JSON.parse(env.REQUEST);
  const body = method === 'GET' ? undefined : await new Response(stdin).arrayBuffer();
  const reply = await fetch(url, { method, headers, body, signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
  const head = stderr.getWriter();
  await head.write(new TextEncoder().encode(`${JSON.stringify({ status: reply.status, headers: [...reply.headers] })}\n`));
  await head.close();
  if (reply.body) await reply.body.pipeTo(stdout);
};

export const driveHost = ({ service, facts, hidden = () => false }) => {
  let token;
  let next = Promise.withResolvers();

  const tokenAfter = async (old) => {
    while (token === old) await next.promise;
    return token;
  };

  const pageWatch = async ({ env, stdout, signal }) => {
    const out = stdout.getWriter();
    let since = env.SINCE;
    let said = { at: 0 };
    token = env.TOKEN;
    next.resolve();
    next = Promise.withResolvers();

    const ask = async () => {
      const options = { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(ANSWER_MS) };
      const reply = await (since ? fetch(CHANGES + since, { ...options, headers: { authorization: `Bearer ${env.TOKEN}` } }) : fetch(PROBE, options)).catch(() => null);
      if (!since || !reply?.ok) return { online: reply !== null, changed: Boolean(since && reply), ended: Boolean(since && reply) };
      const { changes, newStartPageToken, nextPageToken } = await reply.json();
      since = newStartPageToken ?? nextPageToken;
      return { online: true, changed: changes.length > 0 };
    };

    while (!signal.aborted) {
      const { ended, ...news } = { ...await ask(), hidden: hidden() };
      if (news.changed || news.online !== said.online || news.hidden !== said.hidden || Date.now() - said.at > FACTS_MS) {
        said = { ...news, at: Date.now() };
        await out.write(new TextEncoder().encode(`${JSON.stringify({ ...await facts(), ...news })}\n`));
      }
      await new Promise((resolve) => setTimeout(resolve, WATCH_MS));
      if (ended) return;
    }
  };

  const bring = async (id, needed) => {
    const reply = await service('/do', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'fetch', id, needed }) });
    if (!reply.ok) throw Object.assign(new Error((await reply.json()).error), { code: reply.status === 507 ? 'ENOSPC' : 'EIO' });
  };

  return { commands: { 'page-fetch': pageFetch, 'page-watch': pageWatch }, mounts: { '/mnt/archive': { fs: createArchive({ token: tokenAfter, bring }) } } };
};
