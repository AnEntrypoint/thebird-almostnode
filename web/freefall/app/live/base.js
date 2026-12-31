import * as $ from "../../py/rt.js";
import * as array from "../../py/array.js";
import { Protocol } from "../../py/typing.js";
export const __name__ = "freefall.live.base";
export let PRICES, PER_MINUTE, DECISIONS_PER_M_INPUT, STT_PER_MIN, Usage, LiveEvent, LiveBackend;
PRICES = $.dictOf(["gemini-live-1", $.dict($.kw({ in_text: 0.75, in_audio: 3.0, in_image: 1.0, out_text: 4.5, out_audio: 12.0 }))], ["gemini-4-live", $.dict($.kw({ in_text: 0.75, in_audio: 3.0, in_image: 1.0, out_text: 4.5, out_audio: 12.0 }))], ["gemini-live-duplex-1", $.dict($.kw({ in_text: 1.5, in_audio: 0, in_image: 0, out_text: 7.5, out_audio: 0 }))], ["gpt-realtime-2.1", $.dict($.kw({ in_text: 4.0, in_audio: 32.0, in_image: 5.0, out_text: 24.0, out_audio: 64.0 }))], ["gpt-realtime-2.1-mini", $.dict($.kw({ in_text: 0.6, in_audio: 10.0, in_image: 0.8, out_text: 2.4, out_audio: 20.0 }))], ["qwen3.8-omni-flash-realtime", $.dict($.kw({ in_text: 0.23, in_audio: 0.93, in_image: 0.23, out_text: 0.7, out_audio: 1.87 }))], ["gemini-3.5-flash-lite", $.dict($.kw({ in_text: 0.3, in_audio: 0.3, in_image: 0.3, out_text: 2.5, out_audio: 2.5 }))], ["gemini-3.1-flash-lite", $.dict($.kw({ in_text: 0.25, in_audio: 0.5, in_image: 0.25, out_text: 1.5, out_audio: 1.5 }))], ["gpt-6-luna", $.dict($.kw({ in_text: 0.1, in_audio: 0.1, in_image: 0.1, out_text: 0.5, out_audio: 0.5 }))]);
PER_MINUTE = $.dictOf(["gemini-live-duplex-1", 0.105]);
DECISIONS_PER_M_INPUT = 0.1;
STT_PER_MIN = $.dictOf(["gpt-4o-mini-transcribe", 0.003], ["gpt-4o-transcribe", 0.006]);
Usage = $.cls(class Usage extends $.PyObject {
  add(other) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [other] = $.bindKw(arguments, ["other"]);
    const self = this;
    let k;
    for (k of $.iter(self.__dataclass_fields__)) {
      $.setattr(self, k, $.add($.getattr(self, k), $.getattr(other, k)));
    }
  }
  cost(model) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model] = $.bindKw(arguments, ["model"]);
    const self = this;
    let p;
    p = PRICES.get(model);
    if ((p == null)) {
      return 0.0;
    }
    return $.truediv($.sum((function* ($first) { for (const k of $.iter($first)) { yield $.mul($.getattr(self, k), $.getitem(p, k)); } })($.iter(p))), 1000000.0);
  }
  total() {
    const self = this;
    return $.sum((function* ($first) { for (const k of $.iter($first)) { yield $.getattr(self, k); } })($.iter(self.__dataclass_fields__)));
  }
});
$.dataclass(Usage, [["in_text", 0], ["in_audio", 0], ["in_image", 0], ["out_text", 0], ["out_audio", 0]], {});
Usage.__module__ = "freefall.live.base";
LiveEvent = $.cls(class LiveEvent extends $.PyObject {
});
$.dataclass(LiveEvent, [["kind"], ["text", ""], ["final", false], ["call_id", ""], ["name", ""], ["args", null, () => $.call($.dict)], ["audio", $.bytesLit("")], ["active", false], ["usage", null]], {});
LiveEvent.__module__ = "freefall.live.base";
LiveBackend = $.cls(class LiveBackend extends $.PyObject {
  *connect(system, tools) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [system, tools] = $.bindKw(arguments, ["system", "tools"]);
    const self = this;
  }
  *send_audio(pcm, rate) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, rate] = $.bindKw(arguments, ["pcm", "rate"]);
    const self = this;
  }
  *send_frame(frame, note) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame, note] = $.bindKw(arguments, ["frame", "note"]);
    if (note === undefined) note = "";
    const self = this;
  }
  *send_text(text) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
    const self = this;
  }
  *send_tool_result(call_id, name, result) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [call_id, name, result] = $.bindKw(arguments, ["call_id", "name", "result"]);
    const self = this;
  }
  events() {
    const self = this;
  }
  *close() {
    const self = this;
  }
});
LiveBackend.__module__ = "freefall.live.base";
export function resample_pcm16(pcm, src, dst) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, src, dst] = $.bindKw(arguments, ["pcm", "src", "dst"]);
  let a, n, m, out, ratio, i, x, j, f, s0, s1;
  if (($.eq(src, dst) || !$.t(pcm))) {
    return pcm;
  }
  a = array.array("h");
  a.frombytes($.slice(pcm, null, $.mul($.floordiv($.len(pcm), 2), 2)));
  n = $.len(a);
  m = $.max(1, $.int($.truediv($.mul(n, dst), src)));
  out = array.array("h", $.bytes($.mul(2, m)));
  ratio = $.truediv(src, dst);
  for (i of $.iter($.range(m))) {
    x = $.mul(i, ratio);
    j = $.int(x);
    f = $.sub(x, j);
    s0 = ($.lt(j, n) ? $.getitem(a, j) : $.getitem(a, -1));
    s1 = ($.lt($.add(j, 1), n) ? $.getitem(a, $.add(j, 1)) : s0);
    $.setitem(out, i, $.int($.add(s0, $.mul($.sub(s1, s0), f))));
  }
  return out.tobytes();
}
export const $set = (name, value) => {
  switch (name) {
    case "resample_pcm16": resample_pcm16 = value; break;
    case "PRICES": PRICES = value; break;
    case "PER_MINUTE": PER_MINUTE = value; break;
    case "DECISIONS_PER_M_INPUT": DECISIONS_PER_M_INPUT = value; break;
    case "STT_PER_MIN": STT_PER_MIN = value; break;
    case "Usage": Usage = value; break;
    case "LiveEvent": LiveEvent = value; break;
    case "LiveBackend": LiveBackend = value; break;
    default: throw new $.AttributeError(name);
  }
};
