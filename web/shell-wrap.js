import { binaryStringToUint8 } from './engine/utils/binary-encoding.js';
import { MERGED_VARIABLE } from './shell-order.js';
import { lsStamp, lsTimeStyle, timeStyleError } from './shell-times.js';
import { gnuQuote } from './shell-errors.js';

export const JUST_BASH_VERSION = '3.6.5';

const GRACE_MS = 250;
const HARD_STOP_MS = GRACE_MS * 4;
const YIELD_EVERY = 64;
const STOPPED = { stdout: '', stderr: '', exitCode: 124 };
const INTERNAL = /^__thebird_/;
const NEVER = new Promise(() => {});
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const after = (ms, value) => new Promise((resolve) => setTimeout(resolve, ms, value));

export const SETTLE_MS = 2000;

const MAX_TIMER_MS = 2147483647;
const DURATION = /^(\d+\.?\d*|\.\d+)([smhd]?)$/;
const UNIT_MS = { '': 1000, s: 1000, m: 60000, h: 3600000, d: 86400000 };

export const createRun = (signal) => {
  const live = new Map();
  const waiters = new Set();
  let next = 0;
  const run = { signal: undefined, children: undefined, aborted: false, stopped: null, hardStop: NEVER, noops: 0, cancelled: 0, release() {}, live };
  const report = () => ({ settled: live.size === 0, running: [...live.values()] });
  run.track = (name, work) => {
    const id = next++;
    live.set(id, name);
    const clear = () => {
      live.delete(id);
      for (const check of [...waiters]) check();
    };
    work.then(clear, clear);
    return work;
  };
  run.settle = (ms = SETTLE_MS) => new Promise((resolve) => {
    if (live.size === 0) return resolve(report());
    const check = () => {
      if (live.size > 0) return;
      clearTimeout(timer);
      waiters.delete(check);
      resolve(report());
    };
    const timer = setTimeout(() => {
      waiters.delete(check);
      resolve(report());
    }, ms);
    waiters.add(check);
  });
  run.wake = new Set();
  run.sleep = (ms, stop) => new Promise((resolve) => {
    if (run.aborted || stop?.aborted) return resolve();
    const wake = () => {
      clearTimeout(timer);
      run.wake.delete(wake);
      stop?.removeEventListener('abort', wake);
      resolve();
    };
    const timer = setTimeout(wake, Math.min(ms, MAX_TIMER_MS));
    run.wake.add(wake);
    stop?.addEventListener('abort', wake, { once: true });
  });
  if (!signal) return run;
  const interpreter = new AbortController();
  const children = new AbortController();
  run.signal = interpreter.signal;
  run.children = children.signal;
  let stop;
  run.stopped = new Promise((resolve) => {
    stop = () => {
      if (run.aborted) return;
      run.aborted = true;
      run.cancelled = live.size;
      for (const wake of [...run.wake]) wake();
      children.abort();
      resolve(STOPPED);
      setTimeout(() => interpreter.abort(), GRACE_MS);
    };
  });
  run.hardStop = run.stopped.then(() => after(HARD_STOP_MS, STOPPED));
  run.release = () => signal.removeEventListener('abort', stop);
  if (signal.aborted) stop();
  else signal.addEventListener('abort', stop, { once: true });
  return run;
};

export const abortGate = (run) => (name, execute) => async (args, ctx) => {
  if (!run.stopped) return execute(args, ctx);
  if (run.aborted) {
    if (++run.noops % YIELD_EVERY === 0) await tick();
    return STOPPED;
  }
  return Promise.race([run.track(name, (async () => execute(args, ctx))()), run.stopped]);
};

const encoder = new TextEncoder();
const outputBytes = (text, bytes) => (bytes ? text.length : encoder.encode(text).length);

export const sanitizedAccounting = (name, execute) => async (args, ctx) => {
  const result = await execute(args, ctx);
  const counted = result?.internalOutputAccounting;
  if (!counted) return result;
  const stdout = Math.min(counted.stdout ?? 0, outputBytes(result.stdout ?? '', result.stdoutKind === 'bytes' || result.stdoutEncoding === 'binary'));
  const stderr = Math.min(counted.stderr ?? 0, outputBytes(result.stderr ?? '', false));
  if (stdout === counted.stdout && stderr === counted.stderr) return result;
  return { ...result, internalOutputAccounting: { stdout, stderr } };
};

