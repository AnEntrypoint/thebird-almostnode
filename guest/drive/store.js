import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const openStore = (file) => {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; CREATE TABLE IF NOT EXISTS facts (kind TEXT, key TEXT, value TEXT NOT NULL, PRIMARY KEY (kind, key)) STRICT, WITHOUT ROWID');
  const put = db.prepare('INSERT OR REPLACE INTO facts VALUES (?, ?, ?)');
  const drop = db.prepare('DELETE FROM facts WHERE kind = ? AND key = ?');
  const read = db.prepare('SELECT key, value FROM facts WHERE kind = ?');

  const map = (kind) => {
    const held = new Map(read.all(kind).map(({ key, value }) => [key, JSON.parse(value)]));
    return {
      get: (key) => held.get(key),
      has: (key) => held.has(key),
      values: () => held.values(),
      get size() { return held.size; },
      set(key, value) {
        held.set(key, value);
        put.run(kind, key, JSON.stringify(value));
        return value;
      },
      delete(key) {
        held.delete(key);
        drop.run(kind, key);
      },
      clear() {
        for (const key of [...held.keys()]) this.delete(key);
      },
    };
  };

  const together = (work) => {
    db.exec('BEGIN');
    try {
      return work();
    } finally {
      db.exec('COMMIT');
    }
  };

  return { items: map('item'), settings: map('setting'), together, close: () => db.close() };
};
