import * as $ from "../py/rt.js";
import * as $m from "../py/methods.js";
export const __name__ = "freefall.activity";
export let MAX_TEXT, SOURCES, LOCAL_VENDORS, FAKE_VENDORS, PLAN_VENDORS;
MAX_TEXT = 64;
SOURCES = $.tup("planner", "decider", "helper");
LOCAL_VENDORS = $.frozenset($.setOf("ollama", "lmstudio"));
FAKE_VENDORS = $.frozenset($.setOf("fake", "demo", "scripted"));
PLAN_VENDORS = $.frozenset($.setOf("chatgpt", "codex"));
export function _short(s) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [s] = $.bindKw(arguments, ["s"]);
  return $.slice($.str(s), null, MAX_TEXT);
}
export function split_name(name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name] = $.bindKw(arguments, ["name"]);
  let vendor, _, model;
  [vendor, _, model] = $.unpack($m.partition($.str(name), ":"), 3);
  return $.tup(vendor, model);
}
export function _count(v) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [v] = $.bindKw(arguments, ["v"]);
  return (($.isinstance(v, $.int) && !$.isinstance(v, $.bool) && $.ge(v, 0)) ? v : null);
}
export function cost(vendor, timing) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [vendor, timing] = $.bindKw(arguments, ["vendor", "timing"]);
  let reported;
  reported = $.getattr(timing, "cost_usd", null);
  if (($.isinstance(reported, $.tup($.int, $.float)) && !$.isinstance(reported, $.bool) && $.ge(reported, 0))) {
    return $.tup($.float(reported), "reported");
  }
  if ($.in_(vendor, LOCAL_VENDORS)) {
    return $.tup(0.0, "local");
  }
  if ($.in_(vendor, FAKE_VENDORS)) {
    return $.tup(0.0, "fake");
  }
  if ($.in_(vendor, PLAN_VENDORS)) {
    return $.tup(null, "plan");
  }
  return $.tup(null, "unknown");
}
export function model_call(...$args) {
  let [source, provider_name, timing, images, task_id, turn, cmd_ids] = $.params($args, [], false, ["source", "provider_name", "timing", "images", "task_id", "turn", "cmd_ids"], false);
  if (task_id === undefined) task_id = null;
  if (turn === undefined) turn = null;
  if (cmd_ids === undefined) cmd_ids = $.tup();
  let vendor, model, usd, billing;
  if (!$.in_(source, SOURCES)) {
    throw $.ValueError(("unknown model call source " + $.fmt(source, "", "r")));
  }
  [vendor, model] = $.unpack(split_name(provider_name), 2);
  [usd, billing] = $.unpack(cost(vendor, timing), 2);
  return $.dictOf(["task_id", ((task_id == null) ? null : _short(task_id))], ["source", source], ["provider", _short(vendor)], ["model", _short(model)], ["turn", turn], ["images", $.max(0, $.int(images))], ["input_tokens", _count($.getattr(timing, "input_tokens", null))], ["output_tokens", _count($.getattr(timing, "output_tokens", null))], ["usd", usd], ["billing", billing], ["cmd_ids", (() => { const $r = []; for (const c of $.iter(cmd_ids)) { $r.push(_short(c)); } return $r; })()]);
}
export const $set = (name, value) => {
  switch (name) {
    case "_short": _short = value; break;
    case "split_name": split_name = value; break;
    case "_count": _count = value; break;
    case "cost": cost = value; break;
    case "model_call": model_call = value; break;
    case "MAX_TEXT": MAX_TEXT = value; break;
    case "SOURCES": SOURCES = value; break;
    case "LOCAL_VENDORS": LOCAL_VENDORS = value; break;
    case "FAKE_VENDORS": FAKE_VENDORS = value; break;
    case "PLAN_VENDORS": PLAN_VENDORS = value; break;
    default: throw new $.AttributeError(name);
  }
};
