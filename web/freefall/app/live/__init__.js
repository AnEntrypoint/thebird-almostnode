import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as importlib from "../../py/importlib.js";
import { split_spec } from "../config.js";
import { LIVE_PROMPT, TOOLS, LiveAgent } from "./agent.js";
import { PER_MINUTE, PRICES, LiveBackend, LiveEvent, Usage } from "./base.js";
import { Found, ProviderGrounder, Resolver, match_ax } from "./resolve.js";
export const __name__ = "freefall.live";
export let __all__, DEFAULT_LIVE, LIVE_VENDORS, FALLBACKS;
__all__ = ["LIVE_PROMPT", "TOOLS", "LiveAgent", "LiveBackend", "LiveEvent", "Usage", "PRICES", "PER_MINUTE", "Found", "ProviderGrounder", "Resolver", "match_ax", "make_backend", "fallbacks", "DEFAULT_LIVE"];
DEFAULT_LIVE = "gemini-live:gemini-live-1";
LIVE_VENDORS = $.dictOf(["gemini-live", "gemini"], ["gemini", "gemini"], ["gemini-duplex", "interactions"], ["openai-realtime", "openai"], ["realtime", "openai"], ["openai", "openai"], ["qwen", "qwen"], ["qwen-omni", "qwen"], ["dashscope", "qwen"], ["fake", "fake"]);
export function make_backend(...$args) {
  let [spec, config, speak, kw] = $.params($args, ["spec", "config"], false, ["speak"], true);
  if (speak === undefined) speak = false;
  let vendor, model, mod, module, $t1;
  [vendor, model] = $.unpack(split_spec(($.t($t1 = spec) ? $t1 : DEFAULT_LIVE)), 2);
  mod = LIVE_VENDORS.get(vendor);
  if ((mod == null)) {
    throw $.ValueError(("unknown live provider " + $.fmt(vendor, "", "r") + "; known: " + $.fmt($m.join(", ", $.sorted(LIVE_VENDORS)))));
  }
  module = importlib.import_module(($.fmt("freefall.live") + "." + $.fmt(mod)));
  if ($.in_(mod, $.tup("openai", "qwen"))) {
    $.setitem(kw, "speak", speak);
  }
  return module.create(model, config, $.kw({ ...$.obj(kw) }));
}
FALLBACKS = $.dictOf([$.tup("gemini", "gemini-live-1"), $.tup("gemini-live:gemini-4-live")], [$.tup("interactions", "gemini-live-duplex-1"), $.tup("gemini-live:gemini-live-1", "gemini-live:gemini-4-live")]);
export function fallbacks(spec) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec] = $.bindKw(arguments, ["spec"]);
  let vendor, model, $t1;
  [vendor, model] = $.unpack(split_spec(($.t($t1 = spec) ? $t1 : DEFAULT_LIVE)), 2);
  return FALLBACKS.get($.tup(LIVE_VENDORS.get(vendor, ""), model), $.tup());
}
export const $set = (name, value) => {
  switch (name) {
    case "make_backend": make_backend = value; break;
    case "fallbacks": fallbacks = value; break;
    case "__all__": __all__ = value; break;
    case "DEFAULT_LIVE": DEFAULT_LIVE = value; break;
    case "LIVE_VENDORS": LIVE_VENDORS = value; break;
    case "FALLBACKS": FALLBACKS = value; break;
    default: throw new $.AttributeError(name);
  }
};
