import { createFxSession } from './fx-agent.js';
import { EFFORTS, fxSettings, listModels, modelLabel } from './fx-provider.js';
import { publishFxStatus } from './fx-status.js';

const HISTORY_KEY = 'thebird.fx.history';
const HISTORY_LIMIT = 200;
const PREVIEW_LINES = 8;
const THINKING_LEVELS = EFFORTS;
const PROMPT = '\x1b[1;32m>\x1b[0m ';
const PROMPT_WIDTH = 2;

const style = {
  dim: (text) => `\x1b[2m${text}\x1b[0m`,
  bold: (text) => `\x1b[1m${text}\x1b[0m`,
  cyan: (text) => `\x1b[36m${text}\x1b[0m`,
  red: (text) => `\x1b[31m${text}\x1b[0m`,
  yellow: (text) => `\x1b[33m${text}\x1b[0m`,
  green: (text) => `\x1b[32m${text}\x1b[0m`,
};

const loadHistory = () => {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(HISTORY_KEY) ?? '[]');
  } catch {
    return [];
  }
};

const saveHistory = (history) => {
  try {
    globalThis.localStorage?.setItem(HISTORY_KEY, JSON.stringify(history.slice(-HISTORY_LIMIT)));
  } catch {}
};

const HELP_LINES = [
  ['/help', 'this list'],
  ['/model [id]', 'show or switch the model; /model list shows the AI Gateway catalogue'],
  ['/effort <level>', `reasoning effort: ${THINKING_LEVELS.join(', ')}`],
  ['/new', 'start a fresh session'],
  ['/sessions', 'list saved sessions'],
  ['/resume <id|n>', 'continue a saved session'],
  ['/session', 'show the session id and model'],
  ['/tools', 'list the tools the agent can call'],
  ['/clear', 'clear the screen'],
  ['/exit', 'leave fx (Ctrl-D on an empty line does the same)'],
];

const KEYS = {
  '\x1b[A': 'up', '\x1b[B': 'down', '\x1b[C': 'right', '\x1b[D': 'left', '\x1bOA': 'up', '\x1bOB': 'down', '\x1bOC': 'right', '\x1bOD': 'left',
  '\x1b[H': 'home', '\x1b[F': 'end', '\x1bOH': 'home', '\x1bOF': 'end', '\x1b[1~': 'home', '\x1b[4~': 'end', '\x1b[3~': 'delete',
  '\x1bb': 'wordLeft', '\x1bf': 'wordRight', '\x1b[1;5D': 'wordLeft', '\x1b[1;5C': 'wordRight',
};

