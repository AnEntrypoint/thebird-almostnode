import { schemaProblems } from 'gm-lib';
import { SHELL_FACTS } from './shell-facts.js';

const textOf = (value) => {
  if (value?.type === 'gm.tool-content') return value.blocks.filter((block) => block.type === 'text').map((block) => block.text).join('\n');
  if (value?.type === 'gm.tool-result') return String(value.text ?? '');
  if (typeof value?.content === 'string') return value.content;
  return typeof value === 'string' ? value : JSON.stringify(value ?? null);
};

const picturesOf = (value) => (value?.type === 'gm.tool-content' ? value.blocks.filter((block) => block.type === 'image') : []);

const bytesOf = (base64) => Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));

const ANSWER = { oneOf: [{ type: 'string' }, { type: 'object', properties: { text: { type: 'string' }, pictures: { type: 'array', items: { type: 'object' } } }, required: ['text', 'pictures'] }] };

const contentOf = (answer) => (typeof answer === 'string' ? [{ type: 'text', text: answer }] : [{ type: 'text', text: answer.text }, ...answer.pictures.map((attachment) => ({ type: 'image', attachment }))]);

export const freddieTool = (tool, attachments) => ({
  name: tool.name,
  description: tool.description,
  parameters: tool.inputSchema,
  output: { schema: ANSWER, render: (_args, answer) => contentOf(answer) },
  ...(tool.idempotent ? { isConcurrencySafe: () => true } : {}),
  async execute(args, exec) {
    const problems = schemaProblems(tool.inputSchema, args);
    if (problems.length > 0) throw new Error(`${tool.name} arguments are invalid: ${problems.map(({ field, reason }) => `field "${field}" ${reason}`).join('; ')}`);
    const value = await tool.execute(args, { signal: exec.signal, executionId: exec.id });
    if (value?.isError === true) throw new Error(textOf(value));
    const pictures = await Promise.all(picturesOf(value).map((block) => attachments.saveImage({ data: bytesOf(block.data), mediaType: block.mediaType })));
    return pictures.length > 0 ? { text: textOf(value), pictures } : textOf(value);
  },
});

export class ThebirdTools {
  static inject = ['tools', 'thebirdHost', 'systemPrompt', 'attachments'];

  constructor(ctx) {
    ctx.systemPrompt.section({ name: 'thebird:shell', order: 110, text: () => SHELL_FACTS });
    for (const tool of ctx.thebirdHost.tools) ctx.tools.register(freddieTool(tool, ctx.attachments));
  }
}
