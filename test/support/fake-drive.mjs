import { createHash, randomUUID } from 'node:crypto';

const FOLDER = 'application/vnd.google-apps.folder';
const md5 = (bytes) => createHash('md5').update(bytes).digest('hex');
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json; charset=UTF-8' } });
const failure = (code, reason, message = reason) => json({ error: { code, message, errors: [{ domain: 'global', reason, message }] } }, code);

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

export const createFakeDrive = ({ tokenSeconds = 3600, latency = 0 } = {}) => {
  const files = new Map([['root', { id: 'root', name: 'My Drive', mimeType: FOLDER, parents: [], trashed: false }]]);
  const changes = [];
  const uploads = new Map();
  const revisions = new Map();
  const tokens = new Map();
  const requests = [];
  const drive = { files, requests, tokenSeconds, latency, offline: false, allowed: false, intercept: null, limit: Infinity, oldest: 0 };

  let version = 0;
  const touch = (file) => {
    file.version = String(version += 1);
    changes.push(file.id);
    return file;
  };
  const trashed = (file) => file.trashed || file.parents.some((id) => files.has(id) && trashed(files.get(id)));
  const shown = ({ bytes, ...file }) => ({ kind: 'drive#file', ...file, trashed: trashed(file), explicitlyTrashed: file.trashed, ...(bytes ? { size: String(bytes.length), md5Checksum: md5(bytes) } : {}) });
  const used = () => [...files.values()].reduce((sum, { bytes }) => sum + (bytes?.length ?? 0), 0);

  const store = (id, info, bytes, from = {}) => {
    const now = new Date().toISOString();
    const { parents, ...rest } = info;
    const file = { ...(files.get(id) ?? { id, name: 'Untitled', mimeType: 'application/octet-stream', parents: ['root'], trashed: false, createdTime: now }), modifiedTime: now, ...from, ...rest };
    if (!files.has(id) && parents) file.parents = parents;
    if (bytes) {
      file.bytes = Buffer.from(bytes);
      file.headRevisionId = randomUUID();
      revisions.set(id, [...(revisions.get(id) ?? []), { id: file.headRevisionId, bytes: file.bytes }]);
    }
    files.set(id, file);
    return touch(file);
  };

  const touchBelow = (folder) => {
    for (const child of files.values()) if (child.parents.includes(folder)) {
      touch(child);
      touchBelow(child.id);
    }
  };
  const trash = (file, value) => {
    file.trashed = value;
    touch(file);
    if (!drive.quietFolders) touchBelow(file.id);
  };

  const page = (list, url, name) => {
    const start = Number(url.searchParams.get('pageToken') ?? 0);
    const size = Number(url.searchParams.get('pageSize') ?? 100);
    return { [name]: list.slice(start, start + size), ...(start + size < list.length ? { nextPageToken: String(start + size) } : {}) };
  };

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

  const receive = async (url, { headers, body }) => {
    const id = url.pathname.split('/')[5] ?? randomUUID();
    const kind = url.searchParams.get('uploadType');
    if (url.searchParams.has('upload_id')) {
      const upload = uploads.get(url.searchParams.get('upload_id'));
      const [, from, to, total] = /bytes (?:(\d+)-(\d+)|\*)\/(\d+)/.exec(headers.get('content-range') ?? `bytes 0-${body.length - 1}/${body.length}`);
      if (from !== undefined) {
        if (Number(from) !== upload.size) return failure(400, 'badRequest');
        upload.parts.push(Buffer.from(body));
        upload.size = Number(to) + 1;
      }
      if (upload.size < Number(total)) return new Response(null, { status: 308, headers: upload.size ? { range: `bytes=0-${upload.size - 1}` } : {} });
      uploads.delete(url.searchParams.get('upload_id'));
      return json(shown(store(upload.id, upload.info, Buffer.concat(upload.parts))));
    }
    if (kind === 'resumable') {
      const key = randomUUID();
      uploads.set(key, { id, info: JSON.parse(Buffer.from(body).toString()), parts: [], size: 0 });
      return new Response(null, { headers: { location: `${url.origin}${url.pathname}?uploadType=resumable&upload_id=${key}` } });
    }
    const [, boundary] = /boundary="?([^";]+)/.exec(headers.get('content-type'));
    const all = Buffer.from(body);
    const cut = (from) => {
      const start = all.indexOf('\r\n\r\n', from) + 4;
      return [start, all.indexOf(`\r\n--${boundary}`, start)];
    };
    const [infoStart, infoEnd] = cut(0);
    const [start, end] = cut(infoEnd + 2);
    if (used() + end - start > drive.limit) return failure(403, 'storageQuotaExceeded', "The user's Drive storage quota has been exceeded.");
    return json(shown(store(id, JSON.parse(all.subarray(infoStart, infoEnd).toString()), all.subarray(start, end))));
  };

  const answer = async (url, request) => {
    const { method, headers, body } = request;
    if (url.hostname === 'oauth2.googleapis.com') return signIn(url, new URLSearchParams(Buffer.from(body ?? []).toString()));
    if (url.hostname !== 'www.googleapis.com' || url.pathname.startsWith('/discovery/')) return new Response('ok');
    if (!((tokens.get(headers.get('authorization')?.slice(7)) ?? 0) > Date.now())) return failure(401, 'authError', 'Invalid Credentials');
    if (url.pathname.startsWith('/upload/')) return receive(url, request);
    const [, , , what, id, action, part] = url.pathname.split('/');
    const info = body?.length ? JSON.parse(Buffer.from(body).toString()) : {};
    if (what === 'about') return json({ user: { displayName: 'Test Person', emailAddress: 'person@example.com' }, storageQuota: { limit: '16106127360', usage: String(used()), usageInDrive: String(used()), usageInDriveTrash: '0' } });
    if (what === 'changes') {
      if (id === 'startPageToken') return json({ startPageToken: String(changes.length) });
      if (!(Number(url.searchParams.get('pageToken')) >= drive.oldest)) return failure(400, 'invalid', 'Invalid Value');
      const result = page(changes, url, 'changes');
      return json({ ...result, changes: [...new Set(result.changes)].map((fileId) => ({ fileId, removed: !files.has(fileId), ...(files.has(fileId) ? { file: shown(files.get(fileId)) } : {}) })), ...(result.nextPageToken ? {} : { newStartPageToken: String(changes.length) }) });
    }
    if (what !== 'files') return failure(404, 'notFound');
    if (!id && method === 'POST') return json(shown(store(randomUUID(), info)));
    if (!id) {
      const q = url.searchParams.get('q');
      const list = [...files.values()].filter(({ id }) => id !== 'root').map(shown).filter(q ? compile(q) : () => true);
      return json(page(list, url, 'files'));
    }
    if (id === 'generateIds') return json({ ids: Array.from({ length: Number(url.searchParams.get('count') ?? 10) }, () => randomUUID()) });
    const file = files.get(id);
    if (!file) return failure(404, 'notFound', `File not found: ${id}.`);
    if (action === 'revisions' && part) return new Response(revisions.get(id).find((revision) => revision.id === part).bytes);
    if (action === 'revisions') return json({ revisions: revisions.get(id).map(({ id: revision, bytes }) => ({ id: revision, md5Checksum: md5(bytes) })) });
    if (action === 'copy') return json(shown(store(randomUUID(), { ...info, parents: info.parents ?? file.parents }, file.bytes, { name: file.name, mimeType: file.mimeType, modifiedTime: file.modifiedTime })));
    if (method === 'GET' && url.searchParams.get('alt') === 'media') {
      const range = /bytes=(\d+)-(\d*)/.exec(headers.get('range') ?? '');
      if (!range) return new Response(file.bytes, { headers: { 'content-length': String(file.bytes.length) } });
      const end = Math.min(range[2] ? Number(range[2]) + 1 : file.bytes.length, file.bytes.length);
      return new Response(file.bytes.subarray(Number(range[1]), end), { status: 206, headers: { 'content-range': `bytes ${range[1]}-${end - 1}/${file.bytes.length}`, 'content-length': String(end - Number(range[1])) } });
    }
    if (method === 'GET') return json(shown(file));
    if (method === 'DELETE') {
      files.delete(id);
      changes.push(id);
      return new Response(null, { status: 204 });
    }
    const added = url.searchParams.get('addParents')?.split(',') ?? [];
    const removed = url.searchParams.get('removeParents')?.split(',') ?? [];
    const parents = [...new Set([...file.parents.filter((parent) => !removed.includes(parent)), ...added])];
    if (parents.length > file.parents.length) return failure(403, 'cannotAddParent', 'Increasing the number of parents is not allowed');
    file.parents = parents;
    if ('trashed' in info && info.trashed !== file.trashed) trash(file, info.trashed);
    return json(shown(store(id, info, null, { modifiedTime: file.modifiedTime })));
  };

  drive.fetch = async (address, { method = 'GET', headers, body } = {}) => {
    const url = new URL(address);
    const request = { method, headers: new Headers(headers), body: body instanceof ArrayBuffer ? Buffer.from(body) : body };
    requests.push({ at: Date.now(), method, url: address, bytes: body?.length ?? 0 });
    if (drive.latency) await new Promise((resolve) => setTimeout(resolve, drive.latency));
    if (drive.offline) throw new TypeError('Failed to fetch');
    return (await drive.intercept?.(url, request)) ?? answer(url, request);
  };

  const child = (parent, name) => [...files.values()].find((file) => !file.trashed && file.parents.includes(parent) && file.name === name);
  drive.find = (path) => path.split('/').filter(Boolean).reduce((file, name) => file && child(file.id, name), files.get('root'));
  drive.write = (path, content, at = new Date()) => {
    const names = path.split('/').filter(Boolean);
    const name = names.pop();
    const parent = names.reduce((above, part) => child(above, part)?.id ?? store(randomUUID(), { name: part, mimeType: FOLDER, parents: [above] }).id, 'root');
    const old = child(parent, name);
    return store(old?.id ?? randomUUID(), { name, parents: [parent] }, Buffer.from(content), { modifiedTime: at.toISOString() });
  };
  drive.rename = (path, name) => store(drive.find(path).id, { name }, null, { modifiedTime: drive.find(path).modifiedTime });
  drive.trash = (path) => {
    const file = drive.find(path);
    trash(file, true);
    return file.id;
  };
  drive.restore = (id) => trash(files.get(id), false);
  drive.giveUp = () => {
    tokens.clear();
    drive.oldest = changes.length + 1;
  };
  drive.move = (path, folder) => {
    drive.find(path).parents = [drive.find(folder).id];
    return touch(Object.values({ file: files.get(drive.find(`${folder}/${path.split('/').pop()}`).id) })[0]);
  };
  drive.tree = (path) => {
    const out = {};
    const walk = (id, at) => {
      for (const file of files.values()) {
        if (file.trashed || !file.parents.includes(id)) continue;
        if (file.mimeType === FOLDER) walk(file.id, `${at}${file.name}/`);
        else out[`${at}${file.name}`] = file.bytes.toString();
      }
    };
    const top = drive.find(path);
    if (top) walk(top.id, '');
    return out;
  };
  drive.token = () => JSON.stringify({ ...issue(), expiry: new Date(Date.now() + drive.tokenSeconds * 1000).toISOString() });
  return drive;
};
