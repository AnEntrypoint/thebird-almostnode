import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as sqlite3 from "../../py/sqlite3.js";
import * as time from "../../py/time.js";
import { Callable, Sequence } from "../../py/typing.js";
import { Path } from "../../py/pathlib.js";
import { redact_value } from "../redact.js";
import { scrub as scrub_typed } from "../typed_text.js";
import { make_private_dir } from "../../override/private_dir.js";
export const __name__ = "freefall.tasks";
export let SCHEMA, Task, TaskStore;
SCHEMA = "\nCREATE TABLE IF NOT EXISTS tasks (\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n  title TEXT NOT NULL,\n  status TEXT NOT NULL CHECK (status IN ('active','queued','done')),\n  created REAL NOT NULL,\n  updated REAL NOT NULL\n);\nCREATE TABLE IF NOT EXISTS notes (\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n  task_id INTEGER,\n  text TEXT NOT NULL,\n  created REAL NOT NULL\n);\nCREATE TABLE IF NOT EXISTS history (\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n  task_id INTEGER,\n  session TEXT,\n  kind TEXT NOT NULL,\n  text TEXT NOT NULL,\n  created REAL NOT NULL\n);\n";
Task = $.cls(class Task extends $.PyObject {
});
$.dataclass(Task, [["id"], ["title"], ["status"]], {});
Task.__module__ = "freefall.tasks";
TaskStore = $.cls(class TaskStore extends $.PyObject {
  __init__(path, session, next_id) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [path, session, next_id] = $.bindKw(arguments, ["path", "session", "next_id"]);
    if (path === undefined) path = ":memory:";
    if (session === undefined) session = "";
    if (next_id === undefined) next_id = null;
    const self = this;
    let in_memory;
    in_memory = $.eq($.str(path), ":memory:");
    if (!$.t(in_memory)) {
      make_private_dir(Path(path).parent);
    }
    self.db = sqlite3.connect($.str(path));
    self.db.executescript(SCHEMA);
    self.session = session;
    self.next_id = next_id;
    self.on_disk = !$.t(in_memory);
    self._raw_notes = $.dictOf();
    if ($.t(in_memory)) {
      self.db.execute("CREATE INDEX notes_by_task ON notes(task_id)");
    }
  }
  close() {
    const self = this;
    $.close(self.db);
  }
  _row(r) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [r] = $.bindKw(arguments, ["r"]);
    const self = this;
    return Task($.getitem(r, 0), $.getitem(r, 1), $.getitem(r, 2));
  }
  add(title, activate) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [title, activate] = $.bindKw(arguments, ["title", "activate"]);
    if (activate === undefined) activate = false;
    const self = this;
    let now, new_id, status, cur, $t1, $t2, $t3;
    title = redact_value(title);
    now = time.time();
    new_id = ($.t(self.next_id) ? self.next_id() : null);
    status = "queued";
    $t1 = self.db;
    $.enter($t1);
    $t2 = true;
    try {
      if (($.t(activate) || (self.active() == null))) {
        self._deactivate();
        status = "active";
      }
      cur = self.db.execute("INSERT INTO tasks (id, title, status, created, updated) VALUES (?,?,?,?,?)", $.tup(new_id, title, status, now, now));
      self._write_history("task_add", title, cur.lastrowid);
    } catch ($e3) {
      $t2 = false;
      if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
    } finally {
      if ($t2) $t1.__exit__(null, null, null);
    }
    return Task(cur.lastrowid, title, status);
  }
  _deactivate() {
    const self = this;
    self.db.execute("UPDATE tasks SET status='queued', updated=? WHERE status='active'", $.tup(time.time()));
  }
  activate(task_id) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task_id] = $.bindKw(arguments, ["task_id"]);
    const self = this;
    let $t1, $t2, $t3;
    if ((self.get(task_id) == null)) {
      return null;
    }
    $t1 = self.db;
    $.enter($t1);
    $t2 = true;
    try {
      self._deactivate();
      self.db.execute("UPDATE tasks SET status='active', updated=? WHERE id=?", $.tup(time.time(), task_id));
      self._write_history("task_activate", "", task_id);
    } catch ($e3) {
      $t2 = false;
      if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
    } finally {
      if ($t2) $t1.__exit__(null, null, null);
    }
    return self.get(task_id);
  }
  done(...$args) {
    let [task_id, reason] = $.params($args, ["task_id"], false, ["reason"], false);
    if (reason === undefined) reason = "";
    const self = this;
    let kind, text, $t1, $t2, $t3;
    if ((self.get(task_id) == null)) {
      return null;
    }
    $t1 = self.db;
    $.enter($t1);
    $t2 = true;
    try {
      self.db.execute("UPDATE tasks SET status='done', updated=? WHERE id=?", $.tup(time.time(), task_id));
      [kind, text] = $.unpack(($.t(reason) ? $.tup("task_closed", reason) : $.tup("task_done", "")), 2);
      self._write_history(kind, text, task_id);
    } catch ($e3) {
      $t2 = false;
      if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
    } finally {
      if ($t2) $t1.__exit__(null, null, null);
    }
    return self.get(task_id);
  }
  get(task_id) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task_id] = $.bindKw(arguments, ["task_id"]);
    const self = this;
    let r;
    r = self.db.execute("SELECT id, title, status FROM tasks WHERE id=?", $.tup(task_id)).fetchone();
    return ($.t(r) ? self._row(r) : null);
  }
  active() {
    const self = this;
    let r;
    r = self.db.execute("SELECT id, title, status FROM tasks WHERE status='active' ORDER BY updated DESC").fetchone();
    return ($.t(r) ? self._row(r) : null);
  }
  list(status) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [status] = $.bindKw(arguments, ["status"]);
    if (status === undefined) status = null;
    const self = this;
    let rows;
    if ($.t(status)) {
      rows = self.db.execute("SELECT id, title, status FROM tasks WHERE status=? ORDER BY id", $.tup(status));
    } else {
      rows = self.db.execute("SELECT id, title, status FROM tasks ORDER BY id");
    }
    return (() => { const $r = []; for (const r of $.iter(rows)) { $r.push(self._row(r)); } return $r; })();
  }
  unfinished(title) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [title] = $.bindKw(arguments, ["title"]);
    const self = this;
    let rows;
    rows = self.db.execute("SELECT id, title, status FROM tasks WHERE title=? AND status!='done' ORDER BY id", $.tup(title));
    return (() => { const $r = []; for (const r of $.iter(rows)) { $r.push(self._row(r)); } return $r; })();
  }
  recent(limit) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [limit] = $.bindKw(arguments, ["limit"]);
    const self = this;
    let rows;
    rows = self.db.execute("SELECT id, title, status FROM tasks ORDER BY id DESC LIMIT ?", $.tup(limit));
    return $.slice((() => { const $r = []; for (const r of $.iter(rows)) { $r.push(self._row(r)); } return $r; })(), null, null, -1);
  }
  note_targets_since(note_id) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [note_id] = $.bindKw(arguments, ["note_id"]);
    const self = this;
    return self.db.execute("SELECT id, task_id FROM notes WHERE id > ? ORDER BY id", $.tup(note_id)).fetchall();
  }
  note(text, task_id) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, task_id] = $.bindKw(arguments, ["text", "task_id"]);
    if (task_id === undefined) task_id = null;
    const self = this;
    let a;
    text = redact_value(text);
    if ((task_id == null)) {
      a = self.active();
      task_id = ($.t(a) ? a.id : null);
    }
    self.note_for(task_id, text);
  }
  note_for(task_id, text) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task_id, text] = $.bindKw(arguments, ["task_id", "text"]);
    const self = this;
    let stored, cur;
    stored = ($.t(self.on_disk) ? scrub_typed(text) : text);
    cur = self.db.execute("INSERT INTO notes (task_id, text, created) VALUES (?,?,?)", $.tup(task_id, stored, time.time()));
    if (!$.eq(stored, text)) {
      $.setitem(self._raw_notes, cur.lastrowid, text);
    }
    self.db.commit();
  }
  notes(task_id, limit) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task_id, limit] = $.bindKw(arguments, ["task_id", "limit"]);
    if (task_id === undefined) task_id = null;
    if (limit === undefined) limit = 10;
    const self = this;
    let rows;
    if ((task_id == null)) {
      rows = self.db.execute("SELECT id, text FROM notes ORDER BY id DESC LIMIT ?", $.tup(limit));
    } else {
      rows = self.db.execute("SELECT id, text FROM notes WHERE task_id=? ORDER BY id DESC LIMIT ?", $.tup(task_id, limit));
    }
    return $.slice((() => { const $r = []; for (const r of $.iter(rows)) { $r.push(self._raw_notes.get($.getitem(r, 0), $.getitem(r, 1))); } return $r; })(), null, null, -1);
  }
  log(kind, text, task_id) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [kind, text, task_id] = $.bindKw(arguments, ["kind", "text", "task_id"]);
    if (task_id === undefined) task_id = null;
    const self = this;
    let $t1, $t2, $t3;
    $t1 = self.db;
    $.enter($t1);
    $t2 = true;
    try {
      self._write_history(kind, text, task_id);
    } catch ($e3) {
      $t2 = false;
      if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
    } finally {
      if ($t2) $t1.__exit__(null, null, null);
    }
  }
  _write_history(kind, text, task_id) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [kind, text, task_id] = $.bindKw(arguments, ["kind", "text", "task_id"]);
    const self = this;
    text = redact_value(text);
    self.db.execute("INSERT INTO history (task_id, session, kind, text, created) VALUES (?,?,?,?,?)", $.tup(task_id, self.session, kind, text, time.time()));
  }
  summary() {
    const self = this;
    let rows, $t1;
    rows = self.db.execute("SELECT id, title, status FROM tasks WHERE status!='done' ORDER BY id");
    return ($.t($t1 = $m.join("\n", (function* ($first) { for (const [task_id, title, status] of $.iter($first)) { yield ("#" + $.fmt(task_id) + " [" + $.fmt(status) + "] " + $.fmt(title)); } })($.iter(rows)))) ? $t1 : "none");
  }
});
TaskStore.__module__ = "freefall.tasks";
export const $set = (name, value) => {
  switch (name) {
    case "SCHEMA": SCHEMA = value; break;
    case "Task": Task = value; break;
    case "TaskStore": TaskStore = value; break;
    default: throw new $.AttributeError(name);
  }
};
