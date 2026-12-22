import * as fs from './shims/fs.js';
import { posix } from 'gm-lib';
import { asStdin, fileBytes, stdinBytes } from './shell-bytes.js';
import { inflateRaw } from './shell-inflate.js';
import { failed, parseOptions } from './shell-options.js';
import { MERGED_VARIABLE } from './shell-order.js';
import { bytesResult } from './shell-sort.js';
import { crc32 } from './shell-zip.js';
import { derived } from './shell-stdin.js';
import { infoOf, linkOf, look } from './shell-paths.js';

const KNOWN = /(?:\.gz|\.z|\.taz|\.tgz|-gz|-z|_z)$/i;
const LONG = { ascii: 'a', 'to-stdout': 'c', stdout: 'c', decompress: 'd', uncompress: 'd', force: 'f', keep: 'k', list: 'l', license: 'L', 'no-name': 'n', name: 'N', quiet: 'q', silent: 'q', synchronous: 'synchronous', recursive: 'r', suffix: 'S:', test: 't', verbose: 'v', fast: '1', best: '9', bits: 'b:', rsyncable: 'rsyncable' };
const UNFINISHED = 'unexpected end of file';
const encoder = new TextEncoder();
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const headerOf = (bytes, start) => {
  if (start + 2 > bytes.length) return { problem: UNFINISHED };
  if (bytes[start] !== 0x1f || bytes[start + 1] !== 0x8b) return { problem: 'not in gzip format' };
  if (start + 10 > bytes.length) return { problem: UNFINISHED };
  if (bytes[start + 2] !== 8) return { problem: `unknown method ${bytes[start + 2]} -- not supported` };
  const flags = bytes[start + 3];
  let at = start + 10;
  if (flags & 4) at += 2 + (bytes[at] | (bytes[at + 1] << 8));
  const text = () => {
    const end = bytes.indexOf(0, at);
    const value = bytes.subarray(at, end === -1 ? bytes.length : end);
    at = end === -1 ? bytes.length + 1 : end + 1;
    return new TextDecoder().decode(value);
  };
  const name = flags & 8 ? text() : null;
  if (flags & 16) text();
  if (flags & 2) at += 2;
  if (at > bytes.length) return { problem: UNFINISHED };
  return { at, name, mtime: (bytes[start + 4] | (bytes[start + 5] << 8) | (bytes[start + 6] << 16) | (bytes[start + 7] << 24)) >>> 0 };
};

export const gunzipMembers = (bytes) => {
  const parts = [];
  const problems = [];
  let [at, overhead, garbage] = [0, 0, false];
  let first = null;
  let trailer = null;
  while (at < bytes.length || !first) {
    if (first && !bytes.subarray(at).some(Boolean)) break;
    const header = headerOf(bytes, at);
    if (header.problem && first && (bytes[at] !== 0x1f || bytes[at + 1] !== 0x8b)) {
      garbage = true;
      break;
    }
    if (header.problem) {
      problems.push(header.problem);
      break;
    }
    first ??= header;
    const { data, end, state } = inflateRaw(bytes, header.at);
    parts.push(data);
    if (state === 'format') problems.push('invalid compressed data--format violated');
    else if (state === 'truncated' || end + 8 > bytes.length) problems.push(UNFINISHED);
    if (problems.length) break;
    const view = new DataView(bytes.buffer, bytes.byteOffset + end, 8);
    trailer = { crc: view.getUint32(0, true), size: view.getUint32(4, true) };
    if (trailer.crc !== crc32(data)) problems.push('invalid compressed data--crc error');
    if (trailer.size !== data.length % 2 ** 32) problems.push('invalid compressed data--length error');
    overhead += header.at - at + 8;
    at = end + 8;
    if (problems.length) break;
  }
  const data = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    data.set(part, offset);
    offset += part.length;
  }
  return { data, problems, garbage, overhead, name: first?.name ?? null, mtime: first?.mtime ?? 0, trailer, members: parts.length };
};

const gzipBytes = async (bytes, { name = null, mtime = 0, level = 0 } = {}) => {
  const body = new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  const label = name === null ? new Uint8Array(0) : encoder.encode(`${name}\0`);
  const packed = new Uint8Array(18 + label.length + body.length);
  packed.set([0x1f, 0x8b, 8, name === null ? 0 : 8, 0, 0, 0, 0, level === 9 ? 2 : level === 1 ? 4 : 0, 3]);
  const view = new DataView(packed.buffer);
  view.setUint32(4, mtime, true);
  packed.set(label, 10);
  packed.set(body, 10 + label.length);
  view.setUint32(packed.length - 8, crc32(bytes), true);
  view.setUint32(packed.length - 4, bytes.length % 2 ** 32, true);
  return { packed, overhead: 18 + label.length };
};

