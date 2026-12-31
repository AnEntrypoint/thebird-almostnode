import { Exception, TypeError, Dict, cls, takeKw, toTuple } from './core.js';
import * as os from './os.js';
import { fs } from './vfs.js';

export const Error = cls(class Error extends Exception {});
export const DatabaseError = cls(class DatabaseError extends Error {});
export const OperationalError = cls(class OperationalError extends DatabaseError {});
export const IntegrityError = cls(class IntegrityError extends DatabaseError {});
export const ProgrammingError = cls(class ProgrammingError extends DatabaseError {});
export const InterfaceError = cls(class InterfaceError extends Error {});
export const DataError = cls(class DataError extends DatabaseError {});
export const InternalError = cls(class InternalError extends DatabaseError {});

let engine = null;
export const load = async (wasmBinary) => {
  if (engine) return;
  const { initSqlJs } = await import('../../vendor/sqlite/sqlite.js');
  const bytes = wasmBinary ?? new Uint8Array(await (await fetch(new URL('../../vendor/sqlite/sql-wasm.wasm', import.meta.url))).arrayBuffer());
  engine = await initSqlJs({ wasmBinary: bytes });
};

const CODES = [
  [[2, 12], InternalError],
  [[1, 3, 4, 5, 6, 8, 9, 10, 13, 14, 15, 16, 17], OperationalError],
  [[18], DataError],
  [[19, 20], IntegrityError],
  [[21, 25], InterfaceError],
];
const wrap = (error) => {
  const message = String(error.message ?? error);
  if (error.errcode === undefined) return new OperationalError(message);
  const found = CODES.find(([codes]) => codes.includes(error.errcode & 0xff));
  const raised = new (found?.[1] ?? DatabaseError)(message);
  raised.sqlite_errorcode = error.errcode;
  return raised;
};
const bind = (value) => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number' || typeof value === 'string' || value instanceof Uint8Array) return value;
  if (value instanceof String) return String(value);
  throw new ProgrammingError(`Error binding parameter - probably unsupported type.`);
};
const parameters = (values) => {
  if (values instanceof Dict) return Object.fromEntries(values.items().flatMap(([k, v]) => [[`:${k}`, bind(v)], [`@${k}`, bind(v)], [`$${k}`, bind(v)]]));
  return [...values].map(bind);
};

class Cursor {
  constructor(connection) {
    this.connection = connection;
    this.rows = [];
    this.position = 0;
    this.lastrowid = null;
    this.rowcount = -1;
    this.description = null;
    this.row_factory = connection.row_factory;
  }
  made(row) {
    return this.row_factory === null ? row : this.row_factory(this, row);
  }
  execute(sql, values = []) {
    this.connection.run(this, sql, values);
    return this;
  }
  executemany(sql, all) {
    let changed = 0;
    for (const values of all) {
      this.connection.run(this, sql, values);
      changed += Math.max(0, this.rowcount);
    }
    this.rowcount = changed;
    return this;
  }
  fetchone() {
    return this.position < this.rows.length ? this.made(this.rows[this.position++]) : null;
  }
  fetchmany(n = 1) {
    const out = this.rows.slice(this.position, this.position + n);
    this.position += out.length;
    return out.map((row) => this.made(row));
  }
  fetchall() {
    const out = this.rows.slice(this.position);
    this.position = this.rows.length;
    return out.map((row) => this.made(row));
  }
  close() {
    this.rows = [];
  }
  *[Symbol.iterator]() {
    while (this.position < this.rows.length) yield this.made(this.rows[this.position++]);
  }
}

class Connection {
  constructor(path, readonly) {
    if (!engine) throw new OperationalError('sqlite is not loaded');
    this.path = path;
    this.readonly = readonly;
    this.in_transaction = false;
    this.dirty = false;
    this.closed = false;
    this.row_factory = null;
    if (path === ':memory:') this.db = new engine.Database();
    else {
      const exists = os.path.exists(path);
      if (!exists && readonly) throw new OperationalError('unable to open database file');
      if (!exists) fs.write(os.resolved(path), new Uint8Array(0));
      this.db = new engine.Database(fs.read(os.resolved(path)).slice());
    }
  }
  live() {
    if (this.closed) throw new ProgrammingError('Cannot operate on a closed database.');
  }
  persist() {
    if (this.path === ':memory:' || this.readonly || !this.dirty || this.in_transaction) return;
    fs.write(os.resolved(this.path), this.db.export());
    this.dirty = false;
  }
  run(cursor, sql, values) {
    this.live();
    const writes = /^\s*(insert|update|delete|replace)\b/i.test(sql);
    const reads = /^\s*(select|pragma|explain|with)\b/i.test(sql);
    if (writes && this.readonly) throw new OperationalError('attempt to write a readonly database');
    let statement;
    try {
      if (writes && !this.in_transaction) {
        this.db.run('BEGIN');
        this.in_transaction = true;
      }
      statement = this.db.prepare(sql);
      statement.bind(parameters(values));
      const rows = [];
      while (statement.step()) rows.push(toTuple(statement.get()));
      cursor.rows = rows;
      cursor.position = 0;
      cursor.description = statement.getColumnNames().map((name) => toTuple([name, null, null, null, null, null, null]));
      cursor.rowcount = writes ? this.db.getRowsModified() : -1;
      if (/^\s*(insert|replace)\b/i.test(sql)) cursor.lastrowid = this.db.exec('SELECT last_insert_rowid()')[0].values[0][0];
    } catch (error) {
      throw wrap(error);
    } finally {
      statement?.free();
    }
    if (!reads) this.dirty = true;
    this.persist();
  }
  cursor() {
    return new Cursor(this);
  }
  execute(sql, values = []) {
    return new Cursor(this).execute(sql, values);
  }
  executemany(sql, all) {
    return new Cursor(this).executemany(sql, all);
  }
  executescript(script) {
    this.live();
    this.commit();
    try {
      this.db.exec(script);
    } catch (error) {
      throw wrap(error);
    }
    this.dirty = true;
    this.persist();
    return new Cursor(this);
  }
  commit() {
    this.live();
    if (this.in_transaction) {
      this.db.run('COMMIT');
      this.in_transaction = false;
    }
    this.persist();
  }
  rollback() {
    this.live();
    if (this.in_transaction) {
      this.db.run('ROLLBACK');
      this.in_transaction = false;
    }
  }
  close() {
    if (this.closed) return;
    this.rollback();
    this.persist();
    this.db.close();
    this.closed = true;
  }
  __enter__() {
    return this;
  }
  __exit__(type) {
    if (type === null || type === undefined) this.commit();
    else this.rollback();
    return false;
  }
}

export const connect = (database, ...args) => {
  const named = takeKw(args) ?? {};
  let path = typeof database === 'string' ? database : os.fspath(database);
  let readonly = false;
  if (named.uri && path.startsWith('file:')) {
    const url = new URL(path);
    readonly = url.searchParams.get('mode') === 'ro';
    path = decodeURIComponent(url.pathname);
  }
  if (typeof path !== 'string') throw new TypeError('expected str, bytes or os.PathLike object');
  return new Connection(path, readonly);
};
