import * as nodeFs from 'node:fs';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { createEventHub, createFsOps, gmSettings } from 'gm-lib';
import { createAgentEvents, FS_EVENTS, sourceDefinitions } from '../../web/agent-events.js';
import { isWatchedPath } from '../../web/watched-path.js';

const WORKSPACE = '/workspace';
const ONE_PATH = ['existsSync', 'mkdirSync', 'readFileSync', 'readdirSync', 'rmSync', 'statSync', 'writeFileSync'];

const rooted = (fs, root) => {
  const map = (path) => (path === WORKSPACE || String(path).startsWith(WORKSPACE + '/') ? root + String(path).slice(WORKSPACE.length) : path);
  return Object.fromEntries([
    ...ONE_PATH.map((name) => [name, (path, ...rest) => fs[name](map(path), ...rest)]),
    ['renameSync', (from, to) => fs.renameSync(map(from), map(to))],
  ]);
};

const watched = (fsOp, events) => async (payload) => {
  const result = await fsOp(payload);
  for (const [type, path] of FS_EVENTS[payload.op]?.(payload) ?? []) if (isWatchedPath(path)) events.emit('files', type, path);
  return result;
};

export const createNodeHost = ({ root = process.cwd(), shell = 'bash', ask, localState, provider } = {}) => {
  const base = resolve(root);
  const events = createAgentEvents();
  let running = null;
  const host = {
    fsOp: watched(createFsOps(rooted(nodeFs, base)), events),
    bash: (command) => new Promise((done) => {
      const child = spawn(shell, ['-c', command], { cwd: base, windowsHide: true });
      running = child;
      let output = '';
      child.stdout.on('data', (chunk) => { output += chunk; });
      child.stderr.on('data', (chunk) => { output += chunk; });
      child.on('close', (exitCode) => {
        running = null;
        done({ output, exitCode: exitCode ?? 130 });
      });
    }),
    cancelBash: () => running?.kill('SIGTERM'),
    ask,
    localState,
  };
  host.eventHub = createEventHub({ host, settings: provider ? gmSettings(provider) : undefined, eventSources: sourceDefinitions(['files']), sessionOptions: { interactive: false } });
  events.bind(host.eventHub);
  return host;
};
