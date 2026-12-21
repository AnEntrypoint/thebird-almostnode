import { asStdin, fileBytes, stdinBytes } from './shell-bytes.js';
import { binaryStringToUint8 } from './engine/utils/binary-encoding.js';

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
  if (args.length === 0) return { stdout: '', stderr: 'sleep: missing operand\n', exitCode: 1 };
  let ms = 0;
  for (const arg of args) {
    const match = DURATION.exec(arg);
    if (match === null) return { stdout: '', stderr: `sleep: invalid time interval '${arg}'\n`, exitCode: 1 };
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

const SELF_VERSIONED = new Set(['node', 'npm', 'npx', 'qjs', 'git', 'python3', 'pip', 'gm']);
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
const shellWord = (text) => `'${String(text).replaceAll("'", "'\\''")}'`;

const runScript = (run, text, zero, operands, ctx) => {
  const env = { ...(ctx.exportedEnv ?? {}), 0: zero, '#': String(operands.length), '@': operands.join(' '), '*': operands.join(' ') };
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
    return runScript(run, `${prefix}${text}`, operands[0], operands.slice(1), ctx);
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
    return ctx.exec(line, { env: {}, replaceEnv: true, cwd: ctx.cwd, stdin: ctx.stdin, signal: ctx.signal });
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

const LS_LINE = /^[-d][rwx-]{9}( 1 user user +\d+ \w{3} +\d+ +[\d:]+ )(.*)$/;
const LS_HEADING = /^(.+):$/;
const CLASSIFIER = /[/@*=|]$/;
const LS_DATE = / \w{3} +\d+ +[\d:]+ $/;
const DOTS = new Set(['.', '..']);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const RECENT_MS = 4320 * 60 * 60 * 1000;

const lsDate = (date) => {
  const day = `${MONTHS[date.getMonth()]} ${String(date.getDate()).padStart(2, ' ')}`;
  if (date > new Date(Date.now() - RECENT_MS)) return `${day} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return `${day}  ${date.getFullYear()}`;
};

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
        split.push(arg);
        if (/^-[nIPdL]$/.test(arg) && at + 1 < args.length) split.push(args[++at]);
      }
    }
    return execute([...split, ...args.slice(at)], ctx);
  };
};

export const lsModes = (name, execute) => {
  if (name !== 'ls') return execute;
  return async (args, ctx) => {
    const listed = await execute(args, ctx);
    const dashes = args.indexOf('--');
    const flags = dashes === -1 ? args : args.slice(0, dashes);
    const operands = [...flags.filter((arg) => !arg.startsWith('-') || arg === '-'), ...(dashes === -1 ? [] : args.slice(dashes + 1))];
    const result = operands.length > 1 && (await allFiles(ctx, operands)) ? { ...listed, stdout: listed.stdout.replace(/\n\n+/g, '\n') } : listed;
    if (!flags.some((arg) => /^-[^-]*l/.test(arg))) return result;
    let base = null;
    const lines = await Promise.all(result.stdout.split('\n').map(async (line) => {
      const entry = LS_LINE.exec(line);
      if (!entry) {
        const heading = LS_HEADING.exec(line);
        if (heading) base = ctx.fs.resolvePath(ctx.cwd, heading[1]);
        return line;
      }
      const [, middle, shown] = entry;
      const bases = base !== null ? [base] : operands.length === 1 ? [ctx.fs.resolvePath(ctx.cwd, operands[0]), ctx.cwd] : [ctx.cwd];
      const names = CLASSIFIER.test(shown) ? [shown, shown.slice(0, -1)] : [shown];
      for (const parent of bases) {
        for (const candidate of names) {
          const path = ctx.fs.resolvePath(parent, candidate);
          const link = await ctx.fs.lstat(path).catch(() => null);
          if (link?.isSymbolicLink) return `l${permissions(0o777)}${middle}${shown} -> ${await ctx.fs.readlink(path)}`;
          const info = await ctx.fs.stat(path).catch(() => null);
          const kind = info?.isDirectory ? 'd' : path === '/dev/null' ? 'c' : '-';
          if (info?.mode !== undefined) return `${kind}${permissions(info.mode)}${DOTS.has(shown) && info.mtime ? middle.replace(LS_DATE, ` ${lsDate(info.mtime)} `) : middle}${shown}`;
        }
      }
      return line;
    }));
    return { ...result, stdout: lines.join('\n') };
  };
};

const OD_TYPES = new Set(['x1', 'c', 'o', 'o1']);
const OD_RADIXES = new Set(['n', 'o']);
const odRefusal = (arg) => ({ stdout: '', stderr: `od: ${arg} is not supported in the in-page shell; it prints bytes with -c, -t x1, -t c or -t o1, addresses with -A n or -A o, and takes -j and -N\n`, exitCode: 1 });

const OD_SIZE = /^(0x[0-9a-f]+|0[0-7]*|[1-9]\d*)(b|k|K|kB|KB|m|M|MB)?$/i;
const OD_UNITS = { b: 512, k: 1024, K: 1024, kB: 1000, KB: 1000, m: 1048576, M: 1048576, MB: 1000000 };
const odSize = (text) => {
  const match = OD_SIZE.exec(text ?? '');
  if (!match) return null;
  const digits = match[1];
  const value = /^0x/i.test(digits) ? parseInt(digits, 16) : digits.length > 1 && digits.startsWith('0') ? parseInt(digits, 8) : Number(digits);
  return value * (OD_UNITS[match[2]] ?? 1);
};

export const odFormats = (name, execute) => {
  if (name !== 'od') return execute;
  return async (args, ctx) => {
    const kept = [];
    const names = [];
    let skip = 0;
    let count = null;
    let addressed = true;
    for (let at = 0; at < args.length; at++) {
      const arg = args[at];
      const option = /^-([tA])(.*)$/.exec(arg);
      if (option) {
        const value = option[2] || args[++at];
        if (option[1] === 't' && !OD_TYPES.has(value)) return odRefusal(`-t ${value ?? ''}`.trim());
        if (option[1] === 'A' && !OD_RADIXES.has(value)) return odRefusal(`-A ${value ?? ''}`.trim());
        if (option[1] === 't') kept.push('-t', value);
        else if (value === 'n') {
          kept.push('-An');
          addressed = false;
        }
        continue;
      }
      const range = /^(?:-([jN])(.*)|--(skip-bytes|read-bytes)(?:=(.*))?)$/.exec(arg);
      if (range) {
        const flag = range[1] ?? (range[3] === 'skip-bytes' ? 'j' : 'N');
        const text = range[2] || range[4] || args[++at];
        const value = odSize(text);
        if (value === null) return { stdout: '', stderr: `od: invalid -${flag} argument '${text ?? ''}'\n`, exitCode: 1 };
        if (flag === 'j') skip = value;
        else count = value;
        continue;
      }
      if (arg === '-v') continue;
      if (arg !== '-' && arg !== '-c' && arg.startsWith('-')) return odRefusal(arg);
      if (arg === '-c') kept.push(arg);
      else names.push(arg);
    }
    const addresses = (result) => (addressed && typeof result.stdout === 'string' ? { ...result, stdout: result.stdout.replace(/^([0-7]{7,}) (?= )/gm, '$1').replace(/^[0-7]{7,}/gm, (address) => (parseInt(address, 8) + skip).toString(8).padStart(7, '0')) } : result);
    if (!names.length && skip === 0 && count === null) return addresses(await execute(kept, ctx));
    const parts = [];
    for (const name of names.length ? names : ['-']) {
      if (name === '-') {
        parts.push(stdinBytes(ctx.stdin));
        continue;
      }
      const read = await fileBytes(name, ctx);
      if (read.error) return { stdout: '', stderr: `od: ${name}: ${read.error}\n`, exitCode: 1 };
      parts.push(read.bytes);
    }
    const joined = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
    parts.reduce((at, part) => (joined.set(part, at), at + part.length), 0);
    if (skip > joined.length) return { stdout: '', stderr: 'od: cannot skip past end of combined input\n', exitCode: 1 };
    return addresses(await execute(kept, { ...ctx, stdin: asStdin(joined.subarray(skip, count === null ? undefined : skip + count)) }));
  };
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
