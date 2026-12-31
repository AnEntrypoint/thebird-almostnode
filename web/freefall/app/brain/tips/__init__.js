import * as $ from "../../../py/rt.js";
import * as $m from "../../../py/methods.js";
import * as importlib from "../../../py/importlib.js";
import * as pkgutil from "../../../py/pkgutil.js";
import { ModuleType } from "../../../py/types.js";
import { Iterable } from "../../../py/typing.js";
import { register } from "../../../py/registry.js";
import * as $sub0 from "./finder_move.js";
import * as $sub1 from "./mail_mailboxes.js";
import * as $sub2 from "./music_library.js";
import * as $sub3 from "./notes_title.js";
import * as $sub4 from "./play_pause.js";
import * as $sub5 from "./search_ran.js";
register("freefall.brain.tips.finder_move", $sub0);
register("freefall.brain.tips.mail_mailboxes", $sub1);
register("freefall.brain.tips.music_library", $sub2);
register("freefall.brain.tips.notes_title", $sub3);
register("freefall.brain.tips.play_pause", $sub4);
register("freefall.brain.tips.search_ran", $sub5);
export const __name__ = "freefall.brain.tips";
export let MODULES;
export function app_is(table, name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table, name] = $.bindKw(arguments, ["table", "name"]);
  let app, $t1;
  app = $m.join(" ", $m.split($m.removesuffix($m.lower($.str(($.t($t1 = $.getattr(table, "app", "")) ? $t1 : ""))), ".app")));
  return $.eq(app, $m.lower(name));
}
export function _load() {
  let found;
  found = $.sorted(pkgutil.iter_modules(["freefall.brain.tips"]), $.kw({ key: ((m) => m.name) }));
  return (() => { const $r = []; for (const m of $.iter(found)) { if (!!$m.startswith(m.name, "_")) continue; $r.push(importlib.import_module(($.fmt("freefall.brain.tips") + "." + $.fmt(m.name)))); } return $r; })();
}
MODULES = _load();
export function due(task, table, lines, given) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, table, lines, given] = $.bindKw(arguments, ["task", "table", "lines", "given"]);
  let ran, out, mod, key, text, $t1, $t2;
  if ((table == null)) {
    return [];
  }
  task = ($.t($t1 = task) ? $t1 : "");
  ran = $.list(lines);
  out = [];
  for (mod of $.iter(MODULES)) {
    key = $.tup(task, mod.__name__);
    if ($.in_(key, given)) {
      continue;
    }
    try {
      text = mod.tip(task, table, ran);
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, $.Exception)) {
        continue;
      } else {
        throw $e2;
      }
    }
    if ($.t(text)) {
      given.add(key);
      $m.append(out, text);
    }
  }
  return out;
}
export const $set = (name, value) => {
  switch (name) {
    case "app_is": app_is = value; break;
    case "_load": _load = value; break;
    case "due": due = value; break;
    case "MODULES": MODULES = value; break;
    default: throw new $.AttributeError(name);
  }
};
