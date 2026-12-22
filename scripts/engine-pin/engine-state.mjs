const NAME = '[\\w$]+';
const pattern = (source) => new RegExp(source.replaceAll('#', NAME), 'g');

const COPIES = pattern('(#)\\.arrays=(#)\\(\\1\\.arrays\\),[^;]*?\\1\\.fdAliases=(#)\\(\\1\\.fdAliases\\),');

const HELPERS = ({ arrays, aliases, builtins }) => `
const __thebirdNameSets = ["exportedVars", "readonlyVars", "associativeArrays", "namerefs", "boundNamerefs", "invalidNamerefs", "integerVars", "lowercaseVars", "uppercaseVars", "declaredVars", "inputFds", "deviceFds", "closedStandardFds"];
const __thebirdTables = ["functions", "hashTable", "completionSpecs", "fileDescriptors"];
const __thebirdPlain = ["__thebirdHits", "nextFd", "previousDir", "startTime", "lastArg", "defaultCompletionSpec", "emptyCompletionSpec"];
const __thebirdOwnNames = new Set(["SHELLOPTS", "BASHOPTS"]);
const __thebirdCopied = (from) => {
  const kept = {};
  for (const name of __thebirdNameSets) if (from[name]) kept[name] = new Set(from[name]);
  for (const name of __thebirdTables) if (from[name]) kept[name] = new Map(from[name]);
  for (const name of __thebirdPlain) if (from[name] !== undefined) kept[name] = from[name];
  if (from.options) kept.options = { ...from.options };
  if (from.shoptOptions) kept.shoptOptions = { ...from.shoptOptions };
  if (from.directoryStack) kept.directoryStack = [...from.directoryStack];
  if (from.arrays) kept.arrays = ${arrays}(from.arrays);
  if (from.fdAliases) kept.fdAliases = ${aliases}(from.fdAliases);
  return kept;
};
const __thebirdKept = (state) => ({ ...__thebirdCopied(state), env: new Map([...state.env].filter(([name]) => !name.startsWith("__thebird_trap_") && !name.startsWith("__thebird_outer_trap_"))) });
const __thebirdHashed = (state, name, path) => {
  if (name.startsWith("__thebird_") || ${builtins}.has(name)) return;
  const table = (state.hashTable ??= new Map());
  const hits = (state.__thebirdHits ??= new Map());
  hits.set(name, table.get(name) === path ? (hits.get(name) ?? 0) + 1 : 1);
  table.set(name, path);
};
const __thebirdRestored = (options, env) => {
  const kept = options.shell?.kept;
  if (!kept) return {};
  const given = options.env ?? {};
  for (const name of [...env.keys()]) if (!kept.env.has(name) && !Object.hasOwn(given, name) && !__thebirdOwnNames.has(name)) env.delete(name);
  for (const [name, value] of kept.env) if (!Object.hasOwn(given, name)) env.set(name, value);
  const copied = __thebirdCopied(kept);
  const exported = new Set(kept.exportedVars);
  for (const name of Object.keys(given)) if (!kept.env.has(name) && /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) exported.add(name);
  return { ...copied, exportedVars: exported };
};
`;

const BUILTINS = pattern('if\\(#!=="__just_bash_tee_restore"&&!(#)\\.has\\(#\\)\\)');

const PATCHES = [
  ['stopped script', 1, pattern('(catch\\((#)\\)\\{)(if\\(\\2 instanceof #\\)throw \\2\\.prependOutput\\((#)\\.stdout,\\4\\.stderr\\),\\2;if\\(\\2 instanceof #\\)return \\4\\.append\\("stdout",)'), (_, start, error, after) => `${start}this.ctx.state.__thebirdStop=${error}?.name;${after}`],
  ['hashed commands', 2, pattern('\\((#)\\.state\\.hashTable\\|\\|\\(\\1\\.state\\.hashTable=new Map\\),\\1\\.state\\.hashTable\\.set\\((#),(#(?:\\.path)?)\\)\\)'), (_, ctx, name, path) => `(__thebirdHashed(${ctx}.state,${name},${path}))`],
  ['hash listing', 1, pattern('for\\(let\\[,(#)\\]of (#)\\.state\\.hashTable\\)(#)\\+=`   1\\t\\$\\{\\1\\}\\n`'), (_, path, ctx, text) => `for(let[__thebirdName,${path}]of ${ctx}.state.hashTable)${text}+=String(${ctx}.state.__thebirdHits?.get(__thebirdName)??0).padStart(4)+"\\t"+${path}+"\\n"`],
  ['restored shell state', 1, pattern('(\\.\\.\\.__thebirdIds\\((#),(#)\\))\\}'), (_, ids, options, env) => `${ids},...__thebirdRestored(${options},${env})}`],
  ['shell state of a command', 1, pattern('(,xpgEcho:(#)\\.state\\.shoptOptions\\.xpg_echo)'), (_, before, ctx) => `${before},shellState:()=>__thebirdKept(${ctx}.state)`],
];

export const shellState = (text) => {
  const found = [...text.matchAll(COPIES)];
  if (found.length !== 1) throw new Error(`just-bash: expected 1 state copy, found ${found.length}; review the shell state patch before vendoring this version`);
  const [, , arrays, aliases] = found[0];
  const [, builtins] = BUILTINS.exec(text) ?? [];
  if (!builtins) throw new Error('just-bash: no builtin names found; review the shell state patch before vendoring this version');
  return HELPERS({ arrays, aliases, builtins }) + PATCHES.reduce((patched, [what, expected, site, replace]) => {
    const count = [...patched.matchAll(site)].length;
    if (count !== expected) throw new Error(`just-bash: expected ${expected} ${what}, found ${count}; review the shell state patch before vendoring this version`);
    return patched.replace(site, replace);
  }, text);
};
