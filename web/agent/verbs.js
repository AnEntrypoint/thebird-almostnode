import { mkdirp, resolvePath } from './tools.js';

const SKIP_DIRS = new Set(['node_modules', '.git', '.thebird']);
const MAX_FILE_BYTES = 1000000;
const quote = (text) => `'${String(text).replace(/'/g, `'\\''`)}'`;

const globRegex = (pattern) => {
  let source = '';
  for (let index = 0; index < pattern.length; index++) {
    const char = pattern[index];
    if (char === '*' && pattern[index + 1] === '*') {
      index += pattern[index + 2] === '/' ? 2 : 1;
      source += pattern[index + 1] === undefined ? '.*' : '(?:.*/)?';
    } else if (char === '*') source += '[^/]*';
    else if (char === '?') source += '[^/]';
    else if (char === '{') source += '(?:';
    else if (char === '}') source += ')';
    else if (char === ',' && source.includes('(?:')) source += '|';
    else source += char.replace(/[.+^$()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${source}$`);
};

const string = (description) => ({ type: 'string', description });

const SPECS = {
  read_file: {
    description: 'Read a text file; optional offset and limit pick a range of lines.',
    schema: { type: 'object', properties: { path: string('File path'), offset: { type: 'integer' }, limit: { type: 'integer' } }, required: ['path'] },
  },
  write_file: {
    description: 'Write content to a file, creating parent folders and replacing the file if it exists.',
    schema: { type: 'object', properties: { path: string('File path'), content: string('The whole file') }, required: ['path', 'content'] },
  },
  edit_file: {
    description: 'Replace one exact occurrence of old_string with new_string; fails when it is missing or not unique unless replace_all is true.',
    schema: { type: 'object', properties: { path: string('File path'), old_string: string('Text to replace'), new_string: string('Replacement'), replace_all: { type: 'boolean' } }, required: ['path', 'old_string', 'new_string'] },
  },
  glob_files: {
    description: 'List files whose path matches a glob pattern such as **/*.js, searching under path.',
    schema: { type: 'object', properties: { pattern: string('Glob pattern'), path: string('Folder to search, default the working directory') }, required: ['pattern'] },
  },
  grep_files: {
    description: 'Search file contents with a regular expression; returns path:line:text for each match.',
    schema: { type: 'object', properties: { pattern: string('Regular expression'), path: string('File or folder, default the working directory'), glob: string('Only files whose name matches this glob'), ignore_case: { type: 'boolean' } }, required: ['pattern'] },
  },
  shell: {
    description: 'Run a shell command in the working directory; returns its output, with [exit N] appended on failure.',
    schema: { type: 'object', properties: { action: string('Always "run"'), command: string('The command line') }, required: ['command'] },
  },
  fetch: {
    description: 'Fetch an http(s) URL with GET and return the response body as text.',
    schema: { type: 'object', properties: { url: string('The URL') }, required: ['url'] },
  },
};

const ALIASES = { grep: 'grep_files', find: 'glob_files', run_shell: 'shell' };

export const verbCatalog = (names = Object.keys(SPECS)) => names.map((name) => ({ name, description: SPECS[name].description, kind: 'tool', input_schema: SPECS[name].schema }));

