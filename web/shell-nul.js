export const nulFront = (name, execute) => {
  if (name !== 'printenv') return execute;
  return async (args, ctx) => {
    const kept = args.filter((arg) => arg !== '-0' && arg !== '--null');
    if (kept.length === args.length) return execute(args, ctx);
    const { internalOutputAccounting, ...result } = await execute(kept, ctx);
    return { ...result, stdout: (result.stdout ?? '').replaceAll('\n', '\0') };
  };
};
