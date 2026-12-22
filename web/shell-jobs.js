import { dynamicMerge, orderStreams } from './shell-order.js';

export const JOB_COMMANDS = { wait: '__thebird_wait', kill: '__thebird_kill', jobs: '__thebird_jobs' };
export const BACKGROUND_COMMAND = '__thebird_bg';
export const LAST_PID = '__thebird_last_pid';
export const TOP_SCOPE = 'top';
export const JOB_PID_VARIABLE = '__thebird_job_pid';

const literal = (value) => ({ type: 'Word', parts: [{ type: 'Literal', value }] });
const quoted = (value) => ({ type: 'Word', parts: [{ type: 'SingleQuoted', value }] });
const literalText = (word) => (word?.type === 'Word' && word.parts.length === 1 && word.parts[0].type === 'Literal' ? word.parts[0].value : null);
const lastJobPid = (part) => part?.type === 'ParameterExpansion' && part.parameter === '!' && part.operation === null;
const command = (name, args) => ({ type: 'Pipeline', commands: [{ type: 'SimpleCommand', name: literal(name), args, assignments: [], redirections: [] }], negated: false, timed: false, timePosix: false });

const functionSources = (node, found) => {
  if (Array.isArray(node)) {
    for (const item of node) functionSources(item, found);
    return found;
  }
  if (node === null || typeof node !== 'object') return found;
  const only = node.type === 'Statement' && node.pipelines?.length === 1 && node.pipelines[0].commands?.length === 1 ? node.pipelines[0].commands[0] : null;
  if (only?.type === 'FunctionDef' && typeof node.sourceText === 'string') found.push(node.sourceText);
  for (const value of Object.values(node)) functionSources(value, found);
  return found;
};

const rewrite = (node, scope, definitions) => {
  if (Array.isArray(node)) {
    node.forEach((item, at) => {
      if (lastJobPid(item)) node[at] = { type: 'ParameterExpansion', parameter: LAST_PID, operation: null };
      else rewrite(item, scope, definitions);
    });
    return;
  }
  if (node === null || typeof node !== 'object') return;
  if (node.type === 'Statement' && node.background === true && typeof node.sourceText === 'string') {
    const text = node.sourceText.replace(/\s*&\s*$/, '');
    node.pipelines = [command(BACKGROUND_COMMAND, [literal(scope), quoted(text), ...definitions.map(quoted)])];
    node.operators = [];
    node.background = false;
    return;
  }
  for (const value of Object.values(node)) rewrite(value, scope, definitions);
  const name = node.type === 'SimpleCommand' ? literalText(node.name) : null;
  if (name !== null && Object.hasOwn(JOB_COMMANDS, name)) {
    node.name = literal(JOB_COMMANDS[name]);
    node.args = [literal(scope), ...node.args];
  }
};

const commandOf = (statement) => (statement.pipelines?.length === 1 && statement.pipelines[0].commands?.length === 1 ? statement.pipelines[0].commands[0] : null);

const keepsOwnStreams = (statement) => {
  const only = commandOf(statement);
  return only?.type === 'FunctionDef' || (only?.type === 'SimpleCommand' && literalText(only.name) === 'exec');
};

const interleaved = (statement) => (keepsOwnStreams(statement) ? statement : {
  type: 'Statement',
  pipelines: [{ type: 'Pipeline', commands: [{ type: 'Group', body: [statement], redirections: [{ type: 'Redirection', fd: 2, operator: '>&', target: literal('1'), enclosing: true }] }], negated: false, timed: false, timePosix: false }],
  operators: [],
  background: false,
});

let scopes = 0;

export const jobControl = (interactive) => {
  let execs = 0;
  return {
    name: 'thebird-job-control',
    transform({ ast }) {
      execs += 1;
      const scope = interactive && execs === 1 ? TOP_SCOPE : `exec-${++scopes}`;
      rewrite(ast, scope, functionSources(ast, []));
      ast.statements = ast.statements.map(execs === 1 ? interleaved : (statement) => (keepsOwnStreams(statement) || statement.background ? statement : dynamicMerge(statement)));
      return { ast: orderStreams(ast) };
    },
  };
};

export const noJobs = { start: () => null, control: async () => ({ stdout: '', stderr: '', exitCode: 0 }) };
