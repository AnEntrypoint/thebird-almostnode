import * as nodeFs from 'node:fs';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { createFsOps } from '../../web/gm-fs-ops.js';

const WORKSPACE = '/workspace';
const ONE_PATH = ['existsSync', 'mkdirSync', 'readFileSync', 'readdirSync', 'rmSync', 'statSync', 'writeFileSync'];

const rooted = (fs, root) => {
  const map = (path) => (path === WORKSPACE || String(path).startsWith(WORKSPACE + '/') ? root + String(path).slice(WORKSPACE.length) : path);
  return Object.fromEntries([
    ...ONE_PATH.map((name) => [name, (path, ...rest) => fs[name](map(path), ...rest)]),
    ['renameSync', (from, to) => fs.renameSync(map(from), map(to))],
  ]);
};

export const createNodeHost = ({ root = process.cwd(), shell = 'bash', ask, localState } = {}) => {
  const base = resolve(root);
  let running = null;
  return {
    fsOp: createFsOps(rooted(nodeFs, base)),
    bash: (command) => new Promise((done) => {
      const child = spawn(shell, ['-c', command], { cwd: base });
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
};
