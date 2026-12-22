import { argTypeError } from './arg-errors.js';

const printers = new WeakMap();

export const warnNow = (proc, message, code) => {
  const warning = Object.assign(new Error(message), { name: 'Warning', ...(code ? { code } : {}) });
  printers.get(proc)?.(warning);
};

export const createWarnings = (proc, flags) => {
  let hinted = false;
  const silenced = (warning) => flags.has('--no-warnings') || proc.env.NODE_NO_WARNINGS === '1' || [flags.get('--disable-warning')].flat().some((name) => name !== undefined && (name === warning.code || name === warning.name));

  const onWarning = (warning) => {
    if (!(warning instanceof Error) || silenced(warning)) return;
    const deprecation = warning.name === 'DeprecationWarning';
    if (deprecation && proc.noDeprecation) return;
    const trace = proc.traceProcessWarnings || (deprecation && proc.traceDeprecation);
    let message = `(${proc.release.name}:${proc.pid}) ${warning.code ? `[${warning.code}] ` : ''}${trace && warning.stack ? warning.stack : String(warning)}`;
    if (typeof warning.detail === 'string') message += `\n${warning.detail}`;
    if (!trace && !hinted) {
      message += `\n(Use \`node ${deprecation ? '--trace-deprecation' : '--trace-warnings'} ...\` to show where the warning was created)`;
      hinted = true;
    }
    proc.stderr.write(`${message}\n`);
  };

  if (flags.has('--no-deprecation')) proc.noDeprecation = true;
  if (flags.has('--throw-deprecation')) proc.throwDeprecation = true;
  if (flags.has('--trace-deprecation')) proc.traceDeprecation = true;
  if (flags.has('--trace-warnings')) proc.traceProcessWarnings = true;
  proc.on('warning', onWarning);
  printers.set(proc, onWarning);

  return function emitWarning(warning, type, code, ctor) {
    let detail;
    if (type !== null && typeof type === 'object' && !Array.isArray(type)) {
      ctor = type.ctor;
      code = type.code;
      if (typeof type.detail === 'string') detail = type.detail;
      type = type.type || 'Warning';
    } else if (typeof type === 'function') {
      ctor = type;
      code = undefined;
      type = 'Warning';
    }
    if (type !== undefined && typeof type !== 'string') throw argTypeError('type', 'of type string', type);
    if (typeof code === 'function') {
      ctor = code;
      code = undefined;
    } else if (code !== undefined && typeof code !== 'string') throw argTypeError('code', 'of type string', code);
    if (typeof warning === 'string') {
      const made = new Error(warning);
      made.name = String(type || 'Warning');
      if (code !== undefined) made.code = code;
      if (detail !== undefined) made.detail = detail;
      Error.captureStackTrace?.(made, ctor || emitWarning);
      warning = made;
    } else if (!(warning instanceof Error)) throw argTypeError('warning', 'of type string or an instance of Error', warning);
    if (warning.name === 'DeprecationWarning') {
      if (proc.noDeprecation) return;
      if (proc.throwDeprecation) {
        proc.nextTick(() => {
          throw warning;
        });
        return;
      }
    }
    proc.nextTick(() => proc.emit('warning', warning));
  };
};
