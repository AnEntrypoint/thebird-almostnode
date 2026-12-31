import * as $ from "../../../py/rt.js";
import * as re from "../../../py/re.js";
import { app_is } from "./__init__.js";
export const __name__ = "freefall.brain.tips.finder_move";
export let _MOVE, _COPY, _MOVE_PASTE, NOTE;
_MOVE = re.compile("\\bmove\\b", re.I);
_COPY = $.setOf("cmd", "c");
_MOVE_PASTE = $.setOf("cmd", "option", "v");
NOTE = "Finder: your cmd+c copied the selected file, and it has not moved yet. Go to the folder it should move to (press that folder's row in the sidebar if it is not open), then press cmd+option+v there to move it: cmd+v would leave the file where it was. Do not click the file again first: a click on a selected name starts a rename.";
export function tip(task, table, lines) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, table, lines] = $.bindKw(arguments, ["task", "table", "lines"]);
  let copied, r, keys;
  if ((!$.t(app_is(table, "Finder")) || !$.t(_MOVE.search(task)))) {
    return null;
  }
  copied = false;
  for (r of $.iter(lines)) {
    if ((!$.t(r.ok) || !$.eq(r.verb, "press"))) {
      continue;
    }
    keys = $.setOf_($.attr(r, "keys"));
    if (($.eq(keys, _COPY) && (r.table != null) && $.t(app_is(r.table, "Finder")))) {
      copied = true;
    } else if ($.le(_MOVE_PASTE, keys)) {
      copied = false;
    }
  }
  return ($.t(copied) ? NOTE : null);
}
export const $set = (name, value) => {
  switch (name) {
    case "tip": tip = value; break;
    case "_MOVE": _MOVE = value; break;
    case "_COPY": _COPY = value; break;
    case "_MOVE_PASTE": _MOVE_PASTE = value; break;
    case "NOTE": NOTE = value; break;
    default: throw new $.AttributeError(name);
  }
};
