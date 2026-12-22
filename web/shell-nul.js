const OUTPUTS = { du: { letter: '0', long: /^--null$/, valued: 'Bdt' }, printenv: { letter: '0', long: /^--null$/, valued: '' }, ls: { letter: '\0', long: /^--zero$/, valued: 'ITw', extra: ['-1'] } };

const withoutFlag = (args, letter, long, valued) => {
  const kept = [];
  let found = false;
  for (let at = 0; at < args.length; at++) {
    const arg = args[at];
    if (arg === '--') {
      kept.push(...args.slice(at));
      break;
    }
    if (arg.startsWith('--')) {
      if (long.test(arg)) found = true;
      else kept.push(arg);
      continue;
    }
    if (!arg.startsWith('-') || arg === '-') {
      kept.push(arg);
      continue;
    }
    let text = '-';
    let takes = false;
    for (let index = 1; index < arg.length; index++) {
      if (valued.includes(arg[index])) {
        text += arg.slice(index);
        takes = index === arg.length - 1;
        break;
      }
      if (arg[index] === letter) found = true;
      else text += arg[index];
    }
    if (text !== '-') kept.push(text);
    if (takes && at + 1 < args.length) kept.push(args[++at]);
  }
  return { found, args: kept };
};

export const nulFront = (name, execute) => {
  if (!Object.hasOwn(OUTPUTS, name)) return execute;
  const { letter, long, valued, extra = [] } = OUTPUTS[name];
  return async (args, ctx) => {
    const { found, args: kept } = withoutFlag(args, letter, long, valued);
    if (!found) return execute(args, ctx);
    const { internalOutputAccounting, ...result } = await execute([...extra, ...kept], ctx);
    return { ...result, stdout: (result.stdout ?? '').replaceAll('\n', '\0') };
  };
};
