import * as $ from "../py/rt.js";
import * as $m from "../py/methods.js";
import * as re from "../py/re.js";
export const __name__ = "freefall.draw";
export let SHAPES, DRAW_VERBS, DRAW_ALIASES, ELEMENT_SHAPES, ELEMENT_DRAW_VERBS, ALL_DRAW_VERBS, LEGACY_KEYS, MAX_LABEL, MAX_TEXT, MAX_CARD, MAX_ANSWER, MAX_STROKE_POINTS, MAX_INK_MOVES, MAX_STEP, MAX_WIDTH, SPEED_PRESETS, MIN_SPEED, MAX_SPEED, COLORS, _ID, _HEX, _ICON, REFUSED_ICONS, MIN_ALPHA, _ASKS_SECRET, _MD_LINK, _AUTOLINK, _NUM, _ELEM, _TOKEN, _SEP, _NUM_COUNT, _NEEDS, LABELED, NEEDS_TEXT, WIDTHS, ICONS, PACED, Bad, DrawBudget, EVENT_KINDS;
SHAPES = $.tup("box", "highlight", "circle", "ellipse", "line", "arrow", "stroke", "step", "label", "card", "text", "pen", "marker", "erase", "answer");
DRAW_VERBS = $.or_($.setOf_(SHAPES), $.setOf("clear"));
DRAW_ALIASES = $.dictOf(["rect", "box"], ["rectangle", "box"], ["oval", "ellipse"], ["polyline", "stroke"], ["highlighter", "marker"], ["badge", "step"], ["eraser", "erase"], ["callout", "card"]);
ELEMENT_SHAPES = $.setOf("box", "highlight", "circle", "ellipse", "arrow", "step", "label", "card", "answer");
ELEMENT_DRAW_VERBS = (() => { const $r = $.setOf(); for (const s of $.iter(ELEMENT_SHAPES)) { $r.add(("el_" + $.fmt(s))); } return $r; })();
ALL_DRAW_VERBS = $.or_(DRAW_VERBS, ELEMENT_DRAW_VERBS);
LEGACY_KEYS = $.dictOf(["circle", $.setOf("x", "y", "r")], ["arrow", $.setOf("x1", "y1", "x2", "y2")], ["highlight", $.setOf("x", "y", "w", "h")], ["clear", $.setOf_()]);
MAX_LABEL = 120;
MAX_TEXT = 120;
MAX_CARD = 600;
MAX_ANSWER = 4000;
MAX_STROKE_POINTS = 48;
MAX_INK_MOVES = 64;
MAX_STEP = 99;
MAX_WIDTH = 24;
SPEED_PRESETS = $.dictOf(["slow", 300], ["normal", 700], ["fast", 1600]);
[MIN_SPEED, MAX_SPEED] = $.unpack($.tup(50, 4000), 2);
COLORS = $.tup("red", "orange", "yellow", "green", "mint", "teal", "cyan", "blue", "indigo", "purple", "pink", "brown", "gray", "white", "black");
_ID = re.compile("[A-Za-z0-9_-]{1,24}");
_HEX = re.compile("#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})");
_ICON = re.compile("[a-z0-9.]{1,48}");
REFUSED_ICONS = $.tup("apple.logo", "applelogo");
MIN_ALPHA = 64;
_ASKS_SECRET = re.compile("\\b(?:enter|type|give|send|share|tell|provide|paste|input|write|re-?enter|confirm|submit|say|read out|what(?:'s| is))\\b[^.\\n]{0,30}?\\b(?:password|passcode|passphrase|pin|(?:verification|security|one[- ]time|2fa|login|sms|authentication) code)s?\\b", re.IGNORECASE);
_MD_LINK = re.compile("\\[([^\\]\\n]*)\\]\\(([^)\\n]*)\\)");
_AUTOLINK = re.compile("<([a-zA-Z][a-zA-Z0-9+.-]*:[^>\\s]*)>");
export function asks_for_secret(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return $.bool(_ASKS_SECRET.search(text));
}
export function strip_links(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return _AUTOLINK.sub("\\1", _MD_LINK.sub("\\1", text));
}
_NUM = re.compile("-?\\d+(?:\\.\\d+)?");
_ELEM = re.compile("#(\\d{1,6})");
_TOKEN = re.compile("\"(?:[^\"\\\\]|\\\\.)*\"|\\'(?:[^\\'\\\\]|\\\\.)*\\'|[^\\s,\"\\']+");
_SEP = re.compile("[\\s,]*");
_NUM_COUNT = $.dictOf(["box", 4], ["highlight", 4], ["ellipse", 4], ["circle", 3], ["line", 4], ["arrow", 4], ["label", 2], ["card", 2], ["text", 2]);
_NEEDS = $.dictOf(["box", "box needs X Y W H or #N"], ["highlight", "highlight needs X Y W H"], ["ellipse", "ellipse needs X Y W H or #N"], ["circle", "circle needs X Y R"], ["line", "line needs X1 Y1 X2 Y2"], ["arrow", "arrow needs X1 Y1 X2 Y2"], ["label", "label needs X Y \"text\" or #N \"text\""], ["card", "card needs X Y \"text\" or #N \"text\""], ["text", "text needs X Y \"text\""], ["stroke", "stroke needs 2-48 points: X1 Y1 X2 Y2 ..."], ["pen", "pen needs X Y then moves DX DY"], ["marker", "marker needs X Y then moves DX DY"], ["step", "step needs K X Y or K #N"], ["erase", "erase needs @id or X Y W H"], ["answer", "answer needs \"text\" (answer \"...\", answer #N \"...\", answer X Y \"...\")"]);
LABELED = $.setOf("box", "highlight", "circle", "ellipse", "arrow", "step");
NEEDS_TEXT = $.setOf("label", "card", "text", "answer");
WIDTHS = $.setOf("line", "arrow", "stroke", "pen", "marker", "box", "highlight", "circle", "ellipse");
ICONS = $.setOf("label", "card", "step", "answer");
PACED = $.setOf("stroke", "pen", "marker");
Bad = $.cls(class Bad extends $.PyObject {
});
$.dataclass(Bad, [["reason"]], {});
Bad.__module__ = "freefall.draw";
export function unquote(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let _unquote;
  _unquote = $.module("freefall.commands")._unquote;
  return _unquote(text);
}
export function tokens(rest) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rest] = $.bindKw(arguments, ["rest"]);
  let out, i, m;
  out = [];
  i = 0;
  while (true) {
    i = _SEP.match(rest, i).end();
    if ($.ge(i, $.len(rest))) {
      return out;
    }
    m = _TOKEN.match(rest, i);
    if (!$.t(m)) {
      return Bad("unterminated quoted string");
    }
    $m.append(out, m.group(0));
    i = m.end();
  }
}
export function _quoted(t) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [t] = $.bindKw(arguments, ["t"]);
  return ($.ge($.len(t), 2) && $.in_($.getitem(t, 0), "\"'") && $.eq($.getitem(t, -1), $.getitem(t, 0)));
}
export function _number(t) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [t] = $.bindKw(arguments, ["t"]);
  let v;
  if (!$.t(_NUM.fullmatch(t))) {
    return null;
  }
  v = $.float(t);
  if (!($.le($.neg((2 ** 31)), v) && $.le(v, $.sub((2 ** 31), 1)))) {
    return null;
  }
  return $.round(v);
}
export function _text(raw, verb) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [raw, verb] = $.bindKw(arguments, ["raw", "verb"]);
  let text, limit;
  text = unquote(raw);
  if ($.in_(verb, $.tup("card", "answer"))) {
    limit = ($.eq(verb, "card") ? MAX_CARD : MAX_ANSWER);
    text = $m.strip(text);
    if (!$.t(text)) {
      return Bad(($.fmt(verb) + " needs text"));
    }
    if ($.gt($.len(text), limit)) {
      return Bad(($.fmt(verb) + " text longer than " + $.fmt(limit) + " chars"));
    }
    if ($.any((function* ($first) { for (const c of $.iter($first)) { yield !($m.isprintable(c) || $.in_(c, "\n\t")); } })($.iter(text)))) {
      return Bad(($.fmt(verb) + " text has control characters"));
    }
    text = strip_links(text);
  } else {
    text = $m.join(" ", $m.split(text));
    limit = ($.eq(verb, "text") ? MAX_TEXT : MAX_LABEL);
    if (($.in_(verb, NEEDS_TEXT) && !$.t(text))) {
      return Bad(($.fmt(verb) + " needs text"));
    }
    if (($.gt($.len(text), limit) || !$m.isprintable(text))) {
      return Bad(($.fmt(verb) + " text must be 1-" + $.fmt(limit) + " printable chars on one line"));
    }
  }
  if ($.t(asks_for_secret(text))) {
    return Bad(($.fmt(verb) + " text asks for a password or code: Freefall never asks for one on screen"));
  }
  return text;
}
export function _options(verb, opts) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [verb, opts] = $.bindKw(arguments, ["verb", "opts"]);
  let out, o, key, eq, value, name, c, w, s;
  out = $.dictOf();
  for (o of $.iter(opts)) {
    [key, eq, value] = $.unpack($m.partition(o, "="), 3);
    key = $m.lower(key);
    if (($m.startswith(o, "@") || ($.eq(key, "id") && $.t(eq)))) {
      name = ($m.startswith(o, "@") ? $.slice(o, 1) : value);
      if (!$.t(_ID.fullmatch(name))) {
        return Bad(("bad id " + $.fmt(o, "", "r") + ": 1-24 letters, digits, - or _"));
      }
      $.setitem(out, "id", name);
    } else if (($.eq(key, "keep") && !$.t(eq))) {
      $.setitem(out, "keep", true);
    } else if (($.eq(key, "straight") && !$.t(eq) && $.eq(verb, "arrow"))) {
      $.setitem(out, "straight", true);
    } else if ((($.in_(key, $.tup("color", "colour")) && $.t(eq)) || (!$.t(eq) && $.in_(key, COLORS)))) {
      c = ($.t(eq) ? value : key);
      if ($.in_($m.lower(c), COLORS)) {
        $.setitem(out, "color", $m.lower(c));
      } else if ($.t(_HEX.fullmatch(c))) {
        if (($.eq($.len(c), 9) && $.lt($.int($.slice(c, 7), 16), MIN_ALPHA))) {
          return Bad(("color " + $.fmt(c, "", "r") + " is nearly invisible: alpha at least " + $.fmt(MIN_ALPHA, "02x")));
        }
        $.setitem(out, "color", $m.lower(c));
      } else {
        return Bad(("unknown color " + $.fmt(c, "", "r") + ": use a name (" + $.fmt($m.join(", ", $.slice(COLORS, null, 6))) + "...) or #RRGGBB"));
      }
    } else if (($.eq(key, "icon") && $.t(eq) && $.in_(verb, ICONS))) {
      if (!$.t(_ICON.fullmatch(value))) {
        return Bad(("bad icon " + $.fmt(value, "", "r") + ": an SF Symbol name like star.fill"));
      }
      if ($.in_(value, REFUSED_ICONS)) {
        return Bad(("icon " + $.fmt(value, "", "r") + " is not allowed: a drawing never wears the system's marks"));
      }
      $.setitem(out, "icon", value);
    } else if (($.eq(key, "width") && $.t(eq) && $.in_(verb, WIDTHS))) {
      w = _number(value);
      if (((w == null) || !($.le(1, w) && $.le(w, MAX_WIDTH)))) {
        return Bad(("width must be 1-" + $.fmt(MAX_WIDTH)));
      }
      $.setitem(out, "width", w);
    } else if (($.eq(key, "speed") && $.t(eq) && $.in_(verb, PACED))) {
      s = SPEED_PRESETS.get($m.lower(value), _number(value));
      if (((s == null) || !($.le(MIN_SPEED, s) && $.le(s, MAX_SPEED)))) {
        return Bad(("speed must be slow, normal, fast or " + $.fmt(MIN_SPEED) + "-" + $.fmt(MAX_SPEED)));
      }
      $.setitem(out, "speed", s);
    } else {
      return Bad(("unknown " + $.fmt(verb) + " option " + $.fmt(o, "", "r")));
    }
  }
  return out;
}
export function parse(verb, verb_word, rest, raw, index, in_bounds, size, elements, command_cls) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [verb, verb_word, rest, raw, index, in_bounds, size, elements, command_cls] = $.bindKw(arguments, ["verb", "verb_word", "rest", "raw", "index", "in_bounds", "size", "elements", "command_cls"]);
  let prose_ok, bad, toks, body, first_token, first, starts, args, i, element, nums, k, m, v, text, opts, w, h, inside, el, kind, n, x, y, bw, bh, r, x1, y1, x2, y2, pts, moves, cx, cy, dx, dy, cmd, Rejected, $t1, $t2, $t3, $t4;
  Rejected = $.module("freefall.commands").Rejected;
  prose_ok = $m.isupper($.slice(verb_word, null, 1));
  bad = function bad(reason) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [reason] = $.bindKw(arguments, ["reason"]);
    return ($.t(prose_ok) ? null : Rejected($.kw({ raw, reason, index })));
  };
  if ($.eq(verb, "clear")) {
    return (!$.t(rest) ? command_cls("clear", $.dictOf(), "clear", index, $.kw({ source: (!$.eq(raw, "clear") ? raw : null) })) : null);
  }
  toks = tokens(rest);
  if ($.isinstance(toks, Bad)) {
    body = $m.strip($m.lstrip(rest, ":"));
    if ((!$.eq(verb, "answer") || $.t(prose_ok) || !$.t(body) || $.in_($.getitem(body, 0), "\"'#0123456789"))) {
      return bad(toks.reason);
    }
    first_token = _TOKEN.match(body, _SEP.match(body).end());
    if (($.t(first_token) && (_number(first_token.group()) != null))) {
      return bad(toks.reason);
    }
    toks = [body];
  }
  if (($.eq(verb, "answer") && $.t(toks) && $m.startswith($.getitem(toks, 0), ":"))) {
    $.setitem(toks, 0, $.slice($.getitem(toks, 0), 1));
    if (!$.t($.getitem(toks, 0))) {
      $m.pop(toks, 0);
    }
  }
  first = ($.t(toks) ? $.getitem(toks, 0) : "");
  starts = ($.t($t4 = $.bool(first)) ? ($.t($t3 = (_number(first) != null)) ? $t3 : ($.t($t2 = _ELEM.fullmatch(first)) ? $t2 : ($.t($t1 = _quoted(first)) ? $t1 : ($.eq(verb, "erase") && $m.startswith(first, "@"))))) : $t4);
  if (($.eq(verb, "answer") && $.t(toks) && !$.t(starts) && !$.t(prose_ok))) {
    body = $m.replace($m.strip($m.lstrip(rest, ":")), "\"", "\\\"");
    [toks, starts] = $.unpack($.tup([$.add($.add("\"", body), "\"")], true), 2);
  }
  if (!$.t(starts)) {
    return null;
  }
  args = $.dictOf();
  i = 0;
  element = null;
  nums = [];
  if ($.eq(verb, "step")) {
    k = _number(first);
    if ((k == null)) {
      return bad($.getitem(_NEEDS, "step"));
    }
    if (!($.le(1, k) && $.le(k, MAX_STEP))) {
      return bad(("step number must be 1-" + $.fmt(MAX_STEP)));
    }
    $.setitem(args, "n", k);
    i = 1;
  }
  if (($.lt(i, $.len(toks)) && $.t((m = _ELEM.fullmatch($.getitem(toks, i)))))) {
    if (!$.in_(verb, ELEMENT_SHAPES)) {
      return bad(($.fmt(verb) + " takes coordinates, not #N"));
    }
    element = $.int(m.group(1));
    i += 1;
  } else {
    while (($.lt(i, $.len(toks)) && ((v = _number($.getitem(toks, i))) != null))) {
      $m.append(nums, v);
      i += 1;
    }
  }
  text = null;
  if (($.lt(i, $.len(toks)) && $.t(_quoted($.getitem(toks, i))))) {
    text = _text($.getitem(toks, i), verb);
    if ($.isinstance(text, Bad)) {
      return bad(text.reason);
    }
    if (!$.in_(verb, $.or_(LABELED, NEEDS_TEXT))) {
      return bad(($.fmt(verb) + " takes no text"));
    }
    i += 1;
  }
  opts = _options(verb, $.slice(toks, i));
  if ($.isinstance(opts, Bad)) {
    return bad(opts.reason);
  }
  if (($.in_(verb, NEEDS_TEXT) && (text == null))) {
    return bad($.getitem(_NEEDS, verb));
  }
  [w, h] = $.unpack(size, 2);
  inside = function inside(x, y) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [x, y] = $.bindKw(arguments, ["x", "y"]);
    return in_bounds(x, y);
  };
  if ((element != null)) {
    if ((elements == null)) {
      return bad("no element table this turn; use coordinates");
    }
    el = elements.get(element);
    if (!$.isinstance(el, $.dict)) {
      return bad(("no element #" + $.fmt(element) + " in the table"));
    }
    args.update($.kw({ el: element, element: el, table: $.getattr(elements, "table", null) }));
    kind = ("el_" + $.fmt(verb));
  } else {
    kind = verb;
    n = $.len(nums);
    if ($.in_(verb, _NUM_COUNT)) {
      if (!$.eq(n, $.getitem(_NUM_COUNT, verb))) {
        return bad($.getitem(_NEEDS, verb));
      }
    } else if ($.eq(verb, "step")) {
      if (!$.eq(n, 2)) {
        return bad($.getitem(_NEEDS, "step"));
      }
    } else if ($.eq(verb, "stroke")) {
      if (($.t($.mod(n, 2, $.percent)) || !($.le(4, n) && $.le(n, $.mul(2, MAX_STROKE_POINTS))))) {
        return bad($.getitem(_NEEDS, "stroke"));
      }
    } else if ($.in_(verb, $.tup("pen", "marker"))) {
      if (($.t($.mod(n, 2, $.percent)) || !($.le(4, n) && $.le(n, $.add(2, $.mul(2, MAX_INK_MOVES)))))) {
        return bad(($.fmt(verb) + " needs X Y then 1-" + $.fmt(MAX_INK_MOVES) + " moves DX DY"));
      }
    } else if ($.eq(verb, "erase")) {
      if (($.eq(n, 0) && $.in_("id", opts) && $.eq($.len(opts), 1))) {
      } else if ((!$.eq(n, 4) || !$.eq($.len(opts), 0))) {
        return bad($.getitem(_NEEDS, "erase"));
      }
    } else if ($.eq(verb, "answer")) {
      if (!$.in_(n, $.tup(0, 2))) {
        return bad($.getitem(_NEEDS, "answer"));
      }
    }
    if (($.in_(verb, $.tup("box", "highlight", "ellipse")) || ($.eq(verb, "erase") && $.eq(n, 4)))) {
      [x, y, bw, bh] = $.unpack(nums, 4);
      if (!$.t(inside(x, y))) {
        return bad(($.fmt(verb) + " corner " + $.fmt(x) + "," + $.fmt(y) + " outside screenshot"));
      }
      if (($.le(bw, 0) || $.le(bh, 0))) {
        return bad(($.fmt(verb) + " needs positive W H"));
      }
      if (((w != null) && (h != null) && ($.gt($.add(x, bw), w) || $.gt($.add(y, bh), h)))) {
        return bad(($.fmt(verb) + " " + $.fmt(x) + "," + $.fmt(y) + " " + $.fmt(bw) + "x" + $.fmt(bh) + " runs outside screenshot"));
      }
      args.update($.kw({ x, y, w: bw, h: bh }));
    } else if ($.eq(verb, "circle")) {
      [x, y, r] = $.unpack(nums, 3);
      if (!$.t(inside(x, y))) {
        return bad(("circle centre " + $.fmt(x) + "," + $.fmt(y) + " outside screenshot"));
      }
      if ($.le(r, 0)) {
        return bad("circle needs a positive R");
      }
      if (((w != null) && (h != null) && $.gt(r, $.max(w, h)))) {
        return bad("circle R larger than the screenshot");
      }
      args.update($.kw({ x, y, r }));
    } else if ($.in_(verb, $.tup("line", "arrow"))) {
      [x1, y1, x2, y2] = $.unpack(nums, 4);
      if (!($.t(inside(x1, y1)) && $.t(inside(x2, y2)))) {
        return bad(($.fmt(verb) + " point outside screenshot"));
      }
      if ($.eq($.tup(x1, y1), $.tup(x2, y2))) {
        return bad(($.fmt(verb) + " needs two different points"));
      }
      args.update($.kw({ x1, y1, x2, y2 }));
    } else if ($.eq(verb, "stroke")) {
      pts = (() => { const $r = []; for (const j of $.iter($.range(0, n, 2))) { $r.push([$.getitem(nums, j), $.getitem(nums, $.add(j, 1))]); } return $r; })();
      if (!$.all((function* ($first) { for (const [x, y] of $.iter($first)) { yield inside(x, y); } })($.iter(pts)))) {
        return bad("stroke point outside screenshot");
      }
      $.setitem(args, "pts", pts);
    } else if ($.in_(verb, $.tup("pen", "marker"))) {
      [x, y] = $.unpack($.tup($.getitem(nums, 0), $.getitem(nums, 1)), 2);
      moves = (() => { const $r = []; for (const j of $.iter($.range(2, n, 2))) { $r.push([$.getitem(nums, j), $.getitem(nums, $.add(j, 1))]); } return $r; })();
      [cx, cy] = $.unpack($.tup(x, y), 2);
      if (!$.t(inside(cx, cy))) {
        return bad(($.fmt(verb) + " start " + $.fmt(x) + "," + $.fmt(y) + " outside screenshot"));
      }
      for ([dx, dy] of $.iter(moves)) {
        [cx, cy] = $.unpack($.tup($.add(cx, dx), $.add(cy, dy)), 2);
        if (!$.t(inside(cx, cy))) {
          return bad(($.fmt(verb) + " runs outside screenshot at " + $.fmt(cx) + "," + $.fmt(cy)));
        }
      }
      args.update($.kw({ x, y, moves }));
    } else if ($.eq(n, 2)) {
      [x, y] = $.unpack(nums, 2);
      if (!$.t(inside(x, y))) {
        return bad(($.fmt(verb) + " " + $.fmt(x) + "," + $.fmt(y) + " outside screenshot"));
      }
      args.update($.kw({ x, y }));
    }
  }
  if ((text != null)) {
    $.setitem(args, ($.in_(verb, NEEDS_TEXT) ? "text" : "label"), text);
  }
  args.update(opts);
  cmd = command_cls(kind, args, raw, index);
  cmd.raw = format_line(cmd);
  if (!$.eq($.attr(cmd, "raw"), raw)) {
    cmd.source = raw;
  }
  return cmd;
}
export function base_verb(verb) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [verb] = $.bindKw(arguments, ["verb"]);
  return ($.in_(verb, ELEMENT_DRAW_VERBS) ? $.slice(verb, 3) : verb);
}
export function format_line(cmd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
  let a, verb, parts, key, quote;
  quote = $.module("freefall.commands").quote;
  a = cmd.args;
  verb = base_verb(cmd.verb);
  parts = [verb];
  if ($.eq(verb, "step")) {
    $m.append(parts, $.str($.getitem(a, "n")));
  }
  if ($.in_("el", a)) {
    $m.append(parts, ("#" + $.fmt($.getitem(a, "el"))));
  } else if (($.in_(verb, $.tup("box", "highlight", "ellipse", "erase")) && $.in_("w", a))) {
    parts = $.iadd(parts, (() => { const $r = []; for (const k of $.iter($.tup("x", "y", "w", "h"))) { $r.push($.str($.getitem(a, k))); } return $r; })());
  } else if ($.eq(verb, "circle")) {
    parts = $.iadd(parts, (() => { const $r = []; for (const k of $.iter($.tup("x", "y", "r"))) { $r.push($.str($.getitem(a, k))); } return $r; })());
  } else if ($.in_(verb, $.tup("line", "arrow"))) {
    parts = $.iadd(parts, (() => { const $r = []; for (const k of $.iter($.tup("x1", "y1", "x2", "y2"))) { $r.push($.str($.getitem(a, k))); } return $r; })());
  } else if ($.eq(verb, "stroke")) {
    parts = $.iadd(parts, (() => { const $r = []; for (const p of $.iter($.getitem(a, "pts"))) { for (const v of $.iter(p)) { $r.push($.str(v)); } } return $r; })());
  } else if ($.in_(verb, $.tup("pen", "marker"))) {
    parts = $.iadd(parts, $.add([$.str($.getitem(a, "x")), $.str($.getitem(a, "y"))], (() => { const $r = []; for (const m of $.iter($.getitem(a, "moves"))) { for (const v of $.iter(m)) { $r.push($.str(v)); } } return $r; })()));
  } else if ($.in_("x", a)) {
    parts = $.iadd(parts, [$.str($.getitem(a, "x")), $.str($.getitem(a, "y"))]);
  }
  for (key of $.iter($.tup("label", "text"))) {
    if ($.t(a.get(key))) {
      $m.append(parts, quote($.getitem(a, key)));
    }
  }
  if ($.in_("id", a)) {
    $m.append(parts, $.add("@", $.getitem(a, "id")));
  }
  if ($.in_("color", a)) {
    $m.append(parts, ("color=" + $.fmt($.getitem(a, "color"))));
  }
  if ($.in_("icon", a)) {
    $m.append(parts, ("icon=" + $.fmt($.getitem(a, "icon"))));
  }
  if ($.in_("width", a)) {
    $m.append(parts, ("width=" + $.fmt($.getitem(a, "width"))));
  }
  if ($.in_("speed", a)) {
    $m.append(parts, ("speed=" + $.fmt($.getitem(a, "speed"))));
  }
  if ($.t(a.get("straight"))) {
    $m.append(parts, "straight");
  }
  if ($.t(a.get("keep"))) {
    $m.append(parts, "keep");
  }
  return $m.join(" ", parts);
}
export function to_frame(cmd, width, height) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, width, height] = $.bindKw(arguments, ["cmd", "width", "height"]);
  let a, kx, ky, gx, gy, x, y, moves, dx, dy, nx, ny, out, Command, Rejected, grid_len_to_px, grid_to_px, $t1, $t2, $t3;
  Command = $.module("freefall.commands").Command;
  Rejected = $.module("freefall.commands").Rejected;
  grid_len_to_px = $.module("freefall.commands").grid_len_to_px;
  grid_to_px = $.module("freefall.commands").grid_to_px;
  if (!$.in_(cmd.verb, DRAW_VERBS)) {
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
  if (($.in_(cmd.verb, $.tup("line", "arrow")) && $.eq($.tup($.getitem(a, "x1"), $.getitem(a, "y1")), $.tup($.getitem(a, "x2"), $.getitem(a, "y2"))))) {
    return Rejected(cmd.as_written, ($.fmt(cmd.verb) + " needs two different points in pixels"), $.attr(cmd, "index"));
  }
  if ($.in_("w", a)) {
    $.setitem(a, "w", $.min(grid_len_to_px($.getitem(a, "w"), width), $.sub(width, $.getitem(a, "x"))));
    $.setitem(a, "h", $.min(grid_len_to_px($.getitem(a, "h"), height), $.sub(height, $.getitem(a, "y"))));
  }
  if ($.in_("r", a)) {
    $.setitem(a, "r", grid_len_to_px($.getitem(a, "r"), $.round($.truediv($.add(width, height), 2))));
  }
  if ($.in_("pts", a)) {
    $.setitem(a, "pts", (() => { const $r = []; for (const [x, y] of $.iter($.getitem(a, "pts"))) { $r.push([grid_to_px(x, width), grid_to_px(y, height)]); } return $r; })());
  }
  if ($.in_("moves", a)) {
    [gx, gy] = $.unpack($.tup($.getitem(cmd.args, "x"), $.getitem(cmd.args, "y")), 2);
    [x, y] = $.unpack($.tup($.getitem(a, "x"), $.getitem(a, "y")), 2);
    moves = [];
    for ([dx, dy] of $.iter($.getitem(a, "moves"))) {
      [gx, gy] = $.unpack($.tup($.add(gx, dx), $.add(gy, dy)), 2);
      [nx, ny] = $.unpack($.tup(grid_to_px(gx, width), grid_to_px(gy, height)), 2);
      $m.append(moves, [$.sub(nx, x), $.sub(ny, y)]);
      [x, y] = $.unpack($.tup(nx, ny), 2);
    }
    if (!$.any((function* ($first) { for (const [dx, dy] of $.iter($first)) { yield ($.t($t2 = dx) ? $t2 : dy); } })($.iter(moves)))) {
      return Rejected(cmd.as_written, ($.fmt(cmd.verb) + " needs a path longer than one pixel"), $.attr(cmd, "index"));
    }
    $.setitem(a, "moves", moves);
  }
  out = Command(cmd.verb, a, $.attr(cmd, "raw"), $.attr(cmd, "index"), $.kw({ source: ($.t($t3 = cmd.source) ? $t3 : $.attr(cmd, "raw")), comment: cmd.comment }));
  out.raw = format_line(out);
  return out;
}
export function is_legacy(cmd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
  let keys;
  keys = LEGACY_KEYS.get(cmd.verb);
  return ((keys != null) && $.le($.setOf_(cmd.args), keys));
}
export function text_of(cmd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
  let $t1, $t2;
  return ($.t($t2 = cmd.args.get("text")) ? $t2 : ($.t($t1 = cmd.args.get("label")) ? $t1 : ""));
}
DrawBudget = $.cls(class DrawBudget extends $.PyObject {
  new_turn() {
    const self = this;
    self.turn_count = 0;
    self.turn_answers = 0;
  }
  check(cmd, now) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, now] = $.bindKw(arguments, ["cmd", "now"]);
    const self = this;
    let verb, name;
    verb = base_verb(cmd.verb);
    if ($.eq(verb, "clear")) {
      $m.clear(self.kept);
      self.kept_anonymous = 0;
      return null;
    }
    if ($.eq(verb, "erase")) {
      if ($.in_("id", cmd.args)) {
        self.kept.discard($.getitem(cmd.args, "id"));
      }
      return null;
    }
    self.times = (() => { const $r = []; for (const t of $.iter(self.times)) { if (!$.lt($.sub(now, t), self.window_s)) continue; $r.push(t); } return $r; })();
    if ($.ge(self.turn_count, self.per_turn)) {
      return ("too many drawings this turn (at most " + $.fmt(self.per_turn) + "); clear or erase first");
    }
    if ($.ge($.len(self.times), self.per_window)) {
      return ("drawing too fast (at most " + $.fmt(self.per_window) + " in " + $.fmt(self.window_s, ".0f") + " s)");
    }
    if (($.eq(verb, "answer") && $.ge(self.turn_answers, self.answers_per_turn))) {
      return ("at most " + $.fmt(self.answers_per_turn) + " answer cards per turn");
    }
    if ($.t(cmd.args.get("keep"))) {
      name = cmd.args.get("id");
      if ((!$.in_(name, self.kept) && $.ge($.add($.len(self.kept), self.kept_anonymous), self.max_kept))) {
        return ("at most " + $.fmt(self.max_kept) + " kept drawings; erase or clear first");
      }
      if ($.t(name)) {
        self.kept.add(name);
      } else {
        self.kept_anonymous = self.kept_anonymous + 1;
      }
    } else if ($.t(cmd.args.get("id"))) {
      self.kept.discard($.getitem(cmd.args, "id"));
    }
    self.turn_count = self.turn_count + 1;
    self.turn_answers = $.iadd(self.turn_answers, $.eq(verb, "answer"));
    $m.append(self.times, now);
    return null;
  }
  cleared() {
    const self = this;
    $m.clear(self.kept);
    self.kept_anonymous = 0;
  }
  release(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    if ((!$.t(cmd.args.get("keep")) || $.in_(base_verb(cmd.verb), $.tup("clear", "erase")))) {
      return null;
    }
    if ($.t(cmd.args.get("id"))) {
      self.kept.discard($.getitem(cmd.args, "id"));
    } else if ($.t(self.kept_anonymous)) {
      self.kept_anonymous = self.kept_anonymous - 1;
    }
  }
  dismissed(ids) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ids] = $.bindKw(arguments, ["ids"]);
    const self = this;
    if ($.t(ids)) {
      self.kept.difference_update(ids);
    } else if ($.t(self.kept_anonymous)) {
      self.kept_anonymous = self.kept_anonymous - 1;
    }
  }
});
$.dataclass(DrawBudget, [["per_turn", 12], ["per_window", 24], ["window_s", 10.0], ["max_kept", 8], ["answers_per_turn", 2], ["times", null, () => $.call($.list)], ["turn_count", 0], ["turn_answers", 0], ["kept", null, () => $.call($.setOf_)], ["kept_anonymous", 0]], {"floats": ["window_s"]});
DrawBudget.__module__ = "freefall.draw";
EVENT_KINDS = $.tup("cleared", "dismissed", "moved", "paused", "resumed");
export function feedback_line(kind, ids, by) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [kind, ids, by] = $.bindKw(arguments, ["kind", "ids", "by"]);
  if (ids === undefined) ids = null;
  if (by === undefined) by = "user";
  let names, $t1, $t2;
  names = ($.t($t1 = $m.join(", ", (function* ($first) { for (const i of $.iter($first)) { yield $.add("@", i); } })($.iter(($.t($t2 = ids) ? $t2 : []))))) ? $t1 : "a drawing");
  if ($.eq(kind, "cleared")) {
    return ($.eq(by, "user") ? "The user cleared your drawings. Do not draw them again unless asked." : "Your drawings were cleared.");
  }
  if ($.eq(kind, "dismissed")) {
    if ($.eq(by, "client")) {
      return ("The client removed " + $.fmt(names) + ".");
    }
    return ("The user dismissed " + $.fmt(names) + ". Do not draw it again unless asked.");
  }
  if ($.eq(kind, "moved")) {
    return ($.fmt(names) + " moved with its window or element: the screen changed, look again before clicking.");
  }
  if ($.eq(kind, "paused")) {
    return "The user paused drawing: draw lines are not shown until they turn it back on. Answer with say.";
  }
  if ($.eq(kind, "resumed")) {
    return "Drawing is back on.";
  }
  return ("drawing event " + $.fmt(kind));
}
export const $set = (name, value) => {
  switch (name) {
    case "asks_for_secret": asks_for_secret = value; break;
    case "strip_links": strip_links = value; break;
    case "unquote": unquote = value; break;
    case "tokens": tokens = value; break;
    case "_quoted": _quoted = value; break;
    case "_number": _number = value; break;
    case "_text": _text = value; break;
    case "_options": _options = value; break;
    case "parse": parse = value; break;
    case "base_verb": base_verb = value; break;
    case "format_line": format_line = value; break;
    case "to_frame": to_frame = value; break;
    case "is_legacy": is_legacy = value; break;
    case "text_of": text_of = value; break;
    case "feedback_line": feedback_line = value; break;
    case "SHAPES": SHAPES = value; break;
    case "DRAW_VERBS": DRAW_VERBS = value; break;
    case "DRAW_ALIASES": DRAW_ALIASES = value; break;
    case "ELEMENT_SHAPES": ELEMENT_SHAPES = value; break;
    case "ELEMENT_DRAW_VERBS": ELEMENT_DRAW_VERBS = value; break;
    case "ALL_DRAW_VERBS": ALL_DRAW_VERBS = value; break;
    case "LEGACY_KEYS": LEGACY_KEYS = value; break;
    case "MAX_LABEL": MAX_LABEL = value; break;
    case "MAX_TEXT": MAX_TEXT = value; break;
    case "MAX_CARD": MAX_CARD = value; break;
    case "MAX_ANSWER": MAX_ANSWER = value; break;
    case "MAX_STROKE_POINTS": MAX_STROKE_POINTS = value; break;
    case "MAX_INK_MOVES": MAX_INK_MOVES = value; break;
    case "MAX_STEP": MAX_STEP = value; break;
    case "MAX_WIDTH": MAX_WIDTH = value; break;
    case "SPEED_PRESETS": SPEED_PRESETS = value; break;
    case "MIN_SPEED": MIN_SPEED = value; break;
    case "MAX_SPEED": MAX_SPEED = value; break;
    case "COLORS": COLORS = value; break;
    case "_ID": _ID = value; break;
    case "_HEX": _HEX = value; break;
    case "_ICON": _ICON = value; break;
    case "REFUSED_ICONS": REFUSED_ICONS = value; break;
    case "MIN_ALPHA": MIN_ALPHA = value; break;
    case "_ASKS_SECRET": _ASKS_SECRET = value; break;
    case "_MD_LINK": _MD_LINK = value; break;
    case "_AUTOLINK": _AUTOLINK = value; break;
    case "_NUM": _NUM = value; break;
    case "_ELEM": _ELEM = value; break;
    case "_TOKEN": _TOKEN = value; break;
    case "_SEP": _SEP = value; break;
    case "_NUM_COUNT": _NUM_COUNT = value; break;
    case "_NEEDS": _NEEDS = value; break;
    case "LABELED": LABELED = value; break;
    case "NEEDS_TEXT": NEEDS_TEXT = value; break;
    case "WIDTHS": WIDTHS = value; break;
    case "ICONS": ICONS = value; break;
    case "PACED": PACED = value; break;
    case "Bad": Bad = value; break;
    case "DrawBudget": DrawBudget = value; break;
    case "EVENT_KINDS": EVENT_KINDS = value; break;
    default: throw new $.AttributeError(name);
  }
};
