import { moduleNames } from './registry.js';

export const iter_modules = (path) => {
  const prefix = `${path[0]}.`;
  return moduleNames()
    .filter((n) => n.startsWith(prefix) && !n.slice(prefix.length).includes('.'))
    .map((n) => ({ name: n.slice(prefix.length), ispkg: false }));
};
