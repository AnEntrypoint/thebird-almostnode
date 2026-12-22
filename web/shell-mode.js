import { gnuQuote } from './shell-errors.js';
import { failed, parseOptions } from './shell-options.js';
import { beneath, childrenOf, look, reasonOf } from './shell-paths.js';
import { hintFor, reporter } from './shell-report.js';
import { modeText } from './shell-stat.js';
import { umaskSync } from './shims/fs.js';

const ALL = 0o7777;
const WHO = { u: 0o4700, g: 0o2070, o: 0o1007, a: ALL };
const BITS = { r: 0o444, w: 0o222, x: 0o111, s: 0o6000, t: 0o1000 };
const COPIES = { u: 0o700, g: 0o070, o: 0o007 };
const SET_IDS = 0o6000;

export const compileMode = (text) => {
  if (/^[0-7]+$/.test(text)) {
    const value = Number.parseInt(text, 8);
    if (value > ALL) return null;
    return [{ operator: '=', affected: ALL, value, mentioned: text.length < 5 ? (value & 0o7000) | 0o777 : ALL }];
  }
  const changes = [];
  for (const clause of text.split(',')) {
    const match = /^([ugoa]*)((?:[-+=](?:[0-7]+|[ugo]|[rwxXst]*))+)$/.exec(clause);
    if (!match) return null;
    const affected = [...match[1]].reduce((sum, letter) => sum | WHO[letter], 0);
    for (const [, operator, permissions] of match[2].matchAll(/([-+=])([0-7]+|[ugo]|[rwxXst]*)/g)) {
      if (/^[0-7]/.test(permissions)) {
        const value = Number.parseInt(permissions, 8);
        if (affected || value > ALL) return null;
        changes.push({ operator, affected: ALL, value, mentioned: ALL });
        continue;
      }
      const copy = Object.hasOwn(COPIES, permissions);
      const value = copy ? COPIES[permissions] : [...permissions].reduce((sum, letter) => sum | (BITS[letter] ?? 0), 0);
      changes.push({ operator, affected, value, copy, anyX: permissions.includes('X'), mentioned: affected ? affected & value : value });
    }
  }
  return changes;
};

export const adjustMode = (old, directory, umask, changes) => changes.reduce((mode, { operator, affected, value: given, copy, anyX, mentioned }) => {
  const kept = (directory ? SET_IDS : 0) & ~mentioned;
  let value = given;
  if (copy) {
    value &= mode;
    value |= (value & BITS.r ? BITS.r : 0) | (value & BITS.w ? BITS.w : 0) | (value & BITS.x ? BITS.x : 0);
  } else if (anyX && (directory || mode & BITS.x)) value |= BITS.x;
  value &= (affected || ~umask) & ~kept;
  if (operator === '+') return mode | value;
  if (operator === '-') return mode & ~value;
  return (mode & ((affected ? ~affected : 0) | kept)) | value;
}, old & ALL);

const described = (mode) => `${mode.toString(8).padStart(4, '0')} (${modeText({ mode }).slice(1)})`;

export const chmodCommand = async (args, ctx) => {
  const letters = [...'rwxXstugoa,+=01234567'].map((letter) => `${letter}::`).join('');
  const parsed = parseOptions('chmod', args, { short: `Rcfv${letters}`, long: { changes: 'c', recursive: 'R', silent: 'f', quiet: 'f', verbose: 'v', reference: 'reference:', 'preserve-root': 'preserve-root', 'no-preserve-root': 'no-preserve-root' }, usage: 'chmod [OPTION]... MODE[,MODE]... FILE...\n  or:  chmod [OPTION]... OCTAL-MODE FILE...\n  or:  chmod [OPTION]... --reference=RFILE FILE...' });
  if (parsed.help ?? parsed.failure) return parsed.help ?? parsed.failure;
  const { flags, has, get } = parsed;
  const operands = [...parsed.operands];
  const dashed = flags.filter(([flag]) => letters.includes(flag) && flag.length === 1).map(([flag, rest]) => `-${flag}${rest ?? ''}`).join(',');
  const refuse = (message) => failed(`chmod: ${message}\n${hintFor('chmod')}\n`);
  if (dashed && has('reference')) return refuse('cannot combine mode and --reference options');
  const text = has('reference') ? null : dashed || operands.shift();
  if (!operands.length) return refuse(text === undefined || text === null || text === dashed ? 'missing operand' : `missing operand after ${gnuQuote(text)}`);
  let changes;
  if (text === null) {
    const { info, reason } = await look(ctx, get('reference'));
    if (!info) return failed(`chmod: failed to get attributes of ${gnuQuote(get('reference'))}: ${reason}\n`);
    changes = [{ operator: '=', affected: ALL, value: info.mode & ALL, mentioned: ALL }];
  } else changes = compileMode(text);
  if (!changes) return refuse(`invalid mode: ${gnuQuote(text)}`);
  const umask = umaskSync();
  const report = reporter('chmod', ctx);
  const complain = (message) => (has('f') ? report.fail() : report.error(message));
  const change = async (name, top) => {
    const own = await look(ctx, name, { follow: false });
    if (!own.info) return complain(`cannot access ${gnuQuote(name)}: ${own.reason}`);
    if (own.info.isSymbolicLink && !top) return has('v') ? report.out(`neither symbolic link ${gnuQuote(name)} nor referent has been changed\n`) : null;
    const { path, info, reason } = own.info.isSymbolicLink ? await look(ctx, name) : own;
    if (!info) return complain(reason === 'No such file or directory' ? `cannot operate on dangling symlink ${gnuQuote(name)}` : `cannot access ${gnuQuote(name)}: ${reason}`);
    const old = info.mode & ALL;
    const next = adjustMode(old, info.isDirectory, umask, changes);
    try {
      await ctx.fs.chmod(path, next);
    } catch (error) {
      return complain(`changing permissions of ${gnuQuote(name)}: ${reasonOf(error) === 'No such file or directory' ? 'Operation not permitted' : reasonOf(error)}`);
    }
    if (has('v') || (has('c') && next !== old)) report.out(next === old ? `mode of ${gnuQuote(name)} retained as ${described(old)}\n` : `mode of ${gnuQuote(name)} changed from ${described(old)} to ${described(next)}\n`);
    if (dashed) {
      const naive = adjustMode(old, info.isDirectory, 0, changes);
      if (next & ~naive) report.error(`${name}: new permissions are ${modeText({ mode: next }).slice(1)}, not ${modeText({ mode: naive }).slice(1)}`);
    }
    if (has('R') && info.isDirectory) for (const child of await childrenOf(ctx, path)) await change(beneath(name, child), false);
    return null;
  };
  for (const name of operands) {
    if (has('R') && /^\/+$/.test(name) && !has('no-preserve-root')) report.error("it is dangerous to operate recursively on '/'\nchmod: use --no-preserve-root to override this failsafe");
    else await change(name, true);
  }
  return report.done({ internalStdinConsumed: 0 });
};
