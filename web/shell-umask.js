import { umaskSync } from './shims/fs.js';

export const UMASK_VARIABLE = '__thebird_umask';
const DEFAULT_MASK = 0o22;

const SHIFT = { u: 6, g: 3, o: 0 };
const BITS = { r: 4, w: 2, x: 1 };

const octal = (mask) => mask.toString(8).padStart(4, '0');
const symbolic = (mask) => Object.entries(SHIFT).map(([who, shift]) => `${who}=${Object.entries(BITS).filter(([, bit]) => ((0o777 & ~mask) >> shift) & bit).map(([name]) => name).join('')}`).join(',');

const applySymbolic = (mask, spec) => {
  let allowed = 0o777 & ~mask;
  for (const clause of spec.split(',')) {
    const parsed = /^([ugoa]*)([=+-])([rwx]*)$/.exec(clause);
    if (!parsed) return null;
    const [, whoText, op, permText] = parsed;
    const who = whoText === '' || whoText.includes('a') ? ['u', 'g', 'o'] : [...new Set(whoText)];
    const perms = [...permText].reduce((sum, name) => sum | BITS[name], 0);
    for (const one of who) {
      const shift = SHIFT[one];
      if (op === '=') allowed = (allowed & ~(0o7 << shift)) | (perms << shift);
      else if (op === '+') allowed |= perms << shift;
      else allowed &= ~(perms << shift);
    }
  }
  return 0o777 & ~allowed;
};

const done = (stdout, stderr = '', exitCode = 0) => ({ stdout, stderr, exitCode });

export const umaskScope = (name, execute) => async (args, ctx) => {
  const kept = ctx.env.get(UMASK_VARIABLE);
  umaskSync(kept === undefined ? DEFAULT_MASK : Number.parseInt(kept, 8));
  return execute(args, ctx);
};

export const umaskCommand = async (args, ctx) => {
  let showSymbolic = false;
  let reusable = false;
  let at = 0;
  for (; at < args.length && /^-[Sp]+$/.test(args[at]); at++) {
    if (args[at].includes('S')) showSymbolic = true;
    if (args[at].includes('p')) reusable = true;
  }
  if (args[at] === '--') at++;
  const operand = args[at];
  if (operand !== undefined && operand.startsWith('-')) return done('', `bash: umask: ${operand}: invalid option\numask: usage: umask [-p] [-S] [mode]\n`, 2);
  const current = umaskSync();
  if (operand === undefined) {
    const shown = showSymbolic ? symbolic(current) : octal(current);
    return done(`${reusable ? `umask ${showSymbolic ? '-S ' : ''}` : ''}${shown}\n`);
  }
  const next = /^[0-7]+$/.test(operand) ? Number.parseInt(operand, 8) : /^\d+$/.test(operand) ? NaN : applySymbolic(current, operand);
  if (Number.isNaN(next) || next > 0o7777) return done('', `bash: umask: ${operand}: octal number out of range\n`, 1);
  if (next === null) return done('', `bash: umask: ${operand}: invalid symbolic mode\n`, 1);
  umaskSync(next);
  ctx.env.set(UMASK_VARIABLE, octal(next & 0o777));
  return done(showSymbolic ? `${symbolic(next & 0o777)}\n` : '');
};
