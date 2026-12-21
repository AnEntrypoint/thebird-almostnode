const TEST_FILE = /(?:^|\/)(?:test|test-[^/]*|[^/]*[.\-_]test)\.[cm]?js$/;
const IN_TEST_DIR = /(?:^|\/)test\/(?:[^/]+\/)*[^/]+\.[cm]?js$/;

const elapsed = (start) => `${Number((performance.now() - start).toFixed(6))}ms`;

export const createTotals = () => ({ tests: 0, suites: 0, pass: 0, fail: 0, cancelled: 0, skipped: 0, todo: 0, failures: [], start: performance.now() });

export const reportTests = (totals, out) => {
  const rows = ['tests', 'suites', 'pass', 'fail', 'cancelled', 'skipped', 'todo'].map((key) => `ℹ ${key} ${totals[key]}\n`);
  out(`${rows.join('')}ℹ duration_ms ${Number((performance.now() - totals.start).toFixed(6))}\n`);
  if (totals.failures.length) out(`\n✖ failing tests:\n\n${totals.failures.join('\n')}`);
};

export const isTestFile = (path) => TEST_FILE.test(path) || IN_TEST_DIR.test(path);

export const findTestFiles = (vfs, dir) => {
  const found = [];
  const walk = (current) => {
    for (const name of vfs.readdirSync(current).sort()) {
      if (name === 'node_modules' || name.startsWith('.')) continue;
      const path = `${current}/${name}`.replace(/\/+/g, '/');
      if (vfs.statSync(path).isDirectory()) walk(path);
      else if (isTestFile(path.slice(dir.length))) found.push(path);
    }
  };
  walk(dir);
  return found;
};

const parseArgs = (args, kind) => {
  let [name, options, fn] = args;
  if (typeof name === 'function') [name, options, fn] = [name.name || '<anonymous>', {}, name];
  else if (typeof options === 'function') [options, fn] = [{}, options];
  if (name === undefined || name === null) name = fn?.name || '<anonymous>';
  return { kind, name: String(name), options: options ?? {}, fn };
};

const createMock = () => {
  const restorers = [];
  const mocks = [];
  const fn = (original = function () {}, implementation = original) => {
    let current = implementation;
    const once = new Map();
    let count = 0;
    const calls = [];
    const mocked = function (...args) {
      const use = once.get(count) ?? current;
      once.delete(count);
      count += 1;
      const call = { arguments: args, this: this, result: undefined, error: undefined, target: new.target };
      try {
        call.result = new.target ? Reflect.construct(use, args, new.target) : use.apply(this, args);
        return call.result;
      } catch (error) {
        call.error = error;
        throw error;
      } finally {
        calls.push(call);
      }
    };
    mocked.mock = {
      calls,
      callCount: () => calls.length,
      mockImplementation: (next) => {
        current = next;
      },
      mockImplementationOnce: (next, onCall = count) => {
        once.set(onCall, next);
      },
      resetCalls: () => {
        calls.length = 0;
      },
      restore: () => {
        current = original;
      },
    };
    mocks.push(mocked);
    return mocked;
  };
  const method = (object, name, implementation) => {
    const original = object[name];
    const mocked = fn(original, implementation ?? original);
    object[name] = mocked;
    const restore = () => {
      object[name] = original;
    };
    mocked.mock.restore = restore;
    restorers.push(restore);
    return mocked;
  };
  const restoreAll = () => {
    for (const restore of restorers.splice(0).reverse()) restore();
  };
  const timers = createMockTimers();
  return {
    fn,
    method,
    timers,
    restoreAll,
    reset: () => {
      restoreAll();
      timers.reset();
      for (const mocked of mocks.splice(0)) mocked.mock.resetCalls();
    },
  };
};

const TIMER_APIS = ['setTimeout', 'setInterval', 'setImmediate', 'Date'];

