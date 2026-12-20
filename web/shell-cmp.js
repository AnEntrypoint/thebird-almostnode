import { stdinBytes } from './shell-bytes.js';

const USAGE = "cmp: usage: cmp [-l | -s] [-n LIMIT] [-i SKIP] FILE1 [FILE2]\n";
const SILENT = new Set(['-s', '--silent', '--quiet']);
const VERBOSE = new Set(['-l', '--verbose']);

const done = (stdout, stderr, exitCode) => ({ stdout, stderr, exitCode });

const bytesOf = async (name, ctx) => {
  if (name === '-') return stdinBytes(ctx.stdin);
  const path = ctx.fs.resolvePath(ctx.cwd, name);
  const info = await ctx.fs.stat(path).catch(() => null);
  if (!info) throw new Error(`cmp: ${name}: No such file or directory\n`);
  if (info.isDirectory) throw new Error(`cmp: ${name}: Is a directory\n`);
  return new Uint8Array(await ctx.fs.readFileBuffer(path));
};

const lineAt = (bytes, end) => {
  let line = 1;
  for (let at = 0; at < end; at++) if (bytes[at] === 10) line++;
  return line;
};

export const cmpCommand = async (args, ctx) => {
  let silent = false;
  let verbose = false;
  let limit = Infinity;
  let skip = 0;
  const names = [];
  for (let at = 0; at < args.length; at++) {
    const arg = args[at];
    if (SILENT.has(arg)) silent = true;
    else if (VERBOSE.has(arg)) verbose = true;
    else if (arg === '-n' || arg === '--bytes') limit = Number(args[++at]);
    else if (arg.startsWith('--bytes=')) limit = Number(arg.slice(8));
    else if (arg === '-i' || arg === '--ignore-initial') skip = Number(args[++at]);
    else if (arg.startsWith('--ignore-initial=')) skip = Number(arg.slice(17));
    else if (arg === '--') {
      names.push(...args.slice(at + 1));
      break;
    }
    else if (arg.startsWith('-') && arg !== '-') return done('', `cmp: invalid option '${arg}'\n${USAGE}`, 2);
    else names.push(arg);
  }
  if (names.length === 1) names.push('-');
  if (names.length !== 2 || !Number.isInteger(skip) || skip < 0 || Number.isNaN(limit) || limit < 0) return done('', USAGE, 2);
  let first;
  let second;
  try {
    [first, second] = [(await bytesOf(names[0], ctx)).subarray(skip), (await bytesOf(names[1], ctx)).subarray(skip)];
  } catch (error) {
    return done('', error.message, 2);
  }
  const span = Math.min(first.length, second.length, limit);
  const listed = [];
  for (let at = 0; at < span; at++) {
    if (first[at] === second[at]) continue;
    if (silent) return done('', '', 1);
    if (!verbose) return done(`${names[0]} ${names[1]} differ: byte ${at + 1}, line ${lineAt(first, at)}\n`, '', 1);
    listed.push(`${at + 1} ${first[at].toString(8).padStart(3)} ${second[at].toString(8).padStart(3)}\n`);
  }
  if (first.length === second.length || span === limit) return done(listed.join(''), '', listed.length ? 1 : 0);
  if (silent) return done('', '', 1);
  const [shorter, bytes] = first.length < second.length ? [names[0], first] : [names[1], second];
  const where = bytes.length === 0 ? 'which is empty' : `after byte ${bytes.length}${verbose ? '' : `, line ${lineAt(bytes, bytes.length) - (bytes[bytes.length - 1] === 10 ? 1 : 0)}`}`;
  return done(listed.join(''), `cmp: EOF on ${shorter} ${where}\n`, 1);
};
