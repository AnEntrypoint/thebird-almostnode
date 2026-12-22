export const MERGED_VARIABLE = '__thebird_merged';
export const FILE_INPUT_VARIABLE = '__thebird_file_input';

const ORDERED = new Set(['node', 'npm', 'npx', 'bash', 'sh', 'make', 'ls', 'dir', 'vdir', 'wc', 'find', 'tar', 'nohup', 'env', 'xargs', 'nice', 'setsid', 'stdbuf', 'md5sum', 'sha1sum', 'sha224sum', 'sha256sum', 'sha384sum', 'sha512sum', 'b2sum', 'sort', 'truncate', 'install', 'chown', 'chgrp', 'df', 'ionice', 'flock', 'getopt', 'fmt', 'tsort', 'csplit', 'iconv', 'gzip', 'gunzip', 'zcat', 'zgrep', 'grep', 'egrep', 'fgrep', 'factor', 'numfmt', 'realpath', 'readlink', 'printf', 'sed', 'cat', 'cut', 'paste', 'comm', 'join', 'nl', 'fold', 'expand', 'unexpand', 'rev', 'tee', 'strings', 'mkdir', 'rmdir', 'awk', 'gawk', 'mawk', 'jq', 'cp', 'diff', 'du', 'mv', 'rm', 'chmod', 'timeout', 'source', '.', '__thebird_path']);
const SIZED = new Set(['wc', 'cmp']);
const BUILTINS = new Set([':', 'true', 'false', 'cd', 'export', 'unset', 'exit', 'local', 'set', 'break', 'continue', 'return', 'eval', 'shift', 'getopts', 'compgen', 'complete', 'compopt', 'pushd', 'popd', 'dirs', 'read', 'mapfile', 'readarray', 'declare', 'typeset', 'readonly', 'let', 'command', 'shopt', 'exec', 'test', '[', 'echo', 'printf', 'pwd', 'alias', 'unalias', 'type', 'hash', 'ulimit', 'umask', 'trap', 'times', 'wait', 'kill', 'jobs', 'fg', 'bg', 'disown', 'suspend', 'fc', 'history', 'help', 'enable', 'builtin', 'caller']);
const ordered = (name, functions, commands) => name !== null && (ORDERED.has(name) || functions.has(name) || name.includes('/') || !(BUILTINS.has(name) || name.startsWith('__') || commands.has(name)));
const LISTING_FLAGS = /^-[pxaAfFgilnrtu]+$/;
const LISTINGS = {
  set: (args) => args.length === 0,
  declare: (args) => args.every((arg) => LISTING_FLAGS.test(arg ?? '')),
  typeset: (args) => args.every((arg) => LISTING_FLAGS.test(arg ?? '')),
  export: (args) => args.length === 0 || (args.length === 1 && args[0] === '-p'),
  readonly: (args) => args.length === 0 || (args.length === 1 && args[0] === '-p'),
};
const COMPOUND = new Set(['Group', 'Subshell', 'If', 'For', 'CStyleFor', 'While', 'Until', 'Case']);
const TESTS = new Set(['ArithmeticCommand', 'ConditionalCommand']);

const literal = (value) => ({ type: 'Word', parts: [{ type: 'Literal', value }] });
const quoted = (value) => ({ type: 'Word', parts: [{ type: 'SingleQuoted', value }] });
const literalText = (word) => (word?.type === 'Word' && word.parts.length === 1 && word.parts[0].type === 'Literal' ? word.parts[0].value : null);
const mergedWord = (fallback) => ({ type: 'Word', parts: [{ type: 'ParameterExpansion', parameter: MERGED_VARIABLE, operation: fallback === null ? null : { type: 'DefaultValue', word: literal(fallback), checkEmpty: true } }] });
const isDynamic = (redirection) => redirection.operator === '>&' && redirection.fd === 2 && redirection.target?.parts?.length === 1 && redirection.target.parts[0].type === 'ParameterExpansion' && redirection.target.parts[0].parameter === MERGED_VARIABLE;
const outputFd = (redirection) => redirection.fd ?? 1;
const isDup = (redirection) => isDynamic(redirection) || (redirection.operator === '>&' && (outputFd(redirection) === 1 || outputFd(redirection) === 2) && ['1', '2'].includes(literalText(redirection.target)));
const isMerge = (redirection) => !isDynamic(redirection) && isDup(redirection) && outputFd(redirection) === 2 && literalText(redirection.target) === '1';
const clone = (value) => JSON.parse(JSON.stringify(value));
const enclosing = (redirections) => clone(redirections).map((redirection) => ({ ...redirection, enclosing: true }));
const statementOf = (command, line) => ({ type: 'Statement', ...(line === undefined ? {} : { line }), pipelines: [{ type: 'Pipeline', commands: [command], negated: false, timed: false, timePosix: false }], operators: [], background: false });

