import { tup } from './core.js';
import * as sys from './sys.js';

const SYSTEMS = { darwin: 'Darwin', win32: 'Windows', linux: 'Linux', emscripten: 'Emscripten' };

export const system = () => SYSTEMS[sys.platform] ?? '';
export const machine = () => {
  const arch = globalThis.process?.arch;
  if (arch === 'x64') return sys.platform === 'win32' ? 'AMD64' : 'x86_64';
  if (arch === 'arm64') return sys.platform === 'linux' ? 'aarch64' : 'arm64';
  return arch ?? 'wasm32';
};
export const release = () => '';
export const version = () => '';
export const node = () => '';
export const platform = () => [system(), release(), machine()].filter(Boolean).join('-');
export const python_version = () => `${sys.version_info[0]}.${sys.version_info[1]}.${sys.version_info[2]}`;
export const mac_ver = () => tup('', tup('', '', ''), '');
