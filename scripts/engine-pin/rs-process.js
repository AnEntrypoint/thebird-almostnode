const nextTick = (callback, ...args) => {
  const tick = globalThis[Symbol.for('thebird.nextTick')];
  if (tick) tick(callback, ...args);
  else queueMicrotask(() => callback(...args));
};

const process = { nextTick, env: {}, browser: true, version: '', versions: {}, platform: 'linux', stdout: undefined, stderr: undefined, emitWarning: () => {} };

export { nextTick };
export default process;
