import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as re from "../../py/re.js";
export const __name__ = "freefall.brain.done_recheck";
export let SENT_BACK, FEEDBACK, _RESULTS, _ONE_THING, _SEARCH_TASK, SELECT_ALL, TO_END;
SENT_BACK = 1;
FEEDBACK = "You wrote done, but {why}. The task asks for the thing itself: open the matching result (click it or press it), check it is the one asked for, then write done. If nothing matches, use say to tell the user.";
_RESULTS = re.compile("\\b(?:search\\s+)?results?\\s+(?:are\\s+|is\\s+)?(?:now\\s+)?(?:showing|shown|listed|displayed|visible|appear)|\\bshowing\\s+(?:the\\s+)?(?:search\\s+)?results\\b|\\b(?:list|page)\\s+of\\s+(?:search\\s+)?results\\b", re.IGNORECASE);
_ONE_THING = re.compile("^\\s*(?:please\\s+)?(?:find|show(?:\\s+me)?|open|locate|look\\s+up|go\\s+to|pull\\s+up)\\b", re.I);
_SEARCH_TASK = re.compile("\\b(?:search|searches|searching|results|list|all)\\b", re.IGNORECASE);
SELECT_ALL = $.tup($.frozenset($.setOf("cmd", "a")), $.frozenset($.setOf("control", "a")), $.frozenset($.setOf("ctrl", "a")));
TO_END = $.tup($.frozenset($.setOf("cmd", "end")), $.frozenset($.setOf("cmd", "down")), $.frozenset($.setOf("control", "end")), $.frozenset($.setOf("ctrl", "end")), $.frozenset($.setOf("end")));
export function _keys(r) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [r] = $.bindKw(arguments, ["r"]);
  let $t1;
  return $.frozenset((function* ($first) { for (const k of $.iter($first)) { yield $m.casefold(k); } })($.iter(($.t($t1 = $.getattr(r, "keys", $.tup())) ? $t1 : $.tup()))));
}
export function _appends(r, turn_lines) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [r, turn_lines] = $.bindKw(arguments, ["r", "turn_lines"]);
  let appending, b, $t1;
  if ((!$.eq(r.verb, "type") || !$.t($m.strip(($.t($t1 = r.text) ? $t1 : ""))))) {
    return false;
  }
  appending = false;
  for (b of $.iter($.slice(turn_lines, null, $m.index(turn_lines, r)))) {
    if (($.eq(b.verb, "press") && $.in_(_keys(b), TO_END))) {
      appending = true;
    } else if ((($.eq(b.verb, "press") && $.in_(_keys(b), SELECT_ALL)) || $.in_(b.verb, $.tup("el_focus", "el_type")))) {
      appending = false;
    }
  }
  return appending;
}
export function retyped(lines) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [lines] = $.bindKw(arguments, ["lines"]);
  let ok, last, by_turn, r, appended, turn, turn_lines;
  ok = (() => { const $r = []; for (const r of $.iter(lines)) { if (!$.t($.getattr(r, "ok", false))) continue; $r.push(r); } return $r; })();
  if (!$.t(ok)) {
    return null;
  }
  last = $.max((function* ($first) { for (const r of $.iter($first)) { yield r.turn; } })($.iter(ok)));
  by_turn = $.dictOf();
  for (r of $.iter(ok)) {
    $m.append(by_turn.setdefault(r.turn, []), r);
  }
  appended = $.dictOf();
  for ([turn, turn_lines] of $.iter(by_turn.items())) {
    for (r of $.iter(turn_lines)) {
      if ($.t(_appends(r, turn_lines))) {
        appended.setdefault($m.casefold($m.strip(r.text)), $.setOf_()).add(turn);
      }
    }
  }
  if ($.any((function* ($first) { for (const seen of $.iter($first)) { yield ($.in_(last, seen) && $.ge($.len(seen), 2)); } })($.iter(appended.values())))) {
    return "the last turn typed again what an earlier turn typed: the first try did not land";
  }
  return null;
}
export function results_only(task, summary) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, summary] = $.bindKw(arguments, ["task", "summary"]);
  if ((!$.isinstance(task, $.str) || !$.isinstance(summary, $.str))) {
    return null;
  }
  if ((!$.t(_ONE_THING.search(task)) || $.t(_SEARCH_TASK.search(task)))) {
    return null;
  }
  if (!$.t(_RESULTS.search(summary))) {
    return null;
  }
  return "your summary says only the search results are showing";
}
export const $set = (name, value) => {
  switch (name) {
    case "_keys": _keys = value; break;
    case "_appends": _appends = value; break;
    case "retyped": retyped = value; break;
    case "results_only": results_only = value; break;
    case "SENT_BACK": SENT_BACK = value; break;
    case "FEEDBACK": FEEDBACK = value; break;
    case "_RESULTS": _RESULTS = value; break;
    case "_ONE_THING": _ONE_THING = value; break;
    case "_SEARCH_TASK": _SEARCH_TASK = value; break;
    case "SELECT_ALL": SELECT_ALL = value; break;
    case "TO_END": TO_END = value; break;
    default: throw new $.AttributeError(name);
  }
};
