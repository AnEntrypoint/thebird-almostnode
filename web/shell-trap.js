const SIGNALS = ['HUP', 'INT', 'QUIT', 'ILL', 'TRAP', 'ABRT', 'BUS', 'FPE', 'KILL', 'USR1', 'SEGV', 'USR2', 'PIPE', 'ALRM', 'TERM', 'STKFLT', 'CHLD', 'CONT', 'STOP', 'TSTP', 'TTIN', 'TTOU', 'URG', 'XCPU', 'XFSZ', 'VTALRM', 'PROF', 'WINCH', 'IO', 'PWR', 'SYS'];
const PSEUDO = ['EXIT', 'ERR', 'DEBUG', 'RETURN'];
const UNRUN = new Set(['ERR', 'DEBUG', 'RETURN']);
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

const signalName = (spec) => {
  if (/^\d+$/.test(spec)) return Number(spec) === 0 ? 'EXIT' : SIGNALS[Number(spec) - 1] ?? null;
  const name = spec.toUpperCase().replace(/^SIG/, '');
  return SIGNALS.includes(name) || PSEUDO.includes(name) ? name : null;
};

const quoted = (text) => `'${text.replaceAll("'", "'\\''")}'`;
const shownName = (name) => (PSEUDO.includes(name) ? name : `SIG${name}`);

const LISTING = `${SIGNALS.map((name, at) => `${String(at + 1).padStart(2)}) SIG${name}`).reduce((lines, entry, at) => `${lines}${entry}${at % 5 === 4 || at === SIGNALS.length - 1 ? '\n' : '\t'}`, '')}`;

const done = (stdout, stderr = '', exitCode = 0) => ({ stdout, stderr, exitCode });

export const trapCommand = (frames) => async (args, ctx) => {
  const frame = frames.at(-1);
  if (args[0] === '-l') return done(LISTING);
  let rest = args;
  const printing = rest[0] === '-p';
  if (printing) rest = rest.slice(1);
  if (rest[0] === '--') rest = rest.slice(1);
  if (printing || rest.length === 0) {
    const wanted = rest.map(signalName);
    const lines = [...(frame?.traps ?? [])].filter(([name]) => wanted.length === 0 || wanted.includes(name)).map(([name, handler]) => `trap -- ${quoted(handler)} ${shownName(name)}\n`);
    return done(lines.join(''));
  }
  const [handler, specs] = rest.length === 1 ? ['-', rest] : [rest[0], rest.slice(1)];
  let stderr = '';
  let exitCode = 0;
  for (const spec of specs) {
    const name = signalName(spec);
    if (name === null) {
      stderr += `bash: trap: ${spec}: invalid signal specification\n`;
      exitCode = 1;
      continue;
    }
    if (!frame) continue;
    if (handler === '-') {
      frame.traps.delete(name);
      continue;
    }
    frame.traps.set(name, handler);
    if (UNRUN.has(name) && handler !== '') stderr += `bash: trap: the in-page shell does not run ${name} traps\n`;
  }
  if (frame) {
    frame.env = ctx.env;
    frame.cwd = ctx.cwd;
  }
  return done('', stderr, exitCode);
};

const definitions = (node, found) => {
  if (Array.isArray(node)) {
    for (const item of node) definitions(item, found);
    return;
  }
  if (node === null || typeof node !== 'object') return;
  const only = node.type === 'Statement' && node.pipelines?.length === 1 && node.pipelines[0].commands?.length === 1 ? node.pipelines[0].commands[0] : null;
  if (only?.type === 'FunctionDef' && typeof node.sourceText === 'string') {
    found.push(node.sourceText);
    return;
  }
  for (const value of Object.values(node)) definitions(value, found);
};

export const trapFunctions = (frames) => ({
  name: 'thebird-trap-functions',
  transform({ ast }) {
    const frame = frames.at(-1);
    if (frame) definitions(ast, frame.functions);
    return { ast };
  },
});

export const withExitTraps = (frames, run) => {
  const wrapped = async (script, options = {}) => {
    const frame = { traps: new Map(), functions: [], env: null, cwd: options.cwd };
    frames.push(frame);
    let result;
    try {
      result = await run(script, options);
    } finally {
      frames.splice(frames.lastIndexOf(frame), 1);
    }
    const handler = frame.traps.get('EXIT');
    if (!handler || options.signal?.aborted) return result;
    const env = Object.fromEntries([...(frame.env ?? [])].filter(([name]) => NAME.test(name)));
    const after = await wrapped(`${frame.functions.join('\n')}\n(exit ${result.exitCode})\n${handler}`, { ...options, stdin: '', cwd: env.PWD ?? frame.cwd, env });
    return { ...result, stdout: result.stdout + after.stdout, stderr: result.stderr + after.stderr };
  };
  return wrapped;
};
