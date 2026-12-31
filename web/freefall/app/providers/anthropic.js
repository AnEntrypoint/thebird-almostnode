import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as $aio from "../../py/asyncio.js";
import * as re from "../../py/re.js";
import { sse_json } from "./_http.js";
import { ProviderError, StreamTiming } from "./base.js";
export const __name__ = "freefall.providers.anthropic";
export let API_VERSION, THINKING_HEADROOM, MAX_OUTPUT_CAP, CLAUDE_GENERATION, AnthropicProvider;
API_VERSION = "2023-06-01";
THINKING_HEADROOM = 2048;
MAX_OUTPUT_CAP = 128000;
CLAUDE_GENERATION = re.compile("claude-(?:[a-z]+-)?(\\d+)");
export function output_budget(model, max_tokens) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, max_tokens] = $.bindKw(arguments, ["model", "max_tokens"]);
  let m;
  if (!$.in_("claude", model)) {
    return max_tokens;
  }
  m = CLAUDE_GENERATION.search(model);
  if (($.t(m) && $.lt($.int(m.group(1)), 5))) {
    return max_tokens;
  }
  return $.max(max_tokens, $.min($.add(max_tokens, THINKING_HEADROOM), MAX_OUTPUT_CAP));
}
export function build_payload(model, messages, images, max_tokens) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, messages, images, max_tokens] = $.bindKw(arguments, ["model", "messages", "images", "max_tokens"]);
  let system, convo, m, blocks, payload;
  system = $m.join("\n\n", (function* ($first) { for (const m of $.iter($first)) { if (!$.eq(m.role, "system")) continue; yield m.content; } })($.iter(messages)));
  convo = [];
  for (m of $.iter(messages)) {
    if ($.eq(m.role, "system")) {
      continue;
    }
    $m.append(convo, $.dictOf(["role", m.role], ["content", [$.dictOf(["type", "text"], ["text", m.content])]]));
  }
  if ($.t(images)) {
    if ((!$.t(convo) || !$.eq($.getitem($.getitem(convo, -1), "role"), "user"))) {
      $m.append(convo, $.dictOf(["role", "user"], ["content", []]));
    }
    blocks = (() => { const $r = []; for (const f of $.iter(images)) { $r.push($.dictOf(["type", "image"], ["source", $.dictOf(["type", "base64"], ["media_type", f.mime], ["data", f.b64()])])); } return $r; })();
    $.setitem($.getitem(convo, -1), "content", $.add(blocks, $.getitem($.getitem(convo, -1), "content")));
  }
  payload = $.dictOf(["model", model], ["max_tokens", output_budget(model, max_tokens)], ["messages", convo], ["stream", true]);
  if ($.t(system)) {
    $.setitem(payload, "system", system);
  }
  return payload;
}
AnthropicProvider = $.cls(class AnthropicProvider extends $.PyObject {
  __init__(model, api_key, base_url) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, api_key, base_url] = $.bindKw(arguments, ["model", "api_key", "base_url"]);
    const self = this;
    self.model = model;
    self.name = ("anthropic:" + $.fmt(model));
    self._key = api_key;
    self.base_url = base_url;
    self.timing = StreamTiming();
  }
  stream(...$args) {
    let [messages, images, tools, max_tokens] = $.params($args, ["messages"], false, ["images", "tools", "max_tokens"], false);
    if (images === undefined) images = $.tup();
    if (tools === undefined) tools = $.tup();
    if (max_tokens === undefined) max_tokens = 800;
    return $aio.agen((function* () {
      const self = this;
      let headers, payload, ev, kind, delta, text, usage, $t1, $t2, $t3;
      if (!$.t(self._key)) {
        throw ProviderError("no Anthropic API key (set ANTHROPIC_API_KEY)");
      }
      self.timing = StreamTiming();
      headers = $.dictOf(["x-api-key", self._key], ["anthropic-version", API_VERSION], ["content-type", "application/json"]);
      payload = build_payload(self.model, messages, images, max_tokens);
      $t1 = $aio.aiter(sse_json(($.fmt($.attr(self, "base_url")) + "/messages"), $.kw({ headers, payload, timing: self.timing, base_url: $.attr(self, "base_url"), model_spec: self.name, last: ((ev) => $.eq(ev.get("type"), "message_stop")) })));
      while (true) {
        $t2 = yield* $aio.anext($t1);
        if ($t2.done) break;
        ev = $t2.value;
        kind = ev.get("type");
        if ($.eq(kind, "content_block_delta")) {
          delta = ev.get("delta");
          if (!$.isinstance(delta, $.dict)) {
            throw ProviderError("Anthropic sent an invalid content block delta");
          }
          if (!$.eq(delta.get("type"), "text_delta")) {
            continue;
          }
          text = delta.get("text");
          if (!$.isinstance(text, $.str)) {
            throw ProviderError("Anthropic sent an invalid content block delta");
          }
          if ($.t(text)) {
            self.timing.mark_token();
            yield $aio.item(text);
          }
        } else if ($.eq(kind, "message_start")) {
          usage = ev.get("message", $.dictOf()).get("usage", $.dictOf());
          self.timing.input_tokens = usage.get("input_tokens");
        } else if ($.eq(kind, "message_delta")) {
          self.timing.output_tokens = ev.get("usage", $.dictOf()).get("output_tokens");
          if ($.eq(($.t($t3 = ev.get("delta")) ? $t3 : $.dictOf()).get("stop_reason"), "max_tokens")) {
            self.timing.truncated = true;
          }
        } else if ($.eq(kind, "error")) {
          throw ProviderError(("Anthropic error: " + $.fmt(ev.get("error", $.dictOf()).get("type", "unknown"))));
        } else if ($.eq(kind, "message_stop")) {
          self.timing.mark_done();
          return null;
        }
      }
      throw ProviderError("Anthropic stream ended before message_stop");
    }).call(this));
  }
});
$.classattr(AnthropicProvider, "supports_images", true);
$.classattr(AnthropicProvider, "supports_audio_in", false);
AnthropicProvider.__module__ = "freefall.providers.anthropic";
AnthropicProvider.__params__ = ["model", "api_key", "base_url"];
export function create(model, config) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, config] = $.bindKw(arguments, ["model", "config"]);
  return AnthropicProvider(model, config.api_key("anthropic"), config.base_url("anthropic"));
}
export const $set = (name, value) => {
  switch (name) {
    case "output_budget": output_budget = value; break;
    case "build_payload": build_payload = value; break;
    case "create": create = value; break;
    case "API_VERSION": API_VERSION = value; break;
    case "THINKING_HEADROOM": THINKING_HEADROOM = value; break;
    case "MAX_OUTPUT_CAP": MAX_OUTPUT_CAP = value; break;
    case "CLAUDE_GENERATION": CLAUDE_GENERATION = value; break;
    case "AnthropicProvider": AnthropicProvider = value; break;
    default: throw new $.AttributeError(name);
  }
};
