import { readFileSync } from './shims/fs.js';
import { posix } from 'gm-lib';
import { functionSources } from './shell-jobs.js';

const HOME = '/workspace';
const INTERACTIVE_FLAGS = /\$\{-\}|\$-/g;
const SOURCES_BASHRC = /(^|[;&|({]|\bthen\b|\bdo\b|\belse\b)([ \t]*)(?:\.|source)[ \t]+(["']?)(?:~|\$HOME|\$\{HOME\})\/\.bashrc\3(?=[ \t]*(?:$|[;&|)}]))/gm;
const SOURCE_COMMANDS = new Set(['.', 'source']);
const SOURCE_DEPTH = 4;

const read = (path) => {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
};

const wordText = (word) => {
  const text = (part) => {
    if (part.type === 'Literal' || part.type === 'SingleQuoted') return part.value;
    if (part.type === 'DoubleQuoted') return part.parts.map(text).join('');
    if (part.type === 'TildeExpansion' && !part.user) return HOME;
    if (part.type === 'ParameterExpansion' && part.parameter === 'HOME') return HOME;
    return '\0';
  };
  const out = word?.parts?.map(text).join('') ?? '\0';
  return out.includes('\0') ? null : out;
};

const sourcedPaths = (node, cwd, found) => {
  if (Array.isArray(node)) for (const item of node) sourcedPaths(item, cwd, found);
  else if (node !== null && typeof node === 'object') {
    for (const value of Object.values(node)) sourcedPaths(value, cwd, found);
    if (node.type !== 'SimpleCommand' || !SOURCE_COMMANDS.has(wordText(node.name))) return found;
    const path = wordText(node.args?.[0]);
    if (path !== null) found.push(posix.resolve(cwd, path));
  }
  return found;
};

export const createCarried = (parse) => {
  const sources = new Map();
  let names = [];
  const collect = (ast, cwd, depth = SOURCE_DEPTH) => {
    for (const [name, source] of functionSources(ast, [])) sources.set(name, source);
    if (depth === 0) return;
    for (const path of sourcedPaths(ast, cwd, [])) {
      const statements = parse(read(path) ?? '');
      if (statements) collect(statements, cwd, depth - 1);
    }
  };
  return {
    collect,
    keep(listing) {
      names = [...listing.matchAll(/^declare -f (.+)$/gm)].map((found) => found[1]);
    },
    prelude: () => ['shopt -s expand_aliases', ...names.map((name) => sources.get(name)).filter(Boolean)].map((line) => `${line}\n`).join(''),
  };
};

const wrapped = (name, text) => `${name}() {\nlocal PS1='$ '\n${text.replace(INTERACTIVE_FLAGS, 'himBH')}\n:\n}`;

export const rcScript = (parse, directory = HOME) => {
  const errors = [];
  const contentOf = (name) => {
    const text = read(posix.join(directory, name));
    if (text === null || parse(text) !== null) return text;
    errors.push(`bash: ~/${name}: syntax error, so it was not loaded\n`);
    return null;
  };
  const profile = contentOf('.profile');
  const bashrc = contentOf('.bashrc');
  const script = [];
  let sourced = false;
  if (bashrc !== null) script.push(wrapped('__thebird_bashrc', bashrc));
  if (profile !== null) {
    const body = bashrc === null ? profile : profile.replace(SOURCES_BASHRC, (_, lead, space) => {
      sourced = true;
      return `${lead}${space}__thebird_bashrc`;
    });
    script.push(wrapped('__thebird_profile', body), '__thebird_profile');
  }
  if (bashrc !== null && !sourced) script.push('__thebird_bashrc');
  if (script.length) script.push('unset -f __thebird_bashrc __thebird_profile 2>/dev/null');
  return { script: script.join('\n'), errors: errors.join('') };
};
