import { Buffer } from './shims/buffer.js';
import { existsSync, flushFs, hydrate, mkdirSync, onFlush, pathFrom, readdirSync, refreshFromDisk, writeFileSync } from './shims/fs.js';
import { withFreshReads } from './fresh-fs-op.js';
import { createShell } from './bash-shell.js';
import { baseHref } from './thebird-base.js';
import { createFsOps, posix } from 'gm-lib';
import * as shimFs from './shims/fs.js';
import { page } from './page-link.js';
import { subscribeLocalServers } from './local-servers.js';
import { runCodeOnEngine } from './gm-code-runner.js';
import { changesOf } from './agent-events.js';
import { noticed } from './save-notice.js';
import { createPortBridge } from './port-bridge.js';
import { useHelpersOfPage } from './page-helper.js';

const fsOp = withFreshReads(createFsOps(shimFs), refreshFromDisk);
const WORKSPACE = '/workspace';
const WORKSPACE_PACKAGE = { name: 'workspace', private: true, scripts: {} };
const seedWorkspace = (origin) => {
  mkdirSync('/tmp', { recursive: true });
  if (existsSync(`${WORKSPACE}/package.json`)) return;
  mkdirSync(WORKSPACE, { recursive: true });
  writeFileSync(`${WORKSPACE}/package.json`, `${JSON.stringify(WORKSPACE_PACKAGE, null, 2)}\n`);
};
const windowFromUrl = (search) => {
  const ms = Number(new URLSearchParams(search).get('commandTimeoutMs'));
  return Number.isFinite(ms) && ms > 0 ? ms : undefined;
};
globalThis.Buffer = Buffer;
useHelpersOfPage();

function completions(prefix, cwd) {
  const slash = prefix.lastIndexOf('/');
  const dirPart = slash === -1 ? '' : prefix.slice(0, slash + 1);
  const base = prefix.slice(slash + 1);
  let entries;
  try {
    entries = readdirSync(pathFrom(cwd, dirPart || '.'), { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter((entry) => entry.name.startsWith(base) && (!entry.name.startsWith('.') || base.startsWith('.')))
    .map((entry) => dirPart + entry.name + (entry.isDirectory() ? '/' : ''))
    .sort();
}

try {
  await hydrate();
  mkdirSync(WORKSPACE, { recursive: true });
  seedWorkspace(baseHref);
  await flushFs();
  onFlush((pending) => {
    const changes = changesOf(pending);
    if (changes.length) page.post.files(changes);
  });
  const limit = windowFromUrl(self.location.search);
  const shell = await createShell({ cwd: WORKSPACE, commandTimeoutMs: limit, lasting: true });
  let toolShell = null;
  let toolBoot = null;
  const toolReady = () => {
    toolBoot ??= createShell({ cwd: WORKSPACE, commandTimeoutMs: limit }).then((created) => {
      toolShell = created;
      return created;
    });
    return toolBoot;
  };
  const toolJobs = new Map();
  let toolJobCount = 0;
  let queue = Promise.resolve();
  const serial = (work) => (...args) => {
    const turn = queue.then(() => work(...args));
    queue = turn.catch(() => {});
    return turn;
  };
  const flushed = (work) => async (...args) => {
    try {
      return await work(...args);
    } finally {
      await flushFs();
    }
  };
  Object.assign(page.table, {
    run: serial(noticed(flushFs, (command, gm) => {
      globalThis.THEBIRD_GM = gm;
      return shell.run(command, { onOutput: (stdout, stderr) => page.post.output(stdout + stderr) });
    }, (notice) => page.post.output(notice))),
    complete: serial(flushed((prefix, { command = false } = {}) => (command ? shell.commands().filter((name) => name.startsWith(prefix)) : completions(prefix, shell.cwd())))),
    cwd: serial(flushed(() => shell.cwd())),
    async tool(command) {
      page.post.stage(this.id, 'received', Math.round(performance.now()));
      const shell = await toolReady();
      const result = await noticed(flushFs, () => shell.run(command))();
      page.post.stage(this.id, 'flushed', Math.round(performance.now()));
      return result;
    },
    async toolStart(command) {
      const shell = await toolReady();
      toolJobCount += 1;
      toolJobs.set(toolJobCount, shell.spawn(command));
      return toolJobCount;
    },
    async toolWait(id) {
      const job = toolJobs.get(id);
      if (!job) throw new Error(`no background command ${id}`);
      return noticed(flushFs, async () => {
        try {
          const { exitCode, output } = await job.done;
          return { exitCode, output };
        } catch (error) {
          return { exitCode: 1, output: String(error?.message ?? error) };
        } finally {
          toolJobs.delete(id);
        }
      })();
    },
    async toolKill(id) {
      const job = toolJobs.get(id);
      if (!job) return { killed: false, settled: true, children: 0, unconfirmed: [] };
      const sent = job.kill();
      return { killed: sent.killed, ...(await job.settle()) };
    },
    cancel: () => shell.cancel(),
    cancelTool: () => toolShell?.cancel(),
    resize: (cols, rows) => shell.resize({ cols, rows }),
    ...createPortBridge(),
    fsOp: flushed(fsOp),
    runCode(payload) {
      const { signal } = this;
      return flushed(runCodeOnEngine)({ ...payload, vfs: shell.engine.vfs, call: (name, args) => page.verb(payload.id, name, args), signal });
    },
    hasServer: (port) => shell.engine.servers().includes(port),
  });
  Object.assign(page.table, { stopServer: (port) => shell.engine.stop(port) });
  subscribeLocalServers(() => page.post.servers(shell.engine.servers()));
  page.post.servers(shell.engine.servers());
  await flushFs();
  page.post.ready();
} catch (err) {
  page.post.ready(err.message);
}
