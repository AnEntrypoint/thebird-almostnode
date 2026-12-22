export const quoted = (text) => {
  const mark = !text.includes("'") ? "'" : !text.includes('"') ? '"' : !text.includes('`') && !text.includes('${') ? '`' : "'";
  const shown = JSON.stringify(text).slice(1, -1).replaceAll('\\"', '"');
  return `${mark}${mark === "'" ? shown.replaceAll("'", "\\'") : shown}${mark}`;
};

const shownPlain = (value) => {
  if (typeof value === 'string') return quoted(value);
  if (typeof value === 'bigint') return `${value}n`;
  return Object.is(value, -0) ? '-0' : String(value);
};

export const described = (value) => {
  if (value === null || value === undefined) return String(value);
  if (typeof value === 'function') return `function ${value.name}`;
  if (typeof value === 'object') return value.constructor?.name ? `an instance of ${value.constructor.name}` : '[Object: null prototype] {}';
  const shown = shownPlain(value);
  return `type ${typeof value} (${shown.length > 28 ? `${shown.slice(0, 25)}...` : shown})`;
};

const nodeErrors = new WeakSet();

export const isNodeError = (error) => nodeErrors.has(error);

export const codedError = (Base, code, message, details) => {
  const error = Object.assign(new Base(message), { code }, details);
  nodeErrors.add(error);
  return error;
};

export const kindOfArg = (name) => (name.includes('.') ? 'property' : 'argument');

export const argTypeError = (name, expected, value) => codedError(TypeError, 'ERR_INVALID_ARG_TYPE', `The ${name.endsWith(' argument') ? name : `"${name}" ${kindOfArg(name)}`} must be ${expected}. Received ${described(value)}`);

const grouped = (value) => String(value).replace(/\B(?=(\d{3})+$)/g, '_');

export const rangeError = (name, range, value) => {
  const large = (typeof value === 'bigint' && (value > 2n ** 32n || value < -(2n ** 32n))) || (Number.isInteger(value) && Math.abs(value) > 2 ** 32);
  const shown = typeof value === 'bigint' ? `${large ? grouped(value) : value}n` : large ? grouped(value) : shownPlain(value);
  return codedError(RangeError, 'ERR_OUT_OF_RANGE', `The value of "${name}" is out of range. It must be ${range}. Received ${shown}`);
};

export const integerArg = (value, name, low = Number.MIN_SAFE_INTEGER, high = Number.MAX_SAFE_INTEGER) => {
  if (typeof value !== 'number') throw argTypeError(name, 'of type number', value);
  if (!Number.isInteger(value)) throw rangeError(name, 'an integer', value);
  if (value < low || value > high) throw rangeError(name, `>= ${low} && <= ${high}`, value);
  return value;
};

export const numberArg = (value, name, low, high) => {
  if (typeof value !== 'number') throw argTypeError(name, 'of type number', value);
  if (!(value >= low && value <= high)) throw rangeError(name, `>= ${low} && <= ${high}`, value);
  return value;
};
