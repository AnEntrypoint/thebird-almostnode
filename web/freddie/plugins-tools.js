import { schemaProblems } from 'gm-lib';

const textOf = (value) => {
  if (value?.type === 'gm.tool-result') return String(value.text ?? '');
  if (typeof value?.content === 'string') return value.content;
  return typeof value === 'string' ? value : JSON.stringify(value ?? null);
};

export const freddieTool = (tool) => ({
  name: tool.name,
  description: tool.description,
  parameters: tool.inputSchema,
  output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
  ...(tool.idempotent ? { isConcurrencySafe: () => true } : {}),
  async execute(args, exec) {
    const problems = schemaProblems(tool.inputSchema, args);
    if (problems.length > 0) throw new Error(`${tool.name} arguments are invalid: ${problems.map(({ field, reason }) => `field "${field}" ${reason}`).join('; ')}`);
    const value = await tool.execute(args, { signal: exec.signal, executionId: exec.id });
    if (value?.isError === true) throw new Error(textOf(value));
    return textOf(value);
  },
});

export const SHELL_FACTS = 'In this page host the bash tool runs on one long-lived shell. Shell variables, exported or not, carry over from one call to the next (`export FOO=1` in one call, `echo $FOO` in the next), as do files; every call starts in its workdir (default the session directory), so `cd` does not carry over. Functions, aliases and shell options (`set -e`) last for one call only. A killed job, a timed-out call and an interrupted call stop every command they started, including background subshells; their output ends with a `[killed: ...]` line that says how many commands were stopped and that nothing it started is still running, or which command did not confirm it stopped within 2 s and may still be running (check its files before trusting them).';

export class ThebirdTools {
  static inject = ['tools', 'thebirdHost', 'systemPrompt'];

  constructor(ctx) {
    ctx.systemPrompt.section({ name: 'thebird:shell', order: 110, text: () => SHELL_FACTS });
    for (const tool of ctx.thebirdHost.tools) ctx.tools.register(freddieTool(tool));
  }
}
