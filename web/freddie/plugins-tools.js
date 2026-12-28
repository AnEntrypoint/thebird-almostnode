import { schemaProblems } from 'gm-lib';
import { SHELL_FACTS } from './shell-facts.js';

const UNSEEN = '(the picture is not shown to this agent: use op run_task, which lets Freefall\'s own model look)';

const textOf = (value) => {
  if (value?.type === 'gm.tool-content') return value.blocks.map((block) => (block.type === 'text' ? block.text : UNSEEN)).join('\n');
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

export class ThebirdTools {
  static inject = ['tools', 'thebirdHost', 'systemPrompt'];

  constructor(ctx) {
    ctx.systemPrompt.section({ name: 'thebird:shell', order: 110, text: () => SHELL_FACTS });
    for (const tool of ctx.thebirdHost.tools) ctx.tools.register(freddieTool(tool));
  }
}
