import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ignoreRules } from '../web/drive/ignore.js';
import { mkdirSync, sandboxHome, writeFileSync } from './support/drive-disk.mjs';
import { git } from './support/drive-git.mjs';

const RULES = {
  '.gitignore': '# comment\n*.log\n!keep.log\n/top.txt\nbuild/\ndocs/**/draft\n**/cache\nnested/*\n!nested/kept\n?.tmp\n[abc].bin\n[!abc].dat\n\\#literal\ntrail \n',
  'sub/.gitignore': 'local\n/only-here\n!deep.log\n',
  '.git/info/exclude': 'secret*\n',
};
const FILES = ['a.log', 'keep.log', 'sub/a.log', 'sub/deep.log', 'sub/x/deep.log', 'top.txt', 'sub/top.txt', 'build/out', 'sub/build/out', 'buildfile', 'docs/draft', 'docs/a/b/draft', 'x/draft', 'cache/x', 'y/cache/x', 'nested/gone', 'nested/kept', 'q.tmp', 'qq.tmp', 'a.bin', 'd.bin', 'a.dat', 'z.dat', '#literal', 'trail', 'sub/local', 'local', 'sub/only-here', 'sub/x/only-here', 'secret.key', 'tracked.log', 'build/tracked', 'plain', 'sp ace/a.log'];

test('what git would leave out is left out, as git itself says, and what it tracks never is', () => {
  const top = `${sandboxHome()}/project`;
  mkdirSync(top, { recursive: true });
  git(top, 'init', '-q');
  for (const [path, content] of [...Object.entries(RULES), ...FILES.map((path) => [path, path])]) {
    mkdirSync(`${top}/${path}`.replace(/\/[^/]*$/, ''), { recursive: true });
    writeFileSync(`${top}/${path}`, content);
  }
  git(top, 'add', '-f', 'tracked.log', 'build/tracked');
  for (const version of ['2', '3']) {
    git(top, 'update-index', '--index-version', version);
    const expected = new Set(git(top, 'ls-files', '--others', '--ignored', '--exclude-standard', '-z').split('\0').filter(Boolean));
    const ignored = ignoreRules(top);
    const found = [...FILES, ...Object.keys(RULES).filter((path) => !path.startsWith('.git/'))].filter((path) => ignored(path, false));
    assert.deepEqual(found.sort(), [...expected].sort());
  }
  assert.equal(ignoreRules(top)('build', true), false);
  assert.equal(ignoreRules(top)('y/cache', true), true);
});
