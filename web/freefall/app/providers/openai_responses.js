import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as $aio from "../../py/asyncio.js";
import * as base64 from "../../py/base64.js";
import * as json from "../../py/json.js";
import * as os from "../../py/os.js";
import * as httpx from "../../py/httpx.js";
import * as _http from "./_http.js";
import { asdict } from "../../py/dataclasses.js";
import { _safe_error_text } from "./_http.js";
import { ProviderError, StreamTiming, parse_retry_after } from "./base.js";
export const __name__ = "freefall.providers.openai_responses";
export let OpenAIResponses;
export function image_part(frame) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame] = $.bindKw(arguments, ["frame"]);
  let data;
  data = $m.decode(base64.b64encode(frame.jpeg), "ascii");
  return $.dictOf(["type", "input_image"], ["image_url", $.add("data:image/jpeg;base64,", data)]);
}
export function inputs(messages, images) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [messages, images] = $.bindKw(arguments, ["messages", "images"]);
  let items, text, parts;
  items = (() => { const $r = []; for (const m of $.iter(messages)) { $r.push($.dictOf(["role", m.role], ["content", m.content])); } return $r; })();
  if ($.t(images)) {
    if ((!$.t(items) || !$.eq($.getitem($.getitem(items, -1), "role"), "user"))) {
      $m.append(items, $.dictOf(["role", "user"], ["content", ""]));
    }
    text = $.getitem($.getitem(items, -1), "content");
    parts = ($.t(text) ? [$.dictOf(["type", "input_text"], ["text", text])] : []);
    $.setitem($.getitem(items, -1), "content", $.add(parts, (() => { const $r = []; for (const f of $.iter(images)) { $r.push(image_part(f)); } return $r; })()));
  }
  return items;
}
OpenAIResponses = $.cls(class OpenAIResponses extends $.PyObject {
  __init__(...$args) {
    let [model, api_key, base_url] = $.params($args, ["model"], false, ["api_key", "base_url"], false);
    if (model === undefined) model = "gpt-6-luna";
    if (api_key === undefined) api_key = null;
    if (base_url === undefined) base_url = "https://api.openai.com/v1";
    const self = this;
    self.model = model;
    self.name = ("openai:" + $.fmt(model));
    self.api_key = api_key;
    self.base_url = $m.rstrip(base_url, "/");
  }
  stream(...$args) {
    let [messages, images, tools, max_tokens] = $.params($args, ["messages"], false, ["images", "tools", "max_tokens"], false);
    if (images === undefined) images = $.tup();
    if (tools === undefined) tools = $.tup();
    if (max_tokens === undefined) max_tokens = 800;
    return $aio.agen((function* () {
      const self = this;
      let body, key, c, request, response, exc, handed_off, host, reason, saw_event, message, line_open, lines, line, data, event, kind, delta, index, part, done, usage, $t1, $t2, $t3, $t4, $t5, $t6, $t7;
      self.timing = StreamTiming();
      body = $.dictOf(["model", self.model], ["input", inputs(messages, images)], ["stream", true], ["store", false], ["max_output_tokens", max_tokens]);
      if ($.t(tools)) {
        $.setitem(body, "tools", (() => { const $r = []; for (const t of $.iter(tools)) { $r.push($.dictOf(["type", "function"], ...$.pairs(asdict(t)))); } return $r; })());
      }
      key = ($.t($t1 = $.attr(self, "api_key")) ? $t1 : os.environ.get("OPENAI_API_KEY"));
      if (!$.t(key)) {
        throw ProviderError("no OpenAI API key (set OPENAI_API_KEY)");
      }
      c = _http.client($.attr(self, "base_url"));
      request = c.build_request("POST", ($.fmt($.attr(self, "base_url")) + "/responses"), $.kw({ headers: $.dictOf(["Authorization", ("Bearer " + $.fmt(key))]), json: body }));
      try {
        response = (yield* c.send(request, $.kw({ stream: true })));
      } catch ($e2) {
        const $e = $.exc($e2);
        if ($.isinstance($e, httpx.HTTPError)) {
          exc = $e;
          throw $.thrown(ProviderError(("OpenAI Responses: " + $.fmt($.type(exc).__name__))), null);
        } else {
          throw $e2;
        }
      }
      handed_off = false;
      try {
        try {
          self.timing.mark_headers();
          host = httpx.URL($.attr(self, "base_url")).host;
          if (!$.t(response.is_success)) {
            reason = _safe_error_text((yield* response.aread()), $.kw({ limit: 200 }));
            throw ProviderError($.add(("HTTP " + $.fmt(response.status_code) + " from " + $.fmt(host)), ($.t(reason) ? (": " + $.fmt(reason)) : "")), $.kw({ status: response.status_code, retry_after: parse_retry_after($.attr(response, "headers").get("retry-after")) }));
          }
          saw_event = false;
          message = null;
          line_open = false;
          lines = response.aiter_lines();
          $t3 = $aio.aiter(lines);
          while (true) {
            $t4 = yield* $aio.anext($t3);
            if ($t4.done) break;
            line = $t4.value;
            if (!$m.startswith(line, "data:")) {
              continue;
            }
            data = $m.strip($.slice(line, 5));
            if ($.eq(data, "[DONE]")) {
              self.timing.mark_done();
              handed_off = true;
              _http.finish_later(response, lines);
              return null;
            }
            try {
              event = json.loads(data);
            } catch ($e5) {
              const $e = $.exc($e5);
              if ($.isinstance($e, json.JSONDecodeError)) {
                throw $.thrown(ProviderError(($.fmt(host) + " sent a reply that is not valid JSON")), null);
              } else {
                throw $e5;
              }
            }
            saw_event = true;
            kind = ($.isinstance(event, $.dict) ? event.get("type") : null);
            if (!$.isinstance(kind, $.str)) {
              throw ProviderError(($.fmt(host) + " sent a stream event with no type"));
            }
            if ($.eq(kind, "response.output_text.delta")) {
              delta = event.get("delta");
              if (!$.isinstance(delta, $.str)) {
                throw ProviderError(($.fmt(host) + " sent a text delta that is not text"));
              }
              index = event.get("output_index");
              part = ((index == null) ? event.get("item_id") : index);
              if (($.t(line_open) && !$.in_(null, $.tup(part, message)) && !$.eq(part, message))) {
                delta = $.add("\n", delta);
              }
              message = part;
              if ($.t(delta)) {
                line_open = !$m.endswith(delta, "\n");
              }
              self.timing.mark_token();
              yield $aio.item(delta);
            } else if ($.eq(kind, "response.completed")) {
              done = event.get("response");
              if (!$.isinstance(done, $.dict)) {
                throw ProviderError(($.fmt(host) + " sent a completed event with no response object"));
              }
              self.timing.mark_done();
              usage = done.get("usage");
              usage = ($.isinstance(usage, $.dict) ? usage : $.dictOf());
              self.timing.input_tokens = usage.get("input_tokens");
              self.timing.output_tokens = usage.get("output_tokens");
              handed_off = true;
              _http.finish_later(response, lines);
              return null;
            } else if ($.in_(kind, $.tup("error", "response.failed", "response.incomplete", "response.refusal.done"))) {
              throw ProviderError($.add(("OpenAI Responses: " + $.fmt(kind)), _event_reason(event)));
            }
          }
          if (!$.t(saw_event)) {
            kind = ($.t($t6 = $.getitem($m.split($.attr(response, "headers").get("content-type", ""), ";"), 0)) ? $t6 : "no content type");
            throw ProviderError(($.fmt(host) + " sent no stream events (reply type " + $.fmt(kind) + ")"));
          }
          throw ProviderError("Responses stream ended prematurely");
        } catch ($e7) {
          const $e = $.exc($e7);
          if ($.isinstance($e, httpx.HTTPError)) {
            exc = $e;
            throw $.thrown(ProviderError(("OpenAI Responses: " + $.fmt($.type(exc).__name__))), null);
          } else {
            throw $e7;
          }
        }
      } finally {
        if (!$.t(handed_off)) {
          yield* response.aclose();
        }
      }
    }).call(this));
  }
});
$.classattr(OpenAIResponses, "supports_images", true);
$.classattr(OpenAIResponses, "supports_audio_in", false);
OpenAIResponses.__module__ = "freefall.providers.openai_responses";
OpenAIResponses.__params__ = ["model", "api_key", "base_url"];
export function _event_reason(event) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [event] = $.bindKw(arguments, ["event"]);
  let err, response, message, code, text, $t1;
  err = event.get("error");
  if (!$.isinstance(err, $.dict)) {
    response = event.get("response");
    err = ($.isinstance(response, $.dict) ? ($.t($t1 = response.get("error")) ? $t1 : response.get("incomplete_details")) : null);
  }
  if ((!$.isinstance(err, $.dict) && $.eq(event.get("type"), "error"))) {
    message = event.get("message");
    code = event.get("code");
    if (($.isinstance(message, $.str) && $.t($m.strip(message)))) {
      err = $.dictOf(["message", message], ["code", code]);
    } else if (($.isinstance(code, $.str) && $.t($m.strip(code)))) {
      err = $.dictOf(["message", code]);
    }
  }
  if (!$.isinstance(err, $.dict)) {
    return "";
  }
  text = _safe_error_text($m.encode(json.dumps($.dictOf(["error", err]))), $.kw({ limit: 200 }));
  return ($.t(text) ? (": " + $.fmt(text)) : "");
}
export function create(model, config) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, config] = $.bindKw(arguments, ["model", "config"]);
  let $t1;
  return OpenAIResponses(model, $.kw({ api_key: config.api_key("openai"), base_url: ($.t($t1 = config.base_url("openai")) ? $t1 : "https://api.openai.com/v1") }));
}
export const $set = (name, value) => {
  switch (name) {
    case "image_part": image_part = value; break;
    case "inputs": inputs = value; break;
    case "_event_reason": _event_reason = value; break;
    case "create": create = value; break;
    case "OpenAIResponses": OpenAIResponses = value; break;
    default: throw new $.AttributeError(name);
  }
};
