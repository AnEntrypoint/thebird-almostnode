const NAME = '[\\w$]+';
const pattern = (source) => new RegExp(source.replaceAll('#', NAME), 'g');

const DECLARING = '[-aAfFgiIlnrtux]';
const USAGES = {
  cd: ['LPe@', 'cd [-L|[-P [-e]] [-@]] [dir]'],
  pwd: ['LP', 'pwd [-LP]'],
  type: ['afptP', 'type [-afptP] name [name ...]'],
  hash: ['lrp:dt', 'hash [-lr] [-p pathname] [-dt] [name ...]'],
  alias: ['p', 'alias [-p] [name[=value] ... ]'],
  unalias: ['a', 'unalias [-a] name [name ...]'],
  unset: ['fvn', 'unset [-f] [-v] [-n] [name ...]'],
  read: ['ersa:d:i:n:N:p:t:u:', 'read [-ers] [-a array] [-d delim] [-i text] [-n nchars] [-N nchars] [-p prompt] [-t timeout] [-u fd] [name ...]'],
  command: ['pVv', 'command [-pVv] command [arg ...]'],
  readonly: ['aAfp', 'readonly [-aAf] [name[=value] ...] or readonly -p'],
  getopts: ['', 'getopts optstring name [arg ...]'],
  jobs: ['lnprsx', 'jobs [-lnprs] [jobspec ...] or jobs -x command [args]'],
  wait: ['fnp:', 'wait [-fn] [-p var] [id ...]'],
  declare: ['aAfFgiIlnrtuxp', `declare ${DECLARING} [name[=value] ...] or declare -p [-aAfFilnrtux] [name ...]`],
  typeset: ['aAfFgiIlnrtuxp', `typeset ${DECLARING} name[=value] ... or typeset -p [-aAfFilnrtux] [name ...]`],
  export: ['fnp', 'export [-fn] [name[=value] ...] or export -p'],
  disown: ['har', 'disown [-h] [-ar] [jobspec ... | pid ...]'],
  mapfile: ['d:n:O:s:tu:C:c:', 'mapfile [-d delim] [-n count] [-O origin] [-s count] [-t] [-u fd] [-C callback] [-c quantum] [array]'],
  readarray: ['d:n:O:s:tu:C:c:', 'readarray [-d delim] [-n count] [-O origin] [-s count] [-t] [-u fd] [-C callback] [-c quantum] [array]'],
  umask: ['pS', 'umask [-p] [-S] [mode]'],
  trap: ['lp', 'trap [-lp] [[arg] signal_spec ...]'],
  enable: ['adnpsf:', 'enable [-a] [-dnps] [-f filename] [name ...]'],
  compgen: ['abcdefgjksuvo:A:G:W:F:C:X:P:S:', 'compgen [-abcdefgjksuv] [-o option] [-A action] [-G globpat] [-W wordlist] [-F function] [-C command] [-X filterpat] [-P prefix] [-S suffix] [word]'],
  complete: ['abcdefgjksuvprDEIo:A:G:W:F:C:X:P:S:', 'complete [-abcdefgjksuv] [-pr] [-DEI] [-o option] [-A action] [-G globpat] [-W wordlist] [-F function] [-C command] [-X filterpat] [-P prefix] [-S suffix] [name ...]'],
  times: ['', 'times'],
  source: ['', 'source filename [arguments]'],
  '.': ['', '. filename [arguments]'],
  builtin: ['', 'builtin [shell-builtin [arg ...]]'],
  eval: ['', 'eval [arg ...]'],
  dirs: ['clpv', 'dirs [-clpv] [+N] [-N]'],
  popd: ['n', 'popd [-n] [+N | -N]'],
  pushd: ['n', 'pushd [-n] [+N | -N | dir]'],
  fg: ['', 'fg [job_spec]'],
  bg: ['', 'bg [job_spec ...]'],
};

