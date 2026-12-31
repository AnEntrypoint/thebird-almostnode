import { execFileSync, fork } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { FREEFALL } from '../../web/freefall-pin.js';

const root = fileURLToPath(new URL('../..', import.meta.url));
const shim = join(root, 'scripts', 'freefall', 'upstream-shim');
const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    jobs: { type: 'string', default: String(Math.min(4, availableParallelism())) },
    timeout: { type: 'string', default: '60' },
    only: { type: 'string', multiple: true, default: [] },
    report: { type: 'string' },
    keep: { type: 'boolean', default: false },
    verbose: { type: 'boolean', default: false },
  },
});
const timeout = Number(options.timeout);
const workspace = realpathSync(mkdtempSync(join(tmpdir(), 'thebird-freefall-upstream-')));

const fetchPinned = () => {
  const source = join(workspace, 'source');
  mkdirSync(source);
  const git = (...args) => execFileSync('git', args, { cwd: source, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });
  git('init', '-q');
  git('fetch', '-q', '--depth', '1', FREEFALL.repo, FREEFALL.commit);
  git('-c', 'advice.detachedHead=false', 'checkout', '-q', 'FETCH_HEAD');
  const head = git('rev-parse', 'HEAD').trim();
  if (head !== FREEFALL.commit) throw new Error(`fetched ${head}, not the pinned commit ${FREEFALL.commit}`);
  return source;
};

const python = (script, ...args) => execFileSync('python3', ['-I', '-B', script, ...args], { stdio: ['ignore', options.verbose ? 'inherit' : 'pipe', options.verbose ? 'inherit' : 'pipe'] });

const build = (source) => {
  const tree = join(workspace, 'build', 'web', 'freefall');
  mkdirSync(tree, { recursive: true });
  writeFileSync(join(workspace, 'build', 'package.json'), '{"type":"module"}\n');
  symlinkSync(join(root, 'web', 'freefall', 'py'), join(tree, 'py'));
  symlinkSync(join(root, 'web', 'freefall', 'override'), join(tree, 'override'));
  symlinkSync(shim, join(tree, 'shim'));
  python(join(root, 'scripts', 'freefall', 'translate.py'), source, join(tree, 'app'));
  writeFileSync(join(tree, 'app', 'PIN.json'), `${JSON.stringify({ commit: FREEFALL.commit })}\n`);
  python(join(shim, 'translate_tests.py'), source, tree);
  return tree;
};

const runFile = (tree, source, file, record) =>
  new Promise((done) => {
    const skip = [];
    let collected = null;
    const spawn = () => {
      let current = null;
      let finished = false;
      let fatal = '';
      let said = '';
      let timer;
      const env = { PATH: process.env.PATH, FREEFALL_UPSTREAM: JSON.stringify({ tree, source, file, timeout, scratch: join(workspace, 'scratch'), skip }) };
      const child = fork(join(shim, 'worker.mjs'), [], { env, execArgv: ['--stack-size=4000'], stdio: ['ignore', 'pipe', 'pipe', 'ipc'], serialization: 'advanced' });
      for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => (said = (said + chunk).slice(-4000)));
      const watch = (seconds) => {
        clearTimeout(timer);
        timer = setTimeout(() => child.kill('SIGKILL'), seconds * 1000);
      };
      watch(timeout * 3);
      child.on('message', (message) => {
        if (message.type === 'collected') {
          collected = message.ids;
          watch(timeout * 3);
        } else if (message.type === 'start') {
          current = message.id;
          watch(message.timeout + 10);
        } else if (message.type === 'result') {
          current = null;
          skip.push(message.id);
          record(file, message);
          watch(timeout * 3);
        } else if (message.type === 'fatal') fatal = message.message;
        else if (message.type === 'done') finished = true;
      });
      child.on('exit', (code, signal) => {
        clearTimeout(timer);
        if (finished) return done();
        if (current !== null) {
          skip.push(current);
          record(file, { id: current, status: 'timeout', message: signal ? 'the test never returned (killed)' : `the process ended with ${code}`, output: said.slice(-1200) });
          return spawn();
        }
        if (collected && collected.every((id) => skip.includes(id))) return done();
        if (collected && skip.length && code === 3) return spawn();
        const ids = collected?.filter((id) => !skip.includes(id)) ?? [`tests/${file}.py`];
        for (const id of ids) record(file, { id, status: 'failed', kind: 'Crash', message: `the runner process ended with ${signal ?? code}: ${(fatal || said).slice(-1500)}` });
        done();
      });
    };
    spawn();
  });

