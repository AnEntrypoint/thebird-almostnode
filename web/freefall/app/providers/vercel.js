import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as $aio from "../../py/asyncio.js";
import * as json from "../../py/json.js";
import { quote } from "../commands.js";
import { redact_provider_text } from "../redact.js";
import { sse_json } from "./_http.js";
import { ProviderError, StreamTiming } from "./base.js";
import { OpenAICompatibleProvider } from "./openai_compatible.js";
export const __name__ = "freefall.providers.vercel";
export let BASE_URL, KEY_ENV, _LINE_ARGS, VercelProvider;
BASE_URL = "https://ai-gateway.vercel.sh/v1";
KEY_ENV = "AI_GATEWAY_API_KEY";
_LINE_ARGS = $.tup("line", "command");
export function _arg(value) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value] = $.bindKw(arguments, ["value"]);
  if ($.isinstance(value, $.bool)) {
    return ($.t(value) ? "true" : "false");
  }
  if (($.isinstance(value, $.float) && $.t($m.is_integer(value)))) {
    return $.str($.int(value));
  }
  if ($.isinstance(value, $.tup($.int, $.float))) {
    return $.str(value);
  }
  return quote($.str(value));
}
export function tool_call_line(name, arguments$, tools) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name, arguments$, tools] = $.bindKw(arguments, ["name", "arguments", "tools"]);
  if (tools === undefined) tools = $.tup();
  let args, key, spec, order, parts, $t1, $t2;
  name = $m.strip(name);
  try {
    args = ($.t($m.strip(arguments$)) ? json.loads(arguments$) : $.dictOf());
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, json.JSONDecodeError)) {
      args = $.dictOf();
    } else {
      throw $e1;
    }
  }
  if (!$.isinstance(args, $.dict)) {
    args = $.dictOf();
  }
  for (key of $.iter(_LINE_ARGS)) {
    if (($.isinstance(args.get(key), $.str) && $.eq($.len(args), 1))) {
      return $m.strip($.getitem(args, key));
    }
  }
  spec = $.next((function* ($first) { for (const t of $.iter($first)) { if (!$.eq(t.name, name)) continue; yield t; } })($.iter(tools)), null);
  order = $.list(($.t(spec) ? ($.t($t2 = spec.parameters.get("properties")) ? $t2 : $.dictOf()) : $.tup()));
  order = $.iadd(order, (() => { const $r = []; for (const k of $.iter(args)) { if (!!$.in_(k, order)) continue; $r.push(k); } return $r; })());
  parts = $.add([name], (() => { const $r = []; for (const k of $.iter(order)) { if (!($.in_(k, args) && ($.getitem(args, k) != null))) continue; $r.push(_arg($.getitem(args, k))); } return $r; })());
  return $m.join(" ", parts);
}
VercelProvider = $.cls(class VercelProvider extends OpenAICompatibleProvider {
  headers() {
    const self = this;
    if (!$.t(self._key)) {
      throw ProviderError(("no Vercel AI Gateway key (set " + $.fmt(KEY_ENV) + ")"));
    }
    return super.headers();
  }
  request(messages, images, tools, max_tokens) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [messages, images, tools, max_tokens] = $.bindKw(arguments, ["messages", "images", "tools", "max_tokens"]);
    const self = this;
    let p, $t1;
    p = self.payload(messages, images, max_tokens);
    if ($.t(tools)) {
      $.setitem(p, "tools", (() => { const $r = []; for (const t of $.iter(tools)) { $r.push($.dictOf(["type", "function"], ["function", $.dictOf(["name", t.name], ["description", t.description], ["parameters", ($.t($t1 = t.parameters) ? $t1 : $.dictOf(["type", "object"], ["properties", $.dictOf()]))])])); } return $r; })());
      $.setitem(p, "tool_choice", "auto");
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
      let calls, ev, err, msg, choice, delta, text, tc, slot, fn, usage, _, call, $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8;
      if (!$.t($.attr(self, "base_url"))) {
        throw ProviderError("no base URL for vercel");
      }
      self.timing = StreamTiming();
      calls = $.dictOf();
      $t1 = $aio.aiter(sse_json(($.fmt($.attr(self, "base_url")) + "/chat/completions"), $.kw({ headers: self.headers(), payload: self.request(messages, images, tools, max_tokens), timing: self.timing, base_url: $.attr(self, "base_url"), model_spec: self.name })));
      while (true) {
        $t2 = yield* $aio.anext($t1);
        if ($t2.done) break;
        ev = $t2.value;
        if ($.in_("error", ev)) {
          err = $.getitem(ev, "error");
          msg = ($.isinstance(err, $.dict) ? err.get("message", "") : $.str(err));
          throw ProviderError(("vercel error: " + $.fmt($.slice(redact_provider_text(msg), null, 200))));
        }
        for (choice of $.iter(($.t($t3 = ev.get("choices")) ? $t3 : []))) {
          delta = ($.t($t4 = choice.get("delta")) ? $t4 : $.dictOf());
          text = delta.get("content");
          if ($.t(text)) {
            self.timing.mark_token();
            yield $aio.item(text);
          }
          for (tc of $.iter(($.t($t5 = delta.get("tool_calls")) ? $t5 : []))) {
            slot = calls.setdefault($.int(tc.get("index", $.len(calls))), $.dictOf(["name", ""], ["arguments", ""]));
            fn = ($.t($t6 = tc.get("function")) ? $t6 : $.dictOf());
            $.setitem(slot, "name", $.iadd($.getitem(slot, "name"), ($.t($t7 = fn.get("name")) ? $t7 : "")));
            $.setitem(slot, "arguments", $.iadd($.getitem(slot, "arguments"), ($.t($t8 = fn.get("arguments")) ? $t8 : "")));
          }
          if ($.eq(choice.get("finish_reason"), "length")) {
            self.timing.truncated = true;
          }
        }
        usage = ev.get("usage");
        if ($.t(usage)) {
          self.timing.input_tokens = usage.get("prompt_tokens");
          self.timing.output_tokens = usage.get("completion_tokens");
        }
      }
      for ([_, call] of $.iter($.sorted(calls.items()))) {
        if ($.t($.getitem(call, "name"))) {
          self.timing.mark_token();
          yield $aio.item($.add($.add("\n", tool_call_line($.getitem(call, "name"), $.getitem(call, "arguments"), tools)), "\n"));
        }
      }
      self.timing.mark_done();
    }).call(this));
  }
});
$.classattr(VercelProvider, "vendor", "vercel");
VercelProvider.__module__ = "freefall.providers.vercel";
export function create(model, config) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, config] = $.bindKw(arguments, ["model", "config"]);
  let $t1;
  return VercelProvider(model, config.api_key("vercel"), ($.t($t1 = config.base_url("vercel")) ? $t1 : BASE_URL));
}
export const $set = (name, value) => {
  switch (name) {
    case "_arg": _arg = value; break;
    case "tool_call_line": tool_call_line = value; break;
    case "create": create = value; break;
    case "BASE_URL": BASE_URL = value; break;
    case "KEY_ENV": KEY_ENV = value; break;
    case "_LINE_ARGS": _LINE_ARGS = value; break;
    case "VercelProvider": VercelProvider = value; break;
    default: throw new $.AttributeError(name);
  }
};
