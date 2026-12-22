import { existsSync, linkSync, lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, rmdirSync, setAttrSync, statSync, symlinkSync, umaskSync, unlinkSync, writeFileSync } from './shims/fs.js';
import { posix } from 'gm-lib';
import { gunzip, tarEntries } from './npm-tar.js';
import { tarOf } from './npm-pack.js';
import { asStdin, stdinBytes } from './shell-bytes.js';
import { runDate } from './shell-date.js';
import { TAR_HELP, TarUsage, parseTarArgs } from './tar-options.js';
import { memberName, patternTest, shownName, transformer } from './tar-names.js';
import { infoOf, linkOf } from './shell-paths.js';

export { parseTarArgs };

const OWNER = { uid: 1000, gid: 1000, uname: 'user', gname: 'user' };
const IDS = { root: 0, user: 1000 };
const RECORD = 10240;
const FATAL = 'Error is not recoverable: exiting now';
const REASONS = { ENOENT: 'No such file or directory', ENOTDIR: 'Not a directory', EISDIR: 'Is a directory', EEXIST: 'File exists', EACCES: 'Permission denied', ENOTEMPTY: 'Directory not empty' };
const PACKED = [['gzip', '-z', [0x1f, 0x8b]], ['bzip2', '-j', [0x42, 0x5a, 0x68]], ['xz', '-J', [0xfd, 0x37, 0x7a, 0x58, 0x5a]], ['zstd', '--zstd', [0x28, 0xb5, 0x2f, 0xfd]]];
const SUFFIXES = { gz: 'gzip', tgz: 'gzip', taz: 'gzip', bz2: 'bzip2', tbz: 'bzip2', tbz2: 'bzip2', tz2: 'bzip2', xz: 'xz', txz: 'xz', lzma: 'lzma', tlz: 'lzma', lz: 'lzip', lzo: 'lzop', zst: 'zstd', tzst: 'zstd', Z: 'compress', taZ: 'compress' };
const STREAMS = { '/dev/stdin': '-', '/dev/stdout': '-' };
const KIND_MARK = { directory: 'd', symlink: 'l', link: 'h' };

class TarFatal extends Error {}

