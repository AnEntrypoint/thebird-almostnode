import { ModuleNotFoundError, cls } from './core.js';
import { module } from './registry.js';
import { Path } from './pathlib.js';

const absolute = (name, pkg) => {
  if (!name.startsWith('.')) return name;
  const level = name.length - name.replace(/^\.+/, '').length;
  const base = pkg.split('.');
  return [...base.slice(0, base.length - level + 1), name.slice(level)].filter(Boolean).join('.');
};
export const import_module = (name, pkg = null) => module(absolute(name, pkg));
export const resources = { files: (pkg) => Path(`/opt/freefall/${pkg.replaceAll('.', '/')}`) };
const PackageNotFoundError = cls(class PackageNotFoundError extends ModuleNotFoundError {});
export const metadata = {
  PackageNotFoundError,
  distribution: (name) => {
    throw new PackageNotFoundError(name);
  },
  version: (name) => {
    throw new PackageNotFoundError(name);
  },
};
