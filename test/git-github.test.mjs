import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startGithubStandIn } from './support/github-stand-in.mjs';

globalThis.self ??= globalThis;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => (String(url).startsWith('file:') ? { ok: true, text: async () => readFileSync(new URL(url), 'utf8') } : realFetch(url, init));

const { createShell } = await import('../web/bash-shell.js');
const { mkdirSync } = await import('../web/shims/fs.js');
const { commitInfo, createCommitRebuilder, parseRemoteUrl } = await import('../web/git-github.js');

mkdirSync('/workspace', { recursive: true });

const hubs = [];
after(async () => {
  for (const hub of hubs) await hub.close();
});

let folders = 0;
async function session(options) {
  const hub = await startGithubStandIn(options);
  hubs.push(hub);
  const shell = await createShell();
  const folder = `/workspace/github-${++folders}`;
  const sh = async (command, exitCode = 0) => {
    const result = await shell.run(command);
    assert.equal(result.exitCode, exitCode, `${command}\n${result.output}`);
    return result.output;
  };
  await sh(`mkdir -p ${folder} && cd ${folder} && export GITHUB_API_URL=${hub.api} GITHUB_RAW_URL=${hub.raw}`);
  const token = () => sh(`export GITHUB_TOKEN=${hub.token}`);
  return { hub, sh, token, folder };
}

function demo(hub) {
  const repo = hub.create('acme', 'demo');
  repo.commit({ message: 'initial commit', files: { 'README.md': '# demo\n', 'src/a.js': 'export const a = 1;\n', 'run.sh': '#!/bin/sh\necho ran\n', 'data.bin': Buffer.from([0, 1, 2, 3, 255]), 'u.txt': 'héllo\n' }, executables: ['run.sh'], links: { 'CLAUDE.md': 'README.md' }, zone: '+0545' });
  repo.commit({ message: 'second\n\nwith a body', files: { 'src/b.js': 'export const b = 2;\n' }, zone: '-0330' });
  repo.commit({ message: 'signed one', files: { 'src/c.js': 'export const c = 3;\n' }, sign: true, zone: '+0000' });
  repo.commit({ message: 'feature work', files: { 'f.txt': 'f\n' }, branch: 'feature' });
  return repo;
}

test('a remote URL is taken only when it names a github.com repository and carries no credentials', () => {
  for (const url of ['https://github.com/o/r', 'https://github.com/o/r.git', 'https://www.github.com/o/r/', 'git@github.com:o/r.git', 'ssh://git@github.com/o/r', 'git://github.com/o/r']) assert.deepEqual(parseRemoteUrl(url), { owner: 'o', repo: 'r' }, url);
  for (const url of ['https://gitlab.com/o/r', 'https://github.com/o', 'https://github.com/o/r/tree/main', 'https://token@github.com/o/r', 'https://u:p@github.com/o/r', '../r', 'o/r']) assert.throws(() => parseRemoteUrl(url), /does not name|is not a|refused|is not a URL/, url);
});

test('a commit is rebuilt only when the text hashes to the id GitHub gave', async () => {
  const rebuild = createCommitRebuilder();
  const info = commitInfo({ sha: '0'.repeat(40), tree: { sha: '1'.repeat(40) }, parents: [], message: 'x', author: { name: 'a', email: 'a@x', date: '2020-01-01T00:00:00Z' }, committer: { name: 'a', email: 'a@x', date: '2020-01-01T00:00:00Z' }, verification: { signature: null, payload: null } });
  assert.equal(await rebuild(info), null);
});

