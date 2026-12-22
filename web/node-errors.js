import { argTypeError, codedError, kindOfArg } from './arg-errors.js';
import { builtinModules } from './engine/index.js';

export * from './arg-errors.js';

const inspect = (value, options) => builtinModules.util.inspect(value, options);

export const argValueError = (name, value, reason = 'is invalid') => {
  const shown = inspect(value);
  return codedError(TypeError, 'ERR_INVALID_ARG_VALUE', `The ${kindOfArg(name)} '${name}' ${reason}. Received ${shown.length > 128 ? `${shown.slice(0, 128)}...` : shown}`);
};

export const booleanArg = (value, name) => {
  if (typeof value !== 'boolean') throw argTypeError(name, 'of type boolean', value);
  return value;
};

export const callbackArg = (value, name = 'cb') => {
  if (typeof value !== 'function') throw argTypeError(name, 'of type function', value);
  return value;
};

export const abortError = (signal) => {
  const error = new Error('The operation was aborted', signal?.reason === undefined ? undefined : { cause: signal.reason });
  return Object.assign(error, { code: 'ABORT_ERR', name: 'AbortError' });
};
