import { createHash, randomUUID } from 'node:crypto';

const SERVICE = 'application/vnd.google-apps.';
const FOLDER = `${SERVICE}folder`;
const MULTIPART_MOST = 5 * 1024 ** 2;
const PROPERTY_MOST = 124;
const PAGE_MOST = 1000;
const md5 = (bytes) => createHash('md5').update(bytes).digest('hex');
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json; charset=UTF-8' } });
const failure = (code, reason, message = reason) => json({ error: { code, message, errors: [{ domain: 'global', reason, message }] } }, code);
const refuse = (...how) => { throw failure(...how); };
const missing = (id) => refuse(404, 'notFound', `File not found: ${id}.`);

const terms = /\s*(?:(\(|\)|\{|\}|!=|>=|<=|=|>|<)|'((?:\\.|[^'\\])*)'|([a-zA-Z]+))/gy;
const compile = (query) => {
  const tokens = [...query.matchAll(terms)].map(([, mark, text, word]) => (mark ? { mark } : word ? { word } : { text: text.replace(/\\(.)/g, '$1') }));
  let at = 0;
  const either = () => {
    const parts = [both()];
    while (tokens[at]?.word === 'or') { at += 1; parts.push(both()); }
    return (file) => parts.some((part) => part(file));
  };
  const both = () => {
    const parts = [one()];
    while (tokens[at]?.word === 'and') { at += 1; parts.push(one()); }
    return (file) => parts.every((part) => part(file));
  };
  const one = () => {
    if (tokens[at].mark === '(') {
      at += 1;
      const inner = either();
      at += 1;
      return inner;
    }
    if (tokens[at + 1].word === 'has') {
      const [, , , , , key, , , , value] = tokens.slice(at, (at += 11));
      return (file) => file.appProperties?.[key.text] === value.text;
    }
    const [left, how, right] = tokens.slice(at, (at += 3));
    if (how.word === 'in') return (file) => file[right.word].includes(left.text);
    const value = right.text ?? right.word;
    if (how.mark === '=') return (file) => String(file[left.word]) === value;
    if (how.mark === '!=') return (file) => String(file[left.word]) !== value;
    throw new Error(`the fake Drive does not know the query ${query}`);
  };
  const matches = either();
  if (at < tokens.length) throw new Error(`the fake Drive does not know the query ${query}`);
  return matches;
};

const only = (value, fields) => {
  if (Array.isArray(value)) return value.map((one) => only(one, fields));
  if (!fields || value === null || typeof value !== 'object') return value;
  return Object.fromEntries([...fields].filter(([name]) => value[name] !== undefined).map(([name, inner]) => [name, only(value[name], inner)]));
};
const fieldsOf = (text) => {
  const marks = text.matchAll(/[^,()]+|[()]/g);
  const read = () => {
    const fields = new Map();
    let last;
    for (const [mark] of marks) {
      if (mark === ')') return fields;
      if (mark === '(') fields.set(last, read());
      else fields.set(last = mark, null);
    }
    return fields;
  };
  return read();
};

