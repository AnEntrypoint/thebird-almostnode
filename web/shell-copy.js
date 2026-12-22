import { posix } from 'gm-lib';
import { backupName, backupPlan, chosenFrom } from './shell-backup.js';
import { fileBytes } from './shell-bytes.js';
import { gnuQuote, quotef } from './shell-errors.js';
import { failed, parseOptions } from './shell-options.js';
import { beneath, childrenOf, codeOf, lastPart, look, millis, MISSING, reasonOf } from './shell-paths.js';
import { asker, hintFor, reporter } from './shell-report.js';
import { umaskSync } from './shims/fs.js';

const PRESERVABLE = ['mode', 'timestamps', 'ownership', 'links', 'context', 'xattr', 'all'];
const UPDATES = [['all'], ['none'], ['older']];
const MODE_BITS = 0o7777;
const PERMISSIONS = 0o777;

const singles = (names) => names.map((name) => [name]);
const inside = (folder, path) => path === folder || path.startsWith(folder === '/' ? '/' : `${folder}/`);
const stripped = (name) => name.replace(/(.)\/+$/, '$1');

const destinations = async (name, parsed, ctx) => {
  const { operands, has, get } = parsed;
  const refuse = (message) => ({ failure: failed(`${name}: ${message}\n${hintFor(name)}\n`) });
  if (!operands.length) return refuse('missing file operand');
  if (has('t')) {
    if (has('T')) return { failure: failed(`${name}: cannot combine --target-directory (-t) and --no-target-directory (-T)\n`) };
    const { info, reason } = await look(ctx, get('t'));
    return info?.isDirectory ? { sources: operands, folder: get('t') } : { failure: failed(`${name}: target directory ${gnuQuote(get('t'))}: ${info ? 'Not a directory' : reason}\n`) };
  }
  if (operands.length === 1) return refuse(`missing destination file operand after ${gnuQuote(operands[0])}`);
  if (has('T')) return operands.length > 2 ? refuse(`extra operand ${gnuQuote(operands[2])}`) : { sources: [operands[0]], single: operands[1] };
  const last = operands.at(-1);
  const { info, reason } = await look(ctx, last);
  if (info?.isDirectory) return { sources: operands.slice(0, -1), folder: last };
  return operands.length > 2 ? { failure: failed(`${name}: target ${gnuQuote(last)}: ${info ? 'Not a directory' : reason}\n`) } : { sources: [operands[0]], single: last };
};

const overwriting = (name, parsed) => {
  let [clobber, asks] = ['all', false];
  for (const [flag, value] of parsed.flags) {
    if (flag === 'f' && name === 'mv') [clobber, asks] = ['all', false];
    else if (flag === 'i') [clobber, asks] = [clobber === 'never' ? 'all' : clobber, true];
    else if (flag === 'n') [clobber, asks] = ['never', false];
    else if (flag === 'u') {
      const { chosen, failure } = value === null ? { chosen: 'older' } : chosenFrom(name, value, '--update', UPDATES);
      if (failure) return { failure };
      if (clobber !== 'never') clobber = chosen;
    }
  }
  return { clobber, asks };
};

const prepared = async (name, parsed, ctx) => {
  const backup = backupPlan(name, parsed, ctx);
  if (backup.failure) return backup;
  const plan = overwriting(name, parsed);
  if (plan.failure) return plan;
  const targets = await destinations(name, parsed, ctx);
  if (targets.failure) return targets;
  const report = reporter(name, ctx);
  return { ...plan, ...targets, backup, report, ask: asker(name, ctx, report), made: new Map() };
};

const keepsOld = async (job, name, source, target, targetName, ctx) => {
  if (job.clobber === 'none') return true;
  if (job.clobber === 'never') {
    if (name === 'mv') job.report.error(`not replacing ${gnuQuote(targetName)}`);
    return true;
  }
  if (job.clobber === 'older' && !source.isDirectory && millis(target) >= millis(source)) return true;
  if (!job.asks || (name === 'cp' && target.isDirectory)) return false;
  if (job.ask(`overwrite ${gnuQuote(targetName)}? `)) return false;
  job.report.fail();
  return true;
};

const sameFile = async (ctx, one, two) => one === two || (await ctx.fs.realpath(one).catch(() => one)) === (await ctx.fs.realpath(two).catch(() => two));

