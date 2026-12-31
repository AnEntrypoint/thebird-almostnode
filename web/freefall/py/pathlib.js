import { FileExistsError, FileNotFoundError, TypeError, ValueError, cls, takeKw, tup } from './core.js';
import * as os from './os.js';
import { fs } from './vfs.js';

const tidy = (text) => {
  const out = text.split('/').filter((p, i) => p !== '.' && (p !== '' || i === 0)).join('/');
  if (text.startsWith('/')) return out === '' ? '/' : out.startsWith('/') ? out : `/${out}`;
  return out || '.';
};
const glob = (pattern) => new RegExp(`^${pattern.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]')}$`);

export const Path = cls(
  class Path {
    constructor(...parts) {
      this.text = tidy(parts.length ? os.path.join(...parts.map(os.fspath)) : '.');
    }
    static home() {
      return new Path(os.environ.get('HOME', '/home/user'));
    }
    static cwd() {
      return new Path(os.getcwd());
    }
    __fspath__() {
      return this.text;
    }
    __str__() {
      return this.text;
    }
    __repr__() {
      return `PosixPath('${this.text}')`;
    }
    __eq__(other) {
      return other instanceof Path && other.text === this.text;
    }
    __hashkey__() {
      return `path:${this.text}`;
    }
    __lt__(other) {
      return this.text < other.text;
    }
    __truediv__(other) {
      return new Path(this.text, os.fspath(other));
    }
    __rtruediv__(other) {
      return new Path(os.fspath(other), this.text);
    }
    joinpath(...parts) {
      return new Path(this.text, ...parts);
    }
    as_posix() {
      return this.text;
    }
    as_uri() {
      if (!this.text.startsWith('/')) throw new ValueError("relative path can't be expressed as a file URI");
      return `file://${this.text.split('/').map(encodeURIComponent).join('/')}`;
    }
    get name() {
      return this.text === '/' || this.text === '.' ? '' : this.text.slice(this.text.lastIndexOf('/') + 1);
    }
    get suffix() {
      const i = this.name.lastIndexOf('.');
      return i > 0 && i < this.name.length - 1 ? this.name.slice(i) : '';
    }
    get stem() {
      return this.suffix ? this.name.slice(0, -this.suffix.length) : this.name;
    }
    get parent() {
      const i = this.text.lastIndexOf('/');
      if (i < 0) return new Path('.');
      return new Path(this.text.slice(0, i) || '/');
    }
    get parents() {
      const out = [];
      for (let at = this; at.parent.text !== at.text; at = at.parent) out.push(at.parent);
      return tup(...out);
    }
    get parts() {
      const parts = this.text.split('/').filter(Boolean);
      return tup(...(this.text.startsWith('/') ? ['/', ...parts] : this.text === '.' ? [] : parts));
    }
    with_name(name) {
      if (!this.name) throw new ValueError(`${this.__repr__()} has an empty name`);
      return this.parent.__truediv__(name);
    }
    with_suffix(suffix) {
      return this.with_name(this.stem + suffix);
    }
    is_absolute() {
      return this.text.startsWith('/');
    }
    relative_to(other) {
      const base = new Path(other).text.replace(/\/$/, '');
      if (this.text === base) return new Path('.');
      if (!this.text.startsWith(`${base}/`)) throw new ValueError(`'${this.text}' is not in the subpath of '${base}'`);
      return new Path(this.text.slice(base.length + 1));
    }
    is_relative_to(other) {
      const base = new Path(other).text.replace(/\/$/, '');
      return this.text === base || this.text.startsWith(`${base}/`);
    }
    expanduser() {
      return new Path(os.path.expanduser(this.text));
    }
    absolute() {
      return new Path(os.path.join(os.getcwd(), this.text));
    }
    resolve() {
      return new Path(os.path.realpath(this.text));
    }
    exists() {
      return os.path.exists(this.text);
    }
    is_file() {
      return os.path.isfile(this.text);
    }
    is_dir() {
      return os.path.isdir(this.text);
    }
    symlink_to(target) {
      os.symlink(target, this.text);
    }
    is_symlink() {
      return os.path.islink(this.text);
    }
    stat() {
      return os.stat(this.text);
    }
    lstat() {
      return os.stat(this.text);
    }
    chmod(mode) {
      os.chmod(this.text, mode);
    }
    mkdir(...args) {
      const named = takeKw(args) ?? {};
      const mode = args[0] ?? named.mode ?? 0o777;
      const parents = args[1] ?? named.parents ?? false;
      const exist = args[2] ?? named.exist_ok ?? false;
      if (this.is_dir()) {
        if (!exist) throw new FileExistsError(17, 'File exists', this.text);
        return;
      }
      if (parents) os.makedirs(this.text, mode, true);
      else os.mkdir(this.text, mode);
    }
    rmdir() {
      os.rmdir(this.text);
    }
    unlink(...args) {
      const named = takeKw(args) ?? {};
      try {
        os.unlink(this.text);
      } catch (error) {
        if (!(error instanceof FileNotFoundError && (args[0] ?? named.missing_ok))) throw error;
      }
    }
    rename(target) {
      os.rename(this.text, os.fspath(target));
      return new Path(target);
    }
    replace(target) {
      return this.rename(target);
    }
    touch(...args) {
      const named = takeKw(args) ?? {};
      if (!this.exists()) fs.write(os.resolved(this.text), new Uint8Array(0), args[0] ?? named.mode);
    }
    open(...args) {
      return os.openFile(this.text, ...args);
    }
    read_bytes() {
      return fs.read(os.resolved(this.text)).slice();
    }
    read_text(...args) {
      const named = takeKw(args) ?? {};
      return os.textDecode(this.read_bytes(), args[0] ?? named.encoding, args[1] ?? named.errors, args[2] ?? named.newline ?? null);
    }
    write_bytes(data) {
      fs.write(os.resolved(this.text), new Uint8Array(data));
      return data.length;
    }
    write_text(text, ...args) {
      const named = takeKw(args) ?? {};
      if (typeof text !== 'string') throw new TypeError(`data must be str, not ${text?.constructor?.name ?? typeof text}`);
      this.write_bytes(os.textEncode(text, args[0] ?? named.encoding, args[1] ?? named.errors, args[2] ?? named.newline));
      return text.length;
    }
    iterdir() {
      return os.listdir(this.text).map((name) => this.__truediv__(name));
    }
    glob(pattern) {
      const [head, ...rest] = pattern.split('/');
      if (!this.is_dir()) return [];
      const found = this.iterdir().filter((p) => glob(head).test(p.name));
      return rest.length ? found.flatMap((p) => p.glob(rest.join('/'))) : found;
    }
    rglob(pattern) {
      if (!this.is_dir()) return [];
      return [...this.glob(pattern), ...this.iterdir().filter((p) => p.is_dir()).flatMap((p) => p.rglob(pattern))];
    }
  },
);
export const PurePath = Path;
export const PosixPath = Path;
export const PurePosixPath = Path;
