const HISTORY_CAP = 5000;
const CLONE_DEPTH = 100;
const NEW_BRANCH_CAP = 20;
const GITHUB_FILE_CAP = 100 * 1024 * 1024;
const LFS_MARK = 'version https://git-lfs.github.com/spec/';
const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
const DEFAULT_REMOTE = 'origin';

let client = null;
const githubClient = () => (client ??= github.createGithub({ env: host.env, signal: host.signal }));
const rebuildCommit = github.createCommitRebuilder();

const repoUrl = (remote) => `/repos/${remote.owner}/${remote.repo}`;
const repoHome = (remote) => `https://github.com/${remote.owner}/${remote.repo}`;
const refPath = (name) => name.split('/').map(encodeURIComponent).join('/');
const short = (oid) => oid.slice(0, 7);
const configValue = (dir, path) => isomorphic.getConfig({ ...io(dir), path });
const writeConfig = (dir, path, value) => isomorphic.setConfig({ ...io(dir), path, value });
const refOid = (dir, ref) => isomorphic.resolveRef({ ...io(dir), ref }).catch(() => null);
const writeRef = (dir, ref, value, symbolic = false) => isomorphic.writeRef({ ...io(dir), ref, value, symbolic, force: true });
const present = (promise) => promise.then(() => true, () => false);
const looseFile = (dir, oid) => `${dir}/.git/objects/${oid.slice(0, 2)}/${oid.slice(2)}`;
const hasObject = async (dir, oid) => (await present(fsp.stat(looseFile(dir, oid)))) || present(isomorphic.readObject({ ...io(dir), oid, format: 'content' }));
const commitAt = (dir, oid) => isomorphic.readCommit({ ...io(dir), oid }).then((found) => found.commit, () => null);
const remoteNames = async (dir) => (await isomorphic.listRemotes(io(dir)).catch(() => [])).map((item) => item.remote);
const trackedBranches = async (dir, remote) => (await isomorphic.listBranches({ ...io(dir), remote }).catch(() => [])).filter((name) => name !== 'HEAD');

async function remoteNamed(dir, name) {
  const url = await configValue(dir, `remote.${name}.url`);
  if (!url) throw new Error(`fatal: '${name}' does not appear to be a git repository`);
  return { name, url, ...github.parseRemoteUrl(url) };
}

async function githubOrigin(dir) {
  const names = await remoteNames(dir);
  for (const name of names.sort((a, b) => Number(b === DEFAULT_REMOTE) - Number(a === DEFAULT_REMOTE))) {
    const remote = await remoteNamed(dir, name).catch(() => null);
    if (remote) return remote;
  }
  return null;
}

const shallowFile = (dir) => `${dir}/.git/shallow`;
const shallowOids = async (dir) => (await fsp.readFile(shallowFile(dir), 'utf8').catch(() => '')).split('\n').filter(Boolean);

async function ancestors(dir, start, into = new Set()) {
  const shallow = new Set(await shallowOids(dir));
  const stack = [start];
  while (stack.length) {
    const oid = stack.pop();
    if (!oid || into.has(oid)) continue;
    const commit = await commitAt(dir, oid);
    if (!commit) continue;
    into.add(oid);
    if (!shallow.has(oid)) stack.push(...commit.parent);
  }
  return into;
}

const isAncestor = async (dir, ancestor, oid) => (await ancestors(dir, oid)).has(ancestor);

async function updateShallow(dir, candidates) {
  const kept = [];
  for (const oid of new Set([...(await shallowOids(dir)), ...candidates])) {
    const commit = await commitAt(dir, oid);
    if (!commit) continue;
    for (const parent of commit.parent) {
      if (await hasObject(dir, parent)) continue;
      kept.push(oid);
      break;
    }
  }
  if (kept.length) await fsp.writeFile(shallowFile(dir), `${kept.join('\n')}\n`);
  else await fsp.rm(shallowFile(dir), { force: true });
  return kept.length;
}

async function storeCommit(dir, info) {
  if (await hasObject(dir, info.sha)) return true;
  const text = await rebuildCommit(info);
  if (text === null) return false;
  await isomorphic.writeObject({ ...io(dir), type: 'commit', object: new TextEncoder().encode(text), format: 'content' });
  return true;
}

const unrebuildable = (oid) => new Error(`fatal: commit ${short(oid)} cannot be rebuilt byte for byte from what the GitHub REST API returns, so it cannot be stored under its id`);

async function shallowCutoff(dir) {
  const times = [];
  for (const oid of await shallowOids(dir)) times.push((await commitAt(dir, oid)).committer.timestamp);
  return times.length ? Math.min(...times) : -Infinity;
}

async function fetchHistory(dir, remote, from, { limit = HISTORY_CAP, deepen = false } = {}) {
  const cutoff = deepen ? -Infinity : await shallowCutoff(dir);
  const listed = new Set();
  const pending = new Set();
  if (deepen) for (const oid of await shallowOids(dir)) for (const parent of (await commitAt(dir, oid))?.parent ?? []) pending.add(parent);
  const lost = new Set();
  let tip = null;
  let count = 0;
  for (let page = 1; count < limit; page++) {
    const batch = await githubClient().api('GET', `${repoUrl(remote)}/commits?sha=${encodeURIComponent(from)}&per_page=100&page=${page}`);
    for (const item of batch.slice(0, limit - count)) {
      const info = github.commitInfo(item);
      tip ??= info.sha;
      count++;
      const known = await hasObject(dir, info.sha);
      const recent = Date.parse(info.committer.date) / 1000 > cutoff;
      if (!known && !recent && info.sha !== tip && !pending.has(info.sha)) continue;
      if (!known && !(await storeCommit(dir, info))) {
        lost.add(info.sha);
        continue;
      }
      listed.add(info.sha);
      if ((deepen || !known) && recent) for (const parent of info.parents) pending.add(parent);
    }
    for (const parent of pending) if (listed.has(parent) || lost.has(parent) || (await hasObject(dir, parent))) pending.delete(parent);
    if (batch.length < 100 || !pending.size) break;
  }
  if (lost.has(tip)) throw unrebuildable(tip);
  const shallow = await updateShallow(dir, listed);
  return { tip, shallow };
}

