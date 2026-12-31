import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as $aio from "../../py/asyncio.js";
import * as asyncio from "../../py/asyncio.js";
import * as base64 from "../../py/base64.js";
import * as json from "../../py/json.js";
import * as os from "../../py/os.js";
import * as ssl from "../../py/ssl.js";
import * as certifi from "../../py/certifi.js";
import { asdict } from "../../py/dataclasses.js";
import { parse } from "../../py/urllib.js";
import { asyncio as asyncio$2 } from "../../py/websockets.js";
import { ws_proxy } from "../config.js";
import { ProviderError, StreamTiming } from "./base.js";
import { image_part } from "./openai_responses.js";
export const __name__ = "freefall.providers.openai_realtime";
export let OpenAIRealtime;
OpenAIRealtime = $.cls(class OpenAIRealtime extends $.PyObject {
  __init__(...$args) {
    let [model, api_key, base_url] = $.params($args, ["model"], false, ["api_key", "base_url"], false);
    if (model === undefined) model = "gpt-realtime-2.1";
    if (api_key === undefined) api_key = null;
    if (base_url === undefined) base_url = "https://api.openai.com/v1";
    const self = this;
    self.model = model;
    self.name = ("openai-realtime:" + $.fmt(model));
    self.api_key = api_key;
    self.base_url = $m.rstrip(base_url, "/");
  }
  stream(...$args) {
    let [messages, images, tools, max_tokens, audio] = $.params($args, ["messages"], false, ["images", "tools", "max_tokens", "audio"], false);
    if (images === undefined) images = $.tup();
    if (tools === undefined) tools = $.tup();
    if (max_tokens === undefined) max_tokens = 800;
    if (audio === undefined) audio = null;
    return $aio.agen((function* () {
      const self = this;
      let key, url, ws, send, session, instructions, message, kind, frame, size, chunk, raw, event, status, $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8, $t9;
      self.timing = StreamTiming();
      key = ($.t($t1 = $.attr(self, "api_key")) ? $t1 : $.getitem(os.environ, "OPENAI_API_KEY"));
      url = $.add($.add($m.replace($.attr(self, "base_url"), "https://", "wss://", 1), "/realtime?"), parse.urlencode($.dictOf(["model", self.model])));
      $t2 = asyncio$2.connect(url, $.kw({ ssl: ssl.create_default_context($.kw({ cafile: certifi.where() })), additional_headers: $.dictOf(["Authorization", ("Bearer " + $.fmt(key))]), proxy: ws_proxy(url) }));
      ws = (yield* $t2.__aenter__());
      $t3 = true;
      try {
        self.timing.mark_headers();
        send = function* send(...$args) {
          let [kind, fields] = $.params($args, ["kind"], false, [], true);
          yield* ws.send(json.dumps($.dictOf(["type", kind], ...$.pairs(fields))));
        };
        session = $.dictOf(["type", "realtime"], ["output_modalities", ["text"]], ["max_output_tokens", max_tokens], ["audio", $.dictOf(["input", $.dictOf(["turn_detection", null], ["format", $.dictOf(["type", "audio/pcm"], ["rate", 24000])])])]);
        if ($.t(tools)) {
          $.setitem(session, "tools", (() => { const $r = []; for (const t of $.iter(tools)) { $r.push($.dictOf(["type", "function"], ...$.pairs(asdict(t)))); } return $r; })());
        }
        instructions = (() => { const $r = []; for (const m of $.iter(messages)) { if (!$.in_(m.role, $.tup("system", "developer"))) continue; $r.push(m.content); } return $r; })();
        if ($.t(instructions)) {
          $.setitem(session, "instructions", $m.join("\n", instructions));
        }
        yield* send("session.update", $.kw({ session }));
        for (message of $.iter(messages)) {
          if ($.in_(message.role, $.tup("system", "developer"))) {
            continue;
          }
          kind = ($.eq(message.role, "assistant") ? "output_text" : "input_text");
          yield* send("conversation.item.create", $.kw({ item: $.dictOf(["type", "message"], ["role", message.role], ["content", [$.dictOf(["type", kind], ["text", message.content])]]) }));
        }
        for (frame of $.iter(images)) {
          yield* send("conversation.item.create", $.kw({ item: $.dictOf(["type", "message"], ["role", "user"], ["content", [image_part(frame)]]) }));
        }
        size = 0;
        if ((audio != null)) {
          $t5 = $aio.aiter(audio);
          while (true) {
            $t6 = yield* $aio.anext($t5);
            if ($t6.done) break;
            chunk = $t6.value;
            if ($.t(chunk)) {
              size = $.iadd(size, $.len(chunk));
              yield* send("input_audio_buffer.append", $.kw({ audio: $m.decode(base64.b64encode(chunk), "ascii") }));
            }
          }
        }
        if ($.t(size)) {
          yield* send("input_audio_buffer.commit");
        }
        yield* send("response.create");
        while (true) {
          $t7 = asyncio.timeout(60);
          yield* $t7.__aenter__();
          $t8 = true;
          try {
            raw = (yield* ws.recv());
          } catch ($e9) {
            $t8 = false;
            if (!$.t((yield* $t7.__aexit__($.exc($e9).constructor, $.exc($e9), null)))) throw $e9;
          } finally {
            if ($t8) yield* $t7.__aexit__(null, null, null);
          }
          event = json.loads(raw);
          if ($.eq($.getitem(event, "type"), "response.output_text.delta")) {
            self.timing.mark_token();
            yield $aio.item($.getitem(event, "delta"));
          } else if ($.eq($.getitem(event, "type"), "error")) {
            throw ProviderError(("Realtime error: " + $.fmt($.getitem(event, "error").get("code"))));
          } else if ($.eq($.getitem(event, "type"), "response.done")) {
            self.timing.mark_done();
            status = $.getitem($.getitem(event, "response"), "status");
            if (!$.eq(status, "completed")) {
              throw ProviderError(("Realtime response: " + $.fmt(status)));
            }
            return null;
          }
        }
      } catch ($e4) {
        $t3 = false;
        if (!$.t((yield* $t2.__aexit__($.exc($e4).constructor, $.exc($e4), null)))) throw $e4;
      } finally {
        if ($t3) yield* $t2.__aexit__(null, null, null);
      }
    }).call(this));
  }
});
$.classattr(OpenAIRealtime, "supports_images", true);
$.classattr(OpenAIRealtime, "supports_audio_in", true);
OpenAIRealtime.__module__ = "freefall.providers.openai_realtime";
OpenAIRealtime.__params__ = ["model", "api_key", "base_url"];
export function create(model, config) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, config] = $.bindKw(arguments, ["model", "config"]);
  let $t1;
  return OpenAIRealtime(model, $.kw({ api_key: config.api_key("openai"), base_url: ($.t($t1 = config.base_url("openai")) ? $t1 : "https://api.openai.com/v1") }));
}
export const $set = (name, value) => {
  switch (name) {
    case "create": create = value; break;
    case "OpenAIRealtime": OpenAIRealtime = value; break;
    default: throw new $.AttributeError(name);
  }
};
