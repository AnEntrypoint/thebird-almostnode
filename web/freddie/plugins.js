import { FileSystem, FsError, applyLiteralEdit, assertEditable, assertWritable, detectLineEndings, normalizeLineEndings, restoreLineEndings } from '@freddie/freddie-fs';
import { ShellExecutor } from '@freddie/freddie-shell';
import { CredentialProvider } from '@freddie/freddie-credentials';
import { posix } from '../shims/path.js';
import { WORKSPACE, entriesOf, typeOf } from './host-fs.js';

const MAX_TEXT_BYTES = 16 * 1024 * 1024;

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

const quote = (value) => `'${String(value).replace(/'/g, "'\\''")}'`;

export class ThebirdShell extends ShellExecutor {
  static inject = ['thebirdHost'];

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

  async run(spec) {
    const { thebirdHost } = this.ctx;
    const exports = Object.entries({ ...spec.env, ...spec.freddieEnv }).map(([key, value]) => `export ${key}=${quote(value)}`);
    const command = [...exports, `cd ${quote(spec.workdir)}`, spec.command].join('\n');
    const cancel = () => thebirdHost.cancelBash?.();
    spec.signal?.addEventListener('abort', cancel, { once: true });
    try {
      const result = await thebirdHost.bash(command);
      const text = String(result.output ?? '');
      const clipped = text.length > spec.stdoutMaxBytes;
      return {
        exitCode: result.exitCode ?? (result.ok === false ? 1 : 0),
        signal: result.signal ?? null,
        timedOut: false,
        aborted: spec.signal?.aborted === true,
        timeoutMs: spec.timeoutMs,
        stdout: { text: clipped ? text.slice(-spec.stdoutMaxBytes) : text, truncated: clipped },
        stderr: { text: '', truncated: false },
      };
    } finally {
      spec.signal?.removeEventListener('abort', cancel);
    }
  }

  start() {
    throw new Error('a background process is not available: the page shell runs one command at a time');
  }
}

const owned = async () => {
  throw new Error('the page host owns its credentials');
};

export class PageCredentials extends CredentialProvider {
  static inject = ['thebirdHost'];

  async resolve(ref) {
    const value = (await this.ctx.thebirdHost.credentials?.(ref)) ?? undefined;
    return value === undefined || value === '' ? undefined : { value, source: 'page' };
  }

  async describe(ref) {
    return { ref, set: (await this.resolve(ref)) !== undefined, source: 'page' };
  }

  set = owned;
  unset = owned;
}
