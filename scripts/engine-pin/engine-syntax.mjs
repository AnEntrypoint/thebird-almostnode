const NAME = '[\\w$]+';
const pattern = (source) => new RegExp(source.replaceAll('#', NAME), 'g');

const HELPERS = `
const __thebirdStateLine = /^__thebird_state /;
const __thebirdBrokenAt = (error, before) => (error.__thebirdNested ? before.line + error.line - 1 : error.line || before.line);
const __thebirdFollowing = (source, column) => /^\\s*([^\\s;&|()<>]+|[;&|()<>]+)/.exec(source.slice(column))?.[1] ?? "newline";
const __thebirdComplaint = (text, error, before) => {
  const message = error.message.replace(/^Parse error at \\d+:\\d+: |^line \\d+: /, "");
  const lines = text.replace(/\\n$/, "").split("\\n");
  const line = __thebirdBrokenAt(error, before);
  const source = lines[line - 1] ?? "";
  const near = (token, said = "syntax error near unexpected token") => ({ status: 2, line, text: said + " \`" + token + "'", source });
  if (/bad substitution$/.test(message) && !message.includes("\\n")) return { status: 1, line, text: message, runtime: true };
  const matching = /bad substitution$/.test(message) ? [null, "}"] : /unexpected EOF while looking for matching .(.+)'/.exec(message);
  if (matching) return { status: 2, line: matching[1] === ")" && !source.includes("$((") ? lines.length + 1 : line, text: "unexpected EOF while looking for matching \`" + matching[1] + "'" };
  if (/^(Too many|Maximum|Parser stuck|Cannot|Expected here-document)/.test(message)) return { status: 2, line, text: "syntax error: " + message };
  const type = error.token?.type;
  if (type === "NEWLINE") return near("newline");
  if (type === "EOF" || /got EOF$/.test(message)) {
    if (message === "Expected redirection target") return near("newline");
    if (error.__thebirdNested) return near(")");
    return { status: 2, line: lines.length + 1, text: "syntax error: unexpected end of file" };
  }
  const value = error.token?.value ?? /token .(.+)'$/.exec(message)?.[1];
  if (value === undefined) return { status: 2, line, text: "syntax error: " + message };
  if (/^Expected DBRACK_END/.test(message)) return near(value, "syntax error in conditional expression: unexpected token");
  const column = (error.token?.column ?? 1) - 1;
  if (value === "(" && /(?:^|[;&|({]|\\b(?:then|do|else|if|while|until)\\b)\\s*[^\\s;&|()<>]+$/.test(source.slice(0, column))) return near(__thebirdFollowing(source, column + 1));
  return near(value);
};
const __thebirdRelined = (node, base) => {
  if (Array.isArray(node)) {
    for (const item of node) __thebirdRelined(item, base);
    return node;
  }
  if (node === null || typeof node !== "object") return node;
  const own = typeof node.line === "number" ? (node.line += base) : undefined;
  for (const value of Object.values(node)) {
    if (typeof value === "object") __thebirdRelinedPart(value, base, own ?? base + 1);
  }
  return node;
};
const __thebirdRelinedPart = (node, base, line) => {
  if (Array.isArray(node)) {
    for (const item of node) __thebirdRelinedPart(item, base, line);
  } else if (node !== null && typeof node === "object") {
    if (node.type === "CommandSubstitution" || node.type === "ProcessSubstitution") __thebirdRelined(node.body, line - 1);
    else if (typeof node.line === "number") __thebirdRelined(node, base);
    else for (const value of Object.values(node)) if (typeof value === "object") __thebirdRelinedPart(value, base, line);
  }
};
const __thebirdUnended = (node, line = 1, found = []) => {
  if (node === null || typeof node !== "object") return found;
  if (node.type === "HereDoc" && node.terminated === false) found.push({ delimiter: node.delimiter, line });
  for (const value of Object.values(node)) __thebirdUnended(value, node.line ?? line, found);
  return found;
};
const __thebirdWarned = (text, script) => {
  if (!text.includes("<<")) return script;
  const last = text.replace(/\\n$/, "").split("\\n").length;
  for (const { delimiter, line } of __thebirdUnended(script.statements)) {
    const at = script.statements.findIndex((statement) => !statement.deferredError?.warning && statement.line >= line);
    const deferredError = { warning: true, line: last, only: 0, text: "warning: here-document at line " + line + " delimited by end-of-file (wanted \`" + delimiter + "')" };
    script.statements.splice(at === -1 ? 0 : at, 0, { type: "Statement", pipelines: [], operators: [], background: false, line: last, deferredError });
  }
  return script;
};
const __thebirdUnfinished = (text, parse) => {
  if (/(?:^|[^\\\\])(?:\\\\\\\\)*\\\\$/.test(text)) return true;
  try {
    return __thebirdUnended(parse(text, {})).length > 0;
  } catch (error) {
    if (error?.name !== "ParseException" && error?.name !== "LexerError") throw error;
    return /unexpected (?:EOF|end of file)/.test(__thebirdComplaint(text, error, error.__thebirdBefore ?? { line: error.line || 1 }).text);
  }
};
const __thebirdParse = (given, options, parse) => {
  const cut = given.lastIndexOf("\\n") + 1;
  if (__thebirdStateLine.test(given.slice(cut))) {
    const script = __thebirdParse(given.slice(0, Math.max(0, cut - 1)), options, parse);
    script.statements.push(...parse(given.slice(cut), options).statements);
    return script;
  }
  try {
    return __thebirdWarned(given, __thebirdRelined(parse(given, options), 0));
  } catch (error) {
    if (error?.name !== "ParseException" && error?.name !== "LexerError") throw error;
    const text = given;
    let before = error.__thebirdBefore;
    if (!before) {
      const earlier = text.split("\\n").slice(0, Math.max(0, (error.line || 1) - 1)).join("\\n");
      const script = earlier.trim() ? __thebirdParse(earlier, options, parse) : { statements: [], __thebirdEnds: [] };
      const broken = script.statements.at(-1)?.deferredError ? 1 : 0;
      const statements = broken ? script.statements.slice(0, -1) : script.statements;
      before = { statements, ends: statements.map(() => 0), line: error.line || 1 };
    }
    const deferredError = __thebirdComplaint(text, error, before);
    deferredError.only = text.replace(/\\n$/, "").includes("\\n") ? 0 : 1;
    const kept = before.statements.filter((statement, at) => deferredError.runtime || before.ends[at] < before.line);
    const failed = { type: "Statement", pipelines: [], operators: [], background: false, line: deferredError.line, deferredError };
    return { type: "Script", statements: [...kept, failed] };
  }
};
const __thebirdRefused = (ctx, broken) => {
  const { state } = ctx;
  const shell = state.__thebirdShell;
  const evaluating = state.__thebirdEvaluating;
  const sourced = state.sourceDepth > 0;
  const name = shell?.name ? __thebirdBashSource(state)[0] || shell.name : sourced ? __thebirdBashSource(state)[0] || "bash" : "bash";
  const line = evaluating ? evaluating.line + broken.line - 1 : broken.line;
  const label = name + ": " + (broken.runtime || broken.warning ? "" : evaluating ? "eval: " : shell?.inline && !sourced ? "-c: " : "") + (!shell?.name && !sourced && broken.only ? "" : "line " + line + ": ");
  const shown = broken.source === undefined || (!shell?.name && broken.only) ? "" : label + "\`" + broken.source + "'\\n";
  if (broken.warning) {
    const warned = label + broken.text + "\\n";
    return state.env.get("__thebird_merged") === "1" || (!shell?.name && !shell?.inline) ? { stdout: warned, stderr: "", exitCode: state.lastExitCode } : { stdout: "", stderr: warned, exitCode: state.lastExitCode };
  }
  state.lastExitCode = broken.status;
  state.env.set("?", String(broken.status));
  if (broken.runtime && shell?.name) throw Object.assign(new STOPPED(broken.status, "", label + broken.text + "\\n"), {});
  const said = label + broken.text + "\\n" + shown;
  return state.env.get("__thebird_merged") === "1" ? { stdout: said, stderr: "", exitCode: broken.status } : { stdout: "", stderr: said, exitCode: broken.status };
};
const __thebirdEvaluated = async (state, run) => {
  const outer = state.__thebirdEvaluating;
  state.__thebirdEvaluating = { line: outer?.line ?? state.currentLine };
  try {
    return await run();
  } finally {
    state.__thebirdEvaluating = outer;
  }
};
`;

