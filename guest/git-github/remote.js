import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, mkdtempSync, readFileSync, readSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';

const AT_ONCE = 16;
const HISTORY = 100;
const SHOWN = 256;
const FETCH = 'REQUEST="{\\"url\\":\\"$1\\",\\"method\\":\\"GET\\",\\"headers\\":$HEADERS}" page-fetch > "$0" 2> "$0.head" || echo "The answer was cut." >> "$0.head"';
const ALONE = { ...process.env, GIT_NO_LAZY_FETCH: '1' };
const [, , remote, url] = process.argv;
const escaped = (path) => path.split('/').map(encodeURIComponent).join('/');
const repo = escaped(/([^/:]+\/[^/]+?)(?:\.git)?\/*$/.exec(url)?.[1] ?? '');
const folder = mkdtempSync(join(tmpdir(), 'github-'));
const options = {};
const commits = new Map();
const types = new Map();
let left = Infinity;
let wait = '';

const fail = (message, status) => {
  throw Object.assign(new Error(message), { status });
};
const say = (message) => writeSync(2, message);
const at = (name) => join(folder, name);
const git = (args, more) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: Infinity, stdio: ['pipe', 'pipe', 'ignore'], env: ALONE, ...more });
const listed = (args, input = []) => git(args, { input: input.map((line) => `${line}\n`).join('') }).split('\n').filter(Boolean);
const present = (hashes) => new Set(listed(['cat-file', '--batch-check=%(objectname)'], hashes).filter((line) => line.length === 40));

const hashed = (type, hashes, ...flags) => (hashes.length ? listed(['hash-object', ...flags, '-t', type, '--literally', '--stdin-paths'], hashes.map(at)) : []);
const keep = (type, hashes) => {
  const found = hashed(type, hashes);
  const [right, wrong] = [true, false].map((same) => hashes.filter((sha, number) => (sha === found[number]) === same));
  hashed(type, right, '-w');
  return wrong;
};

const tokenOf = () => {
  try {
    return /^password=(.+)$/m.exec(git(['credential', 'fill'], { input: `url=https://github.com/${repo}.git\n\n`, env: { ...ALONE, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '' } }))[1];
  } catch {
    return null;
  }
};
const token = tokenOf();

const replyOf = (name) => {
  const [head, ...more] = readFileSync(at(`${name}.head`), 'utf8').trim().split('\n');
  if (more.length || !head.startsWith('{')) return { error: more[0] ?? head };
  const { status, headers } = JSON.parse(head);
  return { status, headers: new Map(headers) };
};

const download = (wanted, headers = {}) => {
  const input = wanted.map(([name, from]) => `${at(name)}\0${from}\0`).join('');
  spawnSync('xargs', ['-0', '-n', '2', '-P', AT_ONCE, 'sh', '-c', FETCH], { input, env: { ...process.env, HEADERS: JSON.stringify(headers) } });
  return wanted.map(([name]) => [name, replyOf(name)]);
};

const visitor = token ? 'your token' : 'a visitor without a token';

const api = (paths, { accept = 'application/vnd.github+json', names = paths.map((_, number) => `answer-${number}`) } = {}) => {
  const replies = download(names.map((name, number) => [name, `https://api.github.com/repos/${repo}${paths[number]}`]), { accept, ...(token && { authorization: `Bearer ${token}` }) });
  for (const [number, [name, { status, headers, error }]] of replies.entries()) {
    if (error) fail(`the page does not reach api.github.com: ${error}`);
    const [remaining, limit, reset, after] = ['x-ratelimit-remaining', 'x-ratelimit-limit', 'x-ratelimit-reset', 'retry-after'].map((header) => headers.get(header));
    left = Number(remaining ?? left);
    const minutes = Math.ceil((after ?? reset - Date.now() / 1000) / 60);
    wait = `${minutes} minute${minutes === 1 ? '' : 's'}`;
    if ((after || left === 0) && [403, 429].includes(status)) fail(`GitHub's API takes ${limit ?? 'a limited number of'} requests an hour from ${visitor}, and the next one in ${wait}.`);
    if (status === 401) fail('GitHub refuses the token that git has for github.com.');
    if (status === 404) fail(`GitHub shows nothing at ${decodeURIComponent(`${repo}${paths[number]}`)} to ${visitor}.`);
    if (status !== 200) fail(`GitHub answered ${status}: ${readFileSync(at(name), 'utf8').trim()}`, status);
  }
  return names.map((name) => readFileSync(at(name)));
};
const json = (...paths) => api(paths).map((bytes) => JSON.parse(bytes));

const noted = (list) => {
  for (const commit of list) commits.set(commit.sha, commit);
  return list[0];
};

const parentOf = (pid) => /^PPid:\s*(\d+)/m.exec(readFileSync(`/proc/${pid}/status`, 'utf8'))[1];

const wanted = () => {
  const words = readFileSync(`/proc/${parentOf(process.ppid)}/cmdline`, 'utf8').split('\0').slice(0, -1);
  const verb = words.findIndex((word) => word === 'clone' || word === 'fetch');
  if (verb < 0) return ['HEAD', 'refs/heads/*', 'refs/tags/*'];
  const { values, positionals } = parseArgs({ args: words.slice(verb + 1), options: { branch: { type: 'string', short: 'b' } }, strict: false, allowPositionals: true });
  if (words[verb] === 'clone') return [values.branch ?? 'HEAD'];
  const named = positionals.includes(remote) ? positionals.slice(positionals.indexOf(remote) + 1).filter((word) => word !== 'tag') : [];
  if (named.length) return named.map((word) => word.replace(/^\+/, '').split(':')[0]);
  const tracked = listed(['for-each-ref', '--format=refs/heads/%(refname:lstrip=3)', `refs/remotes/${remote}/`]).filter((ref) => ref !== 'refs/heads/HEAD');
  return tracked.length ? tracked : ['HEAD'];
};

const refsOf = (name) => {
  if (name === 'HEAD') {
    const [{ default_branch }, list] = json('', '/commits?per_page=1');
    return [`@refs/heads/${default_branch} HEAD`, `${noted(list).sha} refs/heads/${default_branch}`];
  }
  for (const path of name.startsWith('refs/') ? [name.slice(5)] : [`heads/${name}`, `tags/${name}`, name]) {
    const [start, end] = path.split('*');
    const [refs] = json(`/git/matching-refs/${escaped(start.replace(/\/$/, ''))}`);
    const found = refs.filter(({ ref }) => (end === undefined ? ref === `refs/${path}` : ref.startsWith(`refs/${start}`) && ref.endsWith(end)));
    for (const { object } of found) types.set(object.sha, object.type);
    if (found.length) return found.map(({ ref, object }) => `${object.sha} ${ref}`);
  }
  return [];
};

const list = (purpose) => {
  if (purpose) fail('a push to GitHub needs a relay or GitHub\'s API, because a web page may not reach the git server of github.com.');
  try {
    return [...new Set(wanted().flatMap(refsOf)), ''].join('\n');
  } catch (error) {
    if (error.status === 409) return '';
    throw error;
  }
};

const ZONES = Array.from({ length: 27 * 4 }, (_, quarter) => {
  const minutes = Math.abs(quarter * 15 - 12 * 60);
  return `${quarter < 12 * 4 ? '-' : '+'}${String(Math.trunc(minutes / 60) * 100 + minutes % 60).padStart(4, '0')}`;
});
const zonePairs = function* () {
  for (const zone of ZONES) yield [zone, zone];
  for (const first of ZONES) for (const second of ZONES) yield [first, second];
};

const write = (type, sha, texts) => {
  const text = texts.find((one) => createHash('sha1').update(`${type} ${Buffer.byteLength(one)}\0`).update(one).digest('hex') === sha);
  writeFileSync(at(sha), text ?? fail(`GitHub's API does not show the ${type} ${sha} exactly as git has it, so only a relay can fetch it.`));
};

const writeSigned = (type, sha, head, people, message, { payload, signature }, seal) => write(type, sha, payload ? [seal(payload, signature)] : zonePairs().flatMap((zones) => {
  const names = people.filter(([, person]) => person).map(([role, { name, email, date }], number) => `${role} ${name} <${email}> ${Date.parse(date) / 1000} ${zones[number]}\n`).join('');
  return ['\n', '', '\n\n'].map((end) => `${head}${names}\n${message}${end}`);
}));

const writeCommit = ({ sha, parents, commit: { tree, author, committer, message, verification } }) => writeSigned(
  'commit', sha, [`tree ${tree.sha}\n`, ...parents.map((parent) => `parent ${parent.sha}\n`)].join(''),
  [['author', author], ['committer', committer]], message, verification,
  (payload, signature) => payload.replace('\n\n', () => `\ngpgsig ${signature.replaceAll('\n', '\n ')}\n\n`),
);

const writeTag = ({ sha, tag, object, tagger, message, verification }) => writeSigned(
  'tag', sha, `object ${object.sha}\ntype ${object.type}\ntag ${tag}\n`, [['tagger', tagger]], message, verification, (payload, signature) => payload + signature,
);

const entriesOf = (roots) => json(...roots.map((sha) => `/git/trees/${sha}?recursive=1`)).map(({ tree, truncated }, number) => {
  if (!truncated) return tree;
  const [{ tree: top }] = json(`/git/trees/${roots[number]}`);
  const inner = top.filter(({ type }) => type === 'tree');
  const below = entriesOf(inner.map(({ sha }) => sha));
  return top.flatMap((entry) => [entry, ...(below[inner.indexOf(entry)] ?? []).map((one) => ({ ...one, path: `${entry.path}/${one.path}` }))]);
});

const historyOf = (sha, alone) => {
  const tip = (alone && commits.get(sha)) || noted(json(`/commits?sha=${sha}&per_page=${alone ? 1 : HISTORY}`)[0]);
  if (alone) return [tip];
  const parentsOf = (one) => commits.get(one)?.parents.map((parent) => parent.sha) ?? [];
  const reach = (from, end = new Set()) => {
    const seen = new Set(from);
    for (const one of seen) if (!end.has(one)) parentsOf(one).forEach((parent) => seen.add(parent));
    return seen;
  };
  const old = reach(present([...commits.keys()].flatMap((one) => [one, ...parentsOf(one)])));
  const reached = [...reach([sha], old)];
  const fresh = reached.filter((one) => !old.has(one) && commits.has(one));
  if (!reached.some((one) => old.has(one))) return [tip];
  if (fresh.length > left) fail(`${fresh.length} new commits need as many requests, and GitHub's API takes ${left} more from ${visitor} in the next ${wait}. "git fetch --depth 1" gets the newest commit only.`);
  return fresh.map((one) => commits.get(one));
};

const readTrees = (fresh) => {
  const files = new Map();
  const trees = new Set();
  const roots = new Map(fresh.map(({ sha, commit }) => [commit.tree.sha, sha]));
  const listings = entriesOf([...roots.keys()]);
  for (const [root, commit] of roots) {
    const folders = new Map([['', { sha: root, parts: [] }]]);
    for (const { path, mode, type, sha } of listings.shift()) {
      const cut = path.lastIndexOf('/');
      folders.get(path.slice(0, Math.max(cut, 0))).parts.push(Buffer.from(`${mode.replace(/^0/, '')} ${path.slice(cut + 1)}\0`), Buffer.from(sha, 'hex'));
      if (type === 'tree') folders.set(path, { sha, parts: [] });
      if (type === 'blob') files.set(sha, `${commit}/${escaped(path)}`);
    }
    for (const { sha, parts } of folders.values()) {
      write('tree', sha, [Buffer.concat(parts)]);
      trees.add(sha);
    }
  }
  return { files, trees };
};

const takeFiles = (files, hashes) => {
  let missing = hashes;
  for (let tries = token && json('')[0].private ? 0 : 2; tries && missing.length; tries--) {
    missing = Array.from({ length: Math.ceil(missing.length / SHOWN) }, (_, number) => missing.slice(number * SHOWN, (number + 1) * SHOWN)).flatMap((part, number) => {
      if (options.progress === 'true') say(`Receiving files: ${number * SHOWN} of ${missing.length}\r`);
      const replies = download(part.map((sha) => [sha, `https://raw.githubusercontent.com/${repo}/${files.get(sha)}`]));
      const [came, lost] = [true, false].map((whole) => replies.filter(([, { status }]) => (status === 200) === whole).map(([sha]) => sha));
      return [...lost, ...keep('blob', came)];
    });
  }
  if (!missing.length) return;
  api(missing.map((sha) => `/git/blobs/${sha}`), { accept: 'application/vnd.github.raw+json', names: missing });
  const [wrong] = keep('blob', missing);
  if (wrong) fail(`GitHub's API does not show ${files.get(wrong)} exactly as git has it, so only a relay can fetch it.`);
};

const fetchAll = (tips) => {
  if (options.depth > 1 && !options.cloning) fail('older commits need a relay: without one, this network gives the newest commit of a branch or tag.');
  const tags = [];
  const fresh = new Map();
  for (let sha of new Set(tips)) {
    while (types.get(sha) === 'tag') {
      const [tag] = json(`/git/tags/${sha}`);
      writeTag(tag);
      tags.unshift(sha);
      types.set(tag.object.sha, tag.object.type);
      sha = tag.object.sha;
    }
    for (const commit of historyOf(sha, 'cloning' in options || 'depth' in options)) fresh.set(commit.sha, commit);
  }
  fresh.values().forEach(writeCommit);
  const { files, trees } = readTrees([...fresh.values()]);
  const parentsOf = (sha) => fresh.get(sha).parents.map((parent) => parent.sha);
  const here = present([...files.keys(), ...trees, ...[...fresh.keys()].flatMap((sha) => [sha, ...parentsOf(sha)])]);
  const absent = (hashes) => [...hashes].filter((sha) => !here.has(sha));
  const cut = absent(fresh.keys()).filter((sha) => absent(parentsOf(sha)).some((parent) => !fresh.has(parent)));
  takeFiles(files, absent(files.keys()));
  keep('tree', absent(trees));
  if (cut.length) appendFileSync(git(['rev-parse', '--git-path', 'shallow']).trim(), cut.map((sha) => `${sha}\n`).join(''));
  keep('commit', absent(fresh.keys()).reverse());
  keep('tag', tags);
  if (cut.length && options.depth !== '1' && options.verbosity !== '0') say(`thebird: without a relay only the newest commit comes, without its history. "git fetch ${remote} <branch or tag>" gets another branch or tag.\n`);
};

const COMMANDS = {
  capabilities: () => 'option\nfetch\npush\n',
  list,
  option: (name, value) => {
    if (!['cloning', 'depth', 'progress', 'verbosity'].includes(name)) return 'unsupported';
    options[name] = value;
    return 'ok';
  },
};

process.on('exit', () => rmSync(folder, { recursive: true }));
try {
  if (process.env.GIT_NO_LAZY_FETCH) fail('git asks for an object while one is fetched.');
  const bytes = Buffer.alloc(65536);
  let tips = [];
  let text = '';
  for (let size = readSync(0, bytes); size; size = readSync(0, bytes)) {
    const lines = `${text}${bytes.toString('utf8', 0, size)}`.split('\n');
    text = lines.pop();
    for (const line of lines) {
      const [command, ...words] = line.split(' ');
      if (command === 'fetch') tips.push(words[0]);
      else if (command) writeSync(1, `${COMMANDS[command](...words)}\n`);
      else if (tips.length) {
        fetchAll(tips);
        tips = [];
        writeSync(1, '\n');
      } else process.exit(0);
    }
  }
} catch (error) {
  say(`thebird: ${error.message}\n`);
  process.exit(1);
}