const preserved = (parsed) => {
  const kept = new Set();
  const every = ['mode', 'timestamps', 'ownership', 'links'];
  for (const [flag, value] of parsed.flags) {
    if (flag === 'a') every.forEach((one) => kept.add(one));
    else if (flag === 'd') kept.add('links');
    else if (flag === 'p' || flag === 'preserve') {
      for (const given of value === null ? ['mode', 'timestamps', 'ownership'] : value.split(',')) {
        const { chosen, failure } = chosenFrom('cp', given, '--preserve', singles(PRESERVABLE));
        if (failure) return { failure };
        for (const one of chosen === 'all' ? every : [chosen]) kept.add(one);
      }
    } else if (flag === 'no-preserve') {
      for (const given of value.split(',')) {
        const { chosen, failure } = chosenFrom('cp', given, '--no-preserve', singles(PRESERVABLE));
        if (failure) return { failure };
        for (const one of chosen === 'all' ? every : [chosen]) kept.delete(one);
      }
    }
  }
  return { kept };
};

const CP = {
  short: 'abdfHilLnprst:uvxPRS:TZ',
  long: { archive: 'a', 'attributes-only': 'attributes-only', backup: 'b::', 'copy-contents': 'copy-contents', debug: 'v', dereference: 'L', force: 'f', interactive: 'i', link: 'l', 'no-clobber': 'n', 'no-dereference': 'P', 'no-preserve': 'no-preserve:', 'no-target-directory': 'T', 'one-file-system': 'x', parents: 'parents', path: 'parents', preserve: 'preserve::', recursive: 'r', 'remove-destination': 'remove-destination', sparse: 'sparse:', reflink: 'reflink::', 'strip-trailing-slashes': 'strip', suffix: 'S:', 'symbolic-link': 's', 'target-directory': 't:', update: 'u::', verbose: 'v' },
  usage: 'cp [OPTION]... [-T] SOURCE DEST\n  or:  cp [OPTION]... SOURCE... DIRECTORY\n  or:  cp [OPTION]... -t DIRECTORY SOURCE...',
};

