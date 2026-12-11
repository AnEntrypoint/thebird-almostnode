const status = { state: 'idle', model: null, exitCode: null, cols: null, rows: null, turns: 0, updatedAt: null };
const listeners = new Set();

export const publishFxStatus = (patch) => {
  Object.assign(status, patch, { updatedAt: new Date().toISOString() });
  const snapshot = { ...status };
  for (const listener of listeners) listener(snapshot);
};

export const fxStatus = () => ({ ...status });

export const onFxStatus = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const fxStatusText = (value) => {
  if (value.state === 'running') return `fx: ${value.activity ?? 'working'}, model ${value.model ?? 'default'}`;
  if (value.state === 'idle' && value.model) return `fx: ready, model ${value.model}`;
  const lastExit = value.exitCode ?? null;
  return lastExit === null ? 'fx: idle' : `fx: idle (last exit ${lastExit})`;
};
