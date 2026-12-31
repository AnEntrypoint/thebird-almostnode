import * as $ from "../py/rt.js";
import * as $m from "../py/methods.js";
import * as json from "../py/json.js";
import * as ntpath from "../py/ntpath.js";
import * as os from "../py/os.js";
import * as tempfile from "../py/tempfile.js";
import * as time from "../py/time.js";
import * as fcntl$import from "../py/fcntl.js";
import { contextmanager } from "../py/contextlib.js";
import { Path } from "../py/pathlib.js";
import { make_private_dir } from "../override/private_dir.js";
export const __name__ = "freefall.app_notes";
export let fcntl, msvcrt, LOCK_WAIT_S, SHARING_RETRY_S, FILE_NAME, MAX_APPS, MAX_LINES, MAX_CHARS, MAX_APP_NAME, AppNotesError, AppNotes, $t1, $t2;
try {
  fcntl = fcntl$import;
} catch ($e1) {
  const $e = $.exc($e1);
  if ($.isinstance($e, $.ImportError)) {
    fcntl = null;
  } else {
    throw $e1;
  }
}
try {
  throw new $.ModuleNotFoundError("No module named 'msvcrt'");
} catch ($e2) {
  const $e = $.exc($e2);
  if ($.isinstance($e, $.ImportError)) {
    msvcrt = null;
  } else {
    throw $e2;
  }
}
LOCK_WAIT_S = 10.0;
SHARING_RETRY_S = $.tup(0.001, 0.004, 0.016, 0.032, 0.064);
FILE_NAME = "app-notes.json";
MAX_APPS = 10;
MAX_LINES = 5;
MAX_CHARS = 200;
MAX_APP_NAME = 256;
export function _lock_windows(fd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [fd] = $.bindKw(arguments, ["fd"]);
  let deadline, $t1;
  deadline = $.add(time.monotonic(), LOCK_WAIT_S);
  while (true) {
    os.lseek(fd, 0, os.SEEK_SET);
    try {
      msvcrt.locking(fd, msvcrt.LK_NBLCK, 1);
      return null;
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.OSError)) {
        if ($.ge(time.monotonic(), deadline)) {
          throw $.thrown(AppNotesError("another program kept the per-app notes locked; try again"), null);
        }
        time.sleep(0.01);
      } else {
        throw $e1;
      }
    }
  }
}
export function _while_shared(op) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [op] = $.bindKw(arguments, ["op"]);
  let delay, exc, $t1;
  for (delay of $.iter(SHARING_RETRY_S)) {
    try {
      return op();
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.PermissionError)) {
        exc = $e;
        if (!$.in_($.getattr(exc, "winerror", null), $.tup(5, 32))) {
          throw $e;
        }
        time.sleep(delay);
      } else {
        throw $e1;
      }
    }
  }
  return op();
}
AppNotesError = $.cls(class AppNotesError extends $.ValueError {
});
AppNotesError.__module__ = "freefall.app_notes";
export function app_key(name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name] = $.bindKw(arguments, ["name"]);
  let key, suffix;
  key = $m.strip(name);
  for (suffix of $.iter($.tup(".app", ".exe"))) {
    if ($.eq($m.lower($.slice(key, $.neg($.len(suffix)))), suffix)) {
      key = $.slice(key, null, $.neg($.len(suffix)));
    }
  }
  return $m.lower($m.strip(key));
}
export function shown_name_hint(app, running) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [app, running] = $.bindKw(arguments, ["app", "running"]);
  let key, bundle, shown;
  key = app_key(app);
  for ([bundle, shown] of $.iter(running)) {
    if (($.t(key) && $.eq(app_key(bundle), key) && !$.eq(app_key(shown), key))) {
      return shown;
    }
  }
  return null;
}
export function _check_app(name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name] = $.bindKw(arguments, ["name"]);
  if ((!$.isinstance(name, $.str) || !$.t(app_key(name)))) {
    throw AppNotesError("app name is empty");
  }
  name = $m.strip(name);
  if (($.gt($.len(name), MAX_APP_NAME) || !$m.isprintable(name))) {
    throw AppNotesError(("app name must be printable and at most " + $.fmt(MAX_APP_NAME) + " characters"));
  }
  return name;
}
export function _check_line(line) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [line] = $.bindKw(arguments, ["line"]);
  if ((!$.isinstance(line, $.str) || !$.t($m.strip(line)))) {
    throw AppNotesError("note is empty");
  }
  line = $m.strip(line);
  if (!$m.isprintable(line)) {
    throw AppNotesError("a note is one line of plain text");
  }
  if ($.gt($.len(line), MAX_CHARS)) {
    throw AppNotesError(("a note is at most " + $.fmt(MAX_CHARS) + " characters"));
  }
  return line;
}
AppNotes = $.cls(class AppNotes extends $.PyObject {
  __init__(path) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [path] = $.bindKw(arguments, ["path"]);
    const self = this;
    self.path = Path(path).expanduser();
  }
  in_data_dir(data_dir) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [data_dir] = $.bindKw(arguments, ["data_dir"]);
    const cls = this.__class__ ?? this;
    return cls($.truediv(Path(data_dir).expanduser(), FILE_NAME));
  }
  _read() {
    const self = this;
    let raw, exc, apps, version, out, name, lines, kept, line, $t1, $t2, $t3;
    try {
      raw = json.loads(self.path.read_text($.kw({ encoding: "utf-8-sig" })));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.FileNotFoundError)) {
        return $.dictOf();
      } else if ($.isinstance($e, $.OSError) || $.isinstance($e, $.ValueError)) {
        exc = $e;
        throw $.thrown(AppNotesError(("cannot read " + $.fmt(self.path) + ": " + $.fmt(exc))), exc);
      } else {
        throw $e1;
      }
    }
    apps = ($.isinstance(raw, $.dict) ? raw.get("apps") : null);
    if (!$.isinstance(apps, $.dict)) {
      throw AppNotesError(("cannot read " + $.fmt(self.path) + ": no apps table"));
    }
    version = raw.get("version", 1);
    if ((($.type(version) !== $.int) || !$.eq(version, 1))) {
      throw AppNotesError(("cannot read " + $.fmt(self.path) + ": unsupported app-notes version"));
    }
    out = $.dictOf();
    for ([name, lines] of $.iter(apps.items())) {
      if (($.ge($.len(out), MAX_APPS) || !$.isinstance(lines, $.list))) {
        continue;
      }
      try {
        name = _check_app(name);
      } catch ($e2) {
        const $e = $.exc($e2);
        if ($.isinstance($e, AppNotesError)) {
          continue;
        } else {
          throw $e2;
        }
      }
      kept = [];
      for (line of $.iter(lines)) {
        try {
          $m.append(kept, _check_line(line));
        } catch ($e3) {
          const $e = $.exc($e3);
          if ($.isinstance($e, AppNotesError)) {
            continue;
          } else {
            throw $e3;
          }
        }
      }
      if ($.t(kept)) {
        $.setitem(out, name, $.slice(kept, null, MAX_LINES));
      }
    }
    return out;
  }
  all() {
    const self = this;
    return self._read();
  }
  for_app(...$args) {
    let [name, windows] = $.params($args, ["name"], false, ["windows"], false);
    if (windows === undefined) windows = false;
    const self = this;
    let notes, keys, key, app, lines, $t1;
    if ((!$.t(name) || !$.t(app_key(name)))) {
      return null;
    }
    try {
      notes = self._read();
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, AppNotesError)) {
        return null;
      } else {
        throw $e1;
      }
    }
    keys = [app_key(name)];
    if (($.t(windows) && $m.endswith($m.lower(name), ".exe") && $.t(ntpath.isabs(name)))) {
      $m.append(keys, app_key(ntpath.basename(name)));
    }
    for (key of $.iter(keys)) {
      for ([app, lines] of $.iter(notes.items())) {
        if ($.eq(app_key(app), key)) {
          return $.tup(app, lines);
        }
      }
    }
    return null;
  }
  *_locked() {
    const self = this;
    let fd;
    make_private_dir(self.path.parent);
    fd = os.open(self.path.with_name($.add(self.path.name, ".lock")), $.or_(os.O_CREAT, os.O_RDWR), 384);
    try {
      if ((fcntl != null)) {
        fcntl.flock(fd, fcntl.LOCK_EX);
        yield null;
      } else if ((msvcrt != null)) {
        _lock_windows(fd);
        try {
          yield null;
        } finally {
          os.lseek(fd, 0, os.SEEK_SET);
          msvcrt.locking(fd, msvcrt.LK_UNLCK, 1);
        }
      } else {
        yield null;
      }
    } finally {
      os.close(fd);
    }
  }
  _write(notes) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [notes] = $.bindKw(arguments, ["notes"]);
    const self = this;
    let fd, tmp, fh, $t1, $t2, $t3, $t4;
    if (!$.t(notes)) {
      self._unlink();
      return null;
    }
    [fd, tmp] = $.unpack(tempfile.mkstemp($.kw({ dir: self.path.parent, prefix: $.add(self.path.name, "."), suffix: ".tmp" })), 2);
    try {
      $t1 = os.fdopen(fd, "w", $.kw({ encoding: "utf-8" }));
      fh = $.enter($t1);
      $t2 = true;
      try {
        json.dump($.dictOf(["version", 1], ["apps", notes]), fh, $.kw({ ensure_ascii: false, indent: 2 }));
      } catch ($e3) {
        $t2 = false;
        if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
      } finally {
        if ($t2) $t1.__exit__(null, null, null);
      }
      _while_shared((() => os.replace(tmp, self.path)));
    } catch ($e4) {
      const $e = $.exc($e4);
      if ($.isinstance($e, $.BaseException)) {
        Path(tmp).unlink($.kw({ missing_ok: true }));
        throw $e;
      } else {
        throw $e4;
      }
    }
  }
  _unlink() {
    const self = this;
    let $t1;
    try {
      _while_shared($.attr(self.path, "unlink"));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.FileNotFoundError)) {
      } else {
        throw $e1;
      }
    }
  }
  add(app, line) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [app, line] = $.bindKw(arguments, ["app", "line"]);
    const self = this;
    let notes, stored, $t1, $t2, $t3, $t4;
    [app, line] = $.unpack($.tup(_check_app(app), _check_line(line)), 2);
    $t1 = self._locked();
    $.enter($t1);
    $t2 = true;
    try {
      notes = self._read();
      stored = $.next((function* ($first) { for (const a of $.iter($first)) { if (!$.eq(app_key(a), app_key(app))) continue; yield a; } })($.iter(notes)), null);
      if ((stored == null)) {
        if ($.ge($.len(notes), MAX_APPS)) {
          throw AppNotesError(("notes are kept for at most " + $.fmt(MAX_APPS) + " apps; remove one first"));
        }
        $t4 = $.unpack($.tup(app, []), 2);
        stored = $t4[0];
        $.setitem(notes, app, $t4[1]);
      }
      if ($.in_(line, $.getitem(notes, stored))) {
        throw AppNotesError(($.fmt(stored) + " already has that note"));
      }
      if ($.ge($.len($.getitem(notes, stored)), MAX_LINES)) {
        throw AppNotesError(($.fmt(stored) + " already has " + $.fmt(MAX_LINES) + " notes; remove some first"));
      }
      $m.append($.getitem(notes, stored), line);
      self._write(notes);
    } catch ($e3) {
      $t2 = false;
      if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
    } finally {
      if ($t2) $t1.__exit__(null, null, null);
    }
    return $.tup(stored, $.getitem(notes, stored));
  }
  remove(app) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [app] = $.bindKw(arguments, ["app"]);
    const self = this;
    let notes, stored, $t1, $t2, $t3;
    if (!$.t(app_key(app))) {
      return null;
    }
    $t1 = self._locked();
    $.enter($t1);
    $t2 = true;
    try {
      notes = self._read();
      stored = $.next((function* ($first) { for (const a of $.iter($first)) { if (!$.eq(app_key(a), app_key(app))) continue; yield a; } })($.iter(notes)), null);
      if ((stored == null)) {
        return null;
      }
      $.delitem(notes, stored);
      self._write(notes);
    } catch ($e3) {
      $t2 = false;
      if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
    } finally {
      if ($t2) $t1.__exit__(null, null, null);
    }
    return stored;
  }
  clear() {
    const self = this;
    let $t1, $t2, $t3;
    $t1 = self._locked();
    $.enter($t1);
    $t2 = true;
    try {
      self._unlink();
    } catch ($e3) {
      $t2 = false;
      if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
    } finally {
      if ($t2) $t1.__exit__(null, null, null);
    }
  }
});
$.classmethod(AppNotes, "in_data_dir");
$.decorate(AppNotes, "_locked", contextmanager);
AppNotes.__module__ = "freefall.app_notes";
export const $set = (name, value) => {
  switch (name) {
    case "_lock_windows": _lock_windows = value; break;
    case "_while_shared": _while_shared = value; break;
    case "app_key": app_key = value; break;
    case "shown_name_hint": shown_name_hint = value; break;
    case "_check_app": _check_app = value; break;
    case "_check_line": _check_line = value; break;
    case "fcntl": fcntl = value; break;
    case "msvcrt": msvcrt = value; break;
    case "LOCK_WAIT_S": LOCK_WAIT_S = value; break;
    case "SHARING_RETRY_S": SHARING_RETRY_S = value; break;
    case "FILE_NAME": FILE_NAME = value; break;
    case "MAX_APPS": MAX_APPS = value; break;
    case "MAX_LINES": MAX_LINES = value; break;
    case "MAX_CHARS": MAX_CHARS = value; break;
    case "MAX_APP_NAME": MAX_APP_NAME = value; break;
    case "AppNotesError": AppNotesError = value; break;
    case "AppNotes": AppNotes = value; break;
    default: throw new $.AttributeError(name);
  }
};
