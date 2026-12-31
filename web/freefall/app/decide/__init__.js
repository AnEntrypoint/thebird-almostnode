import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as importlib from "../../py/importlib.js";
import { Config, ConfigError, split_spec } from "../config.js";
import { instantiate } from "../providers/__init__.js";
import { Answer, Decider, Question } from "./base.js";
export const __name__ = "freefall.decide";
export let __all__, DECIDERS;
__all__ = ["get_decider", "Answer", "Decider", "Question", "DECIDERS"];
DECIDERS = $.dictOf(["local", "local"], ["heuristic", "local"], ["none", "local"], ["fake", "fake"], ["openai", "openai_decisions"], ["openai-decisions", "openai_decisions"], ["decisions", "openai_decisions"], ["gemini-decision", "gemini_decisions"], ["gemini", "gemini_decisions"], ["structured", "structured"], ["jev", "jev"], ["typesafe", "jev"], ["nemotron", "nemotron"], ["liquid", "liquid"], ["split", "split"]);
export function get_decider(spec, config) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec, config] = $.bindKw(arguments, ["spec", "config"]);
  if (config === undefined) config = null;
  let kind, rest, mod_name, module, exc, $t1, $t2;
  config = ($.t($t1 = config) ? $t1 : Config());
  [kind, rest] = $.unpack(split_spec(spec), 2);
  mod_name = DECIDERS.get(kind);
  if ((mod_name == null)) {
    throw ConfigError(("unknown decider " + $.fmt(kind, "", "r") + "; known: " + $.fmt($m.join(", ", $.sorted(DECIDERS)))));
  }
  try {
    module = importlib.import_module(($.fmt("freefall.decide") + "." + $.fmt(mod_name)));
  } catch ($e2) {
    const $e = $.exc($e2);
    if ($.isinstance($e, $.ModuleNotFoundError)) {
      exc = $e;
      throw $.thrown(ConfigError(("decider " + $.fmt(kind, "", "r") + " is not available in this build (" + $.fmt(exc.name) + ")")), exc);
    } else {
      throw $e2;
    }
  }
  return instantiate(module, "Decider", rest, config);
}
export const $set = (name, value) => {
  switch (name) {
    case "get_decider": get_decider = value; break;
    case "__all__": __all__ = value; break;
    case "DECIDERS": DECIDERS = value; break;
    default: throw new $.AttributeError(name);
  }
};
