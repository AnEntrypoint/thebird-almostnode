import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';

const guest = join(import.meta.dirname, '..', 'guest', 'git-github');
const root = mkdtempSync(join(tmpdir(), 'git-github-'));
const PLAIN = { PATH: process.env.PATH, HOME: root, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_ALLOW_PROTOCOL: 'file', LC_ALL: 'C.UTF-8' };
for (const [role, who] of [['AUTHOR', 'Ana Ñandú'], ['COMMITTER', 'Bo']]) Object.assign(PLAIN, { [`GIT_${role}_NAME`]: who, [`GIT_${role}_EMAIL`]: `${role}@example.org` });
const seen = [];
let state;

const plain = (at, args, more = {}) => execFileSync('git', args, { cwd: at, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], ...more, env: { ...PLAIN, ...more.env } });
const lines = (at, ...args) => plain(at, args).split('\n').filter(Boolean);
const source = (name) => join(root, 'owner', name);

const save = (at, message, { author = '+0000', committer = author, files = {} } = {}) => {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(at, path, '..'), { recursive: true });
    writeFileSync(join(at, path), content);
  }
  plain(at, ['add', '-A']);
  plain(at, ['commit', '-q', '--allow-empty', '-m', message], { env: { GIT_AUTHOR_DATE: `1700000000 ${author}`, GIT_COMMITTER_DATE: `1700000100 ${committer}` } });
};

const rewritten = (at, change) => {
  const sha = plain(at, ['hash-object', '-t', 'commit', '-w', '--stdin'], { input: change(plain(at, ['cat-file', 'commit', 'HEAD'])) }).trim();
  plain(at, ['reset', '-q', sha]);
};

const person = (line) => {
  const [, name, email, seconds] = /^\w+ (.*) <(.*)> (\d+) /.exec(line);
  return { name, email, date: `${new Date(seconds * 1000).toISOString().slice(0, 19)}Z` };
};

const shown = (raw) => {
  const signature = /\ngpgsig (.*(?:\n .*)*)/.exec(raw);
  const [head, message] = raw.split(/\n\n([\s\S]*)/);
  const field = (name) => head.split('\n').filter((line) => line.startsWith(`${name} `));
  return { field, message: message.trimEnd(), verification: { payload: signature && raw.replace(signature[0], ''), signature: signature && signature[1].replaceAll('\n ', '\n') } };
};

const commitOf = (at, sha) => {
  const { field, message, verification } = shown(plain(at, ['cat-file', 'commit', sha]));
  return { sha, parents: field('parent').map((line) => ({ sha: line.slice(7) })), commit: { tree: { sha: field('tree')[0].slice(5) }, author: person(field('author')[0]), committer: person(field('committer')[0]), message, verification } };
};

const treeOf = (at, sha, recursive) => {
  const tree = plain(at, ['ls-tree', '-z', ...(recursive ? ['-r', '-t'] : []), sha]).split('\0').filter(Boolean).map((line) => {
    const [, mode, type, hash, path] = /^(\d+) (\w+) (\w+)\t([\s\S]*)$/.exec(line);
    return { path, mode, type, sha: hash };
  });
  const truncated = recursive && tree.length > state.whole;
  return { sha, tree: truncated ? tree.slice(0, state.whole) : tree, truncated };
};

const API = [
  [/^$/, () => ({ default_branch: 'main', private: Boolean(state.token) })],
  [/^\/commits\?(?:sha=(.*)&)?per_page=(\d+)$/, (at, from = 'main', count) => lines(at, 'rev-list', '-n', count, from).map((sha) => commitOf(at, sha))],
  [/^\/git\/matching-refs\/(.*)$/, (at, start) => lines(at, 'for-each-ref', '--format=%(refname) %(objectname) %(objecttype)').map((line) => line.split(' ')).filter(([ref]) => ref.startsWith(`refs/${start}`)).map(([ref, sha, type]) => ({ ref, object: { sha, type } }))],
  [/^\/git\/trees\/(\w+)(\?recursive=1)?$/, treeOf],
  [/^\/git\/blobs\/(\w+)$/, (at, sha) => execFileSync('git', ['cat-file', 'blob', sha], { cwd: at })],
  [/^\/git\/tags\/(\w+)$/, (at, sha) => {
    const { field, message, verification } = shown(plain(at, ['cat-file', 'tag', sha]));
    return { sha, tag: field('tag')[0].slice(4), message, verification, tagger: person(field('tagger')[0]), object: { sha: field('object')[0].slice(7), type: field('type')[0].slice(5) } };
  }],
];