const HELPERS = (builtins) => `
const __thebirdUsages = new Map(${JSON.stringify(Object.entries(USAGES))});
const __thebirdJobWords = new Set(["wait", "kill", "jobs", "disown", "fg", "bg"]);
const __thebirdReason = (error) => (/ENOTDIR/.test(error?.message ?? "") ? "Not a directory" : /ELOOP/.test(error?.message ?? "") ? "Too many levels of symbolic links" : /ENAMETOOLONG/.test(error?.message ?? "") ? "File name too long" : "No such file or directory");
const __thebirdWhy = (ctx, name) => ctx.fs.stat(ctx.fs.resolvePath(ctx.state.cwd, name)).then(() => __thebirdReason(), __thebirdReason);
const __thebirdSays = (stderr, exitCode, stdout = "") => ({ stdout, stderr, exitCode });
const __thebirdRefusal = (name, args) => {
  const [letters, usage] = __thebirdUsages.get(name) ?? [];
  if (letters === undefined) return null;
  const refuse = (message) => __thebirdSays("bash: " + name + ": " + message + "\\n" + name + ": usage: " + usage + "\\n", 2);
  const stacked = name === "dirs" || name === "popd" || name === "pushd";
  for (let at = 0; /^-./.test(args[at] ?? "") && args[at] !== "--" && args[at] !== "--help"; at++) {
    if (stacked && /^-\\d+$/.test(args[at])) continue;
    for (let one = 1; one < args[at].length; one++) {
      const letter = args[at][one];
      const spot = letter === ":" ? -1 : letters.indexOf(letter);
      if (spot === -1) return refuse(stacked ? args[at] + ": invalid number" : "-" + letter + ": invalid option");
      if (letters[spot + 1] !== ":") continue;
      if (one === args[at].length - 1 && ++at >= args.length) return refuse("-" + letter + ": option requires an argument");
      break;
    }
  }
  return null;
};
const __thebirdOperands = (args) => args.slice(Math.max(0, args.findIndex((arg) => arg === "-" || arg === "--" || !arg.startsWith("-")))).filter((arg, at) => at > 0 || arg !== "--");
const __thebirdNamed = /^[a-zA-Z_][a-zA-Z0-9_]*(?:\\[[^]*\\])?(?:\\+?=[^]*)?$/;
const __thebirdBuiltin = async (ctx, name, args, skipped, run) => {
  const { state } = ctx;
  if (!skipped && state.functions.has(name)) return null;
  const refusal = __thebirdRefusal(name, args);
  if (refusal) return refusal;
  if (__thebirdJobWords.has(name)) return run("__thebird_" + name, args);
  if (name === "cd" && args.some((arg) => arg === "-" || !arg.startsWith("-")) && __thebirdOperands(args).length > 1) return __thebirdSays("bash: cd: too many arguments\\n", 1);
  if (name === "getopts" && __thebirdOperands(args).length < 2) return __thebirdSays("getopts: usage: getopts optstring name [arg ...]\\n", 2);
  if (name === "readonly" && !args.some((arg) => /^-[a-zA-Z]*f/.test(arg))) {
    const wrong = __thebirdOperands(args.filter((arg) => !arg.startsWith("-"))).filter((arg) => !__thebirdNamed.test(arg));
    if (!wrong.length) return null;
    const right = args.filter((arg) => !wrong.includes(arg));
    const rest = right.some((arg) => !arg.startsWith("-")) ? await run(name, right) : __thebirdSays("", 0);
    return { ...rest, stderr: wrong.map((arg) => "bash: readonly: \`" + arg + "': not a valid identifier\\n").join("") + rest.stderr, exitCode: 1 };
  }
  if (name === "times") return __thebirdSays("", 0, "0m0.000s 0m0.000s\\n0m0.000s 0m0.000s\\n");
  if (name === "caller") {
    const [depth] = args;
    if (depth !== undefined && !/^\\d+$/.test(depth)) return __thebirdSays("bash: caller: " + depth + ": invalid number\\ncaller: usage: caller [expr]\\n", 2);
    const names = state.funcNameStack ?? [];
    const lines = state.callLineStack ?? [];
    const files = __thebirdBashSource(state);
    if (!names.length) return __thebirdSays("", 1);
    if (depth === undefined) return __thebirdSays("", 0, lines[0] + " " + (files[1] ?? files[0] ?? "main") + "\\n");
    const at = Number(depth);
    const callers = files.length > names.length ? [...names, "main"] : names;
    return callers[at + 1] === undefined ? __thebirdSays("", 1) : __thebirdSays("", 0, lines[at] + " " + callers[at + 1] + " " + (files[at + 1] ?? files[0] ?? "main") + "\\n");
  }
  if (name === "enable") {
    const names = __thebirdOperands(args.filter((arg) => !arg.startsWith("-")));
    if (names.length) {
      const wrong = names.filter((one) => !${builtins}.has(one));
      return __thebirdSays(wrong.map((one) => "bash: enable: " + one + ": not a shell builtin\\n").join(""), wrong.length ? 1 : 0);
    }
    return __thebirdSays("", 0, args.some((arg) => arg.includes("n")) ? "" : [...${builtins}].sort().map((one) => "enable " + one + "\\n").join(""));
  }
  if (name === "logout") return __thebirdSays("bash: logout: not login shell: use \`exit'\\n", 1);
  if (name === "bind") return __thebirdSays("bash: bind: warning: line editing not enabled\\n", 0);
  return null;
};
`;

