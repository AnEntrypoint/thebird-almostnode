import { lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, statSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { install } from './hooks.mjs';
import { clientStreams, unixWebsockets } from './unix.mjs';

const config = JSON.parse(process.env.FREEFALL_UPSTREAM);
const repo = fileURLToPath(new URL('../../..', import.meta.url));
const tree = realpathSync(config.tree);
const py = realpathSync(join(repo, 'web', 'freefall', 'py'));
const override = realpathSync(join(repo, 'web', 'freefall', 'override'));
install({
  translated: [join(tree, 'app') + '/', join(tree, 'tests') + '/'],
  files: { from: join(tree, 'app') + '/', to: join(config.source, 'src', 'freefall') + '/' },
  runtime: [py + '/', override + '/'],
  cycles: [[join(tree, 'app', 'audio', 'speech_worker.js'), join(tree, 'app', 'audio', 'local_speech.js')]],
});

const load = (path) => import(pathToFileURL(path).href);
const local = (name) => load(join(py, name));
const manifest = JSON.parse(readFileSync(join(tree, 'manifest.json'), 'utf8'));

const sys = await local('sys.js');
const vfs = await local('vfs.js');
const os = await local('os.js');
const host = await load(join(repo, 'src', 'freefall-node.js'));
const $ = await local('rt.js');
const asyncio = await local('asyncio.js');
const pathlib = await local('pathlib.js');
const logging = await local('logging.js');
const bridge = await load(join(tree, 'shim', 'bridge.js'));
for (const [name, names] of Object.entries(manifest.aliases)) bridge.fromImports.set(name, names);
for (const [name, origins] of Object.entries(manifest.lazy)) bridge.lazyPackages.set(name, origins);
for (const name of ['asyncio', 'httpx', 'json', 'logging', 'math', 'os', 'platform', 'random', 'secrets', 'shutil', 'socket', 'subprocess', 'sys', 'tempfile', 'time', 'urllib', 'uuid', 'websockets']) bridge.runtimeModules.set(name, await load(join(tree, 'py', `${name}.js`)));
for (const name of ['parse', 'request']) bridge.runtimeModules.set(`urllib.${name}`, bridge.runtimeModules.get('urllib')[name]);
const pytest = await load(join(tree, 'shim', 'pytest.js'));

sys.setPlatform(process.platform);
const typed = (look, read) => (path, ...args) => {
  const info = read(path, ...args);
  if (info && !info.dir && !info.symlink && look(path).isSocket()) info.socket = true;
  return info;
};
vfs.setFs({ ...host.nodeFs, stat: typed(statSync, host.nodeFs.stat), ...(host.nodeFs.lstat ? { lstat: typed(lstatSync, host.nodeFs.lstat) } : {}), ...(host.nodeFs.symlink ? {} : { symlink: (target, path) => symlinkSync(target, path) }) });
host.installNodeHost();
await clientStreams();
await unixWebsockets(await local('websockets.js'));
(await local('importlib.js')).resources.files = (pkg) => pathlib.Path(join(config.source, 'src', ...pkg.split('.')));
const sockets = await local('socket.js');
sockets.socket.prototype.connect = () => null;
const unguarded = sockets.socket.prototype.connect;
const reach = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const guard = sockets.socket.prototype.connect;
  if (guard !== unguarded) {
    const url = new URL(input.url ?? input);
    const address = $.tup(url.hostname.replace(/^\[|\]$/g, ''), Number(url.port || (url.protocol === 'https:' ? 443 : 80)));
    guard.call({ family: sockets.AF_INET, getsockname: () => address }, address);
  }
  return reach(input, init);
};
const scratch = realpathSync(mkdtempSync(join(config.scratch, 'run-')));
const home = join(scratch, 'home');
mkdirSync(home);
const environment = () => {
  os.environ.clear();
  for (const [name, value] of [['HOME', home], ['PATH', process.env.PATH], ['PWD', config.source], ['LANG', 'C.UTF-8'], ['TMPDIR', '/tmp']]) os.environ.set(name, value);
};
environment();
process.chdir(config.source);
sys.argv.push('pytest');
const sqlite3 = await local('sqlite3.js');
await sqlite3.load(readFileSync(join(repo, 'web', 'vendor', 'sqlite', 'sql-wasm.wasm')));

