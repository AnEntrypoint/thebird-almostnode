const NAME = '[\\w$]+';
const pattern = (source) => new RegExp(source.replaceAll('#', NAME), 'g');

const globbed = async (glob, given) => {
  const plain = (text) => text.replace(/\0QUOTE_(?:START|END)\0/g, '').replace(/\\([^]|$)/g, '$1');
  const magic = (text) => {
    for (let at = 0; at < text.length; at++) {
      if (text[at] === '\\') at++;
      else if (text[at] === '*' || text[at] === '?' || (text[at] === '[' && text.indexOf(']', at + 2) !== -1)) return true;
      else if (glob.extglob && '@+!'.includes(text[at]) && text[at + 1] === '(') return true;
    }
    return false;
  };
  const absent = (error) => {
    if (!/^E[A-Z]+\b/.test(error?.code ?? error?.message ?? '')) throw error;
    return null;
  };
  const placed = (path) => glob.fs.resolvePath(glob.cwd, path || '.');
  const isFolder = async (path) => (await glob.fs.stat(placed(path)).catch(absent))?.isDirectory === true;
  const listed = async (path, text) => {
    glob.checkOpsLimit();
    const entries = await glob.fs.readdirWithFileTypes(placed(path)).catch(absent);
    const hidden = glob.dotglob || glob.hasGlobignore || /^\\?\./.test(text) || (glob.extglob && /^[@*+?]\(/.test(text) && /[(|]\\?\./.test(text));
    return entries && entries.filter(({ name }) => name !== '.' && name !== '..' && (hidden || !name.startsWith('.')));
  };
  const parts = Array.from(given.matchAll(/([^/]*)(\/*)/g), ([whole, text, gap]) => ({ whole, text, gap })).filter(({ whole }) => whole);
  let paths = [''];
  for (let at = 0; at < parts.length && paths.length; at++) {
    const { text } = parts[at];
    const found = [];
    if (glob.globstar && text === '**') {
      while (parts[at + 1]?.text === '**') at++;
      const { gap } = parts[at];
      const last = at === parts.length - 1;
      const descend = async (path) => {
        const entries = await listed(path, text);
        for (const { name, isDirectory, isSymbolicLink } of entries ?? []) {
          if ((last && !gap) || isDirectory || (last && isSymbolicLink && (await isFolder(path + name)))) found.push(path + name + gap);
          if (isDirectory) await descend(`${path}${name}/`);
        }
        return entries !== null;
      };
      for (const path of paths) if ((await descend(path)) && (path || !last)) found.push(path);
    } else {
      const { gap } = parts[at];
      const last = at === parts.length - 1;
      const special = text && magic(text);
      const literal = special ? null : plain(text);
      for (const path of paths) {
        if (!special) {
          const next = path + literal;
          if (!last || (gap ? await isFolder(next) : await glob.fs.lstat(placed(next)).catch(absent))) found.push(next + gap);
          continue;
        }
        for (const { name, isDirectory, isSymbolicLink } of (await listed(path, text)) ?? []) {
          if (!glob.matchPattern(name, text.replace(/\*\*+/g, '*'))) continue;
          if (!gap || isDirectory || (isSymbolicLink && (await isFolder(path + name)))) found.push(path + name + gap);
        }
      }
    }
    paths = found;
  }
  return [...new Set(paths)].sort();
};

const PATCHES = [
  ['tilde word', 1, pattern('(function #\\((#),(#),(#)\\)\\{let (#)=\\4\\+1;for\\(;\\5<\\3\\.length&&/\\[a-zA-Z0-9_)-\\]'), (_, before) => `${before}+-]`],
  ['tilde value', 1, pattern('(#)\\.user==="root"\\?"/root":`~\\$\\{\\1\\.user\\}`'), (_, node) => `__thebirdTilde(t,${node}.user)`],
  ['completion pattern', 1, pattern('(if\\(#==="-v"\\)(#)\\.push\\("variable"\\)[^]*?if\\((#)\\+\\+,\\3>=(#)\\.length\\)return #\\(`compgen: -G: option requires an argument\\n`,2\\))(\\})'), (_, before, actions, at, args, after) => `${before};${actions}.push({glob:${args}[${at}]})${after}`],
  ['completion names', 1, pattern('(for\\(let (#) of #\\))(if\\(\\2==="variable"\\)\\{let #=#\\((#),#,#\\(\\)\\);(#)\\(#\\)\\})'), (_, loop, action, first, ctx, add) => `${loop}if(${action}.glob!==undefined)${add}(await EXPANDER(${ctx}).expand(${action}.glob));else ${first}`],
  ['completion status', 1, pattern('(if\\(#\\.length===0)&&#!==null(\\)return #\\(#,"",1\\);let #=new #\\(#\\.limits\\.maxOutputSize,"compgen"\\))'), (_, before, after) => `${before}${after}`],
  ['path expansion', 1, pattern('async expand\\((#)\\)\\{if\\(this\\.globstar\\)[^]*?(?=matchPattern\\(#,#\\)\\{)'), (_, given) => `async expand(${given}){return this.filterGlobignore(await __thebirdGlob(this,${given}))}`],
  ['name pattern', 1, pattern('(let (#)=this\\.patternToRegexStr\\(#\\),#=#\\(`\\^\\$\\{\\2\\}\\$`)(\\);if\\(this\\.segmentRegexCache)'), (_, before, source, after) => `${before},this.nocaseglob?"is":"s"${after}`],
  ['glob options', 1, pattern('this\\.extglob=(#)\\.extglob\\?\\?!1'), (match, options) => `${match},this.nocaseglob=${options}.nocaseglob`],
  ['glob settings', 3, pattern('\\{globstar:(#)\\.state\\.shoptOptions\\.globstar,'), (match, ctx) => `${match}nocaseglob:${ctx}.state.shoptOptions.nocaseglob,`],
];

const EXPANDER = pattern('function (#)\\((#)\\)\\{return new #\\(\\2\\.fs,\\2\\.state\\.cwd');
const expanderOf = (text) => {
  const [, name] = EXPANDER.exec(text) ?? [];
  if (!name) throw new Error('just-bash: no path expander found; review the path expansion patch before vendoring this version');
  return name;
};

const TILDE = `const __thebirdHomes = new Map([["root", "/root"], ["daemon", "/usr/sbin"], ["nobody", "/nonexistent"], ["user", "/workspace"]]);
const __thebirdTilde = (ctx, name) => (name === "+" ? ctx.state.env.get("PWD") : name === "-" ? ctx.state.env.get("OLDPWD") : __thebirdHomes.get(name)) ?? "~" + name;`;

export const globPaths = (text) => `${TILDE}\nconst __thebirdGlob = ${globbed};\n${PATCHES.reduce((patched, [what, expected, site, replace]) => {
  const found = [...patched.matchAll(site)].length;
  if (found !== expected) throw new Error(`just-bash: expected ${expected} ${what}, found ${found}; review the path expansion patch before vendoring this version`);
  return patched.replace(site, replace);
}, text).replace('EXPANDER(', `${expanderOf(text)}(`)}`;
