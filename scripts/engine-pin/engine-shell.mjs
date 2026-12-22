const NAME = '[\\w$]+';
const pattern = (source) => new RegExp(source.replaceAll('#', NAME), 'g');

const HELPERS = `
const __thebirdTraps = "__thebird_trap_";
const __thebirdOuterTraps = "__thebird_outer_trap_";
const __thebirdAborts = (error) => error?.name === "NounsetError" || error?.name === "BadSubstitutionError" || error?.name === "ArithmeticError";
const __thebirdNative = new Set(["trap", "printf", "test", "[", "__thebird_path", "umask", "ulimit", "alias", "unalias"]);
const __thebirdSpeakers = /^(?:wait|kill|jobs|disown|fg|bg|alias|unalias|getopts|mapfile|readarray|compgen|complete|compopt|dirs|caller|times|enable)$/;
const __thebirdNested = new Set(["eval", "source", ".", "command", "builtin"]);
const __thebirdNumbered = (ctx, text) => {
  const name = ctx.state.__thebirdShell?.name && (__thebirdBashSource(ctx.state)[0] || ctx.state.__thebirdShell.name);
  return name && text.includes("bash: ") ? text.replace(/^bash: (?!line \\d+: )/gm, name + ": line " + ctx.state.currentLine + ": ") : text;
};
const __thebirdUnread = /^bash: [^\\n]*: (?:No such file or directory|Not a directory|File name too long|Too many levels of symbolic links)\\n$/;
const __thebirdSpoken = (name, stderr) => (name === "[" || name === "test" ? stderr.replace(/^(?:bash: )?(?:test|\\[): /gm, "bash: " + name + ": ") : __thebirdSpeakers.test(name) ? stderr.replace(new RegExp("^" + name + ": (?!usage: )", "gm"), "bash: " + name + ": ") : name === "printf" ? stderr.replace(/^printf: (?!usage: )/gm, "bash: printf: ") : stderr);
const __thebirdForeign = (ctx, name, status, stderr) => ctx.state.functions.has(name) || (__thebirdNested.has(name) && !((name === "source" || name === ".") && status === 1 && __thebirdUnread.test(stderr))) || (name === "__thebird_path" && status !== 126 && status !== 127) || (name.includes("/") && status !== 126 && status !== 127) || (ctx.commands.has(name) && !__thebirdNative.has(name));
const __thebirdLabelled = (ctx, name, result) => {
  if (name === "printf" && /\uffff|\xef\xbf\xbf/.test(result.stdout)) return { ...result, stdout: result.stdout.replace(/(?:\uffff|\xef\xbf\xbf)(?=printf: )/g, __thebirdNumbered(ctx, "bash: ")), internalOutputAccounting: undefined };
  if (!result.stderr || (name !== null && __thebirdForeign(ctx, name, result.exitCode, result.stderr))) return result;
  const stderr = __thebirdNumbered(ctx, __thebirdSpoken(name, result.stderr));
  return stderr === result.stderr ? result : { ...result, stderr, internalOutputAccounting: undefined };
};
const __thebirdSetByDefault = new Set(["braceexpand", "hashall", "interactive-comments"]);
const __thebirdOptionNames = "autocd assoc_expand_once cdable_vars cdspell checkhash checkjobs checkwinsize cmdhist compat31 compat32 compat40 compat41 compat42 compat43 compat44 complete_fullquote direxpand dirspell dotglob execfail expand_aliases extdebug extglob extquote failglob force_fignore globasciiranges globskipdots globstar gnu_errfmt histappend histreedit histverify hostcomplete huponexit inherit_errexit interactive_comments lastpipe lithist localvar_inherit localvar_unset login_shell mailwarn no_empty_cmd_completion nocaseglob nocasematch nullglob progcomp progcomp_alias promptvars restricted_shell shift_verbose sourcepath xpg_echo".split(" ");
const __thebirdOptionsOn = new Set("checkwinsize cmdhist complete_fullquote extquote force_fignore globasciiranges globskipdots hostcomplete interactive_comments progcomp promptvars sourcepath".split(" "));
let __thebirdOptionsChanged;
const __thebirdShellOptions = (options) => __thebirdOptionNames.filter((name) => options[name] ?? __thebirdOptionsOn.has(name)).join(":");
const __thebirdShopt = (ctx, args, setOptions) => {
  const done = (stdout, stderr, exitCode) => ({ stdout, stderr, exitCode });
  const flags = new Set();
  let at = 0;
  for (; /^-./.test(args[at] ?? ""); at++) {
    if (args[at] === "--") {
      at++;
      break;
    }
    for (const letter of args[at].slice(1)) {
      if (!"supqo".includes(letter)) return done("", "bash: shopt: -" + letter + ": invalid option\\nshopt: usage: shopt [-pqsu] [-o] [optname ...]\\n", 2);
      flags.add(letter);
    }
  }
  const names = args.slice(at);
  if (flags.has("s") && flags.has("u")) return done("", "bash: shopt: cannot set and unset shell options simultaneously\\n", 1);
  if (flags.has("o")) {
    const result = setOptions(names, flags.has("s"), flags.has("u"), flags.has("p"), flags.has("q"));
    return { ...result, stderr: result.stderr.replace(/^shopt: /gm, "bash: shopt: ") };
  }
  const options = ctx.state.shoptOptions;
  const isOn = (name) => options[name] ?? __thebirdOptionsOn.has(name);
  const line = (name) => (flags.has("p") ? "shopt " + (isOn(name) ? "-s " : "-u ") + name : name.padEnd(15) + "\\t" + (isOn(name) ? "on" : "off")) + "\\n";
  if (!names.length) {
    const shown = __thebirdOptionNames.filter((name) => (flags.has("s") ? isOn(name) : flags.has("u") ? !isOn(name) : true));
    return done(flags.has("q") ? "" : shown.map(line).join(""), "", 0);
  }
  let stdout = "";
  let stderr = "";
  let exitCode = 0;
  for (const name of names) {
    if (!__thebirdOptionNames.includes(name)) {
      stderr += "bash: shopt: " + name + ": invalid shell option name\\n";
      exitCode = 1;
    } else if (flags.has("s") || flags.has("u")) {
      options[name] = flags.has("s");
      __thebirdOptionsChanged(ctx);
    } else {
      if (!isOn(name)) exitCode = 1;
      if (!flags.has("q")) stdout += line(name);
    }
  }
  return done(stdout, stderr, exitCode);
};
const __thebirdDeclaring = new Set(["local", "declare", "typeset"]);
const __thebirdRan = async (ctx, name, run) => {
  try {
    return __thebirdLabelled(ctx, name, await run());
  } catch (error) {
    if (!error?.__thebirdReadonly || ctx.state.functions.has(name) || __thebirdNested.has(name)) throw error;
    return __thebirdLabelled(ctx, name, { stdout: error.stdout, stderr: __thebirdDeclaring.has(name) ? error.stderr.replace("bash: ", "bash: " + name + ": ") : error.stderr, exitCode: 1 });
  }
};
const __thebirdTold = (ctx, error) => {
  if (typeof error?.stderr === "string") error.stderr = __thebirdNumbered(ctx, error.stderr);
  return error;
};
const __thebirdLocked = (error) => Object.assign(error, { __thebirdShown: true, __thebirdReadonly: true });
const __thebirdHandled = async (ctx, value) => {
  const { state } = ctx;
  const status = state.lastExitCode;
  const busy = state.__thebirdInTrap;
  const leaving = state.__thebirdTrapStatus;
  state.__thebirdInTrap = true;
  state.__thebirdTrapStatus = status;
  try {
    return await ctx.executeScript(__thebirdTrapScript(value));
  } finally {
    state.__thebirdInTrap = busy;
    state.__thebirdTrapStatus = leaving;
    state.lastExitCode = status;
    state.env.set("?", String(status));
  }
};
const __thebirdAfter = async (ctx, result, value) => {
  try {
    return { ...__thebirdJoined(result, await __thebirdHandled(ctx, value)), exitCode: result.exitCode };
  } catch (error) {
    error?.prependOutput?.(__thebirdText(result), result.stderr);
    throw error;
  }
};
const __thebirdDelivered = async (ctx, result) => {
  const { state } = ctx;
  let settled = result;
  while (state.__thebirdShell.mail.queue.length) {
    const { name, number } = state.__thebirdShell.mail.queue.shift();
    const value = state.env.get(__thebirdTraps + name);
    if (value !== "") settled = await __thebirdAfter(ctx, settled, value ?? "exit " + (128 + number));
  }
  return settled;
};
const __thebirdUnrunnable = /^bash: ([^\\n]*): (command not found|No such file or directory|Permission denied|Is a directory)\\n$/;
const __thebirdExec = async (ctx, args, run) => {
  const { state } = ctx;
  let at = 0;
  let clear = false;
  for (; at < args.length && args[at].startsWith("-") && args[at] !== "--"; at++) {
    const letters = args[at].slice(1);
    const named = letters.indexOf("a");
    const wrong = [...(named === -1 ? letters : letters.slice(0, named))].find((letter) => letter !== "c" && letter !== "l") ?? (letters ? undefined : "");
    if (wrong !== undefined) return { stdout: "", stderr: "bash: exec: -" + wrong + ": invalid option\\nexec: usage: exec [-cl] [-a name] [command [argument ...]] [redirection ...]\\n", exitCode: 2 };
    clear ||= letters.slice(0, named === -1 ? undefined : named).includes("c");
    if (named === letters.length - 1 && named !== -1) at++;
  }
  const words = [...(clear ? ["env", "-i"] : []), ...args.slice(args[at] === "--" ? at + 1 : at)];
  if (words.length === (clear ? 2 : 0)) return { stdout: "", stderr: "", exitCode: 0, internalStdinConsumed: 0 };
  const result = await run(words[0], words.slice(1));
  const word = words[0] === "__thebird_path" ? words[1] : words[0];
  const stream = result.stderr ? "stderr" : "stdout";
  const refused = (result.exitCode === 126 || result.exitCode === 127) && __thebirdUnrunnable.exec(result[stream]);
  const missed = refused && refused[1] === word;
  if (missed) {
    const file = ctx.fs.resolvePath(state.cwd, word);
    Object.assign(result, { [stream]: refused[2] === "command not found" ? "bash: exec: " + word + ": not found\\n" : refused[2] === "No such file or directory" ? "bash: " + file + ": " + refused[2] + "\\n" : "bash: " + file + ": " + refused[2] + "\\nbash: exec: " + file + ": cannot execute: " + refused[2] + "\\n" });
    if (state.shoptOptions?.execfail || !(state.__thebirdShell?.name || state.__thebirdInner)) return result;
  } else state.env.delete(__thebirdTraps + "EXIT");
  state.__thebirdExeced = { status: result.exitCode };
  return { ...result, internalProducerOmitsShellPrefix: true };
};
const __thebirdDebugged = new Set(["SimpleCommand", "ConditionalCommand", "ArithmeticCommand", "For", "Case"]);
const __thebirdSourceOf = (node) => {
  if (node.type === "SimpleCommand") return __thebirdCommandText(node);
  const text = SOURCE({ type: "Script", statements: [{ type: "Statement", pipelines: [{ type: "Pipeline", commands: [{ ...node, redirections: [] }], negated: false }], operators: [], background: false }] });
  return node.type === "For" ? text.replace(/;?\\s*do\\b[^]*$/, "") : node.type === "Case" ? text.replace(/(\\sin)\\s[^]*$/, "$1") + " " : text;
};
const __thebirdHooked = async (ctx, node, run) => {
  const { state } = ctx;
  if (state.__thebirdExeced && !state.__thebirdInTrap && !__thebirdInternal(node)) throw new STOP(state.__thebirdExeced.status, "", "");
  const watched = __thebirdDebugged.has(node.type) && !__thebirdInternal(node) && (node.type !== "SimpleCommand" || Boolean(node.name) || node.assignments.length > 0);
  const named = node.type === "SimpleCommand" && Boolean(node.name) && !__thebirdInternal(node);
  const debug = watched && !state.__thebirdInTrap && (state.options.functrace || !(state.callDepth > 0)) ? state.env.get(__thebirdTraps + "DEBUG") : undefined;
  const first = named ? node.name.parts[0] : null;
  const called = named && node.name.parts.length === 1 && first.type === "Literal" && state.functions.has(first.value);
  const sourced = named && first.type === "Literal" && (first.value === "source" || first.value === ".");
  const returns = called && !state.options.functrace ? state.env.get(__thebirdTraps + "RETURN") : undefined;
  let lead = null;
  if (debug) {
    state.__thebirdCommand = __thebirdSourceOf(node);
    if (node.line !== undefined) state.currentLine = node.line;
    lead = await __thebirdHandled(ctx, debug);
  }
  if (returns !== undefined) state.env.delete(__thebirdTraps + "RETURN");
  let result;
  try {
    result = await run();
  } catch (error) {
    if (typeof error?.stderr === "string") {
      error.stderr = __thebirdNumbered(ctx, error.stderr);
      if (lead) error.prependOutput?.(__thebirdText(lead), lead.stderr);
    }
    throw error;
  }
  if (lead) result = { ...__thebirdJoined(lead, result) };
  if (called || sourced) {
    const after = state.env.get(__thebirdTraps + "RETURN");
    if (after) result = await __thebirdAfter(ctx, result, after);
    else if (returns !== undefined) state.env.set(__thebirdTraps + "RETURN", returns);
  }
  return state.__thebirdShell?.mail?.queue.length && !state.__thebirdInner && !state.__thebirdInTrap ? __thebirdDelivered(ctx, result) : result;
};
const __thebirdEntered = (ctx) => {
  const { state } = ctx;
  const mail = state.__thebirdShell?.mail;
  if (mail && !state.__thebirdInner) mail.names = new Set([...state.env.keys()].filter((name) => name.startsWith(__thebirdTraps)).map((name) => name.slice(__thebirdTraps.length)));
  state.__thebirdInner = (state.__thebirdInner ?? 0) + 1;
  for (const [name, value] of [...state.env]) {
    if (!name.startsWith(__thebirdTraps) || value === "") continue;
    state.env.set(__thebirdOuterTraps + name.slice(__thebirdTraps.length), value);
    if (!(name.endsWith("_ERR") && state.options.errtrace)) state.env.delete(name);
  }
};
const __thebirdLeft = (ctx) => {
  ctx.state.__thebirdInner -= 1;
  ctx.state.__thebirdExeced = undefined;
  if (!ctx.state.__thebirdInner && ctx.state.__thebirdShell?.mail) ctx.state.__thebirdShell.mail.names = null;
};
const __thebirdArithmetic = (error, text, label = "") => {
  if (error?.name !== "ArithmeticError" || error.__thebirdShown) return error;
  const token = /error token is/.test(error.message) ? null : error.message.startsWith("division by 0") ? /[/%]\\s*([^/%]*)$/.exec(text)?.[1] : error.message.startsWith("value too great") ? /\\b0\\d*[89]\\d*/.exec(text)?.[0] : null;
  error.stderr = "bash: " + label + (text ? text.trimStart() + ": " : "") + error.message + (token ? " (error token is \\"" + token + "\\")" : "") + "\\n";
  error.__thebirdShown = true;
  return error;
};
const __thebirdUnset = (name, given, message) => Object.assign(message, { exitCode: 127, __thebirdUnset: true, stderr: "bash: " + name + ": " + (given ?? "parameter null or not set") + "\\n" });
`;

