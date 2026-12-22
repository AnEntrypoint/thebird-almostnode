import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WorkspaceAdapter, WorkspaceFS } from '../web/node-fs.js';
import { runDate, stampFormat } from '../web/shell-date.js';
import { UsageError, pythonBuiltin } from '../web/python-in-page.js';

test('date expands %N and %<width>N to the current nanoseconds and %s to the same instant', async () => {
  const [flag, format] = stampFormat(['-u', '+%s.%N|%3N|%%N|%s']);
  assert.equal(flag, '-u');
  const [, seconds, nanos, millis, again] = /^\+(\d+)\.(\d{9})\|(\d{3})\|%%N\|(\d+)$/.exec(format) ?? assert.fail(format);
  assert.equal(seconds, again);
  assert.equal(nanos.slice(0, 3), millis);
  assert.ok(Math.abs(Number(seconds) - Date.now() / 1000) < 5);
});

test('date with -d keeps %N at zero and leaves %s to the parsed time', async () => {
  const result = await runDate(['-u', '-d', '2026-01-01 10:00:00', '+%s%N']);
  assert.equal(result.stdout, '1767261600000000000\n');
  assert.equal(result.exitCode, 0);
});

test('date prints no literal %N and still formats the other fields', async () => {
  const { stdout, exitCode } = await runDate(['+%Y|%3N']);
  assert.equal(exitCode, 0);
  assert.match(stdout, /^\d{4}\|\d{3}\n$/);
});

test('the shell file system lists, stats and reads the registered commands under /usr/bin and /bin', async () => {
  const adapter = new WorkspaceAdapter(new WorkspaceFS(), () => ['ls', 'node', 'python3'], ['__internal']);
  for (const dir of ['/usr/bin', '/bin']) {
    assert.deepEqual(await adapter.readdir(dir), ['ls', 'node', 'python3']);
    assert.equal(await adapter.exists(`${dir}/node`), true);
    assert.equal(await adapter.exists(`${dir}/missing`), false);
    const info = await adapter.stat(`${dir}/node`);
    assert.equal(info.isFile, true);
    assert.equal(info.mode & 0o111, 0o111);
  }
  assert.equal(await adapter.exists('/usr/bin/__internal'), true);
  assert.deepEqual(await adapter.readdir('/usr/bin'), ['ls', 'node', 'python3']);
  assert.equal(await adapter.readFile('/usr/bin/ls'), '#!/bin/bash\n# Built-in command: ls\n');
  assert.equal((await adapter.stat('/usr/bin')).isDirectory, true);
  assert.deepEqual(await adapter.readdir('/usr'), ['bin']);
  assert.ok((await adapter.readdir('/')).includes('usr'));
  await assert.rejects(adapter.stat('/usr/bin/missing'), /ENOENT/);
});

test('python3 takes its flags the way python does instead of reading them as file names', async () => {
  assert.match(await pythonBuiltin(['-h']), /^usage: python3 \[option\] \.\.\. \[-c cmd \| -m mod \| file \| -\] \[arg\] \.\.\.\n/);
  assert.match(await pythonBuiltin(['--help']), /^usage: python3/);
  for (const [argv, message] of [[['-x'], /Unknown option: -x/], [['-m'], /Argument expected for the -m option/], [['-i'], /Unknown option: -i/], [['-'], /reads the program from stdin, and nothing was piped in/], [['-c'], /Argument expected for the -c option/], [[], /^usage: python3/]]) {
    await assert.rejects(pythonBuiltin(argv), (error) => error instanceof UsageError && error.exitCode === 2 && message.test(error.message));
  }
});

test('python3 reads a relative script path from the directory it was started in', async () => {
  const missing = (path) => ({ stdout: '', stderr: `python3: can't open file '${path}': [Errno 2] No such file or directory\n`, exitCode: 2 });
  assert.deepEqual(await pythonBuiltin(['nope.py'], undefined, '', '/workspace/pysub'), missing('/workspace/pysub/nope.py'));
  assert.deepEqual(await pythonBuiltin(['nope.py']), missing('/workspace/nope.py'));
});
