import { posix } from '../shims/path.js';

const BINARY = new Set(['=', '==', '!=', '<', '>', '-eq', '-ne', '-lt', '-le', '-gt', '-ge', '-nt', '-ot', '-ef']);
const UNARY = new Set(['-e', '-f', '-d', '-r', '-w', '-x', '-s', '-L', '-h', '-z', '-n', '-t', '-O', '-G', '-p', '-S', '-b', '-c', '-u', '-g', '-k', '-N', '-a', '-v', '-o']);

class TestError extends Error {}

export const fileTest = (op, path, { fs, cwd, isSet = () => false, optionOn = () => false }) => {
  if (op === '-z') return path === '';
  if (op === '-n') return path !== '';
  if (op === '-v') return isSet(path);
  if (op === '-o') return optionOn(path);
  if (op === '-t') return false;
  const full = posix.resolve(cwd, path);
  let info;
  try {
    info = fs.statSync(full, { throwIfNoEntry: false });
  } catch {
    info = undefined;
  }
  if (op === '-L' || op === '-h') {
    try {
      return fs.lstatSync(full).isSymbolicLink();
    } catch {
      return false;
    }
  }
  if (!info) return false;
  switch (op) {
    case '-e':
    case '-a':
    case '-r':
    case '-w':
    case '-O':
    case '-G':
    case '-N':
      return true;
    case '-f': return info.isFile();
    case '-d': return info.isDirectory();
    case '-s': return info.size > 0;
    case '-x': return info.isDirectory() || (info.mode & 0o111) !== 0;
    case '-u': return (info.mode & 0o4000) !== 0;
    case '-g': return (info.mode & 0o2000) !== 0;
    case '-k': return (info.mode & 0o1000) !== 0;
    default: return false;
  }
};

const mtimeOf = (fs, cwd, path) => {
  try {
    return fs.statSync(posix.resolve(cwd, path)).mtimeMs;
  } catch {
    return undefined;
  }
};

export const binaryTest = (op, a, b, env) => {
  const num = (text) => {
    if (!/^\s*[+-]?\d+\s*$/.test(text)) throw new TestError(`${text}: integer expression expected`);
    return Number(text);
  };
  switch (op) {
    case '=':
    case '==': return a === b;
    case '!=': return a !== b;
    case '<': return a < b;
    case '>': return a > b;
    case '-eq': return num(a) === num(b);
    case '-ne': return num(a) !== num(b);
    case '-lt': return num(a) < num(b);
    case '-le': return num(a) <= num(b);
    case '-gt': return num(a) > num(b);
    case '-ge': return num(a) >= num(b);
    case '-nt': {
      const x = mtimeOf(env.fs, env.cwd, a);
      const y = mtimeOf(env.fs, env.cwd, b);
      return x !== undefined && (y === undefined || x > y);
    }
    case '-ot': {
      const x = mtimeOf(env.fs, env.cwd, a);
      const y = mtimeOf(env.fs, env.cwd, b);
      return y !== undefined && (x === undefined || x < y);
    }
    case '-ef': {
      try {
        return env.fs.realpathSync(posix.resolve(env.cwd, a)) === env.fs.realpathSync(posix.resolve(env.cwd, b));
      } catch {
        return false;
      }
    }
    default: throw new TestError(`${op}: binary operator expected`);
  }
};

export const evalTest = (args, env) => {
  let pos = 0;
  const n = args.length;
  const primary = () => {
    if (pos >= n) throw new TestError('argument expected');
    const tok = args[pos];
    if (tok === '(' && n - pos >= 3) {
      pos++;
      const value = orExpr();
      if (args[pos] !== ')') throw new TestError("`)' expected");
      pos++;
      return value;
    }
    if (pos + 2 < n && BINARY.has(args[pos + 1])) {
      const op = args[pos + 1];
      const result = binaryTest(op, tok, args[pos + 2], env);
      pos += 3;
      return result;
    }
    if (UNARY.has(tok) && pos + 1 < n) {
      const result = fileTest(tok, args[pos + 1], env);
      pos += 2;
      return result;
    }
    pos++;
    return tok !== '';
  };
  const notExpr = () => {
    if (args[pos] === '!' && pos + 1 < n) {
      pos++;
      return !notExpr();
    }
    return primary();
  };
  const andExpr = () => {
    let value = notExpr();
    while (args[pos] === '-a' && pos + 1 < n) {
      pos++;
      const rhs = notExpr();
      value = value && rhs;
    }
    return value;
  };
  function orExpr() {
    let value = andExpr();
    while (args[pos] === '-o' && pos + 1 < n) {
      pos++;
      const rhs = andExpr();
      value = value || rhs;
    }
    return value;
  }
  try {
    if (n === 0) return { code: 1 };
    const value = orExpr();
    if (pos < n) throw new TestError(`${args[pos]}: binary operator expected`);
    return { code: value ? 0 : 1 };
  } catch (error) {
    if (error instanceof TestError) return { code: 2, error: error.message };
    throw error;
  }
};
