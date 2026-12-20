import { nativeFs } from './git-native.js';
import { existsSync } from './shims/fs.js';

const PROGRAM = new URL('./git-program.js', import.meta.url).href;
const ISOMORPHIC = new URL('./vendor/isomorphic-git.mjs', import.meta.url).href;
const ACORN = new URL('./vendor/acorn.mjs', import.meta.url).href;
const GATE = new URL('./commit-gate.js', import.meta.url).href;
const BUFFER = new URL('./shims/buffer.js', import.meta.url).href;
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
  sources ??= Promise.all([PROGRAM, ISOMORPHIC, ACORN, GATE, BUFFER].map(textOf))
    .then(([program, isomorphic, acorn, gate, buffer]) => ({ program, isomorphic, acorn, gate, buffer }), (err) => {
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

const programFor = ({ program, isomorphic, acorn, gate, buffer }, argv, dir, cwd = dir) => [
  'const native = globalThis.__thebirdFs;',
  'delete globalThis.__thebirdFs;',
  `globalThis.Buffer = (function () {\n${moduleBody(buffer)}\nreturn Buffer;\n})();`,
  program,
  'const fsp = makeFsp(native);',
  `const isomorphic = ${namespaceFactory(isomorphic)}.default;`,
  `const acornModule = ${namespaceFactory(acorn)};`,
  `const gate = (function (parse, fsp) {\n${moduleBody(gate)}\nreturn { runCommitGate, NOT_COVERED };\n})(acornModule.parse, fsp);`,
  `let result;\ntry {\n  result = await gitMain(${JSON.stringify(argv)}, ${JSON.stringify(dir)}, ${JSON.stringify(cwd)});\n} catch (err) {\n  throw new Error(String(err?.message ?? err));\n}\nconsole.log(typeof result === 'object' ? result.output : result);\nreturn typeof result === 'object' ? result.exitCode : 0;`,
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

export async function gitBuiltin(argv, cwd = DIR) {
  const [sub] = argv;
  if (REMOTE_VERBS.has(sub)) throw new Error(`git ${sub}: remote access is refused in the in-page shell before any request is made`);
  const dir = repositoryDirFor(sub, cwd, existsSync);
  const { program, isomorphic, acorn, gate, buffer } = await loadSources();
  const runner = new AsyncFunction('native', 'parent', `${programFor({ program, isomorphic, acorn, gate, buffer }, argv, dir, cwd).replace('const native = globalThis.__thebirdFs;\ndelete globalThis.__thebirdFs;\n', '')}`);
  let out = '';
  const capture = console.log;
  console.log = (...parts) => { out += parts.map(String).join(' ') + '\n'; };
  let exitCode;
  try {
    exitCode = await runner(nativeFs, null);
  } catch (err) {
    const text = failureText(String(err?.message ?? err));
    throw new Error(text.startsWith('git') ? text : `git: ${text}`);
  } finally {
    console.log = capture;
  }
  const text = out.replace(/\n+$/, '');
  return exitCode === 0 ? text : { stdout: text ? `${text}\n` : '', stderr: '', exitCode };
}
