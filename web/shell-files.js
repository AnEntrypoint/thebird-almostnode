import { posix } from 'gm-lib';
import { page } from './page-link.js';
import { attended } from './tty.js';
import { zipEntries } from './shell-archive.js';
import { exportSandbox, importSandbox } from './sandbox-archive.js';
import { Buffer } from './shims/buffer.js';
import { attachFolder, detachFolder, existsSync, flushFs, folderHandle, listFolders, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, syncFolders, writeFileSync } from './shims/fs.js';

const WORKSPACE = '/workspace';
const NO_PERSON = 'this opens a dialog that a person at a thebird terminal has to answer, and this shell has none. Ask the user to run the command in the thebird Terminal themselves (or to drag the files onto it).';
const NO_PICKER = 'this browser cannot open a folder from your computer: that needs the File System Access API, which Chrome and Edge have. Drag files or folders onto the terminal, or use `upload` (`upload -d` for a folder), instead.';
const FOLDER_USAGE = 'usage: folder [list]              the folders connected from your computer\n       folder open [NAME]          choose a folder on your computer; it appears at /workspace/NAME\n       folder close NAME           disconnect it; the files stay on your computer\n       folder reconnect NAME       ask for permission again after a reload\n       folder sync                 read changes made outside the page now (every command does this)\n';
const SANDBOX_USAGE = 'usage: sandbox export [--with-opencode] [FILE]    save every file of this sandbox as one .tar.gz (a download without FILE)\n       sandbox import --yes [FILE]               replace this sandbox with such an export (asks for the file without FILE)\nSettings and API keys are never exported. --with-opencode adds opencode\'s history, which holds keys saved by `opencode auth login`.\n';

const nobody = async () => {
  throw new Error(NO_PERSON);
};
const alreadyAllowed = async ({ handle }) => (!handle.queryPermission || (await handle.queryPermission({ mode: 'readwrite' })) === 'granted' ? 'granted' : nobody());
const UNATTENDED = { pickFiles: nobody, pickFolder: nobody, askFolderPermission: alreadyAllowed, saveFile: (file) => page.saveFile(file) };

export const dialogs = (env) => ({ ui: attended(env) ? page : UNATTENDED });

const done = (stdout = '', stderr = '', exitCode = 0) => ({ stdout, stderr, exitCode });
const usage = (text, code = 2) => (code ? done('', text, code) : done(text));

