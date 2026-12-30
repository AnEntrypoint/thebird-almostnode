import { packTar, unpackTar, unzipSync, zipSync } from './vendor/file-tools/file-tools.js';
import { gunzip } from './npm-tar.js';
import { stdinBytes } from './shell-bytes.js';
import { globRegex, hasGlob } from './shell-glob.js';
import { uint8ToBinaryString } from './engine/utils/binary-encoding.js';
import { posix } from 'gm-lib';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const S_IFDIR = 0o40000;
const S_IFREG = 0o100000;
const S_IFLNK = 0o120000;
const S_IFMT = 0o170000;
const DOS_DIRECTORY = 0x10;
const UNIX = 3;
const ZIP_EARLIEST = new Date(1980, 0, 2);
const ZIP_LATEST = new Date(2099, 11, 30);

export const gzip = async (bytes) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());

const bytesResult = (bytes, stderr = '', exitCode = 0) => ({ stdout: uint8ToBinaryString(bytes), stdoutKind: 'bytes', stderr, exitCode });
const textResult = (stdout, stderr = '', exitCode = 0) => ({ stdout, stderr, exitCode });

export const collectEntries = async (fs, path, name, { follow = false, recurse = true, excluded = () => false, skip = () => false } = {}, seen = new Set()) => {
  if (excluded(name) || skip(path)) return [];
  const link = await fs.lstat(path);
  if (link.isSymbolicLink && !follow) return [{ name, type: 'symlink', linkname: await fs.readlink(path), mode: 0o777, mtime: link.mtime ?? new Date() }];
  const info = link.isSymbolicLink ? await fs.stat(path) : link;
  const mode = info.mode & 0o7777;
  const mtime = info.mtime ?? new Date();
  if (!info.isDirectory) return [{ name, type: 'file', mode, mtime, data: await fs.readFileBuffer(path) }];
  const real = await fs.realpath(path);
  const own = name ? [{ name: `${name}/`, type: 'directory', mode, mtime }] : [];
  if (!recurse || seen.has(real)) return own;
  const inside = new Set([...seen, real]);
  for (const child of [...(await fs.readdir(path))].sort()) {
    own.push(...(await collectEntries(fs, posix.join(path, child), name ? `${name}/${child}` : child, { follow, recurse, excluded, skip }, inside)));
  }
  return own;
};

const zipTime = (date) => (date < ZIP_EARLIEST ? ZIP_EARLIEST : date > ZIP_LATEST ? ZIP_LATEST : date);

const zipMode = (entry) => {
  if (entry.type === 'directory') return (((S_IFDIR | entry.mode) << 16) | DOS_DIRECTORY) >>> 0;
  return (((entry.type === 'symlink' ? S_IFLNK : S_IFREG) | entry.mode) << 16) >>> 0;
};

export const zipEntries = (entries, level = 6) => zipSync(Object.fromEntries(entries.map((entry) => {
  const data = entry.type === 'symlink' ? encoder.encode(entry.linkname) : entry.data ?? new Uint8Array(0);
  return [entry.name, [data, { level: data.length ? level : 0, mtime: zipTime(entry.mtime), os: UNIX, attrs: zipMode(entry) }]];
})));

export const readZip = (bytes) => {
  const infos = [];
  const data = unzipSync(bytes, { filter: (info) => infos.push(info) > 0 });
  return infos.map((info) => {
    const unix = info.attrs >>> 16;
    const type = info.name.endsWith('/') ? 'directory' : (unix & S_IFMT) === S_IFLNK ? 'symlink' : 'file';
    const body = data[info.name];
    return { name: info.name, type, data: body, mode: unix & 0o7777 || (type === 'directory' ? 0o755 : 0o644), mtime: info.mtime, stored: info.compression === 0, size: info.originalSize, packed: info.size, ...(type === 'symlink' && { linkname: decoder.decode(body) }) };
  });
};

export const memberName = (name) => {
  const parts = name.split('/').filter((part) => part && part !== '.');
  return parts.includes('..') ? null : parts.join('/');
};

