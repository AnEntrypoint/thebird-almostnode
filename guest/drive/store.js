import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const openStore = (file, log = console.error) => {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; CREATE TABLE IF NOT EXISTS facts (kind TEXT, key TEXT, value TEXT NOT NULL, PRIMARY KEY (kind, key)) STRICT, WITHOUT ROWID');
  const put = db.prepare('INSERT OR REPLACE INTO facts VALUES (?, ?, ?)');
  const drop = db.prepare('DELETE FROM facts WHERE kind = ? AND key = ?');
  const read = db.prepare('SELECT key, value FROM facts WHERE kind = ?');
  const unsaved = new Map();
  let deep = 0;
  let failing = false;

  const save = () => {
    if (deep || unsaved.size === 0) return;
    try {
      db.exec('BEGIN');
      for (const [kind, key, held] of unsaved.values()) if (held.has(key)) put.run(kind, key, JSON.stringify(held.get(key)));
      else drop.run(kind, key);
      db.exec('COMMIT');
      unsaved.clear();
      failing = false;
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK');
      if (!failing) log(`what is known about Google Drive could not be written: ${error.message}`);
      failing = true;
    }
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
    const held = new Map(read.all(kind).map(({ key, value }) => [key, JSON.parse(value)]));
    const changed = (key) => {
      unsaved.set(`${kind} ${key}`, [kind, key, held]);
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

  return { items: map('item'), settings: map('setting'), sending: map('sending'), buried: map('buried'), together, save, close: () => db.close() };
};
