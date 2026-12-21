import { posix } from 'gm-lib';

export const LIVE_STDOUT = '__thebird_live_stdout';
export const LIVE_STDERR = '__thebird_live_stderr';

const TO_FILE = /\s+(&>>?|[12]?>>?)\s*("[^"`\\]*"|'[^']*'|[^\s'"`|;&<>()\\]+)\s*$/;
const REFERENCE = /\$\{(\w+)\}|\$(\w+)/g;

const wordOf = (word, env) => {
  if (word.startsWith("'")) return word.slice(1, -1);
  const text = word.startsWith('"') ? word.slice(1, -1) : word;
  let missing = false;
  const expanded = text.replace(REFERENCE, (whole, braced, bare) => {
    const value = env[braced ?? bare];
    if (value === undefined) missing = true;
    return value ?? '';
  });
  return missing || expanded.includes('$') || expanded === '' ? null : expanded;
};
const STDERR_TO_STDOUT = /\s+2>&1\s*$/;
const SPECIAL = /[|;&<>()`]/;

const CD_PREFIX = /^\s*cd\s+([^\s'"`$|;&<>()\\]+)\s*(?:&&|;)/;

export const liveTargets = (text, cwd, env = {}) => {
  let rest = text;
  let at = cwd;
  for (let prefix = CD_PREFIX.exec(rest); prefix; prefix = CD_PREFIX.exec(rest)) {
    at = posix.resolve(at, prefix[1]);
    rest = rest.slice(prefix[0].length);
  }
  const redirections = [];
  for (;;) {
    const joined = STDERR_TO_STDOUT.exec(rest);
    if (joined) {
      redirections.unshift({ fds: [2], to: 1 });
      rest = rest.slice(0, joined.index);
      continue;
    }
    const file = TO_FILE.exec(rest);
    if (!file) break;
    const operator = file[1];
    const target = wordOf(file[2], env);
    if (target === null) return null;
    const fds = operator.startsWith('&') ? [1, 2] : operator.startsWith('2') ? [2] : [1];
    redirections.unshift({ fds, path: posix.resolve(at, target), append: operator.endsWith('>>') });
    rest = rest.slice(0, file.index);
  }
  if (redirections.length === 0 || rest.trim() === '' || SPECIAL.test(rest)) return null;
  const table = { 1: null, 2: null };
  for (const redirection of redirections) {
    for (const fd of redirection.fds) table[fd] = redirection.to ? table[redirection.to] : redirection;
  }
  const usable = (target) => (target && target.path !== '/dev/null' ? target : null);
  const stdout = usable(table[1]);
  const stderr = usable(table[2]);
  return stdout || stderr ? { stdout, stderr } : null;
};

const encode = (target) => `${target.append ? 'a' : 'w'}${target.path}`;

export const liveEnv = (targets) => ({
  ...(targets.stdout ? { [LIVE_STDOUT]: encode(targets.stdout) } : {}),
  ...(targets.stderr ? { [LIVE_STDERR]: encode(targets.stderr) } : {}),
});

const decode = (value) => (value ? { append: value[0] === 'a', path: value.slice(1) } : null);

export const liveWriter = (append, ctx) => {
  const targets = { stdout: decode(ctx.env.get(LIVE_STDOUT)), stderr: decode(ctx.env.get(LIVE_STDERR)) };
  if (!targets.stdout && !targets.stderr) return null;
  return {
    onChunk: (stream, text) => {
      const target = targets[stream];
      if (target) append(target.path, text);
    },
    settle: (outcome) => ({
      ...outcome,
      stdout: targets.stdout?.append ? '' : outcome.stdout,
      stderr: targets.stderr?.append ? '' : outcome.exitCode === 130 ? outcome.stderr.replace(/(^|\n)cancelled\n$/, '$1') : outcome.stderr,
    }),
  };
};

export const SPAWN_SINK = '__thebird_spawn_sink';
const sinks = new Map();
let sinkCount = 0;

export const openSink = (receive) => {
  const id = String(++sinkCount);
  const entry = { receive, controls: new Set() };
  sinks.set(id, entry);
  return {
    env: { [SPAWN_SINK]: id },
    close: () => sinks.delete(id),
    kill: (name) => {
      let outcome = false;
      for (const control of entry.controls) {
        const result = control.kill(name);
        if (result === 'terminated' || (result && !outcome)) outcome = result;
      }
      return outcome;
    },
  };
};

export const sinkOf = (ctx) => sinks.get(ctx.env.get(SPAWN_SINK))?.receive ?? null;

export const controlOf = (ctx) => {
  const entry = sinks.get(ctx.env.get(SPAWN_SINK));
  if (!entry) return null;
  return (control) => {
    entry.controls.add(control);
    return () => entry.controls.delete(control);
  };
};
