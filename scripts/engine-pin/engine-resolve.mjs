import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const HOST_ROOT_SCRUB = { from: 'snap|workspace', to: 'snap', count: 3 };

export const keepWorkspacePaths = (text) => {
  const found = text.split(HOST_ROOT_SCRUB.from).length - 1;
  if (found !== HOST_ROOT_SCRUB.count) throw new Error(`just-bash: expected ${HOST_ROOT_SCRUB.count} host-root scrub patterns naming /workspace, found ${found}; review the stderr sanitizer before vendoring this version`);
  return text.replaceAll(HOST_ROOT_SCRUB.from, HOST_ROOT_SCRUB.to);
};

const SED_NTH_GLOBAL = /if\(([\w$]+)\.nthOccurrence&&\1\.nthOccurrence>0&&!\1\.global\)\{let ([\w$]+)=0,([\w$]+)=\1\.nthOccurrence,([^]{0,200}?)if\(\2\+\+,\2===\3\)/g;

export const sedNthGlobal = (text) => {
  const found = [...text.matchAll(SED_NTH_GLOBAL)].length;
  if (found !== 1) throw new Error(`just-bash: expected 1 sed nth-occurrence substitution, found ${found}; review the s///Ng patch before vendoring this version`);
  return text.replace(SED_NTH_GLOBAL, (_, flags, seen, nth, between) => `if(${flags}.nthOccurrence&&${flags}.nthOccurrence>0){let ${seen}=0,${nth}=${flags}.nthOccurrence,${between}if(${seen}++,${flags}.global?${seen}>=${nth}:${seen}===${nth})`);
};

const PATTERN_BRACKET = /([\w$]+)!==-1&&\1<([\w$]+)\?\(([\w$]+)\+=([\w$]+)\.slice\(([\w$]+),\1\+1\),\5=\1\):\(([\w$]+)=!0,\3\+="\\\\\["\)/g;

const globBracketEnd = (text, open, limit) => {
  let at = open + 1;
  if (text[at] === '!' || text[at] === '^') at++;
  if (text[at] === ']') at++;
  while (at < limit) {
    if (text[at] === '\\') {
      at += 2;
      continue;
    }
    if (text[at] === '[' && ':=.'.includes(text[at + 1])) {
      const close = text.indexOf(`${text[at + 1]}]`, at + 2);
      if (close !== -1 && close < limit) {
        at = close + 2;
        continue;
      }
    }
    if (text[at] === ']') return at;
    at++;
  }
  return -1;
};

const globBracket = (body) => {
  const special = (char) => (/[\\\]\[^-]/.test(char) ? `\\${char}` : char);
  let out = '[';
  let at = 0;
  if (body[0] === '!' || body[0] === '^') {
    out += '^';
    at = 1;
  }
  const start = at;
  while (at < body.length) {
    const char = body[at];
    const kind = char === '[' ? body[at + 1] : '';
    const close = kind && ':=.'.includes(kind) ? body.indexOf(`${kind}]`, at + 2) : -1;
    if (close !== -1) {
      out += kind === ':' ? body.slice(at, close + 2) : [...body.slice(at + 2, close)].map(special).join('');
      at = close + 2;
    } else if (char === '\\') {
      const next = body[at + 1];
      out += next === undefined ? '\\\\' : (/[A-Za-z0-9]/.test(next) ? next : `\\${next}`);
      at += 2;
    } else {
      out += char === '-' && at > start && at < body.length - 1 ? '-' : special(char);
      at++;
    }
  }
  return `${out}]`;
};

export const patternBrackets = (text) => {
  const found = [...text.matchAll(PATTERN_BRACKET)].length;
  if (found !== 1) throw new Error(`just-bash: expected 1 case-pattern bracket copy, found ${found}; review the [!...] pattern patch before vendoring this version`);
  const helpers = `const __thebirdGlobBracketEnd = ${globBracketEnd};\nconst __thebirdGlobBracket = ${globBracket};\n`;
  return helpers + text.replace(PATTERN_BRACKET, (_, close, limit, out, source, at, broken) => `(${close}=${close}!==-1&&${close}<${limit}?__thebirdGlobBracketEnd(${source},${at},${limit}):-1)!==-1?(${out}+=__thebirdGlobBracket(${source}.slice(${at}+1,${close})),${at}=${close}):(${broken}=!0,${out}+="\\\\[")`);
};

const SOURCE_PATCHES = [
  { what: 'BASH_SOURCE reads', count: 4, from: /("BASH_SOURCE"[^}]{0,80}?)([\w$]+)\.state\.sourceStack(\?\?\[\]|\?\.length\?\?0|\?\.\[)/g, to: (_, before, ctx, read) => `${before}__thebirdBashSource(${ctx}.state)${read === '??[]' ? '' : read === '?.length??0' ? '.length' : '['}` },
  { what: 'source restore', count: 1, from: /let ([\w$]+)=([\w$]+)\.state\.currentSource,([\w$]+)=\(\)=>\{if\(\2\.state\.sourceDepth--,\2\.state\.currentSource=\1,/g, to: (_, previous, ctx, restore) => `let ${previous}=${ctx}.state.currentSource,__thebirdChain=${ctx}.state.env.get("__thebird_source"),${restore}=()=>{if(__thebirdChain===void 0?${ctx}.state.env.delete("__thebird_source"):${ctx}.state.env.set("__thebird_source",__thebirdChain),${ctx}.state.sourceDepth--,${ctx}.state.currentSource=${previous},` },
  { what: 'source push', count: 1, from: /([\w$]+)\.state\.currentSource=([\w$]+);try\{/g, to: (_, ctx, file) => `${ctx}.state.env.set("__thebird_source",[${file},...__thebirdBashSourceChain(${ctx}.state)].join("\\n")),${ctx}.state.currentSource=${file};try{` },
  { what: 'function source file', count: 1, from: /sourceFile:([\w$]+)\.sourceFile\?\?([\w$]+)\.state\.currentSource\?\?"main"/g, to: (_, node, ctx) => `sourceFile:${node}.sourceFile??__thebirdBashSourceChain(${ctx}.state)[0]??${ctx}.state.currentSource??"main"` },
  { what: 'script source', count: 1, from: /([\w$]+)\.state\.currentSource=([\w$]+),\1\.state\.env\.set\("0",\2\)/g, to: (_, ctx, file) => `${ctx}.state.currentSource=${file},${ctx}.state.env.set("__thebird_source",${file}),${ctx}.state.env.set("0",${file})` },
];

const SOURCE_HELPERS = 'const __thebirdBashSourceChain = (state) => { const chain = state.env.get("__thebird_source"); return chain ? chain.split("\\n") : []; };\nconst __thebirdBashSource = (state) => [...(state.sourceStack ?? []), ...__thebirdBashSourceChain(state)];\n';

export const bashSource = (text) => {
  let patched = text;
  for (const { what, count, from, to } of SOURCE_PATCHES) {
    const found = [...patched.matchAll(from)].length;
    if (found !== count) throw new Error(`just-bash: expected ${count} ${what}, found ${found}; review the BASH_SOURCE patch before vendoring this version`);
    patched = patched.replace(from, to);
  }
  return SOURCE_HELPERS + patched;
};

const ABORTED_CLASS = /([\w$]+)=class extends [\w$]+\{name="ExecutionAbortedError"/;
const SCRIPT_RETHROW = /throw ([\w$]+) instanceof ([\w$]+)&&\1\.prependOutput\(([\w$]+)\.stdout,\3\.stderr\),\1\}\}return\{\.\.\.\3\.build\(/g;

const LATE_RESULT = /let ([\w$]+)=await Promise\.race\(\[([\w$]+)\.then\(\(\)=>!0\),([^;]*?);throw \1\|\|([\w$]+)\.poisonAfterAbort\(([\w$]+)\),\5\}/g;
const AFTER_COMMAND = /([\w$]+)\.state\.signal\?\.aborted\)\)throw new ([\w$]+)\(`bash: \$\{([\w$]+)\}: execution aborted\n`\);let ([\w$]+)=!([\w$]+)\.trusted&&([\w$]+)\.stderr/g;

const ABORT_PATCHES = (aborted) => [
  { what: 'script-level rethrow', from: SCRIPT_RETHROW, to: (_, error, kind, collected) => `throw (${error} instanceof ${kind}||${error} instanceof ${aborted})&&${error}.prependOutput(${collected}.stdout,${collected}.stderr),${error}}}return{...${collected}.build(` },
  { what: 'extension grace wait', from: LATE_RESULT, to: (_, settled, work, rest, scope, error) => `let __thebirdLate,${settled}=await Promise.race([${work}.then((__thebirdOutcome)=>(__thebirdLate=__thebirdOutcome,!0)),${rest};throw ${settled}&&__thebirdLate?.kind==="result"&&typeof __thebirdLate.result?.stdout==="string"&&${error}.prependOutput(__thebirdLate.result.stdout,String(__thebirdLate.result.stderr??"")),${settled}||${scope}.poisonAfterAbort(${error}),${error}}` },
  { what: 'after-command abort check', from: AFTER_COMMAND, to: (_, ctx, kind, name, kept, command, result) => `${ctx}.state.signal?.aborted))throw new ${kind}(typeof ${result}.stdout==="string"?${result}.stdout:"",\`\${typeof ${result}.stderr==="string"?${result}.stderr:""}bash: \${${name}}: execution aborted\n\`);let ${kept}=!${command}.trusted&&${result}.stderr` },
];

export const abortKeepsOutput = (text) => {
  const aborted = ABORTED_CLASS.exec(text)?.[1];
  if (!aborted) throw new Error('just-bash: expected the ExecutionAbortedError class; review the aborted-output patch before vendoring this version');
  let patched = text;
  for (const { what, from, to } of ABORT_PATCHES(aborted)) {
    const found = [...patched.matchAll(from)].length;
    if (found !== 1) throw new Error(`just-bash: expected 1 ${what}, found ${found}; review the aborted-output patch before vendoring this version`);
    patched = patched.replace(from, to);
  }
  return patched;
};

const SANITIZED_STDERR = /let ([\w$]+)=!([\w$]+)\.trusted&&([\w$]+)\.stderr\?([\w$]+)\(\3\.stderr,([^;]{1,40})\):\3\.stderr;return\{\.\.\.\3,stderr:\1,/g;

export const sanitizedStderrAccounting = (text) => {
  const found = [...text.matchAll(SANITIZED_STDERR)].length;
  if (found !== 1) throw new Error(`just-bash: expected 1 untrusted-stderr sanitizer, found ${found}; review the stderr accounting patch before vendoring this version`);
  return text.replace(SANITIZED_STDERR, (match, sanitized, _, outcome) => `${match}...(${outcome}.internalOutputAccounting&&${sanitized}!==${outcome}.stderr?{internalOutputAccounting:{...${outcome}.internalOutputAccounting,stderr:0}}:{}),`);
};

const INTEGER_TEST = /if\(([\w$]+)\(([\w$]+)\)\)\{let ([\w$]+)=([\w$]+)\(([\w$]+)\),([\w$]+)=\4\(([\w$]+)\);return!\3\.valid\|\|!\6\.valid\?([\w$]+)\("","",2\):/g;

export const integerTestMessage = (text) => {
  const found = [...text.matchAll(INTEGER_TEST)].length;
  if (found !== 1) throw new Error(`just-bash: expected 1 integer test comparison, found ${found}; review the integer-test patch before vendoring this version`);
  return text.replace(INTEGER_TEST, (match, isInteger, operator, left, parse, leftText, right, rightText, result) => `if(${isInteger}(${operator})){let ${left}=${parse}(${leftText}),${right}=${parse}(${rightText});return!${left}.valid||!${right}.valid?${result}("",\`bash: test: \${${left}.valid?${rightText}:${leftText}}: integer expression expected\n\`,2):`);
};

const SOURCE_TRANSFORM_PATCHES = [
  { what: 'interpreter options', from: /invokeTool:this\.invokeToolFn\},([\w$]+)=await new ([\w$]+)\(([\w$]+),([\w$]+)\)\.executeScript\(([\w$]+)\)/g, to: (match) => match.replace('invokeTool:this.invokeToolFn}', 'invokeTool:this.invokeToolFn,sourceTransform:(__thebirdAst)=>{for(let __thebirdPlugin of this.transformPlugins)__thebirdAst=__thebirdPlugin.transform({ast:__thebirdAst,metadata:Object.create(null)}).ast;return __thebirdAst}}') },
  { what: 'interpreter context', from: /jsBootstrapCode:([\w$]+)\.jsBootstrapCode,invokeTool:\1\.invokeTool\}\}/g, to: (match, options) => `${match.slice(0, -2)},sourceTransform:${options}.sourceTransform}}` },
  { what: 'sourced script', from: /try\{let ([\w$]+)=([\w$]+)\(([\w$]+)\),([\w$]+)=await ([\w$]+)\.executeScript\(\1\);return ([\w$]+)\(\),\4\}/g, to: (_, ast, parse, text, result, ctx, restore) => `try{let ${ast}=${parse}(${text});${ctx}.sourceTransform&&(${ast}=${ctx}.sourceTransform(${ast}));let ${result}=await ${ctx}.executeScript(${ast});return ${restore}(),${result}}` },
];

export const sourceTransforms = (text) => {
  let patched = text;
  for (const { what, from, to } of SOURCE_TRANSFORM_PATCHES) {
    const found = [...patched.matchAll(from)].length;
    if (found !== 1) throw new Error(`just-bash: expected 1 ${what}, found ${found}; review the source-transform patch before vendoring this version`);
    patched = patched.replace(from, to);
  }
  return patched;
};

const XTRACE_HELPERS = 'const __thebirdTraceStream = (ctx, redirections) => (redirections ?? []).some((redirection) => { const only = redirection.enclosing && redirection.target?.parts?.length === 1 ? redirection.target.parts[0] : null; return only?.type === "Literal" ? only.value === "1" : only?.type === "ParameterExpansion" && only.parameter === "__thebird_merged" && ctx.state.env.get("__thebird_merged") === "1"; }) ? "stdout" : "stderr";\nconst __thebirdTraced = (ctx, redirections, result, trace) => { const stream = __thebirdTraceStream(ctx, redirections); return typeof result[stream] === "string" ? { ...result, [stream]: trace + result[stream] } : { ...result, stderr: trace + (result.stderr ?? "") }; };\n';

const XTRACE_FIRST = /let ([\w$]+)=([\w$]+)\+([\w$]+);if\(\1&&\(([\w$]+)=\{\.\.\.\4,stderr:\1\+\4\.stderr\}\),\4=await ([\w$]+)\(([\w$.]+),\4,([\w$]+)\.redirections\.length>0,([^;]*?)\),/g;

export const xtraceFirst = (text) => {
  const found = [...text.matchAll(XTRACE_FIRST)].length;
  if (found !== 1) throw new Error(`just-bash: expected 1 xtrace prefix, found ${found}; review the xtrace patch before vendoring this version`);
  return XTRACE_HELPERS + text.replace(XTRACE_FIRST, (match, trace, assigned, traced, result, redirect, ctx, node, rest) => `let ${trace}=${assigned}+${traced};if(${result}=await ${redirect}(${ctx},${result},${node}.redirections.length>0,${rest}),${trace}&&(${result}=__thebirdTraced(${ctx},${node}.redirections,${result},${trace})),`);
};

const ASSIGNMENT_TRACE = /let ([\w$]+)=([\w$]+)\("",([\w$]+),([\w$]+)\(this\.ctx\.state,([\w$]+)\.redirections\)\),([\w$]+)=await ([\w$]+)\(this\.ctx,\1,\5\.redirections\.length>0,/g;

export const assignmentTrace = (text) => {
  const found = [...text.matchAll(ASSIGNMENT_TRACE)].length;
  if (found !== 1) throw new Error(`just-bash: expected 1 redirected assignment, found ${found}; review the xtrace patch before vendoring this version`);
  return text.replace(ASSIGNMENT_TRACE, (match, outcome, build, trace, status, node, redirected, redirect) => `let ${outcome}=${build}("",(this.ctx.state.expansionStderr||"")+${trace},${status}(this.ctx.state,${node}.redirections));this.ctx.state.expansionStderr="";let ${redirected}=await ${redirect}(this.ctx,${outcome},${node}.redirections.length>0,`);
};

const XTRACE_COMMAND = /async function ([\w$]+)\(([\w$]+),([\w$]+),([\w$]+)\)\{if\(!\2\.state\.options\.xtrace\)return"";let ([\w$]+)=await ([\w$]+)\(\2\),/g;
const XTRACE_PS4 = /async function ([\w$]+)\(([\w$]+)\)\{let ([\w$]+)=\2\.state\.env\.get\("PS4"\);/g;
const XTRACE_FOR = /for\(let ([\w$]+) of ([\w$]+)\)\{([\w$]+)\+\+,([\s\S]{0,300}?)([\w$]+)\.state\.env\.set\(([\w$]+)\.variable,\1\);try\{for\(let ([\w$]+) of \6\.body\)\{let ([\w$]+)=await \5\.executeStatement\(\7\);([\w$]+)\.append\(/g;
const XTRACE_CASE = /\{let ([\w$]+)=new ([\w$]+)\(([\w$]+)\),([\w$]+)=0,([\w$]+)=await ([\w$]+)\(\3,([\w$]+)\.word\),([\w$]+)=!1;for\(let/g;

const tracedAppend = (accumulator, ctx, node, line) => `${ctx}.state.options.xtrace&&(__thebirdTraceStream(${ctx},${node}.redirections)==="stdout"?${accumulator}.append(${line},""):${accumulator}.append("",${line}))`;

export const xtraceCompound = (text) => {
  const counts = [[XTRACE_COMMAND, 'xtrace command line'], [XTRACE_PS4, 'PS4 expansion'], [XTRACE_FOR, 'for-loop iteration'], [XTRACE_CASE, 'case word']];
  for (const [pattern, what] of counts) {
    const found = [...text.matchAll(pattern)].length;
    if (found !== 1) throw new Error(`just-bash: expected 1 ${what}, found ${found}; review the xtrace patch before vendoring this version`);
  }
  const [, command] = [...text.matchAll(XTRACE_COMMAND)][0];
  return text
    .replace(XTRACE_PS4, (match, name, ctx) => `async function ${name}(${ctx}){let __thebirdPs4=await __thebirdPs4Base(${ctx}),__thebirdDepth=${ctx}.substitutionDepth??0;return __thebirdPs4&&__thebirdDepth?__thebirdPs4[0].repeat(__thebirdDepth)+__thebirdPs4:__thebirdPs4}${match.replace(`async function ${name}(`, 'async function __thebirdPs4Base(')}`)
    .replace(XTRACE_FOR, (match, item, list, count, between, ctx, node, statement, outcome, accumulator) => `for(let ${item} of ${list}){${count}++,${between}${ctx}.state.env.set(${node}.variable,${item});${tracedAppend(accumulator, ctx, node, `await ${command}(${ctx},"for",[${node}.variable,"in",...${list}])`)};try{for(let ${statement} of ${node}.body){let ${outcome}=await ${ctx}.executeStatement(${statement});${accumulator}.append(`)
    .replace(XTRACE_CASE, (match, accumulator, kind, ctx, status, word, expand, node, falling) => `{let ${accumulator}=new ${kind}(${ctx}),${status}=0,${word}=await ${expand}(${ctx},${node}.word),${falling}=!1;${tracedAppend(accumulator, ctx, node, `await ${command}(${ctx},"case",[${word},"in"])`)};for(let`);
};

const ERR_STATEMENT = /let ([\w$]+)=([\w$]+)<([\w$]+)\.pipelines\.length-1,([\w$]+)=this\.ctx\.state\.errexitSafe;if\(this\.ctx\.state\.errexitSafe=\1\|\|([\w$]+)\|\|\4,this\.ctx\.state\.options\.errexit&&([\w$]+)!==0&&\2===\3\.pipelines\.length-1&&!\5&&!this\.ctx\.state\.inCondition&&!\4\)\{/g;
const ERR_PIPELINE = /let ([\w$]+)=await this\.executePipeline\(([\w$]+)\);([\w$]+)\.appendResult\(\1,([\w$]+)\(\1\)\)/g;
const ERR_PARSE = /try\{let ([\w$]+)=([\w$]+)\(([\w$]+)\);([\w$]+)\.sourceTransform&&/g;
const ERR_SUBSHELL = /(async function [\w$]+\(([\w$]+),[\w$]+,[\w$]+,[\w$]+,[\w$]+=!1\)\{let [\w$]+=\2\.state\.loopDepth,[\w$]+=[\w$]+\(\2\.state\);\2\.state\.parentHasLoopContext=[\w$]+>0,\2\.state\.loopDepth=0,\2\.state\.bashPid=\2\.state\.nextVirtualPid\+\+;)/g;
const ERR_AND_OR = /let ([\w$]+)=([\w$]+)\.pipelines\[([\w$]+)\],([^;]{0,80});if\(([^;]{0,80})\)continue;let ([\w$]+)=await this\.executePipeline\(\1\);/g;
const ERR_OPTIONS = [['["E",null]', '["E","errtrace"]'], ['["errtrace",null]', '["errtrace","errtrace"]']];

const ERR_HELPERS = 'const __thebirdErrKinds = new Set(["SimpleCommand", "Subshell", "ConditionalCommand", "ArithmeticCommand"]);\nconst __thebirdInternal = (command) => command.type === "SimpleCommand" && command.name?.parts?.length === 1 && command.name.parts[0].type === "Literal" && command.name.parts[0].value.startsWith("__thebird");\nconst __thebirdUnlined = (node) => { if (Array.isArray(node)) node.forEach(__thebirdUnlined); else if (node && typeof node === "object") { delete node.line; Object.values(node).forEach(__thebirdUnlined); } return node; };\n';

export const errTraps = (text) => {
  for (const [pattern, what] of [[ERR_STATEMENT, 'errexit check'], [ERR_PIPELINE, 'and-or pipeline'], [ERR_PARSE, 'sourced parse'], [ERR_SUBSHELL, 'subshell entry'], [ERR_AND_OR, 'and-or pipeline status']]) {
    const found = [...text.matchAll(pattern)].length;
    if (found !== 1) throw new Error(`just-bash: expected 1 ${what}, found ${found}; review the ERR trap patch before vendoring this version`);
  }
  for (const [from] of ERR_OPTIONS) {
    if (text.split(from).length !== 2) throw new Error(`just-bash: expected 1 ${from}; review the ERR trap patch before vendoring this version`);
  }
  const [, , , accumulator, accounting] = [...text.matchAll(ERR_PIPELINE)][0];
  const [, , parse] = [...text.matchAll(ERR_PARSE)][0];
  const patched = ERR_OPTIONS.reduce((current, [from, to]) => current.replace(from, to), text)
    .replace(ERR_SUBSHELL, (match, entry, ctx) => `${entry}${ctx}.state.options.errtrace||${ctx}.state.env.delete("__thebird_trap_err");`)
    .replace(ERR_AND_OR, (match, pipeline, node, index, operator, skip, outcome) => `let ${pipeline}=${node}.pipelines[${index}],${operator};if(${skip})continue;let ${outcome}=await (async(__thebirdCondition=this.ctx.state.inCondition)=>{(${index}<${node}.pipelines.length-1||${pipeline}.negated)&&(this.ctx.state.inCondition=!0);try{return await this.executePipeline(${pipeline})}finally{this.ctx.state.inCondition=__thebirdCondition}})();`);
  return ERR_HELPERS + patched.replace(ERR_STATEMENT, (match, more, at, node, safe, negated, status) => {
    const trap = `if(${status}!==0&&${at}===${node}.pipelines.length-1&&!${negated}&&!this.ctx.state.inCondition&&!${safe}&&!this.ctx.state.__thebirdInErr){let __thebirdTrap=this.ctx.state.env.get("__thebird_trap_err");let __thebirdLast=${node}.pipelines[${at}].commands;if(__thebirdTrap&&!(this.ctx.substitutionDepth>0)&&(this.ctx.state.options.errtrace||!(this.ctx.state.callDepth>0))&&(__thebirdLast.length>1||__thebirdErrKinds.has(__thebirdLast.at(-1)?.type)&&!__thebirdInternal(__thebirdLast.at(-1)))){this.ctx.state.__thebirdInErr=!0;let __thebirdLine=__thebirdLast.at(-1)?.line;__thebirdLine!==void 0&&(this.ctx.state.currentLine=__thebirdLine);try{let __thebirdAst=__thebirdUnlined(${parse}(__thebirdTrap));this.ctx.sourceTransform&&(__thebirdAst=this.ctx.sourceTransform(__thebirdAst));let __thebirdRan=await this.executeScript(__thebirdAst);${accumulator}.appendResult(__thebirdRan,${accounting}(__thebirdRan))}catch(__thebirdError){throw __thebirdError?.prependOutput?.(${accumulator}.stdout,${accumulator}.stderr),__thebirdError}finally{this.ctx.state.__thebirdInErr=!1}this.ctx.state.lastExitCode=${status},this.ctx.state.env.set("?",String(${status}))}}`;
    return `let ${more}=${at}<${node}.pipelines.length-1,${safe}=this.ctx.state.errexitSafe;${trap}${match.slice(match.indexOf('if(this.ctx.state.errexitSafe='))}`;
  });
};

const PIPELINE_HEAD = /async function ([\w$]+)\(([\w$]+),([\w$]+),([\w$]+)\)\{let ([\w$]+)=\3\.timed\?/g;
const PIPELINE_STDERR = /([\w$]+)&&\(([\w$]+)=\{\.\.\.\2,stderr:\1\+\2\.stderr,internalOutputAccounting:\{stdout:\2\.internalOutputAccounting\?\.stdout\?\?0,stderr:([\w$]+)\+\(\2\.internalOutputAccounting\?\.stderr\?\?0\)\}\}\);let ([\w$]+)=([\w$]+)\.commands\.length>1/g;

export const mergedPipelineStderr = (text) => {
  for (const [pattern, what] of [[PIPELINE_HEAD, 'pipeline runner'], [PIPELINE_STDERR, 'pipeline stderr join']]) {
    const found = [...text.matchAll(pattern)].length;
    if (found !== 1) throw new Error(`just-bash: expected 1 ${what}, found ${found}; review the merged pipeline patch before vendoring this version`);
  }
  const [, , ctx] = [...text.matchAll(PIPELINE_HEAD)][0];
  return text.replace(PIPELINE_STDERR, (match, earlier, result, bytes, next, node) => `${earlier}&&(${node}.mergeDups&&__thebirdTraceStream(${ctx},${node}.mergeDups)==="stdout"?${result}={...${result},stdout:${earlier}+${result}.stdout,internalOutputAccounting:{stdout:${bytes}+(${result}.internalOutputAccounting?.stdout??0),stderr:${result}.internalOutputAccounting?.stderr??0}}:${result}={...${result},stderr:${earlier}+${result}.stderr,internalOutputAccounting:{stdout:${result}.internalOutputAccounting?.stdout??0,stderr:${bytes}+(${result}.internalOutputAccounting?.stderr??0)}});let ${next}=${node}.commands.length>1`);
};

const XTRACE_QUOTE = /function ([\w$]+)\(([\w$]+)\)\{if\(\2===""\)return"''";[\s\S]{0,900}?\}(?=async function [\w$]+\([\w$]+,[\w$]+,[\w$]+\)\{if\(![\w$]+\.state\.options\.xtrace\)return"";)/g;
const XTRACE_QUOTER = 'const __thebirdAnsiC = { 7: "\\\\a", 8: "\\\\b", 9: "\\\\t", 10: "\\\\n", 11: "\\\\v", 12: "\\\\f", 13: "\\\\r" };\nconst __thebirdTraceWord = (word) => { if (word === "") return "\'\'"; if (/[ \\t\\n\'"\\\\|&;()<>!{}*[?\\]^$`]|^[~#]|[=:]~/.test(word)) return word === "\'" ? "\\\\\'" : `\'${word.replaceAll("\'", "\'\\\\\'\'")}\'`; if (!/[\\x00-\\x1f\\x7f]/.test(word)) return word; return `$\'${[...word].map((char) => { const code = char.charCodeAt(0); return __thebirdAnsiC[code] ?? (code < 32 || code === 127 ? `\\\\${code.toString(8).padStart(3, "0")}` : char); }).join("")}\'`; };\n';

export const xtraceQuoting = (text) => {
  const found = [...text.matchAll(XTRACE_QUOTE)].length;
  if (found !== 1) throw new Error(`just-bash: expected 1 xtrace word quoter, found ${found}; review the xtrace quoting patch before vendoring this version`);
  return XTRACE_QUOTER + text.replace(XTRACE_QUOTE, (match, name, word) => `function ${name}(${word}){return __thebirdTraceWord(${word})}`);
};

const ARITH_PARSE_HEAD = /parseArithmeticCommand\(\)\{let ([\w$]+)=this\.expect\(([\w$]+)\.DPAREN_START\)/g;
const ARITH_PARSE_END = /([\w$]+)\|\|this\.expect\(([\w$]+)\.DPAREN_END\);let ([\w$]+)=this\.parseArithmeticExpression\(([\w$]+)\.trim\(\)\),/g;
const ARITH_RUN = /async executeArithmeticCommand\(([\w$]+)\)\{return /g;
const ARITH_LOOP = /async function ([\w$]+)\(([\w$]+),([\w$]+)\)\{let ([\w$]+)=\3\.line;\4!==void 0&&\(\2\.state\.currentLine=\4\);let ([\w$]+)=new ([\w$]+)\(\2\),[\w$]+=0,[\w$]+=0;\3\.init&&/g;
const ARITH_LOOP_PARTS = /await ([\w$]+)\(([\w$]+),([\w$]+)\.(init|condition|update)\.expression\)/g;

export const arithmeticTrace = (text) => {
  for (const [pattern, what, count] of [[ARITH_PARSE_HEAD, 'arithmetic command start', 1], [ARITH_PARSE_END, 'arithmetic command end', 1], [ARITH_RUN, 'arithmetic command runner', 1], [XTRACE_COMMAND, 'xtrace command line', 1], [ARITH_LOOP, 'C-style for runner', 1], [ARITH_LOOP_PARTS, 'C-style for expression', 4]]) {
    const found = [...text.matchAll(pattern)].length;
    if (found !== count) throw new Error(`just-bash: expected ${count} ${what}, found ${found}; review the arithmetic trace patch before vendoring this version`);
  }
  const [, open] = [...text.matchAll(ARITH_PARSE_HEAD)][0];
  const [, , , , , , ps4] = [...text.matchAll(XTRACE_COMMAND)][0];
  const [, , , , , accumulator] = [...text.matchAll(ARITH_LOOP)][0];
  return text
    .replace(ARITH_PARSE_END, (match, closed, tokens, expression, source) => `let __thebirdClose=this.check(${tokens}.DPAREN_END)?this.current().start:this.tokens[this.pos-1].start;${closed}||this.expect(${tokens}.DPAREN_END);let ${expression}=this.parseArithmeticExpression(${source}.trim()),__thebirdRaw=${expression}.rawText=this._input?.slice(${open}.end,__thebirdClose),`)
    .replace(ARITH_RUN, (match, node) => `async executeArithmeticCommand(${node}){this.ctx.state.options.xtrace&&(this.ctx.state.expansionStderr=\`\${await ${ps4}(this.ctx)}(( \${${node}.expression.rawText??${node}.expression.originalText} ))\\n\`+(this.ctx.state.expansionStderr||""));return `)
    .replace(ARITH_LOOP_PARTS, (match, evaluate, ctx, node, part) => `(${ctx}.state.options.xtrace&&${tracedAppend(accumulator, ctx, node, `\`\${await ${ps4}(${ctx})}(( \${${node}.${part}.originalText} ))\\n\``)},await ${evaluate}(${ctx},${node}.${part}.expression))`);
};

const COND_BINARY = /case"CondBinary":\{let ([\w$]+)=await ([\w$]+)\(([\w$]+),([\w$]+)\.left\),([\w$]+)=[\s\S]{0,200}?,([\w$]+);if\(\4\.operator==="=~"\)/g;
const COND_BINARY_AT = /;if\(([\w$]+)\(([\w$]+)\.operator\)\)\{let ([\w$]+)=([\w$]+)\.state\.shoptOptions\.nocasematch;return ([\w$]+)\(\2\.operator,/g;
const COND_UNARY = /case"CondUnary":\{let ([\w$]+)=await ([\w$]+)\(([\w$]+),([\w$]+)\.operand\);/g;
const COND_NOT = /:!await ([\w$]+)\(([\w$]+),([\w$]+)\.operand\);case"CondAnd"/g;
const COND_WORD = /case"CondWord":return await ([\w$]+)\(([\w$]+),([\w$]+)\.word\)!=="";/g;
const COND_HELPERS = 'const __thebirdCondValue = (value) => (value === "" ? "\'\'" : value);\nconst __thebirdCondPattern = (word, expanded) => { const quoted = (text) => [...text].map((char) => `\\\\${char}`).join(""); if (!word?.parts?.some((part) => ["SingleQuoted", "DoubleQuoted", "Escaped"].includes(part.type))) return __thebirdCondValue(expanded); let out = ""; for (const part of word.parts) { if (part.type === "Literal") out += part.value; else if (part.type === "Glob") out += part.pattern; else if (part.type === "SingleQuoted" || part.type === "Escaped") out += quoted(part.value); else if (part.type === "DoubleQuoted" && part.parts.every((inner) => inner.type === "Literal")) out += quoted(part.parts.map((inner) => inner.value).join("")); else return __thebirdCondValue(expanded); } return out; };\nconst __thebirdCondTrace = async (ctx, ps4, words) => { const negated = ctx.state.__thebirdNot; ctx.state.__thebirdNot = false; if (ctx.state.options.xtrace) ctx.state.expansionStderr = `${ctx.state.expansionStderr || ""}${await ps4(ctx)}[[ ${negated ? "! " : ""}${words.join(" ")} ]]\\n`; };\n';

export const conditionalTrace = (text) => {
  for (const [pattern, what] of [[COND_BINARY, 'binary test'], [COND_BINARY_AT, 'binary test pattern match'], [COND_UNARY, 'unary test'], [COND_NOT, 'negated test'], [COND_WORD, 'word test'], [XTRACE_COMMAND, 'xtrace command line']]) {
    const found = [...text.matchAll(pattern)].length;
    if (found !== 1) throw new Error(`just-bash: expected 1 ${what}, found ${found}; review the [[ ]] trace patch before vendoring this version`);
  }
  const [, left, , ctx, node, , right] = [...text.matchAll(COND_BINARY)][0];
  const [, , , , , , ps4] = [...text.matchAll(XTRACE_COMMAND)][0];
  return COND_HELPERS + text
    .replace(COND_BINARY_AT, (match) => `;await __thebirdCondTrace(${ctx},${ps4},[__thebirdCondValue(${left}),${node}.operator,["==","=","!="].includes(${node}.operator)?__thebirdCondPattern(${node}.right,${right}):__thebirdCondValue(${right})])${match}`)
    .replace(COND_UNARY, (match, value, expand, context, unary) => `${match}await __thebirdCondTrace(${context},${ps4},[${unary}.operator,__thebirdCondValue(${value})]);`)
    .replace(COND_NOT, (match, evaluate, context, negation) => `:(${context}.state.__thebirdNot=${negation}.operand.type!=="CondGroup",!await ${evaluate}(${context},${negation}.operand));case"CondAnd"`)
    .replace(COND_WORD, (match, expand, context, word) => `case"CondWord":{let __thebirdWord=await ${expand}(${context},${word}.word);await __thebirdCondTrace(${context},${ps4},["-n",__thebirdCondValue(__thebirdWord)]);return __thebirdWord!==""}`);
};

export const engineResolve = (work) => ({
  name: 'thebird-engine-resolve',
  setup(build) {
    const fromReadableStream = (importer) => /[\\/]readable-stream[\\/]/.test(importer);
    build.onResolve({ filter: /^process\/?$/ }, (args) => (fromReadableStream(args.importer) ? { path: join(work, 'rs-process.js') } : undefined));
    build.onResolve({ filter: /^buffer\/?$/ }, (args) => (fromReadableStream(args.importer) ? { path: join(work, 'rs-buffer.js') } : undefined));
    build.onLoad({ filter: /[\\/]just-bash[\\/]dist[\\/]bundle[\\/]browser\.js$/ }, async (args) => ({ contents: conditionalTrace(arithmeticTrace(xtraceQuoting(mergedPipelineStderr(errTraps(assignmentTrace(xtraceCompound(xtraceFirst(sourceTransforms(integerTestMessage(sanitizedStderrAccounting(abortKeepsOutput(bashSource(patternBrackets(sedNthGlobal(keepWorkspacePaths(await readFile(args.path, 'utf8'))))))))))))))))), loader: 'js' }));
  },
});
