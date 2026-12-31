import { FileSystem, FsError, applyLiteralEdit, assertEditable, assertWritable, detectLineEndings, normalizeLineEndings, restoreLineEndings } from '@freddie/freddie-fs';
import { ShellExecutor } from '@freddie/freddie-shell';
import { CredentialProvider } from '@freddie/freddie-credentials';
import { posix } from 'gm-lib';
import { WORKSPACE, entriesOf, typeOf } from './host-fs.js';
import { STATE_NOTE } from './shell-facts.js';
import { CREDENTIAL_REF } from './gm-link.js';

const MAX_TEXT_BYTES = 16 * 1024 * 1024;
const MAX_TIMER_MS = 2147483647;
const TIMEOUT_EXIT = 124;

const CODES = [
  [/ENOENT|no such file/i, 'FS_NOT_FOUND'],
  [/EISDIR|is a directory/i, 'FS_NOT_REGULAR_FILE'],
  [/ENOTDIR/i, 'FS_NOT_DIRECTORY'],
  [/E2BIG|larger than/i, 'FS_TOO_LARGE'],
  [/EACCES|EPERM/i, 'FS_PERMISSION_DENIED'],
];

const translate = (error, verb, path) => {
  if (error instanceof FsError) return error;
  const message = String(error?.message ?? error);
  const code = CODES.find(([pattern]) => pattern.test(message))?.[1] ?? 'FS_IO_ERROR';
  return new FsError(`cannot ${verb} "${path}": ${message}`, code, { cause: error });
};

const refuse = (code, message) => {
  throw new FsError(message, code);
};

const aborted = (signal) => signal?.aborted && refuse('FS_ABORTED', 'aborted');

const KINDS = { file: ['not a regular file', 'FS_NOT_REGULAR_FILE'], directory: ['not a directory', 'FS_NOT_DIRECTORY'] };

export class ThebirdFileSystem extends FileSystem {
  static inject = ['thebirdHost'];

  async call(verb, path, payload, signal) {
    aborted(signal);
    try {
      return await this.ctx.thebirdHost.fsOp(payload);
    } catch (error) {
      throw translate(error, verb, path);
    }
  }

  async resolve(path, opts) {
    aborted(opts?.signal);
    const absolute = posix.resolve(opts?.cwd ?? WORKSPACE, String(path));
    return { targetKey: absolute, displayPath: absolute };
  }

  processPath(target) {
    return String(target.targetKey);
  }

  fileUrl(target) {
    return `file://${encodeURI(this.processPath(target))}`;
  }

  contains(parent, child) {
    const relative = posix.relative(this.processPath(parent), this.processPath(child));
    return relative === '' || (relative !== '..' && !relative.startsWith('../') && !posix.isAbsolute(relative));
  }

  async info(path, signal) {
    const stat = await this.call('stat', path, { op: 'stat', path }, signal);
    return stat.exists ? { version: `${stat.mtimeMs}:${stat.size}`, type: typeOf(stat), size: stat.size } : undefined;
  }

  stat(target, signal) {
    return this.info(target.targetKey, signal);
  }

  lstat(path, opts, signal) {
    if (path.trim().length === 0) refuse('FS_NOT_FOUND', 'file_path must be a non-empty string');
    return this.info(posix.resolve(opts?.cwd ?? WORKSPACE, path), signal);
  }

  async expect(target, verb, type, signal) {
    const info = await this.info(target.targetKey, signal);
    if (info === undefined) refuse('FS_NOT_FOUND', `cannot ${verb} "${target.displayPath}": not found`);
    if (info.type !== type) refuse(KINDS[type][1], `cannot ${verb} "${target.displayPath}": ${KINDS[type][0]}`);
    return info;
  }

  async readText(target, signal) {
    await this.expect(target, 'read', 'file', signal);
    const result = await this.call('read', target.displayPath, { op: 'read', path: target.targetKey, maxBytes: MAX_TEXT_BYTES }, signal);
    if (result.binary) refuse('FS_NOT_TEXT', `cannot read "${target.displayPath}": binary file`);
    return result.text;
  }

  async *streamText(target, signal) {
    yield await this.readText(target, signal);
  }

  async readBytes(target, signal, maxBytes) {
    const info = await this.expect(target, 'read', 'file', signal);
    if (info.size > maxBytes) refuse('FS_TOO_LARGE', `cannot read "${target.displayPath}": ${info.size} bytes exceeds the ${maxBytes}-byte limit`);
    const { base64 } = await this.call('read', target.displayPath, { op: 'readBase64', path: target.targetKey }, signal);
    return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  }

