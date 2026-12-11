const SKIP_DIRS = new Set(['node_modules', '.git', '.thebird']);
const MAX_FILE_BYTES = 1000000;
const quote = (text) => `'${String(text).replace(/'/g, `'\\''`)}'`;

export const resolvePath = (cwd, path) => {
  const text = String(path ?? '.');
  const out = [];
  for (const part of (text.startsWith('/') ? text : `${cwd}/${text}`).split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return `/${out.join('/')}`;
};

export const mkdirp = async (fs, path) => {
  let current = '';
  for (const part of path.split('/').filter(Boolean)) {
    current += `/${part}`;
    if (!(await fs.existsSync(current))) await fs.mkdirSync(current);
  }
};

export const execFs = (exec) => {
  const run = async (command, what) => {
    const result = await exec(command);
    if (result.exitCode) throw new Error(`${what}: ${String(result.stderr).trim() || `exit ${result.exitCode}`}`);
    return result.stdout;
  };
  const test = async (flag, path) => (await exec(`test ${flag} ${quote(path)}`)).exitCode === 0;
  return {
    existsSync: (path) => test('-e', path),
    readFileSync: (path) => run(`cat ${quote(path)}`, `cannot read ${path}`),
    writeFileSync: (path, text) => run(`printf %s ${quote(text)} > ${quote(path)}`, `cannot write ${path}`),
    appendFileSync: (path, text) => run(`printf %s ${quote(text)} >> ${quote(path)}`, `cannot append ${path}`),
    mkdirSync: (path) => run(`mkdir -p ${quote(path)}`, `cannot create ${path}`),
    readdirSync: async (path) => (await run(`ls -1A ${quote(path)}`, `cannot list ${path}`)).split('\n').filter(Boolean),
    statSync: async (path) => {
      if (!(await test('-e', path))) throw new Error(`${path}: no such file or directory`);
      const directory = await test('-d', path);
      return { isDirectory: () => directory, size: 0 };
    },
    unlinkSync: (path) => run(`rm ${quote(path)}`, `cannot remove ${path}`),
  };
};

export const createTools = ({ fs, exec, cwd = '/workspace', maxMatches = 200 }) => {
  const at = (path) => resolvePath(cwd, path);
  const relative = (path) => (path === cwd ? '.' : path.startsWith(`${cwd}/`) ? path.slice(cwd.length + 1) : path);
  const stat = async (path) => {
    if (!(await fs.existsSync(path))) throw new Error(`${relative(path)}: no such file or directory`);
    return fs.statSync(path);
  };
  const read = async (path) => {
    const full = at(path);
    if ((await stat(full)).isDirectory()) throw new Error(`${relative(full)} is a directory; use ls`);
    return String(await fs.readFileSync(full, 'utf8'));
  };
  const write = async (path, text) => {
    const full = at(path);
    await mkdirp(fs, full.slice(0, full.lastIndexOf('/')));
    await fs.writeFileSync(full, String(text));
    return `wrote ${String(text).length} chars to ${relative(full)}`;
  };
  const edit = async (path, oldText, newText) => {
    const content = await read(path);
    const search = String(oldText);
    if (!search) throw new Error('edit: old text is empty');
    const first = content.indexOf(search);
    if (first < 0) throw new Error(`edit: old text not found in ${relative(at(path))}`);
    const count = content.split(search).length - 1;
    if (count > 1) throw new Error(`edit: old text matches ${count} places in ${relative(at(path))}; include more surrounding text so it is unique`);
    await write(path, content.slice(0, first) + String(newText) + content.slice(first + search.length));
    return `edited ${relative(at(path))}`;
  };
  const ls = async (path = '.') => {
    const full = at(path);
    if (!(await stat(full)).isDirectory()) return relative(full);
    const names = [...(await fs.readdirSync(full))].sort();
    const lines = [];
    for (const name of names) lines.push((await fs.statSync(`${full}/${name}`)).isDirectory() ? `${name}/` : name);
    return lines.join('\n');
  };
  const grep = async (pattern, path = '.') => {
    const regex = new RegExp(pattern);
    const matches = [];
    const scan = async (full) => {
      if (matches.length >= maxMatches) return;
      const info = await stat(full);
      if (info.isDirectory()) {
        for (const name of [...(await fs.readdirSync(full))].sort()) if (!SKIP_DIRS.has(name)) await scan(`${full}/${name}`);
        return;
      }
      if (info.size > MAX_FILE_BYTES) return;
      const content = String(await fs.readFileSync(full, 'utf8'));
      if (content.includes('\0')) return;
      const lines = content.split('\n');
      for (let index = 0; index < lines.length && matches.length < maxMatches; index++) {
        if (regex.test(lines[index])) matches.push(`${relative(full)}:${index + 1}:${lines[index].slice(0, 200)}`);
      }
    };
    await scan(at(path));
    if (!matches.length) return 'no matches';
    return matches.join('\n') + (matches.length >= maxMatches ? `\n[stopped at ${maxMatches} matches]` : '');
  };
  const bash = async (command) => {
    if (!exec) throw new Error('bash is not available in this session');
    const result = await exec(`cd ${quote(cwd)} && ${command}`);
    const body = [result.stdout, result.stderr].map((part) => String(part ?? '').replace(/\n$/, '')).filter(Boolean).join('\n');
    return result.exitCode ? `${body}${body ? '\n' : ''}[exit ${result.exitCode}]` : body;
  };
  return { read, write, edit, ls, grep, bash };
};
