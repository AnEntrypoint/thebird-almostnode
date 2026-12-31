import { Dict, Exception, Tuple, cls } from '../../../web/freefall/py/core.js';
import { repr } from '../../../web/freefall/py/format.js';
import * as re from '../../../web/freefall/py/re.js';
import { NotRunnable } from './bridge.js';

export const ValidationError = cls(class ValidationError extends Exception {});
export const SchemaError = cls(class SchemaError extends Exception {});

const isList = (v) => Array.isArray(v) && !(v instanceof Tuple);
const isNumber = (v) => typeof v === 'number' || typeof v === 'bigint';
const TYPES = {
  object: (v) => v instanceof Dict,
  array: isList,
  string: (v) => typeof v === 'string',
  boolean: (v) => typeof v === 'boolean',
  null: (v) => v === null,
  number: isNumber,
  integer: (v) => typeof v === 'bigint' || Number.isInteger(v),
};
const ANNOTATIONS = new Set(['$schema', '$id', '$defs', '$comment', 'title', 'description', 'default', 'examples', 'then']);

const equal = (a, b) => {
  if (isList(a)) return isList(b) && a.length === b.length && a.every((x, i) => equal(x, b[i]));
  if (a instanceof Dict) return b instanceof Dict && a.size === b.size && [...a.keys()].every((k) => b.has(k) && equal(a.get(k), b.get(k)));
  return a === b;
};

const resolve = (root, ref) => {
  if (!ref.startsWith('#/')) throw NotRunnable(`needs the jsonschema reference ${ref}`);
  return ref
    .slice(2)
    .split('/')
    .reduce((at, part) => at.getitem(part.replaceAll('~1', '/').replaceAll('~0', '~')), root);
};

const KEYWORDS = {
  type: ({ rule, value }) => ([rule].flat().some((name) => TYPES[name](value)) ? null : `${repr(value)} is not of type ${[rule].flat().map(repr).join(', ')}`),
  enum: ({ rule, value }) => (rule.some((option) => equal(option, value)) ? null : `${repr(value)} is not one of ${repr(rule)}`),
  const: ({ rule, value }) => (equal(rule, value) ? null : `${repr(rule)} was expected`),
  minLength: ({ rule, value }) => (typeof value === 'string' && [...value].length < rule ? `${repr(value)} is too short` : null),
  maxLength: ({ rule, value }) => (typeof value === 'string' && [...value].length > rule ? `${repr(value)} is too long` : null),
  pattern: ({ rule, value }) => (typeof value === 'string' && !re.search(rule, value) ? `${repr(value)} does not match ${repr(rule)}` : null),
  minimum: ({ rule, value }) => (isNumber(value) && value < rule ? `${repr(value)} is less than the minimum of ${repr(rule)}` : null),
  maximum: ({ rule, value }) => (isNumber(value) && value > rule ? `${repr(value)} is greater than the maximum of ${repr(rule)}` : null),
  exclusiveMinimum: ({ rule, value }) => (isNumber(value) && value <= rule ? `${repr(value)} is less than or equal to the minimum of ${repr(rule)}` : null),
  minItems: ({ rule, value }) => (isList(value) && value.length < rule ? `${repr(value)} is too short` : null),
  maxItems: ({ rule, value }) => (isList(value) && value.length > rule ? `${repr(value)} is too long` : null),
  maxProperties: ({ rule, value }) => (value instanceof Dict && value.size > rule ? `${repr(value)} has too many properties` : null),
  required: ({ rule, value }) => {
    const missing = value instanceof Dict ? rule.find((name) => !value.has(name)) : undefined;
    return missing === undefined ? null : `${repr(missing)} is a required property`;
  },
  additionalProperties: ({ schema, rule, value, path, walk, found }) => {
    if (!(value instanceof Dict)) return null;
    const known = schema.get('properties');
    const extras = [...value.keys()].filter((key) => !known?.has(key));
    if (rule === false) return extras.length ? `Additional properties are not allowed (${extras.map(repr).join(', ')} ${extras.length === 1 ? 'was' : 'were'} unexpected)` : null;
    for (const key of extras) walk(rule, value.get(key), [...path, key], found);
    return null;
  },
  properties: ({ rule, value, path, walk, found }) => {
    if (value instanceof Dict) for (const key of rule.keys()) if (value.has(key)) walk(rule.get(key), value.get(key), [...path, key], found);
    return null;
  },
  items: ({ rule, value, path, walk, found }) => {
    if (isList(value)) value.forEach((item, i) => walk(rule, item, [...path, i], found));
    return null;
  },
  $ref: ({ root, rule, value, path, walk, found }) => void walk(resolve(root, rule), value, path, found) ?? null,
  allOf: ({ rule, value, path, walk, found }) => {
    for (const part of rule) walk(part, value, path, found);
    return null;
  },
  oneOf: ({ rule, value, path, walk }) => {
    const matching = rule.filter((part) => {
      const own = [];
      walk(part, value, path, own);
      return !own.length;
    }).length;
    if (matching === 1) return null;
    return matching ? `${repr(value)} is valid under each of ${matching} of the given schemas` : `${repr(value)} is not valid under any of the given schemas`;
  },
  if: ({ schema, rule, value, path, walk, found }) => {
    const own = [];
    walk(rule, value, path, own);
    if (!own.length && schema.has('then')) walk(schema.get('then'), value, path, found);
    return null;
  },
};

