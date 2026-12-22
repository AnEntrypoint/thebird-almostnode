import { inspect } from './engine/shims/util.js';
import { arrowOf, emittedAt } from './engine/stack-frames.js';
import { NODE_VERSION } from './engine/node-version.js';

const HERE = new URL('.', import.meta.url).href;
const ENGINE_PLACE = /https?:\/\/[^\s)]*\/web\//;
const OUTER_FRAME = '    at node:internal/main/run_main_module:33:47';

const isFrame = (line) => /^\s+at /.test(line);
const isEngineFrame = (line) => isFrame(line) && (line.includes(HERE) || ENGINE_PLACE.test(line));

const withoutEngine = (stack) => stack.split('\n').filter((line) => !isEngineFrame(line)).join('\n');

const matching = (own, other) => {
  for (let at = 0; at < own.length - 3; at++) {
    const from = other.indexOf(own[at]);
    if (from === -1 || other.length - from <= 3) continue;
    let count = 1;
    while (at + count < own.length && own[at + count] === other[from + count]) count += 1;
    if (count > 3) return { at, count };
  }
  return null;
};

const withEmitter = (error) => {
  const emitter = emittedAt(error);
  if (!emitter || error.stack.includes(emitter.where)) return;
  const own = withoutEngine(emitter.stack).split('\n').slice(1);
  if (own.length === 0) own.push(OUTER_FRAME);
  const same = matching(own, error.stack.split('\n').slice(1));
  if (same) own.splice(same.at + 1, same.count - 2, '    [... lines matching original stack trace ...]');
  Object.defineProperty(error, 'stack', { value: [error.stack, emitter.where, ...own].join('\n'), writable: true, configurable: true, enumerable: false });
};

export const formatError = (error) => {
  if (error === null || typeof error !== 'object' || typeof error.stack !== 'string' || error.stack === '') return String(error);
  return withoutEngine(error.stack);
};

const tidyStack = (error) => {
  const { stack } = error;
  const kept = withoutEngine(stack);
  const framed = kept.split('\n').some(isFrame) || error instanceof SyntaxError || !stack.split('\n').some(isFrame) ? kept : `${kept}\n${OUTER_FRAME}`;
  if (framed === stack) return;
  try {
    Object.defineProperty(error, 'stack', { value: framed, writable: true, configurable: true, enumerable: false });
  } catch {
    return;
  }
};

const shown = (value) => {
  try {
    return inspect(value);
  } catch {
    return formatError(value);
  }
};

export const fatalText = (error, readText) => {
  const ending = `\nNode.js ${NODE_VERSION}\n`;
  const object = error !== null && (typeof error === 'object' || typeof error === 'function');
  if (object && typeof error.stack === 'string') {
    const arrow = arrowOf(error, readText);
    tidyStack(error);
    withEmitter(error);
    return `${arrow ? `${arrow}\n` : ''}${error instanceof SyntaxError && Object.keys(error).length === 0 ? error.stack : shown(error)}\n${ending}`;
  }
  const hint = object ? '' : '(Use `node --trace-uncaught ...` to show where the exception was thrown)\n';
  return `\nUncaught:\n${typeof error === 'string' ? error : shown(error)}\n${hint}${ending}`;
};

export const unhandledRejection = (reason) => {
  if (reason instanceof Error) return reason;
  let words;
  try {
    words = reason !== null && (typeof reason === 'object' || typeof reason === 'function') ? shown(reason) : typeof reason === 'symbol' ? String(reason) : `${reason}`;
  } catch {
    words = shown(reason);
  }
  const error = new Error(`This error originated either by throwing inside of an async function without a catch block, or by rejecting a promise which was not handled with .catch(). The promise rejected with the reason "${words}".`);
  Object.defineProperty(error, 'name', { value: 'UnhandledPromiseRejection', configurable: true, writable: true, enumerable: false });
  error.code = 'ERR_UNHANDLED_REJECTION';
  Object.defineProperty(error, 'stack', { value: `UnhandledPromiseRejection: ${error.message}\n    at throwUnhandledRejectionsMode (node:internal/process/promises:392:7)\n    at processPromiseRejections (node:internal/process/promises:475:17)\n    at process.processTicksAndRejections (node:internal/process/task_queues:106:37)`, configurable: true, writable: true, enumerable: false });
  return error;
};

export const REJECTION_ARROW = 'node:internal/process/promises:392\n      new UnhandledPromiseRejection(reason);\n      ^\n';
