import { signalNumber } from './shell-trap.js';
import { commandLinesOf, recordCommandLine } from './shell-live.js';
import { JOB_PID_VARIABLE } from './shell-jobs.js';

export const PROCESS_COMMANDS = ['ps', 'pgrep', 'pkill', 'killall'];

const SHELL_ROW = { pid: 1, ppid: 0, command: 'bash', shell: true };
const SKIPPED = new Set(['cd', 'env', 'nohup', 'exec', 'time', 'command', 'builtin']);
const WRAPPERS = new Set(['env', 'nohup', 'exec', 'time', 'command', 'builtin', 'timeout', 'nice', 'setsid', 'stdbuf', 'sudo']);
const WRAPPER_ARGUMENT = /^(?:-.*|\w+=.*|\d+(?:\.\d+)?[smhd]?)$/;

const segmentsOf = (command) => {
  const segments = [];
  let current = [];
  let word = null;
  let quote = null;
  const endWord = () => {
    if (word !== null) current.push(word);
    word = null;
  };
  const endSegment = () => {
    endWord();
    if (current.length) segments.push(current);
    current = [];
  };
  for (let at = 0; at < command.length; at++) {
    const char = command[at];
    if (quote) {
      if (char === quote) quote = null;
      else if (char === '\\' && quote === '"' && at + 1 < command.length) word += command[++at];
      else word += char;
    } else if (char === "'" || char === '"') {
      quote = char;
      word ??= '';
    } else if (char === '\\' && at + 1 < command.length) word = (word ?? '') + command[++at];
    else if (/\s/.test(char)) endWord();
    else if (/[;|&()]/.test(char) && !(char === '&' && (command[at - 1] === '>' || command[at + 1] === '>'))) endSegment();
    else word = (word ?? '') + char;
  }
  endSegment();
  return segments;
};

