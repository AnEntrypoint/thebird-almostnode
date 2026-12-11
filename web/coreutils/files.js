import { posix } from '../shims/path.js';
import { errorText } from './io.js';
import { abs, complain, decode, encode, formatDate, gatherInputs, globRegex, humanSize, joinLines, parseDate, parseOrFail, readBytes, splitLines, statOf, usage } from './util.js';

const modeString = (info, link) => {
  const type = link ? 'l' : info.isDirectory() ? 'd' : '-';
  const bits = info.mode & 0o777;
  const triplet = (shift) => ((bits >> shift) & 4 ? 'r' : '-') + ((bits >> shift) & 2 ? 'w' : '-') + ((bits >> shift) & 1 ? 'x' : '-');
  return type + triplet(6) + triplet(3) + triplet(0);
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const lsDate = (ms) => {
  const d = new Date(ms);
  const now = Date.now();
  const day = String(d.getUTCDate()).padStart(2, ' ');
  if (Math.abs(now - ms) > 15552000000) return `${MONTHS[d.getUTCMonth()]} ${day}  ${d.getUTCFullYear()}`;
  return `${MONTHS[d.getUTCMonth()]} ${day} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};

const lsEntry = (ctx, full, name, o) => {
  let link = false;
  let info;
  try {
    info = ctx.fs.lstatSync(full);
    link = info.isSymbolicLink();
    if (link && !o.long) info = ctx.fs.statSync(full, { throwIfNoEntry: false }) ?? info;
  } catch {
    return null;
  }
  const isDir = info.isDirectory();
  let label = name;
  if (o.classify) label += isDir ? '/' : link ? '@' : info.mode & 0o111 ? '*' : '';
  else if (o.slash && isDir) label += '/';
  return { name, label, info, link, isDir, full, target: link ? ctx.fs.readlinkSync(full) : null };
};

const lsLine = (entry, o, widths) => {
  if (!o.long) return (o.inode ? '0 ' : '') + entry.label;
  const size = o.human ? humanSize(entry.info.size) : String(entry.info.size);
  const shown = entry.link ? `${entry.label} -> ${entry.target}` : entry.label;
  return `${modeString(entry.info, entry.link)} ${String(entry.info.nlink ?? 1).padStart(widths.nlink)} user user ${size.padStart(widths.size)} ${lsDate(entry.info.mtimeMs)} ${shown}`;
};

const sortEntries = (entries, o) => {
  const cmp = (a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  if (o.sortSize) entries.sort((a, b) => b.info.size - a.info.size || cmp(a, b));
  else if (o.sortTime) entries.sort((a, b) => b.info.mtimeMs - a.info.mtimeMs || cmp(a, b));
  else if (!o.unsorted) entries.sort(cmp);
  if (o.reverse) entries.reverse();
  return entries;
};

const widthsOf = (entries, o) => ({
  nlink: Math.max(1, ...entries.map((e) => String(e.info.nlink ?? 1).length)),
  size: Math.max(1, ...entries.map((e) => (o.human ? humanSize(e.info.size) : String(e.info.size)).length)),
});

const emitEntries = (ctx, entries, o, withTotal) => {
  const widths = widthsOf(entries, o);
  if (o.long && withTotal) ctx.stdout(`total ${entries.reduce((sum, e) => sum + Math.ceil(e.info.size / 4096) * 4, 0)}\n`);
  for (const entry of entries) ctx.stdout(lsLine(entry, o, widths) + '\n');
};

const listDir = (ctx, dir, shown, o, header, status) => {
  let names;
  try {
    names = ctx.fs.readdirSync(dir);
  } catch (error) {
    ctx.stderr(`ls: cannot access '${shown}': ${errorText(error)}\n`);
    status.code = 2;
    return;
  }
  if (header) ctx.stdout(`${shown}:\n`);
  const all = o.all ? ['.', '..', ...names] : names.filter((name) => o.almost ? true : !name.startsWith('.'));
  const entries = all.map((name) => lsEntry(ctx, posix.join(dir, name), name, o)).filter(Boolean);
  sortEntries(entries, o);
  emitEntries(ctx, entries, o, true);
  if (o.recursive) {
    for (const entry of entries) {
      if (entry.isDir && !entry.link && entry.name !== '.' && entry.name !== '..') {
        ctx.stdout('\n');
        listDir(ctx, entry.full, shown.endsWith('/') ? shown + entry.name : `${shown}/${entry.name}`, o, true, status);
      }
    }
  }
};

const ls = (ctx) => {
  const parsed = parseOrFail(ctx, 'ls', { flags: 'aAlh1RdFpitrSUCxfgGLqk', long: { '--all': 'a', '--almost-all': 'A', '--human-readable': 'h', '--recursive': 'R', '--directory': 'd', '--classify': 'F', '--reverse': 'r', '--color': 'G', '--group-directories-first': 'U' } });
  if (!parsed) return 2;
  const { opts } = parsed;
  const o = {
    all: Boolean(opts.a),
    almost: Boolean(opts.A),
    long: Boolean(opts.l || opts.g),
    human: Boolean(opts.h),
    recursive: Boolean(opts.R),
    classify: Boolean(opts.F),
    slash: Boolean(opts.p),
    inode: Boolean(opts.i),
    sortTime: Boolean(opts.t),
    sortSize: Boolean(opts.S),
    reverse: Boolean(opts.r),
    unsorted: Boolean(opts.U || opts.f),
  };
  if (opts.f) o.all = true;
  const targets = parsed.rest.length ? parsed.rest : ['.'];
  const status = { code: 0 };
  const files = [];
  const dirs = [];
  for (const target of targets) {
    const full = abs(ctx, target);
    const entry = lsEntry(ctx, full, target, o);
    if (!entry) {
      ctx.stderr(`ls: cannot access '${target}': No such file or directory\n`);
      status.code = 2;
      continue;
    }
    if (entry.isDir && !opts.d && !(entry.link && o.long)) dirs.push({ target, full });
    else files.push(entry);
  }
  sortEntries(files, o);
  if (files.length) emitEntries(ctx, files, o, false);
  dirs.sort((a, b) => (o.unsorted ? 0 : a.target < b.target ? -1 : a.target > b.target ? 1 : 0));
  dirs.forEach((dir, idx) => {
    if (idx > 0 || files.length) ctx.stdout('\n');
    listDir(ctx, dir.full, dir.target, o, targets.length > 1 || o.recursive, status);
  });
  return status.code;
};

const catFormat = (text, o, state) => {
  const lines = text.split('\n');
  const trailing = lines.at(-1) === '';
  if (trailing) lines.pop();
  const out = [];
  for (const raw of lines) {
    let line = raw;
    if (o.squeeze) {
      const blank = line === '';
      if (blank && state.prevBlank) continue;
      state.prevBlank = blank;
    }
    if (o.tabs) line = line.replace(/\t/g, '^I');
    if (o.nonprint) line = line.replace(/[\x00-\x08\x0b-\x1f]/g, (ch) => '^' + String.fromCharCode(ch.charCodeAt(0) + 64));
    if (o.number || (o.numberNonblank && line !== '')) line = String(++state.n).padStart(6) + '\t' + line;
    if (o.ends) line += '$';
    out.push(line);
  }
  return out.join('\n') + (trailing || out.length ? '\n' : '');
};

const cat = (ctx) => {
  const parsed = parseOrFail(ctx, 'cat', { flags: 'nbsETAvu', long: { '--number': 'n', '--squeeze-blank': 's', '--show-ends': 'E', '--show-all': 'A' } });
  if (!parsed) return 2;
  const { opts, rest } = parsed;
  const o = { number: opts.n && !opts.b, numberNonblank: opts.b, squeeze: opts.s, ends: opts.E || opts.A, tabs: opts.T || opts.A, nonprint: opts.A || opts.v };
  const plain = !Object.values(o).some(Boolean);
  const files = rest.length ? rest : ['-'];
  const state = { n: 0, prevBlank: false };
  let status = 0;
  for (const file of files) {
    let text;
    if (file === '-') text = ctx.stdin;
    else {
      try {
        if (statOf(ctx, file)?.isDirectory()) {
          ctx.stderr(`cat: ${file}: Is a directory\n`);
          status = 1;
          continue;
        }
        text = decode(readBytes(ctx, file));
      } catch (error) {
        complain(ctx, 'cat', file, error);
        status = 1;
        continue;
      }
    }
    ctx.stdout(plain ? text : catFormat(text, o, state));
  }
  return status;
};

const countArg = (value, name, ctx) => {
  const m = /^([+-]?)(\d+)([bkKmMG]?)$/.exec(String(value));
  if (!m) {
    ctx.stderr(`${name}: invalid number of lines: '${value}'\n`);
    return null;
  }
  const mult = { '': 1, b: 512, k: 1024, K: 1024, m: 1048576, M: 1048576, G: 1073741824 }[m[3]];
  return { sign: m[1], n: Number(m[2]) * mult };
};

const headTail = (name) => (ctx) => {
  const parsed = parseOrFail(ctx, name, { flags: 'qvzf', args: 'nc', numeric: 'n', long: { '--lines': 'n:', '--bytes': 'c:', '--quiet': 'q', '--silent': 'q', '--verbose': 'v', '--follow': 'f' } });
  if (!parsed) return 2;
  const { opts, rest } = parsed;
  const byBytes = opts.c !== undefined;
  const spec = countArg(byBytes ? opts.c : opts.n ?? '10', name, ctx);
  if (!spec) return 1;
  const { inputs, status } = gatherInputs(ctx, name, rest);
  const showHeader = opts.v || (inputs.length > 1 && !opts.q);
  inputs.forEach((input, idx) => {
    if (showHeader) ctx.stdout(`${idx > 0 ? '\n' : ''}==> ${input.name === '-' ? 'standard input' : input.name} <==\n`);
    if (byBytes) {
      const bytes = encode(input.text);
      let part;
      if (name === 'head') part = spec.sign === '-' ? bytes.slice(0, Math.max(0, bytes.length - spec.n)) : bytes.slice(0, spec.n);
      else part = spec.sign === '+' ? bytes.slice(Math.max(0, spec.n - 1)) : bytes.slice(Math.max(0, bytes.length - spec.n));
      ctx.stdout(decode(part));
      return;
    }
    const lines = splitLines(input.text);
    const endsWithNewline = input.text === '' || input.text.endsWith('\n');
    let part;
    if (name === 'head') part = spec.sign === '-' ? lines.slice(0, Math.max(0, lines.length - spec.n)) : lines.slice(0, spec.n);
    else part = spec.sign === '+' ? lines.slice(Math.max(0, spec.n - 1)) : spec.n === 0 ? [] : lines.slice(-spec.n);
    const out = joinLines(part);
    ctx.stdout(!endsWithNewline && part.length && part.at(-1) === lines.at(-1) ? out.slice(0, -1) : out);
  });
  return status;
};

const wc = (ctx) => {
  const parsed = parseOrFail(ctx, 'wc', { flags: 'lwcmL', long: { '--lines': 'l', '--words': 'w', '--bytes': 'c', '--chars': 'm', '--max-line-length': 'L' } });
  if (!parsed) return 2;
  const { opts, rest } = parsed;
  const any = opts.l || opts.w || opts.c || opts.m || opts.L;
  const show = any ? opts : { l: true, w: true, c: true };
  const { inputs, status } = gatherInputs(ctx, 'wc', rest);
  const rows = inputs.map((input) => {
    const text = input.text;
    const bytes = encode(text).length;
    return {
      name: rest.length ? input.name : '',
      l: (text.match(/\n/g) ?? []).length,
      w: (text.match(/\S+/g) ?? []).length,
      c: bytes,
      m: [...text].length,
      L: Math.max(0, ...text.split('\n').map((line) => [...line.replace(/\t/g, '        ')].length)),
    };
  });
  const keys = ['l', 'w', 'm', 'c', 'L'].filter((k) => show[k]);
  const total = { name: 'total', ...Object.fromEntries(['l', 'w', 'c', 'm'].map((k) => [k, rows.reduce((s, r) => s + r[k], 0)])), L: Math.max(0, ...rows.map((r) => r.L)) };
  const all = rows.length > 1 ? [...rows, total] : rows;
  const width = keys.length === 1 && all.length === 1 ? 0 : rest.length ? String(Math.max(...all.map((r) => r.c))).length : 7;
  for (const row of all) ctx.stdout(keys.map((k) => String(row[k]).padStart(width)).join(' ') + (row.name ? ' ' + row.name : '') + '\n');
  return status;
};

const mkdir = (ctx) => {
  const parsed = parseOrFail(ctx, 'mkdir', { flags: 'pv', args: 'm', long: { '--parents': 'p', '--verbose': 'v', '--mode': 'm:' } });
  if (!parsed) return 2;
  if (!parsed.rest.length) return usage(ctx, 'mkdir', 'missing operand');
  let status = 0;
  for (const dir of parsed.rest) {
    try {
      const full = abs(ctx, dir);
      if (parsed.opts.p) {
        const existed = ctx.fs.existsSync(full);
        ctx.fs.mkdirSync(full, { recursive: true });
        if (parsed.opts.v && !existed) ctx.stdout(`mkdir: created directory '${dir}'\n`);
      } else {
        ctx.fs.mkdirSync(full);
        if (parsed.opts.v) ctx.stdout(`mkdir: created directory '${dir}'\n`);
      }
      if (parsed.opts.m) ctx.fs.setAttrSync(full, true, 'mode', parseInt(parsed.opts.m, 8));
    } catch (error) {
      ctx.stderr(`mkdir: cannot create directory '${dir}': ${errorText(error)}\n`);
      status = 1;
    }
  }
  return status;
};

const rm = (ctx) => {
  const parsed = parseOrFail(ctx, 'rm', { flags: 'rRfvidI', long: { '--recursive': 'r', '--force': 'f', '--verbose': 'v', '--dir': 'd', '--no-preserve-root': 'P', '--preserve-root': 'Q' } });
  if (!parsed) return 2;
  const { opts, rest } = parsed;
  if (!rest.length && !opts.f) return usage(ctx, 'rm', 'missing operand');
  const recursive = opts.r || opts.R;
  let status = 0;
  for (const target of rest) {
    const full = abs(ctx, target);
    if (full === '/') {
      ctx.stderr("rm: it is dangerous to operate recursively on '/'\n");
      status = 1;
      continue;
    }
    const info = statOf(ctx, target, false);
    if (!info) {
      if (!opts.f) {
        ctx.stderr(`rm: cannot remove '${target}': No such file or directory\n`);
        status = 1;
      }
      continue;
    }
    if (info.isDirectory() && !info.isSymbolicLink() && !recursive) {
      if (opts.d) {
        try {
          ctx.fs.rmSync(full);
          if (opts.v) ctx.stdout(`removed directory '${target}'\n`);
        } catch (error) {
          ctx.stderr(`rm: cannot remove '${target}': ${errorText(error)}\n`);
          status = 1;
        }
      } else {
        ctx.stderr(`rm: cannot remove '${target}': Is a directory\n`);
        status = 1;
      }
      continue;
    }
    try {
      ctx.fs.rmSync(full, { recursive: true, force: true });
      if (opts.v) ctx.stdout(`removed '${target}'\n`);
    } catch (error) {
      ctx.stderr(`rm: cannot remove '${target}': ${errorText(error)}\n`);
      status = 1;
    }
  }
  return status;
};

const rmdir = (ctx) => {
  const parsed = parseOrFail(ctx, 'rmdir', { flags: 'pv', long: { '--parents': 'p', '--verbose': 'v' } });
  if (!parsed) return 2;
  let status = 0;
  for (const dir of parsed.rest) {
    let current = abs(ctx, dir);
    for (;;) {
      const info = statOf(ctx, current);
      if (!info) {
        ctx.stderr(`rmdir: failed to remove '${dir}': No such file or directory\n`);
        status = 1;
        break;
      }
      if (!info.isDirectory()) {
        ctx.stderr(`rmdir: failed to remove '${dir}': Not a directory\n`);
        status = 1;
        break;
      }
      if (ctx.fs.readdirSync(current).length) {
        ctx.stderr(`rmdir: failed to remove '${dir}': Directory not empty\n`);
        status = 1;
        break;
      }
      ctx.fs.rmSync(current);
      if (parsed.opts.v) ctx.stdout(`rmdir: removing directory, '${dir}'\n`);
      if (!parsed.opts.p) break;
      current = posix.dirname(current);
      if (current === '/' || current === '.') break;
    }
  }
  return status;
};

const copyTree = (ctx, from, to, o, log) => {
  const info = ctx.fs.lstatSync(from);
  if (info.isSymbolicLink()) {
    if (o.force) ctx.fs.rmSync(to, { force: true });
    ctx.fs.symlinkSync(ctx.fs.readlinkSync(from), to);
    return;
  }
  if (info.isDirectory()) {
    ctx.fs.mkdirSync(to, { recursive: true });
    for (const name of ctx.fs.readdirSync(from)) copyTree(ctx, posix.join(from, name), posix.join(to, name), o, log);
    if (o.preserve) ctx.fs.setAttrSync(to, true, 'mode', info.mode & 0o7777);
    return;
  }
  ctx.fs.writeFileSync(to, ctx.fs.readFileSync(from));
  if (o.preserve) {
    ctx.fs.setAttrSync(to, true, 'mode', info.mode & 0o7777);
    ctx.fs.setAttrSync(to, true, 'mtime', info.mtimeMs);
  } else if (info.mode & 0o111) ctx.fs.setAttrSync(to, true, 'mode', info.mode & 0o7777);
  log(from, to);
};

const transfer = (name, mover) => (ctx) => {
  const parsed = parseOrFail(ctx, name, { flags: 'rRafvnpuTiHLP', args: 't', long: { '--recursive': 'r', '--force': 'f', '--verbose': 'v', '--no-clobber': 'n', '--archive': 'a', '--preserve': 'p', '--update': 'u', '--target-directory': 't:', '--no-target-directory': 'T' } });
  if (!parsed) return 2;
  const { opts } = parsed;
  let sources = parsed.rest;
  let dest;
  if (opts.t) dest = opts.t;
  else {
    if (sources.length < 2) return usage(ctx, name, sources.length ? `missing destination file operand after '${sources[0]}'` : 'missing file operand');
    dest = sources.at(-1);
    sources = sources.slice(0, -1);
  }
  const destFull = abs(ctx, dest);
  const destInfo = statOf(ctx, dest);
  const destIsDir = Boolean(destInfo?.isDirectory()) && !opts.T;
  if (sources.length > 1 && !destIsDir) {
    ctx.stderr(`${name}: target '${dest}' is not a directory\n`);
    return 1;
  }
  const o = { force: opts.f, preserve: opts.p || opts.a };
  const recursive = opts.r || opts.R || opts.a;
  let status = 0;
  for (const source of sources) {
    const from = abs(ctx, source);
    const info = statOf(ctx, source, false);
    if (!info) {
      ctx.stderr(`${name}: cannot stat '${source}': No such file or directory\n`);
      status = 1;
      continue;
    }
    const to = destIsDir ? posix.join(destFull, posix.basename(from)) : destFull;
    if (to === from) {
      ctx.stderr(`${name}: '${source}' and '${dest}' are the same file\n`);
      status = 1;
      continue;
    }
    if (opts.n && ctx.fs.existsSync(to)) continue;
    if (opts.u) {
      const existing = statOf(ctx, to);
      if (existing && existing.mtimeMs >= info.mtimeMs) continue;
    }
    try {
      status = Math.max(status, mover(ctx, { from, to, source, dest, info, recursive, opts, o }));
    } catch (error) {
      ctx.stderr(`${name}: cannot ${name === 'cp' ? 'create regular file' : 'move'} '${destIsDir ? posix.join(dest, posix.basename(source)) : dest}': ${errorText(error)}\n`);
      status = 1;
    }
  }
  return status;
};

const shortPath = (ctx, path) => (path.startsWith(ctx.cwd + '/') ? path.slice(ctx.cwd.length + 1) : path);

const cp = transfer('cp', (ctx, { from, to, source, info, recursive, opts, o }) => {
  if (info.isDirectory() && !info.isSymbolicLink() && !recursive) {
    ctx.stderr(`cp: -r not specified; omitting directory '${source}'\n`);
    return 1;
  }
  if (info.isDirectory() && (to === from || to.startsWith(from + '/'))) {
    ctx.stderr(`cp: cannot copy a directory, '${source}', into itself, '${to}'\n`);
    return 1;
  }
  copyTree(ctx, from, to, o, (a, b) => {
    if (opts.v) ctx.stdout(`'${shortPath(ctx, a)}' -> '${shortPath(ctx, b)}'\n`);
  });
  return 0;
});

const mv = transfer('mv', (ctx, { from, to, source, dest, opts }) => {
  const existing = statOf(ctx, to, false);
  if (existing?.isDirectory() && !statOf(ctx, from, false).isDirectory()) {
    ctx.stderr(`mv: cannot overwrite directory '${dest}' with non-directory\n`);
    return 1;
  }
  if (existing && !existing.isDirectory()) ctx.fs.rmSync(to, { force: true });
  if (existing?.isDirectory()) ctx.fs.rmSync(to, { recursive: true, force: true });
  ctx.fs.renameSync(from, to);
  if (opts.v) ctx.stdout(`renamed '${source}' -> '${dest}'\n`);
  return 0;
});

const ln = (ctx) => {
  const parsed = parseOrFail(ctx, 'ln', { flags: 'sfnvT', long: { '--symbolic': 's', '--force': 'f', '--verbose': 'v' } });
  if (!parsed) return 2;
  const { opts, rest } = parsed;
  if (rest.length < 1) return usage(ctx, 'ln', 'missing file operand');
  const target = rest[0];
  let link = rest[1] ?? posix.basename(target);
  let full = abs(ctx, link);
  if (statOf(ctx, link)?.isDirectory() && !opts.T) full = posix.join(full, posix.basename(target));
  try {
    if (opts.f) ctx.fs.rmSync(full, { force: true });
    if (opts.s) ctx.fs.symlinkSync(target, full);
    else ctx.fs.linkSync(abs(ctx, target), full);
    if (opts.v) ctx.stdout(`'${link}' -> '${target}'\n`);
    return 0;
  } catch (error) {
    ctx.stderr(`ln: failed to create ${opts.s ? 'symbolic' : 'hard'} link '${link}': ${errorText(error)}\n`);
    return 1;
  }
};

const touch = (ctx) => {
  const parsed = parseOrFail(ctx, 'touch', { flags: 'camh', args: 'drt', long: { '--no-create': 'c', '--date': 'd:', '--reference': 'r:' } });
  if (!parsed) return 2;
  const { opts, rest } = parsed;
  if (!rest.length) return usage(ctx, 'touch', 'missing file operand');
  let when = Date.now();
  if (opts.t) {
    const m = /^(?:(\d{2})?(\d{2}))?(\d{2})(\d{2})(\d{2})(\d{2})(?:\.(\d{2}))?$/.exec(opts.t);
    if (!m) return usage(ctx, 'touch', `invalid date format '${opts.t}'`);
    const year = m[2] === undefined ? new Date().getUTCFullYear() : Number(`${m[1] ?? (Number(m[2]) < 69 ? '20' : '19')}${m[2]}`);
    when = Date.UTC(year, Number(m[3]) - 1, Number(m[4]), Number(m[5]), Number(m[6]), Number(m[7] ?? 0));
  }
  if (opts.d) {
    const parsedDate = parseDate(opts.d);
    if (!parsedDate) return usage(ctx, 'touch', `invalid date format '${opts.d}'`);
    when = parsedDate.getTime();
  }
  if (opts.r) {
    const ref = statOf(ctx, opts.r);
    if (!ref) {
      ctx.stderr(`touch: failed to get attributes of '${opts.r}': No such file or directory\n`);
      return 1;
    }
    when = ref.mtimeMs;
  }
  let status = 0;
  for (const file of rest) {
    const full = abs(ctx, file);
    try {
      if (!ctx.fs.existsSync(full) && !statOf(ctx, file, false)) {
        if (opts.c) continue;
        ctx.fs.writeFileSync(full, '');
      }
      if (opts.d || opts.r || opts.t || ctx.fs.existsSync(full)) ctx.fs.setAttrSync(full, true, 'mtime', when);
    } catch (error) {
      ctx.stderr(`touch: cannot touch '${file}': ${errorText(error)}\n`);
      status = 1;
    }
  }
  return status;
};

const applyMode = (spec, current, isDir) => {
  if (/^[0-7]+$/.test(spec)) return parseInt(spec, 8);
  let mode = current & 0o7777;
  for (const clause of spec.split(',')) {
    const m = /^([ugoa]*)([-+=])([rwxXst]*|[ugo])$/.exec(clause);
    if (!m) return null;
    let who = m[1] || 'a';
    if (who.includes('a')) who = 'ugo';
    let bits = 0;
    for (const ch of m[3]) {
      if (ch === 'r') bits |= 4;
      else if (ch === 'w') bits |= 2;
      else if (ch === 'x') bits |= 1;
      else if (ch === 'X' && (isDir || mode & 0o111)) bits |= 1;
      else if ('ugo'.includes(ch)) bits |= (mode >> { u: 6, g: 3, o: 0 }[ch]) & 7;
    }
    for (const w of who) {
      const shift = { u: 6, g: 3, o: 0 }[w];
      if (m[2] === '+') mode |= bits << shift;
      else if (m[2] === '-') mode &= ~(bits << shift);
      else mode = (mode & ~(7 << shift)) | (bits << shift);
    }
  }
  return mode;
};

const chmod = (ctx) => {
  const parsed = parseOrFail(ctx, 'chmod', { flags: 'Rvcf' });
  if (!parsed) return 2;
  const [spec, ...files] = parsed.rest;
  if (!spec || !files.length) return usage(ctx, 'chmod', 'missing operand');
  let status = 0;
  const apply = (path, display) => {
    const info = statOf(ctx, display);
    if (!info) {
      if (!parsed.opts.f) ctx.stderr(`chmod: cannot access '${display}': No such file or directory\n`);
      status = 1;
      return;
    }
    const mode = applyMode(spec, info.mode, info.isDirectory());
    if (mode === null) {
      status = usage(ctx, 'chmod', `invalid mode: '${spec}'`);
      return;
    }
    ctx.fs.setAttrSync(path, true, 'mode', mode);
    if (parsed.opts.R && info.isDirectory()) for (const name of ctx.fs.readdirSync(path)) apply(posix.join(path, name), posix.join(display, name));
  };
  for (const file of files) apply(abs(ctx, file), file);
  return status;
};

const stat = (ctx) => {
  const parsed = parseOrFail(ctx, 'stat', { flags: 'Lf', args: 'c', long: { '--format': 'c:', '--dereference': 'L' } });
  if (!parsed) return 2;
  let status = 0;
  for (const file of parsed.rest) {
    const info = statOf(ctx, file, Boolean(parsed.opts.L));
    if (!info) {
      ctx.stderr(`stat: cannot statx '${file}': No such file or directory\n`);
      status = 1;
      continue;
    }
    const link = info.isSymbolicLink();
    const kind = link ? 'symbolic link' : info.isDirectory() ? 'directory' : info.size === 0 ? 'regular empty file' : 'regular file';
    const octal = (info.mode & 0o7777).toString(8).padStart(4, '0');
    const iso = (ms) => formatDate(new Date(ms), '%Y-%m-%d %H:%M:%S.%N +0000');
    if (parsed.opts.c) {
      ctx.stdout(parsed.opts.c.replace(/%([a-zA-Z%])/g, (all, ch) => ({
        n: file, N: link ? `'${file}' -> '${ctx.fs.readlinkSync(abs(ctx, file))}'` : `'${file}'`, s: String(info.size), a: octal.replace(/^0/, ''), A: modeString(info, link), F: kind, U: 'user', G: 'user', u: String(info.uid), g: String(info.gid), y: iso(info.mtimeMs), Y: String(Math.floor(info.mtimeMs / 1000)), x: iso(info.atimeMs), X: String(Math.floor(info.atimeMs / 1000)), z: iso(info.ctimeMs), Z: String(Math.floor(info.ctimeMs / 1000)), i: '0', h: String(info.nlink), b: String(Math.ceil(info.size / 512)), B: '512', '%': '%', f: (info.mode).toString(16),
      }[ch] ?? all)) + '\n');
      continue;
    }
    ctx.stdout(`  File: ${file}${link ? ` -> ${ctx.fs.readlinkSync(abs(ctx, file))}` : ''}\n  Size: ${String(info.size).padEnd(10)}\tBlocks: ${String(Math.ceil(info.size / 512)).padEnd(10)} IO Block: 4096   ${kind}\nDevice: 0h/0d\tInode: 0          Links: ${info.nlink}\nAccess: (${octal}/${modeString(info, link)})  Uid: ( ${String(info.uid).padStart(4)}/    user)   Gid: ( ${String(info.gid).padStart(4)}/    user)\nAccess: ${iso(info.atimeMs)}\nModify: ${iso(info.mtimeMs)}\nChange: ${iso(info.ctimeMs)}\n Birth: -\n`);
  }
  return status;
};

const du = (ctx) => {
  const parsed = parseOrFail(ctx, 'du', { flags: 'shackbmx', args: 'd', long: { '--summarize': 's', '--human-readable': 'h', '--all': 'a', '--total': 'c', '--max-depth': 'd:', '--bytes': 'b' } });
  if (!parsed) return 2;
  const { opts } = parsed;
  const targets = parsed.rest.length ? parsed.rest : ['.'];
  const maxDepth = opts.s ? 0 : opts.d !== undefined ? Number(opts.d) : Infinity;
  const fmt = (bytes) => {
    if (opts.b) return String(bytes);
    const kb = Math.ceil(bytes / 4096) * 4;
    if (opts.h) return humanSize(Math.ceil(bytes / 4096) * 4096);
    if (opts.m) return String(Math.max(1, Math.ceil(kb / 1024)));
    return String(kb);
  };
  let status = 0;
  let grand = 0;
  const walk = (full, shown, depth) => {
    const info = statOf(ctx, full, false);
    if (!info) {
      ctx.stderr(`du: cannot access '${shown}': No such file or directory\n`);
      status = 1;
      return 0;
    }
    let size = info.isDirectory() ? 0 : info.size;
    if (info.isDirectory() && !info.isSymbolicLink()) {
      for (const name of ctx.fs.readdirSync(abs(ctx, full))) size += walk(posix.join(full, name), posix.join(shown, name), depth + 1);
      if (depth <= maxDepth) ctx.stdout(`${fmt(size)}\t${shown}\n`);
    } else if (opts.a && depth <= maxDepth) ctx.stdout(`${fmt(size)}\t${shown}\n`);
    return size;
  };
  for (const target of targets) grand += walk(target, target, 0);
  if (opts.c) ctx.stdout(`${fmt(grand)}\ttotal\n`);
  return status;
};

const df = async (ctx) => {
  const parsed = parseOrFail(ctx, 'df', { flags: 'hkTPi', long: { '--human-readable': 'h' } });
  if (!parsed) return 2;
  let total = 4 * 1024 * 1024 * 1024;
  let used = 0;
  try {
    const estimate = await globalThis.navigator?.storage?.estimate?.();
    if (estimate?.quota) {
      total = estimate.quota;
      used = estimate.usage ?? 0;
    }
  } catch {
    used = 0;
  }
  const avail = Math.max(0, total - used);
  const pct = Math.min(100, Math.ceil((used / total) * 100));
  const cell = (n) => (parsed.opts.h ? humanSize(n) : String(Math.floor(n / 1024)));
  ctx.stdout(`Filesystem      ${parsed.opts.h ? 'Size' : '1K-blocks'}      Used Available Use% Mounted on\nopfs        ${cell(total).padStart(10)} ${cell(used).padStart(9)} ${cell(avail).padStart(9)} ${String(pct).padStart(3)}% /\n`);
  return 0;
};

const basename = (ctx) => {
  const parsed = parseOrFail(ctx, 'basename', { flags: 'az', args: 's', long: { '--multiple': 'a', '--suffix': 's:', '--zero': 'z' } });
  if (!parsed) return 2;
  let { rest } = parsed;
  if (!rest.length) return usage(ctx, 'basename', 'missing operand');
  let suffix = parsed.opts.s ?? '';
  let names = rest;
  if (!parsed.opts.a && !parsed.opts.s) {
    names = [rest[0]];
    suffix = rest[1] ?? '';
  }
  const end = parsed.opts.z ? '\0' : '\n';
  for (const name of names) {
    let base = name === '/' ? '/' : posix.basename(name.replace(/\/+$/, '') || '/');
    if (suffix && base !== suffix && base.endsWith(suffix)) base = base.slice(0, -suffix.length);
    ctx.stdout(base + end);
  }
  return 0;
};

const dirname = (ctx) => {
  const parsed = parseOrFail(ctx, 'dirname', { flags: 'z' });
  if (!parsed) return 2;
  if (!parsed.rest.length) return usage(ctx, 'dirname', 'missing operand');
  for (const name of parsed.rest) ctx.stdout((name.replace(/\/+$/, '') === '' && name.startsWith('/') ? '/' : posix.dirname(name.replace(/\/+$/, ''))) + (parsed.opts.z ? '\0' : '\n'));
  return 0;
};

const realpath = (ctx) => {
  const parsed = parseOrFail(ctx, 'realpath', { flags: 'emsqLP', args: '', long: { '--canonicalize-missing': 'm', '--canonicalize-existing': 'e', '--no-symlinks': 's', '--quiet': 'q' } });
  if (!parsed) return 2;
  let status = 0;
  for (const file of parsed.rest) {
    const full = abs(ctx, file);
    try {
      ctx.stdout((parsed.opts.s ? full : ctx.fs.realpathSync(full)) + '\n');
    } catch (error) {
      if (parsed.opts.m || (!parsed.opts.e && ctx.fs.existsSync(posix.dirname(full)))) ctx.stdout(full + '\n');
      else {
        if (!parsed.opts.q) ctx.stderr(`realpath: ${file}: ${errorText(error)}\n`);
        status = 1;
      }
    }
  }
  return status;
};

const readlink = (ctx) => {
  const parsed = parseOrFail(ctx, 'readlink', { flags: 'fenmqsv', long: { '--canonicalize': 'f' } });
  if (!parsed) return 2;
  let status = 0;
  for (const file of parsed.rest) {
    const full = abs(ctx, file);
    try {
      if (parsed.opts.f || parsed.opts.e || parsed.opts.m) ctx.stdout(ctx.fs.realpathSync(full) + '\n');
      else ctx.stdout(ctx.fs.readlinkSync(full) + '\n');
    } catch {
      if (parsed.opts.m || (parsed.opts.f && ctx.fs.existsSync(posix.dirname(full)))) ctx.stdout(full + '\n');
      else status = 1;
    }
  }
  return status;
};

const mktemp = (ctx) => {
  const parsed = parseOrFail(ctx, 'mktemp', { flags: 'dqtu', args: 'p', long: { '--directory': 'd', '--tmpdir': 'p:', '--suffix': 'S:', '--dry-run': 'u' } });
  if (!parsed) return 2;
  const tmpdir = parsed.opts.p ?? ctx.env.TMPDIR ?? '/tmp';
  let template = parsed.rest[0] ?? 'tmp.XXXXXXXXXX';
  const suffix = parsed.opts.S ?? '';
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const fill = (text) => text.replace(/X+$/, (xs) => Array.from({ length: xs.length }, () => chars[Math.floor(Math.random() * chars.length)]).join(''));
  if (!/X{3,}$/.test(template) && !parsed.rest[0]) template = 'tmp.XXXXXXXXXX';
  const base = parsed.rest[0] && !parsed.opts.p && !parsed.opts.t && posix.dirname(template) !== '.' ? '' : tmpdir;
  const path = abs(ctx, posix.join(base, fill(template) + suffix));
  try {
    ctx.fs.mkdirSync(posix.dirname(path), { recursive: true });
    if (parsed.opts.u) {
      ctx.stdout(path + '\n');
      return 0;
    }
    if (parsed.opts.d) ctx.fs.mkdirSync(path);
    else ctx.fs.writeFileSync(path, '', { flag: 'wx' });
    ctx.stdout(path + '\n');
    return 0;
  } catch (error) {
    ctx.stderr(`mktemp: failed to create ${parsed.opts.d ? 'directory' : 'file'} via template '${template}': ${errorText(error)}\n`);
    return 1;
  }
};

const tee = (ctx) => {
  const parsed = parseOrFail(ctx, 'tee', { flags: 'ai', long: { '--append': 'a' } });
  if (!parsed) return 2;
  const text = ctx.stdin;
  let status = 0;
  for (const file of parsed.rest) {
    if (file === '/dev/null') continue;
    try {
      if (parsed.opts.a) ctx.fs.appendFileSync(abs(ctx, file), text);
      else ctx.fs.writeFileSync(abs(ctx, file), text);
    } catch (error) {
      complain(ctx, 'tee', file, error);
      status = 1;
    }
  }
  ctx.stdout(text);
  return status;
};

const parseSize = (spec) => {
  const m = /^([+-]?)(\d+)([cwbkKMGT]?)$/.exec(spec);
  if (!m) return null;
  const unit = { '': 512, c: 1, w: 2, b: 512, k: 1024, K: 1024, M: 1048576, G: 1073741824, T: 1099511627776 }[m[3]];
  return { sign: m[1], n: Number(m[2]), unit };
};

const FIND_PRIMARIES = new Set(['-name', '-iname', '-path', '-ipath', '-wholename', '-regex', '-iregex', '-type', '-size', '-mtime', '-mmin', '-atime', '-ctime', '-newer', '-empty', '-perm', '-user', '-group', '-maxdepth', '-mindepth', '-depth', '-prune', '-print', '-print0', '-exec', '-execdir', '-ok', '-delete', '-ls', '-quit', '-true', '-false', '-readable', '-writable', '-executable', '-links', '-samefile', '-lname', '-xdev', '-mount', '-follow', '-daystart', '-noleaf']);

const parseFind = (args) => {
  let pos = 0;
  const global = { maxdepth: Infinity, mindepth: 0, depth: false, hasAction: false };
  const parseOr = () => {
    let left = parseAnd();
    while (args[pos] === '-o' || args[pos] === '-or') {
      pos++;
      left = { t: 'or', l: left, r: parseAnd() };
    }
    return left;
  };
  const parseAnd = () => {
    let left = parseNot();
    while (pos < args.length && args[pos] !== '-o' && args[pos] !== '-or' && args[pos] !== ')') {
      if (args[pos] === '-a' || args[pos] === '-and') pos++;
      left = { t: 'and', l: left, r: parseNot() };
    }
    return left;
  };
  const parseNot = () => {
    if (args[pos] === '!' || args[pos] === '-not') {
      pos++;
      return { t: 'not', e: parseNot() };
    }
    return parsePrimary();
  };
  const parsePrimary = () => {
    const tok = args[pos++];
    if (tok === '(') {
      const e = parseOr();
      if (args[pos] !== ')') throw new Error("missing closing ')'");
      pos++;
      return e;
    }
    if (!FIND_PRIMARIES.has(tok)) throw new Error(`unknown predicate '${tok}'`);
    if (tok === '-maxdepth' || tok === '-mindepth') {
      global[tok.slice(1)] = Number(args[pos++]);
      return { t: 'true' };
    }
    if (tok === '-depth') {
      global.depth = true;
      return { t: 'true' };
    }
    if (['-xdev', '-mount', '-follow', '-daystart', '-noleaf'].includes(tok)) return { t: 'true' };
    if (tok === '-exec' || tok === '-execdir' || tok === '-ok') {
      const cmd = [];
      while (pos < args.length && args[pos] !== ';' && !(args[pos] === '+' && args[pos - 1] === '{}')) cmd.push(args[pos++]);
      const batch = args[pos] === '+';
      pos++;
      global.hasAction = true;
      return { t: 'exec', cmd, batch };
    }
    if (['-print', '-print0', '-ls', '-delete'].includes(tok)) global.hasAction = true;
    if (['-prune', '-print', '-print0', '-empty', '-delete', '-ls', '-quit', '-true', '-false', '-readable', '-writable', '-executable'].includes(tok)) return { t: tok.slice(1) };
    const value = args[pos++];
    if (value === undefined) throw new Error(`missing argument to '${tok}'`);
    return { t: tok.slice(1), value };
  };
  const tree = args.length ? parseOr() : { t: 'true' };
  if (pos < args.length) throw new Error(`paren mismatch near '${args[pos]}'`);
  return { tree, global };
};

const find = async (ctx) => {
  const args = ctx.argv.slice();
  const paths = [];
  while (args.length && !args[0].startsWith('-') && args[0] !== '!' && args[0] !== '(') paths.push(args.shift());
  if (args[0] === '-H' || args[0] === '-L' || args[0] === '-P') args.shift();
  let parsed;
  try {
    parsed = parseFind(args);
  } catch (error) {
    ctx.stderr(`find: ${error.message}\n`);
    return 1;
  }
  const { tree, global } = parsed;
  const starts = paths.length ? paths : ['.'];
  let status = 0;
  const batches = new Map();
  let quit = false;
  const sizeTest = (info, spec) => {
    const s = parseSize(spec);
    if (!s) return false;
    const units = Math.ceil(info.size / s.unit);
    return s.sign === '+' ? units > s.n : s.sign === '-' ? units < s.n : units === s.n;
  };
  const timeTest = (ms, spec, perMin) => {
    const m = /^([+-]?)(\d+)$/.exec(spec);
    if (!m) return false;
    const span = perMin ? 60000 : 86400000;
    const age = Math.floor((Date.now() - ms) / span);
    const n = Number(m[2]);
    return m[1] === '+' ? age > n : m[1] === '-' ? age < n : age === n;
  };
  const evaluate = async (node, entry) => {
    switch (node.t) {
      case 'true': return true;
      case 'false': return false;
      case 'and': return (await evaluate(node.l, entry)) && (await evaluate(node.r, entry));
      case 'or': return (await evaluate(node.l, entry)) || (await evaluate(node.r, entry));
      case 'not': return !(await evaluate(node.e, entry));
      case 'name': return globRegex(node.value).test(posix.basename(entry.shown) || entry.shown);
      case 'iname': return new RegExp(globRegex(node.value).source, 'is').test(posix.basename(entry.shown) || entry.shown);
      case 'path':
      case 'wholename': return globRegex(node.value).test(entry.shown);
      case 'ipath': return new RegExp(globRegex(node.value).source, 'is').test(entry.shown);
      case 'regex': return new RegExp(`^(?:${node.value})$`).test(entry.shown);
      case 'iregex': return new RegExp(`^(?:${node.value})$`, 'i').test(entry.shown);
      case 'type': return node.value.split(',').some((v) => (v === 'f' ? entry.info.isFile() && !entry.link : v === 'd' ? entry.info.isDirectory() && !entry.link : v === 'l' ? entry.link : false));
      case 'size': return sizeTest(entry.info, node.value);
      case 'mtime': return timeTest(entry.info.mtimeMs, node.value, false);
      case 'mmin': return timeTest(entry.info.mtimeMs, node.value, true);
      case 'atime': return timeTest(entry.info.atimeMs, node.value, false);
      case 'ctime': return timeTest(entry.info.ctimeMs, node.value, false);
      case 'newer': {
        const ref = statOf(ctx, node.value);
        return Boolean(ref) && entry.info.mtimeMs > ref.mtimeMs;
      }
      case 'empty': return entry.info.isDirectory() ? ctx.fs.readdirSync(entry.full).length === 0 : entry.info.size === 0;
      case 'perm': {
        const want = parseInt(node.value.replace(/^[-/]/, ''), 8);
        const have = entry.info.mode & 0o7777;
        return node.value.startsWith('-') ? (have & want) === want : node.value.startsWith('/') ? (have & want) !== 0 : have === want;
      }
      case 'user':
      case 'group': return node.value === 'user' || node.value === '1000';
      case 'links': return entry.info.nlink === Number(node.value);
      case 'readable':
      case 'writable': return true;
      case 'executable': return entry.info.isDirectory() || (entry.info.mode & 0o111) !== 0;
      case 'prune':
        entry.prune = true;
        return true;
      case 'print':
        ctx.stdout(entry.shown + '\n');
        return true;
      case 'print0':
        ctx.stdout(entry.shown + '\0');
        return true;
      case 'ls':
        ctx.stdout(`${String(0).padStart(7)} ${String(Math.ceil(entry.info.size / 1024)).padStart(4)} ${modeString(entry.info, entry.link)} ${String(entry.info.nlink).padStart(3)} user user ${String(entry.info.size).padStart(8)} ${lsDate(entry.info.mtimeMs)} ${entry.shown}\n`);
        return true;
      case 'delete':
        try {
          ctx.fs.rmSync(entry.full, { recursive: entry.info.isDirectory() });
        } catch (error) {
          ctx.stderr(`find: cannot delete '${entry.shown}': ${errorText(error)}\n`);
          status = 1;
        }
        return true;
      case 'quit':
        quit = true;
        return true;
      case 'exec': {
        if (node.batch) {
          const list = batches.get(node) ?? [];
          list.push(entry.shown);
          batches.set(node, list);
          return true;
        }
        const argv = node.cmd.map((word) => word.split('{}').join(entry.shown));
        const code = await ctx.exec(argv);
        return code === 0;
      }
      default: return false;
    }
  };
  const visit = async (full, shown, depth) => {
    if (quit) return;
    let info;
    let link = false;
    try {
      info = ctx.fs.lstatSync(full);
      link = info.isSymbolicLink();
      if (link) info = ctx.fs.statSync(full, { throwIfNoEntry: false }) ?? info;
    } catch {
      ctx.stderr(`find: '${shown}': No such file or directory\n`);
      status = 1;
      return;
    }
    const entry = { full, shown, info, link, prune: false };
    const isDir = info.isDirectory() && !link;
    const inRange = depth >= global.mindepth && depth <= global.maxdepth;
    const process = async () => {
      if (!inRange) return;
      const matched = await evaluate(tree, entry);
      if (matched && !global.hasAction) ctx.stdout(shown + '\n');
    };
    if (!global.depth) await process();
    if (isDir && !entry.prune && depth < global.maxdepth) {
      let names = [];
      try {
        names = ctx.fs.readdirSync(full);
      } catch (error) {
        ctx.stderr(`find: '${shown}': ${errorText(error)}\n`);
        status = 1;
      }
      for (const name of names) {
        await visit(posix.join(full, name), shown === '/' ? '/' + name : shown.endsWith('/') ? shown + name : `${shown}/${name}`, depth + 1);
        if (quit) break;
      }
    }
    if (global.depth) await process();
  };
  for (const start of starts) await visit(abs(ctx, start), start, 0);
  for (const [node, list] of batches) {
    const argv = [];
    for (const word of node.cmd) {
      if (word === '{}') argv.push(...list);
      else argv.push(word);
    }
    if (list.length && (await ctx.exec(argv)) !== 0) status = 1;
  }
  return status;
};

const splitXargsInput = (text, o) => {
  if (o.nul) return text.split('\0').filter((x, i, a) => x !== '' || i < a.length - 1).filter((x) => x !== '');
  if (o.delim !== undefined) return text.split(o.delim).filter((x, i, a) => !(i === a.length - 1 && x === ''));
  const items = [];
  let cur = '';
  let started = false;
  let quote = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === quote) quote = null;
      else cur += c;
    } else if (c === '"' || c === "'") {
      quote = c;
      started = true;
    } else if (c === '\\' && i + 1 < text.length) {
      cur += text[++i];
      started = true;
    } else if (/\s/.test(c)) {
      if (started || cur) items.push(cur);
      cur = '';
      started = false;
    } else {
      cur += c;
      started = true;
    }
  }
  if (started || cur) items.push(cur);
  return items;
};

const xargs = async (ctx) => {
  const parsed = parseOrFail(ctx, 'xargs', { flags: '0rtpx', args: 'nIdLPEsiI', permute: false, long: { '--null': '0', '--no-run-if-empty': 'r', '--max-args': 'n:', '--replace': 'I:', '--delimiter': 'd:', '--max-procs': 'P:', '--verbose': 't' } });
  if (!parsed) return 2;
  const { opts } = parsed;
  const base = parsed.rest.length ? parsed.rest : ['echo'];
  let delim;
  if (opts.d !== undefined) delim = opts.d.replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\0/g, '\0');
  const items = splitXargsInput(ctx.stdin, { nul: opts[0], delim });
  if (!items.length && opts.r) return 0;
  const replace = opts.I ?? (opts.i ? '{}' : null);
  let status = 0;
  const run = async (argv) => {
    if (opts.t) ctx.stderr(argv.join(' ') + '\n');
    const code = await ctx.exec(argv, { stdin: '' });
    if (code === 255) status = 124;
    else if (code !== 0 && status === 0) status = code >= 1 && code <= 125 ? 123 : code;
  };
  if (replace) {
    const lines = delim === undefined && !opts[0] ? splitLines(ctx.stdin).map((l) => l.trim()).filter(Boolean) : items;
    for (const item of lines) await run(base.map((word) => word.split(replace).join(item)));
    return status;
  }
  const size = opts.n ? Number(opts.n) : opts.L ? Number(opts.L) : Infinity;
  if (!items.length) {
    await run(base);
    return status;
  }
  for (let i = 0; i < items.length; i += size === Infinity ? items.length : size) await run([...base, ...items.slice(i, i + (size === Infinity ? items.length : size))]);
  return status;
};

const file = (ctx) => {
  let status = 0;
  for (const target of ctx.argv.filter((a) => !a.startsWith('-'))) {
    const info = statOf(ctx, target);
    if (!info) {
      ctx.stdout(`${target}: cannot open (No such file or directory)\n`);
      status = 1;
      continue;
    }
    if (info.isDirectory()) {
      ctx.stdout(`${target}: directory\n`);
      continue;
    }
    const bytes = readBytes(ctx, target);
    const head = decode(bytes.slice(0, 512));
    let kind = 'data';
    if (bytes.length === 0) kind = 'empty';
    else if (head.startsWith('#!')) kind = `${head.split('\n')[0].includes('node') ? 'Node.js script' : 'script'}, ASCII text executable`;
    else if (bytes[0] === 0x89 && bytes[1] === 0x50) kind = 'PNG image data';
    else if (bytes[0] === 0xff && bytes[1] === 0xd8) kind = 'JPEG image data';
    else if (head.startsWith('%PDF')) kind = 'PDF document';
    else if (bytes[0] === 0x50 && bytes[1] === 0x4b) kind = 'Zip archive data';
    else if (bytes[0] === 0x1f && bytes[1] === 0x8b) kind = 'gzip compressed data';
    else if (!bytes.slice(0, 512).includes(0)) kind = /^[\s\S]*[^\x00-\x7f]/.test(head) ? 'Unicode text, UTF-8 text' : 'ASCII text';
    ctx.stdout(`${target}: ${kind}\n`);
  }
  return status;
};

const tree = (ctx) => {
  const parsed = parseOrFail(ctx, 'tree', { flags: 'adL', args: 'L', permute: true });
  if (!parsed) return 2;
  const root = parsed.rest[0] ?? '.';
  const maxDepth = parsed.opts.L ? Number(parsed.opts.L) : Infinity;
  let dirs = 0;
  let files = 0;
  ctx.stdout(root + '\n');
  const walk = (full, prefix, depth) => {
    if (depth >= maxDepth) return;
    const names = ctx.fs.readdirSync(full).filter((n) => parsed.opts.a || !n.startsWith('.'));
    names.forEach((name, idx) => {
      const last = idx === names.length - 1;
      const child = posix.join(full, name);
      const info = statOf(ctx, child, false);
      const isDir = info?.isDirectory();
      if (parsed.opts.d && !isDir) return;
      ctx.stdout(`${prefix}${last ? '└── ' : '├── '}${name}\n`);
      if (isDir) {
        dirs++;
        walk(child, prefix + (last ? '    ' : '│   '), depth + 1);
      } else files++;
    });
  };
  try {
    walk(abs(ctx, root), '', 0);
  } catch (error) {
    complain(ctx, 'tree', root, error);
    return 2;
  }
  ctx.stdout(`\n${dirs} director${dirs === 1 ? 'y' : 'ies'}${parsed.opts.d ? '' : `, ${files} file${files === 1 ? '' : 's'}`}\n`);
  return 0;
};

export const fileCommands = { ls, dir: ls, cat, head: headTail('head'), tail: headTail('tail'), wc, mkdir, rm, rmdir, cp, mv, ln, touch, chmod, stat, du, df, basename, dirname, realpath, readlink, mktemp, tee, find, xargs, file, tree };
