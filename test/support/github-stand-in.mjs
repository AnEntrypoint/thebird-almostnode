import { Buffer } from 'node:buffer';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' };
const SIGNATURE = '-----BEGIN PGP SIGNATURE-----\n\nwsBcBAABCAAQ\n=abcd\n-----END PGP SIGNATURE-----\n';

const gitIn = (dir) => (args, { input, env } = {}) => execFileSync('git', ['-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, input, env: { ...GIT_ENV, ...env }, maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'pipe'] });
const textOf = (buffer) => buffer.toString('utf8');

const signed = (git, sha) => {
  const raw = textOf(git(['cat-file', 'commit', sha]));
  const end = raw.indexOf('\n\n') + 1;
  const text = `${raw.slice(0, end)}gpgsig ${SIGNATURE.replace(/\n$/, '').split('\n').join('\n ')}\n${raw.slice(end)}`;
  return textOf(git(['hash-object', '-t', 'commit', '-w', '--stdin'], { input: text })).trim();
};

function commitOf(git, sha) {
  const raw = textOf(git(['cat-file', 'commit', sha]));
  const split = raw.indexOf('\n\n');
  const headers = raw.slice(0, split).replace(/\n /g, '\u0000').split('\n').map((line) => [line.slice(0, line.indexOf(' ')), line.slice(line.indexOf(' ') + 1).replaceAll('\u0000', '\n')]);
  const all = (name) => headers.filter(([key]) => key === name).map(([, value]) => value);
  const person = (name) => {
    const [, who, email, time] = all(name)[0].match(/^(.*) <(.*)> (\d+) [+-]\d{4}$/);
    return { name: who, email, date: new Date(Number(time) * 1000).toISOString().replace('.000', '') };
  };
  const signature = all('gpgsig')[0];
  const payload = signature === undefined ? null : raw.replace(/gpgsig [^\n]*\n( [^\n]*\n)*/, '');
  return {
    author: person('author'),
    committer: person('committer'),
    message: raw.slice(split + 2).replace(/\n+$/, ''),
    tree: { sha: all('tree')[0] },
    parents: all('parent').map((parent) => ({ sha: parent })),
    verification: { verified: signature !== undefined, signature: signature === undefined ? null : `${signature}\n`, payload },
  };
}

const listTree = (git, sha, recursive) => textOf(git(['ls-tree', '--long', '-z', ...(recursive ? ['-r', '-t'] : []), sha])).split('\0').filter(Boolean).map((line) => {
  const [info, path] = line.split('\t');
  const [mode, type, id, size] = info.split(/ +/);
  return { path, mode, type, sha: id, ...(size === '-' ? {} : { size: Number(size) }) };
});

export async function startGithubStandIn({ token = 'stand-in-token', user = { login: 'octotest', id: 42, name: 'Octo Test', email: null }, anonymousLimit = 60, signApiCommits = false, pageSize = 100 } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'github-stand-in-'));
  const repos = new Map();
  const requests = [];
  const state = { anonymousLeft: anonymousLimit, truncate: false };

  const create = (owner, name, { defaultBranch = 'main', isPrivate = false } = {}) => {
    const bare = join(root, `${owner}-${name}.git`);
    const work = join(root, `${owner}-${name}.work`);
    mkdirSync(bare, { recursive: true });
    mkdirSync(work, { recursive: true });
    gitIn(bare)(['init', '-q', '--bare', `--initial-branch=${defaultBranch}`]);
    gitIn(work)(['init', '-q', `--initial-branch=${defaultBranch}`]);
    const git = gitIn(bare);
    const local = gitIn(work);
    let clock = 1700000000;
    const repo = {
      owner,
      name,
      git,
      defaultBranch,
      private: isPrivate,
      pulls: [],
      head: (branch = defaultBranch) => textOf(git(['rev-parse', `refs/heads/${branch}`])).trim(),
      commit({ message = 'change', files = {}, remove = [], links = {}, executables = [], gitlinks = {}, branch = defaultBranch, from, zone = '+0200', sign = false, author = 'Ada <ada@example.com>' } = {}) {
        const exists = (ref) => {
          try {
            git(['rev-parse', '--verify', '-q', `refs/heads/${ref}`]);
            return true;
          } catch {
            return false;
          }
        };
        const base = exists(branch) ? branch : from ?? (exists(defaultBranch) ? defaultBranch : null);
        local(['read-tree', '--empty']);
        for (const entry of local(['ls-files', '-z', '-o']).toString().split('\0').filter(Boolean)) rmSync(join(work, entry), { force: true });
        if (base) {
          local(['fetch', '-q', bare, `refs/heads/${base}`]);
          local(['checkout', '-q', '-f', '--detach', 'FETCH_HEAD']);
        }
        for (const path of remove) local(['rm', '-q', '-r', path]);
        for (const [path, content] of Object.entries(files)) {
          mkdirSync(dirname(join(work, path)), { recursive: true });
          writeFileSync(join(work, path), content);
          local(['add', '-f', path]);
        }
        for (const [path, target] of Object.entries(links)) {
          rmSync(join(work, path), { force: true });
          symlinkSync(target, join(work, path));
          local(['add', '-f', path]);
        }
        for (const path of executables) {
          chmodSync(join(work, path), 0o755);
          local(['add', '-f', path]);
        }
        for (const [path, sha] of Object.entries(gitlinks)) local(['update-index', '--add', '--cacheinfo', `160000,${sha},${path}`]);
        const [, who, email] = author.match(/^(.*) <(.*)>$/);
        clock += 60;
        const stamp = `${clock} ${zone}`;
        const env = { GIT_AUTHOR_NAME: who, GIT_AUTHOR_EMAIL: email, GIT_AUTHOR_DATE: stamp, GIT_COMMITTER_NAME: who, GIT_COMMITTER_EMAIL: email, GIT_COMMITTER_DATE: stamp };
        const tree = textOf(local(['write-tree'])).trim();
        const parent = base ? ['-p', textOf(local(['rev-parse', 'HEAD'])).trim()] : [];
        let sha = textOf(local(['commit-tree', tree, ...parent, '-F', '-'], { input: message, env })).trim();
        local(['push', '-q', '-f', bare, `${sha}:refs/heads/${branch}`]);
        if (sign) {
          sha = signed(git, sha);
          git(['update-ref', `refs/heads/${branch}`, sha]);
        }
        return sha;
      },
      log: (ref = defaultBranch) => textOf(git(['log', '--format=%H %an <%ae> %s', ref])).trim().split('\n'),
      show: (spec) => textOf(git(['show', spec])),
      fsck: () => textOf(git(['fsck', '--full', '--no-dangling'])),
    };
    repos.set(`${owner}/${name}`, repo);
    return repo;
  };

  const reply = (response, status, body, headers = {}) => {
    response.writeHead(status, {
      'access-control-allow-origin': '*',
      'access-control-expose-headers': 'X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, Retry-After',
      'cross-origin-resource-policy': 'cross-origin',
      'content-type': Buffer.isBuffer(body) ? 'application/octet-stream' : 'application/json',
      'cache-control': 'private, max-age=60',
      connection: 'close',
      ...headers,
    });
    response.end(body === undefined ? '' : Buffer.isBuffer(body) ? body : JSON.stringify(body));
  };

  const handle = (request, response, body) => {
    const url = new URL(request.url, 'http://stand-in');
    const authorization = request.headers.authorization;
    const authed = authorization === `Bearer ${token}`;
    requests.push({ method: request.method, path: url.pathname + url.search, authed });
    if (authorization && !authed) return reply(response, 401, { message: 'Bad credentials' });
    const raw = url.pathname.match(/^\/raw\/([^/]+)\/([^/]+)\/([0-9a-f]{40})\/(.+)$/);
    if (raw) {
      const repo = repos.get(`${raw[1]}/${raw[2]}`);
      if (!repo || (repo.private && !authed)) return reply(response, 404, { message: 'Not Found' });
      return reply(response, 200, repo.git(['cat-file', 'blob', `${raw[3]}:${decodeURIComponent(raw[4])}`]));
    }
    if (!authed) {
      if (state.anonymousLeft <= 0) return reply(response, 403, { message: 'API rate limit exceeded for 127.0.0.1.' }, { 'x-ratelimit-limit': String(anonymousLimit), 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1798596000' });
      state.anonymousLeft -= 1;
    }
    if (url.pathname === '/user') return authed ? reply(response, 200, user) : reply(response, 401, { message: 'Requires authentication' });
    const match = url.pathname.match(/^\/repos\/([^/]+)\/([^/]+)(\/.*)?$/);
    const repo = match && repos.get(`${match[1]}/${match[2]}`);
    if (!repo || (repo.private && !authed)) return reply(response, 404, { message: 'Not Found' });
    const { git } = repo;
    const rest = decodeURIComponent(match[3] ?? '');
    const data = body ? JSON.parse(body) : null;
    if (request.method !== 'GET' && !authed) return reply(response, 404, { message: 'Not Found' });
    const empty = () => textOf(git(['for-each-ref', 'refs/heads'])).trim() === '';
    const oidOf = (spec) => {
      try {
        return textOf(git(['rev-parse', '--verify', '-q', `${spec}^{commit}`])).trim();
      } catch {
        return null;
      }
    };
    const has = (sha) => {
      try {
        git(['cat-file', '-e', sha]);
        return true;
      } catch {
        return false;
      }
    };
    const refBody = (name, sha) => ({ ref: `refs/heads/${name}`, object: { sha, type: 'commit' } });
    let part;
    if (rest === '') return reply(response, 200, { name: repo.name, full_name: `${repo.owner}/${repo.name}`, private: repo.private, default_branch: repo.defaultBranch });
    if (empty() && request.method === 'GET') return reply(response, 409, { message: 'Git Repository is empty.' });
    if (rest === '/commits') {
      const start = oidOf(url.searchParams.get('sha') ?? repo.defaultBranch);
      if (!start) return reply(response, 404, { message: 'Not Found' });
      const per = Math.min(pageSize, Number(url.searchParams.get('per_page') ?? 30));
      const page = Number(url.searchParams.get('page') ?? 1);
      const shas = textOf(git(['rev-list', '--date-order', start])).trim().split('\n');
      return reply(response, 200, shas.slice((page - 1) * per, page * per).map((sha) => {
        const { parents, ...commit } = commitOf(git, sha);
        return { sha, commit, parents };
      }));
    }
    if (request.method === 'GET' && (part = rest.match(/^\/git\/commits\/([0-9a-f]+)$/))) return has(part[1]) ? reply(response, 200, { sha: part[1], ...commitOf(git, part[1]) }) : reply(response, 404, { message: 'Not Found' });
    if (request.method === 'GET' && (part = rest.match(/^\/git\/trees\/([0-9a-f]+)$/))) {
      const recursive = url.searchParams.has('recursive');
      const entries = listTree(git, part[1], recursive);
      if (recursive && state.truncate) return reply(response, 200, { sha: part[1], truncated: true, tree: entries.slice(0, 1) });
      return reply(response, 200, { sha: part[1], truncated: false, tree: entries });
    }
    if (request.method === 'GET' && (part = rest.match(/^\/git\/blobs\/([0-9a-f]+)$/))) return has(part[1]) ? reply(response, 200, { sha: part[1], encoding: 'base64', content: git(['cat-file', 'blob', part[1]]).toString('base64').replace(/(.{60})/g, '$1\n') }) : reply(response, 404, { message: 'Not Found' });
    if (request.method === 'GET' && (part = rest.match(/^\/git\/ref\/heads\/(.+)$/))) {
      const sha = oidOf(`refs/heads/${part[1]}`);
      return sha ? reply(response, 200, refBody(part[1], sha)) : reply(response, 404, { message: 'Not Found' });
    }
    if (request.method === 'GET' && rest === '/git/matching-refs/heads') {
      return reply(response, 200, textOf(git(['for-each-ref', '--format=%(refname:lstrip=2) %(objectname)', 'refs/heads'])).trim().split('\n').map((line) => refBody(...line.split(' '))));
    }
    if (request.method === 'POST' && rest === '/git/blobs') return reply(response, 201, { sha: textOf(git(['hash-object', '-w', '--stdin'], { input: Buffer.from(data.content, data.encoding === 'base64' ? 'base64' : 'utf8') })).trim() });
    if (request.method === 'POST' && rest === '/git/trees') {
      const input = data.tree.map((entry) => `${entry.mode} ${entry.type} ${entry.sha}\t${entry.path}\0`).join('');
      const missing = data.tree.filter((entry) => entry.type !== 'commit' && !has(entry.sha));
      if (missing.length) return reply(response, 422, { message: `tree.sha ${missing[0].sha} is not a valid object` });
      return reply(response, 201, { sha: textOf(git(['mktree', '-z', '--missing'], { input })).trim() });
    }
    if (request.method === 'POST' && rest === '/git/commits') {
      if (!has(data.tree) || data.parents.some((parent) => !has(parent))) return reply(response, 422, { message: 'Tree or parent does not exist' });
      const env = { GIT_AUTHOR_NAME: data.author.name, GIT_AUTHOR_EMAIL: data.author.email, GIT_AUTHOR_DATE: data.author.date, GIT_COMMITTER_NAME: data.committer.name, GIT_COMMITTER_EMAIL: data.committer.email, GIT_COMMITTER_DATE: data.committer.date };
      let sha = textOf(git(['commit-tree', data.tree, ...data.parents.flatMap((parent) => ['-p', parent]), '-F', '-'], { input: data.message, env })).trim();
      if (signApiCommits) sha = signed(git, sha);
      return reply(response, 201, { sha, ...commitOf(git, sha) });
    }
    if (request.method === 'POST' && rest === '/git/refs') {
      const name = data.ref.replace(/^refs\/heads\//, '');
      if (oidOf(data.ref)) return reply(response, 422, { message: 'Reference already exists' });
      if (!has(data.sha)) return reply(response, 422, { message: 'Object does not exist' });
      git(['update-ref', data.ref, data.sha]);
      return reply(response, 201, refBody(name, data.sha));
    }
    if ((part = rest.match(/^\/git\/refs\/heads\/(.+)$/))) {
      const old = oidOf(`refs/heads/${part[1]}`);
      if (!old) return reply(response, 422, { message: 'Reference does not exist' });
      if (request.method === 'DELETE') {
        git(['update-ref', '-d', `refs/heads/${part[1]}`]);
        return reply(response, 204);
      }
      if (request.method === 'PATCH') {
        if (!has(data.sha)) return reply(response, 422, { message: 'Object does not exist' });
        if (!data.force) {
          try {
            git(['merge-base', '--is-ancestor', old, data.sha]);
          } catch {
            return reply(response, 422, { message: 'Update is not a fast forward' });
          }
        }
        git(['update-ref', `refs/heads/${part[1]}`, data.sha]);
        return reply(response, 200, refBody(part[1], data.sha));
      }
    }
    if (request.method === 'POST' && rest === '/pulls') {
      const head = data.head.includes(':') ? data.head.split(':')[1] : data.head;
      if (!oidOf(`refs/heads/${head}`) || !oidOf(`refs/heads/${data.base}`)) return reply(response, 422, { message: 'Validation Failed', errors: [{ resource: 'PullRequest', field: 'head', code: 'invalid' }] });
      if (repo.pulls.some((pull) => pull.head === data.head && pull.base === data.base)) return reply(response, 422, { message: 'Validation Failed', errors: [{ message: `A pull request already exists for ${repo.owner}:${head}.` }] });
      repo.pulls.push(data);
      return reply(response, 201, { number: repo.pulls.length, html_url: `https://github.com/${repo.owner}/${repo.name}/pull/${repo.pulls.length}` });
    }
    return reply(response, 404, { message: 'Not Found' });
  };

  const server = createServer((request, response) => {
    if (request.method === 'OPTIONS') return reply(response, 204, undefined, { 'access-control-allow-methods': 'GET, POST, PATCH, DELETE', 'access-control-allow-headers': 'authorization, content-type, accept' });
    const chunks = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => {
      try {
        handle(request, response, Buffer.concat(chunks).toString('utf8'));
      } catch (error) {
        reply(response, 500, { message: String(error.stderr ?? error.message) });
      }
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const api = `http://127.0.0.1:${server.address().port}`;
  return {
    api,
    raw: `${api}/raw`,
    token,
    requests,
    state,
    create,
    async close() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      rmSync(root, { recursive: true, force: true });
    },
  };
}