const done = (stdout, stderr = '', exitCode = 0) => ({ stdout, stderr, exitCode });
const basename = (word) => word.replace(/^.*\//, '');

const programOf = (command) => {
  for (const words of segmentsOf(command)) {
    const chain = chainOf(words);
    if (chain.length && !SKIPPED.has(chain.at(-1))) return chain.at(-1);
  }
  return basename(segmentsOf(command)[0]?.[0] ?? '');
};

const chainOf = (words) => {
  let at = words.findIndex((word) => !/^\w+=/.test(word));
  const names = [];
  while (at >= 0 && at < words.length) {
    const name = basename(words[at++]);
    names.push(name);
    if (!WRAPPERS.has(name)) break;
    while (at < words.length && WRAPPER_ARGUMENT.test(words[at])) at++;
  }
  return names;
};

const REDIRECTION = /^(?:\d*>>?|\d*<|&>>?|\d*>&\d*|\d*<&\d*)(.*)$/;

const argsOf = (command) => {
  for (const words of segmentsOf(command)) {
    const chain = chainOf(words);
    if (!chain.length || SKIPPED.has(chain.at(-1))) continue;
    const start = words.findIndex((word, at) => basename(word) === chain.at(-1) && words.slice(0, at).filter((earlier) => !/^\w+=/.test(earlier)).length >= chain.length - 1);
    const kept = [];
    for (let at = start; at < words.length; at++) {
      const redirection = REDIRECTION.exec(words[at]);
      if (!redirection) kept.push(words[at]);
      else if (redirection[1] === '' && !/&\d*$/.test(words[at])) at++;
    }
    return kept.join(' ');
  }
  return command;
};

const programs = (command) => segmentsOf(command).flatMap(chainOf);

const jobArgs = (row) => {
  const line = commandLinesOf(row.pid).findLast((words) => !WRAPPERS.has(basename(words[0])) && !SKIPPED.has(basename(words[0])));
  return line ? line.join(' ') : argsOf(row.command);
};

const fullTexts = (job) => {
  const recorded = commandLinesOf(job.pid).map((words) => words.join(' '));
  return [jobArgs(job), ...(recorded.length ? recorded : [argsOf(job.command)]), ...(job.runs ? [argsOf(job.runs)] : [])];
};

export const commandLines = (name, execute) => async (args, ctx) => {
  const pid = ctx.env.get(JOB_PID_VARIABLE);
  if (pid) recordCommandLine(pid, [name, ...args]);
  return execute(args, ctx);
};

const NPM_SCRIPT = /^(?:npm|pnpm|yarn)\s+(?:(start|test|stop|restart|t)\b|(?:run|run-script)\s+([^\s;&|]+))/;
const DEFAULT_SCRIPTS = { start: 'node server.js' };

export const npmScriptOf = (command, readPackage) => {
  for (const segment of segmentsOf(command)) {
    const words = segment.filter((word) => !/^\w+=/.test(word));
    const found = NPM_SCRIPT.exec(words.join(' '));
    if (!found) continue;
    const name = found[1] === 't' ? 'test' : found[1] ?? found[2];
    return readPackage()?.scripts?.[name] ?? DEFAULT_SCRIPTS[name] ?? null;
  }
  return null;
};

const texts = (job) => (job.runs ? [job.command, job.runs] : [job.command]);

const FIELDS = {
  pid: ['PID', 7, (row) => String(row.pid)],
  ppid: ['PPID', 7, (row) => String(row.ppid)],
  user: ['USER', -8, () => 'user'],
  uid: ['UID', -8, () => 'user'],
  tty: ['TTY', -8, () => 'pts/0'],
  stat: ['STAT', -4, (row) => (row.shell ? 'Ss' : 'S')],
  s: ['S', -1, () => 'S'],
  time: ['TIME', 8, () => '00:00:00'],
  etime: ['ELAPSED', 11, () => '00:00'],
  comm: ['COMMAND', -15, (row) => programOf(row.command)],
  ucomm: ['COMMAND', -15, (row) => programOf(row.command)],
  cmd: ['CMD', 0, (row) => (row.shell ? row.command : jobArgs(row))],
  args: ['COMMAND', 0, (row) => (row.shell ? row.command : jobArgs(row))],
  command: ['COMMAND', 0, (row) => (row.shell ? row.command : jobArgs(row))],
  '%cpu': ['%CPU', 4, () => '0.0'],
  '%mem': ['%MEM', 4, () => '0.0'],
};

const LAYOUTS = {
  plain: ['pid', 'tty', 'time', ['cmd', 'comm']],
  full: ['uid', 'pid', 'ppid', 'tty', 'time', 'cmd'],
  bsd: ['user', 'pid', '%cpu', '%mem', 'tty', 'stat', 'time', 'command'],
};

const table = (rows, fields, headers) => {
  const cell = ([title, width, value], row) => {
    const text = row ? value(row) : title;
    return width === 0 ? text : width < 0 ? text.padEnd(-width) : text.padStart(width);
  };
  const line = (row) => fields.map((field) => cell(field, row)).join(' ').trimEnd();
  return `${headers ? `${line(null)}\n` : ''}${rows.map((row) => `${line(row)}\n`).join('')}`;
};

const field = (name) => {
  const [key, title] = name.split('=');
  const spec = FIELDS[key.toLowerCase()];
  if (!spec) return null;
  return title === undefined ? spec : [title, spec[1], spec[2]];
};

export const psCommand = (args, jobs) => {
  const rows = [SHELL_ROW, ...jobs];
  let layout = 'plain';
  let headers = true;
  let chosen = null;
  let pids = null;
  let names = null;
  args = [...args];
  for (let at = 0; at < args.length; at++) {
    const arg = args[at];
    if (arg === '--no-headers' || arg === '--no-heading') headers = false;
    else if (/^-[eAfFlyHw]+[opC]/.test(arg)) {
      const split = /^-([eAfFlyHw]+)([opC].*)$/.exec(arg);
      args.splice(at, 1, `-${split[1]}`, `-${split[2]}`);
      at--;
    } else if (arg === '-C' || /^-C./.test(arg)) {
      const list = arg === '-C' ? args[++at] : arg.slice(2);
      if (list === undefined) return done('', 'ps: option requires an argument -- C\n', 1);
      names = new Set([...(names ?? []), ...list.split(',')]);
    } else if (arg === '-o' || arg === '--format' || arg.startsWith('-o') || arg.startsWith('--format=')) {
      const list = arg === '-o' || arg === '--format' ? args[++at] : arg.startsWith('-o') ? arg.slice(2) : arg.slice('--format='.length);
      if (list === undefined) return done('', 'ps: option requires an argument -- o\n', 1);
      const fields = list.split(/[,\s]+/).filter(Boolean).map(field);
      if (fields.includes(null)) return done('', `ps: unknown user-defined format specifier "${list}"; the in-page ps knows ${Object.keys(FIELDS).join(', ')}\n`, 1);
      chosen = [...(chosen ?? []), ...fields];
    } else if (arg === '-p' || arg === '--pid' || /^-p\d/.test(arg)) {
      const list = arg.startsWith('-p') && arg.length > 2 ? arg.slice(2) : args[++at];
      if (list === undefined) return done('', 'ps: option requires an argument -- p\n', 1);
      pids = new Set([...(pids ?? []), ...list.split(',').map(Number)]);
    } else if (/^-[eAfFlyHw]+$/.test(arg)) {
      if (/[fFl]/.test(arg)) layout = 'full';
    } else if (/^[auxwh]+$/.test(arg)) {
      if (/[au]/.test(arg) && arg.includes('u')) layout = 'bsd';
      else if (arg.includes('x') || arg.includes('a')) layout = layout === 'plain' ? 'bsdShort' : layout;
      if (arg.includes('h')) headers = false;
    } else return done('', `ps: ${arg}: not supported in the in-page shell; use ps, ps -ef, ps aux, ps -p <pid> or ps -o <fields>\n`, 1);
  }
  const listed = rows.filter((row) => (!pids || pids.has(row.pid)) && (!names || names.has(programOf(row.command))));
  if (chosen && chosen.every(([title]) => title === '')) headers = false;
  const fields = chosen ?? (layout === 'bsdShort' ? [FIELDS.pid, FIELDS.tty, FIELDS.stat, FIELDS.time, FIELDS.command] : LAYOUTS[layout].map((name) => (Array.isArray(name) ? FIELDS[name[0]] : FIELDS[name])));
  return done(table(listed, fields, headers), '', listed.length === 0 ? 1 : 0);
};

const selectJobs = (name, args, jobs) => {
  const options = { full: false, exact: false, list: false, listFull: false, count: false, newest: false, oldest: false, invert: false, signal: 15, delimiter: '\n' };
  let pattern = null;
  for (let at = 0; at < args.length; at++) {
    const arg = args[at];
    if (pattern === null && arg === '--') continue;
    if (arg === '-d' || arg === '--delimiter') options.delimiter = args[++at] ?? '\n';
    else if (name === 'pkill' && (arg === '-s' || arg === '--signal')) {
      const number = signalNumber(args[++at] ?? '');
      if (number === null) return { error: done('', `pkill: invalid signal: ${args[at]}\n`, 2) };
      options.signal = number;
    } else if (name === 'pkill' && /^-[A-Za-z0-9]+$/.test(arg) && signalNumber(arg.slice(1)) !== null && !/^-[fxnoc]+$/.test(arg)) options.signal = signalNumber(arg.slice(1));
    else if (/^-[fxlanocv]+$/.test(arg) && pattern === null) {
      if (arg.includes('f')) options.full = true;
      if (arg.includes('x')) options.exact = true;
      if (arg.includes('l')) options.list = true;
      if (arg.includes('a')) options.listFull = true;
      if (arg.includes('n')) options.newest = true;
      if (arg.includes('o')) options.oldest = true;
      if (arg.includes('c')) options.count = true;
      if (arg.includes('v')) options.invert = true;
    } else if (arg === '--full') options.full = true;
    else if (arg === '--exact') options.exact = true;
    else if (arg === '--count') options.count = true;
    else if (arg.startsWith('-') && pattern === null) return { error: done('', `${name}: ${arg}: not supported in the in-page shell; use ${name} [-f] [-x] [-l] [-a] [-n] [-o] [-c]${name === 'pkill' ? ' [-SIGNAL]' : ''} <pattern>\n`, 2) };
    else if (pattern === null) pattern = arg;
    else return { error: done('', `${name}: only one pattern can be provided\nTry \`${name} --help' for more information.\n`, 2) };
  }
  if (pattern === null) return { error: done('', `${name}: no matching criteria specified\nTry \`${name} --help' for more information.\n`, 2) };
  let regex;
  try {
    regex = new RegExp(options.exact ? `^(?:${pattern})$` : pattern);
  } catch {
    return { error: done('', `${name}: invalid regular expression: ${pattern}\n`, 2) };
  }
  let matched = jobs.filter((job) => (options.full ? fullTexts(job).some((text) => regex.test(text)) : texts(job).flatMap(programs).some((program) => regex.test(program))) !== options.invert);
  if (options.newest) matched = matched.slice(-1);
  if (options.oldest) matched = matched.slice(0, 1);
  return { options, matched };
};

const listing = (matched, options) => {
  if (options.count) return `${matched.length}\n`;
  const lines = matched.map((job) => (options.listFull ? `${job.pid} ${jobArgs(job)}` : options.list ? `${job.pid} ${programOf(job.command)}` : String(job.pid)));
  return lines.length === 0 ? '' : `${lines.join(options.delimiter)}\n`;
};

export const pgrepCommand = (args, jobs) => {
  const { error, options, matched } = selectJobs('pgrep', args, jobs);
  if (error) return error;
  return done(listing(matched, options), '', matched.length === 0 ? 1 : 0);
};

export const pkillCommand = (args, jobs, kill) => {
  const { error, options, matched } = selectJobs('pkill', args, jobs);
  if (error) return error;
  for (const job of matched) kill(job, options.signal);
  return done(options.count || options.list || options.listFull ? listing(matched, options) : '', '', matched.length === 0 ? 1 : 0);
};

export const killallCommand = (args, jobs, kill) => {
  let signal = 15;
  let quiet = false;
  const names = [];
  for (let at = 0; at < args.length; at++) {
    const arg = args[at];
    if (arg === '-s' || arg === '--signal') {
      signal = signalNumber(args[++at] ?? '');
      if (signal === null) return done('', `killall: ${args[at]}: unknown signal; killall -l lists signals.\n`, 1);
    } else if (arg === '-q' || arg === '--quiet') quiet = true;
    else if (arg === '-e' || arg === '--exact' || arg === '-w' || arg === '--wait') continue;
    else if (/^-\w+$/.test(arg) && names.length === 0 && signalNumber(arg.slice(1)) !== null) signal = signalNumber(arg.slice(1));
    else if (arg.startsWith('-') && names.length === 0) return done('', `killall: ${arg}: not supported in the in-page shell; use killall [-SIGNAL] [-s SIGNAL] [-q] <name>...\n`, 1);
    else names.push(arg);
  }
  if (names.length === 0) return done('', 'Usage: killall [-SIGNAL] [-s SIGNAL] [-q] NAME...\n', 1);
  let stderr = '';
  for (const name of names) {
    const matched = jobs.filter((job) => texts(job).flatMap(programs).includes(name));
    if (matched.length === 0 && !quiet) stderr += `${name}: no process found\n`;
    for (const job of matched) kill(job, signal);
  }
  return done('', stderr, stderr === '' ? 0 : 1);
};
