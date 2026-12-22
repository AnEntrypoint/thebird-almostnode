import { posix } from 'gm-lib';
import { SYSTEM_FILES } from './system-info.js';

const WHOLE_DEVICE = 1 << 20;
const RANDOM_CHUNK = 65536;

const randomFill = (bytes) => {
  for (let at = 0; at < bytes.byteLength; at += RANDOM_CHUNK) crypto.getRandomValues(bytes.subarray(at, Math.min(bytes.byteLength, at + RANDOM_CHUNK)));
  return bytes.byteLength;
};
const zeroFill = (bytes) => {
  bytes.fill(0);
  return bytes.byteLength;
};

const DEVICES = new Map([
  ['/dev/null', () => 0],
  ['/dev/zero', zeroFill],
  ['/dev/urandom', randomFill],
  ['/dev/random', randomFill],
]);
const COMMAND_DIRS = new Set(['/usr/bin', '/bin']);
const namesIn = (directory, paths) => [...paths].filter((path) => posix.dirname(path) === directory).map((path) => posix.basename(path));
const DIRECTORIES = new Map([
  ['/', ['usr', 'bin', 'dev', 'etc', 'proc']],
  ['/etc', namesIn('/etc', SYSTEM_FILES.keys())],
  ['/proc', namesIn('/proc', SYSTEM_FILES.keys())],
  ['/usr', ['bin']],
  ['/dev', namesIn('/dev', DEVICES.keys())],
]);
const stubOf = (name) => `#!/bin/bash\n# Built-in command: ${name}\n`;

export const isDevice = (path) => DEVICES.has(path);

export const systemEntry = (path, commands = () => [], hidden = []) => {
  const clean = posix.normalize(path).replace(/(.)\/$/, '$1');
  if (DEVICES.has(clean)) return { kind: 'device', fill: DEVICES.get(clean) };
  if (COMMAND_DIRS.has(clean)) return { kind: 'directory', names: commands() };
  if (DIRECTORIES.has(clean)) return { kind: 'directory', names: DIRECTORIES.get(clean) };
  if (SYSTEM_FILES.has(clean)) return { kind: 'file', mode: 0o444, unsized: clean.startsWith('/proc/'), text: SYSTEM_FILES.get(clean) };
  const name = posix.basename(clean);
  if (!COMMAND_DIRS.has(posix.dirname(clean)) || !(hidden.includes(name) || commands().includes(name))) return null;
  return { kind: 'file', mode: 0o755, unsized: false, text: () => stubOf(name) };
};

export const systemBytes = (entry) => {
  if (entry.kind === 'file') return new TextEncoder().encode(entry.text());
  const bytes = new Uint8Array(WHOLE_DEVICE);
  return bytes.subarray(0, entry.fill(bytes));
};

export const systemSize = (entry) => (entry.kind === 'file' && !entry.unsized ? systemBytes(entry).byteLength : 0);
