const MAX_LENGTH = 256;
const MAX_SAFE_BUILD_LENGTH = MAX_LENGTH - 6;
const MAX_SAFE_COMPONENT_LENGTH = 16;
const LETTERDASHNUMBER = '[a-zA-Z0-9-]';
const SAFE_REPLACEMENTS = [['\\s', 1], ['\\d', MAX_LENGTH], [LETTERDASHNUMBER, MAX_SAFE_BUILD_LENGTH]];
const NULL_SET = '<0.0.0-0';
const CACHE_LIMIT = 500;

const NUMERIC = '0|[1-9]\\d*';
const NUMERIC_LOOSE = '\\d+';
const NONNUMERIC = `\\d*[a-zA-Z-]${LETTERDASHNUMBER}*`;
const MAIN = `(${NUMERIC})\\.(${NUMERIC})\\.(${NUMERIC})`;
const MAIN_LOOSE = `(${NUMERIC_LOOSE})\\.(${NUMERIC_LOOSE})\\.(${NUMERIC_LOOSE})`;
const PRE_ID = `(?:${NONNUMERIC}|${NUMERIC})`;
const PRE_ID_LOOSE = `(?:${NONNUMERIC}|${NUMERIC_LOOSE})`;
const PRE = `(?:-(${PRE_ID}(?:\\.${PRE_ID})*))`;
const PRE_LOOSE = `(?:-?(${PRE_ID_LOOSE}(?:\\.${PRE_ID_LOOSE})*))`;
const BUILD_ID = `${LETTERDASHNUMBER}+`;
const BUILD = `(?:\\+(${BUILD_ID}(?:\\.${BUILD_ID})*))`;
const FULLPLAIN = `v?${MAIN}${PRE}?${BUILD}?`;
const LOOSEPLAIN = `[v=\\s]*${MAIN_LOOSE}${PRE_LOOSE}?${BUILD}?`;
const GTLT = '((?:<|>)?=?)';
const XID = `${NUMERIC}|x|X|\\*`;
const XRANGEPLAIN = `[v=\\s]*(${XID})(?:\\.(${XID})(?:\\.(${XID})(?:${PRE})?${BUILD}?)?)?`;
const LONETILDE = '(?:~>?)';
const LONECARET = '(?:\\^)';

const makeSafe = (source) => SAFE_REPLACEMENTS.reduce(
  (value, [token, max]) => value.split(`${token}*`).join(`${token}{0,${max}}`).split(`${token}+`).join(`${token}{1,${max}}`),
  source,
);
const safeRegExp = (source, flags) => new RegExp(makeSafe(source), flags);

const FULL = safeRegExp(`^${FULLPLAIN}$`);
const COMPARATOR = safeRegExp(`^${GTLT}\\s*(${FULLPLAIN})$|^$`);
const XRANGE = safeRegExp(`^${GTLT}\\s*${XRANGEPLAIN}$`);
const TILDE = safeRegExp(`^${LONETILDE}${XRANGEPLAIN}$`);
const CARET = safeRegExp(`^${LONECARET}${XRANGEPLAIN}$`);
const HYPHEN = safeRegExp(`^\\s*(${XRANGEPLAIN})\\s+-\\s+(${XRANGEPLAIN})\\s*$`);
const COMPARATOR_TRIM = safeRegExp(`(\\s*)${GTLT}\\s*(${LOOSEPLAIN}|${XRANGEPLAIN})`, 'g');
const TILDE_TRIM = safeRegExp(`(\\s*)${LONETILDE}\\s+`, 'g');
const CARET_TRIM = safeRegExp(`(\\s*)${LONECARET}\\s+`, 'g');
const STAR = safeRegExp('(<|>)?=?\\s*\\*');
const GTE0 = safeRegExp('^\\s*>=\\s*0\\.0\\.0\\s*$');
const GTE0_PRE = safeRegExp('^\\s*>=\\s*0\\.0\\.0-0\\s*$');
const BUILD_STRIP = new RegExp(BUILD, 'g');
const BUILD_FIRST = safeRegExp(BUILD);
const COERCE = new RegExp(`(^|[^\\d])(\\d{1,${MAX_SAFE_COMPONENT_LENGTH}})(?:\\.(\\d{1,${MAX_SAFE_COMPONENT_LENGTH}}))?(?:\\.(\\d{1,${MAX_SAFE_COMPONENT_LENGTH}}))?(?:$|[^\\d])`);
const NUMERIC_ONLY = /^[0-9]+$/;

