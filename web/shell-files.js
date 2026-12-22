import * as fs from './shims/fs.js';
import { posix } from 'gm-lib';
import { gnuQuote, quotef } from './shell-errors.js';
import { adjustMode, compileMode } from './shell-mode.js';
import { failed, parseOptions, sizeOf } from './shell-options.js';
import { MERGED_VARIABLE } from './shell-order.js';
import { GROUPS, USERS, memoryBytes } from './system-info.js';
import { infoOf, linkOf } from './shell-paths.js';

const REASONS = { ENOENT: 'No such file or directory', ENOTDIR: 'Not a directory', EISDIR: 'Is a directory', EEXIST: 'File exists', EPERM: 'Operation not permitted' };
const reason = (error) => REASONS[error?.code] ?? String(error?.message ?? error);
const hint = (name) => `Try '${name} --help' for more information.\n`;

const recorder = (ctx) => {
  const merged = ctx.env.get(MERGED_VARIABLE) === '1';
  const result = { stdout: '', stderr: '', exitCode: 0 };
  return {
    result,
    say: (text) => {
      result.stdout += text;
    },
    fail: (text) => {
      result[merged ? 'stdout' : 'stderr'] += text;
      result.exitCode = 1;
    },
  };
};

export const truncateCommand = async (args, ctx) => {
  const parsed = parseOptions('truncate', args, { short: 'cor:s:', numbers: true, long: { 'no-create': 'c', 'io-blocks': 'o', reference: 'r:', size: 's:' }, usage: 'truncate OPTION... FILE...' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  if (!parsed.has('s') && !parsed.has('r')) return failed(`truncate: you must specify either '--size' or '--reference'\n${hint('truncate')}`);
  let sign = '';
  let amount = 0;
  if (parsed.has('s')) {
    const text = parsed.get('s').trim();
    const match = /^([-+<>/%]?)(.*)$/s.exec(text);
    sign = match[1];
    amount = sizeOf(match[2]);
    if (amount === null) return failed(`truncate: Invalid number: ${gnuQuote(match[2])}\n`);
    if ((sign === '/' || sign === '%') && amount === 0) return failed('truncate: division by zero\n');
    if (parsed.has('r') && !sign) return failed(`truncate: you must specify a relative '--size' with '--reference'\n${hint('truncate')}`);
    if (parsed.has('o')) amount *= 4096;
  } else if (parsed.has('o')) return failed("truncate: '--io-blocks' was specified but '--size' was not\n" + hint('truncate'));
  if (!parsed.operands.length) return failed(`truncate: missing file operand\n${hint('truncate')}`);
  let base = null;
  if (parsed.has('r')) {
    const reference = infoOf(posix.resolve(ctx.cwd, parsed.get('r')));
    if (!reference) return failed(`truncate: cannot stat ${gnuQuote(parsed.get('r'))}: No such file or directory\n`);
    base = reference.size;
  }
  const { result, fail } = recorder(ctx);
  for (const name of parsed.operands) {
    const path = posix.resolve(ctx.cwd, name);
    const info = infoOf(path);
    if (!info && parsed.has('c')) continue;
    if (info?.isDirectory()) {
      fail(`truncate: cannot open ${gnuQuote(name)} for writing: Is a directory\n`);
      continue;
    }
    const size = base ?? info?.size ?? 0;
    const target = !parsed.has('s') ? size : { '': amount, '+': size + amount, '-': Math.max(0, size - amount), '<': Math.min(size, amount), '>': Math.max(size, amount), '/': Math.floor(size / amount) * amount, '%': Math.ceil(size / amount) * amount }[sign];
    try {
      const next = new Uint8Array(target);
      if (info) next.set(new Uint8Array(fs.readFileSync(path)).subarray(0, target));
      fs.writeFileSync(path, next);
    } catch (error) {
      fail(`truncate: cannot open ${gnuQuote(name)} for writing: ${reason(error)}\n`);
    }
  }
  return result;
};

export const installCommand = async (args, ctx) => {
  const parsed = parseOptions('install', args, { short: 'bcCdDg:m:o:psS:t:TvZ', long: { backup: 'backup::', compare: 'C', directory: 'd', group: 'g:', mode: 'm:', owner: 'o:', 'preserve-timestamps': 'p', strip: 's', suffix: 'S:', 'target-directory': 't:', 'no-target-directory': 'T', verbose: 'v' }, usage: 'install [OPTION]... [-T] SOURCE DEST' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const changes = parsed.has('m') ? compileMode(parsed.get('m')) : null;
  const mode = changes ? adjustMode(0, false, 0, changes) : 0o755;
  if (parsed.has('m') && !changes) return failed(`install: invalid mode ${gnuQuote(parsed.get('m'))}\n`);
  const { result, say, fail } = recorder(ctx);
  const names = [...parsed.operands];
  const makeAll = (name) => {
    const path = posix.resolve(ctx.cwd, name);
    const parts = name.replace(/\/+$/, '').split('/');
    for (let at = 1; at <= parts.length; at++) {
      const part = parts.slice(0, at).join('/');
      const where = posix.resolve(ctx.cwd, part || '/');
      if (infoOf(where)) continue;
      fs.mkdirSync(where, { recursive: true });
      if (parsed.has('v')) say(`install: creating directory ${gnuQuote(part)}\n`);
    }
    return path;
  };
  if (parsed.has('d')) {
    if (!names.length) return failed(`install: missing file operand\n${hint('install')}`);
    for (const name of names) {
      try {
        fs.setAttrSync(makeAll(name), true, 'mode', mode);
      } catch (error) {
        fail(`install: cannot create directory ${gnuQuote(name)}: ${reason(error)}\n`);
      }
    }
    return result;
  }
  let folder = parsed.get('t');
  if (!names.length) return failed(`install: missing file operand\n${hint('install')}`);
  if (folder === undefined && names.length === 1) return failed(`install: missing destination file operand after ${gnuQuote(names[0])}\n${hint('install')}`);
  const last = folder === undefined ? names.pop() : null;
  if (last !== null && !parsed.has('T') && (names.length > 1 || last.endsWith('/') || infoOf(posix.resolve(ctx.cwd, last))?.isDirectory())) folder = last;
  if (folder !== undefined && !infoOf(posix.resolve(ctx.cwd, folder))?.isDirectory()) {
    if (!parsed.has('D')) return failed(`install: ${parsed.has('t') ? `failed to access ${gnuQuote(folder)}: No such file or directory` : `target ${gnuQuote(folder)}: ${infoOf(posix.resolve(ctx.cwd, folder)) ? 'Not a directory' : 'No such file or directory'}`}\n`);
    makeAll(folder);
  }
  for (const name of names) {
    const source = posix.resolve(ctx.cwd, name);
    const info = infoOf(source);
    if (!info || info.isDirectory()) {
      fail(info ? `install: omitting directory ${gnuQuote(name)}\n` : `install: cannot stat ${gnuQuote(name)}: No such file or directory\n`);
      continue;
    }
    const shown = folder === undefined ? last : `${folder.replace(/(.)\/+$/, '$1')}${folder === '/' ? '' : '/'}${posix.basename(name)}`;
    const target = posix.resolve(ctx.cwd, shown);
    if (parsed.has('D') && folder === undefined && posix.dirname(shown) !== '.') makeAll(posix.dirname(shown));
    if (target === source) {
      fail(`install: ${gnuQuote(name)} and ${gnuQuote(shown)} are the same file\n`);
      continue;
    }
    try {
      const data = new Uint8Array(fs.readFileSync(source));
      if (!fs.existsSync(posix.dirname(target))) throw Object.assign(new Error('missing'), { code: 'ENOENT' });
      if (linkOf(target)) fs.unlinkSync(target);
      fs.writeFileSync(target, data);
      fs.setAttrSync(target, true, 'mode', mode);
      if (parsed.has('p')) fs.setAttrSync(target, true, 'mtime', info.mtimeMs);
      if (parsed.has('v')) say(`${gnuQuote(name)} -> ${gnuQuote(shown)}\n`);
    } catch (error) {
      fail(`install: cannot create regular file ${gnuQuote(shown)}: ${reason(error)}\n`);
    }
  }
  return result;
};

export const linkCommand = async (args, ctx) => {
  const parsed = parseOptions('link', args, { short: '', usage: 'link FILE1 FILE2' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const [from, to, extra] = parsed.operands;
  if (from === undefined) return failed(`link: missing operand\n${hint('link')}`);
  if (to === undefined) return failed(`link: missing operand after ${gnuQuote(from)}\n${hint('link')}`);
  if (extra !== undefined) return failed(`link: extra operand ${gnuQuote(extra)}\n${hint('link')}`);
  try {
    fs.linkSync(posix.resolve(ctx.cwd, from), posix.resolve(ctx.cwd, to));
    return { stdout: '', stderr: '', exitCode: 0 };
  } catch (error) {
    return failed(`link: cannot create link ${gnuQuote(to)} to ${gnuQuote(from)}: ${reason(error)}\n`);
  }
};

export const syncCommand = async (args, ctx) => {
  const parsed = parseOptions('sync', args, { short: 'df', long: { data: 'd', 'file-system': 'f' }, usage: 'sync [OPTION] [FILE]...' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const { result, fail } = recorder(ctx);
  for (const name of parsed.operands) if (!infoOf(posix.resolve(ctx.cwd, name))) fail(`sync: error opening ${gnuQuote(name)}: No such file or directory\n`);
  if (globalThis.navigator?.storage?.getDirectory) await fs.flushFs();
  return result;
};

export const ownerCommand = (name) => async (args, ctx) => {
  const group = name === 'chgrp';
  const parsed = parseOptions(name, args, { short: 'cfhvRHLP', long: { changes: 'c', silent: 'f', quiet: 'f', verbose: 'v', 'no-dereference': 'h', dereference: 'dereference', recursive: 'R', reference: 'reference:', from: 'from:', 'preserve-root': 'preserve-root', 'no-preserve-root': 'no-preserve-root' }, usage: group ? 'chgrp [OPTION]... GROUP FILE...' : 'chown [OPTION]... [OWNER][:[GROUP]] FILE...' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const names = [...parsed.operands];
  const wanted = parsed.has('reference') ? null : names.shift();
  if (wanted === undefined) return failed(`${name}: missing operand\n${hint(name)}`);
  if (!names.length) return failed(wanted === null ? `${name}: missing operand\n${hint(name)}` : `${name}: missing operand after ${gnuQuote(wanted)}\n${hint(name)}`);
  let uid = null;
  let gid = null;
  const lookup = (table, text) => table[text] ?? (/^\+?\d+$/.test(text) ? Number(text) : null);
  if (wanted === null) {
    const info = infoOf(posix.resolve(ctx.cwd, parsed.get('reference')));
    if (!info) return failed(`${name}: failed to get attributes of ${gnuQuote(parsed.get('reference'))}: No such file or directory\n`);
    uid = group ? null : info.uid;
    gid = info.gid;
  } else if (group) {
    gid = lookup(GROUPS, wanted);
    if (gid === null && wanted) return failed(`chgrp: invalid group: ${gnuQuote(wanted)}\n`);
  } else {
    const [owner, , of] = wanted.split(/([:.])(.*)/s);
    if (owner) {
      uid = lookup(USERS, owner);
      if (uid === null) return failed(`chown: invalid user: ${gnuQuote(wanted)}\n`);
    }
    if (of) {
      gid = lookup(GROUPS, of);
      if (gid === null) return failed(`chown: invalid group: ${gnuQuote(wanted)}\n`);
    }
  }
  const named = (table, id) => Object.keys(table).find((one) => table[one] === id) ?? String(id);
  const shownOwner = (one) => (group ? named(GROUPS, one.gid) : gid === null ? named(USERS, one.uid) : `${uid === null ? '' : named(USERS, one.uid)}:${named(GROUPS, one.gid)}`);
  const { result, say, fail } = recorder(ctx);
  const change = (shown, path) => {
    const info = parsed.has('h') ? linkOf(path) : infoOf(path) ?? linkOf(path);
    if (!info) {
      if (!parsed.has('f')) fail(`${name}: cannot access ${gnuQuote(shown)}: No such file or directory\n`);
      else result.exitCode = 1;
      return;
    }
    if (parsed.has('R') && info.isDirectory()) for (const child of fs.readdirSync(path)) change(`${shown.replace(/(.)\/+$/, '$1')}/${child}`, posix.join(path, child));
    const next = { uid: uid ?? info.uid, gid: gid ?? info.gid };
    const allowed = (next.uid === info.uid && info.uid === USERS.user && (next.gid === info.gid || next.gid === GROUPS.user));
    if (!allowed) {
      if (!parsed.has('f')) fail(`${name}: changing ${group ? 'group' : 'ownership'} of ${gnuQuote(shown)}: Operation not permitted\n`);
      else result.exitCode = 1;
      return;
    }
    if (next.gid !== info.gid) fs.setAttrSync(path, !parsed.has('h'), 'gid', next.gid);
    if (parsed.has('v') || (parsed.has('c') && next.gid !== info.gid)) say(next.gid === info.gid ? `${group ? 'group' : 'ownership'} of ${gnuQuote(shown)} retained as ${shownOwner(next)}\n` : `changed ${group ? 'group' : 'ownership'} of ${gnuQuote(shown)} from ${shownOwner(info)} to ${shownOwner(next)}\n`);
  };
  for (const one of names) change(one, posix.resolve(ctx.cwd, one));
  return result;
};

const human = (bytes, base) => {
  let value = bytes;
  let step = 0;
  while (value >= base) {
    value /= base;
    step++;
  }
  if (!step) return String(Math.ceil(value));
  const shown = value < 10 ? Math.ceil(value * 10) / 10 : Math.ceil(value);
  return `${value < 10 && shown < 10 ? shown.toFixed(1) : Math.ceil(shown)}${(base === 1000 ? 'kMGTPE' : 'KMGTPE')[step - 1]}`;
};

const DF_FIELDS = { source: 'Filesystem', fstype: 'Type', itotal: 'Inodes', iused: 'IUsed', iavail: 'IFree', ipcent: 'IUse%', size: '', used: 'Used', avail: 'Avail', pcent: 'Use%', file: 'File', target: 'Mounted on' };
const DF_TOTAL_INODES = 1048576;

export const dfCommand = async (args, { env, ...rest }) => {
  const ctx = { ...rest, env: new Map() };
  const parsed = parseOptions('df', args, { short: 'aB:hHiklmPTt:x:v', long: { all: 'a', 'block-size': 'B:', 'human-readable': 'h', si: 'H', inodes: 'i', local: 'l', portability: 'P', 'print-type': 'T', type: 't:', 'exclude-type': 'x:', total: 'total', sync: 'sync', 'no-sync': 'no-sync', output: 'output::' }, usage: 'df [OPTION]... [FILE]...' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const { result, fail } = recorder(ctx);
  let block = 1024;
  let shape = null;
  for (const [flag, value] of parsed.flags) {
    if (flag === 'h') shape = 1024;
    else if (flag === 'H') shape = 1000;
    else if (flag === 'k' || flag === 'm') [shape, block] = [null, flag === 'k' ? 1024 : 1048576];
    else if (flag === 'B') {
      const size = sizeOf(/^\d/.test(value) ? value : `1${value}`);
      if (!size) return failed(`df: invalid -B argument ${gnuQuote(value)}\n`);
      [shape, block] = [null, size];
    }
  }
  const shown = parsed.operands.filter((name) => {
    const known = infoOf(posix.resolve(ctx.cwd, name)) || name.startsWith('/dev');
    if (!known) fail(`df: ${quotef(name)}: No such file or directory\n`);
    return known;
  });
  const files = [...fs.listFiles()];
  const used = files.reduce((sum, path) => sum + (infoOf(path)?.size ?? 0), 0);
  const estimate = await globalThis.navigator?.storage?.estimate?.().catch(() => null);
  const total = Math.max(used, estimate?.quota ?? 10 * 1024 ** 3);
  const inodes = files.length + [...fs.listDirs()].length;
  const wanted = (parsed.has('t') ? parsed.flags.filter(([flag]) => flag === 't').some(([, one]) => one === 'tmpfs') : true) && !parsed.flags.some(([flag, one]) => flag === 'x' && one === 'tmpfs');
  if (parsed.operands.length && !shown.length) return result;
  if (!wanted) {
    fail('df: no file systems processed\n');
    return result;
  }
  const amount = (bytes) => (shape ? human(bytes, shape) : String(Math.ceil(bytes / block)));
  const percent = (part, whole) => `${whole ? Math.ceil((part / whole) * 100) : 0}%`;
  const row = (target, file) => ({ source: 'tmpfs', fstype: 'tmpfs', itotal: String(DF_TOTAL_INODES), iused: String(inodes), iavail: String(DF_TOTAL_INODES - inodes), ipcent: percent(inodes, DF_TOTAL_INODES), size: amount(total), used: amount(used), avail: amount(total - used), pcent: percent(used, total), file: file ?? '-', target });
  const names = parsed.has('output') ? (parsed.get('output') ?? Object.keys(DF_FIELDS).join(',')).split(',') : parsed.has('i') ? ['source', ...(parsed.has('T') ? ['fstype'] : []), 'itotal', 'iused', 'iavail', 'ipcent', 'target'] : ['source', ...(parsed.has('T') ? ['fstype'] : []), 'size', 'used', 'avail', 'pcent', 'target'];
  const unknown = names.find((one) => !Object.hasOwn(DF_FIELDS, one));
  if (unknown !== undefined) return failed(`df: option --output: field ${gnuQuote(unknown)} unknown\n${hint('df')}`);
  const sizeTitle = shape ? 'Size' : `${block % 1024 ** 3 === 0 ? `${block / 1024 ** 3}G` : block % 1048576 === 0 ? `${block / 1048576}M` : block % 1024 === 0 ? `${block / 1024}K` : `${block}B`}-blocks`;
  const titles = names.map((one) => (one === 'size' ? (parsed.has('P') && !shape ? `${block}-blocks` : sizeTitle) : one === 'avail' && !shape && !parsed.has('output') ? 'Available' : one === 'pcent' && parsed.has('P') ? 'Capacity' : DF_FIELDS[one]));
  const rows = (shown.length ? shown : [null]).map((name) => row('/', name));
  if (parsed.has('total')) rows.push({ ...row('-'), source: 'total', fstype: '-' });
  const cells = [titles, ...rows.map((one) => names.map((name) => one[name]))];
  const left = new Set(['source', 'fstype', 'file', 'target']);
  const least = { source: 14, fstype: 4, size: 5, used: 5, avail: 5, itotal: 5, iused: 5, iavail: 5, pcent: 4, ipcent: 4 };
  const widths = names.map((name, at) => Math.max(least[name] ?? 0, ...cells.map((line) => line[at].length)));
  result.stdout = cells.map((line) => `${line.map((cell, at) => (at === line.length - 1 && left.has(names[at]) ? cell : left.has(names[at]) ? cell.padEnd(widths[at]) : cell.padStart(widths[at]))).join(' ')}\n`).join('');
  return result;
};

export const freeCommand = async (args) => {
  const parsed = parseOptions('free', args, { short: 'bkmghwltvs:c:', long: { bytes: 'b', kibi: 'k', mebi: 'm', gibi: 'g', human: 'h', wide: 'w', total: 't', si: 'si' }, usage: 'free [options]' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const { total, used } = memoryBytes();
  const scale = parsed.has('b') ? 1 : parsed.has('m') ? 1048576 : parsed.has('g') ? 1024 ** 3 : 1024;
  const cell = (bytes) => {
    if (!parsed.has('h')) return String(Math.floor(bytes / scale));
    let value = bytes;
    let step = 0;
    while (value >= 1024) {
      value /= 1024;
      step++;
    }
    return step ? `${value < 10 ? value.toFixed(1) : Math.floor(value)}${'KMGT'[step - 1]}i` : `${value}B`;
  };
  const line = (label, values) => `${label.padEnd(8)}${values.map((value) => value.padStart(12)).join('')}\n`;
  const rows = [line('', ['total', 'used', 'free', 'shared', 'buff/cache', 'available']), line('Mem:', [total, used, total - used, 0, 0, total - used].map(cell)), line('Swap:', [0, 0, 0].map(cell))];
  if (parsed.has('t')) rows.push(line('Total:', [total, used, total - used].map(cell)));
  return { stdout: rows.join(''), stderr: '', exitCode: 0 };
};
