import * as pathShim from './shims/path.js';

export const JZ_VERSION = '1.0.3';
export const NODE_VERSION = `v22.0.0-jz.${JZ_VERSION}`;

const NODE_USAGE = 'usage: node [-e <code> | -p <code> | <file.js>] [args...]';
const JZ_USAGE = 'usage: jz <file.js> [-o <out.wasm|out.wat|->] [--wat] [-O0|-O2|-O3|-Os] [-D NAME=VALUE] [args...]';
const OPT_LEVELS = { 0: false, 2: true, 3: 'speed', s: 'size' };
const RELATIVE_SPECIFIER = /\b(?:from|import)\s*\(?\s*(['"])(\.{1,2}\/[^'"\n]*)\1/g;
const MODULE_SYNTAX = /^[ \t]*(?:import\s*(?:[\w$*"'{])|export\b)/m;
const PRELUDE = 'import { dyn as thebirdDyn } from "__jz"; const thebirdN = thebirdDyn().length; ';
const WRAP_OPEN = 'export const thebirdRun = () => { try { ';
const WRAP_CLOSE = '\n} catch (thebirdE) { console.error(thebirdE && thebirdE.message !== undefined ? thebirdE.name + ": " + thebirdE.message : "Uncaught " + thebirdE); return 1 } return 0 }';
const LAST_VALUE = 'thebirdValue';

let jzModule = null;
let acornModule = null;
let defaultFs = null;

const loadJz = () => (jzModule ??= import('./vendor/jz/jz.js'));
const loadAcorn = () => (acornModule ??= import('./vendor/acorn.mjs'));
const loadDefaultFs = () => (defaultFs ??= import('./shims/fs.js'));

class JzExit extends Error {
  constructor(code) {
    super(`exit ${code}`);
    this.exitCode = code;
    this.jzExit = true;
  }
}

class JzAbort extends Error {
  constructor() {
    super('cancelled');
    this.jzExit = true;
    this.jzAbort = true;
  }
}

const quote = (text) => `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n')}'`;
const KEY = /^[A-Za-z_$][\w$]*$/;

const inspect = (value, depth = 0, seen = new Set()) => {
  if (typeof value === 'string') return depth ? quote(value) : value;
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'bigint') return `${value}n`;
  if (typeof value === 'number') return Object.is(value, -0) ? '-0' : String(value);
  if (typeof value === 'function') return `[Function: ${value.name || '(anonymous)'}]`;
  if (typeof value !== 'object') return String(value);
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (seen.has(value)) return '[Circular]';
  if (depth > 2) return Array.isArray(value) ? '[Array]' : '[Object]';
  seen.add(value);
  try {
    const next = (item) => inspect(item, depth + 1, seen);
    const wrap = (prefix, items, open, close) => (items.length ? `${prefix}${open} ${items.join(', ')} ${close}` : `${prefix}${open}${close}`);
    if (Array.isArray(value)) return wrap('', value.map(next), '[', ']');
    if (ArrayBuffer.isView(value)) return wrap(`${value.constructor.name}(${value.length}) `, [...value].map(next), '[', ']');
    if (value instanceof Map) return wrap(`Map(${value.size}) `, [...value].map(([key, item]) => `${next(key)} => ${next(item)}`), '{', '}');
    if (value instanceof Set) return wrap(`Set(${value.size}) `, [...value].map(next), '{', '}');
    const name = value.constructor && value.constructor !== Object ? `${value.constructor.name} ` : '';
    return wrap(name, Object.keys(value).map((key) => `${KEY.test(key) ? key : quote(key)}: ${next(value[key])}`), '{', '}');
  } finally {
    seen.delete(value);
  }
};

const FORMAT_TOKEN = /%[sdifjoO%]/g;

const formatArgs = (args) => {
  if (typeof args[0] !== 'string' || !args[0].includes('%')) return args.map((arg) => inspect(arg)).join(' ');
  const rest = args.slice(1);
  const head = args[0].replace(FORMAT_TOKEN, (token) => {
    if (token === '%%') return '%';
    if (!rest.length) return token;
    const value = rest.shift();
    if (token === '%s') return typeof value === 'string' ? value : inspect(value, 1);
    if (token === '%d' || token === '%i' || token === '%f') return String(token === '%i' ? parseInt(value) : Number(value));
    if (token === '%j') return JSON.stringify(value);
    return inspect(value, 1);
  });
  return [head, ...rest.map((arg) => inspect(arg))].join(' ');
};

const createSession = (signal) => {
  const state = { stdout: '', stderr: '', exitCode: null, aborted: false, failed: false };
  const timers = new Set();
  const intervals = new Set();
  const pending = new Set();
  let woken = false;
  let resolveIdle = null;
  const session = {
    state,
    timers,
    intervals,
    pending,
    stopped: () => state.aborted || state.exitCode !== null,
    check() {
      if (state.aborted) throw new JzAbort();
      if (state.exitCode !== null) throw new JzExit(state.exitCode);
    },
    write(stream, text) {
      if (!session.stopped()) state[stream] += text;
    },
    exit(code) {
      session.check();
      const parsed = Number(code ?? 0);
      state.exitCode = Number.isFinite(parsed) ? parsed & 255 : 1;
      session.wake();
      return new JzExit(state.exitCode);
    },
    wake() {
      woken = true;
      resolveIdle?.();
    },
    idle: () => {
      if (woken) {
        woken = false;
        return Promise.resolve();
      }
      return new Promise((resolve) => {
        resolveIdle = () => {
          resolveIdle = null;
          woken = false;
          resolve();
        };
      });
    },
    track(value) {
      if (value && typeof value.then === 'function') {
        pending.add(value);
        const done = () => {
          pending.delete(value);
          session.wake();
        };
        value.then(done, done);
      }
      return value;
    },
    fail(error) {
      if (error?.jzAbort) return;
      if (error?.jzExit) return;
      state.failed = true;
      session.write('stderr', `${describe(error)}\n`);
    },
  };
  if (signal) {
    const abort = () => {
      state.aborted = true;
      for (const handle of timers) clearTimeout(handle);
      for (const handle of intervals) clearInterval(handle);
      timers.clear();
      intervals.clear();
      session.wake();
    };
    if (signal.aborted) abort();
    else signal.addEventListener('abort', abort, { once: true });
  }
  return session;
};

const describe = (error) => {
  if (typeof WebAssembly !== 'undefined' && error instanceof WebAssembly.Exception) return 'Uncaught exception';
  if (error && typeof error === 'object' && error.message !== undefined) {
    const name = error.name ?? 'Error';
    return error.message.startsWith(`${name}:`) ? error.message : `${name}: ${error.message}`;
  }
  return `Uncaught ${error}`;
};

const installGlobals = (session) => {
  const realConsole = globalThis.console;
  const originals = {
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    setInterval: globalThis.setInterval,
    clearInterval: globalThis.clearInterval,
  };
  const real = Object.fromEntries(Object.entries(originals).map(([name, fn]) => [name, fn.bind(globalThis)]));
  const guarded = (callback) => (...args) => {
    try {
      callback(...args);
    } catch (error) {
      session.fail(error);
    }
    session.wake();
  };
  const line = (stream) => (...args) => session.write(stream, `${formatArgs(args)}\n`);
  globalThis.console = {
    ...realConsole,
    log: line('stdout'),
    info: line('stdout'),
    debug: line('stdout'),
    dir: line('stdout'),
    table: line('stdout'),
    error: line('stderr'),
    warn: line('stderr'),
    trace: line('stderr'),
  };
  globalThis.setTimeout = (callback, delay, ...rest) => {
    if (session.stopped()) return 0;
    const handle = real.setTimeout(
      guarded(() => {
        session.timers.delete(handle);
        callback(...rest);
      }),
      delay,
    );
    session.timers.add(handle);
    return handle;
  };
  globalThis.clearTimeout = (handle) => {
    session.timers.delete(handle);
    real.clearTimeout(handle);
    session.wake();
  };
  globalThis.setInterval = (callback, delay, ...rest) => {
    if (session.stopped()) return 0;
    const handle = real.setInterval(guarded(() => callback(...rest)), delay);
    session.intervals.add(handle);
    return handle;
  };
  globalThis.clearInterval = (handle) => {
    session.intervals.delete(handle);
    real.clearInterval(handle);
  };
  session.defer = () => new Promise((resolve) => real.setTimeout(resolve, 0));
  return () => {
    for (const handle of session.timers) real.clearTimeout(handle);
    for (const handle of session.intervals) real.clearInterval(handle);
    session.timers.clear();
    session.intervals.clear();
    globalThis.console = realConsole;
    Object.assign(globalThis, originals);
  };
};

const entryName = (entry) => (typeof entry === 'string' ? entry : entry?.name ?? String(entry));

const buildHost = ({ fs, cwd, argv, file, env, session }) => {
  const abs = (path) => pathShim.resolve(cwd, String(path));
  const guard = (fn) => (...args) => {
    session.check();
    return session.track(fn(...args));
  };
  const options = (value) => value ?? undefined;
  const stat = (path) => fs.statSync(abs(path));
  const fsModule = {
    readFileSync: guard((path, encoding) => fs.readFileSync(abs(path), options(encoding))),
    writeFileSync: guard((path, data) => {
      fs.writeFileSync(abs(path), data);
    }),
    appendFileSync: guard((path, data) => {
      if (fs.appendFileSync) fs.appendFileSync(abs(path), data);
      else {
        const target = abs(path);
        const previous = fs.existsSync(target) ? String(fs.readFileSync(target, 'utf8')) : '';
        fs.writeFileSync(target, previous + data);
      }
    }),
    existsSync: guard((path) => Boolean(fs.existsSync(abs(path)))),
    readdirSync: guard((path) => fs.readdirSync(abs(path)).map(entryName)),
    mkdirSync: guard((path, opts) => {
      fs.mkdirSync(abs(path), options(opts) ?? { recursive: true });
    }),
    unlinkSync: guard((path) => {
      fs.unlinkSync(abs(path));
    }),
    rmSync: guard((path, opts) => {
      fs.rmSync(abs(path), options(opts));
    }),
    renameSync: guard((from, to) => {
      fs.renameSync(abs(from), abs(to));
    }),
    isDirectory: guard((path) => Boolean(fs.existsSync(abs(path)) && stat(path).isDirectory())),
    isFile: guard((path) => Boolean(fs.existsSync(abs(path)) && stat(path).isFile())),
    fileSize: guard((path) => Number(stat(path).size)),
    statSync: guard((path) => {
      const info = stat(path);
      return { dir: info.isDirectory(), file: info.isFile(), bytes: Number(info.size), mtimeMs: Number(info.mtimeMs ?? 0) };
    }),
  };
  const pathModule = {
    join: (...parts) => pathShim.join(...parts.map(String)),
    resolve: (...parts) => pathShim.resolve(cwd, ...parts.map(String)),
    dirname: (path) => pathShim.dirname(String(path)),
    basename: (path, ext) => pathShim.basename(String(path), ext === undefined || ext === null ? undefined : String(ext)),
    extname: (path) => pathShim.extname(String(path)),
    relative: (from, to) => pathShim.relative(abs(from), abs(to)),
    normalize: (path) => pathShim.normalize(String(path)),
    isAbsolute: (path) => pathShim.isAbsolute(String(path)),
  };
  const processModule = {
    argv: () => ['node', ...(file ? [file] : []), ...argv],
    cwd: () => cwd,
    env: (name) => env[name],
    exit: (code) => {
      throw session.exit(code);
    },
    write: guard((text) => {
      session.write('stdout', String(text));
    }),
    writeError: guard((text) => {
      session.write('stderr', String(text));
    }),
  };
  return { fs: fsModule, path: pathModule, process: processModule };
};

const withNodeAliases = (modules) => {
  const all = {};
  for (const [name, members] of Object.entries(modules)) {
    all[name] = members;
    all[`node:${name}`] = members;
  }
  return all;
};

const mergeImports = (base, extra) => {
  const merged = { ...base };
  for (const [name, members] of Object.entries(extra ?? {})) merged[name] = { ...(merged[name] ?? {}), ...members };
  return merged;
};

const hostImportsFor = (options) => mergeImports(withNodeAliases(buildHost(options)), options.imports);

const readSource = (fs, path) => {
  for (const candidate of [path, `${path}.js`, pathShim.join(path, 'index.js')]) {
    if (fs.existsSync(candidate) && !fs.statSync(candidate).isDirectory()) return { path: candidate, text: String(fs.readFileSync(candidate, 'utf8')) };
  }
  return null;
};

export const resolveModules = (source, baseDir, fs) => {
  const modules = {};
  const origins = {};
  const visit = (text, dir) => {
    for (const match of text.matchAll(RELATIVE_SPECIFIER)) {
      const specifier = match[2];
      const found = readSource(fs, pathShim.resolve(dir, specifier));
      if (!found) throw new Error(`Cannot find module '${specifier}' imported from ${dir}`);
      if (specifier in modules) {
        if (origins[specifier] !== found.path) throw new Error(`the specifier '${specifier}' names both ${origins[specifier]} and ${found.path}; jz keys bundled modules by specifier`);
        continue;
      }
      modules[specifier] = found.text;
      origins[specifier] = found.path;
      visit(found.text, pathShim.dirname(found.path));
    }
  };
  visit(source, baseDir);
  return modules;
};

const hasModuleSyntax = (source) => MODULE_SYNTAX.test(source);

const stripShebang = (source) => (source.startsWith('#!') ? `//${source.slice(2)}` : source);

export const prepareSource = (source) => {
  const text = stripShebang(source);
  if (hasModuleSyntax(text)) return { code: PRELUDE + text, wrapped: false };
  return { code: `${PRELUDE}${WRAP_OPEN}${text}${WRAP_CLOSE}`, wrapped: true };
};

export const withLastValue = async (source) => {
  const acorn = await loadAcorn();
  let program;
  try {
    program = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'script', allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true });
  } catch {
    return source;
  }
  const last = program.body.at(-1);
  if (!last || last.type !== 'ExpressionStatement' || last.directive) return source;
  const expression = source.slice(last.expression.start, last.expression.end);
  return `${source.slice(0, last.start)}const ${LAST_VALUE} = (${expression}); if (${LAST_VALUE} !== undefined) console.log(String(${LAST_VALUE}));${source.slice(last.end)}`;
};

const baseOptionsOf = async ({ fs, cwd = '/workspace', argv = [], file = null, env = {}, imports = {}, signal, session }) => ({
  fs: fs ?? (await loadDefaultFs()),
  cwd,
  argv,
  file,
  env,
  imports,
  signal,
  session,
});

const runLocked = async (options) => {
  const session = createSession(options.signal);
  const { state } = session;
  let result;
  let restore = null;
  try {
    session.check();
    const base = await baseOptionsOf({ ...options, session });
    const jz = await loadJz();
    const host = hostImportsFor(base);
    const plan = prepareSource(options.source);
    const baseDir = options.baseDir ?? (options.file ? pathShim.dirname(pathShim.resolve(base.cwd, options.file)) : base.cwd);
    const modules = resolveModules(plan.code, baseDir, base.fs);
    restore = installGlobals(session);
    const compileOptions = { imports: mergeImports(host, { __jz: { dyn: () => '' } }), ...(Object.keys(modules).length ? { modules } : {}), ...(options.define ? { define: options.define } : {}) };
    const instance = jz.default(plan.code, compileOptions);
    session.check();
    if (plan.wrapped) {
      if (instance.exports.thebirdRun() !== 0) state.failed = true;
    } else if (typeof instance.exports.main === 'function') {
      result = await session.track(instance.exports.main());
    }
    const busy = () => session.timers.size > 0 || session.pending.size > 0;
    while (!session.stopped()) {
      if (busy()) await session.idle();
      else {
        await session.defer();
        if (!busy()) break;
      }
    }
  } catch (error) {
    session.fail(error);
  } finally {
    restore?.();
  }
  const cancelled = state.aborted;
  if (cancelled) state.stderr += 'cancelled\n';
  const exitCode = cancelled ? 130 : state.exitCode ?? (state.failed ? 1 : 0);
  return { stdout: state.stdout, stderr: state.stderr, exitCode, result, cancelled };
};

let queue = Promise.resolve();

export const runJz = (options) => {
  const run = queue.then(() => runLocked(options));
  queue = run.catch(() => {});
  return run;
};

export const compileJz = async ({ source, fs, cwd = '/workspace', file = null, argv = [], env = {}, imports = {}, wat = false, optimize, define, baseDir }) => {
  const session = createSession(null);
  const base = await baseOptionsOf({ fs, cwd, argv, file, env, imports, session });
  const jz = await loadJz();
  const text = stripShebang(source);
  const dir = baseDir ?? (file ? pathShim.dirname(pathShim.resolve(base.cwd, file)) : base.cwd);
  const modules = resolveModules(text, dir, base.fs);
  const options = {
    imports: hostImportsFor(base),
    ...(Object.keys(modules).length ? { modules } : {}),
    ...(wat ? { wat: true } : {}),
    ...(optimize === undefined ? {} : { optimize }),
    ...(define ? { define } : {}),
  };
  return jz.compile(text, options);
};

const finish = (name, reply) => {
  const stdout = reply.stdout.trimEnd();
  if (reply.exitCode === 0) return stdout;
  if (reply.cancelled) throw Object.assign(new Error('cancelled'), { exitCode: 130, stdout: 'cancelled\n' });
  const text = reply.stderr.trimEnd() || `${name} exited ${reply.exitCode} with no output`;
  throw Object.assign(new Error(text), { exitCode: reply.exitCode, stdout: stdout ? `${stdout}\n${text}\n` : `${text}\n` });
};

const fail = (message, exitCode = 1) => Object.assign(new Error(message), { exitCode, stdout: `${message}\n` });

const loadScript = async (file, cwd, fs) => {
  const system = fs ?? (await loadDefaultFs());
  const found = readSource(system, pathShim.resolve(cwd, file));
  if (!found) throw fail(`Error: Cannot find module '${pathShim.resolve(cwd, file)}'`);
  return found;
};

const sessionOptions = (opts) => ({ fs: opts.fs, env: opts.env, imports: opts.imports, signal: opts.signal });

export const jzNode = async (argv, cwd, opts = {}) => {
  const args = [...argv];
  let code = null;
  let print = false;
  while (args.length && args[0].startsWith('-') && args[0] !== '-') {
    const flag = args.shift();
    if (flag === '-v' || flag === '--version') return NODE_VERSION;
    if (['-e', '--eval', '-p', '--print', '-pe'].includes(flag)) {
      print = flag === '-p' || flag === '--print' || flag === '-pe';
      code = args.shift();
      if (code === undefined) throw fail(`node: ${flag} requires an argument`);
      break;
    }
  }
  if (code !== null) {
    const source = print ? await withLastValue(code) : code;
    return finish('node', await runJz({ ...sessionOptions(opts), source, argv: args, cwd }));
  }
  if (!args.length) throw fail(NODE_USAGE);
  const file = args.shift();
  const found = await loadScript(file, cwd, opts.fs);
  return finish('node', await runJz({ ...sessionOptions(opts), source: found.text, argv: args, cwd, file: found.path }));
};

export const jzQjs = (argv, cwd, opts = {}) => {
  if (argv.length !== 2 || argv[0] !== '-e') throw new Error('usage: qjs -e <code>');
  return withLastValue(argv[1]).then((source) => runJz({ ...sessionOptions(opts), source, cwd }).then((reply) => finish('node', reply)));
};

const parseJzArgs = (argv) => {
  const parsed = { file: null, args: [], output: null, wat: false, optimize: undefined, define: undefined };
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    const value = (flag) => {
      if (index + 1 >= argv.length) throw fail(`jz: ${flag} needs a value`);
      return argv[++index];
    };
    if (parsed.file !== null && !arg.startsWith('-')) parsed.args.push(arg);
    else if (arg === '-o' || arg === '--output') parsed.output = value(arg);
    else if (arg === '--wat') parsed.wat = true;
    else if (arg === '-D' || arg === '--define') {
      const text = value(arg);
      const eq = text.indexOf('=');
      if (eq === -1) throw fail(`jz: --define expects NAME=VALUE (got '${text}')`);
      let item;
      try {
        item = JSON.parse(text.slice(eq + 1));
      } catch {
        item = text.slice(eq + 1);
      }
      (parsed.define ??= {})[text.slice(0, eq)] = item;
    } else if (/^-O.+/.test(arg)) {
      const level = arg.slice(2);
      if (!(level in OPT_LEVELS)) throw fail(`jz: unknown optimization level '${arg}'`);
      parsed.optimize = OPT_LEVELS[level];
    } else if (arg.startsWith('-') && arg !== '-') throw fail(`jz: unknown option '${arg}'`);
    else parsed.file = arg;
  }
  return parsed;
};

const compileOnly = async (parsed, cwd, opts) => {
  const system = opts.fs ?? (await loadDefaultFs());
  const found = await loadScript(parsed.file, cwd, system);
  const target = parsed.output ?? `${parsed.file.replace(/\.[cm]?js$/, '')}${parsed.wat ? '.wat' : '.wasm'}`;
  const wat = parsed.wat || target.endsWith('.wat');
  if (wat && target.endsWith('.wasm')) throw fail(`jz: --wat writes text: name the output .wat, not ${target}`);
  if (target === '-' && !wat) throw fail('jz: -o - writes text: add --wat');
  let result;
  try {
    result = await compileJz({ source: found.text, fs: system, cwd, file: found.path, env: opts.env, imports: opts.imports, wat, optimize: parsed.optimize, define: parsed.define });
  } catch (error) {
    throw fail(describe(error));
  }
  if (target === '-') return String(result);
  system.writeFileSync(pathShim.resolve(cwd, target), result);
  const size = wat ? `${result.length} chars` : `${result.byteLength} bytes`;
  return `${parsed.file} → ${target} (${size})`;
};

export const jzBuiltin = async (argv, cwd, opts = {}) => {
  const parsed = parseJzArgs(argv);
  if (parsed.file === null) throw fail(JZ_USAGE);
  if (parsed.output !== null || parsed.wat) return compileOnly(parsed, cwd, opts);
  const found = await loadScript(parsed.file, cwd, opts.fs);
  return finish('jz', await runJz({ ...sessionOptions(opts), source: found.text, argv: parsed.args, cwd, file: found.path, define: parsed.define }));
};