const capture = { out: '', err: '' };
const stream = (key) => ({
  write(text) {
    capture[key] += String(text);
    if (capture[key].length > 200000) capture[key] = capture[key].slice(-100000);
    return String(text).length;
  },
  flush() {},
  isatty: () => false,
  fileno: () => (key === 'out' ? 1 : 2),
  encoding: 'utf-8',
  reconfigure() {},
});
const stdout = stream('out');
const stderr = stream('err');
const silence = () => {
  sys.$set('stdout', stdout);
  sys.$set('stderr', stderr);
};
silence();
if (!config.match) for (const [method, target] of [['log', stdout], ['info', stdout], ['debug', stdout], ['warn', stderr], ['error', stderr]]) console[method] = (...args) => target.write(`${args.map((a) => (typeof a === 'string' ? a : String(a?.stack ?? a))).join(' ')}\n`);

const send = (message) => new Promise((resolve) => process.send(message, undefined, undefined, resolve));
const stray = [];
process.on('unhandledRejection', (error) => stray.push(error));
process.on('uncaughtException', (error) => stray.push(error));

const frames = (error) =>
  String(error?.stack ?? '')
    .split('\n')
    .filter((line) => line.includes(tree) || line.includes(py) || line.includes('upstream-shim'))
    .slice(0, 8)
    .map((line) => line.trim().replace(/file:\/\//g, '').replaceAll(`${tree}/`, '').replaceAll(`${py}/`, 'py/'));
const chain = (error) => {
  const out = [];
  for (let at = error; at && out.length < 6 && !out.includes(at); at = at.__cause__ ?? at.__context__) out.push(at);
  return out;
};
const ENVIRONMENT = [
  [/is not available on this platform/, 'needs macOS or Windows APIs'],
  [/ctypes is not available/, 'needs Windows APIs (ctypes)'],
  [/threads are cooperative/, 'needs real threads'],
  [/sockets are not available/, 'needs raw sockets'],
  [/No module named 'numpy'/, 'needs numpy'],
  [/needs fonts/, 'needs PIL text drawing'],
];
const untranslated = (link) => {
  if (!(link instanceof $.ImportError)) return null;
  const message = $.str(link);
  const named = message.match(/No module named '([^']+)'/)?.[1] ?? message.match(/cannot import name '([^']+)' from '([^']+)'/)?.slice(1).reverse().join('.');
  return named ? manifest.skipped.find((name) => named === name || named.startsWith(`${name}.`)) : null;
};
const describe = (raw) => {
  const error = $.exc(raw);
  const text = (() => {
    try {
      return $.str(error);
    } catch {
      return String(error.message);
    }
  })();
  return { kind: error.constructor?.name ?? 'Error', message: text.slice(0, 1500), frames: frames(raw instanceof Error ? raw : error), ...(config.match ? { stack: String((raw instanceof Error ? raw : error).stack).slice(0, 4000) } : {}) };
};
const outcome = (raw) => {
  const error = $.exc(raw);
  for (const link of chain(error)) {
    if (link instanceof bridge.Skipped) return { status: 'skipped', message: $.str(link) };
    if (link instanceof bridge.NotRunnable) return { status: 'notrun', message: $.str(link) };
    const skipped = untranslated(link);
    if (skipped) return { status: 'notrun', message: `needs ${skipped} (not translated)` };
    if (link.stub === 'subprocess') return { status: 'notrun', message: `needs a subprocess (${link.filename})`, detail: describe(error) };
    for (const [pattern, cause] of ENVIRONMENT) if (pattern.test(String(link.message))) return { status: 'notrun', message: cause, detail: describe(error) };
  }
  return { status: 'failed', ...describe(error) };
};

const definitions = (namespace, found, origin) => {
  const order = namespace.$order ?? [];
  const keys = [...order.filter((name) => name in namespace), ...Object.keys(namespace).filter((name) => !order.includes(name))];
  for (const key of keys) {
    const value = namespace[key];
    if (typeof value !== 'function' || !Object.hasOwn(value, '$fixture')) continue;
    const options = value.$fixture;
    const name = options.name ?? value.$sig?.name ?? key;
    const list = found.get(name) ?? [];
    list.unshift({ name, fn: value, meta: value.$sig, options, origin });
    found.set(name, list);
  }
};

const drive = async (generator) => {
  let step = generator.next();
  while (!step.done) {
    const request = step.value;
    if (!(request instanceof bridge.RunRequest)) return { yielded: true, value: request };
    let value;
    let failure = null;
    try {
      value = await request.start();
    } catch (error) {
      failure = { error };
    }
    step = failure ? generator.throw(failure.error) : generator.next(value);
  }
  return { yielded: false, value: step.value };
};

let counter = 0;
const freshDir = (stem) => {
  const path = join(scratch, `${stem.replace(/[^\w-]/g, '_').slice(0, 40)}${counter++}`);
  mkdirSync(path, { mode: 0o700 });
  return pathlib.Path(path);
};

const readouterr = () => {
  const result = $.tup(capture.out, capture.err);
  result.out = capture.out;
  result.err = capture.err;
  capture.out = '';
  capture.err = '';
  return result;
};
const capsys = () => ({ readouterr, disabled: () => ({ __enter__: () => null, __exit__: () => false }) });

const caplog = (finalizers) => {
  const records = [];
  const root = logging.getLogger();
  const handler = { level: 0, handle: (record) => void records.push(record) };
  root.addHandler(handler);
  const level = root.level;
  finalizers.push(() => {
    root.removeHandler(handler);
    root.level = level;
  });
  const set = (value, name = null) => {
    const logger = logging.getLogger(name);
    const before = logger.level;
    logger.setLevel(value);
    return () => {
      logger.level = before;
    };
  };
  return {
    records,
    get messages() {
      return records.map((record) => record.getMessage());
    },
    get text() {
      return records.map((record) => `${record.levelname.padEnd(8)} ${record.name}:${record.pathname}:${record.lineno} ${record.getMessage()}${record.exc_text ? `\n${record.exc_text}` : record.exc_info ? `\n${record.exc_info[1]?.stack ?? record.exc_info[1]}` : ''}\n`).join('');
    },
    get record_tuples() {
      return records.map((record) => $.tup(record.name, record.levelno, record.getMessage()));
    },
    clear: () => void records.splice(0),
    set_level: (value, ...rest) => {
      const named = $.takeKw(rest) ?? {};
      finalizers.push(set(value, named.logger ?? rest[0] ?? null));
    },
    at_level: (value, ...rest) => {
      const named = $.takeKw(rest) ?? {};
      let undo;
      return {
        __enter__: () => {
          undo = set(value, named.logger ?? rest[0] ?? null);
        },
        __exit__: () => {
          undo();
          return false;
        },
      };
    },
  };
};

const product = (sets, values) => sets.flatMap((set) => values.map((value) => ({ values: { ...set.values, ...value.values }, fixtureParams: { ...set.fixtureParams, ...value.fixtureParams }, ids: [...set.ids, value.id], marks: [...set.marks, ...value.marks] })));
const idOf = (value, name, index) => {
  if (value === null) return 'None';
  if (typeof value === 'boolean') return value ? 'True' : 'False';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') return value.replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`).slice(0, 80);
  return `${name}${index}`;
};

const parametrize = (mark) => {
  const names = mark.args[0] ?? mark.kwargs.argnames;
  const values = mark.args[1] ?? mark.kwargs.argvalues;
  const argnames = typeof names === 'string' ? names.split(',').map((n) => n.trim()).filter(Boolean) : [...names];
  const indirect = mark.kwargs.indirect ?? false;
  const ids = mark.kwargs.ids ?? null;
  return [...$.iter(values)].map((entry, index) => {
    const isParam = Boolean(entry?.$param);
    const row = isParam ? entry.values : argnames.length === 1 ? [entry] : $.spread(entry);
    if (row.length !== argnames.length) throw $.ValueError(`parametrize: ${row.length} values for ${argnames.length} names`);
    const out = { values: {}, fixtureParams: {}, marks: isParam ? entry.marks : [], id: null };
    argnames.forEach((name, i) => {
      if (indirect === true || (Array.isArray(indirect) && indirect.includes(name))) out.fixtureParams[name] = row[i];
      else out.values[name] = row[i];
    });
    const given = isParam && entry.id !== null ? entry.id : ids === null ? null : typeof ids === 'function' ? ids(row[0]) : ids[index];
    out.id = given ?? argnames.map((name, i) => idOf(row[i], name, index)).join('-');
    return out;
  });
};

const moduleMarks = (namespace) => {
  const raw = namespace.pytestmark;
  if (raw === undefined || raw === null) return [];
  return (Array.isArray(raw) ? [...raw] : [raw]).map((decorator) => decorator.$mark);
};

const closure = (fixtures, roots) => {
  const seen = new Set();
  const visit = (name) => {
    if (seen.has(name)) return;
    seen.add(name);
    const definition = fixtures.get(name)?.[0];
    for (const dependency of definition?.meta?.params ?? []) if (!definition.meta.optional.includes(dependency)) visit(dependency);
  };
  roots.forEach(visit);
  return seen;
};

const main = async () => {
  await load(join(tree, 'app', 'index.js'));
  const registry = await local('registry.js');
  const broken = {};
  for (const [name, file] of manifest.extras) {
    try {
      registry.register(name, await load(join(tree, 'app', file)));
    } catch (error) {
      broken[name] = String(error.message);
    }
  }
  const file = config.file;
  const nodePrefix = `tests/${file}.py`;
  const wanted = manifest.files[file];
  const imports = await load(join(tree, 'shim', 'importlib.js'));
  let conftest;
  let module;
  try {
    for (const path of manifest.preload[file]) await load(join(tree, 'tests', path));
    for (const [source, path] of manifest.scripts[file]) {
      try {
        imports.provide(source, await load(join(tree, 'tests', path)));
      } catch (error) {
        imports.refuse(source, error);
      }
    }
    conftest = await load(join(tree, 'tests', manifest.modules.conftest));
    module = await load(join(tree, 'tests', manifest.modules[file]));
  } catch (error) {
    const result = outcome(error);
    await send({ type: 'collected', ids: wanted.map((name) => `${nodePrefix}::${name}`) });
    for (const name of wanted) await send({ type: 'result', id: `${nodePrefix}::${name}`, ...result, message: `the file does not load: ${result.message}` });
    await send({ type: 'done', broken });
    return;
  }

  const fixtures = new Map();
  definitions(conftest, fixtures, 'conftest');
  definitions(module, fixtures, 'module');
  const autouse = [...fixtures.values()].map((list) => list[0]).filter((d) => d.options.autouse);
  autouse.sort((a, b) => (a.origin === b.origin ? 0 : a.origin === 'conftest' ? -1 : 1));
  const marksForModule = moduleMarks(module);

  const cases = [];
  const names = [...new Set([...(module.$order ?? []), ...Object.keys(module)])];
  const add = (name, fn, meta, owner, baseMarks) => {
    const own = [...(fn.$marks ?? []), ...baseMarks, ...marksForModule];
    let sets = [{ values: {}, fixtureParams: {}, ids: [], marks: [] }];
    try {
      for (const mark of own) if (mark.name === 'parametrize') sets = product(sets, parametrize(mark));
      const used = own.filter((m) => m.name === 'usefixtures').flatMap((m) => m.args);
      const needed = closure(fixtures, [...autouse.map((d) => d.name), ...used, ...(meta?.params ?? []).filter((p) => !meta.optional.includes(p) && p !== 'self')]);
      for (const fixtureName of needed) {
        const definition = fixtures.get(fixtureName)?.[0];
        if (!definition?.options.params || sets.every((set) => fixtureName in set.fixtureParams)) continue;
        const rows = [...$.iter(definition.options.params)].map((entry, index) => ({ values: {}, fixtureParams: { [fixtureName]: entry?.$param ? entry.values[0] : entry }, marks: entry?.$param ? entry.marks : [], id: entry?.$param && entry.id ? entry.id : idOf(entry, fixtureName, index) }));
        sets = product(sets, rows);
      }
    } catch (error) {
      cases.push({ id: `${nodePrefix}::${name}`, broken: error, name });
      return;
    }
    const seen = new Map();
    for (const set of sets) {
      let id = `${nodePrefix}::${name}${set.ids.length ? `[${set.ids.join('-')}]` : ''}`;
      const repeat = seen.get(id) ?? 0;
      seen.set(id, repeat + 1);
      if (repeat) id = `${id}#${repeat}`;
      cases.push({ id, name, fn, meta, owner, set, marks: [...set.marks, ...own] });
    }
  };
  for (const name of names) {
    const value = module[name];
    if (typeof value !== 'function') continue;
    if (name.startsWith('test') && !Object.hasOwn(value, '$fixture') && !value.prototype?.__class__) add(name, value, value.$sig, null, []);
    else if (value.prototype?.__class__ && wanted.some((w) => w.startsWith(`${name}::`))) {
      for (const full of wanted.filter((w) => w.startsWith(`${name}::`))) {
        const method = full.split('::')[1];
        add(full, value.prototype[method], null, { Class: value, method }, value.$marks ?? []);
      }
    }
  }
  const present = new Set(cases.map((c) => c.name));
  for (const name of wanted) if (!present.has(name)) cases.push({ id: `${nodePrefix}::${name}`, name, broken: new Error('the test was not collected from the translated module') });
  await send({ type: 'collected', ids: cases.map((c) => c.id) });

  const skip = new Set(config.skip);
  if (config.match) for (const test of cases) if (!test.id.includes(config.match)) skip.add(test.id);
  const moduleCache = new Map();
  const moduleFinalizers = [];
  const moduleScoped = (definition) => ['module', 'session', 'package', 'class'].includes(definition.options.scope);

  const runCase = async (test) => {
    if (test.broken) return outcome(test.broken);
    const skipMark = test.marks.find((m) => m.name === 'skip' || (m.name === 'skipif' && m.args.some((a) => $.t(a))));
    if (skipMark) return { status: 'skipped', message: String(skipMark.kwargs.reason ?? (skipMark.name === 'skip' ? (skipMark.args[0] ?? '') : '')) };
    const values = new Map();
    const finalizers = [];
    const patch = new pytest.MonkeyPatch();
    const lookup = (name, from) => {
      const list = fixtures.get(name);
      if (!list) return null;
      if (from && from.name === name) return list[list.indexOf(from) + 1] ?? null;
      return list[0];
    };
    const requestFor = (definition, cleanup) => ({
      param: definition ? test.set.fixtureParams[definition.name] : undefined,
      node: {
        callspec: test.set.ids.length ? { params: new $.Dict(Object.entries(test.set.values)) } : undefined,
        nodeid: test.id,
        name: test.id.split('::').slice(1).join('::'),
        get_closest_marker: (name) => test.marks.find((m) => m.name === name) ?? null,
        add_marker: () => null,
      },
      function: test.fn,
      module,
      addfinalizer: (fn) => void cleanup.push(fn),
      getfixturevalue: (name) => resolveSync(name),
    });
    const builtin = (name, definition, cleanup) => {
      if (name === 'monkeypatch') return { value: patch };
      if (name === 'tmp_path') return { value: freshDir(test.name) };
      if (name === 'tmp_path_factory') return { value: { mktemp: (stem) => freshDir(String(stem)), getbasetemp: () => pathlib.Path(scratch) } };
      if (name === 'capsys' || name === 'capfd') return { value: capsys() };
      if (name === 'caplog') return { value: caplog(finalizers) };
      if (name === 'request') return { value: requestFor(definition, cleanup) };
      return null;
    };
    const argumentsFor = (resolved) => (resolved.length ? [$.kw(Object.fromEntries(resolved))] : []);
    const needs = (meta) => meta.params.filter((p) => !meta.optional.includes(p));
    const settle = (definition, returned, cleanup) => {
      if (!definition.meta.generator) return returned;
      const first = returned.next();
      cleanup.push(() => returned.next());
      return first.value;
    };
    const resolve = async (name, from, requester) => {
      if (values.has(name) && !(from && from.name === name)) return values.get(name);
      if (name in test.set.values) return test.set.values[name];
      const definition = lookup(name, from);
      if (!definition) {
        if (name === 'request') return requestFor(requester, finalizers);
        const made = builtin(name, requester, finalizers);
        if (made) {
          values.set(name, made.value);
          return made.value;
        }
        if (name in test.set.fixtureParams) return test.set.fixtureParams[name];
        throw $.Exception(`fixture '${name}' not found`);
      }
      const shared = moduleScoped(definition);
      const key = shared && definition.options.params ? `${definition.name}:${test.set.ids.join('-')}` : definition;
      if (shared && moduleCache.has(key)) return moduleCache.get(key);
      const cleanup = shared ? moduleFinalizers : finalizers;
      const resolved = [];
      for (const dependency of needs(definition.meta)) resolved.push([dependency, await resolve(dependency, definition, definition)]);
      let value;
      const returned = definition.fn(...argumentsFor(resolved));
      if (definition.meta.blocking) {
        const step = await drive(returned);
        value = step.value;
        if (step.yielded) cleanup.push(async () => void (await drive(returned)));
      } else if (definition.meta.async) value = await asyncio.run(returned);
      else value = settle(definition, returned, cleanup);
      if (shared) moduleCache.set(key, value);
      else values.set(name, value);
      return value;
    };
    const resolveSync = (name) => {
      if (values.has(name)) return values.get(name);
      if (name in test.set.values) return test.set.values[name];
      const definition = lookup(name, null);
      if (!definition) {
        const made = builtin(name, null, finalizers);
        if (made) {
          values.set(name, made.value);
          return made.value;
        }
        throw $.Exception(`fixture '${name}' not found`);
      }
      if (definition.meta.blocking) throw bridge.NotRunnable(`getfixturevalue of the asynchronous fixture ${name}`);
      const value = settle(definition, definition.fn(...argumentsFor(needs(definition.meta).map((p) => [p, resolveSync(p)]))), finalizers);
      values.set(name, value);
      return value;
    };

    let result = { status: 'passed' };
    try {
      for (const definition of autouse) await resolve(definition.name, null, null);
      for (const mark of test.marks) if (mark.name === 'usefixtures') for (const name of mark.args) await resolve(name, null, null);
      if (test.owner) {
        const instance = new test.owner.Class();
        const call = async (name) => {
          if (typeof instance[name] !== 'function') return;
          const returned = instance[name]();
          if (asyncio.iscoroutine(returned)) await asyncio.run(returned);
        };
        await call('setUp');
        await call('asyncSetUp');
        try {
          await call(test.owner.method);
        } finally {
          await call('asyncTearDown');
          await call('tearDown');
        }
      } else {
        const passed = [];
        for (const name of [...test.meta.params, ...test.meta.kwonly]) {
          if (name in test.set.values) passed.push([name, test.set.values[name]]);
          else if (!test.meta.optional.includes(name)) passed.push([name, await resolve(name, null, null)]);
        }
        const returned = test.fn(...argumentsFor(passed));
        if (test.meta.blocking) await drive(returned);
        else if (test.meta.async) await asyncio.run(returned);
        else if (test.meta.generator) throw new Error('a test function with yield');
      }
    } catch (error) {
      result = outcome(error);
    }
    for (const finalize of finalizers.reverse()) {
      try {
        await finalize();
      } catch (error) {
        if (result.status === 'passed') result = outcome(error);
      }
    }
    try {
      patch.undo();
    } catch (error) {
      if (result.status === 'passed') result = outcome(error);
    }
    return result;
  };

  for (const test of cases) {
    if (skip.has(test.id)) continue;
    const marked = test.marks?.find((m) => m.name === 'timeout_s')?.args[0] ?? 0;
    const seconds = Math.max(config.timeout, Math.min(marked, 4 * config.timeout));
    await send({ type: 'start', id: test.id, timeout: seconds });
    environment();
    capture.out = '';
    capture.err = '';
    bridge.touched.clear();
    stray.length = 0;
    let timer;
    const expired = new Promise((resolve) => {
      timer = setTimeout(() => resolve({ status: 'timeout', message: `no result after ${seconds}s` }), seconds * 1000);
    });
    const result = await Promise.race([runCase(test).catch((error) => outcome(error)), expired]);
    clearTimeout(timer);
    silence();
    if (result.status === 'failed' || result.status === 'timeout') {
      result.output = (capture.err || capture.out).slice(-1200);
      if (stray.length) result.stray = describe(stray[0]);
      if (bridge.touched.size) result.touched = [...bridge.touched];
    }
    await send({ type: 'result', id: test.id, ...result });
    if (result.status === 'timeout') process.exit(3);
  }
  for (const finalize of moduleFinalizers.reverse()) {
    try {
      await finalize();
    } catch (error) {
      await send({ type: 'fatal', message: `module fixture teardown: ${error.message}` });
    }
  }
  await send({ type: 'done', broken });
};

try {
  await main();
  process.exit(0);
} catch (error) {
  await send({ type: 'fatal', message: String(error?.stack ?? error).slice(0, 3000) });
  process.exit(1);
}
