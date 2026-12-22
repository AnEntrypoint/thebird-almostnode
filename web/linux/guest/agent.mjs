import { readFile } from 'node:fs/promises';
import { createNodeHost } from 'gm-lib/node';
import { link } from '../../rpc.js';
import { isWatchedPath } from '../../watched-path.js';
import { framePort } from '../frame-port.js';
import { watchFiles } from './watch-files.mjs';

const WATCH_MS = 400;
const LISTENING = '0A';
const TABLES = ['/proc/net/tcp', '/proc/net/tcp6'];

const write = process.stdout.write.bind(process.stdout);
const port = framePort(write);
const host = createNodeHost({ root: '/workspace' });
const calls = new Map();

const listening = async () => {
  const ports = new Set();
  for (const table of TABLES) {
    for (const line of (await readFile(table, 'utf8').catch(() => '')).split('\n').slice(1)) {
      const [, local, , state] = line.trim().split(/\s+/);
      if (state === LISTENING) ports.add(parseInt(local.slice(local.lastIndexOf(':') + 1), 16));
    }
  }
  return [...ports].sort((a, b) => a - b);
};

const machine = link(port, {
  fsOp: (payload) => host.fsOp(payload),
  async bash(id, command) {
    const call = new AbortController();
    calls.set(id, call);
    try {
      return await host.bash(command, { signal: call.signal });
    } finally {
      calls.delete(id);
    }
  },
  cancelBash(id) {
    calls.get(id)?.abort();
  },
  runCode(payload) {
    return host.runCode(payload, (name, args) => machine.verb(payload.id, name, args), this.signal);
  },
  watchFiles: () => watchFiles('/workspace', isWatchedPath, (changes) => machine.post.files(changes)),
  async watchServers() {
    let known = '';
    for (;;) {
      const ports = await listening();
      if (known !== ports.join()) machine.post.servers(ports);
      known = ports.join();
      await new Promise((resolve) => setTimeout(resolve, WATCH_MS));
    }
  },
});

process.stdout.write = (chunk, ...rest) => process.stderr.write(chunk, ...rest);
process.stdin.on('data', (bytes) => port.take(bytes));
process.stdin.on('end', () => process.exit(0));
machine.post.ready();
