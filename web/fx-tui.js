import { createFxSession } from './fx-agent.js';
import { helpText, resolveSubmission } from './fx-commands.js';
import { renderFrame } from './fx-footer.js';
import { createEditor } from './fx-input.js';
import { EFFORTS, fxSettings, listModels, modelLabel } from './fx-provider.js';
import { publishFxStatus } from './fx-status.js';
import { createTranscript } from './fx-transcript.js';

const HISTORY_KEY = 'thebird.fx.history';
const HISTORY_LIMIT = 500;
const SESSION_LIST_LIMIT = 20;

const loadHistory = () => {
  try {
    const value = JSON.parse(globalThis.localStorage?.getItem(HISTORY_KEY) ?? '[]');
    return Array.isArray(value) ? value.filter((entry) => typeof entry === 'string') : [];
  } catch {
    return [];
  }
};

const saveHistory = (history) => {
  try {
    globalThis.localStorage?.setItem(HISTORY_KEY, JSON.stringify(history.slice(-HISTORY_LIMIT)));
  } catch {}
};

let active = null;

export const feedFxTui = (data) => {
  if (!active) return false;
  active.feed(data);
  return true;
};

export const interruptFxTui = () => {
  if (!active) return false;
  active.feed('\x03');
  return true;
};

export const resizeFxTui = (cols, rows) => {
  if (!active) return false;
  active.resize(cols, rows);
  return true;
};

