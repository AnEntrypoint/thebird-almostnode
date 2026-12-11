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