export const cpCommand = async (args, ctx) => {
  const parsed = parseOptions('cp', args, CP);
  if (parsed.help ?? parsed.failure) return parsed.help ?? parsed.failure;
  const { flags, has, get } = parsed;
  if (has('sparse')) {
    const { failure } = chosenFrom('cp', get('sparse'), '--sparse', singles(['never', 'auto', 'always']));
    if (failure) return failure;
  }
  if (get('reflink')) {
    const { failure } = chosenFrom('cp', get('reflink'), '--reflink', singles(['auto', 'always', 'never']));
    if (failure) return failure;
  }
  if (has('l') && has('s')) return failed(`cp: cannot make both hard and symbolic links\n${hintFor('cp')}\n`);
  const { kept, failure } = preserved(parsed);
  if (failure) return failure;
  const job = await prepared('cp', parsed, ctx);
  if (job.failure) return job.failure;
  const { report, backup } = job;
  const recursive = has('r') || has('R') || has('a');
  const chosen = flags.filter(([flag]) => 'adHLP'.includes(flag)).map(([flag]) => ('ad'.includes(flag) ? 'P' : flag)).at(-1);
  const follows = chosen ?? (recursive && !has('l') ? 'P' : 'L');
  const dropped = has('no-preserve') && /mode|all/.test(get('no-preserve'));
  const umask = umaskSync();
  const linked = new Map();
  const refuse = (message) => {
    report.error(message);
    return false;
  };
  const say = (from, to, old) => {
    if (has('v')) report.out(`${gnuQuote(from)} -> ${gnuQuote(to)}${old ? ` (backup: ${gnuQuote(old)})` : ''}\n`);
  };
  const finish = async (path, info, fresh) => {
    if (kept.has('mode')) await ctx.fs.chmod(path, info.mode & MODE_BITS);
    else if (fresh) await ctx.fs.chmod(path, (dropped ? (info.isDirectory ? 0o777 : 0o666) : info.mode & PERMISSIONS) & ~umask);
    if (kept.has('timestamps')) await ctx.fs.utimes(path, info.atime ?? info.mtime, info.mtime);
  };
  const parentTrouble = async (name) => {
    if (/.\/$/.test(name)) return 'Not a directory';
    const { info, reason } = await look(ctx, posix.dirname(name));
    return info ? (info.isDirectory ? null : 'Not a directory') : reason;
  };

  const copy = async (from, to, { top = false, chain = [] } = {}) => {
    const { path: source, info, reason } = await look(ctx, from, { follow: follows === 'L' || (follows === 'H' && top) });
    if (!info) return refuse(`cannot stat ${gnuQuote(from)}: ${reason}`);
    if (info.isDirectory && !recursive) return refuse(`-r not specified; omitting directory ${gnuQuote(from)}`);
    const linking = has('s') || has('l');
    const lookAt = info.isDirectory || info.isSymbolicLink || linking || backup.control !== 'none' || has('remove-destination');
    const old = await look(ctx, to, { follow: !lookAt });
    const target = old.path;
    if (!old.info && old.reason !== MISSING && !/.\/$/.test(to)) return refuse(`cannot stat ${gnuQuote(to)}: ${old.reason}`);
    let there = old.info;
    let backedUp = null;
    if (top && job.made.get(source) === target) {
      report.note(`cp: warning: source ${info.isDirectory ? 'directory' : 'file'} ${gnuQuote(from)} specified more than once\n`);
      return true;
    }
    if (there) {
      const same = info.isSymbolicLink || there.isSymbolicLink ? source === target : await sameFile(ctx, source, target);
      const twin = !same && !info.isDirectory && info.ino && info.ino === there.ino && (info.nlink ?? 1) > 1;
      if (twin && has('l')) return true;
      if ((same && !info.isDirectory && !(has('remove-destination') && source !== target)) || (twin && !has('remove-destination') && backup.control === 'none')) return refuse(`${gnuQuote(from)} and ${gnuQuote(to)} are the same file`);
      if (!info.isDirectory && (await keepsOld(job, 'cp', info, there, to, ctx))) return true;
      if (there.isDirectory && !info.isDirectory) return refuse(`cannot overwrite directory ${gnuQuote(to)} with non-directory`);
      if (!info.isDirectory && backup.control !== 'numbered' && [...job.made.values()].includes(target)) return refuse(`will not overwrite just-created ${gnuQuote(to)} with ${gnuQuote(from)}`);
      if (info.isDirectory && !there.isDirectory && !(there.isSymbolicLink && (await look(ctx, to)).info?.isDirectory)) return refuse(`cannot overwrite non-directory ${gnuQuote(to)} with directory ${gnuQuote(from)}`);
      if (!info.isDirectory && backup.control !== 'none') {
        const saved = await backupName(backup, target, to, ctx);
        await ctx.fs.mv(target, saved.path);
        [there, backedUp] = [null, saved.shown];
      } else if (!info.isDirectory && (has('remove-destination') || info.isSymbolicLink || (linking && has('f')))) {
        await ctx.fs.rm(target, { force: true });
        if (has('v') && !linking) report.out(`removed ${gnuQuote(to)}\n`);
        there = null;
      }
    }
    if (top) job.made.set(source, target);

    if (info.isDirectory) {
      if (chain.includes(source) && follows === 'L') return refuse(`cannot copy cyclic symbolic link ${gnuQuote(from)}`);
      if (job.folders?.has(source)) return refuse(`cannot copy a directory, ${gnuQuote(job.within)}, into itself, ${gnuQuote(job.into)}`);
      if (top && inside(source, target)) Object.assign(job, { folders: new Set([target]), within: from, into: to });
      if (!there) {
        const lost = await parentTrouble(stripped(to));
        if (lost) return refuse(`cannot create directory ${gnuQuote(to)}: ${lost}`);
        try {
          await ctx.fs.mkdir(target);
        } catch (error) {
          return refuse(`cannot create directory ${gnuQuote(to)}: ${reasonOf(error)}`);
        }
        say(from, to);
      }
      let whole = true;
      for (const child of await childrenOf(ctx, source)) {
        if (ctx.signal?.aborted) return false;
        if (!(await copy(beneath(from, child), beneath(to, child), { chain: [...chain, source] }))) whole = false;
      }
      await finish(target, info, !there);
      return whole;
    }

    const lost = there ? null : await parentTrouble(to);
    if (has('s')) {
      if (!from.startsWith('/') && posix.dirname(target) !== posix.normalize(ctx.cwd)) return refuse(`${quotef(to)}: can make relative symbolic links only in current directory`);
      if (there || lost) return refuse(`cannot create symbolic link ${gnuQuote(to)} to ${gnuQuote(from)}: ${lost ?? 'File exists'}`);
      await ctx.fs.symlink(from, target);
      say(from, to, backedUp);
      return true;
    }
    if (has('l')) {
      if (there || lost) return refuse(`cannot create hard link ${gnuQuote(to)} to ${gnuQuote(from)}: ${lost ?? 'File exists'}`);
      if (info.isSymbolicLink) await ctx.fs.symlink(await ctx.fs.readlink(source), target);
      else await ctx.fs.link(await ctx.fs.realpath(source).catch(() => source), target);
      say(from, to, backedUp);
      return true;
    }
    if (info.isSymbolicLink) {
      if (lost) return refuse(`cannot create symbolic link ${gnuQuote(to)}: ${lost}`);
      await ctx.fs.symlink(await ctx.fs.readlink(source), target);
      if (kept.has('timestamps')) await ctx.fs.lutimes(target, info.atime ?? info.mtime, info.mtime);
      say(from, to, backedUp);
      return true;
    }
    if (!there) {
      if (lost) return refuse(`cannot create regular file ${gnuQuote(to)}: ${lost}`);
      if (await ctx.fs.lstat(target).catch(() => null)) return refuse(`not writing through dangling symlink ${gnuQuote(to)}`);
    }
    const original = kept.has('links') && (info.nlink ?? 1) > 1 ? linked.get(info.ino) : null;
    try {
      if (original) {
        if (there) await ctx.fs.rm(target, { force: true });
        await ctx.fs.link(original, target);
        say(from, to, backedUp);
        return true;
      }
      const read = has('attributes-only') ? { bytes: new Uint8Array(0) } : await fileBytes(source, ctx);
      if (read.error) return refuse(`cannot open ${gnuQuote(from)} for reading: ${read.error}`);
      if (!has('attributes-only') || !there) await ctx.fs.writeFile(target, read.bytes);
    } catch (error) {
      return refuse(`cannot create regular file ${gnuQuote(to)}: ${reasonOf(error)}`);
    }
    if (kept.has('links') && (info.nlink ?? 1) > 1) linked.set(info.ino, target);
    say(from, to, backedUp);
    if (there?.isFile !== false) await finish(target, info, !there).catch((error) => (codeOf(error) === 'ENOENT' ? null : Promise.reject(error)));
    return true;
  };

  const makeParents = async (folder, from) => {
    const parts = posix.dirname(stripped(from)).split('/').filter(Boolean);
    for (let at = 1; at <= parts.length; at++) {
      const part = `${from.startsWith('/') ? '/' : ''}${parts.slice(0, at).join('/')}`;
      const to = beneath(folder, parts.slice(0, at).join('/'));
      const { path, info, reason } = await look(ctx, to);
      if (info?.isDirectory) continue;
      if (info) return refuse(`${gnuQuote(to)} exists but is not a directory`);
      if (reason !== MISSING) return refuse(`cannot make directory ${gnuQuote(to)}: ${reason}`);
      const { info: model, reason: trouble } = await look(ctx, part);
      if (!model) return refuse(`failed to get attributes of ${gnuQuote(part)}: ${trouble}`);
      await ctx.fs.mkdir(path);
      await finish(path, model, true);
      if (has('v')) report.out(`${part} -> ${to}\n`);
    }
    return true;
  };

  for (const given of job.sources) {
    const from = has('strip') ? stripped(given) : given;
    if (job.single !== undefined) await copy(from, job.single, { top: true });
    else if (has('parents')) {
      if (await makeParents(job.folder, from)) await copy(from, beneath(job.folder, stripped(from).replace(/^\/+/, '')), { top: true });
    } else await copy(from, beneath(job.folder, lastPart(from).replace(/^(?:\.\.|\/)$/, '.')), { top: true });
  }
  return report.done(job.asks ? {} : { internalStdinConsumed: 0 });
};

