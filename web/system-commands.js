import { existsSync, mkdirSync, setAttrSync, writeFileSync } from './shims/fs.js';
import { posix } from 'gm-lib';
import { gnuQuote } from './shell-errors.js';
import { failed, parseOptions } from './shell-options.js';
import { USERS, bootMs, cpuCount, upSeconds } from './system-info.js';
import { infoOf } from './shell-paths.js';

const USER = 'user';
const UNAME = { s: 'Linux', n: 'localhost', r: 'in-page', v: 'thebird', m: 'x86_64', p: 'unknown', i: 'unknown', o: 'GNU/Linux' };
const UNAME_LONG = { 'kernel-name': 's', nodename: 'n', 'kernel-release': 'r', 'kernel-version': 'v', machine: 'm', processor: 'p', 'hardware-platform': 'i', 'operating-system': 'o', all: 'a' };
const SUFFIX = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const hint = (name) => `Try '${name} --help' for more information.\n`;
const shown = (stdout, exitCode = 0) => ({ stdout, stderr: '', exitCode });

export const unameCommand = (argv) => {
  const parsed = parseOptions('uname', argv, { short: 'asnrvmpio', long: UNAME_LONG, usage: 'uname [OPTION]...' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  if (parsed.operands.length) return failed(`uname: extra operand ${gnuQuote(parsed.operands[0])}\n${hint('uname')}`);
  const keys = parsed.has('a') ? [...'snrvmo'] : Object.keys(UNAME).filter((key) => parsed.has(key));
  return shown(`${(keys.length ? keys : ['s']).map((key) => UNAME[key]).join(' ')}\n`);
};

export const idCommand = (argv) => {
  const parsed = parseOptions('id', argv, { short: 'aZgGnruz', long: { group: 'g', groups: 'G', name: 'n', real: 'r', user: 'u', zero: 'z', context: 'Z' }, usage: 'id [OPTION]... [USER]...' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const only = ['u', 'g', 'G'].filter((key) => parsed.has(key));
  if (only.length > 1) return failed('id: cannot print "only" of more than one choice\n');
  if (!only.length && (parsed.has('n') || parsed.has('r'))) return failed('id: printing only names or real IDs requires -u, -g, or -G\n');
  if (!only.length && parsed.has('z')) return failed('id: option --zero not permitted in default format\n');
  const result = shown('');
  for (const name of parsed.operands.length ? parsed.operands : [USER]) {
    const user = Object.keys(USERS).find((one) => one === name || String(USERS[one]) === name);
    if (user === undefined) {
      result.stderr += `id: ${gnuQuote(name)}: no such user\n`;
      result.exitCode = 1;
      continue;
    }
    const id = USERS[user];
    result.stdout += only.length ? `${parsed.has('n') ? user : id}${parsed.has('z') ? '\0' : '\n'}` : `uid=${id}(${user}) gid=${id}(${user}) groups=${id}(${user})\n`;
  }
  return result;
};

export const groupsCommand = async (args) => {
  const missing = args.find((name) => !Object.hasOwn(USERS, name));
  if (missing !== undefined) return failed(`groups: ${gnuQuote(missing)}: no such user\n`);
  return shown(args.length ? args.map((name) => `${name} : ${name}\n`).join('') : `${USER}\n`);
};

export const nprocCommand = (argv = []) => {
  const parsed = parseOptions('nproc', argv, { long: { all: 'all', ignore: 'ignore:' }, usage: 'nproc [OPTION]...' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const ignored = Number(parsed.get('ignore') ?? 0);
  if (!Number.isInteger(ignored)) return failed(`nproc: invalid number: ${gnuQuote(parsed.get('ignore'))}\n`);
  return shown(`${Math.max(1, cpuCount() - ignored)}\n`);
};

const randomSuffix = (length) => Array.from(crypto.getRandomValues(new Uint8Array(length)), (byte) => SUFFIX[byte % SUFFIX.length]).join('');

export const mktempCommand = (argv, cwd, env = {}) => {
  const parsed = parseOptions('mktemp', argv, { short: 'dup:qt', long: { directory: 'd', 'dry-run': 'u', quiet: 'q', suffix: 'suffix:', tmpdir: 'tmpdir::' }, usage: 'mktemp [OPTION]... [TEMPLATE]' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  if (parsed.operands.length > 1) return failed(`mktemp: too many templates\n${hint('mktemp')}`);
  const given = parsed.operands[0];
  const template = given ?? 'tmp.XXXXXXXXXX';
  const kind = parsed.has('d') ? 'directory' : 'file';
  const quiet = (message) => failed(parsed.has('q') ? '' : message);
  const suffix = parsed.get('suffix');
  if (suffix !== undefined && !template.endsWith('X')) return quiet(`mktemp: with --suffix, template ${gnuQuote(template)} must end in X\n`);
  const match = /^([^]*?)(X+)([^X]*)$/.exec(template);
  const tail = suffix ?? match?.[3] ?? '';
  if (tail.includes('/')) return quiet(`mktemp: invalid suffix ${gnuQuote(tail)}, contains directory separator\n`);
  const run = match && /X*$/.exec(match[1] + match[2])[0];
  if (!run || run.length < 3) return quiet(`mktemp: too few X's in template ${gnuQuote(template)}\n`);
  const head = (match[1] + match[2]).slice(0, -run.length);
  const temporary = env.TMPDIR || '/tmp';
  const folder = parsed.has('t') ? env.TMPDIR || parsed.get('p') || '/tmp' : parsed.has('p') ? parsed.get('p') || temporary : parsed.has('tmpdir') ? parsed.get('tmpdir') || temporary : given === undefined ? temporary : null;
  if (parsed.has('t') && template.includes('/')) return quiet(`mktemp: invalid template, ${gnuQuote(template)}, contains directory separator\n`);
  if (folder !== null && template.startsWith('/')) return quiet(`mktemp: invalid template, ${gnuQuote(template)}; with --tmpdir, it may not be absolute\n`);
  const prefix = folder === null ? '' : `${folder.replace(/(.)\/+$/, '$1')}${folder === '/' ? '' : '/'}`;
  if (folder === '/tmp' || prefix === '/tmp/' || template.startsWith('/tmp/')) mkdirSync('/tmp', { recursive: true });
  let name;
  do name = `${prefix}${head}${randomSuffix(run.length)}${tail}`;
  while (existsSync(posix.resolve(cwd, name)));
  if (parsed.has('u')) return shown(`${name}\n`);
  const path = posix.resolve(cwd, name);
  if (!infoOf(posix.dirname(path))?.isDirectory()) return quiet(`mktemp: failed to create ${kind} via template ${gnuQuote(`${prefix}${head}${run}${tail}`)}: No such file or directory\n`);
  if (parsed.has('d')) mkdirSync(path);
  else writeFileSync(path, '');
  setAttrSync(path, true, 'mode', parsed.has('d') ? 0o700 : 0o600);
  return shown(`${name}\n`);
};

const two = (value) => String(value).padStart(2, '0');
const counted = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

export const uptimeCommand = async (args) => {
  const parsed = parseOptions('uptime', args, { short: 'pshV', long: { pretty: 'p', since: 's' }, usage: 'uptime [options]' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  const up = upSeconds();
  const [days, hours, minutes] = [Math.floor(up / 86400), Math.floor(up / 3600) % 24, Math.floor(up / 60) % 60];
  if (parsed.has('p')) return shown(`up ${[days && counted(days, 'day'), hours && counted(hours, 'hour'), (minutes || !(days || hours)) && counted(minutes, 'minute')].filter(Boolean).join(', ')}\n`);
  if (parsed.has('s')) {
    const start = new Date(bootMs());
    return shown(`${start.getFullYear()}-${two(start.getMonth() + 1)}-${two(start.getDate())} ${two(start.getHours())}:${two(start.getMinutes())}:${two(start.getSeconds())}\n`);
  }
  const now = new Date();
  const span = `${days ? `${counted(days, 'day')}, ` : ''}${hours ? `${String(hours).padStart(2)}:${two(minutes)}` : `${minutes} min`}`;
  return shown(` ${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())} up ${span},  1 user,  load average: 0.00, 0.00, 0.00\n`);
};

const CATEGORIES = ['CTYPE', 'NUMERIC', 'TIME', 'COLLATE', 'MONETARY', 'MESSAGES', 'PAPER', 'NAME', 'ADDRESS', 'TELEPHONE', 'MEASUREMENT', 'IDENTIFICATION'];

export const localeCommand = async (args, ctx) => {
  const parsed = parseOptions('locale', args, { short: 'amck', long: { 'all-locales': 'a', charmaps: 'm', 'category-name': 'c', 'keyword-name': 'k' }, usage: 'locale [OPTION...] NAME' });
  if (parsed.failure ?? parsed.help) return parsed.failure ?? parsed.help;
  if (parsed.has('a')) return shown('C\nC.utf8\nPOSIX\n');
  if (parsed.has('m')) return shown('ANSI_X3.4-1968\nUTF-8\n');
  const value = (name) => ctx.env.get(name) ?? '';
  const all = value('LC_ALL');
  if (parsed.operands.length) {
    const known = { charmap: /utf-?8/i.test(all || value('LC_CTYPE') || value('LANG')) ? 'UTF-8' : 'ANSI_X3.4-1968', decimal_point: '.', thousands_sep: '' };
    return shown(parsed.operands.filter((name) => name in known).map((name) => `${known[name]}\n`).join(''));
  }
  const lines = CATEGORIES.map((name) => {
    const own = value(`LC_${name}`);
    return `LC_${name}=${all || !own ? `"${all || value('LANG') || 'POSIX'}"` : own}\n`;
  });
  return shown([`LANG=${value('LANG')}\n`, `LANGUAGE=${value('LANGUAGE')}\n`, ...lines, `LC_ALL=${all}\n`].join(''));
};

const CONFIGURATION = { ARG_MAX: 2097152, CHILD_MAX: 63456, CLK_TCK: 100, LONG_BIT: 64, WORD_BIT: 32, CHAR_BIT: 8, INT_MAX: 2147483647, NAME_MAX: 255, PATH_MAX: 4096, OPEN_MAX: 1024, PAGESIZE: 4096, PAGE_SIZE: 4096, _POSIX_VERSION: 200809, PATH: '/bin:/usr/bin', GNU_LIBC_VERSION: 'glibc 2.39', LINE_MAX: 2048, HOST_NAME_MAX: 64, LOGIN_NAME_MAX: 256, NGROUPS_MAX: 65536, IOV_MAX: 1024, PIPE_BUF: 4096 };

export const getconfCommand = async (args) => {
  if (args[0] === '-a') return shown(Object.entries(CONFIGURATION).map(([name, value]) => `${name.padEnd(35)}${value}\n`).join(''));
  if (!args.length) return failed('Usage: getconf [-v specification] variable_name [pathname]\n       getconf -a [pathname]\n', 2);
  const value = /^_?NPROCESSORS_(CONF|ONLN)$/.test(args[0]) ? cpuCount() : CONFIGURATION[args[0]];
  return value === undefined ? failed(`getconf: Unrecognized variable \`${args[0]}'\n`, 2) : shown(`${value}\n`);
};

const CAPABILITIES = { bold: '\x1b[1m', dim: '\x1b[2m', sitm: '\x1b[3m', ritm: '\x1b[23m', smul: '\x1b[4m', rmul: '\x1b[24m', blink: '\x1b[5m', rev: '\x1b[7m', smso: '\x1b[7m', rmso: '\x1b[27m', invis: '\x1b[8m', sgr0: '\x1b(B\x1b[m', clear: '\x1b[H\x1b[2J\x1b[3J', el: '\x1b[K', el1: '\x1b[1K', ed: '\x1b[J', civis: '\x1b[?25l', cnorm: '\x1b[?12l\x1b[?25h', cuu1: '\x1b[A', cud1: '\n', cub1: '\b', cuf1: '\x1b[C', cr: '\r', sc: '\x1b7', rc: '\x1b8', home: '\x1b[H', smcup: '\x1b[?1049h\x1b[22;0;0t', rmcup: '\x1b[?1049l\x1b[23;0;0t', op: '\x1b[39;49m', bel: '\x07' };
const COLOR = (base, bright, extended) => (value) => (value < 8 ? `\x1b[${base}${value}m` : value < 16 ? `\x1b[${bright}${value - 8}m` : `\x1b[${extended};5;${value}m`);
const PARAMETERS = { setaf: COLOR('3', '9', '38'), setab: COLOR('4', '10', '48'), cup: (row, column = 0) => `\x1b[${row + 1};${column + 1}H`, cuu: (count) => `\x1b[${count}A`, cud: (count) => `\x1b[${count}B`, cuf: (count) => `\x1b[${count}C`, cub: (count) => `\x1b[${count}D` };

export const tputCommand = async (args, ctx) => {
  const words = args[0] === '-T' ? args.slice(2) : args[0]?.startsWith('-T') ? args.slice(1) : args;
  const [name, ...values] = words;
  if (name === undefined) return failed('usage: tput [-V] [-S] [-T term] capname\n', 2);
  if (name === 'cols') return shown(`${ctx.env.get('COLUMNS') || 80}\n`);
  if (name === 'lines') return shown(`${ctx.env.get('LINES') || 24}\n`);
  if (name === 'colors') return shown('256\n');
  if (name === 'longname') return shown('xterm with 256 colors');
  if (name === 'reset' || name === 'init') return shown('\x1b[!p\x1b[?3;4l\x1b[4l\x1b>');
  if (Object.hasOwn(PARAMETERS, name)) return shown(PARAMETERS[name](...(values.length ? values.map(Number) : [0])));
  return Object.hasOwn(CAPABILITIES, name) ? shown(CAPABILITIES[name]) : failed(`tput: unknown terminfo capability '${name}'\n`, 4);
};

export const SYSTEM_COMMANDS = {
  groups: groupsCommand,
  uptime: uptimeCommand,
  locale: localeCommand,
  getconf: getconfCommand,
  tput: tputCommand,
  arch: async () => shown(`${UNAME.m}\n`),
  logname: async () => shown(`${USER}\n`),
  tty: async (args) => (args.some((arg) => ['-s', '--silent', '--quiet'].includes(arg)) ? shown('', 1) : shown('not a tty\n', 1)),
  stty: async () => failed("stty: 'standard input': Inappropriate ioctl for device\n"),
  hostid: async () => shown('007f0100\n'),
};
