function fail(code, message) {
    return Object.assign(new Error(message), { code });
}

function makeFsp(native) {
    const statOf = (path) => {
        const info = native.stat(path);
        if (!info) return null;
        const isDir = info.kind === 2;
        return {
            type: isDir ? 'dir' : 'file',
            mode: info.mode,
            size: info.size,
            ino: 0,
            mtimeMs: info.mtimeMs,
            ctimeMs: info.mtimeMs,
            mtime: new Date(info.mtimeMs),
            ctime: new Date(info.mtimeMs),
            uid: 0,
            gid: 0,
            dev: 0,
            isFile: () => !isDir,
            isDirectory: () => isDir,
            isSymbolicLink: () => false,
        };
    };
    const required = (path, op) => {
        const info = statOf(path);
        if (!info) throw fail('ENOENT', `ENOENT: no such file or directory, ${op} '${path}'`);
        return info;
    };
    const parentOf = (path) => path.slice(0, path.lastIndexOf('/')) || '/';
    const makeDir = (path) => {
        if (!native.mkdir(path)) throw fail('ENOENT', `ENOENT: no such file or directory, mkdir '${path}'`);
    };
    const mkdir = (path, options) => {
        if (options?.recursive) {
            let current = '';
            for (const part of path.split('/').filter(Boolean)) {
                current += `/${part}`;
                const info = statOf(current);
                if (!info) makeDir(current);
                else if (!info.isDirectory()) throw fail('ENOTDIR', `ENOTDIR: not a directory, mkdir '${current}'`);
            }
            return;
        }
        if (statOf(path)) throw fail('EEXIST', `EEXIST: file already exists, mkdir '${path}'`);
        if (!statOf(parentOf(path))) throw fail('ENOENT', `ENOENT: no such file or directory, mkdir '${path}'`);
        makeDir(path);
    };
    const remove = (path, options) => {
        const info = statOf(path);
        if (!info) {
            if (options?.force) return;
            throw fail('ENOENT', `ENOENT: no such file or directory, rm '${path}'`);
        }
        if (!info.isDirectory()) {
            native.unlink(path);
            return;
        }
        if (!options?.recursive) throw fail('EISDIR', `EISDIR: illegal operation on a directory, rm '${path}'`);
        for (const name of native.readdir(path) ?? []) remove(`${path}/${name}`, options);
        if (!native.rmdir(path)) throw fail('ENOTEMPTY', `ENOTEMPTY: directory not empty, rmdir '${path}'`);
    };
    return {
        readFile: async (path, options) => {
            required(path, 'open');
            const bytes = native.readFile(path);
            if (bytes === undefined) throw fail('EISDIR', `EISDIR: illegal operation on a directory, read '${path}'`);
            const encoding = typeof options === 'string' ? options : options?.encoding;
            const view = new Uint8Array(bytes);
            return encoding ? new TextDecoder().decode(view) : view;
        },
        writeFile: async (path, data) => {
            const view = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
            if (!statOf(parentOf(path))) throw fail('ENOENT', `ENOENT: no such file or directory, open '${path}'`);
            if (!native.writeFile(path, view.slice().buffer)) throw fail('EISDIR', `EISDIR: illegal operation on a directory, open '${path}'`);
        },
        unlink: async (path) => {
            required(path, 'unlink');
            if (!native.unlink(path)) throw fail('EISDIR', `EISDIR: illegal operation on a directory, unlink '${path}'`);
        },
        readdir: async (path) => {
            const names = native.readdir(path);
            if (names === undefined) throw fail(statOf(path) ? 'ENOTDIR' : 'ENOENT', `${statOf(path) ? 'ENOTDIR' : 'ENOENT'}: scandir '${path}'`);
            return names;
        },
        mkdir: async (path, options) => mkdir(path, options),
        rmdir: async (path) => {
            required(path, 'rmdir');
            if (!native.rmdir(path)) throw fail('ENOTEMPTY', `ENOTEMPTY: directory not empty, rmdir '${path}'`);
        },
        rm: async (path, options) => remove(path, options),
        stat: async (path) => required(path, 'stat'),
        lstat: async (path) => required(path, 'lstat'),
        readlink: async (path) => {
            throw fail('EINVAL', `EINVAL: invalid argument, readlink '${path}'`);
        },
        symlink: async (target, path) => {
            throw fail('EPERM', `EPERM: symlinks are not supported, symlink '${path}'`);
        },
    };
}

const GIT_AUTHOR = { name: 'lanmower', email: 'almagestfraternite@gmail.com' };
const MAX_DIFF_CELLS = 4000000;

const ignoredPath = (path) => /^\.(thebird|freddie)(\/|$)|^\.gm\/(sessions|gate)(\/|$)/.test(path);
const io = (dir) => ({ fs: { promises: fsp }, dir });
const statusRows = (dir) => isomorphic.statusMatrix({ ...io(dir), filter: (path) => !ignoredPath(path) });

function collapseUntracked(rows, mode) {
    if (mode === 'no') return rows.filter(([, head, workdir, stage]) => !(head === 0 && stage === 0 && workdir === 2));
    if (mode === 'all') return rows;
    const trackedDirs = new Set();
    for (const [path, head, , stage] of rows) {
        if (head === 0 && stage === 0) continue;
        for (let at = path.indexOf('/'); at > 0; at = path.indexOf('/', at + 1)) trackedDirs.add(path.slice(0, at));
    }
    const seen = new Set();
    const out = [];
    for (const row of rows) {
        const [path, head, workdir, stage] = row;
        if (!(head === 0 && stage === 0 && workdir === 2)) {
            out.push(row);
            continue;
        }
        let shown = path;
        for (let at = path.indexOf('/'); at > 0; at = path.indexOf('/', at + 1)) {
            if (!trackedDirs.has(path.slice(0, at))) {
                shown = `${path.slice(0, at)}/`;
                break;
            }
        }
        if (!seen.has(shown)) out.push([shown, head, workdir, stage]);
        seen.add(shown);
    }
    return out;
}

const untrackedLast = (lines) => [...lines.filter((line) => !line.startsWith('??')), ...lines.filter((line) => line.startsWith('??'))];

function shortStatus([path, head, workdir, stage]) {
    if (head === 0 && stage === 0 && workdir === 2) return `?? ${path}`;
    const x = head === stage ? ' ' : stage === 0 ? 'D' : head === 0 ? 'A' : 'M';
    const y = workdir === stage ? ' ' : workdir === 0 ? 'D' : 'M';
    if (x === ' ' && y === ' ') return null;
    return `${x}${y} ${path}`;
}

const STATUS_FLAGS = { '-s': 'short', '--short': 'short', '--porcelain': 'short', '--porcelain=v1': 'short', '-b': 'branch', '--branch': 'branch', '-sb': 'both', '-bs': 'both' };
const UNTRACKED_FLAGS = { '-u': 'all', '-uall': 'all', '-unormal': 'normal', '-uno': 'no', '--untracked-files': 'all', '--untracked-files=all': 'all', '--untracked-files=normal': 'normal', '--untracked-files=no': 'no' };

const STAGED_WORDS = { A: 'new file', M: 'modified', D: 'deleted' };
const UNSTAGED_WORDS = { M: 'modified', D: 'deleted' };

function longStatus(branch, born, rows, merge = null) {
    const conflicts = [...(merge?.unmerged ?? [])].map(([path, stages]) => `\t${`${UNMERGED_KINDS[stages]?.[1] ?? 'both modified'}:`.padEnd(17)}${path}`);
    const staged = [];
    const unstaged = [];
    const untracked = [];
    for (const row of rows) {
        const line = shortStatus(row);
        if (!line) continue;
        const path = line.slice(3);
        if (merge?.unmerged.has(path)) continue;
        if (line.startsWith('??')) untracked.push(`\t${path}`);
        if (STAGED_WORDS[line[0]]) staged.push(`\t${`${STAGED_WORDS[line[0]]}:`.padEnd(12)}${path}`);
        if (UNSTAGED_WORDS[line[1]]) unstaged.push(`\t${`${UNSTAGED_WORDS[line[1]]}:`.padEnd(12)}${path}`);
    }
    const out = [branch ? `On branch ${branch}` : 'HEAD detached'];
    if (!born) out.push('', 'No commits yet', '');
    if (merge && conflicts.length) out.push('You have unmerged paths.', '  (fix conflicts and run "git commit")', '  (use "git merge --abort" to abort the merge)', '');
    else if (merge) out.push('All conflicts fixed but you are still merging.', '  (use "git commit" to conclude merge)', '');
    const sections = [
        ['Changes to be committed:', merge ? null : born ? '(use "git restore --staged <file>..." to unstage)' : '(use "git rm --cached <file>..." to unstage)', staged],
        ['Unmerged paths:', [...(merge?.unmerged.values() ?? [])].some((stages) => (stages & 12) !== 12) ? '(use "git add/rm <file>..." as appropriate to mark resolution)' : '(use "git add <file>..." to mark resolution)', conflicts],
        ['Changes not staged for commit:', `(use "git ${unstaged.some((line) => line.startsWith('\tdeleted:')) ? 'add/rm' : 'add'} <file>..." to update what will be committed)\n  (use "git restore <file>..." to discard changes in working directory)`, unstaged],
        ['Untracked files:', '(use "git add <file>..." to include in what will be committed)', untracked],
    ].filter(([, , lines]) => lines.length);
    for (const [title, hint, lines] of sections) out.push(title, ...(hint ? [`  ${hint}`] : []), ...lines, '');
    if (conflicts.length) {
        if (!staged.length) out.push('no changes added to commit (use "git add" and/or "git commit -a")');
    }
    else if (!staged.length && !unstaged.length && !untracked.length) out.push(born ? 'nothing to commit, working tree clean' : 'nothing to commit (create/copy files and use "git add" to track)');
    else if (!staged.length) out.push(unstaged.length ? 'no changes added to commit (use "git add" and/or "git commit -a")' : 'nothing added to commit but untracked files present (use "git add" to track)');
    return out.join('\n');
}

