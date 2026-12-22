const KILL_LINE = '\x05\x15';
const PASTE_START = '\x1b[200~';
const PASTE_END = '\x1b[201~';
const MAX_TIMINGS = 100;

const textFrom = (term, { marker, column }) => {
  const buffer = term.buffer.active;
  const first = Math.max(0, marker.line);
  let text = '';
  for (let row = first; row <= buffer.baseY + buffer.cursorY; row++) {
    const line = buffer.getLine(row);
    const wraps = buffer.getLine(row + 1)?.isWrapped;
    text += `${row > first && !line.isWrapped ? '\n' : ''}${line.translateToString(!wraps, row === marker.line ? column : 0)}`;
  }
  return text;
};

export const createLinuxPty = ({ term, id, machine, onBusy = () => {}, onStart = () => {}, onFinish = () => {}, onCwd = () => {} }) => {
  const queued = [];
  const timings = [];
  const waiting = new Set();
  let state = 'closed';
  let running = null;
  let input = null;
  let notice = false;
  let early = null;

  const settle = () => {
    if (state !== 'prompt' || queued.length) return;
    for (const done of waiting) done();
    waiting.clear();
  };

  const sendNext = () => {
    if (state !== 'prompt' || !queued.length) return settle();
    const line = queued.shift();
    state = 'sent';
    return machine.type(id, `${KILL_LINE}${line.includes('\n') ? `${PASTE_START}${line}${PASTE_END}` : line}\r`);
  };

  const here = () => ({ marker: term.registerMarker(0), column: term.buffer.active.cursorX });
  const typed = () => (input ? textFrom(term, input).trimEnd() : '');

  const marks = {
    A: () => {},
    B() {
      input = here();
      if (state === 'prompt') return;
      state = 'prompt';
      onBusy(false);
      sendNext();
    },
    C() {
      state = 'running';
      running = { command: typed(), from: here(), began: performance.now() };
      onBusy(true);
      onStart(running.command);
    },
    D(status) {
      if (running === null) return;
      const { command, from, began } = running;
      running = null;
      timings.push({ command, ms: Math.round(performance.now() - began), at: Math.round(began) });
      if (timings.length > MAX_TIMINGS) timings.shift();
      onFinish(command, { exitCode: Number(status) || 0, output: textFrom(term, from) }, timings);
    },
  };

  term.parser.registerOscHandler(133, (data) => {
    const [mark, value] = data.split(';');
    marks[mark]?.(value);
    return true;
  });
  term.parser.registerOscHandler(7, (data) => {
    onCwd(decodeURIComponent(new URL(data).pathname));
    return true;
  });

  const clearNotice = () => {
    if (notice) term.write('\r\x1b[2K');
    notice = false;
  };

  const writeOutput = (text) => term.write(text.replace(/\r?\n/g, '\r\n'));

  const start = async () => {
    state = 'starting';
    early = '';
    const { cols, rows } = term;
    try {
      await machine.openTerminal(id, { cols, rows });
      if (term.cols !== cols || term.rows !== rows) machine.resize(id, term.cols, term.rows);
      if (early) machine.type(id, early);
      early = null;
    } catch (error) {
      state = 'closed';
      clearNotice();
      writeOutput(`Linux did not start: ${error.message}\n`);
    }
  };

  machine.watch('progress', (text) => {
    if (state !== 'starting') return;
    clearNotice();
    notice = true;
    term.write(text);
  });

  return {
    start,
    onData(data) {
      if (state === 'closed') start();
      else if (early !== null) early += data;
      else machine.type(id, data);
    },
    onOutput(bytes) {
      clearNotice();
      return new Promise((resolve) => term.write(bytes, resolve));
    },
    onEnd({ why }) {
      state = 'closed';
      running = null;
      onBusy(false);
      writeOutput(`\n[${why ?? 'this shell ended; press a key for a new one'}]\n`);
      if (why) start();
    },
    writeOutput,
    runLine(command) {
      queued.push(command);
      sendNext();
    },
    paste: (text) => term.paste(text),
    whenIdle: () => (state === 'prompt' && !queued.length ? Promise.resolve() : new Promise((resolve) => waiting.add(resolve))),
    timings: () => timings.map((entry) => ({ ...entry })),
    state: () => ({ line: state === 'prompt' ? typed() : '', prompt: state, queued: queued.length }),
    resize: (cols, rows) => machine.resize(id, cols, rows),
    close: () => machine.closeTerminal(id),
  };
};