const ratio = (saved, whole) => `${(whole ? (100 * saved) / whole : 0).toFixed(1).padStart(5)}%`;

class Aborted extends Error {}

const stampOf = (ms) => {
  const date = new Date(ms);
  return `${MONTHS[date.getMonth()]} ${String(date.getDate()).padStart(2)} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
};

export const gzipCommand = (alias) => async (args, ctx) => {
  const preset = { gunzip: ['-d'], zcat: ['-cd'], gzip: [] }[alias];
  const parsed = parseOptions('gzip', [...preset, ...args], { short: '123456789ab:cdfhklLnNqrS:tvV', long: LONG, usage: `gzip [OPTION]... [FILE]...\nCompress or uncompress FILEs (by default, compress FILES in-place)` });
  if (parsed.failure) return { ...parsed.failure, stderr: parsed.failure.stderr.replace("Try 'gzip", 'Try `gzip') };
  if (parsed.help || parsed.has('h')) return parsed.help ?? { stdout: 'Usage: gzip [OPTION]... [FILE]...\n', stderr: '', exitCode: 0 };
  if (parsed.has('V') || parsed.has('L')) return { stdout: 'gzip (in-page shell)\n', stderr: '', exitCode: 0 };
  const has = parsed.has;
  const suffix = parsed.get('S') ?? '.gz';
  if (!suffix) return failed("gzip: invalid suffix ''\n");
  const [listing, testing] = [has('l'), has('t')];
  const unpacking = has('d') || listing || testing;
  const toStdout = has('c') || listing || testing;
  const level = Number(parsed.flags.filter(([flag]) => /^\d$/.test(flag)).at(-1)?.[0] ?? 6);
  const named = parsed.flags.filter(([flag]) => flag === 'n' || flag === 'N').at(-1)?.[0] ?? (unpacking ? 'n' : 'N');
  const merged = ctx.env.get(MERGED_VARIABLE) === '1';
  const streams = { stdout: [], stderr: '' };
  let exitCode = 0;
  const print = (text) => streams.stdout.push(text);
  const note = (text) => {
    if (merged) print(asStdin(encoder.encode(text)));
    else streams.stderr += text;
  };
  const warn = (text) => {
    if (!has('q')) note(`gzip: ${text}\n`);
    exitCode ||= 2;
  };
  const fail = (text, blank = false) => {
    note(`${blank ? '\n' : ''}gzip: ${text}\n`);
    exitCode = 1;
  };
  const totals = { packed: 0, size: 0, overhead: 0, count: 0 };
  const known = (name) => (has('S') && name.toLowerCase().endsWith(suffix.toLowerCase()) && name.length > suffix.length ? suffix : KNOWN.exec(posix.basename(name).slice(1))?.[0] ?? null);

  const listed = (unpacked, bytes, name, mtime) => {
    const { trailer, members, overhead } = unpacked;
    const own = members > 1 ? 0 : overhead;
    if (!totals.count && !has('q')) print(`${has('v') ? 'method  crc     date  time  ' : ''}${'compressed'.padStart(19)} ${'uncompressed'.padStart(19)}  ratio uncompressed_name\n`);
    totals.count++;
    totals.packed += bytes.length;
    totals.size += trailer.size;
    totals.overhead = own;
    print(`${has('v') ? `defla ${trailer.crc.toString(16).padStart(8, '0')} ${stampOf(mtime)} ` : ''}${String(bytes.length).padStart(19)} ${String(trailer.size).padStart(19)} ${ratio(trailer.size - (bytes.length - own), trailer.size)} ${asStdin(encoder.encode(name))}\n`);
  };

  const unpack = (bytes, shown) => {
    const unpacked = gunzipMembers(bytes);
    const [problem] = unpacked.problems;
    if (problem === 'not in gzip format' || problem?.startsWith('unknown method')) {
      if (has('f') && has('c') && !listing && !testing) return { data: bytes, overhead: 0 };
      fail(`${shown}: ${problem}`, true);
      return null;
    }
    if (unpacked.problems.length) {
      if (has('c') && !listing && !testing) print(asStdin(unpacked.data));
      unpacked.problems.forEach((text) => fail(`${shown}: ${text}`, true));
      if (problem === UNFINISHED || !(listing || testing)) throw new Aborted();
      return null;
    }
    if (unpacked.garbage) {
      if (!has('q')) note(`\ngzip: ${shown}: decompression OK, trailing garbage ignored\n`);
      exitCode ||= 2;
    }
    return unpacked;
  };

  const fromStdin = async () => {
    const bytes = stdinBytes(ctx.stdin);
    if (!unpacking) {
      const { packed, overhead } = await gzipBytes(bytes, { level });
      print(asStdin(packed));
      if (has('v')) note(`${ratio(bytes.length - (packed.length - overhead), bytes.length)}\n`);
      return;
    }
    const unpacked = gunzipMembers(bytes).problems[0] === 'not in gzip format' && has('f') && !listing && !testing ? { data: bytes, overhead: 0 } : unpack(bytes, 'stdin');
    if (!unpacked) return;
    if (listing) listed(unpacked, bytes, 'stdout', Date.now());
    else if (testing) {
      if (has('v')) note(' OK\n');
    } else print(asStdin(unpacked.data));
  };

  const folder = async (name, path) => {
    for (const child of fs.readdirSync(path)) await file(name.endsWith('/') ? `${name}${child}` : `${name}/${child}`, true);
  };

  const targetOf = (name) => {
    if (!unpacking) {
      const found = known(name);
      if (!found) return `${name}${suffix}`;
      if (has('v') || (!has('r') && !has('q'))) note(`gzip: ${name} already has ${found} suffix -- unchanged\n`);
      return null;
    }
    const found = known(name);
    if (found) return name.slice(0, -found.length) + (/^\.t[ag]z$/i.test(found) ? '.tar' : '');
    if (!has('r') && (listing || testing)) return name;
    if (has('v') || (!has('r') && !has('q'))) warn(`${name}: unknown suffix -- ignored`);
    return null;
  };

  const file = async (given, nested = false) => {
    if (given === '-') {
      await fromStdin();
      return;
    }
    let name = given;
    let path = fs.pathFrom(ctx.cwd, name);
    if (!linkOf(path) && unpacking && !known(name)) {
      const found = [suffix, '.gz', '.z', '-z', '.Z'].find((one) => infoOf(`${path}${one}`));
      name += found ?? suffix;
      path += found ?? suffix;
    }
    const own = linkOf(path);
    const info = infoOf(path);
    if (!own || !info) {
      fail(`${name}: ${(await look(ctx, name)).reason}`);
      return;
    }
    if (own.isSymbolicLink() && !toStdout && !has('f')) {
      if (nested) warn(`${name} is not a directory or a regular file - ignored`);
      else fail(`${name}: Too many levels of symbolic links`);
      return;
    }
    if (info.isDirectory()) {
      if (has('r')) await folder(name, path);
      else warn(`${name} is a directory -- ignored`);
      return;
    }
    if (!info.isFile()) {
      warn(`${name} is not a directory or a regular file - ignored`);
      return;
    }
    if (info.nlink > 1 && !toStdout && !has('f')) {
      warn(`${name} has ${info.nlink - 1} other link${info.nlink > 2 ? 's' : ''} -- file ignored`);
      return;
    }
    let target = has('c') && !listing && !testing ? 'stdout' : targetOf(name);
    if (target === null) return;
    const bytes = new Uint8Array(fs.readFileSync(path));
    const tell = (saved, whole) => {
      if (has('v')) note(`${name}:\t${ratio(saved, whole)} -- ${has('k') && !has('c') ? 'created' : 'replaced with'} ${target}\n`);
    };
    const exists = () => {
      const place = fs.pathFrom(ctx.cwd, target);
      if (!linkOf(place)) return false;
      if (!has('f')) {
        note(`gzip: ${target} already exists;\tnot overwritten\n`);
        exitCode ||= 2;
        return true;
      }
      fs.unlinkSync(place);
      return false;
    };
    const store = (content, mtime) => {
      const place = fs.pathFrom(ctx.cwd, target);
      fs.writeFileSync(place, content);
      fs.setAttrSync(place, true, 'mode', info.mode & 0o7777);
      fs.setAttrSync(place, true, 'mtime', mtime);
      if (!has('k')) fs.unlinkSync(path);
    };
    if (!unpacking) {
      if (!has('c') && exists()) return;
      const { packed, overhead } = await gzipBytes(bytes, { level, ...(named === 'N' ? { name: posix.basename(name), mtime: Math.floor(info.mtimeMs / 1000) } : {}) });
      if (has('c')) print(asStdin(packed));
      else store(packed, info.mtimeMs);
      tell(bytes.length - (packed.length - overhead), bytes.length);
      return;
    }
    if (testing || listing) {
      const unpacked = unpack(bytes, name);
      if (!unpacked) return;
      const inside = named === 'N' && unpacked.name ? posix.join(posix.dirname(name), unpacked.name) : target;
      if (listing) listed(unpacked, bytes, inside, info.mtimeMs);
      else if (has('v')) note(`${name}:\t OK\n`);
      return;
    }
    if (has('c')) {
      const unpacked = unpack(bytes, name);
      if (!unpacked) return;
      print(asStdin(unpacked.data));
      tell(unpacked.data.length - (bytes.length - unpacked.overhead), unpacked.data.length);
      return;
    }
    const header = headerOf(bytes, 0);
    if (named === 'N' && header.name) target = posix.join(posix.dirname(name), posix.basename(header.name));
    if (!header.problem && exists()) return;
    const unpacked = unpack(bytes, name);
    if (!unpacked) return;
    store(unpacked.data, named === 'N' && unpacked.mtime ? unpacked.mtime * 1000 : info.mtimeMs);
    tell(unpacked.data.length - (bytes.length - unpacked.overhead), unpacked.data.length);
  };

  try {
    if (!parsed.operands.length) await fromStdin();
    for (const name of parsed.operands) await file(name);
  } catch (error) {
    if (!(error instanceof Aborted)) throw error;
  }
  if (listing && totals.count > 1 && !has('q')) print(`${' '.repeat(has('v') ? 28 : 0)}${String(totals.packed).padStart(19)} ${String(totals.size).padStart(19)} ${ratio(totals.size - (totals.packed - totals.overhead), totals.size)} (totals)\n`);
  return bytesResult(streams.stdout.join(''), { stderr: streams.stderr, exitCode });
};