test('git clone takes a repository through the REST API with exact commits, modes and links, and status, log, branch and remote agree', async () => {
  const { hub, sh } = await session();
  const repo = demo(hub);
  const cloned = await sh('git clone https://github.com/acme/demo');
  assert.match(cloned, /^Cloning into 'demo'\.\.\.\nFetched branch main through the GitHub REST API: 8 files, 3 commits\./);
  await sh('cd demo');
  assert.equal(await sh('git status'), "On branch main\nYour branch is up to date with 'origin/main'.\n\nnothing to commit, working tree clean\n");
  assert.equal(await sh('git status -sb'), '## main...origin/main\n');
  assert.deepEqual((await sh('git log --format=%H')).trim().split('\n'), repo.log().map((line) => line.split(' ')[0]));
  assert.match(await sh('git log -2'), /\+0000\n\n    signed one\n[\s\S]*-0330\n\n    second\n\n    with a body/);
  assert.equal(await sh('./run.sh'), 'ran\n');
  assert.equal(await sh('readlink CLAUDE.md && cat CLAUDE.md src/a.js u.txt'), 'README.md\n# demo\nexport const a = 1;\nhéllo\n');
  assert.equal(await sh('wc -c < data.bin'), '5\n');
  assert.equal(await sh('git remote -v'), 'origin\thttps://github.com/acme/demo (fetch)\norigin\thttps://github.com/acme/demo (push)\n');
  assert.match(await sh('git branch -a -vv'), /^\* main +[0-9a-f]{7} \[origin\/main\] signed one\n {2}remotes\/origin\/HEAD -> origin\/main\n {2}remotes\/origin\/main +[0-9a-f]{7} signed one\n$/);
  assert.ok(hub.requests.every((request) => !request.authed));
  assert.match(await sh('cd .. && gh repo clone acme/demo other'), /^Cloning into 'other'\.\.\./);
  assert.equal(await sh('cat other/src/b.js'), 'export const b = 2;\n');
});

test('committing in a clone needs an identity, a token supplies the account, and git push sends the same commit to GitHub', async () => {
  const { hub, sh, token } = await session();
  const repo = demo(hub);
  await sh('git clone -q https://github.com/acme/demo && cd demo && echo change >> README.md');
  assert.match(await sh('git commit -am no', 128), /^fatal: Author identity unknown\. In a GitHub repository set it before committing/);
  await sh('git config user.name Someone && git config user.email someone@example.com && git commit -qam "from the page"');
  assert.match(await sh('git status'), /Your branch is ahead of 'origin\/main' by 1 commit\./);
  assert.match(await sh('git push', 128), /pushing needs a GitHub token: export GITHUB_TOKEN/);
  await token();
  const local = (await sh('git rev-parse HEAD')).trim();
  assert.match(await sh('git push'), /^To https:\/\/github\.com\/acme\/demo\n {3}[0-9a-f]{7}\.\.[0-9a-f]{7}  main -> main\n$/);
  assert.equal(repo.head(), local);
  assert.match(repo.show('main'), /Author: Someone <someone@example\.com>[\s\S]*from the page[\s\S]*\+change/);
  assert.equal(repo.fsck(), '');
  assert.equal(await sh('git push'), 'Everything up-to-date\n');
  await sh('cd .. && git clone -q https://github.com/acme/demo again && cd again && echo more >> README.md');
  assert.match(await sh('git commit -am more'), /using your GitHub account, Octo Test <42\+octotest@users\.noreply\.github\.com>/);
});

test('git pull fast-forwards without touching local work, merges diverged history, and a behind push is rejected', async () => {
  const { hub, sh, token } = await session();
  const repo = demo(hub);
  await token();
  await sh('git clone -q https://github.com/acme/demo && cd demo');
  repo.commit({ message: 'remote change', files: { 'src/a.js': 'export const a = 10;\n', 'new.txt': 'n\n' } });
  await sh('echo mine >> src/a.js');
  assert.match(await sh('git pull', 1), /Your local changes to the following files would be overwritten by merge:\n\tsrc\/a\.js/);
  await sh('git restore src/a.js && echo u > new.txt');
  assert.match(await sh('git pull', 1), /untracked working tree files would be overwritten by merge:\n\tnew\.txt/);
  assert.equal(await sh('cat new.txt src/a.js'), 'u\nexport const a = 1;\n');
  await sh('rm new.txt');
  assert.match(await sh('git pull'), /Fast-forward\n new\.txt +\| 1 \+\n src\/a\.js +\| 2 \+-/);
  assert.equal((await sh('git rev-parse HEAD')).trim(), repo.head());

  repo.commit({ message: 'remote two', files: { 'two.txt': '2\n' } });
  await sh('echo l > local.txt && git add local.txt && git commit -qm local');
  assert.match(await sh('git push', 1), /\[rejected\] +main -> main \(fetch first\)[\s\S]*hint: GitHub has commits/);
  assert.match(await sh('git pull'), /Merge made by the 'ort' strategy\./);
  await sh('git push -q');
  assert.equal((await sh('git rev-parse HEAD')).trim(), repo.head());
  assert.equal(await sh('git status --porcelain'), '');
  assert.match(repo.log().join('\n'), /Merge branch 'main' of https:\/\/github\.com\/acme\/demo/);
  assert.equal(repo.fsck(), '');

  repo.commit({ message: 'theirs', files: { 'two.txt': 'theirs\n' } });
  await sh('echo ours > two.txt && git commit -qam ours');
  const before = await sh('git rev-parse HEAD');
  assert.match(await sh('git pull', 1), /conflicts in two\.txt[\s\S]*git reset --hard origin\/main/);
  assert.equal(await sh('git rev-parse HEAD'), before);
  assert.match(await sh('git push --force-with-lease'), /\(forced update\)/);
  assert.equal(repo.head(), before.trim());
});

