import { process } from './process.js';

const SIGNALS = { SIGHUP: 1, SIGINT: 2, SIGQUIT: 3, SIGILL: 4, SIGTRAP: 5, SIGABRT: 6, SIGBUS: 7, SIGFPE: 8, SIGKILL: 9, SIGUSR1: 10, SIGSEGV: 11, SIGUSR2: 12, SIGPIPE: 13, SIGALRM: 14, SIGTERM: 15, SIGCHLD: 17, SIGCONT: 18, SIGSTOP: 19, SIGTSTP: 20, SIGTTIN: 21, SIGTTOU: 22, SIGURG: 23, SIGXCPU: 24, SIGXFSZ: 25, SIGVTALRM: 26, SIGPROF: 27, SIGWINCH: 28, SIGIO: 29, SIGPWR: 30, SIGSYS: 31 };
const ERRNO = { EPERM: 1, ENOENT: 2, ESRCH: 3, EINTR: 4, EIO: 5, EBADF: 9, ECHILD: 10, EAGAIN: 11, ENOMEM: 12, EACCES: 13, EBUSY: 16, EEXIST: 17, EXDEV: 18, ENOTDIR: 20, EISDIR: 21, EINVAL: 22, EMFILE: 24, ENOSPC: 28, EROFS: 30, EPIPE: 32, ENAMETOOLONG: 36, ENOSYS: 38, ENOTEMPTY: 39, ELOOP: 40 };

export const constants = { signals: SIGNALS, errno: ERRNO, priority: { PRIORITY_NORMAL: 0 }, dlopen: {} };
export const EOL = '\n';
export const devNull = '/dev/null';
export const arch = () => 'arm64';
export const machine = () => 'aarch64';
export const platform = () => 'linux';
export const type = () => 'Linux';
export const release = () => '6.18.0';
export const version = () => '#1 SMP';
export const endianness = () => 'LE';
export const hostname = () => 'thebird';
export const homedir = () => process.env.HOME || '/home/user';
export const tmpdir = () => process.env.TMPDIR?.replace(/(.)\/$/, '$1') || '/tmp';
export const userInfo = () => ({ username: process.env.USER || 'user', uid: process.getuid(), gid: process.getgid(), homedir: homedir(), shell: process.env.SHELL || '/bin/bash' });
export const availableParallelism = () => navigator.hardwareConcurrency || 4;
export const cpus = () => Array.from({ length: availableParallelism() }, () => ({ model: 'aarch64', speed: 0, times: { user: 0, nice: 0, sys: 0, idle: 0, irq: 0 } }));
export const totalmem = () => 4 * 1024 ** 3;
export const freemem = () => 2 * 1024 ** 3;
export const loadavg = () => [0, 0, 0];
export const uptime = () => process.uptime();
export const networkInterfaces = () => ({});
export const getPriority = () => 0;
export const setPriority = () => {};

export default { constants, EOL, devNull, arch, machine, platform, type, release, version, endianness, hostname, homedir, tmpdir, userInfo, availableParallelism, cpus, totalmem, freemem, loadavg, uptime, networkInterfaces, getPriority, setPriority };
