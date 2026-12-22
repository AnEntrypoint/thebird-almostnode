const NAME = '[\\w$]+';
const pattern = (source) => new RegExp(source.replaceAll('#', NAME), 'g');

const DUPLICATE_PREFIX = pattern('startsWith\\((#)\\)\\)\\{let (#)=#\\(#,\\1\\);if\\(\\2!==null\\)return\\{kind:"dup-out"');
const SET_ENTRY = pattern('function (#)\\((#),(#),(#),(#)\\)\\{#\\(\\2,\\3,#\\(\\4\\),\\4\\.kind==="input"');
const DROP_ENTRY = pattern('function (#)\\((#),(#)\\)\\{\\2\\.state\\.fileDescriptors\\?\\.delete\\(\\3\\)');
const KEEP_ENTRY = pattern('function (#)\\((#),(#),(#)\\)\\{\\3\\.has\\(\\4\\)\\|\\|\\3\\.set\\(\\4,\\{raw:');
const READ_FILE = pattern('if\\(#\\.direction==="output"\\)try\\{#=await (#)\\(#\\.fs,#\\.path\\)\\}');
const EVALUATE = pattern('async function #\\((#),#,#,#=!1\\)\\{let #=#;if\\(#\\.length>0\\)\\{let #=#\\[0\\];if\\(#==="--"\\)');
const REMOVE_OUTLET = pattern('if\\(await (#)\\((#),(#)\\.path\\),#\\.pop\\(\\),\\3\\.direction==="output"\\)\\{let #=await (#)\\(\\2,\\3\\.body,#\\)');