export const createVerbs = ({ fs, exec, cwd = '/workspace', fetch: fetchImpl = (...args) => globalThis.fetch(...args), maxMatches = 200 }) => {
  const at = (path) => resolvePath(cwd, path);
  const relative = (path) => (path === cwd ? '.' : path.startsWith(`${cwd}/`) ? path.slice(cwd.length + 1) : path);
  const need = (args, ...keys) => {
    for (const key of keys) if (args?.[key] === undefined || args[key] === null) throw new Error(`${key} is required`);
  };
  const stat = async (path) => {
    if (!(await fs.existsSync(path))) throw new Error(`${relative(path)}: no such file or directory`);
    return fs.statSync(path);
  };
  const names = async (full) => [...(await fs.readdirSync(full))].sort();
  const files = async (full, visit) => {
    const info = await stat(full);
    if (!info.isDirectory()) return visit(full, info);
    for (const name of await names(full)) if (!SKIP_DIRS.has(name)) await files(`${full}/${name}`, visit);
  };
  const readText = async (path) => {
    const full = at(path);
    if ((await stat(full)).isDirectory()) throw new Error(`${relative(full)} is a directory; use glob_files`);
    return String(await fs.readFileSync(full, 'utf8'));
  };
  const writeText = async (path, text) => {
    const full = at(path);
    await mkdirp(fs, full.slice(0, full.lastIndexOf('/')));
    await fs.writeFileSync(full, String(text));
    return full;
  };
  const verbs = {
    read_file: async (args) => {
      need(args, 'path');
      const text = await readText(args.path);
      if (args.offset === undefined && args.limit === undefined) return text;
      const start = Math.max(0, (args.offset ?? 1) - 1);
      return text.split('\n').slice(start, args.limit === undefined ? undefined : start + args.limit).join('\n');
    },
    write_file: async (args) => {
      need(args, 'path', 'content');
      const full = await writeText(args.path, args.content);
      return `wrote ${String(args.content).length} chars to ${relative(full)}`;
    },
    edit_file: async (args) => {
      need(args, 'path', 'old_string', 'new_string');
      const content = await readText(args.path);
      const search = String(args.old_string);
      if (!search) throw new Error('edit_file: old_string is empty');
      const count = content.split(search).length - 1;
      const shown = relative(at(args.path));
      if (count === 0) throw new Error(`edit_file: old_string not found in ${shown}`);
      if (count > 1 && !args.replace_all) throw new Error(`edit_file: old_string matches ${count} places in ${shown}; add surrounding text to make it unique or set replace_all`);
      await writeText(args.path, args.replace_all ? content.split(search).join(String(args.new_string)) : content.replace(search, () => String(args.new_string)));
      return `edited ${shown}`;
    },
    glob_files: async (args) => {
      need(args, 'pattern');
      const root = at(args.path ?? '.');
      const regex = globRegex(String(args.pattern));
      const found = [];
      await files(root, (full) => {
        const rel = full === root ? full.slice(full.lastIndexOf('/') + 1) : full.slice(root.length + 1);
        if (regex.test(rel)) found.push(relative(full));
      });
      return found.length ? found.join('\n') : 'no matches';
    },
    grep_files: async (args) => {
      need(args, 'pattern');
      const regex = new RegExp(String(args.pattern), args.ignore_case ? 'i' : '');
      const only = args.glob ? globRegex(String(args.glob)) : null;
      const matches = [];
      await files(at(args.path ?? '.'), async (full, info) => {
        if (matches.length >= maxMatches || info.size > MAX_FILE_BYTES) return;
        if (only && !only.test(full.slice(full.lastIndexOf('/') + 1))) return;
        const content = String(await fs.readFileSync(full, 'utf8'));
        if (content.includes('\0')) return;
        const lines = content.split('\n');
        for (let index = 0; index < lines.length && matches.length < maxMatches; index++) {
          if (regex.test(lines[index])) matches.push(`${relative(full)}:${index + 1}:${lines[index].slice(0, 200)}`);
        }
      });
      if (!matches.length) return 'no matches';
      return matches.join('\n') + (matches.length >= maxMatches ? `\n[stopped at ${maxMatches} matches]` : '');
    },
    shell: async (args) => {
      need(args, 'command');
      if (!exec) throw new Error('shell is not available in this session');
      const result = await exec(`cd ${quote(cwd)} && ${args.command}`);
      const body = [result.stdout, result.stderr].map((part) => String(part ?? '').replace(/\n$/, '')).filter(Boolean).join('\n');
      return result.exitCode ? `${body}${body ? '\n' : ''}[exit ${result.exitCode}]` : body;
    },
    fetch: async (args) => {
      need(args, 'url');
      const response = await fetchImpl(String(args.url));
      return response.text();
    },
  };
  for (const [alias, name] of Object.entries(ALIASES)) verbs[alias] = verbs[name];
  return verbs;
};

export const verbNames = (verbs) => Object.keys(verbs).filter((name) => SPECS[name]);

export const verbAliases = () => ({ ...ALIASES });

export const hostCall = (verbs) => async (name, argsJson) => {
  const verb = verbs[name];
  if (typeof verb !== 'function') return JSON.stringify({ ok: false, error: `unknown verb: ${name}` });
  try {
    return JSON.stringify({ ok: true, text: String((await verb(argsJson ? JSON.parse(argsJson) : {})) ?? '') });
  } catch (error) {
    return JSON.stringify({ ok: false, error: String(error?.message ?? error) });
  }
};