const unpackedOr = (bytes) => {
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  return gunzipMembers(bytes).data;
};

const unpackingFs = (source) => new Proxy(source, {
  get: (target, key) => {
    const member = Reflect.get(target, key, target);
    if (typeof member !== 'function') return member;
    if (key === 'readFileBuffer' || key === 'readFileBytes') return async (...given) => unpackedOr(new Uint8Array(await member.apply(target, given)));
    if (key === 'readFile') return async (path, ...rest) => {
      const bytes = new Uint8Array(await target.readFileBuffer(path));
      return bytes[0] === 0x1f && bytes[1] === 0x8b ? new TextDecoder().decode(unpackedOr(bytes)) : member.call(target, path, ...rest);
    };
    return member.bind(target);
  },
});

const withUnpacked = (ctx) => derived(ctx, {
  fs: unpackingFs(ctx.fs),
  get stdin() {
    return ctx.stdin ? asStdin(unpackedOr(stdinBytes(ctx.stdin))) : ctx.stdin;
  },
});

const zgrep = (name) => async (commands, args, ctx) => {
  if (!args.length) return failed(`${name}: missing pattern; try \`${name} --help' for help\n`, 2);
  const flags = { zegrep: ['-E'], zfgrep: ['-F'], zgrep: [] }[name];
  const { internalOutputAccounting, ...result } = await commands.get('grep').execute([...flags, ...args], withUnpacked(ctx));
  return { ...result, stderr: (result.stderr ?? '').replace(/^grep: (.*): No such file or directory$/gm, (line, file) => `gzip: ${file}${KNOWN.test(file) ? '' : '.gz'}: No such file or directory`) };
};

const zcompare = (name, tool) => async (commands, args, ctx) => {
  const files = args.filter((arg) => arg === '-' || !arg.startsWith('-'));
  if (!files.length || files.length > 2) return failed(`${name}: invalid number of operands; try \`${name} --help' for help\n`, 2);
  if (files.length === 1 && !KNOWN.test(files[0])) return failed(`${name}: ${files[0]}: unknown compressed file extension\n`, 2);
  for (const file of files) if (file !== '-' && (await fileBytes(file, ctx)).error) return failed(`gzip: ${file}: No such file or directory\n`, 2);
  const { internalOutputAccounting, ...result } = await commands.get(tool).execute(files.length === 1 ? [...args, files[0].replace(KNOWN, '')] : args, withUnpacked(ctx));
  return result;
};

export const COMPRESSED_READERS = { zgrep: zgrep('zgrep'), zegrep: zgrep('zegrep'), zfgrep: zgrep('zfgrep'), zdiff: zcompare('zdiff', 'diff'), zcmp: zcompare('zcmp', 'cmp'), zless: (commands, args, ctx) => commands.get('less').execute(args, withUnpacked(ctx)), zmore: (commands, args, ctx) => commands.get('more').execute(args, withUnpacked(ctx)) };
