import { nativeFs } from './git-native.js';
import { existsSync, pathFrom, statSync } from './shims/fs.js';

const PROGRAM = new URL('./git-program.js', import.meta.url).href;
const ISOMORPHIC = new URL('./vendor/isomorphic-git.mjs', import.meta.url).href;
const ACORN = new URL('./vendor/acorn.mjs', import.meta.url).href;
const GATE = new URL('./commit-gate.js', import.meta.url).href;
const BUFFER = ['./arg-errors.js', './shims/buffer-text.js', './shims/buffer-numbers.js', './shims/buffer.js'].map((path) => new URL(path, import.meta.url).href);
const DIR = '/workspace';
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
const REMOTE_VERBS = new Set(['clone', 'fetch', 'pull', 'push']);

let sources = null;

const textOf = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`git: ${url} did not load`);
  return response.text();
};

const loadSources = () => {
  sources ??= Promise.all([PROGRAM, ISOMORPHIC, ACORN, GATE, ...BUFFER].map(textOf))
    .then(([program, isomorphic, acorn, gate, ...buffer]) => ({ program, isomorphic, acorn, gate, buffer: buffer.map(moduleBody).join('\n') }), (err) => {
      sources = null;
      throw err;
    });
  return sources;
};

const moduleBody = (text) => text.replace(/^import [^\n]*\n/gm, '').replace(/^export /gm, '');

const namespaceFactory = (text) => {
  const match = [...text.matchAll(/export\s*\{([^}]*)\}\s*;?/g)].at(-1);
  if (!match) throw new Error('git: a vendored module has no export list');
  const exported = match[1].split(',').map((item) => item.trim()).filter(Boolean).map((item) => {
    const [local, alias] = item.split(/\s+as\s+/);
    return `${alias ?? local}: ${local}`;
  });
  return `(function () {\n${text.slice(0, match.index)}\nreturn { ${exported.join(', ')} };\n})()`;
};

const programFor = ({ program, isomorphic, acorn, gate, buffer }, argv, dir, cwd = dir, config = {}) => [
  'const native = globalThis.__thebirdFs;',
  'delete globalThis.__thebirdFs;',
  `globalThis.Buffer = (function () {\n${buffer}\nreturn Buffer;\n})();`,
  program,
  'const fsp = makeFsp(native);',
  `const isomorphic = ${namespaceFactory(isomorphic)}.default;`,
  `const acornModule = ${namespaceFactory(acorn)};`,
  `const gate = (function (parse, fsp) {\n${moduleBody(gate)}\nreturn { runCommitGate, NOT_COVERED };\n})(acornModule.parse, fsp);`,
  `let result;\ntry {\n  result = await gitMain(${JSON.stringify(argv)}, ${JSON.stringify(dir)}, ${JSON.stringify(cwd)}, ${JSON.stringify(config)});\n} catch (err) {\n  throw new Error(String(err?.message ?? err));\n}\nconsole.log(typeof result === 'object' ? result.output : result);\nreturn typeof result === 'object' ? { exitCode: result.exitCode, blankAfter: Boolean(result.blankAfter) } : { exitCode: 0, blankAfter: false };`,
].join('\n');

const failureText = (output) => output.split('\n')
  .map((line) => line.replace(/^Uncaught (Error: )?/, ''))
  .join('\n')
  .trim() || 'git failed';

const parentOf = (dir) => dir.slice(0, dir.lastIndexOf('/')) || '/';

export function repositoryDirFor(verb, cwd, exists) {
  if (verb === 'init') return cwd;
  for (let dir = cwd; ; dir = parentOf(dir)) {
    if (exists(`${dir === '/' ? '' : dir}/.git`)) return dir;
    if (dir === '/') return cwd;
  }
}

const PASSIVE_OPTIONS = new Set(['--no-pager', '-P', '--no-optional-locks', '--no-replace-objects']);

export function globalOptions(given, start) {
  let cwd = start;
  const config = {};
  let at = 0;
  for (; at < given.length; at++) {
    const arg = given[at];
    if (PASSIVE_OPTIONS.has(arg)) continue;
    if (arg !== '-C' && arg !== '-c') break;
    const value = given[++at];
    if (value === undefined) throw new Error(`option requires an argument -- '${arg.slice(1)}'`);
    if (arg === '-C') {
      cwd = pathFrom(cwd, value);
      if (!statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`cannot change to '${value}': No such file or directory`);
      continue;
    }
    const split = value.indexOf('=');
    const key = (split < 0 ? value : value.slice(0, split)).toLowerCase();
    if (!/^[a-z][\w-]*(\.[^=]+)?\.[a-z][\w-]*$/.test(key)) throw new Error(`key does not contain a section: ${value}`);
    config[key] = split < 0 ? 'true' : value.slice(split + 1);
  }
  return { argv: given.slice(at), cwd, config };
}

export async function gitBuiltin(given, start = DIR) {
  const { argv, cwd, config } = globalOptions(given, start);
  const [sub] = argv;
  if (REMOTE_VERBS.has(sub)) throw new Error(`git ${sub}: remote access is refused in the in-page shell before any request is made`);
  const dir = repositoryDirFor(sub, cwd, existsSync);
  const { program, isomorphic, acorn, gate, buffer } = await loadSources();
  const runner = new AsyncFunction('native', 'parent', `${programFor({ program, isomorphic, acorn, gate, buffer }, argv, dir, cwd, config).replace('const native = globalThis.__thebirdFs;\ndelete globalThis.__thebirdFs;\n', '')}`);
  let out = '';
  const capture = console.log;
  console.log = (...parts) => { out += parts.map(String).join(' ') + '\n'; };
  let exitCode;
  let blankAfter;
  try {
    ({ exitCode, blankAfter } = await runner(nativeFs, null));
  } catch (err) {
    const text = failureText(String(err?.message ?? err));
    if (text.startsWith('fatal: ') || (text.startsWith('error: ') && text.includes('\nfatal: '))) return { stdout: out, stderr: `${text}\n`, exitCode: 128 };
    if (text.startsWith('error: ')) return { stdout: out, stderr: `${text}\n`, exitCode: 1 };
    throw new Error(text.startsWith('git') ? text : `git: ${text}`);
  } finally {
    console.log = capture;
  }
  const text = out.replace(/\n+$/, '');
  const stdout = text ? `${text}\n${blankAfter ? '\n' : ''}` : '';
  return exitCode === 0 ? stdout : { stdout, stderr: '', exitCode };
}
