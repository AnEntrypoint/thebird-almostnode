import * as $ from "../../../py/rt.js";
import * as $m from "../../../py/methods.js";
import * as re from "../../../py/re.js";
export const __name__ = "freefall.brain.tips.play_pause";
export let _TOGGLE, _BUTTONS, NOTE;
_TOGGLE = re.compile("^\\s*(?:play|pause|play\\s*/\\s*pause|play\\s+pause)\\s*$", re.I);
_BUTTONS = $.frozenset($.setOf("AXButton", "button"));
NOTE = "Play and Pause are one toggle: a second press undoes the first. You pressed \"{name}\": before you press it again, read on this screen whether something is playing (the button now reads Pause, the time or the Track Position moves). An element list that looks the same does not mean the press did nothing. If nothing plays, start an item itself (double click a song) instead of pressing the button again.";
export function _name(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let $t1, $t2;
  return $m.join(" ", $m.split($.str(($.t($t2 = el.get("title")) ? $t2 : ($.t($t1 = el.get("label")) ? $t1 : "")))));
}
export function tip(task, table, lines) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, table, lines] = $.bindKw(arguments, ["task", "table", "lines"]);
  let r, el, name;
  for (r of $.iter(lines)) {
    el = r.element;
    if (($.t(r.ok) && $.eq(r.verb, "el_press") && (el != null) && $.in_(el.get("role"), _BUTTONS))) {
      name = _name(el);
      if ($.t(_TOGGLE.match(name))) {
        return $m.format(NOTE, $.kw({ name }));
      }
    }
  }
  return null;
}
export const $set = (name, value) => {
  switch (name) {
    case "_name": _name = value; break;
    case "tip": tip = value; break;
    case "_TOGGLE": _TOGGLE = value; break;
    case "_BUTTONS": _BUTTONS = value; break;
    case "NOTE": NOTE = value; break;
    default: throw new $.AttributeError(name);
  }
};
