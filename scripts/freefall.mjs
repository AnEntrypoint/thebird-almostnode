#!/usr/bin/env node
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readFileSync, readlinkSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join, sep } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { resolveProvider } from 'gm-lib';
import { loadNodeSettings } from 'gm-lib/node';
import { createFreefall, FREEFALL_PORT, freefallArgs, freefallPlanner } from 'gm-lib/node/freefall';
import { buildSite, siteProblem } from '../src/web-host-manager.js';
import { DEFAULT_PORT, DEFAULT_ROOT, resolveSiteRoot, startWebHost } from '../src/web-host.js';
import { EDITS, FREEFALL } from './freefall-pin.mjs';

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROOM = { FREEFALL_MAX_TOKENS: '8000', FREEFALL_MAX_TURNS: '25' };
const USAGE = `usage: node scripts/freefall.mjs [start|install] [--private APP] [--yes] [--port N]

  start (the default)  install Freefall if needed, run it, and serve thebird with the desktop on
  install              only install or check Freefall
  --private APP        Linux: act on this one program (background mode); without it nothing is pressed or typed (dry run)
  --yes                Linux: pass Freefall's own --yes, accepting who receives the screen without being asked
  --port N             the port of thebird's address (default ${DEFAULT_PORT})

FREEFALL_PORT moves Freefall's port from ${FREEFALL_PORT}.`;

export const dataDir = (env = process.env, home = homedir()) => join(env.XDG_DATA_HOME || join(home, '.local', 'share'), 'thebird-freefall');

export const installName = () => `${FREEFALL.version}-${FREEFALL.commit.slice(0, 12)}-${createHash('sha256').update(JSON.stringify(EDITS)).digest('hex').slice(0, 8)}`;

export const applyEdits = (root, edits = EDITS) => {
  for (const { file, find, replace } of edits) {
    const path = join(root, file);
    const text = readFileSync(path, 'utf8');
    const found = text.split(find).length - 1;
    if (found !== 1) throw new Error(`${file}: the pinned Freefall source no longer matches an edit in scripts/freefall-pin.mjs (found ${found} times, wanted 1)`);
    writeFileSync(path, text.replace(find, () => replace));
  }
};

export const clientArgs = ({ port, app, yes }) => ['--brain', `ws://127.0.0.1:${port}/v1/session`, '--stay', ...(app ? ['--mode', 'background', '--private', app] : []), ...(yes ? ['--yes'] : [])];

export const manualSteps = (platform) => {
  const download = FREEFALL.downloads[platform];
  if (!download) return `Freefall has no build for ${platform}.`;
  const page = `${FREEFALL.repo}/releases/tag/v${FREEFALL.version}`;
  const check = platform === 'darwin' ? `shasum -a 256 ${download.file}` : `(Get-FileHash ${download.file} -Algorithm SHA256).Hash`;
  const rest = platform === 'darwin'
    ? 'Install the app, open it once, grant Screen Recording and Accessibility, and leave it open.'
    : 'The Windows preview connects only while it runs a task you type into it, so desktop observe and act cannot use it yet.';
  return `This script installs Freefall on Linux only. By hand:\n  1. download ${download.file} from ${page}\n  2. check it: ${check}\n     it must print ${download.sha256}\n  3. ${rest}`;
};

const answers = (command, args) => spawnSync(command, args, { encoding: 'utf8' });
const has = (command, args = ['--version']) => answers(command, args).status === 0;

const tools = (env) => {
  const uv = has('uv');
  const cargo = answers('cargo', ['--version']).stdout?.match(/^cargo (\d+)\.(\d+)/);
  const missing = [
    !has('git') && 'git (sudo apt install git)',
    !has('cc') && 'a C compiler (sudo apt install build-essential)',
    !(cargo && (Number(cargo[1]) > 1 || Number(cargo[2]) >= 85)) && 'Rust 1.85 or newer (https://rustup.rs)',
    !uv && !has('python3', ['-c', 'import sys, venv, ensurepip; sys.exit(sys.version_info < (3, 11))']) && 'Python 3.11 or newer with venv (sudo apt install python3 python3-venv), or uv (https://docs.astral.sh/uv/)',
  ].filter(Boolean);
  if (missing.length) throw new Error(`Freefall cannot be installed until this computer has:\n  - ${missing.join('\n  - ')}`);
  const pipewire = has('pkg-config', ['--exists', 'libpipewire-0.3']) && has('clang');
  const wayland = Boolean(env.WAYLAND_DISPLAY) || env.XDG_SESSION_TYPE === 'wayland';
  if (wayland && !pipewire) throw new Error('Freefall needs PipeWire to see a Wayland screen. Install its build files, then run this again: sudo apt install libpipewire-0.3-dev libclang-dev clang pkg-config');
  return { uv, pipewire, wayland };
};

