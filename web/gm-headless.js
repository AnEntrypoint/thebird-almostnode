import { createGmSession } from './gm-agent.js';
import { gmSettings } from './gm-provider.js';

const summary = (event) => {
  if (event.type !== 'tool_start') return null;
  const args = event.input ?? {};
  const detail = args.command ?? args.path ?? args.pattern ?? args.question ?? args.id ?? args.dir ?? '';
  return `[${event.name}${detail ? ` ${String(detail).replace(/\s+/g, ' ').slice(0, 100)}` : ''}]`;
};

export const runGmHeadless = async ({ host, prompt, settings = gmSettings(), resume = null, signal, trace = false }) => {
  const lines = [];
  const session = await createGmSession({
    host,
    settings,
    resume,
    interactive: false,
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