const shellMerge = (target) => ({ type: 'Redirection', fd: 2, operator: '>&', target, enclosing: true, whole: true });
const startLine = (node) => {
  if (node === null || typeof node !== 'object') return undefined;
  if (typeof node.line === 'number') return node.line;
  for (const value of Object.values(node)) {
    const line = startLine(value);
    if (line !== undefined) return line;
  }
  return undefined;
};
const onlyCommand = (statement) => (statement.pipelines?.length === 1 && statement.pipelines[0].commands?.length === 1 ? statement.pipelines[0].commands[0] : null);

const withMerge = (target) => (statement) => {
  const only = onlyCommand(statement);
  if (statement.background || statement.deferredError || only?.type === 'FunctionDef') return statement;
  if (only?.type === 'SimpleCommand' && literalText(only.name) === 'exec' && only.args.length === 0) {
    if (only.redirections.length) only.redirections = [shellMerge(target()), ...only.redirections];
    return statement;
  }
  return statementOf({ type: 'Group', body: [statement], redirections: [shellMerge(target())] }, startLine(statement));
};

export const dynamicMerge = withMerge(() => mergedWord('2'));
export const terminalMerge = withMerge(() => literal('1'));

const bodiesOf = (node) => {
  if (node.type === 'If') return [...node.clauses.flatMap((clause) => [clause.condition, clause.body]), ...(node.elseBody ? [node.elseBody] : [])];
  if (node.type === 'While' || node.type === 'Until') return [node.condition, node.body];
  if (node.type === 'Case') return node.items.map((item) => item.body);
  return node.body ? [node.body] : [];
};

const redirecting = new WeakMap();
const redirectsShell = (node) => {
  if (node === null || typeof node !== 'object') return false;
  if (!redirecting.has(node)) {
    const own = node.type === 'SimpleCommand' && node.args.length === 0 && node.redirections.length > 0 && literalText(node.name) === 'exec';
    redirecting.set(node, own || Object.values(node).some(redirectsShell));
  }
  return redirecting.get(node);
};

const pushInto = (statements, dups) => {
  for (const statement of statements) {
    if (statement.background) continue;
    for (const pipeline of statement.pipelines ?? []) {
      if (pipeline.pipeStderr?.some(Boolean)) continue;
      if (pipeline.commands.length > 1 && !pipeline.merged) {
        const inner = { ...pipeline, negated: false, timed: false, timePosix: false, merged: true, mergeDups: enclosing(dups) };
        const tail = inner.commands.at(-1);
        if ((tail.type === 'SimpleCommand' && (tail.name || tail.assignments.length)) || COMPOUND.has(tail.type) || TESTS.has(tail.type)) tail.redirections = [...enclosing(dups), ...tail.redirections];
        pipeline.commands = [{ type: 'Group', body: [{ type: 'Statement', pipelines: [inner], operators: [], background: false }], redirections: enclosing(dups) }];
        pipeline.pipeStderr = [];
        continue;
      }
      const last = pipeline.commands.at(-1);
      if (last && ((last.type === 'SimpleCommand' && (last.name || last.assignments.length)) || COMPOUND.has(last.type) || TESTS.has(last.type))) last.redirections = [...enclosing(dups), ...last.redirections];
    }
  }
};

const splitFileMerge = (node) => {
  const all = node.redirections;
  const tail = all.length && (all.at(-1).operator === '&>' || all.at(-1).operator === '&>>') ? 1 : 2;
  if (all.length < tail || !all.slice(0, -tail).every(isDup)) return node;
  const list = all.slice(-tail);
  const both = list.length === 1 ? list[0] : null;
  const fileFirst = list.length === 2 && (list[0].operator === '>' || list[0].operator === '>>') && outputFd(list[0]) === 1 && isMerge(list[1]) ? list[0] : null;
  const file = both ?? fileFirst;
  if (!file) return node;
  node.redirections = [{ type: 'Redirection', fd: 2, operator: '>&', target: literal('1'), enclosing: true }];
  return { type: 'Group', body: [statementOf(node)], redirections: [{ type: 'Redirection', fd: null, operator: file.operator === '&>>' || file.operator === '>>' ? '>>' : '>', target: file.target }] };
};

