import { existsSync, mkdirSync, writeFileSync } from './shims/fs.js';
import { posix } from 'gm-lib';

const USER = 'user';
const IDS = { uid: 1000, gid: 1000 };
const UNAME = { s: 'Linux', n: 'localhost', r: 'in-page', v: 'thebird', m: 'x86_64', p: 'unknown', i: 'unknown', o: 'GNU/Linux' };
const UNAME_ORDER = ['s', 'n', 'r', 'v', 'm'];
const SUFFIX = 'abcdefghijklmnopqrstuvwxyz0123456789';

export const unameCommand = (argv) => {
  const flags = argv.filter((arg) => arg.startsWith('-')).join('').replace(/-/g, '');
  if (flags === '') return UNAME.s;
  if (flags.includes('a')) return [...UNAME_ORDER.map((key) => UNAME[key]), UNAME.o].join(' ');
  const unknown = [...flags].find((flag) => !(flag in UNAME));
  if (unknown !== undefined) throw new Error(`uname: invalid option -- '${unknown}'`);
  return [...new Set(flags)].map((flag) => UNAME[flag]).join(' ');
};

export const idCommand = (argv) => {
  const flags = argv.filter((arg) => arg.startsWith('-')).join('').replace(/-/g, '');
  if (flags.includes('u')) return flags.includes('n') ? USER : String(IDS.uid);
  if (flags.includes('g')) return flags.includes('n') ? USER : String(IDS.gid);
  return `uid=${IDS.uid}(${USER}) gid=${IDS.gid}(${USER}) groups=${IDS.gid}(${USER})`;
};

export const nprocCommand = () => String(globalThis.navigator?.hardwareConcurrency ?? 1);

const randomSuffix = (length) => Array.from({ length }, () => SUFFIX[Math.floor(Math.random() * SUFFIX.length)]).join('');

export const mktempCommand = (argv, cwd) => {
  const directory = argv.includes('-d');
  const template = argv.find((arg) => !arg.startsWith('-')) ?? 'tmp.XXXXXXXXXX';
  const x = /X+$/.exec(template);
  if (x === null || x[0].length < 3) throw new Error(`mktemp: too few X's in template '${template}'`);
  const base = argv.includes('-t') || !template.includes('/') ? posix.join('/tmp', template) : posix.resolve(cwd, template);
  const path = base.slice(0, base.length - x[0].length) + randomSuffix(x[0].length);
  if (existsSync(path)) throw new Error(`mktemp: failed to create ${directory ? 'directory' : 'file'} via template '${template}': File exists`);
  mkdirSync(directory ? path : posix.dirname(path), { recursive: true });
  if (!directory) writeFileSync(path, '');
  return path;
};