const rangeCache = new Map();

function prereleaseId(id) {
  if (NUMERIC_ONLY.test(id)) {
    const number = +id;
    if (number >= 0 && number < Number.MAX_SAFE_INTEGER) return number;
  }
  return id;
}

function withinSafeInteger(...numbers) {
  return numbers.every((number) => number >= 0 && number <= Number.MAX_SAFE_INTEGER);
}

export function parse(version) {
  if (typeof version !== 'string' || version.length > MAX_LENGTH) return null;
  const match = version.trim().replace(/^=\s*/, '').match(FULL);
  if (!match) return null;
  const major = +match[1];
  const minor = +match[2];
  const patch = +match[3];
  if (!withinSafeInteger(major, minor, patch)) return null;
  const prerelease = match[4] ? match[4].split('.').map(prereleaseId) : [];
  const build = match[5] ? match[5].split('.') : [];
  const core = `${major}.${minor}.${patch}`;
  return { major, minor, patch, prerelease, build, version: prerelease.length ? `${core}-${prerelease.join('.')}` : core };
}

export function valid(version) {
  const parsed = parse(version);
  return parsed ? parsed.version : null;
}

function requireVersion(version) {
  const parsed = typeof version === 'string' ? parse(version) : version;
  if (!parsed) throw new TypeError(`Invalid Version: ${version}`);
  return parsed;
}

function compareIdentifiers(a, b) {
  if (typeof a === 'number' && typeof b === 'number') return a === b ? 0 : a < b ? -1 : 1;
  const aNumeric = NUMERIC_ONLY.test(a);
  const bNumeric = NUMERIC_ONLY.test(b);
  if (aNumeric && bNumeric) {
    a = +a;
    b = +b;
  }
  if (a === b) return 0;
  if (aNumeric && !bNumeric) return -1;
  if (bNumeric && !aNumeric) return 1;
  return a < b ? -1 : 1;
}

function compareMain(a, b) {
  for (const key of ['major', 'minor', 'patch']) {
    if (a[key] < b[key]) return -1;
    if (a[key] > b[key]) return 1;
  }
  return 0;
}

function comparePrerelease(a, b) {
  if (a.prerelease.length && !b.prerelease.length) return -1;
  if (!a.prerelease.length && b.prerelease.length) return 1;
  for (let i = 0; ; i++) {
    const left = a.prerelease[i];
    const right = b.prerelease[i];
    if (left === undefined && right === undefined) return 0;
    if (right === undefined) return 1;
    if (left === undefined) return -1;
    if (left !== right) return compareIdentifiers(left, right);
  }
}

const bumpPre = (current, identifier) => {
  let prerelease = current.prerelease.length ? [...current.prerelease] : [0];
  if (current.prerelease.length) {
    const last = prerelease.findLastIndex((id) => typeof id === 'number');
    if (last === -1) prerelease.push(0);
    else prerelease[last] += 1;
  }
  if (identifier && (compareIdentifiers(prerelease[0], identifier) !== 0 || typeof prerelease[1] !== 'number')) prerelease = [identifier, 0];
  return { ...current, prerelease };
};

