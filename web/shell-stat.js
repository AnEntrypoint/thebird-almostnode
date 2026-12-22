import { posix } from 'gm-lib';
import { MERGED_VARIABLE } from './shell-order.js';
import { gnuQuote } from './shell-errors.js';
import { MISSING, look } from './shell-paths.js';
import { clockOf } from './zoned-date.js';

const BLOCK = 4096;
const FILE_DEVICE = [0, 40];
const DEVICE_DEVICE = [0, 6];
const CHAR_DEVICES = { '/dev/null': [1, 3], '/dev/zero': [1, 5], '/dev/random': [1, 8], '/dev/urandom': [1, 9] };
export const USER = { id: 1000, name: 'user' };
const TERSE = '%n %s %b %f %u %g %D %i %h %t %T %X %Y %Z %W %o\n';
const FS_TERSE = '%n %i %l %t %s %S %b %f %a %c %d\n';
const FS_DEFAULT = '  File: "%n"\n    ID: %-8i Namelen: %-7l Type: %T\nBlock size: %-10s Fundamental block size: %S\nBlocks: Total: %-10b Free: %-10f Available: %a\nInodes: Total: %-10c Free: %d\n';
const FS_INFO = { i: '7468656269726400', l: 255, t: '1021994', T: 'tmpfs', s: BLOCK, S: BLOCK, b: 262144, f: 262144, a: 262144, c: 65536, d: 65536 };
const DIRECTIVE = /%([-#0 +']*)(\d*)(?:\.(\d*))?([HL]?)(.)?/g;
const ESCAPES = { n: '\n', t: '\t', r: '\r', a: '\x07', b: '\b', f: '\f', v: '\v', e: '\x1b', '\\': '\\', '"': '"' };

const hint = "Try 'stat --help' for more information.\n";
const pad = (value, width = 2) => String(value).padStart(width, '0');

export const fraction = (ms) => pad(Math.round((ms - Math.floor(ms / 1000) * 1000) * 1e6), 9);

export const zoneOf = (date) => {
  const offset = -date.getTimezoneOffset();
  const size = Math.abs(offset);
  return `${offset < 0 ? '-' : '+'}${pad(Math.floor(size / 60))}${pad(size % 60)}`;
};

export const isoTime = (ms, Clock = Date) => {
  const date = new Clock(ms);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${fraction(ms)} ${zoneOf(date)}`;
};

const printfEscapes = (text) => text.replace(/\\([0-7]{1,3}|x[0-9a-fA-F]{1,2}|.)/g, (whole, code) => {
  if (/^[0-7]+$/.test(code)) return String.fromCharCode(parseInt(code, 8));
  if (code[0] === 'x' && code.length > 1) return String.fromCharCode(parseInt(code.slice(1), 16));
  return ESCAPES[code] ?? whole;
});

const typeLetter = (info) => (info.isSymbolicLink ? 'l' : info.isDirectory ? 'd' : info.isCharacterDevice ? 'c' : '-');
const typeBits = (info) => (info.isSymbolicLink ? 0o120000 : info.isDirectory ? 0o40000 : info.isCharacterDevice ? 0o20000 : 0o100000);

export const modeText = (info) => {
  const mode = info.mode & 0o7777;
  const bits = [...'rwxrwxrwx'].map((letter, at) => (mode & (0o400 >> at) ? letter : '-'));
  const special = (at, flag, on, off) => {
    if (mode & flag) bits[at] = bits[at] === 'x' ? on : off;
  };
  special(2, 0o4000, 's', 'S');
  special(5, 0o2000, 's', 'S');
  special(8, 0o1000, 't', 'T');
  return `${typeLetter(info)}${bits.join('')}`;
};

const kindName = (info) => {
  if (info.isSymbolicLink) return 'symbolic link';
  if (info.isDirectory) return 'directory';
  if (info.isCharacterDevice) return 'character special file';
  return info.size === 0 ? 'regular empty file' : 'regular file';
};

const deviceNumber = ([major, minor]) => major * 256 + minor;

export const describe = async (ctx, path, operand, follow) => {
  const link = await ctx.fs.lstat(path).catch(() => null);
  if (!link) return null;
  const info = follow && link.isSymbolicLink ? await ctx.fs.stat(path).catch(() => null) : link;
  if (!info) return null;
  const device = CHAR_DEVICES[path];
  const target = info.isSymbolicLink ? await ctx.fs.readlink(path).catch(() => '') : null;
  let links = info.nlink ?? 1;
  if (info.isDirectory) {
    links = 2;
    for (const name of await ctx.fs.readdir(path).catch(() => [])) {
      if ((await ctx.fs.lstat(posix.join(path, name)).catch(() => null))?.isDirectory) links += 1;
    }
  }
  const size = info.isDirectory ? BLOCK : target !== null ? new TextEncoder().encode(target).length : info.isCharacterDevice ? 0 : info.size ?? 0;
  const mtime = info.mtime?.getTime?.() ?? 0;
  return {
    info,
    operand,
    target,
    size,
    links,
    blocks: info.isDirectory ? 8 : info.isFile ? Math.ceil(size / BLOCK) * 8 : 0,
    ino: info.ino ?? (device ? device[1] + 1 : 2),
    device: device ? DEVICE_DEVICE : FILE_DEVICE,
    rdev: device ?? [0, 0],
    times: { x: info.atime?.getTime?.() ?? mtime, y: mtime, z: info.ctime?.getTime?.() ?? mtime },
    mount: path.startsWith('/dev/') ? '/dev' : '/',
  };
};

const shown = (text, flags, width, precision) => {
  const cut = precision === undefined || precision === '' ? text : text.slice(0, Number(precision));
  const span = Number(width || 0);
  return flags.includes('-') ? cut.padEnd(span) : cut.padStart(span);
};

const number = (value, flags, width, base = 10) => {
  const span = Number(width || 0);
  let text = Math.abs(value).toString(base);
  if (flags.includes('#') && base === 8 && !text.startsWith('0')) text = `0${text}`;
  if (flags.includes('#') && base === 16 && value !== 0) text = `0x${text}`;
  const sign = value < 0 ? '-' : flags.includes('+') ? '+' : flags.includes(' ') ? ' ' : '';
  if (flags.includes('-')) return `${sign}${text}`.padEnd(span);
  if (flags.includes('0')) return `${sign}${text.padStart(span - sign.length, '0')}`;
  return `${sign}${text}`.padStart(span);
};

const seconds = (ms, flags, width, precision) => {
  const whole = Math.floor(ms / 1000);
  if (precision === undefined) return number(whole, flags, width);
  const digits = precision === '' ? 9 : Math.min(Number(precision), 9);
  return shown(digits ? `${whole}.${fraction(ms).slice(0, digits)}` : String(whole), flags.replace('0', ''), width);
};

const fileDirective = (entry, code, flags, width, precision, half, terse) => {
  const { info, times } = entry;
  const majorMinor = (pair, base) => (half === 'H' ? number(pair[0], flags, width, base) : half === 'L' ? number(pair[1], flags, width, base) : null);
  switch (code) {
    case 'a': return number(info.mode & 0o7777, flags, width, 8);
    case 'A': return shown(modeText(info), flags, width, precision);
    case 'b': return number(entry.blocks, flags, width);
    case 'B': return number(512, flags, width);
    case 'C': return shown('?', flags, width, precision);
    case 'd': return majorMinor(entry.device, 10) ?? number(deviceNumber(entry.device), flags, width);
    case 'D': return number(deviceNumber(entry.device), flags, width, 16);
    case 'f': return number(typeBits(info) | (info.mode & 0o7777), flags, width, 16);
    case 'F': return shown(kindName(info), flags, width, precision);
    case 'g': return number(info.gid ?? USER.id, flags, width);
    case 'G': return shown(USER.name, flags, width, precision);
    case 'h': return number(entry.links, flags, width);
    case 'i': return number(entry.ino, flags, width);
    case 'm': return shown(entry.mount, flags, width, precision);
    case 'n': return shown(entry.operand, flags, width, precision);
    case 'N': return shown(terse || entry.target === null ? (terse ? entry.operand : gnuQuote(entry.operand)) : `${gnuQuote(entry.operand)} -> ${gnuQuote(entry.target)}`, flags, width, precision);
    case 'o': return number(BLOCK, flags, width);
    case 'r': return majorMinor(entry.rdev, 10) ?? number(deviceNumber(entry.rdev), flags, width);
    case 'R': return number(deviceNumber(entry.rdev), flags, width, 16);
    case 's': return number(entry.size, flags, width);
    case 't': return number(entry.rdev[0], flags, width, 16);
    case 'T': return number(entry.rdev[1], flags, width, 16);
    case 'u': return number(info.uid ?? USER.id, flags, width);
    case 'U': return shown(USER.name, flags, width, precision);
    case 'w': return shown('-', flags, width, precision);
    case 'W': return seconds(0, flags, width, precision);
    case 'x': case 'y': case 'z': return shown(isoTime(times[code], entry.clock), flags, width, precision);
    case 'X': case 'Y': case 'Z': return seconds(times[code.toLowerCase()], flags, width, precision);
    default: return null;
  }
};

const fsDirective = (entry, code, flags, width, precision) => {
  if (code === 'n') return shown(entry.operand, flags, width, precision);
  if (code === 'i' || code === 't' || code === 'T') return shown(String(FS_INFO[code]), flags, width, precision);
  if (code in FS_INFO) return number(FS_INFO[code], flags, width);
  return null;
};

const render = (format, entry, directive, plainNames = false) => format.replace(DIRECTIVE, (whole, flags, width, precision, half, code) => {
  if (code === undefined) return whole;
  if (code === '%' && !flags && !width && precision === undefined && !half) return '%';
  if (plainNames && code === 'N') return entry.target === null ? entry.operand : `${entry.operand} -> ${entry.target}`;
  return directive(entry, code, flags, width, precision, half) ?? '?';
});

const defaultFormat = (entry) => {
  const device = entry.info.isCharacterDevice ? 'Device: %Hd,%Ld\tInode: %-11i Links: %-5h Device type: %Hr,%Lr\n' : 'Device: %Hd,%Ld\tInode: %-11i Links: %h\n';
  return `  File: %N\n  Size: %-10s\tBlocks: %-10b IO Block: %-6o %F\n${device}Access: (%04a/%10.10A)  Uid: (%5u/%8U)   Gid: (%5g/%8G)\nAccess: %x\nModify: %y\nChange: %z\n Birth: %w\n`;
};

const parse = (args) => {
  const options = { follow: false, fileSystem: false, terse: false, format: null, printf: false, operands: [] };
  for (let at = 0; at < args.length; at++) {
    const arg = args[at];
    if (arg === '--') {
      options.operands.push(...args.slice(at + 1));
      break;
    }
    if (arg === '--dereference') options.follow = true;
    else if (arg === '--file-system') options.fileSystem = true;
    else if (arg === '--terse') options.terse = true;
    else if (arg.startsWith('--format=') || arg.startsWith('--printf=')) [options.format, options.printf] = [arg.slice(9), arg.startsWith('--printf')];
    else if (arg === '--format' || arg === '--printf') {
      if (at + 1 >= args.length) return { error: `stat: option '${arg}' requires an argument\n${hint}` };
      [options.format, options.printf] = [args[++at], arg === '--printf'];
    } else if (arg.startsWith('--cached')) continue;
    else if (arg.startsWith('--')) return { error: `stat: unrecognized option '${arg}'\n${hint}` };
    else if (arg.startsWith('-') && arg !== '-') {
      for (let letter = 1; letter < arg.length; letter++) {
        const flag = arg[letter];
        if (flag === 'L') options.follow = true;
        else if (flag === 'f') options.fileSystem = true;
        else if (flag === 't') options.terse = true;
        else if (flag === 'c') {
          const rest = arg.slice(letter + 1);
          if (!rest && at + 1 >= args.length) return { error: `stat: option requires an argument -- 'c'\n${hint}` };
          [options.format, options.printf] = [rest || args[++at], false];
          break;
        } else return { error: `stat: invalid option -- '${flag}'\n${hint}` };
      }
    } else options.operands.push(arg);
  }
  return options;
};

export const statCommand = async (args, ctx) => {
  if (args[0] === '--help') return { stdout: 'Usage: stat [OPTION]... FILE...\nDisplay file or file system status.\n', stderr: '', exitCode: 0 };
  const options = parse(args);
  if (options.error) return { stdout: '', stderr: options.error, exitCode: 1 };
  if (!options.operands.length) return { stdout: '', stderr: `stat: missing operand\n${hint}`, exitCode: 1 };
  const merged = ctx.env.get(MERGED_VARIABLE) === '1';
  const result = { stdout: '', stderr: '', exitCode: 0 };
  const fail = (text) => {
    if (merged) result.stdout += text;
    else result.stderr += text;
    result.exitCode = 1;
  };
  const custom = options.format === null ? null : options.printf ? printfEscapes(options.format) : `${options.format}\n`;
  for (const operand of options.operands) {
    const path = ctx.fs.resolvePath(ctx.cwd, operand);
    if (options.fileSystem) {
      if (!(await ctx.fs.lstat(path).catch(() => null))) {
        fail(`stat: cannot read file system information for ${gnuQuote(operand)}: No such file or directory\n`);
        continue;
      }
      result.stdout += render(custom ?? (options.terse ? FS_TERSE : FS_DEFAULT), { operand }, fsDirective);
      continue;
    }
    const { info, reason } = await look(ctx, operand, { follow: options.follow });
    const entry = info && (await describe(ctx, path, operand, options.follow || /.\/$/.test(operand)));
    if (!entry) {
      fail(`stat: cannot statx ${gnuQuote(operand)}: ${reason ?? MISSING}\n`);
      continue;
    }
    if (options.follow) entry.target = null;
    entry.clock = clockOf(ctx.env);
    const terse = options.terse && custom === null;
    const directive = (one, code, flags, width, precision, half) => fileDirective(one, code, flags, width, precision, half, terse);
    result.stdout += custom !== null ? render(custom, entry, directive) : terse ? render(TERSE, entry, directive) : render(defaultFormat(entry), entry, directive, true);
  }
  return result;
};
