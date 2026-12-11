import { createPiSession } from './pi-agent.js';
import { piSettings } from './pi-model.js';

const summary = (event) => {
  if (event.type !== 'tool_execution_start') return null;
  const args = event.args ?? {};
  const detail = args.command ?? args.path ?? args.question ?? args.id ?? args.dir ?? '';
  return `[${event.toolName}${detail ? ` ${String(detail).replace(/\s+/g, ' ').slice(0, 100)}` : ''}]`;
};

export const runPiHeadless = async ({ host, prompt, settings = piSettings(), resume = null, signal, trace = false }) => {
  const lines = [];
  const session = await createPiSession({
    host,
    settings,
    resume,
    onEvent: (event) => {
      const line = summary(event);
      if (line && trace) lines.push(line);
    },
  });
  const onAbort = () => session.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    if (signal?.aborted) throw Object.assign(new Error('cancelled'), { cancelled: true });
    const text = await session.prompt(prompt);
    return { text, id: session.id, trace: lines };
  } finally {
    signal?.removeEventListener('abort', onAbort);
    session.close();
  }
};
