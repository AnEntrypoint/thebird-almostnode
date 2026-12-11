const status = { state: 'idle', model: null, exitCode: null, cols: null, rows: null, turns: 0, updatedAt: null };
const listeners = new Set();

export const publishPiStatus = (patch) => {
  Object.assign(status, patch, { updatedAt: new Date().toISOString() });
  const snapshot = { ...status };
  for (const listener of listeners) listener(snapshot);
};

export const piStatus = () => ({ ...status });

export const onPiStatus = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const piStatusText = (value) => {
  if (value.state === 'running') return `pi: ${value.activity ?? 'working'}, model ${value.model ?? 'default'}`;
  if (value.state === 'idle' && value.model) return `pi: ready, model ${value.model}`;
  const lastExit = value.exitCode ?? null;
  return lastExit === null ? 'pi: idle' : `pi: idle (last exit ${lastExit})`;
};
