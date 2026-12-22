import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { decodeBytes, encodeText } from '../../web/byte-text.js';
import { descriptorContexts } from './engine-descriptors.mjs';
import { shellProcess } from './engine-shell.mjs';
import { shellFunctions } from './engine-functions.mjs';
import { shellState } from './engine-state.mjs';
import { shellBuiltins } from './engine-builtins.mjs';
import { syntaxErrors } from './engine-syntax.mjs';
import { globPaths } from './engine-glob.mjs';
import { closedReaders } from './engine-readers.mjs';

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
  const [, ps4] = [...text.matchAll(XTRACE_PS4)][0];
  const sources = [...text.matchAll(/function ([\w$]+)\(([\w$]+)\)\{return ([\w$]+)\(\2\.parts,!1\)\}/g)];
  if (sources.length !== 1) throw new Error(`just-bash: expected 1 word source printer, found ${sources.length}; review the xtrace patch before vendoring this version`);
  return text
    .replace(XTRACE_PS4, (match, name, ctx) => `async function ${name}(${ctx}){let __thebirdPs4=await __thebirdPs4Base(${ctx}),__thebirdDepth=${ctx}.substitutionDepth??0;return __thebirdPs4&&__thebirdDepth?__thebirdPs4[0].repeat(__thebirdDepth)+__thebirdPs4:__thebirdPs4}${match.replace(`async function ${name}(`, 'async function __thebirdPs4Base(')}`)
    .replace(XTRACE_FOR, (match, item, list, count, between, ctx, node, statement, outcome, accumulator) => `for(let ${item} of ${list}){${count}++,${between}${ctx}.state.env.set(${node}.variable,${item});${tracedAppend(accumulator, ctx, node, `await ${command}(${ctx},"for",[${node}.variable,"in",...${list}])`)};try{for(let ${statement} of ${node}.body){let ${outcome}=await ${ctx}.executeStatement(${statement});${accumulator}.append(`)
    .replace(XTRACE_CASE, (match, accumulator, kind, ctx, status, word, expand, node, falling) => `{let ${accumulator}=new ${kind}(${ctx}),${status}=0,${word}=await ${expand}(${ctx},${node}.word),${falling}=!1;${tracedAppend(accumulator, ctx, node, `(await ${ps4}(${ctx}))+"case "+${sources[0][1]}(${node}.word)+" in\\n"`)};for(let`);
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
    .replace(ERR_SUBSHELL, (match, entry, ctx) => `${entry}${ctx}.state.options.errtrace||${ctx}.state.env.delete("__thebird_trap_ERR");`)
    .replace(ERR_AND_OR, (match, pipeline, node, index, operator, skip, outcome) => `let ${pipeline}=${node}.pipelines[${index}],${operator};if(${skip})continue;let ${outcome}=await (async(__thebirdCondition=this.ctx.state.inCondition)=>{(${index}<${node}.pipelines.length-1||${pipeline}.negated)&&(this.ctx.state.inCondition=!0);try{return await this.executePipeline(${pipeline})}finally{this.ctx.state.inCondition=__thebirdCondition}})();`);
  return ERR_HELPERS + patched.replace(ERR_STATEMENT, (match, more, at, node, safe, negated, status) => {
    const trap = `if(${status}!==0&&${at}===${node}.pipelines.length-1&&!${negated}&&!this.ctx.state.inCondition&&!${safe}&&!this.ctx.state.__thebirdInErr){let __thebirdTrap=this.ctx.state.env.get("__thebird_trap_ERR");let __thebirdLast=${node}.pipelines[${at}].commands;if(__thebirdTrap&&!(this.ctx.substitutionDepth>0)&&(this.ctx.state.options.errtrace||!(this.ctx.state.callDepth>0))&&(__thebirdLast.length>1||__thebirdErrKinds.has(__thebirdLast.at(-1)?.type)&&!__thebirdInternal(__thebirdLast.at(-1)))){this.ctx.state.__thebirdInErr=!0;let __thebirdLine=__thebirdLast.at(-1)?.line;__thebirdLine!==void 0&&(this.ctx.state.currentLine=__thebirdLine);try{let __thebirdAst=__thebirdUnlined(${parse}(__thebirdTrap));this.ctx.sourceTransform&&(__thebirdAst=this.ctx.sourceTransform(__thebirdAst));let __thebirdRan=await this.executeScript(__thebirdAst);${accumulator}.appendResult(__thebirdRan,${accounting}(__thebirdRan))}catch(__thebirdError){throw __thebirdError?.prependOutput?.(${accumulator}.stdout,${accumulator}.stderr),__thebirdError}finally{this.ctx.state.__thebirdInErr=!1}this.ctx.state.lastExitCode=${status},this.ctx.state.env.set("?",String(${status}))}}`;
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

const XTRACE_ASSIGNMENT = /(async function [\w$]+\(([\w$]+),([\w$]+),([\w$]+)\)\{return \2\.state\.options\.xtrace\?`\$\{await [\w$]+\(\2\)\}\$\{\3\}=)\$\{\4\}(\n`:""\})/g;

const XTRACE_APPEND = /([\w$]+)=([\w$]+)\?([\w$]+)\(([\w$]+),([\w$]+)\|\|"",([\w$]+)\):\6\}\1=([\w$]+)\(\4,([\w$]+),\1\),([\w$]+)\+=await ([\w$]+)\(\4,\8,\1\);/g;

export const xtraceQuoting = (text) => {
  const assignments = [...text.matchAll(XTRACE_ASSIGNMENT)].length;
  if (assignments !== 1) throw new Error(`just-bash: expected 1 assignment trace, found ${assignments}; review the xtrace quoting patch before vendoring this version`);
  const appends = [...text.matchAll(XTRACE_APPEND)].length;
  if (appends !== 1) throw new Error(`just-bash: expected 1 appending assignment trace, found ${appends}; review the xtrace quoting patch before vendoring this version`);
  text = text
    .replace(XTRACE_ASSIGNMENT, (match, head, ctx, name, value, tail) => `${head}\${${value}===""?"":__thebirdTraceWord(${value})}${tail}`)
    .replace(XTRACE_APPEND, (match, value, appending, append, ctx, current, raw, fixed, name, out, trace) => `${match.slice(0, match.lastIndexOf(`${trace}(`))}${trace}(${ctx},${appending}?${name}+"+":${name},${appending}?${raw}:${value});`);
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

const NAME_EXPAND = /let ([\w$]+)=await ([\w$]+)\(this\.ctx,([\w$]+)\.name\),([\w$]+)=\[\],([\w$]+)=\[\],([\w$]+)=\(([\w$]+),([\w$]+)\)=>\{/g;
const NAME_ARGS = /([\w$]+)\.push\(([\w$]+)\),([\w$]+)\.push\(([\w$]+)\)\};if\(([\w$]+)\(([\w$]+)\.name,\["local"/g;
const NAME_FIELDS = /let ([\w$]+)=await ([\w$]+)\(this\.ctx,([\w$]+)\);for\(let ([\w$]+) of \1\.values\)([\w$]+)\(\4,\1\.quoted\)\}let ([\w$]+)=([\w$]+)\.name\.parts\.every\(/g;

export const commandNameFields = (text) => {
  for (const [pattern, what] of [[NAME_EXPAND, 'command name expansion'], [NAME_ARGS, 'argument collector'], [NAME_FIELDS, 'argument fields']]) {
    const found = [...text.matchAll(pattern)].length;
    if (found !== 1) throw new Error(`just-bash: expected 1 ${what}, found ${found}; review the command name patch before vendoring this version`);
  }
  const [, , fields] = [...text.matchAll(NAME_FIELDS)][0];
  const [, , , , , , collect] = [...text.matchAll(NAME_EXPAND)][0];
  return text
    .replace(NAME_EXPAND, (match, name, expand, node, args, quoted, push, value, flag) => `let __thebirdNames=${node}.name.parts.every(__thebirdPart=>__thebirdPart.type==="Literal"||__thebirdPart.type==="SingleQuoted"||__thebirdPart.type==="Escaped")?null:await ${fields}(this.ctx,${node}.name),${name}=__thebirdNames?__thebirdNames.values[0]??"":await ${expand}(this.ctx,${node}.name),${args}=[],${quoted}=[],${push}=(${value},${flag})=>{`)
    .replace(NAME_ARGS, (match) => match.replace(/\};if\(/, `};__thebirdNames&&__thebirdNames.values.slice(1).forEach(__thebirdField=>${collect}(__thebirdField,__thebirdNames.quoted));if(`))
    .replace(NAME_FIELDS, (match, outcome, expand, word, field, push, empty, node) => match.replace(`let ${empty}=${node}.name.parts.every(`, `let ${empty}=__thebirdNames!==null&&__thebirdNames.values.length===0||${node}.name.parts.every(`));
};

const SUBSCRIPT_ARITHMETIC = /(async function [\w$]+\(([\w$]+),([\w$]+)\)\{let ([\w$]+)=\3,[\s\S]{0,200}?let ([\w$]+)="",([\w$]+)=0;for\(;\6<\4\.length;\)if\(\4\[\6\]==="\$"\))if\(\4\[\6\+1\]==="\("\)\{/g;
const STATELESS_SUBSTITUTION = /([\w$]+)\.execFn\(([\w$.]+),\{signal:\1\.state\.signal\}\)/g;
const WORD_PARSER = /new ([\w$]+)\(\)\.parseWordFromString\(([\w$]+),!1,!1\);return await ([\w$]+)\(([\w$]+),/g;

export const substitutionState = (text) => {
  for (const [pattern, what, count] of [[SUBSCRIPT_ARITHMETIC, 'subscript substitution scan', 1], [STATELESS_SUBSTITUTION, 'stateless substitution', 4], [WORD_PARSER, 'word parser', 2]]) {
    const found = [...text.matchAll(pattern)].length;
    if (found !== count) throw new Error(`just-bash: expected ${count} ${what}, found ${found}; review the substitution patch before vendoring this version`);
  }
  const [, parser, , expand] = [...text.matchAll(WORD_PARSER)][0];
  const helpers = `const __thebirdArithmeticEnd = (source, at) => { if (source[at + 1] !== "(" || source[at + 2] !== "(") return -1; let depth = 0; for (let index = at + 1; index < source.length; index++) { if (source[index] === "(") depth++; else if (source[index] === ")" && --depth === 0) return source[index - 1] === ")" ? index + 1 : -1; } return -1; };\nconst __thebirdExpandText = (ctx, source) => ${expand}(ctx, new ${parser}().parseWordFromString(source, !1, !1));\nconst __thebirdSubstitute = async (ctx, command) => ({ stdout: await __thebirdExpandText(ctx, \`$(\${command}\n)\`), stderr: "" });\n`;
  return helpers + text
    .replace(STATELESS_SUBSTITUTION, (match, ctx, command) => `__thebirdSubstitute(${ctx},${command})`)
    .replace(SUBSCRIPT_ARITHMETIC, (match, head, ctx, given, source, out, at) => `${head}if(__thebirdArithmeticEnd(${source},${at})>0){let __thebirdEnd=__thebirdArithmeticEnd(${source},${at});${out}+=await __thebirdExpandText(${ctx},${source}.slice(${at},__thebirdEnd)),${at}=__thebirdEnd}else if(${source}[${at}+1]==="("){`);
};

const UTILITY_PATCHES = [
  { what: '@Q quoting', count: 1, from: /function ([\w$]+)\(([\w$]+)\)\{if\(\2===""\)return"''";if\(\/\[\\n\\r\\t\\x00-\\x1f\\x7f'\]\/\.test\(\2\)\)\{/g, to: (_, name, value) => `function ${name}(${value}){if(${value}==="")return"''";if(!/[\\x00-\\x1f\\x7f]/.test(${value}))return ${value}==="'"?"\\\\'":"'"+${value}.replace(/'/g,"'\\\\''")+"'";if(!0){let __thebirdQuoted="$'";for(let __thebirdChar of ${value}){let __thebirdCode=__thebirdChar.charCodeAt(0);__thebirdQuoted+=__thebirdChar==="'"?"\\\\'":__thebirdChar==="\\\\"?"\\\\\\\\":{7:"\\\\a",8:"\\\\b",9:"\\\\t",10:"\\\\n",11:"\\\\v",12:"\\\\f",13:"\\\\r",27:"\\\\E"}[__thebirdCode]??(__thebirdCode<32||__thebirdCode===127?"\\\\"+__thebirdCode.toString(8).padStart(3,"0"):__thebirdChar)}return __thebirdQuoted+"'"}if(!1){` },
];

export const utilityOptions = (text) => {
  let patched = text;
  for (const { what, count, from, to } of UTILITY_PATCHES) {
    const found = [...patched.matchAll(from)].length;
    if (found !== count) throw new Error(`just-bash: expected ${count} ${what}, found ${found}; review the utility patches before vendoring this version`);
    patched = patched.replace(from, to);
  }
  return patched;
};

const COMMAND_PATCHES = [
  { what: 'simple command entry', count: 1, from: /async executeSimpleCommandInner\(([\w$]+),([\w$]+),([\w$]+),([\w$]+)\)\{if\(\1\.line!==void 0&&\(this\.ctx\.state\.currentLine=\1\.line\),/g, to: (match, node) => `${match}this.ctx.state.__thebirdInErr||this.ctx.substitutionDepth>0||__thebirdInternal(${node})||(this.ctx.state.__thebirdCommand=__thebirdCommandText(${node})),` },
  { what: 'LINENO reader', count: 1, from: /case"LINENO":return String\(([\w$]+)\.state\.currentLine\);/g, to: (match, ctx) => `case"BASH_COMMAND":return ${ctx}.state.__thebirdCommand??"";${match}` },
  { what: 'set special names', count: 1, from: /new Set\(\["\?","\$","#","_","-","0","PPID","UID","EUID","RANDOM","SECONDS","BASH_VERSION","!","BASHPID","LINENO"\]\)/g, to: () => 'new Set(["?","$","#","_","-","0","PPID","UID","EUID","RANDOM","SECONDS","BASH_VERSION","!","BASHPID","LINENO","BASH_COMMAND"])' },
];
const WORD_SOURCE = /function ([\w$]+)\(([\w$]+)\)\{return ([\w$]+)\(\2\.parts,!1\)\}/g;

const commandText = (word) => (command) => {
  const assigned = (command.assignments ?? []).filter((entry) => !entry.name.startsWith('__thebird')).map((entry) => `${entry.name}${entry.append ? '+=' : '='}${entry.array ? `(${entry.array.map(word).join(' ')})` : entry.value ? word(entry.value) : ''}`);
  const redirected = (command.redirections ?? []).filter((entry) => !entry.enclosing && !(entry.target?.type === 'Word' && word(entry.target).includes('__thebird'))).map((entry) => {
    const target = entry.target?.type === 'Word' ? word(entry.target) : entry.target?.delimiter ?? '';
    return /^[<>]&$/.test(entry.operator) ? `${entry.fd ?? ''}${entry.operator}${target}` : `${entry.fd ?? ''}${entry.operator} ${target}`;
  });
  return [...assigned, ...(command.name ? [word(command.name)] : []), ...command.args.map(word), ...redirected].join(' ');
};

export const bashCommand = (text) => {
  const words = [...text.matchAll(WORD_SOURCE)];
  if (words.length !== 1) throw new Error(`just-bash: expected 1 word source printer, found ${words.length}; review the BASH_COMMAND patch before vendoring this version`);
  let patched = text;
  for (const { what, count, from, to } of COMMAND_PATCHES) {
    const found = [...patched.matchAll(from)].length;
    if (found !== count) throw new Error(`just-bash: expected ${count} ${what}, found ${found}; review the BASH_COMMAND patch before vendoring this version`);
    patched = patched.replace(from, to);
  }
  return `const __thebirdCommandText = (${commandText})(${words[0][1]});\n${patched}`;
};

const DIFF_PATCHES = [
  { what: 'diff flag spec', count: 1, from: /(ignoreCase:\{short:"i",long:"ignore-case",type:"boolean"\},)(version:\{long:"version",type:"boolean"\}\})/g, to: (_, before, after) => `${before}ignoreAllSpace:{short:"w",long:"ignore-all-space",type:"boolean"},ignoreSpaceChange:{short:"b",long:"ignore-space-change",type:"boolean"},ignoreBlankLines:{short:"B",long:"ignore-blank-lines",type:"boolean"},unifiedLines:{short:"U",type:"number"},contextLines:{short:"C",type:"number"},text:{short:"a",long:"text",type:"boolean"},${after}` },
  { what: 'diff key flags', count: 1, from: /let ([\w$]+)=([\w$]+)\.brief,([\w$]+)=\2\.reportSame,([\w$]+)=\2\.ignoreCase,/g, to: (_, brief, flags, same, key) => `let ${brief}=${flags}.brief,${same}=${flags}.reportSame,${key}=(${flags}.unifiedLines!==void 0&&(${flags}.unified=!0),${flags}.contextLines!==void 0&&!${flags}.unified&&(${flags}.context=!0),__thebirdDiffKey(${flags})),` },
  { what: 'diff identity check', count: 1, from: /let ([\w$]+)=([\w$]+),([\w$]+)=([\w$]+);if\(([\w$]+)&&\(\1=\1\.toLowerCase\(\),\3=\3\.toLowerCase\(\)\),\1===\3\)/g, to: (_, left, oldText, right, newText, key) => `let ${left}=${oldText},${right}=${newText};if(${key}?__thebirdDiffHunks(__thebirdDiffRun(${oldText},${newText},${key}),${key}).length===0:${left}===${right})` },
  { what: 'diff line keys', count: 1, from: /return ([\w$]+)\?([\w$]+)\.toLowerCase\(\):\2\}\)\}/g, to: (_, key, line) => `return ${key}?typeof ${key}==="function"?${key}(${line}):${line}.toLowerCase():${line}})}` },
  { what: 'diff hunks', count: 1, from: /let ([\w$]+)=([\w$]+)\(([\w$]+)\),([\w$]+)=\2\(([\w$]+)\),([\w$]+)=([\w$]+)\(\1,\4,([\w$]+)\),([\w$]+);return ([\w$]+)\.unified\?\9=([\w$]+)\(([\w$]+),([\w$]+),\1,\4,\6,([\w$]+)\):\10\.context\?\9=([\w$]+)\(\12,\13,\1,\4,\6,\14\)/g, to: (_, oldLines, split, oldText, newLines, newText, hunks, compute, key, output, flags, unified, leftName, rightName, context, contextual) => `let ${oldLines}=${split}(${oldText}),${newLines}=${split}(${newText}),${hunks}=__thebirdDiffHunks({hunks:${compute}(${oldLines},${newLines},${key}),old:${oldLines},fresh:${newLines}},${key}),${output};return ${flags}.unified?${output}=${unified}(${leftName},${rightName},${oldLines},${newLines},${hunks},${flags}.unifiedLines??${flags}.contextLines??${context}):${flags}.context?${output}=${contextual}(${leftName},${rightName},${oldLines},${newLines},${hunks},${flags}.contextLines??${flags}.unifiedLines??${context})` },
];

const DIFF_HELPERS = `const __thebirdDiffKey = (flags) => {
  if (!flags.ignoreCase && !flags.ignoreAllSpace && !flags.ignoreSpaceChange && !flags.ignoreBlankLines) return !1;
  const key = (line) => {
    let value = flags.ignoreCase ? line.toLowerCase() : line;
    if (flags.ignoreAllSpace) value = value.replace(/[ \\\\t\\\\r\\\\f\\\\v]+/g, "");
    else if (flags.ignoreSpaceChange) value = value.replace(/[ \\\\t\\\\r\\\\f\\\\v]+/g, " ").replace(/ (?=\\\\n?$)/, "");
    return value;
  };
  key.flags = flags;
  return key;
};
const __thebirdDiffHunks = (run, key) => {
  if (!key || !key.flags.ignoreBlankLines) return run.hunks;
  const blank = (lines, start, count) => lines.lines.slice(start, start + count).every((line) => key(line + "\\\\n") === key("\\\\n"));
  return run.hunks.filter((hunk) => !(blank(run.old, hunk.oldStart, hunk.oldCount) && blank(run.fresh, hunk.newStart, hunk.newCount)));
};
`;

export const diffOptions = (text) => {
  const runs = [...text.matchAll(DIFF_PATCHES.at(-1).from)];
  if (runs.length !== 1) throw new Error(`just-bash: expected 1 diff hunks, found ${runs.length}; review the diff options patch before vendoring this version`);
  const [, , split, , , , , compute] = runs[0];
  const runner = `const __thebirdDiffRun = (left, right, key) => { const old = ${split}(left), fresh = ${split}(right); return { hunks: ${compute}(old, fresh, key), old, fresh }; };\n`;
  let patched = text;
  for (const { what, count, from, to } of DIFF_PATCHES) {
    const found = [...patched.matchAll(from)].length;
    if (found !== count) throw new Error(`just-bash: expected ${count} ${what}, found ${found}; review the diff options patch before vendoring this version`);
    patched = patched.replace(from, to);
  }
  return DIFF_HELPERS + runner + patched;
};

const SELECT_PARSE = /case ([\w$]+)\.FOR:return ([\w$]+)\(this\);/g;
const SELECT_PARSE_BARE = /if\(this\.check\(([\w$]+)\.FOR\)\)return ([\w$]+)\(this,\{skipRedirections:([\w$]+)\}\);/g;
const SELECT_RUN = /case"For":return ([\w$]+)\(this\.ctx,([\w$]+)\);/g;
const LOOP_RUNNERS = /async function ([\w$]+)\(([\w$]+),([\w$]+)\)\{return ([\w$]+)\(\2,\3\.redirections,"",\(\)=>([\w$]+)\(\2,\3\)\)\}async function \5\(\2,\3\)\{let ([\w$]+)=new ([\w$]+)\(\2\),/g;
const LOOP_SETTLE = /catch\(([\w$]+)\)\{let ([\w$]+)=([\w$]+)\(\1,([\w$]+)\.stdout,\4\.stderr,([\w$]+)\.state\.loopDepth\);if\(\4\.replace\(\2\.stdout,\2\.stderr\),\2\.exitCode!==void 0&&\(([\w$]+)=([\w$]+)\(\5,\2\.exitCode\)\)/g;

const selectMenu = (words, columns) => {
  const width = Number.parseInt(columns ?? '', 10) > 0 ? Number.parseInt(columns, 10) : 80;
  const indices = String(words.length).length;
  const widest = Math.max(...words.map((word) => word.length)) + indices + 4;
  let cols = Math.max(1, Math.floor(width / widest));
  let rows = Math.floor(words.length / cols) + (words.length % cols !== 0 ? 1 : 0);
  cols = Math.floor(words.length / rows) + (words.length % rows !== 0 ? 1 : 0);
  if (rows === 1) [rows, cols] = [cols, 1];
  const first = String(rows).length;
  let text = '';
  for (let row = 0; row < rows; row++) {
    let index = row;
    let pos = 0;
    for (;;) {
      const size = pos === 0 ? first : indices;
      text += `${String(index + 1).padStart(size)}) ${words[index]}`;
      let from = pos + words[index].length + size + 2;
      index += rows;
      if (index >= words.length) break;
      const to = pos + widest;
      while (from < to) {
        if (Math.floor(to / 8) > Math.floor(from / 8)) {
          text += '\t';
          from += 8 - (from % 8);
        } else {
          text += ' ';
          from++;
        }
      }
      pos += widest;
    }
    text += '\n';
  }
  return text;
};

const selectRun = (accumulator, settle, status, expand, parse) => `async (ctx, node) => {
  const out = new ${accumulator}(ctx);
  const merged = (node.redirections ?? []).reduce((into, redirection) => {
    const only = redirection.target?.parts?.length === 1 ? redirection.target.parts[0] : null;
    const toOut = only?.type === "Literal" ? only.value === "1" : only?.type === "ParameterExpansion" && only.parameter === "__thebird_merged" && ctx.state.env.get("__thebird_merged") === "1";
    if (redirection.fd === 2 && redirection.operator === ">&") return toOut;
    if (redirection.fd === 2 || redirection.operator === "&>" || redirection.operator === "&>>") return !1;
    return into;
  }, !1);
  const say = (text) => (merged ? out.append(text, "") : out.append("", text));
  const words = [];
  if (node.words === null) for (let at = 1; at <= Number(ctx.state.env.get("#") || 0); at++) words.push(ctx.state.env.get(String(at)) ?? "");
  else for (const word of node.words) words.push(...(await ${expand}(ctx, word)).values);
  if (words.length === 0) return out.build(0);
  const menu = __thebirdSelectMenu(words, ctx.state.env.get("COLUMNS"));
  const [reader] = ${parse}("IFS= read -r REPLY").statements;
  let code = 0;
  ctx.state.loopDepth++;
  try {
    say(menu);
    for (;;) {
      say(ctx.state.env.get("PS3") ?? "#? ");
      const read = await ctx.executeStatement(reader);
      out.append(read.stdout, read.stderr);
      if (read.exitCode !== 0) {
        out.append("\\n", "");
        code = 1;
        break;
      }
      const reply = ctx.state.env.get("REPLY") ?? "";
      if (reply === "") {
        say(menu);
        continue;
      }
      ctx.state.env.set(node.variable, words[/^\\s*\\d+\\s*$/.test(reply) ? Number(reply) - 1 : -1] ?? "");
      try {
        for (const statement of node.body) {
          const ran = await ctx.executeStatement(statement);
          out.append(ran.stdout, ran.stderr);
          code = ran.exitCode;
        }
      } catch (error) {
        const settled = ${settle}(error, out.stdout, out.stderr, ctx.state.loopDepth);
        out.replace(settled.stdout, settled.stderr);
        if (settled.exitCode !== void 0) code = ${status}(ctx, settled.exitCode);
        if (settled.action === "break") break;
        if (settled.action === "continue") continue;
        if (settled.action === "error") return out.build(settled.exitCode ?? 1);
        throw settled.error;
      }
    }
  } finally {
    ctx.state.loopDepth--;
  }
  return out.build(code);
}`;

export const selectLoops = (text) => {
  for (const [pattern, what, count] of [[SELECT_PARSE, 'for parser', 1], [SELECT_PARSE_BARE, 'bare for parser', 1], [SELECT_RUN, 'for executor', 1], [LOOP_RUNNERS, 'loop runners', 2], [LOOP_SETTLE, 'loop error settlers', 4]]) {
    const found = [...text.matchAll(pattern)].length;
    if (found !== count) throw new Error(`just-bash: expected ${count} ${what}, found ${found}; review the select patch before vendoring this version`);
  }
  const [, runFor] = [...text.matchAll(SELECT_RUN)][0];
  const runner = [...text.matchAll(LOOP_RUNNERS)].find((match) => match[1] === runFor);
  if (!runner) throw new Error('just-bash: the for executor is not a loop runner; review the select patch before vendoring this version');
  const [, , , , redirect, , , accumulator] = runner;
  const [, , , settle, , , , status] = [...text.matchAll(LOOP_SETTLE)][0];
  const words = [...text.matchAll(/for\(let ([\w$]+) of ([\w$]+)\.words\)\{let ([\w$]+)=await ([\w$]+)\(([\w$]+),\1\)/g)];
  if (words.length !== 1) throw new Error(`just-bash: expected 1 for-loop word expansion, found ${words.length}; review the select patch before vendoring this version`);
  const [, , , , expand] = words[0];
  const [, , parse] = [...text.matchAll(ERR_PARSE)][0];
  const helpers = `const __thebirdSelectMenu = ${selectMenu};\nconst __thebirdSelectRun = ${selectRun(accumulator, settle, status, expand, parse)};\nconst __thebirdSelectParse = (parser, parseFor, tokens, options) => { parser.current().type = tokens.FOR; const node = parseFor(parser, options); node.select = !0; return node; };\n`;
  return helpers + text
    .replace(SELECT_PARSE, (match, tokens, parseFor) => `case ${tokens}.SELECT:return __thebirdSelectParse(this,${parseFor},${tokens});${match}`)
    .replace(SELECT_PARSE_BARE, (match, tokens, parseFor, skip) => `if(this.check(${tokens}.SELECT))return __thebirdSelectParse(this,${parseFor},${tokens},{skipRedirections:${skip}});${match}`)
    .replace(SELECT_RUN, (match, run, node) => `case"For":return ${node}.select?${redirect}(this.ctx,${node}.redirections,"",()=>__thebirdSelectRun(this.ctx,${node})):${run}(this.ctx,${node});`);
};

const LOCALE_COMPARE = /([\w$]+(?:\.[\w$]+|\[[\w$]+\])*)\.localeCompare\(([\w$]+(?:\.[\w$]+|\[[\w$]+\])*)\)/g;
const SORT_FOLD = /([\w$]+)\.ignoreCase&&\(([\w$]+)=\2\.toLowerCase\(\),([\w$]+)=\3\.toLowerCase\(\)\)/g;
const ORDER_HELPERS = 'const __thebirdCodeOrder = (left, right) => { const size = Math.min(left.length, right.length); for (let at = 0; at < size; at++) { let one = left.charCodeAt(at); let two = right.charCodeAt(at); if (one === two) continue; if (one >= 0xd800 && two >= 0xd800) { one = one < 0xe000 ? one + 0x2000 : one - 0x800; two = two < 0xe000 ? two + 0x2000 : two - 0x800; } return one < two ? -1 : 1; } return left.length - right.length; };\n';

export const codePointOrder = (text) => {
  for (const [pattern, what, count] of [[LOCALE_COMPARE, 'locale comparisons', 12], [SORT_FOLD, 'sort case folds', 1]]) {
    const found = [...text.matchAll(pattern)].length;
    if (found !== count) throw new Error(`just-bash: expected ${count} ${what}, found ${found}; review the code point order patch before vendoring this version`);
  }
  return ORDER_HELPERS + text.replace(LOCALE_COMPARE, (_, left, right) => `__thebirdCodeOrder(${left},${right})`).replace(SORT_FOLD, (_, options, left, right) => `${options}.ignoreCase&&(${left}=${left}.toUpperCase(),${right}=${right}.toUpperCase())`);
};

const EXTGLOB_BANG = /([\w$]+)==="!"\?([\w$]+)==="="\?\(this\.pos=[\w$]+\+2,this\.column=[\w$]+\+2,this\.makeToken\(([\w$]+)\.WORD,"!=",([\w$]+),([\w$]+),([\w$]+)\)/g;

export const extglobWords = (text) => {
  const found = [...text.matchAll(EXTGLOB_BANG)].length;
  if (found !== 1) throw new Error(`just-bash: expected 1 lexer ! operator, found ${found}; review the extglob word patch before vendoring this version`);
  return text.replace(EXTGLOB_BANG, (match, char, next, tokens, start, line, column) => `${char}==="!"&&${next}==="("&&[${tokens}.WORD,${tokens}.NAME,${tokens}.NUMBER,${tokens}.IN,${tokens}.DSEMI,${tokens}.SEMI_AND,${tokens}.SEMI_SEMI_AND].includes(this.tokens[this.tokens.length-1]?.type)?this.readWord(${start},${line},${column}):${match}`);
};

const REGEX_FACTORY = /function ([\w$]+)\(([\w$]+),([\w$]+)="",([\w$]+)=\{\}\)\{return new ([\w$]+)\(\2,\3,\4\)\}/g;
const NEGATION_HELPERS = 'const __thebirdNegationRegex = (pattern, flags) => { const re = new RegExp(pattern, flags); const fresh = () => new RegExp(pattern, flags); return { test: (input) => { re.lastIndex = 0; return re.test(input); }, exec: (input) => re.exec(input), match: (input) => input.match(fresh()), replace: (input, replacement) => input.replace(fresh(), replacement), split: (input, limit) => input.split(fresh(), limit), search: (input) => input.search(fresh()), matchAll: (input) => input.matchAll(new RegExp(pattern, flags.includes("g") ? flags : `${flags}g`)), get native() { return re; }, get source() { return pattern; }, get flags() { return flags; }, get global() { return re.global; }, get ignoreCase() { return re.ignoreCase; }, get multiline() { return re.multiline; }, get lastIndex() { return re.lastIndex; }, set lastIndex(value) { re.lastIndex = value; } }; };\n';

export const extglobNegation = (text) => {
  const found = [...text.matchAll(REGEX_FACTORY)].length;
  if (found !== 1) throw new Error(`just-bash: expected 1 regular expression factory, found ${found}; review the extglob negation patch before vendoring this version`);
  return NEGATION_HELPERS + text.replace(REGEX_FACTORY, (_, name, pattern, flags, options, kind) => `function ${name}(${pattern},${flags}="",${options}={}){try{return new ${kind}(${pattern},${flags},${options})}catch(__thebirdError){if(${pattern}.includes("(?!(?:")&&__thebirdError instanceof SyntaxError)return __thebirdNegationRegex(${pattern},${flags});throw __thebirdError}}`);
};

const BYTE_LENGTH = /function ([\w$]+)\(([\w$]+)\)\{(?=if\(typeof Buffer<"u"\)return Buffer\.byteLength\(\2,"utf8"\))/g;
const BYTE_DECODE = /(try\{return [\w$]+\.decode\(([\w$]+)\)\}catch\{return )[\w$]+(\}\}function [\w$]+\([\w$]+,[\w$]+=[\w$]+\)\{if\(![\w$]+\)return [\w$]+;)/g;
const BYTE_ENCODE = /(===([\w$]+)\.length\?\2:[\w$]+\()[\w$]+\.encode\(\2\)\)/g;
const FATAL_DECODER = /new TextDecoder\("utf-8",\{fatal:!0\}\)/g;
const REDIRECTED_COUNT = /(\(([\w$]+)\.internalOutputAccounting\?\.stdout\?\?0\)\+\(\2\.internalOutputAccounting\?\.stderr\?\?0\),[\w$]+=)([\w$]+)\(([\w$]+)\.stdout\)/g;
const FINAL_DECODE = /try\{return [\w$]+\.decode\([\w$]+\)\}catch\{return ([\w$]+)\}\}(?=function [\w$]+\((?:[\w$]+,){5}[\w$]+\)\{if\([\w$]+===void 0\)return;)/g;

const INPUT_HELPERS = String.raw`const __thebirdToBytes = (text) => {
  if (/^[\x00-\x7f]*$/.test(text)) return text;
  const bytes = __thebirdEncodeText(text);
  const parts = [];
  for (let at = 0; at < bytes.length; at += 8192) parts.push(String.fromCharCode(...bytes.subarray(at, at + 8192)));
  return parts.join('');
};
const __thebirdToText = (bytes) => (/^[\x00-\x7f]*$/.test(bytes) || /[^\x00-\xff]/.test(bytes) ? bytes : __thebirdDecodeBytes(Uint8Array.from(bytes, (char) => char.charCodeAt(0))));
const __thebirdInside = (bytes, at) => at < bytes.length && (bytes.charCodeAt(at) & 0xffc0) === 0x80;
const __thebirdAdvance = (bytes, count) => {
  let at = 0;
  for (let seen = 0; at < bytes.length && seen < count; seen++) {
    at++;
    while (__thebirdInside(bytes, at)) at++;
  }
  return at;
};
const __thebirdByte = (value) => String.fromCharCode(value < 128 ? value : 0xdc00 + (value & 255));
const __thebirdSimpleEscapes = { a: "\x07", b: "\b", e: "\x1b", E: "\x1b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v", "\\": "\\", "'": "'", '"': '"', "?": "?" };
const __thebirdQuoted = (source, start) => {
  let text = "";
  let at = start;
  while (at < source.length && source[at] !== "'") {
    if (source[at] !== "\\" || at + 1 >= source.length) {
      text += source[at++];
      continue;
    }
    const rest = source.slice(at + 1, at + 10);
    const digits = /^[0-7]{1,3}/.exec(rest) ?? /^x[0-9a-fA-F]{1,2}/.exec(rest) ?? /^u[0-9a-fA-F]{1,4}/.exec(rest) ?? /^U[0-9a-fA-F]{1,8}/.exec(rest);
    if (digits) {
      const kind = /^[xuU]/.exec(digits[0])?.[0];
      const value = parseInt(kind ? digits[0].slice(1) : digits[0], kind ? 16 : 8);
      text += kind === "u" || kind === "U" ? (value <= 0x10ffff ? String.fromCodePoint(value) : "") : __thebirdByte(value & 255);
      at += 1 + digits[0].length;
    } else if (rest[0] === "c" && rest.length > 1) {
      text += String.fromCharCode(rest[1] === "?" ? 127 : rest.charCodeAt(1) & 31);
      at += rest.startsWith("c\\\\") ? 4 : 3;
    } else if (Object.hasOwn(__thebirdSimpleEscapes, rest[0])) {
      text += __thebirdSimpleEscapes[rest[0]];
      at += 2;
    } else {
      text += "\\" + rest[0];
      at += 2;
    }
  }
  const end = text.indexOf("\0");
  return [__thebirdWholeText(end === -1 ? text : text.slice(0, end)), source[at] === "'" ? at + 1 : at];
};`;
const ANSI_QUOTED = /(function [\w$]+\([\w$]+,([\w$]+),([\w$]+)\)\{)(let ([\w$]+)="",([\w$]+)=\3;for\(;\6<\2\.length&&\2\[\6\]!=="'";\)\{[\s\S]{0,2400}?return \6<\2\.length&&\2\[\6\]==="'"&&\6\+\+,\{part:([\w$]+)\.singleQuoted\(\5\),endIndex:\6\}\})/g;

const HEREDOC_INPUT = /(\.type==="HereDoc"\)\{let [\w$]+=)(await [\w$]+\([\w$]+,[\w$]+\.target\));/g;
const HEREDOC_STDIN = /([\w$]+)=[\w$]+\(([\w$]+)\)(,[\w$]+=-1,[\w$]+\([\w$]+,\{kind:"input",content:\1\}\))/g;
const HERE_STRING_INPUT = /\{kind:"input",content:(`\$\{[\w$]+\}\n`)\}/g;
const FILE_INPUT = /(\{entry:\{kind:"input",content:)([\w$]+)(,device:)/g;
const READWRITE_STDIN = /(kind==="readwrite"&&\([\w$]+=)([\w$]+\.content)(,)/g;
const READWRITE_CONTENT = /(case"readwrite":return\{content:)([\w$]+\.content\.slice\([\w$]+\.position\))(\})/g;
const READ_EXACT = /let ([\w$]+)=Math\.min\(([\w$]+),([\w$]+)\.length\);([\w$]+)=\3\.substring\(0,\1\),([\w$]+)\(\4\),([\w$]+)=\1,([\w$]+)=\1>=\2,/g;
const READ_LIMIT = /for\(;([\w$]+)<([\w$]+)\.length&&([\w$]+)<([\w$]+);\)(\{let ([\w$]+)=\2\[\1\];if\(\6===[\w$]+\)\{(?:(?!for\().)*?else )([\w$]+)\(\6\),\1\+\+,\3\+\+/gs;
const READ_LINE = /[\w$]+===`\n`&&([\w$]+)\.endsWith\(`\n`\)&&\(\1=\1\.slice\(0,-1\)\);let [\w$]+=[\w$]+=>[\w$]+\?/g;
const MAPFILE_LINE = /(throw new [\w$]+\(`mapfile: string length limit exceeded [^`]*`,"string_length"\);[\w$]+\.push\()([\w$]+)(\)\})/g;
const QUOTED_BYTES = /([\w$]+)\+=String\.fromCharCode\(parseInt\(([\w$]+),8\)\)(,[\w$]+=[\w$]+;break\}case"x":\{let ([\w$]+)=\[\],(?:(?!break\}case"u").)*?)try\{let [\w$]+=new TextDecoder\("utf-8",\{fatal:!0\}\);\1\+=[\w$]+\.decode\(new Uint8Array\(\4\)\)\}catch\{for\(let ([\w$]+) of \4\)\1\+=String\.fromCharCode\(\5\)\}((?:(?!return \1\}).)*?return )\1\}/gs;

export const strayBytes = (text) => {
  const sites = [
    [BYTE_LENGTH, 'byte counter', 1, (_, name, value) => `function ${name}(${value}){if(typeof ${value}==="string"&&!${value}.isWellFormed())return __thebirdEncodeText(${value}).length;`],
    [BYTE_DECODE, 'byte decoder', 1, (_, before, bytes, after) => `${before}__thebirdDecodeBytes(${bytes})${after}`],
    [BYTE_ENCODE, 'text encoder', 1, (_, before, value) => `${before}__thebirdEncodeText(${value}))`],
    [REDIRECTED_COUNT, 'redirected output count', 1, (_, before, __, count, result) => `${before}(${result}.stdoutKind==="bytes"||${result}.stdoutEncoding==="binary"?${result}.stdout.length:${count}(${result}.stdout))`],
    [FINAL_DECODE, 'result decoder', 1, (_, value) => `return ${value}}`],
    [HEREDOC_INPUT, 'here-document input', 1, (_, before, value) => `${before}__thebirdToBytes(${value});`],
    [HEREDOC_STDIN, 'here-document standard input', 1, (_, name, value, rest) => `${name}=${value}${rest}`],
    [HERE_STRING_INPUT, 'here-string input', 2, (_, value) => `{kind:"input",content:__thebirdToBytes(${value})}`],
    [FILE_INPUT, 'file input', 1, (_, before, value, after) => `${before}__thebirdToBytes(${value})${after}`],
    [READWRITE_STDIN, 'read-write standard input', 1, (_, before, value, after) => `${before}__thebirdToBytes(${value})${after}`],
    [READWRITE_CONTENT, 'read-write input', 1, (_, before, value, after) => `${before}__thebirdToBytes(${value})${after}`],
    [READ_EXACT, 'read -N count', 1, (_, end, count, input, line, check, consumed, full) => `let ${end}=__thebirdAdvance(${input},${count});${line}=__thebirdToText(${input}.substring(0,${end})),${check}(${line}),${consumed}=${end},${full}=[...${line}].length>=${count},`],
    [READ_LIMIT, 'read -n loop', 1, (_, at, input, seen, limit, body, char, add) => `for(;${at}<${input}.length&&(${seen}<${limit}||__thebirdInside(${input},${at}));)${body}${add}(${char}),${seen}+=__thebirdInside(${input},${at})?0:1,${at}++`],
    [READ_LINE, 'read line', 1, (match, line) => `${line}=__thebirdToText(${line}),${match}`],
    [MAPFILE_LINE, 'mapfile line', 1, (_, before, line, after) => `${before}__thebirdToText(${line})${after}`],
    [QUOTED_BYTES, 'quoted escape', 1, (_, out, octal, middle, list, item, rest) => `${out}+=__thebirdByte(parseInt(${octal},8))${middle}for(let ${item} of ${list})${out}+=__thebirdByte(${item});${rest}__thebirdWholeText(${out})}`],
    [ANSI_QUOTED, 'quoted escape parser', 1, (_, head, source, start, body, text, at, maker) => `${head}let[${text},${at}]=__thebirdQuoted(${source},${start});return{part:${maker}.singleQuoted(${text}),endIndex:${at}}}`],
    [FATAL_DECODER, 'strict decoder', 2, () => 'new TextDecoder("utf-8",{fatal:!0,ignoreBOM:!0})'],
  ];
  const patched = sites.reduce((source, [pattern, what, expected, replacement]) => {
    const found = [...source.matchAll(pattern)].length;
    if (found !== expected) throw new Error(`just-bash: expected ${expected} ${what}${expected === 1 ? '' : 's'}, found ${found}; review the stray byte patch before vendoring this version`);
    return source.replace(pattern, replacement);
  }, text);
  return `const __thebirdDecodeBytes = ${decodeBytes};\nconst __thebirdEncodeText = ${encodeText};\nconst __thebirdWholeText = (text) => (text.isWellFormed() ? text : __thebirdDecodeBytes(__thebirdEncodeText(text)));\n${INPUT_HELPERS}\n${patched}`;
};

const PIPE_ENDS = /(&& )dest !== process\.stdout && dest !== process\.stderr/g;

export const pipeKeepsStdio = (text) => {
  const found = [...text.matchAll(PIPE_ENDS)].length;
  if (found !== 1) throw new Error(`readable-stream: expected 1 standard stream check in pipe, found ${found}; review the pipe patch before vendoring this version`);
  return text.replace(PIPE_ENDS, (_, joined) => `${joined}!dest[Symbol.for('thebird.stdio')]`);
};

export const engineResolve = (work) => ({
  name: 'thebird-engine-resolve',
  setup(build) {
    const fromReadableStream = (importer) => /[\\/]readable-stream[\\/]/.test(importer);
    build.onResolve({ filter: /^process\/?$/ }, (args) => (fromReadableStream(args.importer) ? { path: join(work, 'rs-process.js') } : undefined));
    build.onResolve({ filter: /^buffer\/?$/ }, (args) => (fromReadableStream(args.importer) ? { path: join(work, 'rs-buffer.js') } : undefined));
    build.onLoad({ filter: /[\\/]readable-stream[\\/]lib[\\/]internal[\\/]streams[\\/]readable\.js$/ }, async (args) => ({ contents: pipeKeepsStdio(await readFile(args.path, 'utf8')), loader: 'js' }));
    build.onLoad({ filter: /[\\/]just-bash[\\/]dist[\\/]bundle[\\/]browser\.js$/ }, async (args) => ({ contents: closedReaders(globPaths(syntaxErrors(shellFunctions(shellBuiltins(shellState(shellProcess(descriptorContexts(strayBytes(extglobNegation(extglobWords(codePointOrder(selectLoops(diffOptions(bashCommand(utilityOptions(substitutionState(commandNameFields(conditionalTrace(arithmeticTrace(xtraceQuoting(mergedPipelineStderr(errTraps(assignmentTrace(xtraceCompound(xtraceFirst(sourceTransforms(integerTestMessage(sanitizedStderrAccounting(abortKeepsOutput(bashSource(patternBrackets(sedNthGlobal(keepWorkspacePaths(await readFile(args.path, 'utf8'))))))))))))))))))))))))))))))))))), loader: 'js' }));
  },
});
