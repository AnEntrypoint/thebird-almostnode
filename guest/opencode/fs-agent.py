import errno
import json
import os
import shutil
import stat
import struct
import sys
import tempfile

read = sys.stdin.buffer.read
write = sys.stdout.buffer.write
flush = sys.stdout.buffer.flush


def described(info):
    return [info.st_dev, info.st_ino, info.st_mode, info.st_nlink, info.st_uid, info.st_gid, info.st_rdev, info.st_size, info.st_blksize, info.st_blocks, info.st_atime_ns / 1e6, info.st_mtime_ns / 1e6, info.st_ctime_ns / 1e6]


def walk(root, recursive):
    found = []
    pending = ['']
    while pending:
        base = pending.pop()
        with os.scandir(os.path.join(root, base) if base else root) as entries:
            for entry in entries:
                name = base + '/' + entry.name if base else entry.name
                try:
                    mode = stat.S_IFMT(entry.stat(follow_symlinks=False).st_mode)
                except FileNotFoundError:
                    continue
                found.append([name, mode])
                if recursive and mode == stat.S_IFDIR:
                    pending.append(name)
    return found


def drain(fd):
    chunks = []
    while True:
        chunk = os.read(fd, 1 << 20)
        if not chunk:
            return b''.join(chunks)
        chunks.append(chunk)


def fill(fd, body):
    view = memoryview(body)
    while view:
        view = view[os.write(fd, view):]


def readfile(a, body):
    fd = os.open(a['path'], a.get('flags', 0))
    try:
        return None, drain(fd)
    finally:
        os.close(fd)


def writefile(a, body):
    fd = os.open(a['path'], a['flags'], a['mode'])
    try:
        fill(fd, body)
    finally:
        os.close(fd)


def mkdir(a, body):
    path = a['path']
    if not a['recursive']:
        os.mkdir(path, a['mode'])
        return None
    first = None
    probe = path
    while probe and not os.path.lexists(probe):
        first = probe
        probe = os.path.dirname(probe)
    os.makedirs(path, a['mode'], exist_ok=True)
    return first


def remove(a, body):
    path = a['path']
    try:
        info = os.lstat(path)
        if stat.S_ISDIR(info.st_mode):
            if not a['recursive']:
                raise OSError(errno.EISDIR, 'Is a directory')
            shutil.rmtree(path)
        else:
            os.unlink(path)
    except FileNotFoundError:
        if not a['force']:
            raise


def copy(a, body):
    if a['exclusive'] and os.path.lexists(a['to']):
        raise OSError(errno.EEXIST, 'File exists')
    shutil.copyfile(a['path'], a['to'])
    shutil.copymode(a['path'], a['to'])


def tree(a, body):
    path, to = a['path'], a['to']
    if os.path.isdir(path):
        if not a['recursive']:
            raise OSError(errno.EISDIR, 'Is a directory')
        shutil.copytree(path, to, symlinks=True, dirs_exist_ok=True)
        return
    if os.path.lexists(to) and not a['force']:
        if a['errorOnExist']:
            raise OSError(errno.EEXIST, 'File exists')
        return
    shutil.copy2(path, to, follow_symlinks=False)


def access(a, body):
    if not os.access(a['path'], a['mode']):
        os.stat(a['path'])
        raise OSError(errno.EACCES, 'Permission denied')


def realpath(a, body):
    os.stat(a['path'])
    return os.path.realpath(a['path'])


def utimes(a, body):
    os.utime(a['path'], (a['atime'], a['mtime']), follow_symlinks=not a.get('link'))


def statfs(a, body):
    info = os.statvfs(a['path'])
    return {'type': 0, 'bsize': info.f_bsize, 'blocks': info.f_blocks, 'bfree': info.f_bfree, 'bavail': info.f_bavail, 'files': info.f_files, 'ffree': info.f_ffree}


def pread(a, body):
    at = a['position']
    return None, os.read(a['fd'], a['length']) if at is None else os.pread(a['fd'], a['length'], at)


def pwrite(a, body):
    at = a['position']
    return os.write(a['fd'], body) if at is None else os.pwrite(a['fd'], body, at)


OPERATIONS = {
    'stat': lambda a, b: described(os.stat(a['path'])),
    'lstat': lambda a, b: described(os.lstat(a['path'])),
    'fstat': lambda a, b: described(os.fstat(a['fd'])),
    'statfs': statfs,
    'access': access,
    'readdir': lambda a, b: walk(a['path'], a['recursive']),
    'readfile': readfile,
    'readall': lambda a, b: (None, drain(a['fd'])),
    'writefile': writefile,
    'writeall': lambda a, b: fill(a['fd'], b),
    'mkdir': mkdir,
    'mkdtemp': lambda a, b: tempfile.mkdtemp(prefix=os.path.basename(a['path']), dir=os.path.dirname(a['path'])),
    'rm': remove,
    'rmdir': lambda a, b: os.rmdir(a['path']),
    'unlink': lambda a, b: os.unlink(a['path']),
    'rename': lambda a, b: os.replace(a['path'], a['to']),
    'copy': copy,
    'cp': tree,
    'link': lambda a, b: os.link(a['path'], a['to']),
    'symlink': lambda a, b: os.symlink(a['target'], a['path']),
    'readlink': lambda a, b: os.readlink(a['path']),
    'realpath': realpath,
    'chmod': lambda a, b: os.chmod(a['path'], a['mode']),
    'fchmod': lambda a, b: os.fchmod(a['fd'], a['mode']),
    'chown': lambda a, b: os.chown(a['path'], a['uid'], a['gid'], follow_symlinks=not a.get('link')),
    'fchown': lambda a, b: os.fchown(a['fd'], a['uid'], a['gid']),
    'utimes': utimes,
    'futimes': lambda a, b: os.utime(a['fd'], (a['atime'], a['mtime'])),
    'truncate': lambda a, b: os.truncate(a['path'], a['length']),
    'ftruncate': lambda a, b: os.ftruncate(a['fd'], a['length']),
    'fsync': lambda a, b: os.fsync(a['fd']),
    'open': lambda a, b: os.open(a['path'], a['flags'], a['mode']),
    'close': lambda a, b: os.close(a['fd']),
    'pread': pread,
    'pwrite': pwrite,
}


def answer(header, body=b''):
    head = json.dumps(header, separators=(',', ':')).encode('utf-8', 'surrogatepass')
    write(struct.pack('<II', 4 + len(head) + len(body), len(head)))
    write(head)
    write(body)
    flush()


def serve():
    os.umask(0o022)
    while True:
        prefix = read(8)
        if len(prefix) < 8:
            return
        total, size = struct.unpack('<II', prefix)
        header = json.loads(read(size))
        body = read(total - 4 - size)
        try:
            result = OPERATIONS[header['op']](header['args'], body)
            if isinstance(result, tuple):
                answer({'id': header['id'], 'result': result[0]}, result[1])
            else:
                answer({'id': header['id'], 'result': result})
        except OSError as error:
            code = errno.errorcode.get(error.errno, 'EIO')
            name = header['args'].get('path', '')
            answer({'id': header['id'], 'error': {'code': code, 'errno': error.errno, 'message': f"{code}: {error.strerror}, {header['op']} '{name}'"}})
        except (ValueError, KeyError, TypeError) as error:
            answer({'id': header['id'], 'error': {'code': 'EINVAL', 'errno': errno.EINVAL, 'message': f"EINVAL: {error}, {header['op']}"}})


serve()