const RELEASES = {
  major: (v) => ({ ...v, major: v.minor || v.patch || !v.prerelease.length ? v.major + 1 : v.major, minor: 0, patch: 0, prerelease: [] }),
  minor: (v) => ({ ...v, minor: v.patch || !v.prerelease.length ? v.minor + 1 : v.minor, patch: 0, prerelease: [] }),
  patch: (v) => ({ ...v, patch: v.prerelease.length ? v.patch : v.patch + 1, prerelease: [] }),
  premajor: (v, id) => bumpPre({ ...v, major: v.major + 1, minor: 0, patch: 0, prerelease: [] }, id),
  preminor: (v, id) => bumpPre({ ...v, minor: v.minor + 1, patch: 0, prerelease: [] }, id),
  prepatch: (v, id) => bumpPre({ ...v, patch: v.patch + 1, prerelease: [] }, id),
  prerelease: (v, id) => bumpPre(v.prerelease.length ? v : { ...v, patch: v.patch + 1 }, id),
};

export function inc(version, release, identifier) {
  const parsed = parse(version);
  if (!parsed || !RELEASES[release]) return null;
  const next = RELEASES[release](parsed, identifier);
  const core = `${next.major}.${next.minor}.${next.patch}`;
  return next.prerelease.length ? `${core}-${next.prerelease.join('.')}` : core;
}

export function compare(a, b) {
  const left = requireVersion(a);
  const right = requireVersion(b);
  if (left.version === right.version) return 0;
  return compareMain(left, right) || comparePrerelease(left, right);
}

export const rcompare = (a, b) => compare(b, a);
export const gt = (a, b) => compare(a, b) > 0;
export const gte = (a, b) => compare(a, b) >= 0;
export const lt = (a, b) => compare(a, b) < 0;
export const lte = (a, b) => compare(a, b) <= 0;
export const eq = (a, b) => compare(a, b) === 0;

const isX = (id) => !id || id.toLowerCase() === 'x' || id === '*';
const isNullSet = (comparator) => comparator.value === NULL_SET;
const isAny = (comparator) => comparator.value === '';
const invalidXRangeOrder = (M, m, p) => (isX(M) && !isX(m)) || (isX(m) && p && !isX(p));

function makeComparator(text) {
  const match = text.trim().split(/\s+/).join(' ').match(COMPARATOR);
  if (!match) throw new TypeError(`Invalid comparator: ${text}`);
  const operator = match[1] === undefined || match[1] === '=' ? '' : match[1];
  const semver = match[2] ? requireVersion(match[2]) : null;
  return { operator, semver, value: semver ? operator + semver.version : '' };
}

function tildeBounds(M, m, p, pr, z) {
  if (isX(M)) return '';
  if (isX(m)) return `>=${M}.0.0${z} <${+M + 1}.0.0-0`;
  if (isX(p)) return `>=${M}.${m}.0${z} <${M}.${+m + 1}.0-0`;
  if (pr) return `>=${M}.${m}.${p}-${pr} <${M}.${+m + 1}.0-0`;
  return `>=${M}.${m}.${p} <${M}.${+m + 1}.0-0`;
}

function caretBounds(M, m, p, pr, z) {
  if (isX(M)) return '';
  if (isX(m)) return `>=${M}.0.0${z} <${+M + 1}.0.0-0`;
  if (isX(p)) {
    return M === '0' ? `>=${M}.${m}.0${z} <${M}.${+m + 1}.0-0` : `>=${M}.${m}.0${z} <${+M + 1}.0.0-0`;
  }
  const lower = pr ? `>=${M}.${m}.${p}-${pr}` : `>=${M}.${m}.${p}`;
  if (M !== '0') return `${lower} <${+M + 1}.0.0-0`;
  if (m === '0') return `${lower} <${M}.${m}.${+p + 1}-0`;
  return `${lower} <${M}.${+m + 1}.0-0`;
}

const replaceEach = (comp, replaceOne) => comp.trim().split(/\s+/).map(replaceOne).join(' ');

function replaceTildes(comp, options) {
  const z = options.includePrerelease ? '-0' : '';
  return replaceEach(comp, (c) => c.replace(TILDE, (_, M, m, p, pr) => tildeBounds(M, m, p, pr, z)));
}

