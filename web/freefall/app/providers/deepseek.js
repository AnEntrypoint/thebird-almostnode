import * as $ from "../../py/rt.js";
import { NORM1000 } from "../commands.js";
import { ProviderError } from "./base.js";
import { OpenAICompatibleProvider } from "./openai_compatible.js";
export const __name__ = "freefall.providers.deepseek";
export let DeepSeekProvider;
DeepSeekProvider = $.cls(class DeepSeekProvider extends OpenAICompatibleProvider {
  __init__(model, api_key, base_url) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, api_key, base_url] = $.bindKw(arguments, ["model", "api_key", "base_url"]);
    const self = this;
    super.__init__(model, api_key, base_url);
    self.coordinate_space = NORM1000;
  }
  headers() {
    const self = this;
    if (!$.t(self._key)) {
      throw ProviderError("no DeepSeek API key (set DEEPSEEK_API_KEY)");
    }
    return super.headers();
  }
  payload(messages, images, max_tokens) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [messages, images, max_tokens] = $.bindKw(arguments, ["messages", "images", "max_tokens"]);
    const self = this;
    let p;
    p = super.payload(messages, images, max_tokens);
    $.setitem(p, "thinking", $.dictOf(["type", "disabled"]));
    return p;
  }
});
$.classattr(DeepSeekProvider, "vendor", "deepseek");
DeepSeekProvider.__module__ = "freefall.providers.deepseek";
DeepSeekProvider.__params__ = ["model", "api_key", "base_url"];
export function create(model, config) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, config] = $.bindKw(arguments, ["model", "config"]);
  return DeepSeekProvider(model, config.api_key("deepseek"), config.base_url("deepseek"));
}
export const $set = (name, value) => {
  switch (name) {
    case "create": create = value; break;
    case "DeepSeekProvider": DeepSeekProvider = value; break;
    default: throw new $.AttributeError(name);
  }
};