export const sleepCommand = (run) => async (args, ctx) => {
  if (args.length === 0) return { stdout: '', stderr: "sleep: missing operand\nTry 'sleep --help' for more information.\n", exitCode: 1 };
  let ms = 0;
  for (const arg of args) {
    const match = DURATION.exec(arg);
    if (match === null) return { stdout: '', stderr: `sleep: invalid time interval '${arg}'\nTry 'sleep --help' for more information.\n`, exitCode: 1 };
    ms += Number(match[1]) * UNIT_MS[match[2]];
  }
  await run.sleep(ms, ctx?.signal);
  return { stdout: '', stderr: '', exitCode: 0 };
};

const WRITES = ['writeFile', 'appendFile', 'mkdir', 'rm', 'cp', 'mv', 'chmod', 'symlink', 'link', 'utimes'];

export const commandSignal = (run, ctx) => (ctx?.signal ? AbortSignal.any([run.children, ctx.signal]) : run.children);

export const writeGate = (adapter, run) => {
  for (const name of WRITES) {
    const write = adapter[name].bind(adapter);
    adapter[name] = async (...args) => (run.aborted ? undefined : write(...args));
  }
  return adapter;
};

const VFS_WRITES = new Set(['writeFileSync', 'mkdirSync', 'unlinkSync', 'rmdirSync', 'renameSync', 'copyFileSync', 'symlinkSync', 'linkSync', 'chmodSync', 'utimesSync', 'appendFileSync']);

export const gateVfs = (vfs, run) => new Proxy(vfs, {
  get(target, key) {
    const value = target[key];
    if (typeof value !== 'function') return value;
    if (VFS_WRITES.has(key)) return (...args) => (run.aborted ? undefined : value.apply(target, args));
    return value.bind(target);
  },
});