const HELPERS = ({ duplicate, set, drop, keep, read, remove, run, advance }) => `
const __thebirdLiveRoutes = () => ({ stdout: { kind: "live-stdout" }, stderr: { kind: "live-stderr" } });
const __thebirdHeld = (state) => {
  const table = state.fileDescriptors;
  if (!table) return false;
  if (table.has(1) || table.has(2)) return true;
  for (const [fd, raw] of table) if (!state.inputFds?.has(fd) && raw.startsWith(${duplicate})) return true;
  return false;
};
const __thebirdFlat = (ctx, kept, prepared) => {
  const { state } = ctx;
  if (!__thebirdHeld(state)) return;
  for (const fd of [1, 2]) {
    const { entry, group } = prepared.entries.get(fd);
    ${keep}(ctx, kept.standardSnapshot, fd);
    if (!kept.standardClosedSnapshot.has(fd)) kept.standardClosedSnapshot.set(fd, state.closedStandardFds?.has(fd) === true);
    state.closedStandardFds?.delete(fd);
    if (entry.kind === "closed") {
      ${drop}(ctx, fd);
      (state.closedStandardFds ??= new Set()).add(fd);
    } else if (entry.kind === "dup-out" && entry.sourceFd === fd) ${drop}(ctx, fd);
    else ${set}(ctx, fd, entry, group);
  }
  prepared.outputRoutes = __thebirdLiveRoutes();
};
const __thebirdSameRoute = ({ stdout, stderr }) => stdout.kind === stderr.kind && (stdout.kind.startsWith("live-") || (stdout.kind === "outer" && stdout.sink === stderr.sink) || (stdout.kind === "descriptor" && stdout.source.group !== undefined && stdout.source.group === stderr.source.group));
const __thebirdMerge = (state, assigned, routes) => {
  if (assigned.has("__thebird_merged") && __thebirdHeld(state)) state.env.set("__thebird_merged", __thebirdSameRoute(routes) ? "1" : "");
};
const __thebirdSkipped = (state, redirection) => redirection.whole === true && (state.fileDescriptors?.has(2) === true || state.closedStandardFds?.has(2) === true || (redirection.target.parts[0].type === "ParameterExpansion" && state.env.get("__thebird_merged") !== "1"));
const __thebirdText = (result) => (result.stdoutKind === "bytes" || result.stdoutEncoding === "binary" ? __thebirdToText(result.stdout) : result.stdout);
const __thebirdPrefixed = (result, text) => (text === "" ? result : { ...result, stdout: (result.stdoutKind === "bytes" || result.stdoutEncoding === "binary" ? __thebirdToBytes(text) : text) + result.stdout });
const __thebirdSink = (ctx, depth, text, encoding) => {
  ctx.state.__thebirdSinks[depth - 1] += encoding === "binary" ? __thebirdToText(text) : text;
};
const __thebirdDetach = (ctx, both) => {
  const { state } = ctx;
  const sinks = (state.__thebirdSinks ??= []);
  sinks.push("");
  if (!state.fileDescriptors?.size) return;
  const outer = ${duplicate} + -sinks.length;
  for (const [fd, raw] of [...state.fileDescriptors]) {
    if (raw !== ${duplicate} + "1" || state.inputFds?.has(fd)) continue;
    state.fileDescriptors.set(fd, outer);
    state.fdAliases?.set(fd, { members: new Set([fd]), description: { raw: outer } });
  }
  ${drop}(ctx, 1);
  if (both) ${drop}(ctx, 2);
};
const __thebirdAttach = (ctx) => ctx.state.__thebirdSinks.pop();
const __thebirdHeldCount = (ctx) => ctx.state.__thebirdOutlets?.length ?? 0;
const __thebirdHold = (ctx) => {
  const { state } = ctx;
  const list = state.processSubstitutions;
  if (!list?.length || !state.fileDescriptors) return;
  for (const one of [...list]) {
    if (one.direction !== "output" || ![...state.fileDescriptors.values()].some((raw) => raw.endsWith(one.path))) continue;
    list.splice(list.indexOf(one), 1);
    (state.__thebirdOutlets ??= []).push(one);
  }
};
const __thebirdDrain = async (ctx, result, before) => {
  let drained = result;
  while (__thebirdHeldCount(ctx) > before) {
    const one = ctx.state.__thebirdOutlets.pop();
    const text = await ${read}(ctx.fs, one.path).catch(() => "");
    await ${remove}(ctx, one.path);
    const ran = await ${run}(ctx, one.body, text, one.table);
    drained = { ...__thebirdJoined(drained, ran), exitCode: drained.exitCode };
  }
  return drained;
};
const __thebirdKeepInput = (ctx, restore) => {
  const left = ctx.state.groupStdin;
  restore();
  ctx.state.groupStdin = left;
};
const __thebirdTaken = (ctx, own, input, used) => {
  const { state } = ctx;
  if (!own && used > 0 && state.groupStdin !== undefined) {
    state.groupStdin = input.slice(used);
    if (state.groupStdinSourceFd !== undefined) ${advance}(ctx, state.groupStdinSourceFd, used);
  }
  return used;
};
const __thebirdEnds = (error) => (error?.name === "ExitError" || error?.name === "ErrexitError" || error?.name === "NounsetError") && typeof error.stdout === "string";
const __thebirdTrapScript = (value) => {
  const word = (part) => ({ type: "Word", parts: [part] });
  const command = { type: "SimpleCommand", name: word({ type: "Literal", value: "eval" }), args: [word({ type: "SingleQuoted", value })], assignments: [], redirections: [] };
  return { type: "Script", statements: [{ type: "Statement", pipelines: [{ type: "Pipeline", commands: [command], negated: false, timed: false, timePosix: false }], operators: [], background: false }] };
};
const __thebirdExitTrap = async (ctx, status) => {
  const { state } = ctx;
  const value = state.env.get("__thebird_trap_EXIT");
  if (!value) return null;
  state.env.delete("__thebird_trap_EXIT");
  state.lastExitCode = status;
  state.__thebirdTrapStatus = status;
  state.__thebirdInTrap = true;
  state.env.set("?", String(status));
  try {
    return { ...(await ctx.executeScript(__thebirdTrapScript(value))), exitCode: status };
  } catch (error) {
    if (!__thebirdEnds(error)) throw error;
    return { stdout: error.stdout, stderr: error.stderr, exitCode: error.exitCode ?? 1 };
  } finally {
    state.__thebirdTrapStatus = undefined;
    state.__thebirdInTrap = false;
  }
};
const __thebirdJoined = (first, second) => ({ ...first, stdout: __thebirdText(first) + __thebirdText(second), stdoutKind: undefined, stdoutEncoding: undefined, stderr: first.stderr + second.stderr, exitCode: second.exitCode });
const __thebirdTrapped = async (ctx, work, inner = true) => {
  if (!inner) return __thebirdRunTrapped(ctx, work, inner);
  __thebirdEntered(ctx);
  try {
    return await __thebirdRunTrapped(ctx, work, inner);
  } finally {
    __thebirdLeft(ctx);
  }
};
const __thebirdRunTrapped = async (ctx, work, inner) => {
  let result;
  try {
    result = await work();
  } catch (error) {
    if (!__thebirdEnds(error)) throw error;
    if (inner && error.__thebirdUnset) error.exitCode = 1;
    const after = await __thebirdExitTrap(ctx, error.exitCode ?? 1);
    if (after) {
      error.stdout += __thebirdText(after);
      error.stderr += after.stderr;
      if (error.name === "ExitError") error.exitCode = after.exitCode;
    }
    throw error;
  }
  const after = await __thebirdExitTrap(ctx, result.exitCode);
  return after ? __thebirdJoined(result, after) : result;
};
const __thebirdCaptured = async (ctx, work) => {
  const before = __thebirdHeldCount(ctx);
  __thebirdDetach(ctx, false);
  try {
    return await __thebirdDrain(ctx, await __thebirdTrapped(ctx, work), before);
  } finally {
    const text = __thebirdAttach(ctx);
    if (text) ctx.state.__thebirdOuterText = (ctx.state.__thebirdOuterText ?? "") + text;
  }
};
const __thebirdOuterFirst = (ctx, result) => {
  const text = ctx.state.__thebirdOuterText;
  if (!text) return result;
  ctx.state.__thebirdOuterText = "";
  return __thebirdPrefixed(result, text);
};
const __thebirdSeparate = (node) => node.type === "Subshell" || (node.type === "SimpleCommand" && node.name?.parts?.[0]?.value?.includes?.("/") === true);
const __thebirdStopped = (state, by) => {
  if (state.__thebirdShell) state.__thebirdShell.stopped = { by, cwd: state.cwd, kept: __thebirdKept(state) };
};
const __thebirdFinished = async (shell, script) => {
  const { state } = shell.ctx;
  const offered = state.groupStdin?.length ?? 0;
  if (state.__thebirdShell?.mail) state.__thebirdShell.mail.state = state;
  state.__thebirdJobs = script.jobScope;
  try {
    const result = await __thebirdDrain(shell.ctx, await __thebirdTrapped(shell.ctx, () => shell.executeScript(script), false), 0);
    if (state.__thebirdStop) __thebirdStopped(state, state.__thebirdStop);
    return { ...result, internalStdinConsumed: offered - (state.groupStdin?.length ?? 0) };
  } catch (error) {
    if (typeof error?.stdout === "string" && __thebirdHeldCount(shell.ctx) > 0) {
      const drained = await __thebirdDrain(shell.ctx, { stdout: error.stdout, stderr: error.stderr, exitCode: 0 }, 0);
      error.stdout = drained.stdout;
      error.stderr = drained.stderr;
    }
    __thebirdStopped(state, error?.name);
    throw error;
  }
};
`;

