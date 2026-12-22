import { useSyncExternalStore } from 'react';

let status = null;
const listeners = new Set();

export const say = (next) => {
  status = next && { ...status, ...next };
  listeners.forEach((tell) => tell());
};

export const useStatus = () => useSyncExternalStore((tell) => {
  listeners.add(tell);
  return () => listeners.delete(tell);
}, () => status);
