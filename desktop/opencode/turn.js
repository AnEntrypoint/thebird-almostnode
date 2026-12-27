import { SessionMessage } from '@opencode/schema/session-message';
import { excerpt, summary, textOfContent } from './render.js';

const REJECTED = 'This run cannot ask the user for permission, so the request was rejected. Continue without this action.';
const UNASKABLE = 'This run cannot ask the user questions. Continue without an answer; make reasonable assumptions and state them.';

export const openEvents = async (client) => {
  const stop = new AbortController();
  const events = client.event.subscribe({ signal: stop.signal })[Symbol.asyncIterator]();
  const first = await events.next();
  if (first.done) throw new Error('the event stream ended before the prompt was sent');
  return {
    next: () => events.next(),
    close: () => {
      stop.abort();
      events.return?.().catch(() => {});
    },
  };
};

export const runShell = async ({ client, sessionID, command }) => {
  const events = await openEvents(client);
  try {
    await client.session.shell({ sessionID, command });
    for (let next = await events.next(); !next.done; next = await events.next()) {
      const { type, data } = next.value;
      if (type === 'session.shell.ended' && data.sessionID === sessionID) return data.output.output.replace(/\n?$/, '\n');
    }
    return '';
  } finally {
    events.close();
  }
};

export const runTurn = async ({ client, sessionID, send, format, thinking, auto, ask, out, err, style, signal }) => {
  const events = await openEvents(client);
  const owned = new Map([[sessionID, true]]);
  const tools = new Map();
  const shown = new Map();
  const messageID = SessionMessage.ID.create();
  let delivered = false;
  let midline = false;
  let failure;

  const owns = async (id) => {
    if (!owned.has(id)) {
      const info = await client.session.get({ sessionID: id }).catch(() => undefined);
      owned.set(id, info?.parentID ? await owns(info.parentID) : false);
    }
    return owned.get(id);
  };
  const json = (type, data) => format === 'json' && (out(`${JSON.stringify({ type, timestamp: Date.now(), sessionID, ...data })}\n`), true);
  const freshLine = () => {
    if (midline) out('\n');
    midline = false;
  };
  const note = (line) => {
    freshLine();
    err(`${line}\n`);
  };
  const stream = (key, delta, write) => {
    shown.set(key, (shown.get(key) ?? '') + delta);
    write(delta);
  };
  const writeText = (text) => {
    out(text);
    midline = !text.endsWith('\n');
  };
  const rest = (key, whole, write) => {
    const before = shown.get(key) ?? '';
    if (whole.startsWith(before) && whole.length > before.length) stream(key, whole.slice(before.length), write);
  };

  const permission = async (request) => {
    let decision = auto && request.metadata?.required !== true ? 'once' : undefined;
    const what = `${request.action} (${request.resources.join(', ')})`;
    if (!decision && ask) {
      freshLine();
      const reply = await ask(`${style.yellow('!')} allow ${what}? [y]es / [a]lways / [n]o: `);
      decision = /^a/i.test(reply ?? '') ? 'always' : /^y/i.test(reply ?? '') ? 'once' : 'reject';
    }
    if (!decision) {
      note(`${style.yellow('!')} permission requested: ${what}; rejected (use --auto to allow)`);
      decision = 'reject';
    }
    await client.permission.reply({ sessionID: request.sessionID, requestID: request.id, decision, ...(decision === 'reject' && !ask && { message: REJECTED }) });
  };

  const answerOf = async (field) => {
    if (field.type === 'external') {
      note(`open ${field.url}`);
      return undefined;
    }
    const options = field.options ?? [];
    note(style.bold(field.title ?? field.key) + (field.description ? ` ${style.dim(field.description)}` : ''));
    options.forEach((option, at) => note(`  ${at + 1}. ${option.label}${option.description ? style.dim(` — ${option.description}`) : ''}`));
    const reply = (await ask(options.length ? 'number or your own answer: ' : 'answer: '))?.trim();
    if (!reply) return field.default;
    const pick = (word) => options[Number(word) - 1]?.value ?? word;
    if (field.type === 'multiselect') return reply.split(/[,\s]+/).map(pick);
    if (field.type === 'boolean') return /^(y|t|1)/i.test(reply);
    if (field.type === 'number' || field.type === 'integer') return Number(reply);
    return pick(reply);
  };

  const form = async (info) => {
    if (!ask) {
      await client.session.form.cancel({ sessionID: info.sessionID, formID: info.id, ...(info.metadata?.kind === 'question' && { message: UNASKABLE }) });
      return;
    }
    note(style.bold(info.title));
    const answer = {};
    for (const field of info.fields) {
      const value = await answerOf(field);
      if (value !== undefined) answer[field.key] = value;
    }
    await client.session.form.reply({ sessionID: info.sessionID, formID: info.id, answer });
  };

  const handle = async (event) => {
    const { type, data } = event;
    if (type === 'permission.asked') return (await owns(data.sessionID)) && permission(data);
    if (type === 'form.created') return (await owns(data.form.sessionID)) && form(data.form);
    if (data?.sessionID !== sessionID) return;
    if (type === 'session.inbox.delivered' && data.inboxID === messageID) delivered = true;
    if (type === 'session.execution.failed') failure = data.error;
    if (type === 'session.execution.interrupted') failure = { type: 'aborted', message: `interrupted (${data.reason})` };
    if (!delivered) return type === 'session.execution.failed';
    const part = `${data.assistantMessageID} ${data.ordinal}`;
    if (format !== 'json') {
      if (type === 'session.text.delta') stream(`text ${part}`, data.delta, writeText);
      if (type === 'session.reasoning.delta' && thinking) stream(`reasoning ${part}`, data.delta, (text) => err(style.dim(text)));
      if (type === 'session.reasoning.ended' && thinking) {
        rest(`reasoning ${part}`, data.text, (text) => err(style.dim(text)));
        err('\n');
      }
    }
    if (type === 'session.text.ended') {
      if (json('text', { part: { type: 'text', text: data.text, messageID: data.assistantMessageID } })) return;
      rest(`text ${part}`, data.text, writeText);
      freshLine();
    }
    if (type === 'session.tool.input.started') tools.set(data.id, { name: data.name });
    if (type === 'session.tool.called') {
      const tool = tools.get(data.id) ?? { name: 'tool' };
      tool.input = data.input;
      tools.set(data.id, tool);
      if (format !== 'json') note(`${style.cyan('●')} ${style.bold(tool.name)} ${summary(data.input)}`);
    }
    if (type === 'session.tool.success' || type === 'session.tool.failed') {
      const tool = tools.get(data.id) ?? { name: 'tool' };
      const output = textOfContent(data.content);
      const state = type === 'session.tool.success' ? { status: 'completed', input: tool.input, output, metadata: data.metadata } : { status: 'error', input: tool.input, error: data.error.message };
      if (json('tool_use', { part: { type: 'tool', tool: tool.name, id: data.id, state } })) return;
      if (output.trim()) note(style.dim(excerpt(output)));
      if (type === 'session.tool.failed') note(style.red(`  ${data.error.message}`));
    }
    if (type === 'session.step.started') json('step_start', { part: { type: 'step-start', messageID: data.assistantMessageID, model: data.model } });
    if (type === 'session.step.ended') json('step_finish', { part: { type: 'step-finish', messageID: data.assistantMessageID, tokens: data.tokens, cost: data.cost, reason: data.finish } });
    if (type === 'session.retry.scheduled' && !json('retry', { error: data.error, attempt: data.attempt })) note(style.yellow(`retrying (${data.attempt}): ${data.error.message}`));
    return type === 'session.execution.succeeded' || type === 'session.execution.failed' || type === 'session.execution.interrupted';
  };

  let interrupted = false;
  const interrupt = () => {
    interrupted = true;
    client.session.interrupt({ sessionID }).catch((error) => note(style.red(error.message)));
  };
  try {
    signal.addEventListener('abort', interrupt, { once: true });
    if (signal.aborted) return { failure: { message: 'interrupted' } };
    await send(messageID);
    if (interrupted) interrupt();
    for (;;) {
      const next = await events.next();
      if (next.done) throw new Error('the event stream ended during the turn');
      if (await handle(next.value)) break;
    }
    freshLine();
    if (failure && !json('error', { error: failure })) note(style.red(failure.message));
    return { failure };
  } finally {
    signal.removeEventListener('abort', interrupt);
    events.close();
  }
};
