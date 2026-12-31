import { ModuleNotFoundError } from './core.js';

const modules = new Map();
export const register = (name, namespace) => modules.set(name, namespace);
export const module = (name) => {
  const found = modules.get(name);
  if (!found) throw new ModuleNotFoundError(`No module named '${name}'`);
  return found;
};
export const moduleNames = () => [...modules.keys()];
export const registered = (name) => modules.has(name);
export const unregister = (name) => modules.delete(name);
