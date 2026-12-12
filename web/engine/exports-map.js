const fail = (name, entry, noConditions) => {
  throw new Error(noConditions ? `No known conditions for "${entry}" specifier in "${name}" package` : `Missing "${entry}" specifier in "${name}" package`);
};

const subpath = (name, entry) => {
  if (entry === name || entry === '.') return '.';
  const prefix = `${name}/`;
  const rest = entry.startsWith(prefix) ? entry.slice(prefix.length) : entry;
  if (rest[0] === '#') return rest;
  return rest.startsWith('./') ? rest : `./${rest}`;
};

const conditionSet = ({ conditions = [], require, browser, unsafe } = {}) => {
  const set = new Set(['default', ...conditions]);
  if (!unsafe) set.add(require ? 'require' : 'import').add(browser ? 'browser' : 'node');
  return set;
};

const targets = (value, conditions, found = new Set()) => {
  if (!value) return undefined;
  if (typeof value === 'string') {
    found.add(value);
    return [value];
  }
  if (Array.isArray(value)) {
    for (const item of value) targets(item, conditions, found);
    return found.size ? [...found] : undefined;
  }
  for (const key of Object.keys(value)) if (conditions.has(key)) return targets(value[key], conditions, found);
  return undefined;
};

const escape = (text) => text.replace(/[.+?^${}()|[\]\\]/g, '\\$&');

const bestMatch = (map, entry) => {
  let best;
  let rest;
  for (const key of Object.keys(map)) {
    if (best && key.length < best.length) continue;
    if (key.endsWith('/') && entry.startsWith(key)) {
      best = key;
      rest = entry.slice(key.length);
      continue;
    }
    const star = key.indexOf('*', 1);
    if (key.length > 1 && star > 0) {
      const found = new RegExp(`^${escape(key.slice(0, star))}(.*)${escape(key.slice(star + 1))}$`).exec(entry);
      if (found?.[1]) {
        best = key;
        rest = found[1];
      }
    }
  }
  return { key: best, rest };
};

const lookup = (name, map, entry, options) => {
  const wanted = subpath(name, entry);
  const conditions = conditionSet(options);
  let target = map[wanted];
  let rest;
  if (target === undefined) {
    const match = bestMatch(map, wanted);
    target = map[match.key];
    rest = match.rest;
  }
  if (!target) fail(name, wanted);
  const list = targets(target, conditions);
  if (!list) fail(name, wanted, true);
  if (rest === undefined) return list;
  return list.map((path) => (path.includes('*') ? path.replaceAll('*', rest) : path.endsWith('/') ? path + rest : path));
};

export const resolveExports = (pkg, entry = '.', options) => {
  let map = pkg.exports;
  if (!map) return undefined;
  if (typeof map === 'string' || Array.isArray(map) || !Object.keys(map).some((key) => key[0] === '.')) map = { '.': map };
  return lookup(pkg.name, map, entry, options);
};

export const resolveImports = (pkg, entry, options) => (pkg.imports ? lookup(pkg.name, pkg.imports, entry, options) : undefined);
