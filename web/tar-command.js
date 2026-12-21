import { existsSync, mkdirSync, readdirSync, readFileSync, setAttrSync, statSync, writeFileSync } from './shims/fs.js';
import { posix } from 'gm-lib';
import { gunzip, tarEntries } from './npm-tar.js';
import { tarOf } from './npm-pack.js';

const VALUED = new Set(['f', 'C']);
const OWNER = { uid: 1000, gid: 1000, uname: 'user', gname: 'user' };
const LETTERS = new Set(['c', 't', 'x', 'z', 'v', 'f', 'C', 'O', 'p', 'o', 'm']);
const LONG = { '--create': 'c', '--list': 't', '--extract': 'x', '--get': 'x', '--gzip': 'z', '--gunzip': 'z', '--verbose': 'v', '--file': 'f', '--directory': 'C', '--to-stdout': 'O', '--preserve-permissions': 'p', '--no-same-owner': 'o', '--touch': 'm' };
const USAGE = 'tar in the in-page shell takes -c, -t or -x with -f <archive>, and -z, -v, -C <dir>, -O and --strip-components=<n>';

const failure = (message) => ({ stdout: '', stderr: `tar: ${message}\nTry 'tar --help' or 'tar --usage' for more information.\n`, exitCode: 2 });

export const parseTarArgs = (argv) => {
  const options = { mode: null, gzip: false, verbose: false, file: null, directory: null, toStdout: false, strip: 0, names: [] };
  const apply = (letter, take) => {
    if (letter === 'c' || letter === 't' || letter === 'x') {
      if (options.mode && options.mode !== letter) throw new Error("You may not specify more than one '-Acdtrux', '--delete' or  '--test-label' option");
      options.mode = letter;
    } else if (letter === 'z') options.gzip = true;
    else if (letter === 'v') options.verbose = true;
    else if (letter === 'O') options.toStdout = true;
    else if (letter === 'f' || letter === 'C') {
      const value = take();
      if (value === undefined) throw new Error(`Option '${letter}' requires an argument.`);
      if (letter === 'f') options.file = value;
      else options.directory = value;
    }
  };
  for (let at = 0; at < argv.length; at++) {
    const arg = argv[at];
    if (at === 0 && !arg.startsWith('-')) {
      for (const letter of arg) {
        if (!LETTERS.has(letter)) throw new Error(`invalid option -- '${letter}'`);
        apply(letter, () => {
          const value = argv[at + 1];
          if (value === undefined) throw new Error(`Old option '${letter}' requires an argument.`);
          at += 1;
          return value;
        });
      }
    } else if (arg === '--') options.names.push(...argv.slice(at + 1)), (at = argv.length);
    else if (arg.startsWith('--')) {
      const [key, inline] = arg.split(/=(.*)/s);
      if (key === '--strip-components') {
        const value = inline ?? argv[++at];
        if (!/^\d+$/.test(value ?? '')) throw new Error(`Invalid number of elements: '${value}'`);
        options.strip = Number(value);
      } else if (LONG[key]) apply(LONG[key], () => inline ?? argv[++at]);
      else throw new Error(`unrecognized option '${arg}'; ${USAGE}`);
    } else if (arg.startsWith('-') && arg.length > 1) {
      for (let index = 1; index < arg.length; index++) {
        const letter = arg[index];
        if (!LETTERS.has(letter)) throw new Error(`invalid option -- '${letter}'`);
        if (VALUED.has(letter)) {
          const rest = arg.slice(index + 1);
          apply(letter, () => (rest ? rest : argv[++at]));
          break;
        }
        apply(letter, () => undefined);
      }
    } else options.names.push(arg);
  }
  return options;
};