export const createFakeDrive = ({ tokenSeconds = 3600, latency = 0 } = {}) => {
  const files = new Map([['root', { id: 'root', name: 'My Drive', mimeType: FOLDER, parents: [], trashed: false }]]);
  const changes = new Map();
  const listed = new Map();
  const given = new Set();
  const uploads = new Map();
  const revisions = new Map();
  const tokens = new Map();
  const requests = [];
  const drive = { files, revisions, uploads, requests, tokenSeconds, latency, offline: false, allowed: false, intercept: null, limit: Infinity, oldest: 0, grain: 256 * 1024, pageMost: PAGE_MOST, feedLag: () => 0, listLag: () => 0 };

  let version = 0;
  let place = 0;
  const trashed = (file) => file.trashed || file.parents.some((id) => files.has(id) && trashed(files.get(id)));
  const shown = ({ bytes, ...file }) => ({ kind: 'drive#file', ...file, trashed: trashed(file), explicitlyTrashed: file.trashed, ...(bytes ? { size: String(bytes.length), md5Checksum: md5(bytes) } : {}) });
  const used = () => [...files.values()].reduce((sum, { bytes }) => sum + (bytes?.length ?? 0), 0);
  const known = (id) => files.get(id) ?? missing(id);

  const happened = (id) => {
    changes.delete(id);
    changes.set(id, { at: place += 1, seen: Date.now() + drive.feedLag() });
    const wait = drive.listLag();
    if (wait) listed.set(id, { until: Date.now() + wait, file: listed.get(id)?.until > Date.now() ? listed.get(id).file : drive.before });
  };
  const touch = (file) => {
    file.version = String(version += 1);
    happened(file.id);
    return file;
  };

  const store = (id, info, bytes, from = {}) => {
    const now = new Date().toISOString();
    const { parents, id: chosen, appProperties, ...rest } = info;
    const old = files.get(id);
    drive.before = old && shown(old);
    const file = { ...(old ?? { id, name: 'Untitled', mimeType: 'application/octet-stream', parents: parents ?? ['root'], trashed: false, createdTime: now }), modifiedTime: now, ...from, ...rest };
    if (appProperties) file.appProperties = Object.fromEntries(Object.entries({ ...old?.appProperties, ...appProperties }).filter(([, value]) => value !== null));
    if (bytes) {
      file.bytes = Buffer.from(bytes);
      file.headRevisionId = randomUUID();
      revisions.set(id, [...(revisions.get(id) ?? []), { id: file.headRevisionId, mimeType: file.mimeType, bytes: file.bytes, keepForever: false }]);
    }
    files.set(id, file);
    return touch(file);
  };

  const childrenOf = (folder) => [...files.values()].filter(({ parents }) => parents.includes(folder));
  const touchBelow = (folder) => {
    for (const child of childrenOf(folder)) {
      touch(child);
      touchBelow(child.id);
    }
  };
  const trash = (file, value) => {
    drive.before = shown(file);
    file.trashed = value;
    touch(file);
    if (!drive.quietFolders) touchBelow(file.id);
  };
  const destroy = (id) => {
    for (const child of childrenOf(id)) destroy(child.id);
    drive.before = shown(files.get(id));
    files.delete(id);
    happened(id);
  };

  const checked = (info, creating) => {
    for (const [key, value] of Object.entries(info.appProperties ?? {})) if (Buffer.byteLength(key + (value ?? '')) > PROPERTY_MOST) refuse(400, 'badRequest', 'Property too long');
    if (!creating) return info.parents ? refuse(403, 'fieldNotWritable', 'The parents field is not directly writable in update requests. Use the addParents and removeParents parameters instead.') : info;
    if (info.parents?.length > 1) refuse(400, 'badRequest', 'A file cannot have multiple parents');
    info.parents?.forEach(known);
    if (info.id && files.has(info.id)) refuse(409, 'fileIdInUse', 'A file already exists with the provided ID.');
    if (info.id && !given.has(info.id)) refuse(400, 'invalid', 'The provided file ID is not usable.');
    return info;
  };
  const roomFor = (bytes) => (used() + bytes > drive.limit ? refuse(403, 'storageQuotaExceeded', "The user's Drive storage quota has been exceeded.") : null);

  const issue = (refresh = `refresh-${randomUUID()}`) => {
    const access = `access-${randomUUID()}`;
    tokens.set(access, Date.now() + drive.tokenSeconds * 1000);
    return { access_token: access, refresh_token: refresh, expires_in: drive.tokenSeconds, token_type: 'Bearer', scope: 'https://www.googleapis.com/auth/drive.file' };
  };

  const signIn = (url, form) => {
    if (url.pathname === '/device/code') return json({ device_code: 'device-1', user_code: 'GQVQ-JKEC', verification_url: 'https://www.google.com/device', expires_in: 1800, interval: 1 });
    if (url.pathname === '/revoke') {
      tokens.clear();
      drive.revoked = true;
      return json({});
    }
    if (form.get('grant_type') === 'refresh_token') return drive.revoked ? json({ error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }, 400) : json(issue(form.get('refresh_token')));
    if (drive.allowed) {
      drive.revoked = false;
      return json(issue());
    }
    return json({ error: drive.refused ? 'access_denied' : 'authorization_pending' }, drive.refused ? 403 : 428);
  };

  const goOn = (key, { headers, body }) => {
    const upload = uploads.get(key) ?? refuse(404, 'notFound', 'Upload session not found');
    const [, from, to, total] = /bytes (?:(\d+)-(\d+)|\*)\/(\d+)/.exec(headers.get('content-range') ?? `bytes 0-${body.length - 1}/${body.length}`);
    if (upload.file) return json(shown(files.get(upload.file) ?? missing(upload.file)));
    if (from !== undefined) {
      if (Number(from) !== upload.size || Number(to) + 1 - Number(from) !== body.length) return failure(400, 'badRequest', 'Invalid content range');
      const last = Number(to) + 1 === Number(total);
      if (!last && body.length % drive.grain) return failure(400, 'badRequest', 'A chunk has to be a multiple of 256 KiB');
      const taken = drive.takes?.(body.length) ?? body.length;
      const part = Buffer.from(body).subarray(0, last && taken === body.length ? taken : Math.floor(taken / drive.grain) * drive.grain);
      upload.parts.push(part);
      upload.size += part.length;
    }
    if (upload.size < Number(total)) return new Response(null, { status: 308, headers: upload.size ? { range: `bytes=0-${upload.size - 1}` } : {} });
    if (!upload.old) checked(upload.info, true);
    upload.file = store(upload.id, upload.info, Buffer.concat(upload.parts)).id;
    return json(shown(files.get(upload.file)));
  };

  const receive = (url, request) => {
    if (url.searchParams.has('upload_id')) return goOn(url.searchParams.get('upload_id'), request);
    const old = url.pathname.split('/')[5];
    if (old) known(old);
    const { headers, body } = request;
    const all = Buffer.from(body);
    if (url.searchParams.get('uploadType') === 'resumable') {
      const info = checked(JSON.parse(all.toString()), !old);
      roomFor(Number(headers.get('x-upload-content-length') ?? 0));
      const key = randomUUID();
      uploads.set(key, { id: old ?? info.id ?? randomUUID(), old, info, parts: [], size: 0 });
      url.searchParams.set('upload_id', key);
      return new Response(null, { headers: { location: url.href } });
    }
    const [, boundary] = /boundary="?([^";]+)/.exec(headers.get('content-type'));
    const cut = (from) => {
      const start = all.indexOf('\r\n\r\n', from) + 4;
      return [start, all.indexOf(`\r\n--${boundary}`, start)];
    };
    const [infoStart, infoEnd] = cut(0);
    const [start, end] = cut(infoEnd + 2);
    if (end - start > MULTIPART_MOST) return failure(413, 'uploadTooLarge', 'The upload is too large for this type of request');
    const info = checked(JSON.parse(all.subarray(infoStart, infoEnd).toString()), !old);
    roomFor(end - start);
    return json(shown(store(old ?? info.id ?? randomUUID(), info, all.subarray(start, end))));
  };

  const newsSince = (url) => {
    const all = [...changes].map(([fileId, change]) => ({ fileId, ...change }));
    const late = all.findIndex(({ seen }) => seen > Date.now());
    const end = late < 0 ? place + 1 : all[late].at;
    if (url.pathname.endsWith('/startPageToken')) return json({ startPageToken: String(Math.max(end, drive.oldest)) });
    const since = Number(url.searchParams.get('pageToken'));
    if (!(since >= drive.oldest)) return failure(400, 'invalid', 'Invalid Value');
    const news = all.slice(0, late < 0 ? undefined : late).filter(({ at }) => at >= since);
    const size = Math.min(Number(url.searchParams.get('pageSize') ?? 100), drive.pageMost);
    return json({ changes: news.slice(0, size).map(({ fileId }) => ({ changeType: 'file', fileId, removed: !files.has(fileId), ...(files.has(fileId) ? { file: shown(files.get(fileId)) } : {}) })), ...(news.length > size ? { nextPageToken: String(news[size].at) } : { newStartPageToken: String(end) }) });
  };

  const search = (url) => {
    const q = url.searchParams.get('q');
    for (const [, id] of q?.matchAll(/'([^']+)' in parents/g) ?? []) known(id);
    const now = Date.now();
    const seen = new Map([...files].filter(([id]) => id !== 'root').map(([id, file]) => [id, shown(file)]));
    for (const [id, { until, file }] of listed) {
      if (until <= now) listed.delete(id);
      else if (file) seen.set(id, file);
      else seen.delete(id);
    }
    const order = (id) => md5(`${q} ${id}`);
    const found = [...seen.values()].filter(q ? compile(q) : () => true).map((file) => [order(file.id), file]).sort(([a], [b]) => (a < b ? -1 : 1)).filter(([at]) => at > (url.searchParams.get('pageToken') ?? ''));
    const page = found.slice(0, Math.min(Number(url.searchParams.get('pageSize') ?? 100), drive.pageMost));
    return json({ files: page.map(([, file]) => file), incompleteSearch: false, ...(page.length < found.length ? { nextPageToken: page.at(-1)[0] } : {}) });
  };

  const revisionOf = (file, part, { method, media, info }) => {
    if (!part) return json({ revisions: (revisions.get(file.id) ?? []).map(({ bytes, ...revision }) => ({ ...revision, md5Checksum: md5(bytes) })) });
    const revision = revisions.get(file.id)?.find(({ id }) => id === part) ?? refuse(404, 'notFound', `Revision not found: ${part}.`);
    if (method === 'PATCH') {
      if (revision.keepForever && info.keepForever === false) return failure(400, 'illegalKeepForeverModification', 'Bad Request. Cannot update a revision to false that is marked as keepForever.');
      Object.assign(revision, info);
    }
    if (!media) return json({ ...revision, bytes: undefined, md5Checksum: md5(revision.bytes) });
    return revision.keepForever ? new Response(revision.bytes) : failure(403, 'download_restricted_for_revision', 'This revision cannot be downloaded by the authenticated user.');
  };

  const answer = (url, request) => {
    const { method, headers, body } = request;
    if (url.hostname === 'oauth2.googleapis.com') return signIn(url, new URLSearchParams(Buffer.from(body ?? []).toString()));
    if (url.hostname !== 'www.googleapis.com' || url.pathname.startsWith('/discovery/')) return new Response('ok');
    if (!((tokens.get(headers.get('authorization')?.slice(7)) ?? 0) > Date.now())) return failure(401, 'authError', 'Invalid Credentials');
    if (url.pathname.startsWith('/upload/')) return receive(url, request);
    const [, , , what, id, action, part] = url.pathname.split('/');
    const info = body?.length ? JSON.parse(Buffer.from(body).toString()) : {};
    const media = url.searchParams.get('alt') === 'media';
    if (what === 'about') return json({ user: { displayName: 'Test Person', emailAddress: 'person@example.com' }, storageQuota: { limit: '16106127360', usage: String(used()), usageInDrive: String(used()), usageInDriveTrash: '0' } });
    if (what === 'changes') return newsSince(url);
    if (what !== 'files') return failure(404, 'notFound');
    if (!id && method === 'POST') return json(shown(store(checked(info, true).id ?? randomUUID(), info)));
    if (!id) return search(url);
    if (id === 'generateIds') {
      const ids = Array.from({ length: Number(url.searchParams.get('count') ?? 10) }, () => randomUUID());
      ids.forEach((one) => given.add(one));
      return json({ ids });
    }
    const file = known(id);
    if (action === 'revisions') return revisionOf(file, part, { method, media, info });
    if (action === 'copy' && info.id && !file.bytes) return failure(400, 'invalid', 'Generated IDs are not supported for Docs Editors formats.');
    if (action === 'copy') return json(shown(store(checked(info, true).id ?? randomUUID(), { ...info, parents: info.parents ?? file.parents }, file.bytes, { name: file.name, mimeType: file.mimeType, modifiedTime: file.modifiedTime })));
    if (method === 'GET' && media) {
      if (!file.bytes) return failure(403, 'fileNotDownloadable', 'Only files with binary content can be downloaded. Use Export with Docs Editors files.');
      const range = /bytes=(\d+)-(\d*)/.exec(headers.get('range') ?? '');
      if (!range) return new Response(file.bytes, { headers: { 'content-length': String(file.bytes.length) } });
      if (Number(range[1]) >= file.bytes.length) return failure(416, 'requestedRangeNotSatisfiable', 'Request range not satisfiable');
      const end = Math.min(range[2] ? Number(range[2]) + 1 : file.bytes.length, file.bytes.length);
      return new Response(file.bytes.subarray(Number(range[1]), end), { status: 206, headers: { 'content-range': `bytes ${range[1]}-${end - 1}/${file.bytes.length}`, 'content-length': String(end - Number(range[1])) } });
    }
    if (method === 'GET') return json(shown(file));
    if (method === 'DELETE') {
      destroy(id);
      return new Response(null, { status: 204 });
    }
    checked(info, false);
    const added = url.searchParams.get('addParents')?.split(',') ?? [];
    const removed = url.searchParams.get('removeParents')?.split(',') ?? [];
    const parents = [...new Set([...file.parents.filter((parent) => !removed.includes(parent)), ...added])];
    added.forEach(known);
    if (parents.length > 1) return failure(403, 'cannotAddParent', 'Increasing the number of parents is not allowed');
    for (let above = parents[0]; above; above = files.get(above)?.parents[0]) if (above === id) return failure(403, 'cyclicParents', 'A folder cannot be inside itself');
    const { trashed: gone = file.trashed, ...rest } = info;
    if (gone !== file.trashed) trash(file, gone);
    return json(shown(store(id, rest, null, { parents, modifiedTime: file.modifiedTime })));
  };

  const trimmed = async (reply, url) => {
    const fields = url.searchParams.get('fields');
    if (!reply.ok || reply.status === 308 || !reply.headers.get('content-type')?.startsWith('application/json') || !url.pathname.includes('/drive/v3/')) return reply;
    const value = await reply.json();
    const plain = fields ? fieldsOf(fields) : url.pathname.includes('/files') && !/generateIds|revisions/.test(url.pathname) && !value.files ? fieldsOf('kind,id,name,mimeType') : null;
    return json(only(value, plain), reply.status);
  };

  drive.fetch = async (address, { method = 'GET', headers, body } = {}) => {
    const url = new URL(address);
    const request = { method, headers: new Headers(headers), body: body instanceof ArrayBuffer ? Buffer.from(body) : body };
    requests.push({ at: Date.now(), method, url: address, bytes: body?.length ?? 0 });
    if (drive.latency) await new Promise((resolve) => setTimeout(resolve, drive.latency));
    if (drive.offline) throw new TypeError('Failed to fetch');
    const early = await drive.intercept?.(url, request);
    if (early) return early;
    try {
      return await trimmed(answer(url, request), url);
    } catch (reply) {
      if (!(reply instanceof Response)) throw reply;
      return reply;
    }
  };

  const child = (parent, name) => [...files.values()].find((file) => !file.trashed && file.parents.includes(parent) && file.name === name);
  drive.find = (path) => path.split('/').filter(Boolean).reduce((file, name) => file && child(file.id, name), files.get('root'));
  drive.folder = (path) => path.split('/').filter(Boolean).reduce((above, name) => child(above, name)?.id ?? store(randomUUID(), { name, mimeType: FOLDER, parents: [above] }).id, 'root');
  drive.write = (path, content, at = new Date(), more = {}) => {
    const [, folder, name] = /^(.*?)([^/]+)$/.exec(path);
    const parent = drive.folder(folder);
    return store(child(parent, name)?.id ?? randomUUID(), { name, parents: [parent], ...more }, content === null ? null : Buffer.from(content), { modifiedTime: at.toISOString() });
  };
  drive.document = (path) => drive.write(path, null, new Date(), { mimeType: `${SERVICE}document` });
  drive.rename = (path, name) => store(drive.find(path).id, { name }, null, { modifiedTime: drive.find(path).modifiedTime });
  drive.trash = (path) => {
    const file = drive.find(path);
    trash(file, true);
    return file.id;
  };
  drive.restore = (id) => trash(files.get(id), false);
  drive.destroy = (path) => destroy(drive.find(path).id);
  drive.giveUp = () => {
    tokens.clear();
    drive.oldest = (place += 1) + 1;
  };
  drive.expire = () => tokens.clear();
  drive.move = (path, folder) => {
    const { id, modifiedTime } = drive.find(path);
    return store(id, {}, null, { parents: [drive.find(folder).id], modifiedTime });
  };
  drive.tree = (path, show = ({ bytes, mimeType }) => bytes?.toString() ?? mimeType) => {
    const out = {};
    const walk = (id, at) => {
      for (const file of childrenOf(id)) {
        if (file.trashed) continue;
        if (file.mimeType === FOLDER) walk(file.id, `${at}${file.name}/`);
        else if (file.bytes || !(`${at}${file.name}` in out)) out[`${at}${file.name}`] = show(file);
      }
    };
    const top = drive.find(path);
    if (top) walk(top.id, '');
    return out;
  };
  drive.token = () => JSON.stringify({ ...issue(), expiry: new Date(Date.now() + drive.tokenSeconds * 1000).toISOString() });
  return drive;
};
