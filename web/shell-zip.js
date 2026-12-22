import * as fs from './shims/fs.js';
import { posix } from 'gm-lib';
import { asStdin, stdinBytes } from './shell-bytes.js';
import { failed, parseOptions } from './shell-options.js';
import { bytesResult } from './shell-sort.js';
import { patternTest } from './tar-names.js';
import { infoOf, linkOf } from './shell-paths.js';

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const encoder = new TextEncoder();
const decoder = new TextDecoder();
const TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value;
});

export const crc32 = (bytes) => {
  let value = 0xffffffff;
  for (const byte of bytes) value = (value >>> 8) ^ TABLE[(value ^ byte) & 255];
  return (value ^ 0xffffffff) >>> 0;
};

const through = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
const deflate = (bytes) => through(bytes, new CompressionStream('deflate-raw'));
const inflate = (bytes) => through(bytes, new DecompressionStream('deflate-raw'));

const dosTime = (ms) => {
  const date = new Date(Math.max(ms, new Date(1980, 0, 1).getTime()));
  return { time: (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1), date: ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate() };
};
const fromDos = (time, date) => new Date((date >> 9) + 1980, ((date >> 5) & 15) - 1, date & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2).getTime();

const record = (fields) => {
  const bytes = new Uint8Array(fields.reduce((sum, [size]) => sum + size, 0));
  const view = new DataView(bytes.buffer);
  let at = 0;
  for (const [size, value] of fields) {
    if (size === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += size;
  }
  return bytes;
};

const concat = (parts) => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

export const writeZip = (entries) => {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const { time, date } = dosTime(entry.mtime);
    const flags = entry.name.length === name.length ? 0 : 0x800;
    const shared = [[2, flags], [2, entry.method], [2, time], [2, date], [4, entry.crc], [4, entry.packed.length], [4, entry.size], [2, name.length], [2, 0]];
    const local = concat([record([[4, LOCAL], [2, 20], ...shared]), name, entry.packed]);
    central.push(record([[4, CENTRAL], [2, 0x31e], [2, 20], ...shared, [2, 0], [2, 0], [2, 0], [4, ((entry.mode << 16) | (entry.name.endsWith('/') ? 16 : 0)) >>> 0], [4, offset]]), name);
    parts.push(local);
    offset += local.length;
  }
  const listing = concat(central);
  return concat([...parts, listing, record([[4, END], [2, 0], [2, 0], [2, entries.length], [2, entries.length], [4, listing.length], [4, offset], [2, 0]])]);
};

export const readZip = (bytes) => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== END) end--;
  if (end < 0) return null;
  const entries = [];
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0 && at + 46 <= bytes.length && view.getUint32(at, true) === CENTRAL; left--) {
    const [nameSize, extraSize, commentSize] = [28, 30, 32].map((where) => view.getUint16(at + where, true));
    const start = view.getUint32(at + 42, true);
    const packedSize = view.getUint32(at + 20, true);
    const data = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true);
    entries.push({ name: decoder.decode(bytes.subarray(at + 46, at + 46 + nameSize)), method: view.getUint16(at + 10, true), encrypted: Boolean(view.getUint16(at + 8, true) & 1), mtime: fromDos(view.getUint16(at + 12, true), view.getUint16(at + 14, true)), crc: view.getUint32(at + 16, true), size: view.getUint32(at + 24, true), packed: bytes.subarray(data, data + packedSize), mode: view.getUint16(at + 4, true) >> 8 === 3 ? view.getUint32(at + 38, true) >>> 16 : 0 });
    at += 46 + nameSize + extraSize + commentSize;
  }
  return entries;
};

const contentOf = async (entry) => {
  if (entry.encrypted) throw new Error('encrypted');
  if (entry.method === 0) return entry.packed;
  if (entry.method === 8) return inflate(entry.packed);
  throw new Error('method');
};

const matcher = (patterns) => {
  const tests = patterns.map((pattern) => patternTest({ pattern, anchored: true, wildcards: true, matchSlash: true, ignoreCase: false, exact: true }));
  return (name) => tests.some((test) => test.test(name));
};

