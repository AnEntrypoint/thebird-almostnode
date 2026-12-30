import { ghBuiltin, gitBuiltin } from './git-in-page.js';
import { pythonBuiltin, pipBuiltin } from './python-in-page.js';
import { curlBuiltin } from './curl-in-page.js';
import { gmBuiltin } from './gm-in-page.js';
import { playwriterBuiltin } from './playwriter-in-page.js';
import { runOpencode } from './opencode/host.js';
import { desktopCommand } from './desktop-command.js';
import { sqliteBuiltin } from './sqlite-in-page.js';
import { idCommand, mktempCommand, nprocCommand, unameCommand } from './system-commands.js';
import { downloadCommand, folderCommand, sandboxCommand, uploadCommand } from './shell-files.js';

export const BUILTIN_NAMES = ['git', 'gh', 'sqlite3', 'python3', 'python', 'pip', 'qjs', 'node', 'npm', 'npx', 'curl', 'wget', 'gm', 'opencode', 'desktop', 'playwriter', 'uname', 'id', 'mktemp', 'nproc', 'upload', 'download', 'folder', 'sandbox'];

const RUNNERS = {
  git: ({ argv, cwd, env, signal }) => gitBuiltin(argv, cwd, { env, signal }),
  gh: ({ argv, cwd, env, signal }) => ghBuiltin(argv, cwd, { env, signal }),
  sqlite3: ({ argv, cwd, stdin, signal }) => sqliteBuiltin(argv, { cwd, stdin, signal }),
  python3: ({ argv, signal, stdin, cwd, exec, env }) => pythonBuiltin(argv, signal, stdin, cwd, { exec, env }),
  python: ({ argv, signal, stdin, cwd, exec, env }) => pythonBuiltin(argv, signal, stdin, cwd, { exec, env }),
  pip: ({ argv, signal }) => pipBuiltin(argv, signal),
  curl: ({ argv, cwd, signal }) => curlBuiltin('curl', argv, cwd, signal),
  wget: ({ argv, cwd, signal }) => curlBuiltin('wget', argv, cwd, signal),
  gm: ({ argv, signal, stdin }) => gmBuiltin(argv, { signal, stdin }),
  desktop: ({ argv, cwd, signal }) => desktopCommand(argv, { cwd, signal }),
  opencode: ({ argv, cwd, env, stdin, signal, exec }) => runOpencode(argv, { cwd, env, stdin, signal, exec }),
  playwriter: ({ argv, signal }) => playwriterBuiltin(argv, { signal }),
  uname: ({ argv }) => unameCommand(argv),
  id: ({ argv }) => idCommand(argv),
  mktemp: ({ argv, cwd }) => mktempCommand(argv, cwd),
  nproc: () => nprocCommand(),
  upload: ({ argv, cwd, signal }) => uploadCommand(argv, { cwd, signal }),
  download: ({ argv, cwd, signal }) => downloadCommand(argv, { cwd, signal }),
  folder: ({ argv, cwd, signal }) => folderCommand(argv, { cwd, signal }),
  sandbox: ({ argv, cwd, signal }) => sandboxCommand(argv, { cwd, signal }),
};

export const runBuiltin = (name, argv, { cwd, signal, timeoutMs, stdin, exec, env } = {}) => RUNNERS[name]({ argv, cwd, signal, timeoutMs, stdin, exec, env });
