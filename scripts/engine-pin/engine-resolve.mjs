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

export const engineResolve = (work) => ({
  name: 'thebird-engine-resolve',
  setup(build) {
    const fromReadableStream = (importer) => /[\\/]readable-stream[\\/]/.test(importer);
    build.onResolve({ filter: /^process\/?$/ }, (args) => (fromReadableStream(args.importer) ? { path: join(work, 'rs-process.js') } : undefined));
    build.onResolve({ filter: /^buffer\/?$/ }, (args) => (fromReadableStream(args.importer) ? { path: join(work, 'rs-buffer.js') } : undefined));
    build.onLoad({ filter: /[\\/]just-bash[\\/]dist[\\/]bundle[\\/]browser\.js$/ }, async (args) => ({ contents: sourceTransforms(integerTestMessage(sanitizedStderrAccounting(abortKeepsOutput(bashSource(patternBrackets(sedNthGlobal(keepWorkspacePaths(await readFile(args.path, 'utf8'))))))))), loader: 'js' }));
  },
});
