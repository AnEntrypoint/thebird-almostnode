import { Buffer } from './shims/buffer.js';
import { existsSync, flushFs, hydrate, listFolders, mkdirSync, onFlush, readdirSync, refreshFolderPath, refreshFromDisk, syncFolders, takeWriteFailures, writeFileSync } from './shims/fs.js';
import { connectPicked, receiveFiles } from './shell-files.js';
import { exportSandbox, importSandbox } from './sandbox-archive.js';
import { withFolderReads, withFreshReads } from './fresh-fs-op.js';
import { createShell } from './bash-shell.js';
import { setAmbientEnv } from './node-engine.js';
import { baseHref } from './thebird-base.js';
import { createFsOps, posix } from 'gm-lib';
import * as shimFs from './shims/fs.js';
import { page } from './page-link.js';
import { useDesktop } from './freefall.js';
import { useCraft } from './craft-command.js';
import { useBirdman } from './birdman-command.js';
import { subscribeLocalServers } from './local-servers.js';
import { runCodeOnEngine } from './gm-code-runner.js';
import { changesOf } from './agent-events.js';
import { configureOpencode, provideShell, serveOpencode } from './opencode/host.js';
import { hostDrive } from './drive/host.js';
import { warmPython } from './python-in-page.js';
import { resize, type } from './tty.js';
import { addProcessSource, listProcesses, onProcesses, processesChanged, stopProcess } from './processes.js';

useDesktop({
  offered: () => page.request({ name: 'desktop', op: 'offered' }),
  call: (op, args, { signal } = {}) => page.request({ name: 'desktop', op, args }, signal),
});
const pageTool = (tool) => (input, signal) => page.request({ name: 'tool', tool, input }, signal);
useCraft(pageTool('thebird_craft'));
useBirdman(pageTool('thebird_browser'));
const fsOp = withFreshReads(withFolderReads(createFsOps(shimFs), refreshFolderPath), refreshFromDisk);
const WORKSPACE = '/workspace';
const WORKSPACE_PACKAGE = `${JSON.stringify({ name: 'workspace', private: true, scripts: {} }, null, 2)}\n`;
const seedWorkspace = (origin) => {
  mkdirSync('/tmp', { recursive: true });
  if (existsSync(`${WORKSPACE}/package.json`)) return;
  mkdirSync(WORKSPACE, { recursive: true });
  writeFileSync(`${WORKSPACE}/package.json`, WORKSPACE_PACKAGE);
};
const windowFromUrl = (search) => {
  const ms = Number(new URLSearchParams(search).get('commandTimeoutMs'));
  return Number.isFinite(ms) && ms > 0 ? ms : undefined;
};
globalThis.Buffer = Buffer;