const sameStream = (redirections, dynamicMerges) => {
  const fds = { 1: 'stdout', 2: 'stderr' };
  for (const redirection of redirections) {
    if (redirection.operator === '&>' || redirection.operator === '&>>') {
      fds[1] = fds[2] = { file: true };
      continue;
    }
    const fd = outputFd(redirection);
    if (fd !== 1 && fd !== 2) continue;
    if (isDynamic(redirection)) {
      if (dynamicMerges) fds[2] = fds[1];
    } else if (isDup(redirection)) fds[fd] = fds[Number(literalText(redirection.target))];
    else if (redirection.operator === '>&' && literalText(redirection.target) === '-') fds[fd] = { closed: true };
    else if (redirection.operator.startsWith('>') || redirection.operator === '<>') fds[fd] = { file: true };
  }
  return fds[1] === fds[2] && fds[1] !== 'stderr';
};

const mergedValue = (redirections) => {
  const merged = sameStream(redirections, true);
  return merged === sameStream(redirections, false) ? literal(merged ? '1' : '') : mergedWord(null);
};

const withoutOwnVariables = (pipeline) => {
  const first = pipeline.commands[0];
  const name = first?.type === 'SimpleCommand' ? literalText(first.name) : null;
  if (!name || !Object.hasOwn(LISTINGS, name) || first.redirections.length || !LISTINGS[name](first.args.map(literalText))) return;
  pipeline.commands.splice(1, 0, { type: 'SimpleCommand', name: literal('sed'), args: [literal('-e'), quoted('/^__thebird_/d'), literal('-e'), quoted('/^declare -[-a-zA-Z]* __thebird_/d')], assignments: [], redirections: [] });
};

const order = (node, functions, commands) => {
  if (Array.isArray(node)) {
    node.forEach((item) => order(item, functions, commands));
    return;
  }
  if (node === null || typeof node !== 'object') return;
  if (node.type === 'Pipeline') {
    node.commands = node.commands.map((command) => (COMPOUND.has(command.type) ? splitFileMerge(command) : command));
    withoutOwnVariables(node);
  }
  if (COMPOUND.has(node.type) && node.redirections.length && node.redirections.every(isDup) && (node.redirections.every((redirection) => redirection.whole) || !bodiesOf(node).some(redirectsShell))) for (const body of bodiesOf(node)) pushInto(body, node.redirections);
  if (node.type === 'FunctionDef' && !node.ordered) {
    node.ordered = true;
    node.body.redirections = [shellMerge(mergedWord('2')), ...(node.body.redirections ?? [])];
  }
  if (node.type === 'SimpleCommand' && ordered(literalText(node.name), functions, commands)) {
    node.assignments = node.assignments.filter((assignment) => assignment.name !== MERGED_VARIABLE);
    node.assignments.push({ type: 'Assignment', name: MERGED_VARIABLE, value: mergedValue(node.redirections), append: false, array: null });
    if (SIZED.has(literalText(node.name)) && node.redirections.some((redirection) => redirection.operator === '<' && !redirection.fd)) node.assignments.push({ type: 'Assignment', name: FILE_INPUT_VARIABLE, value: literal('1'), append: false, array: null });
  }
  for (const value of Object.values(node)) order(value, functions, commands);
};

const functionNames = (node, found = new Set()) => {
  if (Array.isArray(node)) node.forEach((item) => functionNames(item, found));
  else if (node !== null && typeof node === 'object') {
    if (node.type === 'FunctionDef') found.add(node.name);
    for (const value of Object.values(node)) functionNames(value, found);
  }
  return found;
};

export const orderStreams = (ast, commands) => {
  order(ast, functionNames(ast), commands);
  return ast;
};

export const mergedRecorder = () => {
  let text = '';
  return {
    onChunk: (stream, chunk) => {
      text += chunk;
    },
    settle: (outcome) => (outcome.stdoutKind === 'bytes' || text.length !== outcome.stdout.length + outcome.stderr.length ? outcome : { ...outcome, stdout: text, stderr: '' }),
  };
};
