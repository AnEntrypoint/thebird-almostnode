import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as math from "../../py/math.js";
import * as re from "../../py/re.js";
import * as msgpack from "../../py/msgpack.js";
export const __name__ = "freefall.point.wire";
export let PROTOCOL_VERSION, STATE_WIDTH, ROW_WIDTH, ROW_FIELDS, SESSION_ID, STEP_STATUSES, MAX_ROWS, MAX_SCROLL_GAIN, WireError, Rect, ServerConfig, Actions, $t1;
PROTOCOL_VERSION = 106;
$t1 = 5;
STATE_WIDTH = $t1;
ROW_WIDTH = $t1;
ROW_FIELDS = $.tup("x", "y", "left", "right", "scroll");
SESSION_ID = re.compile("^[A-Za-z0-9_-]{1,64}$");
STEP_STATUSES = $.setOf("none", "complete", "impossible");
MAX_ROWS = 64;
MAX_SCROLL_GAIN = 100.0;
WireError = $.cls(class WireError extends $.ValueError {
});
WireError.__module__ = "freefall.point.wire";
Rect = $.cls(class Rect extends $.PyObject {
  to_map() {
    const self = this;
    return $.dictOf(["x", self.x], ["y", self.y], ["w", self.w], ["h", self.h]);
  }
});
$.dataclass(Rect, [["x"], ["y"], ["w"], ["h"]], {"frozen": true});
Rect.__module__ = "freefall.point.wire";
ServerConfig = $.cls(class ServerConfig extends $.PyObject {
});
$.dataclass(ServerConfig, [["control_hz"], ["request_stride"], ["images_per_request"], ["image_stride"], ["image_on_every_capture"], ["button_threshold"], ["cursor_deadzone"], ["scroll_threshold"], ["scroll_gain"], ["combine"], ["model"]], {"frozen": true, "floats": ["button_threshold", "cursor_deadzone", "scroll_threshold", "scroll_gain"]});
ServerConfig.__module__ = "freefall.point.wire";
Actions = $.cls(class Actions extends $.PyObject {
});
$.dataclass(Actions, [["session_id"], ["rows"], ["first_frame_id"], ["read_frame_id"], ["inference_ms"], ["step_status"]], {"frozen": true, "floats": ["inference_ms"]});
Actions.__module__ = "freefall.point.wire";
export function pack(...$args) {
  let [kind, fields] = $.params($args, ["kind"], false, [], true);
  return msgpack.packb($.dictOf(["type", kind], ...$.pairs(fields)), $.kw({ use_bin_type: true }));
}
export function config(package_version) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [package_version] = $.bindKw(arguments, ["package_version"]);
  return pack("config", $.kw({ protocol_version: PROTOCOL_VERSION, package_version, platform: "macos", features: [] }));
}
export function view(display, wanted) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [display, wanted] = $.bindKw(arguments, ["display", "wanted"]);
  return pack("view", $.kw({ display: display.to_map(), wanted: wanted.to_map() }));
}
export function warmup(jpeg) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [jpeg] = $.bindKw(arguments, ["jpeg"]);
  return pack("warmup", $.kw({ frame: jpeg }));
}
export function session(kind, session_id) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [kind, session_id] = $.bindKw(arguments, ["kind", "session_id"]);
  if ((!$.in_(kind, $.tup("session_begin", "session_end")) || !$.t(SESSION_ID.match(session_id)))) {
    throw $.ValueError("bad session message");
  }
  return pack(kind, $.kw({ session_id }));
}
export function instruction(session_id, text, frame_id) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [session_id, text, frame_id] = $.bindKw(arguments, ["session_id", "text", "frame_id"]);
  if (!$.t($m.strip(text))) {
    throw $.ValueError("blank instruction");
  }
  return pack("instruction", $.kw({ session_id, text, frame_id }));
}
export function obs(session_id, jpeg, state, frame_id, t, request) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [session_id, jpeg, state, frame_id, t, request] = $.bindKw(arguments, ["session_id", "jpeg", "state", "frame_id", "t", "request"]);
  if (!$.eq($.len(state), STATE_WIDTH)) {
    throw $.ValueError("state needs 5 values");
  }
  return pack("obs", $.kw({ session_id, frame: jpeg, state: (() => { const $r = []; for (const v of $.iter(state)) { $r.push($.float(v)); } return $r; })(), frame_id, t: $.float(t), request: $.bool(request) }));
}
export function keepalive() {
  return pack("keepalive");
}
export function _field(raw, name, kind) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [raw, name, kind] = $.bindKw(arguments, ["raw", "name", "kind"]);
  let value;
  if ((!$.isinstance(raw, $.dict) || !$.in_(name, raw))) {
    throw WireError(("missing field " + $.fmt(name, "", "r")));
  }
  value = $.getitem(raw, name);
  if ((!$.isinstance(value, kind) || ((kind === $.int) && $.isinstance(value, $.bool)))) {
    throw WireError(("field " + $.fmt(name, "", "r") + " has the wrong type"));
  }
  return value;
}
const $default1_low = $.neg((2 ** 53));
const $default2_high = (2 ** 53);
export function _int(raw, name, low, high) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [raw, name, low, high] = $.bindKw(arguments, ["raw", "name", "low", "high"]);
  if (low === undefined) low = $default1_low;
  if (high === undefined) high = $default2_high;
  let value;
  value = _field(raw, name, $.int);
  if (!($.le(low, value) && $.le(value, high))) {
    throw WireError(("field " + $.fmt(name, "", "r") + " out of range"));
  }
  return value;
}
export function _num(raw, name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [raw, name] = $.bindKw(arguments, ["raw", "name"]);
  let value;
  value = _field(raw, name, $.tup($.int, $.float));
  if (($.isinstance(value, $.bool) || !$.t(math.isfinite(value)))) {
    throw WireError(("field " + $.fmt(name, "", "r") + " must be a finite number"));
  }
  return $.float(value);
}
export function _level(value, name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value, name] = $.bindKw(arguments, ["value", "name"]);
  let low, $t1;
  if (($.isinstance(value, $.bool) || !$.isinstance(value, $.tup($.int, $.float)) || !$.t(math.isfinite(value)))) {
    throw WireError(("field " + $.fmt(name, "", "r") + " must be a finite number"));
  }
  low = ($.eq(name, "scroll") ? -1.0 : 0.0);
  if (!($.le(low, ($t1 = $.float(value))) && $.le($t1, 1.0))) {
    throw WireError(("field " + $.fmt(name, "", "r") + " must be " + $.fmt(low, "g") + "..1, not " + $.fmt(value, "", "r")));
  }
  return $.float(value);
}
export function _unit(raw, name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [raw, name] = $.bindKw(arguments, ["raw", "name"]);
  return _level(_num(raw, name), name);
}
export function _gain(raw, name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [raw, name] = $.bindKw(arguments, ["raw", "name"]);
  let value;
  value = _num(raw, name);
  if (!($.le(0.0, value) && $.le(value, MAX_SCROLL_GAIN))) {
    throw WireError(("field " + $.fmt(name, "", "r") + " must be 0.." + $.fmt(MAX_SCROLL_GAIN, "g") + ", not " + $.fmt(value, "", "r")));
  }
  return value;
}
export function _rect(raw) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [raw] = $.bindKw(arguments, ["raw"]);
  let r;
  r = Rect(...$.spread((function* ($first) { for (const k of $.iter($first)) { yield _int(raw, k, $.neg((2 ** 20)), (2 ** 20)); } })($.iter($.tup("x", "y", "w", "h")))));
  if (($.lt(r.w, 1) || $.lt(r.h, 1))) {
    throw WireError("rect needs a positive size");
  }
  return r;
}
export function _session_id(raw) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [raw] = $.bindKw(arguments, ["raw"]);
  let sid;
  sid = _field(raw, "session_id", $.str);
  if (!$.t(SESSION_ID.match(sid))) {
    throw WireError("bad session id");
  }
  return sid;
}
export function decode(data) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [data] = $.bindKw(arguments, ["data"]);
  let raw, exc, kind, sched, play, combine, model, rows, parsed, row, status, out, $t1, $t2;
  if (!$.isinstance(data, $.bytes)) {
    throw WireError("expected a binary message");
  }
  try {
    raw = msgpack.unpackb(data, $.kw({ raw: false, strict_map_key: true }));
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.Exception)) {
      exc = $e;
      throw $.thrown(WireError("not msgpack"), exc);
    } else {
      throw $e1;
    }
  }
  kind = _field(raw, "type", $.str);
  if ($.eq(kind, "server_config")) {
    if ((!$.eq(raw.get("protocol_version"), PROTOCOL_VERSION) || $.isinstance(raw.get("protocol_version"), $.bool))) {
      throw WireError(("server speaks protocol " + $.fmt(raw.get("protocol_version"), "", "r") + ", this client " + $.fmt(PROTOCOL_VERSION)));
    }
    [sched, play, combine] = $.unpack((function* ($first) { for (const k of $.iter($first)) { yield _field(raw, k, $.dict); } })($.iter($.tup("image_schedule", "play", "combine"))), 3);
    model = raw.get("model");
    return $.tup(kind, ServerConfig($.kw({ control_hz: _int(raw, "control_hz", 1, 240), request_stride: _int(sched, "request_stride", 1, 1000), images_per_request: _int(sched, "images_per_request", 1, 1000), image_stride: _int(sched, "image_stride", 1, 1000), image_on_every_capture: _field(sched, "image_on_every_capture", $.bool), button_threshold: _unit(play, "button_threshold"), cursor_deadzone: _unit(play, "cursor_deadzone"), scroll_threshold: _unit(play, "scroll_threshold"), scroll_gain: _gain(play, "scroll_gain"), combine: _field(combine, "name", $.str), model: ($.isinstance(model, $.str) ? model : null) })));
  }
  if ($.eq(kind, "view_set")) {
    return $.tup(kind, _rect(_field(raw, "capture", $.dict)));
  }
  if ($.eq(kind, "view_refused")) {
    return $.tup(kind, $.slice(_field(raw, "reason", $.str), null, 300));
  }
  if ($.in_(kind, $.tup("warmup_done", "keepalive"))) {
    return $.tup(kind, null);
  }
  if ($.in_(kind, $.tup("session_ready", "session_ended"))) {
    return $.tup(kind, _session_id(raw));
  }
  if ($.eq(kind, "obs_ack")) {
    return $.tup(kind, $.tup(_session_id(raw), _int(raw, "frame_id")));
  }
  if ($.eq(kind, "actions")) {
    rows = _field(raw, "rows", $.list);
    if (!($.le(1, ($t2 = $.len(rows))) && $.le($t2, MAX_ROWS))) {
      throw WireError("actions need 1 to 64 rows");
    }
    parsed = [];
    for (row of $.iter(rows)) {
      if ((!$.isinstance(row, $.list) || !$.eq($.len(row), ROW_WIDTH))) {
        throw WireError("an action row needs 5 values");
      }
      $m.append(parsed, $.tuple((function* ($first) { for (const [v, name] of $.iter($first)) { yield _level(v, name); } })($.iter($.zip(row, ROW_FIELDS, $.kw({ strict: true }))))));
    }
    status = raw.get("step_status");
    if (((status != null) && (!$.isinstance(status, $.str) || !$.in_(status, STEP_STATUSES)))) {
      throw WireError(("unknown step_status " + $.fmt(status, "", "r")));
    }
    out = Actions($.kw({ session_id: _session_id(raw), rows: $.tuple(parsed), first_frame_id: _int(raw, "first_frame_id"), read_frame_id: _int(raw, "read_frame_id"), inference_ms: _num(raw, "inference_ms"), step_status: status }));
    if ($.le(out.first_frame_id, out.read_frame_id)) {
      throw WireError("first_frame_id must be after read_frame_id");
    }
    return $.tup(kind, out);
  }
  throw WireError(("unexpected message " + $.fmt(kind, "", "r")));
}
export const $set = (name, value) => {
  switch (name) {
    case "pack": pack = value; break;
    case "config": config = value; break;
    case "view": view = value; break;
    case "warmup": warmup = value; break;
    case "session": session = value; break;
    case "instruction": instruction = value; break;
    case "obs": obs = value; break;
    case "keepalive": keepalive = value; break;
    case "_field": _field = value; break;
    case "_int": _int = value; break;
    case "_num": _num = value; break;
    case "_level": _level = value; break;
    case "_unit": _unit = value; break;
    case "_gain": _gain = value; break;
    case "_rect": _rect = value; break;
    case "_session_id": _session_id = value; break;
    case "decode": decode = value; break;
    case "PROTOCOL_VERSION": PROTOCOL_VERSION = value; break;
    case "STATE_WIDTH": STATE_WIDTH = value; break;
    case "ROW_WIDTH": ROW_WIDTH = value; break;
    case "ROW_FIELDS": ROW_FIELDS = value; break;
    case "SESSION_ID": SESSION_ID = value; break;
    case "STEP_STATUSES": STEP_STATUSES = value; break;
    case "MAX_ROWS": MAX_ROWS = value; break;
    case "MAX_SCROLL_GAIN": MAX_SCROLL_GAIN = value; break;
    case "WireError": WireError = value; break;
    case "Rect": Rect = value; break;
    case "ServerConfig": ServerConfig = value; break;
    case "Actions": Actions = value; break;
    default: throw new $.AttributeError(name);
  }
};
