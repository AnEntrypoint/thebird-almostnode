import EventEmitter from 'npm:events';

const started = performance.now();
const stream = (fd) => ({ fd, isTTY: false, columns: 80, rows: 24, write: (chunk, encoding, done) => (console.log(String(chunk)), (typeof encoding === 'function' ? encoding : done)?.(), true), on: () => {}, once: () => {}, off: () => {}, end: () => {}, emit: () => false, listenerCount: () => 0 });

export const process = Object.assign(new EventEmitter(), {
  env: {},
  argv: ['/usr/local/bin/opencode', '/usr/local/bin/opencode'],
  argv0: 'opencode',
  execArgv: [],
  execPath: '/usr/local/bin/opencode',
  platform: 'linux',
  arch: 'arm64',
  pid: 2,
  ppid: 1,
  title: 'opencode',
  version: 'v24.0.0',
  versions: { node: '24.0.0', uv: '1.50.0', modules: '137' },
  release: { name: 'node' },
  features: {},
  config: { variables: {} },
  exitCode: undefined,
  browser: false,
  directory: '/workspace',
  user: { uid: 1000, gid: 1000, name: 'user' },
  cwd: () => process.directory,
  chdir: (path) => {
    process.directory = path;
  },
  getuid: () => process.user.uid,
  geteuid: () => process.user.uid,
  getgid: () => process.user.gid,
  getegid: () => process.user.gid,
  getgroups: () => [process.user.gid],
  umask: () => 0o22,
  nextTick: (callback, ...args) => queueMicrotask(() => callback(...args)),
  hrtime: Object.assign((before) => {
    const now = performance.now() + performance.timeOrigin;
    const time = [Math.floor(now / 1000), Math.round((now % 1000) * 1e6)];
    if (!before) return time;
    const nanos = (time[0] - before[0]) * 1e9 + time[1] - before[1];
    return [Math.floor(nanos / 1e9), nanos % 1e9];
  }, { bigint: () => BigInt(Math.round((performance.now() + performance.timeOrigin) * 1e6)) }),
  uptime: () => (performance.now() - started) / 1000,
  memoryUsage: Object.assign(() => ({ rss: 0, heapTotal: 0, heapUsed: 0, external: 0, arrayBuffers: 0 }), { rss: () => 0 }),
  cpuUsage: () => ({ user: 0, system: 0 }),
  resourceUsage: () => ({}),
  emitWarning: (warning) => console.warn(warning),
  exit: (code) => {
    throw new Error(`process.exit(${code ?? 0}) is not available in the page`);
  },
  abort: () => {
    throw new Error('process.abort is not available in the page');
  },
  kill: () => {
    throw new Error('process.kill has no machine yet');
  },
  stdin: stream(0),
  stdout: stream(1),
  stderr: stream(2),
  getActiveResourcesInfo: () => [],
  setUncaughtExceptionCaptureCallback: () => {},
  hasUncaughtExceptionCaptureCallback: () => false,
  report: { getReport: () => ({ header: {} }) },
});

export const { env, argv, execArgv, execPath, platform, arch, pid, ppid, version, versions, release, nextTick, hrtime, uptime, memoryUsage, cpuUsage, emitWarning, stdin, stdout, stderr, features } = process;
export const cwd = () => process.directory;
export default process;
