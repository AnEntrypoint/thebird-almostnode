import * as fs from './shims/fs.js';
import { posix } from 'gm-lib';
import { CurlError } from './curl-args.js';
import { encodeText } from './byte-text.js';
import { joinBytes } from './http-wire.js';
import { stdinBytes } from './shell-bytes.js';
import { isInputPath } from './shell-stdin.js';

const TYPES = { gif: 'image/gif', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', svg: 'image/svg+xml', txt: 'text/plain', htm: 'text/html', html: 'text/html', pdf: 'application/pdf', xml: 'application/xml' };
const BOUNDARY_LETTERS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const [LF, CR, NUL] = [10, 13, 0];
export const USER_AGENT = 'curl/8.5.0';

export const inputReader = (cwd, stdin) => {
  let taken = false;
  return (name) => {
    if (name !== '-' && !isInputPath(name)) return new Uint8Array(fs.readFileSync(fs.pathFrom(cwd, name)));
    const bytes = taken ? new Uint8Array() : stdinBytes(stdin?.() ?? '');
    taken = true;
    return bytes;
  };
};

const argumentFile = (read, name, flag) => {
  try {
    return read(name);
  } catch {
    throw new CurlError(26, `option ${flag}: error encountered when reading a file`, { usage: true, bare: true });
  }
};

const uploadFile = (read, name) => {
  try {
    return read(name);
  } catch {
    throw new CurlError(26, 'Failed to open/read local data from file/application');
  }
};

const encoded = (bytes) => encodeText(Array.from(bytes, (byte) => (/[A-Za-z0-9\-._~]/.test(String.fromCharCode(byte)) ? String.fromCharCode(byte) : byte === 32 ? '+' : `%${byte.toString(16).toUpperCase().padStart(2, '0')}`)).join(''));

const urlencoded = (read, value, flag) => {
  const found = /^([^=@]*)([=@])([^]*)$/.exec(value);
  if (!found) return encoded(encodeText(value));
  const [, name, kind, rest] = found;
  const content = encoded(kind === '@' ? argumentFile(read, rest, flag) : encodeText(rest));
  return name === '' ? content : joinBytes([encodeText(`${name}=`), content]);
};

const dataBody = (read, data) => {
  const parts = [];
  for (const [kind, value, flag] of data) {
    if (parts.length > 0 && kind !== 'json') parts.push(encodeText('&'));
    if (kind === 'data-urlencode') parts.push(urlencoded(read, value, flag));
    else if (kind === 'data-raw' || !value.startsWith('@')) parts.push(encodeText(value));
    else {
      const bytes = argumentFile(read, value.slice(1), flag);
      parts.push(kind === 'data-binary' || kind === 'json' ? bytes : bytes.filter((byte) => byte !== LF && byte !== CR && byte !== NUL));
    }
  }
  return joinBytes(parts);
};

const quotedStart = (text) => {
  const found = /^"((?:[^"\\]|\\.)*)"/.exec(text);
  return found ? { value: found[1].replace(/\\([\\"])/g, '$1'), rest: text.slice(found[0].length) } : null;
};

const contentOf = (text) => {
  const { value, rest } = quotedStart(text) ?? { value: text.split(';')[0], rest: text.slice(text.split(';')[0].length) };
  const settings = {};
  for (let left = rest; left.startsWith(';');) {
    const found = /^;\s*(type|filename|encoder|headers)=/.exec(left);
    if (!found) return { value: value + left, settings };
    left = left.slice(found[0].length);
    const quoted = quotedStart(left);
    const plain = quoted ? quoted.value : /^(?:[^;]|;(?!\s*(?:type|filename|encoder|headers)=))*/.exec(left)[0];
    settings[found[1]] = plain;
    left = quoted ? quoted.rest : left.slice(plain.length);
  }
  return { value, settings };
};

const partsOf = (read, forms) => forms.flatMap(([literal, text, flag]) => {
  const at = text.indexOf('=');
  if (at < 1) throw new CurlError(2, `option ${flag}: is badly used here`, { usage: true, bare: true });
  const name = text.slice(0, at);
  const given = text.slice(at + 1);
  if (literal) return [{ name, bytes: encodeText(given) }];
  if (given.startsWith('@')) {
    const { value, settings } = contentOf(given.slice(1));
    return value.split(',').map((file) => ({ name, filename: settings.filename ?? posix.basename(file), type: settings.type ?? TYPES[file.split('.').at(-1).toLowerCase()] ?? 'application/octet-stream', bytes: uploadFile(read, file) }));
  }
  const { value, settings } = contentOf(given.startsWith('<') ? given.slice(1) : given);
  return [{ name, type: settings.type, filename: settings.filename, bytes: given.startsWith('<') ? uploadFile(read, value) : encodeText(value) }];
});

const quotedName = (text) => `"${text.replaceAll('"', '%22').replaceAll('\r', '%0D').replaceAll('\n', '%0A')}"`;

const formBody = (read, forms) => {
  const boundary = `------------------------${Array.from(crypto.getRandomValues(new Uint8Array(22)), (byte) => BOUNDARY_LETTERS[byte % BOUNDARY_LETTERS.length]).join('')}`;
  const parts = [];
  for (const { name, filename, type, bytes } of partsOf(read, forms)) {
    parts.push(encodeText(`--${boundary}\r\nContent-Disposition: form-data; name=${quotedName(name)}${filename === undefined ? '' : `; filename=${quotedName(filename)}`}\r\n${type === undefined ? '' : `Content-Type: ${type}\r\n`}\r\n`), bytes, encodeText('\r\n'));
  }
  parts.push(encodeText(`--${boundary}--\r\n`));
  return { body: joinBytes(parts), type: `multipart/form-data; boundary=${boundary}` };
};

const customHeaders = (read, headers) => headers.flatMap(([text, flag]) => (text.startsWith('@')
  ? new TextDecoder().decode(argumentFile(read, text.slice(1), flag)).split(/\r?\n/).filter(Boolean)
  : [text])).flatMap((line) => {
  const at = line.search(/[:;]/);
  if (at < 1) return [];
  const name = line.slice(0, at).trim();
  const value = line.slice(at + 1).trim();
  if (line[at] === ';') return value === '' ? [{ name, value: '' }] : [];
  return [{ name, value: value === '' ? null : value }];
});

export const requestPlan = (opts, read) => {
  const custom = customHeaders(read, opts.headers);
  const json = opts.data.some(([kind]) => kind === 'json');
  const has = (name) => custom.some((header) => header.name.toLowerCase() === name);
  if (json) for (const name of ['Content-Type', 'Accept']) if (!has(name.toLowerCase())) custom.push({ name, value: 'application/json' });
  const queries = opts.queries.map((value) => (value.startsWith('+') ? value.slice(1) : new TextDecoder().decode(urlencoded(read, value, '--url-query'))));
  const plan = { custom, queries, body: null, type: null, standard: opts.head ? 'HEAD' : 'GET' };
  if (opts.forms.length > 0) Object.assign(plan, formBody(read, opts.forms), { standard: 'POST' });
  else if (opts.data.length > 0) {
    const body = dataBody(read, opts.data);
    if (opts.get) queries.push(new TextDecoder().decode(body));
    else Object.assign(plan, { body, type: 'application/x-www-form-urlencoded', standard: 'POST' });
  }
  return plan;
};

export const targetText = (text, asIs) => {
  const [, authority, path, query = ''] = /^(?:[a-z][a-z0-9+.-]*:\/\/)?([^/?#]*)([^?#]*)(\?[^#]*)?/i.exec(text);
  const kept = [];
  if (asIs) kept.push(path);
  else {
    const parts = path.split('/');
    for (const [at, part] of parts.entries()) {
      const last = at === parts.length - 1;
      if (part === '..' && kept.length > 1) kept.pop();
      if (part !== '.' && part !== '..') kept.push(part);
      else if (last) kept.push('');
    }
  }
  const joined = kept.join('/') || '/';
  const plain = (words) => words.replace(/[^\x21-\x7e]+/g, (found) => Array.from(encodeText(found), (byte) => `%${byte.toString(16).padStart(2, '0')}`).join(''));
  return { host: authority.replace(/^.*@/, '').replace(/:\d*$/, ''), path: plain(joined.startsWith('/') ? joined : `/${joined}`), query: plain(query) };
};

export const uploadBody = (read, name) => {
  try {
    return read(name);
  } catch {
    throw Object.assign(new CurlError(26, 'Failed to open/read local data from file/application'), { before: `Can't open '${name}'` });
  }
};

export const headerLines = (opts, { hostText, custom, authority, cookies, body, type, referer, range }) => {
  const given = new Map(custom.map((header) => [header.name.toLowerCase(), header]));
  const lines = [];
  const standard = (name, value) => {
    if (value !== null && value !== undefined && !given.has(name.toLowerCase())) lines.push([name, value]);
  };
  const { host } = Object.fromEntries(given);
  if (host?.value !== null) lines.push(['Host', host?.value ?? hostText]);
  if (authority !== null) standard('Authorization', authority);
  if (range) standard('Range', `bytes=${range}`);
  if (opts['user-agent'] !== '') standard('User-Agent', opts['user-agent'] ?? USER_AGENT);
  standard('Accept', '*/*');
  if (opts.compressed) standard('Accept-Encoding', 'deflate, gzip');
  if (referer) standard('Referer', referer);
  if (cookies !== '') standard('Cookie', cookies);
  for (const { name, value } of custom) if (value !== null && name.toLowerCase() !== 'host') lines.push([name, value]);
  if (body !== null) {
    if (given.get('transfer-encoding')?.value === undefined) standard('Content-Length', String(body.length));
    if (type !== null) standard('Content-Type', type);
  }
  return lines;
};
