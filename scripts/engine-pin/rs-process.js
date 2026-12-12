const nextTick = (callback, ...args) => {
  queueMicrotask(() => callback(...args));
};

const process = { nextTick, env: {}, browser: true, version: '', versions: {}, platform: 'linux', stdout: undefined, stderr: undefined, emitWarning: () => {} };

export { nextTick };
export default process;
