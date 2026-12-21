import * as fs from './shims/fs.js';

const LIMITS = [
  ['c', 'core file size', 'blocks', '0'],
  ['d', 'data seg size', 'kbytes', 'unlimited'],
  ['e', 'scheduling priority', '', '0'],
  ['f', 'file size', 'blocks', 'unlimited'],
  ['i', 'pending signals', '', '63432'],
  ['l', 'max locked memory', 'kbytes', '8192'],
  ['m', 'max memory size', 'kbytes', 'unlimited'],
  ['n', 'open files', '', '1024'],
  ['p', 'pipe size', '512 bytes', '8'],
  ['q', 'POSIX message queues', 'bytes', '819200'],
  ['r', 'real-time priority', '', '0'],
  ['s', 'stack size', 'kbytes', '8192'],
  ['t', 'cpu time', 'seconds', 'unlimited'],
  ['u', 'max user processes', '', '63432'],
  ['v', 'virtual memory', 'kbytes', 'unlimited'],
  ['x', 'file locks', '', 'unlimited'],
];

const BY_LETTER = new Map(LIMITS.map((row) => [row[0], row]));
const variable = (letter) => `__thebird_ulimit_${letter}`;
const done = (stdout, stderr = '', exitCode = 0) => ({ stdout, stderr, exitCode });

export const ulimitCommand = async (args, ctx) => {
  const letters = [];
  let all = false;
  let value;
  for (const arg of args) {
    if (/^-[A-Za-z]+$/.test(arg)) {
      for (const letter of arg.slice(1)) {
        if (letter === 'a') all = true;
        else if (letter === 'H' || letter === 'S') continue;
        else if (BY_LETTER.has(letter)) letters.push(letter);
        else return done('', `bash: ulimit: -${letter}: invalid option\nulimit: usage: ulimit [-SHabcdefiklmnpqrstuvxPRT] [limit]\n`, 2);
      }
    } else if (value === undefined) value = arg;
    else return done('', `bash: ulimit: ${arg}: invalid number\n`, 1);
  }
  const current = (letter) => ctx.env.get(variable(letter)) ?? BY_LETTER.get(letter)[3];
  if (all) {
    return done(LIMITS.map(([letter, name, unit]) => `${`${name} (${unit ? `${unit}, ` : ''}-${letter})`.padEnd(32)}${current(letter)}\n`).join(''));
  }
  const chosen = letters.length ? letters : ['f'];
  if (value === undefined) return done(chosen.map((letter) => `${letters.length > 1 ? `${BY_LETTER.get(letter)[1]} (-${letter}) ` : ''}${current(letter)}\n`).join(''));
  if (value !== 'unlimited' && value !== 'hard' && value !== 'soft' && !/^\d+$/.test(value)) return done('', `bash: ulimit: ${value}: invalid number\n`, 1);
  for (const letter of chosen) {
    if (value !== 'hard' && value !== 'soft') ctx.env.set(variable(letter), value);
  }
  return done('');
};

export const unlinkCommand = async (args, ctx) => {
  const operands = args[0] === '--' ? args.slice(1) : args;
  if (operands.length === 0) return done('', "unlink: missing operand\nTry 'unlink --help' for more information.\n", 1);
  if (operands.length > 1) return done('', `unlink: extra operand '${operands[1]}'\nTry 'unlink --help' for more information.\n`, 1);
  const [name] = operands;
  const path = ctx.fs.resolvePath(ctx.cwd, name);
  const entry = fs.lstatSync(path, { throwIfNoEntry: false });
  if (!entry) return done('', `unlink: cannot unlink '${name}': No such file or directory\n`, 1);
  if (entry.isDirectory()) return done('', `unlink: cannot unlink '${name}': Is a directory\n`, 1);
  await ctx.fs.rm(path);
  return done('');
};