const BUILTINS = pattern('if\\(#!=="__just_bash_tee_restore"&&!(#)\\.has\\(#\\)\\)');

const PATCHES = [
  ['sourced file', 1, pattern('(let #=(#)\\.fs\\.resolvePath\\(\\2\\.state\\.cwd,(#)\\);try\\{#=await \\2\\.fs\\.readFile\\(#\\),#=#\\}catch\\(#\\)\\{#\\(#\\)\\}\\}\\}if\\(#===null\\)return #\\(`bash: \\$\\{\\3\\}: )No such file or directory'), (_, before, ctx, name) => `${before}\${await __thebirdWhy(${ctx},${name})}`],
  ['test of a folder name', 1, pattern('(async function #\\((#),#,(#)\\)\\{let (#)=#\\(\\2,\\3\\);)(switch\\(#\\)\\{case"-e":)'), (_, before, ctx, name, path, after) => `${before}if(/.\\/$/.test(${name})&&!await ${ctx}.fs.stat(${path}).then((info)=>info.isDirectory,()=>!1))return!1;${after}`],
  ['builtin dispatch', 1, pattern('(async function #\\(#,(#),(#),#,(#),(#),#,#,(#)=!1,(#)=!1,(#)=!1\\)\\{let\\{ctx:(#),runCommand:(#)\\}=#;)(if\\(\\9\\.coverage)'), (_, head, name, args, stdin, skipped, first, second, third, ctx, run, after) => `${head}let __thebirdEarly=await __thebirdBuiltin(${ctx},${name},${args},${skipped},(name,words)=>${run}(name,words,[],${stdin},!0,!1,-1,${first},${second},${third}));if(__thebirdEarly)return __thebirdEarly;${after}`],
  ['job scope of a command', 1, pattern('(,shellState:\\(\\)=>__thebirdKept\\((#)\\.state\\))'), (_, before, ctx) => `${before},jobScope:${ctx}.state.__thebirdJobs`],
  ['folder of cd -P', 1, pattern('(let #=\\()(#\\.startsWith\\("/"\\)\\?#:`\\$\\{(#)\\.state\\.cwd\\}/\\$\\{(#)\\}`)(\\)\\.split\\("/"\\)\\.filter\\(#=>#&&#!=="\\."\\),#="";[\\s\\S]*?if\\((#)\\)try)'), (_, before, logical, ctx, dir, after, physical) => `${before}${physical} ? ${ctx}.fs.resolvePath(${ctx}.state.cwd, ${dir}) : ${logical}${after}`],
  ['folder of cd', 1, pattern('(catch\\((#)\\)\\{return #\\(\\2\\),#\\(`bash: cd: \\$\\{#\\}: )No such file or directory'), (_, before, error) => `${before}\${__thebirdReason(${error})}`],
  ['folder above the root', 1, pattern('\\.slice\\(0,-1\\)\\.join\\("/"\\)\\|\\|"/";else\\{'), () => '.slice(0,-1).join("/");else{'],
  ['input redirection', 1, pattern('(catch\\((#)\\)\\{return #\\(\\2\\),#\\(#\\("",`bash: \\$\\{#\\}: )No such file or directory(\\n`,1\\),#\\)\\}\\}else if\\(#\\.operator==="<>"\\))'), (_, before, error, after) => `${before}\${__thebirdReason(${error})}${after}`],
  ['opened file', 1, pattern('(catch\\((#)\\)\\{if\\(#\\(\\2\\),!#\\)return\\{error:#\\("",`bash: \\$\\{#\\}: )No such file or directory\\n'), (_, before, error) => `${before}\${__thebirdReason(${error})}\n`],
];

export const shellBuiltins = (text) => {
  const [, builtins] = BUILTINS.exec(text) ?? [];
  if (!builtins) throw new Error('just-bash: no builtin names found; review the builtins patch before vendoring this version');
  return HELPERS(builtins) + PATCHES.reduce((patched, [what, expected, site, replace]) => {
    const count = [...patched.matchAll(site)].length;
    if (count !== expected) throw new Error(`just-bash: expected ${expected} ${what}, found ${count}; review the builtins patch before vendoring this version`);
    return patched.replace(site, replace);
  }, text);
};