async function treeListing(remote, sha) {
  const read = (id, query = '') => githubClient().api('GET', `${repoUrl(remote)}/git/trees/${id}${query}`);
  const whole = await read(sha, '?recursive=1');
  if (!whole.truncated) return whole.tree;
  const entries = [];
  const walk = async (id, prefix) => {
    for (const entry of (await read(id)).tree) {
      entries.push({ ...entry, path: `${prefix}${entry.path}` });
      if (entry.type === 'tree') await walk(entry.sha, `${prefix}${entry.path}/`);
    }
  };
  await walk(sha, '');
  return entries;
}

async function eachLimited(items, limit, work) {
  const queue = [...items];
  let failure = null;
  const keep = (error) => {
    failure ??= error;
  };
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length && !failure) await work(queue.shift()).catch(keep);
  }));
  if (failure) throw failure;
}

async function storeBlobs(dir, remote, commit, files) {
  const missing = new Map();
  for (const file of files) if (!missing.has(file.sha) && !(await hasObject(dir, file.sha))) missing.set(file.sha, file);
  const isPrivate = String(await configValue(dir, 'thebird.private')) === 'true';
  await eachLimited(missing.values(), 8, async ({ sha, path }) => {
    let bytes = isPrivate ? null : await githubClient().rawFile(remote.owner, remote.repo, commit, path).catch(() => null);
    if (bytes && (await isomorphic.hashBlob({ object: bytes })).oid !== sha) bytes = null;
    bytes ??= await githubClient().blob(remote.owner, remote.repo, sha);
    if ((await isomorphic.writeBlob({ ...io(dir), blob: bytes })) !== sha) throw new Error(`fatal: GitHub sent ${path} with content that does not match its id ${short(sha)}`);
  });
}

async function storeTree(dir, remote, commit, treeSha) {
  const entries = treeSha === EMPTY_TREE ? [] : await treeListing(remote, treeSha);
  await storeBlobs(dir, remote, commit, entries.filter((entry) => entry.type === 'blob'));
  const trees = new Map([['', { sha: treeSha, children: [] }]]);
  for (const entry of entries) if (entry.type === 'tree') trees.set(entry.path, { sha: entry.sha, children: [] });
  for (const { path, mode, sha, type } of entries) {
    const cut = path.lastIndexOf('/');
    trees.get(path.slice(0, Math.max(0, cut))).children.push({ mode, path: path.slice(cut + 1), oid: sha, type });
  }
  const depth = (path) => (path === '' ? 0 : path.split('/').length);
  for (const [, { sha, children }] of [...trees].sort(([a], [b]) => depth(b) - depth(a))) {
    if (sha !== EMPTY_TREE && (await hasObject(dir, sha))) continue;
    if ((await isomorphic.writeTree({ ...io(dir), tree: children })) !== sha) throw new Error(`fatal: GitHub's tree listing does not match tree ${short(sha)}`);
  }
}

const completeTrees = new Set();

async function treeComplete(dir, oid) {
  if (completeTrees.has(oid)) return true;
  const tree = await isomorphic.readTree({ ...io(dir), oid }).then((found) => found.tree, () => null);
  if (!tree) return false;
  for (const entry of tree) {
    if (entry.type === 'tree' && !(await treeComplete(dir, entry.oid))) return false;
    if (entry.type === 'blob' && !(await hasObject(dir, entry.oid))) return false;
  }
  completeTrees.add(oid);
  return true;
}

async function ensureCommitObject(dir, oid) {
  if (await hasObject(dir, oid)) return true;
  const remote = await githubOrigin(dir);
  if (!remote) return false;
  const data = await githubClient().api('GET', `${repoUrl(remote)}/git/commits/${oid}`, { missing: [404, 409, 422] });
  if (!data || !(await storeCommit(dir, github.commitInfo(data)))) return false;
  await updateShallow(dir, [oid]);
  return true;
}

async function ensureCommit(dir, oid) {
  if (!oid || !(await ensureCommitObject(dir, oid))) return;
  const commit = await commitAt(dir, oid);
  if (!commit || (await treeComplete(dir, commit.tree))) return;
  const remote = await githubOrigin(dir);
  if (remote) await storeTree(dir, remote, oid, commit.tree);
}

async function treeList(dir, oid, prefix = '', out = []) {
  for (const entry of (await isomorphic.readTree({ ...io(dir), oid })).tree) {
    const path = `${prefix}${entry.path}`;
    out.push({ path, oid: entry.oid, type: entry.type, mode: parseInt(entry.mode, 8) });
    if (entry.type === 'tree') await treeList(dir, entry.oid, `${path}/`, out);
  }
  return out;
}

const commitTreeList = async (dir, oid) => treeList(dir, (await commitAt(dir, oid)).tree);

async function checkoutNotes(dir, oid) {
  const entries = await commitTreeList(dir, oid);
  const notes = [];
  const submodules = entries.filter((entry) => entry.type === 'commit').map((entry) => entry.path);
  if (submodules.length) notes.push(`note: submodules are not downloaded in the in-page shell; their directories are empty: ${submodules.join(', ')}`);
  const readText = async (entry) => new TextDecoder().decode((await isomorphic.readBlob({ ...io(dir), oid: entry.oid })).blob);
  const blobs = entries.filter((entry) => entry.type === 'blob');
  let usesLfs = false;
  for (const entry of blobs.filter((item) => /(^|\/)\.gitattributes$/.test(item.path))) usesLfs ||= (await readText(entry)).includes('filter=lfs');
  if (!usesLfs) return notes;
  const pointers = [];
  for (const entry of blobs) if ((await readText(entry)).startsWith(LFS_MARK)) pointers.push(entry.path);
  if (pointers.length) notes.push(`note: Git LFS is not supported in the in-page shell; these files hold LFS pointers, not their contents: ${pointers.join(', ')}`);
  return notes;
}

async function upstreamOf(dir, branch) {
  if (!branch) return null;
  const [remote, merge] = await Promise.all([configValue(dir, `branch.${branch}.remote`), configValue(dir, `branch.${branch}.merge`)]);
  if (!remote || !merge) return null;
  const name = `${remote}/${merge.replace(/^refs\/heads\//, '')}`;
  const theirs = await refOid(dir, `refs/remotes/${name}`);
  const ours = await refOid(dir, `refs/heads/${branch}`);
  if (!ours) return null;
  if (!theirs || theirs === ours) return { name, gone: !theirs, ahead: 0, behind: 0 };
  const [mine, upstream] = await Promise.all([ancestors(dir, ours), ancestors(dir, theirs)]);
  return { name, gone: false, ahead: [...mine].filter((oid) => !upstream.has(oid)).length, behind: [...upstream].filter((oid) => !mine.has(oid)).length };
}

