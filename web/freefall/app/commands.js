import * as $ from "../py/rt.js";
import * as $m from "../py/methods.js";
import * as re from "../py/re.js";
import * as draw from "./draw.js";
import { replace } from "../py/dataclasses.js";
import { Union } from "../py/typing.js";
import { MODIFIERS, normalize_key, parse_combo } from "./act/keys.js";
import { link_error } from "./open_links.js";
import { remember as remember_typed } from "./typed_text.js";
export const __name__ = "freefall.commands";
export let INK_VERBS, VERBS, VERB_ALIASES, ELEMENT_VERBS, NAMED_VERB, MUTATING, POINTER, MAX_STROKES_PER_TURN, MAX_STROKE_POINTS, RECT_VERBS, SHOW_VERBS, ELEMENT_REF_VERBS, COORD_VERBS, GUIDE_VERBS, STRING_VERBS, MAX_WAIT_MS, MIN_COPY_PX, MAX_TYPE_CHARS, MAX_ACT_LINES, MAX_POINT_CHARS, MAX_OPEN_CHARS, MAX_LABEL_CHARS, MAX_ELEMENT_ID, _ELEMENT, _TWO_WORD_CLICK, NAME_KEYS, Command, Rejected, Parsed, _PREFIX, _NUM, _SMART, _ECHO_STATUS, _ECHO, _QUOTED, _TYPE_ECHO, _NAMED_LINE, COPY_TOO_SMALL, PIXELS, NORM1000, COORDINATE_SPACES, GRID, THINK_OPEN, THINK_CLOSE, THINK_UNCLOSED, LineParser;
INK_VERBS = draw.DRAW_VERBS;
VERBS = $.or_($.setOf("move", "click", "double", "drag", "scroll", "type", "press", "hold", "release", "wait", "inspect", "say", "done", "task", "note", "point", "focus", "open", "ink", "copy"), INK_VERBS);
VERB_ALIASES = $.or_($.dictOf(["doubleclick", "double"], ["double_click", "double"], ["dblclick", "double"], ["rightclick", "click"], ["right_click", "click"], ["mouse_move", "move"], ["hover", "move"], ["key", "press"], ["hotkey", "press"], ["keypress", "press"], ["sleep", "wait"], ["finish", "done"], ["write", "type"]), draw.DRAW_ALIASES);
ELEMENT_VERBS = $.setOf("el_press", "el_type", "el_focus");
NAMED_VERB = "el_named";
MUTATING = $.or_($.setOf("click", "double", "drag", "type", "press", "hold", "scroll", "open", "copy", NAMED_VERB), ELEMENT_VERBS);
POINTER = $.setOf("move", "click", "double", "drag", "scroll", "inspect");
MAX_STROKES_PER_TURN = 6;
MAX_STROKE_POINTS = 40;
RECT_VERBS = $.setOf("inspect", "highlight", "copy");
SHOW_VERBS = $.or_($.setOf("point_at", "el_point"), draw.ALL_DRAW_VERBS);
ELEMENT_REF_VERBS = $.or_($.or_(ELEMENT_VERBS, $.setOf("el_point")), draw.ELEMENT_DRAW_VERBS);
COORD_VERBS = $.or_(POINTER, $.setOf("point_at", "circle", "arrow", "highlight", "copy"));
GUIDE_VERBS = $.or_($.setOf("say", "done", "note", "task", "wait", "inspect"), SHOW_VERBS);
STRING_VERBS = $.setOf("type", "say", "done", "note", "point", "open");
MAX_WAIT_MS = 10000;
MIN_COPY_PX = 8;
MAX_TYPE_CHARS = 2000;
MAX_ACT_LINES = 12;
MAX_POINT_CHARS = 200;
MAX_OPEN_CHARS = 200;
MAX_LABEL_CHARS = 120;
MAX_ELEMENT_ID = 100000;
_ELEMENT = re.compile("#(\\d{1,6})\\b(.*)$", re.S);
_TWO_WORD_CLICK = re.compile("^[\\s-]*click\\b(.*)$", $.or_(re.I, re.S));
export function quote(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let s;
  s = $m.replace($m.replace($m.replace($m.replace(text, "\\", "\\\\"), "\"", "\\\""), "\n", "\\n"), "\t", "\\t");
  return ("\"" + $.fmt(s) + "\"");
}
NAME_KEYS = $.tup("title", "label", "placeholder", "help", "id");
export function element_name(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let k, v;
  for (k of $.iter(NAME_KEYS)) {
    v = el.get(k);
    if (($.isinstance(v, $.str) && $.t($m.strip(v)))) {
      return $m.strip(v);
    }
  }
  return "";
}
export function element_role(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let r, $t1, $t2;
  r = $.str(($.t($t1 = el.get("role")) ? $t1 : ""));
  return ($.t($t2 = $m.lower(($m.startswith(r, "AX") ? $.slice(r, 2) : r))) ? $t2 : "element");
}
export function element_describe(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let name, ancestor;
  name = element_name(el);
  if ($.t(name)) {
    return ($.fmt(element_role(el)) + " " + $.fmt(quote($.slice(name, null, 80))));
  }
  ancestor = el.get("ancestor");
  if (($.isinstance(ancestor, $.str) && $.t($m.strip(ancestor)))) {
    return ($.fmt(element_role(el)) + " in " + $.fmt(quote($.slice($m.strip(ancestor), null, 80))));
  }
  return element_role(el);
}
export function element_names(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let out, v, a;
  out = (() => { const $r = []; for (const k of $.iter(NAME_KEYS)) { if (!($.isinstance((v = el.get(k)), $.str) && $.t($m.strip(v)))) continue; $r.push($m.strip(v)); } return $r; })();
  if ((!$.t(out) && $.isinstance((a = el.get("ancestor")), $.str) && $.t($m.strip(a)))) {
    $m.append(out, $m.strip(a));
  }
  return out;
}
export function element_dialog(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let d;
  d = el.get("dialog");
  return ($.isinstance(d, $.str) ? $m.strip(d) : "");
}
export function command_element(cmd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
  return ($.in_(cmd.verb, ELEMENT_REF_VERBS) ? cmd.args.get("element") : null);
}
export function element_text(cmd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
  let el;
  el = command_element(cmd);
  return ($.t(el) ? element_describe(el) : "");
}
export function describe_command(cmd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
  let what;
  what = element_text(cmd);
  return ($.t(what) ? ($.fmt($.attr(cmd, "raw")) + " (" + $.fmt(what) + ")") : $.attr(cmd, "raw"));
}
Command = $.cls(class Command extends $.PyObject {
  summary() {
    const self = this;
    return $.attr(self, "raw");
  }
  get as_written() {
    const self = this;
    let $t1;
    return ($.t($t1 = self.source) ? $t1 : $.attr(self, "raw"));
  }
});
$.dataclass(Command, [["verb"], ["args"], ["raw"], ["index", 0], ["source", null], ["comment", null]], {});
Command.__module__ = "freefall.commands";
Rejected = $.cls(class Rejected extends $.PyObject {
});
$.dataclass(Rejected, [["raw"], ["reason"], ["index", 0]], {});
Rejected.__module__ = "freefall.commands";
Parsed = null;
_PREFIX = re.compile("^\\s*(?:[-*•>]+\\s*|\\d+[.)]\\s+|`+)?");
_NUM = "-?\\d+(?:\\.\\d+)?";
_SMART = $.str.maketrans($.dictOf(["“", "\""], ["”", "\""], ["„", "\""], ["‘", "'"], ["’", "'"]));
export function _unquote(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let s, out, i, ch, nxt;
  s = $m.strip(text);
  if (($.ge($.len(s), 2) && $.eq($.getitem(s, 0), $.getitem(s, -1)) && $.in_($.getitem(s, 0), "\"'"))) {
    s = $.slice(s, 1, -1);
    [out, i] = $.unpack($.tup([], 0), 2);
    while ($.lt(i, $.len(s))) {
      ch = $.getitem(s, i);
      if (($.eq(ch, "\\") && $.lt($.add(i, 1), $.len(s)))) {
        nxt = $.getitem(s, $.add(i, 1));
        $m.append(out, $.dictOf(["n", "\n"], ["t", "\t"], ["\"", "\""], ["'", "'"], ["\\", "\\"]).get(nxt, $.add("\\", nxt)));
        i += 2;
        continue;
      }
      $m.append(out, ch);
      i += 1;
    }
    return $m.join("", out);
  }
  return s;
}
export function _quote_end(s) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [s] = $.bindKw(arguments, ["s"]);
  let i;
  if ((!$.t(s) || !$.in_($.getitem(s, 0), "\"'"))) {
    return -1;
  }
  i = 1;
  while ($.lt(i, $.len(s))) {
    if ($.eq($.getitem(s, i), "\\")) {
      i += 2;
      continue;
    }
    if ($.eq($.getitem(s, i), $.getitem(s, 0))) {
      return i;
    }
    i += 1;
  }
  return -1;
}
export function _unterminated_quote(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let s;
  s = $m.strip(text);
  return ($.bool(s) && $.in_($.getitem(s, 0), "\"'") && $.lt(_quote_end(s), 0));
}
export function _after_quote(rest) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rest] = $.bindKw(arguments, ["rest"]);
  let s, end;
  s = $m.strip(rest);
  end = _quote_end(s);
  return ($.gt(end, 0) ? $m.strip($.slice(s, $.add(end, 1))) : "");
}
export function _quoted_then_prose(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let s, i;
  s = $m.strip(text);
  if (($.lt($.len(s), 2) || !$.in_($.getitem(s, 0), "\"'") || $.eq($.getitem(s, -1), $.getitem(s, 0)))) {
    return null;
  }
  i = 1;
  while ($.lt(i, $.len(s))) {
    if ($.eq($.getitem(s, i), "\\")) {
      i += 2;
      continue;
    }
    if ($.eq($.getitem(s, i), $.getitem(s, 0))) {
      return ($.t($m.strip($.slice(s, $.add(i, 1)))) ? $.slice(s, null, $.add(i, 1)) : null);
    }
    i += 1;
  }
  return null;
}
export function _clean(line) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [line] = $.bindKw(arguments, ["line"]);
  let s;
  s = $m.strip($m.translate(line, _SMART));
  s = _PREFIX.sub("", s, $.kw({ count: 1 }));
  s = $m.strip($m.rstrip(s, "`"));
  s = re.sub("^([A-Za-z_]+)\\((.*)\\)\\s*;?$", "\\1 \\2", s);
  return s;
}
export function _strip_notes(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let out, stack, quote, escaped, ch;
  out = [];
  stack = [];
  quote = null;
  escaped = false;
  for (ch of $.iter(text)) {
    if ((quote != null)) {
      if (!$.t(stack)) {
        $m.append(out, ch);
      }
      if (($.eq(quote, "\"") && $.t(escaped))) {
        escaped = false;
      } else if (($.eq(quote, "\"") && $.eq(ch, "\\"))) {
        escaped = true;
      } else if ($.eq(ch, quote)) {
        quote = null;
      }
      continue;
    }
    if ($.t(stack)) {
      if ($.in_(ch, "\"'")) {
        quote = ch;
      } else if ($.in_(ch, "([")) {
        $m.append(stack, ch);
      } else if (($.eq(ch, ")") && $.eq($.getitem(stack, -1), "("))) {
        $m.pop(stack);
      } else if (($.eq(ch, "]") && $.eq($.getitem(stack, -1), "["))) {
        $m.pop(stack);
      }
      continue;
    }
    if ($.in_(ch, "\"'")) {
      quote = ch;
      $m.append(out, ch);
    } else if ($.in_(ch, "([")) {
      $m.append(stack, ch);
    } else {
      $m.append(out, ch);
    }
  }
  return $m.join("", out);
}
export function _trailing_command(tokens) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [tokens] = $.bindKw(arguments, ["tokens"]);
  let text, word, m, leading;
  if (!$.t(tokens)) {
    return false;
  }
  text = _strip_notes($m.join(" ", tokens));
  for (word of $.iter($m.split(text))) {
    m = re.match("([A-Za-z_]+)\\b", word);
    if ((m == null)) {
      continue;
    }
    leading = $m.lower(m.group(1));
    if ($.in_(VERB_ALIASES.get(leading, leading), VERBS)) {
      return true;
    }
  }
  return false;
}
export function _nums(tokens, n) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [tokens, n] = $.bindKw(arguments, ["tokens", "n"]);
  let out, t, value;
  if ($.lt($.len(tokens), n)) {
    return null;
  }
  out = [];
  for (t of $.iter($.slice(tokens, null, n))) {
    if (!$.t(re.fullmatch(_NUM, t))) {
      return null;
    }
    value = $.float(t);
    if (!($.le($.neg((2 ** 31)), value) && $.le(value, $.sub((2 ** 31), 1)))) {
      return null;
    }
    $m.append(out, $.round(value));
  }
  return out;
}
export function _label(tail) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [tail] = $.bindKw(arguments, ["tail"]);
  let text;
  tail = $m.strip(tail);
  if ($m.startswith(tail, ":")) {
    tail = $m.strip($.slice(tail, 1));
  }
  if (!$.t(tail)) {
    return "";
  }
  if (!($.ge($.len(tail), 2) && $.in_($.getitem(tail, 0), "\"'") && $.eq($.getitem(tail, -1), $.getitem(tail, 0)))) {
    return null;
  }
  text = $m.join(" ", $m.split(_unquote(tail)));
  if (($.gt($.len(text), MAX_LABEL_CHARS) || !$m.isprintable(text))) {
    return null;
  }
  return text;
}
_ECHO_STATUS = re.compile("\\s*\\([^()\\r\\n]{1,300}\\)$");
_ECHO = re.compile("on [a-z][a-z ]{0,40}?(?: (?:in )?\"(?:[^\"\\\\]|\\\\.)*\")?");
_QUOTED = re.compile("(?:\"(?:[^\"\\\\]|\\\\.)*\"|'(?:[^'\\\\]|\\\\.)*')", re.S);
_TYPE_ECHO = re.compile("(\"(?:[^\"\\\\]|\\\\.)*\"|'(?:[^'\\\\]|\\\\.)*')\\s+(on .*)", re.S);
export function _echoed(tail, el, named) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [tail, el, named] = $.bindKw(arguments, ["tail", "el", "named"]);
  if (named === undefined) named = false;
  let name, mine, bare;
  if (($.t(named) && $.t(_QUOTED.fullmatch(tail)))) {
    name = $m.translate(element_name(el), _SMART);
    return ($.bool(name) && $.in_(_unquote(tail), $.tup(name, $.slice(name, null, 80))));
  }
  mine = $m.translate(("on " + $.fmt(element_describe(el))), _SMART);
  bare = _ECHO_STATUS.sub("", tail);
  if ($.in_(mine, $.tup(tail, bare))) {
    return true;
  }
  return ($.t(_ECHO.fullmatch(bare)) ? false : null);
}
export function _element_line(verb, verb_raw, verb_word, rest, raw, index, elements) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [verb, verb_raw, verb_word, rest, raw, index, elements] = $.bindKw(arguments, ["verb", "verb_raw", "verb_word", "rest", "raw", "index", "elements"]);
  let bad, m, n, tail, text, label, echoed, el, words, same, said, kind, args, line, $t1;
  bad = function bad(reason) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [reason] = $.bindKw(arguments, ["reason"]);
    return Rejected($.kw({ raw, reason, index }));
  };
  m = _ELEMENT.match(rest);
  if (!$.t(m)) {
    return ($m.isupper($.getitem(verb_word, 0)) ? null : bad(($.fmt(verb) + " needs #N (an element id from the table)")));
  }
  [n, tail] = $.unpack($.tup($.int(m.group(1)), $m.strip(m.group(2))), 2);
  if (!($.le(1, n) && $.le(n, MAX_ELEMENT_ID))) {
    return bad(("no element #" + $.fmt(n) + " in the table"));
  }
  text = null;
  label = null;
  echoed = false;
  el = ((elements != null) ? elements.get(n) : null);
  if (($.isinstance(el, $.dict) && !$.eq(verb, "point") && !$.in_(verb_raw, $.setOf("rightclick", "right_click")))) {
    m = ($.eq(verb, "type") ? _TYPE_ECHO.fullmatch(tail) : null);
    words = ($.t(m) ? m.group(2) : (!$.eq(verb, "type") ? tail : ""));
    same = ($.t(words) ? _echoed(words, el, $.kw({ named: $.in_(verb, $.setOf("press", "click")) })) : null);
    if ((same === false)) {
      said = $.slice($m.removeprefix(_ECHO_STATUS.sub("", words), "on "), null, 100);
      return bad(("the line says #" + $.fmt(n) + " is " + $.fmt(said) + ", but #" + $.fmt(n) + " is " + $.fmt(element_describe(el)) + " now; nothing was sent"));
    }
    if ($.t(same)) {
      [echoed, tail] = $.unpack($.tup(true, ($.t(m) ? m.group(1) : "")), 2);
    }
  }
  if ($.eq(verb, "point")) {
    label = _label(tail);
    if ((label == null)) {
      return bad("point #N takes an optional quoted label: point #N \"label\"");
    }
    kind = "el_point";
  } else if ($.in_(verb, $.setOf("press", "click"))) {
    if (($.in_(verb_raw, $.setOf("rightclick", "right_click")) || $.t(tail))) {
      return bad("press #N takes no options; use coordinates for right or multiple clicks");
    }
    kind = "el_press";
  } else if ($.eq(verb, "focus")) {
    if ($.t(tail)) {
      return bad("focus #N takes no options");
    }
    kind = "el_focus";
  } else {
    if ($m.startswith(tail, ":")) {
      tail = $m.strip($.slice(tail, 1));
    }
    if (!($.ge($.len(tail), 2) && $.in_($.getitem(tail, 0), "\"'") && $.eq($.getitem(tail, -1), $.getitem(tail, 0)))) {
      return bad("type #N needs quoted text: type #N \"text\"");
    }
    text = _unquote(tail);
    if (!$.t(text)) {
      return bad("type needs text");
    }
    if ($.gt($.len(text), MAX_TYPE_CHARS)) {
      return bad(("type text longer than " + $.fmt(MAX_TYPE_CHARS) + " chars"));
    }
    kind = "el_type";
  }
  if ((elements == null)) {
    return bad("no element table this turn; use coordinates");
  }
  if (!$.isinstance(el, $.dict)) {
    return bad(("no element #" + $.fmt(n) + " in the table"));
  }
  if ((!$.in_(kind, $.setOf("el_focus", "el_point")) && (el.get("enabled") === false))) {
    return bad(("element #" + $.fmt(n) + " is disabled"));
  }
  args = $.dictOf(["el", n], ["element", el], ["table", $.getattr(elements, "table", null)]);
  if ($.eq(kind, "el_point")) {
    $.setitem(args, "label", ($.t($t1 = label) ? $t1 : $.slice(element_name(el), null, MAX_LABEL_CHARS)));
    line = $.add(("point #" + $.fmt(n)), ($.t(label) ? (" " + $.fmt(quote(label))) : ""));
  } else if ((text == null)) {
    line = ($.fmt(($.eq(kind, "el_focus") ? "focus" : "press")) + " #" + $.fmt(n));
  } else {
    $.setitem(args, "text", text);
    remember_typed(text);
    line = ("type #" + $.fmt(n) + " " + $.fmt(quote(text)));
  }
  return Command(kind, args, line, index, $.kw({ source: ((!$.eq(raw, line) && !$.t(echoed)) ? raw : null) }));
}
_NAMED_LINE = re.compile("(?:([A-Za-z][A-Za-z _-]{0,20}?)\\s+)?(\\\"(?:[^\\\"\\\\]|\\\\.)*\\\"|'(?:[^'\\\\]|\\\\.)*')\\s*$", re.S);
export function _named_line(verb_raw, rest, raw, index) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [verb_raw, rest, raw, index] = $.bindKw(arguments, ["verb_raw", "rest", "raw", "index"]);
  let m, bad, role, name, line, ROLE_WORDS, role_word;
  m = _NAMED_LINE.fullmatch($m.strip(rest));
  if (!$.t(m)) {
    return null;
  }
  ROLE_WORDS = $.module("freefall.named_press").ROLE_WORDS;
  role_word = $.module("freefall.named_press").role_word;
  bad = function bad(reason) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [reason] = $.bindKw(arguments, ["reason"]);
    return Rejected($.kw({ raw, reason, index }));
  };
  role = null;
  if ($.t(m.group(1))) {
    role = role_word(m.group(1));
    if ((role == null)) {
      return bad(("unknown role " + $.fmt($m.strip(m.group(1)), "", "r") + " in a named press; use one of " + $.fmt($m.join(", ", ROLE_WORDS))));
    }
  }
  if ($.in_(verb_raw, $.setOf("rightclick", "right_click"))) {
    return bad("a right click needs coordinates or #N; press \"Name\" presses a control");
  }
  name = $m.join(" ", $m.split(_unquote(m.group(2))));
  if (!$.t(name)) {
    return bad("press \"Name\" needs a name");
  }
  if (($.gt($.len(name), MAX_LABEL_CHARS) || !$m.isprintable(name))) {
    return bad(("press \"Name\" takes one control name of 1-" + $.fmt(MAX_LABEL_CHARS) + " printable chars"));
  }
  line = $.add($.add("press ", ($.t(role) ? ($.fmt(role) + " ") : "")), quote(name));
  return Command(NAMED_VERB, $.dictOf(["name", name], ["role", role]), line, index, $.kw({ source: (!$.eq(raw, line) ? raw : null) }));
}
export function _drop_comment(s) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [s] = $.bindKw(arguments, ["s"]);
  let m, verb, text, words, i, gap, ch, digit, end;
  m = re.match("([A-Za-z_]+)\\b(.*)$", s);
  if ((m == null)) {
    return s;
  }
  verb = $m.lower(m.group(1));
  if ($.in_(VERB_ALIASES.get(verb, verb), STRING_VERBS)) {
    text = $m.strip(m.group(2));
    text = ($m.startswith(text, ":") ? $m.strip($.slice(text, 1)) : text);
    if ((!$.t(text) || !$.in_($.getitem(text, 0), "\"'"))) {
      return s;
    }
  }
  words = 0;
  i = m.end(1);
  gap = true;
  while ($.lt(i, $.len(s))) {
    ch = $.getitem(s, i);
    if ($m.isspace(ch)) {
      gap = true;
      i += 1;
      continue;
    }
    if ($.t(gap)) {
      words += 1;
      gap = false;
      digit = $.in_($.slice(s, $.add(i, 1), $.add(i, 2)), $.tuple("0123456789"));
      if (($.ge(words, 2) && ($m.startswith(s, "//", i) || ($.eq(ch, "#") && !$.t(digit))))) {
        return $m.rstrip($.slice(s, null, i));
      }
    }
    if ($.in_(ch, "\"'")) {
      end = _quote_end($.slice(s, i));
      if ($.lt(end, 0)) {
        return s;
      }
      i = $.iadd(i, $.add(end, 1));
      continue;
    }
    i += 1;
  }
  return s;
}
COPY_TOO_SMALL = ("copy needs W and H of at least " + $.fmt(MIN_COPY_PX));
export function _copy_too_small(w, h) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [w, h] = $.bindKw(arguments, ["w", "h"]);
  return ($.lt(w, MIN_COPY_PX) || $.lt(h, MIN_COPY_PX));
}
export function parse_line(...$args) {
  let [line, width, height, index, elements, grid, named] = $.params($args, ["line"], false, ["width", "height", "index", "elements", "grid", "named"], false);
  if (width === undefined) width = null;
  if (height === undefined) height = null;
  if (index === undefined) index = 0;
  if (elements === undefined) elements = null;
  if (grid === undefined) grid = false;
  if (named === undefined) named = false;
  let s, cut, out;
  s = _clean(line);
  if ((!$.t(s) || $m.startswith(s, "#") || $m.startswith(s, "//"))) {
    return null;
  }
  cut = _drop_comment(s);
  out = _parse_cut(cut, $.kw({ width, height, index, elements, grid, named }));
  if (($.isinstance(out, Command) && !$.eq(cut, s))) {
    out = replace(out, $.kw({ comment: $m.strip($.slice(s, $.len(cut))) }));
  }
  return out;
}
export function _parse_cut(...$args) {
  let [s, width, height, index, elements, grid, named] = $.params($args, ["s"], false, ["width", "height", "index", "elements", "grid", "named"], false);
  if (grid === undefined) grid = false;
  if (named === undefined) named = false;
  let m, verb, rest, verb_raw, two, tail, out, raw, bad, in_bounds, verb_word, sub, sub_verb, named_verb, p, pm, xy, label, quoted, q, aside, text, error, tokens, button, count, t, tl, v, combo, key, _, tid, $t1;
  m = re.match("([A-Za-z_]+)\\b(.*)$", s);
  if (!$.t(m)) {
    return null;
  }
  verb = $m.lower(m.group(1));
  rest = $m.strip(m.group(2));
  verb_raw = verb;
  verb = VERB_ALIASES.get(verb, verb);
  if (($.in_(verb, $.setOf("double", "right")) && $.t((two = _TWO_WORD_CLICK.match(rest))))) {
    tail = $m.strip(two.group(1));
    if ($m.startswith(tail, "#")) {
      return Rejected($.kw({ raw: s, reason: ($.fmt(verb) + " click #N is not a command: write " + $.fmt(($.eq(verb, "double") ? "double X Y" : "click X Y right")) + " with the element's @X,Y from the table"), index }));
    }
    out = parse_line(($.fmt(($.eq(verb, "double") ? "double" : "rightclick")) + " " + $.fmt(tail)), $.kw({ width, height, index, elements, grid }));
    if ($.isinstance(out, Command)) {
      return Command(out.verb, out.args, format_command(out), index, $.kw({ source: s }));
    }
    return ($.isinstance(out, Rejected) ? replace(out, $.kw({ raw: s })) : null);
  }
  if (!$.in_(verb, VERBS)) {
    return null;
  }
  raw = s;
  bad = function bad(reason) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [reason] = $.bindKw(arguments, ["reason"]);
    return Rejected($.kw({ raw, reason, index }));
  };
  in_bounds = function in_bounds(x, y) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [x, y] = $.bindKw(arguments, ["x", "y"]);
    if (((width == null) || (height == null))) {
      return ($.ge(x, 0) && $.ge(y, 0));
    }
    return (($.le(0, x) && $.lt(x, width)) && ($.le(0, y) && $.lt(y, height)));
  };
  verb_word = m.group(1);
  if ($.eq(verb, "ink")) {
    sub = re.match("([A-Za-z_]+)\\b(.*)$", rest);
    sub_verb = ($.t(sub) ? draw.DRAW_ALIASES.get($m.lower(sub.group(1)), $m.lower(sub.group(1))) : "");
    if (!$.in_(sub_verb, INK_VERBS)) {
      return ($m.isupper($.getitem(verb_word, 0)) ? null : bad("ink needs a shape: box, circle, arrow, line, pen, clear..."));
    }
    [verb, rest] = $.unpack($.tup(sub_verb, $m.strip(sub.group(2))), 2);
  }
  if (($.eq(verb, "double") && $m.startswith(rest, "#"))) {
    return bad("double #N is not a command: write double X Y with the element's @X,Y from the table");
  }
  if (($.eq(verb, "focus") || ($.in_(verb, $.setOf("press", "click", "type", "point")) && $m.startswith(rest, "#")))) {
    return _element_line(verb, verb_raw, m.group(1), rest, raw, index, elements);
  }
  named_verb = $.in_(verb_raw, $.setOf("press", "click", "rightclick", "right_click"));
  if (($.t(named) && $.t(named_verb) && ((p = _named_line(verb_raw, rest, raw, index)) != null))) {
    return p;
  }
  if (($.eq(verb, "point") && $.t(re.match(_NUM, rest)))) {
    pm = re.match(("(" + $.fmt(_NUM) + ")[\\s,]+(" + $.fmt(_NUM) + ")(.*)$"), rest, re.S);
    xy = ($.t(pm) ? _nums([pm.group(1), pm.group(2)], 2) : null);
    if ((xy == null)) {
      return bad("point needs X Y: point X Y \"label\"");
    }
    if (!$.t(in_bounds(...$.spread(xy)))) {
      return bad(("point " + $.fmt($.getitem(xy, 0)) + "," + $.fmt($.getitem(xy, 1)) + " outside screenshot"));
    }
    label = _label(pm.group(3));
    if ((label == null)) {
      return bad("point X Y takes an optional quoted label: point X Y \"label\"");
    }
    return Command("point_at", $.dictOf(["x", $.getitem(xy, 0)], ["y", $.getitem(xy, 1)], ["label", label]), raw, index);
  }
  if ($.in_(verb, INK_VERBS)) {
    return draw.parse(verb, verb_word, rest, raw, index, in_bounds, $.tup(width, height), elements, Command);
  }
  if ($.in_(verb, STRING_VERBS)) {
    quoted = ($.ge($.len(rest), 2) && $.in_($.getitem(rest, 0), "\"'") && $.eq($.getitem(rest, -1), $.getitem(rest, 0)));
    if ((!$.t(quoted) && $m.isupper($.getitem(m.group(1), 0)))) {
      return null;
    }
    if ($m.startswith(rest, ":")) {
      rest = $m.strip($.slice(rest, 1));
    }
    if (($.eq(verb, "say") && ((q = _quoted_then_prose(rest)) != null))) {
      aside = $m.strip($.slice(rest, $.len(q)));
      if (($m.startswith(aside, $.tup("- ", "| ")) || !$.t(_trailing_command($m.split(aside))))) {
        rest = q;
      }
    }
    if ($.t(_unterminated_quote(rest))) {
      return bad("unterminated quoted string");
    }
    if ((!$.t(quoted) && $.t((tail = _after_quote(rest))))) {
      if (($.in_(verb, $.setOf("type", "open")) || $.t(_trailing_command($m.split(tail))))) {
        return bad(($.fmt(verb) + " takes one quoted text and nothing after it: send one command per line"));
      }
    }
    text = _unquote(rest);
    if (($.in_(verb, $.setOf("type")) && !$.t(text))) {
      return bad("type needs text");
    }
    if (($.eq(verb, "type") && $.gt($.len(text), MAX_TYPE_CHARS))) {
      return bad(("type text longer than " + $.fmt(MAX_TYPE_CHARS) + " chars"));
    }
    if (($.eq(verb, "point") && !($.t($m.strip(text)) && $.le($.len(text), MAX_POINT_CHARS) && $m.isprintable(text)))) {
      return bad(("point needs one short instruction (1-" + $.fmt(MAX_POINT_CHARS) + " printable chars)"));
    }
    if ($.eq(verb, "open")) {
      if (!($.t($m.strip(text)) && $.le($.len(text), MAX_OPEN_CHARS) && $m.isprintable(text))) {
        return bad(("open needs an app, folder or link (1-" + $.fmt(MAX_OPEN_CHARS) + " printable chars)"));
      }
      if ($.t((error = link_error(text)))) {
        return bad(error);
      }
    }
    if ($.eq(verb, "type")) {
      remember_typed(text);
    }
    return Command(verb, $.dictOf(["text", text]), raw, index);
  }
  tokens = (() => { const $r = []; for (const t of $.iter(re.split("[\\s,]+", rest))) { if (!$.t(t)) continue; $r.push(t); } return $r; })();
  if ($.in_(verb, $.setOf("move", "double"))) {
    xy = _nums(tokens, 2);
    if ((xy == null)) {
      return (($.t(tokens) && $.t(re.match(_NUM, $.getitem(tokens, 0)))) ? bad(($.fmt(verb) + " needs X Y")) : null);
    }
    if (!$.t(in_bounds(...$.spread(xy)))) {
      return bad(("point " + $.fmt($.getitem(xy, 0)) + "," + $.fmt($.getitem(xy, 1)) + " outside screenshot"));
    }
    if ($.t(_trailing_command($.slice(tokens, 2)))) {
      return bad(($.fmt(verb) + " takes X Y and nothing after it: send one command per line"));
    }
    return Command(verb, $.dictOf(["x", $.getitem(xy, 0)], ["y", $.getitem(xy, 1)]), raw, index);
  }
  if ($.eq(verb, "click")) {
    xy = _nums(tokens, 2);
    if ((xy == null)) {
      return (($.t(tokens) && $.t(re.match(_NUM, $.getitem(tokens, 0)))) ? bad("click needs X Y") : null);
    }
    if (!$.t(in_bounds(...$.spread(xy)))) {
      return bad(("point " + $.fmt($.getitem(xy, 0)) + "," + $.fmt($.getitem(xy, 1)) + " outside screenshot"));
    }
    button = ($.in_(verb_raw, $.setOf("rightclick", "right_click")) ? "right" : "left");
    count = 1;
    for (t of $.iter($.slice(tokens, 2))) {
      tl = $m.lower(t);
      if ($.in_(tl, $.setOf("left", "right", "middle"))) {
        button = tl;
      } else if ($.t(re.fullmatch("x[1-3]", tl))) {
        count = $.int($.slice(tl, 1));
      } else {
        return bad(("unknown click option " + $.fmt(t, "", "r")));
      }
    }
    if (!($.le(1, count) && $.le(count, 3))) {
      return bad("click count must be 1-3");
    }
    return Command("click", $.dictOf(["x", $.getitem(xy, 0)], ["y", $.getitem(xy, 1)], ["button", button], ["count", count]), raw, index);
  }
  if ($.eq(verb, "drag")) {
    v = _nums(tokens, 4);
    if ((v == null)) {
      return bad("drag needs X1 Y1 X2 Y2");
    }
    if (!($.t(in_bounds($.getitem(v, 0), $.getitem(v, 1))) && $.t(in_bounds($.getitem(v, 2), $.getitem(v, 3))))) {
      return bad("drag point outside screenshot");
    }
    if ($.t(_trailing_command($.slice(tokens, 4)))) {
      return bad("drag takes X1 Y1 X2 Y2 and nothing after it: send one command per line");
    }
    return Command("drag", $.dictOf(["x1", $.getitem(v, 0)], ["y1", $.getitem(v, 1)], ["x2", $.getitem(v, 2)], ["y2", $.getitem(v, 3)]), raw, index);
  }
  if ($.eq(verb, "scroll")) {
    v = _nums(tokens, 4);
    if ((v == null)) {
      return bad("scroll needs X Y DX DY");
    }
    if (!$.t(in_bounds($.getitem(v, 0), $.getitem(v, 1)))) {
      return bad("scroll point outside screenshot");
    }
    if ($.t(_trailing_command($.slice(tokens, 4)))) {
      return bad("scroll takes X Y DX DY and nothing after it: send one command per line");
    }
    return Command("scroll", $.dictOf(["x", $.getitem(v, 0)], ["y", $.getitem(v, 1)], ["dx", $.getitem(v, 2)], ["dy", $.getitem(v, 3)]), raw, index);
  }
  if ($.eq(verb, "inspect")) {
    v = _nums(tokens, 4);
    if ((v == null)) {
      return bad("inspect needs X Y W H");
    }
    if (($.le($.getitem(v, 2), 0) || $.le($.getitem(v, 3), 0))) {
      return bad("inspect needs positive W H");
    }
    if ($.t(_trailing_command($.slice(tokens, 4)))) {
      return bad("inspect takes X Y W H and nothing after it: send one command per line");
    }
    return Command("inspect", $.dictOf(["x", $.getitem(v, 0)], ["y", $.getitem(v, 1)], ["w", $.getitem(v, 2)], ["h", $.getitem(v, 3)]), raw, index);
  }
  if ($.eq(verb, "copy")) {
    v = _nums(tokens, 4);
    if ((v == null)) {
      return bad("copy needs X Y W H");
    }
    if ((!$.t(grid) && $.t(_copy_too_small($.getitem(v, 2), $.getitem(v, 3))))) {
      return bad(COPY_TOO_SMALL);
    }
    if (!$.t(in_bounds($.getitem(v, 0), $.getitem(v, 1)))) {
      return bad("copy region starts outside screenshot");
    }
    if ($.t(_trailing_command($.slice(tokens, 4)))) {
      return bad("copy takes X Y W H and nothing after it: send one command per line");
    }
    return Command("copy", $.dictOf(["x", $.getitem(v, 0)], ["y", $.getitem(v, 1)], ["w", $.getitem(v, 2)], ["h", $.getitem(v, 3)]), raw, index);
  }
  if ($.eq(verb, "press")) {
    if (!$.t(tokens)) {
      return bad("press needs KEY[+KEY]");
    }
    if ($.t(_trailing_command($.slice(tokens, 1)))) {
      return bad("press takes one combo and nothing after it: send one command per line");
    }
    combo = ($.in_("+", rest) ? parse_combo($m.replace(rest, " ", "")) : parse_combo($.getitem(tokens, 0)));
    if ((combo == null)) {
      return bad(("unknown key in " + $.fmt(rest, "", "r")));
    }
    return Command("press", $.dictOf(["keys", combo]), raw, index);
  }
  if ($.in_(verb, $.setOf("hold", "release"))) {
    if (!$.t(tokens)) {
      return bad(($.fmt(verb) + " needs KEY"));
    }
    if ($.eq($m.lower($.getitem(tokens, 0)), "mouse")) {
      button = ($.gt($.len(tokens), 1) ? $m.lower($.getitem(tokens, 1)) : "left");
      if (!$.in_(button, $.setOf("left", "right", "middle"))) {
        return bad(("unknown mouse button " + $.fmt($.getitem(tokens, 1), "", "r")));
      }
      if ($.t(_trailing_command($.slice(tokens, 2)))) {
        return bad(($.fmt(verb) + " mouse takes a button and nothing after it: send one command per line"));
      }
      return Command(verb, $.dictOf(["key", "mouse"], ["button", button], ["modifier", false]), raw, index);
    }
    key = normalize_key($.getitem(tokens, 0));
    if ((key == null)) {
      if (($.eq(verb, "release") && $.eq($m.lower($.getitem(tokens, 0)), "all"))) {
        if ($.t(_trailing_command($.slice(tokens, 1)))) {
          return bad("release all takes nothing after it: send one command per line");
        }
        return Command("release", $.dictOf(["key", "all"]), raw, index);
      }
      return bad(("unknown key " + $.fmt($.getitem(tokens, 0), "", "r")));
    }
    if ($.t(_trailing_command($.slice(tokens, 1)))) {
      return bad(($.fmt(verb) + " takes one key and nothing after it: send one command per line"));
    }
    return Command(verb, $.dictOf(["key", key], ["modifier", $.in_(key, MODIFIERS)]), raw, index);
  }
  if ($.eq(verb, "wait")) {
    v = _nums(tokens, 1);
    if ((v == null)) {
      return bad("wait needs MS");
    }
    if (!($.le(0, ($t1 = $.getitem(v, 0))) && $.le($t1, MAX_WAIT_MS))) {
      return bad(("wait must be 0-" + $.fmt(MAX_WAIT_MS) + " ms"));
    }
    if ($.t(_trailing_command($.slice(tokens, 1)))) {
      return bad("wait takes MS and nothing after it: send one command per line");
    }
    return Command("wait", $.dictOf(["ms", $.getitem(v, 0)]), raw, index);
  }
  if ($.eq(verb, "task")) {
    [sub, _, tail] = $.unpack($m.partition(rest, " "), 3);
    sub = $m.lower(sub);
    if ($.eq(sub, "add")) {
      if ($.t(_unterminated_quote(tail))) {
        return bad("unterminated quoted string");
      }
      text = _unquote(tail);
      if (!$.t(text)) {
        return bad("task add needs text");
      }
      return Command("task", $.dictOf(["op", "add"], ["text", text]), raw, index);
    }
    if ($.in_(sub, $.setOf("activate", "done"))) {
      tid = $m.strip($m.strip(tail), "\"");
      if (!$.t(re.fullmatch("[0-9]{1,18}", tid))) {
        return bad(("task " + $.fmt(sub) + " needs a numeric ID"));
      }
      return Command("task", $.dictOf(["op", sub], ["id", $.int(tid)]), raw, index);
    }
    return bad("task needs add|activate|done");
  }
  return null;
}
[PIXELS, NORM1000] = $.unpack($.tup("pixels", "norm1000"), 2);
COORDINATE_SPACES = $.tup(PIXELS, NORM1000);
GRID = 1000;
export function grid_to_px(value, size) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value, size] = $.bindKw(arguments, ["value", "size"]);
  let v;
  v = $.max(0, $.min($.sub(GRID, 1), value));
  return $.max(0, $.min($.sub(size, 1), $.int($.mul($.truediv(v, GRID), size))));
}
export function grid_len_to_px(value, size) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value, size] = $.bindKw(arguments, ["value", "size"]);
  return $.max(1, $.round($.mul($.truediv($.max(0, $.min(GRID, value)), GRID), size)));
}
export function format_command(cmd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
  let a, tail;
  if ($.in_(cmd.verb, draw.ALL_DRAW_VERBS)) {
    return draw.format_line(cmd);
  }
  a = cmd.args;
  if ($.in_(cmd.verb, $.setOf("move", "double"))) {
    return ($.fmt(cmd.verb) + " " + $.fmt($.getitem(a, "x")) + " " + $.fmt($.getitem(a, "y")));
  }
  if ($.eq(cmd.verb, "click")) {
    tail = $.add((" " + $.fmt($.getitem(a, "button"))), ($.gt($.getitem(a, "count"), 1) ? (" x" + $.fmt($.getitem(a, "count"))) : ""));
    return ("click " + $.fmt($.getitem(a, "x")) + " " + $.fmt($.getitem(a, "y")) + $.fmt(tail));
  }
  if ($.eq(cmd.verb, "drag")) {
    return ("drag " + $.fmt($.getitem(a, "x1")) + " " + $.fmt($.getitem(a, "y1")) + " " + $.fmt($.getitem(a, "x2")) + " " + $.fmt($.getitem(a, "y2")));
  }
  if ($.eq(cmd.verb, "scroll")) {
    return ("scroll " + $.fmt($.getitem(a, "x")) + " " + $.fmt($.getitem(a, "y")) + " " + $.fmt($.getitem(a, "dx")) + " " + $.fmt($.getitem(a, "dy")));
  }
  if ($.in_(cmd.verb, RECT_VERBS)) {
    return ($.fmt(cmd.verb) + " " + $.fmt($.getitem(a, "x")) + " " + $.fmt($.getitem(a, "y")) + " " + $.fmt($.getitem(a, "w")) + " " + $.fmt($.getitem(a, "h")));
  }
  if ($.eq(cmd.verb, "point_at")) {
    return $.add(("point " + $.fmt($.getitem(a, "x")) + " " + $.fmt($.getitem(a, "y"))), ($.t(a.get("label")) ? (" " + $.fmt(quote($.getitem(a, "label")))) : ""));
  }
  if ($.eq(cmd.verb, "circle")) {
    return ("circle " + $.fmt($.getitem(a, "x")) + " " + $.fmt($.getitem(a, "y")) + " " + $.fmt($.getitem(a, "r")));
  }
  if ($.eq(cmd.verb, "arrow")) {
    return ("arrow " + $.fmt($.getitem(a, "x1")) + " " + $.fmt($.getitem(a, "y1")) + " " + $.fmt($.getitem(a, "x2")) + " " + $.fmt($.getitem(a, "y2")));
  }
  return $.attr(cmd, "raw");
}
export function grid_to_frame(cmd, width, height) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, width, height] = $.bindKw(arguments, ["cmd", "width", "height"]);
  let a, kx, ky, out, $t1, $t2;
  if ($.in_(cmd.verb, draw.ALL_DRAW_VERBS)) {
    return draw.to_frame(cmd, width, height);
  }
  if (!$.in_(cmd.verb, COORD_VERBS)) {
    return cmd;
  }
  a = $.dict(cmd.args);
  for ([kx, ky] of $.iter($.tup($.tup("x", "y"), $.tup("x1", "y1"), $.tup("x2", "y2")))) {
    if ($.in_(kx, a)) {
      $t1 = $.unpack($.tup(grid_to_px($.getitem(a, kx), width), grid_to_px($.getitem(a, ky), height)), 2);
      $.setitem(a, kx, $t1[0]);
      $.setitem(a, ky, $t1[1]);
    }
  }
  if ($.in_(cmd.verb, RECT_VERBS)) {
    $t2 = $.unpack($.tup(grid_len_to_px($.getitem(a, "w"), width), grid_len_to_px($.getitem(a, "h"), height)), 2);
    $.setitem(a, "w", $t2[0]);
    $.setitem(a, "h", $t2[1]);
    if (($.eq(cmd.verb, "copy") && $.t(_copy_too_small($.getitem(a, "w"), $.getitem(a, "h"))))) {
      return Rejected(cmd.as_written, COPY_TOO_SMALL, $.attr(cmd, "index"));
    }
  }
  if ($.eq(cmd.verb, "circle")) {
    $.setitem(a, "r", grid_len_to_px($.getitem(a, "r"), $.round($.truediv($.add(width, height), 2))));
  }
  out = Command(cmd.verb, a, $.attr(cmd, "raw"), $.attr(cmd, "index"), $.kw({ source: $.attr(cmd, "raw"), comment: cmd.comment }));
  out.raw = format_command(out);
  return out;
}
[THINK_OPEN, THINK_CLOSE] = $.unpack($.tup("<think>", "</think>"), 2);
THINK_UNCLOSED = ("the reply ended inside this thinking block, so nothing after it ran. Keep the thinking short, close it with " + $.fmt(THINK_CLOSE) + ", then write the command lines");
LineParser = $.cls(class LineParser extends $.PyObject {
  __post_init__() {
    const self = this;
    if (!$.in_(self.space, COORDINATE_SPACES)) {
      throw $.ValueError(("unknown coordinate space " + $.fmt(self.space, "", "r") + "; use one of " + $.fmt(COORDINATE_SPACES)));
    }
    if (($.eq(self.space, NORM1000) && !($.t(self.width) && $.t(self.height) && $.gt(self.width, 0) && $.gt(self.height, 0)))) {
      throw $.ValueError(($.fmt(NORM1000) + " needs the frame width and height, got " + $.fmt(self.width) + "x" + $.fmt(self.height)));
    }
  }
  feed(chunk) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [chunk] = $.bindKw(arguments, ["chunk"]);
    const self = this;
    let out, line;
    self.buffer = $.iadd(self.buffer, chunk);
    out = [];
    while ($.in_("\n", self.buffer)) {
      [line, self.buffer] = $.unpack($m.split(self.buffer, "\n", 1), 2);
      $m.extend(out, self._line(line));
    }
    return out;
  }
  flush() {
    const self = this;
    let line, out;
    [line, self.buffer] = $.unpack($.tup(self.buffer, ""), 2);
    out = ($.t($m.strip(line)) ? self._line(line) : []);
    if ($.t(self.thinking)) {
      self.thinking = false;
      $m.append(out, Rejected($.kw({ raw: THINK_OPEN, reason: THINK_UNCLOSED, index: $.attr(self, "count") })));
      self.count = self.count + 1;
    }
    return out;
  }
  _line(line) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [line] = $.bindKw(arguments, ["line"]);
    const self = this;
    let end, stripped, rest, p;
    while (($.t(self.thinking) || $m.startswith($m.lstrip(line), THINK_OPEN))) {
      end = $m.find(line, THINK_CLOSE);
      self.thinking = $.lt(end, 0);
      if ($.t(self.thinking)) {
        return [];
      }
      line = $.slice(line, $.add(end, $.len(THINK_CLOSE)));
    }
    stripped = $m.strip(line);
    if ($m.startswith(stripped, "```")) {
      self.in_fence = !$.t(self.in_fence);
      rest = $m.strip($m.lstrip(stripped, "`"));
      if ((!$.t(rest) || ($.t(re.fullmatch("[A-Za-z0-9_-]+", rest)) && !$.in_($m.lower(rest), VERBS)))) {
        return [];
      }
      line = rest;
    }
    if ($.eq(self.space, NORM1000)) {
      p = parse_line(line, $.kw({ width: $.add(GRID, 1), height: $.add(GRID, 1), index: $.attr(self, "count"), elements: self.elements, grid: true, named: self.named }));
      if ($.isinstance(p, Command)) {
        p = grid_to_frame(p, self.width, self.height);
      }
    } else {
      p = parse_line(line, $.kw({ width: self.width, height: self.height, index: $.attr(self, "count"), elements: self.elements, named: self.named }));
    }
    if ((p == null)) {
      if ($.t(stripped)) {
        $m.append(self.prose, stripped);
      }
      return [];
    }
    self.count = self.count + 1;
    return [p];
  }
});
$.dataclass(LineParser, [["width", null], ["height", null], ["buffer", ""], ["count", 0], ["in_fence", false], ["thinking", false, null, { init: false }], ["prose", null, () => $.call($.list)], ["space", PIXELS], ["elements", null], ["named", false]], {});
LineParser.__module__ = "freefall.commands";
const $default1_space = PIXELS;
export function parse_all(...$args) {
  let [text, width, height, space, elements] = $.params($args, ["text"], false, ["width", "height", "space", "elements"], false);
  if (width === undefined) width = null;
  if (height === undefined) height = null;
  if (space === undefined) space = $default1_space;
  if (elements === undefined) elements = null;
  let p;
  p = LineParser($.kw({ width, height, space, elements }));
  return $.add(p.feed(text), p.flush());
}
export function coordinate_space(provider, override) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [provider, override] = $.bindKw(arguments, ["provider", "override"]);
  if (override === undefined) override = null;
  let space;
  if (($.t(override) && !$.eq(override, "auto"))) {
    if (!$.in_(override, COORDINATE_SPACES)) {
      throw $.ValueError(("unknown coordinate space " + $.fmt(override, "", "r") + "; use auto or one of " + $.fmt(COORDINATE_SPACES)));
    }
    return override;
  }
  space = $.getattr(provider, "coordinate_space", PIXELS);
  return ($.in_(space, COORDINATE_SPACES) ? space : PIXELS);
}
export function model_space(model) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model] = $.bindKw(arguments, ["model"]);
  let name;
  model = $m.lower(model);
  name = $.getitem($m.rsplit(model, "/", 1), -1);
  if ($.t(re.match("(?:qwen3-vl|qwen3\\.5|holo-?3(?:\\.\\d+)?)(?:$|[:-])", name))) {
    return NORM1000;
  }
  return ($.in_("gemini", model) ? NORM1000 : PIXELS);
}
export const $set = (name, value) => {
  switch (name) {
    case "quote": quote = value; break;
    case "element_name": element_name = value; break;
    case "element_role": element_role = value; break;
    case "element_describe": element_describe = value; break;
    case "element_names": element_names = value; break;
    case "element_dialog": element_dialog = value; break;
    case "command_element": command_element = value; break;
    case "element_text": element_text = value; break;
    case "describe_command": describe_command = value; break;
    case "_unquote": _unquote = value; break;
    case "_quote_end": _quote_end = value; break;
    case "_unterminated_quote": _unterminated_quote = value; break;
    case "_after_quote": _after_quote = value; break;
    case "_quoted_then_prose": _quoted_then_prose = value; break;
    case "_clean": _clean = value; break;
    case "_strip_notes": _strip_notes = value; break;
    case "_trailing_command": _trailing_command = value; break;
    case "_nums": _nums = value; break;
    case "_label": _label = value; break;
    case "_echoed": _echoed = value; break;
    case "_element_line": _element_line = value; break;
    case "_named_line": _named_line = value; break;
    case "_drop_comment": _drop_comment = value; break;
    case "_copy_too_small": _copy_too_small = value; break;
    case "parse_line": parse_line = value; break;
    case "_parse_cut": _parse_cut = value; break;
    case "grid_to_px": grid_to_px = value; break;
    case "grid_len_to_px": grid_len_to_px = value; break;
    case "format_command": format_command = value; break;
    case "grid_to_frame": grid_to_frame = value; break;
    case "parse_all": parse_all = value; break;
    case "coordinate_space": coordinate_space = value; break;
    case "model_space": model_space = value; break;
    case "INK_VERBS": INK_VERBS = value; break;
    case "VERBS": VERBS = value; break;
    case "VERB_ALIASES": VERB_ALIASES = value; break;
    case "ELEMENT_VERBS": ELEMENT_VERBS = value; break;
    case "NAMED_VERB": NAMED_VERB = value; break;
    case "MUTATING": MUTATING = value; break;
    case "POINTER": POINTER = value; break;
    case "MAX_STROKES_PER_TURN": MAX_STROKES_PER_TURN = value; break;
    case "MAX_STROKE_POINTS": MAX_STROKE_POINTS = value; break;
    case "RECT_VERBS": RECT_VERBS = value; break;
    case "SHOW_VERBS": SHOW_VERBS = value; break;
    case "ELEMENT_REF_VERBS": ELEMENT_REF_VERBS = value; break;
    case "COORD_VERBS": COORD_VERBS = value; break;
    case "GUIDE_VERBS": GUIDE_VERBS = value; break;
    case "STRING_VERBS": STRING_VERBS = value; break;
    case "MAX_WAIT_MS": MAX_WAIT_MS = value; break;
    case "MIN_COPY_PX": MIN_COPY_PX = value; break;
    case "MAX_TYPE_CHARS": MAX_TYPE_CHARS = value; break;
    case "MAX_ACT_LINES": MAX_ACT_LINES = value; break;
    case "MAX_POINT_CHARS": MAX_POINT_CHARS = value; break;
    case "MAX_OPEN_CHARS": MAX_OPEN_CHARS = value; break;
    case "MAX_LABEL_CHARS": MAX_LABEL_CHARS = value; break;
    case "MAX_ELEMENT_ID": MAX_ELEMENT_ID = value; break;
    case "_ELEMENT": _ELEMENT = value; break;
    case "_TWO_WORD_CLICK": _TWO_WORD_CLICK = value; break;
    case "NAME_KEYS": NAME_KEYS = value; break;
    case "Command": Command = value; break;
    case "Rejected": Rejected = value; break;
    case "Parsed": Parsed = value; break;
    case "_PREFIX": _PREFIX = value; break;
    case "_NUM": _NUM = value; break;
    case "_SMART": _SMART = value; break;
    case "_ECHO_STATUS": _ECHO_STATUS = value; break;
    case "_ECHO": _ECHO = value; break;
    case "_QUOTED": _QUOTED = value; break;
    case "_TYPE_ECHO": _TYPE_ECHO = value; break;
    case "_NAMED_LINE": _NAMED_LINE = value; break;
    case "COPY_TOO_SMALL": COPY_TOO_SMALL = value; break;
    case "PIXELS": PIXELS = value; break;
    case "NORM1000": NORM1000 = value; break;
    case "COORDINATE_SPACES": COORDINATE_SPACES = value; break;
    case "GRID": GRID = value; break;
    case "THINK_OPEN": THINK_OPEN = value; break;
    case "THINK_CLOSE": THINK_CLOSE = value; break;
    case "THINK_UNCLOSED": THINK_UNCLOSED = value; break;
    case "LineParser": LineParser = value; break;
    default: throw new $.AttributeError(name);
  }
};