const reason = (error) => REASONS[error?.code] ?? String(error?.message ?? error);
const bare = (path) => path.replace(/\/+$/, '') || (path ? '/' : '');
const pad = (value) => String(value).padStart(2, '0');
const stamp = (seconds) => {
  const date = new Date(seconds * 1000);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const PERMS = (mode) => [6, 3, 0].map((shift) => `${mode >> shift & 4 ? 'r' : '-'}${mode >> shift & 2 ? 'w' : '-'}${mode >> shift & 1 ? 'x' : '-'}`).join('');

const verboseLines = (numeric) => {
  let width = 19;
  return (entry, name) => {
    const owner = `${(!numeric && entry.uname) || entry.uid}/${(!numeric && entry.gname) || entry.gid}`;
    const size = String(entry.kind === 'file' ? entry.data.length : 0);
    width = Math.max(width, owner.length + 1 + size.length);
    const target = entry.kind === 'symlink' ? ` -> ${shownName(entry.linkpath)}` : entry.kind === 'link' ? ` link to ${shownName(entry.linkpath)}` : '';
    return `${KIND_MARK[entry.kind] ?? '-'}${PERMS(entry.mode)} ${owner} ${size.padStart(width - owner.length - 1)} ${stamp(entry.mtime)} ${shownName(name)}${target}`;
  };
};

const reporter = (merged) => {
  const log = [];
  const warned = new Set();
  let failed = false;
  const report = {
    out: (text) => log.push({ text }),
    bytes: (bytes) => log.push({ bytes }),
    note: (text) => log.push({ text, error: true }),
    say: (message) => report.note(`tar: ${message}\n`),
    fail: (message) => {
      failed = true;
      report.say(message);
    },
    once: (message) => {
      if (!warned.has(message)) report.say(message);
      warned.add(message);
    },
    settle: (exitCode = 0, fatal = false) => {
      if (failed && !fatal) report.say('Exiting with failure status due to previous errors');
      const raw = log.some((one) => one.bytes);
      const joined = (kept) => kept.map((one) => (one.bytes ? asStdin(one.bytes) : raw ? asStdin(new TextEncoder().encode(one.text)) : one.text)).join('');
      const stdout = joined(merged ? log : log.filter((one) => !one.error));
      const stderr = merged ? '' : log.filter((one) => one.error).map((one) => one.text).join('');
      return { stdout, stderr, exitCode: failed && !fatal ? 2 : exitCode, ...(raw ? { stdoutKind: 'bytes' } : {}) };
    },
  };
  return report;
};

const idOf = (text, fallback) => {
  const [name, id] = text.split(/:(.*)/s);
  if (id !== undefined && /^\+?\d+$/.test(id)) return { id: Number(id), name };
  if (/^\+?\d+$/.test(text)) return { id: Number(text), name: Object.keys(IDS).find((one) => IDS[one] === Number(text)) ?? '' };
  return { id: IDS[name] ?? fallback, name };
};

const ownerOf = (options) => {
  const user = options.owner === null ? { id: OWNER.uid, name: OWNER.uname } : idOf(options.owner, OWNER.uid);
  const group = options.group === null ? { id: OWNER.gid, name: OWNER.gname } : idOf(options.group, OWNER.gid);
  return { uid: user.id, gid: group.id, uname: options.numeric ? '' : user.name, gname: options.numeric ? '' : group.name };
};

const changedMode = (text) => {
  if (/^[0-7]{1,4}$/.test(text)) return () => Number.parseInt(text, 8);
  const clauses = text.split(',').map((clause) => /^([ugoa]*)([=+-])([rwxX]*)$/.exec(clause));
  if (clauses.some((clause) => !clause)) throw new TarUsage('Invalid mode given on option', 2);
  return (mode, directory) => clauses.reduce((now, [, who, operator, letters]) => {
    const bits = [...letters].reduce((sum, letter) => sum | (letter === 'r' ? 4 : letter === 'w' ? 2 : letter === 'x' || directory || now & 0o111 ? 1 : 0), 0);
    return [['u', 6], ['g', 3], ['o', 0]].filter(([one]) => who === '' || who.includes('a') || who.includes(one)).reduce((all, [, shift]) => {
      if (operator === '=') return (all & ~(7 << shift)) | (bits << shift);
      return operator === '+' ? all | (bits << shift) : all & ~(bits << shift);
    }, now);
  }, mode);
};

const fixedTime = async (options, cwd, env, report) => {
  if (options.mtime === null) return null;
  if (/^[./]/.test(options.mtime)) {
    const info = infoOf(posix.resolve(cwd, options.mtime));
    if (!info) throw new TarUsage(`Date sample file not found: ${options.mtime}`, 2);
    return Math.floor(info.mtimeMs / 1000);
  }
  const parsed = await runDate(['-d', options.mtime, '+%s %Y-%m-%d %H:%M:%S'], env);
  const [, seconds, shown] = /^(-?\d+) (.*)\n$/.exec(parsed.stdout) ?? [];
  if (parsed.exitCode !== 0 || seconds === undefined) throw new TarUsage(`Unknown date format '${options.mtime}'`, 2);
  if (options.verbose) report.say(`Option --mtime: Treating date '${options.mtime}' as ${shown}`);
  return Number(seconds);
};

const inputBytes = (cwd, file, stdin) => {
  if (file === '-' || STREAMS[file]) return stdinBytes(stdin());
  if (file === '/dev/null') return new Uint8Array(0);
  try {
    return new Uint8Array(readFileSync(posix.resolve(cwd, file)));
  } catch (error) {
    throw new TarFatal(`${file}: Cannot open: ${reason(error)}`);
  }
};

const resolved = (options, cwd, stdin) => {
  const text = (file) => new TextDecoder().decode(inputBytes(cwd, file, stdin));
  const operands = options.operands.flatMap((entry) => (entry.kind === 'list' ? text(entry.value).split(entry.nul ? '\0' : '\n').filter(Boolean).map((value) => ({ kind: 'name', value, excludes: entry.excludes })) : [entry]));
  const starts = [];
  const rules = options.excludes.flatMap((rule) => {
    const patterns = rule.file === undefined ? [rule.pattern] : text(rule.file).split('\n').filter(Boolean);
    starts.push(patterns.length);
    return patterns.map((pattern) => patternTest({ ...rule, pattern }));
  });
  const reach = (count) => starts.slice(0, count).reduce((sum, size) => sum + size, 0);
  let base = cwd;
  const names = [];
  for (const entry of operands) {
    if (entry.kind === 'directory') {
      base = posix.resolve(base, entry.value);
      const info = infoOf(base);
      if (!info?.isDirectory()) throw new TarFatal(`${entry.value}: Cannot open: ${info ? 'Not a directory' : 'No such file or directory'}`);
    } else names.push({ name: entry.value, base, rules: rules.slice(0, reach(entry.excludes)) });
  }
  return { names, base, rules };
};

const excludedBy = (rules, path) => rules.some((rule) => rule.test(bare(path)));

const looksLikeTar = (data) => {
  if (data.length < 512) return false;
  const block = data.subarray(0, 512);
  if (block.every((byte) => byte === 0)) return true;
  const sum = block.reduce((total, byte, at) => total + (at >= 148 && at < 156 ? 32 : byte), 0);
  return Number.parseInt(new TextDecoder('latin1').decode(block.subarray(148, 156)).replace(/\0[^]*$/, ''), 8) === sum;
};

const unsupported = (compressor) => new TarFatal(`${compressor}: the in-page shell compresses and decompresses with gzip (-z) only`);

const readArchive = async (options, cwd, stdin, report) => {
  const piped = options.file === '-';
  if (!piped && options.file !== '/dev/null' && infoOf(posix.resolve(cwd, options.file))?.isDirectory()) {
    report.say(`${options.file}: Cannot read: Is a directory`);
    throw new TarFatal('At beginning of tape, quitting now');
  }
  if (options.compressor) throw unsupported(options.compressor);
  if (!piped && options.file !== '/dev/null' && !existsSync(posix.resolve(cwd, options.file))) {
    const who = options.gzip ? 'tar (child)' : 'tar';
    report.note(`${who}: ${options.file}: Cannot open: No such file or directory\n${who}: ${FATAL}\n`);
    if (!options.gzip) throw null;
    throw new TarFatal('Child returned status 2');
  }
  let bytes = inputBytes(cwd, options.file, stdin);
  const packed = PACKED.find(([, , magic]) => magic.every((byte, at) => bytes[at] === byte));
  if (packed && packed[0] !== 'gzip') throw unsupported(packed[0]);
  if (packed && piped && !options.gzip) throw new TarFatal(`Archive is compressed. Use ${packed[1]} option`);
  if (!packed && options.gzip) {
    report.note(`\ngzip: stdin: ${bytes.length ? 'not in gzip format' : 'unexpected end of file'}\n`);
    throw new TarFatal('Child returned status 1');
  }
  if (packed) {
    try {
      bytes = await gunzip(bytes);
    } catch {
      report.note('\ngzip: stdin: invalid compressed data--format violated\n');
      throw new TarFatal('Child returned status 1');
    }
  }
  if (options.file === '/dev/null') return { bytes, entries: [], packed: false };
  if (!looksLikeTar(bytes)) {
    report.fail('This does not look like a tar archive');
    return { bytes, entries: [], packed: Boolean(packed), broken: true };
  }
  const entries = [...tarEntries(bytes)];
  if (entries.at(-1)?.truncated) throw new TarFatal('Unexpected EOF in archive');
  return { bytes, entries, packed: Boolean(packed) };
};

const padRecord = (tar) => {
  const out = new Uint8Array(Math.ceil(tar.length / RECORD) * RECORD);
  out.set(tar);
  return out;
};

const gzipped = async (tar) => new Uint8Array(await new Response(new Blob([tar]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());

const writeArchive = async (options, cwd, tar, report) => {
  const bytes = options.gzip ? await gzipped(tar) : tar;
  if (options.file === '-') report.bytes(bytes);
  else if (options.file !== '/dev/null') writeFileSync(posix.resolve(cwd, options.file), bytes);
  if (options.totals) report.note(`Total bytes written: ${tar.length} (${Math.round(tar.length / 1024)}KiB, ${Math.max(1, Math.round(tar.length / 1048576))}MiB/s)\n`);
};

const collector = async (options, { cwd, env, report, newer }) => {
  const archive = options.file === '-' ? null : posix.resolve(cwd, options.file);
  const transform = transformer(options.transforms);
  const owner = ownerOf(options);
  const chmod = options.chmod === null ? (mode) => mode : changedMode(options.chmod);
  const mtimeFor = await fixedTime(options, cwd, env, report);
  const lines = verboseLines(options.numeric);
  const linked = new Map();
  const entries = [];
  const taken = [];
  const shown = options.file === '-' ? report.note : report.out;
  const collect = ({ base, rules }, name, argument) => {
    if (excludedBy(rules, name)) return;
    const path = posix.resolve(base, name);
    let info;
    try {
      info = options.dereference ? statSync(path) : lstatSync(path);
    } catch (error) {
      report.fail(`${shownName(name)}: Cannot stat: ${reason(error)}`);
      return;
    }
    if (path === archive) {
      report.say(`${shownName(name)}: archive cannot contain itself; not dumped`);
      return;
    }
    const directory = info.isDirectory();
    const symlink = info.isSymbolicLink();
    const safe = options.absolute ? { name, removed: '' } : memberName(name);
    if (safe.removed) report.once(`Removing leading \`${safe.removed}' from member names`);
    const stored = transform(bare(safe.name), 'r');
    const mtime = mtimeFor ?? Math.floor(info.mtimeMs / 1000);
    const suffix = directory ? '/' : '';
    const entry = { path: `${bare(stored)}${stored === '/' ? '' : suffix}`, data: new Uint8Array(0), mode: chmod(info.mode & 0o7777, directory), mtime, owner, ...owner, kind: 'file' };
    if (directory) Object.assign(entry, { type: '5', kind: 'directory' });
    else if (symlink) Object.assign(entry, { type: '2', kind: 'symlink', linkpath: transform(readlinkSync(path), 's') });
    else if (info.nlink > 1 && !options.hardDereference && linked.has(info.ino)) Object.assign(entry, { type: '1', kind: 'link', linkpath: transform(linked.get(info.ino), 'h') });
    else entry.data = new Uint8Array(readFileSync(path));
    if (!directory && !symlink && info.nlink > 1) linked.set(info.ino, linked.get(info.ino) ?? safe.name);
    if (stored && (!newer || newer(safe.name, info))) {
      entries.push(entry);
      taken.push({ path, directory });
      const label = options.showTransformed ? entry.path : `${bare(name)}${name === '/' ? '' : suffix}`;
      if (options.verbose > 1) shown(`${lines(entry, label)}\n`);
      else if (options.verbose) shown(`${shownName(label)}\n`);
    }
    if (!directory || !options.recursion) return;
    const parent = bare(name) === '/' ? '' : bare(name);
    for (const child of [...readdirSync(path)].sort()) collect({ base, rules }, `${parent}/${child}`);
  };
  return { collect, entries, taken };
};

const removeTaken = (taken) => {
  for (const { path, directory } of [...taken].reverse()) {
    if (!directory) unlinkSync(path);
    else if (!readdirSync(path).length) rmdirSync(path);
  }
};

const create = async (options, context) => {
  const { cwd, report } = context;
  const appending = options.mode === 'r' || options.mode === 'u';
  if (!options.operands.some((entry) => entry.kind !== 'directory') && !appending) throw new TarUsage('Cowardly refusing to create an empty archive', 2);
  const extension = options.auto && options.file !== '-' ? SUFFIXES[options.file.split('.').pop()] : undefined;
  if (extension === 'gzip') options.gzip = true;
  else if (extension && !options.compressor) options.compressor = extension;
  if (options.compressor) throw unsupported(options.compressor);
  const { names } = resolved(options, cwd, context.stdin);
  let before = null;
  if (appending && options.file === '-') throw new TarUsage("Options '-Aru' are incompatible with '-f -'", 2);
  if (appending && options.gzip) throw new TarFatal('Cannot update compressed archives');
  if (appending && existsSync(posix.resolve(cwd, options.file))) {
    before = await readArchive(options, cwd, '', report);
    if (before.packed) throw new TarFatal('Cannot update compressed archives');
    if (before.broken) return;
  } else if (options.file !== '-' && options.file !== '/dev/null') {
    try {
      writeFileSync(posix.resolve(cwd, options.file), new Uint8Array(0));
    } catch (error) {
      const message = `${options.file}: Cannot open: ${reason(error)}`;
      if (!options.gzip) throw new TarFatal(message);
      report.note(`tar (child): ${message}\ntar (child): ${FATAL}\n`);
      throw new TarFatal('Child returned status 2');
    }
  }
  if (options.useless.length) {
    report.say('The following options were used after non-option arguments.  These options are positional and affect only arguments that follow them.  Please, rearrange them properly.');
    options.useless.forEach((one) => report.fail(`${one} has no effect`));
  }
  const times = new Map((before?.entries ?? []).map((entry) => [bare(entry.path), entry.mtime]));
  const newer = options.mode === 'u' ? (name, info) => !(times.get(bare(name)) >= Math.floor(info.mtimeMs / 1000)) : null;
  const { collect, entries, taken } = await collector(options, { ...context, newer });
  for (const { name, ...where } of names) collect(where, name);
  const added = tarOf(entries, OWNER);
  const kept = before?.entries.length ? before.bytes.subarray(0, before.entries.at(-1).end) : new Uint8Array(0);
  const tar = new Uint8Array(kept.length + added.length);
  tar.set(kept);
  tar.set(added, kept.length);
  await writeArchive(options, cwd, padRecord(tar), report);
  if (options.removeFiles) removeTaken(taken);
};

const selection = (options, { names, base, rules }) => {
  const wanted = names.map(({ name, base: from }) => ({ name, base: from, seen: false, test: patternTest({ pattern: bare(name), anchored: options.matching.anchored ?? true, wildcards: options.wildcards === true, matchSlash: options.matching.matchSlash, ignoreCase: options.matching.ignoreCase }) }));
  const pick = (path) => {
    const hit = wanted.length ? wanted.find((one) => one.test.test(bare(path))) : { base };
    if (!hit) return null;
    hit.seen = true;
    return excludedBy(rules, path) ? null : hit.base;
  };
  const missing = (report) => {
    let explained = options.wildcards !== null;
    for (const { name } of wanted.filter((one) => !one.seen)) {
      if (!explained && /[*?[]/.test(name)) {
        report.say('Pattern matching characters used in file names');
        report.say('Use --wildcards to enable pattern matching, or --no-wildcards to suppress this warning');
        explained = true;
      }
      report.fail(`${shownName(name)}: Not found in archive`);
    }
  };
  return { pick, missing };
};

const stripped = (path, count) => {
  if (!count) return path;
  const parts = path.split('/').filter(Boolean);
  return parts.length <= count ? null : `${parts.slice(count).join('/')}${path.endsWith('/') ? '/' : ''}`;
};

const topLevelOf = (options) => {
  if (options.topLevel === null) return (path) => path;
  const top = options.topLevel === true ? posix.basename(options.file).replace(/\.(tar(\.[A-Za-z0-9]+)?|t[a-z]z2?|tgz)$/, '') : options.topLevel;
  return (path) => (path.replace(/^(\.\/)+/, '').split('/')[0] === top ? path : `${top}/${path.replace(/^(\.\/)+/, '')}`);
};

const makeRoom = (options, target, shown, report, verb = 'Cannot open') => {
  const info = linkOf(target);
  if (!info) {
    mkdirSync(posix.dirname(target), { recursive: true });
    return true;
  }
  if (options.keep === 'skip') return false;
  if (options.keep || (info.isDirectory() && readdirSync(target).length)) {
    report.fail(`${shown}: ${verb}: ${info.isDirectory() && options.overwrite ? 'Is a directory' : 'File exists'}`);
    return false;
  }
  if (info.isDirectory()) rmdirSync(target);
  else if (!options.overwrite || !info.isFile()) unlinkSync(target);
  return true;
};

const extractEntry = (options, entry, { target, base, shown, linkpath }, report, later) => {
  const mask = options.permissions ? 0 : umaskSync();
  if (entry.kind === 'directory') {
    const info = linkOf(target);
    if (info && !info.isDirectory() && !infoOf(target)?.isDirectory()) unlinkSync(target);
    mkdirSync(target, { recursive: true });
    if (!info) later.push({ target, mode: entry.mode & ~mask, mtime: entry.mtime });
    return;
  }
  if (entry.kind === 'symlink') {
    if (makeRoom(options, target, shown, report, `Cannot create symlink to '${linkpath}'`)) {
      symlinkSync(linkpath, target);
      if (entry.mtime && !options.touch) setAttrSync(target, false, 'mtime', entry.mtime * 1000);
    }
    return;
  }
  if (entry.kind === 'link') {
    if (makeRoom(options, target, shown, report, `Cannot hard link to '${linkpath}'`)) linkSync(posix.resolve(base, linkpath), target);
    return;
  }
  if (entry.kind !== 'file') {
    report.fail(`${shown}: ${entry.kind} entries are not extracted in the in-page shell`);
    return;
  }
  if (!makeRoom(options, target, shown, report)) return;
  writeFileSync(target, entry.data);
  setAttrSync(target, true, 'mode', entry.mode & 0o7777 & ~mask);
  if (entry.mtime && !options.touch) setAttrSync(target, true, 'mtime', entry.mtime * 1000);
};

const extract = (options, entries, select, report) => {
  const transform = transformer(options.transforms);
  const lines = verboseLines(options.numeric);
  const placed = topLevelOf(options);
  const later = [];
  for (const entry of entries) {
    const base = select.pick(entry.path);
    if (base === null) continue;
    if (!options.absolute && entry.path.split('/').includes('..')) {
      report.fail(`${shownName(entry.path)}: Member name contains '..'`);
      continue;
    }
    const suffix = entry.path.endsWith('/') ? '/' : '';
    if (!options.absolute && entry.path.startsWith('/')) report.once("Removing leading `/' from member names");
    const moved = stripped(`${transform(bare(entry.path), 'r')}${suffix}`, options.strip);
    const label = options.showTransformed ? moved ?? entry.path : entry.path;
    if (options.verbose && moved !== null) (options.toStdout ? report.note : report.out)(`${options.verbose > 1 ? lines(entry, label) : shownName(label)}\n`);
    if (moved === null) continue;
    if (options.toStdout) {
      if (entry.kind === 'file') report.bytes(entry.data);
      continue;
    }
    const inside = options.absolute ? moved : moved.replace(/^\/+/, '');
    if (inside !== moved) report.once("Removing leading `/' from member names");
    const name = placed(inside || '.');
    const linkpath = entry.kind === 'symlink' ? transform(entry.linkpath, 's') : entry.kind === 'link' ? placed(stripped(transform(entry.linkpath, 'h'), options.strip) ?? entry.linkpath) : '';
    try {
      extractEntry(options, entry, { target: posix.resolve(base, bare(name)), base, shown: shownName(bare(name)), linkpath }, report, later);
    } catch (error) {
      report.fail(`${shownName(bare(name))}: Cannot open: ${reason(error)}`);
    }
  }
  for (const { target, mode, mtime } of later.reverse()) {
    setAttrSync(target, true, 'mode', mode);
    if (mtime && !options.touch) setAttrSync(target, true, 'mtime', mtime * 1000);
  }
  select.missing(report);
};

const list = (options, entries, select, report) => {
  const transform = options.showTransformed ? transformer(options.transforms) : (name) => name;
  const lines = verboseLines(options.numeric);
  for (const entry of entries) {
    if (select.pick(entry.path) === null) continue;
    const suffix = entry.path.endsWith('/') ? '/' : '';
    const name = options.showTransformed ? stripped(`${transform(bare(entry.path), 'r')}${suffix}`, options.strip) : entry.path;
    if (name === null) continue;
    report.out(`${options.verbose ? lines(entry, name) : shownName(name)}\n`);
  }
  select.missing(report);
};

const compare = (options, entries, select, report) => {
  let differs = false;
  const say = (name, text) => {
    differs = true;
    report.out(`${shownName(name)}: ${text}\n`);
  };
  const absent = (name, text) => {
    differs = true;
    report.say(`${shownName(name)}: Warning: ${text}: No such file or directory`);
  };
  for (const entry of entries) {
    const base = select.pick(entry.path);
    if (base === null) continue;
    if (options.verbose) report.out(`${shownName(entry.path)}\n`);
    const name = bare(entry.path);
    const path = posix.resolve(base, name.replace(/^\/+/, options.absolute ? '/' : ''));
    const info = linkOf(path);
    if (!info) absent(name, entry.kind === 'symlink' ? 'Cannot readlink' : 'Cannot stat');
    else if (entry.kind === 'symlink') {
      if (!info.isSymbolicLink() || readlinkSync(path) !== entry.linkpath) say(name, 'Symlink differs');
    } else if (entry.kind === 'file' || entry.kind === 'directory') {
      if (entry.kind === 'file' ? !info.isFile() : !info.isDirectory()) say(name, 'File type differs');
      else {
        if ((info.mode & 0o7777) !== entry.mode) say(name, 'Mode differs');
        if (entry.kind === 'file' && Math.floor(info.mtimeMs / 1000) !== entry.mtime) say(name, 'Mod time differs');
        if (entry.kind === 'file') {
          const data = new Uint8Array(readFileSync(path));
          if (data.length !== entry.data.length) say(name, 'Size differs');
          else if (!data.every((byte, at) => byte === entry.data[at])) say(name, 'Contents differ');
        }
      }
    }
  }
  select.missing(report);
  return differs ? 1 : 0;
};

const remove = async (options, cwd, { bytes, entries, packed }, select, report) => {
  if (packed) throw new TarFatal('Cannot update compressed archives');
  const kept = entries.filter((entry) => select.pick(entry.path) === null).map((entry) => bytes.subarray(entry.start, entry.end));
  const tar = new Uint8Array(kept.reduce((total, part) => total + part.length, 0) + 1024);
  let offset = 0;
  for (const part of kept) {
    tar.set(part, offset);
    offset += part.length;
  }
  await writeArchive(options, cwd, padRecord(tar), report);
  select.missing(report);
};

export async function tarCommand(argv, cwd, { stdin = () => '', env = {}, merged = false } = {}) {
  const report = reporter(merged);
  try {
    const options = parseTarArgs(argv);
    if (options.help) return { stdout: TAR_HELP, stderr: '', exitCode: 0 };
    if (!options.mode) throw new TarUsage("You must specify one of the '-Acdtrux', '--delete' or '--test-label' options", 2);
    options.file = STREAMS[options.file] ?? options.file ?? '-';
    if (options.mode === 'c' || options.mode === 'r' || options.mode === 'u') {
      await create(options, { cwd, stdin, env, report });
      return report.settle();
    }
    transformer(options.transforms);
    const read = await readArchive(options, cwd, stdin, report);
    if (read.broken) return report.settle();
    const select = selection(options, resolved(options, cwd, stdin));
    if (options.mode === 't') list(options, read.entries, select, report);
    else if (options.mode === 'x') extract(options, read.entries, select, report);
    else if (options.mode === 'delete') await remove(options, cwd, read, select, report);
    else return report.settle(compare(options, read.entries, select, report));
    return report.settle();
  } catch (error) {
    if (error instanceof TarUsage) report.note(`tar: ${error.message}\nTry 'tar --help' or 'tar --usage' for more information.\n`);
    else if (error === null || error instanceof TarFatal) report.note(`${error ? `tar: ${error.message}\n` : ''}${error ? `tar: ${FATAL}\n` : ''}`);
    else throw error;
    return report.settle(error?.exitCode ?? 2, true);
  }
}
