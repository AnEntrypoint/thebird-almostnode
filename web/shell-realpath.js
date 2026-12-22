import { posix } from 'gm-lib';
import { MERGED_VARIABLE } from './shell-order.js';
import { codeOf, reasonFor } from './shell-paths.js';

const SYMLINK_LIMIT = 40;

class PathError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

const streams = (ctx) => {
  const merged = ctx.env.get(MERGED_VARIABLE) === '1';
  const result = { stdout: '', stderr: '', exitCode: 0 };
  return {
    result,
    out: (text) => {
      result.stdout += text;
    },
    err: (text) => {
      if (merged) result.stdout += text;
      else result.stderr += text;
    },
  };
};

const hint = (name) => `Try '${name} --help' for more information.\n`;

const linkInfo = (fs, path, mode) => fs.lstat(path).catch((error) => {
  if (codeOf(error) === 'ENAMETOOLONG' && mode !== 'missing') throw new PathError('ENAMETOOLONG');
  return null;
});

const canonical = async (fs, start, mode, follow) => {
  const pending = start.split('/').filter(Boolean);
  const parts = [];
  let links = 0;
  let missing = false;
  while (pending.length) {
    const part = pending.shift();
    if (part === '.') continue;
    if (part === '..') {
      parts.pop();
      continue;
    }
    const path = `/${[...parts, part].join('/')}`;
    const info = missing ? null : await linkInfo(fs, path, mode);
    const last = pending.every((rest) => rest === '.' || rest === '');
    if (!info) {
      if (mode === 'existing' || (mode === 'parents' && !last)) throw new PathError('ENOENT');
      missing = true;
      parts.push(part);
      continue;
    }
    if (info.isSymbolicLink && follow) {
      if (++links > SYMLINK_LIMIT) throw new PathError('ELOOP');
      const target = await fs.readlink(path);
      if (target.startsWith('/')) parts.length = 0;
      pending.unshift(...target.split('/').filter(Boolean));
      continue;
    }
    if (!info.isDirectory && !last && mode !== 'missing') {
      const resolved = info.isSymbolicLink ? await fs.stat(path).catch(() => null) : info;
      if (!resolved?.isDirectory) throw new PathError('ENOTDIR');
    }
    parts.push(part);
  }
  return `/${parts.join('/')}`;
};

const relative = (from, to) => {
  const a = from.split('/').filter(Boolean);
  const b = to.split('/').filter(Boolean);
  let same = 0;
  while (same < a.length && same < b.length && a[same] === b[same]) same++;
  return [...Array(a.length - same).fill('..'), ...b.slice(same)].join('/') || '.';
};

const within = (base, path) => base === '/' || path === base || path.startsWith(`${base}/`);

const parseOptions = (name, args, letters, long) => {
  const options = { mode: null, follow: true, quiet: false, verbose: false, zero: false, newline: true, relativeTo: null, relativeBase: null };
  const operands = [];
  for (let at = 0; at < args.length; at++) {
    const arg = args[at];
    if (arg === '--') {
      operands.push(...args.slice(at + 1));
      break;
    }
    if (arg.startsWith('--')) {
      const [key, value] = arg.includes('=') ? [arg.slice(0, arg.indexOf('=')), arg.slice(arg.indexOf('=') + 1)] : [arg, null];
      const option = long[key];
      if (!option) return { error: `${name}: unrecognized option '${arg}'\n${hint(name)}` };
      if (option === 'relativeTo' || option === 'relativeBase') {
        const given = value ?? args[++at];
        if (given === undefined) return { error: `${name}: option '${key}' requires an argument\n${hint(name)}` };
        options[option] = given;
      } else option(options);
      continue;
    }
    if (arg.startsWith('-') && arg !== '-') {
      for (const letter of arg.slice(1)) {
        if (!Object.hasOwn(letters, letter)) return { error: `${name}: invalid option -- '${letter}'\n${hint(name)}` };
        letters[letter](options);
      }
      continue;
    }
    operands.push(arg);
  }
  return { options, operands };
};

const MODES = {
  e: (options) => {
    options.mode = 'existing';
  },
  m: (options) => {
    options.mode = 'missing';
  },
};

const REALPATH_LETTERS = {
  ...MODES,
  E: (options) => {
    options.mode = 'parents';
  },
  L: (options) => {
    options.follow = true;
    options.logical = true;
  },
  P: (options) => {
    options.follow = true;
    options.logical = false;
  },
  s: (options) => {
    options.follow = false;
  },
  q: (options) => {
    options.quiet = true;
  },
  z: (options) => {
    options.zero = true;
  },
};

