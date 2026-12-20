import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

globalThis.self ??= globalThis;
const { JOURNAL } = await import('../web/python-worker.js');

const python = spawnSync('python3', ['--version']).status === 0;

const HARNESS = `
import io, json, sys
results = []
for source, filename, argv in json.loads(sys.argv[1]):
    out, err = io.StringIO(), io.StringIO()
    sys.stdout, sys.stderr = out, err
    status = _thebird_run(source, filename, argv, '')
    sys.stdout, sys.stderr = sys.__stdout__, sys.__stderr__
    results.append({'status': status, 'stdout': out.getvalue(), 'stderr': err.getvalue()})
print(json.dumps(results))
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