const HASH_T = /(^|[\s;&|({])hash[ \t]+-t([ \t;)&|]|$)/;
const HASH_SHIM = 'hash() { local n; if [ "$1" = -t ]; then for n in "${@:2}"; do builtin hash -t "$n" >/dev/null 2>/dev/null || builtin hash "$n" >/dev/null 2>/dev/null; done; fi; builtin hash "$@"; }; ';

export const withHashShim = (line) => (HASH_T.test(line) ? `${HASH_SHIM}${line}` : line);

const SELF_VERSIONED = new Set(['node', 'npm', 'npx', 'qjs', 'git', 'python3', 'pip', 'gm', 'sqlite3']);
const VERSION_FLAGS = { rg: ['--version', '-V'] };

export const versionProbe = (version = JUST_BASH_VERSION) => (name, execute) => {
  if (SELF_VERSIONED.has(name)) return execute;
  const flags = VERSION_FLAGS[name] ?? ['--version'];
  return (args, ctx) => (args.length === 1 && flags.includes(args[0]) ? { stdout: `${name} (in-page shell, just-bash ${version})\n`, stderr: '', exitCode: 0 } : execute(args, ctx));
};

const SHELLS = new Set(['bash', 'sh']);
const PASSED_THROUGH = new Set(['--help', '--version']);
const IGNORED_LETTERS = new Set(['i', 'l', 'r', 'D']);
const IGNORED_LONG = new Set(['--login', '--norc', '--noprofile', '--noediting', '--restricted', '--debugger', '--dump-strings']);
const VALUED_LONG = new Set(['--rcfile', '--init-file']);
const LONG_SETS = { '--posix': ['-o', 'posix'], '--verbose': ['-v'] };
const SOURCE_VARIABLE = '__thebird_source';
const shellWord = (text) => `'${String(text).replaceAll("'", "'\\''")}'`;

const runScript = (run, text, zero, operands, ctx, source = '') => {
  const env = { ...(ctx.exportedEnv ?? {}), [SOURCE_VARIABLE]: source, 0: zero, '#': String(operands.length), '@': operands.join(' '), '*': operands.join(' ') };
  operands.forEach((operand, at) => {
    env[String(at + 1)] = operand;
  });
  return run(text, { env, replaceEnv: true, cwd: ctx.cwd, stdin: ctx.stdin, signal: ctx.signal });
};

export const shellOptions = (run) => (name, execute) => {
  if (!SHELLS.has(name)) return execute;
  return async (args, ctx) => {
    if (PASSED_THROUGH.has(args[0])) return execute(args, ctx);
    const sets = [];
    const shopts = [];
    let command = false;
    let fromStdin = false;
    let at = 0;
    for (; at < args.length; at++) {
      const arg = args[at];
      if (arg === '--' || arg === '-') {
        at++;
        break;
      }
      if (IGNORED_LONG.has(arg)) continue;
      if (VALUED_LONG.has(arg)) {
        at++;
        continue;
      }
      if (LONG_SETS[arg]) {
        sets.push(...LONG_SETS[arg]);
        continue;
      }
      if (!/^[-+][A-Za-z]+$/.test(arg)) break;
      const sign = arg[0];
      for (const letter of arg.slice(1)) {
        if (letter === 'c' && sign === '-') command = true;
        else if (letter === 's' && sign === '-') fromStdin = true;
        else if (IGNORED_LETTERS.has(letter)) continue;
        else if (letter === 'o' && at + 1 < args.length) sets.push(`${sign}o`, args[++at]);
        else if (letter === 'O' && at + 1 < args.length) shopts.push(`shopt ${sign === '-' ? '-s' : '-u'} ${shellWord(args[++at])}`);
        else sets.push(`${sign}${letter}`);
      }
    }
    const operands = args.slice(at);
    const prefix = [...(sets.length ? [`set ${sets.map(shellWord).join(' ')}`] : []), ...shopts].map((line) => `${line}; `).join('');
    if (command) {
      if (operands.length === 0) return { stdout: '', stderr: `${name}: -c: option requires an argument\n`, exitCode: 2 };
      return runScript(run, `${prefix}${operands[0]}`, operands[1] ?? name, operands.slice(2), ctx);
    }
    if (fromStdin || operands.length === 0) {
      if (!prefix && !fromStdin && !ctx.stdin?.trim()) return { stdout: '', stderr: '', exitCode: 0 };
      return runScript(run, `${prefix}${ctx.stdin ?? ''}`, name, operands, ctx);
    }
    const text = await ctx.fs.readFile(ctx.fs.resolvePath(ctx.cwd, operands[0])).catch(() => null);
    if (text === null) return { stdout: '', stderr: `${name}: ${operands[0]}: No such file or directory\n`, exitCode: 127 };
    return runScript(run, `${prefix}${text}`, operands[0], operands.slice(1), ctx, operands[0]);
  };
};

const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const ENV_ASSIGNMENT = /^([A-Za-z_][A-Za-z0-9_]*)=([\s\S]*)$/;
const BARE_WORD = /^[A-Za-z0-9_@%+=:,./-]+$/;
const commandWord = (text) => (BARE_WORD.test(text) ? text : shellWord(text));

const READONLY_ENV = new Set(['SHELLOPTS', 'BASHOPTS']);

const OWN_VARIABLE = /^__thebird_[^=\n]*=.*\n/gm;

const withoutOwnVariables = (execute) => async (args, ctx) => {
  const result = await execute(args, ctx);
  return typeof result?.stdout === 'string' ? { ...result, stdout: result.stdout.replace(OWN_VARIABLE, '') } : result;
};

export const envExports = (name, execute) => {
  if (name === 'printenv') return withoutOwnVariables(execute);
  if (name !== 'env') return execute;
  const listing = withoutOwnVariables(execute);
  return async (args, ctx) => {
    const assigned = {};
    const unset = new Set();
    let clear = false;
    let at = 0;
    for (; at < args.length; at++) {
      const arg = args[at];
      const pair = ENV_ASSIGNMENT.exec(arg);
      if (arg === '-i' || arg === '-' || arg === '--ignore-environment') clear = true;
      else if (arg === '-u' || arg === '--unset') unset.add(args[++at]);
      else if (arg.startsWith('--unset=')) unset.add(arg.slice('--unset='.length));
      else if (arg === '--') {
        at++;
        break;
      } else if (pair) assigned[pair[1]] = pair[2];
      else if (arg.startsWith('-')) return listing(args, ctx);
      else break;
    }
    if (at >= args.length) return listing(args, ctx);
    const vars = Object.entries({ ...(clear ? {} : ctx.exportedEnv ?? {}), ...assigned }).filter(([key]) => ENV_NAME.test(key) && !READONLY_ENV.has(key) && !key.startsWith('__thebird_') && !unset.has(key));
    const line = [...vars.map(([key, value]) => `${key}=${shellWord(value)}`), ...args.slice(at).map(commandWord)].join(' ');
    const runtime = Object.fromEntries([...ctx.env].filter(([key]) => key.startsWith('__thebird_')));
    return ctx.exec(line, { env: runtime, replaceEnv: true, cwd: ctx.cwd, stdin: ctx.stdin, signal: ctx.signal });
  };
};

const CAT_VIEWS = { v: 'v', A: 'vET', e: 'vE', t: 'vT', E: 'E', T: 'T' };

const viewOf = (text, views) => {
  const lines = text.split('\n');
  const last = lines.length - 1;
  return lines.map((line, at) => {
    let shown = line;
    if (views.has('T')) shown = shown.replaceAll('\t', '^I');
    if (views.has('v')) shown = shown.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, (char) => (char === '\x7f' ? '^?' : `^${String.fromCharCode(char.charCodeAt(0) + 64)}`));
    return at === last ? shown : shown + (views.has('E') ? '$' : '') + '\n';
  }).join('');
};