const firstLine = (text) => String(text ?? '').split('\n')[0].slice(0, 160);
const grouped = (items, key) => {
  const out = new Map();
  for (const item of items) out.set(key(item), [...(out.get(key(item)) ?? []), item]);
  return [...out].sort((a, b) => b[1].length - a[1].length);
};

const main = async () => {
  const started = Date.now();
  const source = positionals[0] ? resolve(positionals[0]) : fetchPinned();
  mkdirSync(join(workspace, 'scratch'), { recursive: true });
  const tree = build(source);
  const manifest = JSON.parse(readFileSync(join(tree, 'manifest.json'), 'utf8'));
  const files = Object.keys(manifest.files).filter((file) => !options.only.length || options.only.some((part) => file.includes(part)));
  const results = [];
  const record = (file, message) => {
    const { type, kind, ...rest } = message;
    const result = { file, ...rest, ...(kind ? { error: kind } : {}) };
    results.push(result);
    if (options.verbose && message.status !== 'passed') console.log(`${message.status.toUpperCase()} ${message.id} ${firstLine(message.message)}`);
  };
  const queue = [...files];
  await Promise.all(
    Array.from({ length: Number(options.jobs) }, async () => {
      while (queue.length) await runFile(tree, source, queue.shift(), record);
    }),
  );

  const by = (status) => results.filter((r) => r.status === status);
  const counts = Object.fromEntries(['passed', 'failed', 'timeout', 'skipped', 'notrun'].map((status) => [status, by(status).length]));
  const report = {
    commit: FREEFALL.commit,
    seconds: Math.round((Date.now() - started) / 1000),
    files: files.length,
    filesFullyPassing: files.filter((file) => results.filter((r) => r.file === file).every((r) => r.status === 'passed' || r.status === 'skipped')).length,
    tests: results.length,
    ...counts,
    extraModules: manifest.extras.map(([name]) => name),
    untranslatable: { ...manifest.errors, ...manifest.extraErrors },
    results: results.filter((r) => r.status !== 'passed').sort((a, b) => a.id.localeCompare(b.id)),
  };
  if (options.report) writeFileSync(resolve(options.report), `${JSON.stringify(report, null, 1)}\n`);

  const print = (title, items, key) => {
    if (!items.length) return;
    console.log(`\n${title}`);
    for (const [cause, group] of grouped(items, key)) console.log(`  ${String(group.length).padStart(5)}  ${cause}\n         e.g. ${group[0].id}`);
  };
  print('Failed', by('failed'), (r) => `${r.error ?? ''}: ${firstLine(r.message)}`);
  print('Timed out', by('timeout'), (r) => firstLine(r.message));
  print('Not run', by('notrun'), (r) => firstLine(r.message));
  print('Skipped by upstream markers', by('skipped'), (r) => firstLine(r.message));
  console.log(`\n${report.files} files, ${report.tests} tests: ${counts.passed} passed, ${counts.failed} failed, ${counts.timeout} timed out, ${counts.skipped} skipped, ${counts.notrun} not run (${report.seconds}s)`);
  process.exitCode = counts.failed || counts.timeout ? 1 : 0;
};

try {
  await main();
} finally {
  if (options.keep) console.log(`kept ${workspace}`);
  else rmSync(workspace, { recursive: true, force: true });
}
