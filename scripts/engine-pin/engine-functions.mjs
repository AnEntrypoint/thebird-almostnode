const NAME = '[\\w$]+';
const pattern = (source) => new RegExp(source.replaceAll('#', NAME), 'g');

const functionText = (name, definition, multiline, serialized) => {
  const amount = multiline ? 4 : 0;
  let text = '';
  let indentation = multiline ? 0 : 1;
  let skip = 0;
  let inside = 0;
  let connections = 0;
  let deferred = null;
  let wasHeredoc = false;
  const wordOf = (word) => word.raw ?? serialized(word);
  const newline = (string) => {
    text += `\n${' '.repeat(indentation)}${string}`;
  };
  const semicolon = () => {
    if (!/[&\n]$/.test(text)) text += ';';
  };
  const bodies = (heredocs) => {
    text += '\n';
    for (const { operator, target } of heredocs) text += `${operator === '<<-' ? (target.raw ?? serialized(target.content)).replace(/^\t+/gm, '') : target.raw ?? serialized(target.content)}${target.delimiter}\n`;
    wasHeredoc = true;
  };
  const release = (string = '') => {
    text += string;
    if (deferred) {
      bodies(deferred);
      if (string) text += ' ';
    }
    deferred = null;
  };
  const redirection = ({ fd = null, fdVariable, operator, target }) => {
    const to = fdVariable ? `{${fdVariable}}` : fd;
    if (operator.startsWith('<<') && operator !== '<<<') return `${to || ''}${operator}${target.quoted ? `'${target.delimiter.replaceAll("'", "'\\''")}'` : target.delimiter}`;
    const word = wordOf(target);
    if (operator === '>&' || operator === '<&') {
      const own = to ?? (operator === '>&' ? 1 : 0);
      if (word === '-') return `${own}>&-`;
      return operator === '>&' && own === 1 && !/^\d+-?$/.test(word) ? `&> ${word}` : `${own}${operator}${word}`;
    }
    if (operator === '&>' || operator === '&>>') return `${operator} ${word}`;
    if (operator === '<>') return `${to ?? 0}${operator} ${word}`;
    return `${to === (operator.startsWith('<') ? 0 : 1) ? '' : to ?? ''}${operator} ${word}`;
  };
  const redirections = (list) => {
    wasHeredoc = false;
    text += list.map(redirection).join(' ');
    const heredocs = list.filter(({ operator }) => operator === '<<' || operator === '<<-');
    if (!heredocs.length) return;
    if (connections) deferred = heredocs;
    else bodies(heredocs);
  };
  const connect = (first, op, second) => ({ first, op, second });
  const pipelineOf = ({ commands, pipeStderr, negated, timed, timePosix }) => {
    const leaves = commands.map((command, at) => ({ command, merged: Boolean(pipeStderr?.[at]) }));
    const whole = leaves.reduce((first, second) => connect(first, '|', second));
    return Object.assign(whole, { negated, timed, timePosix });
  };
  const statementOf = ({ pipelines, operators }) => pipelines.map(pipelineOf).reduce((first, second, at) => connect(first, operators[at - 1], second));
  const listOf = (statements) => {
    let whole = null;
    statements.forEach((statement, at) => {
      const one = statementOf(statement);
      whole = whole === null ? one : connect(whole, statements[at - 1].background ? '&' : ';', one);
    });
    return whole && statements.at(-1).background ? connect(whole, '&', null) : whole;
  };
  const indented = (statements) => {
    indentation += amount;
    print(listOf(statements));
    release();
    indentation -= amount;
  };
  const loop = (head, body) => {
    text += head;
    newline('do\n');
    indented(body);
    semicolon();
    newline('done');
  };
  const until = (word, condition, body) => {
    text += `${word} `;
    skip++;
    print(listOf(condition));
    release();
    semicolon();
    text += ' do\n';
    indented(body);
    semicolon();
    newline('done');
  };
  const conditional = ([{ condition, body }, ...clauses], elseBody) => {
    text += 'if ';
    skip++;
    print(listOf(condition));
    semicolon();
    text += ' then\n';
    indented(body);
    if (clauses.length || elseBody) {
      semicolon();
      newline('else\n');
      indentation += amount;
      print(clauses.length ? { command: { type: 'If', clauses, elseBody, redirections: [] } } : listOf(elseBody));
      release();
      indentation -= amount;
    }
    semicolon();
    newline('fi');
  };
  const functionBody = ({ body, redirections: own = [] }) => {
    const grouped = body.type === 'Group';
    inside++;
    indentation += amount;
    print(grouped ? listOf(body.body) : { command: { ...body, redirections: [...(body.redirections ?? []), ...own] } });
    release();
    indentation -= amount;
    inside--;
    if (!inside && !connections) indentation = 0;
    const outer = grouped ? [...(body.redirections ?? []), ...own] : [];
    newline(outer.length ? '} ' : '}');
    if (outer.length) redirections(outer);
  };
  const SHAPES = {
    For: ({ variable, words, select, body }) => loop(`${select ? 'select' : 'for'} ${variable} in ${words === null ? '"$@"' : words.map(wordOf).join(' ')};`, body),
    CStyleFor: ({ raw, body }) => loop(`for ((${raw.split(';').map((part) => part.trim()).join('; ')}))`, body),
    While: ({ condition, body }) => until('while', condition, body),
    Until: ({ condition, body }) => until('until', condition, body),
    If: ({ clauses, elseBody }) => conditional(clauses, elseBody),
    Case: ({ word, items }) => {
      text += `case ${wordOf(word)} in `;
      indentation += amount;
      for (const { patterns, body, terminator } of items) {
        newline(`${patterns.map(wordOf).join(' | ')})\n`);
        indented(body);
        newline(terminator);
      }
      indentation -= amount;
      newline('esac');
    },
    Subshell: ({ body }) => {
      text += '( ';
      skip++;
      print(listOf(body));
      release();
      text += ' )';
    },
    Group: ({ body }) => {
      text += '{ ';
      if (inside) {
        text += '\n';
        indentation += amount;
      } else skip++;
      print(listOf(body));
      release();
      if (inside) {
        indentation -= amount;
        newline('');
      } else {
        semicolon();
        text += ' ';
      }
      text += '}';
    },
    ArithmeticCommand: ({ expression }) => {
      text += `((${expression.rawText ?? expression.originalText ?? ''}))`;
    },
    ConditionalCommand: ({ raw }) => {
      text += `[[ ${raw} ]]`;
    },
    FunctionDef: (node) => {
      text += `function ${node.name} () \n${' '.repeat(indentation)}{ \n`;
      functionBody(node);
    },
  };
  const connection = ({ first, op, second }) => {
    skip++;
    connections++;
    print(first);
    if (op === ';') {
      if (deferred) release(inside ? '' : ';');
      else if (wasHeredoc) wasHeredoc = false;
      else text += ';';
      if (inside) text += '\n';
      else {
        text += ' ';
        skip++;
      }
    } else {
      release(` ${op}`);
      if (second) {
        text += ' ';
        skip++;
      }
    }
    if (second) print(second);
    release();
    connections--;
  };
  const print = (node) => {
    if (!node) return;
    if (skip) skip--;
    else text += ' '.repeat(indentation);
    if (node.timed) text += node.timePosix ? 'time -p ' : 'time ';
    if (node.negated) text += '! ';
    if (node.op) {
      connection(node);
      return;
    }
    const { command, merged } = node;
    const own = command.type === 'FunctionDef' ? [] : [...(command.redirections ?? []), ...(merged ? [{ fd: 2, operator: '>&', target: { raw: '1' } }] : [])];
    if (command.type === 'SimpleCommand') {
      const words = [...command.assignments.map((assignment) => assignment.raw), ...(command.name ? [wordOf(command.name)] : []), ...command.args.map(wordOf)];
      text += words.join(' ');
      if (words.length && own.length) text += ' ';
    } else {
      SHAPES[command.type](command);
      if (own.length) text += ' ';
    }
    if (own.length) redirections(own);
  };
  text += multiline ? `${name} () \n{ \n` : '() { ';
  functionBody(definition);
  return multiline ? text : text.replace(/^(\(\) \{ )\n/, '$1');
};

const HELPERS = `
const __thebirdFunctionText = ${functionText};
const __thebirdExportedPrefix = "BASH_FUNC_";
const __thebirdExportedName = (name) => __thebirdExportedPrefix + name + "%%";
let __thebirdRawWords = !1;
const __thebirdRawText = (node, raw) => (__thebirdRawWords ? Object.assign(node, { raw }) : node);
const __thebirdRawWord = (parser, from, node) => (__thebirdRawWords ? Object.assign(node, { raw: parser.getInput().slice(from, parser.tokens[parser.pos - 1].end).replaceAll("\\\\\\n", "") }) : node);
const __thebirdTrackedArgs = (parser, args) => {
  if (__thebirdRawWords) Object.defineProperty(args, "push", { value: (word) => Array.prototype.push.call(args, __thebirdRawWord(parser, args.from, word)) });
};
const __thebirdDefinition = (node, multiline) => {
  let definition = node;
  __thebirdRawWords = !0;
  try {
    definition = new PARSER().parse(node.definition).statements[0].pipelines[0].commands[0];
  } finally {
    __thebirdRawWords = !1;
  }
  return __thebirdFunctionText(node.name, definition, multiline, WORDS);
};
const __thebirdExportFunction = (state, name) => {
  const key = __thebirdExportedName(name);
  state.env.set(key, __thebirdDefinition(state.functions.get(name), !1));
  (state.exportedVars ??= new Set()).add(key);
};
const __thebirdUnexportFunction = (state, name) => {
  const key = __thebirdExportedName(name);
  state.env.delete(key);
  state.exportedVars?.delete(key);
};
const __thebirdFunctionExported = (state, name) => state.exportedVars?.has(__thebirdExportedName(name)) ?? !1;
const __thebirdDeclared = (state, names) => names.filter((name) => state.functions.has(name)).map((name) => __thebirdDefinition(state.functions.get(name), !0) + "\\n" + (names.all && __thebirdFunctionExported(state, name) ? ["declare", "-f" + "x", name].join(" ") + "\\n" : "")).join("");
const __thebirdAllFunctions = (state) => Object.assign([...state.functions.keys()].sort(), { all: !0 });
const __thebirdExports = ({ state }, args) => {
  const flags = new Set();
  let at = 0;
  for (; at < args.length && /^-./.test(args[at]); at++) {
    if (args[at] === "--") {
      at++;
      break;
    }
    for (const letter of args[at].slice(1)) {
      if (!"fnp".includes(letter)) return { stdout: "", stderr: "bash: export: -" + letter + ": invalid option\\nexport: usage: export [-fn] [name[=value] ...] or export -p\\n", exitCode: 2 };
      flags.add(letter);
    }
  }
  if (!flags.has("f")) return null;
  const names = args.slice(at);
  if (!names.length) return { stdout: __thebirdDeclared(state, Object.assign(__thebirdAllFunctions(state).filter((name) => __thebirdFunctionExported(state, name)), { all: !0 })), stderr: "", exitCode: 0 };
  let stderr = "";
  for (const name of names) {
    if (!state.functions.has(name)) stderr += "bash: export: " + name + ": not a function\\n";
    else if (flags.has("n")) __thebirdUnexportFunction(state, name);
    else __thebirdExportFunction(state, name);
  }
  return { stdout: "", stderr, exitCode: stderr ? 1 : 0 };
};
const __thebirdImported = async (shell) => {
  const { ctx } = shell;
  if (!ctx.state.__thebirdShell || ctx.state.__thebirdShell.kept?.functions) return shell;
  for (const [key, value] of [...ctx.state.env]) {
    if (!key.startsWith(__thebirdExportedPrefix) || !value.startsWith("() {")) continue;
    let script = new PARSER().parse(key.slice(__thebirdExportedPrefix.length, -2) + " " + value);
    if (ctx.sourceTransform) script = ctx.sourceTransform(script);
    for (const statement of script.statements) await ctx.executeStatement(statement);
  }
  return shell;
};
const __thebirdDescribed = async (ctx, names, verbose, keywords, builtins, find) => {
  const { state } = ctx;
  let stdout = "";
  let stderr = "";
  for (const name of names) {
    const alias = state.env.get("BASH_ALIAS_" + name);
    const says = (plain, told) => {
      stdout += (verbose ? told : plain) + "\\n";
    };
    if (alias !== undefined) says("alias " + name + "='" + alias + "'", name + " is aliased to \`" + alias + "'");
    else if (keywords.has(name)) says(name, name + " is a shell keyword");
    else if (state.functions.has(name)) says(name, name + " is a function\\n" + __thebirdDefinition(state.functions.get(name), !0));
    else if (builtins.has(name)) says(name, name + " is a shell builtin");
    else {
      const path = name ? await find(ctx, name) : null;
      if (path !== null) says(path, name + (state.hashTable?.get(name) === path ? " is hashed (" + path + ")" : " is " + path));
      else if (verbose) stderr += "bash: command: " + name + ": not found\\n";
    }
  }
  return { stdout, stderr, exitCode: stdout ? 0 : 1 };
};
`;

const PATCHES = [
  ['function definition', 1, pattern('parseFunctionDef\\(\\)\\{(let #;[\\s\\S]*?return )(#\\.functionDef\\(#,#,#\\))'), (_, body, build) => `parseFunctionDef(){let __thebirdFrom=this.current().start;${body}Object.assign(${build},{definition:this._input.slice(__thebirdFrom,this.tokens[this.pos-1].end)})`],
  ['word parser', 1, pattern('parseWord(\\((#)=#\\.Default\\)\\{)(if\\(this\\.isProcessSubstitutionStart\\(\\)\\)return)'), (_, head, flags, body) => `parseWord${head}let __thebirdFrom=this.current().start;return __thebirdRawWord(this,__thebirdFrom,this.__thebirdParseWord(${flags}))}__thebirdParseWord${head}${body}`],
  ['command words', 1, pattern('(#=\\[\\],#=null,(#)=\\[\\],#=\\[\\];)(for\\(;(#)\\.check\\(#\\.ASSIGNMENT_WORD\\)\\|\\|#\\(\\4\\);\\)\\4\\.checkIterationLimit\\(\\),\\4\\.check\\(#\\.ASSIGNMENT_WORD\\)\\?#\\.push\\()(#\\(\\4\\))(\\):[\\s\\S]*?if\\(\\4\\.checkIterationLimit\\(\\),)'), (_, lists, args, before, parser, assignment, after) => `${lists}__thebirdTrackedArgs(${parser},${args});${before}__thebirdRawWord(${parser},${parser}.current().start,${assignment})${after}${args}.from=${parser}.current().start,`],
  ['here-document text', 1, pattern('(\\.redirect\\.target=)(#\\.hereDoc\\(#\\.delimiter,#,#\\.stripTabs,#\\.quoted,(#)\\.heredocTerminated\\?\\?!1\\))'), (_, before, build, token) => `${before}__thebirdRawText(${build},${token}.value)`],
  ['conditional command text', 1, pattern('(parseConditionalCommand\\(\\)\\{let (#)=this\\.expect\\(#\\.DBRACK_START\\),#=#\\(this\\);this\\.expect\\(#\\.DBRACK_END\\);let )(#=this\\.parseOptionalRedirections\\(\\);return )(#\\.conditionalCommand\\(#,#,this\\.getSourceLine\\(\\2\\)\\))'), (_, before, start, middle, build) => `${before}__thebirdText=this._input.slice(${start}.end,this.tokens[this.pos-1].start).trim(),${middle}__thebirdRawText(${build},__thebirdText)`],
  ['arithmetic loop text', 1, pattern('((#)\\.expect\\(#\\.DPAREN_START\\));(let #=null,#=null,#=null,#=\\["","",""\\][\\s\\S]*?)(\\2\\.expect\\(#\\.DPAREN_END\\))(,[\\s\\S]*?return)(\\{type:"CStyleFor",init:#,condition:#,update:#,body:#,redirections:#,line:#\\})'), (_, start, parser, middle, end, after, build) => `let __thebirdFrom=${start}.end,__thebirdTo;${middle}__thebirdTo=${end}.start${after} __thebirdRawText(${build},${parser}.getInput().slice(__thebirdFrom,__thebirdTo))`],
  ['described function', 1, pattern('(function #\\((#),(#)\\)\\{)(let #;return \\3\\.body\\.type==="Group"\\?)'), (_, head, name, node, body) => `${head}return \`\${${name}} is a function\n\${__thebirdDefinition(${node},!0)}\n\`;${body}`],
  ['listed function names', 1, pattern('`declare -f \\$\\{(#)\\}\\n`(;return #\\(#\\)\\}let #=!0,#="";for\\(let # of #\\)(#)\\.state\\.functions\\.has)'), (_, name, after, ctx) => `\`declare -f\${__thebirdFunctionExported(${ctx}.state,${name})?"x":""} \${${name}}\n\`${after}`],
  ['listed functions', 1, pattern('(if\\((#)\\.length===0\\)\\{)let #="",#=Array\\.from\\((#)\\.state\\.functions\\.keys\\(\\)\\)\\.sort\\(\\);for\\(let # of #\\)#\\+=`\\$\\{#\\} \\(\\)\\n\\{\\n    . function body\\n\\}\\n`;return (#)\\(#\\)\\}let (#)=!0;for\\(let (#) of \\2\\)(\\3\\.state\\.functions\\.has\\(\\6\\)\\|\\|\\(\\5=!1\\);return #\\()""(,"",\\5\\?0:1\\))\\}(if\\((#)&&\\2\\.length>0\\))'), (_, head, names, ctx, print, all, name, middle, after, next) => `${head}return ${print}(__thebirdDeclared(${ctx}.state,__thebirdAllFunctions(${ctx}.state)))}if(__thebirdDeclareExports)for(let ${name} of ${names})${ctx}.state.functions.has(${name})&&__thebirdExportFunction(${ctx}.state,${name});let ${all}=!0;for(let ${name} of ${names})${middle}__thebirdDeclareExports?"":__thebirdDeclared(${ctx}.state,${names})${after}}${next}`],
  ['exported names', 1, pattern('(function #\\((#),(#)\\)\\{)(let #=!1,#=\\[\\];for\\(let # of \\3\\)#==="-n"\\?[\\s\\S]*?exportedVars\\?\\?new Set,#=Array\\.from\\(#\\))(\\.sort\\(\\))'), (_, head, ctx, args, body, sort) => `${head}let __thebirdExport=__thebirdExports(${ctx},${args});if(__thebirdExport)return __thebirdExport;${body}.filter((name)=>!name.startsWith(__thebirdExportedPrefix))${sort}`],
  ['function assignment', 1, pattern('return (#)\\.state\\.functions\\.set\\((#)\\.name,(#)\\),'), (_, ctx, node, stored) => `return ${ctx}.state.functions.set(${node}.name,${stored}),__thebirdFunctionExported(${ctx}.state,${node}.name)&&__thebirdExportFunction(${ctx}.state,${node}.name),`],
  ['removed functions', 2, pattern('(#)\\.state\\.functions\\.delete\\((#)\\)'), (_, ctx, name) => `(${ctx}.state.functions.delete(${name})&&__thebirdUnexportFunction(${ctx}.state,${name}))`],
  ['imported names', 1, pattern('(/\\^\\[a-zA-Z_\\]\\[a-zA-Z0-9_\\]\\*\\$/\\.test\\((#)\\))(&&#\\.add\\(\\2\\);#!==void 0&&#\\.add\\("PWD"\\))'), (_, test, name, after) => `(${test}||${name}.startsWith(__thebirdExportedPrefix))${after}`],
  ['started shell', 1, pattern('(await __thebirdFinished\\()(new #\\(#,#\\))(,#\\))'), (_, before, shell, after) => `${before}await __thebirdImported(${shell})${after}`],
  ['described commands', 1, pattern('(async function #\\((#),(#),#,(#)\\)\\{)(let #="",#="",#=0;for\\(let # of \\3\\)\\{if\\(!#\\)\\{#=1;continue\\}[\\s\\S]*?if\\((#)\\.has\\(#\\)\\)[\\s\\S]*?if\\((#)\\.has\\(#\\)\\)[\\s\\S]*?return #\\(#,#,#\\)\\}async function (#)\\()'), (_, head, ctx, names, verbose, body, keywords, builtins, find) => `${head}return __thebirdDescribed(${ctx},${names},${verbose},${keywords},${builtins},${find});${body}`],
];

const DECLARE_EXPORTS = pattern('(#)=!0;else if\\(#==="p"\\)');
const PARSER = pattern('try\\{let #=new (#)\\(\\)\\.parse\\(#\\)');
const WORDS = pattern('if\\((#)\\.array\\)\\{let #=\\1\\.array\\.map\\((#)\\)\\.join\\(" "\\)');

const only = (text, what, site, group) => {
  const [, ...found] = site.exec(text) ?? [];
  site.lastIndex = 0;
  if (!found.length) throw new Error(`just-bash: no ${what} found; review the function patch before vendoring this version`);
  return found[group - 1];
};

export const shellFunctions = (text) => {
  const helpers = HELPERS.replaceAll('PARSER', only(text, 'shell parser', PARSER, 1)).replaceAll('WORDS', only(text, 'word serializer', WORDS, 2));
  const exported = only(text, 'declare -x flag', DECLARE_EXPORTS, 1);
  return helpers + PATCHES.reduce((patched, [what, expected, site, replace]) => {
    const count = [...patched.matchAll(site)].length;
    if (count !== expected) throw new Error(`just-bash: expected ${expected} ${what}, found ${count}; review the function patch before vendoring this version`);
    return patched.replace(site, replace);
  }, text).replaceAll('__thebirdDeclareExports', exported);
};
