export const JUST_BASH_VERSION = '2.14.5';

const GRACE_MS = 250;
const HARD_STOP_MS = GRACE_MS * 4;
const YIELD_EVERY = 64;
const STOPPED = { stdout: '', stderr: '', exitCode: 124 };
const INTERNAL = /^__thebird_/;
const NEVER = new Promise(() => {});
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const after = (ms, value) => new Promise((resolve) => setTimeout(resolve, ms, value));

export const createRun = (signal) => {
  if (!signal) return { signal: undefined, aborted: false, stopped: null, hardStop: NEVER, noops: 0, release() {} };
  const interpreter = new AbortController();
  const run = { signal: interpreter.signal, aborted: false, noops: 0 };
  let stop;
  run.stopped = new Promise((resolve) => {
    stop = () => {
      run.aborted = true;
      resolve(STOPPED);
      setTimeout(() => interpreter.abort(), GRACE_MS);
    };
  });
  run.hardStop = run.stopped.then(() => after(HARD_STOP_MS, STOPPED));
  run.release = () => signal.removeEventListener('abort', stop);
  if (signal.aborted) stop();
  else signal.addEventListener('abort', stop, { once: true });
  return run;
};

export const abortGate = (current) => (name, execute) => async (args, ctx) => {
  const run = current();
  if (!run.stopped) return execute(args, ctx);
  if (!run.aborted) return Promise.race([execute(args, ctx), run.stopped]);
  if (++run.noops % YIELD_EVERY === 0) await tick();
  return STOPPED;
};

const WRITES = ['writeFile', 'appendFile', 'mkdir', 'rm', 'cp', 'mv', 'chmod', 'symlink', 'link', 'utimes'];

export const writeGate = (adapter, stopped) => {
  for (const name of WRITES) {
    const write = adapter[name].bind(adapter);
    adapter[name] = async (...args) => (stopped() ? undefined : write(...args));
  }
  return adapter;
};

const SELF_VERSIONED = new Set(['node', 'npm', 'npx', 'qjs', 'git', 'python3', 'pip', 'gm']);
const VERSION_FLAGS = { rg: ['--version', '-V'] };

export const versionProbe = (version = JUST_BASH_VERSION) => (name, execute) => {
  if (SELF_VERSIONED.has(name)) return execute;
  const flags = VERSION_FLAGS[name] ?? ['--version'];
  return (args, ctx) => (args.length === 1 && flags.includes(args[0]) ? { stdout: `${name} (in-page shell, just-bash ${version})\n`, stderr: '', exitCode: 0 } : execute(args, ctx));
};

const CAT_VIEWS = { v: 'v', A: 'vET', e: 'vE', t: 'vT', E: 'E', T: 'T' };

const viewOf = (text, views) => {
  const lines = text.split('\n');
  const last = lines.length - 1;
  return lines.map((line, at) => {
    let shown = line;
    if (views.has('T')) shown = shown.replaceAll('\t', '^I');
    if (views.has('v')) shown = shown.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, (char) => (char === '\x7f' ? '^?' : `^${String.fromCharCode(char.charCodeAt(0) + 64)}`));
    return at === last ? shown : shown + (views.has('E') ? '$' : '') + '\n';
  }).join('');
};

export const catViews = (name, execute) => {
  if (name !== 'cat') return execute;
  return async (args, ctx) => {
    const views = new Set();
    const rest = [];
    let operands = false;
    for (const arg of args) {
      if (operands || !/^-[A-Za-z]+$/.test(arg)) {
        operands ||= arg === '--';
        rest.push(arg);
        continue;
      }
      const kept = [];
      for (const letter of arg.slice(1)) {
        if (letter in CAT_VIEWS) for (const view of CAT_VIEWS[letter]) views.add(view);
        else kept.push(letter);
      }
      if (kept.length) rest.push(`-${kept.join('')}`);
    }
    const result = await execute(views.size ? rest : args, ctx);
    return views.size ? { ...result, stdout: viewOf(result.stdout, views) } : result;
  };
};

export const wrapCommands = (bash, wrappers) => {
  for (const [name, command] of [...bash.commands]) {
    if (INTERNAL.test(name)) continue;
    bash.commands.set(name, { ...command, execute: wrappers.reduce((inner, wrap) => wrap(name, inner), command.execute.bind(command)) });
  }
};