const PATCHES = [
  ['command hook', 1, pattern('(=__thebirdOuterFirst\\((this\\.ctx),)await (this\\.executeCommandInner\\((#),#,#\\))\\)'), (_, before, ctx, run, node) => `${before}await __thebirdHooked(${ctx},${node},()=>${run}))`],
  ['command label', 1, pattern('(=)(await this\\.runCommand\\((#),#,#,#,!1,!1,#,#,#,#\\.stdinUnavailable\\))'), (_, before, run, name) => `${before}await __thebirdRan(this.ctx,${name},async()=>${run})`],
  ['redirection error label', 1, pattern('(error:await #\\((#),)(#)(,#>0,#\\)\\};return #\\?)'), (_, before, ctx, result, after) => `${before}__thebirdLabelled(${ctx},null,${result})${after}`],
  ['branch errors', 1, pattern('(catch\\((#)\\)\\{if\\()(#\\(\\2\\)\\|\\|(?:\\2 instanceof #\\|\\|){3}\\2 instanceof #\\)throw \\2\\.prependOutput\\(#\\.stdout,#\\.stderr\\),\\2;return #\\(\\2\\),#\\.appendUnaccounted\\()'), (_, before, error, after) => `${before}__thebirdAborts(${error})||${after}`],
  ['loop errors', 1, pattern('(;if\\()((#) instanceof #(?:\\|\\|\\3 instanceof #){3}\\)return \\3\\.prependOutput\\(#,#\\),\\{action:"rethrow")'), (_, before, after, error) => `${before}__thebirdAborts(${error})||${after}`],
  ['prefix assignment message', 2, pattern('(if\\(#\\((#),#\\)\\)\\{if\\(#\\.name\\)return #\\+=)(`bash: \\$\\{#\\}: readonly variable\\n`)'), (_, before, ctx, message) => `${before}__thebirdNumbered(${ctx},${message})`],
  ['exit status in a trap', 1, pattern('(if\\(#\\.length===0\\)#=)(#)\\.state\\.lastExitCode;(else\\{let #=#\\[0\\];if\\(#===""\\|\\|!)'), (_, before, ctx, after) => `${before}${ctx}.state.__thebirdTrapStatus??${ctx}.state.lastExitCode;${after}`],
  ['command name in a trap', 1, pattern('this\\.ctx\\.state\\.__thebirdInErr\\|\\|(this\\.ctx\\.substitutionDepth>0\\|\\|__thebirdInternal)'), (_, after) => `this.ctx.state.__thebirdInErr||this.ctx.state.__thebirdInTrap||${after}`],
  ['functrace flag', 1, /\["T",null\]/g, () => '["T","functrace"]'],
  ['functrace option', 1, /\["functrace",null\]/g, () => '["functrace","functrace"]'],
  ['two test operands', 1, pattern('(\\?(#)\\(`test: \\$\\{(#)\\}: unary operator expected\\n`,2\\):)#\\("","",1\\)'), (_, before, failed, operand) => `${before}${failed}(\`test: \${${operand}}: unary operator expected\n\`,2)`],
  ['three test operands', 1, pattern('(if\\((#)==="\\("&&(#)==="\\)"\\)return #\\((#)!==""\\))\\}(if\\(#\\.length===4\\)\\{if\\(#\\[0\\]==="!"\\))'), (_, before, first, last, middle, after) => `${before};if(${first}!=="!"&&${first}!=="("&&!/^-[ao]$/.test(${middle}))return{stdout:"",stderr:\`test: \${${middle}}: binary operator expected\n\`,exitCode:2}}${after}`],
  ['integer operands', 1, pattern('(let (#)=#\\((#)\\),(#)=#\\((#)\\);)return!\\2\\.valid\\|\\|!\\4\\.valid\\?'), (_, before, first, left, second, right) => `${before}${left}.trim()===""&&(${first}={valid:!1});${right}.trim()===""&&(${second}={valid:!1});return!${first}.valid||!${second}.valid?`],
  ['exec builtin', 1, pattern('if\\((#)==="exec"\\)\\{if\\((#)\\.length===0\\)return #;let\\[#,\\.\\.\\.#\\]=\\2;return\\{\\.\\.\\.await (#)\\(#,#,\\[\\],(#),!1,!1,-1,(#),(#),(#)\\),internalProducerOmitsShellPrefix:!0\\}\\}'), (_, name, args, run, stdin, ...rest) => `if(${name}==="exec")return await __thebirdExec(EXEC_CONTEXT,${args},(name,words)=>${run}(name,words,[],${stdin},!0,!1,-1,${rest.slice(0, 3).join(',')}));`],
  ['exec without a command', 1, pattern('(if\\(#==="exec"&&\\((#)\\.length===0\\|\\|)(\\2\\[0\\]==="--")\\)\\)'), (_, before, args, dashes) => `${before}${args}.length===1&&${dashes}))`],
  ['set usage', 1, /(var [\w$]+=`)set: usage: set \[-eux\][\s\S]*?Disable xtrace\n`/g, (_, before) => `${before}set: usage: set [-abefhkmnptuvxBCEHPT] [-o option-name] [--] [-] [arg ...]\n\``],
  ['set option names', 2, pattern('(let (#)=`bash: set: \\$\\{#\\}: invalid option name\\n)\\$\\{#\\}(`;if\\(#\\.state\\.options\\.posix\\)throw new #\\()1(,"",\\2\\);return #\\(\\2)\\)'), (_, before, name, middle, after) => `${before}${middle}2${after},2)`],
  ['set options', 2, pattern('(let (#)=`bash: set: (?:\\$\\{[^}]*\\})+: invalid option\\n\\$\\{#\\}`;if\\(#\\.state\\.options\\.posix\\)throw new #\\()1(,"",\\2\\);return #\\(\\2)\\)'), (_, before, name, after) => `${before}2${after},2)`],
  ['set option list', 1, pattern('`\\$\\{(#)\\.padEnd\\(16\\)\\}(\\$\\{(#)\\.state\\.options\\[\\1\\]\\?"on":"off"\\}`\\),#=#\\.map\\(\\1=>`)\\$\\{\\1\\.padEnd\\(16\\)\\}off`'), (_, name, after, ctx) => `\`\${${name}.padEnd(15)}\t${after}\${${name}.padEnd(15)}\t\${${ctx}.state.options[${name}]??__thebirdSetByDefault.has(${name})?"on":"off"}\``],
  ['set option commands', 1, pattern('(`set \\$\\{(#)\\.state\\.options\\[(#)\\]\\?"-o":"\\+o"\\} \\$\\{\\3\\}`\\),#=#\\.map\\(\\3=>`set )\\+o \\$\\{\\3\\}`'), (_, before, ctx, name) => `${before}\${${ctx}.state.options[${name}]??__thebirdSetByDefault.has(${name})?"-o":"+o"} \${${name}}\``],
  ['found script', 1, pattern('if\\("error"in (#)\\)return \\1\\.error==="permission_denied"\\?#\\(`bash: \\$\\{(#)\\}: Permission denied\\n`,126\\):#\\(`bash: \\$\\{\\2\\}: No such file or directory\\n`,127\\);if\\("script"in \\1\\)return (\\2\\.includes\\("/"\\)\\|\\|\\([\\s\\S]*?\\)),await #\\(\\1\\.path,(#),(#)\\);'), (_, found, name, hashed, args, stdin) => `if("error"in ${found}||"script"in ${found})return "script"in ${found}&&(${hashed}),await __thebirdContext.runCommand("__thebird_path",[${name}.includes("/")?${name}:${found}.path,...${args}],[],${stdin},!0,!0,-1,!1,__thebirdProvided,__thebirdUnavailable);`],
  ['found script context', 1, pattern('(async function #\\((#),#,#,#,#,(#)=!1,(#)=!1\\)\\{)(let\\{ctx:#,buildExportedEnv:#,executeUserScript:#\\}=\\2,)'), (_, head, context, provided, unavailable, body) => `${head}let __thebirdContext=${context},__thebirdProvided=${provided},__thebirdUnavailable=${unavailable};${body}`],
  ['command search', 1, pattern('(let #=\\(#\\?\\?#\\.state\\.env\\.get\\("PATH"\\)\\?\\?"/usr/bin:/bin"\\)\\.split\\(":"\\);for\\(let #[\\s\\S]*?if\\()(#)(\\)\\{if\\(#&&!#\\)return\\{script:!0,path:(#)\\};if\\(!#\\)return\\{script:!0,path:\\4\\}\\})(\\}catch[\\s\\S]*?path:`/usr/bin/\\$\\{#\\}`\\}\\})return null'), (_, before, runnable, found, path, after) => `let __thebirdDenied;${before}${runnable}${found}else __thebirdDenied??=${path};${after}return __thebirdDenied?{error:"permission_denied",path:__thebirdDenied}:null`],
  ['hashed command', 1, pattern('(let (#)=await #\\((#)\\);\\2&&\\(#\\?#\\+=`\\$\\{\\2\\}\\n`:#\\?#\\+=`file\\n`:#\\+=)`\\$\\{\\3\\} is \\$\\{\\2\\}\\n`'), (_, before, path, name) => `${before}t.state.hashTable?.get(${name})===${path}?\`\${${name}} is hashed (\${${path}})\n\`:\`\${${name}} is \${${path}}\n\``],
  ['shell options', 1, pattern('(function (#)\\(#\\)\\{let #=\\[\\];for\\(let # of #\\))[^}]*\\}(function (#)\\((#)\\)\\{\\5\\.state\\.env\\.set\\("BASHOPTS",\\2\\(\\5\\.state\\.shoptOptions\\)\\)\\})'), (_, before, name, setter, update) => `function ${name}(options){return __thebirdShellOptions(options)}${setter}__thebirdOptionsChanged=${update};`],
  ['shell option list', 4, pattern('`(\\$\\{#\\})\\t\\t(off|\\$\\{#\\?"on":"off"\\})`,#,#\\)'), (whole, name, value) => whole.replace(name, name.replace('}', '.padEnd(15)}')).replace('\t\t', '\t')],
  ['shell option listing', 1, pattern('(let #=#\\.includes\\((#)\\),#=#\\.get\\(\\2\\),#=)(#\\|\\|!#)\\?!1:(#\\.state\\.options\\[#\\];)(#&&!#\\|\\|#&&#\\|\\|#\\.push\\(#\\?`set \\$\\{#\\?"-o":"\\+o"\\} \\$\\{\\2\\}`:`\\$\\{\\2)\\}\\t\\t'), (_, before, name, ignored, state, after) => `${before}${ignored}?__thebirdSetByDefault.has(${name}):${state}${after}.padEnd(15)}\t`],
  ['unbound positional parameter', 1, pattern('super\\(`\\$\\{(#)\\}: unbound variable`,(#),`bash: \\$\\{\\1\\}: unbound variable\\n`\\)'), (_, name, output) => `super(\`\${${name}}: unbound variable\`,${output},\`bash: \${/^\\d$/.test(${name})?"$":""}\${${name}}: unbound variable\n\`)`],
  ['unset without -v', 1, pattern('(if\\(!#\\(#\\)\\)\\{#\\+=`bash: unset: \\\\`\\$\\{#\\}\': not a valid identifier\\n`,#=1;continue\\}[\\s\\S]*?if\\(!#\\(#\\)\\)\\{)#\\+=`bash: unset: \\\\`\\$\\{#\\}\': not a valid identifier\\n`,#=1;'), (_, before) => before],
  ['declared name with a value', 1, pattern('(let #=(#)\\.indexOf\\("="\\),(#)=\\2\\.slice\\(0,#\\),#=\\2\\.slice\\(#\\+1\\);if\\(!/[^/]*/\\.test\\(\\3\\)\\)\\{#\\+=`bash: )typeset: \\\\`\\$\\{\\3\\}'), (_, before, word) => `${before}declare: \\\`\${${word}}`],
  ['declared name', 1, /bash: typeset: (?=\\`\$\{[\w$]+\}': not a valid identifier)/g, () => 'bash: declare: '],
  ['shopt builtin', 1, pattern('(function #\\((#),(#)\\)\\{)(let #=\\2\\.limits\\.maxArrayElements;if\\(\\3\\.length>#\\)throw new #\\(`shopt: argument limit exceeded)([\\s\\S]*?if\\(#\\)return (#)\\(\\2,#,#,#,#,#\\);)'), (_, head, ctx, args, before, after, options) => `${head}return __thebirdShopt(${ctx},${args},(names,set,unset,print,quiet)=>${options}(${ctx},names,set,unset,print,quiet));${before}${after}`],
  ['usage message', 1, /`bash: (getopts: usage: )/g, (_, usage) => `\`${usage}`],
  ['group errors', 1, pattern('(if\\(#\\((#)\\),#\\(\\2\\)\\|\\|)(\\2 instanceof #\\|\\|\\2 instanceof #\\)throw \\2\\.prependOutput\\(#\\.stdout,#\\.stderr\\),\\2;return #\\.append\\("stderr",)'), (_, before, error, after) => `${before}__thebirdAborts(${error})||${after}`],
  ['subshell errors', 1, pattern('(#\\.build\\()(#)\\.exitCode\\)\\):\\((#)\\.append\\("stderr",`\\$\\{#\\(\\2\\)\\}\\n`\\),'), (_, build, error, output) => `${build}${error}.__thebirdUnset?1:${error}.exitCode)):(${output}.append("stdout",${error}.stdout??""),${output}.append("stderr",${error}.stderr||\`\${${error}.message}\n\`),`],
  ['pipeline errors', 1, pattern('(\\{if\\(#\\((#)\\),)(\\2 instanceof #\\)(#)=\\{stdout:\\2\\.stdout,stderr:\\2\\.stderr,exitCode:1\\};else if\\(\\2 instanceof #&&(#)\\.commands\\.length>1\\))'), (_, before, error, after, result, node) => `${before}__thebirdAborts(${error})&&${node}.commands.length>1)${result}={stdout:${error}.stdout,stderr:${error}.stderr,exitCode:${error}.name==="NounsetError"?127:1};else if(${after}`],
  ['pipeline segments', 1, pattern('((#)\\?\\.\\(\\),)(#&&!#&&\\(__thebirdOuterOutput\\+=__thebirdAttach\\((#)\\)\\))'), (_, restore, saved, after, ctx) => `${restore}${saved}&&(${ctx}.state.__thebirdExeced=void 0),${after}`],
  ['unbound variable status', 1, pattern('(if\\((#) instanceof #\\)return #\\.append\\("stdout",\\2\\.stdout,\\2\\.internalOutputAccounting\\.stdout\\),#\\.append\\("stderr",\\2\\.stderr,\\2\\.internalOutputAccounting\\.stderr\\),(#)=)1(,this\\.ctx\\.state\\.lastExitCode=\\3,this\\.ctx\\.state\\.env\\.set\\("\\?",String\\(\\3\\)\\),\\{\\.\\.\\.#\\.build\\(\\3\\),exitCode:\\3,env:#\\(this\\.ctx\\.state\\.env\\)\\};if\\(\\2 instanceof #\\)return #\\.append\\("stdout",\\2\\.stdout,\\2\\.internalOutputAccounting\\.stdout\\),#\\.append\\("stderr",\\2\\.stderr,\\2\\.internalOutputAccounting\\.stderr\\),\\3=1,)'), (_, before, error, status, after) => `${before}this.ctx.state.__thebirdShell?.name&&!this.ctx.state.__thebirdInner?127:1${after}`],
  ['discarded line', 1, pattern('(for\\(let (#) of (#)\\.statements\\)\\{)(this\\.ctx\\.executionScope\\.throwIfAborted\\("script"\\);try\\{[\\s\\S]*?)(String\\(#\\)\\);)continue\\}'), (_, before, statement, script, middle, after) => `${before}if(${script}.__thebirdDiscarded!==void 0){if(${statement}.line===${script}.__thebirdDiscarded)continue;delete ${script}.__thebirdDiscarded}${middle}${after}${script}.__thebirdDiscarded=this.ctx.state.currentLine;continue}`],
  ['arithmetic expansion', 1, pattern('(case"ArithmeticExpansion":)\\{(let #=(#)\\.expression\\.originalText;[\\s\\S]*?return String\\(await #\\(#,\\3\\.expression\\.expression,!0\\)\\)\\})(case"BraceExpansion":)'), (_, label, body, node, next) => `${label}try{${body}catch(__thebirdError){throw __thebirdArithmetic(__thebirdError,${node}.expression.originalText??"")}${next}`],
  ['arithmetic command', 1, pattern('(async executeArithmeticCommand\\((#)\\)\\{[\\s\\S]*?catch\\((#)\\)\\{)(if\\(#\\(\\3\\),\\3 instanceof #\\)throw \\3;return (#)\\()'), (_, before, node, error, after, failed) => `${before}if(${error}?.name==="ArithmeticError")return ${failed}(__thebirdNumbered(this.ctx,__thebirdArithmetic(${error},${node}.expression.rawText??${node}.expression.originalText??"","((: ").stderr));__thebirdTold(this.ctx,${error});${after}`],
  ['conditional command', 1, pattern('(async executeConditionalCommand\\((#)\\)\\{[\\s\\S]*?catch\\((#)\\)\\{)(if\\(#\\(\\3\\),\\3 instanceof #\\)throw \\3;let #=\\3 instanceof #\\?1:2;return (#)\\()'), (_, before, node, error, after, failed) => `${before}if(${error}?.name==="ArithmeticError")return ${failed}(__thebirdNumbered(this.ctx,__thebirdArithmetic(${error},"","[[: ").stderr));__thebirdTold(this.ctx,${error});${after}`],
  ['let expression', 1, pattern('catch\\((#)\\)\\{(if\\(#\\(\\1\\),\\1 instanceof #\\)throw \\1;return (#)\\(`bash: let: \\$\\{(#)\\}: )'), (_, error, after, failed, text) => `catch(${error}){if(${error}?.name==="ArithmeticError")return ${failed}(__thebirdArithmetic(${error},${text},"let: ").stderr);${after}`],
  ['readonly variable', 1, pattern('(function #\\(#,(#),(#)="bash"\\)\\{if\\(#\\(#,\\2\\)\\)\\{let (#)=`\\$\\{\\3\\}: \\$\\{\\2\\}: readonly variable\\n`;)throw new #\\(1,"",\\4\\)'), (match, before, variable, label, message) => `${before}throw __thebirdLocked(new ERROR("readonly","",${message}))`],
  ['shift message', 1, pattern('let (#)=`bash: shift: shift count out of range\\n`;'), (_, message) => `let ${message}="";`],
  ['return message', 1, pattern('return (#)\\(("bash: return: can only `return\' from a function or sourced script\\\\n")\\)'), (_, failed, message) => `return ${failed}(${message},2)`],
  ['stray loop control', 2, pattern('(\\{if\\(#\\.state\\.parentHasLoopContext\\)throw new #;return )#(\\}if\\(#\\.length>1\\)throw new #\\(1,"",`bash: (break|continue): )'), (_, before, after, name) => `${before}{stdout:"",stderr:"bash: ${name}: only meaningful in a \`for', \`while', or \`until' loop\\n",exitCode:0}${after}`],
  ['function source', 1, pattern('(sourceFile:#\\.sourceFile\\?\\?__thebirdBashSourceChain\\((#)\\.state\\)\\[0\\]\\?\\?\\2\\.state\\.currentSource)\\?\\?"main"'), (_, before, ctx) => `${before}??(${ctx}.state.__thebirdShell?.name?"environment":"main")`],
  ['unset parameter', 1, pattern('let (#)=(#)\\.word\\?(await #\\(#,\\2\\.word\\.parts,#\\.inDoubleQuotes\\)):`\\$\\{(#)\\}: parameter null or not set`;throw new (#)\\(1,"",`bash: \\$\\{\\1\\}\\n`\\)'), (_, message, node, expanded, name, error) => `let ${message}=${node}.word&&${node}.word.parts.some((part)=>part.type!=="Literal"||part.value!=="")?${expanded}:void 0;throw __thebirdUnset(${name},${message},new ${error}(1))`],
  ['shell identity', 1, pattern('(,signal:(#)\\.signal,extraArgs:\\2\\.args)\\}'), (_, before, options) => `${before},__thebirdShell:${options}.shell,__thebirdInner:0,__thebirdInTrap:!1,...__thebirdIds(${options},ENVIRONMENT)}`],
];

const SHELL_ENV = pattern(',b=\\{\\.\\.\\.this\\.state,env:(#),|=\\{\\.\\.\\.this\\.state,env:(#),exportedVars:');
const IDS = `
const __thebirdIds = (options, env) => {
  const pid = options.shell?.pid ?? (Number(env.get("__thebird_shell_pid")) || 1);
  const parent = options.shell?.ppid ?? (Number(env.get("__thebird_shell_ppid")) || 1);
  for (const name of [...env.keys()]) if (name.startsWith(__thebirdTraps) || name.startsWith(__thebirdOuterTraps)) env.delete(name);
  return { virtualPid: pid, virtualPpid: parent, bashPid: options.shell?.bashPid ?? pid, nextVirtualPid: 100000 + pid * 16 };
};
`;

const ARITHMETIC = pattern('(#)=class extends #\\{name="ArithmeticError"');

const STOP = pattern('(#)=class extends #\\{exitCode;name="ExitError"');
const EXEC_CONTEXT = pattern('\\{ctx:(#),runCommand:#\\}=#;if\\(\\1\\.coverage');

const SOURCE = pattern('function (#)\\((#)\\)\\{return #\\(\\2\\)\\}function #\\((#)\\)\\{return #\\(\\3\\.statements\\)\\.text\\}');

export const shellProcess = (text) => {
  const found = [...text.matchAll(SHELL_ENV)];
  if (found.length !== 1) throw new Error(`just-bash: expected 1 shell state, found ${found.length}; review the shell process patch before vendoring this version`);
  const env = found[0][1] ?? found[0][2];
  const [, arithmetic] = ARITHMETIC.exec(text) ?? [];
  if (!arithmetic) throw new Error('just-bash: no arithmetic error class found; review the shell process patch before vendoring this version');
  const [, source] = SOURCE.exec(text) ?? [];
  if (!source) throw new Error('just-bash: no script serializer found; review the shell process patch before vendoring this version');
  const [, stop] = STOP.exec(text) ?? [];
  if (!stop) throw new Error('just-bash: no exit error class found; review the shell process patch before vendoring this version');
  const [, context] = EXEC_CONTEXT.exec(text) ?? [];
  if (!context) throw new Error('just-bash: no builtin dispatcher found; review the shell process patch before vendoring this version');
  return HELPERS.replace('SOURCE(', `${source}(`).replace('new STOP(', `new ${stop}(`) + IDS + PATCHES.reduce((patched, [what, expected, site, replace]) => {
    const count = [...patched.matchAll(site)].length;
    if (count !== expected) throw new Error(`just-bash: expected ${expected} ${what}, found ${count}; review the shell process patch before vendoring this version`);
    return patched.replace(site, replace);
  }, text).replace('ENVIRONMENT', env).replace('EXEC_CONTEXT', context).replace('new ERROR(', `new ${arithmetic}(`);
};