function completions(prefix, cwd) {
  const slash = prefix.lastIndexOf('/');
  const dirPart = slash === -1 ? '' : prefix.slice(0, slash + 1);
  const base = prefix.slice(slash + 1);
  let entries;
  try {
    entries = readdirSync(posix.resolve(cwd, dirPart || '.'), { withFileTypes: true });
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
  const shell = await createShell({ cwd: WORKSPACE, commandTimeoutMs: limit, terminal: true });
  provideShell(shell.engine);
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
  let toolStops = 0;
  const stoppedKeys = new Set();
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
  const withWarnings = (result) => {
    const failed = takeWriteFailures();
    return failed.length ? { ...result, output: `${result.output}warning: not written to your computer: ${failed.join('; ')}\n` } : result;
  };
  const runInShell = flushed(async (command, gm) => {
    globalThis.THEBIRD_GM = gm;
    await syncFolders();
    return shell.run(command, { onOutput: (stdout, stderr) => page.post.output(stdout + stderr) });
  });
  const serveGui = serial(flushed(async (port) => {
    await shell.engine.exec(':');
    await serveOpencode(port, { cwd: shell.cwd(), env: shell.engine.environment(), fail: (message) => page.post.opencodeFailed(message) });
  }));
  Object.assign(page.table, {
    opencodeServe() {
      return serveGui(this.ports[0]);
    },
    settings: ({ env, opencode }) => {
      setAmbientEnv(env);
      configureOpencode(opencode);
    },
    run: serial(async (command, gm) => withWarnings(await runInShell(command, gm))),
    receiveFiles: flushed((entries) => receiveFiles(shell.cwd(), entries)),
    folderList: () => listFolders(),
    folderAttach: flushed((picked) => connectPicked(picked)),
    sandboxExport: flushed(() => exportSandbox()),
    sandboxImport: serial(flushed((bytes) => importSandbox(bytes))),
    complete: serial(flushed((prefix, { command = false } = {}) => (command ? shell.commands().filter((name) => name.startsWith(prefix)) : completions(prefix, shell.cwd())))),
    cwd: serial(flushed(() => shell.cwd())),
    async tool(command, key) {
      page.post.stage(this.id, 'received', Math.round(performance.now()));
      const stopsBefore = toolStops;
      await syncFolders();
      const shell = await toolReady();
      if (toolStops !== stopsBefore || stoppedKeys.delete(key)) return { ok: false, exitCode: 130, signal: null, output: 'cancelled\n' };
      const result = await shell.run(command, { key });
      stoppedKeys.delete(key);
      await flushFs();
      page.post.stage(this.id, 'flushed', Math.round(performance.now()));
      return withWarnings(result);
    },
    async toolStart(command) {
      const shell = await toolReady();
      await syncFolders();
      toolJobCount += 1;
      const job = shell.spawn(command);
      job.command = command;
      toolJobs.set(toolJobCount, job);
      const ended = () => {
        job.ended = true;
        processesChanged();
      };
      job.done.then(ended, ended);
      processesChanged();
      return toolJobCount;
    },
    async toolWait(id) {
      const job = toolJobs.get(id);
      if (!job) throw new Error(`no background command ${id}`);
      try {
        const { exitCode, output } = await job.done;
        return { exitCode, output };
      } catch (error) {
        return { exitCode: 1, output: String(error?.message ?? error) };
      } finally {
        toolJobs.delete(id);
        await flushFs();
      }
    },
    async toolKill(id) {
      const job = toolJobs.get(id);
      if (!job) return { killed: false, settled: true, children: 0, unconfirmed: [] };
      const sent = job.kill();
      return { killed: sent.killed, ...(await job.settle()) };
    },
    cancel: () => shell.cancel(),
    warmPython: () => warmPython(),
    typed: (text) => type(text),
    stopProcess: (key) => stopProcess(key),
    cancelTool: (key) => {
      if (key === undefined) toolStops += 1;
      else stoppedKeys.add(key);
      return toolShell?.cancel(key);
    },
    resize: (cols, rows) => {
      shell.resize({ cols, rows });
      resize(cols, rows);
    },
    bridge: ({ port, method, path, headers, body }) => shell.engine.request(port, { method, path, headers, body }),
    fsOp: flushed(fsOp),
    runCode(payload) {
      const { signal } = this;
      return flushed(runCodeOnEngine)({ ...payload, vfs: shell.engine.vfs, call: (name, args) => page.verb(payload.id, name, args), signal });
    },
    hasServer: (port) => shell.engine.servers().includes(port),
  });
  Object.assign(page.table, { stopServer: (port) => shell.engine.stop(port) });
  addProcessSource(() => shell.jobList().map((job) => ({ key: `job:${job.id}`, pid: job.pid, kind: `job %${job.id}`, command: job.command, stop: job.stop })));
  addProcessSource(() => [...toolJobs].filter(([, job]) => !job.ended).map(([id, job]) => ({ key: `agent:${id}`, kind: 'agent', command: job.command, stop: () => job.kill() })));
  addProcessSource(() => shell.engine.servers().map((port) => ({ key: `port:${port}`, kind: 'server', command: `localhost:${port}`, stop: () => shell.engine.stop(port) })));
  const publish = () => page.post.processes(listProcesses().map(({ key, kind, command, pid }) => ({ key, kind, command, pid })));
  shell.onJobs(publish);
  onProcesses(publish);
  subscribeLocalServers(() => {
    page.post.servers(shell.engine.servers());
    publish();
  });
  page.post.servers(shell.engine.servers());
  serial(flushed(async () => {
    const { output } = await shell.loadRc();
    if (output) page.post.output(output);
  }))().catch((error) => page.post.output(`bash: ${error.message}\n`));
  await flushFs();
  page.post.ready();
  hostDrive({ root: WORKSPACE, seed: { path: `${WORKSPACE}/package.json`, text: WORKSPACE_PACKAGE } });
} catch (err) {
  page.post.ready(err.message);
}
