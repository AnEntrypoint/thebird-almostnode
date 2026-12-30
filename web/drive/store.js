const KINDS = ['item', 'setting', 'sending', 'buried'];
const LEAST_REWRITE = 1024 ** 2;

export const openStore = ({ journal, durable = () => {}, unwritten = () => false, log = console.error }) => {
  const maps = Object.fromEntries(KINDS.map((kind) => [kind, new Map()]));
  for (const line of journal.read().split('\n')) {
    let changes;
    try {
      changes = JSON.parse(line);
    } catch {
      continue;
    }
    for (const [kind, key, ...value] of changes) {
      if (value.length) maps[kind].set(key, value[0]);
      else maps[kind].delete(key);
    }
  }

  const unsaved = new Map();
  let deep = 0;
  let queued = 0;
  let tail = Promise.resolve();
  let backlog = '';
  let failing = false;
  let size = 0;
  let limit = LEAST_REWRITE;

  const failed = (error) => {
    if (!failing) log(`what is known about Google Drive could not be written: ${error.message}`);
    failing = true;
  };

  const rewrite = () => {
    const all = KINDS.flatMap((kind) => [...maps[kind]].map(([key, value]) => [kind, key, value]));
    const line = `${JSON.stringify(all)}\n`;
    journal.rewrite(line);
    size = line.length;
    limit = Math.max(LEAST_REWRITE, size * 4);
  };

  const append = (line) => {
    try {
      journal.append(line);
      failing = false;
      size += line.length;
      if (size > limit && queued <= 1 && !unwritten()) rewrite();
    } catch (error) {
      failed(error);
    }
  };

  const write = (line) => {
    if (!queued && !backlog && !unwritten()) return append(line);
    backlog += line;
    queued += 1;
    tail = tail.then(async () => {
      const ready = backlog;
      await durable();
      if (ready) append(ready);
      backlog = backlog.slice(ready.length);
    }).catch(failed).finally(() => (queued -= 1));
    return undefined;
  };

  const save = () => {
    if (deep || unsaved.size === 0) return;
    const changes = [...unsaved.values()].map(([kind, key]) => (maps[kind].has(key) ? [kind, key, maps[kind].get(key)] : [kind, key]));
    unsaved.clear();
    write(`${JSON.stringify(changes)}\n`);
  };

  const together = (work) => {
    deep += 1;
    try {
      return work();
    } finally {
      deep -= 1;
      save();
    }
  };

  const map = (kind) => {
    const held = maps[kind];
    const changed = (key) => {
      unsaved.set(`${kind} ${key}`, [kind, key]);
      save();
    };
    return {
      get: (key) => held.get(key),
      has: (key) => held.has(key),
      values: () => held.values(),
      entries: () => held.entries(),
      get size() { return held.size; },
      set(key, value) {
        held.set(key, value);
        changed(key);
        return value;
      },
      delete(key) {
        if (held.delete(key)) changed(key);
      },
      clear() {
        together(() => [...held.keys()].forEach(this.delete));
      },
    };
  };

  rewrite();
  return {
    items: map('item'),
    settings: map('setting'),
    sending: map('sending'),
    buried: map('buried'),
    together,
    save,
    durable: () => tail,
    async close() {
      await tail;
      journal.close();
    },
  };
};

const SLOTS = ['a', 'b'];
const BUSY_TRIES = 50;

const openSlot = async (directory, name) => {
  const file = await directory.getFileHandle(name, { create: true });
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await file.createSyncAccessHandle();
    } catch (error) {
      if (error.name !== 'NoModificationAllowedError' || attempt === BUSY_TRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
};

export const openJournal = async (directory) => {
  const slots = [];
  for (const name of SLOTS) slots.push(await openSlot(directory, name));
  const encoder = new TextEncoder();
  const heldIn = (slot) => {
    const bytes = new Uint8Array(slot.getSize());
    slot.read(bytes, { at: 0 });
    const [, generation, text] = /^#(\d+)\n([^]*?\n[^]*)$/.exec(new TextDecoder().decode(bytes)) ?? [];
    return { slot, generation: Number(generation ?? 0), text: text ?? '' };
  };
  let [current, spare] = slots.map(heldIn).sort((a, b) => b.generation - a.generation);
  const write = (slot, text, at) => {
    slot.write(encoder.encode(text), { at });
    slot.flush();
  };
  return {
    read: () => current.text,
    append: (text) => write(current.slot, text, current.slot.getSize()),
    rewrite(text) {
      spare.slot.truncate(0);
      write(spare.slot, `#${current.generation + 1}\n${text}`, 0);
      const made = { slot: spare.slot, generation: current.generation + 1, text };
      spare = current;
      current = made;
      spare.slot.truncate(0);
    },
    close: () => slots.forEach((slot) => slot.close()),
  };
};
