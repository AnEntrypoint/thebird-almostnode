function hostname() {
  return "localhost";
}
function platform() {
  return "linux";
}
function arch() {
  return "x64";
}
function type() {
  return "Linux";
}
function release() {
  return "5.10.0";
}
function version() {
  return "#1 SMP";
}
function machine() {
  return "x86_64";
}
function tmpdir() {
  return "/tmp";
}
function homedir() {
  return "/home/user";
}
const GIB = 1024 * 1024 * 1024;
function cpus() {
  const count = Math.max(1, globalThis.navigator?.hardwareConcurrency ?? 2);
  return Array.from({ length: count }, () => ({
    model: "Virtual CPU",
    speed: 2400,
    times: { user: 0, nice: 0, sys: 0, idle: 0, irq: 0 }
  }));
}
function totalmem() {
  const limit = globalThis.performance?.memory?.jsHeapSizeLimit;
  return limit ?? (globalThis.navigator?.deviceMemory ?? 4) * GIB;
}
function freemem() {
  const heap = globalThis.performance?.memory;
  return heap ? Math.max(0, heap.jsHeapSizeLimit - heap.usedJSHeapSize) : totalmem() / 2;
}
function uptime() {
  return Math.floor(performance.now() / 1e3);
}
function loadavg() {
  return [0, 0, 0];
}
function networkInterfaces() {
  return {
    lo: [
      {
        address: "127.0.0.1",
        netmask: "255.0.0.0",
        family: "IPv4",
        mac: "00:00:00:00:00:00",
        internal: true,
        cidr: "127.0.0.1/8"
      }
    ]
  };
}
function userInfo() {
  return {
    username: "user",
    uid: 1e3,
    gid: 1e3,
    shell: "/bin/bash",
    homedir: "/home/user"
  };
}
function endianness() {
  return "LE";
}
function getPriority(pid) {
  return 0;
}
function setPriority(pid, priority) {
}
const EOL = "\n";
const constants = {
  signals: {
    SIGHUP: 1,
    SIGINT: 2,
    SIGQUIT: 3,
    SIGILL: 4,
    SIGTRAP: 5,
    SIGABRT: 6,
    SIGBUS: 7,
    SIGFPE: 8,
    SIGKILL: 9,
    SIGUSR1: 10,
    SIGSEGV: 11,
    SIGUSR2: 12,
    SIGPIPE: 13,
    SIGALRM: 14,
    SIGTERM: 15,
    SIGCHLD: 17,
    SIGCONT: 18,
    SIGSTOP: 19,
    SIGTSTP: 20,
    SIGTTIN: 21,
    SIGTTOU: 22,
    SIGURG: 23,
    SIGXCPU: 24,
    SIGXFSZ: 25,
    SIGVTALRM: 26,
    SIGPROF: 27,
    SIGWINCH: 28,
    SIGIO: 29,
    SIGPWR: 30,
    SIGSYS: 31
  },
  errno: {},
  priority: {
    PRIORITY_LOW: 19,
    PRIORITY_BELOW_NORMAL: 10,
    PRIORITY_NORMAL: 0,
    PRIORITY_ABOVE_NORMAL: -7,
    PRIORITY_HIGH: -14,
    PRIORITY_HIGHEST: -20
  }
};
const devNull = "/dev/null";
var stdin_default = {
  hostname,
  platform,
  arch,
  type,
  release,
  version,
  machine,
  tmpdir,
  homedir,
  cpus,
  totalmem,
  freemem,
  uptime,
  loadavg,
  networkInterfaces,
  userInfo,
  endianness,
  getPriority,
  setPriority,
  EOL,
  constants,
  devNull
};
export {
  EOL,
  arch,
  constants,
  cpus,
  stdin_default as default,
  devNull,
  endianness,
  freemem,
  getPriority,
  homedir,
  hostname,
  loadavg,
  machine,
  networkInterfaces,
  platform,
  release,
  setPriority,
  tmpdir,
  totalmem,
  type,
  uptime,
  userInfo,
  version
};