export const writeMembers = async (fs, destination, members, { keep = () => false, report = () => {} } = {}) => {
  const errors = [];
  const links = [];
  const times = [];
  const at = (name) => posix.join(destination, name);
  const attempt = async (member, work) => {
    try {
      await work();
    } catch (error) {
      errors.push({ member, message: String(error?.message ?? error) });
    }
  };
  const clear = async (path) => {
    const info = await fs.lstat(path).catch(() => null);
    if (info && !info.isDirectory) await fs.rm(path, {});
  };
  const place = async (member) => {
    const path = at(member.path);
    await fs.mkdir(posix.dirname(path), { recursive: true });
    if (await keep(member, path)) return;
    report(member);
    if (member.type === 'directory') {
      await fs.mkdir(path, { recursive: true });
      await fs.chmod(path, member.mode);
      times.push([path, member.mtime]);
      return;
    }
    await clear(path);
    if (member.type === 'symlink') await fs.symlink(member.linkname, path);
    else if (member.type === 'link') await fs.link(at(member.linkname), path);
    else {
      await fs.writeFile(path, member.data ?? new Uint8Array(0));
      await fs.chmod(path, member.mode);
      await fs.utimes(path, member.mtime, member.mtime);
    }
  };
  for (const member of members) {
    if (member.type === 'symlink' || member.type === 'link') links.push(member);
    else await attempt(member, () => place(member));
  }
  for (const member of links) await attempt(member, () => place(member));
  for (const [path, mtime] of times.reverse()) await fs.utimes(path, mtime, mtime).catch(() => {});
  return errors;
};

const readInput = async (ctx, name) => {
  if (name === '-') return stdinBytes(ctx.stdin);
  return new Uint8Array(await ctx.fs.readFileBuffer(ctx.fs.resolvePath(ctx.cwd, name)));
};

const isDirectory = async (ctx, path) => (await ctx.fs.stat(path).catch(() => null))?.isDirectory === true;

const TAR_USAGE = `usage: tar -c|-x|-t [-z] [-v] -f ARCHIVE [-C DIR] [--exclude=PATTERN] [--strip-components=N] [-O] [-h] [-k] [NAME...]\nARCHIVE may be - for standard input or output; .tar and .tar.gz archives are read, gzip is made with -z or -a\n`;
const TAR_LETTERS = { c: ['mode', 'c'], x: ['mode', 'x'], t: ['mode', 't'], z: ['gzip', true], a: ['auto', true], v: ['verbose', true], O: ['toStdout', true], h: ['follow', true], k: ['keepOld', true], p: [], P: [] };
const TAR_VALUED = { f: 'file', C: 'directory' };
const TAR_LONG = { create: 'c', extract: 'x', get: 'x', list: 't', gzip: 'z', gunzip: 'z', ungzip: 'z', verbose: 'v', 'to-stdout': 'O', dereference: 'h', 'keep-old-files': 'k', 'auto-compress': 'a', 'preserve-permissions': 'p', 'same-permissions': 'p', 'no-same-owner': 'p', 'no-same-permissions': 'p', overwrite: 'p', file: 'f', directory: 'C' };
const UNSUPPORTED = { j: 'bzip2', J: 'xz', bzip2: 'bzip2', xz: 'xz', zstd: 'zstd' };

const tarOptions = (args) => {
  const options = { exclude: [], strip: 0, names: [] };
  let directory = '.';
  const queue = [...args];
  const refuse = (text) => Object.assign(new Error(`tar: ${text}`), { usage: true });
  const value = (flag) => {
    if (!queue.length) throw refuse(`option requires an argument -- '${flag}'`);
    return queue.shift();
  };
  const letter = (flag, attached) => {
    if (UNSUPPORTED[flag]) throw refuse(`${UNSUPPORTED[flag]} archives are not supported in the in-page shell; use gzip (-z)`);
    if (TAR_VALUED[flag]) {
      const given = attached || value(flag);
      if (TAR_VALUED[flag] === 'directory') directory = given.startsWith('/') ? given : posix.join(directory, given);
      else options.file = given;
      return true;
    }
    if (!TAR_LETTERS[flag]) throw refuse(`invalid option -- '${flag}'`);
    const [key, set] = TAR_LETTERS[flag];
    if (key === 'mode' && options.mode && options.mode !== set) throw refuse('you may not specify more than one of -c, -x, -t');
    if (key) options[key] = set;
    return false;
  };
  if (queue.length && !queue[0].startsWith('-')) for (const flag of queue.shift()) letter(flag);
  let plain = false;
  while (queue.length) {
    const arg = queue.shift();
    if (plain || arg === '-' || !arg.startsWith('-')) options.names.push({ directory, name: arg });
    else if (arg === '--') plain = true;
    else if (arg.startsWith('--')) {
      const equals = arg.indexOf('=');
      const long = arg.slice(2, equals === -1 ? undefined : equals);
      const given = equals === -1 ? null : arg.slice(equals + 1);
      if (long === 'help') options.help = true;
      else if (long === 'exclude') options.exclude.push(given ?? value(long));
      else if (long === 'strip-components') options.strip = Number(given ?? value(long)) || 0;
      else if (UNSUPPORTED[long]) letter(long);
      else if (TAR_LONG[long]) letter(TAR_LONG[long], given);
      else throw refuse(`unrecognized option '${arg}'`);
    } else {
      for (let at = 1; at < arg.length; at++) if (letter(arg[at], arg.slice(at + 1))) break;
    }
  }
  options.directory = directory;
  return options;
};