test('a new branch is pushed with -u, gh pr create opens a pull request for it, and other branches are checked out from GitHub', async () => {
  const { hub, sh, token } = await session();
  const repo = demo(hub);
  await sh('git clone -q https://github.com/acme/demo && cd demo');
  assert.match(await sh('gh pr create --fill', 1), /needs a GitHub token/);
  await token();
  assert.equal(await sh('gh auth status'), 'github.com\n  Logged in to github.com account octotest (GITHUB_TOKEN)\n');
  await sh('git switch -c topic && echo t > topic.txt && git add -A && git commit -qm "add topic"');
  assert.match(await sh('gh pr create --fill', 1), /push it first: git push -u origin topic/);
  assert.match(await sh('git push', 128), /has no upstream branch[\s\S]*git push --set-upstream origin topic/);
  assert.match(await sh('git push -u origin topic'), /\* \[new branch\] +topic -> topic\nbranch 'topic' set up to track 'origin\/topic'\./);
  assert.equal(await sh('gh pr create --fill'), 'Creating pull request for topic into main in acme/demo\n\nhttps://github.com/acme/demo/pull/1\n');
  assert.deepEqual(repo.pulls, [{ title: 'add topic', body: '', head: 'topic', base: 'main' }]);
  assert.match(await sh('gh pr create --title again --body b', 1), /422: Validation Failed: A pull request already exists/);
  assert.equal(await sh('git checkout feature'), "branch 'feature' set up to track 'origin/feature'.\nSwitched to a new branch 'feature'\n");
  assert.equal(await sh('cat f.txt'), 'f\n');
  assert.match(await sh('git checkout nosuch', 1), /pathspec 'nosuch' did not match/);
  assert.match(await sh('git push origin --delete topic'), /- \[deleted\] +topic/);
  assert.equal(await sh('git branch -r'), '  origin/HEAD -> origin/main\n  origin/feature\n  origin/main\n');
});

test('history is shallow past the newest 100 commits, --depth sets it, and git fetch --unshallow completes it', async () => {
  const { hub, sh, token } = await session();
  const repo = hub.create('acme', 'many');
  for (let n = 0; n < 130; n++) repo.commit({ message: `c${n}`, files: { [`f${n % 3}.txt`]: `v${n}\n` } });
  await token();
  assert.match(await sh('git clone https://github.com/acme/many'), /the history is shallow; git fetch --unshallow gets the rest/);
  assert.equal((await sh('git -C many log --oneline | wc -l')).trim(), '100');
  await sh('cd many && git fetch --unshallow');
  assert.equal((await sh('git log --oneline | wc -l')).trim(), '130');
  await sh('test ! -e .git/shallow && cd .. && git clone -q --depth 1 https://github.com/acme/many one && cd one');
  assert.equal((await sh('git log --format=%s')).trim(), 'c129');
  repo.commit({ message: 'later', files: { 'later.txt': 'l\n' } });
  await sh('git pull -q');
  assert.equal(await sh('git log --format=%s'), 'later\nc129\n');
});

