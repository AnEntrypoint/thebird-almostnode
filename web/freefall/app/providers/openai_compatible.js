import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as $aio from "../../py/asyncio.js";
import { parse } from "../../py/urllib.js";
import { model_space } from "../commands.js";
import { _is_loopback } from "../config.js";
import { redact_provider_text } from "../redact.js";
import { sse_json } from "./_http.js";
import { ProviderError, StreamTiming } from "./base.js";
import { gemini_frame_image } from "./gemini.js";
export const __name__ = "freefall.providers.openai_compatible";
export let OLLAMA_PORT, OLLAMA_THINK_OFF, OpenAICompatibleProvider;
OLLAMA_PORT = 11434;
OLLAMA_THINK_OFF = $.dictOf(["reasoning_effort", "none"], ["think", false]);
export function _requires_unit_temperature(model) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model] = $.bindKw(arguments, ["model"]);
  let leaf;
  leaf = $m.lower($.getitem($m.rsplit(model, "/", 1), -1));
  return $m.startswith(leaf, "kimi-");
}
export function _image_url(frame, model) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame, model] = $.bindKw(arguments, ["frame", "model"]);
  let mime, data;
  [mime, data] = $.unpack(gemini_frame_image(frame, model), 2);
  return ("data:" + $.fmt(mime) + ";base64," + $.fmt(data));
}
export function build_payload(model, messages, images, max_tokens) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, messages, images, max_tokens] = $.bindKw(arguments, ["model", "messages", "images", "max_tokens"]);
  let out, text, parts;
  out = (() => { const $r = []; for (const m of $.iter(messages)) { $r.push($.dictOf(["role", m.role], ["content", m.content])); } return $r; })();
  if ($.t(images)) {
    if ((!$.t(out) || !$.eq($.getitem($.getitem(out, -1), "role"), "user"))) {
      $m.append(out, $.dictOf(["role", "user"], ["content", ""]));
    }
    text = $.getitem($.getitem(out, -1), "content");
    parts = (() => { const $r = []; for (const f of $.iter(images)) { $r.push($.dictOf(["type", "image_url"], ["image_url", $.dictOf(["url", _image_url(f, model)])])); } return $r; })();
    if ($.t(text)) {
      $m.append(parts, $.dictOf(["type", "text"], ["text", text]));
    }
    $.setitem($.getitem(out, -1), "content", parts);
  }
  return $.dictOf(["model", model], ["messages", out], ["stream", true], ["max_tokens", max_tokens], ["temperature", ($.t(_requires_unit_temperature(model)) ? 1 : 0.2)], ["stream_options", $.dictOf(["include_usage", true])]);
}
OpenAICompatibleProvider = $.cls(class OpenAICompatibleProvider extends $.PyObject {
  __init__(model, api_key, base_url, vendor, think_off, reasoning_effort) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, api_key, base_url, vendor, think_off, reasoning_effort] = $.bindKw(arguments, ["model", "api_key", "base_url", "vendor", "think_off", "reasoning_effort"]);
    if (vendor === undefined) vendor = null;
    if (think_off === undefined) think_off = false;
    if (reasoning_effort === undefined) reasoning_effort = "";
    const self = this;
    if ($.t(vendor)) {
      self.vendor = vendor;
    }
    self.think_off = think_off;
    self.reasoning_effort = $m.strip(reasoning_effort);
    self.model = model;
    self.name = ($.fmt(self.vendor) + ":" + $.fmt(model));
    self._key = api_key;
    self.base_url = base_url;
    self.timing = StreamTiming();
    self.coordinate_space = model_space(model);
  }
  headers() {
    const self = this;
    let h;
    h = $.dictOf(["content-type", "application/json"]);
    if ($.t(self._key)) {
      $.setitem(h, "authorization", ("Bearer " + $.fmt(self._key)));
    }
    return h;
  }
  payload(messages, images, max_tokens) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [messages, images, max_tokens] = $.bindKw(arguments, ["messages", "images", "max_tokens"]);
    const self = this;
    let p;
    p = build_payload(self.model, messages, images, max_tokens);
    if ($.t(self.think_off)) {
      p.update(OLLAMA_THINK_OFF);
    } else if ($.t(self.reasoning_effort)) {
      $.setitem(p, "reasoning_effort", self.reasoning_effort);
    }
    return p;
  }
  stream(...$args) {
    let [messages, images, tools, max_tokens] = $.params($args, ["messages"], false, ["images", "tools", "max_tokens"], false);
    if (images === undefined) images = $.tup();
    if (tools === undefined) tools = $.tup();
    if (max_tokens === undefined) max_tokens = 800;
    return $aio.agen((function* () {
      const self = this;
      let ev, err, msg, choice, text, usage, cost, $t1, $t2, $t3, $t4;
      if (!$.t($.attr(self, "base_url"))) {
        throw ProviderError(("no base URL for " + $.fmt(self.vendor)));
      }
      self.timing = StreamTiming();
      $t1 = $aio.aiter(sse_json(($.fmt($.attr(self, "base_url")) + "/chat/completions"), $.kw({ headers: self.headers(), payload: self.payload(messages, images, max_tokens), timing: self.timing, base_url: $.attr(self, "base_url"), model_spec: self.name })));
      while (true) {
        $t2 = yield* $aio.anext($t1);
        if ($t2.done) break;
        ev = $t2.value;
        if ($.in_("error", ev)) {
          err = $.getitem(ev, "error");
          msg = ($.isinstance(err, $.dict) ? err.get("message", "") : $.str(err));
          throw ProviderError(($.fmt(self.vendor) + " error: " + $.fmt($.slice(redact_provider_text(msg), null, 200))));
        }
        for (choice of $.iter(($.t($t3 = ev.get("choices")) ? $t3 : []))) {
          text = ($.t($t4 = choice.get("delta")) ? $t4 : $.dictOf()).get("content");
          if ($.t(text)) {
            self.timing.mark_token();
            yield $aio.item(text);
          }
          if ($.eq(choice.get("finish_reason"), "length")) {
            self.timing.truncated = true;
          }
        }
        usage = ev.get("usage");
        if ($.t(usage)) {
          self.timing.input_tokens = usage.get("prompt_tokens");
          self.timing.output_tokens = usage.get("completion_tokens");
          cost = usage.get("cost");
          if (($.isinstance(cost, $.tup($.int, $.float)) && !$.isinstance(cost, $.bool) && $.ge(cost, 0))) {
            self.timing.cost_usd = $.float(cost);
          }
        }
      }
      self.timing.mark_done();
    }).call(this));
  }
});
$.classattr(OpenAICompatibleProvider, "supports_images", true);
$.classattr(OpenAICompatibleProvider, "supports_audio_in", false);
$.classattr(OpenAICompatibleProvider, "vendor", "openai-compatible");
OpenAICompatibleProvider.__module__ = "freefall.providers.openai_compatible";
OpenAICompatibleProvider.__params__ = ["model", "api_key", "base_url", "vendor", "think_off", "reasoning_effort"];
export function is_ollama(vendor, base_url) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [vendor, base_url] = $.bindKw(arguments, ["vendor", "base_url"]);
  let parts, $t1, $t2;
  if ($.eq(vendor, "ollama")) {
    return true;
  }
  try {
    parts = parse.urlsplit(base_url);
    return ($.t($t1 = $.eq(parts.port, OLLAMA_PORT)) ? _is_loopback(parts.hostname) : $t1);
  } catch ($e2) {
    const $e = $.exc($e2);
    if ($.isinstance($e, $.ValueError)) {
      return false;
    } else {
      throw $e2;
    }
  }
}
export function create(model, config, vendor) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, config, vendor] = $.bindKw(arguments, ["model", "config", "vendor"]);
  if (vendor === undefined) vendor = "openai-compatible";
  let key_vendor, base_url, think_off, $t1;
  key_vendor = ($.in_(vendor, config.key_envs) ? vendor : "openai-compatible");
  base_url = config.base_url(vendor);
  think_off = ($.t($t1 = is_ollama(vendor, base_url)) ? !$.t(config.ollama_think(model)) : $t1);
  return OpenAICompatibleProvider(model, config.api_key(key_vendor), base_url, $.kw({ vendor, think_off, reasoning_effort: config.reasoning_effort }));
}
export const $set = (name, value) => {
  switch (name) {
    case "_requires_unit_temperature": _requires_unit_temperature = value; break;
    case "_image_url": _image_url = value; break;
    case "build_payload": build_payload = value; break;
    case "is_ollama": is_ollama = value; break;
    case "create": create = value; break;
    case "OLLAMA_PORT": OLLAMA_PORT = value; break;
    case "OLLAMA_THINK_OFF": OLLAMA_THINK_OFF = value; break;
    case "OpenAICompatibleProvider": OpenAICompatibleProvider = value; break;
    default: throw new $.AttributeError(name);
  }
};
