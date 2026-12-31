import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as sys from "../../py/sys.js";
import * as unicodedata from "../../py/unicodedata.js";
import { KEY_CODES, MODIFIERS, flags_for, normalize_key } from "./keys.js";
export const __name__ = "freefall.act.events";
export let OSEvent, HeldState, SCROLL_PX_PER_LINE, TYPE_CHUNK, _JOINER, _VARIATION, _SKIN_TONES, _REGIONAL;
OSEvent = $.cls(class OSEvent extends $.PyObject {
  describe() {
    const self = this;
    let extra, cs, fl, where, vk, code, n, VK_NAMES, $t1, $t2;
    if ($.in_(self.kind, $.setOf("mouse_move", "mouse_down", "mouse_up", "mouse_drag"))) {
      extra = (!$.eq(self.kind, "mouse_move") ? (" " + $.fmt(self.button)) : "");
      cs = (($.in_(self.kind, $.setOf("mouse_down", "mouse_up")) && $.gt(self.click_state, 1)) ? (" n=" + $.fmt(self.click_state)) : "");
      fl = ($.t(self.flags) ? (" flags=0x" + $.fmt(self.flags, "x")) : "");
      where = (((self.x == null) || (self.y == null)) ? "cursor" : ($.fmt(self.x, ".1f") + "," + $.fmt(self.y, ".1f")));
      return ($.fmt(self.kind) + "(" + $.fmt(where) + ")" + $.fmt(extra) + $.fmt(cs) + $.fmt(fl));
    }
    if ($.in_(self.kind, $.setOf("key_down", "key_up"))) {
      if ($.eq(sys.platform, "win32")) {
        VK_NAMES = $.module("freefall.act.windows").VK_NAMES;
        vk = VK_NAMES.get(($.t($t1 = self.key) ? $t1 : ""));
        code = ((vk != null) ? ("0x" + $.fmt(vk, "02x")) : "none");
        return ($.fmt(self.kind) + "(" + $.fmt(self.key) + "=" + $.fmt(code) + ")");
      }
      fl = ($.t(self.flags) ? (" flags=0x" + $.fmt(self.flags, "x")) : "");
      return ($.fmt(self.kind) + "(" + $.fmt(self.key) + "=0x" + $.fmt(self.keycode, "02x") + ")" + $.fmt(fl));
    }
    if ($.eq(self.kind, "scroll")) {
      return ("scroll(" + $.fmt(self.x, ".1f") + "," + $.fmt(self.y, ".1f") + " dx=" + $.fmt(self.dx) + " dy=" + $.fmt(self.dy) + ")");
    }
    if ($.eq(self.kind, "unicode")) {
      n = $.len(($.t($t2 = self.text) ? $t2 : ""));
      return ("unicode(" + $.fmt(n) + " char" + $.fmt(($.eq(n, 1) ? "" : "s")) + ")");
    }
    if ($.eq(self.kind, "sleep")) {
      return ("sleep(" + $.fmt(self.ms) + "ms)");
    }
    return self.kind;
  }
});
$.dataclass(OSEvent, [["kind"], ["x", null], ["y", null], ["button", "left"], ["click_state", 1], ["keycode", null], ["key", null], ["flags", 0], ["text", null], ["dx", 0], ["dy", 0], ["ms", 0]], {"floats": ["x", "y"]});
OSEvent.__module__ = "freefall.act.events";
HeldState = $.cls(class HeldState extends $.PyObject {
  get modifiers() {
    const self = this;
    return (() => { const $r = []; for (const k of $.iter($.attr(self, "keys"))) { if (!$.in_(k, MODIFIERS)) continue; $r.push(k); } return $r; })();
  }
  get flags() {
    const self = this;
    return flags_for(self.modifiers);
  }
  describe() {
    const self = this;
    let parts;
    parts = $.list($.attr(self, "keys"));
    if ($.t(self.button)) {
      $m.append(parts, ("mouse:" + $.fmt(self.button)));
    }
    return ($.t(parts) ? $m.join(", ", parts) : "none");
  }
});
$.dataclass(HeldState, [["keys", null, () => $.call($.list)], ["button", null]], {});
HeldState.__module__ = "freefall.act.events";
SCROLL_PX_PER_LINE = 40;
TYPE_CHUNK = 20;
_JOINER = "\u200d";
_VARIATION = $.setOf("︎", "️");
_SKIN_TONES = $.range(127995, 128000);
_REGIONAL = $.range(127462, 127488);
export function _units(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return $.sum((function* ($first) { for (const ch of $.iter($first)) { yield ($.gt($.ord(ch), 65535) ? 2 : 1); } })($.iter(text)));
}
export function _clusters(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let out, i, n, j, ch;
  out = [];
  [i, n] = $.unpack($.tup(0, $.len(text)), 2);
  while ($.lt(i, n)) {
    j = $.add(i, 1);
    while ($.lt(j, n)) {
      ch = $.getitem(text, j);
      if (($.eq(ch, _JOINER) || $.in_(ch, _VARIATION) || $.in_($.ord(ch), _SKIN_TONES) || $.t(unicodedata.combining(ch)) || $.eq($.getitem(text, $.sub(j, 1)), _JOINER))) {
        j += 1;
        continue;
      }
      break;
    }
    if (($.eq(j, $.add(i, 1)) && $.in_($.ord($.getitem(text, i)), _REGIONAL) && $.lt($.add(i, 1), n) && $.in_($.ord($.getitem(text, $.add(i, 1))), _REGIONAL))) {
      j = $.add(i, 2);
    }
    $m.append(out, $.slice(text, i, j));
    i = j;
  }
  return out;
}
const $default1_limit = TYPE_CHUNK;
export function type_chunks(text, limit) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, limit] = $.bindKw(arguments, ["text", "limit"]);
  if (limit === undefined) limit = $default1_limit;
  let out, current, used, cluster, size, ch, units;
  out = [];
  current = [];
  used = 0;
  for (cluster of $.iter(_clusters(text))) {
    size = _units(cluster);
    if ($.gt(size, limit)) {
      if ($.t(current)) {
        $m.append(out, $m.join("", current));
        [current, used] = $.unpack($.tup([], 0), 2);
      }
      for (ch of $.iter(cluster)) {
        units = _units(ch);
        if (($.gt($.add(used, units), limit) && $.t(current))) {
          $m.append(out, $m.join("", current));
          [current, used] = $.unpack($.tup([], 0), 2);
        }
        $m.append(current, ch);
        used = $.iadd(used, units);
      }
      continue;
    }
    if (($.gt($.add(used, size), limit) && $.t(current))) {
      $m.append(out, $m.join("", current));
      [current, used] = $.unpack($.tup([], 0), 2);
    }
    $m.append(current, cluster);
    used = $.iadd(used, size);
  }
  if ($.t(current)) {
    $m.append(out, $m.join("", current));
  }
  return out;
}
export function plan_events(cmd, mapping, held) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, mapping, held] = $.bindKw(arguments, ["cmd", "mapping", "held"]);
  let a, f, v, x, y, button, count, evs, n, x1, y1, x2, y2, steps, i, lines_y, lines_x, keys, mods, mains, flags, acc, m, k, $t1;
  a = cmd.args;
  f = held.flags;
  v = cmd.verb;
  if (($.in_(v, $.setOf("move", "click", "double", "scroll", "drag")) && (mapping == null))) {
    throw $.ValueError("pointer command without a frame mapping");
  }
  if ($.eq(v, "move")) {
    [x, y] = $.unpack(mapping.to_global($.getitem(a, "x"), $.getitem(a, "y")), 2);
    if ($.t(held.button)) {
      return [OSEvent("mouse_drag", x, y, $.kw({ button: held.button, flags: f }))];
    }
    return [OSEvent("mouse_move", x, y, $.kw({ flags: f }))];
  }
  if ($.in_(v, $.setOf("click", "double"))) {
    [x, y] = $.unpack(mapping.to_global($.getitem(a, "x"), $.getitem(a, "y")), 2);
    button = a.get("button", "left");
    count = ($.eq(v, "double") ? 2 : a.get("count", 1));
    evs = [OSEvent("mouse_move", x, y, $.kw({ flags: f }))];
    for (n of $.iter($.range(1, $.add(count, 1)))) {
      $m.append(evs, OSEvent("mouse_down", x, y, $.kw({ button, click_state: n, flags: f })));
      $m.append(evs, OSEvent("mouse_up", x, y, $.kw({ button, click_state: n, flags: f })));
    }
    return evs;
  }
  if ($.eq(v, "drag")) {
    [x1, y1] = $.unpack(mapping.to_global($.getitem(a, "x1"), $.getitem(a, "y1")), 2);
    [x2, y2] = $.unpack(mapping.to_global($.getitem(a, "x2"), $.getitem(a, "y2")), 2);
    evs = [OSEvent("mouse_move", x1, y1, $.kw({ flags: f })), OSEvent("mouse_down", x1, y1, $.kw({ flags: f })), OSEvent("sleep", $.kw({ ms: 50 }))];
    steps = 8;
    for (i of $.iter($.range(1, $.add(steps, 1)))) {
      $m.append(evs, OSEvent("mouse_drag", $.add(x1, $.truediv($.mul($.sub(x2, x1), i), steps)), $.add(y1, $.truediv($.mul($.sub(y2, y1), i), steps)), $.kw({ flags: f })));
      $m.append(evs, OSEvent("sleep", $.kw({ ms: 12 })));
    }
    $m.append(evs, OSEvent("mouse_up", x2, y2, $.kw({ flags: f })));
    return evs;
  }
  if ($.eq(v, "scroll")) {
    [x, y] = $.unpack(mapping.to_global($.getitem(a, "x"), $.getitem(a, "y")), 2);
    lines_y = ($.t($.getitem(a, "dy")) ? $.neg($.round($.truediv($.getitem(a, "dy"), SCROLL_PX_PER_LINE))) : 0);
    lines_x = ($.t($.getitem(a, "dx")) ? $.neg($.round($.truediv($.getitem(a, "dx"), SCROLL_PX_PER_LINE))) : 0);
    if (($.t($.getitem(a, "dy")) && $.eq(lines_y, 0))) {
      lines_y = ($.gt($.getitem(a, "dy"), 0) ? -1 : 1);
    }
    if (($.t($.getitem(a, "dx")) && $.eq(lines_x, 0))) {
      lines_x = ($.gt($.getitem(a, "dx"), 0) ? -1 : 1);
    }
    return [OSEvent("mouse_move", x, y, $.kw({ flags: f })), OSEvent("scroll", x, y, $.kw({ dx: lines_x, dy: lines_y, flags: f }))];
  }
  if ($.eq(v, "type")) {
    return (() => { const $r = []; for (const chunk of $.iter(type_chunks($.getitem(a, "text")))) { $r.push(OSEvent("unicode", $.kw({ text: chunk, flags: f }))); } return $r; })();
  }
  if ($.eq(v, "press")) {
    keys = $.getitem(a, "keys");
    mods = (() => { const $r = []; for (const k of $.iter(keys)) { if (!$.in_(k, MODIFIERS)) continue; $r.push(k); } return $r; })();
    mains = ($.t($t1 = (() => { const $r = []; for (const k of $.iter(keys)) { if (!!$.in_(k, MODIFIERS)) continue; $r.push(k); } return $r; })()) ? $t1 : []);
    flags = $.or_(f, flags_for(mods));
    evs = [];
    acc = f;
    for (m of $.iter(mods)) {
      acc = $.ior(acc, flags_for([m]));
      $m.append(evs, OSEvent("key_down", $.kw({ keycode: $.getitem(KEY_CODES, m), key: m, flags: acc })));
    }
    for (k of $.iter(mains)) {
      $m.append(evs, OSEvent("key_down", $.kw({ keycode: $.getitem(KEY_CODES, k), key: k, flags })));
      $m.append(evs, OSEvent("key_up", $.kw({ keycode: $.getitem(KEY_CODES, k), key: k, flags })));
    }
    for (m of $.iter($.reversed(mods))) {
      acc = $.and_(acc, $.or_($.invert(flags_for([m])), f));
      $m.append(evs, OSEvent("key_up", $.kw({ keycode: $.getitem(KEY_CODES, m), key: m, flags: acc })));
    }
    return evs;
  }
  if (($.eq(v, "hold") && $.eq($.getitem(a, "key"), "mouse"))) {
    if ($.t(held.button)) {
      return [];
    }
    held.button = a.get("button", "left");
    return [OSEvent("mouse_down", $.kw({ button: held.button, flags: f }))];
  }
  if (($.eq(v, "release") && $.eq($.getitem(a, "key"), "mouse"))) {
    if (!$.t(held.button)) {
      return [];
    }
    [button, held.button] = $.unpack($.tup(held.button, null), 2);
    return [OSEvent("mouse_up", $.kw({ button, flags: f }))];
  }
  if ($.eq(v, "hold")) {
    k = $.getitem(a, "key");
    if ($.in_(k, $.attr(held, "keys"))) {
      return [];
    }
    $m.append($.attr(held, "keys"), k);
    return [OSEvent("key_down", $.kw({ keycode: $.getitem(KEY_CODES, k), key: k, flags: held.flags }))];
  }
  if ($.eq(v, "release")) {
    k = $.getitem(a, "key");
    if ($.eq(k, "all")) {
      return release_all(held);
    }
    if (!$.in_(k, $.attr(held, "keys"))) {
      return [];
    }
    $m.remove($.attr(held, "keys"), k);
    return [OSEvent("key_up", $.kw({ keycode: $.getitem(KEY_CODES, k), key: k, flags: held.flags }))];
  }
  if ($.eq(v, "wait")) {
    return [OSEvent("sleep", $.kw({ ms: $.getitem(a, "ms") }))];
  }
  return [];
}
export function sync_held(held, names) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [held, names] = $.bindKw(arguments, ["held", "names"]);
  let name, k, key, $t1;
  [held.keys, held.button] = $.unpack($.tup([], null), 2);
  for (name of $.iter(names)) {
    k = $m.lower($m.strip(name));
    if ($m.startswith(k, "mouse")) {
      held.button = ($.t($t1 = $m.lstrip($m.removeprefix(k, "mouse"), "_")) ? $t1 : "left");
    } else if (($.t((key = normalize_key(k))) && !$.in_(key, $.attr(held, "keys")))) {
      $m.append($.attr(held, "keys"), key);
    }
  }
}
export function release_all(held) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [held] = $.bindKw(arguments, ["held"]);
  let evs, k;
  evs = [];
  if ($.t(held.button)) {
    $m.append(evs, OSEvent("mouse_up", $.kw({ button: held.button })));
    held.button = null;
  }
  while ($.t($.attr(held, "keys"))) {
    k = $m.pop($.attr(held, "keys"));
    if ($.in_(k, KEY_CODES)) {
      $m.append(evs, OSEvent("key_up", $.kw({ keycode: $.getitem(KEY_CODES, k), key: k, flags: held.flags })));
    }
  }
  return evs;
}
export const $set = (name, value) => {
  switch (name) {
    case "_units": _units = value; break;
    case "_clusters": _clusters = value; break;
    case "type_chunks": type_chunks = value; break;
    case "plan_events": plan_events = value; break;
    case "sync_held": sync_held = value; break;
    case "release_all": release_all = value; break;
    case "OSEvent": OSEvent = value; break;
    case "HeldState": HeldState = value; break;
    case "SCROLL_PX_PER_LINE": SCROLL_PX_PER_LINE = value; break;
    case "TYPE_CHUNK": TYPE_CHUNK = value; break;
    case "_JOINER": _JOINER = value; break;
    case "_VARIATION": _VARIATION = value; break;
    case "_SKIN_TONES": _SKIN_TONES = value; break;
    case "_REGIONAL": _REGIONAL = value; break;
    default: throw new $.AttributeError(name);
  }
};
