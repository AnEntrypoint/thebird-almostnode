import { link } from './rpc.js';
const WORKSPACE = '/workspace';
const PYODIDE_HOSTS = ['https://cdn.jsdelivr.net/pyodide/v314.0.7/full/', 'https://fastly.jsdelivr.net/pyodide/v314.0.7/full/'];
const INDEX_URL = 'https://pyodide.invalid/v314.0.7/';
const MICROPIP_WHEEL = 'micropip-0.11.1-py3-none-any.whl';
const SKIPPED = /^\/workspace\/\.(thebird|git)(\/|$)/;
const SHARED = /^\/(workspace|tmp)(\/|$)/;
export const JOURNAL = `import os, sys
_thebird_touched = set()
_thebird_write = os.O_WRONLY | os.O_RDWR | os.O_APPEND | os.O_CREAT | os.O_TRUNC
def _thebird_journal(event, args):
    if event == 'open' and isinstance(args[0], str):
        writes = (isinstance(args[1], str) and any(c in args[1] for c in 'wax+')) or (isinstance(args[2], int) and args[2] & _thebird_write)
        if writes:
            _thebird_touched.add(os.path.abspath(args[0]))
    elif event in ('os.mkdir', 'os.remove', 'os.rmdir', 'os.rename', 'os.replace', 'sqlite3.connect') and isinstance(args[0], str):
        _thebird_touched.add(os.path.abspath(args[0]))
        if len(args) > 1 and isinstance(args[1], str):
            _thebird_touched.add(os.path.abspath(args[1]))
sys.addaudithook(_thebird_journal)
def _thebird_drain():
    paths = sorted(_thebird_touched)
    _thebird_touched.clear()
    return paths
import builtins as _thebird_builtins, traceback as _thebird_traceback, io as _thebird_io, types as _thebird_types, json as _thebird_json, shlex as _thebird_shlex, subprocess as _thebird_subprocess
def _thebird_os_exit(status):
    raise SystemExit(status)
os._exit = _thebird_os_exit
sys.executable = sys._base_executable = '/usr/bin/python3'
_thebird_native_run = _thebird_subprocess.run
def _thebird_command_line(args, shell):
    if isinstance(args, (str, bytes, os.PathLike)):
        args = os.fsdecode(args) if shell else [args]
    if shell:
        return args if isinstance(args, str) else ' '.join(os.fsdecode(arg) for arg in args)
    return ' '.join(_thebird_shlex.quote(os.fsdecode(arg)) for arg in args)
_thebird_shell_env = [False]
def _thebird_run_child(args, *, stdin=None, input=None, stdout=None, stderr=None, capture_output=False, shell=False, cwd=None, timeout=None, check=False, encoding=None, errors=None, text=None, universal_newlines=None, env=None, **unsupported):
    from pyodide.ffi import can_run_sync, run_sync
    if unsupported or not can_run_sync() or stdin not in (None, _thebird_subprocess.DEVNULL, _thebird_subprocess.PIPE):
        return _thebird_native_run(args, stdin=stdin, input=input, stdout=stdout, stderr=stderr, capture_output=capture_output, shell=shell, cwd=cwd, timeout=timeout, check=check, encoding=encoding, errors=errors, text=text, universal_newlines=universal_newlines, env=env, **unsupported)
    if capture_output:
        stdout = stderr = _thebird_subprocess.PIPE
    textual = bool(text or universal_newlines or encoding or errors)
    if isinstance(input, bytes):
        input = input.decode(encoding or 'utf-8', errors or 'strict')
    import _thebird_shell
    if env is None and _thebird_shell_env[0]:
        env = os.environ
    reply = _thebird_json.loads(run_sync(_thebird_shell.run(_thebird_command_line(args, shell), os.path.abspath(os.fsdecode(cwd)) if cwd is not None else os.getcwd(), input or '', None if env is None else _thebird_json.dumps({os.fsdecode(k): os.fsdecode(v) for k, v in env.items()}))))
    out, err = reply['stdout'], reply['stderr']
    if not shell and reply['exitCode'] in (126, 127):
        program = os.fsdecode(args if isinstance(args, (str, bytes, os.PathLike)) else args[0])
        import errno
        number = {f'bash: {program}: command not found\\n': errno.ENOENT, f'bash: {program}: No such file or directory\\n': errno.ENOENT, f'bash: {program}: Permission denied\\n': errno.EACCES}.get(err)
        if number is not None:
            raise (FileNotFoundError if number == errno.ENOENT else PermissionError)(number, os.strerror(number), program)
    if stderr == _thebird_subprocess.STDOUT:
        out, err = out + err, ''
    def shown(data, target, stream):
        if target == _thebird_subprocess.PIPE:
            return data if textual else data.encode(encoding or 'utf-8', errors or 'strict')
        if target is None:
            stream.write(data)
            stream.flush()
        return None
    result = _thebird_subprocess.CompletedProcess(args, reply['exitCode'], shown(out, stdout, sys.stdout), shown(err, None if stderr == _thebird_subprocess.STDOUT else stderr, sys.stderr))
    if check:
        result.check_returncode()
    return result
_thebird_subprocess.run = _thebird_run_child
def _thebird_call(*args, **kwargs):
    return _thebird_run_child(*args, **kwargs).returncode
def _thebird_check_call(*args, **kwargs):
    return _thebird_run_child(*args, check=True, **kwargs).returncode
def _thebird_check_output(*args, **kwargs):
    kwargs.setdefault('stdout', _thebird_subprocess.PIPE)
    return _thebird_run_child(*args, check=True, **kwargs).stdout
def _thebird_getstatusoutput(command):
    done = _thebird_run_child(command, shell=True, stdout=_thebird_subprocess.PIPE, stderr=_thebird_subprocess.STDOUT, text=True)
    return done.returncode, done.stdout[:-1] if done.stdout.endswith('\\n') else done.stdout
def _thebird_system(command):
    return _thebird_run_child(command, shell=True).returncode << 8
_thebird_subprocess.call = _thebird_call
_thebird_subprocess.check_call = _thebird_check_call
_thebird_subprocess.check_output = _thebird_check_output
_thebird_subprocess.getstatusoutput = _thebird_getstatusoutput
_thebird_subprocess.getoutput = lambda command: _thebird_getstatusoutput(command)[1]
os.system = _thebird_system
class _thebird_popen_file(_thebird_io.StringIO):
    def __init__(self, text, status):
        super().__init__(text)
        self._thebird_status = status
    def close(self):
        super().close()
        return None if self._thebird_status == 0 else self._thebird_status << 8
    def __exit__(self, *details):
        self.close()
_thebird_native_popen = os.popen
def _thebird_os_popen(command, mode='r', buffering=-1):
    if mode not in ('r', 'rt'):
        return _thebird_native_popen(command, mode, buffering)
    done = _thebird_run_child(command, shell=True, stdout=_thebird_subprocess.PIPE, text=True)
    return _thebird_popen_file(done.stdout, done.returncode)
os.popen = _thebird_os_popen
import http.client as _thebird_http
_thebird_local_hosts = ('localhost', '127.0.0.1', '::1', '0.0.0.0')
_thebird_http_request = _thebird_http.HTTPConnection.request
_thebird_http_getresponse = _thebird_http.HTTPConnection.getresponse
class _thebird_reply_socket:
    def __init__(self, raw):
        self._raw = raw
    def makefile(self, *args, **kwargs):
        return _thebird_io.BytesIO(self._raw)
    def close(self):
        pass
def _thebird_http_body(body):
    if body is None:
        return b''
    if isinstance(body, str):
        return body.encode('iso-8859-1')
    if isinstance(body, (bytes, bytearray, memoryview)):
        return bytes(body)
    if hasattr(body, 'read'):
        data = body.read()
        return data.encode('iso-8859-1') if isinstance(data, str) else bytes(data)
    return b''.join(part.encode('iso-8859-1') if isinstance(part, str) else bytes(part) for part in body)
def _thebird_request(self, method, url, body=None, headers={}, *, encode_chunked=False):
    from pyodide.ffi import can_run_sync, run_sync
    if self.host not in _thebird_local_hosts or not can_run_sync():
        return _thebird_http_request(self, method, url, body, headers, encode_chunked=encode_chunked)
    import base64, _thebird_shell
    scheme = 'https' if isinstance(self, getattr(_thebird_http, 'HTTPSConnection', ())) else 'http'
    host = '[::1]' if self.host == '::1' else self.host
    sent = {str(key): str(value) for key, value in dict(headers).items()}
    reply = _thebird_json.loads(run_sync(_thebird_shell.fetch(f'{scheme}://{host}:{self.port}{url}', method, _thebird_json.dumps(sent), base64.b64encode(_thebird_http_body(body)).decode('ascii'))))
    if reply.get('refused'):
        raise ConnectionRefusedError(111, 'Connection refused')
    head = f"HTTP/1.1 {reply['status']} {reply['reason']}\\r\\n" + ''.join(f'{key}: {value}\\r\\n' for key, value in reply['headers']) + '\\r\\n'
    self._thebird_reply = (head.encode('iso-8859-1') + base64.b64decode(reply['body']), method)
def _thebird_getresponse(self):
    reply = getattr(self, '_thebird_reply', None)
    if reply is None:
        return _thebird_http_getresponse(self)
    self._thebird_reply = None
    response = _thebird_http.HTTPResponse(_thebird_reply_socket(reply[0]), method=reply[1])
    response.begin()
    return response
_thebird_http.HTTPConnection.request = _thebird_request
_thebird_http.HTTPConnection.getresponse = _thebird_getresponse
def _thebird_stream(fd, mode, like):
    return open(fd, mode, buffering=1 if mode == 'w' and like.line_buffering else -1, encoding=like.encoding, errors=like.errors, closefd=False)
def _thebird_run(source, filename, argv, path0, env=None):
    outer = sys.argv, sys.path[0], sys.stdin, sys.stdout, sys.stderr, sys.modules['__main__']
    outer_env = dict(os.environ), _thebird_shell_env[0]
    if env is not None:
        os.environ.clear()
        os.environ.update(_thebird_json.loads(env))
        _thebird_shell_env[0] = True
    sys.argv = list(argv)
    sys.path[0] = path0
    streams = _thebird_stream(0, 'r', sys.__stdin__), _thebird_stream(1, 'w', sys.__stdout__), _thebird_stream(2, 'w', sys.__stderr__)
    sys.stdin, sys.stdout, sys.stderr = streams
    before = set(sys.modules)
    main = sys.modules['__main__'] = _thebird_types.ModuleType('__main__')
    scope = main.__dict__
    scope['__builtins__'] = _thebird_builtins
    if not filename.startswith('<'):
        scope['__file__'] = filename
    try:
        exec(compile(source, filename, 'exec'), scope)
        status = 0
    except SystemExit as error:
        if error.code is None:
            status = 0
        elif isinstance(error.code, int):
            status = error.code % 256
        else:
            print(error.code, file=sys.stderr)
            status = 1
    except BaseException as error:
        frames = error.__traceback__.tb_next
        while frames is not None and frames.tb_frame.f_code.co_filename == '<run_module>':
            frames = frames.tb_next
        _thebird_traceback.print_exception(type(error), error, frames)
        status = 1
    finally:
        for stream in streams:
            stream.close()
        sys.argv, sys.path[0], sys.stdin, sys.stdout, sys.stderr, sys.modules['__main__'] = outer
        if env is not None:
            os.environ.clear()
            os.environ.update(outer_env[0])
            _thebird_shell_env[0] = outer_env[1]
        for name in set(sys.modules) - before:
            if (getattr(sys.modules[name], '__file__', None) or '').startswith('/workspace/'):
                del sys.modules[name]
    return status
`;