const sizeText = (bytes) => (bytes < 1024 ? `${bytes} B` : bytes < 1048576 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1048576).toFixed(1)} MB`);
const counted = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;

export const receiveFiles = async (directory, entries) => {
  let files = 0;
  let replaced = 0;
  let bytes = 0;
  const names = new Set();
  const errors = [];
  for (const entry of entries) {
    const parts = entry.path.split('/').filter((part) => part && part !== '.');
    if (!parts.length || parts.includes('..')) {
      errors.push(`${entry.path}: not a usable name`);
      continue;
    }
    const target = posix.join(directory, ...parts);
    try {
      if (entry.directory) mkdirSync(target, { recursive: true });
      else {
        mkdirSync(posix.dirname(target), { recursive: true });
        const data = Buffer.from(await entry.file.arrayBuffer());
        const held = existsSync(target);
        writeFileSync(target, data);
        files++;
        bytes += data.length;
        if (held) replaced++;
      }
      names.add(parts.length > 1 || entry.directory ? `${parts[0]}/` : parts[0]);
    } catch (error) {
      errors.push(`${target}: ${error.message}`);
    }
  }
  const shown = [...names].slice(0, 8).join(' ') + (names.size > 8 ? ' …' : '');
  const text = `uploaded ${counted(files, 'file')} (${sizeText(bytes)}) to ${directory}${shown ? `: ${shown}` : ''}${replaced ? ` (${replaced} replaced)` : ''}\n`;
  return { files, errors, text: text + errors.map((error) => `upload: ${error}\n`).join('') };
};

const uploaded = async (directory, entries) => {
  const result = await receiveFiles(directory, entries);
  await flushFs();
  return done(result.text, '', result.errors.length ? 1 : 0);
};

export const uploadCommand = async (argv, { cwd = WORKSPACE, signal } = {}, { ui = page } = {}) => {
  const folder = argv.includes('-d');
  const rest = argv.filter((arg) => arg !== '-d');
  if (rest.some((arg) => arg.startsWith('-')) || rest.length > 1) return usage('usage: upload [-d] [DIR]    choose files (-d: a folder) on your computer and put them in DIR or here\n', rest.includes('--help') ? 0 : 2);
  const directory = posix.resolve(cwd, rest[0] ?? '.');
  if (!(existsSync(directory) && statSync(directory).isDirectory())) return done('', `upload: ${rest[0]}: not a directory\n`, 1);
  const entries = await ui.pickFiles({ folder }, ...(signal ? [signal] : []));
  if (!entries) return done('', 'upload: cancelled\n', 1);
  if (!entries.length) return done('', 'upload: nothing was chosen\n', 1);
  return uploaded(directory, entries);
};

const collect = (path, name, seen, out, problems) => {
  let info;
  try {
    info = statSync(path);
  } catch (error) {
    problems.push(`${path}: ${error.code === 'ENOENT' ? 'No such file or directory' : error.message}`);
    return;
  }
  const common = { mode: info.mode & 0o7777, mtime: info.mtime };
  if (!info.isDirectory()) {
    out.push({ ...common, name, type: 'file', data: new Uint8Array(readFileSync(path)) });
    return;
  }
  const real = realpathSync(path);
  if (name) out.push({ ...common, name: `${name}/`, type: 'directory' });
  if (seen.has(real)) return;
  for (const child of [...readdirSync(path)].sort()) collect(posix.join(path, child), name ? `${name}/${child}` : child, new Set([...seen, real]), out, problems);
};

export const downloadCommand = async (argv, { cwd = WORKSPACE } = {}, { ui = page } = {}) => {
  const operands = [...argv];
  const at = operands.indexOf('-o');
  const chosen = at === -1 ? null : operands.splice(at, 2)[1];
  const help = operands.includes('--help');
  if (help || !operands.length || chosen === undefined) return usage('usage: download FILE|DIR... [-o NAME]    save to your computer; a folder or several names arrive as one .zip\n', help ? 0 : 2);
  const paths = operands.map((operand) => posix.resolve(cwd, operand));
  const problems = [];
  const single = paths.length === 1 && existsSync(paths[0]) && !statSync(paths[0]).isDirectory();
  let bytes;
  let name;
  if (single && !chosen?.endsWith('.zip')) {
    bytes = new Uint8Array(readFileSync(paths[0]));
    name = chosen ?? posix.basename(paths[0]);
  } else {
    const entries = [];
    for (const path of paths) collect(path, posix.basename(path), new Set(), entries, problems);
    if (!entries.length) return done('', problems.map((problem) => `download: ${problem}\n`).join('') || 'download: nothing to save\n', 1);
    bytes = zipEntries(entries);
    name = chosen ?? `${paths.length === 1 ? posix.basename(paths[0]) || 'sandbox' : 'download'}.zip`;
    if (!name.includes('.')) name = `${name}.zip`;
  }
  await ui.saveFile({ name, bytes });
  return done(`downloading ${name} (${sizeText(bytes.length)})\n`, problems.map((problem) => `download: ${problem}\n`).join(''), problems.length ? 1 : 0);
};

const connected = (picked, result) => `connected "${picked}" at ${result.path}: ${counted(result.files, 'file')}; changes there are written to your computer\n${result.skipped.map((line) => `folder: could not read ${line}\n`).join('')}`;

export const connectPicked = async ({ handle, name }) => {
  const base = (name || 'folder').replaceAll('/', '-');
  for (let number = 1; ; number++) {
    try {
      const result = await attachFolder(posix.join(WORKSPACE, number === 1 ? base : `${base}-${number}`), handle);
      return { path: result.path, text: connected(base, result) };
    } catch (error) {
      if (number >= 20 || (error.code !== 'EEXIST' && error.code !== 'EBUSY')) throw error;
    }
  }
};

const findFolder = (cwd, name) => {
  const known = listFolders().map((folder) => folder.path);
  return [posix.resolve(cwd, name), posix.resolve(WORKSPACE, name)].find((path) => known.includes(path)) ?? posix.resolve(WORKSPACE, name);
};

const listText = () => {
  const folders = listFolders();
  if (!folders.length) return 'no folder is connected; `folder open` connects one from your computer\n';
  return folders.map((folder) => (folder.connected ? `${folder.path}  connected\n` : `${folder.path}  not connected: ${folder.reason} (folder reconnect ${posix.basename(folder.path)})\n`)).join('');
};

export const folderCommand = async (argv, { cwd = WORKSPACE, signal } = {}, { ui = page } = {}) => {
  const [verb = 'list', name, ...rest] = argv;
  const passed = signal ? [signal] : [];
  if (verb === '--help' || verb === 'help') return usage(FOLDER_USAGE, 0);
  if (rest.length) return usage(FOLDER_USAGE);
  if (verb === 'list') return done(listText());
  if (verb === 'sync') {
    await syncFolders();
    return done();
  }
  if (verb === 'open') {
    const picked = await ui.pickFolder({}, ...passed);
    if (picked?.unsupported) return done('', `folder: ${NO_PICKER}\n`, 1);
    if (!picked) return done('', 'folder: cancelled\n', 1);
    if (name === undefined) return done((await connectPicked(picked)).text);
    return done(connected(picked.name || name, await attachFolder(posix.resolve(WORKSPACE, name), picked.handle)));
  }
  if ((verb !== 'close' && verb !== 'reconnect') || name === undefined) return usage(FOLDER_USAGE);
  const path = findFolder(cwd, name);
  const handle = folderHandle(path);
  if (!handle) return done('', `folder: ${name}: no folder is connected there\n`, 1);
  if (verb === 'close') {
    await detachFolder(path);
    return done(`disconnected ${path}; its files are still on your computer\n`);
  }
  if (listFolders().some((folder) => folder.path === path && folder.connected)) return done(`${path} is already connected\n`);
  const permission = await ui.askFolderPermission({ handle, name: handle.name || posix.basename(path) }, ...passed);
  if (permission !== 'granted') return done('', 'folder: permission was not given\n', 1);
  return done(connected(handle.name || posix.basename(path), await attachFolder(path, handle)));
};

export const exportedText = (result, where) => `exported ${counted(result.files, 'file')} (${sizeText(result.bytes.length)}) to ${where}${result.parts.includes('opencode') ? '; it includes opencode\'s history and any key saved there' : ''}${result.skipped.length ? `; connected folders were left out: ${result.skipped.join(' ')}` : ''}\n`;

export const sandboxCommand = async (argv, { cwd = WORKSPACE, signal } = {}, { ui = page } = {}) => {
  const [verb, ...rest] = argv;
  const flags = rest.filter((arg) => arg.startsWith('-'));
  const [file, ...extra] = rest.filter((arg) => !arg.startsWith('-'));
  const known = { export: ['--with-opencode'], import: ['--yes'] };
  if (verb === '--help' || verb === 'help' || flags.includes('--help')) return usage(SANDBOX_USAGE, 0);
  if (!known[verb] || extra.length || flags.some((flag) => !known[verb].includes(flag))) return usage(SANDBOX_USAGE);
  if (verb === 'export') {
    const result = await exportSandbox({ withOpencode: flags.includes('--with-opencode') });
    if (file !== undefined) {
      writeFileSync(posix.resolve(cwd, file), Buffer.from(result.bytes));
      await flushFs();
      return done(exportedText(result, file));
    }
    await ui.saveFile({ name: result.name, bytes: result.bytes });
    return done(exportedText(result, `the download ${result.name}`));
  }
  if (!flags.includes('--yes')) return done('', 'sandbox: import replaces every file of this sandbox; run `sandbox import --yes` to go ahead\n', 1);
  let bytes;
  if (file !== undefined) {
    const path = posix.resolve(cwd, file);
    if (!existsSync(path)) return done('', `sandbox: ${file}: No such file or directory\n`, 1);
    bytes = new Uint8Array(readFileSync(path));
  } else {
    const entries = await ui.pickFiles({ folder: false }, ...(signal ? [signal] : []));
    if (!entries?.length) return done('', 'sandbox: cancelled\n', 1);
    bytes = new Uint8Array(await entries[0].file.arrayBuffer());
  }
  const result = await importSandbox(bytes);
  return done(`restored ${counted(result.files, 'file')} from the export of ${result.created}; reload the page so everything reads the restored state\n`);
};