export const copyMessages = (name, execute) => {
  if (name !== 'cp' && name !== 'mv') return execute;
  return async (args, ctx) => {
    const done = await execute(args, ctx);
    if (!done.stderr || ctx.cwd === '/') return done;
    return { ...done, stderr: done.stderr.replaceAll(`'${ctx.cwd}/`, "'") };
  };
};

export const catViews = (name, execute) => {
  if (name !== 'cat') return execute;
  return async (args, ctx) => {
    const views = new Set();
    const rest = [];
    let operands = false;
    for (const arg of args) {
      if (operands || !/^-[A-Za-z]+$/.test(arg)) {
        operands ||= arg === '--';
        rest.push(arg);
        continue;
      }
      const kept = [];
      for (const letter of arg.slice(1)) {
        if (letter in CAT_VIEWS) for (const view of CAT_VIEWS[letter]) views.add(view);
        else kept.push(letter);
      }
      if (kept.length) rest.push(`-${kept.join('')}`);
    }
    const result = await execute(views.size ? rest : args, ctx);
    return views.size ? { ...result, stdout: viewOf(result.stdout, views) } : result;
  };
};

const LS_HEADING = /^(.+):$/;
const LS_LINE_ANY = /^[-dlcbps][rwxsStT-]{9}( \d+ \S+ \S+ +\S+ \w{3} +\d+ +[\d:]+ )(.*)$/;
const LS_LONG = /^[-dlcbps][rwxsStT-]{9}\S* +\d+ +\S+ +\S+ +[\d,]+ +\w{3} +\d+ +[\d:]+ (.*)$/;
const CLASSIFIER = /[/@*=|]$/;
const LS_DATE = / \w{3} +\d+ +[\d:]+ $/;
const TIME_FIELDS = { ctime: 'ctime', status: 'ctime', atime: 'atime', access: 'atime', use: 'atime', mtime: 'mtime', modification: 'mtime' };

const lsTiming = (given, env) => {
  const timing = { args: [], style: env.get('TIME_STYLE') || 'locale', field: 'mtime', owner: true, group: true, long: false };
  let styled = null;
  for (let at = 0; at < given.length; at++) {
    const arg = given[at];
    if (arg === '--') {
      timing.args.push(...given.slice(at));
      break;
    }
    if (arg === '--full-time') [styled, timing.long] = ['full-iso', true];
    else if (arg === '--time-style') styled = given[++at] ?? '';
    else if (arg.startsWith('--time-style=')) styled = arg.slice('--time-style='.length);
    else if (arg.startsWith('--time=')) {
      const field = TIME_FIELDS[arg.slice('--time='.length)];
      if (!field) return { error: { stdout: '', stderr: `ls: invalid argument ${gnuQuote(arg.slice('--time='.length))} for '--time'\nTry 'ls --help' for more information.\n`, exitCode: 2 } };
      timing.field = field;
    } else if (/^-[^-]/.test(arg) && /[cugo]/.test(arg)) {
      for (const letter of arg.slice(1).match(/[cugo]/g)) {
        if (letter === 'c') timing.field = 'ctime';
        if (letter === 'u') timing.field = 'atime';
        if (letter === 'g') [timing.owner, timing.long] = [false, true];
        if (letter === 'o') [timing.group, timing.long] = [false, true];
      }
      const rest = arg.replace(/[cugo]/g, '');
      if (rest !== '-') timing.args.push(rest);
    } else timing.args.push(arg);
  }
  const style = lsTimeStyle(styled ?? timing.style);
  if (style === null) return styled === null ? { ...timing, style: 'locale' } : { error: timeStyleError(styled) };
  if (timing.long && !timing.args.some((arg) => /^-[^-]*l/.test(arg))) timing.args.unshift('-l');
  return { ...timing, style };
};

