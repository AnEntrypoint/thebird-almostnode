import { VALUED_FLAGS, isKnownFlag } from './node-flags.js';

const ALIASES = { '-v': '--version', '-h': '--help', '-c': '--check', '-e': '--eval', '-p': '--print', '-pe': '--print', '-ep': '--print', '-r': '--require', '-C': '--conditions', '-i': '--interactive' };

const fresh = () => ({ eval: null, print: false, version: false, help: false, check: false, script: null, fromInput: false, rest: [], execArgv: [], test: false, testFiles: [], testPatterns: [], skipPatterns: [], requires: [], imports: [], conditions: [], envFiles: [], inputType: null, run: null, options: new Map(), error: null });

const SPLIT = /"((?:[^"\\]|\\.)*)"|(\\.|[^\s"])+/g;

export const splitOptions = (text) => [...String(text ?? '').matchAll(/(?:"(?:[^"\\]|\\.)*"|[^\s"])+/g)].map(([word]) => word.replace(SPLIT, (part, inner) => (inner === undefined ? part : inner.replace(/\\(.)/g, '$1'))));

const record = (flags, name, value) => {
  flags.options.set(name, value ?? true);
  if (name === '--version') flags.version = true;
  else if (name === '--help') flags.help = true;
  else if (name === '--check') flags.check = true;
  else if (name === '--test') flags.test = true;
  else if (name === '--print') flags.print = true;
  else if (name === '--require') flags.requires.push(value);
  else if (name === '--import') flags.imports.push(value);
  else if (name === '--conditions') flags.conditions.push(value);
  else if (name === '--input-type') flags.inputType = value;
  else if (name === '--run') flags.run = value;
  else if (name === '--env-file') flags.envFiles.push({ path: value, optional: false });
  else if (name === '--env-file-if-exists') flags.envFiles.push({ path: value, optional: true });
  else if (name === '--test-name-pattern') flags.testPatterns.push(value);
  else if (name === '--test-skip-pattern') flags.skipPatterns.push(value);
};

const readOption = (flags, argv, at) => {
  const arg = argv[at];
  const equals = arg.startsWith('--') ? arg.indexOf('=') : -1;
  const written = equals === -1 ? arg : arg.slice(0, equals);
  const name = ALIASES[written] ?? written;
  if (equals !== -1) {
    if (!isKnownFlag(name)) flags.error = `bad option: ${arg}`;
    else if (name === '--eval' || (name === '--print' && equals !== -1)) flags.eval = arg.slice(equals + 1);
    record(flags, name, arg.slice(equals + 1));
    return at;
  }
  if (name === '--eval') {
    if (at + 1 >= argv.length) flags.error = `${written} requires an argument`;
    else flags.eval = argv[at + 1];
    record(flags, name, null);
    return at + 1;
  }
  if (name === '--print') {
    record(flags, name, null);
    if (at + 1 >= argv.length || (argv[at + 1].startsWith('-') && flags.eval === null && isKnownFlag(ALIASES[argv[at + 1]] ?? argv[at + 1]))) return at;
    if (flags.eval !== null) return at;
    flags.eval = argv[at + 1];
    return at + 1;
  }
  if (VALUED_FLAGS.has(name)) {
    if (at + 1 >= argv.length || (argv[at + 1].startsWith('-') && argv[at + 1].length > 1)) flags.error = `${written} requires an argument`;
    record(flags, name, argv[at + 1]);
    return at + 1;
  }
  if (!isKnownFlag(name)) flags.error = `bad option: ${arg}`;
  record(flags, name, null);
  return at;
};

export const parseNodeArgs = (argv, inherited = '') => {
  const flags = fresh();
  const given = splitOptions(inherited);
  for (let at = 0; at < given.length && !flags.error; at += 1) at = readOption(flags, given, at);
  let at = 0;
  for (; at < argv.length && !flags.error; at += 1) {
    const arg = argv[at];
    if (arg === '--') {
      flags.execArgv = argv.slice(0, at);
      at += 1;
      break;
    }
    if (arg === '-' || !arg.startsWith('-')) break;
    at = readOption(flags, argv, at);
  }
  if (flags.execArgv.length === 0) flags.execArgv = argv.slice(0, at);
  flags.rest = argv.slice(at);
  if (flags.test && flags.eval === null) {
    flags.testFiles = flags.rest;
    flags.rest = [];
  } else if (flags.eval === null && flags.run === null && flags.rest.length > 0) {
    if (flags.rest[0] === '-') flags.fromInput = true;
    else [flags.script, ...flags.rest] = flags.rest;
  }
  return flags;
};
