import { posix } from 'gm-lib';
import { expandGlob, hasGlob } from './shell-glob.js';
import { stdinBytes } from './shell-bytes.js';

const USAGE = `usage: make [-f FILE] [-C DIR] [-n] [-s] [-k] [-B] [-e] [-i] [-q] [-w] [NAME=VALUE...] [TARGET...]
reads GNUmakefile, makefile or Makefile; recipes run in this shell; -j is accepted and jobs run one at a time
`;
const MAKEFILES = ['GNUmakefile', 'makefile', 'Makefile'];
const DEFAULTS = { MAKE: 'make', CC: 'cc', CXX: 'g++', AR: 'ar', ARFLAGS: 'rv', RM: 'rm -f', SHELL: '/bin/sh', AS: 'as', CPP: '$(CC) -E', MAKE_VERSION: '4.3' };
const SUFFIXES = ['.out', '.a', '.ln', '.o', '.c', '.cc', '.C', '.cpp', '.p', '.f', '.s', '.S', '.h', '.sh', '.js', '.ts', '.py', '.md', '.txt'];
const RANK = { default: 0, environment: 1, file: 2, 'environment override': 3, 'command line': 4, override: 5, automatic: 6 };
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
const IGNORED_TARGETS = new Set(['.PRECIOUS', '.SECONDARY', '.INTERMEDIATE', '.NOTPARALLEL', '.POSIX']);
const HIDDEN = /^(SHELLOPTS|BASHOPTS|MAKEFLAGS|MFLAGS|MAKELEVEL)$|^__thebird_/;
const ASSIGNMENT = /^\s*((?:(?:override|export|private)\s+)*)((?:\$\([^()]*\)|\$\{[^{}]*\}|[^\s:=#$?+!])+)\s*(::?:?=|\?=|\+=|!=|=)\s*([\s\S]*)$/;
const FLAG_LETTERS = { n: 'dry', s: 'silent', k: 'keep', B: 'always', e: 'envWins', i: 'ignore', q: 'question', w: 'directories', r: 'noRules', R: 'noRules' };
const LONG_FLAGS = { 'dry-run': 'n', 'just-print': 'n', recon: 'n', silent: 's', quiet: 's', 'keep-going': 'k', 'always-make': 'B', 'environment-overrides': 'e', 'ignore-errors': 'i', question: 'q', 'print-directory': 'w', 'no-builtin-rules': 'r', 'no-builtin-variables': 'R' };
const ARITY = { subst: 3, patsubst: 3, strip: 1, findstring: 2, filter: 2, 'filter-out': 2, sort: 1, word: 2, words: 1, wordlist: 3, firstword: 1, lastword: 1, dir: 1, notdir: 1, suffix: 1, basename: 1, addsuffix: 2, addprefix: 2, join: 2, wildcard: 1, shell: 1, foreach: 3, if: 3, or: Infinity, and: Infinity, call: Infinity, eval: 1, origin: 1, value: 1, flavor: 1, error: 1, warning: 1, info: 1, abspath: 1, realpath: 1 };

const stop = (message, at) => Object.assign(new Error(message), { make: true, at });

const words = (text) => text.split(/\s+/).filter(Boolean);

const matchClose = (text, from) => {
  const open = text[from];
  const close = open === '(' ? ')' : '}';
  let depth = 0;
  for (let at = from; at < text.length; at++) {
    if (text[at] === open) depth++;
    else if (text[at] === close && --depth === 0) return at;
  }
  return -1;
};

const topLevel = (text, wanted, from = 0) => {
  for (let at = from; at < text.length; at++) {
    if (text[at] === '$' && (text[at + 1] === '(' || text[at + 1] === '{')) {
      const end = matchClose(text, at + 1);
      if (end === -1) return -1;
      at = end;
    } else if (text[at] === '$') at++;
    else if (text[at] === '\\' && (text[at + 1] === '#' || text[at + 1] === ':')) at++;
    else if (wanted.includes(text[at])) return at;
  }
  return -1;
};

const stripComment = (line) => {
  const at = topLevel(line, '#');
  return (at === -1 ? line : line.slice(0, at)).replace(/\\#/g, '#');
};

const continued = (line) => /(^|[^\\])(\\\\)*\\$/.test(line);

const splitArgs = (text, most) => {
  const args = [];
  let depth = 0;
  let from = 0;
  for (let at = 0; at < text.length; at++) {
    if (text[at] === '(' || text[at] === '{') depth++;
    else if (text[at] === ')' || text[at] === '}') depth--;
    else if (text[at] === ',' && !depth && args.length < most - 1) {
      args.push(text.slice(from, at));
      from = at + 1;
    }
  }
  args.push(text.slice(from));
  return args;
};

const stemOf = (pattern, word) => {
  const at = pattern.indexOf('%');
  if (at === -1) return pattern === word ? '' : null;
  const head = pattern.slice(0, at);
  const tail = pattern.slice(at + 1);
  if (word.length < head.length + tail.length || !word.startsWith(head) || !word.endsWith(tail)) return null;
  return word.slice(head.length, word.length - tail.length);
};

const swapPattern = (pattern, replacement, word) => {
  const stem = stemOf(pattern, word);
  if (stem === null) return word;
  return pattern.includes('%') ? replacement.replace('%', () => stem) : replacement;
};

const dirPart = (word) => (word.includes('/') ? word.slice(0, word.lastIndexOf('/') + 1) : './');
const filePart = (word) => word.slice(word.lastIndexOf('/') + 1);
const suffixOf = (word) => {
  const file = filePart(word);
  return file.includes('.') ? file.slice(file.lastIndexOf('.')) : '';
};
const plainName = (word) => word.replace(/^(\.\/+)+(?=.)/, '');
const unique = (list) => [...new Set(list)];

const scopeOf = (parent) => ({ table: new Map(), parent });

const lookup = (scope, name) => {
  for (let at = scope; at; at = at.parent) {
    const entry = at.table.get(name);
    if (entry) return entry;
  }
  return null;
};

const createMake = (ctx, settings) => {
  const { flags, level, cwd } = settings;
  const prog = level ? `make[${level}]` : 'make';
  const global = scopeOf(null);
  const rules = [];
  const patterns = [];
  const targets = new Map();
  const targetVars = new Map();
  const patternVars = [];
  const done = new Map();
  const special = new Map();
  const output = { stdout: '', stderr: '' };
  const state = { where: '', resolved: 0, ran: 0, outdated: false, failed: false, exportAll: false, firstGoal: null };
  const path = (name) => posix.resolve(cwd, name);
  const exists = (name) => ctx.fs.exists(path(name));
  const mtime = async (name) => (await ctx.fs.stat(path(name)).catch(() => null))?.mtime?.getTime() ?? null;
  const listed = (kind, name) => {
    const set = special.get(kind);
    return Boolean(set && (set.all || set.names.has(name)));
  };
  const define = (scope, name, value, origin, recursive = false, more = {}) => scope.table.set(name, { value, origin, recursive, at: state.where, ...more });

  const valueOf = async (name, scope) => {
    const entry = lookup(scope, name);
    if (!entry) return '';
    if (!entry.recursive) return entry.value;
    if (entry.busy) throw stop(`Recursive variable '${name}' references itself (eventually)`, entry.at);
    entry.busy = true;
    try {
      return await expand(entry.value, scope);
    } finally {
      entry.busy = false;
    }
  };

  const expand = async (text, scope = global) => {
    let out = '';
    let from = 0;
    for (let at = text.indexOf('$'); at !== -1; at = text.indexOf('$', from)) {
      out += text.slice(from, at);
      const next = text[at + 1];
      if (next === '(' || next === '{') {
        const end = matchClose(text, at + 1);
        if (end === -1) throw stop('unterminated variable reference', state.where);
        out += await reference(text.slice(at + 2, end), scope);
        from = end + 1;
        continue;
      }
      if (next === '$') out += '$';
      else if (next !== undefined) out += await valueOf(next, scope);
      from = at + 2;
    }
    return out + text.slice(from);
  };

  const reference = async (inner, scope) => {
    const call = /^([a-z-]+)[ \t\n]+/.exec(inner);
    if (call && Object.hasOwn(ARITY, call[1])) return invoke(call[1], splitArgs(inner.slice(call[0].length), ARITY[call[1]]), scope);
    const name = await expand(inner, scope);
    const colon = name.indexOf(':');
    const equals = name.indexOf('=', colon + 1);
    if (colon <= 0 || equals === -1) return valueOf(name, scope);
    let pattern = name.slice(colon + 1, equals);
    let replacement = name.slice(equals + 1);
    if (!pattern.includes('%')) [pattern, replacement] = [`%${pattern}`, `%${replacement}`];
    return words(await valueOf(name.slice(0, colon), scope)).map((word) => swapPattern(pattern, replacement, word)).join(' ');
  };

  const shell = async (command, scope) => {
    const run = await execute(command, scope);
    output.stderr += run.stderr;
    define(global, '.SHELLSTATUS', String(run.exitCode), 'override');
    return run.stdout.replace(/\n+$/, '').replace(/\r?\n/g, ' ');
  };

  const glob = async (list) => {
    const found = [];
    for (const word of list) {
      if (hasGlob(word)) found.push(...(await expandGlob(ctx.fs, cwd, word)));
      else if (await exists(word)) found.push(word);
    }
    return found;
  };

  const numberArgument = (name, text, least) => {
    const number = Number(text.trim());
    if (!Number.isInteger(number) || number < least) throw stop(`invalid argument to '${name}' function: '${text.trim()}'`, state.where);
    return number;
  };

  const invoke = async (name, raw, scope) => {
    if (name === 'if') {
      const test = (await expand(raw[0], scope)).trim();
      const branch = test ? raw[1] : raw[2];
      return branch === undefined ? '' : expand(branch, scope);
    }
    if (name === 'or' || name === 'and') {
      let value = '';
      for (const arg of raw) {
        value = (await expand(arg.trim(), scope)).trim();
        if (name === 'or' ? value : !value) break;
      }
      return value;
    }
    if (name === 'foreach') {
      const variable = (await expand(raw[0], scope)).trim();
      const results = [];
      for (const word of words(await expand(raw[1] ?? '', scope))) {
        const local = scopeOf(scope);
        define(local, variable, word, 'automatic');
        results.push(await expand(raw[2] ?? '', local));
      }
      return results.join(' ');
    }
    const args = [];
    for (const arg of raw) args.push(await expand(arg, scope));
    const [a = '', b = '', c = ''] = args;
    switch (name) {
      case 'subst': return a === '' ? c + b : c.split(a).join(b);
      case 'patsubst': return words(c).map((word) => swapPattern(a, b, word)).join(' ');
      case 'strip': return words(a).join(' ');
      case 'findstring': return b.includes(a) ? a : '';
      case 'filter':
      case 'filter-out': {
        const tests = words(a);
        return words(b).filter((word) => tests.some((test) => stemOf(test, word) !== null) === (name === 'filter')).join(' ');
      }
      case 'sort': return unique(words(a)).sort().join(' ');
      case 'word': return words(b)[numberArgument(name, a, 1) - 1] ?? '';
      case 'words': return String(words(a).length);
      case 'wordlist': return words(c).slice(numberArgument(name, a, 1) - 1, numberArgument(name, b, 0)).join(' ');
      case 'firstword': return words(a)[0] ?? '';
      case 'lastword': return words(a).at(-1) ?? '';
      case 'dir': return words(a).map(dirPart).join(' ');
      case 'notdir': return words(a).map(filePart).join(' ');
      case 'suffix': return words(a).map(suffixOf).filter(Boolean).join(' ');
      case 'basename': return words(a).map((word) => word.slice(0, word.length - suffixOf(word).length)).join(' ');
      case 'addsuffix': return words(b).map((word) => word + a).join(' ');
      case 'addprefix': return words(b).map((word) => a + word).join(' ');
      case 'join': {
        const left = words(a);
        const right = words(b);
        return Array.from({ length: Math.max(left.length, right.length) }, (_, at) => (left[at] ?? '') + (right[at] ?? '')).join(' ');
      }
      case 'wildcard': return (await glob(words(a))).join(' ');
      case 'abspath': return words(a).map(path).join(' ');
      case 'realpath': {
        const found = [];
        for (const word of words(a)) if (await exists(word)) found.push(await ctx.fs.realpath(path(word)));
        return found.join(' ');
      }
      case 'shell': return shell(a, scope);
      case 'call': {
        const target = a.trim();
        if (Object.hasOwn(ARITY, target)) return invoke(target, args.slice(1), scope);
        const local = scopeOf(scope);
        for (let at = 0; at < Math.max(args.length, 10); at++) define(local, String(at), at ? args[at] ?? '' : target, 'automatic');
        const entry = lookup(scope, target);
        if (!entry) return '';
        return entry.recursive ? expand(entry.value, local) : entry.value;
      }
      case 'eval': {
        await parse(a, state.where.split(':')[0] || 'eval');
        resolve();
        return '';
      }
      case 'origin': return lookup(scope, a.trim())?.origin ?? 'undefined';
      case 'value': return lookup(scope, a.trim())?.value ?? '';
      case 'flavor': {
        const entry = lookup(scope, a.trim());
        return entry ? (entry.recursive ? 'recursive' : 'simple') : 'undefined';
      }
      case 'error': throw stop(a, state.where);
      case 'warning':
        output.stderr += `${state.where}: ${a}\n`;
        return '';
      default:
        output.stdout += `${a}\n`;
        return '';
    }
  };

  const assign = async (scope, name, operator, value, origin, modifiers = []) => {
    const held = lookup(scope, name);
    if (modifiers.includes('override')) origin = 'override';
    const exported = modifiers.includes('export') ? true : held?.exported;
    if (held && RANK[held.origin] > RANK[origin] && held.origin !== 'automatic') {
      if (exported) held.exported = true;
      return;
    }
    if (operator === '?=' && held) {
      if (exported) held.exported = true;
      return;
    }
    if (operator === '!=') return define(scope, name, await shell(await expand(value, scope), scope), origin, true, { exported });
    if (operator.startsWith(':')) return define(scope, name, await expand(value, scope), origin, false, { exported });
    if (operator === '+=' && held) {
      const added = held.recursive ? value : await expand(value, scope);
      return define(scope, name, held.value && added ? `${held.value} ${added}` : held.value || added, origin, held.recursive, { exported });
    }
    return define(scope, name, value, origin, true, { exported });
  };

  const comparison = async (text) => {
    let pair = null;
    if (text.startsWith('(') && text.endsWith(')')) {
      const parts = splitArgs(text.slice(1, -1), 2);
      if (parts.length === 2) pair = [parts[0].replace(/\s+$/, ''), parts[1].replace(/^\s+/, '')];
    } else {
      const quoted = /^("[^"]*"|'[^']*')\s+("[^"]*"|'[^']*')$/.exec(text);
      if (quoted) pair = [quoted[1].slice(1, -1), quoted[2].slice(1, -1)];
    }
    if (!pair) throw stop('invalid syntax in conditional', state.where);
    return (await expand(pair[0])) === (await expand(pair[1]));
  };

  const condition = async (word, rest) => {
    if (word === 'ifeq' || word === 'ifneq') return (await comparison(rest)) === (word === 'ifeq');
    const name = (await expand(rest)).trim();
    return Boolean(lookup(global, name)?.value) === (word === 'ifdef');
  };

  const ruleWords = async (text) => {
    const found = [];
    for (const word of words(text).map(plainName)) {
      const matched = hasGlob(word) && !word.includes('%') ? await expandGlob(ctx.fs, cwd, word) : [];
      found.push(...(matched.length ? matched : [word]));
    }
    return found;
  };

  const addRule = async (raw, at, file, line) => {
    const colon = topLevel(raw, ':');
    const bare = stripComment(raw);
    const own = topLevel(bare, ':');
    const rest = own === -1 ? '' : bare.slice(own + 1).replace(/^:/, '');
    const scoped = ASSIGNMENT.exec(rest);
    if (scoped) {
      for (const target of words(await expand(bare.slice(0, own))).map(plainName)) {
        const change = { modifiers: words(scoped[1]), name: (await expand(scoped[2])).trim(), operator: scoped[3], value: scoped[4] };
        if (target.includes('%')) patternVars.push({ target, change });
        else targetVars.set(target, [...(targetVars.get(target) ?? []), change]);
      }
      return null;
    }
    const semicolon = topLevel(raw, ';');
    const comment = topLevel(raw, '#');
    const inline = semicolon !== -1 && (comment === -1 || semicolon < comment);
    const head = inline ? raw.slice(0, semicolon) : bare;
    let needs = head.slice(colon + 1);
    if (needs.startsWith(':')) throw stop('double-colon rules are not supported', at);
    const names = words(await expand(head.slice(0, colon))).map(plainName);
    let targetPattern = null;
    const second = topLevel(needs, ':');
    if (second !== -1) {
      targetPattern = (await expand(needs.slice(0, second))).trim();
      needs = needs.slice(second + 1);
    }
    const expanded = await expand(needs);
    const bar = expanded.indexOf('|');
    const rule = { targets: names, targetPattern, needs: await ruleWords(bar === -1 ? expanded : expanded.slice(0, bar)), order: await ruleWords(bar === -1 ? '' : expanded.slice(bar + 1)), recipe: inline ? [{ text: raw.slice(semicolon + 1).replace(/^\s+/, ''), line }] : [], file, line };
    rules.push(rule);
    return rule;
  };

  const parse = async (text, file) => {
    const lines = text.split('\n').map((line) => line.replace(/\r$/, ''));
    const conditions = [];
    const active = () => conditions.at(-1)?.active ?? true;
    let rule = null;
    let inRule = false;
    let at = 0;
    while (at < lines.length) {
      const number = at + 1;
      let line = lines[at++];
      state.where = `${file}:${number}`;
      if (line.startsWith('\t') && inRule) {
        while (continued(line) && at < lines.length) line += `\n${lines[at++].replace(/^\t/, '')}`;
        if (active()) rule?.recipe.push({ text: line.slice(1), line: number });
        continue;
      }
      while (continued(line) && at < lines.length) line = `${line.slice(0, -1).replace(/\s+$/, '')} ${lines[at++].replace(/^\s+/, '')}`;
      const trimmed = stripComment(line).trim();
      const branch = /^(ifeq|ifneq|ifdef|ifndef|else|endif)(?:\s+|$|(?=\())(.*)$/.exec(trimmed);
      if (branch) {
        const [, word, rest] = branch;
        const top = conditions.at(-1);
        if (word === 'endif' || word === 'else') {
          if (!top) throw stop(`extraneous '${word}'`, state.where);
          if (word === 'endif') conditions.pop();
          else {
            const again = /^(ifeq|ifneq|ifdef|ifndef)(?:\s+|(?=\())(.*)$/.exec(rest);
            top.active = top.outer && !top.taken && (again ? await condition(again[1], again[2].trim()) : true);
            top.taken ||= top.active;
          }
        } else {
          const outer = active();
          const held = outer && (await condition(word, rest.trim()));
          conditions.push({ outer, active: held, taken: held });
        }
        continue;
      }
      const block = /^((?:(?:override|export)\s+)*)define\s+(.+?)\s*(::?=|\?=|\+=|!=|=)?$/.exec(trimmed);
      if (block) {
        const body = [];
        let depth = 1;
        while (at < lines.length) {
          if (/^\s*define\s/.test(lines[at])) depth++;
          else if (/^\s*endef\s*(#.*)?$/.test(lines[at]) && --depth === 0) break;
          body.push(lines[at++]);
        }
        if (depth) throw stop("missing 'endef', unterminated 'define'", state.where);
        at++;
        if (active()) await assign(global, (await expand(block[2])).trim(), block[3] ?? '=', body.join('\n'), 'file', words(block[1]));
        inRule = false;
        continue;
      }
      if (!active() || !trimmed) continue;
      const included = /^(-include|sinclude|include)\s+(.*)$/.exec(trimmed);
      if (included) {
        inRule = false;
        for (const name of await ruleWords(await expand(included[2]))) {
          if (await exists(name)) await read(name);
          else if (included[1] === 'include') throw stop(`${name}: No such file or directory`, state.where);
        }
        continue;
      }
      const assignment = ASSIGNMENT.exec(stripComment(line));
      if (assignment) {
        inRule = false;
        await assign(global, (await expand(assignment[2])).trim(), assignment[3], assignment[4].replace(/^\s+/, ''), 'file', words(assignment[1]));
        continue;
      }
      const exported = /^(export|unexport)(?:\s+(.*))?$/.exec(trimmed);
      if (exported) {
        inRule = false;
        const names = words(await expand(exported[2] ?? ''));
        if (!names.length) state.exportAll = exported[1] === 'export';
        for (const name of names) {
          const entry = lookup(global, name);
          if (entry) entry.exported = exported[1] === 'export';
          else define(global, name, '', 'file', false, { exported: exported[1] === 'export' });
        }
        continue;
      }
      const undefine = /^(?:override\s+)?undefine\s+(.+)$/.exec(trimmed);
      if (undefine) {
        global.table.delete((await expand(undefine[1])).trim());
        continue;
      }
      if (/^(vpath)(\s|$)/.test(trimmed)) throw stop('vpath is not supported', state.where);
      if (topLevel(stripComment(line), ':') !== -1) {
        rule = await addRule(line, state.where, file, number);
        inRule = true;
        continue;
      }
      const spread = (await expand(trimmed)).trim();
      if (!spread) continue;
      if (line.startsWith('\t')) throw stop('recipe commences before first target', state.where);
      if (topLevel(spread, ':') !== -1) {
        rule = await addRule(spread.replaceAll('$', '$$$$'), state.where, file, number);
        inRule = true;
        continue;
      }
      throw stop(`missing separator${line.startsWith('        ') ? ' (did you mean TAB instead of 8 spaces?)' : ''}`, state.where);
    }
    if (conditions.length) throw stop("missing 'endif'", `${file}:${lines.length}`);
  };

  const read = async (name) => {
    const text = name === '-' ? new TextDecoder().decode(stdinBytes(ctx.stdin)) : await ctx.fs.readFile(path(name));
    const list = lookup(global, 'MAKEFILE_LIST');
    define(global, 'MAKEFILE_LIST', list?.value ? `${list.value} ${name}` : name, 'file');
    const where = state.where;
    await parse(text, name);
    state.where = where;
  };

  const addSpecial = (kind, names) => {
    const set = special.get(kind) ?? { all: false, names: new Set() };
    if (!names.length) set.all = true;
    for (const name of names) set.names.add(name);
    special.set(kind, set);
  };

  const addPattern = (rule, targetList, needs, order) => {
    const key = `${targetList.join(' ')}:${needs.join(' ')}`;
    const held = patterns.findIndex((entry) => entry.key === key);
    if (held !== -1) patterns.splice(held, 1);
    if (rule.recipe.length) patterns.push({ key, targets: targetList, needs, order, rule });
  };

  const suffixRule = (name) => {
    const known = special.get('.SUFFIXES')?.names ?? new Set(SUFFIXES);
    if (known.has(name)) return [`%`, `%${name}`];
    for (const first of known) {
      const second = name.slice(first.length);
      if (name.startsWith(first) && known.has(second)) return [`%${second}`, `%${first}`];
    }
    return null;
  };

  const resolve = () => {
    for (; state.resolved < rules.length; state.resolved++) {
      const rule = rules[state.resolved];
      if (rule.targetPattern !== null) {
        for (const target of rule.targets) {
          const stem = stemOf(rule.targetPattern, target);
          if (stem === null) {
            output.stderr += `${rule.file}:${rule.line}: target '${target}' doesn't match the target pattern\n`;
            continue;
          }
          const fill = (list) => list.map((word) => word.replace('%', () => stem));
          addExplicit(target, { ...rule, needs: fill(rule.needs), order: fill(rule.order) }, stem);
        }
        continue;
      }
      if (rule.targets.some((target) => target.includes('%'))) {
        addPattern(rule, rule.targets, rule.needs, rule.order);
        continue;
      }
      for (const target of rule.targets) {
        if (IGNORED_TARGETS.has(target)) continue;
        if (target === '.PHONY' || target === '.SILENT' || target === '.IGNORE' || target === '.ONESHELL' || target === '.DELETE_ON_ERROR' || target === '.EXPORT_ALL_VARIABLES') {
          addSpecial(target, rule.needs);
          continue;
        }
        if (target === '.SUFFIXES') {
          if (!rule.needs.length) special.set(target, { all: false, names: new Set() });
          else special.set(target, { all: false, names: new Set([...(special.get(target)?.names ?? SUFFIXES), ...rule.needs]) });
          continue;
        }
        const suffixes = target.startsWith('.') && !target.includes('/') && !rule.needs.length && rule.recipe.length ? suffixRule(target) : null;
        if (suffixes) addPattern(rule, [suffixes[0]], [suffixes[1]], []);
        else addExplicit(target, rule, null);
      }
    }
  };

  const addExplicit = (target, rule, stem) => {
    const entry = targets.get(target) ?? { needs: [], order: [], recipe: null, stem: null };
    targets.set(target, entry);
    if (stem !== null) entry.stem = stem;
    if (rule.recipe.length) {
      if (entry.recipe && entry.recipe !== rule && entry.recipe.recipe !== rule.recipe) output.stderr += `${rule.file}:${rule.line}: warning: overriding recipe for target '${target}'\n`;
      entry.recipe = rule;
      entry.needs = [...rule.needs, ...entry.needs];
    } else entry.needs.push(...rule.needs);
    entry.order.push(...rule.order);
    if (state.firstGoal === null && (!target.startsWith('.') || target.includes('/'))) state.firstGoal = target;
  };

  const implicit = async (name, used = new Set()) => {
    const found = [];
    for (const pattern of patterns) {
      if (used.has(pattern)) continue;
      for (const target of pattern.targets) {
        const inDirectory = !target.includes('/') && name.includes('/');
        const stem = stemOf(target, inDirectory ? filePart(name) : name);
        if (!stem) continue;
        const prefix = inDirectory ? dirPart(name) : '';
        const fill = (list) => list.map((word) => (word.includes('%') ? prefix + word.replace('%', () => stem) : word));
        found.push({ pattern, needs: fill(pattern.needs), order: fill(pattern.order), stem: prefix + stem, length: stem.length, rule: pattern.rule });
      }
    }
    found.sort((left, right) => left.length - right.length);
    const ready = async (need) => targets.has(need) || (await exists(need));
    for (const candidate of found) {
      let all = true;
      for (const need of candidate.needs) all &&= await ready(need);
      if (all) return candidate;
    }
    if (used.size > 6) return null;
    for (const candidate of found) {
      let all = true;
      for (const need of candidate.needs) all &&= (await ready(need)) || Boolean(await implicit(need, new Set([...used, candidate.pattern])));
      if (all) return candidate;
    }
    return null;
  };

  const scopeFor = async (name, parent) => {
    const changes = [...patternVars.filter(({ target }) => stemOf(target, name) !== null).map(({ change }) => change), ...(targetVars.get(name) ?? [])];
    if (!changes.length) return parent;
    const scope = scopeOf(parent);
    for (const change of changes) await assign(scope, change.name, change.operator, change.value, 'file', change.modifiers);
    return scope;
  };

  const childEnv = async (scope) => {
    const env = {};
    for (const [name, value] of Object.entries(ctx.exportedEnv ?? {})) if (!HIDDEN.test(name)) env[name] = value;
    const seen = new Set();
    for (let at = scope; at; at = at.parent) {
      for (const [name, entry] of at.table) {
        if (seen.has(name)) continue;
        seen.add(name);
        if (!IDENTIFIER.test(name) || HIDDEN.test(name)) continue;
        if (entry.exported === false) delete env[name];
        else if (entry.exported || entry.origin === 'command line' || entry.origin.startsWith('environment') || Object.hasOwn(env, name) || (state.exportAll && entry.origin === 'file')) {
          if (!entry.busy) env[name] = await valueOf(name, scope);
        }
      }
    }
    env.MAKEFLAGS = settings.makeflags;
    env.MAKELEVEL = String(level + 1);
    return env;
  };

  const execute = async (command, scope) => {
    const env = await childEnv(scope);
    const names = Object.keys(env).filter((name) => IDENTIFIER.test(name));
    return ctx.exec(`export ${names.join(' ')}; ${command}`, { cwd, env, replaceEnv: true, stdin: ctx.stdin, signal: ctx.signal });
  };

  const recipeLines = async (rule, scope) => {
    const lines = [];
    for (const { text, line } of rule.recipe) {
      state.where = `${rule.file}:${line}`;
      const recurses = /\$[({]MAKE[)}]/.test(text);
      const expanded = await expand(text, scope);
      let held = '';
      for (const part of expanded.split('\n')) {
        held = held ? `${held}\n${part}` : part;
        if (continued(part)) continue;
        lines.push({ text: held, line, recurses });
        held = '';
      }
      if (held) lines.push({ text: held, line, recurses });
    }
    return lines;
  };

  const command = (entry) => {
    const [, prefix, rest] = /^([@+\-\s]*)([\s\S]*)$/.exec(entry.text);
    return { ...entry, text: rest, quiet: prefix.includes('@'), tolerant: prefix.includes('-'), forced: prefix.includes('+') || entry.recurses };
  };

  const runRecipe = async (name, rule, scope) => {
    let lines = (await recipeLines(rule, scope)).map(command);
    if (listed('.ONESHELL', name) || special.has('.ONESHELL')) {
      if (lines.length) lines = [{ ...lines[0], text: [lines[0].text, ...lines.slice(1).map((entry) => entry.text)].join('\n') }];
    }
    const before = await mtime(name);
    for (const entry of lines) {
      if (!entry.text.trim()) continue;
      if (ctx.signal?.aborted) throw stop('interrupted', '');
      if (flags.question && !entry.forced) {
        state.outdated = true;
        return;
      }
      state.ran++;
      const quiet = entry.quiet || flags.silent || listed('.SILENT', name);
      if (flags.dry || !quiet) output.stdout += `${entry.text}\n`;
      if (flags.dry && !entry.forced) continue;
      const run = await execute(entry.text, scope);
      output.stdout += run.stdout;
      output.stderr += run.stderr;
      if (!run.exitCode) continue;
      const report = `[${rule.file}:${entry.line}: ${name}] Error ${run.exitCode}`;
      if (entry.tolerant || flags.ignore || listed('.IGNORE', name)) {
        output.stderr += `${prog}: ${report} (ignored)\n`;
        continue;
      }
      output.stderr += `${prog}: *** ${report}\n`;
      if (special.has('.DELETE_ON_ERROR') && !listed('.PHONY', name) && (await mtime(name)) !== before && (await exists(name))) {
        output.stderr += `${prog}: *** Deleting file '${name}'\n`;
        await ctx.fs.rm(path(name), {});
      }
      throw Object.assign(new Error('recipe failed'), { recipe: true });
    }
  };

  const build = async (name, neededBy, parent, stack) => {
    if (done.has(name)) return done.get(name);
    if (stack.has(name)) {
      output.stderr += `${prog}: Circular ${neededBy} <- ${name} dependency dropped.\n`;
      return null;
    }
    const phony = Boolean(special.get('.PHONY')?.names.has(name));
    const entry = targets.get(name);
    let rule = entry?.recipe ?? null;
    let needs = [...(entry?.needs ?? [])];
    let order = [...(entry?.order ?? [])];
    let stem = entry?.stem ?? null;
    if (!rule && !phony) {
      const found = await implicit(name);
      if (found) {
        rule = found.rule;
        needs = [...found.needs, ...needs];
        order = [...found.order, ...order];
        stem = found.stem;
      }
    }
    if (!rule && !entry && !phony) {
      if (targets.get('.DEFAULT')?.recipe) rule = targets.get('.DEFAULT').recipe;
      else {
        const time = await mtime(name);
        if (time !== null) {
          const result = { time, rebuilt: false, recipe: false };
          done.set(name, result);
          return result;
        }
        const message = `No rule to make target '${name}'${neededBy ? `, needed by '${neededBy}'` : ''}`;
        if (!flags.keep) throw stop(message, '');
        output.stderr += `${prog}: *** ${message}.\n`;
        state.failed = true;
        const result = { failed: true, own: true };
        done.set(name, result);
        return result;
      }
    }
    const scope = await scopeFor(name, parent);
    stack.add(name);
    const results = [];
    let failed = false;
    for (const [list, ordered] of [[needs, false], [order, true]]) {
      for (const need of list) {
        const result = await build(need, name, scope, stack);
        if (!result) continue;
        if (result.failed) failed = true;
        else if (!ordered) results.push([need, result]);
      }
    }
    stack.delete(name);
    let outcome;
    if (failed) outcome = { failed: true };
    else {
      const before = phony ? null : await mtime(name);
      const newer = results.filter(([, result]) => (result.rebuilt && (result.time === null || flags.dry || flags.question)) || (before !== null && result.time > before)).map(([need]) => need);
      const needed = flags.always || phony || before === null || newer.length > 0;
      if (!needed) outcome = { time: before, rebuilt: false, recipe: Boolean(rule) };
      else if (!rule) outcome = { time: before, rebuilt: before === null, recipe: false };
      else {
        const local = scopeOf(scope);
        const all = results.map(([need]) => need);
        const known = stem ?? (suffixOf(name) && (special.get('.SUFFIXES')?.names ?? new Set(SUFFIXES)).has(suffixOf(name)) ? name.slice(0, -suffixOf(name).length) : '');
        const automatic = { '@': name, '<': needs[0] ?? '', '^': unique(all).join(' '), '+': all.join(' '), '?': unique(before === null || flags.always ? all : newer).join(' '), '*': known, '|': unique(order).join(' '), '%': '' };
        for (const [key, value] of Object.entries(automatic)) {
          define(local, key, value, 'automatic');
          define(local, `${key}D`, words(value).map((word) => dirPart(word).replace(/(.)\/$/, '$1')).join(' '), 'automatic');
          define(local, `${key}F`, words(value).map(filePart).join(' '), 'automatic');
        }
        const ran = state.ran;
        try {
          await runRecipe(name, rule, local);
          const after = phony ? null : await mtime(name);
          outcome = { time: after, rebuilt: state.ran > ran || state.outdated || before === null, recipe: true };
        } catch (error) {
          if (!error.recipe || !flags.keep) throw error;
          state.failed = true;
          outcome = { failed: true, own: true };
        }
      }
    }
    done.set(name, outcome);
    return outcome;
  };

  const seed = () => {
    for (const [name, value] of Object.entries(DEFAULTS)) define(global, name, value, 'default', value.includes('$'));
    for (const [name, value] of Object.entries(ctx.exportedEnv ?? {})) if (!HIDDEN.test(name)) define(global, name, value, flags.envWins ? 'environment override' : 'environment');
    define(global, 'CURDIR', cwd, 'file');
    define(global, 'MAKELEVEL', String(level), 'environment');
    define(global, 'MAKEFLAGS', settings.makeflags, 'file');
    define(global, 'MAKECMDGOALS', settings.goals.join(' '), 'default');
    define(global, 'MAKEFILE_LIST', '', 'file');
    for (const [name, value] of settings.variables) define(global, name, value, 'command line', true);
  };

  const run = async (files) => {
    seed();
    for (const file of files) await read(file);
    resolve();
    state.where = '';
    if (special.has('.EXPORT_ALL_VARIABLES')) state.exportAll = true;
    let goals = settings.goals.map(plainName);
    if (!goals.length) {
      const chosen = (await valueOf('.DEFAULT_GOAL', global)).trim() || state.firstGoal;
      if (!chosen) throw stop(files.length ? 'No targets' : 'No targets specified and no makefile found', '');
      goals = [chosen];
    }
    for (const goal of goals) {
      const ran = state.ran;
      const outdated = state.outdated;
      const result = await build(goal, '', global, new Set());
      if (result?.failed) {
        if (!result.own) output.stderr += `${prog}: Target '${goal}' not remade because of errors.\n`;
        state.failed = true;
      } else if (result && state.ran === ran && state.outdated === outdated && !flags.silent && !flags.question) {
        const real = result.recipe && !special.get('.PHONY')?.names.has(goal);
        output.stdout += real ? `${prog}: '${goal}' is up to date.\n` : `${prog}: Nothing to be done for '${goal}'.\n`;
      }
    }
    if (state.failed) return 2;
    return flags.question && state.outdated ? 1 : 0;
  };

  return { run, output, prog };
};

const escapeFlag = (text) => text.replace(/[\\ ]/g, '\\$&');

const fromMakeflags = (text) => {
  const parts = (text.match(/(?:\\.|[^\\ ])+/g) ?? []).map((part) => part.replace(/\\(.)/g, '$1'));
  const found = [];
  for (const part of parts) {
    if (part === '--') continue;
    if (part.includes('=')) found.push(part);
    else if (!part.startsWith('-')) found.push(`-${part}`);
    else found.push(part);
  }
  return found;
};

export const makeCommand = async (args, ctx) => {
  const flags = {};
  const variables = new Map();
  const goals = [];
  const files = [];
  let directory = ctx.cwd;
  let moved = false;
  let printDirectory = true;
  const level = Number(ctx.exportedEnv?.MAKELEVEL ?? ctx.env.get('MAKELEVEL') ?? 0) || 0;
  const prog = level ? `make[${level}]` : 'make';
  const refuse = (text, code = 2) => ({ stdout: '', stderr: `${prog}: ${text}\n`, exitCode: code });
  const queue = [...fromMakeflags(ctx.exportedEnv?.MAKEFLAGS ?? ctx.env.get('MAKEFLAGS') ?? ''), ...args];
  while (queue.length) {
    const arg = queue.shift();
    if (arg === '--') continue;
    if (arg === '--help' || arg === '-h') return { stdout: USAGE, stderr: '', exitCode: 0 };
    if (arg.startsWith('--')) {
      const [long, ...rest] = arg.slice(2).split('=');
      const value = () => (rest.length ? rest.join('=') : queue.shift());
      if (long === 'file' || long === 'makefile') files.push(value());
      else if (long === 'directory') queue.unshift('-C', value());
      else if (long === 'no-print-directory') printDirectory = false;
      else if (long === 'jobs' || long === 'no-silent') continue;
      else if (LONG_FLAGS[long]) flags[FLAG_LETTERS[LONG_FLAGS[long]]] = true;
      else return refuse(`unrecognized option '${arg}'`);
    } else if (arg.startsWith('-') && arg.length > 1) {
      for (let at = 1; at < arg.length; at++) {
        const letter = arg[at];
        if (letter === 'f' || letter === 'C' || letter === 'I' || letter === 'o' || letter === 'W') {
          const value = arg.slice(at + 1) || queue.shift();
          if (value === undefined) return refuse(`option requires an argument -- '${letter}'`);
          if (letter === 'f') files.push(value);
          if (letter === 'C') {
            directory = posix.resolve(directory, value);
            moved = true;
            if (!(await ctx.fs.stat(directory).catch(() => null))?.isDirectory) return refuse(`*** ${value}: No such file or directory.  Stop.`);
          }
          break;
        }
        if (letter === 'j' || letter === 'l') {
          if (!arg.slice(at + 1) && /^\d+(\.\d+)?$/.test(queue[0] ?? '')) queue.shift();
          break;
        }
        if (!FLAG_LETTERS[letter]) return refuse(`invalid option -- '${letter}'`);
        flags[FLAG_LETTERS[letter]] = true;
      }
    } else if (/^[^=\s]+=/.test(arg)) {
      const equals = arg.indexOf('=');
      variables.set(arg.slice(0, equals).replace(/:+$/, ''), arg.slice(equals + 1));
    } else goals.push(arg);
  }
  const letters = Object.entries(FLAG_LETTERS).filter(([letter, key]) => flags[key] && letter !== 'R').map(([letter]) => letter).join('');
  const assignments = [...variables].map(([name, value]) => escapeFlag(`${name}=${value}`));
  const makeflags = [letters, ...(assignments.length ? ['--', ...assignments] : [])].filter(Boolean).join(' ');
  if (!files.length) {
    for (const name of MAKEFILES) {
      if (await ctx.fs.exists(posix.resolve(directory, name))) {
        files.push(name);
        break;
      }
    }
  }
  for (const file of files) {
    if (file !== '-' && !(await ctx.fs.exists(posix.resolve(directory, file)))) return { stdout: '', stderr: `${prog}: ${file}: No such file or directory\n${prog}: *** No rule to make target '${file}'.  Stop.\n`, exitCode: 2 };
  }
  if (!files.length && !goals.length) return refuse('*** No targets specified and no makefile found.  Stop.');
  const make = createMake(ctx, { flags, level, cwd: directory, variables, goals, makeflags });
  const announce = printDirectory && !flags.silent && (level > 0 || moved || flags.directories);
  let exitCode;
  try {
    exitCode = await make.run(files);
  } catch (error) {
    if (error.make) make.output.stderr += `${error.at ? `${error.at}: ` : `${make.prog}: `}*** ${error.message}.  Stop.\n`;
    else if (!error.recipe) throw error;
    exitCode = 2;
  }
  const { stdout, stderr } = make.output;
  return { stdout: announce ? `${prog}: Entering directory '${directory}'\n${stdout}${prog}: Leaving directory '${directory}'\n` : stdout, stderr, exitCode };
};