test('when GitHub signs the commits it stores, the local branch takes the ids GitHub gave them', async () => {
  const { hub, sh, token } = await session({ signApiCommits: true });
  const repo = demo(hub);
  await token();
  await sh('git clone -q https://github.com/acme/demo && cd demo && echo a >> README.md && git commit -qam one && echo b >> README.md && git commit -qam two');
  const mine = await sh('git rev-parse HEAD');
  assert.match(await sh('git push'), /note: GitHub stored 2 commits under new ids/);
  assert.notEqual(await sh('git rev-parse HEAD'), mine);
  assert.equal((await sh('git rev-parse HEAD')).trim(), repo.head());
  assert.match(await sh('git status'), /up to date with 'origin\/main'[\s\S]*working tree clean/);
  assert.equal(repo.fsck(), '');
});

test('a repository made with git init pushes a new branch to a remote added by hand, and a branch it lacks is named', async () => {
  const { hub, sh, token } = await session();
  const repo = demo(hub);
  await token();
  await sh('git init -q && git remote add origin https://github.com/acme/demo && git config thebird.gate false && echo o > o.txt && git add o.txt && git commit -qm own');
  assert.match(await sh('git push -u origin nope', 1), /error: src refspec nope does not match any/);
  await sh('git branch own && git push -q -u origin own');
  assert.deepEqual(repo.log('own').map((line) => line.replace(/^\S+ /, '')), ['Octo Test <42+octotest@users.noreply.github.com> own']);
  assert.match(await sh('git fetch && git branch -r'), /origin\/feature\n {2}origin\/main\n {2}origin\/own/);
  assert.match(await sh('git pull origin main', 128), /refusing to merge unrelated histories/);
  assert.equal(repo.fsck(), '');
});

test('submodules and Git LFS are named as unsupported, and a push leaves the submodule entry as it was', async () => {
  const { hub, sh, token } = await session();
  const repo = hub.create('acme', 'mods');
  const gitlink = '1234567890123456789012345678901234567890';
  repo.commit({ message: 'sub and lfs', files: { '.gitattributes': '*.psd filter=lfs\n', 'big.psd': 'version https://git-lfs.github.com/spec/v1\nsize 123\n', 'x.txt': 'x\n' }, gitlinks: { vendor: gitlink } });
  await token();
  const cloned = await sh('git clone https://github.com/acme/mods');
  assert.match(cloned, /submodules are not downloaded in the in-page shell; their directories are empty: vendor/);
  assert.match(cloned, /Git LFS is not supported in the in-page shell; these files hold LFS pointers, not their contents: big\.psd/);
  await sh('cd mods && echo y >> x.txt && git commit -qam y && git push -q');
  assert.match(repo.git(['ls-tree', 'main']).toString(), new RegExp(`160000 commit ${gitlink}\tvendor`));
});

test('a private repository, a bad token, a spent rate limit and a non-GitHub host each say what is wrong', async () => {
  const { hub, sh } = await session({ anonymousLimit: 1 });
  const repo = hub.create('acme', 'secret', { isPrivate: true });
  repo.commit({ files: { 's.txt': 's\n' } });
  assert.match(await sh('git clone https://github.com/acme/secret', 1), /found nothing[\s\S]*export GITHUB_TOKEN/);
  assert.match(await sh('git clone https://github.com/acme/secret', 1), /rate limit reached[\s\S]*resets at \d\d:\d\d UTC\. Export GITHUB_TOKEN to get 5000 an hour\./);
  assert.match(await sh('git clone https://gitlab.com/a/b', 1), /is not a GitHub repository/);
  await sh('export GITHUB_TOKEN=wrong');
  assert.match(await sh('git clone https://github.com/acme/secret', 1), /rejected the token/);
  assert.equal(await sh('ls'), '');
  await sh(`export GITHUB_TOKEN=${hub.token} && git clone -q git@github.com:acme/secret.git`);
  assert.equal(await sh('cat secret/s.txt'), 's\n');
  assert.ok(hub.requests.every((request) => !request.path.startsWith('/raw/')));
});

test('the commit gate stays off only in a clone', async () => {
  const { hub, sh } = await session();
  demo(hub);
  await sh('git clone -q https://github.com/acme/demo && git init -q made');
  assert.equal(await sh('git -C demo config thebird.gate'), 'false\n');
  assert.match(await sh('cd made && echo x > x && git add x && git commit -m x', 1), /commit refused by the in-page commit gate/);
});
