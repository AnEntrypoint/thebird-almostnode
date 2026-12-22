export const USERS = { root: 0, daemon: 1, nobody: 65534, user: 1000 };
export const GROUPS = { root: 0, daemon: 1, nogroup: 65534, user: 1000 };

const HOMES = { root: ['/root', '/bin/bash'], daemon: ['/usr/sbin', '/usr/sbin/nologin'], nobody: ['/nonexistent', '/usr/sbin/nologin'], user: ['/workspace', '/bin/bash'] };

export const cpuCount = () => globalThis.navigator?.hardwareConcurrency ?? 1;

export const memoryBytes = () => {
  const total = (globalThis.navigator?.deviceMemory ?? 8) * 1024 ** 3;
  return { total, used: Math.min(total, globalThis.performance?.memory?.usedJSHeapSize ?? 0) };
};

export const upSeconds = () => Math.floor(performance.now() / 1000);
export const bootMs = () => performance.timeOrigin;

const memoryInfo = () => {
  const { total, used } = memoryBytes();
  const free = total - used;
  return Object.entries({ MemTotal: total, MemFree: free, MemAvailable: free, Buffers: 0, Cached: 0, SwapCached: 0, SwapTotal: 0, SwapFree: 0 }).map(([name, bytes]) => `${`${name}:`.padEnd(16)}${String(Math.floor(bytes / 1024)).padStart(8)} kB\n`).join('');
};

const processors = () => Array.from({ length: cpuCount() }, (_, at) => `processor\t: ${at}\nvendor_id\t: thebird\nmodel name\t: in-page shell\ncpu cores\t: ${cpuCount()}\n\n`).join('');

export const SYSTEM_FILES = new Map([
  ['/etc/os-release', () => 'PRETTY_NAME="thebird in-page shell"\nNAME="thebird"\nID=thebird\nHOME_URL="https://github.com/AnEntrypoint/thebird-almostnode"\n'],
  ['/etc/passwd', () => Object.entries(USERS).map(([name, id]) => `${name}:x:${id}:${id}:${name}:${HOMES[name].join(':')}\n`).join('')],
  ['/etc/group', () => Object.entries(GROUPS).map(([name, id]) => `${name}:x:${id}:\n`).join('')],
  ['/etc/hostname', () => 'localhost\n'],
  ['/etc/hosts', () => '127.0.0.1\tlocalhost\n::1\tlocalhost\n'],
  ['/etc/shells', () => '/bin/sh\n/bin/bash\n'],
  ['/proc/cpuinfo', processors],
  ['/proc/meminfo', memoryInfo],
  ['/proc/uptime', () => `${(performance.now() / 1000).toFixed(2)} ${(performance.now() / 1000).toFixed(2)}\n`],
  ['/proc/loadavg', () => '0.00 0.00 0.00 1/1 1\n'],
  ['/proc/version', () => 'Linux version in-page (thebird)\n'],
]);
