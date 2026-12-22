import { Bash } from './vendor/engine-deps/deps.js';
import { gnuDateSeconds } from './shell-date-parse.js';

const FIELD = /%(%|\d*N|s)/g;
const DATED = /^(-d|--date|--date=.*)$/;
const NANOS = 9;

const quote = (value) => `'${String(value).replace(/'/g, "'\\''")}'`;

const clock = () => {
  const now = performance.timeOrigin + performance.now();
  const ms = Math.floor(now);
  return { seconds: String(Math.floor(ms / 1000)), nanos: String(ms % 1000).padStart(3, '0') + String(Math.floor((now - ms) * 1e6)).padStart(6, '0') };
};

export const stampFormat = (args) => {
  const { seconds, nanos } = clock();
  const dated = args.some((arg) => DATED.test(arg));
  const nanosOf = (width) => (dated ? '0'.repeat(NANOS) : nanos).padEnd(width, '0').slice(0, width);
  return args.map((arg) => (arg.startsWith('+') ? `+${arg.slice(1).replace(FIELD, (field, kind) => {
    if (kind === '%') return field;
    if (kind === 's') return dated ? field : seconds;
    return nanosOf(kind === 'N' ? NANOS : Number(kind.slice(0, -1)));
  })}` : arg));
};

let plain = null;

const zoneOf = (env) => {
  const zone = env?.TZ;
  if (!zone) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return zone;
  } catch {
    return 'UTC';
  }
};

class InvalidDate extends Error {}

const described = (args, env) => args.map((arg, at) => {
  const inline = /^--date=(.*)$/s.exec(arg);
  const text = inline ? inline[1] : at > 0 && /^(-d|--date)$/.test(args[at - 1]) ? arg : null;
  if (text === null) return arg;
  const seconds = gnuDateSeconds(text, { zone: zoneOf(env), nowMs: Date.now() });
  if (seconds === null) return arg;
  if (Number.isNaN(seconds)) throw new InvalidDate(text);
  return inline ? `--date=@${seconds}` : `@${seconds}`;
});

export const runDate = async (args, env) => {
  plain ??= new Bash({ cwd: '/' });
  let given;
  try {
    given = described(args, env);
  } catch (error) {
    if (!(error instanceof InvalidDate)) throw error;
    return { stdout: '', stderr: `date: invalid date '${error.message}'\n`, exitCode: 1 };
  }
  const result = await plain.exec(['date', ...stampFormat(given).map(quote)].join(' '), { env });
  return { stdout: result.stdout, stderr: result.stderr, exitCode: result.exitCode };
};
