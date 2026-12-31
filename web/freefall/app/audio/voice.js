import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as $aio from "../../py/asyncio.js";
import * as asyncio from "../../py/asyncio.js";
import * as re from "../../py/re.js";
import * as time from "../../py/time.js";
import * as dq from "../decide/base.js";
import * as httpx from "../../py/httpx.js";
import { number as decision_number } from "../decide/structured.js";
import { EarlyTranscriber } from "./early.js";
import { clean_transcript } from "./utterance.js";
import { EnergyVAD } from "./vad.js";
export const __name__ = "freefall.audio.voice";
export let INTENT_COMPLETE, VoiceEvent, TranscriptionFailed, VoiceDecisionFailed, KEEP_AFTER_REQUEST, CONTINUE_KEEP_FROM, KEEP_WORD_KEEP_FROM, CONTINUE_SAMPLES, CONTINUES_REQUEST, VoicePipeline;
INTENT_COMPLETE = dq.Question($.kw({ name: "intent_complete", kind: "predicate", instructions: "This is a partial live transcript; the speaker may still be talking. Does it already contain a complete, actionable request (what to do and on what), so an assistant could start acting now without waiting for the rest?" }));
VoiceEvent = $.cls(class VoiceEvent extends $.PyObject {
});
$.dataclass(VoiceEvent, [["kind"], ["text"], ["t"], ["probability", null], ["stt_ms", 0.0], ["decide_ms", 0.0]], {"floats": ["t", "probability", "stt_ms", "decide_ms"]});
VoiceEvent.__module__ = "freefall.audio.voice";
TranscriptionFailed = $.cls(class TranscriptionFailed extends $.RuntimeError {
});
TranscriptionFailed.__module__ = "freefall.audio.voice";
VoiceDecisionFailed = $.cls(class VoiceDecisionFailed extends $.RuntimeError {
});
VoiceDecisionFailed.__module__ = "freefall.audio.voice";
export function stt_failure_reason(exc) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [exc] = $.bindKw(arguments, ["exc"]);
  let text, m;
  if ($.isinstance(exc, httpx.TimeoutException)) {
    return "timed out";
  }
  if ($.isinstance(exc, httpx.ConnectError)) {
    return "no server answered";
  }
  if ($.isinstance(exc, httpx.TransportError)) {
    return "network error";
  }
  text = $.str(exc);
  if ($.t((m = re.search("\\bHTTP (\\d{3})\\b", text)))) {
    return ("HTTP " + $.fmt(m.group(1)));
  }
  if ($.in_("no API key", text)) {
    return "no API key";
  }
  return $.type(exc).__name__;
}
KEEP_AFTER_REQUEST = re.compile("(?i)^\\W*(no|nope|not that|not this|the other|the second|wait|actually|then|and then|non|pas (ça|ca|celui|celle|cela)|l'autre|l’autre|le deuxième|la deuxième|le second|la seconde|attends|en fait|puis|et puis|ensuite)\\b");
CONTINUE_KEEP_FROM = 0.3;
KEEP_WORD_KEEP_FROM = 0.1;
CONTINUE_SAMPLES = 2;
CONTINUES_REQUEST = dq.Question($.kw({ name: "continues_request", kind: "predicate", instructions: "The user just said a request to the computer assistant. After a pause, more speech was heard. Is that speech the same user continuing, completing or correcting their request to the computer (as opposed to another person, a TV, a phone call, or the user now talking to someone else)?" }));
VoicePipeline = $.cls(class VoicePipeline extends $.PyObject {
  *_addressed(text, partial) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, partial] = $.bindKw(arguments, ["text", "partial"]);
    if (partial === undefined) partial = false;
    const self = this;
    let questions;
    if ((self.decider == null)) {
      return $.tup(1.0, 0.0);
    }
    questions = [dq.addressed_to_agent()];
    if ($.t(partial)) {
      $m.append(questions, INTENT_COMPLETE);
    }
    return (yield* self._ask(questions, text));
  }
  *_continues(request, added) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [request, added] = $.bindKw(arguments, ["request", "added"]);
    const self = this;
    let text, answers, ps;
    if ((self.decider == null)) {
      return $.tup(1.0, 0.0);
    }
    text = ("Request: " + $.fmt(request) + "\nHeard after a pause: " + $.fmt(added));
    answers = (yield* asyncio.gather(...$.spread((function* ($first) { for (const _ of $.iter($first)) { yield self._ask([CONTINUES_REQUEST], text); } })($.iter($.range(CONTINUE_SAMPLES))))));
    ps = (() => { const $r = []; for (const [p, _] of $.iter(answers)) { if (!(p != null)) continue; $r.push(p); } return $r; })();
    return $.tup(($.t(ps) ? $.max(ps) : null), $.max((function* ($first) { for (const [_, ms] of $.iter($first)) { yield ms; } })($.iter(answers))));
  }
  *_ask(questions, text) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [questions, text] = $.bindKw(arguments, ["questions", "text"]);
    const self = this;
    let expected, t0, answers, received, probability, $t1, $t2, $t3, $t4;
    expected = (() => { const $r = $.setOf(); for (const q of $.iter(questions)) { $r.add($.tup(q.name, q.kind)); } return $r; })();
    t0 = time.perf_counter();
    try {
      $t1 = asyncio.timeout(5.0);
      yield* $t1.__aenter__();
      $t2 = true;
      try {
        answers = (yield* self.decider.decide(questions, $.kw({ text })));
      } catch ($e3) {
        $t2 = false;
        if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
      } finally {
        if ($t2) yield* $t1.__aexit__(null, null, null);
      }
      received = (() => { const $r = $.setOf(); for (const a of $.iter(answers)) { $r.add($.tup(a.name, a.kind)); } return $r; })();
      probability = null;
      if (($.eq($.len(answers), $.len(expected)) && $.eq(received, expected))) {
        probability = $.min((function* ($first) { for (const a of $.iter($first)) { yield decision_number(a.probability); } })($.iter(answers)));
      }
    } catch ($e4) {
      const $e = $.exc($e4);
      if ($.isinstance($e, $.Exception)) {
        probability = null;
      } else {
        throw $e4;
      }
    }
    return $.tup(probability, $.mul($.sub(time.perf_counter(), t0), 1000));
  }
  *_emit(cb, text) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cb, text] = $.bindKw(arguments, ["cb", "text"]);
    const self = this;
    let r;
    if ((cb == null)) {
      return null;
    }
    r = cb(text);
    if ($.t(asyncio.iscoroutine(r))) {
      yield* r;
    }
  }
  *run(chunks) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [chunks] = $.bindKw(arguments, ["chunks"]);
    const self = this;
    let start, vad, last_partial, pending, pending_fired, accept_partials, early, partial, finish_utterance, pcm, rate, partial_due, fed, ev, $t1, $t2, $t3, $t4, $t5;
    start = time.monotonic();
    vad = null;
    last_partial = 0.0;
    self.had_final_decision_failure = false;
    self._fired = false;
    pending = null;
    pending_fired = false;
    accept_partials = false;
    early = null;
    partial = function* partial(pcm, rate, breaks) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, rate, breaks] = $.bindKw(arguments, ["pcm", "rate", "breaks"]);
      if (breaks === undefined) breaks = $.tup();
      let t0, text, stt_ms, ev, p, dms, $t1;
      t0 = time.perf_counter();
      try {
        text = clean_transcript((yield* self.stt.transcribe(pcm, rate)));
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, $.Exception)) {
          return null;
        } else {
          throw $e1;
        }
      }
      if (!$.t(accept_partials)) {
        return null;
      }
      stt_ms = $.mul($.sub(time.perf_counter(), t0), 1000);
      ev = VoiceEvent("partial", text, $.sub(time.monotonic(), start), $.kw({ stt_ms }));
      $m.append($.attr(self, "events"), ev);
      if (($.t(self._fired) || $.t(breaks) || $.lt($.len($m.split(text)), self.min_words_for_intent))) {
        return null;
      }
      [p, dms] = $.unpack((yield* self._addressed(text, $.kw({ partial: true }))), 2);
      if (($.t(accept_partials) && (p != null) && $.ge(p, self.act_threshold) && !$.t(self._fired))) {
        self._fired = true;
        [self._fired_bytes, self._fired_text] = $.unpack($.tup($.len(pcm), text), 2);
        pending_fired = true;
        $m.append($.attr(self, "events"), VoiceEvent("intent", text, $.sub(time.monotonic(), start), p, stt_ms, dms));
        yield* self._emit(self.on_intent, text);
      }
    };
    finish_utterance = function* finish_utterance(pcm, rate, breaks) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, rate, breaks] = $.bindKw(arguments, ["pcm", "rate", "breaks"]);
      if (breaks === undefined) breaks = $.tup();
      let current;
      accept_partials = false;
      if (((pending != null) && !$.t(pending_fired))) {
        if ($.t(pending.done())) {
          yield* pending;
        } else {
          pending.cancel();
          yield* asyncio.gather(pending, $.kw({ return_exceptions: true }));
        }
        pending = null;
      }
      [current, early] = $.unpack($.tup(early, null), 2);
      yield* self._final(pcm, rate, start, current, breaks);
      self._fired = false;
    };
    try {
      $t1 = $aio.aiter(chunks);
      while (true) {
        $t2 = yield* $aio.anext($t1);
        if ($t2.done) break;
        [pcm, rate] = $t2.value;
        if ((vad == null)) {
          vad = EnergyVAD($.kw({ rate, hangover_per_s_ms: self.hangover_per_s_ms, max_hangover_ms: self.max_hangover_ms }));
        }
        partial_due = ($.t($t5 = accept_partials) ? ($.t($t3 = ($.t($t4 = (pending == null)) ? $t4 : pending.done())) ? $.ge($.sub(time.monotonic(), last_partial), self.partial_every_s) : $t3) : $t5);
        fed = false;
        for (ev of $.iter(vad.feed(pcm, $.kw({ emit_speech: partial_due })))) {
          if ($.eq(ev.kind, "start")) {
            if ($.t(self.early)) {
              early = EarlyTranscriber(self.stt, rate, $.kw({ noise_db: vad.noise_db, room_lead_ms: self.early_room_lead_ms }));
            }
            fed = true;
            accept_partials = true;
            last_partial = time.monotonic();
            self._fired = false;
          } else if ($.eq(ev.kind, "speech")) {
            if (((early != null) && !$.t(fed))) {
              early.feed(pcm, ev.pcm);
              fed = true;
            }
            last_partial = time.monotonic();
            pending_fired = false;
            pending = asyncio.create_task(partial(ev.pcm, rate, ev.breaks));
          } else if ($.eq(ev.kind, "end")) {
            if (((early != null) && !$.t(fed))) {
              early.feed(pcm, ev.pcm);
              fed = true;
            }
            yield* finish_utterance(ev.pcm, rate, ev.breaks);
          }
        }
        if (((early != null) && !$.t(fed))) {
          early.feed(pcm, $.attr(vad, "utterance"));
        }
      }
      if ((vad != null)) {
        for (ev of $.iter(vad.flush())) {
          yield* finish_utterance(ev.pcm, rate, ev.breaks);
        }
      }
      if ((pending != null)) {
        yield* pending;
      }
      return $.attr(self, "events");
    } finally {
      accept_partials = false;
      if ((pending != null)) {
        pending.cancel();
        yield* asyncio.gather(pending, $.kw({ return_exceptions: true }));
      }
      if ((early != null)) {
        early.cancel();
      }
    }
  }
  *_addressed_segments(pcm, rate, breaks, fired) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, rate, breaks, fired] = $.bindKw(arguments, ["pcm", "rate", "breaks", "fired"]);
    const self = this;
    let cuts, segments, first_added, texts, head, before, judge, t0, answers, decide_ms, kept, failed, text, alone, cont, p, $t1, $t2, $t3;
    cuts = [0, ...$.spread(breaks), $.len(pcm)];
    segments = (() => { const $r = []; for (const [a, b] of $.iter($.zip(cuts, $.slice(cuts, 1)))) { if (!$.gt(b, a)) continue; $r.push($.slice(pcm, a, b)); } return $r; })();
    first_added = 0;
    if ($.t(fired)) {
      first_added = $.add(1, $.sum((function* ($first) { for (const b of $.iter($first)) { if (!$.lt(b, self._fired_bytes)) continue; yield 1; } })($.iter(breaks))));
      segments = [$m.join($.bytesLit(""), $.slice(segments, null, first_added)), ...$.spread($.slice(segments, first_added))];
    }
    texts = (yield* (function* () { const $r = []; for (const t of $.iter((yield* asyncio.gather(...$.spread((function* ($first) { for (const s of $.iter($first)) { yield self.stt.transcribe(s, rate); } })($.iter(segments))))))) { $r.push(clean_transcript(t)); } return $r; }).call(this));
    head = null;
    if ($.t(fired)) {
      head = ($.t($t1 = $m.pop(texts, 0)) ? $t1 : self._fired_text);
    }
    texts = (() => { const $r = []; for (const t of $.iter(texts)) { if (!$.t(t)) continue; $r.push(t); } return $r; })();
    before = ($.t(head) ? [head] : []);
    judge = function* judge(i, text) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [i, text] = $.bindKw(arguments, ["i", "text"]);
      let alone, cont, earlier, task, $t1;
      $t1 = null;
      alone = $t1;
      cont = $t1;
      earlier = $.add(before, $.slice(texts, null, i));
      try {
        if ((!$.t(earlier) || !$.t(fired))) {
          alone = asyncio.create_task(self._addressed(text));
        }
        if ($.t(earlier)) {
          cont = asyncio.create_task(self._continues($m.join(" ", earlier), text));
        }
        return $.tup(($.t(alone) ? (yield* alone) : null), ($.t(cont) ? (yield* cont) : null));
      } finally {
        for (task of $.iter($.tup(alone, cont))) {
          if (((task != null) && !$.t(task.done()))) {
            task.cancel();
          }
        }
      }
    };
    t0 = time.perf_counter();
    answers = (yield* asyncio.gather(...$.spread((function* ($first) { for (const [i, t] of $.iter($first)) { yield judge(i, t); } })($.iter($.enumerate(texts))))));
    decide_ms = $.mul($.sub(time.perf_counter(), t0), 1000);
    [kept, failed] = $.unpack($.tup($.list(before), false), 2);
    for ([text, [alone, cont]] of $.iter($.zip(texts, answers))) {
      if (!$.t(kept)) {
        p = $.getitem(alone, 0);
        if ((p == null)) {
          $t2 = true;
          failed = $t2;
          self.had_final_decision_failure = $t2;
        } else if ($.ge(p, 0.5)) {
          $m.append(kept, text);
        }
      } else if (($.getitem(cont, 0) == null)) {
        $t3 = true;
        failed = $t3;
        self.had_final_decision_failure = $t3;
        $m.append(kept, text);
      } else if ($.ge($.getitem(cont, 0), ($.t(KEEP_AFTER_REQUEST.match(text)) ? KEEP_WORD_KEEP_FROM : CONTINUE_KEEP_FROM))) {
        $m.append(kept, text);
      }
    }
    if ($.gt($.len(kept), 1)) {
      self.joined = $.tup($.getitem(kept, 0), $m.join(" ", $.slice(kept, 1)));
    }
    return $.tup($m.join(" ", kept), decide_ms, failed);
  }
  *_final(pcm, rate, start, early, breaks) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, rate, start, early, breaks] = $.bindKw(arguments, ["pcm", "rate", "start", "early", "breaks"]);
    if (early === undefined) early = null;
    if (breaks === undefined) breaks = $.tup();
    const self = this;
    let t0, fired, text, stt_ms, segments, p, dms, judged, exc, reason, kept, segment_ms, failed, kind, $t1, $t2;
    t0 = time.perf_counter();
    fired = self._fired;
    self.joined = null;
    breaks = ((self.decider != null) ? $.tuple((function* ($first) { for (const b of $.iter($first)) { if (!(!$.t(fired) || $.ge(b, self._fired_bytes))) continue; yield b; } })($.iter(breaks))) : $.tup());
    try {
      text = ((early != null) ? (yield* early.take()) : null);
      if ((text == null)) {
        text = (yield* self.stt.transcribe(pcm, rate));
      }
      text = clean_transcript(text);
      stt_ms = $.mul($.sub(time.perf_counter(), t0), 1000);
      if (!$.t(text)) {
        return null;
      }
      segments = ($.t(breaks) ? asyncio.create_task(self._addressed_segments(pcm, rate, breaks, fired)) : null);
      try {
        [p, dms] = $.unpack(($.t(fired) ? $.tup(1.0, 0.0) : (yield* self._addressed(text))), 2);
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, $.BaseException)) {
          if ((segments != null)) {
            segments.cancel();
          }
          throw $e;
        } else {
          throw $e1;
        }
      }
      judged = null;
      if ((segments != null)) {
        if (((p != null) && $.ge(p, 0.5))) {
          judged = (yield* segments);
        } else {
          segments.cancel();
          yield* asyncio.gather(segments, $.kw({ return_exceptions: true }));
        }
      }
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, $.Exception)) {
        exc = $e;
        reason = stt_failure_reason(exc);
        $m.append(self.stt_failures, reason);
        $m.append($.attr(self, "events"), VoiceEvent("stt_error", reason, $.sub(time.monotonic(), start)));
        return null;
      } else {
        throw $e2;
      }
    }
    if ((judged != null)) {
      [kept, segment_ms, failed] = $.unpack(judged, 3);
      dms = $.iadd(dms, segment_ms);
      if ($.t(kept)) {
        [text, p] = $.unpack($.tup(kept, 1.0), 2);
      } else {
        p = ($.t(failed) ? null : 0.0);
      }
    }
    if ((p == null)) {
      self.had_final_decision_failure = true;
    }
    kind = (((p != null) && $.ge(p, 0.5)) ? "final" : "ignored");
    $m.append($.attr(self, "events"), VoiceEvent(kind, text, $.sub(time.monotonic(), start), p, stt_ms, dms));
    if ($.eq(kind, "final")) {
      if (!$.t(self._fired)) {
        self._fired = true;
        yield* self._emit(self.on_intent, text);
      }
      yield* self._emit(self.on_final, text);
    }
  }
});
$.dataclass(VoicePipeline, [["stt"], ["decider"], ["partial_every_s", 1.0], ["act_threshold", 0.7], ["min_words_for_intent", 4], ["early", false], ["hangover_per_s_ms", 800.0], ["max_hangover_ms", 2500], ["early_room_lead_ms", 0], ["events", null, () => $.call($.list)], ["stt_failures", null, () => $.call($.list)], ["had_final_decision_failure", false, null, { init: false }], ["joined", null, null, { init: false }], ["on_intent", null], ["on_final", null]], {"floats": ["partial_every_s", "act_threshold", "hangover_per_s_ms"]});
VoicePipeline.__module__ = "freefall.audio.voice";
export const $set = (name, value) => {
  switch (name) {
    case "stt_failure_reason": stt_failure_reason = value; break;
    case "INTENT_COMPLETE": INTENT_COMPLETE = value; break;
    case "VoiceEvent": VoiceEvent = value; break;
    case "TranscriptionFailed": TranscriptionFailed = value; break;
    case "VoiceDecisionFailed": VoiceDecisionFailed = value; break;
    case "KEEP_AFTER_REQUEST": KEEP_AFTER_REQUEST = value; break;
    case "CONTINUE_KEEP_FROM": CONTINUE_KEEP_FROM = value; break;
    case "KEEP_WORD_KEEP_FROM": KEEP_WORD_KEEP_FROM = value; break;
    case "CONTINUE_SAMPLES": CONTINUE_SAMPLES = value; break;
    case "CONTINUES_REQUEST": CONTINUES_REQUEST = value; break;
    case "VoicePipeline": VoicePipeline = value; break;
    default: throw new $.AttributeError(name);
  }
};