const COPY_INPUT = pattern('function (#)\\((#),(#),(#)\\)\\{let (#)=#\\(\\2,\\3\\);if\\(\\5===void 0\\)return;let #;if\\(\\5\\.kind==="input"\\)');

const PATCHES = [
  ['redirection table', 1, pattern('(#)(=new Map\\(\\[\\[0,#\\(0,\\{kind:"dup-in",sourceFd:0\\}\\)\\][\\s\\S]*?=\\(\\)=>\\(\\{)outputRoutes:'), (_, entries, between) => `${entries}${between}entries:${entries},outputRoutes:`],
  ['redirection scope', 1, pattern('return\\{prepare:\\((#)=""\\)=>(#)\\((#),(#),\\1,(#)\\),finish:'), (_, stdin, prepare, ctx, redirections, kept) => `return{flat:(prepared)=>__thebirdFlat(${ctx},${kept},prepared),prepare:(${stdin}="")=>${prepare}(${ctx},${redirections},${stdin},${kept}),finish:`],
  ['compound redirections', 2, pattern('(if\\((#)=await (#)\\.prepare\\(#\\),\\2\\.error\\)return #\\(\\2\\);)'), (_, prepared, routes, scope) => `${prepared}${scope}.flat(${routes});`],
  ['command redirections', 1, pattern('(let (#)=#\\.tempAssignments,[\\s\\S]*?let (#)=#\\(this\\.ctx,#\\.redirections,(#)==="exec"\\?[\\s\\S]*?)(let #=(#)\\.stdinSourceFd,#=\\6\\.stdin!==void 0,)'), (_, before, assigned, scope, command, after, prepared) => `${before}__thebirdMerge(this.ctx.state,${assigned},${prepared}.outputRoutes);(this.ctx.state.functions.has(${command})||${command}==="eval"||${command}==="source"||${command}===".")&&${scope}.flat(${prepared});${after}`],
  ['shell redirections', 1, pattern('(for\\(let (#)=0;\\2<(#)\\.length;\\2\\+\\+\\)\\{let (#)=\\3\\[\\2\\]),(#=#\\(\\4\\);if\\(\\4\\.target\\.type==="HereDoc"\\)\\{let #=(?:__thebirdToBytes\\()?await #\\((#),\\4\\.target\\))'), (_, before, index, list, one, after, ctx) => `${before};if(__thebirdSkipped(${ctx}.state,${one}))continue;let ${after}`],
  ['output route', 1, pattern('(\\{let\\{entry:(#)\\}=#;if\\(\\2\\.kind==="dup-out"\\)\\{)'), (_, before, entry) => `${before}if(${entry}.sourceFd<0)return{kind:"outer",sink:-${entry}.sourceFd};`],
  ['output delivery', 1, pattern('(async function #\\((#),#,#,#,#="bash",[\\s\\S]*?)(case"file":await #\\((#),(#),(#)\\?(#)\\(\\5\\):)'), (_, before, ctx, after, route, text, isOutput, encoding) => `${before}case"outer":__thebirdSink(${ctx},${route}.sink,${text},${isOutput}?${encoding}(${text}):"utf8");break;${after}`],
  ['pipeline start', 1, pattern('(async function #\\(#,#,#\\)\\{)(let #=#\\.timed\\?)'), (_, before, after) => `${before}let __thebirdOuterOutput="";${after}`],
  ['pipeline stage', 1, pattern('(let #=(#)\\.commands\\[(#)\\],(#)=\\3===\\2\\.commands\\.length-1,#=\\3===0,(#)=(#)&&\\(!\\4\\|\\|!(#)\\.state\\.shoptOptions\\.lastpipe\\)\\?#\\(\\7\\.state\\):null;)([\\s\\S]*?)\\5\\?\\.\\(\\),'), (_, before, node, index, last, restore, many, ctx, body) => `${before}${many}&&!${last}&&__thebirdDetach(${ctx},${node}.pipeStderr?.[${index}]);${body}${restore}?.(),${many}&&!${last}&&(__thebirdOuterOutput+=__thebirdAttach(${ctx})),`],
  ['pipeline result', 1, pattern('\\}\\}\\);(let #=(#)\\.commands\\.length>1\\|\\|\\2\\.commands\\.length===1&&[\\s\\S]{0,80}?=(#)\\.internalPipeStatusOverride)'), (_, after, node, result) => `}});${result}=__thebirdPrefixed(${result},__thebirdOuterOutput);${after}`],
  ['command execution', 1, pattern('(async executeCommand\\((#),#,#=!1\\)\\{let )(#=#\\(this\\.ctx\\),#;try\\{)(#)=(await this\\.executeCommandInner\\(#,#,#\\))\\}'), (_, before, node, start, result, run) => `${before}__thebirdBefore=__thebirdHeldCount(this.ctx),${start}${result}=__thebirdOuterFirst(this.ctx,${run});__thebirdSeparate(${node})&&(${result}=await __thebirdDrain(this.ctx,${result},__thebirdBefore))}`],
  ['command substitution', 2, pattern('(let (#)=)await (#)\\.executeScript\\((#(?:\\.body)?)\\)(,#=\\2\\.exitCode;#\\(\\),)'), (_, before, result, ctx, script, after) => `${before}await __thebirdCaptured(${ctx},()=>${ctx}.executeScript(${script}))${after.replace(/(;)([\w$]+)\(\),$/, `$1__thebirdKeepInput(${ctx},$2),`)}`],
  ['command input', 1, pattern('(let #=#\\|\\|#\\|\\|(#)\\.length>0,(#)=(#)\\?\\2:(#)\\.state\\.groupStdin\\|\\|"",(#)=!1,[\\s\\S]*?internalStdinConsumed:)((#)\\.internalStdinConsumed\\?\\?\\()\\6\\?\\2\\.length:0\\)'), (_, before, given, input, own, ctx, read, used) => `${before}__thebirdTaken(${ctx},${own},${input},${used}${read}?${input}.length:0))`],
  ['subshell input', 1, pattern('(async function #\\((#),#,(#),#,(#)=!1\\)\\{let #=\\2\\.state\\.loopDepth,(#)=#\\(\\2\\.state\\);)([\\s\\S]*?)(#)=>(#\\(\\2,#,\\7\\.stdin\\?\\?\\3,#,\\4\\|\\|\\7\\.stdin!==void 0\\))\\)\\}finally\\{\\5\\(\\)\\}'), (_, before, ctx, stdin, own, restore, middle, given, run) => `${before}${middle}${given}=>__thebirdTrapped(${ctx},()=>${run}))}finally{${own}||${stdin}?${restore}():__thebirdKeepInput(${ctx},${restore})}`],
  ['script file input', 1, pattern('(,(#)&&\\((#)\\.state\\.groupStdin=\\2\\),\\3\\.state\\.currentSource=[\\s\\S]*?try\\{let #=new #\\(\\)\\.parse\\(#\\),#=)(await #\\(#\\));return (#)\\(\\),'), (_, before, stdin, ctx, run, restore) => `${before}await __thebirdTrapped(${ctx},async()=>${run});return ${stdin}?${restore}():__thebirdKeepInput(${ctx},${restore}),`],
  ['evaluated text', 1, pattern('(try\\{let (#)=#\\(#\\);)(return await (#)\\.executeScript\\(\\2\\)\\}catch\\(#\\)\\{if\\(# instanceof)'), (_, before, script, after, ctx) => `${before}${ctx}.sourceTransform&&(${script}=${ctx}.sourceTransform(${script}));${after}`],
  ['sourced input', 1, pattern('(if\\()(#)(\\.includes\\("/"\\)\\)\\{let #=(#)\\.fs\\.resolvePath\\(\\4\\.state\\.cwd,\\2\\);try\\{(#)=await)'), (_, before, path, after, ctx, text) => `if(/^\\/(?:dev\\/stdin|dev\\/fd\\/0|proc\\/self\\/fd\\/0)$/.test(${path}))${text}=__thebirdToText(${ctx}.state.groupStdin??""),${ctx}.state.groupStdin="";else ${before}${path}${after}`],
  ['source stdin', 1, pattern('if\\((#)==="source"\\|\\|\\1==="\\."\\)return (#)\\((#),(#)\\);if\\(\\1==="read"\\)return #\\(\\3,\\4,(#),#\\);'), (whole, command, source, ctx, args, stdin) => whole.replace(`return ${source}(`, `return ${stdin}&&(${ctx}.state.groupStdin=${stdin}),${source}(`)],
  ['process substitution', 1, pattern('(async function #\\((#),(#),(#))(\\)\\{let #=\\2\\.substitutionDepth[\\s\\S]*?)(let (#);try\\{\\7=)await \\2\\.executeScript\\(\\3\\)\\}'), (_, before, ctx, script, input, middle, start) => `${before},__thebirdTable${middle}__thebirdTable&&(${ctx}.state.fileDescriptors=new Map(__thebirdTable),${ctx}.state.fdAliases=new Map);${start}${input}===void 0?await __thebirdCaptured(${ctx},()=>${ctx}.executeScript(${script})):await ${ctx}.executeScript(${script})}`],
  ['process substitution mount', 1, pattern('(new #\\(#=>)(#\\((#)\\))(\\.some\\(#=>#\\.path===`\\$\\{#\\}\\$\\{#\\}`\\)\\))'), (_, before, live, ctx, after) => `${before}[...${live},...(${ctx}.state.__thebirdOutlets??[])]${after}`],
  ['process substitution path', 1, pattern('let (#)=(#)-(#)\\.length,(#)=(`\\$\\{#\\}/\\$\\{\\1\\}`);\\3\\.push\\(\\{fd:\\1,path:\\4,direction:(#)\\.direction,body:\\6\\.body\\}\\);(try\\{await #\\((#),\\4,)'), (_, fd, top, list, path, shown, node, after, ctx) => `let ${fd}=${top}-${list}.length-__thebirdHeldCount(${ctx}),${path}=${shown};${list}.push({fd:${fd},path:${path},direction:${node}.direction,body:${node}.body,table:new Map(${ctx}.state.fileDescriptors??[])});${after}`],
  ['exec redirections', 1, pattern('return (#\\.finish\\(\\),#\\}if\\(this\\.ctx\\.state\\.extraArgs\\))'), (_, after) => `return __thebirdHold(this.ctx),${after}`],
  ['script run', 1, pattern('await (new #\\(#,#\\))\\.executeScript\\((#)\\)'), (_, shell, script) => `await __thebirdFinished(${shell},${script})`],
];

