import { nativeFs } from './git-native.js';
import * as github from './git-github.js';
import { existsSync, readFileSync, statSync, writeFileSync } from './shims/fs.js';
import { posix } from 'gm-lib';

const PROGRAM = new URL('./git-program.js', import.meta.url).href;
const REMOTE = new URL('./git-remote-program.js', import.meta.url).href;
const ISOMORPHIC = new URL('./vendor/isomorphic-git.mjs', import.meta.url).href;
const ACORN = new URL('./vendor/acorn.mjs', import.meta.url).href;
const GATE = new URL('./commit-gate.js', import.meta.url).href;
const BUFFER = new URL('./shims/buffer.js', import.meta.url).href;
const DIR = '/workspace';
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;

let sources = null;

const textOf = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`git: ${url} did not load`);
  return response.text();
};

const loadSources = () => {
  sources ??= Promise.all([PROGRAM, REMOTE, ISOMORPHIC, ACORN, GATE, BUFFER].map(textOf))
    .then(([program, remote, isomorphic, acorn, gate, buffer]) => ({ program, remote, isomorphic, acorn, gate, buffer }), (err) => {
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

const programFor = ({ program, remote, isomorphic, acorn, gate, buffer }, entry, args) => [
  `globalThis.Buffer = (function () {\n${moduleBody(buffer)}\nreturn Buffer;\n})();`,
  program,
  remote,
  'const fsp = makeFsp(native);',
  `const isomorphic = ${namespaceFactory(isomorphic)}.default;`,
  `const acornModule = ${namespaceFactory(acorn)};`,
  `const gate = (function (parse, fsp) {\n${moduleBody(gate)}\nreturn { runCommitGate, NOT_COVERED };\n})(acornModule.parse, fsp);`,
  `let result;\ntry {\n  result = await ${entry}(${args.map((arg) => JSON.stringify(arg)).join(', ')});\n} catch (err) {\n  throw new Error(String(err?.message ?? err));\n}\nif (typeof result !== 'object') {\n  print(result);\n  return { exitCode: 0, stderr: '' };\n}\nprint(result.output);\nreturn { exitCode: result.exitCode, stderr: result.stderr ?? '' };`,
].join('\n');

const failureText = (output) => output.split('\n')
  .map((line) => line.replace(/^Uncaught (Error: )?/, ''))
  .join('\n')
  .trim() || 'git failed';

const parentOf = (dir) => dir.slice(0, dir.lastIndexOf('/')) || '/';

export function repositoryDirFor(verb, cwd, exists) {
  if (verb === 'init' || verb === 'clone') return cwd;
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
      cwd = posix.resolve(cwd, value);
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

const EDITED_COMMIT_FLAGS = /^(?:-[aq]+|--all|--quiet)$/;
const outputOf = (result) => (typeof result === 'string' ? result : result.stdout);
const refused = (stderr, stdout = '') => ({ stdout, stderr, exitCode: 1 });
const staged = (line, all) => !line.startsWith('??') && (line[0] !== ' ' || (all && line[1] !== ' '));

async function commitThroughEditor(given, start, host) {
  const { env, exec, signal } = host;
  const { argv, cwd } = globalOptions(given, start);
  const globals = given.slice(0, given.length - argv.length);
  const flags = argv.slice(1);
  const run = async (...args) => outputOf(await gitBuiltin([...globals, ...args], start, { env, signal }));
  const all = flags.some((flag) => flag === '--all' || /^-q*a/.test(flag));
  const changes = (await run('status', '--short')).split('\n').filter((line) => line && staged(line, all));
  if (!changes.length) return refused('', `${await run('status')}\n`);
  const file = `${repositoryDirFor('commit', cwd, existsSync)}/.git/COMMIT_EDITMSG`;
  writeFileSync(file, ['', "# Write the commit message. Lines that start with '#' are left out,", '# and an empty message cancels the commit.', '#', '# Changes to be committed:', ...changes.map((line) => `#\t${line}`), ''].join('\n'));
  const editor = env.GIT_EDITOR || env.VISUAL || env.EDITOR || 'nano';
  const edited = await exec(`${editor} '${file.replace(/'/g, `'\\''`)}'`, { cwd, env });
  if (edited.exitCode !== 0) return refused(`${edited.stderr}error: there was a problem with the editor '${editor}'\n`);
  const message = readFileSync(file, 'utf8').split('\n').filter((line) => !line.startsWith('#')).join('\n').trim();
  if (!message) return refused('Aborting commit due to empty commit message.\n');
  return gitBuiltin([...globals, 'commit', ...flags, '-m', message], start, { env, signal });
}

async function execute(tool, entry, args, host) {
  const code = programFor(await loadSources(), entry, args);
  const runner = new AsyncFunction('native', 'github', 'host', 'print', code);
  let out = '';
  const print = (text) => {
    out += `${text}\n`;
  };
  let result;
  try {
    result = await runner(nativeFs, github, { env: host.env ?? {}, signal: host.signal }, print);
  } catch (err) {
    if (host.signal?.aborted) return { stdout: out, stderr: 'cancelled\n', exitCode: 130 };
    const text = failureText(String(err?.message ?? err));
    if (text.startsWith('fatal: ')) return { stdout: out, stderr: `${text}\n`, exitCode: 128 };
    if (text.startsWith('error: ')) return { stdout: out, stderr: `${text}\n`, exitCode: 1 };
    throw new Error(text.startsWith(tool) ? text : `${tool}: ${text}`);
  }
  const text = out.replace(/\n+$/, '');
  return result.exitCode === 0 && !result.stderr ? text : { stdout: text ? `${text}\n` : '', stderr: result.stderr, exitCode: result.exitCode };
}

export async function gitBuiltin(given, start = DIR, host = {}) {
  const { argv, cwd, config } = globalOptions(given, start);
  if (argv[0] === 'commit' && host.env?.THEBIRD_TERMINAL === '1' && host.exec && argv.slice(1).every((arg) => EDITED_COMMIT_FLAGS.test(arg))) return commitThroughEditor(given, start, host);
  return execute('git', 'gitMain', [argv, repositoryDirFor(argv[0], cwd, existsSync), cwd, config], host);
}

export const ghBuiltin = (argv, cwd = DIR, host = {}) => execute('gh', 'ghMain', [argv, repositoryDirFor('gh', cwd, existsSync), cwd], host);
