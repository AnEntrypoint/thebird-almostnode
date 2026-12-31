import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as $aio from "../../py/asyncio.js";
import * as asyncio from "../../py/asyncio.js";
import * as base64 from "../../py/base64.js";
import * as json from "../../py/json.js";
import * as ssl from "../../py/ssl.js";
import * as time from "../../py/time.js";
import * as certifi from "../../py/certifi.js";
import { parse } from "../../py/urllib.js";
import { asyncio as asyncio$2, exceptions } from "../../py/websockets.js";
import { ws_proxy } from "../config.js";
import { ProviderError } from "../providers/base.js";
import { LiveEvent, Usage } from "./base.js";
import { PlaybackMatch } from "./echo.js";
export const __name__ = "freefall.live.openai";
export let OpenAIRealtimeBackend;
export function usage_from(u) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [u] = $.bindKw(arguments, ["u"]);
  let i, o, out, $t1, $t2, $t3, $t4, $t5, $t6, $t7;
  i = ($.t($t1 = u.get("input_token_details")) ? $t1 : $.dictOf());
  o = ($.t($t2 = u.get("output_token_details")) ? $t2 : $.dictOf());
  out = Usage($.kw({ in_text: $.int(($.t($t3 = i.get("text_tokens")) ? $t3 : 0)), in_audio: $.int(($.t($t4 = i.get("audio_tokens")) ? $t4 : 0)), in_image: $.int(($.t($t5 = i.get("image_tokens")) ? $t5 : 0)), out_text: $.int(($.t($t6 = o.get("text_tokens")) ? $t6 : 0)), out_audio: $.int(($.t($t7 = o.get("audio_tokens")) ? $t7 : 0)) }));
  if ((!$.t(i) && $.t(u.get("input_tokens")))) {
    out.in_text = $.int($.getitem(u, "input_tokens"));
  }
  if ((!$.t(o) && $.t(u.get("output_tokens")))) {
    out.out_text = $.int($.getitem(u, "output_tokens"));
  }
  return out;
}
export function _item(ev) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ev] = $.bindKw(arguments, ["ev"]);
  let item;
  item = ev.get("item_id");
  return (($.isinstance(item, $.str) && $.t(item)) ? $.dictOf(["item_id", item]) : $.dictOf());
}
export function _completed_caption(response, part, speak) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [response, part, speak] = $.bindKw(arguments, ["response", "part", "speak"]);
  let output, expected, caption, i, item, content, j, entry, text;
  output = response.get("output");
  if ((!$.eq(response.get("status"), "completed") || !$.isinstance(output, $.list))) {
    return "";
  }
  expected = ($.t(speak) ? "output_audio" : "output_text");
  caption = "";
  for ([i, item] of $.iter($.enumerate(output))) {
    if ((!$.isinstance(item, $.dict) || !$.eq(item.get("type"), "message") || !$.eq(item.get("role"), "assistant"))) {
      continue;
    }
    content = item.get("content");
    if ((!$.eq(item.get("status"), "completed") || !$.isinstance(content, $.list))) {
      continue;
    }
    for ([j, entry] of $.iter($.enumerate(content))) {
      if ((!$.isinstance(entry, $.dict) || !$.eq(entry.get("type"), expected))) {
        continue;
      }
      if (((part != null) && !$.eq(part, $.tup(item.get("id"), i, j)))) {
        continue;
      }
      text = entry.get(($.t(speak) ? "transcript" : "text"));
      if (($.t(caption) || !$.isinstance(text, $.str) || !$.t($m.strip(text)))) {
        return "";
      }
      caption = text;
    }
  }
  return caption;
}
OpenAIRealtimeBackend = $.cls(class OpenAIRealtimeBackend extends $.PyObject {
  get late_user_transcripts() {
    const self = this;
    return $.bool($.attr(self, "transcribe"));
  }
  __init__(...$args) {
    let [model, api_key, base_url, silence_ms, speak, transcribe] = $.params($args, ["model"], false, ["api_key", "base_url", "silence_ms", "speak", "transcribe"], false);
    if (model === undefined) model = "gpt-realtime-2.1";
    if (base_url === undefined) base_url = "https://api.openai.com/v1";
    if (silence_ms === undefined) silence_ms = 300;
    if (speak === undefined) speak = false;
    if (transcribe === undefined) transcribe = "gpt-4o-mini-transcribe";
    const self = this;
    if (!$.t(api_key)) {
      throw ProviderError(("no " + $.fmt(self.vendor) + " API key"));
    }
    self.model = model;
    self.name = ($.fmt(self.vendor) + "-realtime:" + $.fmt(model));
    self._key = api_key;
    self.base_url = $m.rstrip(base_url, "/");
    self.silence_ms = silence_ms;
    self.speak = speak;
    self.transcribe = transcribe;
    self._ws = null;
    self._cm = null;
    self._lock = asyncio.Lock();
    self._images = [];
    self._crops_since_full = 0;
    self._seq = 0;
    self.frames_sent = 0;
    self.reconnects = 0;
    self._playback = (($.t(speak) && $.eq(self.vendor, "openai")) ? PlaybackMatch() : null);
  }
  url() {
    const self = this;
    return $.add($.add($m.replace($.attr(self, "base_url"), "https://", "wss://", 1), "/realtime?"), parse.urlencode($.dictOf(["model", self.model])));
  }
  session_update(system, tools) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [system, tools] = $.bindKw(arguments, ["system", "tools"]);
    const self = this;
    let audio_in, session;
    audio_in = $.dictOf(["format", $.dictOf(["type", "audio/pcm"], ["rate", 24000])], ["turn_detection", $.dictOf(["type", "server_vad"], ["silence_duration_ms", self.silence_ms], ["create_response", true], ["interrupt_response", true])]);
    if ($.t(self.speak)) {
      $.setitem(audio_in, "noise_reduction", $.dictOf(["type", "far_field"]));
    }
    if ($.t($.attr(self, "transcribe"))) {
      $.setitem(audio_in, "transcription", $.dictOf(["model", $.attr(self, "transcribe")]));
    }
    session = $.dictOf(["type", "realtime"], ["instructions", system], ["output_modalities", ($.t(self.speak) ? ["audio"] : ["text"])], ["audio", $.dictOf(["input", audio_in])], ["tools", (() => { const $r = []; for (const t of $.iter(tools)) { $r.push($.dictOf(["type", "function"], ["name", t.name], ["description", t.description], ["parameters", t.parameters])); } return $r; })()], ["tool_choice", "auto"]);
    return $.dictOf(["type", "session.update"], ["session", session]);
  }
  *connect(system, tools) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [system, tools] = $.bindKw(arguments, ["system", "tools"]);
    const self = this;
    let url;
    url = self.url();
    self._cm = asyncio$2.connect(url, $.kw({ ssl: ssl.create_default_context($.kw({ cafile: certifi.where() })), additional_headers: $.dictOf(["Authorization", ("Bearer " + $.fmt(self._key))]), max_size: $.lshift(16, 20), proxy: ws_proxy(url) }));
    self._ws = (yield* self._cm.__aenter__());
    yield* self._send(self.session_update(system, tools));
    $m.clear(self._images);
    self._crops_since_full = 0;
    self.prefers_crops = false;
  }
  *_send(payload) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [payload] = $.bindKw(arguments, ["payload"]);
    const self = this;
    let $t1, $t2, $t3;
    if ((self._ws == null)) {
      throw ProviderError("Realtime WebSocket is not connected");
    }
    $t1 = self._lock;
    yield* $t1.__aenter__();
    $t2 = true;
    try {
      yield* self._ws.send(json.dumps(payload));
    } catch ($e3) {
      $t2 = false;
      if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
    } finally {
      if ($t2) yield* $t1.__aexit__(null, null, null);
    }
  }
  *send_audio(pcm, rate) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, rate] = $.bindKw(arguments, ["pcm", "rate"]);
    const self = this;
    let audio, resample_pcm16;
    resample_pcm16 = $.module("freefall.live.base").resample_pcm16;
    audio = resample_pcm16(pcm, rate, 24000);
    if ((self._playback != null)) {
      audio = self._playback.filter(audio, time.monotonic());
    }
    yield* self._send($.dictOf(["type", "input_audio_buffer.append"], ["audio", $m.decode(base64.b64encode(audio))]));
  }
  image_content(frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame] = $.bindKw(arguments, ["frame"]);
    const self = this;
    return $.dictOf(["type", "input_image"], ["image_url", ("data:" + $.fmt(frame.mime) + ";base64," + $.fmt(frame.b64()))]);
  }
  *send_frame(frame, note) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame, note] = $.bindKw(arguments, ["frame", "note"]);
    if (note === undefined) note = "";
    const self = this;
    let crop, item_id, content, rebase, index;
    crop = $.in_("crop", frame.meta);
    if (($.t(crop) && (!$.t(self._images) || !$.t(self.prefers_crops)))) {
      return false;
    }
    self._seq = self._seq + 1;
    item_id = ("img_" + $.fmt(self._seq, "06d"));
    content = [self.image_content(frame)];
    if ($.t(note)) {
      $m.insert(content, 0, $.dictOf(["type", "input_text"], ["text", note]));
    }
    yield* self._send($.dictOf(["type", "conversation.item.create"], ["item", $.dictOf(["id", item_id], ["type", "message"], ["role", "user"], ["content", content])]));
    rebase = ($.gt(self._crops_since_full, 0) && !$.t(crop));
    while (($.t(self._images) && ($.t(rebase) || $.ge($.len(self._images), self.keep_images)))) {
      index = ($.t(rebase) ? -1 : 0);
      yield* self._send($.dictOf(["type", "conversation.item.delete"], ["item_id", $.getitem(self._images, index)]));
      $m.pop(self._images, index);
    }
    $m.append(self._images, item_id);
    self._crops_since_full = ($.t(crop) ? $.add(self._crops_since_full, 1) : 0);
    self.prefers_crops = $.lt($.add(self._crops_since_full, 1), self.keep_images);
    self.frames_sent = self.frames_sent + 1;
    return true;
  }
  *send_text(text) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
    const self = this;
    yield* self._send($.dictOf(["type", "conversation.item.create"], ["item", $.dictOf(["type", "message"], ["role", "user"], ["content", [$.dictOf(["type", "input_text"], ["text", text])]])]));
    yield* self._send($.dictOf(["type", "response.create"]));
  }
  *send_tool_result(call_id, name, result) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [call_id, name, result] = $.bindKw(arguments, ["call_id", "name", "result"]);
    const self = this;
    yield* self._send($.dictOf(["type", "conversation.item.create"], ["item", $.dictOf(["type", "function_call_output"], ["call_id", call_id], ["output", json.dumps(result)])]));
    if ((result.get("cancelled") !== true)) {
      yield* self._send($.dictOf(["type", "response.create"]));
    }
  }
  events() {
    return $aio.agen((function* () {
      const self = this;
      let response_id, part, ambiguous, expected, ev, exc, kind, new_id, item, i, j, audio, args, resp, stale, caption, err, $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8, $t9, $t10, $t11;
      response_id = null;
      part = null;
      ambiguous = false;
      expected = ($.t(self.speak) ? "response.output_audio_transcript" : "response.output_text");
      while (true) {
        try {
          ev = json.loads((yield* self._ws.recv()));
        } catch ($e1) {
          const $e = $.exc($e1);
          if ($.isinstance($e, exceptions.ConnectionClosed)) {
            exc = $e;
            yield $aio.item(LiveEvent("error", $.kw({ text: ("closed (" + $.fmt(exc.code) + ")") })));
            yield $aio.item(LiveEvent("closed"));
            return null;
          } else {
            throw $e1;
          }
        }
        kind = ev.get("type", "");
        if ($.eq(kind, "response.created")) {
          new_id = ($.t($t2 = ev.get("response")) ? $t2 : $.dictOf()).get("id");
          if (($.t(response_id) && $.t(new_id) && !$.eq(response_id, new_id))) {
            yield $aio.item(LiveEvent("interrupted"));
          }
          response_id = new_id;
          part = null;
          ambiguous = false;
        } else if ($.in_(kind, $.tup("response.output_text.delta", "response.output_audio_transcript.delta", "response.output_text.done", "response.output_audio_transcript.done"))) {
          if (($.t(response_id) && $.t(ev.get("response_id")) && !$.eq($.getitem(ev, "response_id"), response_id))) {
            continue;
          }
          if ($.t(response_id)) {
            [item, i, j] = $.unpack($.tup(ev.get("item_id"), ev.get("output_index"), ev.get("content_index")), 3);
            if ((!$.eq(ev.get("response_id"), response_id) || !$m.startswith(kind, $.add(expected, ".")))) {
              ambiguous = true;
            } else if ((!$.isinstance(item, $.str) || !$.t(item) || ($.type(i) !== $.int) || ($.type(j) !== $.int))) {
              ambiguous = true;
            } else if (((part != null) && !$.eq(part, $.tup(item, i, j)))) {
              ambiguous = true;
            } else {
              part = $.tup(item, i, j);
            }
          }
          if ($m.endswith(kind, ".delta")) {
            yield $aio.item(LiveEvent("transcript_out", $.kw({ text: ev.get("delta", "") })));
          }
        } else if ($.eq(kind, "response.output_audio.delta")) {
          audio = base64.b64decode(ev.get("delta", ""));
          if ((self._playback != null)) {
            $m.append(self._playback, audio, time.monotonic());
          }
          yield $aio.item(LiveEvent("audio_out", $.kw({ audio })));
        } else if ($.eq(kind, "conversation.item.input_audio_transcription.delta")) {
          yield $aio.item(LiveEvent("transcript_in", $.kw({ text: ev.get("delta", "") })));
        } else if ($.eq(kind, "conversation.item.input_audio_transcription.completed")) {
          yield $aio.item(LiveEvent("transcript_in", $.kw({ text: ev.get("transcript", ""), final: true, args: _item(ev) })));
        } else if ($.eq(kind, "conversation.item.input_audio_transcription.failed")) {
          yield $aio.item(LiveEvent("transcript_failed", $.kw({ args: _item(ev) })));
        } else if ($.eq(kind, "input_audio_buffer.speech_started")) {
          yield $aio.item(LiveEvent("activity", $.kw({ active: true, args: _item(ev) })));
        } else if ($.eq(kind, "input_audio_buffer.speech_stopped")) {
          yield $aio.item(LiveEvent("activity", $.kw({ active: false })));
        } else if ($.eq(kind, self.function_call_event)) {
          if ($.eq(kind, "response.output_item.done")) {
            ev = ($.t($t3 = ev.get("item")) ? $t3 : $.dictOf());
            if ((!$.eq(ev.get("type"), "function_call") || !$.eq(ev.get("status"), "completed"))) {
              continue;
            }
          }
          try {
            args = json.loads(($.t($t4 = ev.get("arguments")) ? $t4 : "{}"));
          } catch ($e5) {
            const $e = $.exc($e5);
            if ($.isinstance($e, $.ValueError)) {
              args = $.dictOf(["_raw", ev.get("arguments")]);
            } else {
              throw $e5;
            }
          }
          yield $aio.item(LiveEvent("tool_call", $.kw({ call_id: ev.get("call_id", ""), name: ev.get("name", ""), args })));
        } else if ($.eq(kind, "response.done")) {
          resp = ($.t($t6 = ev.get("response")) ? $t6 : $.dictOf());
          stale = $.bool(($.t($t8 = response_id) ? ($.t($t7 = resp.get("id")) ? !$.eq($.getitem(resp, "id"), response_id) : $t7) : $t8));
          if ((!$.t(stale) && $.eq(resp.get("status"), "cancelled"))) {
            if ((self._playback != null)) {
              $m.clear(self._playback);
            }
            yield $aio.item(LiveEvent("interrupted"));
          }
          if ($.t(resp.get("usage"))) {
            yield $aio.item(LiveEvent("usage", $.kw({ usage: usage_from($.getitem(resp, "usage")) })));
          }
          if ($.t(stale)) {
            continue;
          }
          caption = "";
          if (($.t(response_id) && !$.t(ambiguous))) {
            caption = _completed_caption(resp, part, self.speak);
          }
          response_id = null;
          yield $aio.item(LiveEvent("turn_complete", $.kw({ text: caption })));
        } else if ($.eq(kind, "error")) {
          err = ($.t($t9 = ev.get("error")) ? $t9 : $.dictOf());
          yield $aio.item(LiveEvent("error", $.kw({ text: $.str(($.t($t11 = err.get("code")) ? $t11 : ($.t($t10 = err.get("message")) ? $t10 : "error"))) })));
        }
      }
    }).call(this));
  }
  *close() {
    const self = this;
    let cm, $t1;
    if ((self._playback != null)) {
      $m.clear(self._playback);
    }
    [cm, self._cm, self._ws] = $.unpack($.tup(self._cm, null, null), 3);
    if ((cm != null)) {
      try {
        yield* cm.__aexit__(null, null, null);
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, $.Exception)) {
        } else {
          throw $e1;
        }
      }
    }
  }
});
$.classattr(OpenAIRealtimeBackend, "max_fps", 0.5);
$.classattr(OpenAIRealtimeBackend, "burst_fps", 2.5);
$.classattr(OpenAIRealtimeBackend, "audio_rate", 24000);
$.classattr(OpenAIRealtimeBackend, "prefers_crops", true);
$.classattr(OpenAIRealtimeBackend, "keep_images", 2);
$.classattr(OpenAIRealtimeBackend, "vendor", "openai");
$.classattr(OpenAIRealtimeBackend, "function_call_event", "response.output_item.done");
OpenAIRealtimeBackend.__module__ = "freefall.live.openai";
OpenAIRealtimeBackend.__params__ = ["model", "api_key", "base_url", "silence_ms", "speak", "transcribe"];
export function create(...$args) {
  let [model, config, kw] = $.params($args, ["model", "config"], false, [], true);
  let $t1, $t2;
  return OpenAIRealtimeBackend(($.t($t1 = model) ? $t1 : "gpt-realtime-2.1"), $.kw({ api_key: config.api_key("openai"), base_url: ($.t($t2 = config.base_url("openai")) ? $t2 : "https://api.openai.com/v1"), ...$.obj(kw) }));
}
export const $set = (name, value) => {
  switch (name) {
    case "usage_from": usage_from = value; break;
    case "_item": _item = value; break;
    case "_completed_caption": _completed_caption = value; break;
    case "create": create = value; break;
    case "OpenAIRealtimeBackend": OpenAIRealtimeBackend = value; break;
    default: throw new $.AttributeError(name);
  }
};