  async listDir(target, signal) {
    await this.expect(target, 'list', 'directory', signal);
    const listing = await this.call('list', target.displayPath, { op: 'list', path: target.targetKey }, signal);
    return Promise.all(entriesOf(listing).map(async ({ name, directory }) => {
      const path = posix.join(target.displayPath, name);
      const size = directory ? undefined : (await this.info(path, signal))?.size;
      return { name, type: directory ? 'directory' : 'file', target: { targetKey: path, displayPath: path }, ...(size === undefined ? {} : { size }) };
    }));
  }

  put(target, content, signal) {
    return this.call('write', target.displayPath, { op: 'write', path: target.targetKey, content }, signal);
  }

  async writeText(target, content, expected, signal) {
    const existing = await this.info(target.targetKey, signal);
    assertWritable(existing, expected, target.displayPath);
    const before = existing ? normalizeLineEndings(await this.readText(target, signal).catch(() => '')) : null;
    await this.put(target, content, signal);
    const after = await this.info(target.targetKey, signal);
    return { operation: existing ? 'update' : 'create', version: after.version, before, after: normalizeLineEndings(content) };
  }

  async editText(target, edit, expected, signal) {
    assertEditable(await this.info(target.targetKey, signal), expected, target.displayPath);
    const raw = await this.readText(target, signal);
    const original = normalizeLineEndings(raw);
    const edited = applyLiteralEdit(original, edit.oldString, edit.newString, edit.replaceAll, target.displayPath).content;
    await this.put(target, restoreLineEndings(edited, detectLineEndings(raw)), signal);
    const after = await this.info(target.targetKey, signal);
    return { version: after.version, before: original, after: edited };
  }
}

const LATE_RESULT_MS = 3500;

const quote = (value) => `'${String(value).replace(/'/g, "'\\''")}'`;

export class ThebirdShell extends ShellExecutor {
  static inject = ['thebirdHost'];

  get stateNote() {
    return STATE_NOTE;
  }

  resolve(request) {
    return {
      command: request.command,
      workdir: request.workdir ?? WORKSPACE,
      timeoutMs: request.timeoutMs ?? 0,
      stdoutMaxBytes: request.stdoutMaxBytes ?? 64_000,
      ...Object.fromEntries(['signal', 'stdin', 'env', 'freddieEnv'].filter((key) => request[key] !== undefined).map((key) => [key, request[key]])),
      sandboxPolicy: request.sandboxPolicy,
    };
  }

  script(spec) {
    const exports = Object.entries({ ...spec.env, ...spec.freddieEnv }).map(([key, value]) => `export ${key}=${quote(value)}`);
    return [...exports, `cd ${quote(spec.workdir)}`, spec.command].join('\n');
  }

  ensureHome(spec) {
    const path = spec.freddieEnv?.FREDDIE_HOME;
    if (path === undefined) return undefined;
    this.home ??= Promise.resolve(this.ctx.thebirdHost.fsOp({ op: 'mkdir', path, recursive: true })).catch((error) => {
      this.home = undefined;
      throw error;
    });
    return this.home;
  }

  async workdirProblem(spec) {
    if (spec.workdir === WORKSPACE) return undefined;
    const stat = await this.ctx.thebirdHost.fsOp?.({ op: 'stat', path: spec.workdir });
    if (stat === undefined) return undefined;
    if (!stat.exists) return `workdir ${spec.workdir}: no such directory`;
    return typeOf(stat) === 'directory' ? undefined : `workdir ${spec.workdir}: not a directory`;
  }