const trackingText = ({ ahead, behind, gone }) => (gone ? 'gone' : [ahead && `ahead ${ahead}`, behind && `behind ${behind}`].filter(Boolean).join(', '));

function trackingLines(upstream) {
  if (!upstream) return [];
  const { name, ahead, behind, gone } = upstream;
  if (gone) return [`Your branch is based on '${name}', but the upstream is gone.`];
  if (ahead && behind) return [`Your branch and '${name}' have diverged,`, `and have ${ahead} and ${behind} different commits each, respectively.`, '  (use "git pull" if you want to integrate the remote branch with yours)'];
  if (ahead) return [`Your branch is ahead of '${name}' by ${plural(ahead, 'commit')}.`, '  (use "git push" to publish your local commits)'];
  if (behind) return [`Your branch is behind '${name}' by ${plural(behind, 'commit')}, and can be fast-forwarded.`, '  (use "git pull" to update your local branch)'];
  return [`Your branch is up to date with '${name}'.`];
}

async function setUpstream(dir, branch, remote, merge) {
  await writeConfig(dir, `branch.${branch}.remote`, remote);
  await writeConfig(dir, `branch.${branch}.merge`, `refs/heads/${merge}`);
  return `branch '${branch}' set up to track '${remote}/${merge}'.`;
}

async function remoteRefs(dir) {
  const refs = [];
  for (const remote of await remoteNames(dir)) {
    const head = (await fsp.readFile(`${dir}/.git/refs/remotes/${remote}/HEAD`, 'utf8').catch(() => '')).match(/^ref: refs\/remotes\/(.+)$/m)?.[1];
    if (head) refs.push({ name: `${remote}/HEAD`, points: head, oid: await refOid(dir, `refs/remotes/${head}`) });
    for (const branch of await trackedBranches(dir, remote)) refs.push({ name: `${remote}/${branch}`, oid: await refOid(dir, `refs/remotes/${remote}/${branch}`) });
  }
  return refs.filter((ref) => ref.oid);
}

const trackingRemoteOf = async (dir, name) => {
  for (const remote of await remoteNames(dir)) if (name.startsWith(`${remote}/`) && (await refOid(dir, `refs/remotes/${name}`))) return { remote, branch: name.slice(remote.length + 1) };
  return null;
};

async function remoteBranchFor(dir, name) {
  for (const remote of await remoteNames(dir)) if (await refOid(dir, `refs/remotes/${remote}/${name}`)) return { remote, oid: await refOid(dir, `refs/remotes/${remote}/${name}`) };
  const remote = await githubOrigin(dir);
  if (!remote || !(await githubClient().api('GET', `${repoUrl(remote)}/git/ref/heads/${refPath(name)}`, { missing: [404, 409, 422] }))) return null;
  await fetchRemote(dir, remote, { branches: [name] });
  return { remote: remote.name, oid: await refOid(dir, `refs/remotes/${remote.name}/${name}`) };
}

async function cloneIdentity(dir) {
  if (!(await githubOrigin(dir))) return null;
  const api = githubClient();
  if (!api.token) throw new Error('fatal: Author identity unknown. In a GitHub repository set it before committing: git config user.name "<your name>" and git config user.email "<you@example.com>" (or export GITHUB_TOKEN to use your GitHub account)');
  const user = await api.api('GET', '/user');
  const identity = { name: user.name || user.login, email: user.email || `${user.id}+${user.login}@users.noreply.github.com` };
  await writeConfig(dir, 'user.name', identity.name);
  await writeConfig(dir, 'user.email', identity.email);
  return { ...identity, note: `note: user.name and user.email were not set; using your GitHub account, ${identity.name} <${identity.email}>, saved in this repository` };
}

const valueOf = (args, at) => {
  const arg = args[at];
  if (arg.startsWith('--') && arg.includes('=')) return [arg.slice(arg.indexOf('=') + 1), at];
  if (args[at + 1] === undefined) throw new Error(`fatal: option '${arg}' requires a value`);
  return [args[at + 1], at + 1];
};

const flagName = (arg) => (arg.startsWith('--') ? arg.split('=')[0] : arg);

const depthOf = (text) => {
  const depth = Number(text);
  if (!Number.isInteger(depth) || depth < 1) throw new Error(`fatal: depth ${text} is not a positive number`);
  return depth;
};

const CLONE_IGNORED = new Set(['--single-branch', '--no-tags', '--progress', '--no-progress', '--']);

