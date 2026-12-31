import * as $ from "../py/rt.js";
import * as $m from "../py/methods.js";
import * as asyncio from "../py/asyncio.js";
import * as math from "../py/math.js";
import * as time from "../py/time.js";
import * as re from "../py/re.js";
import * as unicodedata from "../py/unicodedata.js";
import { element_name, element_role, quote } from "./commands.js";
export const __name__ = "freefall.elements";
export let SECURE_ROLES, SECRET_FIELD_NAME, MAX_ELEMENTS, MAX_WIRE_ELEMENTS, MAX_TEXT, MAX_APP_NAME, PROMPT_VALUE_CHARS, TEXT_KEYS, LAYERS, ACTIONABLE, ElementTable, ElementStore;
SECURE_ROLES = $.setOf("AXSecureTextField", "password text", "password");
SECRET_FIELD_NAME = re.compile("pass ?(?:word|code|phrase|wort)|passwd|\\bpwd\\b|\\bpin\\b|kennw|wachtw|mot de passe|contrase|\\bsenha|\\bcvv|\\bcvc|\\bcsc\\b|security code|card ?(?:number|no\\b|holder|details|code)|(?:credit|debit|bank) card|kartennummer|\\biban\\b|one[- ]time|\\botp\\b|verification code|\\b2fa\\b|密码|密碼|パスワード|비밀번호|парол", re.I);
MAX_ELEMENTS = 150;
MAX_WIRE_ELEMENTS = 300;
MAX_TEXT = 200;
MAX_APP_NAME = 80;
PROMPT_VALUE_CHARS = 60;
TEXT_KEYS = $.tup("title", "label", "placeholder", "id", "value", "help", "ancestor", "dialog");
LAYERS = $.tup("menu", "popover", "sheet", "dialog");
ACTIONABLE = $.setOf("AXButton", "AXCheckBox", "AXRadioButton", "AXMenuItem", "AXMenuButton", "AXPopUpButton", "AXLink", "AXDisclosureTriangle", "AXTab", "AXTextField", "AXSecureTextField", "AXTextArea", "AXSearchField", "AXComboBox", "AXCell", "AXRow", "AXSlider", "AXIncrementor", "AXColorWell", "button", "field", "link", "tab", "menuitem", "cell", "row", "checkbox", "radio", "combobox", "slider");
export function* _printable_chars(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let ch;
  for (ch of $.iter(text)) {
    if ($m.isprintable(ch)) {
      yield ch;
    } else if (!$.eq(unicodedata.category(ch), "Cf")) {
      yield " ";
    }
  }
}
export function _clean_text(v) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [v] = $.bindKw(arguments, ["v"]);
  let $t1;
  if (!$.isinstance(v, $.str)) {
    return null;
  }
  if (!$m.isprintable(v)) {
    v = $m.join("", _printable_chars(v));
  }
  return ($.t($t1 = $.slice($m.join(" ", $m.split(v)), null, MAX_TEXT)) ? $t1 : null);
}
export function _int(v) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [v] = $.bindKw(arguments, ["v"]);
  return ((($.type(v) === $.int) && ($.le($.neg((2 ** 31)), v) && $.lt(v, (2 ** 31)))) ? v : null);
}
const $default1_limit = MAX_ELEMENTS;
ElementTable = $.cls(class ElementTable extends $.PyObject {
  get(n) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [n] = $.bindKw(arguments, ["n"]);
    const self = this;
    return self.elements.get(n);
  }
  __len__() {
    const self = this;
    return $.len(self.elements);
  }
  fits(width, height) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [width, height] = $.bindKw(arguments, ["width", "height"]);
    const self = this;
    return $.eq($.tup(self.width, self.height), $.tup(width, height));
  }
  lines(space, limit, focused) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [space, limit, focused] = $.bindKw(arguments, ["space", "limit", "focused"]);
    if (space === undefined) space = "pixels";
    if (limit === undefined) limit = $default1_limit;
    if (focused === undefined) focused = null;
    const self = this;
    let out, n, el, cx, cy, name, line, value;
    out = [];
    for ([n, el] of $.iter($.slice($.list(self.elements.items()), null, limit))) {
      [cx, cy] = $.unpack($.tup($.add($.getitem(el, "x"), $.floordiv($.getitem(el, "w"), 2)), $.add($.getitem(el, "y"), $.floordiv($.getitem(el, "h"), 2))), 2);
      if ($.eq(space, "norm1000")) {
        [cx, cy] = $.unpack($.tup($.round($.truediv($.mul(cx, 1000), $.max(1, self.width))), $.round($.truediv($.mul(cy, 1000), $.max(1, self.height)))), 2);
      }
      name = element_name(el);
      line = ("#" + $.fmt(n) + " " + $.fmt(element_role(el)));
      if ($.t(name)) {
        line = $.iadd(line, $.add(" ", quote($.slice(name, null, PROMPT_VALUE_CHARS))));
      }
      value = el.get("value");
      if (($.t(value) && !$.eq(value, name))) {
        line = $.iadd(line, $.add(" = ", quote($.slice(value, null, PROMPT_VALUE_CHARS))));
      }
      if ((el.get("enabled") === false)) {
        line = $.iadd(line, " (disabled)");
      }
      if ($.t(el.get("suggestion"))) {
        line = $.iadd(line, " (suggestion: press it to pick it)");
      }
      if ($.t(el.get("layer"))) {
        line = $.iadd(line, (" (in open " + $.fmt($.getitem(el, "layer")) + ")"));
      }
      if ($.t(el.get("covered"))) {
        line = $.iadd(line, " (behind another window: press it by number, a click there misses)");
      }
      if (($.eq(n, focused) && !$.in_(el.get("role"), SECURE_ROLES))) {
        line = $.iadd(line, " (keyboard focus)");
      }
      $m.append(out, ($.fmt(line) + " @" + $.fmt(cx) + "," + $.fmt(cy)));
    }
    return out;
  }
  state_text(limit) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [limit] = $.bindKw(arguments, ["limit"]);
    if (limit === undefined) limit = 40;
    const self = this;
    let parts, el, name, value, s, secret, $t1;
    parts = [];
    for (el of $.iter($.slice($.list(self.elements.values()), null, limit))) {
      [name, value] = $.unpack($.tup(element_name(el), el.get("value")), 2);
      if (!($.t(name) || $.t(value))) {
        continue;
      }
      s = ($.t(name) ? ($.fmt(element_role(el)) + " " + $.fmt(quote($.slice(name, null, 40)))) : element_role(el));
      if (($.t(value) && !$.eq(value, name))) {
        secret = $.bool(SECRET_FIELD_NAME.search(($.t($t1 = name) ? $t1 : "")));
        s = $.iadd(s, ($.t(secret) ? " = [hidden]" : (" = " + $.fmt(quote($.slice(value, null, PROMPT_VALUE_CHARS))))));
      }
      $m.append(parts, s);
    }
    return $m.join("; ", parts);
  }
});
$.dataclass(ElementTable, [["table"], ["frame_seq"], ["width"], ["height"], ["elements"], ["truncated", false], ["t", null, () => $.call(time.monotonic)], ["offscreen", null, () => $.call($.list)], ["app", null], ["read_t", null], ["confirmed_t", null]], {"floats": ["t", "read_t", "confirmed_t"]});
ElementTable.__module__ = "freefall.elements";
export function parse_table(data) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [data] = $.bindKw(arguments, ["data"]);
  let table, seq, frame, els, hidden, w, h, out, seen, e, n, el, capped, offscreen, covered, app, read_t, $t1, $t2;
  [table, seq, frame, els] = $.unpack($.tup(data.get("table"), data.get("frame_seq"), data.get("frame"), data.get("elements")), 4);
  if (!($.isinstance(table, $.str) && ($.lt(0, ($t1 = $.len(table))) && $.le($t1, 64)) && $m.isprintable(table))) {
    throw $.ValueError("invalid element table id");
  }
  if (((_int(seq) == null) || $.lt(seq, 0))) {
    throw $.ValueError("invalid element table frame_seq");
  }
  if (!($.isinstance(frame, $.list) && $.eq($.len(frame), 2) && $.all((function* ($first) { for (const v of $.iter($first)) { yield ((_int(v) != null) && $.gt(v, 0)); } })($.iter(frame))))) {
    throw $.ValueError("invalid element table frame size");
  }
  if ((!$.isinstance(els, $.list) || $.gt($.len(els), MAX_WIRE_ELEMENTS))) {
    throw $.ValueError("invalid or oversized element list");
  }
  hidden = data.get("offscreen", []);
  if ((!$.isinstance(hidden, $.list) || $.gt($.len(hidden), MAX_WIRE_ELEMENTS))) {
    throw $.ValueError("invalid or oversized offscreen element list");
  }
  [w, h] = $.unpack(frame, 2);
  out = $.dictOf();
  seen = $.setOf_();
  for (e of $.iter(els)) {
    n = ($.isinstance(e, $.dict) ? _int(e.get("n")) : null);
    if (((n == null) || $.lt(n, 1) || $.in_(n, seen))) {
      throw $.ValueError("invalid element");
    }
    seen.add(n);
    el = _element(e, w, h);
    if ((el == null)) {
      continue;
    }
    $.setitem(out, n, el);
    if ($.ge($.len(out), MAX_ELEMENTS)) {
      break;
    }
  }
  capped = ($.ge($.len(out), MAX_ELEMENTS) && $.gt($.len(els), $.len(out)));
  offscreen = [];
  for (e of $.iter(hidden)) {
    if ($.t((el = _element(e, w, h)))) {
      $.setitem(el, "offscreen", true);
      $m.append(offscreen, el);
      if ($.ge($.len(offscreen), MAX_ELEMENTS)) {
        break;
      }
    }
  }
  covered = data.get("covered", []);
  if ((!$.isinstance(covered, $.list) || $.gt($.len(covered), MAX_WIRE_ELEMENTS))) {
    throw $.ValueError("invalid covered element list");
  }
  for (n of $.iter(covered)) {
    if ((_int(n) == null)) {
      throw $.ValueError("invalid covered element");
    }
    if ($.in_(n, out)) {
      $.setitem($.getitem(out, n), "covered", true);
    }
  }
  app = _clean_text(($.isinstance(data.get("app"), $.str) ? $m.replace(data.get("app"), "\"", "'") : null));
  read_t = data.get("read_t");
  read_t = (($.isinstance(read_t, $.tup($.int, $.float)) && !$.isinstance(read_t, $.bool) && $.t(math.isfinite(read_t)) && $.ge(read_t, 0)) ? $.float(read_t) : null);
  return ElementTable(table, seq, w, h, out, $.kw({ truncated: ($.t($t2 = (data.get("truncated") === true)) ? $t2 : capped), offscreen, app: ($.t(app) ? $.slice(app, null, MAX_APP_NAME) : null), read_t }));
}
export function parse_element(e, w, h) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [e, w, h] = $.bindKw(arguments, ["e", "w", "h"]);
  let $t1;
  try {
    return _element(e, w, h);
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.ValueError)) {
      return null;
    } else {
      throw $e1;
    }
  }
}
export function _element(e, w, h) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [e, w, h] = $.bindKw(arguments, ["e", "w", "h"]);
  let role, box, x, y, ew, eh, el, k, v, $t1, $t2;
  if (!$.isinstance(e, $.dict)) {
    throw $.ValueError("invalid element");
  }
  role = _clean_text(e.get("role"));
  box = (() => { const $r = []; for (const k of $.iter($.tup("x", "y", "w", "h"))) { $r.push(_int(e.get(k))); } return $r; })();
  if (((role == null) || $.in_(null, box))) {
    throw $.ValueError("invalid element");
  }
  [x, y, ew, eh] = $.unpack(box, 4);
  if (($.le(ew, 0) || $.le(eh, 0) || !(($.le(0, ($t1 = $.add(x, $.floordiv(ew, 2)))) && $.lt($t1, w)) && ($.le(0, ($t2 = $.add(y, $.floordiv(eh, 2)))) && $.lt($t2, h))))) {
    return null;
  }
  el = $.dictOf(["role", $.slice(role, null, 64)], ["x", x], ["y", y], ["w", ew], ["h", eh]);
  for (k of $.iter(($.in_(role, SECURE_ROLES) ? $.tup() : TEXT_KEYS))) {
    v = _clean_text(e.get(k));
    if ($.t(v)) {
      $.setitem(el, k, v);
    }
  }
  if ((e.get("enabled") === false)) {
    $.setitem(el, "enabled", false);
  }
  if ($.in_(e.get("layer"), LAYERS)) {
    $.setitem(el, "layer", $.getitem(e, "layer"));
  }
  if ((e.get("suggestion") === true)) {
    $.setitem(el, "suggestion", true);
  }
  return el;
}
ElementStore = $.cls(class ElementStore extends $.PyObject {
  __init__() {
    const self = this;
    self.latest = null;
    self._changed = asyncio.Event();
    self._replaced = asyncio.Event();
    self.received = 0;
  }
  put(table) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table] = $.bindKw(arguments, ["table"]);
    const self = this;
    self.latest = table;
    self.received = self.received + 1;
    self._changed.set();
    self._replaced.set();
  }
  receive(data) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [data] = $.bindKw(arguments, ["data"]);
    const self = this;
    let t, seq, frame;
    if ((data.get("unchanged") === true)) {
      [t, seq, frame] = $.unpack($.tup($.attr(self, "latest"), data.get("frame_seq"), data.get("frame")), 3);
      if (((t != null) && $.eq(data.get("table"), t.table) && (_int(seq) != null) && $.eq(frame, [t.width, t.height]))) {
        t.frame_seq = $.max(t.frame_seq, seq);
        t.confirmed_t = time.monotonic();
        self.received = self.received + 1;
        self._changed.set();
      }
      return null;
    }
    self.put(parse_table(data));
  }
  clear() {
    const self = this;
    self.latest = null;
  }
  for_frame(width, height) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [width, height] = $.bindKw(arguments, ["width", "height"]);
    const self = this;
    let t;
    t = $.attr(self, "latest");
    return (((t != null) && $.t(t.fits(width, height))) ? t : null);
  }
  *next_table(previous) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [previous] = $.bindKw(arguments, ["previous"]);
    const self = this;
    while ((($.attr(self, "latest") == null) || ($.attr(self, "latest") === previous))) {
      $m.clear(self._replaced);
      yield* self._replaced.wait();
    }
    return $.attr(self, "latest");
  }
  *wait_for(seq, width, height, timeout) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [seq, width, height, timeout] = $.bindKw(arguments, ["seq", "width", "height", "timeout"]);
    if (timeout === undefined) timeout = 0.3;
    const self = this;
    let loop, end, t, left, $t1, $t2, $t3, $t4;
    loop = asyncio.get_running_loop();
    end = $.add(loop.time(), timeout);
    while (true) {
      t = $.attr(self, "latest");
      if (((t != null) && $.ge(t.frame_seq, seq))) {
        break;
      }
      left = $.sub(end, loop.time());
      if (($.le(left, 0) || $.eq(self.received, 0))) {
        break;
      }
      $m.clear(self._changed);
      try {
        $t1 = asyncio.timeout(left);
        yield* $t1.__aenter__();
        $t2 = true;
        try {
          yield* self._changed.wait();
        } catch ($e3) {
          $t2 = false;
          if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
        } finally {
          if ($t2) yield* $t1.__aexit__(null, null, null);
        }
      } catch ($e4) {
        const $e = $.exc($e4);
        if ($.isinstance($e, $.TimeoutError)) {
          break;
        } else {
          throw $e4;
        }
      }
    }
    return self.for_frame(width, height);
  }
});
ElementStore.__module__ = "freefall.elements";
export const $set = (name, value) => {
  switch (name) {
    case "_printable_chars": _printable_chars = value; break;
    case "_clean_text": _clean_text = value; break;
    case "_int": _int = value; break;
    case "parse_table": parse_table = value; break;
    case "parse_element": parse_element = value; break;
    case "_element": _element = value; break;
    case "SECURE_ROLES": SECURE_ROLES = value; break;
    case "SECRET_FIELD_NAME": SECRET_FIELD_NAME = value; break;
    case "MAX_ELEMENTS": MAX_ELEMENTS = value; break;
    case "MAX_WIRE_ELEMENTS": MAX_WIRE_ELEMENTS = value; break;
    case "MAX_TEXT": MAX_TEXT = value; break;
    case "MAX_APP_NAME": MAX_APP_NAME = value; break;
    case "PROMPT_VALUE_CHARS": PROMPT_VALUE_CHARS = value; break;
    case "TEXT_KEYS": TEXT_KEYS = value; break;
    case "LAYERS": LAYERS = value; break;
    case "ACTIONABLE": ACTIONABLE = value; break;
    case "ElementTable": ElementTable = value; break;
    case "ElementStore": ElementStore = value; break;
    default: throw new $.AttributeError(name);
  }
};
