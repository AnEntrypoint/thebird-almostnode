import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFs, resolvePath } from '../web/agent/tools.js';
import { createVerbs, hostCall, verbCatalog } from '../web/agent/verbs.js';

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
  assert.equal(resolvePath('/workspace', '../../../x'), '/x');
  assert.equal(resolvePath('/workspace', '/etc/hosts'), '/etc/hosts');
  assert.equal(resolvePath('/workspace', undefined), '/workspace');
});

const verbsOver = (fs, extra = {}) => createVerbs({ fs, cwd: '/workspace', ...extra });

test('the catalog names the gm verbs with their input schemas', () => {
  const names = verbCatalog().map((verb) => verb.name);
  assert.deepEqual(names, ['read_file', 'write_file', 'edit_file', 'glob_files', 'grep_files', 'shell', 'fetch']);
  assert.deepEqual(verbCatalog().find((verb) => verb.name === 'edit_file').input_schema.required, ['path', 'old_string', 'new_string']);
});

test('write_file creates parent folders and read_file returns the text, or a line range', async () => {
  const fs = memoryFs();
  const verbs = verbsOver(fs);
  assert.match(await verbs.write_file({ path: 'a/b/c.txt', content: 'one\ntwo\nthree' }), /wrote 13 chars to a\/b\/c.txt/);
  assert.equal(fs.files.get('/workspace/a/b/c.txt'), 'one\ntwo\nthree');
  assert.equal(await verbs.read_file({ path: 'a/b/c.txt' }), 'one\ntwo\nthree');
  assert.equal(await verbs.read_file({ path: 'a/b/c.txt', offset: 2, limit: 1 }), 'two');
});

test('read_file errors for a missing file and for a folder, and verbs name a missing argument', async () => {
  const verbs = verbsOver(memoryFs({ '/workspace/d/x': 'x' }));
  await assert.rejects(verbs.read_file({ path: 'nope' }), /nope: no such file/);
  await assert.rejects(verbs.read_file({ path: 'd' }), /directory/);
  await assert.rejects(verbs.write_file({ path: 'a' }), /content is required/);
});

test('edit_file replaces one occurrence, or all with replace_all, and refuses ambiguity', async () => {
  const fs = memoryFs({ '/workspace/f': 'a b a' });
  const verbs = verbsOver(fs);
  await assert.rejects(verbs.edit_file({ path: 'f', old_string: 'a', new_string: 'z' }), /matches 2 places/);
  await assert.rejects(verbs.edit_file({ path: 'f', old_string: 'q', new_string: 'z' }), /not found/);
  await assert.rejects(verbs.edit_file({ path: 'f', old_string: '', new_string: 'z' }), /empty/);
  assert.equal(fs.files.get('/workspace/f'), 'a b a');
  await verbs.edit_file({ path: 'f', old_string: 'b', new_string: '$&' });
  assert.equal(fs.files.get('/workspace/f'), 'a $& a');
  await verbs.edit_file({ path: 'f', old_string: 'a', new_string: 'z', replace_all: true });
  assert.equal(fs.files.get('/workspace/f'), 'z $& z');
});

test('glob_files matches patterns under a folder and skips node_modules', async () => {
  const verbs = verbsOver(memoryFs({ '/workspace/a.js': '', '/workspace/src/b.js': '', '/workspace/src/c.txt': '', '/workspace/node_modules/d.js': '' }));
  assert.equal(await verbs.glob_files({ pattern: '**/*.js' }), 'a.js\nsrc/b.js');
  assert.equal(await verbs.glob_files({ pattern: '*.js', path: 'src' }), 'src/b.js');
  assert.equal(await verbs.glob_files({ pattern: '*.md' }), 'no matches');
});

test('grep_files searches recursively, filters by glob, and reports path:line:text', async () => {
  const verbs = verbsOver(memoryFs({ '/workspace/a.txt': 'Hello\nworld', '/workspace/src/b.js': 'hello there', '/workspace/node_modules/c.js': 'hello' }));
  assert.equal(await verbs.grep_files({ pattern: 'hello', ignore_case: true }), 'a.txt:1:Hello\nsrc/b.js:1:hello there');
  assert.equal(await verbs.grep_files({ pattern: 'hello', glob: '*.js' }), 'src/b.js:1:hello there');
  assert.equal(await verbs.grep({ pattern: 'zzz' }), 'no matches');
});

test('grep_files stops at the match cap', async () => {
  const verbs = verbsOver(memoryFs({ '/workspace/a': Array.from({ length: 50 }, () => 'hit').join('\n') }), { maxMatches: 5 });
  assert.match(await verbs.grep_files({ pattern: 'hit' }), /\[stopped at 5 matches\]$/);
});

test('shell runs in the working directory and folds stderr and the exit code into the text', async () => {
  const seen = [];
  const exec = async (command) => {
    seen.push(command);
    return command.includes('fail') ? { stdout: 'out\n', stderr: 'bad\n', exitCode: 2 } : { stdout: 'ok\n', stderr: '', exitCode: 0 };
  };
  const verbs = verbsOver(memoryFs(), { exec });
  assert.equal(await verbs.shell({ action: 'run', command: 'echo ok' }), 'ok');
  assert.equal(await verbs.run_shell({ command: 'fail' }), 'out\nbad\n[exit 2]');
  assert.equal(seen[0], "cd '/workspace' && echo ok");
  await assert.rejects(verbsOver(memoryFs()).shell({ command: 'ls' }), /not available/);
});

test('fetch returns the response text and the aliases point at the same verbs', async () => {
  const verbs = verbsOver(memoryFs(), { fetch: async (url) => ({ text: async () => `body of ${url}` }) });
  assert.equal(await verbs.fetch({ url: 'http://x/y' }), 'body of http://x/y');
  assert.equal(verbs.find, verbs.glob_files);
  assert.equal(verbs.grep, verbs.grep_files);
});

test('hostCall answers JSON text for results, failures and unknown verbs', async () => {
  const call = hostCall(verbsOver(memoryFs({ '/workspace/a': 'A' })));
  assert.deepEqual(JSON.parse(await call('read_file', '{"path":"a"}')), { ok: true, text: 'A' });
  assert.match(JSON.parse(await call('read_file', '{"path":"zz"}')).error, /no such file/);
  assert.deepEqual(JSON.parse(await call('nope', '{}')), { ok: false, error: 'unknown verb: nope' });
});

test('the exec-backed file system drives the same verbs through a real shell', async () => {
  const root = mkdtempSync(join(tmpdir(), 'agent-tools-'));
  const exec = (command) => new Promise((resolve) => {
    execFile('bash', ['-c', command], (error, stdout, stderr) => resolve({ stdout, stderr, exitCode: error ? (error.code ?? 1) : 0 }));
  });
  try {
    const verbs = createVerbs({ fs: execFs(exec), exec, cwd: root });
    await verbs.write_file({ path: 'a/b.txt', content: "it's here\nno trailing newline" });
    assert.equal(readFileSync(join(root, 'a/b.txt'), 'utf8'), "it's here\nno trailing newline");
    assert.equal(await verbs.read_file({ path: 'a/b.txt' }), "it's here\nno trailing newline");
    await verbs.edit_file({ path: 'a/b.txt', old_string: "it's", new_string: 'it is' });
    assert.equal(await verbs.grep_files({ pattern: 'here', path: 'a' }), 'a/b.txt:1:it is here');
    assert.equal(await verbs.shell({ command: 'cat a/b.txt | head -c 5' }), 'it is');
    await assert.rejects(verbs.read_file({ path: 'missing' }), /no such file/);
    assert.equal(existsSync(join(root, 'a')), true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