const link = (path, target, owned, log) => {
  let current;
  try {
    current = readlinkSync(path);
  } catch (error) {
    if (error.code !== 'ENOENT') return log(`kept ${path}: it is not a link this script made`);
  }
  if (current !== undefined && !current.startsWith(owned + sep)) return log(`kept ${path}: it points to ${current}`);
  if (current !== undefined) unlinkSync(path);
  mkdirSync(dirname(path), { recursive: true });
  symlinkSync(target, path);
};

export const install = ({ env = process.env, home = homedir(), log = console.log } = {}) => {
  const owned = dataDir(env, home);
  const dir = join(owned, installName());
  const stamp = join(dir, 'installed.json');
  const source = join(dir, 'src');
  const made = { dir, brain: join(dir, 'venv', 'bin', 'freefall'), client: join(dir, 'bin', 'freefall-linux') };
  const wayland = Boolean(env.WAYLAND_DISPLAY) || env.XDG_SESSION_TYPE === 'wayland';
  const before = existsSync(stamp) ? JSON.parse(readFileSync(stamp, 'utf8')) : null;
  const links = () => {
    link(join(home, '.local', 'bin', 'freefall'), made.brain, owned, log);
    link(join(home, '.local', 'bin', 'freefall-linux'), made.client, owned, log);
    if (!(env.PATH ?? '').split(delimiter).includes(join(home, '.local', 'bin'))) log(`add ${join(home, '.local', 'bin')} to your PATH so gm can start Freefall by itself`);
  };
  if (before && (before.pipewire || !wayland) && existsSync(made.brain) && existsSync(made.client)) {
    links();
    log(`Freefall ${FREEFALL.version} (${FREEFALL.commit.slice(0, 12)}) is installed in ${dir}`);
    return made;
  }
  const { uv, pipewire } = tools(env);
  const run = (command, args, options) => execFileSync(command, args, { stdio: ['ignore', 'inherit', 'inherit'], ...options });
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(source, { recursive: true });
  log(`fetching Freefall ${FREEFALL.version} at ${FREEFALL.commit}`);
  run('git', ['init', '-q'], { cwd: source });
  run('git', ['fetch', '-q', '--depth', '1', FREEFALL.repo, FREEFALL.commit], { cwd: source });
  run('git', ['-c', 'advice.detachedHead=false', 'checkout', '-q', 'FETCH_HEAD'], { cwd: source });
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: source, encoding: 'utf8' }).trim();
  if (head !== FREEFALL.commit) throw new Error(`fetched ${head}, not the pinned commit ${FREEFALL.commit}`);
  applyEdits(source);
  log('installing the brain (Python, every package checked against its hash)');
  const venv = join(dir, 'venv');
  const python = join(venv, 'bin', 'python');
  if (uv) run('uv', ['venv', '-q', '--python', '>=3.11', venv]);
  else run('python3', ['-m', 'venv', venv]);
  const pip = (args) => (uv ? run('uv', ['pip', 'install', '-q', '--python', python, ...args]) : run(python, ['-m', 'pip', 'install', '-q', ...args]));
  pip(['--require-hashes', '-r', join(source, 'scripts', 'brain-lock.txt')]);
  pip(['--no-deps', '--no-build-isolation', source]);
  log(`building the Linux client (Rust, a few minutes)${pipewire ? '' : ', without Wayland capture'}`);
  const target = join(dir, 'target');
  run('cargo', ['build', '--release', '--locked', '--manifest-path', join(source, 'clients', 'Cargo.toml'), '-p', 'freefall-linux', '--target-dir', target, ...(pipewire ? ['--features', 'freefall-linux/pipewire'] : [])]);
  mkdirSync(join(dir, 'bin'));
  copyFileSync(join(target, 'release', 'freefall-linux'), made.client);
  rmSync(target, { recursive: true, force: true });
  writeFileSync(stamp, `${JSON.stringify({ version: FREEFALL.version, commit: FREEFALL.commit, pipewire }, null, 2)}\n`);
  links();
  log(`Freefall ${FREEFALL.version} installed in ${dir}`);
  return made;
};

export const probeFreefall = async ({ port, home = homedir() }) => {
  try {
    await createFreefall({ home, port, clientMs: 0 })('tasks');
    return 'connected';
  } catch (error) {
    if (/is not running/.test(error.message)) return 'absent';
    if (/no app is connected/.test(error.message)) return 'offline';
    throw error;
  }
};

