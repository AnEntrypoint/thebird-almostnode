import { FileSystem, FsError } from '@freddie/freddie-fs';
import { ShellExecutor } from '@freddie/freddie-shell';
import { CredentialProvider } from '@freddie/freddie-credentials';
import { posix } from '../shims/path.js';

const WORKSPACE = '/workspace';
const MAX_TEXT_BYTES = 16 * 1024 * 1024;
const decoder = new TextDecoder('utf-8', { fatal: true });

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

const aborted = (signal) => {
  if (signal?.aborted) throw new FsError('aborted', 'FS_ABORTED');
};

const typeOf = (info) => (info.type === 'file' || info.type === 'directory' || info.type === 'symlink' ? info.type : 'other');
const versionOf = (info) => `${info.mtimeMs}:${info.size}`;
const linesToLf = (text) => text.replace(/\r\n/g, '\n');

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
    return stat.exists ? { version: versionOf(stat), type: typeOf(stat), size: stat.size } : undefined;
  }

  stat(target, signal) {
    return this.info(target.targetKey, signal);
  }

  lstat(path, opts, signal) {
    if (path.trim().length === 0) throw new FsError('file_path must be a non-empty string', 'FS_NOT_FOUND');
    return this.info(posix.resolve(opts?.cwd ?? WORKSPACE, path), signal);
  }

  async regular(target, verb, signal) {
    const info = await this.info(target.targetKey, signal);
    if (info === undefined) throw new FsError(`cannot ${verb} "${target.displayPath}": not found`, 'FS_NOT_FOUND');
    if (info.type !== 'file') throw new FsError(`cannot ${verb} "${target.displayPath}": not a regular file`, 'FS_NOT_REGULAR_FILE');
    return info;
  }

  async readText(target, signal) {
    await this.regular(target, 'read', signal);
    const result = await this.call('read', target.displayPath, { op: 'read', path: target.targetKey, maxBytes: MAX_TEXT_BYTES }, signal);
    if (result.binary) throw new FsError(`cannot read "${target.displayPath}": binary file`, 'FS_NOT_TEXT');
    return result.text;
  }

  async *streamText(target, signal) {
    yield await this.readText(target, signal);
  }

  async readBytes(target, signal, maxBytes) {
    const info = await this.regular(target, 'read', signal);
    if (info.size > maxBytes) throw new FsError(`cannot read "${target.displayPath}": ${info.size} bytes exceeds the ${maxBytes}-byte limit`, 'FS_TOO_LARGE');
    const { base64 } = await this.call('read', target.displayPath, { op: 'readBase64', path: target.targetKey }, signal);
    return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  }

  async listDir(target, signal) {
    const info = await this.info(target.targetKey, signal);
    if (info === undefined) throw new FsError(`cannot list "${target.displayPath}": not found`, 'FS_NOT_FOUND');
    if (info.type !== 'directory') throw new FsError(`cannot list "${target.displayPath}": not a directory`, 'FS_NOT_DIRECTORY');
    const listing = await this.call('list', target.displayPath, { op: 'list', path: target.targetKey }, signal);
    return listing.entries.map((entry, at) => {
      const name = entry.replace(/\/$/, '');
      const path = posix.join(target.displayPath, name);
      return { name, type: listing.kinds[at] === 'directory' ? 'directory' : 'file', target: { targetKey: path, displayPath: path } };
    });
  }

  async writeText(target, content, expected, signal) {
    const existing = await this.info(target.targetKey, signal);
    if (existing && existing.type !== 'file') throw new FsError(`cannot write "${target.displayPath}": not a regular file`, 'FS_NOT_REGULAR_FILE');
    if (expected?.kind === 'replaceIfVersion') {
      if (!existing) throw new FsError(`cannot write "${target.displayPath}": file no longer exists`, 'FS_STALE_VERSION');
      if (existing.version !== expected.version) throw new FsError(`cannot write "${target.displayPath}": file changed since it was read`, 'FS_STALE_VERSION');
    } else if (expected?.kind === 'createIfAbsent' && existing) {
      throw new FsError(`cannot overwrite existing "${target.displayPath}" without reading it first`, 'FS_NOT_OBSERVED');
    }
    const before = existing ? linesToLf(await this.readText(target, signal).catch(() => '')) : null;
    await this.call('write', target.displayPath, { op: 'write', path: target.targetKey, content }, signal);
    const after = await this.info(target.targetKey, signal);
    return { operation: existing ? 'update' : 'create', version: after.version, before, after: linesToLf(content) };
  }

  async editText(target, edit, expected, signal) {
    const existing = await this.info(target.targetKey, signal);
    if (!existing) throw new FsError(`cannot edit "${target.displayPath}": file changed since it was read`, 'FS_STALE_VERSION');
    if (existing.type !== 'file') throw new FsError(`cannot edit "${target.displayPath}": not a regular file`, 'FS_NOT_REGULAR_FILE');
    if (expected && existing.version !== expected.version) throw new FsError(`cannot edit "${target.displayPath}": file changed since it was read`, 'FS_STALE_VERSION');
    const raw = await this.readText(target, signal);
    const crlf = raw.includes('\r\n');
    const original = linesToLf(raw);
    const needle = linesToLf(edit.oldString);
    if (needle.length === 0) throw new FsError('old_string must be a non-empty string', 'FS_EDIT_NOT_FOUND');
    const count = original.split(needle).length - 1;
    if (count === 0) throw new FsError(`old_string was not found in "${target.displayPath}"`, 'FS_EDIT_NOT_FOUND');
    if (!edit.replaceAll && count > 1) throw new FsError(`old_string matched ${count} times in "${target.displayPath}"; provide a more specific old_string or set replace_all to true`, 'FS_AMBIGUOUS_EDIT');
    const edited = original.split(needle).join(linesToLf(edit.newString));
    await this.call('write', target.displayPath, { op: 'write', path: target.targetKey, content: crlf ? edited.replace(/\n/g, '\r\n') : edited }, signal);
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
      ...(request.signal ? { signal: request.signal } : {}),
      ...(request.stdin !== undefined ? { stdin: request.stdin } : {}),
      ...(request.env !== undefined ? { env: request.env } : {}),
      ...(request.freddieEnv !== undefined ? { freddieEnv: request.freddieEnv } : {}),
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

export class PageCredentials extends CredentialProvider {
  static inject = ['thebirdHost'];

  async resolve(ref) {
    const value = (await this.ctx.thebirdHost.credentials?.(ref)) ?? undefined;
    return value === undefined || value === '' ? undefined : { value, source: 'page' };
  }

  async describe(ref) {
    return { ref, set: (await this.resolve(ref)) !== undefined, source: 'page' };
  }

  async set() {
    throw new Error('the page host owns its credentials');
  }

  async unset() {
    throw new Error('the page host owns its credentials');
  }
}