  async run(spec) {
    const { thebirdHost } = this.ctx;
    await this.ensureHome(spec);
    const problem = await this.workdirProblem(spec);
    if (problem !== undefined) return { exitCode: 1, signal: null, timedOut: false, aborted: false, timeoutMs: spec.timeoutMs, stdout: { text: '', truncated: false }, stderr: { text: `${problem}\n`, truncated: false } };
    if (spec.signal?.aborted) return { exitCode: 130, signal: null, timedOut: false, aborted: true, timeoutMs: spec.timeoutMs, stdout: { text: '', truncated: false }, stderr: { text: '', truncated: false } };
    let timer;
    let timedOut = false;
    let cancel;
    const key = crypto.randomUUID();
    try {
      const running = Promise.resolve(thebirdHost.bash(this.script(spec), { key }));
      running.catch(() => {});
      const stopped = new Promise((resolve) => {
        cancel = () => {
          thebirdHost.cancelBash?.(key);
          resolve(Promise.race([running.catch(() => ({})), new Promise((settle) => setTimeout(settle, LATE_RESULT_MS))]));
        };
      });
      spec.signal?.addEventListener('abort', cancel, { once: true });
      if (spec.timeoutMs > 0) timer = setTimeout(() => {
        timedOut = true;
        cancel();
      }, Math.min(spec.timeoutMs, MAX_TIMER_MS));
      const result = (await Promise.race([running, stopped])) ?? {};
      const text = String(result.output ?? '');
      const clipped = text.length > spec.stdoutMaxBytes;
      return {
        exitCode: timedOut ? TIMEOUT_EXIT : result.exitCode ?? (result.ok === false ? 1 : 0),
        signal: timedOut ? null : result.signal ?? null,
        timedOut,
        aborted: spec.signal?.aborted === true,
        timeoutMs: spec.timeoutMs,
        stdout: { text: clipped ? text.slice(-spec.stdoutMaxBytes) : text, truncated: clipped },
        stderr: { text: '', truncated: false },
      };
    } finally {
      clearTimeout(timer);
      spec.signal?.removeEventListener('abort', cancel);
    }
  }

  start(spec) {
    const { thebirdHost } = this.ctx;
    if (typeof thebirdHost.bashStart !== 'function') throw new Error('a background process is not available: this host has no background shell (it supplies no bashStart)');
    const id = Promise.resolve(this.ensureHome(spec)).then(() => this.workdirProblem(spec)).then((problem) => {
      if (problem !== undefined) throw new Error(problem);
      return thebirdHost.bashStart(this.script(spec));
    });
    let output = '';
    let delivered = 0;
    const proc = {
      status: 'running',
      exitCode: null,
      signal: null,
      done: id.then((jobId) => thebirdHost.bashWait(jobId)).then((result) => {
        output = String(result.output ?? '');
        proc.exitCode = result.exitCode ?? 0;
        if (proc.status === 'running') proc.status = 'completed';
      }, (error) => {
        output = `spawn failed: ${String(error?.message ?? error)}`;
        proc.status = 'killed';
      }),
      readOutput: () => {
        const delta = output.slice(delivered);
        delivered = output.length;
        return { delta, lossy: false };
      },
      kill: () => {
        if (proc.status !== 'running') return false;
        proc.status = 'killed';
        id.then((jobId) => thebirdHost.bashKill(jobId)).then((report) => {
          proc.killReport = report;
        }, () => {});
        return true;
      },
    };
    spec.signal?.addEventListener('abort', () => proc.kill(), { once: true });
    return proc;
  }
}

const keyOf = (host) => (typeof host.gm().apiKey === 'string' ? host.gm().apiKey : '');

export class PageCredentials extends CredentialProvider {
  static inject = ['thebirdHost'];

  constructor(ctx) {
    super(ctx);
    const { gmSync } = ctx.thebirdHost;
    if (gmSync === undefined) return;
    let held = keyOf(ctx.thebirdHost);
    ctx.effect(() => gmSync.subscribe(() => {
      const next = keyOf(ctx.thebirdHost);
      if (next === held) return;
      held = next;
      this.notifyUpdated(CREDENTIAL_REF);
    }), 'pageCredentials.gmChanges');
  }

  owns(ref) {
    return ref === CREDENTIAL_REF && this.ctx.thebirdHost.gmSync !== undefined;
  }

  async resolve(ref) {
    const value = ref === CREDENTIAL_REF ? keyOf(this.ctx.thebirdHost) : '';
    return value === '' ? undefined : { value, source: 'page' };
  }

  async describe(ref) {
    const hit = await this.resolve(ref);
    return { configured: hit !== undefined, ...hit === undefined ? {} : { source: hit.source }, writable: this.owns(ref) };
  }

  async set(ref, value) {
    if (!this.owns(ref)) throw new Error(`the page host stores only ${CREDENTIAL_REF}, the gm API key`);
    this.ctx.thebirdHost.gmSync.write({ apiKey: value });
  }

  async unset(ref) {
    await this.set(ref, '');
  }
}
