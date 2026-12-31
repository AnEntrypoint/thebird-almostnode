import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as $aio from "../../py/asyncio.js";
import * as base64 from "../../py/base64.js";
import * as re from "../../py/re.js";
import { BytesIO } from "../../py/io.js";
import { Mapping } from "../../py/typing.js";
import { redact_provider_text } from "../redact.js";
import { sse_json } from "./_http.js";
import { ProviderError, StreamTiming } from "./base.js";
import { Image } from "../../py/pil.js";
export const __name__ = "freefall.providers.gemini";
export let ERROR_TEXT_LIMIT, _GENERIC_INVALID_ARGUMENT, THINKING_HEADROOM, MAX_OUTPUT_CAP, _PATCH_CLIFF_MIN_RATIO, _PATCH_CLIFF_MAX_RATIO, _PATCH_CLIFF_MIN_WIDTH, _SAFE_ASPECT_RATIO, GeminiProvider;
ERROR_TEXT_LIMIT = 400;
_GENERIC_INVALID_ARGUMENT = "request contains an invalid argument";
export function _model_version(model) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model] = $.bindKw(arguments, ["model"]);
  let low, m, name;
  low = $m.lower(model);
  m = re.search("gemini-(\\d+)(?:\\.(\\d+))?", low);
  if ($.t(m)) {
    return $.tup($.int(m.group(1)), ((m.group(2) != null) ? $.int(m.group(2)) : 0));
  }
  name = ($.in_("gemini-", low) ? $.getitem($m.rpartition(low, "gemini-"), 2) : "");
  if (($.t(name) && !$.any((function* ($first) { for (const ch of $.iter($first)) { yield $m.isdigit(ch); } })($.iter(name))))) {
    return $.tup(4, 0);
  }
  return $.tup(2, 0);
}
export function supports_temperature(model) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model] = $.bindKw(arguments, ["model"]);
  let major, minor;
  [major, minor] = $.unpack(_model_version(model), 2);
  if ($.ge(major, 4)) {
    return false;
  }
  if (($.eq(major, 3) && $.ge(minor, 5))) {
    return !$.in_("flash", $m.lower(model));
  }
  return true;
}
export function default_thinking(model) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model] = $.bindKw(arguments, ["model"]);
  let low, major, minor;
  low = $m.lower(model);
  [major, minor] = $.unpack(_model_version(model), 2);
  if ($.ge(major, 4)) {
    if ($.any((function* ($first) { for (const tag of $.iter($first)) { yield $.in_(tag, low); } })($.iter($.tup("live", "image", "tts", "embedding", "decision"))))) {
      return null;
    }
    return $.dictOf(["thinkingLevel", "low"]);
  }
  if (!$.in_("flash", low)) {
    return null;
  }
  if ($.lt(major, 3)) {
    return $.dictOf(["thinkingBudget", 0]);
  }
  if (($.eq(major, 3) && $.ge(minor, 8))) {
    return $.dictOf(["thinkingLevel", "low"]);
  }
  return $.dictOf(["thinkingLevel", "minimal"]);
}
export function stream_error_text(err) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [err] = $.bindKw(arguments, ["err"]);
  let status, message, text, $t1, $t2, $t3, $t4;
  if (!$.isinstance(err, Mapping)) {
    return $.slice(redact_provider_text($.str(err)), null, ERROR_TEXT_LIMIT);
  }
  status = $.str(($.t($t2 = err.get("status")) ? $t2 : ($.t($t1 = err.get("code")) ? $t1 : "unknown")));
  message = $m.strip($.str(($.t($t3 = err.get("message")) ? $t3 : "")));
  text = (($.t(message) && !$.in_(status, message)) ? ($.fmt(status) + ": " + $.fmt(message)) : ($.t($t4 = message) ? $t4 : status));
  return $.slice(redact_provider_text(text), null, ERROR_TEXT_LIMIT);
}
export function is_thinking_rejection(exc) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [exc] = $.bindKw(arguments, ["exc"]);
  let text, lower;
  text = $.str(exc);
  if (!$.in_("HTTP 400", text)) {
    return false;
  }
  lower = $m.lower(text);
  lower = re.sub("\\s*\\([^()]*\\)\\s*$", "", $m.rstrip(lower));
  return ($.in_("think", lower) || $m.endswith($m.rstrip($m.rstrip(lower), "."), _GENERIC_INVALID_ARGUMENT));
}
THINKING_HEADROOM = 2048;
MAX_OUTPUT_CAP = 32768;
export function output_budget(max_tokens, thinking) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [max_tokens, thinking] = $.bindKw(arguments, ["max_tokens", "thinking"]);
  if (($.t(thinking) && ($.eq(thinking.get("thinkingBudget"), 0) || $.eq(thinking.get("thinkingLevel"), "minimal")))) {
    return max_tokens;
  }
  return $.max(max_tokens, $.min($.add(max_tokens, THINKING_HEADROOM), MAX_OUTPUT_CAP));
}
_PATCH_CLIFF_MIN_RATIO = 1.535;
_PATCH_CLIFF_MAX_RATIO = 1.575;
_PATCH_CLIFF_MIN_WIDTH = 640;
_SAFE_ASPECT_RATIO = $.truediv(1280, 840);
export function _has_patch_cliff(model) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model] = $.bindKw(arguments, ["model"]);
  let name;
  name = $.getitem($m.rsplit($m.lower($m.strip(model)), "/", 1), -1);
  return ($.eq(name, "gemini-flash-lite-latest") || ($m.startswith(name, "gemini-") && $.in_(_model_version(name), $.tup($.tup(3, 5), $.tup(3, 6)))));
}
export function gemini_frame_image(frame, model) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame, model] = $.bindKw(arguments, ["frame", "model"]);
  if (model === undefined) model = "";
  let unchanged, w, h, ratio, target_h, src, im, buf, $t1, $t2, $t3, $t4;
  unchanged = $.tup(frame.mime, frame.b64());
  if ((!$.t(model) || !$.t(_has_patch_cliff(model)))) {
    return unchanged;
  }
  [w, h] = $.unpack($.tup(frame.width, frame.height), 2);
  if (($.lt(w, _PATCH_CLIFF_MIN_WIDTH) || $.le(h, 0))) {
    return unchanged;
  }
  ratio = $.truediv(w, h);
  if (!($.le(_PATCH_CLIFF_MIN_RATIO, ratio) && $.le(ratio, _PATCH_CLIFF_MAX_RATIO))) {
    return unchanged;
  }
  target_h = $.max(($.int($.truediv(w, 1.53)) + 1), $.mul($.round($.truediv($.truediv(w, _SAFE_ASPECT_RATIO), 8)), 8));
  try {
    $t1 = Image.open(BytesIO(frame.jpeg));
    src = $.enter($t1);
    $t2 = true;
    try {
      if (!$.eq(src.size, $.tup(w, h))) {
        return unchanged;
      }
      im = ($.in_(src.mode, $.tup("RGB", "L")) ? src : src.convert("RGB"));
      buf = BytesIO();
      im.resize($.tup(w, target_h), Image.Resampling.BILINEAR).save(buf, "JPEG", $.kw({ quality: 80 }));
      return $.tup("image/jpeg", $m.decode(base64.b64encode(buf.getvalue()), "ascii"));
    } catch ($e3) {
      $t2 = false;
      if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
    } finally {
      if ($t2) $t1.__exit__(null, null, null);
    }
  } catch ($e4) {
    const $e = $.exc($e4);
    if ($.isinstance($e, $.Exception)) {
      return unchanged;
    } else {
      throw $e4;
    }
  }
}
export function _inline_image(frame, model) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame, model] = $.bindKw(arguments, ["frame", "model"]);
  let mime, data;
  [mime, data] = $.unpack(gemini_frame_image(frame, model), 2);
  return $.dictOf(["inline_data", $.dictOf(["mime_type", mime], ["data", data])]);
}
export function build_payload(...$args) {
  let [messages, images, max_tokens, thinking, model] = $.params($args, ["messages", "images", "max_tokens", "thinking"], false, ["model"], false);
  if (model === undefined) model = "";
  let system, contents, m, role, parts, gen, payload;
  system = $m.join("\n\n", (function* ($first) { for (const m of $.iter($first)) { if (!$.eq(m.role, "system")) continue; yield m.content; } })($.iter(messages)));
  contents = [];
  for (m of $.iter(messages)) {
    if ($.eq(m.role, "system")) {
      continue;
    }
    role = ($.eq(m.role, "assistant") ? "model" : "user");
    $m.append(contents, $.dictOf(["role", role], ["parts", [$.dictOf(["text", m.content])]]));
  }
  if ($.t(images)) {
    if ((!$.t(contents) || !$.eq($.getitem($.getitem(contents, -1), "role"), "user"))) {
      $m.append(contents, $.dictOf(["role", "user"], ["parts", []]));
    }
    parts = (() => { const $r = []; for (const f of $.iter(images)) { $r.push(_inline_image(f, model)); } return $r; })();
    $.setitem($.getitem(contents, -1), "parts", $.add(parts, $.getitem($.getitem(contents, -1), "parts")));
  }
  gen = $.dictOf(["maxOutputTokens", output_budget(max_tokens, thinking)]);
  if ((!$.t(model) || $.t(supports_temperature(model)))) {
    $.setitem(gen, "temperature", 0.2);
  }
  if ($.t(thinking)) {
    $.setitem(gen, "thinkingConfig", $.dict(thinking));
  }
  payload = $.dictOf(["contents", contents], ["generationConfig", gen]);
  if ($.t(system)) {
    $.setitem(payload, "systemInstruction", $.dictOf(["parts", [$.dictOf(["text", system])]]));
  }
  return payload;
}
export function _drop_thinking_for_retry(payload, exc) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [payload, exc] = $.bindKw(arguments, ["payload", "exc"]);
  if (!$m.startswith($.str(exc), "HTTP 400 from ")) {
    return false;
  }
  return ($m.pop($.getitem(payload, "generationConfig"), "thinkingConfig", null) != null);
}
GeminiProvider = $.cls(class GeminiProvider extends $.PyObject {
  __init__(model, api_key, base_url, thinking) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, api_key, base_url, thinking] = $.bindKw(arguments, ["model", "api_key", "base_url", "thinking"]);
    if (thinking === undefined) thinking = "auto";
    const self = this;
    self.model = $m.removeprefix(model, "models/");
    self.name = ("gemini:" + $.fmt(self.model));
    self._key = api_key;
    self.base_url = base_url;
    self.thinking = ($.eq(thinking, "auto") ? default_thinking(self.model) : thinking);
    self.timing = StreamTiming();
  }
  stream(...$args) {
    let [messages, images, tools, max_tokens] = $.params($args, ["messages"], false, ["images", "tools", "max_tokens"], false);
    if (images === undefined) images = $.tup();
    if (tools === undefined) tools = $.tup();
    if (max_tokens === undefined) max_tokens = 800;
    return $aio.agen((function* () {
      const self = this;
      let url, headers, payload, retried, yielded, ev, cand, part, text, usage, exc, $t1, $t2, $t3;
      if (!$.t(self._key)) {
        throw ProviderError("no Gemini API key (set GEMINI_API_KEY)");
      }
      url = ($.fmt($.attr(self, "base_url")) + "/models/" + $.fmt(self.model) + ":streamGenerateContent?alt=sse");
      headers = $.dictOf(["x-goog-api-key", self._key], ["content-type", "application/json"]);
      self.timing = StreamTiming();
      payload = build_payload(messages, images, max_tokens, self.thinking, $.kw({ model: self.model }));
      retried = false;
      while (true) {
        yielded = false;
        try {
          $t1 = $aio.aiter(sse_json(url, $.kw({ headers, payload, timing: self.timing, base_url: $.attr(self, "base_url"), model_spec: self.name })));
          while (true) {
            $t2 = yield* $aio.anext($t1);
            if ($t2.done) break;
            ev = $t2.value;
            if ($.in_("error", ev)) {
              throw ProviderError(("Gemini error: " + $.fmt(stream_error_text($.getitem(ev, "error")))));
            }
            for (cand of $.iter(ev.get("candidates", []))) {
              for (part of $.iter(cand.get("content", $.dictOf()).get("parts", []))) {
                text = part.get("text");
                if (($.t(text) && !$.t(part.get("thought")))) {
                  self.timing.mark_token();
                  if (!$.t(yielded)) {
                    yielded = (!$.t(retried) || !$m.isspace(text));
                  }
                  yield $aio.item(text);
                }
              }
              if ($.eq(cand.get("finishReason"), "MAX_TOKENS")) {
                self.timing.truncated = true;
              }
            }
            usage = ev.get("usageMetadata");
            if ($.t(usage)) {
              self.timing.input_tokens = usage.get("promptTokenCount");
              self.timing.output_tokens = usage.get("candidatesTokenCount");
            }
          }
        } catch ($e3) {
          const $e = $.exc($e3);
          if ($.isinstance($e, ProviderError)) {
            exc = $e;
            if ((!$.t(yielded) && !$.t(retried) && $.t(is_thinking_rejection(exc)) && $.t(_drop_thinking_for_retry(payload, exc)))) {
              retried = true;
              self.timing = StreamTiming();
              continue;
            }
            throw $e;
          } else {
            throw $e3;
          }
        }
        if (($.t(retried) && $.t(yielded))) {
          self.thinking = null;
        }
        self.timing.mark_done();
        return null;
      }
    }).call(this));
  }
});
$.classattr(GeminiProvider, "supports_images", true);
$.classattr(GeminiProvider, "supports_audio_in", true);
$.classattr(GeminiProvider, "coordinate_space", "norm1000");
GeminiProvider.__module__ = "freefall.providers.gemini";
GeminiProvider.__params__ = ["model", "api_key", "base_url", "thinking"];
export function create(model, config) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, config] = $.bindKw(arguments, ["model", "config"]);
  return GeminiProvider(model, config.api_key("gemini"), config.base_url("gemini"));
}
export const $set = (name, value) => {
  switch (name) {
    case "_model_version": _model_version = value; break;
    case "supports_temperature": supports_temperature = value; break;
    case "default_thinking": default_thinking = value; break;
    case "stream_error_text": stream_error_text = value; break;
    case "is_thinking_rejection": is_thinking_rejection = value; break;
    case "output_budget": output_budget = value; break;
    case "_has_patch_cliff": _has_patch_cliff = value; break;
    case "gemini_frame_image": gemini_frame_image = value; break;
    case "_inline_image": _inline_image = value; break;
    case "build_payload": build_payload = value; break;
    case "_drop_thinking_for_retry": _drop_thinking_for_retry = value; break;
    case "create": create = value; break;
    case "ERROR_TEXT_LIMIT": ERROR_TEXT_LIMIT = value; break;
    case "_GENERIC_INVALID_ARGUMENT": _GENERIC_INVALID_ARGUMENT = value; break;
    case "THINKING_HEADROOM": THINKING_HEADROOM = value; break;
    case "MAX_OUTPUT_CAP": MAX_OUTPUT_CAP = value; break;
    case "_PATCH_CLIFF_MIN_RATIO": _PATCH_CLIFF_MIN_RATIO = value; break;
    case "_PATCH_CLIFF_MAX_RATIO": _PATCH_CLIFF_MAX_RATIO = value; break;
    case "_PATCH_CLIFF_MIN_WIDTH": _PATCH_CLIFF_MIN_WIDTH = value; break;
    case "_SAFE_ASPECT_RATIO": _SAFE_ASPECT_RATIO = value; break;
    case "GeminiProvider": GeminiProvider = value; break;
    default: throw new $.AttributeError(name);
  }
};