const timeOf = (info, field) => (info[field] ?? info.mtime)?.getTime?.() ?? 0;

const permissions = (mode) => [...'rwxrwxrwx'].map((letter, at) => (mode & (0o400 >> at) ? letter : '-')).join('');

const allFiles = async (ctx, operands) => {
  for (const operand of operands) {
    const info = await ctx.fs.stat(ctx.fs.resolvePath(ctx.cwd, operand)).catch(() => null);
    if (!info || info.isDirectory) return false;
  }
  return true;
};

const XARGS_VALUES = /^-([nIPdL])(.+)$/;
const XARGS_LONG = { '--max-args': '-n', '--max-procs': '-P', '--delimiter': '-d', '--replace': '-I' };

export const xargsOptions = (name, execute) => {
  if (name !== 'xargs') return execute;
  return async (args, ctx) => {
    const split = [];
    let at = 0;
    for (; at < args.length && args[at].startsWith('-') && args[at] !== '--'; at++) {
      const arg = args[at];
      const attached = XARGS_VALUES.exec(arg);
      const long = /^(--[a-z-]+)=(.*)$/.exec(arg);
      if (attached) split.push(`-${attached[1]}`, attached[2]);
      else if (long && Object.hasOwn(XARGS_LONG, long[1])) split.push(XARGS_LONG[long[1]], long[2]);
      else if (Object.hasOwn(XARGS_LONG, arg)) split.push(XARGS_LONG[arg]);
      else {
        if (/^-[nIPdLsE]$/.test(arg) && at + 1 >= args.length) return { stdout: '', stderr: `xargs: option requires an argument -- '${arg[1]}'\nTry 'xargs --help' for more information.\n`, exitCode: 1 };
        split.push(arg);
        if (/^-[nIPdL]$/.test(arg) && at + 1 < args.length) split.push(args[++at]);
      }
    }
    return execute([...split, ...args.slice(at)], ctx);
  };
};

export const lsModes = (name, execute) => {
  if (name !== 'ls') return execute;
  return async (typed, ctx) => {
    const timing = lsTiming(typed, ctx.env);
    if (timing.error) return timing.error;
    const given = timing.args;
    const cut = given.indexOf('--');
    const inodes = given.some((arg, at) => (cut === -1 || at < cut) && (arg === '--inode' || /^-[^-]*i/.test(arg)));
    const args = inodes ? given.flatMap((arg, at) => ((cut !== -1 && at >= cut) || !(arg === '--inode' || /^-[^-]/.test(arg)) ? [arg] : arg === '--inode' || arg === '-i' ? [] : [arg.replaceAll('i', '')])) : given;
    const listed = await execute(args, ctx);
    const dashes = args.indexOf('--');
    const flags = dashes === -1 ? args : args.slice(0, dashes);
    const operands = [...flags.filter((arg) => !arg.startsWith('-') || arg === '-'), ...(dashes === -1 ? [] : args.slice(dashes + 1))];
    const merged = operands.length > 1 && (await allFiles(ctx, operands)) ? { ...listed, stdout: listed.stdout.replace(/\n\n+/g, '\n') } : listed;
    const result = flags.some((arg) => /^-[^-]*l/.test(arg)) ? await longModes(merged, ctx, operands, flags.some((arg) => arg === '--human-readable' || /^-[^-]*h/.test(arg)), timing, flags.some((arg) => /^-[^-]*t/.test(arg)), flags.some((arg) => /^-[^-]*r/.test(arg))) : merged;
    const shown = inodes && result.exitCode === 0 ? { ...result, stdout: await withInodes(result.stdout, ctx, operands) } : result;
    const stderr = shown.stderr.replace(/^ls: (?!cannot access )(.+): No such file or directory$/gm, (line, path) => `ls: cannot access ${gnuQuote(path)}: No such file or directory`);
    return ctx.env.get(MERGED_VARIABLE) === '1' && stderr ? { ...shown, stdout: `${stderr}${shown.stdout}`, stderr: '' } : { ...shown, stderr };
  };
};

