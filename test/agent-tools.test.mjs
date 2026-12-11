import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createTools, execFs, resolvePath } from '../web/agent/tools.js';

export const memoryFs = (seed = {}) => {
  const files = new Map(Object.entries(seed));
  const dirs = new Set(['/', '/workspace']);
  for (const path of files.keys()) for (let at = path.lastIndexOf('/'); at > 0; at = path.lastIndexOf('/', at - 1)) dirs.add(path.slice(0, at));
  const fail = (path) => Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' });
  return {
    files,
    dirs,
    existsSync: (path) => files.has(path) || dirs.has(path),
    readFileSync: (path) => {
      if (!files.has(path)) throw fail(path);
      return files.get(path);
    },
    writeFileSync: (path, text) => {
      if (!dirs.has(path.slice(0, path.lastIndexOf('/')) || '/')) throw fail(path);
      files.set(path, String(text));
    },
    mkdirSync: (path) => dirs.add(path),
    unlinkSync: (path) => files.delete(path),
    readdirSync: (path) => {
      const prefix = path === '/' ? '/' : `${path}/`;
      const names = new Set();
      for (const entry of [...files.keys(), ...dirs]) if (entry.startsWith(prefix) && entry !== path) names.add(entry.slice(prefix.length).split('/')[0]);
      return [...names];
    },
    statSync: (path) => {
      if (!files.has(path) && !dirs.has(path)) throw fail(path);
      return { isDirectory: () => dirs.has(path), size: files.get(path)?.length ?? 0 };
    },
  };
};

const toolsFor = (seed, exec) => {
  const fs = memoryFs(seed);
  return { fs, tools: createTools({ fs, exec, cwd: '/workspace' }) };
};

test('paths resolve against the working directory and cannot climb above the root', () => {
  assert.equal(resolvePath('/workspace', 'a/b.txt'), '/workspace/a/b.txt');
  assert.equal(resolvePath('/workspace', './a/../b'), '/workspace/b');
  assert.equal(resolvePath('/workspace', '/etc/x'), '/etc/x');
  assert.equal(resolvePath('/workspace', '../../..'), '/');
  assert.equal(resolvePath('/workspace'), '/workspace');
});

test('write creates parent folders and read returns the text', async () => {
  const { fs, tools } = toolsFor({});
  assert.match(await tools.write('src/deep/a.txt', 'hello'), /wrote 5 chars to src\/deep\/a.txt/);
  assert.equal(fs.files.get('/workspace/src/deep/a.txt'), 'hello');
  assert.equal(await tools.read('src/deep/a.txt'), 'hello');
});

test('read errors for a missing file and for a folder', async () => {
  const { tools } = toolsFor({ '/workspace/d/x': '1' });
  await assert.rejects(tools.read('nope'), /nope: no such file/);
  await assert.rejects(tools.read('d'), /is a directory/);
});

test('edit replaces exactly one occurrence', async () => {
  const { fs, tools } = toolsFor({ '/workspace/a.js': 'const a = 1;\nconst b = 2;\n' });
  await tools.edit('a.js', 'const b = 2;', 'const b = 3; // $& literal');
  assert.equal(fs.files.get('/workspace/a.js'), 'const a = 1;\nconst b = 3; // $& literal\n');
});

test('edit errors when the old text is missing, empty or ambiguous and leaves the file alone', async () => {
  const { fs, tools } = toolsFor({ '/workspace/a.txt': 'x\nx\ny\n' });
  await assert.rejects(tools.edit('a.txt', 'zzz', 'q'), /not found/);
  await assert.rejects(tools.edit('a.txt', '', 'q'), /empty/);
  await assert.rejects(tools.edit('a.txt', 'x', 'q'), /matches 2 places/);
  assert.equal(fs.files.get('/workspace/a.txt'), 'x\nx\ny\n');
  await tools.edit('a.txt', 'x\nx', 'q');
  assert.equal(fs.files.get('/workspace/a.txt'), 'q\ny\n');
});

test('ls lists sorted names with a slash on folders', async () => {
  const { tools } = toolsFor({ '/workspace/b.txt': '', '/workspace/a/x.txt': '', '/workspace/c.txt': '' });
  assert.equal(await tools.ls(), 'a/\nb.txt\nc.txt');
  assert.equal(await tools.ls('a'), 'x.txt');
  await assert.rejects(tools.ls('missing'), /no such file/);
});

test('grep searches recursively, skips node_modules and reports file:line:text', async () => {
  const { tools } = toolsFor({
    '/workspace/a.txt': 'alpha\nbeta\n',
    '/workspace/src/b.txt': 'beta two\n',
    '/workspace/node_modules/m/c.txt': 'beta hidden\n',
  });
  assert.equal(await tools.grep('^beta'), 'a.txt:2:beta\nsrc/b.txt:1:beta two');
  assert.equal(await tools.grep('alpha', 'a.txt'), 'a.txt:1:alpha');
  assert.equal(await tools.grep('nothing'), 'no matches');
  await assert.rejects(tools.grep('('), /Invalid regular expression/);
});

test('grep stops at the match cap', async () => {
  const { fs } = toolsFor({ '/workspace/a.txt': 'hit\n'.repeat(10) });
  const tools = createTools({ fs, cwd: '/workspace', maxMatches: 3 });
  const out = await tools.grep('hit');
  assert.equal(out.split('\n').length, 4);
  assert.match(out, /stopped at 3 matches/);
});

test('bash runs in the working directory and folds stderr and the exit code into the text', async () => {
  const calls = [];
  const exec = async (command) => {
    calls.push(command);
    return command.includes('fail') ? { stdout: 'partial\n', stderr: 'boom\n', exitCode: 2 } : { stdout: 'ok\n', stderr: '', exitCode: 0 };
  };
  const { tools } = toolsFor({}, exec);
  assert.equal(await tools.bash('echo hi'), 'ok');
  assert.equal(calls[0], "cd '/workspace' && echo hi");
  assert.equal(await tools.bash('fail'), 'partial\nboom\n[exit 2]');
});

test('bash without a shell reports that it is unavailable', async () => {
  const { tools } = toolsFor({});
  await assert.rejects(tools.bash('ls'), /not available/);
});

test('the exec-backed file system drives the same tools through a real shell', async () => {
  const root = mkdtempSync(join(tmpdir(), 'agent-tools-'));
  const exec = (command) => new Promise((resolve) => {
    execFile('bash', ['-c', command], (error, stdout, stderr) => resolve({ stdout, stderr, exitCode: error ? (error.code ?? 1) : 0 }));
  });
  try {
    const tools = createTools({ fs: execFs(exec), exec, cwd: root });
    await tools.write('a/b.txt', "it's here\nno trailing newline");
    assert.equal(readFileSync(join(root, 'a/b.txt'), 'utf8'), "it's here\nno trailing newline");
    assert.equal(await tools.read('a/b.txt'), "it's here\nno trailing newline");
    await tools.edit('a/b.txt', "it's", 'it is');
    assert.equal(await tools.ls('.'), 'a/');
    assert.equal(await tools.grep('here', 'a'), 'a/b.txt:1:it is here');
    assert.equal(await tools.bash('cat a/b.txt | head -c 5'), 'it is');
    await assert.rejects(tools.read('missing'), /no such file/);
    assert.equal(existsSync(join(root, 'a')), true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
