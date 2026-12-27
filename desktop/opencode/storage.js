import sqlite3InitModule from '@sqlite.org/sqlite-wasm';

const BUSY = 'opencode already runs for this sandbox in another tab; close it there first';
const AGAIN_MS = 200;
const TRIES = 10;

export const openStorage = async (wasmUrl, directory) => {
  globalThis.sqlite3ApiConfig = { warn: () => {}, disable: { vfs: { opfs: true, 'opfs-vfs': true, 'opfs-wl': true, kvvfs: true } } };
  const sqlite3 = await sqlite3InitModule({ locateFile: () => wasmUrl, print: () => {}, printErr: (text) => console.warn(text) });
  const install = async (tries) => sqlite3.installOpfsSAHPoolVfs({ name: 'opencode', directory, initialCapacity: 8, verbosity: 0, forceReinitIfPreviouslyFailed: true }).catch(async (error) => {
    if (error.name !== 'NoModificationAllowedError') throw error;
    if (!tries) throw new Error(BUSY);
    await new Promise((resolve) => setTimeout(resolve, AGAIN_MS));
    return install(tries - 1);
  });
  const pool = await install(TRIES);
  const db = new pool.OpfsSAHPoolDb('/opencode.db');
  db.exec('PRAGMA locking_mode = EXCLUSIVE; PRAGMA journal_mode = TRUNCATE; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON');

  const exec = (query, ...params) => {
    const columnNames = [];
    const rows = [];
    db.exec({ sql: query, bind: params.length ? params.map((value) => (value === undefined ? null : value instanceof ArrayBuffer ? new Uint8Array(value) : value)) : undefined, rowMode: 'array', columnNames, resultRows: rows });
    return { columnNames, raw: () => rows.values(), toArray: () => rows.map((row) => Object.fromEntries(columnNames.map((name, at) => [name, row[at]]))) };
  };

  return {
    sql: { exec },
    async transaction(closure) {
      db.exec('BEGIN IMMEDIATE');
      let rolled = false;
      try {
        const result = await closure({ rollback: () => (rolled = true) });
        db.exec(rolled ? 'ROLLBACK' : 'COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    transactionSync(closure) {
      db.exec('BEGIN IMMEDIATE');
      try {
        const result = closure();
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    setAlarm: async () => {},
    deleteAlarm: async () => {},
  };
};
