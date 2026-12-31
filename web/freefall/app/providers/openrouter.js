import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as $aio from "../../py/asyncio.js";
import * as logging from "../../py/logging.js";
import { ProviderError } from "./base.js";
import { OpenAICompatibleProvider } from "./openai_compatible.js";
export const __name__ = "freefall.providers.openrouter";
export let log, REASONING_HEADROOM, MANDATORY_REASONING, OpenRouterProvider;
log = logging.getLogger("freefall.providers.openrouter");
REASONING_HEADROOM = 2048;
MANDATORY_REASONING = $.dictOf(["effort", "low"], ["exclude", true]);
export function reasoning_mandatory(exc) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [exc] = $.bindKw(arguments, ["exc"]);
  let text;
  text = $.str(exc);
  return ($m.startswith(text, "HTTP 400 from ") && $.in_("reasoning is mandatory", $m.lower(text)));
}
OpenRouterProvider = $.cls(class OpenRouterProvider extends OpenAICompatibleProvider {
  headers() {
    const self = this;
    let h;
    if (!$.t(self._key)) {
      throw ProviderError("no OpenRouter API key (set OPENROUTER_API_KEY)");
    }
    h = super.headers();
    $.setitem(h, "x-title", "Freefall");
    return h;
  }
  payload(messages, images, max_tokens) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [messages, images, max_tokens] = $.bindKw(arguments, ["messages", "images", "max_tokens"]);
    const self = this;
    let p;
    if ($.t(self.reasoning_required)) {
      p = super.payload(messages, images, $.add(max_tokens, REASONING_HEADROOM));
      $.setitem(p, "reasoning", $.dict(MANDATORY_REASONING));
    } else {
      p = super.payload(messages, images, max_tokens);
      $.setitem(p, "reasoning", $.dictOf(["enabled", false]));
    }
    $.setitem(p, "usage", $.dictOf(["include", true]));
    return p;
  }
  stream(...$args) {
    let [messages, images, tools, max_tokens] = $.params($args, ["messages"], false, ["images", "tools", "max_tokens"], false);
    if (images === undefined) images = $.tup();
    if (tools === undefined) tools = $.tup();
    if (max_tokens === undefined) max_tokens = 800;
    const $super_stream = (...args) => super.stream(...args);
    return $aio.agen((function* () {
      const self = this;
      let text, exc, $t1, $t2, $t3, $t4, $t5;
      try {
        $t1 = $aio.aiter($super_stream(messages, $.kw({ images, tools, max_tokens })));
        while (true) {
          $t2 = yield* $aio.anext($t1);
          if ($t2.done) break;
          text = $t2.value;
          yield $aio.item(text);
        }
        return null;
      } catch ($e3) {
        const $e = $.exc($e3);
        if ($.isinstance($e, ProviderError)) {
          exc = $e;
          if (($.t(self.reasoning_required) || !$.t(reasoning_mandatory(exc)))) {
            throw $e;
          }
        } else {
          throw $e3;
        }
      }
      self.reasoning_required = true;
      log.warning("openrouter: %s refused reasoning off; asking once more with low reasoning effort", self.model);
      $t4 = $aio.aiter($super_stream(messages, $.kw({ images, tools, max_tokens })));
      while (true) {
        $t5 = yield* $aio.anext($t4);
        if ($t5.done) break;
        text = $t5.value;
        yield $aio.item(text);
      }
    }).call(this));
  }
});
$.classattr(OpenRouterProvider, "vendor", "openrouter");
$.classattr(OpenRouterProvider, "reasoning_required", false);
OpenRouterProvider.__module__ = "freefall.providers.openrouter";
export function* list_models(base_url) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [base_url] = $.bindKw(arguments, ["base_url"]);
  if (base_url === undefined) base_url = "https://openrouter.ai/api/v1";
  let url, resp, data, models, _safe_error_text, client, $t1;
  _safe_error_text = $.module("freefall.providers._http")._safe_error_text;
  client = $.module("freefall.providers._http").client;
  url = ($.fmt(base_url) + "/models");
  resp = (yield* client(base_url).get(url));
  if ($.ge(resp.status_code, 400)) {
    throw ProviderError(("HTTP " + $.fmt(resp.status_code) + " from openrouter: " + $.fmt(_safe_error_text(resp.content))));
  }
  try {
    data = resp.json();
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.ValueError)) {
      throw $.thrown(ProviderError("invalid JSON from openrouter"), null);
    } else {
      throw $e1;
    }
  }
  if (!$.isinstance(data, $.dict)) {
    throw ProviderError("unexpected response from openrouter");
  }
  models = data.get("data", []);
  return ($.isinstance(models, $.list) ? models : []);
}
export function create(model, config) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, config] = $.bindKw(arguments, ["model", "config"]);
  return OpenRouterProvider(model, config.api_key("openrouter"), config.base_url("openrouter"));
}
export const $set = (name, value) => {
  switch (name) {
    case "reasoning_mandatory": reasoning_mandatory = value; break;
    case "list_models": list_models = value; break;
    case "create": create = value; break;
    case "log": log = value; break;
    case "REASONING_HEADROOM": REASONING_HEADROOM = value; break;
    case "MANDATORY_REASONING": MANDATORY_REASONING = value; break;
    case "OpenRouterProvider": OpenRouterProvider = value; break;
    default: throw new $.AttributeError(name);
  }
};
