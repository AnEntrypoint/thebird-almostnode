const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6\u{1f300}-\u{1faff}\u{20000}-\u{3fffd}]/u;
const width = (text) => [...text].reduce((size, each) => size + (WIDE.test(each) ? 2 : 1), 0);
const KEYS = { '[A': 'up', '[B': 'down', '[C': 'right', '[D': 'left', '[H': 'home', '[F': 'end', OH: 'home', OF: 'end', '[1~': 'home', '[4~': 'end', '[3~': 'delete', '[200~': 'paste', '[201~': 'pasted' };
const SEQUENCE = /^\u001b(\[[0-9;?]*[ -/]*[@-~]|O[@-~])/;

export const createInput = (read, raw) => {
  const decoder = new TextDecoder();
  const queue = [];
  let pending = '';
  let reading;
  let ended = false;
  let listener;

  const emit = (key) => {
    if (!listener?.(key)) queue.push(key);
  };
  const split = () => {
    while (pending) {
      if (!raw) {
        const at = pending.indexOf('\n');
        if (at < 0 && !ended) return;
        emit({ line: at < 0 ? pending : pending.slice(0, at).replace(/\r$/, '') });
        pending = at < 0 ? '' : pending.slice(at + 1);
        continue;
      }
      if (pending[0] === '\u001b') {
        const found = SEQUENCE.exec(pending);
        if (found) {
          emit({ name: KEYS[found[1]] ?? 'unknown' });
          pending = pending.slice(found[0].length);
          continue;
        }
        emit({ name: 'escape' });
        pending = pending.slice(1);
        continue;
      }
      const [char] = pending;
      pending = pending.slice(char.length);
      emit({ char });
    }
  };
  const pull = () => (reading ??= read().then((chunk) => {
    reading = undefined;
    if (chunk === null) ended = true;
    else pending += decoder.decode(chunk, { stream: true });
    split();
  }));
  const next = async () => {
    for (;;) {
      if (queue.length) return queue.shift();
      if (ended) return null;
      await pull();
    }
  };

  return {
    next,
    watch(handler) {
      let watching = true;
      listener = handler;
      void (async () => {
        while (watching && !ended) await pull();
      })();
      return () => {
        watching = false;
        listener = undefined;
      };
    },
    async rest() {
      let text = '';
      for (let key = await next(); key; key = await next()) text += `${key.line ?? key.char ?? ''}\n`;
      return text.replace(/\n$/, '');
    },
  };
};

export const createPrompt = ({ input, write, raw, cols, waiting }) => {
  const history = [];

  const read = async (label, { secret = false } = {}) => {
    if (!raw) {
      write(label);
      const key = await input.next();
      return key ? key.line : null;
    }
    let text = [];
    let at = 0;
    let row = 0;
    let past = history.length;
    let pasting = false;
    const shown = (part) => (secret ? '*'.repeat(part.length) : part.join('').replaceAll('\n', '⏎'));
    const draw = () => {
      const columns = Math.max(cols, 20);
      const before = width(label) + width(shown(text.slice(0, at)));
      const whole = width(label) + width(shown(text));
      write(`${row ? `\u001b[${row}A` : ''}\r\u001b[J${label}${shown(text)}`);
      if (whole > 0 && whole % columns === 0) write('\n');
      const end = Math.floor(whole / columns);
      row = Math.floor(before / columns);
      write(`${end - row > 0 ? `\u001b[${end - row}A` : ''}\r${before % columns ? `\u001b[${before % columns}C` : ''}`);
    };
    const finish = (value) => {
      at = text.length;
      draw();
      write('\n\u001b[?2004l');
      return value;
    };
    write('\u001b[?2004h');
    draw();
    for (;;) {
      const key = await input.next();
      if (!key) return finish(null);
      const { char, name } = key;
      if (name === 'paste') pasting = true;
      else if (name === 'pasted') pasting = false;
      else if (pasting && char) text.splice(at++, 0, char === '\r' ? '\n' : char);
      else if (char === '\r' || char === '\n') {
        const value = text.join('');
        if (value.trim() && !secret && history.at(-1) !== value) history.push(value);
        return finish(value);
      } else if (char === '\u0003') {
        if (!text.length) return finish(undefined);
        text = [];
        at = 0;
      } else if (char === '\u0004') {
        if (!text.length) return finish(null);
        text.splice(at, 1);
      } else if (char === '\u007f' || char === '\b') {
        if (at) text.splice(--at, 1);
      } else if (name === 'delete') text.splice(at, 1);
      else if (char === '\u0015') {
        text.splice(0, at);
        at = 0;
      } else if (char === '\u000b') text.splice(at);
      else if (char === '\u0017') {
        const cut = text.slice(0, at).join('').replace(/\S+\s*$/, '');
        text.splice(0, at, ...cut);
        at = [...cut].length;
      } else if (char === '\u0001' || name === 'home') at = 0;
      else if (char === '\u0005' || name === 'end') at = text.length;
      else if (name === 'left') at = Math.max(0, at - 1);
      else if (name === 'right') at = Math.min(text.length, at + 1);
      else if (name === 'up' || name === 'down') {
        past = Math.max(0, Math.min(history.length, past + (name === 'up' ? -1 : 1)));
        text = [...(history[past] ?? '')];
        at = text.length;
      } else if (char && char >= ' ') text.splice(at++, 0, char);
      else continue;
      draw();
    }
  };

  const ask = async (label, options) => {
    waiting(true);
    try {
      return await read(label, options);
    } finally {
      waiting(false);
    }
  };

  return { ask };
};