const pageFetch = (port) => `#!${process.execPath}
const { url, headers } = JSON.parse(process.env.REQUEST);
fetch(url.replace('https:/', 'http://127.0.0.1:${port}'), { headers }).then(async (reply) => {
  process.stderr.write(JSON.stringify({ status: reply.status, headers: [...reply.headers] }) + '\\n');
  process.stdout.write(Buffer.from(await reply.arrayBuffer()));
});
`;

const answer = ({ authorization }, url) => {
  const [, host, name, rest] = /^\/([\w.]+)\/(?:repos\/)?owner\/([\w-]+)(.*)$/.exec(url);
  const at = source(name);
  if (authorization !== state.token) return 404;
  if (host === 'raw.githubusercontent.com') return state.raw ?? execFileSync('git', ['cat-file', 'blob', rest.slice(1).split('/').map(decodeURIComponent).join('/').replace('/', ':')], { cwd: at });
  seen.push(rest);
  if (seen.length > state.limit) return 403;
  if (!existsSync(at)) return 404;
  if (rest && !lines(at, 'for-each-ref').length) return 409;
  const [pattern, reply] = API.find(([one]) => one.test(rest));
  return reply(at, ...pattern.exec(rest).slice(1).map((word) => word && decodeURIComponent(word)));
};

const server = createServer((request, response) => {
  const body = answer(request.headers, request.url);
  response.setHeader('x-ratelimit-limit', '60');
  response.setHeader('x-ratelimit-remaining', String(Math.max(0, state.limit - seen.length)));
  response.setHeader('x-ratelimit-reset', String(Math.floor(Date.now() / 1000) + state.reset));
  if (typeof body === 'number') return response.writeHead(body).end('{"message":"no"}');
  return response.end(Buffer.isBuffer(body) ? body : JSON.stringify(body));
});

const git = (at, ...args) => new Promise((resolve) => {
  const { GIT_ALLOW_PROTOCOL, ...env } = { ...PLAIN, PATH: `${join(guest, 'bin')}:${root}:${PLAIN.PATH}`, GIT_CONFIG_SYSTEM: join(guest, 'git.cnf') };
  execFile('git', args, { cwd: at, env, encoding: 'utf8' }, (error, stdout, stderr) => resolve({ code: error?.code ?? 0, stdout, stderr }));
});

const cloned = async (name, ...args) => {
  const at = mkdtempSync(join(root, 'clone-'));
  const { code, stderr } = await git(at, 'clone', '-c', 'advice.detachedHead=false', ...args, `https://github.com/owner/${name}`, 'ours');
  return { at: join(at, 'ours'), code, stderr, real: () => {
    plain(at, ['clone', '-q', '-c', 'advice.detachedHead=false', '--depth', '1', ...args, `file://${source(name)}`, 'real']);
    return join(at, 'real');
  } };
};

const inside = (at) => ({
  head: lines(at, 'rev-parse', 'HEAD'),
  objects: lines(at, 'cat-file', '--batch-all-objects', '--batch-check').filter((line) => !line.includes(' tag ')),
  files: lines(at, 'ls-files', '-s'),
  shallow: readFileSync(join(at, '.git', 'shallow'), 'utf8'),
  status: lines(at, 'status', '--porcelain'),
  fsck: lines(at, 'fsck', '--full', '--strict'),
});