function replaceCarets(comp, options) {
  const z = options.includePrerelease ? '-0' : '';
  return replaceEach(comp, (c) => c.replace(CARET, (_, M, m, p, pr) => caretBounds(M, m, p, pr, z)));
}

function partialComparator(gtlt, M, m, p, xm, pr) {
  if (xm) m = 0;
  p = 0;
  if (gtlt === '>') {
    gtlt = '>=';
    if (xm) {
      M = +M + 1;
      m = 0;
    } else {
      m = +m + 1;
    }
  } else if (gtlt === '<=') {
    gtlt = '<';
    if (xm) M = +M + 1;
    else m = +m + 1;
  }
  if (gtlt === '<') pr = '-0';
  return `${gtlt + M}.${m}.${p}${pr}`;
}

function replaceXRange(comp, options) {
  comp = comp.trim();
  return comp.replace(XRANGE, (ret, gtlt, M, m, p) => {
    if (invalidXRangeOrder(M, m, p)) return comp;
    const xM = isX(M);
    const xm = xM || isX(m);
    const anyX = xm || isX(p);
    if (gtlt === '=' && anyX) gtlt = '';
    const pr = options.includePrerelease ? '-0' : '';
    if (xM) return gtlt === '>' || gtlt === '<' ? NULL_SET : '*';
    if (gtlt && anyX) return partialComparator(gtlt, M, m, p, xm, pr);
    if (xm) return `>=${M}.0.0${pr} <${+M + 1}.0.0-0`;
    if (anyX) return `>=${M}.${m}.0${pr} <${M}.${+m + 1}.0-0`;
    return ret;
  });
}

const replaceXRanges = (comp, options) => comp.split(/\s+/).map((c) => replaceXRange(c, options)).join(' ');
const replaceStars = (comp) => comp.trim().replace(STAR, '');
const replaceGTE0 = (comp, options) => comp.trim().replace(options.includePrerelease ? GTE0_PRE : GTE0, '');

function expandComparator(comp, options) {
  comp = comp.replace(BUILD_FIRST, '');
  comp = replaceCarets(comp, options);
  comp = replaceTildes(comp, options);
  comp = replaceXRanges(comp, options);
  return replaceStars(comp);
}

function hyphenFrom(from, fM, fm, fp, fpr, incPr) {
  const z = incPr ? '-0' : '';
  if (isX(fM)) return '';
  if (isX(fm)) return `>=${fM}.0.0${z}`;
  if (isX(fp)) return `>=${fM}.${fm}.0${z}`;
  if (fpr) return `>=${from}`;
  return `>=${from}${z}`;
}

function hyphenTo(to, tM, tm, tp, tpr, incPr) {
  if (isX(tM)) return '';
  if (isX(tm)) return `<${+tM + 1}.0.0-0`;
  if (isX(tp)) return `<${tM}.${+tm + 1}.0-0`;
  if (tpr) return `<=${tM}.${tm}.${tp}-${tpr}`;
  if (incPr) return `<${tM}.${tm}.${+tp + 1}-0`;
  return `<=${to}`;
}

const hyphenReplace = (incPr) => (_, from, fM, fm, fp, fpr, fb, to, tM, tm, tp, tpr) =>
  `${hyphenFrom(from, fM, fm, fp, fpr, incPr)} ${hyphenTo(to, tM, tm, tp, tpr, incPr)}`.trim();

function parseSet(text, options) {
  text = text.replace(BUILD_STRIP, '');
  text = text.replace(HYPHEN, hyphenReplace(options.includePrerelease));
  text = text.replace(COMPARATOR_TRIM, '$1$2$3');
  text = text.replace(TILDE_TRIM, '$1~');
  text = text.replace(CARET_TRIM, '$1^');
  const list = text
    .split(' ')
    .map((comp) => expandComparator(comp, options))
    .join(' ')
    .split(/\s+/)
    .map((comp) => replaceGTE0(comp, options));
  const unique = new Map();
  for (const comparator of list.map(makeComparator)) {
    if (isNullSet(comparator)) return [comparator];
    unique.set(comparator.value, comparator);
  }
  if (unique.size > 1) unique.delete('');
  return [...unique.values()];
}

