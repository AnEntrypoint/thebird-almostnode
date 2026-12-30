export const LIVE_VARIABLE = '__thebird_live';

const LIVE = new Set(['opencode']);
const WRITES = /^(>|>>|>\||>&|<>)$/;
const BOTH = /^&>>?$/;

const literalText = (word) => (word?.type === 'Word' && word.parts.length === 1 && word.parts[0].type === 'Literal' ? word.parts[0].value : null);

const merged = ({ operator, target }) => operator === '>&' && literalText(target) === '1';
const redirected = (redirections, fd) => redirections.some((redirection) => BOTH.test(redirection.operator) || (WRITES.test(redirection.operator) && (redirection.fd ?? 1) === fd && !merged(redirection)));

const quietArguments = (args) => args.length > 0;
const QUIET = {
  cd: (args) => literalText(args[0]) !== '-',
  export: quietArguments,
  set: quietArguments,
  unset: () => true,
  true: () => true,
  false: () => true,
  ':': () => true,
  mkdir: (args) => !args.some((arg) => /^-\w*v|^--verbose/.test(literalText(arg) ?? '')),
  exit: () => true,
};

const silent = (command) => {
  if (command.type === 'FunctionDef') return true;
  if (command.type === 'Subshell') return command.body.length === 1 && literalText(command.body[0].pipelines[0]?.commands[0]?.name) === 'exit';
  if (command.type !== 'SimpleCommand') return false;
  if (command.name === null || redirected(command.redirections, 1)) return true;
  return QUIET[literalText(command.name)]?.(command.args) ?? false;
};

const shadowed = (node) => {
  if (Array.isArray(node)) return node.some(shadowed);
  if (node === null || typeof node !== 'object') return false;
  return (node.type === 'FunctionDef' && LIVE.has(node.name)) || Object.values(node).some(shadowed);
};

const assignment = (value) => ({ type: 'Assignment', name: LIVE_VARIABLE, value: { type: 'Word', parts: [{ type: 'Literal', value }] }, append: false, array: null });

const mark = (script) => {
  if (shadowed(script)) return;
  for (const statement of script.statements) {
    if (statement.background) continue;
    for (const pipeline of statement.pipelines) {
      const last = pipeline.commands.at(-1);
      if (last.type === 'SimpleCommand' && LIVE.has(literalText(last.name)) && !redirected(last.redirections, 1)) {
        last.assignments = [assignment(redirected(last.redirections, 2) ? 'out' : 'all'), ...last.assignments];
      } else if (!silent(last)) return;
    }
  }
};

export const liveOutput = (interactive) => {
  let execs = 0;
  return {
    name: 'thebird-live-output',
    transform({ ast }) {
      execs += 1;
      if (interactive && execs === 1) mark(ast);
      return { ast };
    },
  };
};
