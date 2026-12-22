const SIGNALS = ['HUP', 'INT', 'QUIT', 'ILL', 'TRAP', 'ABRT', 'BUS', 'FPE', 'KILL', 'USR1', 'SEGV', 'USR2', 'PIPE', 'ALRM', 'TERM', 'STKFLT', 'CHLD', 'CONT', 'STOP', 'TSTP', 'TTIN', 'TTOU', 'URG', 'XCPU', 'XFSZ', 'VTALRM', 'PROF', 'WINCH', 'IO', 'PWR', 'SYS'];
const PSEUDO = ['EXIT', 'ERR', 'DEBUG', 'RETURN'];
export const TRAP_PREFIX = '__thebird_trap_';
const INHERITED_PREFIX = '__thebird_outer_trap_';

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

const ORDER = ['EXIT', ...SIGNALS, 'DEBUG', 'ERR', 'RETURN'];
const named = (env, prefix) => [...env].filter(([key]) => key.startsWith(prefix)).map(([key, handler]) => [key.slice(prefix.length), handler]);

export const trapCommand = async (args, ctx) => {
  if (args[0] === '-l') return done(SIGNAL_LISTING);
  let rest = args;
  const printing = rest[0] === '-p';
  if (printing) rest = rest.slice(1);
  if (rest[0] === '--') rest = rest.slice(1);
  if (/^-./.test(rest[0] ?? '')) return done('', `bash: trap: ${rest[0].slice(0, 2)}: invalid option\ntrap: usage: trap [-lp] [[arg] signal_spec ...]\n`, 2);
  if (printing || rest.length === 0) {
    const wanted = rest.map(signalName);
    const bad = rest.filter((spec, at) => wanted[at] === null).map((spec) => `bash: trap: ${spec}: invalid signal specification\n`).join('');
    const held = new Map([...named(ctx.env, INHERITED_PREFIX), ...named(ctx.env, TRAP_PREFIX)]);
    const lines = ORDER.filter((name) => held.has(name) && (wanted.length === 0 || wanted.includes(name))).map((name) => `trap -- ${quoted(held.get(name))} ${shownName(name)}\n`);
    return done(lines.join(''), bad, bad ? 1 : 0);
  }
  const [handler, specs] = rest.length === 1 ? ['-', rest] : [rest[0], rest.slice(1)];
  if (rest.length === 1 && signalName(rest[0]) === null) return done('', 'trap: usage: trap [-lp] [[arg] signal_spec ...]\n', 2);
  for (const [name] of named(ctx.env, INHERITED_PREFIX)) ctx.env.delete(INHERITED_PREFIX + name);
  let stderr = '';
  for (const spec of specs) {
    const name = signalName(spec);
    if (name === null) stderr += `bash: trap: ${spec}: invalid signal specification\n`;
    else if (handler === '-') ctx.env.delete(TRAP_PREFIX + name);
    else ctx.env.set(TRAP_PREFIX + name, handler);
  }
  return done('', stderr, stderr ? 1 : 0);
};