let runtime = null;
let captured = null;
let parent = null;
let active = null;
let mirror = new Map();
let micropipLoaded = null;
let bundle = null;
let bundledNames = new Set();

const parentOf = (path) => path.slice(0, path.lastIndexOf('/'));
const normalizeName = (name) => name.toLowerCase().replace(/[-_.]+/g, '-');
const sameBytes = (a, b) => a.length === b.length && a.every((byte, i) => byte === b[i]);
const requestUrl = (input) => (typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
const contentType = (name) => (name.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream');

function serveBundle() {
  const network = self.fetch.bind(self);
  self.fetch = (input, init) => {
    const url = requestUrl(input);
    if (!url.startsWith(INDEX_URL)) return network(input, init);
    const name = url.slice(INDEX_URL.length);
    const bytes = bundle.files.get(name);
    if (!bytes) return Promise.resolve(new Response(null, { status: 404 }));
    return Promise.resolve(new Response(bytes, { headers: { 'content-type': contentType(name) } }));
  };
}

async function importBytes(bytes) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'text/javascript' }));
  try {
    return await import(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const pythonRuntime = () => {
  if (!bundle) throw new Error('the Python bundle has not been sent to the worker');
  runtime ??= (async () => {
    serveBundle();
    const { loadPyodide } = await importBytes(bundle.files.get('pyodide.mjs'));
    const { default: createPyodideModule } = await importBytes(bundle.files.get('pyodide.asm.mjs'));
    const py = await loadPyodide({
      indexURL: INDEX_URL,
      packageBaseUrl: INDEX_URL,
      lockFileContents: bundle.lock,
      createPyodideModule,
    });
    py.setStdout({ write: (bytes) => streamTo('stdout', bytes) });
    py.setStderr({ write: (bytes) => streamTo('stderr', bytes) });
    py.registerJsModule('_thebird_shell', { run: (line, cwd, input, env) => runChild(py, line, cwd, input, env), fetch: (url, method, headers, body) => parent.call('fetch', [{ url, method, headers: JSON.parse(headers), body }]).then(JSON.stringify) });
    py.runPython(JOURNAL);
    return py;
  })().catch((err) => {
    runtime = null;
    throw err;
  });
  return runtime;
};

const isFile = (py, path) => {
  try {
    return py.FS.isFile(py.FS.stat(path).mode);
  } catch {
    return false;
  }
};

const isDir = (py, path) => {
  try {
    return py.FS.isDir(py.FS.stat(path).mode);
  } catch {
    return false;
  }
};

const folders = new Set();

function drainJournal(py) {
  const drained = py.globals.get('_thebird_drain')();
  const paths = drained.toJs();
  drained.destroy();
  return paths;
}

function reconcile(py, put, drops, keep, dirs = []) {
  for (const path of dirs) {
    py.FS.mkdirTree(path);
    folders.add(path);
  }
  for (const [path, bytes] of put) {
    py.FS.mkdirTree(parentOf(path));
    py.FS.writeFile(path, bytes);
    mirror.set(path, { bytes });
  }
  for (const path of [...drops].sort().reverse()) {
    if (isFile(py, path)) py.FS.unlink(path);
    else if (isDir(py, path) && py.FS.readdir(path).length === 2) py.FS.rmdir(path);
    mirror.delete(path);
    folders.delete(path);
  }
  if (!keep) return;
  const wanted = new Set(keep);
  for (const path of [...mirror.keys()]) {
    if (wanted.has(path)) continue;
    if (isFile(py, path)) py.FS.unlink(path);
    mirror.delete(path);
  }
}

function collect(py, touched) {
  const writes = [];
  const drops = [];
  const dirs = [];
  for (const path of touched) {
    if (!SHARED.test(path) || SKIPPED.test(path)) continue;
    const known = mirror.get(path);
    if (isDir(py, path)) {
      if (!folders.has(path)) dirs.push(path);
      folders.add(path);
      continue;
    }
    if (!isFile(py, path)) {
      if (known || folders.has(path)) drops.push(path);
      mirror.delete(path);
      folders.delete(path);
      continue;
    }
    const bytes = py.FS.readFile(path);
    if (!known || !sameBytes(known.bytes, bytes)) writes.push([path, bytes]);
    mirror.set(path, { bytes });
  }
  return { writes, drops, dirs };
}

async function runChild(py, line, cwd, input, env) {
  const { writes, drops, dirs } = collect(py, drainJournal(py));
  const reply = await parent.call('exec', [{ run: active, line, cwd, stdin: input, env: env === null || env === undefined ? null : JSON.parse(env), writes, drops, dirs }]);
  reconcile(py, reply.put, reply.drops, null, reply.dirs);
  return JSON.stringify({ stdout: reply.stdout, stderr: reply.stderr, exitCode: reply.exitCode });
}

function streamTo(name, bytes) {
  if (captured) captured[name] += captured.decoders[name].decode(bytes, { stream: true });
  return bytes.length;
}

async function capture(body) {
  const streams = { stdout: '', stderr: '', decoders: { stdout: new TextDecoder(), stderr: new TextDecoder() } };
  const outer = captured;
  captured = streams;
  let failure = null;
  let status = 0;
  try {
    status = (await body()) ?? 0;
  } catch (err) {
    failure = err;
  } finally {
    captured = outer;
  }
  return {
    stdout: streams.stdout + streams.decoders.stdout.decode(),
    stderr: streams.stderr + streams.decoders.stderr.decode(),
    status,
    error: failure === null ? null : failure.message.trim().split('\n').pop(),
  };
}

async function fetchPyodideFile(name) {
  let failure = null;
  for (const base of PYODIDE_HOSTS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await fetch(base + name);
      } catch (error) {
        failure = error;
      }
    }
  }
  throw failure;
}