const onlyMatch = (text, site, what) => {
  const found = [...text.matchAll(site)];
  if (found.length !== 1) throw new Error(`just-bash: expected 1 ${what}, found ${found.length}; review the descriptor patch before vendoring this version`);
  return found[0];
};

export const descriptorContexts = (text) => {
  const names = {
    duplicate: onlyMatch(text, DUPLICATE_PREFIX, 'duplicate prefix')[1],
    set: onlyMatch(text, SET_ENTRY, 'descriptor setter')[1],
    drop: onlyMatch(text, DROP_ENTRY, 'descriptor remover')[1],
    keep: onlyMatch(text, KEEP_ENTRY, 'descriptor snapshot')[1],
    read: onlyMatch(text, READ_FILE, 'substitution reader')[1],
    remove: onlyMatch(text, REMOVE_OUTLET, 'substitution remover')[1],
    run: onlyMatch(text, REMOVE_OUTLET, 'substitution runner')[4],
    advance: onlyMatch(text, COPY_INPUT, 'input descriptor')[1],
  };
  return HELPERS(names) + PATCHES.reduce((patched, [what, expected, site, replace]) => {
    const found = [...patched.matchAll(site)].length;
    if (found !== expected) throw new Error(`just-bash: expected ${expected} ${what}, found ${found}; review the descriptor patch before vendoring this version`);
    return patched.replace(site, replace);
  }, text);
};