async function gitClone(cwd, args) {
  let quiet = false;
  let depth = CLONE_DEPTH;
  let branch;
  let originName = DEFAULT_REMOTE;
  const names = [];
  const notes = [];
  for (let at = 0; at < args.length; at++) {
    const flag = flagName(args[at]);
    if (flag === '-q' || flag === '--quiet') quiet = true;
    else if (flag === '--depth') {
      const [value, next] = valueOf(args, at);
      depth = depthOf(value);
      at = next;
    } else if (flag === '-b' || flag === '--branch') [branch, at] = valueOf(args, at);
    else if (flag === '-o' || flag === '--origin') [originName, at] = valueOf(args, at);
    else if (flag === '--recursive' || flag === '--recurse-submodules') notes.push('note: submodules are not downloaded in the in-page shell');
    else if (CLONE_IGNORED.has(flag)) continue;
    else if (flag.startsWith('-')) throw new Error(`git clone ${flag} is not supported in the in-page shell; use git clone [-q] [--depth <n>] [-b <branch>] [-o <name>] <url> [<directory>]`);
    else names.push(args[at]);
  }
  if (names.length < 1 || names.length > 2) throw new Error('fatal: usage: git clone <url> [<directory>]');
  const [url, into] = names;
  const where = github.parseRemoteUrl(url);
  const shown = into ?? where.repo;
  const target = resolveIn(cwd, shown);
  const found = await fsp.stat(target).catch(() => null);
  if (found && !(found.isDirectory() && (await fsp.readdir(target)).length === 0)) throw new Error(`fatal: destination path '${shown}' already exists and is not an empty directory.`);
  const remote = { name: originName, url, ...where };
  const api = githubClient();
  const about = await api.api('GET', repoUrl(remote));
  if (branch !== undefined && !(await api.api('GET', `${repoUrl(remote)}/git/ref/heads/${refPath(branch)}`, { missing: [404, 409, 422] }))) throw new Error(`fatal: Remote branch ${branch} not found in upstream ${originName} (tags are not fetched by the in-page git)`);
  const head = branch ?? about.default_branch;
  await fsp.mkdir(target, { recursive: true });
  try {
    await isomorphic.init({ ...io(target), defaultBranch: head });
    await isomorphic.addRemote({ ...io(target), remote: originName, url });
    await writeConfig(target, 'thebird.gate', 'false');
    await writeConfig(target, 'thebird.private', String(about.private === true));
    await setUpstream(target, head, originName, head);
    const history = await fetchHistory(target, remote, head, { limit: depth, deepen: true }).catch((error) => (error.status === 409 ? null : Promise.reject(error)));
    if (!history) return quiet ? '' : `Cloning into '${shown}'...\nwarning: You appear to have cloned an empty repository.`;
    await ensureCommit(target, history.tip);
    await writeRef(target, `refs/remotes/${originName}/${head}`, history.tip);
    if (head === about.default_branch) await writeRef(target, `refs/remotes/${originName}/HEAD`, `refs/remotes/${originName}/${head}`, true);
    await writeRef(target, `refs/heads/${head}`, history.tip);
    await isomorphic.checkout({ ...io(target), ref: head, force: true });
    if (quiet) return '';
    const files = (await commitTreeList(target, history.tip)).filter((entry) => entry.type === 'blob').length;
    const commits = (await ancestors(target, history.tip)).size;
    return [
      `Cloning into '${shown}'...`,
      `Fetched branch ${head} through the GitHub REST API: ${plural(files, 'file')}, ${plural(commits, 'commit')}. Other branches are fetched by git fetch or when you switch to them.`,
      ...(history.shallow ? [`note: the history is shallow; git fetch --unshallow gets the rest (git clone --depth <n> asks for more than ${CLONE_DEPTH} commits at once)`] : []),
      ...notes,
      ...(await checkoutNotes(target, history.tip)),
      'note: the in-page commit gate does not run in a clone (git config thebird.gate true turns it on)',
    ].join('\n');
  } catch (error) {
    await fsp.rm(found ? `${target}/.git` : target, { recursive: true, force: true });
    throw error;
  }
}

