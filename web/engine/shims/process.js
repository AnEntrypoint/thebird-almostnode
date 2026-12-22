import { EventEmitter } from './events.js';
import { NODE_VERSION, RELEASE, VERSIONS } from '../node-version.js';
import { ENVIRONMENT_FLAGS } from '../../node-flags.js';
import { parseEnv } from '../../node-dotenv.js';
import { umaskSync } from '../../shims/fs.js';
import { argTypeError, codedError, integerArg, quoted, rangeError } from '../../arg-errors.js';
import { createWarnings } from '../../process-warnings.js';

const OWNER = 1000;
const DEFAULT_ENV = { PATH: '/usr/local/bin:/usr/bin:/bin', HOME: '/' };
const captures = new WeakMap();

export const captureOf = (proc) => captures.get(proc) ?? null;

const environment = (given) => {
  const plain = (value) => {
    if (typeof value === 'symbol') throw new TypeError('Cannot convert a Symbol value to a string');
    return String(value);
  };
  return new Proxy({ ...given }, {
    set: (target, key, value) => {
      target[plain(key)] = plain(value);
      return true;
    },
    defineProperty: (target, key, descriptor) => {
      if ('value' in descriptor && descriptor.configurable && descriptor.writable && descriptor.enumerable) {
        target[plain(key)] = plain(descriptor.value);
        return true;
      }
      throw codedError(TypeError, 'ERR_INVALID_OBJECT_DEFINE_PROPERTY', "'process.env' only accepts a configurable, writable, and enumerable data descriptor");
    },
  });
};

const memory = () => {
  const { usedJSHeapSize = 20 * 1024 * 1024, totalJSHeapSize = 30 * 1024 * 1024 } = globalThis.performance?.memory ?? {};
  return { rss: totalJSHeapSize + 20 * 1024 * 1024, heapTotal: totalJSHeapSize, heapUsed: usedJSHeapSize, external: 1024 * 1024, arrayBuffers: 10 * 1024 };
};

const nanoseconds = () => BigInt(Math.floor(performance.now() * 1e6));

const hrtime = function hrtime(time) {
  const now = nanoseconds();
  const seconds = Number(now / 1000000000n);
  const rest = Number(now % 1000000000n);
  if (time === undefined) return [seconds, rest];
  if (!Array.isArray(time)) throw argTypeError('time', 'an instance of Array', time);
  if (time.length !== 2) throw rangeError('time', 2, time.length);
  const nanos = rest - time[1];
  return nanos < 0 ? [seconds - time[0] - 1, nanos + 1e9] : [seconds - time[0], nanos];
};
hrtime.bigint = function hrtimeBigInt() {
  return nanoseconds();
};

const maskOf = (mask) => {
  if (mask === undefined) return undefined;
  if (typeof mask === 'string') {
    if (!/^[0-7]+$/.test(mask)) throw codedError(TypeError, 'ERR_INVALID_ARG_VALUE', `The argument 'mask' must be a 32-bit unsigned integer or an octal string. Received ${quoted(mask)}`);
    return Number.parseInt(mask, 8);
  }
  return integerArg(mask, 'mask', 0, 0xffffffff);
};

const CONFIG = { target_defaults: { cflags: [], configurations: { Debug: {}, Release: {} }, default_configuration: 'Release', defines: [], include_dirs: [], libraries: [] }, variables: { asan: 0, coverage: false, enable_lto: false, host_arch: 'x64', is_debug: 0, napi_build_version: '10', node_builtin_shareable_builtins: [], node_module_version: 137, node_prefix: '/usr', node_release_urlbase: 'https://nodejs.org/download/release/', node_shared: false, node_use_openssl: true, target_arch: 'x64', v8_enable_i18n_support: 1 } };

const FEATURES = Object.freeze({ inspector: false, debug: false, uv: true, ipv6: true, tls_alpn: true, tls_sni: true, tls_ocsp: true, tls: true, openssl_is_boringssl: false, cached_builtins: true, require_module: true, quic: false, typescript: 'strip' });

