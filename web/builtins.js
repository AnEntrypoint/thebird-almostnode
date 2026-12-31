import { ghBuiltin, gitBuiltin } from './git-in-page.js';
import { pythonBuiltin, pipBuiltin } from './python-in-page.js';
import { curlBuiltin } from './curl-in-page.js';
import { gmBuiltin } from './gm-in-page.js';
import { playwriterBuiltin } from './playwriter-in-page.js';
import { runOpencode } from './opencode/host.js';
import { desktopCommand } from './desktop-command.js';
import { craftCommand } from './craft-command.js';
import { birdmanCommand } from './birdman-command.js';
import { dfCommand } from './shell-df.js';
import { sqliteBuiltin } from './sqlite-in-page.js';
import { idCommand, mktempCommand, nprocCommand, unameCommand } from './system-commands.js';
import { dialogs, downloadCommand, folderCommand, sandboxCommand, uploadCommand } from './shell-files.js';
import { nanoCommand } from './editor.js';
import { pagerCommand } from './pager.js';
import { psCommand } from './processes.js';

export const BUILTIN_NAMES = ['git', 'gh', 'sqlite3', 'python3', 'python', 'pip', 'qjs', 'node', 'npm', 'npx', 'curl', 'wget', 'gm', 'opencode', 'desktop', 'craft', 'birdman', 'df', 'playwriter', 'uname', 'id', 'mktemp', 'nproc', 'upload', 'download', 'folder', 'sandbox', 'nano', 'editor', 'less', 'more', 'ps'];

const RUNNERS = {
  git: ({ argv, cwd, env, exec, signal }) => gitBuiltin(argv, cwd, { env, exec, signal }),
  gh: ({ argv, cwd, env, signal }) => ghBuiltin(argv, cwd, { env, signal }),
  sqlite3: ({ argv, cwd, stdin, signal }) => sqliteBuiltin(argv, { cwd, stdin, signal }),
  python3: ({ argv, signal, stdin, cwd, exec, env }) => pythonBuiltin(argv, signal, stdin, cwd, { exec, env }),
  python: ({ argv, signal, stdin, cwd, exec, env }) => pythonBuiltin(argv, signal, stdin, cwd, { exec, env }),
  pip: ({ argv, signal }) => pipBuiltin(argv, signal),
  curl: ({ argv, cwd, signal }) => curlBuiltin('curl', argv, cwd, signal),
  wget: ({ argv, cwd, signal }) => curlBuiltin('wget', argv, cwd, signal),
  gm: ({ argv, signal, stdin, env }) => gmBuiltin(argv, { signal, stdin, env }),
  desktop: ({ argv, cwd, signal }) => desktopCommand(argv, { cwd, signal }),
  craft: ({ argv, cwd, signal }) => craftCommand(argv, { cwd, signal }),
  birdman: ({ argv, cwd, signal }) => birdmanCommand(argv, { cwd, signal }),
  df: ({ argv }) => dfCommand(argv),
  opencode: ({ argv, cwd, env, stdin, signal, exec }) => runOpencode(argv, { cwd, env, stdin, signal, exec }),
  playwriter: ({ argv, signal }) => playwriterBuiltin(argv, { signal }),
  uname: ({ argv }) => unameCommand(argv),
  id: ({ argv }) => idCommand(argv),
  mktemp: ({ argv, cwd }) => mktempCommand(argv, cwd),
  nproc: () => nprocCommand(),
  upload: ({ argv, cwd, env, signal }) => uploadCommand(argv, { cwd, signal }, dialogs(env)),
  download: ({ argv, cwd, signal }) => downloadCommand(argv, { cwd, signal }),
  folder: ({ argv, cwd, env, signal }) => folderCommand(argv, { cwd, signal }, dialogs(env)),
  sandbox: ({ argv, cwd, env, signal }) => sandboxCommand(argv, { cwd, signal }, dialogs(env)),
  nano: ({ argv, cwd, env, stdin, signal }) => nanoCommand(argv, { cwd, env, stdin, signal }),
  editor: ({ argv, cwd, env, stdin, signal }) => nanoCommand(argv, { cwd, env, stdin, signal, name: 'editor' }),
  less: ({ argv, cwd, env, stdin, piped, signal }) => pagerCommand(argv, { cwd, env, stdin, piped, signal }),
  more: ({ argv, cwd, env, stdin, piped, signal }) => pagerCommand(argv, { cwd, env, stdin, piped, signal, name: 'more' }),
  ps: ({ argv }) => psCommand(argv),
};

export const runBuiltin = (name, argv, { cwd, signal, timeoutMs, stdin, piped, exec, env } = {}) => RUNNERS[name]({ argv, cwd, signal, timeoutMs, stdin, piped, exec, env });
