import * as $ from "../py/rt.js";
import * as $m from "../py/methods.js";
import * as json from "../py/json.js";
import * as os from "../py/os.js";
import * as time from "../py/time.js";
import * as uuid from "../py/uuid.js";
import { BOM_UTF8 } from "../py/codecs.js";
import { Path } from "../py/pathlib.js";
import { redact_value } from "./redact.js";
import { scrub, scrub_obj } from "./typed_text.js";
import { make_private_dir } from "../override/private_dir.js";
export const __name__ = "freefall.telemetry";
export let Telemetry, RunRecordError;
Telemetry = $.cls(class Telemetry extends $.PyObject {
  __init__(runs_dir, clock, session_id, enabled) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [runs_dir, clock, session_id, enabled] = $.bindKw(arguments, ["runs_dir", "clock", "session_id", "enabled"]);
    if (session_id === undefined) session_id = null;
    if (enabled === undefined) enabled = true;
    const self = this;
    let d, fd, $t1;
    self.clock = clock;
    self.session_id = ($.t($t1 = session_id) ? $t1 : $.add(time.strftime("%Y%m%d-%H%M%S-"), $.slice($.attr(uuid.uuid4(), "hex"), null, 6)));
    self.enabled = enabled;
    self.path = null;
    self._fh = null;
    if ($.t(enabled)) {
      d = Path(runs_dir);
      make_private_dir(d);
      self.path = $.truediv(d, ($.fmt(self.session_id) + ".jsonl"));
      fd = os.open(self.path, $.or_($.or_(os.O_CREAT, os.O_APPEND), os.O_WRONLY), 384);
      self._fh = os.fdopen(fd, "a", $.kw({ encoding: "utf-8" }));
    }
  }
  event(...$args) {
    let [type_, fields] = $.params($args, ["type_"], false, [], true);
    const self = this;
    let rec;
    if (!$.t(self._fh)) {
      return null;
    }
    rec = $.dictOf(["t", $.round(self.clock.now(), 4)], ["type", type_], ...$.pairs(scrub_obj(fields)));
    rec = redact_value(json.loads(json.dumps(rec, $.kw({ default: ((o) => scrub($.str(o))) }))));
    self._fh.write($.add(json.dumps(rec), "\n"));
    self._fh.flush();
  }
  close() {
    const self = this;
    if ($.t(self._fh)) {
      $.close(self._fh);
      self._fh = null;
    }
  }
});
Telemetry.__module__ = "freefall.telemetry";
RunRecordError = $.cls(class RunRecordError extends $.ValueError {
  __init__(...$args) {
    let [line, message, unterminated] = $.params($args, ["line", "message"], false, ["unterminated"], false);
    if (unterminated === undefined) unterminated = false;
    const self = this;
    super.__init__(("line " + $.fmt(line) + ": " + $.fmt(message)));
    self.unterminated = unterminated;
  }
});
RunRecordError.__module__ = "freefall.telemetry";
export function* iter_run(path) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [path] = $.bindKw(arguments, ["path"]);
  let fh, lineno, row, unterminated, line, exc, record, $t1, $t2, $t3, $t4, $t5, $t6;
  path = Path(path);
  if (($.t(path.exists()) && !$.t(path.is_file()))) {
    throw RunRecordError(0, "not a regular file");
  }
  $t1 = path.open("rb");
  fh = $.enter($t1);
  $t2 = true;
  try {
    for ([lineno, row] of $.iter($.enumerate(fh, 1))) {
      if ($.eq(lineno, 1)) {
        row = $m.removeprefix(row, BOM_UTF8);
      }
      if (!$.t($m.strip(row))) {
        continue;
      }
      unterminated = !$m.endswith(row, $.bytesLit("\n"));
      try {
        line = $m.decode(row, "utf-8");
      } catch ($e4) {
        const $e = $.exc($e4);
        if ($.isinstance($e, $.UnicodeDecodeError)) {
          exc = $e;
          throw $.thrown(RunRecordError(lineno, "invalid UTF-8", $.kw({ unterminated: ($.t($t5 = unterminated) ? $.eq(exc.reason, "unexpected end of data") : $t5) })), null);
        } else {
          throw $e4;
        }
      }
      try {
        record = json.loads(line);
      } catch ($e6) {
        const $e = $.exc($e6);
        if ($.isinstance($e, json.JSONDecodeError)) {
          throw $.thrown(RunRecordError(lineno, "invalid JSON record", $.kw({ unterminated })), null);
        } else {
          throw $e6;
        }
      }
      if ((!$.isinstance(record, $.dict) || !$.isinstance(record.get("type"), $.str))) {
        throw RunRecordError(lineno, "expected an event object with a string type");
      }
      yield record;
    }
  } catch ($e3) {
    $t2 = false;
    if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
  } finally {
    if ($t2) $t1.__exit__(null, null, null);
  }
}
export function read_run(path) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [path] = $.bindKw(arguments, ["path"]);
  return $.list(iter_run(path));
}
export const $set = (name, value) => {
  switch (name) {
    case "iter_run": iter_run = value; break;
    case "read_run": read_run = value; break;
    case "Telemetry": Telemetry = value; break;
    case "RunRecordError": RunRecordError = value; break;
    default: throw new $.AttributeError(name);
  }
};
