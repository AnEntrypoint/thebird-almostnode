import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

globalThis.self ??= globalThis;
const { JOURNAL } = await import('../web/python-worker.js');

const python = spawnSync('python3', ['--version']).status === 0;

const HARNESS = `
import json, os, sys, tempfile
results = []
saved = os.dup(1), os.dup(2)
for source, filename, argv, *env in json.loads(sys.argv[1]):
    files = tempfile.TemporaryFile(), tempfile.TemporaryFile()
    os.dup2(files[0].fileno(), 1)
    os.dup2(files[1].fileno(), 2)
    status = _thebird_run(source, filename, argv, '', json.dumps(env[0]) if env else None)
    os.dup2(saved[0], 1)
    os.dup2(saved[1], 2)
    out, err = (file.seek(0) or file.read().decode() for file in files)
    results.append({'status': status, 'stdout': out, 'stderr': err})
os.write(saved[0], json.dumps(results).encode())
`;

const runAll = (cases) => {
  const done = spawnSync('python3', ['-I', '-c', `${JOURNAL}\n${HARNESS}`, JSON.stringify(cases)], { encoding: 'utf8' });
  assert.equal(done.status, 0, done.stderr);
  return JSON.parse(done.stdout);
};

test('a Python program run in the page exits with its SystemExit or os._exit status, prints a traceback without the runner, and gets its own argv and globals', { skip: !python && 'python3 is not installed' }, () => {
  const [exit4, traceback, message, osExit, argv, syntax, first, second] = runAll([
    ['import sys\nprint("out")\nsys.exit(4)\n', '/w/e4.py', ['e4.py']],
    ['def f():\n    raise ValueError("boom")\nprint("before")\nf()\n', '/w/tb.py', ['tb.py']],
    ['raise SystemExit("bye")\n', '/w/bye.py', ['bye.py']],
    ['import os\ntry:\n    os._exit(3)\nfinally:\n    print("cleanup")\n', '<string>', ['-c']],
    ['import sys\nprint(sys.argv)\n', '/w/av.py', ['av.py', 'x', 'y z']],
    ['print(\n', '/w/bad.py', ['bad.py']],
    ['leaked = 1\nprint(__name__)\n', '<string>', ['-c']],
    ['print("leaked" in globals())\n', '<string>', ['-c']],
  ]);
  assert.deepEqual(exit4, { status: 4, stdout: 'out\n', stderr: '' });
  assert.equal(traceback.status, 1);
  assert.equal(traceback.stdout, 'before\n');
  assert.match(traceback.stderr, /^Traceback \(most recent call last\):\n  File "\/w\/tb\.py", line 4, in <module>\n[^]*  File "\/w\/tb\.py", line 2, in f\n[^]*ValueError: boom\n$/);
  assert.doesNotMatch(traceback.stderr, /_thebird_run/);
  assert.deepEqual(message, { status: 1, stdout: '', stderr: 'bye\n' });
  assert.equal(osExit.status, 3);
  assert.deepEqual(argv, { status: 0, stdout: "['av.py', 'x', 'y z']\n", stderr: '' });
  assert.equal(syntax.status, 1);
  assert.match(syntax.stderr, /File "\/w\/bad\.py", line 1[^]*SyntaxError/);
  assert.doesNotMatch(syntax.stderr, /^Traceback/);
  assert.deepEqual(first, { status: 0, stdout: '__main__\n', stderr: '' });
  assert.deepEqual(second, { status: 0, stdout: 'False\n', stderr: '' });
});

const CHILD_HARNESS = `
import json, sys, types, subprocess
calls = []
ffi = types.ModuleType('pyodide.ffi')
ffi.can_run_sync = lambda: True
ffi.run_sync = lambda value: value
sys.modules['pyodide'] = types.ModuleType('pyodide')
sys.modules['pyodide.ffi'] = ffi
shell = types.ModuleType('_thebird_shell')
def run(line, cwd, stdin, env):
    calls.append([line, cwd, stdin, env])
    if line.startswith('nope'):
        return json.dumps({'stdout': '', 'stderr': 'bash: ' + line.split()[0] + ': command not found\\n', 'exitCode': 127})
    if line == '/w/dir':
        return json.dumps({'stdout': '', 'stderr': 'bash: /w/dir: Permission denied\\n', 'exitCode': 126})
    if line == 'gone':
        return json.dumps({'stdout': '', 'stderr': 'bash: other: command not found\\n', 'exitCode': 127})
    if line.startswith('exit'):
        return json.dumps({'stdout': '', 'stderr': 'bad\\n', 'exitCode': int(line.split()[1])})
    return json.dumps({'stdout': 'out\\n', 'stderr': 'err\\n', 'exitCode': 0})
shell.run = run
sys.modules['_thebird_shell'] = shell
results = {}
results['capture'] = subprocess.run(['node', 'a b.js', "it's"], capture_output=True, text=True, cwd='/w', input='fed').__dict__
results['bytes'] = repr(subprocess.check_output('echo x', shell=True))
results['merged'] = subprocess.run('echo', shell=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True).stdout
try:
    subprocess.run('exit 3', shell=True, check=True)
except subprocess.CalledProcessError as error:
    results['check'] = error.returncode
results['call'] = subprocess.call(['exit', '2'])
import os
results['system'] = os.system('exit 5')
with os.popen('echo') as piped:
    results['popen'] = piped.read()
results['popen_status'] = os.popen('exit 1').close()
for name, command in (('missing', ['nope-bin', '-x']), ('missing_str', 'nope-bin'), ('directory', ['/w/dir'])):
    try:
        subprocess.run(command, capture_output=True)
    except OSError as error:
        import errno
        results[name] = [type(error).__name__, errno.errorcode[error.errno], error.filename, error.strerror]
results['missing_shell'] = subprocess.run('nope-bin', shell=True, capture_output=True, text=True).returncode
results['inner_missing'] = subprocess.run(['gone'], capture_output=True, text=True).returncode
results['executable'] = subprocess.run([sys.executable, '-V']).args[0]
results['calls'] = calls
print(json.dumps(results, default=str))
`;