const excluder = (patterns) => {
  const regexes = patterns.map((pattern) => globRegex(pattern.replace(/\/+$/, '')));
  return (name) => {
    const parts = name.replace(/\/+$/, '').split('/');
    return regexes.some((regex) => parts.some((part, at) => regex.test(parts.slice(at).join('/'))));
  };
};

const permissionText = (type, mode) => `${type === 'directory' ? 'd' : type === 'symlink' ? 'l' : type === 'link' ? 'h' : '-'}${[...'rwxrwxrwx'].map((bit, at) => (mode & (0o400 >> at) ? bit : '-')).join('')}`;

const pad = (number) => String(number).padStart(2, '0');
const minute = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;

const longLine = (header) => {
  const link = header.type === 'symlink' ? ` -> ${header.linkname}` : header.type === 'link' ? ` link to ${header.linkname}` : '';
  return `${permissionText(header.type, header.mode ?? 0)} ${header.uname || header.uid || 'user'}/${header.gname || header.gid || 'user'} ${String(header.size).padStart(9)} ${minute(header.mtime ?? new Date(0))} ${header.name}${link}\n`;
};

const compressionOf = (bytes) => {
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) return 'gzip';
  if (bytes[0] === 0x42 && bytes[1] === 0x5a && bytes[2] === 0x68) return 'bzip2';
  if (bytes[0] === 0xfd && bytes[1] === 0x37 && bytes[2] === 0x7a) return 'xz';
  return null;
};

const tarCreate = async (options, ctx) => {
  let stderr = '';
  let failed = false;
  const target = options.file === '-' ? null : ctx.fs.resolvePath(ctx.cwd, options.file);
  const entries = [];
  const excluded = excluder(options.exclude);
  for (const { directory, name } of options.names) {
    const path = ctx.fs.resolvePath(ctx.fs.resolvePath(ctx.cwd, directory), name);
    const stripped = name.replace(/^\/+/, '');
    if (stripped !== name && !stderr.includes('leading')) stderr += "tar: Removing leading `/' from member names\n";
    const member = stripped.replace(/^(\.\/)+/, '').replace(/\/+$/, '');
    if (!(await ctx.fs.lstat(path).catch(() => null))) {
      stderr += `tar: ${name}: Cannot stat: No such file or directory\n`;
      failed = true;
      continue;
    }
    const skip = (at) => {
      if (at !== target) return false;
      stderr += `tar: ${name === '.' ? posix.basename(target) : name}: archive cannot contain itself; not dumped\n`;
      return true;
    };
    entries.push(...(await collectEntries(ctx.fs, path, member === '.' ? '' : member, { follow: options.follow, excluded, skip })));
  }
  const listing = options.verbose ? entries.map((entry) => `${entry.name}\n`).join('') : '';
  const tar = await packTar(entries.map((entry) => ({
    header: { name: entry.name, type: entry.type, size: entry.data?.length ?? 0, mode: entry.mode, mtime: entry.mtime, uid: 1000, gid: 1000, uname: 'user', gname: 'user', ...(entry.linkname && { linkname: entry.linkname }) },
    ...(entry.data && { body: entry.data }),
  })));
  const zipped = options.gzip || (options.auto && /\.(tgz|tar\.gz|taz)$/.test(options.file));
  const bytes = zipped ? await gzip(tar) : tar;
  if (failed) stderr += 'tar: Exiting with failure status due to previous errors\n';
  const exitCode = failed ? 2 : 0;
  if (!target) return bytesResult(bytes, listing + stderr, exitCode);
  await ctx.fs.writeFile(target, bytes);
  return textResult(listing, stderr, exitCode);
};