const same = (ours, real) => {
  assert.deepEqual(inside(ours), inside(real));
  assert.deepEqual([inside(ours).status, inside(ours).fsck], [[], []]);
};

before(async () => {
  for (const name of ['part', 'many', 'empty', 'odd']) {
    mkdirSync(source(name), { recursive: true });
    plain(source(name), ['init', '-q', '-b', 'main']);
  }
  const [part, many, odd] = ['part', 'many', 'odd'].map(source);
  save(part, 'pinned', { files: { 'part.txt': 'pinned' } });
  const pinned = lines(part, 'rev-parse', 'HEAD')[0];
  save(part, 'newer', { files: { 'part.txt': 'newer' } });

  save(many, 'root');
  save(many, 'first', { files: { 'README.md': 'one' } });
  plain(many, ['tag', 'light']);
  for (const [name, zone] of [['v1', '+1245'], ['v1-again', '-0930']]) plain(many, ['tag', '-a', name, '-m', `about ${name}`, name === 'v1' ? 'main' : 'v1'], { env: { GIT_COMMITTER_DATE: `1700000200 ${zone}` } });
  plain(many, ['switch', '-q', '-c', 'feature/ü']);
  save(many, 'signed', { files: { 'only-here.txt': 'x' } });
  rewritten(many, (raw) => raw.replace('\n\n', '\ngpgsig -----BEGIN SSH SIGNATURE-----\n U1NIU0lH$&\n -----END SSH SIGNATURE-----\n \n\n'));
  plain(many, ['switch', '-q', 'main']);
  symlinkSync('a/deep/one.txt', join(many, 'link'));
  save(many, 'second\n\nwith a body', { author: '+0545', committer: '-0330', files: {
    'a/deep/one.txt': '1', 'a/deep/two.txt': '1', 'a-b': '2', 'a.b': '3', 'ä #?%25&+.txt': '4', 'run.sh': '#!/bin/sh\n', nothing: '', large: 'x'.repeat(300_000), 'bytes.bin': Buffer.from([0, 255, 10, 13, 10, 128]),
    '.gitmodules': '[submodule "part"]\n\tpath = part\n\turl = ../part\n',
  } });
  chmodSync(join(many, 'run.sh'), 0o755);
  plain(many, ['update-index', '--add', '--cacheinfo', `160000,${pinned},part`]);
  mkdirSync(join(many, 'part'));
  plain(many, ['commit', '-q', '-a', '--amend', '--no-edit'], { env: { GIT_AUTHOR_DATE: '1700000000 +0545', GIT_COMMITTER_DATE: '1700000100 -0330' } });

  save(odd, 'in another encoding', { files: { x: 'x' } });
  rewritten(odd, (raw) => raw.replace('\n\n', '\nencoding ISO-8859-1\n\n'));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  writeFileSync(join(root, 'page-fetch'), pageFetch(server.address().port), { mode: 0o755 });
});

beforeEach(() => {
  seen.length = 0;
  state = { limit: 60, reset: 1500, whole: 100_000 };
});

after(() => {
  server.closeAllConnections();
  server.close();
  rmSync(root, { recursive: true });
});

test('a clone is what git clone --depth 1 makes, for three requests to the API', async () => {
  const { at, code, stderr, real } = await cloned('many');
  assert.equal(code, 0, stderr);
  assert.equal(seen.length, 3, seen.join('\n'));
  same(at, real());
  assert.equal(readFileSync(join(at, 'link'), 'utf8'), '1');
  assert.match(stderr, /without a relay only the newest commit comes/);
});

test('--branch takes another branch, a tag, and a tag of a tag', async () => {
  for (const name of ['feature/ü', 'light', 'v1', 'v1-again']) {
    const { at, code, stderr, real } = await cloned('many', '--depth', '1', '--branch', name);
    assert.equal(code, 0, stderr);
    assert.doesNotMatch(stderr, /thebird/);
    const other = real();
    same(at, other);
    assert.deepEqual(lines(at, 'rev-parse', name), lines(other, 'rev-parse', name));
  }
});