test('a Python program that closes its standard streams leaves them open for the next program, and -m runs a module as CPython does', { skip: !python && 'python3 is not installed' }, () => {
  const [closer, after, module, missing, shadow, main] = runAll([
    ['import sys\nprint("bye")\nsys.stdout.close()\nsys.stderr.close()\n', '<string>', ['-c']],
    ['print("still open")\n', '<string>', ['-c']],
    ['import runpy\nrunpy._run_module_as_main("json.tool")\n', '<run_module>', ['-m', '/nonexistent.json']],
    ['import runpy\nrunpy._run_module_as_main("no_such_module")\n', '<run_module>', ['-m']],
    ['import runpy\nrunpy._run_module_as_main("py_compile")\n', '<run_module>', ['-m', '/nonexistent.py']],
    ['import __main__, sys\nx = 1\nprint(__main__.x, sys.modules["__main__"] is __main__)\n', '<string>', ['-c']],
  ]);
  assert.equal(shadow.status, 1);
  assert.deepEqual(main, { status: 0, stdout: '1 True\n', stderr: '' });
  assert.deepEqual(closer, { status: 0, stdout: 'bye\n', stderr: '' });
  assert.deepEqual(after, { status: 0, stdout: 'still open\n', stderr: '' });
  assert.equal(module.status, 1);
  assert.match(module.stderr, /^Traceback \(most recent call last\):\n  File "<frozen runpy>"[^]*FileNotFoundError[^]*nonexistent\.json/);
  assert.doesNotMatch(module.stderr, /<run_module>|_thebird_run/);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /: No module named no_such_module\n$/);
});

test('a Python program run from the shell sees the shell\'s variables in os.environ, and the runtime\'s own come back afterwards', { skip: !python && 'python3 is not installed' }, () => {
  const [shell, after] = runAll([
    ['import os\nprint(os.environ.get("FOO"), os.environ["HOME"], os.path.expanduser("~"), "LD_LIBRARY_PATH" in os.environ)\n', '<string>', ['-c'], { FOO: 'bar', HOME: '/workspace', PATH: '/usr/bin:/bin' }],
    ['import os\nprint(os.environ.get("FOO"))\n', '<string>', ['-c']],
  ]);
  assert.deepEqual(shell, { status: 0, stdout: 'bar /workspace /workspace False\n', stderr: '' });
  assert.deepEqual(after, { status: 0, stdout: 'None\n', stderr: '' });
});

test('the journal records the directories a Python program makes and removes, so the shell gets them too', { skip: !python && 'python3 is not installed' }, () => {
  const done = spawnSync('python3', ['-I', '-c', `${JOURNAL}\nimport json, os, tempfile\nroot = tempfile.mkdtemp()\n_thebird_drain()\nos.makedirs(os.path.join(root, 'a', 'b'))\nos.rmdir(os.path.join(root, 'a', 'b'))\nprint(json.dumps([path[len(root):] for path in _thebird_drain()]))`], { encoding: 'utf8' });
  assert.equal(done.status, 0, done.stderr);
  assert.deepEqual(JSON.parse(done.stdout), ['/a', '/a/b']);
});

