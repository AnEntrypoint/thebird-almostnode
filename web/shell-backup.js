import { posix } from 'gm-lib';
import { failed } from './shell-options.js';
import { hintFor } from './shell-report.js';
import { gnuQuote } from './shell-errors.js';

const CONTROLS = { none: 'none', off: 'none', simple: 'simple', never: 'simple', existing: 'existing', nil: 'existing', numbered: 'numbered', t: 'numbered' };
const KINDS = [['none', 'off'], ['simple', 'never'], ['existing', 'nil'], ['numbered', 't']];

export const chosenFrom = (name, given, option, groups) => {
  const all = groups.flat();
  const matches = all.filter((one) => one.startsWith(given));
  const chosen = all.includes(given) ? given : new Set(matches.map((one) => groups.findIndex((group) => group.includes(one)))).size === 1 ? matches[0] : null;
  if (chosen !== null) return { chosen: groups.find((group) => group.includes(chosen))[0] };
  return { failure: failed(`${name}: ${matches.length ? 'ambiguous' : 'invalid'} argument ${gnuQuote(given)} for ${gnuQuote(option)}\nValid arguments are:\n${groups.map((group) => `  - ${group.map(gnuQuote).join(', ')}\n`).join('')}${hintFor(name)}\n`) };
};

export const backupPlan = (name, parsed, ctx) => {
  if (!parsed.has('b') && !parsed.has('S')) return { control: 'none' };
  const typed = parsed.flags.filter(([flag, value]) => flag === 'b' && value !== null).at(-1)?.[1];
  const given = typed ?? ctx.env.get('VERSION_CONTROL') ?? 'existing';
  const { chosen, failure } = chosenFrom(name, given, typed === undefined ? '$VERSION_CONTROL' : 'backup type', KINDS);
  if (failure) return { failure };
  const suffix = parsed.get('S') ?? ctx.env.get('SIMPLE_BACKUP_SUFFIX');
  return { control: CONTROLS[chosen], suffix: suffix && !suffix.includes('/') ? suffix : '~' };
};

export const backupName = async ({ control, suffix }, path, shown, ctx) => {
  if (control !== 'simple') {
    const base = `${posix.basename(path)}.~`;
    const numbers = (await ctx.fs.readdir(posix.dirname(path))).filter((one) => one.startsWith(base) && /^\d+~$/.test(one.slice(base.length))).map((one) => Number.parseInt(one.slice(base.length), 10));
    if (control === 'numbered' || numbers.length) return { path: `${path}.~${Math.max(0, ...numbers) + 1}~`, shown: `${shown}.~${Math.max(0, ...numbers) + 1}~` };
  }
  return { path: `${path}${suffix}`, shown: `${shown}${suffix}` };
};