function dropRedundantSets(sets) {
  if (sets.length < 2) return sets;
  const live = sets.filter((set) => !isNullSet(set[0]));
  if (live.length === 0) return [sets[0]];
  if (live.length === 1) return live;
  const any = live.find((set) => set.length === 1 && isAny(set[0]));
  return any ? [any] : live;
}

function buildRange(range, options) {
  const raw = String(range).trim().replace(/\s+/g, ' ');
  const sets = raw.split('||').map((part) => parseSet(part.trim(), options)).filter((set) => set.length);
  if (!sets.length) throw new TypeError(`Invalid SemVer Range: ${raw}`);
  return dropRedundantSets(sets);
}

function getRange(range, options) {
  const opts = { includePrerelease: !!(options && options.includePrerelease) };
  const key = `${opts.includePrerelease ? 1 : 0}:${range}`;
  if (rangeCache.has(key)) return rangeCache.get(key);
  let sets = null;
  if (typeof range === 'string') {
    try {
      sets = buildRange(range, opts);
    } catch {
      sets = null;
    }
  }
  if (rangeCache.size >= CACHE_LIMIT) rangeCache.clear();
  rangeCache.set(key, sets);
  return sets;
}

function formatRange(sets) {
  return sets.map((set) => set.map((comparator) => comparator.value.trim()).join(' ')).join('||') || '*';
}

export function validRange(range, options) {
  const sets = getRange(range, options);
  return sets ? formatRange(sets) : null;
}

function comparatorMatches(comparator, version) {
  if (!comparator.semver) return true;
  const order = compare(version, comparator.semver);
  switch (comparator.operator) {
    case '>': return order > 0;
    case '>=': return order >= 0;
    case '<': return order < 0;
    case '<=': return order <= 0;
    default: return order === 0;
  }
}

function sharesPrereleaseTuple(set, version) {
  return set.some((comparator) => comparator.semver
    && comparator.semver.prerelease.length > 0
    && comparator.semver.major === version.major
    && comparator.semver.minor === version.minor
    && comparator.semver.patch === version.patch);
}

function setAllows(set, version, includePrerelease) {
  if (!set.every((comparator) => comparatorMatches(comparator, version))) return false;
  if (version.prerelease.length && !includePrerelease) return sharesPrereleaseTuple(set, version);
  return true;
}

function rangeAllows(sets, version, options) {
  const includePrerelease = !!(options && options.includePrerelease);
  return sets.some((set) => setAllows(set, version, includePrerelease));
}

function toParsed(version) {
  if (!version) return null;
  return typeof version === 'string' ? parse(version) : version;
}

export function satisfies(version, range, { includePrerelease = false } = {}) {
  const sets = getRange(range, { includePrerelease });
  const parsed = toParsed(version);
  if (!sets || !parsed) return false;
  return rangeAllows(sets, parsed, { includePrerelease });
}

function pickSatisfying(versions, range, options, better) {
  const sets = getRange(range, options);
  if (!sets) return null;
  let picked = null;
  let pickedParsed = null;
  for (const version of versions) {
    const parsed = toParsed(version);
    if (!parsed || !rangeAllows(sets, parsed, options)) continue;
    if (!picked || compare(pickedParsed, parsed) === better) {
      picked = version;
      pickedParsed = parsed;
    }
  }
  return picked;
}

export const maxSatisfying = (versions, range, options = {}) => pickSatisfying(versions, range, options, -1);
export const minSatisfying = (versions, range, options = {}) => pickSatisfying(versions, range, options, 1);

export function coerce(text) {
  if (typeof text === 'number') text = String(text);
  if (typeof text !== 'string') return null;
  const match = text.match(COERCE);
  if (!match) return null;
  return valid(`${match[2]}.${match[3] || '0'}.${match[4] || '0'}`);
}