const tarRead = async (options, ctx) => {
  let input;
  try {
    input = await readInput(ctx, options.file);
  } catch {
    return textResult('', `tar: ${options.file}: Cannot open: No such file or directory\ntar: Error is not recoverable: exiting now\n`, 2);
  }
  const compression = compressionOf(input);
  if (compression && compression !== 'gzip') return textResult('', `tar: ${compression} archives are not supported in the in-page shell\n`, 2);
  let entries;
  try {
    entries = await unpackTar(compression ? await gunzip(input) : input, { strict: true });
  } catch (error) {
    return textResult('', `tar: This does not look like a tar archive (${error.message})\ntar: Error is not recoverable: exiting now\n`, 2);
  }
  let stderr = '';
  let listing = '';
  let failed = false;
  const complain = (text) => {
    stderr += `tar: ${text}\n`;
    failed = true;
  };
  const excluded = excluder(options.exclude);
  const wanted = options.names.map(({ name }) => ({ name, test: hasGlob(name) ? globRegex(name) : null, matched: false }));
  const chosen = (name) => {
    if (excluded(name)) return false;
    if (!wanted.length) return true;
    const bare = name.replace(/\/+$/, '');
    let hit = false;
    for (const want of wanted) {
      const given = want.name.replace(/\/+$/, '');
      if (want.test ? want.test.test(bare) : bare === given || bare.startsWith(`${given}/`)) want.matched = hit = true;
    }
    return hit;
  };
  const picked = entries.filter(({ header }) => chosen(header.name));
  for (const want of wanted) if (!want.matched) complain(`${want.name}: Not found in archive`);
  const finish = (result) => {
    if (failed) result.stderr += 'tar: Exiting with failure status due to previous errors\n';
    return { ...result, exitCode: failed ? 2 : 0 };
  };
  if (options.mode === 't') {
    for (const { header } of picked) listing += options.verbose ? longLine(header) : `${header.name}\n`;
    return finish(textResult(listing, stderr));
  }
  const members = [];
  const stripped = (name) => {
    const safe = memberName(name);
    return safe === null ? null : safe.split('/').slice(options.strip).join('/');
  };
  for (const { header, data } of picked) {
    const path = stripped(header.name);
    if (path === null) {
      complain(`${header.name}: Member name contains '..'`);
      continue;
    }
    if (header.name.startsWith('/') && !stderr.includes('leading')) stderr += "tar: Removing leading `/' from member names\n";
    if (!path) continue;
    const type = header.type ?? 'file';
    if (!['file', 'directory', 'symlink', 'link'].includes(type)) {
      complain(`${header.name}: a ${type} cannot be made in the in-page shell`);
      continue;
    }
    members.push({ name: header.name, path, type, data, mode: header.mode ?? 0o644, mtime: header.mtime ?? new Date(), linkname: type === 'link' ? stripped(header.linkname ?? '') : header.linkname });
  }
  if (options.toStdout) {
    const bodies = members.filter((member) => member.type === 'file').map((member) => member.data ?? new Uint8Array(0));
    const joined = new Uint8Array(bodies.reduce((total, body) => total + body.length, 0));
    bodies.reduce((at, body) => (joined.set(body, at), at + body.length), 0);
    return finish(bytesResult(joined, stderr));
  }
  const destination = ctx.fs.resolvePath(ctx.cwd, options.directory);
  if (!(await isDirectory(ctx, destination))) return textResult('', `tar: ${options.directory}: Cannot open: No such file or directory\ntar: Error is not recoverable: exiting now\n`, 2);
  const errors = await writeMembers(ctx.fs, destination, members, {
    keep: async (member, path) => {
      if (!options.keepOld || member.type === 'directory' || !(await ctx.fs.exists(path))) return false;
      complain(`${member.name}: Cannot open: File exists`);
      return true;
    },
    report: (member) => {
      if (options.verbose) listing += `${member.name}\n`;
    },
  });
  for (const { member, message } of errors) complain(`${member.name}: ${message}`);
  return finish(textResult(listing, stderr));
};

export const tarCommand = async (args, ctx) => {
  let options;
  try {
    options = tarOptions(args);
  } catch (error) {
    if (!error.usage) throw error;
    return textResult('', `${error.message}\n${TAR_USAGE}`, 2);
  }
  if (options.help) return textResult(TAR_USAGE);
  if (!options.mode) return textResult('', `tar: you must specify one of -c, -x, -t\n${TAR_USAGE}`, 2);
  options.file ??= '-';
  if (options.mode !== 'c') return tarRead(options, ctx);
  if (!options.names.length) return textResult('', 'tar: Cowardly refusing to create an empty archive\n', 2);
  return tarCreate(options, ctx);
};