const planner = () => {
  const { desktopModel, apiKey, ...provider } = loadNodeSettings();
  const model = desktopModel || provider.model;
  return model === 'auto' ? null : freefallPlanner(resolveProvider({ ...provider, model }), apiKey);
};

const ended = (child) => child.exitCode !== null || child.signalCode !== null;

const runFreefall = async ({ made, port, app, yes, children }) => {
  const state = await probeFreefall({ port });
  if (state === 'connected') return console.log('Freefall is already running with a client connected');
  const env = { ...process.env };
  delete env.FREEFALL_OWNER_TOKEN;
  delete env.FREEFALL_OWNER_BRAIN;
  const owner = {};
  if (state === 'absent') {
    const plan = planner();
    const token = randomBytes(32).toString('hex');
    const logFile = join(homedir(), '.gm', `freefall-${port}.log`);
    mkdirSync(dirname(logFile), { recursive: true });
    const output = openSync(logFile, 'w', 0o600);
    const brain = spawn(made.brain, freefallArgs({ port, planner: plan?.spec }), { env: { ...(plan && ROOM), ...env, ...plan?.env, FREEFALL_OWNER_TOKEN: token }, stdio: ['ignore', output, output] });
    closeSync(output);
    children.push(brain);
    while ((await probeFreefall({ port })) === 'absent') {
      if (ended(brain)) throw new Error(`Freefall's brain did not start; see ${logFile}:\n${readFileSync(logFile, 'utf8').trim().split('\n').slice(-5).join('\n')}`);
      await sleep(250);
    }
    console.log(`Freefall's brain is listening on 127.0.0.1:${port} (log: ${logFile})`);
    Object.assign(owner, { FREEFALL_OWNER_TOKEN: token, FREEFALL_OWNER_BRAIN: `ws://127.0.0.1:${port}/v1/session` });
  }
  const client = spawn(made.client, clientArgs({ port, app, yes }), { env: { ...env, ...owner }, stdio: 'inherit' });
  children.push(client);
  const failed = new Promise((resolve, reject) => client.once('error', reject));
  while ((await Promise.race([probeFreefall({ port }), failed])) !== 'connected') {
    if (ended(client)) throw new Error('Freefall\'s client ended before it connected; its own message is above');
    await sleep(250);
  }
  client.once('exit', () => console.log('\nFreefall\'s client has stopped, so the agent cannot see or use the screen. To connect it again, press Ctrl+C and run this command again.'));
};

export const start = async ({ app, yes = false, webPort = DEFAULT_PORT } = {}) => {
  const port = Number(process.env.FREEFALL_PORT || FREEFALL_PORT);
  const children = [];
  const stopChildren = () => {
    for (const child of [...children].reverse()) if (!ended(child)) child.kill('SIGTERM');
  };
  process.on('exit', stopChildren);
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(0));
  if (process.platform === 'linux') {
    const made = install();
    await runFreefall({ made, port, app, yes, children });
  } else if ((await probeFreefall({ port })) !== 'connected') console.log(manualSteps(process.platform));
  const problem = await siteProblem(projectRoot, resolveSiteRoot(DEFAULT_ROOT, projectRoot));
  if (problem) {
    console.log(`building the site (${problem})`);
    await buildSite(projectRoot);
  }
  const server = await startWebHost({ port: webPort, projectRoot, cwd: projectRoot, desktop: true });
  console.log(`\nthebird with the desktop: ${server.url}`);
  if (process.platform === 'linux') console.log(app ? `Freefall acts on ${app} only (background mode)` : 'Freefall only looks (dry run). To let it act on one program, run again with --private PROGRAM');
  console.log('Ctrl+C stops the host and the Freefall processes this command started.');
  return server;
};

export const parse = (argv) => {
  const options = { action: 'start' };
  const rest = [...argv];
  if (rest[0] === 'start' || rest[0] === 'install') options.action = rest.shift();
  while (rest.length) {
    const flag = rest.shift();
    const value = () => {
      if (!rest.length) throw new Error(`${flag} needs a value\n${USAGE}`);
      return rest.shift();
    };
    if (flag === '--private') options.app = value();
    else if (flag === '--yes') options.yes = true;
    else if (flag === '--port') options.webPort = Number(value());
    else if (flag === '--help' || flag === '-h') options.action = 'help';
    else throw new Error(`unknown argument ${flag}\n${USAGE}`);
  }
  return options;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const { action, ...options } = parse(process.argv.slice(2));
    if (action === 'help') console.log(USAGE);
    else if (action === 'install') {
      if (process.platform === 'linux') install();
      else console.log(manualSteps(process.platform));
    } else await start(options);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
