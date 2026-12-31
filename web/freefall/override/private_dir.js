import * as $ from '../py/rt.js';
import * as os from '../py/os.js';
import { Path } from '../py/pathlib.js';

export const __name__ = 'freefall.private_dir';
export const make_private_dir = (path) => {
  Path(path).mkdir($.kw({ mode: 0o700, parents: true, exist_ok: true }));
};
export const ensure_private_dir = (path, label) => {
  const folder = Path(path);
  folder.mkdir($.kw({ mode: 0o700, exist_ok: true }));
  let info = folder.stat();
  if (info.st_uid === os.getuid() && info.st_mode & 0o077 && !(info.st_mode & 0o022)) {
    folder.chmod(0o700);
    info = folder.stat();
  }
  if (info.st_uid !== os.getuid() || info.st_mode & 0o077) throw $.PermissionError(`${label} must be private (0700)`);
};