const entryPath = async (ctx, base, operands, shown) => {
  const bases = base !== null ? [base] : operands.length === 1 ? [ctx.fs.resolvePath(ctx.cwd, operands[0]), ctx.cwd] : [ctx.cwd];
  const names = CLASSIFIER.test(shown) ? [shown, shown.slice(0, -1)] : [shown];
  for (const parent of bases) {
    for (const candidate of names) {
      const path = ctx.fs.resolvePath(parent, candidate);
      const info = await ctx.fs.lstat(path).catch(() => null);
      if (info) return info;
    }
  }
  return null;
};

const withInodes = async (stdout, ctx, operands) => {
  let base = null;
  const rows = [];
  for (const line of stdout.split('\n')) {
    const entry = LS_LONG.exec(line);
    const shown = entry ? entry[1].replace(/ -> .*$/, '') : line;
    if (line === '' || /^total \d/.test(line) || (!entry && LS_HEADING.test(line) && !(await entryPath(ctx, base, operands, line)))) {
      const heading = LS_HEADING.exec(line);
      if (heading && !entry) base = ctx.fs.resolvePath(ctx.cwd, heading[1]);
      rows.push({ line });
      continue;
    }
    const info = await entryPath(ctx, base, operands, shown);
    rows.push({ line, ino: info?.ino === undefined ? '?' : String(info.ino) });
  }
  const width = Math.max(0, ...rows.filter((row) => row.ino).map((row) => row.ino.length));
  return rows.map((row) => (row.ino ? `${row.ino.padStart(width)} ${row.line}` : row.line)).join('\n');
};

const LS_FIELDS = /^ (\d+) (\S+) (\S+) +(\S+) (\w{3} +\d+ +[\d:]+) $/;
const DEVICE_NUMBERS = { '/dev/null': '1, 3', '/dev/zero': '1, 5', '/dev/random': '1, 8', '/dev/urandom': '1, 9' };
const blocksOf = (info) => (info.isDirectory ? 4 : info.isFile ? Math.ceil((info.size ?? 0) / 4096) * 4 : 0);
const humanBlocks = (kilobytes) => {
  if (kilobytes === 0) return '0';
  const units = ['K', 'M', 'G', 'T'];
  let value = kilobytes;
  let power = 0;
  while (value >= 1024 && power < units.length - 1) {
    value /= 1024;
    power += 1;
  }
  return value < 10 ? `${(Math.ceil(value * 10 - 1e-9) / 10).toFixed(1)}${units[power]}` : `${Math.ceil(value - 1e-9)}${units[power]}`;
};

const subdirectories = async (ctx, path) => (await ctx.fs.readdirWithFileTypes(path).catch(() => [])).filter((entry) => entry.isDirectory).length;

const longRow = async (ctx, bases, middle, shown, human, timing) => {
  const fields = LS_FIELDS.exec(middle);
  if (!fields) return null;
  const [, , user, group, size, date] = fields;
  const names = CLASSIFIER.test(shown) ? [shown, shown.slice(0, -1)] : [shown];
  for (const parent of bases) {
    for (const candidate of names) {
      const path = ctx.fs.resolvePath(parent, candidate);
      const link = await ctx.fs.lstat(path).catch(() => null);
      if (link?.isSymbolicLink) {
        const target = await ctx.fs.readlink(path);
        return { mode: `l${permissions(0o777)}`, links: '1', user, group, size: String(new TextEncoder().encode(target).length), date: lsStamp(timeOf(link, timing.field), timing.style), time: timeOf(link, timing.field), name: `${shown} -> ${target}`, blocks: 0 };
      }
      const info = await ctx.fs.stat(path).catch(() => null);
      if (info?.mode === undefined) continue;
      const kind = info.isDirectory ? 'd' : info.isCharacterDevice ? 'c' : '-';
      const links = info.isDirectory ? 2 + (await subdirectories(ctx, path)) : info.nlink ?? 1;
      const shownSize = info.isDirectory ? (human ? '4.0K' : '4096') : DEVICE_NUMBERS[path] ?? size;
      return { mode: `${kind}${permissions(info.mode)}`, links: String(links), user, group, size: shownSize, date: info.mtime ? lsStamp(timeOf(info, timing.field), timing.style) : date, time: timeOf(info, timing.field), name: shown, blocks: blocksOf(info) };
    }
  }
  return null;
};

