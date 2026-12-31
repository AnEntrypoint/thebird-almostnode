import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as asyncio from "../../py/asyncio.js";
import { ConfigError } from "../config.js";
export const __name__ = "freefall.decide.split";
export let DONE, SplitDecider;
DONE = "step_done";
SplitDecider = $.cls(class SplitDecider extends $.PyObject {
  __init__(done, rest) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [done, rest] = $.bindKw(arguments, ["done", "rest"]);
    const self = this;
    self.done = done;
    self.rest = rest;
    self.name = ("split:" + $.fmt(done.name) + "|" + $.fmt(rest.name));
  }
  *decide(...$args) {
    let [questions, text, images, state] = $.params($args, ["questions"], false, ["text", "images", "state"], false);
    if (text === undefined) text = "";
    if (images === undefined) images = $.tup();
    if (state === undefined) state = null;
    const self = this;
    let done_qs, rest_qs, calls, results, order;
    if (!$.t(questions)) {
      return [];
    }
    done_qs = (() => { const $r = []; for (const q of $.iter(questions)) { if (!$.eq(q.name, DONE)) continue; $r.push(q); } return $r; })();
    rest_qs = (() => { const $r = []; for (const q of $.iter(questions)) { if (!!$.eq(q.name, DONE)) continue; $r.push(q); } return $r; })();
    calls = [];
    if ($.t(done_qs)) {
      $m.append(calls, $.attr(self, "done").decide(done_qs, $.kw({ text, images, state })));
    }
    if ($.t(rest_qs)) {
      $m.append(calls, self.rest.decide(rest_qs, $.kw({ text, images, state })));
    }
    results = (yield* asyncio.gather(...$.spread(calls)));
    order = (() => { const $r = $.dictOf(); for (const [i, q] of $.iter($.enumerate(questions))) { $r.set(q.name, i); } return $r; })();
    return $.sorted((function* ($first) { for (const part of $.iter($first)) { for (const a of $.iter(part)) { yield a; } } })($.iter(results)), $.kw({ key: ((a) => $.getitem(order, a.name)) }));
  }
});
SplitDecider.__module__ = "freefall.decide.split";
export function create(rest, config) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rest, config] = $.bindKw(arguments, ["rest", "config"]);
  let done_spec, sep, rest_spec, get_decider, $t1;
  get_decider = $.module("freefall.decide").get_decider;
  [done_spec, sep, rest_spec] = $.unpack($m.partition(($.t($t1 = rest) ? $t1 : ""), "|"), 3);
  if ((!$.t(sep) || !$.t($m.strip(done_spec)) || !$.t($m.strip(rest_spec)))) {
    throw ConfigError("split decider wants split:<done-check spec>|<other spec>");
  }
  if (($m.startswith($m.strip(done_spec), "split") || $m.startswith($m.strip(rest_spec), "split"))) {
    throw ConfigError("a split decider cannot hold another split decider");
  }
  return SplitDecider(get_decider($m.strip(done_spec), config), get_decider($m.strip(rest_spec), config));
}
export const $set = (name, value) => {
  switch (name) {
    case "create": create = value; break;
    case "DONE": DONE = value; break;
    case "SplitDecider": SplitDecider = value; break;
    default: throw new $.AttributeError(name);
  }
};
