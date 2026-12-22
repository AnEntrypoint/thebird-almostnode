import { dynamicMerge, orderStreams, terminalMerge } from './shell-order.js';

export const JOB_COMMANDS = Object.fromEntries(['wait', 'kill', 'jobs', 'disown', 'fg', 'bg'].map((name) => [name, `__thebird_${name}`]));
export const BACKGROUND_COMMAND = '__thebird_start';
export const LAST_PID = '__thebird_last_pid';
export const TOP_SCOPE = 'top';
export const JOB_PID_VARIABLE = '__thebird_job_pid';

const literal = (value) => ({ type: 'Word', parts: [{ type: 'Literal', value }] });
const quoted = (value) => ({ type: 'Word', parts: [{ type: 'SingleQuoted', value }] });
const lastJobPid = (part) => part?.type === 'ParameterExpansion' && part.parameter === '!' && part.operation === null;
const command = (name, args) => ({ type: 'Pipeline', commands: [{ type: 'SimpleCommand', name: literal(name), args, assignments: [], redirections: [] }], negated: false, timed: false, timePosix: false });

const rewrite = (node) => {
  if (Array.isArray(node)) {
    node.forEach((item, at) => {
      if (lastJobPid(item)) node[at] = { type: 'ParameterExpansion', parameter: LAST_PID, operation: null };
      else rewrite(item);
    });
    return;
  }
  if (node === null || typeof node !== 'object') return;
  if (node.type === 'Statement' && node.background === true && typeof node.sourceText === 'string') {
    const text = node.sourceText.replace(/\s*&\s*$/, '');
    node.pipelines = [command(BACKGROUND_COMMAND, [quoted(text)])];
    node.operators = [];
    node.background = false;
    return;
  }
  for (const value of Object.values(node)) rewrite(value);
};

let scopes = 0;

export const jobControl = (interactive, commands) => {
  let execs = 0;
  return {
    name: 'thebird-job-control',
    transform({ ast }) {
      execs += 1;
      const scope = interactive && execs === 1 ? TOP_SCOPE : `exec-${++scopes}`;
      rewrite(ast);
      ast.statements = ast.statements.map(execs === 1 ? terminalMerge : dynamicMerge);
      return { ast: Object.assign(orderStreams(ast, commands), { jobScope: scope }) };
    },
  };
};

export const noJobs = { start: () => null, control: async () => ({ stdout: '', stderr: '', exitCode: 0 }) };
