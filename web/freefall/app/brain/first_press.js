import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as re from "../../py/re.js";
import { element_name } from "../commands.js";
export const __name__ = "freefall.brain.first_press";
export let MAX_CANDIDATES, PRESSABLE, _WORD, _STOP;
MAX_CANDIDATES = 24;
PRESSABLE = $.setOf("AXButton", "AXCheckBox", "AXRadioButton", "AXMenuItem", "AXMenuButton", "AXPopUpButton", "AXLink", "AXDisclosureTriangle", "AXTab", "AXCell", "AXRow", "button", "link", "tab", "menuitem", "cell", "row", "checkbox", "radio");
_WORD = re.compile("\\w+");
_STOP = $.setOf("a", "an", "the", "to", "of", "in", "on", "for", "and", "or", "my", "this", "that", "it", "is", "be");
export function candidates(table) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table] = $.bindKw(arguments, ["table"]);
  let out, n, el;
  out = [];
  for ([n, el] of $.iter(table.elements.items())) {
    if (($.in_(el.get("role"), PRESSABLE) && (el.get("enabled") !== false) && $.t(element_name(el)))) {
      $m.append(out, $.tup(n, el));
      if ($.eq($.len(out), MAX_CANDIDATES)) {
        break;
      }
    }
  }
  return out;
}
export function words(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return (() => { const $r = $.setOf(); for (const w of $.iter(_WORD.findall($m.lower(text)))) { if (!!$.in_(w, _STOP)) continue; $r.add(w); } return $r; })();
}
export function guess(task, cands) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, cands] = $.bindKw(arguments, ["task", "cands"]);
  let said, scored;
  said = words(task);
  scored = $.sorted((function* ($first) { for (const [n, el] of $.iter($first)) { yield $.tup($.len($.and_(said, words(element_name(el)))), n); } })($.iter(cands)), $.kw({ reverse: true }));
  if ((!$.t(scored) || $.eq($.getitem($.getitem(scored, 0), 0), 0) || ($.gt($.len(scored), 1) && $.eq($.getitem($.getitem(scored, 1), 0), $.getitem($.getitem(scored, 0), 0))))) {
    return null;
  }
  return $.getitem($.getitem(scored, 0), 1);
}
export const $set = (name, value) => {
  switch (name) {
    case "candidates": candidates = value; break;
    case "words": words = value; break;
    case "guess": guess = value; break;
    case "MAX_CANDIDATES": MAX_CANDIDATES = value; break;
    case "PRESSABLE": PRESSABLE = value; break;
    case "_WORD": _WORD = value; break;
    case "_STOP": _STOP = value; break;
    default: throw new $.AttributeError(name);
  }
};
