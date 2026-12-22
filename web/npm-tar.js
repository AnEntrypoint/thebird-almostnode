const BLOCK = 512;
const decoder = new TextDecoder();

const inflate = async (bytes) => {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
};

export const gunzip = async (bytes) => {
  try {
    return await inflate(bytes);
  } catch (error) {
    let end = bytes.length;
    while (end > 0 && bytes[end - 1] === 0) end--;
    for (let pad = 0; pad <= 4 && end + pad <= bytes.length; pad++) {
      try {
        return await inflate(bytes.subarray(0, end + pad));
      } catch {}
    }
    throw error;
  }
};

const field = (header, start, length) => {
  const slice = header.subarray(start, start + length);
  const end = slice.indexOf(0);
  return decoder.decode(end === -1 ? slice : slice.subarray(0, end));
};

const octal = (header, start, length) => {
  const text = field(header, start, length).trim();
  if (text) return parseInt(text, 8) || 0;
  return 0;
};

const paxFields = (body) => {
  const fields = {};
  let offset = 0;
  while (offset < body.length) {
    const space = body.indexOf(32, offset);
    if (space === -1) break;
    const length = parseInt(decoder.decode(body.subarray(offset, space)), 10);
    if (!length) break;
    const record = decoder.decode(body.subarray(space + 1, offset + length - 1));
    const equals = record.indexOf('=');
    if (equals !== -1) fields[record.slice(0, equals)] = record.slice(equals + 1);
    offset += length;
  }
  return fields;
};

const KINDS = { 0: 'file', 5: 'directory', 1: 'link', 2: 'symlink' };

export function* tarEntries(data) {
  let offset = 0;
  let start = 0;
  let longName = null;
  let longLink = null;
  let pax = {};
  while (offset + BLOCK <= data.length) {
    const header = data.subarray(offset, offset + BLOCK);
    if (header.every((byte) => byte === 0)) return;
    offset += BLOCK;
    const size = octal(header, 124, 12);
    const flag = String.fromCharCode(header[156] || 48);
    const body = data.subarray(offset, offset + size);
    offset += Math.ceil(size / BLOCK) * BLOCK;
    if (flag === 'L') {
      longName = decoder.decode(body).replace(/\0+$/, '');
      continue;
    }
    if (flag === 'K') {
      longLink = decoder.decode(body).replace(/\0+$/, '');
      continue;
    }
    if (flag === 'x') {
      pax = { ...pax, ...paxFields(body) };
      continue;
    }
    if (flag === 'g') continue;
    const prefix = field(header, 345, 155);
    const baseName = field(header, 0, 100);
    const path = pax.path ?? longName ?? (prefix ? `${prefix}/${baseName}` : baseName);
    const linkpath = pax.linkpath ?? longLink ?? field(header, 157, 100);
    const mtime = Math.floor(Number(pax.mtime ?? octal(header, 136, 12)));
    const from = start;
    start = offset;
    longName = null;
    longLink = null;
    pax = {};
    yield { start: from, end: offset, truncated: offset > data.length, path, kind: KINDS[flag] ?? 'other', mode: octal(header, 100, 8), data: body, linkpath, mtime, uid: octal(header, 108, 8), gid: octal(header, 116, 8), uname: field(header, 265, 32), gname: field(header, 297, 32) };
  }
}

const safeParts = (path, strip) => {
  const parts = path.split('/').filter((part) => part && part !== '.');
  if (parts.length <= strip) return null;
  const rest = parts.slice(strip);
  if (rest.some((part) => part === '..')) return null;
  return rest;
};

export const readTarEntries = async (bytes, { strip = 1 } = {}) => {
  const raw = bytes[0] === 0x1f && bytes[1] === 0x8b ? await gunzip(bytes) : bytes;
  const files = [];
  for (const entry of tarEntries(raw)) {
    if (entry.kind !== 'file' && entry.kind !== 'directory') continue;
    const parts = safeParts(entry.path, strip);
    if (parts) files.push({ path: parts.join('/'), kind: entry.kind, mode: entry.mode, data: entry.data });
  }
  return files;
};

export const extractFiles = (files, destination, { mkdir, write }) => {
  mkdir(destination);
  const made = new Set([destination]);
  for (const file of files) {
    const target = `${destination}/${file.path}`;
    if (file.kind === 'directory') {
      mkdir(target);
      made.add(target);
      continue;
    }
    const parent = target.slice(0, target.lastIndexOf('/'));
    if (!made.has(parent)) {
      mkdir(parent);
      made.add(parent);
    }
    write(target, file.data, file.mode);
  }
  return files.length;
};

const digestOf = async (algorithm, bytes) => new Uint8Array(await crypto.subtle.digest(algorithm, bytes));

const toBase64 = (bytes) => btoa(String.fromCharCode(...bytes));

const toHex = (bytes) => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');

const ALGORITHMS = { sha512: 'SHA-512', sha384: 'SHA-384', sha256: 'SHA-256', sha1: 'SHA-1' };

export const verifyIntegrity = async (bytes, { integrity, shasum } = {}) => {
  if (!globalThis.crypto?.subtle) return true;
  if (integrity) {
    const choices = integrity.split(/\s+/).map((entry) => entry.split('-')).filter(([algorithm]) => ALGORITHMS[algorithm]);
    if (choices.length) {
      for (const [algorithm, expected] of choices) {
        if (toBase64(await digestOf(ALGORITHMS[algorithm], bytes)) === expected.split('?')[0]) return true;
      }
      return false;
    }
  }
  if (shasum) return toHex(await digestOf('SHA-1', bytes)) === shasum.toLowerCase();
  return true;
};
