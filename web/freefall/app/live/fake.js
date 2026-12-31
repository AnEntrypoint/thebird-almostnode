import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as $aio from "../../py/asyncio.js";
import * as asyncio from "../../py/asyncio.js";
import { voiced } from "./agent.js";
import { LiveEvent, Usage } from "./base.js";
export const __name__ = "freefall.live.fake";
export let FIXTURE_SCRIPT, FakeLiveBackend;
FIXTURE_SCRIPT = [[$.tup("act", $.dictOf(["lines", ["click @\"search field\"", "type \"Jev\"", "press enter"]]))], [$.tup("act", $.dictOf(["lines", ["click @\"second result\""]])), $.tup("check", $.dictOf(["question", "Is the second result opened?"]))]];
FakeLiveBackend = $.cls(class FakeLiveBackend extends $.PyObject {
  __init__(...$args) {
    let [model, script, silence_ms, think_s] = $.params($args, ["model"], false, ["script", "silence_ms", "think_s"], false);
    if (model === undefined) model = "fixture";
    if (script === undefined) script = null;
    if (silence_ms === undefined) silence_ms = 300;
    if (think_s === undefined) think_s = 0.0;
    const self = this;
    let $t1;
    self.model = ($.t($t1 = model) ? $t1 : "fixture");
    self.name = ("fake:" + $.fmt(self.model));
    self.script = $.list(((script != null) ? script : FIXTURE_SCRIPT));
    self.silence_s = $.truediv(silence_ms, 1000);
    self.think_s = think_s;
    self.q = asyncio.Queue();
    self.frames_sent = 0;
    self.reconnects = 0;
    self.results = [];
    self.system = "";
    self.tools = [];
    self._speaking = false;
    self._quiet_s = 0.0;
    self._utterance = 0;
    self._calls = 0;
  }
  *connect(system, tools) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [system, tools] = $.bindKw(arguments, ["system", "tools"]);
    const self = this;
    self.system = system;
    self.tools = (() => { const $r = []; for (const t of $.iter(tools)) { $r.push(t.name); } return $r; })();
  }
  *send_audio(pcm, rate) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, rate] = $.bindKw(arguments, ["pcm", "rate"]);
    const self = this;
    let dur;
    dur = $.truediv($.truediv($.len(pcm), 2), rate);
    if ($.t(voiced(pcm))) {
      if (!$.t(self._speaking)) {
        self._speaking = true;
        yield* self.q.put(LiveEvent("activity", $.kw({ active: true })));
      }
      self._quiet_s = 0.0;
      return null;
    }
    if (!$.t(self._speaking)) {
      return null;
    }
    self._quiet_s = $.iadd(self._quiet_s, dur);
    if ($.ge(self._quiet_s, self.silence_s)) {
      self._speaking = false;
      yield* self.q.put(LiveEvent("activity", $.kw({ active: false })));
      yield* self.q.put(LiveEvent("transcript_in", $.kw({ text: ("(utterance " + $.fmt($.add(self._utterance, 1)) + ")"), final: true })));
      if ($.lt(self._utterance, $.len(self.script))) {
        asyncio.get_running_loop().create_task(self._respond($.getitem(self.script, self._utterance)));
      }
      self._utterance = self._utterance + 1;
    }
  }
  *_respond(calls) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [calls] = $.bindKw(arguments, ["calls"]);
    const self = this;
    let name, args;
    if ($.t(self.think_s)) {
      yield* asyncio.sleep(self.think_s);
    }
    for ([name, args] of $.iter(calls)) {
      self._calls = self._calls + 1;
      yield* self.q.put(LiveEvent("tool_call", $.kw({ call_id: ("call_" + $.fmt(self._calls)), name, args: $.dict(args) })));
    }
    yield* self.q.put(LiveEvent("turn_complete"));
  }
  *send_frame(frame, note) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame, note] = $.bindKw(arguments, ["frame", "note"]);
    if (note === undefined) note = "";
    const self = this;
    self.frames_sent = self.frames_sent + 1;
    return true;
  }
  *send_text(text) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
    const self = this;
    yield* self.q.put(LiveEvent("transcript_out", $.kw({ text: "ok" })));
    yield* self.q.put(LiveEvent("turn_complete"));
  }
  *send_tool_result(call_id, name, result) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [call_id, name, result] = $.bindKw(arguments, ["call_id", "name", "result"]);
    const self = this;
    $m.append(self.results, $.tup(name, result));
    yield* self.q.put(LiveEvent("usage", $.kw({ usage: Usage() })));
  }
  events() {
    return $aio.agen((function* () {
      const self = this;
      let ev;
      while (true) {
        ev = (yield* self.q.get());
        yield $aio.item(ev);
        if ($.eq(ev.kind, "closed")) {
          return null;
        }
      }
    }).call(this));
  }
  *close() {
    const self = this;
    yield* self.q.put(LiveEvent("closed"));
  }
});
$.classattr(FakeLiveBackend, "max_fps", 1.0);
$.classattr(FakeLiveBackend, "burst_fps", 2.5);
$.classattr(FakeLiveBackend, "audio_rate", 24000);
$.classattr(FakeLiveBackend, "prefers_crops", false);
FakeLiveBackend.__module__ = "freefall.live.fake";
FakeLiveBackend.__params__ = ["model", "script", "silence_ms", "think_s"];
export function create(...$args) {
  let [model, config, silence_ms, kw] = $.params($args, ["model", "config", "silence_ms"], false, [], true);
  if (silence_ms === undefined) silence_ms = 300;
  let $t1;
  return FakeLiveBackend(($.t($t1 = model) ? $t1 : "fixture"), $.kw({ silence_ms, ...$.obj(kw) }));
}
export const $set = (name, value) => {
  switch (name) {
    case "create": create = value; break;
    case "FIXTURE_SCRIPT": FIXTURE_SCRIPT = value; break;
    case "FakeLiveBackend": FakeLiveBackend = value; break;
    default: throw new $.AttributeError(name);
  }
};
