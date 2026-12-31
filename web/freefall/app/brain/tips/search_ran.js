import * as $ from "../../../py/rt.js";
import * as table_proof from "../table_proof.js";
export const __name__ = "freefall.brain.tips.search_ran";
export let NOTE;
NOTE = "The address field now shows a results address whose query holds the words you searched for: the search ran (many pages empty their own search field after a search). If the search was the whole task, write done now; do not type the words or press Search again.";
export function tip(task, table, lines) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, table, lines] = $.bindKw(arguments, ["task", "table", "lines"]);
  let start, rows_after;
  start = $.next((function* ($first) { for (const r of $.iter($first)) { if (!(r.table != null)) continue; yield r.table; } })($.iter($.sorted(lines, $.kw({ key: ((r) => r.turn) })))), null);
  if ((start == null)) {
    return null;
  }
  rows_after = $.list(table.elements.values());
  if ($.t(table_proof.search_proved(task, lines, rows_after, $.list(start.elements.values())))) {
    return NOTE;
  }
  return null;
}
export const $set = (name, value) => {
  switch (name) {
    case "tip": tip = value; break;
    case "NOTE": NOTE = value; break;
    default: throw new $.AttributeError(name);
  }
};
