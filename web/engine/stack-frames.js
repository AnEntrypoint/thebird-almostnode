import { isNodeError } from '../arg-errors.js';

const scripts = new Map();
const arrows = new WeakMap();
const origins = new WeakMap();
const wrappers = new WeakMap();
const originals = new WeakMap();
let custom;

export const registerScript = (name, script) => {
  scripts.set(name, script);
};

export const setArrow = (error, arrow) => {
  arrows.set(error, arrow);
  return error;
};

const emitted = new WeakMap();
const UNHANDLED_ARROW = "node:events:505\n    throw er; // Unhandled 'error' event\n    ^\n";

export const setEmitted = (error, emitter) => {
  if (error === null || typeof error !== 'object') return error;
  arrows.set(error, UNHANDLED_ARROW);
  const name = emitter?.constructor?.name;
  if (error instanceof Error && error.code !== 'ERR_UNHANDLED_ERROR') emitted.set(error, { where: `Emitted 'error' event${name && name !== 'EventEmitter' ? ` on ${name} instance` : ''} at:`, stack: new Error().stack });
  return error;
};

export const emittedAt = (error) => emitted.get(error) ?? null;

const realColumn = (script, line, column) => {
  if (line === 1) column -= script.shift;
  const edits = script.edits?.get(line);
  if (!edits) return Math.max(1, column);
  let moved = 0;
  for (const { start, end, added } of edits) {
    if (column - moved - added > end) moved += added;
    else if (column - moved > start) return start + 1;
    else break;
  }
  return Math.max(1, column - moved);
};

const scriptOf = (site) => scripts.get(site.getScriptNameOrSourceURL?.() ?? site.getFileName());

const placeOf = (site) => {
  const name = site.getScriptNameOrSourceURL?.() ?? site.getFileName();
  const line = site.getLineNumber();
  return { name, line, column: realColumn(scripts.get(name), line, site.getColumnNumber()) };
};

const functionNameOf = (site) => {
  const name = site.getFunctionName();
  return name === 'eval' && scriptOf(site) ? null : name;
};

const shownSite = (site) => {
  const text = site.toString();
  if (!scriptOf(site)) return text;
  const { name, line, column } = placeOf(site);
  const place = `${name}:${line}:${column}`;
  const parts = /^(.*?) ?\((.*)\)$/s.exec(text);
  if (!parts) return text.startsWith('async ') ? `async ${place}` : place;
  if (functionNameOf(site) !== null || !/(?:^|[ .])eval$/.test(parts[1])) return `${parts[1]} (${place})`;
  const label = parts[1].slice(0, -4);
  return label.endsWith('.') ? `${label}<anonymous> (${place})` : `${label}${place}`;
};

const facade = (site) => {
  if (!scriptOf(site)) return site;
  const { name, line, column } = placeOf(site);
  const own = {
    getFileName: () => name,
    getScriptNameOrSourceURL: () => name,
    getLineNumber: () => line,
    getColumnNumber: () => column,
    getEnclosingLineNumber: () => site.getEnclosingLineNumber?.() ?? line,
    getEnclosingColumnNumber: () => site.getEnclosingColumnNumber?.() ?? column,
    getFunctionName: () => functionNameOf(site),
    getEvalOrigin: () => undefined,
    isEval: () => false,
    toString: () => shownSite(site),
  };
  return new Proxy(site, {
    get: (target, key) => {
      if (Object.hasOwn(own, key)) return own[key];
      const value = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
};

const programFrames = (sites) => {
  const kept = sites.filter((site) => scriptOf(site) || site.getFileName() === null || site.getFileName() === undefined);
  while (kept.length > 0 && !scriptOf(kept.at(-1))) kept.pop();
  return kept;
};

const titleOf = (error) => {
  if (isNodeError(error)) return `${error.name} [${error.code}]: ${error.message}`;
  try {
    return Error.prototype.toString.call(error);
  } catch {
    return '<error>';
  }
};

const rendered = (error, sites) => {
  const mine = programFrames(sites);
  if (mine.length > 0 && error !== null && typeof error === 'object') origins.set(error, placeOf(mine.find(scriptOf)));
  const lines = mine.length > 0 ? mine.map(shownSite) : sites.map(String);
  return [titleOf(error), ...lines].join('\n    at ');
};

const customized = (prepare) => {
  if (!wrappers.has(prepare)) {
    const wrapper = (error, sites) => {
      const mine = programFrames(sites);
      if (mine.length > 0 && error !== null && typeof error === 'object') origins.set(error, placeOf(mine.find(scriptOf)));
      return prepare.call(Error, error, (mine.length > 0 ? mine : [...sites]).map(facade));
    };
    wrappers.set(prepare, wrapper);
    originals.set(wrapper, prepare);
  }
  return wrappers.get(prepare);
};

export const resetPrepare = () => {
  custom = undefined;
};

const readsSites = () => {
  const { prepareStackTrace } = Error;
  let seen = false;
  Error.prepareStackTrace = () => {
    seen = true;
    return '';
  };
  String(new Error('probe').stack);
  Error.prepareStackTrace = prepareStackTrace;
  return seen;
};

let installed = false;
let hooked = false;

export const installFrames = () => {
  if (installed) return;
  installed = true;
  hooked = readsSites();
  if (!hooked) return;
  Object.defineProperty(Error, 'prepareStackTrace', {
    configurable: true,
    enumerable: false,
    get: () => (custom ? customized(custom) : rendered),
    set: (value) => {
      custom = value === rendered ? undefined : originals.get(value) ?? (typeof value === 'function' ? value : undefined);
    },
  });
};

const FOREIGN_FRAME = /^(.*?)@(.*):(\d+):(\d+)$/;

const foreignStack = (error) => {
  const lines = [];
  for (const line of String(error.stack).split('\n')) {
    const [, name, file, row, column] = FOREIGN_FRAME.exec(line) ?? [];
    const script = scripts.get(file);
    if (!script) continue;
    const place = `${file}:${row}:${realColumn(script, Number(row), Number(column))}`;
    if (lines.length === 0) origins.set(error, { name: file, line: Number(row), column: realColumn(script, Number(row), Number(column)) });
    const known = name.replace(/[/<]+$/, '');
    lines.push(`    at ${known && known !== 'eval code' && known !== 'anonymous' ? `${known} (${place})` : place}`);
  }
  return [titleOf(error), ...lines].join('\n');
};

export const settleStack = (error) => {
  if (hooked || !(error instanceof Error) || error.stack === undefined || !/@/.test(error.stack)) {
    void error?.stack;
    return;
  }
  const stack = foreignStack(error);
  Object.defineProperty(error, 'stack', { value: stack, writable: true, configurable: true, enumerable: false });
};

const pathOf = (name) => (name.startsWith('file://') ? decodeURIComponent(new URL(name).pathname) : name);

export const arrowOf = (error, readText) => {
  if (error === null || typeof error !== 'object') return null;
  if (arrows.has(error)) return arrows.get(error);
  settleStack(error);
  const origin = origins.get(error);
  if (!origin) return null;
  const text = scripts.get(origin.name)?.source ?? readText(pathOf(origin.name));
  const line = text?.split(/\r?\n/)[origin.line - 1];
  if (line === undefined) return null;
  const before = line.slice(0, origin.column - 1);
  const thrown = /\bthrow\s+$/.exec(before);
  const at = thrown ? thrown.index : before.length;
  return `${origin.name}:${origin.line}\n${line}\n${line.slice(0, at).replace(/[^\t]/g, ' ')}^\n`;
};
