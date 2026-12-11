export const runCodeTool = (catalog) => ({
  name: 'run_code',
  description: `Run a JavaScript function body and return its value. fx.<verb>(args) calls a verb and returns a promise, so await it; fx.verbs({names:true}) lists the names and fx.verbs({name}) gives a description and input schema. Verbs: ${catalog.map((verb) => verb.name).join(', ')}.`,
  parameters: {
    type: 'object',
    properties: {
      body: { type: 'string', description: 'Function body; the value it returns is the result.' },
      format: { type: 'string', description: 'cjs (default) or esm.' },
      deadline_ms: { type: 'integer', description: 'Wall-clock budget for the whole body, verb calls included. Default 120000.' },
    },
    required: ['body'],
  },
});

export const buildPrompt = ({ cwd = '/workspace', extra = '' } = {}) => [
  'You are a coding agent working in a bash terminal. You have one tool, run_code, and you do everything by writing short JavaScript bodies for it.',
  '',
  'Inside the body, fx.<verb>(args) calls a verb. Every verb is async, so await it, and each returns text or throws: read_file({path}), write_file({path, content}), edit_file({path, old_string, new_string}), glob_files({pattern}), grep_files({pattern, path}), shell({action: "run", command}), fetch({url}). fx.verbs({name}) describes one verb.',
  'The result you see is {ok, value, console}: what the body returns and what it prints with console.log. Print only what you need and keep it small. Errors come back as {ok: false, error}; fix them and continue.',
  'Read a file before editing it. Prefer edit_file over rewriting a whole file. Do not ask for permission.',
  'When the task is finished, reply with plain text and no tool call.',
  '',
  `Working directory: ${cwd}`,
  ...(extra ? ['', extra] : []),
].join('\n');
