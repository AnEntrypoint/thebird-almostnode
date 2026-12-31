import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as asyncio from "../../py/asyncio.js";
import * as re from "../../py/re.js";
import * as time from "../../py/time.js";
import * as unicodedata from "../../py/unicodedata.js";
export const __name__ = "freefall.brain.readback";
export let READBACK_WAIT_S, FIRST_READ_S, POLL_S, HOLDS_CHARS, SECURE_ROLES, TEXT_ROLES, VALUE_ROLES, ARROWS, MODIFIERS, PRESS_KEYS, QUIET_CHORD_KEYS, MAIL_APPS, MAIL_BODY_ROLES, OK, FAILED, UNREAD, REST_NOT_RUN, SECURE_NOT_READ, TEXT_NOT_IN_FIELD, DID_NOTHING, TOGGLE_NOT_MOVED, TOGGLE_ROLES, _ROLE_ALIASES, TOGGLE_KEYS, SELECT_KEYS, TOGGLE_NOW, SINGLE_LINE_KEYS, LABEL_TOGGLES, RELABELED, PLACE_PX, VALUE_NOT_MOVED, Readback, _WORD, Context;
READBACK_WAIT_S = 0.8;
FIRST_READ_S = 0.25;
POLL_S = 0.1;
HOLDS_CHARS = 80;
SECURE_ROLES = $.setOf("AXSecureTextField", "password text", "password");
TEXT_ROLES = $.setOf("AXTextField", "AXTextArea", "AXSearchField", "AXComboBox", "field", "text", "entry", "edit");
VALUE_ROLES = $.setOf("AXSlider", "AXIncrementor", "AXStepper", "AXValueIndicator", "AXDateTimeArea", "AXDateField", "AXTimeField", "slider", "spinbutton", "spin button");
ARROWS = $.setOf("up", "down", "left", "right", "pageup", "pagedown", "home", "end");
MODIFIERS = $.setOf("cmd", "command", "ctrl", "control", "alt", "option", "shift", "fn", "win", "super", "meta");
PRESS_KEYS = $.setOf("return", "enter", "space");
QUIET_CHORD_KEYS = $.setOf("c", "a");
MAIL_APPS = $.setOf("mail", "com.apple.mail");
MAIL_BODY_ROLES = $.setOf("AXWebArea", "AXTextArea", "AXGroup", "AXScrollArea");
[OK, FAILED, UNREAD] = $.unpack($.tup("ok", "failed", "unread"), 3);
REST_NOT_RUN = "The rest of this reply was not run. ";
SECURE_NOT_READ = "typed into a secure field, not read back";
TEXT_NOT_IN_FIELD = "{line}: read back, {field} does not hold the typed text; it holds {holds}. {rest}Fix the field first (focus it, select all, type again), or type into the right field.";
DID_NOTHING = "{line} did nothing: no window, sheet, popover or menu opened or closed, no value, row or focus changed, and the screen stayed the same. {rest}Press the control by its name (press \"Name\"), use its menu item, or try another way.";
TOGGLE_NOT_MOVED = "{line}: {control} still reads {value}. {rest}Read its value on the next screen before pressing it again: a second press turns it back.";
TOGGLE_ROLES = $.setOf("AXCheckBox", "AXRadioButton", "AXSwitch", "checkbox", "radio", "switch", "toggle button");
_ROLE_ALIASES = $.dictOf(["radio", "radiobutton"], ["togglebutton", "checkbox"], ["securetextfield", "textfield"], ["tabbutton", "tab"]);
TOGGLE_KEYS = $.setOf("checkbox", "radiobutton", "switch");
SELECT_KEYS = $.setOf("radiobutton", "tab");
TOGGLE_NOW = "{line}: read back, {control} is now {state}.";
SINGLE_LINE_KEYS = $.setOf("textfield", "searchfield", "combobox");
LABEL_TOGGLES = $.setOf("play", "pause", "mute", "unmute", "resume");
RELABELED = "{line}: read back, the button now reads {label}.";
PLACE_PX = 6;
VALUE_NOT_MOVED = "{line} did nothing: {control} still reads {value}. {rest}Focus the control (press #N on it) and use the arrow keys, or set it another way.";
Readback = $.cls(class Readback extends $.PyObject {
  get failed() {
    const self = this;
    return $.eq(self.status, FAILED);
  }
});
$.dataclass(Readback, [["status"], ["kind"], ["note", ""], ["feedback", ""], ["waited_s", 0.0], ["reads", 0]], {"floats": ["waited_s"]});
Readback.__module__ = "freefall.brain.readback";
export function _keys(cmd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
  let $t1;
  return ($.eq(cmd.verb, "press") ? (() => { const $r = $.setOf(); for (const k of $.iter(($.t($t1 = cmd.args.get("keys")) ? $t1 : $.tup()))) { $r.add($m.lower($.str(k))); } return $r; })() : $.setOf_());
}
export function kind_of(cmd, focus) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, focus] = $.bindKw(arguments, ["cmd", "focus"]);
  if (focus === undefined) focus = null;
  let v, keys, plain, role, $t1, $t2, $t3, $t4;
  v = cmd.verb;
  if ($.in_(v, $.tup("type", "el_type"))) {
    return "text";
  }
  if ($.in_(v, $.tup("click", "double"))) {
    return (($.in_("x", cmd.args) && $.eq(cmd.args.get("button", "left"), "left")) ? "change" : null);
  }
  if ($.in_(v, $.tup("el_press", "el_named", "menu", "el_menu"))) {
    return "change";
  }
  if (!$.eq(v, "press")) {
    return null;
  }
  keys = _keys(cmd);
  plain = $.sub(keys, MODIFIERS);
  if (!$.t(plain)) {
    return null;
  }
  if ($.le(plain, ARROWS)) {
    role = $.str(($.t($t1 = ($.t($t2 = focus) ? $t2 : $.dictOf()).get("role")) ? $t1 : ""));
    return ($.in_(role, VALUE_ROLES) ? "value" : null);
  }
  if ($.t($.and_(keys, MODIFIERS))) {
    if (!$.t($.and_(keys, $.sub(MODIFIERS, $.setOf("shift"))))) {
      return null;
    }
    return ($.le(plain, QUIET_CHORD_KEYS) ? null : "change");
  }
  if ($.le(plain, PRESS_KEYS)) {
    role = $.str(($.t($t3 = ($.t($t4 = focus) ? $t4 : $.dictOf()).get("role")) ? $t3 : ""));
    return (($.in_(role, TEXT_ROLES) && $.in_("space", plain)) ? null : "change");
  }
  return null;
}
export function role_key(role) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [role] = $.bindKw(arguments, ["role"]);
  let r, $t1;
  r = $.str(($.t($t1 = role) ? $t1 : ""));
  if ($m.startswith(r, "AX")) {
    r = $.slice(r, 2);
  }
  r = $m.casefold(re.sub("[\\s_-]+", "", r));
  return _ROLE_ALIASES.get(r, r);
}
export function _norm(s) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [s] = $.bindKw(arguments, ["s"]);
  if (!$.isinstance(s, $.str)) {
    return "";
  }
  s = unicodedata.normalize("NFKC", s);
  s = $m.join("", (function* ($first) { for (const ch of $.iter($first)) { if (!!$.eq(unicodedata.category(ch), "Cf")) continue; yield ch; } })($.iter(s)));
  return $m.join(" ", $m.split(s));
}
export function _name(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let k, v;
  for (k of $.iter($.tup("title", "label", "placeholder", "help", "id"))) {
    v = _norm(el.get(k));
    if ($.t(v)) {
      return v;
    }
  }
  return "";
}
export function row(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let role, $t1, $t2;
  role = _norm(el.get("role"));
  if ($.in_(role, SECURE_ROLES)) {
    return $.tup(role, _name(el), "", ($.t($t1 = el.get("layer")) ? $t1 : ""), true);
  }
  return $.tup(role, _name(el), _norm(el.get("value")), ($.t($t2 = el.get("layer")) ? $t2 : ""), (el.get("enabled") !== false));
}
export function signature(elements) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [elements] = $.bindKw(arguments, ["elements"]);
  if ((elements == null)) {
    return null;
  }
  return $.tuple((function* ($first) { for (const e of $.iter($first)) { if (!$.isinstance(e, $.dict)) continue; yield row(e); } })($.iter(elements)));
}
export function find(elements, target) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [elements, target] = $.bindKw(arguments, ["elements", "target"]);
  let role, name, same, tx, ty, $t1;
  if ((!$.t(elements) || !$.isinstance(target, $.dict))) {
    return null;
  }
  role = role_key(target.get("role"));
  name = ($.t($t1 = _name(target)) ? $t1 : _norm(target.get("name")));
  if (!$.t(role)) {
    return null;
  }
  same = (() => { const $r = []; for (const e of $.iter(elements)) { if (!($.isinstance(e, $.dict) && $.eq(role_key(e.get("role")), role) && $.eq(_name(e), name))) continue; $r.push(e); } return $r; })();
  if (!$.t(same)) {
    return null;
  }
  if ($.eq($.len(same), 1)) {
    return $.getitem(same, 0);
  }
  if (!$.all((function* ($first) { for (const k of $.iter($first)) { yield $.isinstance(target.get(k), $.int); } })($.iter($.tup("x", "y"))))) {
    return null;
  }
  [tx, ty] = $.unpack($.tup($.getitem(target, "x"), $.getitem(target, "y")), 2);
  return $.min(same, $.kw({ key: ((e) => { let $t1, $t2; return $.add($.abs($.sub($.int(($.t($t1 = e.get("x")) ? $t1 : 0)), tx)), $.abs($.sub($.int(($.t($t2 = e.get("y")) ? $t2 : 0)), ty))); }) }));
}
_WORD = re.compile("\\w{3,}", re.U);
export function _printed(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let parts;
  parts = re.split("[\\x00-\\x1f\\x7f]+", text);
  return (() => { const $r = []; for (const p of $.iter((function* ($first) { for (const x of $.iter($first)) { yield _norm(x); } })($.iter(parts)))) { if (!$.t(p)) continue; $r.push(p); } return $r; })();
}
export function leaves_field(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return $.any((function* ($first) { for (const ch of $.iter($first)) { yield $.eq(unicodedata.category(ch), "Cc"); } })($.iter(text)));
}
export function holds_text(value, text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value, text] = $.bindKw(arguments, ["value", "text"]);
  let parts, have, part, p, words, found;
  parts = _printed(text);
  if (!$.t(parts)) {
    return null;
  }
  have = $m.casefold(_norm(value));
  for (part of $.iter(parts)) {
    p = $m.casefold(part);
    if ($.in_(p, have)) {
      continue;
    }
    words = _WORD.findall(p);
    if (!$.t(words)) {
      return null;
    }
    found = $.sum((function* ($first) { for (const w of $.iter($first)) { if (!$.in_(w, have)) continue; yield 1; } })($.iter(words)));
    if ($.lt($.mul(found, 5), ($.len(words) * 4))) {
      return false;
    }
  }
  return true;
}
export function _doubled(value, text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value, text] = $.bindKw(arguments, ["value", "text"]);
  let t, v;
  t = $m.casefold(re.sub("\\s+", "", _norm(text)));
  v = $m.casefold(re.sub("\\s+", "", _norm(value)));
  return ($.ge($.len(t), 3) && $.ge($.len(v), (2 * $.len(t))) && $.eq(v, $.mul(t, $.floordiv($.len(v), $.len(t)))));
}
export function _quote(s) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [s] = $.bindKw(arguments, ["s"]);
  s = _norm(s);
  if (!$.t(s)) {
    return "nothing";
  }
  if ($.gt($.len(s), HOLDS_CHARS)) {
    s = $.add($.slice(s, null, $.sub(HOLDS_CHARS, 1)), "…");
  }
  return $.add($.add("\"", $m.replace(s, "\"", "'")), "\"");
}
export function _describe(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let role, name, $t1, $t2;
  role = $.str(($.t($t1 = el.get("role")) ? $t1 : ""));
  role = ($.t($t2 = $m.lower(($m.startswith(role, "AX") ? $.slice(role, 2) : role))) ? $t2 : "field");
  name = _name(el);
  return ($.t(name) ? ($.fmt(role) + " \"" + $.fmt($.slice(name, null, 60)) + "\"") : role);
}
export function is_secure(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let $t1, $t2;
  if (!$.isinstance(el, $.dict)) {
    return false;
  }
  return ($.in_($.str(($.t($t1 = el.get("role")) ? $t1 : "")), SECURE_ROLES) || $.in_($.str(($.t($t2 = el.get("subrole")) ? $t2 : "")), SECURE_ROLES) || (el.get("secure") === true));
}
const $default1_redact = ((s) => s);
export function judge_text(...$args) {
  let [line, text, field_after, secure, mail_body, client_checked, field_before, redact, quote_value] = $.params($args, ["line", "text", "field_after"], false, ["secure", "mail_body", "client_checked", "field_before", "redact", "quote_value"], false);
  if (field_before === undefined) field_before = null;
  if (redact === undefined) redact = $default1_redact;
  if (quote_value === undefined) quote_value = true;
  let value, ok, unchanged_ok, before, unchanged, holds, fb;
  if (($.t(secure) || $.t(is_secure(field_after)) || $.t(is_secure(field_before)))) {
    return Readback(OK, "secure", $.kw({ note: SECURE_NOT_READ }));
  }
  if ($.t(leaves_field(text))) {
    return Readback(UNREAD, "text");
  }
  if ($.t(mail_body)) {
    return Readback(($.t(client_checked) ? OK : UNREAD), "text");
  }
  if ((field_after == null)) {
    return Readback(UNREAD, "text");
  }
  value = field_after.get("value");
  if ((!$.isinstance(value, $.str) || (!$.t(_norm(value)) && $.t(client_checked)))) {
    return Readback(UNREAD, "text");
  }
  ok = holds_text(value, text);
  if (($.t(ok) && $.in_(role_key(field_after.get("role")), SINGLE_LINE_KEYS) && $.t(_doubled(value, text)))) {
    ok = false;
    unchanged_ok = true;
  } else {
    unchanged_ok = false;
  }
  if ((!$.t(ok) && $.t(client_checked) && !$.t(unchanged_ok))) {
    return Readback(UNREAD, "text");
  }
  if (((ok == null) || $.t(ok))) {
    return Readback(($.t(ok) ? OK : UNREAD), "text");
  }
  before = ($.isinstance(field_before, $.dict) ? field_before.get("value") : null);
  unchanged = ($.isinstance(before, $.str) && $.eq(_norm(before), _norm(value)));
  if (($.t(_norm(value)) && !$.t(unchanged) && !$.t(unchanged_ok))) {
    return Readback(UNREAD, "text");
  }
  holds = ($.t(quote_value) ? _quote(redact(value)) : "something else (not shown)");
  fb = $m.format(TEXT_NOT_IN_FIELD, $.kw({ line, field: _describe(field_after), holds, rest: REST_NOT_RUN }));
  return Readback(FAILED, "text", $.kw({ note: "text not in the field", feedback: fb }));
}
export function judge_change(...$args) {
  let [line, before, after, moved, fresh] = $.params($args, ["line", "before", "after"], false, ["moved", "fresh"], false);
  if (fresh === undefined) fresh = true;
  if (((before == null) || (after == null) || !$.t(fresh))) {
    return Readback(UNREAD, "change");
  }
  if (($.t(moved) || !$.eq(before, after))) {
    return Readback(OK, "change");
  }
  return Readback(FAILED, "change", $.kw({ note: "did nothing", feedback: $m.format(DID_NOTHING, $.kw({ line, rest: REST_NOT_RUN })) }));
}
export function _on_off(value) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value] = $.bindKw(arguments, ["value"]);
  return $.dictOf(["1", "on"], ["0", "off"], ["true", "on"], ["false", "off"]).get($m.casefold(value), _quote(value));
}
export function judge_toggle(...$args) {
  let [line, before, after, fresh] = $.params($args, ["line", "before", "after"], false, ["fresh"], false);
  if (fresh === undefined) fresh = true;
  let b, a, now, fb;
  if (((before == null) || (after == null) || !$.t(fresh))) {
    return Readback(UNREAD, "change");
  }
  [b, a] = $.unpack($.tup(_norm(before.get("value")), _norm(after.get("value"))), 2);
  if ((!$.t(b) && !$.t(a))) {
    return Readback(UNREAD, "change");
  }
  if (!$.eq(a, b)) {
    now = $m.format(TOGGLE_NOW, $.kw({ line, control: _describe(after), state: _on_off(a) }));
    return Readback(OK, "change", $.kw({ feedback: now }));
  }
  if (($.in_(role_key(after.get("role")), SELECT_KEYS) && $.eq(_on_off(a), "on"))) {
    return Readback(UNREAD, "change");
  }
  fb = $m.format(TOGGLE_NOT_MOVED, $.kw({ line, control: _describe(after), value: _quote(a), rest: REST_NOT_RUN }));
  return Readback(FAILED, "change", $.kw({ note: "did nothing", feedback: fb }));
}
export function judge_value(line, before, after) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [line, before, after] = $.bindKw(arguments, ["line", "before", "after"]);
  let b, a, fb;
  if (((before == null) || (after == null))) {
    return Readback(UNREAD, "value");
  }
  [b, a] = $.unpack($.tup(_norm(before.get("value")), _norm(after.get("value"))), 2);
  if ((!$.t(b) && !$.t(a))) {
    return Readback(UNREAD, "value");
  }
  if (!$.eq(a, b)) {
    return Readback(OK, "value");
  }
  fb = $m.format(VALUE_NOT_MOVED, $.kw({ line, control: _describe(after), value: _quote(a), rest: REST_NOT_RUN }));
  return Readback(FAILED, "value", $.kw({ note: "did nothing", feedback: fb }));
}
Context = $.cls(class Context extends $.PyObject {
});
$.dataclass(Context, [["read"], ["stopping"], ["changes"], ["before"], ["changes0"], ["target"], ["secure", false], ["mail_body", false], ["client_checked", false], ["focus_moved", false], ["fresh_frame", (() => true)], ["redact", ((s) => s)], ["quote_value", true], ["wait_s", READBACK_WAIT_S], ["sleep", asyncio.sleep]], {"floats": ["wait_s"]});
Context.__module__ = "freefall.brain.readback";
export function* _pause(ctx, s, until) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ctx, s, until] = $.bindKw(arguments, ["ctx", "s", "until"]);
  let end, left;
  end = $.min($.add(time.monotonic(), s), until);
  while (!$.t(ctx.stopping())) {
    left = $.sub(end, time.monotonic());
    if ($.le(left, 0)) {
      return true;
    }
    yield* ctx.sleep($.min(POLL_S, left));
  }
  return false;
}
export function* _read(ctx, until) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ctx, until] = $.bindKw(arguments, ["ctx", "until"]);
  let left, $t1, $t2, $t3, $t4;
  left = $.sub(until, time.monotonic());
  if (($.le(left, 0) || $.t(ctx.stopping()))) {
    return null;
  }
  try {
    $t1 = asyncio.timeout(left);
    yield* $t1.__aenter__();
    $t2 = true;
    try {
      return (yield* ctx.read());
    } catch ($e3) {
      $t2 = false;
      if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
    } finally {
      if ($t2) yield* $t1.__aexit__(null, null, null);
    }
  } catch ($e4) {
    const $e = $.exc($e4);
    if ($.isinstance($e, $.Exception)) {
      return null;
    } else {
      throw $e4;
    }
  }
}
export function _moved(ctx) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ctx] = $.bindKw(arguments, ["ctx"]);
  let now;
  if ($.t(ctx.focus_moved)) {
    return true;
  }
  now = ctx.changes();
  return ((ctx.changes0 != null) && (now != null) && $.gt(now, ctx.changes0));
}
export function _label_toggle(ctx) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ctx] = $.bindKw(arguments, ["ctx"]);
  let t, $t1, $t2, $t3;
  t = ($.t($t1 = ctx.target) ? $t1 : $.dictOf());
  return ($.t($t3 = $.eq(role_key(t.get("role")), "button")) ? ($.t($t2 = $.in_($m.casefold(_name(t)), LABEL_TOGGLES)) ? _placed(t) : $t2) : $t3);
}
export function _placed(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  return $.all((function* ($first) { for (const k of $.iter($first)) { yield $.isinstance(el.get(k), $.int); } })($.iter($.tup("x", "y"))));
}
export function relabeled(line, target, after) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [line, target, after] = $.bindKw(arguments, ["line", "target", "after"]);
  let role, name, e, now;
  if ((!$.isinstance(target, $.dict) || !$.t(after) || !$.t(_placed(target)))) {
    return null;
  }
  [role, name] = $.unpack($.tup(role_key(target.get("role")), _name(target)), 2);
  for (e of $.iter(after)) {
    if ((!$.isinstance(e, $.dict) || !$.eq(role_key(e.get("role")), role) || !$.t(_placed(e)))) {
      continue;
    }
    if (($.le($.abs($.sub($.getitem(e, "x"), $.getitem(target, "x"))), PLACE_PX) && $.le($.abs($.sub($.getitem(e, "y"), $.getitem(target, "y"))), PLACE_PX))) {
      now = _name(e);
      if (($.t(now) && !$.eq(now, name))) {
        return Readback(OK, "change", $.kw({ feedback: $m.format(RELABELED, $.kw({ line, label: _quote(now) })) }));
      }
    }
  }
  return null;
}
export function _toggle(ctx) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ctx] = $.bindKw(arguments, ["ctx"]);
  let $t1;
  return $.in_(role_key(($.t($t1 = ctx.target) ? $t1 : $.dictOf()).get("role")), TOGGLE_KEYS);
}
export function _judge(kind, line, text, ctx, after) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [kind, line, text, ctx, after] = $.bindKw(arguments, ["kind", "line", "text", "ctx", "after"]);
  let fresh, out;
  if ($.eq(kind, "text")) {
    return judge_text(line, text, find(after, ctx.target), $.kw({ secure: false, mail_body: false, client_checked: ctx.client_checked, field_before: find(ctx.before, ctx.target), redact: ctx.redact, quote_value: ctx.quote_value }));
  }
  if ($.eq(kind, "value")) {
    return judge_value(line, find(ctx.before, ctx.target), find(after, ctx.target));
  }
  fresh = ctx.fresh_frame();
  if (($.t(_label_toggle(ctx)) && ((out = relabeled(line, ctx.target, after)) != null))) {
    return out;
  }
  if ($.t(_toggle(ctx))) {
    return judge_toggle(line, find(ctx.before, ctx.target), find(after, ctx.target), $.kw({ fresh }));
  }
  return judge_change(line, signature(ctx.before), signature(after), $.kw({ moved: _moved(ctx), fresh }));
}
export function* read_back(kind, line, text, ctx) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [kind, line, text, ctx] = $.bindKw(arguments, ["kind", "line", "text", "ctx"]);
  let t0, until, reads, done, after, last, $t1;
  t0 = time.monotonic();
  until = $.add(t0, ctx.wait_s);
  reads = 0;
  done = function done(rb) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rb] = $.bindKw(arguments, ["rb"]);
    rb.waited_s = $.round($.sub(time.monotonic(), t0), 3);
    rb.reads = reads;
    return rb;
  };
  if (($.eq(kind, "text") && ($.t(ctx.secure) || $.t(ctx.mail_body) || $.t(leaves_field(text)) || $.t(is_secure(ctx.target))))) {
    return done(judge_text(line, text, null, $.kw({ secure: ($.t($t1 = ctx.secure) ? $t1 : is_secure(ctx.target)), mail_body: ctx.mail_body, client_checked: ctx.client_checked })));
  }
  if (!$.t((yield* _pause(ctx, FIRST_READ_S, until)))) {
    return done(Readback(UNREAD, kind, $.kw({ note: "stopped" })));
  }
  while (true) {
    if (($.eq(kind, "change") && $.t(_moved(ctx)) && !$.t(_toggle(ctx)) && !$.t(_label_toggle(ctx)))) {
      return done(Readback(OK, "change"));
    }
    after = (yield* _read(ctx, until));
    reads += 1;
    if ($.t(ctx.stopping())) {
      return done(Readback(UNREAD, kind, $.kw({ note: "stopped" })));
    }
    last = _judge(kind, line, text, ctx, after);
    if ((!$.eq(last.status, FAILED) || $.ge($.add(time.monotonic(), POLL_S), until))) {
      return done(last);
    }
    if (!$.t((yield* _pause(ctx, $.max(POLL_S, $.truediv($.sub(until, time.monotonic()), 2)), until)))) {
      return done(Readback(UNREAD, kind, $.kw({ note: "stopped" })));
    }
  }
}
export const $set = (name, value) => {
  switch (name) {
    case "_keys": _keys = value; break;
    case "kind_of": kind_of = value; break;
    case "role_key": role_key = value; break;
    case "_norm": _norm = value; break;
    case "_name": _name = value; break;
    case "row": row = value; break;
    case "signature": signature = value; break;
    case "find": find = value; break;
    case "_printed": _printed = value; break;
    case "leaves_field": leaves_field = value; break;
    case "holds_text": holds_text = value; break;
    case "_doubled": _doubled = value; break;
    case "_quote": _quote = value; break;
    case "_describe": _describe = value; break;
    case "is_secure": is_secure = value; break;
    case "judge_text": judge_text = value; break;
    case "judge_change": judge_change = value; break;
    case "_on_off": _on_off = value; break;
    case "judge_toggle": judge_toggle = value; break;
    case "judge_value": judge_value = value; break;
    case "_pause": _pause = value; break;
    case "_read": _read = value; break;
    case "_moved": _moved = value; break;
    case "_label_toggle": _label_toggle = value; break;
    case "_placed": _placed = value; break;
    case "relabeled": relabeled = value; break;
    case "_toggle": _toggle = value; break;
    case "_judge": _judge = value; break;
    case "read_back": read_back = value; break;
    case "READBACK_WAIT_S": READBACK_WAIT_S = value; break;
    case "FIRST_READ_S": FIRST_READ_S = value; break;
    case "POLL_S": POLL_S = value; break;
    case "HOLDS_CHARS": HOLDS_CHARS = value; break;
    case "SECURE_ROLES": SECURE_ROLES = value; break;
    case "TEXT_ROLES": TEXT_ROLES = value; break;
    case "VALUE_ROLES": VALUE_ROLES = value; break;
    case "ARROWS": ARROWS = value; break;
    case "MODIFIERS": MODIFIERS = value; break;
    case "PRESS_KEYS": PRESS_KEYS = value; break;
    case "QUIET_CHORD_KEYS": QUIET_CHORD_KEYS = value; break;
    case "MAIL_APPS": MAIL_APPS = value; break;
    case "MAIL_BODY_ROLES": MAIL_BODY_ROLES = value; break;
    case "OK": OK = value; break;
    case "FAILED": FAILED = value; break;
    case "UNREAD": UNREAD = value; break;
    case "REST_NOT_RUN": REST_NOT_RUN = value; break;
    case "SECURE_NOT_READ": SECURE_NOT_READ = value; break;
    case "TEXT_NOT_IN_FIELD": TEXT_NOT_IN_FIELD = value; break;
    case "DID_NOTHING": DID_NOTHING = value; break;
    case "TOGGLE_NOT_MOVED": TOGGLE_NOT_MOVED = value; break;
    case "TOGGLE_ROLES": TOGGLE_ROLES = value; break;
    case "_ROLE_ALIASES": _ROLE_ALIASES = value; break;
    case "TOGGLE_KEYS": TOGGLE_KEYS = value; break;
    case "SELECT_KEYS": SELECT_KEYS = value; break;
    case "TOGGLE_NOW": TOGGLE_NOW = value; break;
    case "SINGLE_LINE_KEYS": SINGLE_LINE_KEYS = value; break;
    case "LABEL_TOGGLES": LABEL_TOGGLES = value; break;
    case "RELABELED": RELABELED = value; break;
    case "PLACE_PX": PLACE_PX = value; break;
    case "VALUE_NOT_MOVED": VALUE_NOT_MOVED = value; break;
    case "Readback": Readback = value; break;
    case "_WORD": _WORD = value; break;
    case "Context": Context = value; break;
    default: throw new $.AttributeError(name);
  }
};
