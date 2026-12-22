import * as fs from './shims/fs.js';
import { posix } from 'gm-lib';
import { gnuQuote, quotef } from './shell-errors.js';
import { failed, parseOptions } from './shell-options.js';
import { infoOf, linkOf } from './shell-paths.js';

const REASONS = { ENOENT: 'No such file or directory', ENOTDIR: 'Not a directory', EEXIST: 'File exists', EISDIR: 'Is a directory', ELOOP: 'Too many levels of symbolic links' };
const HINT = "Try 'ln --help' for more information.\n";
const realOf = (path) => {
  try {
    return fs.realpathSync(path);
  } catch {
    return posix.join(posix.dirname(path) === path ? '/' : realOf(posix.dirname(path)), posix.basename(path));
  }
};

const SPEC = {
  short: 'bdFfiLnPrsS:t:Tv',
  long: { backup: 'b::', directory: 'd', force: 'f', interactive: 'i', logical: 'L', 'no-dereference': 'n', physical: 'P', relative: 'r', symbolic: 's', suffix: 'S:', 'target-directory': 't:', 'no-target-directory': 'T', verbose: 'v' },
  usage: 'ln [OPTION]... [-T] TARGET LINK_NAME\n  or:  ln [OPTION]... TARGET\n  or:  ln [OPTION]... TARGET... DIRECTORY\n  or:  ln [OPTION]... -t DIRECTORY TARGET...',
};

const missingParent = (path) => {
  const parent = infoOf(posix.dirname(path));
  return parent ? (parent.isDirectory() ? null : 'ENOTDIR') : 'ENOENT';
};

export const lnCommand = async (args, ctx) => {
  const parsed = parseOptions('ln', args, SPEC);
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const { has, get, operands } = parsed;
  const symbolic = has('s');
  if (has('r') && !symbolic) return failed('ln: cannot do --relative without --symbolic\n');
  if (!operands.length) return failed(`ln: missing file operand\n${HINT}`);
  const at = (name) => (name.startsWith('/') ? name : posix.join(ctx.cwd, name));
  const isTarget = (name) => infoOf(at(name))?.isDirectory() && !(has('n') && linkOf(at(name))?.isSymbolicLink());
  let targets = operands;
  let directory = get('t') ?? null;
  let single = null;
  if (directory !== null) {
    if (has('T')) return failed('ln: cannot combine --target-directory and --no-target-directory\n');
    if (!infoOf(at(directory))?.isDirectory()) return failed(infoOf(at(directory)) ? `ln: target directory ${gnuQuote(directory)}: Not a directory\n` : `ln: failed to access ${gnuQuote(directory)}: No such file or directory\n`);
  } else if (has('T')) {
    if (operands.length === 1) return failed(`ln: missing destination file operand after ${gnuQuote(operands[0])}\n${HINT}`);
    if (operands.length > 2) return failed(`ln: extra operand ${gnuQuote(operands[2])}\n${HINT}`);
    [targets, single] = [[operands[0]], operands[1]];
  } else if (operands.length === 1) directory = '.';
  else if (isTarget(operands.at(-1))) [targets, directory] = [operands.slice(0, -1), operands.at(-1)];
  else if (operands.length === 2) [targets, single] = [[operands[0]], operands[1]];
  else return failed(`ln: target ${gnuQuote(operands.at(-1))}: ${infoOf(at(operands.at(-1))) ? 'Not a directory' : 'No such file or directory'}\n`);
  let stdout = '';
  let stderr = '';
  for (const target of targets) {
    const name = single ?? posix.join(directory, posix.basename(target));
    const shown = single === null && directory === '.' ? `./${posix.basename(target)}` : single ?? `${directory.replace(/\/+$/, '') || (directory ? '/' : '')}${directory === '/' ? '' : '/'}${posix.basename(target)}`;
    const path = at(name);
    const kind = symbolic ? 'symbolic link' : 'hard link';
    const refuse = (code, detail = '') => {
      stderr += `ln: failed to create ${kind} ${gnuQuote(shown)}${detail}: ${REASONS[code] ?? code}\n`;
    };
    const source = at(target);
    if (!symbolic) {
      const info = linkOf(source);
      if (!info) {
        stderr += `ln: failed to access ${gnuQuote(target)}: No such file or directory\n`;
        continue;
      }
      if (info.isDirectory()) {
        stderr += `ln: ${quotef(target)}: hard link not allowed for directory\n`;
        continue;
      }
    }
    const lost = missingParent(path);
    if (lost) {
      refuse(lost, symbolic ? '' : ` => ${gnuQuote(target)}`);
      continue;
    }
    const old = linkOf(path);
    if (old) {
      if (!has('f') && !has('b') && !has('i')) {
        refuse('EEXIST');
        continue;
      }
      if (old.isDirectory()) {
        stderr += `ln: ${quotef(shown)}: cannot overwrite directory\n`;
        continue;
      }
      if (posix.normalize(source) === posix.normalize(path) && !has('b')) {
        stderr += `ln: ${gnuQuote(target)} and ${gnuQuote(shown)} are the same file\n`;
        continue;
      }
      if (has('i') && !has('f')) {
        stderr += `ln: replace ${gnuQuote(shown)}? `;
        continue;
      }
      if (has('b')) fs.renameSync(path, `${path}${get('S') ?? ctx.env.get('SIMPLE_BACKUP_SUFFIX') ?? '~'}`);
      else fs.unlinkSync(path);
    }
    try {
      if (symbolic) fs.symlinkSync(has('r') ? posix.relative(realOf(posix.dirname(path)), realOf(source)) || '.' : target, path);
      else if (!has('L') && linkOf(source).isSymbolicLink()) fs.symlinkSync(fs.readlinkSync(source), path);
      else fs.linkSync(has('L') ? fs.realpathSync(source) : source, path);
    } catch (error) {
      refuse(error?.code ?? String(error?.message ?? error));
      continue;
    }
    if (has('v')) stdout += `${gnuQuote(shown)} ${symbolic ? '->' : '=>'} ${gnuQuote(symbolic && has('r') ? fs.readlinkSync(path) : target)}\n`;
  }
  return { stdout, stderr, exitCode: stderr ? 1 : 0 };
};
