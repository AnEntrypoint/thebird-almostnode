import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

const SIGN_IN = 'https://oauth2.googleapis.com';
const API = 'https://www.googleapis.com/drive/v3/';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DEVICE = 'urn:ietf:params:oauth:grant-type:device_code';
const FIELDS = 'id,name,mimeType,parents,trashed,explicitlyTrashed,size,md5Checksum,modifiedTime,createdTime,version,headRevisionId,appProperties';
const CHUNK = 8 * 1024 ** 2;
const TRIES = 6;
const ANSWER_MS = 60_000;
const CHUNK_MS = 600_000;
const EARLY_MS = 300_000;
const BUSY = new Set(['rateLimitExceeded', 'userRateLimitExceeded', 'sharingRateLimitExceeded', 'backendError']);
const FULL = new Set(['storageQuotaExceeded', 'teamDriveFileLimitExceeded']);

export const FOLDER = 'application/vnd.google-apps.folder';

export const problem = (kind, message) => Object.assign(new Error(message), { kind });

export const createGoogle = ({ fetch, client, account, retryMs = 500 }) => {
  const ask = async (url, how, ms = ANSWER_MS) => {
    try {
      return await fetch(url, { ...how, signal: AbortSignal.timeout(ms) });
    } catch (error) {
      throw problem('offline', error.message);
    }
  };

  const sign = async (path, form) => {
    const { id, secret } = client();
    const reply = await ask(`${SIGN_IN}/${path}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: id, ...(secret ? { client_secret: secret } : {}), ...form }).toString() });
    return { status: reply.status, ...JSON.parse(await reply.text() || '{}') };
  };

  const keep = ({ access_token: access, refresh_token: refresh = account.get().refresh, expires_in: seconds }) => account.set({ access, refresh, expires: Date.now() + seconds * 1000 });

  let refreshing = null;
  const refresh = () => (refreshing ??= sign('token', { grant_type: 'refresh_token', refresh_token: account.get().refresh }).then((reply) => {
    if (reply.access_token) return keep(reply);
    if (reply.status >= 500) throw problem('offline', 'Google does not answer');
    throw problem('signed-out', reply.error_description ?? reply.error);
  }).finally(() => (refreshing = null)));

  const send = async (url, { headers, ...how } = {}, ms) => {
    for (let attempt = 0; ; attempt += 1) {
      if (!account.get()) throw problem('signed-out', 'not signed in');
      if (account.get().expires - Date.now() < EARLY_MS) await refresh();
      const reply = await ask(url, { ...how, headers: { ...headers, authorization: `Bearer ${account.get().access}` } }, ms);
      if (reply.status < 400) return reply;
      const text = await reply.text();
      const { message, reason } = (() => {
        try {
          const { error } = JSON.parse(text);
          return { message: error.message, reason: error.errors?.[0]?.reason };
        } catch {
          return { message: `Google answered ${reply.status}` };
        }
      })();
      if (reply.status === 404) throw problem('missing', message);
      if (FULL.has(reason)) throw problem('drive-full', message);
      if (reason === 'cannotAddParent') throw problem('changed', message);
      if (reply.status === 401 && attempt === 0) await refresh();
      else if (attempt + 1 < TRIES && (reply.status === 429 || reply.status >= 500 || BUSY.has(reason))) await sleep(retryMs * 2 ** attempt * (1 + Math.random()));
      else throw problem('refused', message);
    }
  };

  const call = async (path, { method, query = {}, body } = {}) => {
    const reply = await send(`${API}${path}?${new URLSearchParams(query)}`, { method, ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    const text = await reply.text();
    return text ? JSON.parse(text) : null;
  };

  const pages = async (path, query, take) => {
    for (let pageToken = query.pageToken; ;) {
      const reply = await call(path, { query: { ...query, pageSize: 1000, ...(pageToken ? { pageToken } : {}) } });
      take(reply);
      if (!reply.nextPageToken) return reply;
      pageToken = reply.nextPageToken;
    }
  };

  const upload = async ({ id, info, size, read, session, progress }) => {
    const method = id ? 'PATCH' : 'POST';
    const target = (kind) => `${UPLOAD}${id ? `/${id}` : ''}?uploadType=${kind}&fields=${FIELDS}`;
    const hash = createHash('md5');
    const finish = async (reply) => ({ file: await reply.json(), md5: hash.digest('hex') });
    if (size <= CHUNK) {
      const bytes = await read(0, size);
      hash.update(bytes);
      const boundary = 'thebird-' + createHash('sha256').update(bytes).digest('hex');
      const body = Buffer.concat([Buffer.from(`--${boundary}\r\ncontent-type: application/json\r\n\r\n${JSON.stringify(info)}\r\n--${boundary}\r\ncontent-type: ${info.mimeType ?? 'application/octet-stream'}\r\n\r\n`), bytes, Buffer.from(`\r\n--${boundary}--`)]);
      const reply = await finish(await send(target('multipart'), { method, headers: { 'content-type': `multipart/related; boundary=${boundary}` }, body }, CHUNK_MS));
      progress(size);
      return reply;
    }
    const put = (range, body) => send(session.get(), { method: 'PUT', headers: { 'content-range': `bytes ${range}/${size}` }, body }, CHUNK_MS);
    let at = 0;
    if (session.get()) {
      const reply = await put('*').catch((error) => { if (error.kind !== 'missing' && error.kind !== 'refused') throw error; });
      if (reply?.status === 308) at = Number(reply.headers.get('range')?.split('-')[1] ?? -1) + 1;
      else session.set(null);
      for (let from = 0; from < at; from += CHUNK) hash.update(await read(from, Math.min(CHUNK, at - from)));
    }
    if (!session.get()) session.set((await send(target('resumable'), { method, headers: { 'content-type': 'application/json', 'x-upload-content-length': String(size) }, body: JSON.stringify(info) })).headers.get('location'));
    for (;;) {
      progress(at);
      const bytes = await read(at, Math.min(CHUNK, size - at));
      if (bytes.length === 0) throw problem('changed', 'the file became shorter');
      hash.update(bytes);
      const reply = await put(`${at}-${at + bytes.length - 1}`, bytes);
      at += bytes.length;
      if (reply.status === 308) continue;
      session.set(null);
      progress(size);
      return finish(reply);
    }
  };

  return {
    get signedIn() { return Boolean(account.get()); },
    async start() {
      const reply = await sign('device/code', { scope: SCOPE });
      if (!reply.device_code) throw problem('refused', reply.error_description ?? reply.error ?? 'Google did not accept the client');
      return { code: reply.user_code, url: reply.verification_url, device: reply.device_code, expires: Date.now() + reply.expires_in * 1000, interval: reply.interval * 1000 };
    },
    async finish({ device, expires, interval }, stopped) {
      for (let wait = interval; Date.now() < expires; ) {
        await sleep(wait);
        if (stopped()) return false;
        const reply = await sign('token', { grant_type: DEVICE, device_code: device }).catch((error) => ({ error: error.kind }));
        if (reply.access_token) {
          keep(reply);
          return true;
        }
        if (reply.error === 'slow_down') wait += 5000;
        else if (reply.error !== 'authorization_pending' && reply.error !== 'offline') throw problem('refused', reply.error === 'access_denied' ? 'Access was not allowed on the Google page' : reply.error_description ?? reply.error);
      }
      throw problem('refused', 'The code has expired');
    },
    leave: () => account.set(null),
    about: () => call('about', { query: { fields: 'user(displayName,emailAddress),storageQuota(limit,usage)' } }),
    get: (id) => call(`files/${id}`, { query: { fields: FIELDS } }),
    list: async (q) => {
      const files = [];
      await pages('files', { q, fields: `nextPageToken,files(${FIELDS})`, spaces: 'drive' }, (page) => files.push(...page.files));
      return files;
    },
    now: async () => (await call('changes/startPageToken')).startPageToken,
    changes: async (pageToken) => {
      const changes = [];
      const { newStartPageToken } = await pages('changes', { pageToken, fields: `nextPageToken,newStartPageToken,changes(fileId,removed,file(${FIELDS}))`, spaces: 'drive', includeRemoved: true }, (page) => changes.push(...page.changes));
      return { changes, token: newStartPageToken };
    },
    create: (info) => call('files', { method: 'POST', query: { fields: FIELDS }, body: info }),
    update: (id, info, { add, remove } = {}) => call(`files/${id}`, { method: 'PATCH', query: { fields: FIELDS, ...(add ? { addParents: add, removeParents: remove } : {}) }, body: info }),
    copy: (id, info) => call(`files/${id}/copy`, { method: 'POST', query: { fields: FIELDS }, body: info }),
    overwritten: async (id, revision) => {
      const list = [];
      await pages(`files/${id}/revisions`, { fields: 'nextPageToken,revisions(id,md5Checksum)' }, (page) => list.push(...page.revisions));
      return list[list.findIndex((one) => one.id === revision) - 1];
    },
    downloadRevision: (id, revision) => send(`${API}files/${id}/revisions/${revision}?alt=media`, {}, CHUNK_MS),
    download: (id, from = 0) => send(`${API}files/${id}?alt=media`, { headers: from ? { range: `bytes=${from}-` } : {} }, CHUNK_MS),
    upload,
  };
};
