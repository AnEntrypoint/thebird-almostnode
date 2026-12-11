import { gitBuiltin } from './git-in-page.js';
import { pythonBuiltin, pipBuiltin } from './python-in-page.js';
import { curlBuiltin } from './curl-in-page.js';
import { piBuiltin } from './pi-in-page.js';
import { playwriterBuiltin } from './playwriter-in-page.js';
import { sqliteBuiltin } from './sqlite-in-page.js';
import { applyFeatureRequest } from './features-bridge.js';

export const BUILTIN_NAMES = ['git', 'sqlite3', 'python3', 'pip', 'qjs', 'node', 'npm', 'npx', 'curl', 'wget', 'pi', 'playwriter', 'feature'];

const RUNNERS = {
  git: ({ argv, cwd }) => gitBuiltin(argv, cwd),
  sqlite3: ({ argv, cwd, stdin, signal }) => sqliteBuiltin(argv, { cwd, stdin, signal }),
  python3: ({ argv, signal }) => pythonBuiltin(argv, signal),
  pip: ({ argv, signal }) => pipBuiltin(argv, signal),
  curl: ({ argv, cwd, signal }) => curlBuiltin('curl', argv, cwd, signal),
  wget: ({ argv, cwd, signal }) => curlBuiltin('wget', argv, cwd, signal),
  pi: ({ argv, signal, stdin }) => piBuiltin(argv, { signal, stdin }),
  playwriter: ({ argv, signal }) => playwriterBuiltin(argv, { signal }),
  feature: async ({ argv }) => JSON.stringify(await applyFeatureRequest(JSON.parse(argv[0]))),
};

export const runBuiltin = (name, argv, { cwd, signal, timeoutMs, stdin } = {}) => RUNNERS[name]({ argv, cwd, signal, timeoutMs, stdin });