test('subprocess.run, check_output, call, os.system and os.popen in the page run their command line through the shell bridge, a program that cannot be found or run raises FileNotFoundError or PermissionError, and sys.executable is the shell\'s python3', { skip: !python && 'python3 is not installed' }, () => {
  const done = spawnSync('python3', ['-I', '-c', `${JOURNAL}\n${CHILD_HARNESS}`], { encoding: 'utf8' });
  assert.equal(done.status, 0, done.stderr);
  const results = JSON.parse(done.stdout.split('\n').filter(Boolean).at(-1));
  assert.deepEqual(results.capture, { args: ['node', 'a b.js', "it's"], returncode: 0, stdout: 'out\n', stderr: 'err\n' });
  assert.equal(results.bytes, "b'out\\n'");
  assert.equal(results.merged, 'out\nerr\n');
  assert.equal(results.check, 3);
  assert.equal(results.call, 2);
  assert.equal(results.system, 5 << 8);
  assert.equal(results.popen, 'out\n');
  assert.equal(results.popen_status, 1 << 8);
  assert.deepEqual(results.calls[0], ["node 'a b.js' 'it'\"'\"'s'", '/w', 'fed', null]);
  assert.equal(results.calls[1][0], 'echo x');
  assert.deepEqual(results.missing, ['FileNotFoundError', 'ENOENT', 'nope-bin', 'No such file or directory']);
  assert.deepEqual(results.missing_str, ['FileNotFoundError', 'ENOENT', 'nope-bin', 'No such file or directory']);
  assert.deepEqual(results.directory, ['PermissionError', 'EACCES', '/w/dir', 'Permission denied']);
  assert.equal(results.missing_shell, 127);
  assert.equal(results.inner_missing, 127);
  assert.equal(results.executable, '/usr/bin/python3');
  assert.equal(results.calls.at(-1)[0], '/usr/bin/python3 -V');
});

const HTTP_HARNESS = `
import json, sys, types, base64
calls = []
ffi = types.ModuleType('pyodide.ffi')
ffi.can_run_sync = lambda: True
ffi.run_sync = lambda value: value
sys.modules['pyodide'] = types.ModuleType('pyodide')
sys.modules['pyodide.ffi'] = ffi
shell = types.ModuleType('_thebird_shell')
def fetch(url, method, headers, body):
    calls.append([url, method, json.loads(headers), base64.b64decode(body).decode()])
    if ':9/' in url:
        return json.dumps({'refused': True})
    text = json.dumps({'method': method, 'path': url.split(':8123')[1]}).encode()
    return json.dumps({'status': 201 if method == 'POST' else 200, 'reason': 'Created' if method == 'POST' else 'OK', 'headers': [['content-type', 'application/json'], ['content-length', str(len(text))], ['connection', 'close']], 'body': base64.b64encode(text).decode()})
shell.fetch = fetch
sys.modules['_thebird_shell'] = shell
import urllib.request, urllib.error, http.client
results = {}
with urllib.request.urlopen('http://127.0.0.1:8123/data.json?x=1', timeout=5) as response:
    results['get'] = [response.status, response.reason, response.headers['content-type'], json.loads(response.read())]
post = urllib.request.Request('http://localhost:8123/items', data=b'{"a":1}', headers={'Content-Type': 'application/json'}, method='POST')
with urllib.request.urlopen(post) as response:
    results['post'] = [response.status, response.read().decode()]
connection = http.client.HTTPConnection('localhost', 8123)
connection.request('DELETE', '/items/1')
reply = connection.getresponse()
results['client'] = [reply.status, reply.getheader('content-length'), reply.read().decode()]
try:
    urllib.request.urlopen('http://127.0.0.1:9/')
except urllib.error.URLError as error:
    results['refused'] = [type(error.reason).__name__, str(error)]
results['calls'] = calls
print(json.dumps(results))
`;

test('a Python program reaches a server a node program listens on in the page through urllib and http.client, and a closed port is refused', { skip: !python && 'python3 is not installed' }, () => {
  const done = spawnSync('python3', ['-I', '-c', `${JOURNAL}\n${HTTP_HARNESS}`], { encoding: 'utf8' });
  assert.equal(done.status, 0, done.stderr);
  const results = JSON.parse(done.stdout);
  assert.deepEqual(results.get, [200, 'OK', 'application/json', { method: 'GET', path: '/data.json?x=1' }]);
  assert.deepEqual(results.post, [201, '{"method": "POST", "path": "/items"}']);
  assert.deepEqual(results.client, [200, '40', '{"method": "DELETE", "path": "/items/1"}']);
  assert.deepEqual(results.refused, ['ConnectionRefusedError', '<urlopen error [Errno 111] Connection refused>']);
  assert.deepEqual(results.calls.map(([url, method, headers, body]) => [url, method, headers['Content-type'] ?? headers['Content-Type'] ?? null, body]), [
    ['http://127.0.0.1:8123/data.json?x=1', 'GET', null, ''],
    ['http://localhost:8123/items', 'POST', 'application/json', '{"a":1}'],
    ['http://localhost:8123/items/1', 'DELETE', null, ''],
    ['http://127.0.0.1:9/', 'GET', null, ''],
  ]);
});
