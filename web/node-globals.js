import { currentProgram } from './node-activity.js';

const HOST_PROCESS = { env: { NODE_ENV: 'development', HOME: '/', PATH: '/usr/local/bin:/usr/bin:/bin' }, platform: 'linux', version: '', versions: {}, argv: [], cwd: () => '/', stdout: { write: () => true }, stderr: { write: () => true } };
const OWN_NAME = /^(?:__)?thebird/i;

let shared = false;
let running = 0;
let before = null;

const capture = () => new Map(Reflect.ownKeys(globalThis).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));

const isOwn = (key) => OWN_NAME.test(typeof key === 'symbol' ? key.description ?? '' : key);

const restore = (kept) => {
  for (const key of Reflect.ownKeys(globalThis)) {
    if (isOwn(key)) continue;
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
    const known = kept.get(key);
    if (!descriptor.configurable) continue;
    if (!known) delete globalThis[key];
    else if (known.value !== descriptor.value || known.get !== descriptor.get) Object.defineProperty(globalThis, key, known);
  }
  for (const [key, descriptor] of kept) if (!Object.hasOwn(globalThis, key) && !isOwn(key)) Object.defineProperty(globalThis, key, descriptor);
};

export const shareGlobals = () => {
  if (shared) return;
  shared = true;
  let host = globalThis.process ?? HOST_PROCESS;
  Object.defineProperty(globalThis, 'process', {
    configurable: true,
    enumerable: false,
    get: () => currentProgram()?.process ?? host,
    set: (value) => {
      const program = currentProgram();
      if (program) program.process = value;
      else host = value;
    },
  });
  Object.defineProperty(globalThis, 'global', { configurable: true, enumerable: false, writable: true, value: globalThis });
};

export const enterGlobals = () => {
  if (running === 0) before = capture();
  running += 1;
  let inside = true;
  return () => {
    if (!inside) return;
    inside = false;
    running -= 1;
    if (running > 0) return;
    const kept = before;
    before = null;
    restore(kept);
  };
};