const listsOf = (args, letters) => {
  const kept = [];
  const lists = Object.fromEntries([...letters].map((letter) => [letter, []]));
  for (let at = 0; at < args.length; at++) {
    const found = /^-([xi])([^]*)$/.exec(args[at]);
    if (!found || !letters.includes(found[1])) {
      kept.push(args[at]);
      continue;
    }
    if (found[2]) lists[found[1]].push(found[2]);
    while (at + 1 < args.length && !args[at + 1].startsWith('-') && args[at + 1] !== '@') lists[found[1]].push(args[++at]);
    if (args[at + 1] === '@') at++;
  }
  return { kept, lists };
};

const ratio = (packed, size) => (size ? Math.round(((size - packed) * 100) / size) : 0);

export const zipCommand = async (args, ctx) => {
  const { kept, lists } = listsOf(args, 'xi');
  const parsed = parseOptions('zip', kept, { short: '0123456789rRjqvumdyoDXFTg@eP:b:n:k', long: { 'recurse-paths': 'r', 'junk-paths': 'j', quiet: 'q', verbose: 'v', update: 'u', move: 'm', delete: 'd', symlinks: 'y', encrypt: 'e', password: 'P:', 'no-dir-entries': 'D' }, status: 16, usage: 'zip [-options] [-b path] [-t mmddyyyy] [-n suffixes] [zipfile list] [-xi list]' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  if (parsed.has('e') || parsed.has('P')) return failed('zip error: Encryption is not supported in the in-page shell\n', 16);
  const [target, ...given] = parsed.operands;
  if (target === undefined) return parsed.flags.length || lists.x.length ? failed('\nzip error: Nothing to do! ()\n', 12) : { stdout: 'Copyright (c) 1990-2008 Info-ZIP\nUsage:\nzip [-options] [-b path] [-t mmddyyyy] [-n suffixes] [zipfile list] [-xi list]\n', stderr: '', exitCode: 0 };
  const toStdout = target === '-';
  const shown = /\.[^/]*$/.test(posix.basename(target)) || toStdout ? target : `${target}.zip`;
  const archive = posix.resolve(ctx.cwd, shown);
  const names = parsed.has('@') ? [...given, ...(ctx.stdin ?? '').split('\n').filter(Boolean)] : given;
  const excluded = matcher(lists.x);
  const included = lists.i.length ? matcher(lists.i) : () => true;
  let existing = [];
  if (!toStdout && fs.existsSync(archive)) {
    existing = readZip(new Uint8Array(fs.readFileSync(archive)));
    if (!existing) return failed(`\nzip error: Zip file structure invalid (${shown})\n`, 3);
  }
  const log = [];
  const say = (text) => {
    if (!parsed.has('q')) log.push(text);
  };
  const result = (exitCode, stderr = '') => ({ stdout: toStdout ? '' : log.join(''), stderr: (toStdout ? log.join('') : '') + stderr, exitCode });
  if (parsed.has('d')) {
    const wanted = matcher(names);
    const left = existing.filter((entry) => !wanted(entry.name));
    if (left.length === existing.length) return result(12, `\nzip error: Nothing to do! (${shown})\n`);
    existing.filter((entry) => wanted(entry.name)).forEach((entry) => say(`deleting: ${entry.name}\n`));
    if (left.length) fs.writeFileSync(archive, writeZip(left));
    else fs.unlinkSync(archive);
    return result(0);
  }
  const found = [];
  const missing = [];
  const add = (name) => {
    if (name === '-') {
      found.push({ name: '-', data: stdinBytes(ctx.stdin), mode: 0o10600, mtime: Date.now(), path: null });
      return;
    }
    const path = posix.resolve(ctx.cwd, name);
    const info = parsed.has('y') ? linkOf(path) : infoOf(path);
    if (!info) {
      missing.push(name);
      return;
    }
    if (path === archive) return;
    const directory = info.isDirectory();
    const inside = name.replace(/^(\.\/)+/, '').replace(/^\/+/, '').replace(/\/+$/, '');
    const stored = parsed.has('j') ? posix.basename(inside) : `${inside}${directory ? '/' : ''}`;
    if (stored && stored !== '/' && stored !== './' && stored !== '.' && !(directory && (parsed.has('j') || parsed.has('D'))) && !excluded(stored) && included(stored)) {
      found.push({ name: stored, data: directory ? new Uint8Array(0) : info.isSymbolicLink() ? encoder.encode(fs.readlinkSync(path)) : new Uint8Array(fs.readFileSync(path)), mode: info.isSymbolicLink() ? 0o120777 : info.mode, mtime: info.mtimeMs, path });
    }
    if (directory && parsed.has('r')) for (const child of [...fs.readdirSync(path)].sort()) add(`${name.replace(/\/+$/, '') || ''}/${child}`);
  };
  names.forEach(add);
  let stderr = missing.map((name) => `\tzip warning: name not matched: ${name}\n`).join('');
  const byName = new Map(existing.map((entry) => [entry.name, entry]));
  const seen = new Map();
  for (const entry of found) {
    const other = seen.get(entry.name);
    if (other !== undefined && other !== entry.path) return result(16, `${stderr}\tzip warning:   first full name: ${other}\n                      second full name: ${entry.path}\n                      name in zip file repeated: ${entry.name}\n\nzip error: Invalid command arguments (cannot repeat names in zip file)\n`);
    seen.set(entry.name, entry.path);
  }
  if (!found.length) return result(12, `${stderr}\nzip error: Nothing to do! (${shown})\n`);
  for (const { name, data, mode, mtime } of found) {
    const before = byName.get(name);
    if (parsed.has('u') && before && Math.floor(mtime / 2000) <= Math.floor(before.mtime / 2000)) continue;
    const packed = parsed.has('0') || !data.length ? data : await deflate(data);
    const smaller = packed.length < data.length;
    byName.set(name, { name, mode, mtime, size: data.length, crc: crc32(data), method: smaller ? 8 : 0, packed: smaller ? packed : data });
    say(`${before ? 'updating' : '  adding'}: ${name} (${smaller ? `deflated ${ratio(packed.length, data.length)}` : 'stored 0'}%)\n`);
  }
  const bytes = writeZip([...byName.values()]);
  if (toStdout) return bytesResult(asStdin(bytes), { stdoutKind: 'bytes', stderr: stderr + log.join('') });
  try {
    fs.writeFileSync(archive, bytes);
  } catch {
    return result(15, `${stderr}zip I/O error: No such file or directory\nzip error: Could not create output file (${shown})\n`);
  }
  if (parsed.has('m')) for (const { path } of [...found].reverse()) {
    if (!fs.statSync(path).isDirectory()) fs.unlinkSync(path);
    else if (!fs.readdirSync(path).length) fs.rmdirSync(path);
  }
  return result(0, stderr);
};

const two = (value) => String(value).padStart(2, '0');
const stamp = (ms) => {
  const date = new Date(ms);
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
};

const listing = (archive, entries) => {
  const total = entries.reduce((sum, entry) => sum + entry.size, 0);
  return `Archive:  ${archive}\n  Length      Date    Time    Name\n---------  ---------- -----   ----\n${entries.map((entry) => `${String(entry.size).padStart(9)}  ${stamp(entry.mtime)}   ${entry.name}\n`).join('')}---------                     -------\n${String(total).padStart(9)}                     ${entries.length} file${entries.length === 1 ? '' : 's'}\n`;
};

const detailed = (archive, entries) => {
  const [size, packed] = [entries.reduce((sum, entry) => sum + entry.size, 0), entries.reduce((sum, entry) => sum + entry.packed.length, 0)];
  const percent = (part, whole) => `${ratio(part, whole)}%`.padStart(4);
  return `Archive:  ${archive}\n Length   Method    Size  Cmpr    Date    Time   CRC-32   Name\n--------  ------  ------- ---- ---------- ----- --------  ----\n${entries.map((entry) => `${String(entry.size).padStart(8)}  ${entry.method ? 'Defl:N' : 'Stored'} ${String(entry.packed.length).padStart(8)} ${percent(entry.packed.length, entry.size)} ${stamp(entry.mtime)} ${entry.crc.toString(16).padStart(8, '0')}  ${entry.name}\n`).join('')}--------          -------  ---                            -------\n${String(size).padStart(8)}         ${String(packed).padStart(8)} ${percent(packed, size)}                            ${entries.length} file${entries.length === 1 ? '' : 's'}\n`;
};

export const unzipCommand = async (args, ctx) => {
  const { kept, lists } = listsOf(args, 'x');
  const parsed = parseOptions('unzip', kept, { short: 'lvtpcofunqjCLd:Z1aP:', long: {}, status: 10, usage: 'unzip [-Z] [-opts[modifiers]] file[.zip] [list] [-x xlist] [-d exdir]' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const [given, ...members] = parsed.operands;
  if (given === undefined) return { stdout: 'UnZip 6.00\nUsage: unzip [-Z] [-opts[modifiers]] file[.zip] [list] [-x xlist] [-d exdir]\n', stderr: '', exitCode: 0 };
  const candidates = [given, `${given}.zip`, `${given}.ZIP`];
  const archive = candidates.find((name) => infoOf(posix.resolve(ctx.cwd, name))?.isFile());
  if (archive === undefined) return failed(`unzip:  cannot find or open ${given}, ${given}.zip or ${given}.ZIP.\n`, 9);
  const all = readZip(new Uint8Array(fs.readFileSync(posix.resolve(ctx.cwd, archive))));
  const quiet = parsed.has('q');
  const banner = quiet || parsed.has('p') || parsed.has('Z') ? '' : `Archive:  ${archive}\n`;
  if (!all) return { stdout: parsed.has('p') ? '' : `Archive:  ${archive}\n`, stderr: `  End-of-central-directory signature not found.  Either this file is not\n  a zipfile, or it constitutes one disk of a multi-part archive.  In the\n  latter case the central directory and zipfile comment will be found on\n  the last disk(s) of this archive.\nunzip:  cannot find zipfile directory in one of ${archive} or\n        ${archive}.zip, and cannot find ${archive}.ZIP, period.\n`, exitCode: 9 };
  const wanted = members.map((pattern) => ({ pattern, test: matcher([parsed.has('C') ? pattern.toLowerCase() : pattern]), seen: false }));
  const skipped = matcher(lists.x);
  const chosen = all.filter((entry) => {
    const hits = wanted.filter((one) => one.test(parsed.has('C') ? entry.name.toLowerCase() : entry.name));
    hits.forEach((one) => {
      one.seen = true;
    });
    return (!wanted.length || hits.length > 0) && !skipped(entry.name);
  });
  const unmatched = wanted.filter((one) => !one.seen).map((one) => `caution: filename not matched:  ${one.pattern}\n`).join('');
  const status = unmatched ? 11 : 0;
  if (parsed.has('Z') || parsed.has('1')) return { stdout: chosen.map((entry) => `${entry.name}\n`).join(''), stderr: unmatched, exitCode: status };
  if (parsed.has('v') || parsed.has('l')) {
    const text = parsed.has('v') ? detailed(archive, chosen) : listing(archive, chosen);
    return { stdout: quiet ? text.split('\n').slice(3, -3).map((line) => `${line}\n`).join('') : text, stderr: unmatched, exitCode: status };
  }
  const log = [banner];
  const errors = [];
  let worst = status;
  const read = async (entry) => {
    try {
      const data = await contentOf(entry);
      if (crc32(data) !== entry.crc) {
        errors.push(`${entry.name.padEnd(22)}  bad CRC ${crc32(data).toString(16).padStart(8, '0')}  (should be ${entry.crc.toString(16).padStart(8, '0')})\n`);
        worst = Math.max(worst, 2);
      }
      return data;
    } catch (error) {
      errors.push(error.message === 'encrypted' ? `   skipping: ${entry.name.padEnd(22)}  unable to get password\n` : error.message === 'method' ? `   skipping: ${entry.name.padEnd(22)}  unsupported compression method ${entry.method}\n` : `  error:  invalid compressed data to inflate ${entry.name}\n`);
      worst = error.message === 'encrypted' ? 82 : error.message === 'method' ? 81 : 2;
      return null;
    }
  };
  if (parsed.has('t')) {
    for (const entry of chosen) {
      const before = errors.length;
      await read(entry);
      if (!quiet) log.push(`    testing: ${entry.name.padEnd(22)}   ${errors.length > before ? errors.pop() : 'OK\n'}`);
    }
    log.push(worst > 1 && !unmatched ? `At least one error was detected in ${archive}.\n` : `No errors detected in ${unmatched || members.length ? `${archive} for the ${chosen.length} file${chosen.length === 1 ? '' : 's'} tested` : `compressed data of ${archive}`}.\n`);
    return { stdout: log.join(''), stderr: errors.join('') + unmatched, exitCode: worst };
  }
  if (parsed.has('p') || parsed.has('c')) {
    const parts = [asStdin(encoder.encode(banner))];
    for (const entry of chosen.filter((one) => !one.name.endsWith('/'))) {
      const data = await read(entry);
      if (parsed.has('c') && !quiet) parts.push(asStdin(encoder.encode(`${entry.method ? '  inflating' : ' extracting'}: ${entry.name.padEnd(22)}  \n`)));
      if (data) parts.push(asStdin(data));
      if (parsed.has('c') && !quiet) parts.push('\n');
    }
    return bytesResult(parts.join(''), { stderr: errors.join('') + unmatched, exitCode: worst });
  }
  const answers = (ctx.stdin ?? '').split('\n');
  let policy = parsed.has('o') ? 'all' : parsed.has('n') ? 'none' : null;
  let prompts = '';
  const base = parsed.has('d') ? parsed.get('d').replace(/(.)\/+$/, '$1') : '';
  const shownPath = (name) => (base ? `${base}/${name}` : name);
  if (base) fs.mkdirSync(posix.resolve(ctx.cwd, base), { recursive: true });
  for (const entry of chosen) {
    const inside = entry.name.split('/').filter((part) => part !== '..').join('/').replace(/^\/+/, '');
    if (inside !== entry.name) errors.push(`warning:  ${entry.name.startsWith('/') ? 'stripped absolute path spec from' : 'skipped "../" path component(s) in'} ${entry.name}\n`);
    if (entry.name.endsWith('/')) {
      if (parsed.has('j')) continue;
      const path = posix.resolve(ctx.cwd, shownPath(inside));
      if (!fs.existsSync(path)) {
        fs.mkdirSync(path, { recursive: true });
        if (!quiet) log.push(`   creating: ${shownPath(inside)}\n`);
      }
      continue;
    }
    let name = shownPath(parsed.has('j') ? posix.basename(inside) : inside);
    let path = posix.resolve(ctx.cwd, name);
    const present = linkOf(path);
    if (present && (parsed.has('u') || parsed.has('f')) && Math.floor(entry.mtime / 2000) <= Math.floor(present.mtimeMs / 2000)) continue;
    if (!present && parsed.has('f')) continue;
    if (present && policy !== 'all') {
      if (policy === 'none') continue;
      prompts += `replace ${name}? [y]es, [n]o, [A]ll, [N]one, [r]ename: `;
      const answer = answers.length > 1 || answers[0] ? answers.shift().trim() : null;
      if (answer === null) {
        prompts += ' NULL\n(EOF or read error, treating as "[N]one" ...)\n';
        policy = 'none';
        continue;
      }
      if (answer === 'N') policy = 'none';
      if (answer === 'A') policy = 'all';
      if (answer === 'r') {
        prompts += 'new name: ';
        name = answers.shift() ?? name;
        path = posix.resolve(ctx.cwd, name);
      } else if (!/^[yA]/.test(answer)) continue;
    }
    const data = await read(entry);
    if (!data) continue;
    fs.mkdirSync(posix.dirname(path), { recursive: true });
    if (linkOf(path)) fs.unlinkSync(path);
    const link = (entry.mode & 0o170000) === 0o120000;
    if (link) fs.symlinkSync(decoder.decode(data), path);
    else {
      fs.writeFileSync(path, data);
      if (entry.mode & 0o777) fs.setAttrSync(path, true, 'mode', entry.mode & 0o777);
      fs.setAttrSync(path, true, 'mtime', entry.mtime);
    }
    if (!quiet) log.push(link ? `    linking: ${name.padEnd(22)}  -> ${decoder.decode(data)} \n` : `${entry.method ? '  inflating' : ' extracting'}: ${name.padEnd(22)}  \n`);
  }
  return { stdout: log.join(''), stderr: prompts + errors.join('') + unmatched, exitCode: worst };
};
