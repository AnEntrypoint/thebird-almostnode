import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as $aio from "../../py/asyncio.js";
import * as base64 from "../../py/base64.js";
import { DEFAULT_BASE_URL, GeminiLiveSession, LiveSessionConfig } from "../providers/gemini_live.js";
import { ProviderError } from "../providers/base.js";
import { stream_error_text } from "../providers/gemini.js";
import { redact } from "../redact.js";
import { LiveEvent, Usage, resample_pcm16 } from "./base.js";
export const __name__ = "freefall.live.gemini";
export let GeminiLiveBackend;
export function usage_from(meta) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [meta] = $.bindKw(arguments, ["meta"]);
  let u, d, n, m, $t1, $t2, $t3, $t4, $t5, $t6, $t7;
  u = Usage();
  for (d of $.iter(($.t($t1 = meta.get("promptTokensDetails")) ? $t1 : []))) {
    n = $.int(($.t($t2 = d.get("tokenCount")) ? $t2 : 0));
    m = d.get("modality");
    if ($.eq(m, "AUDIO")) {
      u.in_audio = $.iadd(u.in_audio, n);
    } else if ($.in_(m, $.tup("IMAGE", "VIDEO"))) {
      u.in_image = $.iadd(u.in_image, n);
    } else {
      u.in_text = $.iadd(u.in_text, n);
    }
  }
  if (!$.t(meta.get("promptTokensDetails"))) {
    u.in_text = $.iadd(u.in_text, $.int(($.t($t3 = meta.get("promptTokenCount")) ? $t3 : 0)));
  }
  for (d of $.iter(($.t($t4 = meta.get("responseTokensDetails")) ? $t4 : []))) {
    n = $.int(($.t($t5 = d.get("tokenCount")) ? $t5 : 0));
    if ($.eq(d.get("modality"), "AUDIO")) {
      u.out_audio = $.iadd(u.out_audio, n);
    } else {
      u.out_text = $.iadd(u.out_text, n);
    }
  }
  if (!$.t(meta.get("responseTokensDetails"))) {
    u.out_text = $.iadd(u.out_text, $.int(($.t($t6 = meta.get("responseTokenCount")) ? $t6 : 0)));
  }
  u.out_text = $.iadd(u.out_text, $.int(($.t($t7 = meta.get("thoughtsTokenCount")) ? $t7 : 0)));
  return u;
}
const $default1_base_url = DEFAULT_BASE_URL;
GeminiLiveBackend = $.cls(class GeminiLiveBackend extends $.PyObject {
  __init__(...$args) {
    let [model, api_key, base_url, silence_ms, proactive_video, thinking_level, media_resolution] = $.params($args, ["model"], false, ["api_key", "base_url", "silence_ms", "proactive_video", "thinking_level", "media_resolution"], false);
    if (model === undefined) model = "gemini-4-live";
    if (base_url === undefined) base_url = $default1_base_url;
    if (silence_ms === undefined) silence_ms = 300;
    if (proactive_video === undefined) proactive_video = false;
    if (thinking_level === undefined) thinking_level = null;
    if (media_resolution === undefined) media_resolution = "MEDIA_RESOLUTION_LOW";
    const self = this;
    if (!$.t(api_key)) {
      throw ProviderError("no Gemini API key (set GEMINI_API_KEY)");
    }
    self.model = $m.removeprefix(model, "models/");
    self.name = ("gemini-live:" + $.fmt(self.model));
    self._key = api_key;
    self.base_url = base_url;
    self.config = LiveSessionConfig($.kw({ input_audio_transcription: true, silence_duration_ms: silence_ms, proactive_video, thinking_level, media_resolution, max_reconnects: 1000000 }));
    self.session = null;
    self.frames_sent = 0;
  }
  *connect(system, tools) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [system, tools] = $.bindKw(arguments, ["system", "tools"]);
    const self = this;
    self.session = GeminiLiveSession($.kw({ model: self.model, api_key: self._key, base_url: $.attr(self, "base_url"), config: self.config, system_instruction: system, tools }));
    yield* self.session.connect();
  }
  get reconnects() {
    const self = this;
    return ($.t(self.session) ? self.session.state.reconnect_count : 0);
  }
  get idle_s() {
    const self = this;
    let s;
    s = self.session;
    if (((s == null) || (s.last_send_at == null))) {
      return 0.0;
    }
    return $.sub(s._clock(), s.last_send_at);
  }
  *send_audio(pcm, rate) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, rate] = $.bindKw(arguments, ["pcm", "rate"]);
    const self = this;
    let chunk;
    chunk = resample_pcm16(pcm, rate, self.audio_rate);
    yield* self.session.send_audio(chunk, $.kw({ sample_rate: self.audio_rate }));
  }
  *send_frame(frame, note) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame, note] = $.bindKw(arguments, ["frame", "note"]);
    if (note === undefined) note = "";
    const self = this;
    let ok;
    ok = (yield* self.session.send_frame(frame, $.kw({ wait: false })));
    if ($.t(ok)) {
      self.frames_sent = self.frames_sent + 1;
    }
    return ok;
  }
  *send_text(text) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
    const self = this;
    yield* self.session.send_text(text);
  }
  *send_tool_result(call_id, name, result) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [call_id, name, result] = $.bindKw(arguments, ["call_id", "name", "result"]);
    const self = this;
    yield* self.session.send_tool_response([$.dictOf(["id", call_id], ["name", name], ["response", result])]);
  }
  events() {
    return $aio.agen((function* () {
      const self = this;
      let s, heard, last, msg, exc, err, call, fc, cancel, ids, va, sc, tx, piece, interrupted, turn, part, inline, out, meta, $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8, $t9, $t10;
      s = self.session;
      $t1 = "";
      heard = $t1;
      last = $t1;
      while (true) {
        try {
          msg = (yield* s.recv_message());
        } catch ($e2) {
          const $e = $.exc($e2);
          if ($.isinstance($e, ProviderError)) {
            exc = $e;
            yield $aio.item(LiveEvent("error", $.kw({ text: $.str(exc) })));
            yield $aio.item(LiveEvent("closed"));
            return null;
          } else {
            throw $e2;
          }
        }
        if ($.in_("error", msg)) {
          err = $.getitem(msg, "error");
          yield $aio.item(LiveEvent("error", $.kw({ text: redact(stream_error_text(err), $.tup(self._key)) })));
          continue;
        }
        call = msg.get("toolCall");
        if ($.isinstance(call, $.dict)) {
          for (fc of $.iter(($.t($t3 = call.get("functionCalls")) ? $t3 : []))) {
            yield $aio.item(LiveEvent("tool_call", $.kw({ call_id: $.str(fc.get("id", "")), name: fc.get("name", ""), args: ($.t($t4 = fc.get("args")) ? $t4 : $.dictOf()) })));
          }
        }
        cancel = ($.t($t5 = msg.get("toolCallCancellation")) ? $t5 : msg.get("tool_call_cancellation"));
        if ($.isinstance(cancel, $.dict)) {
          ids = (() => { const $r = []; for (const i of $.iter(($.t($t6 = cancel.get("ids")) ? $t6 : []))) { $r.push($.str(i)); } return $r; })();
          if ($.t(ids)) {
            yield $aio.item(LiveEvent("tool_cancel", $.kw({ args: $.dictOf(["ids", ids]) })));
          }
        }
        va = msg.get("voiceActivity");
        if ($.isinstance(va, $.dict)) {
          if ($.eq(va.get("type"), "ACTIVITY_START")) {
            $t7 = "";
            heard = $t7;
            last = $t7;
          }
          yield $aio.item(LiveEvent("activity", $.kw({ active: $.eq(va.get("type"), "ACTIVITY_START") })));
        }
        sc = msg.get("serverContent");
        if ($.isinstance(sc, $.dict)) {
          tx = sc.get("inputTranscription");
          if ($.isinstance(tx, $.dict)) {
            piece = ($.t($t8 = tx.get("text")) ? $t8 : "");
            heard = $.iadd(heard, piece);
            last = ($.t($m.strip(piece)) ? piece : last);
            if ($.t(tx.get("finished"))) {
              if ($.t(heard)) {
                yield $aio.item(LiveEvent("transcript_in", $.kw({ text: heard, final: true, args: $.dictOf(["last", last]) })));
              }
              $t9 = "";
              heard = $t9;
              last = $t9;
            } else if ($.t(piece)) {
              yield $aio.item(LiveEvent("transcript_in", $.kw({ text: piece })));
            }
          }
          interrupted = $.bool(sc.get("interrupted"));
          if ($.t(interrupted)) {
            yield $aio.item(LiveEvent("interrupted"));
          }
          turn = sc.get("modelTurn");
          if ($.isinstance(turn, $.dict)) {
            for (part of $.iter(($.t($t10 = turn.get("parts")) ? $t10 : []))) {
              if ((!$.isinstance(part, $.dict) || $.t(part.get("thought")))) {
                continue;
              }
              inline = part.get("inlineData");
              if (($.isinstance(inline, $.dict) && $.t(inline.get("data")))) {
                yield $aio.item(LiveEvent("audio_out", $.kw({ audio: base64.b64decode($.getitem(inline, "data")) })));
              }
              if (($.t(part.get("text")) && !$.t(interrupted))) {
                yield $aio.item(LiveEvent("transcript_out", $.kw({ text: $.getitem(part, "text") })));
              }
            }
          }
          out = sc.get("outputTranscription");
          if (($.isinstance(out, $.dict) && $.t(out.get("text")) && !$.t(interrupted))) {
            yield $aio.item(LiveEvent("transcript_out", $.kw({ text: $.getitem(out, "text") })));
          }
          if (($.t(sc.get("turnComplete")) && !$.eq(sc.get("interactionStatus"), "IN_PROGRESS"))) {
            yield $aio.item(LiveEvent("turn_complete"));
          }
        }
        meta = msg.get("usageMetadata");
        if ($.isinstance(meta, $.dict)) {
          yield $aio.item(LiveEvent("usage", $.kw({ usage: usage_from(meta) })));
        }
      }
    }).call(this));
  }
  *close() {
    const self = this;
    if ((self.session != null)) {
      yield* $.close(self.session);
    }
  }
});
$.classattr(GeminiLiveBackend, "max_fps", 1.0);
$.classattr(GeminiLiveBackend, "burst_fps", 1.0);
$.classattr(GeminiLiveBackend, "audio_rate", 16000);
$.classattr(GeminiLiveBackend, "prefers_crops", false);
GeminiLiveBackend.__module__ = "freefall.live.gemini";
GeminiLiveBackend.__params__ = ["model", "api_key", "base_url", "silence_ms", "proactive_video", "thinking_level", "media_resolution"];
export function create(...$args) {
  let [model, config, kw] = $.params($args, ["model", "config"], false, [], true);
  let $t1, $t2;
  return GeminiLiveBackend(($.t($t1 = model) ? $t1 : "gemini-live-1"), $.kw({ api_key: config.api_key("gemini"), base_url: ($.t($t2 = config.base_url("gemini")) ? $t2 : DEFAULT_BASE_URL), ...$.obj(kw) }));
}
export const $set = (name, value) => {
  switch (name) {
    case "usage_from": usage_from = value; break;
    case "create": create = value; break;
    case "GeminiLiveBackend": GeminiLiveBackend = value; break;
    default: throw new $.AttributeError(name);
  }
};
