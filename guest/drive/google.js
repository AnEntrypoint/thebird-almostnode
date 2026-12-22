import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

const SIGN_IN = 'https://oauth2.googleapis.com';
const API = 'https://www.googleapis.com/drive/v3/';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const DEVICE = 'urn:ietf:params:oauth:grant-type:device_code';
const FIELDS = 'id,name,mimeType,parents,trashed,explicitlyTrashed,size,md5Checksum,modifiedTime,createdTime,version,headRevisionId,appProperties';
const SMALL = 5 * 1024 ** 2;
const CHUNK = 8 * 1024 ** 2;
const IDS = 100;
const TRIES = 6;
const ANSWER_MS = 60_000;
const CHUNK_MS = 600_000;
const EARLY_MS = 300_000;
const KINDS = {
  rateLimitExceeded: 'busy', userRateLimitExceeded: 'busy', sharingRateLimitExceeded: 'busy', backendError: 'busy',
  storageQuotaExceeded: 'drive-full', teamDriveFileLimitExceeded: 'drive-full', activeItemCreationLimitExceeded: 'drive-full',
  cannotAddParent: 'changed',
};
const kindOf = (status, reason) => KINDS[reason] ?? (status === 404 ? 'missing' : status === 409 ? 'taken' : status === 429 || status >= 500 ? 'busy' : 'refused');
const SIGNED_OUT = new Set(['invalid_grant', 'invalid_client', 'unauthorized_client', 'deleted_client', 'disabled_client']);

export const FOLDER = 'application/vnd.google-apps.folder';

export const problem = (kind, message) => Object.assign(new Error(message), { kind });

const parsed = (text) => {
  try {
    return JSON.parse(text) ?? {};
  } catch {
    return {};
  }
};
const textOf = (reply) => reply.text().catch((error) => { throw problem('offline', error.message); });
const contentOf = async (reply) => {
  const text = await textOf(reply);
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    throw problem('offline', 'something else than Google answered');
  }
};