test('a submodule comes at the commit that is asked for', async () => {
  const { at } = await cloned('many');
  const { code, stderr } = await git(at, 'submodule', 'update', '--init');
  assert.equal(code, 0, stderr);
  assert.equal(readFileSync(join(at, 'part', 'part.txt'), 'utf8'), 'pinned');
});

test('a pull joins the new commits to the ones that are here, and a push says what it needs', async () => {
  const { at } = await cloned('part');
  const part = source('part');
  seen.length = 0;
  assert.equal((await git(at, 'pull')).stdout, 'Already up to date.\n');
  assert.equal(seen.length, 1);
  plain(part, ['switch', '-q', '-c', 'side', 'HEAD~1']);
  save(part, 'on the side', { files: { side: '1' } });
  plain(part, ['switch', '-q', 'main']);
  save(part, 'straight on', { files: { 'part.txt': 'newest' } });
  plain(part, ['merge', '-q', '--no-edit', 'side']);
  state.limit = seen.length + 3;
  assert.match((await git(at, 'pull')).stderr, /^thebird: 3 new commits need as many requests, and GitHub's API takes 1 more from a visitor without a token in the next 25 minutes\. .*\n$/);
  state.limit = 60;
  const { code, stderr } = await git(at, 'pull', '--ff-only');
  assert.equal(code, 0, stderr);
  assert.deepEqual(lines(at, 'rev-parse', 'HEAD'), lines(part, 'rev-parse', 'main'));
  assert.deepEqual(lines(at, 'log', '--format=%s').sort(), ["Merge branch 'side'", 'newer', 'on the side', 'straight on']);
  assert.deepEqual([inside(at).status, inside(at).fsck], [[], []]);
  save(at, 'mine', { files: { mine: '1' } });
  assert.match((await git(at, 'push')).stderr, /^thebird: a push to GitHub needs a relay or GitHub's API, .*\n$/);
});

test('a listing that GitHub cuts and files that arrive wrong are asked for in parts from the API', async () => {
  Object.assign(state, { whole: 5, raw: Buffer.from('wrong') });
  const { at, code, stderr, real } = await cloned('many');
  assert.equal(code, 0, stderr);
  same(at, real());
});

test('a private repository opens with the token that git has, which only the API sees', async () => {
  state.token = 'Bearer secret';
  const { at, code, stderr } = await cloned('many', '-c', 'credential.helper=!echo username=me; echo password=secret; :');
  assert.equal(code, 0, stderr);
  assert.deepEqual([inside(at).status, inside(at).fsck], [[], []]);
  assert.match((await cloned('many')).stderr, /thebird: GitHub shows nothing at owner\/many to a visitor without a token\./);
});

test('what cannot be had fails with one sentence and leaves nothing behind', async () => {
  const cases = [
    ['odd', {}, /^thebird: GitHub's API does not show the commit \w{40} exactly as git has it, so only a relay can fetch it\.$/],
    ['many', { limit: 2 }, /^thebird: GitHub's API takes 60 requests an hour from a visitor without a token, and the next one in 25 minutes\.$/],
    ['many', { limit: 2, reset: 50 }, /, and the next one in 1 minute\.$/],
    ['none', {}, /^thebird: GitHub shows nothing at owner\/none to a visitor without a token\.$/],
  ];
  for (const [name, change, said] of cases) {
    seen.length = 0;
    Object.assign(state, change);
    const { at, code, stderr } = await cloned(name);
    assert.equal(code, 128);
    assert.match(stderr.split('\n').slice(1).join('\n').trimEnd(), said);
    assert.ok(!existsSync(at));
    Object.assign(state, { limit: 60, reset: 1500 });
  }
  const { code, stderr } = await cloned('empty');
  assert.equal(code, 0);
  assert.match(stderr, /You appear to have cloned an empty repository/);
});