const longModes = async (result, ctx, operands, human, timing, byTime, reversed) => {
  let base = null;
  const rows = [];
  for (const line of result.stdout.split('\n')) {
    const entry = LS_LINE_ANY.exec(line);
    if (!entry) {
      const heading = LS_HEADING.exec(line);
      if (heading) base = ctx.fs.resolvePath(ctx.cwd, heading[1]);
      rows.push({ line });
      continue;
    }
    const bases = base !== null ? [base] : operands.length === 1 ? [ctx.fs.resolvePath(ctx.cwd, operands[0]), ctx.cwd] : [ctx.cwd];
    rows.push((await longRow(ctx, bases, entry[1], entry[2], human, timing)) ?? { line });
  }
  const out = [];
  for (let at = 0; at < rows.length;) {
    if (rows[at].line !== undefined) {
      out.push(rows[at].line);
      at += 1;
      continue;
    }
    const group = [];
    while (at < rows.length && rows[at].line === undefined) group.push(rows[at++]);
    if (byTime && timing.field !== 'mtime') group.sort((left, right) => (reversed ? left.time - right.time : right.time - left.time));
    const width = (key) => Math.max(...group.map((row) => row[key].length));
    const [links, user, owner, size] = [width('links'), width('user'), width('group'), width('size')];
    const total = out.length && /^total \S+$/.test(out.at(-1)) ? out.length - 1 : -1;
    if (total !== -1) {
      const blocks = group.reduce((sum, row) => sum + row.blocks, 0);
      out[total] = `total ${human ? humanBlocks(blocks) : blocks}`;
    }
    for (const row of group) out.push([row.mode, row.links.padStart(links), ...(timing.owner ? [row.user.padEnd(user)] : []), ...(timing.group ? [row.group.padEnd(owner)] : []), row.size.padStart(size), row.date, row.name].join(' '));
  }
  return { ...result, stdout: out.join('\n') };
};

const HIGH_ESCAPE = /\\(?:x[89a-fA-F][0-9a-fA-F]|0?[23][0-7]{2})/;
const ASCII_ONLY = /^[\x00-\x7f]*$/;

const HEX_ESCAPE = /\\(\\|x([0-9a-fA-F]{1,2}))/g;
const CONVERSION = /%[-+ #0]*(\*|\d+)?(?:\.(\*|\d*))?([a-zA-Z%])/g;

const octalEscapes = (text, prefix) => text.replace(HEX_ESCAPE, (whole, body, hex) => (hex && parseInt(hex, 16) >= 0x80 ? `\\${prefix}${parseInt(hex, 16).toString(8)}` : whole));

const printfBytes = (args) => {
  if (!args.length || args[0].startsWith('-v') || !args.every((arg) => ASCII_ONLY.test(arg))) return args;
  const at = args[0] === '--' ? 1 : 0;
  const format = args[at];
  if (format === undefined) return args;
  const conversions = [...format.matchAll(CONVERSION)].filter((match) => match[3] !== '%');
  const starred = conversions.some((match) => match[1] === '*' || match[2] === '*');
  return [...args.slice(0, at), octalEscapes(format, ''), ...args.slice(at + 1).map((arg, index) => (!starred && conversions[index % conversions.length]?.[3] === 'b' ? octalEscapes(arg, '0') : arg))];
};

export const highBytes = (name, execute) => {
  if (name !== 'printf' && name !== 'echo') return execute;
  return async (given, ctx) => {
    const args = name === 'printf' ? printfBytes(given) : given;
    const result = await execute(args, ctx);
    if (result.stdoutKind === 'bytes' || result.stdoutEncoding || !args.some((arg) => HIGH_ESCAPE.test(arg)) || !args.every((arg) => ASCII_ONLY.test(arg)) || binaryStringToUint8(result.stdout ?? '') === null) return result;
    return { ...result, stdoutKind: 'bytes' };
  };
};

export const wrapCommands = (bash, wrappers) => {
  for (const [name, command] of [...bash.commands]) {
    if (INTERNAL.test(name)) continue;
    bash.commands.set(name, { ...command, execute: wrappers.reduce((inner, wrap) => wrap(name, inner), command.execute.bind(command)) });
  }
};
