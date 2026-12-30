import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Bash } from '../web/vendor/engine-deps/deps.js';
import { scriptPaths } from '../web/shell-scripts.js';
import { dfCommand } from '../web/shell-df.js';

test('xargs and paste take an option value written against its letter', async () => {
  const bash = new Bash({ files: { '/w/a': '' }, cwd: '/w' });
  bash.registerTransformPlugin(scriptPaths);
  const cases = [
    ["printf 'a\\nb\\n' | xargs -I{} echo x{}", 'xa\nxb\n'],
    ["printf 'a\\nb\\n' | xargs -i echo [{}]", '[a]\n[b]\n'],
    ["printf 'a b c' | xargs -n1 echo", 'a\nb\nc\n'],
    ["printf 'a b c' | xargs -n 2 echo -n1", '-n1 a b\n-n1 c\n'],
    ['seq 3 | paste -sd+', '1+2+3\n'],
    ['seq 3 | paste -s -d,', '1,2,3\n'],
    ['seq 3 | paste -s -d , -', '1,2,3\n'],
  ];
  for (const [command, stdout] of cases) assert.equal((await bash.exec(command)).stdout, stdout, command);
});

test('df reports the storage this browser gives the page', async () => {
  const storage = { estimate: async () => ({ usage: 1024 ** 2, quota: 1024 ** 3 }) };
  assert.match((await dfCommand(['-h'], storage)).stdout, /^Filesystem +Size +Used +Available Use% Mounted on\nbrowser +1\.0G +1\.0M +1023M +1% \/\n$/);
  assert.match((await dfCommand([], storage)).stdout, /\nbrowser +1048576 +1024 +1047552 +1% \/\n$/);
  assert.equal((await dfCommand(['--inodes'], storage)).exitCode, 2);
  assert.equal((await dfCommand([], {})).exitCode, 1);
});