const PATCHES = [
  ['script parser', 1, pattern('(parseScript\\(\\)\\{)let (#)=\\[\\],(#)=0;for\\(this\\.skipNewlines\\(\\);!this\\.check\\((#)\\.EOF\\);\\)\\{([\\s\\S]*?if\\(#\\)\\{)\\2\\.push\\((#)\\),this\\.skipSeparators\\(!1\\);continue\\}(let #=this\\.pos,(#)=this\\.parseStatement\\(\\);)\\8&&\\2\\.push\\(\\8\\),([\\s\\S]*?,)this\\.skipSeparators\\(!1\\),([\\s\\S]*?)return (#)\\.script\\(\\2\\)\\}'), (_, head, list, count, kinds, start, stray, statement, parsed, heredocs, rest, build) => `${head}let ${list}=[],${count}=0,__thebirdEnds=[],__thebirdLine=1;try{for(this.skipNewlines();!this.check(${kinds}.EOF);){__thebirdLine=this.current().line;${start}this.pos--,this.error(${stray}.deferredError.message)}${statement}${parsed}&&(${list}.push(${parsed}),__thebirdEnds.push(this.tokens[Math.max(0,this.pos-1)].line)),${heredocs}this.tokens[Math.max(0,this.pos-1)].type!==${kinds}.AMP&&this.check(${kinds}.SEMICOLON)&&this.advance(),this.skipNewlines(),this.check(${kinds}.SEMICOLON)&&this.error("syntax error near unexpected token \`;'"),${rest}return ${build}.script(${list})}catch(__thebirdError){let __thebirdNested=__thebirdError.__thebirdBefore!==void 0;throw Object.assign(__thebirdError,{__thebirdNested,__thebirdBefore:{statements:${list},ends:__thebirdEnds,line:__thebirdLine}})}}`],
  ['compound list', 1, pattern('(this\\.checkIterationLimit\\(\\);let (#)=this\\.pos,(#)=this\\.parseStatement\\(\\);if\\(\\3&&#\\.push\\(\\3\\),)this\\.skipSeparators\\(\\)(,this\\.pos===\\2&&!\\3\\)break\\}return #)'), (_, before, position, statement, after) => `${before}this.tokens[this.pos-1].type!==KINDS.AMP&&this.check(KINDS.SEMICOLON)&&this.advance(),this.skipNewlines(),this.check(KINDS.SEMICOLON,KINDS.DSEMI,KINDS.SEMI_AND,KINDS.SEMI_SEMI_AND)&&this.error(\`syntax error near unexpected token \\\`\${this.current().value}'\`)${after}`],
  ['joined command', 2, pattern('(let #=this\\.advance\\(\\);(?:#\\.push\\(#\\.type===#\\.AND_AND\\?"&&":"\\|\\|"\\),)?this\\.skipNewlines\\(\\))([;,])'), (_, before, after) => `${before},this.isCommandStart()||this.error(\`syntax error near unexpected token \\\`\${this.current().value}'\`)${after}`],
  ['deferred error', 1, pattern('if\\((#)\\.deferredError\\)throw new #\\(\\1\\.deferredError\\.message,\\1\\.line\\?\\?1,1\\);'), (_, node) => `if(${node}.deferredError)return __thebirdRefused(this.ctx,${node}.deferredError);`],
  ['shell script parse', 1, pattern('(let #=)(#)\\((#),(\\{maxHeredocSize:this\\.limits\\.maxHeredocSize\\})\\)(,#;if\\(this\\.transformPlugins)'), (_, before, parse, text, options, after) => `${before}__thebirdParse(${text},${options},${parse})${after}`],
  ['transform of a script', 1, pattern('(transform\\((#)\\)\\{#\\(\\2,this\\.limits\\.maxSourceBytes\\);let #=#\\(\\2\\),#=)(#)\\('), (_, head, text, parse) => `unfinished(text){return __thebirdUnfinished(text,${parse})}${head}${parse}(`],
  ['evaluated parse', 2, pattern('(let (#)=)(#)\\((#)\\)(;(#)\\.sourceTransform&&\\(\\2=\\6\\.sourceTransform\\(\\2\\)\\))'), (_, before, script, parse, text, after) => `${before}__thebirdParse(${text},void 0,${parse})${after}`],
  ['evaluated run', 1, pattern('return await (#)\\.executeScript\\((#)\\)(\\}catch\\(#\\)\\{[^}]*?if\\(#\\.name==="ParseException"\\)return #\\(`bash: eval: )'), (_, ctx, script, after) => `return await __thebirdEvaluated(${ctx}.state,()=>${ctx}.executeScript(${script}))${after}`],
  ['script file parse', 1, pattern('(try\\{let #=)new (#)\\(\\)\\.parse\\((#)\\)(,#=await __thebirdTrapped)'), (_, before, parser, text, after) => `${before}__thebirdParse(${text},void 0,(text)=>new ${parser}().parse(text))${after}`],
];

const KINDS = pattern('this\\.check\\((#)\\.DSEMI,');
const STOP = pattern('(#)=class extends #\\{exitCode;name="ExitError"');

export const syntaxErrors = (text) => {
  const [, stop] = STOP.exec(text) ?? [];
  if (!stop) throw new Error('just-bash: no exit error class found; review the syntax error patch before vendoring this version');
  const [, kinds] = KINDS.exec(text) ?? [];
  if (!kinds) throw new Error('just-bash: no token kinds found; review the syntax error patch before vendoring this version');
  return HELPERS.replace('new STOPPED(', `new ${stop}(`) + PATCHES.reduce((patched, [what, expected, site, replace]) => {
    const count = [...patched.matchAll(site)].length;
    if (count !== expected) throw new Error(`just-bash: expected ${expected} ${what}, found ${count}; review the syntax error patch before vendoring this version`);
    return patched.replace(site, replace);
  }, text).replaceAll('KINDS.', `${kinds}.`);
};