async function fetchRemote(dir, remote, { branches, prune = false, deepen = false, limit } = {}) {
  const listed = await githubClient().api('GET', `${repoUrl(remote)}/git/matching-refs/heads`, { missing: [409] });
  const heads = new Map((listed ?? []).map((item) => [item.ref.replace('refs/heads/', ''), item.object.sha]));
  const tracked = new Set(await trackedBranches(dir, remote.name));
  const current = await isomorphic.currentBranch(io(dir)).catch(() => undefined);
  const upstream = current && (await configValue(dir, `branch.${current}.remote`)) === remote.name ? (await configValue(dir, `branch.${current}.merge`))?.replace(/^refs\/heads\//, '') : undefined;
  const lines = [];
  let added = 0;
  let skipped = 0;
  for (const name of branches?.length ? branches : [...heads.keys()]) {
    const sha = heads.get(name);
    if (!sha) throw new Error(`fatal: couldn't find remote ref ${name}`);
    const ref = `refs/remotes/${remote.name}/${name}`;
    const old = await refOid(dir, ref);
    if (old === sha && !deepen) continue;
    if (!old && !branches?.length && added++ >= NEW_BRANCH_CAP) {
      skipped++;
      continue;
    }
    await fetchHistory(dir, remote, sha, { limit, deepen });
    if (name === upstream || branches?.includes(name)) await ensureCommit(dir, sha);
    if (old === sha) continue;
    const forced = old !== null && !(await isAncestor(dir, old, sha));
    await writeRef(dir, ref, sha);
    const change = old === null ? ' * [new branch]     ' : `${forced ? ' + ' : '   '}${short(old)}${forced ? '...' : '..'}${short(sha)} `;
    lines.push(`${change} ${name.padEnd(10)} -> ${remote.name}/${name}${forced ? '  (forced update)' : ''}`);
  }
  if (prune) {
    for (const name of tracked) {
      if (heads.has(name)) continue;
      await isomorphic.deleteRef({ ...io(dir), ref: `refs/remotes/${remote.name}/${name}` });
      lines.push(` - [deleted]         (none)     -> ${remote.name}/${name}`);
    }
  }
  if (skipped) lines.push(`note: ${plural(skipped, 'more new branch')} on GitHub not downloaded; git fetch ${remote.name} <branch> gets one`);
  return lines.length ? [`From ${repoHome(remote)}`, ...lines].join('\n') : '';
}

async function gitFetch(dir, args) {
  let prune = false;
  let quiet = false;
  let all = false;
  let limit;
  let deepen = false;
  const names = [];
  for (let at = 0; at < args.length; at++) {
    const flag = flagName(args[at]);
    if (flag === '-q' || flag === '--quiet') quiet = true;
    else if (flag === '-p' || flag === '--prune') prune = true;
    else if (flag === '--all') all = true;
    else if (flag === '--unshallow') {
      deepen = true;
      limit = Infinity;
    } else if (flag === '--depth') {
      const [value, next] = valueOf(args, at);
      limit = depthOf(value);
      deepen = true;
      at = next;
    } else if (flag === '--no-tags' || flag === '--progress') continue;
    else if (flag.startsWith('-')) throw new Error(`git fetch ${flag} is not supported in the in-page shell; use git fetch [-q] [-p] [--all] [--depth <n> | --unshallow] [<remote> [<branch>...]]`);
    else names.push(args[at]);
  }
  const current = await isomorphic.currentBranch(io(dir));
  const [first = (current && (await configValue(dir, `branch.${current}.remote`))) || DEFAULT_REMOTE, ...branches] = names;
  const reports = [];
  for (const name of all ? await remoteNames(dir) : [first]) reports.push(await fetchRemote(dir, await remoteNamed(dir, name), { branches, prune, deepen, limit }));
  if (branches.length === 1) await fsp.writeFile(`${dir}/.git/FETCH_HEAD`, `${await refOid(dir, `refs/remotes/${first}/${branches[0]}`)}\n`);
  return quiet ? '' : reports.filter(Boolean).join('\n');
}

const indexEntries = async (dir) => {
  const files = new Map();
  await isomorphic.walk({
    ...io(dir),
    trees: [isomorphic.STAGE()],
    map: async (path, [entry]) => {
      const type = path === '.' ? 'tree' : await entry.type();
      if (type !== 'tree') files.set(path, { oid: await entry.oid() });
      return true;
    },
  });
  return files;
};

async function worktreeOid(dir, path) {
  const info = await fsp.lstat(`${dir}/${path}`).catch(() => null);
  if (!info || info.isDirectory()) return null;
  const object = info.isSymbolicLink() ? new TextEncoder().encode(await fsp.readlink(`${dir}/${path}`)) : await fsp.readFile(`${dir}/${path}`);
  return (await isomorphic.hashBlob({ object })).oid;
}

async function pruneEmptyParents(dir, path) {
  for (let cut = path.lastIndexOf('/'); cut > 0; cut = path.lastIndexOf('/', cut - 1)) {
    const parent = `${dir}/${path.slice(0, cut)}`;
    if ((await fsp.readdir(parent).catch(() => [''])).length) return;
    await fsp.rmdir(parent);
  }
}

async function fastForward(dir, branch, from, to) {
  await ensureCommit(dir, from);
  await ensureCommit(dir, to);
  const filesOf = async (oid) => new Map((await commitTreeList(dir, oid)).filter((entry) => entry.type !== 'tree').map((entry) => [entry.path, entry]));
  const [before, after, index] = await Promise.all([filesOf(from), filesOf(to), indexEntries(dir)]);
  const changed = [...new Set([...before.keys(), ...after.keys()])].filter((path) => before.get(path)?.oid !== after.get(path)?.oid || before.get(path)?.mode !== after.get(path)?.mode).sort();
  const dirty = [];
  const untracked = [];
  for (const path of changed) {
    const was = before.get(path);
    const now = after.get(path);
    const staged = index.get(path)?.oid;
    if (staged !== was?.oid && staged !== now?.oid) {
      dirty.push(path);
      continue;
    }
    if (was?.type === 'commit' || now?.type === 'commit') continue;
    const work = await worktreeOid(dir, path);
    if (work !== null && work !== was?.oid && work !== now?.oid) (was ? dirty : untracked).push(path);
  }
  const refusal = (title, paths, advice) => (paths.length ? [`error: ${title} would be overwritten by merge:`, ...paths.map((path) => `\t${path}`), advice] : []);
  const refused = [
    ...refusal('Your local changes to the following files', dirty, 'Please commit your changes or restore them (git restore <file>) before you merge.'),
    ...refusal('The following untracked working tree files', untracked, 'Please move or remove them before you merge.'),
  ];
  if (refused.length) throw new Error([...refused, 'Aborting'].join('\n'));
  for (const path of changed) {
    if (after.has(path)) continue;
    if (before.get(path).type !== 'commit') await fsp.rm(`${dir}/${path}`, { force: true });
    else await fsp.rmdir(`${dir}/${path}`).catch(() => {});
    await isomorphic.remove({ ...io(dir), filepath: path });
    await pruneEmptyParents(dir, path);
  }
  for (const path of changed) {
    const entry = after.get(path);
    if (!entry) continue;
    if (entry.type === 'commit') {
      await fsp.mkdir(`${dir}/${path}`, { recursive: true });
      await isomorphic.updateIndex({ ...io(dir), filepath: path, oid: entry.oid, mode: 0o160000, add: true, force: true });
      continue;
    }
    await writeWorktree(dir, path, entry);
    await isomorphic.add({ ...io(dir), filepath: path, force: true });
  }
  await writeRef(dir, `refs/heads/${branch}`, to);
  const stat = await treeChanges(dir, from, to);
  return [`Updating ${short(from)}..${short(to)}`, 'Fast-forward', ...(stat.length ? [statOf(stat)] : [])].join('\n');
}

async function gitPull(dir, args) {
  let quiet = false;
  let ffOnly = false;
  let noFf = false;
  const names = [];
  for (const arg of args) {
    if (arg === '-q' || arg === '--quiet') quiet = true;
    else if (arg === '--ff-only') ffOnly = true;
    else if (arg === '--no-ff') noFf = true;
    else if (['--ff', '--no-rebase', '--rebase=false', '--no-edit', '--no-tags', '--progress'].includes(arg)) continue;
    else if (arg.startsWith('-')) throw new Error(`git pull ${arg} is not supported in the in-page shell; use git pull [--ff-only | --no-ff] [-q] [<remote> [<branch>]] (no rebase)`);
    else names.push(arg);
  }
  if (names.length > 2) throw new Error('git pull in the in-page shell takes at most one remote and one branch');
  const current = await isomorphic.currentBranch(io(dir));
  if (!current) throw new Error('fatal: You are not currently on a branch; check one out before git pull');
  const configured = await configValue(dir, `branch.${current}.remote`);
  const remoteName = names[0] ?? configured ?? DEFAULT_REMOTE;
  const merge = names[1] ?? (remoteName === configured ? (await configValue(dir, `branch.${current}.merge`))?.replace(/^refs\/heads\//, '') : undefined);
  if (!merge) throw new Error(`fatal: There is no tracking information for the current branch.\nName the branch to merge: git pull ${remoteName} <branch>\nor set it once: git push -u ${remoteName} ${current}`);
  const remote = await remoteNamed(dir, remoteName);
  const fetched = await fetchRemote(dir, remote, { branches: [merge] });
  const theirs = await refOid(dir, `refs/remotes/${remote.name}/${merge}`);
  const head = await refOid(dir, 'HEAD');
  const done = (text) => (quiet ? '' : [fetched, text].filter(Boolean).join('\n'));
  if (!head) {
    await writeRef(dir, `refs/heads/${current}`, theirs);
    await isomorphic.checkout({ ...io(dir), ref: current, force: true });
    return done('');
  }
  if (theirs === head || (await isAncestor(dir, theirs, head))) return done('Already up to date.');
  if (!noFf && (await isAncestor(dir, head, theirs))) return done(await fastForward(dir, current, head, theirs));
  if (ffOnly) throw new Error('fatal: Not possible to fast-forward, aborting.');
  const [mine, upstream] = await Promise.all([ancestors(dir, head), ancestors(dir, theirs)]);
  if (![...mine].some((oid) => upstream.has(oid))) throw new Error('fatal: refusing to merge unrelated histories (if the clone is shallow, git fetch --unshallow may find the common commit)');
  const message = `Merge branch '${merge}' of ${repoHome(remote)}${current === 'main' || current === 'master' ? '' : ` into ${current}`}`;
  try {
    return done(await gitMerge(dir, [...(noFf ? ['--no-ff'] : []), '-m', message, `${remote.name}/${merge}`]));
  } catch (error) {
    if (!String(error.message).includes('conflicts in')) throw error;
    throw new Error(`${error.message}\nThe fetch is done; ${remote.name}/${merge} has GitHub's commits. To redo your change on top of them: git branch keep-mine, then git reset --hard ${remote.name}/${merge}, then make the change again (git show keep-mine shows it)`);
  }
}

async function commitsToSend(dir, remote, tip, remoteTip) {
  const known = new Set();
  const elsewhere = new Set();
  for (const name of await remoteNames(dir)) {
    for (const branch of await trackedBranches(dir, name)) await ancestors(dir, await refOid(dir, `refs/remotes/${name}/${branch}`), name === remote.name ? known : elsewhere);
  }
  if (remoteTip) await ancestors(dir, remoteTip, known);
  const order = [];
  const seen = new Set();
  const stack = [[tip, false]];
  while (stack.length) {
    const [oid, expanded] = stack.pop();
    if (expanded) {
      order.push(oid);
      continue;
    }
    if (seen.has(oid) || known.has(oid)) continue;
    seen.add(oid);
    if (elsewhere.has(oid) && (await githubClient().api('GET', `${repoUrl(remote)}/git/commits/${oid}`, { missing: [404, 409, 422] }))) continue;
    const commit = await commitAt(dir, oid);
    if (!commit) throw new Error(`fatal: cannot push: commit ${short(oid)} is not in this shallow clone and GitHub's ${remote.owner}/${remote.repo} does not have it (git fetch --unshallow gets the history)`);
    stack.push([oid, true], ...commit.parent.map((parent) => [parent, false]));
  }
  return order;
}

async function uploadCommits(dir, remote, order) {
  const api = githubClient();
  const post = (path, body) => api.api('POST', `${repoUrl(remote)}${path}`, { body });
  const sent = new Set([EMPTY_TREE]);
  const renamed = new Map();
  const uploadBlob = async ({ oid, path }) => {
    if (sent.has(oid)) return;
    sent.add(oid);
    const { blob } = await isomorphic.readBlob({ ...io(dir), oid });
    if (blob.length > GITHUB_FILE_CAP) throw new Error(`error: ${path} is ${Math.ceil(blob.length / (1024 * 1024))} MB; GitHub refuses files over 100 MB, and Git LFS is not supported in the in-page shell. Remove it from the commit`);
    await post('/git/blobs', { content: github.base64Of(blob), encoding: 'base64' });
  };
  const uploadTree = async (oid, prefix) => {
    if (sent.has(oid)) return;
    const { tree } = await isomorphic.readTree({ ...io(dir), oid });
    for (const entry of tree) if (entry.type === 'tree') await uploadTree(entry.oid, `${prefix}${entry.path}/`);
    await eachLimited(tree.filter((entry) => entry.type === 'blob'), 6, (entry) => uploadBlob({ oid: entry.oid, path: `${prefix}${entry.path}` }));
    const made = await post('/git/trees', { tree: tree.map(({ mode, path, oid: sha, type }) => ({ path, mode, type, sha })) });
    if (made.sha !== oid) throw new Error(`error: GitHub built a different tree than this repository has for ${prefix || 'the root'}; nothing was changed on GitHub`);
    sent.add(oid);
  };
  const who = (person) => ({ name: person.name, email: person.email, date: github.isoWithZone(person.timestamp, person.timezoneOffset) });
  for (const oid of order) {
    const commit = await commitAt(dir, oid);
    for (const parent of commit.parent) {
      await ensureCommit(dir, parent);
      const tree = (await commitAt(dir, parent)).tree;
      if (sent.has(tree)) continue;
      sent.add(tree);
      for (const entry of await treeList(dir, tree)) sent.add(entry.oid);
    }
    await uploadTree(commit.tree, '');
    const made = await post('/git/commits', { message: commit.message, tree: commit.tree, parents: commit.parent.map((parent) => renamed.get(parent) ?? parent), author: who(commit.author), committer: who(commit.committer) });
    if (made.sha === oid) continue;
    if (!(await storeCommit(dir, github.commitInfo(made)))) throw unrebuildable(made.sha);
    renamed.set(oid, made.sha);
  }
  return renamed;
}

const rejected = (remote, source, target, why, hint) => ({
  output: '',
  stderr: `To ${repoHome(remote)}\n ! [rejected]        ${source} -> ${target} (${why})\nerror: failed to push some refs to '${repoHome(remote)}'\nhint: ${hint}\n`,
  exitCode: 1,
});

const BEHIND_HINT = 'GitHub has commits that you do not have here. Run git pull, then push again';

async function pushBranch(dir, remote, source, target, { force, lease, setTracking }) {
  const api = githubClient();
  const local = source === '' ? null : await revision(dir, source).catch(() => {
    throw new Error(`error: src refspec ${source} does not match any`);
  });
  const ref = `refs/remotes/${remote.name}/${target}`;
  const found = await api.api('GET', `${repoUrl(remote)}/git/ref/heads/${refPath(target)}`, { missing: [404] }).catch((error) => {
    if (error.status !== 409) throw error;
    throw new Error(`fatal: ${remote.owner}/${remote.repo} is empty, and GitHub's REST API cannot push the first commit into an empty repository; create it with a first commit on GitHub (a README), then git clone it`);
  });
  const theirs = found?.object.sha ?? null;
  if (local === null) {
    if (!theirs) throw new Error(`error: unable to delete '${target}': remote ref does not exist`);
    await api.api('DELETE', `${repoUrl(remote)}/git/refs/heads/${refPath(target)}`);
    if (await refOid(dir, ref)) await isomorphic.deleteRef({ ...io(dir), ref });
    return `To ${repoHome(remote)}\n - [deleted]         ${target}`;
  }
  const isBranch = (await isomorphic.listBranches(io(dir))).includes(source);
  const track = async () => (setTracking && isBranch ? `\n${await setUpstream(dir, source, remote.name, target)}` : '');
  if (theirs === local) {
    await writeRef(dir, ref, local);
    return `Everything up-to-date${await track()}`;
  }
  const forward = theirs !== null && (await hasObject(dir, theirs)) && (await isAncestor(dir, theirs, local));
  if (lease && theirs !== (await refOid(dir, ref))) return rejected(remote, source, target, 'stale info', 'GitHub moved since your last fetch. Run git fetch and look before forcing');
  if (theirs !== null && !forward && !force && !lease) return rejected(remote, source, target, (await hasObject(dir, theirs)) ? 'non-fast-forward' : 'fetch first', BEHIND_HINT);
  const renamed = await uploadCommits(dir, remote, await commitsToSend(dir, remote, local, theirs));
  const tip = renamed.get(local) ?? local;
  if (theirs === null) await api.api('POST', `${repoUrl(remote)}/git/refs`, { body: { ref: `refs/heads/${target}`, sha: tip } });
  else {
    try {
      await api.api('PATCH', `${repoUrl(remote)}/git/refs/heads/${refPath(target)}`, { body: { sha: tip, force: force || lease } });
    } catch (error) {
      if (error.status !== 422 || !/fast.forward/i.test(error.message)) throw error;
      return rejected(remote, source, target, 'fetch first', BEHIND_HINT);
    }
  }
  await writeRef(dir, ref, tip);
  const moved = [];
  if (tip !== local) {
    if (isBranch) {
      await writeRef(dir, `refs/heads/${source}`, tip);
      moved.push(`note: GitHub stored ${plural(renamed.size, 'commit')} under new ids (it signed or normalised them); your branch ${source} now points at GitHub's`);
    } else moved.push(`note: GitHub stored ${plural(renamed.size, 'commit')} under new ids; ${remote.name}/${target} points at GitHub's`);
  }
  const change = theirs === null ? ' * [new branch]     ' : forward ? `   ${short(theirs)}..${short(tip)} ` : ` + ${short(theirs)}...${short(tip)}`;
  return `To ${repoHome(remote)}\n${change} ${source} -> ${target}${theirs !== null && !forward ? ' (forced update)' : ''}${await track()}${moved.length ? `\n${moved.join('\n')}` : ''}`;
}

async function gitPush(dir, args) {
  const options = { force: false, lease: false, setTracking: false };
  let remove = false;
  let quiet = false;
  const names = [];
  for (const arg of args) {
    if (arg === '-u' || arg === '--set-upstream') options.setTracking = true;
    else if (arg === '-f' || arg === '--force') options.force = true;
    else if (arg === '--force-with-lease') options.lease = true;
    else if (arg === '-d' || arg === '--delete') remove = true;
    else if (arg === '-q' || arg === '--quiet') quiet = true;
    else if (arg === '--no-verify' || arg === '--progress') continue;
    else if (arg.startsWith('-')) throw new Error(`git push ${arg} is not supported in the in-page shell; use git push [-u] [-f | --force-with-lease] [-d] [-q] [<remote> [<branch> | <source>:<target>]...] (branches only, no tags)`);
    else names.push(arg);
  }
  const current = await isomorphic.currentBranch(io(dir));
  const configured = current ? await configValue(dir, `branch.${current}.remote`) : undefined;
  const remoteName = names[0] ?? configured ?? DEFAULT_REMOTE;
  const remote = await remoteNamed(dir, remoteName);
  let specs = names.slice(1);
  if (!specs.length) {
    if (remove) throw new Error('fatal: --delete needs a branch name');
    if (!current) throw new Error('fatal: You are not currently on a branch; name what to push: git push <remote> <commit>:<branch>');
    const upstream = remoteName === configured ? (await configValue(dir, `branch.${current}.merge`))?.replace(/^refs\/heads\//, '') : undefined;
    if (!upstream && names.length === 0 && !options.setTracking) throw new Error(`fatal: The current branch ${current} has no upstream branch.\nTo push the current branch and set the remote as upstream, use\n\n    git push --set-upstream ${remoteName} ${current}`);
    if (upstream && upstream !== current) throw new Error(`fatal: The upstream branch of your current branch does not match the name of your current branch.\nUse git push ${remoteName} HEAD:${upstream} or git push ${remoteName} HEAD`);
    specs = [current];
  }
  if (!githubClient().token) throw new Error('fatal: pushing needs a GitHub token: export GITHUB_TOKEN=<token> (or GH_TOKEN) with write access to the repository');
  const reports = [];
  let exitCode = 0;
  let stderr = '';
  for (const spec of specs) {
    const force = options.force || spec.startsWith('+');
    const [left, right] = spec.replace(/^\+/, '').split(':');
    const source = remove || left === '' ? '' : left === 'HEAD' ? current ?? 'HEAD' : left;
    const target = (remove ? left : right ?? source).replace(/^refs\/heads\//, '');
    if (!target || target === 'HEAD') throw new Error('fatal: name the branch to push to: git push <remote> HEAD:<branch>');
    const result = await pushBranch(dir, remote, source.replace(/^refs\/heads\//, ''), target, { ...options, force });
    if (typeof result === 'string') reports.push(result);
    else {
      stderr += result.stderr;
      exitCode = result.exitCode;
    }
  }
  const output = quiet ? '' : reports.join('\n');
  return exitCode ? { output, stderr, exitCode } : output;
}

async function gitRemote(dir, args) {
  const [action, ...rest] = args;
  const remotes = await isomorphic.listRemotes(io(dir));
  if (action === undefined) return remotes.map((item) => item.remote).join('\n');
  if (action === '-v' || action === '--verbose') return remotes.flatMap((item) => [`${item.remote}\t${item.url} (fetch)`, `${item.remote}\t${item.url} (push)`]).join('\n');
  const [name, url] = rest;
  const exists = remotes.some((item) => item.remote === name);
  if (url && /^https?:\/\/[^/]*@/i.test(url)) throw new Error('fatal: a remote URL with credentials in it is refused, so that no token is stored in the repository; export GITHUB_TOKEN instead');
  if (action === 'add' && rest.length === 2) {
    if (exists) throw new Error(`error: remote ${name} already exists.`);
    await isomorphic.addRemote({ ...io(dir), remote: name, url });
    return '';
  }
  if (['remove', 'rm', 'set-url', 'get-url'].includes(action) && name && !exists) throw new Error(`error: No such remote: '${name}'`);
  if ((action === 'remove' || action === 'rm') && rest.length === 1) {
    for (const branch of await trackedBranches(dir, name)) await isomorphic.deleteRef({ ...io(dir), ref: `refs/remotes/${name}/${branch}` });
    await fsp.rm(`${dir}/.git/refs/remotes/${name}`, { recursive: true, force: true });
    await isomorphic.deleteRemote({ ...io(dir), remote: name });
    return '';
  }
  if (action === 'set-url' && rest.length === 2) {
    await writeConfig(dir, `remote.${name}.url`, url);
    return '';
  }
  if (action === 'get-url' && rest.length === 1) return configValue(dir, `remote.${name}.url`);
  throw new Error('git remote in the in-page shell supports git remote [-v], add <name> <url>, remove <name>, set-url <name> <url> and get-url <name>');
}

const PR_VALUES = { '-t': 'title', '--title': 'title', '-b': 'body', '--body': 'body', '-F': 'bodyFile', '--body-file': 'bodyFile', '-B': 'base', '--base': 'base', '-H': 'head', '--head': 'head', '-R': 'repo', '--repo': 'repo' };
const PR_SWITCHES = { '-d': 'draft', '--draft': 'draft', '-f': 'fill', '--fill': 'fill' };

async function filledPullRequest(dir, remote, head, base) {
  const tip = await refOid(dir, `refs/heads/${head}`);
  const from = await refOid(dir, `refs/remotes/${remote.name}/${base}`);
  const mine = tip && from ? await ancestors(dir, tip) : new Set();
  const theirs = from ? await ancestors(dir, from) : new Set();
  const commits = [];
  for (const oid of mine) if (!theirs.has(oid)) commits.push(await commitAt(dir, oid));
  if (commits.length === 1) {
    const [subject, ...body] = commits[0].message.replace(/\n+$/, '').split('\n');
    return { title: subject, body: body.join('\n').replace(/^\n+/, '') };
  }
  return { title: head.replace(/[-_/]+/g, ' '), body: commits.reverse().map((commit) => `- ${commit.message.split('\n')[0]}`).join('\n') };
}

async function ghPrCreate(dir, cwd, args) {
  const options = {};
  for (let at = 0; at < args.length; at++) {
    const flag = flagName(args[at]);
    if (PR_VALUES[flag]) [options[PR_VALUES[flag]], at] = valueOf(args, at);
    else if (PR_SWITCHES[flag]) options[PR_SWITCHES[flag]] = true;
    else throw new Error(`gh pr create ${args[at]} is not supported in the in-page shell; use --title, --body, --body-file, --base, --head, --draft, --fill and --repo`);
  }
  const api = githubClient();
  if (!api.token) throw new Error('gh: opening a pull request needs a GitHub token: export GITHUB_TOKEN=<token> (or GH_TOKEN)');
  const inRepo = await present(fsp.stat(`${dir}/.git`));
  let remote;
  if (options.repo) {
    const [owner, repo] = options.repo.split('/').slice(-2);
    remote = { name: DEFAULT_REMOTE, ...github.parseRemoteUrl(`https://github.com/${owner}/${repo}`) };
  } else remote = inRepo ? await githubOrigin(dir) : null;
  if (!remote) throw new Error('gh: no GitHub remote here; run this inside a clone or pass --repo <owner>/<repository>');
  const current = inRepo ? await isomorphic.currentBranch(io(dir)) : null;
  const headSpec = options.head ?? current;
  if (!headSpec) throw new Error('gh: could not tell which branch to open the pull request from; pass --head <branch>');
  const [headOwner, head] = headSpec.includes(':') ? headSpec.split(':') : [remote.owner, headSpec];
  const about = await api.api('GET', repoUrl(remote));
  const base = options.base ?? about.default_branch;
  const own = headOwner === remote.owner;
  if (own && head === base) throw new Error(`gh: the head branch "${head}" is the same as the base branch; make a branch first (git switch -c <name>), commit and push it`);
  if (own) {
    const pushed = await api.api('GET', `${repoUrl(remote)}/git/ref/heads/${refPath(head)}`, { missing: [404] });
    if (!pushed) throw new Error(`gh: branch ${head} is not on ${remote.owner}/${remote.repo}; push it first: git push -u ${remote.name} ${head}`);
    const local = inRepo ? await refOid(dir, `refs/heads/${head}`) : null;
    if (local && local !== pushed.object.sha && !(await isAncestor(dir, local, pushed.object.sha))) throw new Error(`gh: ${head} has commits that are not on GitHub; push them first: git push ${remote.name} ${head}`);
  }
  const filled = options.fill ? await filledPullRequest(dir, remote, head, base) : {};
  const title = options.title ?? filled.title;
  if (!title) throw new Error('gh: pass --title and --body, or --fill; the page has no interactive prompt');
  const body = options.bodyFile !== undefined ? await fsp.readFile(resolveIn(cwd, options.bodyFile), 'utf8') : options.body ?? filled.body ?? '';
  const made = await api.api('POST', `${repoUrl(remote)}/pulls`, { body: { title, body, head: own ? head : `${headOwner}:${head}`, base, ...(options.draft && { draft: true }) } });
  return `Creating ${options.draft ? 'draft ' : ''}pull request for ${own ? head : `${headOwner}:${head}`} into ${base} in ${remote.owner}/${remote.repo}\n\n${made.html_url}`;
}

async function ghAuthStatus() {
  const api = githubClient();
  if (!api.token) return { output: '', stderr: 'You are not logged into any GitHub hosts. Export GITHUB_TOKEN (or GH_TOKEN).\n', exitCode: 1 };
  const user = await api.api('GET', '/user');
  return `github.com\n  Logged in to github.com account ${user.login} (${host.env.GITHUB_TOKEN ? 'GITHUB_TOKEN' : 'GH_TOKEN'})`;
}

async function ghMain(argv, dir, cwd) {
  const [group, action, ...rest] = argv;
  if (group === 'pr' && action === 'create') return ghPrCreate(dir, cwd, rest);
  if (group === 'auth' && action === 'status') return ghAuthStatus();
  if (group === 'repo' && action === 'clone' && rest.length) {
    const [repo, ...more] = rest;
    return gitClone(cwd, [repo.includes('://') || repo.includes('@') ? repo : `https://github.com/${repo}`, ...more]);
  }
  throw new Error('gh: the in-page shell supports gh pr create, gh auth status and gh repo clone <owner>/<repository>');
}
