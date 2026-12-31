import * as $ from "../../py/rt.js";
export const __name__ = "freefall.brain";
export let __all__, __getattr__, __dir__;
__all__ = ["Brain", "BrainConfig", "Printer", "RunResult", "timing_table", "SYSTEM_PROMPT", "build_context", "system_prompt"];
export const $set = (name, value) => {
  switch (name) {
    case "__all__": __all__ = value; break;
    case "__getattr__": __getattr__ = value; break;
    case "__dir__": __dir__ = value; break;
    default: throw new $.AttributeError(name);
  }
};