const createMockTimers = () => {
  let saved = null;
  let now = 0;
  let nextId = 1;
  const queue = new Map();
  const handle = (id) => {
    const timer = { ref: () => timer, unref: () => timer, hasRef: () => true, refresh: () => timer, [Symbol.toPrimitive]: () => id, _mockId: id };
    return timer;
  };
  const schedule = (callback, delay, args, every) => {
    const id = nextId++;
    const wait = Math.max(1, Number(delay) || 0);
    queue.set(id, { id, callback, args, at: now + (every === 0 ? 0 : wait), every: every === null ? null : wait });
    return handle(id);
  };
  const clear = (timer) => {
    queue.delete(typeof timer === 'object' && timer !== null ? timer._mockId : Number(timer));
  };
  const due = (limit) => [...queue.values()].filter((timer) => timer.at <= limit).sort((a, b) => a.at - b.at || a.id - b.id)[0];
  const advance = (limit) => {
    for (let timer = due(limit); timer; timer = due(limit)) {
      now = Math.max(now, timer.at);
      if (timer.every === null) queue.delete(timer.id);
      else timer.at = now + timer.every;
      timer.callback(...timer.args);
    }
    now = Math.max(now, limit);
  };
  const fail = (text) => Object.assign(new Error(text), { code: 'ERR_INVALID_STATE' });
  return {
    enable: ({ apis = TIMER_APIS, now: start = 0 } = {}) => {
      if (saved) throw fail('MockTimers is already enabled!');
      now = start instanceof Date ? start.getTime() : Number(start);
      saved = Object.fromEntries(['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'Date'].map((name) => [name, globalThis[name]]));
      if (apis.includes('setTimeout')) {
        globalThis.setTimeout = (callback, delay, ...args) => schedule(callback, delay, args, null);
        globalThis.clearTimeout = clear;
      }
      if (apis.includes('setInterval')) {
        globalThis.setInterval = (callback, delay, ...args) => schedule(callback, delay, args, delay);
        globalThis.clearInterval = clear;
      }
      if (apis.includes('setImmediate')) {
        globalThis.setImmediate = (callback, ...args) => schedule(callback, 0, args, null);
        globalThis.clearImmediate = clear;
      }
      if (apis.includes('Date')) {
        const RealDate = saved.Date;
        globalThis.Date = class extends RealDate {
          constructor(...args) {
            if (args.length === 0) super(now);
            else super(...args);
          }
          static now() {
            return now;
          }
        };
      }
    },
    tick: (milliseconds = 1) => {
      if (!saved) throw fail('You should enable MockTimers first by calling the .enable function');
      advance(now + Number(milliseconds));
    },
    runAll: () => {
      if (!saved) throw fail('You should enable MockTimers first by calling the .enable function');
      for (let guard = 0; queue.size > 0 && guard < 100000; guard++) {
        const next = [...queue.values()].sort((a, b) => a.at - b.at || a.id - b.id)[0];
        advance(next.at);
        if (next.every !== null && queue.has(next.id)) break;
      }
    },
    setTime: (milliseconds) => {
      if (!saved) throw fail('You should enable MockTimers first by calling the .enable function');
      now = Number(milliseconds);
    },
    reset: () => {
      if (!saved) return;
      Object.assign(globalThis, saved);
      saved = null;
      queue.clear();
      now = 0;
    },
    [Symbol.dispose]() {
      this.reset();
    },
  };
};

export const createTestModule = ({ out, formatError, run = {} }) => {
  const totals = run.totals ?? createTotals();
  const failedBefore = totals.fail;
  const patterns = (run.patterns ?? []).map((pattern) => new RegExp(pattern));
  const hooks = () => ({ before: [], after: [], beforeEach: [], afterEach: [] });
  const root = { kind: 'suite', name: '', children: [], hooks: hooks(), parent: null, depth: -1 };
  const mock = createMock();
  const clock = { set: globalThis.setTimeout, clear: globalThis.clearTimeout };
  let collecting = root;
  let running = null;
  let used = false;

  const pad = (depth) => '  '.repeat(Math.max(depth, 0));
  const indent = (text, depth) => text.replace(/\n$/, '').split('\n').map((line) => `${pad(depth)}${line}`).join('\n');
  const describeError = (error) => {
    const text = formatError(error);
    const code = error?.code;
    return code && error?.name && text.startsWith(`${error.name}:`) ? `${error.name} [${code}]${text.slice(error.name.length)}` : text;
  };
  const matches = (node) => {
    if (!patterns.length) return true;
    for (let at = node; at && at !== root; at = at.parent) if (patterns.some((pattern) => pattern.test(at.name))) return true;
    return node.kind === 'suite' && node.children.some(matches);
  };
  const callWith = (fn, context) => (fn.length >= 2 ? new Promise((resolve, reject) => fn(context, (error) => (error ? reject(error) : resolve()))) : fn(context));
  const withTimeout = (work, ms) => {
    if (!Number.isFinite(ms)) return work;
    let timer;
    const limit = new Promise((_, reject) => {
      timer = clock.set(() => reject(new Error(`test timed out after ${ms}ms`)), ms);
    });
    return Promise.race([work, limit]).finally(() => clock.clear(timer));
  };
  const runHooks = async (list, context) => {
    for (const hook of list) await callWith(hook, context);
  };
  const chain = (node, key) => {
    const list = [];
    for (let at = node.parent; at; at = at.parent) list.unshift(...at.hooks[key]);
    return key === 'afterEach' ? list.reverse() : list;
  };
  const fail = (node, line, error) => {
    totals.fail += 1;
    const detail = indent(describeError(error), node.depth + 1);
    out(`${line}\n${detail}\n`);
    totals.failures.push(`${line.trimStart()}\n${indent(describeError(error), 1)}\n`);
  };

  const runTest = async (node) => {
    const start = performance.now();
    const label = `${pad(node.depth)}`;
    const skip = node.options.skip;
    const todo = node.options.todo;
    totals.tests += 1;
    if (skip) {
      totals.skipped += 1;
      out(`${label}﹣ ${node.name} (${elapsed(start)}) # ${typeof skip === 'string' ? skip : 'SKIP'}\n`);
      return true;
    }
    const controller = new AbortController();
    let skipped = null;
    let todoNote = todo ? (typeof todo === 'string' ? todo : 'TODO') : null;
    let headed = false;
    let subtests = Promise.resolve();
    const subtestFailed = [];
    const context = {
      name: node.name,
      signal: controller.signal,
      mock,
      diagnostic: (message) => out(`${pad(node.depth + 1)}ℹ ${message}\n`),
      skip: (message) => {
        skipped = message ?? 'SKIP';
      },
      todo: (message) => {
        todoNote = message ?? 'TODO';
      },
      plan: () => {},
      before: (fn) => {
        subtests = subtests.then(() => callWith(fn, context));
      },
      after: (fn) => node.hooks.after.push(fn),
      beforeEach: (fn) => node.hooks.beforeEach.push(fn),
      afterEach: (fn) => node.hooks.afterEach.push(fn),
      test: (...args) => {
        const child = { ...parseArgs(args, 'test'), parent: node, depth: node.depth + 1, hooks: hooks() };
        if (!headed) {
          headed = true;
          out(`${label}▶ ${node.name}\n`);
        }
        const done = subtests.then(() => runTest(child)).then((ok) => {
          if (!ok) subtestFailed.push(child.name);
        });
        subtests = done;
        return done;
      },
    };
    let error = null;
    try {
      await runHooks(chain(node, 'beforeEach'), context);
      if (node.fn) await withTimeout(Promise.resolve(callWith(node.fn, context)), node.options.timeout);
      await subtests;
      await runHooks(node.hooks.after, context);
      await runHooks(chain(node, 'afterEach'), context);
    } catch (thrown) {
      error = thrown;
      await subtests.catch(() => {});
    }
    controller.abort();
    const time = elapsed(start);
    if (skipped !== null) {
      totals.skipped += 1;
      out(`${label}﹣ ${node.name} (${time}) # ${skipped}\n`);
      return true;
    }
    if (todoNote !== null) {
      totals.todo += 1;
      out(`${label}${error ? '✖' : '✔'} ${node.name} (${time}) # ${todoNote}\n`);
      return true;
    }
    if (error) {
      fail(node, `${label}✖ ${node.name} (${time})`, error);
      return false;
    }
    if (subtestFailed.length) {
      totals.fail += 1;
      out(`${label}✖ ${node.name} (${time})\n${pad(node.depth + 1)}'${subtestFailed.length} subtest${subtestFailed.length === 1 ? '' : 's'} failed'\n`);
      return false;
    }
    totals.pass += 1;
    out(`${label}✔ ${node.name} (${time})\n`);
    return true;
  };

  const runSuite = async (node) => {
    const start = performance.now();
    const label = pad(node.depth);
    if (node.options.skip || node.options.todo) {
      totals.skipped += 1;
      out(`${label}﹣ ${node.name} (${elapsed(start)}) # ${node.options.skip ? 'SKIP' : 'TODO'}\n`);
      return true;
    }
    totals.suites += 1;
    out(`${label}▶ ${node.name}\n`);
    let ok = true;
    try {
      await runHooks(node.hooks.before, { name: node.name });
      ok = await runChildren(node);
      await runHooks(node.hooks.after, { name: node.name });
    } catch (error) {
      fail(node, `${label}✖ ${node.name} (${elapsed(start)})`, error);
      return false;
    }
    out(`${label}${ok ? '✔' : '✖'} ${node.name} (${elapsed(start)})\n`);
    return ok;
  };

  const runChildren = async (suite) => {
    let ok = true;
    for (let index = 0; index < suite.children.length; index++) {
      const child = suite.children[index];
      if (!matches(child)) continue;
      const passed = child.kind === 'suite' ? await runSuite(child) : await runTest(child);
      ok = ok && passed;
    }
    return ok;
  };

  const runRoot = async () => {
    await null;
    try {
      await runHooks(root.hooks.before, {});
      await runChildren(root);
      await runHooks(root.hooks.after, {});
    } catch (error) {
      totals.fail += 1;
      out(`✖ hook failed\n${indent(describeError(error), 1)}\n`);
    }
  };

  const schedule = () => {
    used = true;
    if (!running) running = runRoot().finally(() => {
      running = null;
    });
    return running;
  };

  const register = (kind) => (...args) => {
    const node = { ...parseArgs(args, kind), parent: collecting, depth: collecting.depth + 1, hooks: hooks(), children: [] };
    collecting.children.push(node);
    if (kind === 'suite' && node.fn) {
      const previous = collecting;
      collecting = node;
      try {
        node.fn({ name: node.name });
      } finally {
        collecting = previous;
      }
    }
    return collecting === root ? schedule() : Promise.resolve();
  };
  const variants = (base) => {
    base.skip = (...args) => base(...withOption(args, { skip: true }));
    base.todo = (...args) => base(...withOption(args, { todo: true }));
    base.only = (...args) => base(...args);
    return base;
  };
  const withOption = (args, extra) => {
    const parsed = parseArgs(args, 'test');
    return [parsed.name, { ...parsed.options, ...extra }, parsed.fn];
  };
  const hook = (key) => (fn) => {
    collecting.hooks[key].push(fn);
  };

  const test = variants(register('test'));
  const describe = variants(register('suite'));
  const it = variants(register('test'));
  Object.assign(test, {
    test,
    it,
    describe,
    suite: describe,
    before: hook('before'),
    after: hook('after'),
    beforeEach: hook('beforeEach'),
    afterEach: hook('afterEach'),
    mock,
    run: () => {
      throw new Error('node:test run() is not available in the in-page shell; use node --test');
    },
  });
  test.default = test;

  return {
    module: test,
    busy: () => running !== null,
    used: () => used,
    finish: () => {
      mock.timers.reset();
      if (!run.totals) reportTests(totals, out);
      return totals.fail > failedBefore;
    },
  };
};