const ZIP_USAGE = 'usage: zip [-r] [-q] [-j] [-y] [-0..-9] [-d] ZIPFILE NAME... [-x PATTERN...]\nZIPFILE may be - for standard output; an existing archive is added to\n';

export const zipCommand = async (args, ctx) => {
  const options = { level: 6 };
  const operands = [];
  const excludes = [];
  let excluding = false;
  for (const arg of args) {
    if (arg === '-x' || arg === '--exclude') excluding = true;
    else if (arg === '-h' || arg === '--help') return textResult(ZIP_USAGE);
    else if (arg.startsWith('-') && arg !== '-') {
      excluding = false;
      for (const letter of arg.slice(1)) {
        if (/\d/.test(letter)) options.level = Number(letter);
        else if ('rqjyd'.includes(letter)) options[letter] = true;
        else if (letter !== 'v') return textResult('', `zip error: Invalid command arguments (short option '${letter}' not supported)\n${ZIP_USAGE}`, 16);
      }
    } else (excluding ? excludes : operands).push(arg);
  }
  const [archive, ...names] = operands;
  if (archive === undefined || (!names.length && archive !== '-')) return textResult('', ZIP_USAGE, 16);
  const toStdout = archive === '-';
  const file = toStdout || posix.basename(archive).includes('.') ? archive : `${archive}.zip`;
  const target = toStdout ? null : ctx.fs.resolvePath(ctx.cwd, file);
  const present = target && (await ctx.fs.exists(target));
  let held;
  try {
    held = new Map(present ? readZip(await readInput(ctx, file)).map((entry) => [entry.name, entry]) : []);
  } catch (error) {
    return textResult('', `zip error: Zip file structure invalid (${file}: ${error.message})\n`, 3);
  }
  const regexes = excludes.map((pattern) => globRegex(pattern));
  const excluded = (name) => regexes.some((regex) => regex.test(name) || regex.test(`${name}/`));
  let lines = '';
  let stderr = '';
  let changed = false;
  if (options.d) {
    const tests = names.map((name) => globRegex(name));
    for (const name of [...held.keys()]) {
      if (!tests.some((regex) => regex.test(name))) continue;
      held.delete(name);
      lines += `deleting: ${name}\n`;
      changed = true;
    }
  } else {
    for (const name of names) {
      const path = ctx.fs.resolvePath(ctx.cwd, name);
      if (!(await ctx.fs.lstat(path).catch(() => null))) {
        stderr += `\tzip warning: name not matched: ${name}\n`;
        continue;
      }
      const stored = name.replace(/^\/+/, '').replace(/^(\.\/)+/, '').replace(/\/+$/, '');
      const found = await collectEntries(ctx.fs, path, stored === '.' ? '' : stored, { follow: !options.y, recurse: Boolean(options.r), excluded, skip: (at) => at === target });
      for (const entry of found) {
        if (options.j && entry.type === 'directory') continue;
        const member = options.j ? posix.basename(entry.name) : entry.name;
        const verb = held.has(member) ? 'updating' : '  adding';
        held.set(member, { ...entry, name: member });
        lines += `${verb}: ${member}\n`;
        changed = true;
      }
    }
  }
  if (!changed) return textResult('', `${stderr}\nzip error: Nothing to do! (${file})\n`, 12);
  const bytes = zipEntries([...held.values()], options.level);
  if (toStdout) return bytesResult(bytes, stderr);
  await ctx.fs.writeFile(target, bytes);
  return textResult(options.q ? '' : lines, stderr);
};

const UNZIP_USAGE = 'usage: unzip [-l|-t|-p] [-o|-n] [-q] ZIPFILE [NAME...] [-x PATTERN...] [-d DIR]\n';

const listZip = (archive, entries) => {
  const rows = entries.map((entry) => `${String(entry.size).padStart(9)}  ${minute(entry.mtime)}   ${entry.name}\n`);
  const total = entries.reduce((sum, entry) => sum + entry.size, 0);
  return `Archive:  ${archive}\n  Length      Date    Time    Name\n---------  ---------- -----   ----\n${rows.join('')}---------                     -------\n${String(total).padStart(9)}                     ${entries.length} ${entries.length === 1 ? 'file' : 'files'}\n`;
};