export async function runFxTui(term, { settings = fxSettings(), resume = null, initial = '' } = {}, host) {
  const write = (text) => term.write(text);
  let session = null;
  let running = false;
  let frame = null;
  let cols = term.cols;
  let rows = term.rows;
  let finish = () => {};
  const finished = new Promise((resolve) => {
    finish = resolve;
  });
  const transcript = createTranscript({ write, cols });
  const editor = createEditor({ history: loadHistory(), cols });
  const startedTools = new Map();
  const totals = { inputTokens: 0, outputTokens: 0, turns: 0 };

  const eraseCode = () => (frame ? `\r${frame.cursorRow ? `\x1b[${frame.cursorRow}A` : ''}\x1b[J` : '');

  const erase = () => {
    write(eraseCode());
    frame = null;
  };

  const paint = () => {
    if (running || !session) return;
    const provider = session.model();
    const next = renderFrame({
      input: editor.render({ cols }),
      cols,
      rows,
      model: provider.model,
      effort: session.effort(),
      modelSupportsEffort: true,
      mode: 'yolo',
      hasApiKey: Boolean(settings.apiKey) || provider.custom,
      editorState: editor.state(Date.now()),
    });
    const up = next.rows.length - 1 - next.cursorRow;
    write(`\x1b[?2026h\x1b[?25l${eraseCode()}${next.rows.join('\r\n')}${up > 0 ? `\x1b[${up}A` : ''}\r\x1b[${next.cursorCol}G\x1b[?25h\x1b[?2026l`);
    frame = { cursorRow: next.cursorRow };
  };

  const say = (text, tone = 'information') => {
    erase();
    transcript.notice(tone, text);
    transcript.finish();
    paint();
  };

  const onEvent = (event) => {
    if (event.type === 'text_delta') transcript.assistantDelta(event.delta);
    else if (event.type === 'reasoning_delta') transcript.reasoningDelta(event.delta);
    else if (event.type === 'tool_start') {
      startedTools.set(event.id, event.input);
      transcript.toolStart({ id: event.id, name: event.name, input: event.input });
    } else if (event.type === 'tool_end') {
      transcript.toolEnd({ id: event.id, name: event.name, input: startedTools.get(event.id), content: event.content, isError: event.isError });
      startedTools.delete(event.id);
    } else if (event.type === 'user_message') transcript.userMessage(event.text);
    else if (event.type === 'turn_end') {
      transcript.assistantEnd();
      totals.turns += 1;
      totals.inputTokens += event.usage?.inputTokens ?? 0;
      totals.outputTokens += event.usage?.outputTokens ?? 0;
    }
  };

  const listSessions = async () => {
    const records = await session.store.list();
    if (!records.length) {
      say('no saved sessions');
      return records;
    }
    say(records.slice(0, SESSION_LIST_LIMIT).map((record, index) => `${String(index + 1).padStart(2)}  ${record.id}  ${record.turns} turns  ${record.title}`).join('\n'));
    return records;
  };

  const modelCommand = async (argument) => {
    if (!argument) {
      say(`model: ${modelLabel(session.model())}\neffort: ${session.effort()}`);
      return;
    }
    if (argument === 'list') {
      if (session.model().custom) {
        say('this provider has no catalogue; use /model <id>');
        return;
      }
      const catalogue = await listModels({ apiKey: settings.apiKey }).catch((error) => {
        say(`the catalogue did not load: ${error.message}`, 'warning');
        return [];
      });
      if (catalogue.length) say(catalogue.map((entry) => entry.id).join('\n'));
      return;
    }
    session.setModel(argument);
    say(`model: ${modelLabel(session.model())}`, 'success');
  };

  const effortCommand = (argument) => {
    if (!EFFORTS.includes(argument)) {
      say(`effort is ${session.effort()}; choose ${EFFORTS.join(', ')}`);
      return;
    }
    session.setEffort(argument);
    say(`effort: ${argument}`, 'success');
  };

  const resumeCommand = async (argument) => {
    if (!argument) {
      await listSessions();
      return;
    }
    const records = await session.store.list();
    const target = /^\d+$/.test(argument) ? records[Number(argument) - 1]?.id : argument;
    if (!target) {
      say('usage: /resume <id|n> (see the list above)', 'warning');
      return;
    }
    await session.resumeSession(target);
    say(`resumed ${target} (${session.messageCount()} messages)`, 'success');
  };

  const newSession = () => {
    session.reset();
    erase();
    write('\x1b[2J\x1b[3J\x1b[H');
    transcript.reset();
    transcript.welcome({ name: 'fx' });
    transcript.finish();
    paint();
  };

  const copyLast = () => {
    const last = [...session.engine.messages].reverse().find((message) => message.role === 'assistant' && message.text);
    if (!last) {
      say('there is no assistant response to copy', 'warning');
      return;
    }
    globalThis.navigator?.clipboard?.writeText?.(last.text).catch(() => {});
    say('copied the last assistant response', 'success');
  };

  const handlers = {
    help: () => say(helpText({ cols, supportedOnly: true })),
    new_session: newSession,
    reset_session: newSession,
    resume_session: (args) => resumeCommand(args),
    model: (args) => modelCommand(args),
    effort: (args) => effortCommand(args),
    status: () => say(`session ${session.id}\nmodel: ${modelLabel(session.model())}\neffort: ${session.effort()}\nmessages: ${session.messageCount()}`),
    version: () => say('fx (in-page engine, libfx surface)'),
    usage: () => say(`turns: ${totals.turns}\ninput tokens: ${totals.inputTokens}\noutput tokens: ${totals.outputTokens}`),
    context: () => say(`${session.messageCount()} messages in the context`),
    copy: () => copyLast(),
    permissions: () => say('the in-page agent runs with full access; there is no permission prompt'),
    auto_mode: () => say('the in-page agent runs with full access; there is no permission prompt'),
    yolo_mode: () => say('the in-page agent runs with full access; there is no permission prompt'),
    quit: () => {
      erase();
      finish(0);
    },
  };

  const runCommand = async (submission) => {
    const handler = handlers[submission.command.handler];
    if (!handler) {
      say(`${submission.name} is not available in the browser fx`, 'warning');
      return;
    }
    await handler(submission.args ?? '');
  };

  const runPrompt = async (text) => {
    erase();
    running = true;
    editor.setBusy(true);
    publishFxStatus({ state: 'running', activity: 'thinking' });
    transcript.userMessage(text);
    try {
      await session.prompt(text);
    } catch (error) {
      if (error?.cancelled) transcript.cancelled();
      else transcript.error(error?.message ?? String(error));
    }
    running = false;
    editor.setBusy(false);
    transcript.finish();
    paint();
  };

  const submit = async (action) => {
    const submission = action.submission ?? resolveSubmission(action.text);
    saveHistory(editor.state().history);
    if (submission.kind === 'command') await runCommand(submission);
    else if (submission.kind === 'unknown-command') say(`unknown command ${submission.name}; /help lists them`, 'warning');
    else await runPrompt(action.text);
  };

  const act = (action) => {
    if (action.type === 'submit') submit(action).catch((error) => say(error?.message ?? String(error), 'error'));
    else if (action.type === 'steer') session.steer(action.text);
    else if (action.type === 'interrupt') session.abort();
    else if (action.type === 'exit') {
      erase();
      finish(0);
    } else if (action.type === 'notice') say(action.text);
    else if (action.type === 'redraw') {
      erase();
      write('\x1b[2J\x1b[H');
      paint();
    } else if (action.type === 'open-model-picker') modelCommand('list');
    else if (action.type === 'open-effort-picker') say(`effort: ${session.effort()}\nchoose ${EFFORTS.join(', ')} with /effort <level>`);
    else if (action.type === 'open-sessions') listSessions();
    else if (action.type === 'copy' || action.type === 'cut') globalThis.navigator?.clipboard?.writeText?.(action.text).catch(() => {});
  };

  const feed = (data) => {
    const { actions, changed } = editor.feed(data, Date.now());
    actions.forEach(act);
    if (changed && !running) paint();
  };

  const resize = (nextCols, nextRows) => {
    cols = nextCols;
    rows = nextRows;
    editor.resize(nextCols);
    transcript.setCols(nextCols);
    if (!running) paint();
  };

  try {
    session = await createFxSession({ host, settings, resume, onEvent });
  } catch (error) {
    erase();
    transcript.error(`fx: ${error?.message ?? error}`);
    transcript.finish();
    return 1;
  }
  active = { feed, resize };
  publishFxStatus({ cols: term.cols, rows: term.rows, exitCode: null });
  write('\x1b[?2004h');
  transcript.welcome({ name: 'fx' });
  transcript.notice('information', `${modelLabel(session.model())} · session ${session.id}${session.resumed ? ' (resumed)' : ''}`);
  transcript.finish();
  paint();
  if (initial) {
    editor.setText(initial);
    feed('\r');
  }
  try {
    return await finished;
  } finally {
    active = null;
    write('\x1b[?2004l\r\n');
    session.close();
    publishFxStatus({ state: 'idle', activity: null, exitCode: 0 });
  }
}
