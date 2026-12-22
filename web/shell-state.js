const VARIABLE_FIELDS = ['arrays', 'associativeArrays', 'integerVars', 'lowercaseVars', 'uppercaseVars', 'declaredVars', 'exportedVars', 'directoryStack', 'previousDir'];
const ONE_CALL = /^(?:\d+|[#@*]|SHELLOPTS|BASHOPTS|BASH_ALIAS_.*)$/;
const STANDARD = new Set([0, 1, 2]);

const pick = (kept, names) => Object.fromEntries(names.filter((name) => kept[name] !== undefined).map((name) => [name, kept[name]]));

export const variablesOf = (kept) => ({
  ...pick(kept, VARIABLE_FIELDS),
  env: new Map([...kept.env].filter(([name]) => !ONE_CALL.test(name))),
});

export const sessionOf = (kept) => {
  const lasting = { ...kept, options: { ...kept.options, noexec: false } };
  delete lasting.closedStandardFds;
  for (const name of ['fileDescriptors', 'fdAliases']) if (kept[name]) lasting[name] = new Map([...kept[name]].filter(([fd]) => !STANDARD.has(fd)));
  if (kept.inputFds) lasting.inputFds = new Set([...kept.inputFds].filter((fd) => !STANDARD.has(fd)));
  return lasting;
};