export const unzipCommand = async (args, ctx) => {
  const options = { quiet: 0 };
  const operands = [];
  const excludes = [];
  let excluding = false;
  let directory = '.';
  for (let at = 0; at < args.length; at++) {
    const arg = args[at];
    if (arg === '-x') excluding = true;
    else if (arg === '-d') {
      directory = args[++at] ?? '';
      excluding = false;
    } else if (arg === '-h' || arg === '--help') return textResult(UNZIP_USAGE);
    else if (arg.startsWith('-') && arg.length > 1) {
      for (const letter of arg.slice(1)) {
        if (letter === 'q') options.quiet += 1;
        else if ('lonpt'.includes(letter)) options[letter] = true;
        else return textResult('', `unzip: option -${letter} is not supported\n${UNZIP_USAGE}`, 10);
      }
    } else (excluding ? excludes : operands).push(arg);
  }
  const [archive, ...names] = operands;
  if (archive === undefined || !directory) return textResult('', UNZIP_USAGE, 10);
  let found = null;
  for (const candidate of [archive, `${archive}.zip`, `${archive}.ZIP`]) {
    if (candidate !== '-' && (await ctx.fs.stat(ctx.fs.resolvePath(ctx.cwd, candidate)).catch(() => null))?.isDirectory === false) {
      found = candidate;
      break;
    }
  }
  if (found === null) return textResult('', `unzip:  cannot find or open ${archive}, ${archive}.zip or ${archive}.ZIP.\n`, 9);
  let entries;
  try {
    entries = readZip(await readInput(ctx, found));
  } catch (error) {
    return textResult('', `unzip:  cannot read ${found}: ${error.message}\n`, 9);
  }
  let stderr = '';
  let exitCode = 0;
  const tests = names.map((name) => ({ name, regex: globRegex(name), matched: false }));
  const skipped = excludes.map((pattern) => globRegex(pattern));
  const picked = entries.filter((entry) => {
    if (skipped.some((regex) => regex.test(entry.name))) return false;
    if (!tests.length) return true;
    const hits = tests.filter((test) => test.regex.test(entry.name));
    for (const test of hits) test.matched = true;
    return hits.length > 0;
  });
  for (const test of tests) {
    if (test.matched) continue;
    stderr += `caution: filename not matched:  ${test.name}\n`;
    exitCode = 11;
  }
  if (options.l) return textResult(listZip(found, picked), stderr, exitCode);
  if (options.t) return textResult(`No errors detected in compressed data of ${found}.\n`, stderr, exitCode);
  if (options.p) {
    const bodies = picked.filter((entry) => entry.type === 'file').map((entry) => entry.data);
    const joined = new Uint8Array(bodies.reduce((total, body) => total + body.length, 0));
    bodies.reduce((at, body) => (joined.set(body, at), at + body.length), 0);
    return bytesResult(joined, stderr, exitCode);
  }
  const members = [];
  for (const entry of picked) {
    const path = memberName(entry.name);
    if (path === null) {
      stderr += `warning:  skipped "../" path component(s) in ${entry.name}\n`;
      exitCode = 1;
    } else if (path) members.push({ ...entry, path });
  }
  const root = ctx.fs.resolvePath(ctx.cwd, directory);
  await ctx.fs.mkdir(root, { recursive: true });
  let lines = `Archive:  ${found}\n`;
  const verb = (member) => (member.type === 'directory' ? '   creating' : member.type === 'symlink' ? '    linking' : member.stored ? ' extracting' : '  inflating');
  const errors = await writeMembers(ctx.fs, root, members, {
    keep: async (member, path) => {
      if (member.type === 'directory') return Boolean(await isDirectory(ctx, path));
      if (options.o || !(await ctx.fs.lstat(path).catch(() => null))) return false;
      if (!options.n) {
        stderr += `unzip: ${member.name} already exists; -o overwrites it, -n keeps it\n`;
        exitCode = 1;
      }
      return true;
    },
    report: (member) => {
      lines += `${verb(member)}: ${directory === '.' ? member.name : posix.join(directory, member.name)}${member.type === 'symlink' ? ` -> ${member.linkname}` : ''}\n`;
    },
  });
  for (const { member, message } of errors) {
    stderr += `unzip: ${member.name}: ${message}\n`;
    exitCode = 2;
  }
  return textResult(options.quiet ? '' : lines, stderr, exitCode);
};