async function installMicropip(py) {
  const response = await fetchPyodideFile(MICROPIP_WHEEL);
  if (!response.ok) throw new Error(`micropip wheel: HTTP ${response.status}`);
  py.unpackArchive(await response.arrayBuffer(), 'wheel');
}

function ensureMicropip(py) {
  micropipLoaded ??= installMicropip(py).catch((err) => {
    micropipLoaded = null;
    throw err;
  });
  return micropipLoaded;
}

function feedStdin(py, bytes) {
  let pending = bytes.length === 0 ? null : bytes;
  const seen = { read: false };
  py.setStdin({
    stdin: () => {
      seen.read = true;
      const chunk = pending ?? undefined;
      pending = null;
      return chunk;
    },
    isatty: false,
  });
  return seen;
}

const handlers = {
  pythonVersion() {
    return { stdout: JSON.parse(bundle.lock).info.python, stderr: '', error: null };
  },
  async version() {
    const py = await pythonRuntime();
    await ensureMicropip(py);
    return capture(() => py.runPython("import importlib.metadata\nprint(importlib.metadata.version('micropip'))"));
  },
  load({ files, lock }) {
    bundle = { files, lock };
    bundledNames = new Set(Object.keys(JSON.parse(lock).packages));
    return null;
  },
  async run({ put, drops, dirs, keep, source, filename, argv = [filename], stdin = new Uint8Array(0), cwd = WORKSPACE, env = null, run = null }) {
    const py = await pythonRuntime();
    const outer = { active, cwd: py.FS.cwd() };
    py.FS.mkdirTree(WORKSPACE);
    py.FS.chdir(WORKSPACE);
    reconcile(py, put, drops, keep, dirs);
    const home = SHARED.test(cwd) ? cwd : WORKSPACE;
    py.FS.mkdirTree(home);
    py.FS.chdir(home);
    drainJournal(py);
    const seen = feedStdin(py, stdin);
    const result = await capture(async () => {
      await py.loadPackagesFromImports(source, { messageCallback: () => {}, errorCallback: (text) => captured && (captured.stderr += `${text}\n`) });
      const runner = py.globals.get('_thebird_run');
      const args = py.toPy(argv);
      active = run;
      try {
        return await runner.callPromising(source, filename, args, filename.startsWith('<') ? '' : parentOf(filename), env === null ? null : JSON.stringify(env));
      } finally {
        active = outer.active;
        args.destroy();
        runner.destroy();
      }
    });
    py.FS.chdir(outer.cwd);
    return { ...result, stdinRead: seen.read, ...collect(py, drainJournal(py)) };
  },
  async install({ names }) {
    const py = await pythonRuntime();
    const pinned = names.find((name) => bundledNames.has(normalizeName(name)));
    if (pinned) throw new Error(`pip install: ${pinned} is part of the Pyodide package set, so it cannot be installed in-page`);
    await ensureMicropip(py);
    const list = JSON.stringify(names);
    return capture(() => py.runPythonAsync(`import micropip, importlib.metadata\nawait micropip.install(${list})\nfor name in ${list}:\n    print('installed', name, importlib.metadata.version(name))`));
  },
};

parent = link(self, handlers);
