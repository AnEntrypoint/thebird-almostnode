import { gitBuiltin } from './git-in-page.js';
import { pythonBuiltin, pipBuiltin } from './python-in-page.js';
import { curlBuiltin } from './curl-in-page.js';
import { fxBuiltin } from './fx-in-page.js';
import { playwriterBuiltin } from './playwriter-in-page.js';
import { jzBuiltin, jzNode, jzQjs, runJz } from './jz-in-page.js';
import { agentBuiltin, jzSandbox } from './agent/index.js';
import { applyFeatureRequest } from './features-bridge.js';

export const BUILTIN_NAMES = ['git', 'python3', 'pip', 'qjs', 'node', 'jz', 'agent', 'curl', 'wget', 'fx', 'playwriter', 'feature'];

const agentExec = async (exec) => {
  if (!exec) return undefined;
  return async (command) => {
    const result = await exec(command);
    return { stdout: result.stdout ?? result.output ?? '', stderr: result.stderr ?? '', exitCode: result.exitCode };
  };
};

const RUNNERS = {
  git: ({ argv, cwd }) => gitBuiltin(argv, cwd),
  python3: ({ argv, signal }) => pythonBuiltin(argv, signal),
  pip: ({ argv, signal }) => pipBuiltin(argv, signal),
  qjs: ({ argv, cwd }) => jzQjs(argv, cwd),
  node: ({ argv, cwd, signal }) => jzNode(argv, cwd, { signal }),
  jz: ({ argv, cwd, signal }) => jzBuiltin(argv, cwd, { signal }),
  agent: async ({ argv, cwd, signal, exec }) => agentBuiltin(argv, { cwd, signal, exec: await agentExec(exec), sandbox: jzSandbox(runJz) }),
  curl: ({ argv, cwd, signal }) => curlBuiltin('curl', argv, cwd, signal),
  wget: ({ argv, cwd, signal }) => curlBuiltin('wget', argv, cwd, signal),
  fx: ({ argv, signal, exec }) => fxBuiltin(argv, { signal, exec }),
  playwriter: ({ argv, signal }) => playwriterBuiltin(argv, { signal }),
  feature: async ({ argv }) => JSON.stringify(await applyFeatureRequest(JSON.parse(argv[0]))),
};

export const runBuiltin = (name, argv, { cwd, signal, timeoutMs, exec } = {}) => RUNNERS[name]({ argv, cwd, signal, timeoutMs, exec });
