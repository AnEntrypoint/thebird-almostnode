import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as importlib from "../../py/importlib.js";
import * as inspect from "../../py/inspect.js";
import { Any } from "../../py/typing.js";
import { Config, ConfigError, split_spec } from "../config.js";
import { Frame, Message, ToolSpec } from "../types.js";
import { Provider, ProviderError, StreamTiming } from "./base.js";
export const __name__ = "freefall.providers";
export let __all__, VENDORS;
__all__ = ["get_provider", "VENDORS", "Provider", "Message", "Frame", "ToolSpec", "StreamTiming", "ProviderError"];
VENDORS = $.dictOf(["openai", "openai_responses"], ["openai-responses", "openai_responses"], ["openai-realtime", "openai_realtime"], ["realtime", "openai_realtime"], ["anthropic", "anthropic"], ["claude", "anthropic"], ["gemini", "gemini"], ["google", "gemini"], ["gemini-live", "gemini_live"], ["gemini-computer-use", "gemini_computer_use"], ["openrouter", "openrouter"], ["deepseek", "deepseek"], ["vercel", "vercel"], ["openai-compatible", "openai_compatible"], ["ollama", "openai_compatible"], ["lmstudio", "openai_compatible"], ["vllm", "openai_compatible"], ["chatgpt", "chatgpt"], ["codex", "chatgpt"], ["fake", "fake"]);
export function instantiate(...$args) {
  let [module, suffix, rest, config, extra] = $.params($args, ["module", "suffix", "rest", "config"], false, [], true);
  let create, _, cls, params, kwargs;
  create = $.getattr(module, "create", null);
  if ($.callable(create)) {
    return ($.t(extra) ? create(rest, config, $.kw({ ...$.obj(extra) })) : create(rest, config));
  }
  for ([_, cls] of $.iter(inspect.getmembers(module, inspect.isclass))) {
    if (($.eq(cls.__module__, module.__name__) && $m.endswith(cls.__name__, suffix))) {
      params = inspect.signature(cls).parameters;
      kwargs = $.dictOf();
      if ($.in_("model", params)) {
        $.setitem(kwargs, "model", rest);
      }
      if ($.in_("config", params)) {
        $.setitem(kwargs, "config", config);
      }
      kwargs.update((() => { const $r = $.dictOf(); for (const [k, v] of $.iter(extra.items())) { if (!$.in_(k, params)) continue; $r.set(k, v); } return $r; })());
      return cls($.kw({ ...$.obj(kwargs) }));
    }
  }
  throw $.ValueError(($.fmt(module.__name__) + " has no create() or *" + $.fmt(suffix) + " class"));
}
export function spec_problem(spec) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec] = $.bindKw(arguments, ["spec"]);
  let vendor, model;
  [vendor, model] = $.unpack(split_spec(spec), 2);
  if ((VENDORS.get(vendor) == null)) {
    return ("unknown provider vendor " + $.fmt(vendor, "", "r") + "; known: " + $.fmt($m.join(", ", $.sorted(VENDORS))));
  }
  if ((!$.t(model) && !$.in_(vendor, $.tup("fake", "chatgpt", "codex")))) {
    return ("provider spec " + $.fmt(spec, "", "r") + " needs a model, e.g. " + $.fmt(vendor) + ":<model>");
  }
  return null;
}
export function get_provider(spec, config) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec, config] = $.bindKw(arguments, ["spec", "config"]);
  if (config === undefined) config = null;
  let why, vendor, model, mod_name, module, exc, extra, $t1, $t2;
  config = ($.t($t1 = config) ? $t1 : Config());
  if ($.t((why = spec_problem(spec)))) {
    throw ConfigError(why);
  }
  [vendor, model] = $.unpack(split_spec(spec), 2);
  mod_name = $.getitem(VENDORS, vendor);
  try {
    module = importlib.import_module(($.fmt("freefall.providers") + "." + $.fmt(mod_name)));
  } catch ($e2) {
    const $e = $.exc($e2);
    if ($.isinstance($e, $.ModuleNotFoundError)) {
      exc = $e;
      throw $.thrown(ConfigError(("provider " + $.fmt(vendor, "", "r") + " is not available in this build (" + $.fmt(exc.name) + ")")), exc);
    } else {
      throw $e2;
    }
  }
  extra = ($.eq(mod_name, "openai_compatible") ? $.dictOf(["vendor", vendor]) : $.dictOf());
  return instantiate(module, "Provider", model, config, $.kw({ ...$.obj(extra) }));
}
export const $set = (name, value) => {
  switch (name) {
    case "instantiate": instantiate = value; break;
    case "spec_problem": spec_problem = value; break;
    case "get_provider": get_provider = value; break;
    case "__all__": __all__ = value; break;
    case "VENDORS": VENDORS = value; break;
    default: throw new $.AttributeError(name);
  }
};
