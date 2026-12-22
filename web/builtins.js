import { gitBuiltin } from './git-in-page.js';
import { pythonBuiltin, pipBuiltin } from './python-in-page.js';
import { curlBuiltin } from './curl-in-page.js';
import { wgetBuiltin } from './wget-in-page.js';
import { gmBuiltin } from './gm-in-page.js';
import { playwriterBuiltin } from './playwriter-in-page.js';
import { sqliteBuiltin } from './sqlite-in-page.js';
import { tarCommand } from './tar-command.js';
import { makeCommand } from './make-command.js';
import { idCommand, mktempCommand, nprocCommand, unameCommand } from './system-commands.js';

export const BUILTIN_NAMES = ['git', 'sqlite3', 'python3', 'python', 'pip', 'qjs', 'node', 'npm', 'npx', 'curl', 'wget', 'gm', 'playwriter', 'uname', 'id', 'mktemp', 'nproc', 'tar', 'make'];

const RUNNERS = {
  git: ({ argv, cwd }) => gitBuiltin(argv, cwd),
  sqlite3: ({ argv, cwd, stdin, signal }) => sqliteBuiltin(argv, { cwd, stdin, signal }),
  python3: ({ argv, signal, stdin, cwd, exec, env }) => pythonBuiltin(argv, signal, stdin, cwd, { exec, env }),
  python: ({ argv, signal, stdin, cwd, exec, env }) => pythonBuiltin(argv, signal, stdin, cwd, { exec, env }),
  pip: ({ argv, signal }) => pipBuiltin(argv, signal),
  curl: ({ argv, cwd, signal, stdin, merged }) => curlBuiltin(argv, { cwd, signal, stdin, merged }),
  wget: ({ argv, cwd, signal, stdin, merged }) => wgetBuiltin(argv, { cwd, signal, stdin, merged }),
  gm: ({ argv, signal, stdin }) => gmBuiltin(argv, { signal, stdin }),
  playwriter: ({ argv, signal }) => playwriterBuiltin(argv, { signal }),
  uname: ({ argv }) => unameCommand(argv),
  id: ({ argv }) => idCommand(argv),
  mktemp: ({ argv, cwd, env }) => mktempCommand(argv, cwd, env),
  nproc: ({ argv }) => nprocCommand(argv),
  tar: ({ argv, cwd, stdin, env, merged }) => tarCommand(argv, cwd, { stdin, env, merged }),
  make: ({ argv, cwd, env, exec, signal, merged }) => makeCommand(argv, { cwd, env, exec, signal, merged }),
};

export const runBuiltin = (name, argv, { cwd, signal, timeoutMs, stdin, exec, env, merged } = {}) => RUNNERS[name]({ argv, cwd, signal, timeoutMs, stdin, exec, env, merged });
