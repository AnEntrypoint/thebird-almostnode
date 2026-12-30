const sources = new Set();
const listeners = new Set();

export const addProcessSource = (list) => {
  sources.add(list);
  return () => sources.delete(list);
};

export const listProcesses = () => [...sources].flatMap((list) => list());

export const stopProcess = (key) => {
  const found = listProcesses().find((entry) => entry.key === key);
  found?.stop();
  return Boolean(found);
};

export const onProcesses = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const processesChanged = () => {
  for (const listener of listeners) listener();
};

const USAGE = 'usage: ps\nLists the running background jobs and listening servers of this terminal. Stop a job with kill %N or kill PID, a server with kill :PORT.\n';

export const psCommand = (argv) => {
  if (argv.includes('--help') || argv.includes('-h')) return { stdout: USAGE, stderr: '', exitCode: 0 };
  const rows = listProcesses().map(({ pid = '-', kind, command }) => [String(pid), kind, command]);
  const widths = [6, 8];
  const line = (cells) => `${cells.map((cell, at) => (at < widths.length ? cell.padEnd(widths[at]) : cell)).join(' ')}\n`;
  return { stdout: [['PID', 'KIND', 'WHAT'], ...rows].map(line).join(''), stderr: '', exitCode: 0 };
};
