import * as $ from "../../../py/rt.js";
import * as $m from "../../../py/methods.js";
import * as re from "../../../py/re.js";
import { app_is } from "./__init__.js";
export const __name__ = "freefall.brain.tips.notes_title";
export let _CALLED, _STOP, NOTE;
_CALLED = re.compile("\\bnote\\s+(?:called|named|titled|with\\s+the\\s+title)\\s+(?:[\\\"“'‘](?P<quoted>[^\\\"”'’\\n]{1,80})[\\\"”'’]|(?P<bare>[^\\s,.;:!?\\\"“”'‘’]+(?:\\s+[^\\s,.;:!?\\\"“”'‘’]+){0,3}))", re.I);
_STOP = re.compile("\\s+(?:and|with|that|saying|containing|listing|holding|in|on|for|to|then|from|about)\\b.*$", re.I);
NOTE = "Notes: a note's first line is its title, the name the task gives it. For the note called \"{name}\", write that name first (type \"{name}\\n\"), then paste or type the rest on the next line. Never paste the text first, and never select all to fix the title: put the cursor at the very start instead. Title and text go in one new note: never make a second note for either. Once both are in, write done.";
export function asked_name(task) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task] = $.bindKw(arguments, ["task"]);
  let m, name, $t1, $t2;
  m = _CALLED.search(($.t($t1 = task) ? $t1 : ""));
  if ((m == null)) {
    return null;
  }
  if ($.t(m.group("quoted"))) {
    name = m.group("quoted");
  } else {
    name = _STOP.sub("", m.group("bare"));
  }
  name = $m.join(" ", $m.split(name));
  return ($.t($t2 = name) ? $t2 : null);
}
export function tip(task, table, lines) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, table, lines] = $.bindKw(arguments, ["task", "table", "lines"]);
  let name;
  if (!$.t(app_is(table, "Notes"))) {
    return null;
  }
  name = asked_name(task);
  return ($.t(name) ? $m.format(NOTE, $.kw({ name })) : null);
}
export const $set = (name, value) => {
  switch (name) {
    case "asked_name": asked_name = value; break;
    case "tip": tip = value; break;
    case "_CALLED": _CALLED = value; break;
    case "_STOP": _STOP = value; break;
    case "NOTE": NOTE = value; break;
    default: throw new $.AttributeError(name);
  }
};