const MV = {
  short: 'bfint:uvS:TZ',
  long: { backup: 'b::', debug: 'v', force: 'f', interactive: 'i', 'no-clobber': 'n', 'no-copy': 'no-copy', 'no-target-directory': 'T', 'strip-trailing-slashes': 'strip', suffix: 'S:', 'target-directory': 't:', update: 'u::', verbose: 'v' },
  usage: 'mv [OPTION]... [-T] SOURCE DEST\n  or:  mv [OPTION]... SOURCE... DIRECTORY\n  or:  mv [OPTION]... -t DIRECTORY SOURCE...',
};

export const mvCommand = async (args, ctx) => {
  const parsed = parseOptions('mv', args, MV);
  if (parsed.help ?? parsed.failure) return parsed.help ?? parsed.failure;
  const { has } = parsed;
  if (has('b') && has('n')) return failed(`mv: options --backup and --no-clobber are mutually exclusive\n${hintFor('mv')}\n`);
  const job = await prepared('mv', parsed, ctx);
  if (job.failure) return job.failure;
  const { report, backup } = job;
  const refuse = (message) => report.error(message);
  const move = async (from, to) => {
    const { path: source, info, reason } = await look(ctx, from, { follow: false });
    if (!info) return refuse(`cannot stat ${gnuQuote(from)}: ${reason}`);
    const lost = (why) => refuse(`cannot move ${gnuQuote(from)} to ${gnuQuote(to)}: ${why}`);
    const old = await look(ctx, info.isDirectory ? stripped(to) : to, { follow: false });
    if (old.reason === 'File name too long') return refuse(`cannot stat ${gnuQuote(to)}: ${old.reason}`);
    const target = old.path;
    let there = old.info;
    let backedUp = null;
    if (['.', '..'].includes(lastPart(from))) return lost('Device or resource busy');
    if (there) {
      if (source === target) {
        return info.isDirectory ? refuse(`cannot move ${gnuQuote(from)} to a subdirectory of itself, ${gnuQuote(beneath(to, lastPart(from)))}`) : refuse(`${gnuQuote(from)} and ${gnuQuote(to)} are the same file`);
      }
      if (await keepsOld(job, 'mv', info, there, to, ctx)) return null;
      if (backup.control === 'none') {
        if (there.isDirectory && !info.isDirectory) return refuse(`cannot overwrite directory ${gnuQuote(to)} with non-directory`);
        if (info.isDirectory && !there.isDirectory) return refuse(`cannot overwrite non-directory ${gnuQuote(to)} with directory ${gnuQuote(from)}`);
        if ([...job.made.values()].includes(target) && !info.isDirectory) return refuse(`will not overwrite just-created ${gnuQuote(to)} with ${gnuQuote(from)}`);
        if (there.isDirectory && !inside(source, target)) {
          if ((await ctx.fs.readdir(target)).length) return refuse(`cannot overwrite ${gnuQuote(to)}: Directory not empty`);
          await ctx.fs.rm(target, { recursive: true });
        }
      } else {
        const saved = await backupName(backup, target, to, ctx);
        await ctx.fs.mv(target, saved.path);
        [there, backedUp] = [null, saved.shown];
      }
    } else if (old.reason !== MISSING) return lost(old.reason);
    if (info.isDirectory && inside(source, target)) return refuse(`cannot move ${gnuQuote(from)} to a subdirectory of itself, ${gnuQuote(to)}`);
    const parent = await look(ctx, posix.dirname(target));
    if (!parent.info?.isDirectory) return lost(parent.info ? 'Not a directory' : parent.reason);
    if (/.\/$/.test(to) && !info.isDirectory) return lost('Not a directory');
    try {
      if (there && there.isFile === false && !there.isDirectory && !there.isSymbolicLink) return lost('Permission denied');
      await ctx.fs.mv(source, target);
    } catch (error) {
      return lost(codeOf(error) === 'ENOENT' ? 'Permission denied' : reasonOf(error));
    }
    job.made.set(source, target);
    if (has('v')) report.out(`renamed ${gnuQuote(from)} -> ${gnuQuote(to)}${backedUp ? ` (backup: ${gnuQuote(backedUp)})` : ''}\n`);
    return null;
  };
  for (const given of job.sources) {
    const from = has('strip') ? stripped(given) : given;
    await move(from, job.single ?? beneath(job.folder, lastPart(from)));
  }
  return report.done(job.asks ? {} : { internalStdinConsumed: 0 });
};
