import * as $ from "../../../py/rt.js";
import * as $m from "../../../py/methods.js";
import * as re from "../../../py/re.js";
import { app_is } from "./__init__.js";
export const __name__ = "freefall.brain.tips.music_library";
export let _PLAY, NOTE;
_PLAY = re.compile("\\b(?:play|put\\s+on|listen\\s+to)\\b", re.I);
NOTE = "Music: to play something, look in the Library first: press \"Songs\" (#{n}) in the sidebar, even when the window shows the Apple Music store, and start a song (double click it, or select it and press space): any song when the task names none, else the one it names. Search only for a song, artist or genre the Library does not show, and look in the Library results too: Apple Music results need a signed-in account and may show nothing.";
export function _shown(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let $t1, $t2, $t3;
  return $m.join(" ", $m.split($.str(($.t($t3 = el.get("value")) ? $t3 : ($.t($t2 = el.get("title")) ? $t2 : ($.t($t1 = el.get("label")) ? $t1 : ""))))));
}
export function tip(task, table, lines) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, table, lines] = $.bindKw(arguments, ["task", "table", "lines"]);
  let n;
  if ((!$.t(app_is(table, "Music")) || !$.t(_PLAY.search(task)))) {
    return null;
  }
  n = $.next((function* ($first) { for (const [k, el] of $.iter($first)) { if (!$.eq(_shown(el), "Songs")) continue; yield k; } })($.iter(table.elements.items())), null);
  return ((n == null) ? null : $m.format(NOTE, $.kw({ n })));
}
export const $set = (name, value) => {
  switch (name) {
    case "_shown": _shown = value; break;
    case "tip": tip = value; break;
    case "_PLAY": _PLAY = value; break;
    case "NOTE": NOTE = value; break;
    default: throw new $.AttributeError(name);
  }
};
