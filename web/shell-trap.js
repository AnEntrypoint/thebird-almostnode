const SIGNALS = ['HUP', 'INT', 'QUIT', 'ILL', 'TRAP', 'ABRT', 'BUS', 'FPE', 'KILL', 'USR1', 'SEGV', 'USR2', 'PIPE', 'ALRM', 'TERM', 'STKFLT', 'CHLD', 'CONT', 'STOP', 'TSTP', 'TTIN', 'TTOU', 'URG', 'XCPU', 'XFSZ', 'VTALRM', 'PROF', 'WINCH', 'IO', 'PWR', 'SYS'];
const PSEUDO = ['EXIT', 'ERR', 'DEBUG', 'RETURN'];
const UNRUN = new Set(['DEBUG', 'RETURN']);
export const ERR_TRAP_VARIABLE = '__thebird_trap_err';
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

const signalName = (spec) => {
  if (/^\d+$/.test(spec)) return Number(spec) === 0 ? 'EXIT' : SIGNALS[Number(spec) - 1] ?? null;
  const name = spec.toUpperCase().replace(/^SIG/, '');
  return SIGNALS.includes(name) || PSEUDO.includes(name) ? name : null;
};

export const signalNumber = (spec) => {
  if (/^\d+$/.test(spec)) return Number(spec) <= SIGNALS.length ? Number(spec) : null;
  const at = SIGNALS.indexOf(spec.toUpperCase().replace(/^SIG/, ''));
  return at === -1 ? null : at + 1;
};

const LABELS = { 1: 'Hangup', 2: 'Interrupt', 3: 'Quit', 6: 'Aborted', 9: 'Killed', 13: 'Broken pipe', 14: 'Alarm clock', 15: 'Terminated' };

export const signalTitle = (number) => `SIG${SIGNALS[number - 1] ?? 'TERM'}`;

export const signalLabel = (number) => LABELS[number] ?? `Signal ${number}`;

const quoted = (text) => `'${text.replaceAll("'", "'\\''")}'`;
const shownName = (name) => (PSEUDO.includes(name) ? name : `SIG${name}`);

export const SIGNAL_LISTING = `${SIGNALS.map((name, at) => `${String(at + 1).padStart(2)}) SIG${name}`).reduce((lines, entry, at) => `${lines}${entry}${at % 5 === 4 || at === SIGNALS.length - 1 ? '\n' : '\t'}`, '')}`;

const done = (stdout, stderr = '', exitCode = 0) => ({ stdout, stderr, exitCode });

export const trapCommand = (frames) => async (args, ctx) => {
  const frame = frames.at(-1);
  if (args[0] === '-l') return done(SIGNAL_LISTING);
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
    if (name === 'ERR') {
      if (handler === '-' || handler === '') ctx.env.delete(ERR_TRAP_VARIABLE);
      else ctx.env.set(ERR_TRAP_VARIABLE, handler);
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
    frame.env = new Map(ctx.env);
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

export const EXIT_ENV_COMMAND = '__thebird_exit_env';

const literal = (value) => ({ type: 'Word', parts: [{ type: 'Literal', value }] });
const lastStatus = () => ({ type: 'Word', parts: [{ type: 'DoubleQuoted', parts: [{ type: 'ParameterExpansion', parameter: '?', operation: null }] }] });
const statement = (command) => ({ type: 'Statement', pipelines: [{ type: 'Pipeline', commands: [command], negated: false, timed: false, timePosix: false }], operators: [], background: false });
const literalText = (word) => (word?.type === 'Word' && word.parts.length === 1 && word.parts[0].type === 'Literal' ? word.parts[0].value : null);
const OWN_SHELL = new Set(['Subshell', 'CommandSubstitution', 'ProcessSubstitution']);

const markExits = (node) => {
  if (Array.isArray(node)) {
    for (const item of node) markExits(item);
    return;
  }
  if (node === null || typeof node !== 'object' || OWN_SHELL.has(node.type) || (node.type === 'Pipeline' && node.commands?.length > 1)) return;
  for (const value of Object.values(node)) markExits(value);
  const [command] = node.type === 'Pipeline' ? node.commands : [];
  if (command?.type !== 'SimpleCommand' || literalText(command.name) !== 'exit') return;
  const snapshot = { type: 'SimpleCommand', name: literal(EXIT_ENV_COMMAND), args: [lastStatus()], assignments: [], redirections: [] };
  node.commands = [{ type: 'Group', body: [statement(snapshot), statement(command)], redirections: [] }];
};

export const exitEnvCommand = (frames) => async ([status], ctx) => {
  const frame = frames.at(-1);
  if (frame?.traps.has('EXIT')) frame.exitEnv = Object.fromEntries(ctx.env);
  return done('', '', Number(status) || 0);
};

export const trapFunctions = (frames) => ({
  name: 'thebird-trap-functions',
  transform({ ast }) {
    const frame = frames.at(-1);
    if (frame) definitions(ast, frame.functions);
    markExits(ast);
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
    const env = Object.fromEntries(Object.entries(frame.exitEnv ?? result.env ?? Object.fromEntries(frame.env ?? [])).filter(([name]) => NAME.test(name) && name !== ERR_TRAP_VARIABLE));
    const after = await wrapped(`${frame.functions.join('\n')}\n(exit ${result.exitCode})\n${handler}`, { ...options, stdin: '', cwd: env.PWD ?? frame.cwd, env });
    return { ...result, stdout: result.stdout + after.stdout, stderr: result.stderr + after.stderr };
  };
  return wrapped;
};