const tokens = (data) => {
  const out = [];
  let rest = data;
  while (rest.length) {
    if (rest.startsWith('\x1b[200~')) {
      const end = rest.indexOf('\x1b[201~');
      out.push({ paste: rest.slice(6, end === -1 ? undefined : end) });
      rest = end === -1 ? '' : rest.slice(end + 6);
      continue;
    }
    const known = Object.keys(KEYS).sort((a, b) => b.length - a.length).find((sequence) => rest.startsWith(sequence));
    if (known) {
      out.push({ key: KEYS[known] });
      rest = rest.slice(known.length);
      continue;
    }
    if (rest[0] === '\x1b') {
      const match = /^\x1b(?:\[[0-9;?]*[A-Za-z~]|O[A-Za-z]|.)/.exec(rest);
      rest = rest.slice(match ? match[0].length : 1);
      continue;
    }
    const char = String.fromCodePoint(rest.codePointAt(0));
    out.push({ char });
    rest = rest.slice(char.length);
  }
  return out;
};

const previewOf = (content) => {
  const text = typeof content === 'string' ? content : '';
  const lines = text.replace(/\s+$/, '').split('\n');
  const shown = lines.slice(0, PREVIEW_LINES).map((line) => `  ${line.slice(0, 200)}`);
  if (lines.length > PREVIEW_LINES) shown.push(`  … ${lines.length - PREVIEW_LINES} more lines`);
  return shown.join('\n');
};

const toolLine = (name, args) => {
  const value = args ?? {};
  const detail = value.command ?? value.path ?? value.pattern ?? value.question ?? value.dir ?? value.id ?? '';
  return `${style.cyan('●')} ${style.bold(name)}${detail ? ` ${style.dim(String(detail).replace(/\s+/g, ' ').slice(0, 160))}` : ''}`;
};

let active = null;

export const feedFxTui = (data) => {
  if (!active) return false;
  active.feed(data);
  return true;
};

export const interruptFxTui = () => {
  if (!active) return false;
  active.interrupt();
  return true;
};

export async function runFxTui(term, { settings = fxSettings(), resume = null, initial = '' } = {}, host) {
  const write = (text) => term.write(text);
  const line = (text = '') => write(`${text}\r\n`);
  const history = loadHistory();
  let historyIndex = history.length;
  let draft = '';
  let buffer = '';
  let cursor = 0;
  let running = false;
  let session = null;
  let exitRequested = false;
  let lastInterrupt = 0;
  let atLineStart = true;
  let finish = () => {};
  const finished = new Promise((resolve) => {
    finish = resolve;
  });

  const emit = (text) => {
    if (!text) return;
    write(text);
    atLineStart = text.endsWith('\n');
  };

  const ensureLineStart = () => {
    if (!atLineStart) {
      write('\r\n');
      atLineStart = true;
    }
  };

  const render = () => {
    const width = Math.max(10, term.cols - PROMPT_WIDTH - 1);
    const flat = buffer.replace(/\n/g, '⏎');
    const start = Math.max(0, Math.min(cursor - Math.floor(width / 2), flat.length - width));
    const visible = flat.slice(Math.max(0, start), Math.max(0, start) + width);
    write(`\r\x1b[2K${PROMPT}${visible}\r\x1b[${PROMPT_WIDTH + (cursor - Math.max(0, start)) + 1}G`);
  };

  const showPrompt = () => {
    atLineStart = true;
    buffer = '';
    cursor = 0;
    render();
  };

  const info = (text) => line(style.dim(text));

  const header = () => {
    line(`${style.bold('fx')} ${style.dim(`· ${modelLabel(session.model())} · session ${session.id}${session.resumed ? ' (resumed)' : ''}`)}`);
    line(style.dim('Enter sends · Ctrl-C interrupts · /help lists commands · Ctrl-D exits'));
  };

  const onEvent = (event) => {
    if (event.type === 'text_delta') emit(event.delta);
    else if (event.type === 'reasoning_delta') emit(style.dim(event.delta));
    else if (event.type === 'tool_start') {
      ensureLineStart();
      line(toolLine(event.name, event.input));
    } else if (event.type === 'tool_end') {
      const preview = previewOf(event.content);
      if (preview) line(event.isError ? style.red(preview) : style.dim(preview));
    } else if (event.type === 'user_message') {
      ensureLineStart();
      line(style.dim(`steer: ${event.text}`));
    } else if (event.type === 'turn_end') ensureLineStart();
  };

  const modelCommand = async (argument) => {
    if (!argument) {
      info(`model: ${modelLabel(session.model())}  effort: ${session.effort()}`);
      return;
    }
    if (argument === 'list') {
      if (session.model().custom) {
        info('this provider has no catalogue; type /model <id>');
        return;
      }
      const catalogue = await listModels({ apiKey: settings.apiKey }).catch((error) => {
        info(`the catalogue did not load: ${error.message}`);
        return [];
      });
      if (catalogue.length) info(catalogue.map((entry) => entry.id).join('\n'));
      return;
    }
    session.setModel(argument);
    info(`model: ${modelLabel(session.model())}`);
  };

  const listSessions = async () => {
    const records = await session.store.list();
    if (!records.length) {
      info('no saved sessions');
      return records;
    }
    records.slice(0, 20).forEach((record, index) => line(`${style.yellow(String(index + 1).padStart(2))}  ${record.id}  ${style.dim(`${record.turns} turns`)}  ${record.title}`));
    return records;
  };

  const command = async (text) => {
    const [name, ...rest] = text.slice(1).trim().split(/\s+/);
    const argument = rest.join(' ');
    if (name === 'exit' || name === 'quit' || name === 'q') {
      exitRequested = true;
    } else if (name === 'help' || name === '?') {
      HELP_LINES.forEach(([usage, text2]) => line(`${style.bold(usage.padEnd(24))} ${style.dim(text2)}`));
    } else if (name === 'new') {
      session.reset();
      info(`new session ${session.id}`);
    } else if (name === 'clear') {
      write('\x1b[2J\x1b[3J\x1b[H');
    } else if (name === 'model') {
      await modelCommand(argument);
    } else if (name === 'effort' || name === 'thinking') {
      if (!THINKING_LEVELS.includes(argument)) info(`effort is ${session.effort()}; choose ${THINKING_LEVELS.join(', ')}`);
      else {
        session.setEffort(argument);
        info(`effort: ${argument}`);
      }
    } else if (name === 'session') {
      info(`session ${session.id} · ${modelLabel(session.model())} · ${session.messageCount()} messages`);
    } else if (name === 'sessions') {
      await listSessions();
    } else if (name === 'resume') {
      const records = await session.store.list();
      const target = /^\d+$/.test(argument) ? records[Number(argument) - 1]?.id : argument;
      if (!target) info('usage: /resume <id|n> (see /sessions)');
      else {
        await session.resumeSession(target);
        info(`resumed ${target} (${session.messageCount()} messages)`);
      }
    } else if (name === 'tools') {
      info(session.tools().map((tool) => `${tool.name} - ${tool.description.split('. ')[0]}`).join('\n'));
    } else {
      info(`unknown command /${name}; /help lists them`);
    }
  };

  const submit = async (raw) => {
    const text = raw.trim();
    if (!text) {
      showPrompt();
      return;
    }
    if (history.at(-1) !== text) history.push(text);
    saveHistory(history);
    historyIndex = history.length;
    write('\r\n');
    running = true;
    try {
      if (text.startsWith('/') && !text.includes('\n')) await command(text);
      else {
        publishFxStatus({ state: 'running', activity: 'thinking' });
        await session.prompt(text);
        ensureLineStart();
      }
    } catch (error) {
      ensureLineStart();
      if (error?.cancelled) line(style.yellow('interrupted'));
      else line(style.red(`error: ${error?.message ?? error}`));
    }
    running = false;
    if (exitRequested) {
      finish(0);
      return;
    }
    line();
    showPrompt();
  };

  const insert = (text) => {
    buffer = buffer.slice(0, cursor) + text + buffer.slice(cursor);
    cursor += text.length;
  };

  const wordBoundary = (from, direction) => {
    let index = from;
    while (index + direction >= 0 && index + direction <= buffer.length && /\s/.test(buffer[direction < 0 ? index - 1 : index] ?? '')) index += direction;
    while (index + direction >= 0 && index + direction <= buffer.length && !/\s/.test(buffer[direction < 0 ? index - 1 : index] ?? ' ')) index += direction;
    return index;
  };

  const edit = (token) => {
    if (token.paste !== undefined) insert(token.paste.replace(/\r\n?/g, '\n'));
    else if (token.char !== undefined) {
      const code = token.char.codePointAt(0);
      if (token.char === '\r') {
        const text = buffer;
        submit(text);
        return 'submit';
      }
      if (token.char === '\n') insert('\n');
      else if (token.char === '\x7f' || token.char === '\b') {
        if (cursor > 0) {
          buffer = buffer.slice(0, cursor - 1) + buffer.slice(cursor);
          cursor -= 1;
        }
      } else if (token.char === '\x01') cursor = 0;
      else if (token.char === '\x05') cursor = buffer.length;
      else if (token.char === '\x0b') buffer = buffer.slice(0, cursor);
      else if (token.char === '\x15') {
        buffer = buffer.slice(cursor);
        cursor = 0;
      } else if (token.char === '\x17') {
        const start = wordBoundary(cursor, -1);
        buffer = buffer.slice(0, start) + buffer.slice(cursor);
        cursor = start;
      } else if (token.char === '\x0c') write('\x1b[2J\x1b[H');
      else if (code >= 32) insert(token.char);
    } else if (token.key === 'left') cursor = Math.max(0, cursor - 1);
    else if (token.key === 'right') cursor = Math.min(buffer.length, cursor + 1);
    else if (token.key === 'home') cursor = 0;
    else if (token.key === 'end') cursor = buffer.length;
    else if (token.key === 'wordLeft') cursor = wordBoundary(cursor, -1);
    else if (token.key === 'wordRight') cursor = wordBoundary(cursor, 1);
    else if (token.key === 'delete') buffer = buffer.slice(0, cursor) + buffer.slice(cursor + 1);
    else if (token.key === 'up' || token.key === 'down') {
      if (historyIndex === history.length) draft = buffer;
      historyIndex = Math.max(0, Math.min(history.length, historyIndex + (token.key === 'up' ? -1 : 1)));
      buffer = historyIndex === history.length ? draft : history[historyIndex];
      cursor = buffer.length;
    }
    return null;
  };

  const interrupt = () => {
    if (running) {
      session.abort();
      return;
    }
    const now = Date.now();
    if (buffer) {
      write('^C\r\n');
      showPrompt();
    } else if (now - lastInterrupt < 1500) {
      line('^C');
      finish(0);
    } else {
      lastInterrupt = now;
      write('\r\n');
      info('press Ctrl-C again or Ctrl-D to exit');
      showPrompt();
    }
  };

  const feed = (data) => {
    if (running) {
      if (data.includes('\x03')) interrupt();
      return;
    }
    for (const token of tokens(data)) {
      if (token.char === '\x03') {
        interrupt();
        return;
      }
      if (token.char === '\x04') {
        if (buffer === '') {
          line();
          finish(0);
          return;
        }
        continue;
      }
      if (edit(token) === 'submit') return;
    }
    render();
  };

  try {
    session = await createFxSession({ host, settings, resume, onEvent });
  } catch (error) {
    line(style.red(`fx: ${error?.message ?? error}`));
    return 1;
  }
  active = { feed, interrupt };
  publishFxStatus({ cols: term.cols, rows: term.rows, exitCode: null });
  write('\x1b[?2004h');
  header();
  line();
  showPrompt();
  if (initial) {
    insert(initial);
    submit(buffer);
  }
  try {
    return await finished;
  } finally {
    active = null;
    write('\x1b[?2004l');
    session.close();
    publishFxStatus({ state: 'idle', activity: null, exitCode: 0 });
  }
}
