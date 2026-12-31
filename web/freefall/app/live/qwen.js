import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as base64 from "../../py/base64.js";
import { OpenAIRealtimeBackend } from "./openai.js";
export const __name__ = "freefall.live.qwen";
export let DEFAULT_BASE_URL, QwenOmniBackend;
DEFAULT_BASE_URL = "https://dashscope-intl.aliyuncs.com/api-ws/v1";
QwenOmniBackend = $.cls(class QwenOmniBackend extends OpenAIRealtimeBackend {
  url() {
    const self = this;
    return $.add($m.replace($.attr(self, "base_url"), "https://", "wss://", 1), ("/realtime?model=" + $.fmt(self.model)));
  }
  session_update(system, tools) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [system, tools] = $.bindKw(arguments, ["system", "tools"]);
    const self = this;
    let session;
    session = $.dictOf(["modalities", ($.t(self.speak) ? ["text", "audio"] : ["text"])], ["instructions", system], ["input_audio_format", "pcm16"], ["turn_detection", $.dictOf(["type", "server_vad"], ["silence_duration_ms", self.silence_ms])], ["input_audio_transcription", $.dictOf(["model", "gummy-realtime-v1"])]);
    if ($.t(tools)) {
      $.setitem(session, "tools", (() => { const $r = []; for (const t of $.iter(tools)) { $r.push($.dictOf(["type", "function"], ["name", t.name], ["description", t.description], ["parameters", t.parameters])); } return $r; })());
    }
    return $.dictOf(["type", "session.update"], ["session", session]);
  }
  *send_audio(pcm, rate) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, rate] = $.bindKw(arguments, ["pcm", "rate"]);
    const self = this;
    let resample_pcm16;
    resample_pcm16 = $.module("freefall.live.base").resample_pcm16;
    yield* self._send($.dictOf(["type", "input_audio_buffer.append"], ["audio", $m.decode(base64.b64encode(resample_pcm16(pcm, rate, 16000)))]));
  }
  *send_frame(frame, note) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame, note] = $.bindKw(arguments, ["frame", "note"]);
    if (note === undefined) note = "";
    const self = this;
    yield* self._send($.dictOf(["type", "input_image_buffer.append"], ["image", frame.b64()]));
    self.frames_sent = self.frames_sent + 1;
    return true;
  }
});
$.classattr(QwenOmniBackend, "max_fps", 1.0);
$.classattr(QwenOmniBackend, "audio_rate", 16000);
$.classattr(QwenOmniBackend, "prefers_crops", false);
$.classattr(QwenOmniBackend, "vendor", "qwen");
$.classattr(QwenOmniBackend, "function_call_event", "response.function_call_arguments.done");
QwenOmniBackend.__module__ = "freefall.live.qwen";
export function create(...$args) {
  let [model, config, kw] = $.params($args, ["model", "config"], false, [], true);
  let $t1, $t2;
  return QwenOmniBackend(($.t($t1 = model) ? $t1 : "qwen3.8-omni-flash-realtime"), $.kw({ api_key: config.api_key("dashscope"), base_url: ($.t($t2 = config.base_url("dashscope")) ? $t2 : DEFAULT_BASE_URL), ...$.obj(kw) }));
}
export const $set = (name, value) => {
  switch (name) {
    case "create": create = value; break;
    case "DEFAULT_BASE_URL": DEFAULT_BASE_URL = value; break;
    case "QwenOmniBackend": QwenOmniBackend = value; break;
    default: throw new $.AttributeError(name);
  }
};
