import { takeKw, tup } from './core.js';
import * as os from './os.js';
import { rmtree } from './shutil.js';

export const gettempdir = () => '/tmp';
const name = (named, args) => {
  const suffix = args[0] ?? named.suffix ?? '';
  const prefix = args[1] ?? named.prefix ?? 'tmp';
  const dir = os.fspath(args[2] ?? named.dir ?? gettempdir());
  os.makedirs(dir, 0o700, true);
  return `${dir.replace(/\/$/, '')}/${prefix}${crypto.randomUUID().slice(0, 8)}${suffix}`;
};
export const mkstemp = (...args) => {
  const named = takeKw(args) ?? {};
  const path = name(named, args);
  return tup(os.open(path, os.O_CREAT | os.O_EXCL | os.O_RDWR, 0o600), path);
};
export const mkdtemp = (...args) => {
  const named = takeKw(args) ?? {};
  const path = name(named, args);
  os.mkdir(path, 0o700);
  return path;
};
export const TemporaryDirectory = (...args) => {
  const named = takeKw(args) ?? {};
  const path = name(named, args);
  os.mkdir(path, 0o700);
  const cleanup = () => rmtree(path, true);
  return {
    name: path,
    cleanup,
    __enter__: () => path,
    __exit__: () => {
      cleanup();
      return false;
    },
  };
};
export const NamedTemporaryFile = (...args) => {
  const named = takeKw(args) ?? {};
  const path = name(named, []);
  const file = os.openFile(path, args[0] ?? named.mode ?? 'w+b');
  const close = file.close.bind(file);
  file.close = () => {
    close();
    if (named.delete ?? true) os.unlink(path);
  };
  return file;
};
