import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const KEPT = new Set(['$', '$m', '$aio', '$t', '$self']);
const NAMED = /^import \{([^}]*)\} from (["'])(\.[^"']+)\2;$/gm;
const STAR = /^import \* as ([\w$]+) from (["'])(\.[^"']+)\2;$/gm;

const exportedNames = (source) => {
  const names = new Set();
  for (const found of source.matchAll(/^export (?:async )?(?:function\*?|class) ([\w$]+)/gm)) names.add(found[1]);
  for (const found of source.matchAll(/^export (?:let|const) ([^=;\n{[]+)[=;]/gm)) for (const name of found[1].split(',')) names.add(name.trim());
  for (const found of source.matchAll(/^export \{([^}]*)\}/gm))
    for (const item of found[1].split(',')) {
      const name = item.trim().split(/\s+as\s+/).pop();
      if (name) names.add(name);
    }
  return names;
};

const rebindable = (source, path, cyclic) => {
  const locals = [];
  const fixed = cyclic.get(path) ?? new Set();
  const later = [];
  const bind = (local, specifier) => {
    if (KEPT.has(local)) return false;
    locals.push(local);
    if (fixed.has(resolve(dirname(path), specifier))) return false;
    later.push(`let ${local} = ${local}$in;`);
    return true;
  };
  let out = source.replace(NAMED, (whole, list, quote, specifier) => {
    const items = list
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => {
        const [name, local = name] = item.split(/\s+as\s+/);
        return bind(local, specifier) ? `${name} as ${local}$in` : name === local ? name : `${name} as ${local}`;
      });
    return `import { ${items.join(', ')} } from ${quote}${specifier}${quote};`;
  });
  out = out.replace(STAR, (whole, local, quote, specifier) => (bind(local, specifier) ? `import * as ${local}$in from ${quote}${specifier}${quote};` : whole));
  return { out, locals, later };
};

const aliases = (source) => {
  const out = {};
  for (const found of source.matchAll(/^export \{([^}]*)\};/gm))
    for (const item of found[1].split(',')) {
      const [local, name = local] = item.trim().split(/\s+as\s+/);
      if (name !== local) out[name] = local;
    }
  return out;
};

const PATCH = (renamed) => `
export function $patch($name, $value) {
  const $renamed = ${JSON.stringify(renamed)};
  if (Object.hasOwn($renamed, $name)) $name = $renamed[$name];
  if (!/^[A-Za-z_$][\\w$]*$/.test($name)) return false;
  try {
    eval($name);
    eval($name + ' = $value');
  } catch {
    return false;
  }
  return true;
}
`;

export const install = ({ translated, files, runtime, cycles }) => {
  const cyclic = new Map();
  for (const group of cycles) for (const path of group) cyclic.set(path, new Set(group.filter((other) => other !== path)));
  registerHooks({
    load(url, context, nextLoad) {
      const result = nextLoad(url, context);
      if (!url.startsWith('file:')) return result;
      const path = fileURLToPath(url);
      const isTranslated = translated.some((prefix) => path.startsWith(prefix));
      if (!isTranslated && !runtime.some((prefix) => path.startsWith(prefix))) return result;
      let source = String(result.source).replace(/^export const /gm, 'export let ');
      if (isTranslated) {
        const { out, locals, later } = rebindable(source, path, cyclic);
        const exported = exportedNames(out);
        const extra = [...new Set(locals)].filter((name) => !exported.has(name));
        const lines = out.split('\n');
        let after = 0;
        lines.forEach((line, i) => {
          if (line.startsWith('import ')) after = i + 1;
        });
        lines.splice(after, 0, ...later);
        source = lines.join('\n') + (extra.length ? `\nexport { ${extra.join(', ')} };\n` : '');
        if (path.startsWith(files.from)) source = source.replaceAll('"/opt/freefall/freefall/', JSON.stringify(files.to).slice(0, -1));
        if (path.startsWith(files.from)) source += `\nexport const __file__ = ${JSON.stringify(files.to + path.slice(files.from.length).replace(/\.js$/, '.py'))};\n`;
      }
      const renamed = aliases(source);
      const locals = Object.values(renamed);
      if (locals.length) source = source.replace(new RegExp(`^const (${locals.join('|')}) =`, 'gm'), 'let $1 =');
      return { ...result, format: 'module', source: source + PATCH(renamed), shortCircuit: true };
    },
  });
};

export const fileUrl = (path) => pathToFileURL(path).href;