const errors = (root, value) => {
  const walk = (schema, at, path, found) => {
    if (schema === true) return;
    if (schema === false) return void found.push({ message: `False schema does not allow ${repr(at)}`, absolute_path: path, path, instance: at });
    for (const key of schema.keys()) {
      if (ANNOTATIONS.has(key) || key.startsWith('x-')) continue;
      if (!Object.hasOwn(KEYWORDS, key)) throw NotRunnable(`needs the jsonschema keyword ${key}`);
      const message = KEYWORDS[key]({ root, schema, rule: schema.get(key), value: at, path, walk, found });
      if (message) found.push({ message, validator: key, absolute_path: path, path, instance: at });
    }
  };
  const found = [];
  walk(root, value, [], found);
  return found;
};

export const Draft202012Validator = (schema) => ({
  iter_errors: (value) => errors(schema, value),
  is_valid: (value) => !errors(schema, value).length,
  validate: (value) => {
    const [first] = errors(schema, value);
    if (first) throw Object.assign(ValidationError(first.message), first);
  },
});

const verify = (root, schema) => {
  if (typeof schema === 'boolean') return;
  if (!(schema instanceof Dict)) throw SchemaError(`${repr(schema)} is not of type 'object', 'boolean'`);
  const bad = (key) => SchemaError(`${repr(schema.get(key))} is not a valid value of ${key}`);
  for (const key of schema.keys()) {
    const rule = schema.get(key);
    if (key === 'properties' || key === '$defs') for (const name of rule.keys()) verify(root, rule.get(name));
    else if (['items', 'additionalProperties', 'if', 'then'].includes(key)) verify(root, rule);
    else if (key === 'allOf' || key === 'oneOf') {
      if (!isList(rule) || !rule.length) throw bad(key);
      for (const part of rule) verify(root, part);
    } else if (key === 'type') {
      if (![rule].flat().every((name) => Object.hasOwn(TYPES, name))) throw bad(key);
    } else if (key === 'required') {
      if (!isList(rule) || !rule.every(TYPES.string) || new Set(rule).size !== rule.length) throw bad(key);
    } else if (key === 'enum') {
      if (!isList(rule)) throw bad(key);
    } else if (['minLength', 'maxLength', 'minItems', 'maxItems', 'maxProperties'].includes(key)) {
      if (!TYPES.integer(rule) || rule < 0) throw bad(key);
    } else if (['minimum', 'maximum', 'exclusiveMinimum'].includes(key)) {
      if (!isNumber(rule)) throw bad(key);
    } else if (key === 'pattern') re.compile(rule);
    else if (key === '$ref') resolve(root, rule);
    else if (key !== 'const' && !ANNOTATIONS.has(key) && !key.startsWith('x-')) throw NotRunnable(`needs the jsonschema keyword ${key}`);
  }
};
Draft202012Validator.check_schema = (schema) => verify(schema, schema);
