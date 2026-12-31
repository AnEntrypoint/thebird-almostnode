import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as unicodedata from "../../py/unicodedata.js";
export const __name__ = "freefall.brain.start_launch";
export let HIDDEN_CATEGORIES, NOTE, REASON, VOID_OTHER_LINE, VOID_TURN, VOID_TYPE_FAILED, VOID_SEARCH_CLOSED, VOID_REASON, MAX_TEXT, MAX_WAIT_MS, MORE, StartLaunch;
HIDDEN_CATEGORIES = $.frozenset($.setOf("Cc", "Cf", "Zl", "Zp", "Cs", "Co", "Cn"));
NOTE = "\nStart-menu launch: press win, type \"{text}\", press return. Return launches what the Start search finds for \"{text}\".";
REASON = "asks once for the whole Start-menu launch above: press win, type that name, press return";
VOID_OTHER_LINE = "another line came before the Return";
VOID_TURN = "the turn ended";
VOID_TYPE_FAILED = "the typed line did not run";
VOID_SEARCH_CLOSED = "the Start search is not in front";
VOID_REASON = "the Return asks for another reason";
MAX_TEXT = 60;
MAX_WAIT_MS = 3000;
export function _keys(cmd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
  if (!$.eq(cmd.verb, "press")) {
    return null;
  }
  return (() => { const $r = $.setOf(); for (const k of $.iter(cmd.args.get("keys", $.tup()))) { $r.add($m.lower($.str(k))); } return $r; })();
}
export function is_start_key(cmd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
  return $.eq(_keys(cmd), $.setOf("cmd"));
}
export function is_return(cmd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
  return $.eq(_keys(cmd), $.setOf("return"));
}
export function typed_name(cmd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
  let text;
  if ((!$.eq(cmd.verb, "type") || !$.eq($.setOf_(cmd.args), $.setOf("text")))) {
    return null;
  }
  text = cmd.args.get("text");
  if ((!$.isinstance(text, $.str) || !$.t($m.strip(text)) || $.gt($.len(text), MAX_TEXT))) {
    return null;
  }
  if ($.any((function* ($first) { for (const ch of $.iter($first)) { yield $.in_(unicodedata.category(ch), HIDDEN_CATEGORIES); } })($.iter(text)))) {
    return null;
  }
  return text;
}
export function is_short_wait(cmd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
  let ms;
  ms = ($.eq(cmd.verb, "wait") ? cmd.args.get("ms") : null);
  return ($.eq($.setOf_(cmd.args), $.setOf("ms")) && $.isinstance(ms, $.tup($.int, $.float)) && ($.le(0, ms) && $.le(ms, MAX_WAIT_MS)));
}
MORE = "more";
export function _rest(lines, typed) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [lines, typed] = $.bindKw(arguments, ["lines", "typed"]);
  let i, n, text, step, name;
  [i, n, text] = $.unpack($.tup(0, $.len(lines), ""), 3);
  for (step of $.iter(($.t(typed) ? $.tup("type", "return") : $.tup("return")))) {
    while (($.lt(i, n) && $.t(is_short_wait($.getitem(lines, i))))) {
      i += 1;
    }
    if ($.ge(i, n)) {
      return MORE;
    }
    if ($.eq(step, "type")) {
      name = typed_name($.getitem(lines, i));
      if ((name == null)) {
        return null;
      }
      text = name;
    } else if (!$.t(is_return($.getitem(lines, i)))) {
      return null;
    }
    i += 1;
  }
  return text;
}
export function planned(start, after) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [start, after] = $.bindKw(arguments, ["start", "after"]);
  if (!$.t(is_start_key(start))) {
    return null;
  }
  return _rest($.list(after), $.kw({ typed: true }));
}
export function planned_in_open_search(typed, after) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [typed, after] = $.bindKw(arguments, ["typed", "after"]);
  let text, rest;
  text = typed_name(typed);
  if ((text == null)) {
    return null;
  }
  rest = _rest($.list(after), $.kw({ typed: false }));
  return ($.eq(rest, "") ? text : rest);
}
StartLaunch = $.cls(class StartLaunch extends $.PyObject {
  waits(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let $t1;
    return ($.t($t1 = $.in_(self.stage, $.tup("type", "return"))) ? is_short_wait(cmd) : $t1);
  }
  expects(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    if ($.eq(self.stage, "win")) {
      return is_start_key(cmd);
    }
    if ($.eq(self.stage, "type")) {
      return $.eq(typed_name(cmd), self.text);
    }
    if ($.eq(self.stage, "return")) {
      return is_return(cmd);
    }
    return false;
  }
});
$.dataclass(StartLaunch, [["text"], ["turn"], ["stage", "type"], ["typed_ok", false], ["typed_at", 0.0]], {"floats": ["typed_at"]});
StartLaunch.__module__ = "freefall.brain.start_launch";
export const $set = (name, value) => {
  switch (name) {
    case "_keys": _keys = value; break;
    case "is_start_key": is_start_key = value; break;
    case "is_return": is_return = value; break;
    case "typed_name": typed_name = value; break;
    case "is_short_wait": is_short_wait = value; break;
    case "_rest": _rest = value; break;
    case "planned": planned = value; break;
    case "planned_in_open_search": planned_in_open_search = value; break;
    case "HIDDEN_CATEGORIES": HIDDEN_CATEGORIES = value; break;
    case "NOTE": NOTE = value; break;
    case "REASON": REASON = value; break;
    case "VOID_OTHER_LINE": VOID_OTHER_LINE = value; break;
    case "VOID_TURN": VOID_TURN = value; break;
    case "VOID_TYPE_FAILED": VOID_TYPE_FAILED = value; break;
    case "VOID_SEARCH_CLOSED": VOID_SEARCH_CLOSED = value; break;
    case "VOID_REASON": VOID_REASON = value; break;
    case "MAX_TEXT": MAX_TEXT = value; break;
    case "MAX_WAIT_MS": MAX_WAIT_MS = value; break;
    case "MORE": MORE = value; break;
    case "StartLaunch": StartLaunch = value; break;
    default: throw new $.AttributeError(name);
  }
};
