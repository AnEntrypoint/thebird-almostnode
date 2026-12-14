import { Bash } from './vendor/engine-deps/deps.js';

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

export const runDate = async (args, env) => {
  plain ??= new Bash({ cwd: '/' });
  const result = await plain.exec(['date', ...stampFormat(args).map(quote)].join(' '), { env });
  return { stdout: result.stdout, stderr: result.stderr, exitCode: result.exitCode };
};
