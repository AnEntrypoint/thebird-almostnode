import * as $ from "../../../py/rt.js";
import * as re from "../../../py/re.js";
import { app_is } from "./__init__.js";
export const __name__ = "freefall.brain.tips.mail_mailboxes";
export let _EMPTY, NOTE;
_EMPTY = re.compile("^\\s*(?:0|no)\\s+messages?\\s*$", re.I);
NOTE = "Mail: the mailbox shown has no messages. Before you tell the user a message is not there, open the other mailboxes in the sidebar (press the one with an unread count first, then each account's Inbox) and look for it there.";
export function tip(task, table, lines) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, table, lines] = $.bindKw(arguments, ["task", "table", "lines"]);
  let el, v, $t1;
  if (!$.t(app_is(table, "Mail"))) {
    return null;
  }
  for (el of $.iter(table.elements.values())) {
    if ($.any((function* ($first) { for (const k of $.iter($first)) { yield ($.t($t1 = $.isinstance((v = el.get(k)), $.str)) ? _EMPTY.match(v) : $t1); } })($.iter($.tup("value", "title", "label"))))) {
      return NOTE;
    }
  }
  return null;
}
export const $set = (name, value) => {
  switch (name) {
    case "tip": tip = value; break;
    case "_EMPTY": _EMPTY = value; break;
    case "NOTE": NOTE = value; break;
    default: throw new $.AttributeError(name);
  }
};