const REALPATH_LONG = {
  '--canonicalize-existing': MODES.e,
  '--canonicalize-missing': MODES.m,
  '--logical': REALPATH_LETTERS.L,
  '--physical': REALPATH_LETTERS.P,
  '--strip': REALPATH_LETTERS.s,
  '--no-symlinks': REALPATH_LETTERS.s,
  '--quiet': REALPATH_LETTERS.q,
  '--zero': REALPATH_LETTERS.z,
  '--relative-to': 'relativeTo',
  '--relative-base': 'relativeBase',
};

export const realpathCommand = async (args, ctx) => {
  const parsed = parseOptions('realpath', args, REALPATH_LETTERS, REALPATH_LONG);
  if (parsed.error) return { stdout: '', stderr: parsed.error, exitCode: 1 };
  const { options, operands } = parsed;
  if (operands.length === 0) return { stdout: '', stderr: `realpath: missing operand\n${hint('realpath')}`, exitCode: 1 };
  const mode = options.mode ?? 'parents';
  const resolve = (text) => {
    const path = text.startsWith('/') ? text : `${ctx.cwd}/${text}`;
    return canonical(ctx.fs, options.logical ? posix.normalize(path) : path, mode, options.follow);
  };
  let relativeTo = null;
  let relativeBase = null;
  try {
    relativeTo = options.relativeTo === null ? null : await resolve(options.relativeTo);
    relativeBase = options.relativeBase === null ? null : await resolve(options.relativeBase);
  } catch (error) {
    if (!(error instanceof PathError)) throw error;
    const shown = options.relativeTo !== null && relativeTo === null ? options.relativeTo : options.relativeBase;
    return { stdout: '', stderr: `realpath: ${shown}: ${reasonFor(error.code)}\n`, exitCode: 1 };
  }
  if (relativeBase !== null && relativeTo === null) relativeTo = relativeBase;
  if (relativeBase !== null && !within(relativeBase, relativeTo)) relativeBase = null;
  const { result, out, err } = streams(ctx);
  for (const operand of operands) {
    try {
      const path = await resolve(operand);
      const shown = relativeTo !== null && (relativeBase === null || within(relativeBase, path)) ? relative(relativeTo, path) : path;
      out(`${shown}${options.zero ? '\0' : '\n'}`);
    } catch (error) {
      if (!(error instanceof PathError)) throw error;
      if (!options.quiet) err(`realpath: ${operand}: ${reasonFor(error.code)}\n`);
      result.exitCode = 1;
    }
  }
  return result;
};

const READLINK_LETTERS = {
  ...MODES,
  f: (options) => {
    options.mode = 'parents';
  },
  n: (options) => {
    options.newline = false;
  },
  q: (options) => {
    options.verbose = false;
  },
  s: (options) => {
    options.verbose = false;
  },
  v: (options) => {
    options.verbose = true;
  },
  z: (options) => {
    options.zero = true;
  },
};

const READLINK_LONG = {
  '--canonicalize': READLINK_LETTERS.f,
  '--canonicalize-existing': MODES.e,
  '--canonicalize-missing': MODES.m,
  '--no-newline': READLINK_LETTERS.n,
  '--quiet': READLINK_LETTERS.q,
  '--silent': READLINK_LETTERS.s,
  '--verbose': READLINK_LETTERS.v,
  '--zero': READLINK_LETTERS.z,
};

export const readlinkCommand = async (args, ctx) => {
  const parsed = parseOptions('readlink', args, READLINK_LETTERS, READLINK_LONG);
  if (parsed.error) return { stdout: '', stderr: parsed.error, exitCode: 1 };
  const { options, operands } = parsed;
  if (operands.length === 0) return { stdout: '', stderr: `readlink: missing operand\n${hint('readlink')}`, exitCode: 1 };
  const { result, out, err } = streams(ctx);
  if (!options.newline && operands.length > 1) {
    err('readlink: ignoring --no-newline with multiple arguments\n');
    options.newline = true;
  }
  const end = options.zero ? '\0' : options.newline ? '\n' : '';
  for (const operand of operands) {
    const path = ctx.fs.resolvePath(ctx.cwd, operand);
    try {
      if (options.mode !== null) out(`${await canonical(ctx.fs, operand.startsWith('/') ? operand : `${ctx.cwd}/${operand}`, options.mode, true)}${end}`);
      else {
        const info = await linkInfo(ctx.fs, path);
        if (!info) throw new PathError('ENOENT');
        if (!info.isSymbolicLink) throw new PathError('EINVAL');
        out(`${await ctx.fs.readlink(path)}${end}`);
      }
    } catch (error) {
      if (!(error instanceof PathError)) throw error;
      if (options.verbose) err(`readlink: ${operand}: ${reasonFor(error.code)}\n`);
      result.exitCode = 1;
    }
  }
  return result;
};