const withinFolder = (folder, target) => {
  const parts = [];
  for (const part of (target.startsWith('/') ? target : `${folder}/${target}`).split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return `/${parts.join('/')}`;
};

const systemError = (errno, code, words, syscall, more, tail) => Object.assign(new Error(`${code}: ${words}, ${syscall} ${tail}`), { errno, code, syscall, ...more });

export const createProcess = ({ cwd = '/', env = DEFAULT_ENV, argv = [], execArgv = [], flags = new Map(), pid = 1, ppid = 0, vfs, builtins, nextTick, exit }) => {
  let folder = cwd;
  let exitCode;
  let title = flags.get('--title') ?? 'node';
  const started = performance.now();
  const finalizers = new Set();
  const watched = new Set();

  function process() {
    throw new TypeError('Illegal constructor');
  }
  process.prototype = Object.create(EventEmitter.prototype, { constructor: { value: process, writable: true, configurable: true, enumerable: false } });
  const proc = Reflect.construct(EventEmitter, [], process);

  const finalize = (event) => (ref, callback) => {
    finalizers.add({ ref, callback, event });
    if (watched.has(event)) return;
    watched.add(event);
    proc.on(event, () => {
      for (const entry of [...finalizers]) {
        if (entry.event !== event) continue;
        finalizers.delete(entry);
        entry.callback(entry.ref, event);
      }
    });
  };

  const fixed = (entries) => {
    for (const [name, value] of Object.entries(entries)) Object.defineProperty(proc, name, { value, writable: false, enumerable: true, configurable: true });
  };

  const used = () => {
    const micros = Math.round((performance.now() - started) * 1000);
    return { user: micros, system: Math.round(micros / 10) };
  };

  const cpu = (previous) => {
    const now = used();
    if (!previous) return now;
    if (typeof previous !== 'object') throw argTypeError('prevValue', 'of type object', previous);
    for (const name of ['user', 'system']) if (typeof previous[name] !== 'number') throw argTypeError(`prevValue.${name}`, 'of type number', previous[name]);
    return { user: Math.max(0, now.user - previous.user), system: Math.max(0, now.system - previous.system) };
  };

  const refuse = (name) => function refused() {
    throw Object.assign(new Error(`${name}: EPERM, Operation not permitted`), { errno: 1, code: 'EPERM', syscall: name });
  };

  fixed({ version: NODE_VERSION, versions: Object.freeze({ ...VERSIONS }), arch: 'x64', platform: 'linux', release: { ...RELEASE } });
  Object.assign(proc, {
    moduleLoadList: [],
    binding: function binding(name) {
      if (name === 'natives') return Object.fromEntries(builtins.names.map((id) => [id, '']));
      if (name === 'constants') return { os: builtins.get('os').constants, fs: builtins.get('fs').constants, crypto: builtins.get('crypto').constants ?? {}, zlib: builtins.get('zlib').constants, trace: {} };
      if (['fs', 'util', 'buffer', 'os', 'crypto', 'http_parser', 'tty_wrap', 'uv', 'v8', 'zlib'].includes(name)) return {};
      throw new Error(`No such module: ${name}`);
    },
    domain: null,
    dlopen: function dlopen(module, file) {
      throw Object.assign(new Error(`${file}: native addons cannot be loaded in the page`), { code: 'ERR_DLOPEN_FAILED' });
    },
    uptime: function uptime() {
      return (performance.now() - started) / 1000;
    },
    _getActiveRequests: () => [],
    _getActiveHandles: () => [],
    getActiveResourcesInfo: function getActiveResourcesInfo() {
      return [];
    },
    loadEnvFile: function loadEnvFile(path = '.env') {
      for (const [name, value] of Object.entries(parseEnv(builtins.get('fs').readFileSync(path, 'utf8')))) if (!Object.hasOwn(proc.env, name)) proc.env[name] = value;
    },
    cpuUsage: function cpuUsage(previous) {
      return cpu(previous);
    },
    threadCpuUsage: function threadCpuUsage(previous) {
      return cpu(previous);
    },
    resourceUsage: function resourceUsage() {
      const { user, system } = used();
      return { userCPUTime: user, systemCPUTime: system, maxRSS: Math.round(memory().rss / 1024), sharedMemorySize: 0, unsharedDataSize: 0, unsharedStackSize: 0, minorPageFault: 0, majorPageFault: 0, swappedOut: 0, fsRead: 0, fsWrite: 0, ipcSent: 0, ipcReceived: 0, signalsCount: 0, voluntaryContextSwitches: 0, involuntaryContextSwitches: 0 };
    },
    memoryUsage: Object.assign(function memoryUsage() {
      return memory();
    }, { rss: () => memory().rss }),
    constrainedMemory: function constrainedMemory() {
      return 0;
    },
    availableMemory: function availableMemory() {
      return 2 * 1024 * 1024 * 1024;
    },
    exit,
    ref: function ref(value) {
      (value?.[Symbol.for('nodejs.ref')] ?? value?.ref)?.call(value);
    },
    unref: function unref(value) {
      (value?.[Symbol.for('nodejs.unref')] ?? value?.unref)?.call(value);
    },
    finalization: {
      register: finalize('exit'),
      registerBeforeExit: finalize('beforeExit'),
      unregister: (ref) => {
        for (const entry of [...finalizers]) if (entry.ref === ref) finalizers.delete(entry);
      },
    },
    hrtime,
    openStdin: () => {
      proc.stdin.resume();
      return proc.stdin;
    },
    getuid: () => OWNER,
    geteuid: () => OWNER,
    getgid: () => OWNER,
    getegid: () => OWNER,
    getgroups: () => [OWNER],
    allowedNodeEnvironmentFlags: new Set(ENVIRONMENT_FLAGS),
    setUncaughtExceptionCaptureCallback: function setUncaughtExceptionCaptureCallback(fn) {
      if (fn === null) {
        captures.delete(proc);
        return;
      }
      if (typeof fn !== 'function') throw argTypeError('fn', 'of type function or null', fn);
      if (captures.has(proc)) throw codedError(Error, 'ERR_UNCAUGHT_EXCEPTION_CAPTURE_ALREADY_SET', '`process.setupUncaughtExceptionCapture()` was called while a capture callback was already active');
      captures.set(proc, fn);
    },
    hasUncaughtExceptionCaptureCallback: function hasUncaughtExceptionCaptureCallback() {
      return captures.has(proc);
    },
    nextTick: function nextTick_(callback, ...args) {
      if (typeof callback !== 'function') throw argTypeError('callback', 'of type function', callback);
      nextTick(callback, ...args);
    },
    setSourceMapsEnabled: function setSourceMapsEnabled() {},
    getBuiltinModule: function getBuiltinModule(id) {
      if (typeof id !== 'string') throw argTypeError('id', 'of type string', id);
      const name = builtins.normalize(id);
      return name === undefined ? undefined : builtins.get(name);
    },
    abort: function abort() {
      proc.kill(proc.pid, 'SIGABRT');
    },
    umask: function umask(mask) {
      return umaskSync(maskOf(mask));
    },
    chdir: function chdir(directory) {
      if (typeof directory !== 'string') throw argTypeError('directory', 'of type string', directory);
      const target = withinFolder(folder, directory);
      const exists = vfs.existsSync(target);
      if (exists && vfs.statSync(target).isDirectory()) {
        folder = vfs.realpathSync?.(target) ?? target;
        return;
      }
      const [errno, code, words] = exists ? [-20, 'ENOTDIR', 'not a directory'] : [-2, 'ENOENT', 'no such file or directory'];
      throw systemError(errno, code, words, 'chdir', { path: folder, dest: directory }, `${quoted(folder)} -> ${quoted(directory)}`);
    },
    cwd: function cwd() {
      return folder;
    },
    initgroups: refuse('initgroups'),
    setgroups: refuse('setgroups'),
    setegid: refuse('setegid'),
    seteuid: refuse('seteuid'),
    setgid: refuse('setgid'),
    setuid: refuse('setuid'),
    env: environment(env),
    argv: [...argv],
    execArgv: [...execArgv],
    ppid,
    execPath: '/usr/bin/node',
    debugPort: 9229,
    argv0: 'node',
    report: { writeReport: () => '', getReport: () => ({ header: { glibcVersionRuntime: '2.35', nodejsVersion: NODE_VERSION, arch: 'x64', platform: 'linux' }, sharedObjects: [] }), directory: '', filename: '', compact: false, excludeNetwork: false, signal: 'SIGUSR2', reportOnFatalError: false, reportOnSignal: false, reportOnUncaughtException: false, excludeEnv: false },
  });
  fixed({ config: CONFIG, features: FEATURES, pid });
  Object.defineProperties(proc, {
    _exiting: { value: false, writable: true, enumerable: true, configurable: true },
    title: { get: () => title, set: (value) => void (title = String(value)), enumerable: true, configurable: true },
    sourceMapsEnabled: { get: () => false, enumerable: true, configurable: true },
    exitCode: {
      get: () => exitCode,
      set: (value) => {
        if (value !== undefined && value !== null && !(typeof value === 'string' && value !== '' && Number.isInteger(Number(value)))) integerArg(value, 'code');
        exitCode = value;
      },
      enumerable: true,
      configurable: false,
    },
    [Symbol.toStringTag]: { value: 'process', writable: true, enumerable: false, configurable: false },
  });
  Object.defineProperty(proc.nextTick, 'name', { value: 'nextTick', configurable: true });
  proc.emitWarning = createWarnings(proc, flags);
  return proc;
};
