import { agentEvents } from './agent-events.js';

let provider = null;
const listeners = new Set();
const bySession = new Map();
const controls = new Map();

export const registerLocalServers = (next) => {
  provider = next;
};

export const hasLocalServer = (port) => provider?.servers().includes(port) === true;

export const requestLocalServer = (port, request) => {
  if (!provider) throw new Error(`nothing is listening on port ${port}`);
  return provider.request(port, request);
};

export const localServers = () => [...bySession].flatMap(([key, ports]) => ports.map((port) => ({ key, port })));

const SERVER_CHANGES = [['listen', (before, after) => after.filter((port) => !before.includes(port))], ['close', (before, after) => before.filter((port) => !after.includes(port))]];

export const setSessionServers = (key, ports) => {
  const before = bySession.get(key) ?? [];
  bySession.set(key, ports);
  for (const [type, changed] of SERVER_CHANGES) for (const port of changed(before, ports)) agentEvents.emit('servers', type, port, { tab: key });
  notifyLocalServers();
};

export const forgetSession = (key) => {
  bySession.delete(key);
  controls.delete(key);
  notifyLocalServers();
};

export const controlSession = (key, control) => {
  controls.set(key, control);
};

export const stopLocalServer = async (key, port) => (await controls.get(key)?.stop(port)) === true;

export const subscribeLocalServers = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const notifyLocalServers = () => {
  for (const fn of listeners) fn();
};