async function gitStatus(dir, args) {
    let short = false;
    let withBranch = false;
    let untracked = 'normal';
    for (const arg of args) {
        if (UNTRACKED_FLAGS[arg]) {
            untracked = UNTRACKED_FLAGS[arg];
            continue;
        }
        const kind = STATUS_FLAGS[arg];
        if (!kind) throw new Error(`git status ${arg} is not supported in the in-page shell; use git status, -s, --short, --porcelain, -b and -u[no|normal|all]`);
        if (kind !== 'branch') short = true;
        if (kind !== 'short') withBranch = true;
    }
    const branch = await isomorphic.currentBranch(io(dir));
    const rows = collapseUntracked((await statusRows(dir)).flatMap((row) => (row[1] === 1 && row[3] === 0 && row[2] !== 0 ? [[row[0], 1, 0, 0], [row[0], 0, 2, 0]] : [row])), untracked);
    const merge = (await mergeHead(dir)) ? { unmerged: await unmergedPaths(dir) } : null;
    if (!short) {
        const born = await isomorphic.resolveRef({ ...io(dir), ref: 'HEAD' }).then(() => true, () => false);
        return longStatus(branch, born, rows, merge);
    }
    const lines = untrackedLast(rows.map((row) => (merge?.unmerged.has(row[0]) ? `${UNMERGED_KINDS[merge.unmerged.get(row[0])]?.[0] ?? 'UU'} ${row[0]}` : shortStatus(row))).filter(Boolean));
    return [...(withBranch ? [`## ${branch ?? 'HEAD (no branch)'}`] : []), ...lines].join('\n');
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function gitDate({ timestamp, timezoneOffset }) {
    const offset = -timezoneOffset;
    const at = new Date((timestamp + offset * 60) * 1000);
    const two = (value) => String(value).padStart(2, '0');
    const zone = `${offset < 0 ? '-' : '+'}${two(Math.floor(Math.abs(offset) / 60))}${two(Math.abs(offset) % 60)}`;
    return `${DAYS[at.getUTCDay()]} ${MONTHS[at.getUTCMonth()]} ${at.getUTCDate()} ${two(at.getUTCHours())}:${two(at.getUTCMinutes())}:${two(at.getUTCSeconds())} ${at.getUTCFullYear()} ${zone}`;
}

function placeholders(format, oid, commit) {
    const [subject, ...body] = commit.message.replace(/\n+$/, '').split('\n');
    const values = {
        H: oid, h: oid.slice(0, 7), T: commit.tree, t: commit.tree.slice(0, 7), P: commit.parent.join(' '), p: commit.parent.map((parent) => parent.slice(0, 7)).join(' '),
        s: subject, b: body.join('\n').replace(/^\n+/, ''), B: commit.message.replace(/\n+$/, ''), n: '\n', '%': '%',
        d: refLabels.has(oid) ? ` (${refLabels.get(oid)})` : '', D: refLabels.get(oid) ?? '',
        an: commit.author.name, ae: commit.author.email, ad: gitDate(commit.author), at: String(commit.author.timestamp),
        cn: commit.committer.name, ce: commit.committer.email, cd: gitDate(commit.committer), ct: String(commit.committer.timestamp),
    };
    return format.replace(/%(an|ae|ad|at|cn|ce|cd|ct|[HhTtPpsbBnDd%])/g, (whole, key) => values[key] ?? whole);
}

let refLabels = new Map();

async function loadRefLabels(dir) {
    const names = new Map();
    const add = (oid, name) => names.set(oid, [...(names.get(oid) ?? []), name]);
    const head = await isomorphic.resolveRef({ ...io(dir), ref: 'HEAD' }).catch(() => null);
    const current = await isomorphic.currentBranch(io(dir)).catch(() => undefined);
    if (head) add(head, current ? `HEAD -> ${current}` : 'HEAD');
    const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
    const refs = [
        ...(await isomorphic.listBranches(io(dir))).sort(byName).filter((branch) => branch !== current).map((branch) => [`refs/heads/${branch}`, branch]),
        ...(await isomorphic.listTags(io(dir))).sort(byName).map((tag) => [`refs/tags/${tag}`, `tag: ${tag}`]),
    ].reverse();
    for (const [ref, label] of refs) {
        const oid = await isomorphic.resolveRef({ ...io(dir), ref }).then((found) => peeled(dir, found), () => null);
        if (oid) add(oid, label);
    }
    refLabels = new Map([...names].map(([oid, list]) => [oid, list.join(', ')]));
}

const DECORATE = new Set(['--decorate', '--decorate=short', '--decorate=full', '--decorate=auto']);

const indented = (commit) => commit.message.replace(/\n+$/, '').split('\n').map((line) => (line ? `    ${line}` : '')).join('\n');
const mergeLine = (commit) => (commit.parent.length > 1 ? [`Merge: ${commit.parent.map((parent) => parent.slice(0, 7)).join(' ')}`] : []);
const block = (head) => Object.assign((oid, commit) => {
    const [first, ...rest] = placeholders(head, oid, commit).split('\n');
    return `${[first, ...mergeLine(commit), ...rest].join('\n')}${indented(commit)}\n`;
}, { block: true });
const line = (format) => (oid, commit) => placeholders(format, oid, commit);
const MEDIUM = block('commit %H%nAuthor: %an <%ae>%nDate:   %ad%n%n');
const ONELINE = line('%h %s');
const SHORT = block('commit %H%nAuthor: %an <%ae>%n%n');
const DECORATED = { medium: block('commit %H%d%nAuthor: %an <%ae>%nDate:   %ad%n%n'), short: block('commit %H%d%nAuthor: %an <%ae>%n%n'), oneline: line('%h%d %s') };
const decoratedOf = (format) => (format === MEDIUM ? DECORATED.medium : format === SHORT ? DECORATED.short : format === ONELINE ? DECORATED.oneline : format);

const formatOf = (spec) => {
    if (spec === 'oneline') return ONELINE;
    if (spec === 'medium') return MEDIUM;
    if (spec === 'short') return SHORT;
    const custom = spec.match(/^t?format:([\s\S]*)$/);
    if (custom) return line(custom[1]);
    if (spec.includes('%') || spec === '') return line(spec);
    throw new Error(`git log --format=${spec} is not supported in the in-page shell; use oneline, short, medium or format:<placeholders>`);
};

async function gitLog(dir, args) {
    let depth;
    let format = MEDIUM;
    let detail = 'none';
    let decorate = false;
    let all = false;
    let graph = false;
    const starts = [];
    for (let at = 0; at < args.length; at++) {
        const arg = args[at];
        const count = arg.match(/^(?:-n|--max-count=|-)(\d+)$/);
        if (count) depth = Number(count[1]);
        else if (arg === '-n' || arg === '--max-count') depth = Number(args[++at]);
        else if (arg === '--oneline') format = ONELINE;
        else if (arg.startsWith('--format=') || arg.startsWith('--pretty=')) format = formatOf(arg.slice(arg.indexOf('=') + 1));
        else if (DETAILS[arg]) detail = DETAILS[arg];
        else if (DECORATE.has(arg)) decorate = true;
        else if (arg === '--no-decorate') decorate = false;
        else if (arg === '--all' || arg === '--branches') all = true;
        else if (arg === '--graph') graph = true;
        else if (!arg.startsWith('-') && !arg.includes('..')) starts.push(arg);
        else throw new Error(`git log ${arg} is not supported in the in-page shell; use --oneline, -n <count>, -<count>, --max-count=<count>, --format=<format>, --decorate, --graph, --stat, --name-only, --name-status, -p, --all and <revision>... (no ranges or paths)`);
        if (depth !== undefined && !(Number.isInteger(depth) && depth >= 0)) throw new Error('git log -n needs a count');
    }
    if (depth === 0) return '';
    await loadRefLabels(dir);
    if (decorate) format = decoratedOf(format);
    let commits;
    try {
        commits = await logOf(dir, all ? await isomorphic.listBranches(io(dir)) : starts, graph ? undefined : depth);
    } catch (err) {
        if (err.code === 'NotFoundError' && all) return '';
        const unborn = err.code === 'NotFoundError' && !starts.length ? await isomorphic.currentBranch(io(dir)).catch(() => undefined) : undefined;
        if (unborn) throw new Error(`fatal: your current branch '${unborn}' does not have any commits yet`);
        if (err.code === 'NotFoundError') throw new Error('no commits yet');
        throw err;
    }
    if (graph) {
        const ordered = topoOrder(commits).slice(0, depth);
        const texts = [];
        for (const { oid, commit } of ordered) texts.push((detail === 'none' ? format(oid, commit) : await commitEntry(dir, oid, format, detail)).replace(/\n+$/, ''));
        return graphOf(ordered, texts, Boolean(format.block));
    }
    if (detail !== 'none') {
        const entries = [];
        for (const { oid } of commits) entries.push(await commitEntry(dir, oid, format, detail));
        return entries.join(format.block ? '\n\n' : '\n');
    }
    return commits.map(({ oid, commit }) => format(oid, commit)).join('\n');
}

function topoOrder(commits) {
    const byOid = new Map(commits.map((entry) => [entry.oid, entry]));
    const children = new Map(commits.map(({ oid }) => [oid, 0]));
    for (const { commit } of commits) {
        for (const parent of commit.parent) if (byOid.has(parent)) children.set(parent, children.get(parent) + 1);
    }
    const stack = commits.filter(({ oid }) => children.get(oid) === 0).sort((a, b) => a.commit.committer.timestamp - b.commit.committer.timestamp);
    const ordered = [];
    while (stack.length) {
        const entry = stack.pop();
        ordered.push(entry);
        for (const parent of entry.commit.parent) {
            if (!byOid.has(parent)) continue;
            children.set(parent, children.get(parent) - 1);
            if (children.get(parent) === 0) stack.push(byOid.get(parent));
        }
    }
    return ordered;
}

const laneRow = (count, width) => '| '.repeat(count).padEnd(width);

function graphOf(commits, texts, block) {
    let columns = [];
    const out = [];
    commits.forEach(({ oid, commit }, index) => {
        const waiting = columns.length;
        let at = columns.indexOf(oid);
        if (at < 0) {
            at = columns.length;
            columns.push(oid);
        }
        const added = commit.parent.slice(1).filter((parent) => !columns.includes(parent));
        const next = [...columns.slice(0, at), ...commit.parent.slice(0, 1), ...added, ...columns.slice(at + 1)];
        const width = 2 * Math.max(columns.length, next.length);
        if (index > 0 && block) out.push(laneRow(waiting, width));
        const rows = [columns.map((_, lane) => (lane === at ? '*' : '|')).join(' ').padEnd(width)];
        if (added.length) rows.push(`${'| '.repeat(at)}|\\${' \\'.repeat(added.length - 1 + columns.length - at - 1)}`.padEnd(width));
        for (let lane = 1; lane < next.length; lane++) {
            if (next.indexOf(next[lane]) === lane) continue;
            next.splice(lane, 1);
            rows.push(`${'| '.repeat(lane - 1)}|/${' /'.repeat(next.length - lane)}`.padEnd(width));
            lane--;
        }
        columns = next;
        const continuation = laneRow(columns.length, width);
        const lines = texts[index].split('\n');
        lines.forEach((line, row) => out.push(`${rows[row] ?? continuation}${line}`));
        out.push(...rows.slice(lines.length));
    });
    return out.join('\n');
}

async function logOf(dir, starts, depth) {
    const queue = [];
    const seen = new Set();
    const out = [];
    let order = 0;
    const visit = async (oid) => {
        if (seen.has(oid)) return;
        seen.add(oid);
        queue.push({ ...(await isomorphic.readCommit({ ...io(dir), oid })), order: order++ });
    };
    for (const start of starts.length ? starts : ['HEAD']) await visit(start === 'HEAD' && !starts.length ? await isomorphic.resolveRef({ ...io(dir), ref: 'HEAD' }) : await revision(dir, start));
    while (queue.length && (!depth || out.length < depth)) {
        let next = 0;
        for (let at = 1; at < queue.length; at++) {
            const time = queue[at].commit.committer.timestamp - queue[next].commit.committer.timestamp;
            if (time > 0 || (time === 0 && queue[at].order < queue[next].order)) next = at;
        }
        const [entry] = queue.splice(next, 1);
        out.push({ oid: entry.oid, commit: entry.commit, payload: entry.payload });
        for (const parent of entry.commit.parent) await visit(parent);
    }
    return out;
}

const CONFIG_KEY = /^[A-Za-z][\w-]*(\.[\w-]+)*\.[A-Za-z][\w-]*$/;

async function gitConfig(dir, args) {
    const rest = args.filter((arg) => arg !== '--local' && arg !== '--get');
    if (rest[0] === '--global' || rest[0] === '--system') throw new Error(`git config ${rest[0]} is not supported in the in-page shell; set the value in each repository with git config <key> <value>`);
    if (rest[0] === '--list' || rest[0] === '-l') {
        if (rest.length > 1) throw new Error(`git config --list ${rest.slice(1).join(' ')} is not supported in the in-page shell; git config --list prints the repository's own settings as key=value lines`);
        const text = await fsp.readFile(`${dir}/.git/config`, 'utf8');
        let section = '';
        const lines = [];
        for (const raw of text.split('\n')) {
            const line = raw.trim();
            const head = line.match(/^\[([^\s\]]+)(?:\s+"([^"]*)")?\]$/);
            if (head) section = head[2] === undefined ? head[1] : `${head[1]}.${head[2]}`;
            else if (line && !line.startsWith('#') && !line.startsWith(';')) lines.push(`${section}.${line.replace(/\s*=\s*/, '=')}`);
        }
        return lines.join('\n');
    }
    const [key, value, extra] = rest;
    if (!key || key.startsWith('-') || extra !== undefined) throw new Error('git config takes <key> to read a value, <key> <value> to set it, or --list; other forms are not supported in the in-page shell');
    if (!CONFIG_KEY.test(key)) throw new Error(`error: invalid key: ${key}`);
    if (value === undefined) {
        const found = await isomorphic.getConfig({ ...io(dir), path: key });
        if (found === undefined) return { output: '', exitCode: 1 };
        return String(found);
    }
    await isomorphic.setConfig({ ...io(dir), path: key, value });
    return '';
}

let overrides = {};

async function authorOf(dir) {
    const [name, email] = await Promise.all(['user.name', 'user.email'].map(async (path) => overrides[path] ?? (await isomorphic.getConfig({ ...io(dir), path }))));
    if (name && email) return { name, email };
    if (!name && !email) return GIT_AUTHOR;
    const missing = name ? 'user.email' : 'user.name';
    throw new Error(`Author identity unknown: ${missing} is not set. Run git config ${missing} <value> in this repository; with neither user.name nor user.email set, the in-page default author is used`);
}

const CONTEXT_LINES = 3;
const NO_NEWLINE = '\u0000';

const linesOf = (text) => {
    if (text === '') return [];
    const lines = text.split('\n');
    if (lines.at(-1) === '') lines.pop();
    else lines[lines.length - 1] += NO_NEWLINE;
    return lines;
};

function commonOps(a, b) {
    if (a.length * b.length > MAX_DIFF_CELLS) return [...a.map((line) => ['-', line]), ...b.map((line) => ['+', line])];
    const table = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
    for (let i = a.length - 1; i >= 0; i--) {
        for (let j = b.length - 1; j >= 0; j--) {
            table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
        }
    }
    const ops = [];
    let i = 0;
    let j = 0;
    while (i < a.length && j < b.length) {
        if (a[i] === b[j]) {
            ops.push([' ', a[i++]]);
            j++;
        }
        else if (table[i + 1][j] >= table[i][j + 1]) ops.push(['-', a[i++]]);
        else ops.push(['+', b[j++]]);
    }
    while (i < a.length) ops.push(['-', a[i++]]);
    while (j < b.length) ops.push(['+', b[j++]]);
    return ops;
}

function editScript(a, b) {
    let head = 0;
    while (head < a.length && head < b.length && a[head] === b[head]) head++;
    let tail = 0;
    while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
    const ops = [
        ...a.slice(0, head).map((line) => [' ', line]),
        ...commonOps(a.slice(head, a.length - tail), b.slice(head, b.length - tail)),
        ...a.slice(a.length - tail).map((line) => [' ', line]),
    ];
    const grouped = [];
    let run = [];
    for (const op of [...ops, [' ']]) {
        if (op[0] !== ' ') {
            run.push(op);
            continue;
        }
        grouped.push(...run.filter(([kind]) => kind === '-'), ...run.filter(([kind]) => kind === '+'));
        run = [];
        if (op.length > 1) grouped.push(op);
    }
    return grouped;
}

const shownLine = ([kind, line]) => (line.endsWith(NO_NEWLINE) ? `${kind}${line.slice(0, -1)}\n\\ No newline at end of file` : `${kind}${line}`);

const changedLines = (before, after) => editScript(linesOf(before), linesOf(after)).filter(([kind]) => kind !== ' ').map(shownLine);

const hunkRange = (start, count) => (count === 1 ? `${start}` : `${count === 0 ? start - 1 : start},${count}`);

function hunksOf(before, after) {
    const ops = editScript(linesOf(before), linesOf(after));
    const oldAt = [];
    const newAt = [];
    let oldLine = 1;
    let newLine = 1;
    for (const [kind] of ops) {
        oldAt.push(oldLine);
        newAt.push(newLine);
        if (kind !== '+') oldLine++;
        if (kind !== '-') newLine++;
    }
    const changed = ops.flatMap(([kind], index) => (kind === ' ' ? [] : [index]));
    const out = [];
    for (let first = 0; first < changed.length;) {
        let last = first;
        while (last + 1 < changed.length && changed[last + 1] - changed[last] <= 2 * CONTEXT_LINES + 1) last++;
        const from = Math.max(0, changed[first] - CONTEXT_LINES);
        const slice = ops.slice(from, Math.min(ops.length, changed[last] + CONTEXT_LINES + 1));
        const oldCount = slice.filter(([kind]) => kind !== '+').length;
        const newCount = slice.filter(([kind]) => kind !== '-').length;
        out.push(`@@ -${hunkRange(oldAt[from], oldCount)} +${hunkRange(newAt[from], newCount)} @@`, ...slice.map(shownLine));
        first = last + 1;
    }
    return out;
}

const DIFF_DETAILS = { '--stat': 'stat', '--name-only': 'names', '--name-status': 'status', '-p': 'patch', '--patch': 'patch', '-u': 'patch', '--check': 'check' };

const CONFLICT_MARKER = /^(<{7}|={7}|>{7})( |$)/;

function whitespaceProblems(changes) {
    const out = [];
    for (const { path, lines } of changes) {
        let line = 0;
        let blankRun = [];
        for (const text of lines) {
            const hunk = text.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
            if (hunk) {
                line = Number(hunk[1]) - (hunk[1] === '0' ? 0 : 1);
                continue;
            }
            if (text[0] === '-') continue;
            const content = text.slice(1).split('\n')[0];
            line++;
            if (text[0] !== '+') {
                blankRun = [];
                continue;
            }
            const errors = [...(/[ \t]$/.test(content) ? ['trailing whitespace'] : []), ...(/^ +\t/.test(content) ? ['space before tab in indent'] : [])];
            if (CONFLICT_MARKER.test(content)) out.push(`${path}:${line}: leftover conflict marker`);
            else if (errors.length) out.push(`${path}:${line}: ${errors.join(', ')}.`, text.split('\n')[0]);
            blankRun = content.trim() === '' ? [...blankRun, line] : [];
        }
        if (blankRun.length > 0 && lines.at(-1)?.[0] === '+') out.push(`${path}:${blankRun[0]}: new blank line at EOF.`);
    }
    return out;
}
const DIFF_IGNORED = new Set(['--no-color', '--color=never', '--no-ext-diff', '--no-renames']);

const normalPath = (path) => {
    const parts = [];
    for (const part of path.split('/')) {
        if (part === '..') parts.pop();
        else if (part !== '' && part !== '.') parts.push(part);
    }
    return `/${parts.join('/')}`;
};

const repoPath = (dir, cwd, spec) => {
    const path = normalPath(spec.startsWith('/') ? spec : `${cwd}/${spec}`);
    if (path === dir) return '';
    if (!path.startsWith(`${dir}/`)) throw new Error(`${spec}: '${spec}' is outside repository at '${dir}'`);
    return path.slice(dir.length + 1);
};

async function indexFiles(dir) {
    const files = new Map();
    await isomorphic.walk({
        ...io(dir),
        trees: [isomorphic.STAGE()],
        map: async (path, [entry]) => {
            if (path !== '.' && !ignoredPath(path) && (await entry.type()) === 'blob') files.set(path, { oid: await entry.oid(), mode: await entry.mode() });
            return true;
        },
    });
    return files;
}

async function worktreeFiles(dir, index) {
    const files = new Map();
    for (const [path, entry] of index) {
        const bytes = await fsp.readFile(`${dir}/${path}`).catch(() => null);
        if (bytes !== null) files.set(path, { ...entry, oid: (await isomorphic.hashBlob({ object: bytes })).oid, bytes });
    }
    return files;
}

async function diffRevisions(dir, arg) {
    const range = arg.match(/^(.*?)(\.\.\.?)(.*)$/);
    if (!range) return [arg];
    const [, from, dots, to] = range;
    if (dots === '..') return [from || 'HEAD', to || 'HEAD'];
    const [base] = await isomorphic.findMergeBase({ ...io(dir), oids: [await revision(dir, from || 'HEAD'), await revision(dir, to || 'HEAD')] });
    if (!base) throw new Error(`${arg}: no merge base`);
    return [base, to || 'HEAD'];
}

async function gitDiff(dir, args, cwd) {
    await isomorphic.resolveRef({ ...io(dir), ref: 'HEAD', depth: 1 });
    let detail = 'patch';
    let cached = false;
    let quiet = false;
    let exitCode = false;
    let literal = false;
    const revisions = [];
    const specs = [];
    for (const arg of args) {
        if (literal) specs.push(arg);
        else if (arg === '--') literal = true;
        else if (DIFF_DETAILS[arg]) detail = DIFF_DETAILS[arg];
        else if (arg === '--cached' || arg === '--staged') cached = true;
        else if (arg === '--quiet') quiet = exitCode = true;
        else if (arg === '--exit-code') exitCode = true;
        else if (DIFF_IGNORED.has(arg)) continue;
        else if (arg.startsWith('-')) throw new Error(`git diff ${arg} is not supported in the in-page shell; git diff takes --cached (--staged), --stat, --name-only, --name-status, -p, --check, --quiet, --exit-code, up to two revisions (or <a>..<b>, <a>...<b>) and paths`);
        else if (specs.length === 0 && (arg.includes('..') || (await revision(dir, arg).then(() => true, () => false)))) revisions.push(...(await diffRevisions(dir, arg)));
        else if (await fsp.stat(normalPath(arg.startsWith('/') ? arg : `${cwd}/${arg}`)).then(() => true, () => false)) specs.push(arg);
        else throw new Error(`ambiguous argument '${arg}': unknown revision or path not in the working tree.\nUse '--' to separate paths from revisions, like this:\n'git <command> [<revision>...] -- [<file>...]'`);
    }
    if (revisions.length > 2 || (cached && revisions.length > 1)) throw new Error('git diff takes at most two revisions, or one with --cached');
    const oids = await Promise.all(revisions.map((spec) => revision(dir, spec)));
    const head = await isomorphic.resolveRef({ ...io(dir), ref: 'HEAD' }).catch(() => null);
    let before;
    let after;
    if (oids.length === 2) [before, after] = await Promise.all(oids.map((oid) => treeFiles(dir, oid)));
    else if (cached) [before, after] = await Promise.all([treeFiles(dir, oids[0] ?? head), indexFiles(dir)]);
    else {
        const index = await indexFiles(dir);
        [before, after] = [oids.length ? await treeFiles(dir, oids[0]) : index, await worktreeFiles(dir, index)];
    }
    const changes = await changesBetween(dir, before, after, specs.length ? matcherOf(specs.map((spec) => repoPath(dir, cwd, spec))) : () => true);
    if (detail === 'check') {
        const problems = whitespaceProblems(changes);
        return { output: quiet ? '' : problems.join('\n'), exitCode: problems.length ? 2 : 0 };
    }
    const output = quiet || changes.length === 0 ? '' : detailOf(changes, detail);
    return exitCode ? { output, exitCode: changes.length ? 1 : 0 } : output;
}

const FLAGS_ALL = new Set(['-A', '--all']);
const FLAGS_TRACKED = new Set(['-u', '--update']);

const specOf = (args) => {
    const flags = new Set();
    const specs = [];
    let literal = false;
    for (const arg of args) {
        if (!literal && arg === '--') literal = true;
        else if (!literal && arg.startsWith('-') && arg.length > 1) flags.add(arg);
        else specs.push(arg.replace(/^\.\//, '').replace(/\/+$/, ''));
    }
    return { flags, specs };
};

const matcherOf = (specs) => (path) => specs.some((spec) => spec === '.' || spec === '' || path === spec || path.startsWith(`${spec}/`));

const checkMatched = (specs, rows) => {
    for (const spec of specs) {
        if (!rows.some(([path]) => matcherOf([spec])(path))) throw new Error(`fatal: pathspec '${spec}' did not match any files`);
    }
};

async function stageRows(dir, rows, wanted, trackedOnly) {
    let count = 0;
    for (const [path, head, workdir, stage] of rows) {
        if (!wanted(path)) continue;
        if (trackedOnly && head === 0 && stage === 0) continue;
        if (workdir === 0 && stage === 0) continue;
        if (workdir === 0) await isomorphic.remove({ ...io(dir), filepath: path });
        else if (workdir !== stage) await isomorphic.add({ ...io(dir), filepath: path });
        else continue;
        count++;
    }
    return count;
}

async function gitAdd(dir, args) {
    const { flags, specs } = specOf(args);
    const rows = await statusRows(dir);
    const unknown = [...flags].filter((flag) => !FLAGS_ALL.has(flag) && !FLAGS_TRACKED.has(flag));
    if (unknown.length) throw new Error(`git add ${unknown[0]} is not supported in the in-page shell; use -A, -u, '.', a directory or file paths`);
    const everything = [...flags].some((flag) => FLAGS_ALL.has(flag)) || (specs.length === 0 && ![...flags].some((flag) => FLAGS_TRACKED.has(flag)));
    if (!everything || specs.length > 0) checkMatched(specs, rows);
    const trackedOnly = [...flags].some((flag) => FLAGS_TRACKED.has(flag)) && !flags.has('-A') && !flags.has('--all');
    const wanted = specs.length === 0 ? () => true : matcherOf(specs);
    await stageRows(dir, rows, wanted, trackedOnly);
    return '';
}

const RM_FLAGS = new Set(['--cached', '-r', '-f', '--force', '-q', '--quiet', '-rf', '-fr']);

async function gitRm(dir, args) {
    const { flags, specs } = specOf(args);
    const unknown = [...flags].filter((flag) => !RM_FLAGS.has(flag));
    if (unknown.length) throw new Error(`git rm ${unknown[0]} is not supported in the in-page shell; use git rm [--cached] [-r] [-f] [-q] [--] <path>...`);
    if (specs.length === 0) throw new Error('fatal: No pathspec was given. Which files should I remove?');
    const cached = flags.has('--cached');
    const recursive = flags.has('-r') || flags.has('-rf') || flags.has('-fr');
    const force = flags.has('-f') || flags.has('--force') || flags.has('-rf') || flags.has('-fr');
    const quiet = flags.has('-q') || flags.has('--quiet');
    const rows = (await statusRows(dir)).filter(([, head, , stage]) => head !== 0 || stage !== 0);
    const unmerged = await unmergedPaths(dir);
    for (const path of unmerged.keys()) if (!rows.some(([row]) => row === path)) rows.push([path, 1, 1, 1]);
    checkMatched(specs, rows);
    if (!recursive) {
        const directory = specs.find((spec) => !rows.some(([path]) => path === spec));
        if (directory !== undefined) throw new Error(`fatal: not removing '${directory}' recursively without -r`);
    }
    const wanted = matcherOf(specs);
    const chosen = rows.filter(([path]) => wanted(path)).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    if (!force) {
        const staged = chosen.filter(([path, head, workdir, stage]) => !unmerged.has(path) && stage !== head && workdir === stage && workdir !== 0).map(([path]) => path);
        const modified = chosen.filter(([path, head, workdir, stage]) => !unmerged.has(path) && workdir !== 0 && workdir !== stage && !cached).map(([path]) => path);
        const report = (what, paths) => `error: the following file${paths.length === 1 ? ' has' : 's have'} ${what}:\n${paths.map((path) => `    ${path}`).join('\n')}\n(use --cached to keep the file, or -f to force removal)`;
        if (staged.length && !cached) throw new Error(report('changes staged in the index', staged));
        if (modified.length) throw new Error(report('local modifications', modified));
    }
    for (const [path] of chosen) {
        await isomorphic.remove({ ...io(dir), filepath: path });
        if (cached) continue;
        await fsp.unlink(`${dir}/${path}`).catch(() => null);
        for (let parent = path.slice(0, path.lastIndexOf('/')); parent; parent = parent.slice(0, Math.max(0, parent.lastIndexOf('/')))) {
            if ((await fsp.readdir(`${dir}/${parent}`).catch(() => [null])).length) break;
            await fsp.rmdir(`${dir}/${parent}`);
        }
    }
    return quiet ? '' : chosen.map(([path]) => `rm '${path}'`).join('\n');
}

async function unstage(dir, args, report) {
    const { specs } = specOf(args.filter((arg) => arg !== '--staged' && arg !== '--cached'));
    const rows = await statusRows(dir);
    if (specs.length) checkMatched(specs, rows);
    const wanted = specs.length === 0 ? () => true : matcherOf(specs);
    for (const [path, head, , stage] of rows) {
        if (!wanted(path)) continue;
        if (head === 0 ? stage === 0 : stage === 1) continue;
        await isomorphic.resetIndex({ ...io(dir), filepath: path });
    }
    return report ? unstagedReport(dir) : '';
}

async function unstagedReport(dir) {
    const unstaged = (await statusRows(dir)).filter(([, head, workdir, stage]) => head === 1 && workdir !== stage).map(([path, , workdir]) => `${workdir === 0 ? 'D' : 'M'}\t${path}`);
    return unstaged.length ? ['Unstaged changes after reset:', ...unstaged].join('\n') : '';
}

function resolveIn(dir, path) {
    const parts = [];
    for (const part of (path.startsWith('/') ? path : `${dir}/${path}`).split('/')) {
        if (part === '..') parts.pop();
        else if (part && part !== '.') parts.push(part);
    }
    return `/${parts.join('/')}`;
}

async function gitInit(dir, args) {
    let quiet = false;
    let defaultBranch;
    const paths = [];
    for (let at = 0; at < args.length; at++) {
        const arg = args[at];
        if (arg === '-q' || arg === '--quiet') quiet = true;
        else if (arg === '-b' || arg === '--initial-branch') defaultBranch = args[++at];
        else if (arg.startsWith('--initial-branch=')) defaultBranch = arg.slice('--initial-branch='.length);
        else if (arg.startsWith('-')) throw new Error(`git init ${arg} is not supported in the in-page shell; use git init [-q] [-b <branch>] [<directory>]`);
        else paths.push(arg);
    }
    defaultBranch ??= overrides['init.defaultbranch'];
    if (paths.length > 1 || defaultBranch === '') throw new Error('git init takes at most one directory, and -b needs a branch name');
    const target = paths.length ? resolveIn(dir, paths[0]) : dir;
    await fsp.mkdir(target, { recursive: true });
    await isomorphic.init({ ...io(target), ...(defaultBranch ? { defaultBranch } : {}) });
    return quiet ? '' : `Initialized empty Git repository in ${target}/.git/`;
}

async function gitBranches(dir, verbose) {
    const current = await isomorphic.currentBranch(io(dir));
    const names = await isomorphic.listBranches(io(dir));
    const width = Math.max(0, ...names.map((name) => name.length));
    const rows = [];
    for (const name of names) {
        const mark = name === current ? '*' : ' ';
        if (!verbose) {
            rows.push(`${mark} ${name}`);
            continue;
        }
        const oid = await isomorphic.resolveRef({ ...io(dir), ref: name });
        const { commit } = await isomorphic.readCommit({ ...io(dir), oid });
        rows.push(`${mark} ${name.padEnd(width)} ${oid.slice(0, 7)} ${commit.message.split('\n')[0]}`);
    }
    return rows.join('\n');
}

async function branchOid(dir, name) {
    if (!(await isomorphic.listBranches(io(dir))).includes(name)) return null;
    return isomorphic.resolveRef({ ...io(dir), ref: name });
}

async function gitCreateBranch(dir, [name, start, ...extra], force) {
    if (!name || extra.length > 0) throw new Error('git branch takes a name and an optional start point');
    if ((await branchOid(dir, name)) !== null) {
        if (!force) throw new Error(`a branch named '${name}' already exists`);
        if ((await isomorphic.currentBranch(io(dir))) === name) throw new Error(`cannot force update the branch '${name}' used by worktree at '${dir}'`);
    }
    await isomorphic.branch({ ...io(dir), ref: name, object: await revision(dir, start ?? 'HEAD'), force });
    return '';
}

async function gitDeleteBranches(dir, names, force) {
    if (names.length === 0) throw new Error('branch name required');
    const current = await isomorphic.currentBranch(io(dir));
    const head = await isomorphic.resolveRef({ ...io(dir), ref: 'HEAD' }).catch(() => null);
    const out = [];
    for (const name of names) {
        const oid = await branchOid(dir, name);
        if (oid === null) throw new Error(`branch '${name}' not found`);
        if (name === current) throw new Error(`cannot delete branch '${name}' used by worktree at '${dir}'`);
        const merged = oid === head || (head !== null && (await isomorphic.isDescendent({ ...io(dir), oid: head, ancestor: oid, depth: -1 })));
        if (!force && !merged) throw new Error(`the branch '${name}' is not fully merged\nIf you are sure you want to delete it, run 'git branch -D ${name}'`);
        await isomorphic.deleteBranch({ ...io(dir), ref: name });
        out.push(`Deleted branch ${name} (was ${oid.slice(0, 7)}).`);
    }
    return out.join('\n');
}

async function gitRenameBranch(dir, names, force) {
    const current = await isomorphic.currentBranch(io(dir));
    const [from, to] = names.length === 1 ? [current, names[0]] : names;
    if (!from || !to || names.length > 2) throw new Error('git branch -m takes [<old>] <new>');
    if ((await branchOid(dir, from)) === null) throw new Error(`no branch named '${from}'`);
    if (from !== to && (await branchOid(dir, to)) !== null) {
        if (!force) throw new Error(`a branch named '${to}' already exists`);
        await isomorphic.deleteBranch({ ...io(dir), ref: to });
    }
    await isomorphic.renameBranch({ ...io(dir), oldref: from, ref: to, checkout: from === current });
    return '';
}

const BRANCH_LIST = new Set(['-l', '--list', '-a', '--all']);
const BRANCH_VERBOSE = new Set(['-v', '-vv', '--verbose']);

const REMOTES = new Set(['-r', '--remotes']);

const listingFlags = (args) => {
    const flags = args.flatMap((arg) => (/^-[alrv]{2,}$/.test(arg) ? [...arg.slice(1)].map((letter) => `-${letter}`) : [arg]));
    return flags.every((flag) => BRANCH_LIST.has(flag) || BRANCH_VERBOSE.has(flag) || REMOTES.has(flag)) ? flags : null;
};

async function gitBranch(dir, args) {
    const [flag, ...names] = args;
    const listing = listingFlags(args);
    if (listing) {
        if (listing.some((item) => REMOTES.has(item)) && !listing.some((item) => item === '-a' || item === '--all')) return '';
        return gitBranches(dir, listing.some((item) => BRANCH_VERBOSE.has(item)));
    }
    if (flag === '--show-current' && names.length === 0) return (await isomorphic.currentBranch(io(dir))) ?? '';
    if (flag === '-d' || flag === '--delete' || flag === '-D') return gitDeleteBranches(dir, names, flag === '-D');
    if (flag === '-m' || flag === '--move' || flag === '-M') return gitRenameBranch(dir, names, flag === '-M');
    if (flag === '-f' || flag === '--force') return gitCreateBranch(dir, names, true);
    if (flag.startsWith('-')) throw new Error(`git branch ${flag} is not supported in the in-page shell; use git branch [-a|-r|-v|-vv|--show-current], git branch [-f] <name> [<start>], -d/-D <name>... or -m/-M [<old>] <new>`);
    return gitCreateBranch(dir, args, false);
}

const cleanRow = ([, head, workdir, stage]) => (head === 1 && workdir === 1 && stage === 1) || (head === 0 && stage === 0);

async function gitMerge(dir, args) {
    let message;
    let fastForward = true;
    let fastForwardOnly = false;
    let quiet = false;
    const names = [];
    for (let at = 0; at < args.length; at++) {
        const arg = args[at];
        if (arg === '-m') message = args[++at];
        else if (QUIET.has(arg)) quiet = true;
        else if (arg.startsWith('--message=')) message = arg.slice('--message='.length);
        else if (arg === '--no-ff') fastForward = false;
        else if (arg === '--ff-only') fastForwardOnly = true;
        else if (arg === '--abort') return abortMerge(dir);
        else if (arg === '--ff' || arg === '--no-edit') continue;
        else if (arg.startsWith('-')) throw new Error(`git merge ${arg} is not supported in the in-page shell; use git merge [--ff|--no-ff|--ff-only] [-q] [-m <message>] <branch> or git merge --abort`);
        else names.push(arg);
    }
    if (names.length !== 1 || message === undefined && args.includes('-m')) throw new Error('git merge takes one branch or commit to merge');
    const current = await isomorphic.currentBranch(io(dir));
    if (!current) throw new Error('git merge needs a branch checked out');
    if (await mergeHead(dir)) {
        if ((await unmergedPaths(dir)).size) throw new Error("error: Merging is not possible because you have unmerged files.\nhint: Fix them up in the work tree, and then use 'git add/rm <file>'\nhint: as appropriate to mark resolution and make a commit.\nfatal: Exiting because of an unresolved conflict.");
        throw new Error('fatal: You have not concluded your merge (MERGE_HEAD exists).\nPlease, commit your changes before you merge.');
    }
    if (!(await statusRows(dir)).every(cleanRow)) throw new Error('your local changes would be overwritten by merge; commit them first (git merge in the in-page shell needs a clean working tree and index)');
    const before = await isomorphic.resolveRef({ ...io(dir), ref: 'HEAD' });
    const theirs = await revision(dir, names[0]);
    const author = await authorOf(dir);
    let result;
    try {
        result = await isomorphic.merge({ ...io(dir), ours: current, theirs, fastForward, fastForwardOnly, author, committer: author, message: message ?? `Merge branch '${names[0]}'` });
    } catch (err) {
        if (err.code === 'FastForwardError') throw new Error('Not possible to fast-forward, aborting.');
        if (err.code === 'MergeConflictError') return conflictedMerge(dir, names[0], theirs, before, message ?? `Merge branch '${names[0]}'`, author);
        if (err.code === 'MergeNotSupportedError') throw new Error(`merging '${names[0]}' into '${current}' needs a merge the in-page shell cannot make (${err.message}); nothing was changed`);
        throw err;
    }
    if (result.alreadyMerged || result.oid === before) return quiet ? '' : 'Already up to date.';
    await isomorphic.checkout({ ...io(dir), ref: current });
    if (quiet) return '';
    const changes = await treeChanges(dir, before, result.oid);
    const stat = changes.length > 0 ? `\n${statOf(changes)}` : '';
    return result.fastForward ? `Updating ${before.slice(0, 7)}..${result.oid.slice(0, 7)}\nFast-forward${stat}` : `Merge made by the 'ort' strategy.${stat}`;
}

const MERGE_FILES = ['MERGE_HEAD', 'MERGE_MSG', 'MERGE_MODE'];

const mergeHead = (dir) => fsp.readFile(`${dir}/.git/MERGE_HEAD`, 'utf8').then((text) => text.trim(), () => null);

async function clearMerge(dir) {
    for (const name of MERGE_FILES) await fsp.unlink(`${dir}/.git/${name}`).catch(() => null);
}

async function unmergedPaths(dir) {
    const bytes = await fsp.readFile(`${dir}/.git/index`).catch(() => null);
    if (!bytes || bytes.length < 12) return [];
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const found = new Map();
    for (let entry = 0, at = 12; entry < view.getUint32(8); entry++) {
        const flags = view.getUint16(at + 60);
        const start = at + 62 + ((flags & 0x4000) !== 0 ? 2 : 0);
        const end = bytes.indexOf(0, start);
        const stage = (flags >> 12) & 3;
        const path = new TextDecoder().decode(bytes.subarray(start, end));
        if (stage) found.set(path, (found.get(path) ?? 0) | (1 << stage));
        at += Math.ceil((end - at + 1) / 8) * 8;
    }
    return new Map([...found].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

const UNMERGED_KINDS = { 14: ['UU', 'both modified'], 12: ['AA', 'both added'], 10: ['DU', 'deleted by us'], 6: ['UD', 'deleted by them'], 8: ['UA', 'added by them'], 4: ['AU', 'added by us'], 2: ['DD', 'both deleted'] };

async function abortMerge(dir) {
    if (!(await mergeHead(dir))) throw new Error('fatal: There is no merge to abort (MERGE_HEAD missing).');
    await gitReset(dir, ['--hard', '-q'], dir);
    return '';
}

async function conflictedMerge(dir, name, theirs, before, message, author) {
    const named = await isomorphic.resolveRef({ ...io(dir), ref: name }).then(() => name, () => theirs);
    let conflict = null;
    try {
        await isomorphic.merge({ ...io(dir), ours: 'HEAD', theirs: named, fastForward: false, abortOnConflict: false, author, committer: author, message });
    } catch (err) {
        if (err.code !== 'MergeConflictError') throw err;
        conflict = err.data ?? {};
    }
    const paths = [...(conflict?.filepaths ?? [])].sort();
    const conflicted = new Set(paths);
    const [base] = await isomorphic.findMergeBase({ ...io(dir), oids: [before, theirs] });
    const inBase = base ? await treeFiles(dir, base) : new Map();
    const merged = await treeFiles(dir, theirs);
    for (const [path, head, workdir, stage] of await statusRows(dir)) {
        if (conflicted.has(path) || (head === 0 && stage === 0 && !merged.has(path))) continue;
        if (workdir === 0 && stage !== 0) await isomorphic.remove({ ...io(dir), filepath: path });
        else if (workdir !== 0 && workdir !== stage) await isomorphic.add({ ...io(dir), filepath: path });
    }
    await fsp.writeFile(`${dir}/.git/ORIG_HEAD`, `${before}\n`);
    await fsp.writeFile(`${dir}/.git/MERGE_HEAD`, `${theirs}\n`);
    await fsp.writeFile(`${dir}/.git/MERGE_MODE`, 'no-ff');
    await fsp.writeFile(`${dir}/.git/MERGE_MSG`, `${message}\n\n# Conflicts:\n${paths.map((path) => `#\t${path}`).join('\n')}\n`);
    const deletedByUs = new Set(conflict?.deleteByUs ?? []);
    const deletedByThem = new Set(conflict?.deleteByTheirs ?? []);
    const lines = paths.flatMap((path) => {
        if (deletedByUs.has(path)) return [`CONFLICT (modify/delete): ${path} deleted in HEAD and modified in ${name}.  Version ${name} of ${path} left in tree.`];
        if (deletedByThem.has(path)) return [`CONFLICT (modify/delete): ${path} deleted in ${name} and modified in HEAD.  Version HEAD of ${path} left in tree.`];
        return [`Auto-merging ${path}`, `CONFLICT (${inBase.has(path) ? 'content' : 'add/add'}): Merge conflict in ${path}`];
    });
    return { output: [...lines, 'Automatic merge failed; fix conflicts and then commit the result.'].join('\n'), exitCode: 1 };
}

const blameLines = (bytes) => {
    const text = new TextDecoder().decode(bytes);
    const lines = text.split('\n');
    if (lines.at(-1) === '') lines.pop();
    return lines;
};

const blameStamp = (timestamp, timezoneOffset) => {
    const offset = -timezoneOffset;
    const at = new Date((timestamp + offset * 60) * 1000).toISOString();
    const two = (value) => String(value).padStart(2, '0');
    return `${at.slice(0, 10)} ${at.slice(11, 19)} ${offset < 0 ? '-' : '+'}${two(Math.floor(Math.abs(offset) / 60))}${two(Math.abs(offset) % 60)}`;
};

function lineRange(spec, count, file) {
    const match = /^(\d+)(?:,(\+?)(\d+)?)?$/.exec(spec ?? '');
    if (!match) throw new Error(`fatal: invalid -L argument '${spec}'`);
    const start = Math.max(1, Number(match[1]));
    if (start > count) throw new Error(`fatal: file ${file} has only ${count} line${count === 1 ? '' : 's'}`);
    const end = match[3] === undefined ? count : match[2] ? start + Number(match[3]) - 1 : Number(match[3]);
    return [start, Math.min(Math.max(end, start), count)];
}

async function gitBlame(dir, args, cwd) {
    let range = null;
    let bare = false;
    let email = false;
    const paths = [];
    for (let at = 0; at < args.length; at++) {
        const arg = args[at];
        if (arg === '-L') range = args[++at];
        else if (arg.startsWith('-L')) range = arg.slice(2);
        else if (arg === '-s') bare = true;
        else if (arg === '-e' || arg === '--show-email') email = true;
        else if (arg === '--') continue;
        else if (arg.startsWith('-')) throw new Error(`git blame ${arg} is not supported in the in-page shell; use git blame [-L <start>,<end>] [-s] [-e] [--] <file>`);
        else paths.push(arg);
    }
    if (paths.length !== 1) throw new Error('git blame takes one file: git blame [-L <start>,<end>] [-s] [-e] [--] <file>');
    const path = repoPath(dir, cwd, paths[0]);
    const head = await isomorphic.resolveRef({ ...io(dir), ref: 'HEAD' }).catch(() => null);
    const blobAt = (oid) => isomorphic.readBlob({ ...io(dir), oid, filepath: path }).then(({ blob }) => blameLines(blob), () => null);
    const headLines = head ? await blobAt(head) : null;
    if (!headLines) throw new Error(`fatal: no such path '${path}' in HEAD`);
    const worktree = await fsp.readFile(`${dir}/${path}`).then(blameLines, () => headLines);
    const result = worktree.map((text) => ({ text, oid: null, commit: null }));
    const entries = new Map();
    let order = 0;
    const entryOf = async (oid, lines) => {
        if (!entries.has(oid)) entries.set(oid, { oid, ...(await isomorphic.readCommit({ ...io(dir), oid })), lines, targets: new Map(), order: order++, done: false });
        return entries.get(oid);
    };
    const pass = (from, to, entry) => {
        let i = 0;
        let j = 0;
        const moved = [];
        for (const [op] of editScript(from, to)) {
            if (op === ' ') {
                if (entry.targets.has(j)) moved.push([i, entry.targets.get(j), j]);
                i++;
                j++;
            } else if (op === '-') i++;
            else j++;
        }
        return moved;
    };
    const top = await entryOf(head, headLines);
    top.targets = new Map(pass(headLines, worktree, { targets: new Map(worktree.map((line, index) => [index, index])) }).map(([index, target]) => [index, target]));
    for (;;) {
        const waiting = [...entries.values()].filter((entry) => !entry.done && entry.targets.size);
        if (!waiting.length) break;
        const entry = waiting.reduce((best, next) => (next.commit.committer.timestamp > best.commit.committer.timestamp || (next.commit.committer.timestamp === best.commit.committer.timestamp && next.order < best.order) ? next : best));
        entry.done = true;
        for (const parent of entry.commit.parent) {
            if (!entry.targets.size) break;
            const lines = await blobAt(parent);
            if (!lines) continue;
            const above = await entryOf(parent, lines);
            for (const [index, target, own] of pass(lines, entry.lines, entry)) {
                above.targets.set(index, target);
                entry.targets.delete(own);
            }
        }
        for (const target of entry.targets.values()) Object.assign(result[target], { oid: entry.oid, commit: entry.commit });
    }
    const [start, end] = range === null ? [1, result.length] : lineRange(range, result.length, path);
    const shown = result.slice(start - 1, end);
    const now = Math.floor(Date.now() / 1000);
    const who = (line) => (line.commit ? (email ? `<${line.commit.author.email}>` : line.commit.author.name) : email ? '<not.committed.yet>' : 'Not Committed Yet');
    const width = Math.max(0, ...shown.map((line) => who(line).length));
    const digits = String(end).length;
    return shown.map((line, at) => {
        const hash = line.oid === null ? '00000000' : line.commit.parent.length === 0 ? `^${line.oid.slice(0, 7)}` : line.oid.slice(0, 8);
        const number = String(start + at).padStart(digits);
        if (bare) return `${hash} ${number}) ${line.text}`;
        const stamp = line.commit ? blameStamp(line.commit.author.timestamp, line.commit.author.timezoneOffset) : blameStamp(now, new Date().getTimezoneOffset());
        return `${hash} (${who(line).padEnd(width)} ${stamp} ${number}) ${line.text}`;
    }).join('\n');
}

async function gitSymbolicRef(dir, args) {
    const short = args.includes('--short');
    const rest = args.filter((arg) => !['--short', '-q', '--quiet'].includes(arg));
    if (rest.length !== 1 || rest[0] !== 'HEAD') throw new Error('git symbolic-ref in the in-page shell only reads HEAD: git symbolic-ref [--short] HEAD');
    const branch = await isomorphic.currentBranch(io(dir));
    if (!branch) throw new Error('ref HEAD is not a symbolic ref');
    return short ? branch : `refs/heads/${branch}`;
}

async function gitRevParse(dir, args, cwd) {
    let short = 0;
    let abbrev = false;
    const out = [];
    for (const arg of args) {
        if (arg === '--short') short = 7;
        else if (/^--short=\d+$/.test(arg)) short = Math.max(4, Number(arg.slice('--short='.length)));
        else if (arg === '--abbrev-ref') abbrev = true;
        else if (arg === '--verify' || arg === '-q' || arg === '--quiet') continue;
        else if (arg === '--show-toplevel') out.push(dir);
        else if (arg === '--git-dir') out.push(cwd === dir ? '.git' : `${dir}/.git`);
        else if (arg === '--is-inside-work-tree') out.push('true');
        else if (arg === '--show-prefix') out.push(cwd.startsWith(`${dir}/`) ? `${cwd.slice(dir.length + 1)}/` : '');
        else if (arg.startsWith('-')) throw new Error(`git rev-parse ${arg} is not supported in the in-page shell; use [--short[=<n>]|--abbrev-ref|--verify] <revision>, --show-toplevel, --show-prefix, --git-dir or --is-inside-work-tree`);
        else {
            const oid = await revision(dir, arg, false);
            out.push(abbrev ? (arg === 'HEAD' ? (await isomorphic.currentBranch(io(dir))) ?? 'HEAD' : arg) : short ? oid.slice(0, short) : oid);
        }
    }
    return out.join('\n');
}

const QUIET = new Set(['-q', '--quiet']);

async function writeWorktree(dir, path, entry) {
    const { blob } = await isomorphic.readBlob({ ...io(dir), oid: entry.oid });
    const target = `${dir}/${path}`;
    await fsp.mkdir(target.slice(0, target.lastIndexOf('/')), { recursive: true });
    await fsp.writeFile(target, blob);
}

async function restorePaths(dir, cwd, specs, { source, staged, worktree }) {
    if (specs.length === 0) throw new Error('you must specify path(s) to restore');
    const from = source ? await treeFiles(dir, source) : await indexFiles(dir);
    const wanted = specs.map((spec) => repoPath(dir, cwd, spec));
    for (const [index, spec] of wanted.entries()) {
        if (![...from.keys()].some(matcherOf([spec]))) throw new Error(`pathspec '${specs[index]}' did not match any file(s) known to git`);
    }
    const paths = [...from.keys()].filter(matcherOf(wanted));
    for (const path of paths) {
        if (worktree) await writeWorktree(dir, path, from.get(path));
        if (staged) await isomorphic.resetIndex({ ...io(dir), filepath: path, ref: source });
    }
    return paths.length;
}

async function gitRestore(dir, given, cwd) {
    let source;
    let staged = false;
    let worktree = false;
    let literal = false;
    const specs = [];
    for (let at = 0; at < given.length; at++) {
        const arg = given[at];
        if (literal || !arg.startsWith('-')) specs.push(arg);
        else if (arg === '--') literal = true;
        else if (arg === '--staged' || arg === '-S') staged = true;
        else if (arg === '--worktree' || arg === '-W') worktree = true;
        else if (arg === '--source' || arg === '-s') source = given[++at];
        else if (arg.startsWith('--source=')) source = arg.slice('--source='.length);
        else if (QUIET.has(arg)) continue;
        else throw new Error(`git restore ${arg} is not supported in the in-page shell; use git restore [--staged] [--worktree] [--source=<revision>] <path>...`);
    }
    if (staged && !worktree && source === undefined) return unstage(dir, specs, false);
    const oid = source === undefined ? (staged ? await revision(dir, 'HEAD') : null) : await revision(dir, source);
    await restorePaths(dir, cwd, specs, { source: oid, staged, worktree: worktree || !staged });
    return '';
}

async function gitReset(dir, given, cwd) {
    let mode = 'mixed';
    let quiet = false;
    const args = [];
    for (const arg of given) {
        if (arg === '--soft' || arg === '--mixed' || arg === '--hard') mode = arg.slice(2);
        else if (QUIET.has(arg)) quiet = true;
        else if (arg.startsWith('-') && arg !== '--') throw new Error(`git reset ${arg} is not supported in the in-page shell; use git reset [--soft|--mixed|--hard] [-q] [<revision>] [[--] <path>...]`);
        else args.push(arg);
    }
    const dash = args.indexOf('--');
    if (mode !== 'mixed' && args.length > 0 && dash !== 0) await revision(dir, args[0]);
    const revisionFirst = args.length > 0 && dash !== 0 && (await revision(dir, args[0]).then(() => true, () => false)) && (dash > 0 || !(await fsp.stat(resolveIn(cwd, args[0])).then(() => true, () => false)));
    const target = revisionFirst ? args[0] : null;
    const paths = (revisionFirst ? args.slice(1) : args).filter((arg) => arg !== '--');
    if (paths.length && mode !== 'mixed') throw new Error(`Cannot do ${mode} reset with paths.`);
    const head = await isomorphic.resolveRef({ ...io(dir), ref: 'HEAD' }).catch(() => null);
    const oid = await revision(dir, target ?? 'HEAD').catch((error) => (target === null && mode === 'mixed' ? null : Promise.reject(error)));
    if (paths.length || (target === null && mode === 'mixed') || oid === head && mode === 'mixed') {
        if (oid === head) return unstage(dir, paths, !quiet);
        const wanted = matcherOf(paths.map((spec) => repoPath(dir, cwd, spec)));
        const changed = new Set([...(await indexFiles(dir)).keys(), ...(await treeFiles(dir, oid)).keys()]);
        for (const path of changed) if (wanted(path)) await isomorphic.resetIndex({ ...io(dir), filepath: path, ref: oid });
        return quiet ? '' : unstagedReport(dir);
    }
    const [before, index, after] = await Promise.all([treeFiles(dir, head), indexFiles(dir), treeFiles(dir, oid)]);
    const branch = await isomorphic.currentBranch(io(dir));
    await isomorphic.writeRef({ ...io(dir), ref: branch ? `refs/heads/${branch}` : 'HEAD', value: oid, force: true });
    await clearMerge(dir);
    if (mode === 'soft') return '';
    if (mode === 'hard') {
        for (const path of new Set([...before.keys(), ...index.keys()])) if (!after.has(path)) await fsp.rm(`${dir}/${path}`, { force: true });
        for (const [path, entry] of after) await writeWorktree(dir, path, entry);
    }
    for (const path of new Set([...index.keys(), ...after.keys()])) await isomorphic.resetIndex({ ...io(dir), filepath: path, ref: oid });
    if (mode === 'hard') return quiet ? '' : `HEAD is now at ${oid.slice(0, 7)} ${(await isomorphic.readCommit({ ...io(dir), oid })).commit.message.split('\n')[0]}`;
    return quiet ? '' : unstage(dir, [], true);
}

async function gitCheckout(dir, typed, verb = 'checkout', createFlag = '-b', cwd = dir) {
    const letter = createFlag.slice(1);
    const given = typed.flatMap((arg) => (new RegExp(`^-(q${letter}|${letter}q)$`).test(arg) ? ['-q', createFlag] : [arg]));
    const args = given.filter((arg) => !QUIET.has(arg));
    const quiet = args.length < given.length;
    if (verb === 'checkout' && args[0] !== createFlag && args.length > 0) {
        const dash = args.indexOf('--');
        const named = async () => (await isomorphic.listBranches(io(dir))).includes(args[0]);
        if (dash > 1) throw new Error('git checkout takes one revision before -- and the paths after it');
        if (dash >= 0 || (!(await named()) && (args.length > 1 || (await fsp.stat(resolveIn(cwd, args[0])).then(() => true, () => false))))) {
            const source = dash === 1 ? await revision(dir, args[0]) : null;
            const count = await restorePaths(dir, cwd, dash >= 0 ? args.slice(dash + 1) : args, { source, staged: source !== null, worktree: true });
            return quiet ? '' : `Updated ${count} path${count === 1 ? '' : 's'} from ${source ? source.slice(0, 7) : 'the index'}`;
        }
    }
    const create = args[0] === createFlag;
    const name = create ? args[1] : args[0];
    if (!name || name.startsWith('-') || !(create ? [2, 3] : [1]).includes(args.length)) throw new Error(`${verb} takes one branch name, or ${createFlag} <name> [<start-point>], and -q${verb === 'checkout' ? ', or [<revision>] -- <path>...' : ''}; other flags are not supported in the in-page shell`);
    const branches = await isomorphic.listBranches(io(dir));
    if (!create && !branches.includes(name)) throw new Error(verb === 'switch' ? `invalid reference: ${name}` : `pathspec '${name}' did not match any file(s) known to git`);
    if (create && branches.includes(name)) throw new Error(`a branch named '${name}' already exists`);
    if (!create && (await isomorphic.currentBranch(io(dir))) === name) return quiet ? '' : `Already on '${name}'`;
    if (create) await isomorphic.branch({ ...io(dir), ref: name, object: args.length === 3 ? await revision(dir, args[2]) : 'HEAD' });
    await isomorphic.checkout({ ...io(dir), ref: name });
    if (quiet) return '';
    return create ? `Switched to a new branch '${name}'` : `Switched to branch '${name}'`;
}

const commitArgs = (args) => {
    const messages = [];
    let all = false;
    let quiet = false;
    for (let at = 0; at < args.length; at++) {
        const arg = args[at];
        if (arg === '-m' || arg === '--message') messages.push(args[++at]);
        else if (arg === '-q' || arg === '--quiet') quiet = true;
        else if (arg.startsWith('--message=')) messages.push(arg.slice('--message='.length));
        else if (arg === '-a' || arg === '--all') all = true;
        else if (arg === '--no-edit') continue;
        else if (/^-[aqm]+$/.test(arg) && arg.length > 2 && !arg.slice(0, -1).includes('m')) {
            if (arg.includes('a')) all = true;
            if (arg.includes('q')) quiet = true;
            if (arg.endsWith('m')) messages.push(args[++at]);
        } else throw new Error(`git commit ${arg} is not supported in the in-page shell; use -m <message>, -a, -q and --message=<message>`);
    }
    return { message: messages.filter((part) => part !== undefined).join('\n\n'), all, quiet };
};

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

const lineCount = (text) => text.split('\n').length - (text.endsWith('\n') || text === '' ? 1 : 0);

const isBinary = (bytes) => bytes.subarray(0, 8000).includes(0);

async function commitStats(dir, rows) {
    const headOid = await isomorphic.resolveRef({ ...io(dir), ref: 'HEAD' }).catch(() => null);
    const stats = { files: 0, insertions: 0, deletions: 0, modes: [] };
    for (const [path, head, , stage] of rows) {
        if (head === 1 ? stage === 1 : stage === 0) continue;
        stats.files++;
        const before = head === 1 ? (await isomorphic.readBlob({ ...io(dir), oid: headOid, filepath: path })).blob : null;
        const after = stage === 0 ? null : await fsp.readFile(`${dir}/${path}`);
        if (before === null) stats.modes.push({ path, line: ` create mode ${(await fsp.stat(`${dir}/${path}`)).mode & 0o111 ? '100755' : '100644'} ${path}` });
        if (after === null) stats.modes.push({ path, line: ` delete mode 100644 ${path}` });
        if ((before && isBinary(before)) || (after && isBinary(after))) continue;
        const [was, now] = [before, after].map((bytes) => (bytes === null ? '' : new TextDecoder().decode(bytes)));
        if (before === null || after === null) {
            stats.insertions += lineCount(now);
            stats.deletions += lineCount(was);
            continue;
        }
        for (const line of changedLines(was, now)) stats[line[0] === '+' ? 'insertions' : 'deletions']++;
    }
    return stats;
}

const commitSummary = (branch, root, oid, message, { files, insertions, deletions, modes }) => {
    const counts = [`${plural(files, 'file')} changed`];
    if (insertions || !deletions) counts.push(`${plural(insertions, 'insertion')}(+)`);
    if (deletions || !insertions) counts.push(`${plural(deletions, 'deletion')}(-)`);
    const head = `[${branch ?? 'detached HEAD'}${root ? ' (root-commit)' : ''} ${oid.slice(0, 7)}] ${message.split('\n')[0]}`;
    return [head, ` ${counts.join(', ')}`, ...modes.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)).map(({ line }) => line)].join('\n');
};

async function gitCommit(dir, args) {
    const { message: given, all, quiet } = commitArgs(args);
    const merging = await mergeHead(dir);
    const message = given || (merging ? (await fsp.readFile(`${dir}/.git/MERGE_MSG`, 'utf8').catch(() => '')).split('\n').filter((line) => !line.startsWith('#')).join('\n').trim() : '');
    if (!message) throw new Error(merging ? 'commit needs -m <message> or --no-edit to conclude the merge' : 'commit needs -m <message>');
    if (all) await stageRows(dir, await statusRows(dir), () => true, true);
    const unmerged = merging ? [...(await unmergedPaths(dir)).keys()] : [];
    if (unmerged.length) throw new Error(`error: Committing is not possible because you have unmerged files.\nhint: Fix them up in the work tree, and then use 'git add/rm <file>'\nhint: as appropriate to mark resolution and make a commit.\nfatal: Exiting because of an unresolved conflict.\n${unmerged.map((path) => `U\t${path}`).join('\n')}`);
    const rows = await statusRows(dir);
    const gateResult = await gate.runCommitGate({ lib: isomorphic, fs: { promises: fsp }, dir, rows });
    if (!gateResult.ok) {
        const failed = gateResult.checks.filter((item) => !item.ok).map((item) => `  ${item.name}: ${item.rule}. ${item.detail}`);
        throw new Error(['commit refused by the in-page commit gate, which every commit made in this shell must pass. Failed checks:', ...failed, 'Nothing was committed; fix these and run git commit again.'].join('\n'));
    }
    const author = await authorOf(dir);
    const stats = quiet ? null : await commitStats(dir, rows);
    const root = (await isomorphic.resolveRef({ ...io(dir), ref: 'HEAD' }).catch(() => null)) === null;
    const head = merging ? await isomorphic.resolveRef({ ...io(dir), ref: 'HEAD' }) : null;
    const oid = await isomorphic.commit({ ...io(dir), message, author, ...(merging ? { parent: [head, merging] } : {}) });
    await clearMerge(dir);
    if (quiet) return '';
    if (merging) return `[${(await isomorphic.currentBranch(io(dir))) ?? 'detached HEAD'} ${oid.slice(0, 7)}] ${message.split('\n')[0]}`;
    return commitSummary(await isomorphic.currentBranch(io(dir)), root, oid, message, stats);
}

const unknownRevision = (spec) => new Error(`fatal: ambiguous argument '${spec}': unknown revision or path not in the working tree.\nUse '--' to separate paths from revisions, like this:\n'git <command> [<revision>...] -- [<file>...]'`);

async function peeled(dir, oid) {
    for (;;) {
        const { type, object } = await isomorphic.readObject({ ...io(dir), oid });
        if (type !== 'tag') return oid;
        oid = object.object;
    }
}

async function revision(dir, spec, peel = true) {
    const [, base, deref, steps] = spec.match(/^(.*?)(\^\{(?:commit)?\})?((?:[~^]\d*)*)$/);
    const name = base || 'HEAD';
    let oid = await isomorphic.resolveRef({ ...io(dir), ref: name }).catch(() => null);
    if (!oid && /^[0-9a-f]{4,40}$/.test(name)) oid = await isomorphic.expandOid({ ...io(dir), oid: name }).catch(() => null);
    if (!oid) throw unknownRevision(spec);
    if (peel || deref || steps) oid = await peeled(dir, oid);
    for (const [, op, digits] of steps.matchAll(/([~^])(\d*)/g)) {
        const count = digits === '' ? 1 : Number(digits);
        if (op === '^') {
            if (count === 0) continue;
            oid = (await isomorphic.readCommit({ ...io(dir), oid })).commit.parent[count - 1];
        } else {
            for (let step = 0; step < count && oid; step++) oid = (await isomorphic.readCommit({ ...io(dir), oid })).commit.parent[0];
        }
        if (!oid) throw unknownRevision(spec);
    }
    return oid;
}

async function treeFiles(dir, oid) {
    const files = new Map();
    if (!oid) return files;
    await isomorphic.walk({
        ...io(dir),
        trees: [isomorphic.TREE({ ref: oid })],
        map: async (path, [entry]) => {
            if (path !== '.' && (await entry.type()) === 'blob') files.set(path, { oid: await entry.oid(), mode: await entry.mode() });
            return true;
        },
    });
    return files;
}

async function commitChanges(dir, oid) {
    const { commit } = await isomorphic.readCommit({ ...io(dir), oid });
    return { commit, changes: await treeChanges(dir, commit.parent[0], oid) };
}

async function treeChanges(dir, from, to) {
    const [before, after] = await Promise.all([treeFiles(dir, from), treeFiles(dir, to)]);
    return changesBetween(dir, before, after);
}

async function changesBetween(dir, before, after, matches = () => true) {
    const read = async (entry) => (entry ? entry.bytes ?? (await isomorphic.readBlob({ ...io(dir), oid: entry.oid })).blob : null);
    const changes = [];
    for (const path of [...new Set([...before.keys(), ...after.keys()])].filter(matches).sort()) {
        const was = before.get(path);
        const now = after.get(path);
        if (was?.oid === now?.oid) continue;
        const [old, current] = await Promise.all([read(was), read(now)]);
        const binary = Boolean((old && isBinary(old)) || (current && isBinary(current)));
        const [a, b] = [old, current].map((bytes) => (bytes === null ? '' : new TextDecoder().decode(bytes)));
        changes.push({ path, was, now, binary, lines: binary ? [] : hunksOf(a, b) });
    }
    return changes;
}

const modeText = (mode) => (mode & 0o111 ? '100755' : '100644');

const patchOf = (changes) => changes.map(({ path, was, now, binary, lines }) => [
    `diff --git a/${path} b/${path}`,
    ...(!was ? [`new file mode ${modeText(now.mode)}`, `index 0000000..${now.oid.slice(0, 7)}`] : !now ? [`deleted file mode ${modeText(was.mode)}`, `index ${was.oid.slice(0, 7)}..0000000`] : [`index ${was.oid.slice(0, 7)}..${now.oid.slice(0, 7)} ${modeText(now.mode)}`]),
    ...(binary ? [`Binary files ${was ? `a/${path}` : '/dev/null'} and ${now ? `b/${path}` : '/dev/null'} differ`] : [`--- ${was ? `a/${path}` : '/dev/null'}`, `+++ ${now ? `b/${path}` : '/dev/null'}`, ...lines]),
].join('\n')).join('\n');

const statOf = (changes) => {
    const width = Math.max(0, ...changes.map(({ path }) => path.length));
    const counts = changes.map(({ lines }) => [lines.filter((text) => text[0] === '+').length, lines.filter((text) => text[0] === '-').length]);
    const most = Math.max(1, ...counts.map(([plus, minus]) => plus + minus));
    const scale = most > 50 ? 50 / most : 1;
    const rows = changes.map(({ path, binary }, index) => {
        const [plus, minus] = counts[index];
        if (binary) return ` ${path.padEnd(width)} | Bin`;
        const bar = '+'.repeat(Math.round(plus * scale)) + '-'.repeat(Math.round(minus * scale));
        return ` ${path.padEnd(width)} | ${plus + minus}${bar ? ` ${bar}` : ''}`;
    });
    const insertions = counts.reduce((sum, [plus]) => sum + plus, 0);
    const deletions = counts.reduce((sum, [, minus]) => sum + minus, 0);
    const summary = [`${plural(changes.length, 'file')} changed`];
    if (insertions) summary.push(`${plural(insertions, 'insertion')}(+)`);
    if (deletions) summary.push(`${plural(deletions, 'deletion')}(-)`);
    return [...rows, ` ${summary.join(', ')}`].join('\n');
};

const DETAILS = { '--stat': 'stat', '--name-only': 'names', '--name-status': 'status', '-p': 'patch', '--patch': 'patch', '-s': 'none', '--no-patch': 'none' };

const detailOf = (changes, detail) => {
    if (detail === 'stat') return statOf(changes);
    if (detail === 'names') return changes.map(({ path }) => path).join('\n');
    if (detail === 'status') return changes.map(({ path, was, now }) => `${!was ? 'A' : !now ? 'D' : 'M'}\t${path}`).join('\n');
    if (detail === 'patch') return patchOf(changes);
    return '';
};

async function commitEntry(dir, oid, format, detail) {
    const { commit, changes } = detail === 'none' ? { commit: (await isomorphic.readCommit({ ...io(dir), oid })).commit, changes: [] } : await commitChanges(dir, oid);
    const head = format(oid, commit).replace(/\n$/, '');
    const body = detailOf(changes, detail);
    if (!body) return head;
    if (!head && !format.block) return body;
    return `${head}\n${format.block ? '\n' : ''}${body}`;
}

async function gitShow(dir, args) {
    let format = MEDIUM;
    let detail = 'patch';
    let decorate = false;
    const specs = [];
    for (const arg of args) {
        if (DETAILS[arg]) detail = DETAILS[arg];
        else if (DECORATE.has(arg)) decorate = true;
        else if (arg === '--no-decorate') decorate = false;
        else if (arg === '--oneline') format = ONELINE;
        else if (arg.startsWith('--format=') || arg.startsWith('--pretty=')) format = formatOf(arg.slice(arg.indexOf('=') + 1));
        else if (arg.startsWith('-')) throw new Error(`git show ${arg} is not supported in the in-page shell; use --stat, --name-only, --name-status, -s, --oneline, --format=<format>, --decorate, <revision> and <revision>:<path>`);
        else specs.push(arg);
    }
    await loadRefLabels(dir);
    if (decorate) format = decoratedOf(format);
    const out = [];
    for (const spec of specs.length ? specs : ['HEAD']) {
        const colon = spec.indexOf(':');
        if (colon >= 0) {
            const oid = await revision(dir, spec.slice(0, colon) || 'HEAD');
            const filepath = spec.slice(colon + 1).replace(/^\.?\//, '');
            const { blob } = await isomorphic.readBlob({ ...io(dir), oid, filepath }).catch(() => {
                throw new Error(`path '${filepath}' does not exist in '${spec.slice(0, colon) || 'HEAD'}'`);
            });
            out.push(new TextDecoder().decode(blob).replace(/\n$/, ''));
        } else out.push(await commitEntry(dir, await revision(dir, spec), format, detail));
    }
    return out.join('\n');
}

async function gitLsFiles(dir, args) {
    const unsupported = args.find((arg) => arg.startsWith('-') && arg !== '--cached' && arg !== '-c');
    if (unsupported) throw new Error(`git ls-files ${unsupported} is not supported in the in-page shell; git ls-files [--cached] [<path>...] lists the tracked files from the repository root`);
    const specs = args.filter((arg) => !arg.startsWith('-')).map((arg) => arg.replace(/^\.\//, '').replace(/\/$/, ''));
    const matches = specs.length ? matcherOf(specs) : () => true;
    return (await isomorphic.listFiles(io(dir))).filter((path) => !ignoredPath(path) && matches(path)).join('\n');
}

const TAG_NAME = /^(?![-./])(?!.*(?:\.\.|@\{|\/\.|\/\/))[^\0- ~^:?*[\\\x7f]+(?<![./]|\.lock)$/;

const globOf = (pattern) => new RegExp(`^${pattern.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`);

const cleanMessage = (parts) => `${parts.join('\n\n').split('\n').map((line) => line.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '')}\n`;

async function tagLine(dir, name, lines) {
    const oid = await isomorphic.resolveRef({ ...io(dir), ref: `refs/tags/${name}` });
    const { type, object } = await isomorphic.readObject({ ...io(dir), oid });
    const text = type === 'tag' || type === 'commit' ? object.message.replace(/\n+$/, '').split('\n').slice(0, lines) : [];
    return [`${name.padEnd(15)} ${text[0] ?? ''}`, ...text.slice(1).map((line) => `    ${line}`)].join('\n');
}

async function gitTag(dir, args) {
    let list = false;
    let lines = 0;
    let annotate = false;
    let force = false;
    let remove = false;
    let message;
    const names = [];
    for (let at = 0; at < args.length; at++) {
        const arg = args[at];
        if (arg === '-l' || arg === '--list') list = true;
        else if (/^-n\d*$/.test(arg)) [list, lines] = [true, arg === '-n' ? 1 : Number(arg.slice(2))];
        else if (arg === '-a' || arg === '--annotate') annotate = true;
        else if (arg === '-f' || arg === '--force') force = true;
        else if (arg === '-d' || arg === '--delete') remove = true;
        else if (arg === '-m' || arg === '--message') {
            if (at + 1 >= args.length) throw new Error(`error: switch \`m' requires a value`);
            message = [...(message ?? []), args[++at]];
        } else if (arg.startsWith('--message=')) message = [...(message ?? []), arg.slice('--message='.length)];
        else if (/^-m./.test(arg)) message = [...(message ?? []), arg.slice(2)];
        else if (arg.startsWith('-')) throw new Error(`git tag ${arg} is not supported in the in-page shell; use git tag [-l|--list] [-n<lines>] [<pattern>...], git tag [-f] [-a] [-m <message>] <name> [<commit>] or git tag -d <name>...`);
        else names.push(arg);
    }
    if (remove) {
        const out = [];
        let exitCode = 0;
        for (const name of names) {
            const oid = await isomorphic.resolveRef({ ...io(dir), ref: `refs/tags/${name}` }).catch(() => null);
            if (!oid) {
                out.push(`error: tag '${name}' not found.`);
                exitCode = 1;
                continue;
            }
            await isomorphic.deleteRef({ ...io(dir), ref: `refs/tags/${name}` });
            out.push(`Deleted tag '${name}' (was ${oid.slice(0, 7)})`);
        }
        return { output: out.join('\n'), exitCode };
    }
    if (list || names.length === 0) {
        const patterns = names.map(globOf);
        const tags = (await isomorphic.listTags(io(dir))).filter((name) => !patterns.length || patterns.some((pattern) => pattern.test(name))).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
        if (!lines) return tags.join('\n');
        const out = [];
        for (const name of tags) out.push(await tagLine(dir, name, lines));
        return out.join('\n');
    }
    if (names.length > 2) throw new Error('fatal: too many arguments');
    const [name, target = 'HEAD'] = names;
    if (!TAG_NAME.test(name)) throw new Error(`fatal: '${name}' is not a valid tag name.`);
    if (annotate && message === undefined) throw new Error('fatal: no tag message given: the in-page shell has no editor, so pass -m <message>');
    const ref = `refs/tags/${name}`;
    const was = await isomorphic.resolveRef({ ...io(dir), ref }).catch(() => null);
    if (was && !force) throw new Error(`fatal: tag '${name}' already exists`);
    const object = await revision(dir, target, false).catch(() => {
        throw new Error(`fatal: Failed to resolve '${target}' as a valid ref.`);
    });
    if (message === undefined) await isomorphic.tag({ ...io(dir), ref: name, object, force: true });
    else await isomorphic.annotatedTag({ ...io(dir), ref: name, object, message: cleanMessage(message), tagger: await authorOf(dir), force: true });
    const now = await isomorphic.resolveRef({ ...io(dir), ref });
    return was && was !== now ? `Updated tag '${name}' (was ${was.slice(0, 7)})` : '';
}

const STASH_LOG = '.git/logs/refs/stash';

const stashSlot = (given) => {
    if (given === undefined) return { index: 0, label: 'refs/stash@{0}' };
    const match = given.match(/^(?:stash@\{(\d+)\}|(\d+))$/);
    if (!match) throw new Error(`fatal: '${given}' is not a stash-like commit`);
    return match[1] === undefined ? { index: Number(match[2]), label: `refs/stash@{${match[2]}}` } : { index: Number(match[1]), label: given };
};

async function stashOids(dir) {
    const text = await fsp.readFile(`${dir}/${STASH_LOG}`, 'utf8').catch(() => '');
    return text.split('\n').filter((line) => /^[0-9a-f]{40} [0-9a-f]{40} /.test(line)).map((line) => line.split(' ')[1]).reverse();
}

async function withStashAuthor(dir, task) {
    const author = await authorOf(dir);
    const saved = {};
    for (const [path, value] of [['user.name', author.name], ['user.email', author.email]]) {
        saved[path] = await isomorphic.getConfig({ ...io(dir), path });
        if (saved[path] !== value) await isomorphic.setConfig({ ...io(dir), path, value });
    }
    try {
        return await task();
    } finally {
        for (const [path, value] of Object.entries(saved)) await isomorphic.setConfig({ ...io(dir), path, value });
    }
}

async function stashPush(dir, message) {
    const head = await isomorphic.resolveRef({ ...io(dir), ref: 'HEAD' }).catch(() => null);
    if (!head) throw new Error('fatal: you do not have the initial commit yet');
    if ((await statusRows(dir)).every((row) => cleanRow(row) || row[1] === 0)) return 'No local changes to save';
    const branch = (await isomorphic.currentBranch(io(dir))) ?? '(no branch)';
    const subject = (await isomorphic.readCommit({ ...io(dir), oid: head })).commit.message.split('\n')[0];
    const title = message === undefined ? `WIP on ${branch}: ${head.slice(0, 7)} ${subject}` : `On ${branch}: ${message}`;
    const before = await fsp.readFile(`${dir}/${STASH_LOG}`, 'utf8').catch(() => '');
    await withStashAuthor(dir, () => isomorphic.stash({ ...io(dir), op: 'push' }));
    const added = (await fsp.readFile(`${dir}/${STASH_LOG}`, 'utf8')).slice(before.length);
    await fsp.writeFile(`${dir}/${STASH_LOG}`, `${before}${added.slice(0, added.indexOf('\t') + 1)}${title}\n`);
    return `Saved working directory and index state ${title}`;
}

async function stashApply(dir, slot, drop) {
    const oids = await stashOids(dir);
    if (!oids.length) return { output: 'No stash entries found.', exitCode: 1 };
    if (slot.index >= oids.length) throw new Error(`fatal: log for '${slot.label.startsWith('refs/') ? 'refs/stash' : 'stash'}' only has ${oids.length} entries`);
    const oid = oids[slot.index];
    const { commit } = await isomorphic.readCommit({ ...io(dir), oid });
    const touched = (await treeChanges(dir, commit.parent[0], oid)).map(({ path }) => path);
    const dirty = new Set((await statusRows(dir)).filter((row) => !cleanRow(row)).map(([path]) => path));
    const blocked = touched.filter((path) => dirty.has(path));
    if (blocked.length) return { output: `error: Your local changes to the following files would be overwritten by merge:\n${blocked.map((path) => `\t${path}`).join('\n')}\nPlease commit your changes or stash them before you merge.\nAborting\n${await gitStatus(dir, [])}\nThe stash entry is kept in case you need it again.`, exitCode: 1 };
    await isomorphic.stash({ ...io(dir), op: 'apply', refIdx: slot.index });
    for (const [path, head, , stage] of await statusRows(dir)) if (head === 1 && stage !== 1) await isomorphic.resetIndex({ ...io(dir), filepath: path });
    const status = await gitStatus(dir, []);
    if (!drop) return status;
    await isomorphic.stash({ ...io(dir), op: 'drop', refIdx: slot.index });
    return `${status}\nDropped ${slot.label} (${oid})`;
}

async function gitStash(dir, args) {
    const [verb = 'push', ...rest] = args;
    const flags = rest.filter((arg) => arg.startsWith('-'));
    const plain = rest.filter((arg) => !arg.startsWith('-'));
    if (verb === 'push' || verb === 'save' || verb.startsWith('-')) {
        const given = verb.startsWith('-') ? args : rest;
        let message;
        for (let at = 0; at < given.length; at++) {
            const arg = given[at];
            if ((arg === '-m' || arg === '--message') && verb !== 'save') message = given[++at];
            else if (arg.startsWith('--message=')) message = arg.slice('--message='.length);
            else if (QUIET.has(arg)) continue;
            else if (verb === 'save' && !arg.startsWith('-')) message = given.slice(at).join(' ');
            else throw new Error(`git stash ${arg} is not supported in the in-page shell; git stash [push] [-m <message>] stashes tracked changes (no -u, -k, -p or paths), and list, show [-p], pop, apply, drop and clear take [stash@{<n>}]`);
            if (verb === 'save' && !arg.startsWith('-')) break;
        }
        return stashPush(dir, message);
    }
    if (verb === 'list') return (await isomorphic.stash({ ...io(dir), op: 'list' })).join('\n');
    if (verb === 'clear') return (await isomorphic.stash({ ...io(dir), op: 'clear' })) ?? '';
    const slot = stashSlot(plain[0]);
    if (verb === 'pop' || verb === 'apply') return stashApply(dir, slot, verb === 'pop');
    const oids = await stashOids(dir);
    if (!oids.length) return { output: 'No stash entries found.', exitCode: 1 };
    if (slot.index >= oids.length) throw new Error(`fatal: log for '${slot.label.startsWith('refs/') ? 'refs/stash' : 'stash'}' only has ${oids.length} entries`);
    const oid = oids[slot.index];
    if (verb === 'drop') {
        await isomorphic.stash({ ...io(dir), op: 'drop', refIdx: slot.index });
        return `Dropped ${slot.label} (${oid})`;
    }
    if (verb === 'show') {
        const { commit } = await isomorphic.readCommit({ ...io(dir), oid });
        return gitDiff(dir, [...(flags.includes('-p') || flags.includes('--patch') ? [] : ['--stat']), commit.parent[0], oid], dir);
    }
    throw new Error(`git stash ${verb} is not supported in the in-page shell; git stash [push] [-m <message>] stashes tracked changes (no -u, -k, -p or paths), and list, show [-p], pop, apply, drop and clear take [stash@{<n>}]`);
}

const blankAfter = (result) => (typeof result === 'string' && result.endsWith('\n') ? { output: result, exitCode: 0, blankAfter: true } : result);

async function gitMain(argv, dir, cwd = dir, config = {}) {
    overrides = config;
    const [sub, ...rest] = argv;
    const tasks = {
        '--version': () => `git version ${isomorphic.version()} (in-page, isomorphic-git)`,
        init: () => gitInit(dir, rest),
        status: () => gitStatus(dir, rest).then(blankAfter),
        log: () => gitLog(dir, rest),
        diff: () => gitDiff(dir, rest, cwd),
        show: () => gitShow(dir, rest),
        'ls-files': () => gitLsFiles(dir, rest),
        config: () => gitConfig(dir, rest),
        add: () => gitAdd(dir, rest),
        commit: () => gitCommit(dir, rest),
        reset: () => gitReset(dir, rest, cwd),
        restore: () => gitRestore(dir, rest, cwd),
        rm: () => gitRm(dir, rest),
        branch: () => gitBranch(dir, rest),
        merge: () => gitMerge(dir, rest),
        blame: () => gitBlame(dir, rest, cwd),
        'rev-parse': () => gitRevParse(dir, rest, cwd),
        'symbolic-ref': () => gitSymbolicRef(dir, rest),
        checkout: () => gitCheckout(dir, rest, 'checkout', '-b', cwd),
        switch: () => gitCheckout(dir, rest, 'switch', '-c'),
        tag: () => gitTag(dir, rest),
        stash: () => gitStash(dir, rest).then(blankAfter),
    };
    const task = tasks[sub];
    if (!task) throw new Error(`git ${sub ?? ''}: the in-page shell supports init, status, log, show, ls-files, rev-parse, symbolic-ref HEAD, diff, add, commit, config, reset, restore --staged, rm --cached, tag, stash, blame, and local branch, checkout, switch and merge; push, fetch and pull are not supported in the in-page shell`);
    return task();
}