const pad = (value) => String(value).padStart(2, '0');
const stamp = (seconds) => {
  const date = new Date(seconds * 1000);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const PERMS = (mode) => [6, 3, 0].map((shift) => `${mode >> shift & 4 ? 'r' : '-'}${mode >> shift & 2 ? 'w' : '-'}${mode >> shift & 1 ? 'x' : '-'}`).join('');
const KIND_MARK = { directory: 'd', symlink: 'l', link: 'h' };

const verboseLine = (entry) => {
  const owner = `${entry.uname || entry.uid}/${entry.gname || entry.gid}`;
  const size = String(entry.kind === 'file' ? entry.data.length : 0);
  const name = entry.kind === 'symlink' ? `${entry.path} -> ${entry.linkpath}` : entry.kind === 'link' ? `${entry.path} link to ${entry.linkpath}` : entry.path;
  return `${KIND_MARK[entry.kind] ?? '-'}${PERMS(entry.mode)} ${owner} ${size.padStart(Math.max(1, 18 - owner.length))} ${stamp(entry.mtime)} ${name}`;
};

const matcherOf = (names) => {
  const wanted = names.map((name) => name.replace(/\/+$/, ''));
  const seen = new Set();
  const matches = (path) => {
    const bare = path.replace(/\/+$/, '');
    const hit = wanted.find((name) => bare === name || bare.startsWith(`${name}/`));
    if (hit !== undefined) seen.add(hit);
    return !wanted.length || hit !== undefined;
  };
  return { matches, missing: () => wanted.filter((name) => !seen.has(name)) };
};

const finish = (stdout, errors) => (errors.length ? { stdout, stderr: `${errors.map((line) => `tar: ${line}\n`).join('')}tar: Exiting with failure status due to previous errors\n`, exitCode: 2 } : { stdout, stderr: '', exitCode: 0 });

const readArchive = async (path) => {
  const bytes = new Uint8Array(readFileSync(path));
  return [...tarEntries(bytes[0] === 0x1f && bytes[1] === 0x8b ? await gunzip(bytes) : bytes)];
};

const collect = (base, name, out) => {
  const path = posix.resolve(base, name);
  const info = statSync(path);
  const mtime = Math.floor(info.mtimeMs / 1000);
  if (info.isDirectory()) {
    out.push({ path: `${name.replace(/\/+$/, '')}/`, data: new Uint8Array(0), mode: info.mode & 0o7777, type: '5', mtime });
    for (const child of [...readdirSync(path)].sort()) collect(base, `${name.replace(/\/+$/, '')}/${child}`, out);
  } else out.push({ path: name, data: new Uint8Array(readFileSync(path)), mode: info.mode & 0o7777, mtime });
};

export async function tarCommand(argv, cwd) {
  let options;
  try {
    options = parseTarArgs(argv);
  } catch (error) {
    return failure(error.message);
  }
  if (!options.mode) return failure("You must specify one of the '-Acdtrux', '--delete' or '--test-label' options");
  if (!options.file || options.file === '-') return failure(`the in-page shell reads and writes archives only as files: pass -f <archive>; ${USAGE}`);
  const archive = posix.resolve(cwd, options.file);
  const base = options.directory ? posix.resolve(cwd, options.directory) : cwd;
  if (options.mode === 'c') {
    if (!options.names.length) return { stdout: '', stderr: 'tar: Cowardly refusing to create an empty archive\nTry \'tar --help\' or \'tar --usage\' for more information.\n', exitCode: 2 };
    const entries = [];
    const errors = [];
    for (const name of options.names) {
      if (!existsSync(posix.resolve(base, name))) errors.push(`${name}: Cannot stat: No such file or directory`);
      else collect(base, name, entries);
    }
    const tar = tarOf(entries, OWNER);
    const bytes = options.gzip ? new Uint8Array(await new Response(new Blob([tar]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()) : tar;
    writeFileSync(archive, bytes);
    return finish(options.verbose ? entries.map(({ path }) => `${path}\n`).join('') : '', errors);
  }
  if (!existsSync(archive)) {
    const who = options.gzip ? 'tar (child)' : 'tar';
    return { stdout: '', stderr: `${who}: ${options.file}: Cannot open: No such file or directory\n${who}: Error is not recoverable: exiting now\n${options.gzip ? 'tar: Child returned status 2\ntar: Error is not recoverable: exiting now\n' : ''}`, exitCode: 2 };
  }
  let entries;
  try {
    entries = await readArchive(archive);
  } catch {
    return { stdout: '', stderr: 'tar: This does not look like a tar archive\ntar: Exiting with failure status due to previous errors\n', exitCode: 2 };
  }
  const { matches, missing } = matcherOf(options.names);
  const chosen = entries.filter((entry) => matches(entry.path));
  const notFound = missing().map((name) => `${name}: Not found in archive`);
  if (options.mode === 't') return finish(chosen.map((entry) => `${options.verbose ? verboseLine(entry) : entry.path}\n`).join(''), notFound);
  if (options.toStdout) return finish(chosen.filter((entry) => entry.kind === 'file').map((entry) => new TextDecoder().decode(entry.data)).join(''), notFound);
  let stdout = '';
  const errors = [...notFound];
  for (const entry of chosen) {
    const parts = entry.path.split('/').filter((part) => part && part !== '.');
    if (parts.includes('..')) {
      errors.push(`${entry.path}: Member name contains '..'`);
      continue;
    }
    if (options.verbose) stdout += `${entry.path}\n`;
    if (parts.length <= options.strip) continue;
    const target = `${base}/${parts.slice(options.strip).join('/')}`;
    if (entry.kind === 'directory') mkdirSync(target, { recursive: true });
    else if (entry.kind === 'file') {
      mkdirSync(posix.dirname(target), { recursive: true });
      writeFileSync(target, entry.data);
      setAttrSync(target, true, 'mode', entry.mode & 0o7777);
      if (entry.mtime) setAttrSync(target, true, 'mtime', entry.mtime * 1000);
    } else errors.push(`${entry.path}: ${entry.kind} entries are not extracted in the in-page shell`);
  }
  return finish(stdout, errors);
}
