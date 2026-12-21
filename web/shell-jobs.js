export const JOB_COMMANDS = { wait: '__thebird_wait', kill: '__thebird_kill', jobs: '__thebird_jobs' };
export const JOB_PID_BASE = 1000;

const literalText = (word) => (word?.type === 'Word' && word.parts.length === 1 && word.parts[0].type === 'Literal' ? word.parts[0].value : null);
const lastJobPid = (part) => part?.type === 'ParameterExpansion' && part.parameter === '!' && part.operation === null;

const startsJobs = (node) => {
  if (Array.isArray(node)) return node.some(startsJobs);
  if (node === null || typeof node !== 'object') return false;
  return (node.type === 'Statement' && node.background === true) || Object.values(node).some(startsJobs);
};

const rewrite = (node, pid) => {
  if (Array.isArray(node)) {
    node.forEach((item, at) => {
      if (pid !== null && lastJobPid(item)) node[at] = { type: 'Literal', value: String(pid) };
      else rewrite(item, pid);
    });
    return;
  }
  if (node === null || typeof node !== 'object') return;
  for (const value of Object.values(node)) rewrite(value, pid);
  const name = node.type === 'SimpleCommand' ? literalText(node.name) : null;
  if (Object.hasOwn(JOB_COMMANDS, name ?? '')) node.name = { type: 'Word', parts: [{ type: 'Literal', value: JOB_COMMANDS[name] }] };
};

export const jobControl = (lastPid) => {
  let outer = true;
  return {
    name: 'thebird-job-control',
    transform({ ast }) {
      if (outer) rewrite(ast, startsJobs(ast) ? null : lastPid());
      outer = false;
      return { ast };
    },
  };
};

export const noJobs = { lastPid: () => null, control: async () => ({ stdout: '', stderr: '', exitCode: 0 }) };
