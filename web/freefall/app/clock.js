import * as $ from "../py/rt.js";
import * as $m from "../py/methods.js";
import * as time from "../py/time.js";
import { asdict } from "../py/dataclasses.js";
import { pad, truncate } from "./console.js";
export const __name__ = "freefall.clock";
export let CLOCKS, SessionClock, ActionTiming, _TABLE_COLUMNS;
CLOCKS = $.tup("observation", "transport", "inference", "dispatch", "app_response", "feedback");
SessionClock = $.cls(class SessionClock extends $.PyObject {
  __init__() {
    const self = this;
    self.t0_mono = time.monotonic();
    self.t0_wall = time.time();
  }
  now() {
    const self = this;
    return $.sub(time.monotonic(), self.t0_mono);
  }
  from_mono(mono) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [mono] = $.bindKw(arguments, ["mono"]);
    const self = this;
    return $.sub(mono, self.t0_mono);
  }
  wall(t) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [t] = $.bindKw(arguments, ["t"]);
    const self = this;
    return $.add(self.t0_wall, t);
  }
});
SessionClock.__module__ = "freefall.clock";
export function ms(a, b) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [a, b] = $.bindKw(arguments, ["a", "b"]);
  if (((a == null) || (b == null))) {
    return null;
  }
  return $.round($.mul($.sub(b, a), 1000.0), 1);
}
ActionTiming = $.cls(class ActionTiming extends $.PyObject {
  clocks() {
    const self = this;
    let headers;
    headers = ((self.headers_t != null) ? self.headers_t : self.request_t);
    return $.dictOf(["observation", ms(self.frame_t, self.request_t)], ["transport", ms(self.request_t, self.headers_t)], ["inference", ms(headers, self.line_start_t)], ["dispatch", ms(self.line_done_t, self.dispatched_t)], ["app_response", ms(self.dispatched_t, self.app_response_t)], ["feedback", ms(self.app_response_t, self.feedback_t)], ["line", ms(self.line_start_t, self.line_done_t)], ["total", ms(self.frame_t, self.dispatched_t)]);
  }
  format() {
    const self = this;
    let c, f;
    c = self.clocks();
    f = function f(name, short) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name, short] = $.bindKw(arguments, ["name", "short"]);
      let v;
      v = $.getitem(c, name);
      return ($.fmt(short) + "=" + $.fmt(((v == null) ? "-" : $.fmt(v, ".0f"))));
    };
    return $.add($m.join(" ", [f("observation", "obs"), f("transport", "net"), f("inference", "inf"), f("line", "line"), f("dispatch", "disp"), f("app_response", "app"), f("feedback", "fb"), f("total", "total")]), " ms");
  }
  to_dict() {
    const self = this;
    let d;
    d = asdict(self);
    $.setitem(d, "clocks", self.clocks());
    return d;
  }
  table_row() {
    const self = this;
    let c, cells, cmd;
    c = self.clocks();
    cells = $m.join("", (function* ($first) { for (const k of $.iter($first)) { yield pad((($.getitem(c, k) == null) ? "-" : $.fmt($.getitem(c, k), ".0f")), 7, ">"); } })($.iter(_TABLE_COLUMNS)));
    cmd = pad(truncate(self.command, 34), 34);
    return $.add($.add($.add(pad(($.fmt(self.turn) + "." + $.fmt($.attr(self, "index"))), 5), "  "), cmd), cells);
  }
});
$.dataclass(ActionTiming, [["turn"], ["index"], ["command"], ["frame_t", null], ["request_t", null], ["headers_t", null], ["line_start_t", null], ["line_done_t", null], ["dispatched_t", null], ["app_response_t", null], ["feedback_t", null], ["extra", null, () => $.call($.dict)]], {"floats": ["frame_t", "request_t", "headers_t", "line_start_t", "line_done_t", "dispatched_t", "app_response_t", "feedback_t"]});
ActionTiming.__module__ = "freefall.clock";
_TABLE_COLUMNS = $.dictOf(["observation", "obs"], ["transport", "net"], ["inference", "inf"], ["line", "line"], ["dispatch", "disp"], ["app_response", "app"], ["feedback", "fb"], ["total", "total"]);
export function timing_header() {
  let head;
  head = $.add($.add($.add(pad("#", 5, ">"), "  "), pad("command", 34)), $m.join("", (function* ($first) { for (const s of $.iter($first)) { yield pad(s, 7, ">"); } })($.iter(_TABLE_COLUMNS.values()))));
  return $.add($.add(head, "\n"), $.mul("-", $.len(head)));
}
export const $set = (name, value) => {
  switch (name) {
    case "ms": ms = value; break;
    case "timing_header": timing_header = value; break;
    case "CLOCKS": CLOCKS = value; break;
    case "SessionClock": SessionClock = value; break;
    case "ActionTiming": ActionTiming = value; break;
    case "_TABLE_COLUMNS": _TABLE_COLUMNS = value; break;
    default: throw new $.AttributeError(name);
  }
};