export const createGoogle = ({ fetch, client, account, retryMs = 500, small = SMALL, chunk = CHUNK }) => {
  let stopping = new AbortController();
  const ask = async (url, how, ms = ANSWER_MS, { signal } = stopping) => {
    try {
      return await fetch(url, { ...how, signal: AbortSignal.any([signal, AbortSignal.timeout(ms)]) });
    } catch (error) {
      throw problem('offline', error.message);
    }
  };

  const sign = async (path, form) => {
    const { id, secret } = client();
    const reply = await ask(`${SIGN_IN}/${path}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: id, ...(secret ? { client_secret: secret } : {}), ...form }).toString() });
    return parsed(await textOf(reply));
  };

  const keep = ({ access_token: access, refresh_token: refresh = account.get().refresh, expires_in: seconds }) => account.set({ access, refresh, expires: Date.now() + seconds * 1000 });

  let refreshing = null;
  const refresh = () => (refreshing ??= sign('token', { grant_type: 'refresh_token', refresh_token: account.get().refresh }).then((reply) => {
    if (reply.access_token) return keep(reply);
    throw SIGNED_OUT.has(reply.error) ? problem('signed-out', reply.error_description ?? reply.error) : problem('busy', 'The sign-in server of Google does not answer');
  }).finally(() => (refreshing = null)));

  const send = async (url, { headers, tries = TRIES, ...how } = {}, ms) => {
    const until = stopping;
    let renewed = false;
    for (let attempt = 1; ; attempt += 1) {
      if (!account.get()) throw problem('signed-out', 'not signed in');
      if (account.get().expires - Date.now() < EARLY_MS) await refresh();
      const reply = await ask(url, { ...how, headers: { ...headers, authorization: `Bearer ${account.get().access}` } }, ms, until);
      if (reply.status < 400) return reply;
      const { message = `Google answered ${reply.status}`, errors } = parsed(await textOf(reply)).error ?? {};
      const kind = kindOf(reply.status, errors?.[0]?.reason);
      if (reply.status === 401 && !renewed) {
        renewed = true;
        await refresh();
      } else if (kind === 'busy' && attempt < tries) await sleep(retryMs * 2 ** (attempt - 1) * (1 + Math.random()));
      else throw problem(kind, message);
    }
  };

  const call = async (path, { method, query = {}, body } = {}) => contentOf(await send(`${API}${path}?${new URLSearchParams(query)}`, { method, ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }));

  const pages = async (path, query, take) => {
    for (let pageToken = query.pageToken; ;) {
      const reply = await call(path, { query: { ...query, pageSize: 1000, ...(pageToken ? { pageToken } : {}) } });
      take(reply);
      if (!reply.nextPageToken) return reply;
      pageToken = reply.nextPageToken;
    }
  };

  const get = (id) => call(`files/${id}`, { query: { fields: FIELDS } });

  const ids = [];
  const newId = async () => {
    if (!ids.length) ids.push(...(await call('files/generateIds', { query: { count: IDS, space: 'drive' } })).ids);
    return ids.pop();
  };
  const there = (id) => (error) => {
    if (error.kind !== 'taken') throw error;
    return get(id).catch((why) => { throw why.kind === 'missing' ? error : why; });
  };
  const make = async (path, { id, ...info }, named = true) => {
    if (named) id ??= await newId();
    return call(path, { method: 'POST', query: { fields: FIELDS }, body: { id, ...info } }).catch(there(id));
  };

  const upload = async ({ id, known, info, size, read, session, progress, sending = () => {} }) => {
    const method = known ? 'PATCH' : 'POST';
    const target = (kind) => `${UPLOAD}${known ? `/${id}` : ''}?uploadType=${kind}&fields=${FIELDS}`;
    const about = JSON.stringify(known ? info : { id, ...info });
    const hash = createHash('md5');
    if (size <= small) {
      const bytes = await read(0, size);
      sending(hash.update(bytes).digest('hex'));
      const boundary = 'thebird-' + createHash('sha256').update(bytes).digest('hex');
      const body = Buffer.concat([Buffer.from(`--${boundary}\r\ncontent-type: application/json\r\n\r\n${about}\r\n--${boundary}\r\ncontent-type: ${info.mimeType ?? 'application/octet-stream'}\r\n\r\n`), bytes, Buffer.from(`\r\n--${boundary}--`)]);
      const reply = await send(target('multipart'), { method, headers: { 'content-type': `multipart/related; boundary=${boundary}` }, body }, CHUNK_MS);
      progress(size);
      return contentOf(reply);
    }
    const put = async (range, body) => {
      const reply = await send(session.get(), { method: 'PUT', headers: { 'content-range': `bytes ${range}/${size}` }, body, tries: 1 }, CHUNK_MS);
      return { reply, at: reply.status === 308 ? Number(reply.headers.get('range')?.split('-')[1] ?? -1) + 1 : size };
    };
    const over = (error) => {
      if (['offline', 'busy', 'signed-out'].includes(error.kind)) throw error;
      session.set(null);
      throw ['drive-full', 'taken'].includes(error.kind) ? error : problem('changed', `Google ended the upload: ${error.message}`);
    };
    let sent = 0;
    const next = async (to) => {
      const bytes = await read(sent, Math.min(chunk, to - sent));
      if (bytes.length === 0) throw problem('changed', 'the file became shorter');
      return bytes;
    };
    const took = (bytes) => {
      hash.update(bytes);
      sent += bytes.length;
    };
    let place = session.get() ? await put('*').catch(over) : null;
    if (!place) {
      session.set((await send(target('resumable'), { method, headers: { 'content-type': 'application/json', 'x-upload-content-length': String(size), 'x-upload-content-type': info.mimeType ?? 'application/octet-stream' }, body: about }).catch(over)).headers.get('location'));
      place = { at: 0 };
    }
    for (let failures = 0; ;) {
      if (place.at < sent) over(problem('refused', 'it forgot a part'));
      while (sent < place.at) took(await next(place.at));
      progress(sent);
      if (sent === size) break;
      const bytes = await next(size);
      if (sent + bytes.length === size) sending(hash.copy().update(bytes).digest('hex'));
      place = await put(`${sent}-${sent + bytes.length - 1}`, bytes).catch((error) => (error.kind === 'busy' ? null : over(error)));
      if (place?.at > sent) failures = 0;
      else {
        if ((failures += 1) >= TRIES) throw problem('busy', 'Google takes no more of the file');
        await sleep(retryMs * 2 ** failures * (1 + Math.random()));
        place = await put('*').catch(over);
      }
      if (place.at >= sent + bytes.length) took(bytes);
    }
    const file = await contentOf(place.reply);
    session.set(null);
    return file.version ? file : get(id);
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
        else if (reply.error && !['authorization_pending', 'offline'].includes(reply.error)) throw problem('refused', reply.error === 'access_denied' ? 'Access was not allowed on the Google page' : reply.error_description ?? reply.error);
      }
      throw problem('refused', 'The code has expired');
    },
    leave: () => account.set(null),
    stop() {
      stopping.abort();
      stopping = new AbortController();
    },
    about: () => call('about', { query: { fields: 'user(displayName,emailAddress),storageQuota(limit,usage)' } }),
    get,
    find: (id) => get(id).catch((error) => {
      if (error.kind !== 'missing') throw error;
      return null;
    }),
    newId,
    list: async (q) => {
      const files = [];
      await pages('files', { ...(q ? { q } : {}), fields: `nextPageToken,files(${FIELDS})`, spaces: 'drive' }, (page) => files.push(...page.files));
      return files;
    },
    now: async () => (await call('changes/startPageToken')).startPageToken,
    changes: async (pageToken) => {
      const changes = [];
      const { newStartPageToken } = await pages('changes', { pageToken, fields: `nextPageToken,newStartPageToken,changes(fileId,removed,file(${FIELDS}))`, spaces: 'drive', includeRemoved: true }, (page) => changes.push(...page.changes));
      return { changes, token: newStartPageToken };
    },
    create: (info) => make('files', info),
    update: (id, info, { add, remove } = {}) => call(`files/${id}`, { method: 'PATCH', query: { fields: FIELDS, ...(add ? { addParents: add, removeParents: remove } : {}) }, body: info }),
    upload: (how) => upload(how).catch(there(how.id)),
    copy: (id, info, named) => make(`files/${id}/copy`, info, named),
    revisions: async (id) => {
      const list = [];
      await pages(`files/${id}/revisions`, { fields: 'nextPageToken,revisions(id,mimeType,md5Checksum)' }, (page) => list.push(...page.revisions));
      return list.map(({ id: revision, mimeType: mime, md5Checksum: md5 }) => ({ id: revision, mime, md5 }));
    },
    downloadRevision: async (id, revision) => {
      await call(`files/${id}/revisions/${revision}`, { method: 'PATCH', body: { keepForever: true } });
      return send(`${API}files/${id}/revisions/${revision}?alt=media`, {}, CHUNK_MS);
    },
    download: (id, from = 0) => send(`${API}files/${id}?alt=media`, { headers: from ? { range: `bytes=${from}-` } : {} }, CHUNK_MS),
  };
};
