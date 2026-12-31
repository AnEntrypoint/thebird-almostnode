import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as asyncio from "../../py/asyncio.js";
import * as dq from "../decide/base.js";
import { suppress } from "../../py/contextlib.js";
import { Protocol } from "../../py/typing.js";
import { shows_after } from "../capture/ring.js";
export const __name__ = "freefall.brain.settle";
export let QUIET_S, OPEN_S, SETTLE_EXTRA_S, WAIT_THRESHOLD, UNSURE, CARET_PX, SPINNER_SHARE, SPINNER_REPEATS, BUSY_ROLES, STOP_POLL_S, WAIT_LINE_QUIET_S, QUESTIONS, Signals, View, WaitJudge, LocalJudge, DecisionJudge, Decision, StepPlan, EARLY_END_OK, MAX_EARLY_WAITS, StepWait, ActOrWait;
QUIET_S = 0.3;
OPEN_S = 0.35;
SETTLE_EXTRA_S = 1.0;
WAIT_THRESHOLD = 0.7;
UNSURE = 0.3;
CARET_PX = 4;
SPINNER_SHARE = 0.01;
SPINNER_REPEATS = 3;
BUSY_ROLES = $.setOf("AXBusyIndicator", "AXProgressIndicator", "progress bar", "progressbar", "busy");
STOP_POLL_S = 0.05;
WAIT_LINE_QUIET_S = 0.6;
QUESTIONS = $.tup("loading", "opening", "other_acting");
Signals = $.cls(class Signals extends $.PyObject {
  items() {
    const self = this;
    return (() => { const $r = []; for (const q of $.iter(QUESTIONS)) { $r.push($.tup(q, $.getattr(self, q))); } return $r; })();
  }
});
$.dataclass(Signals, [["loading", null], ["opening", null], ["other_acting", null], ["asks", 0], ["cost_s", 0.0]], {"floats": ["loading", "opening", "other_acting", "cost_s"]});
Signals.__module__ = "freefall.brain.settle";
View = $.cls(class View extends $.PyObject {
  newest() {
    const self = this;
    return ($.t(self.frames) ? $.getitem(self.frames, -1) : null);
  }
  after(f) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [f] = $.bindKw(arguments, ["f"]);
    const self = this;
    return shows_after(f, self.since, self.client_t);
  }
  churn_areas() {
    const self = this;
    return ((self.churn != null) ? self.churn : churn_areas(self.frames, self.since, self.client_t));
  }
  frame_before() {
    const self = this;
    let before;
    if ((self.before != null)) {
      return self.before;
    }
    before = (() => { const $r = []; for (const f of $.iter(self.frames)) { if (!!$.t(self.after(f))) continue; $r.push(f); } return $r; })();
    return ($.t(before) ? $.getitem(before, -1) : null);
  }
});
$.dataclass(View, [["since"], ["now"], ["frames"], ["table", null], ["other_acting", false], ["churn", null], ["before", null], ["deadline", null], ["client_t", null]], {"floats": ["since", "now", "deadline", "client_t"]});
View.__module__ = "freefall.brain.settle";
WaitJudge = $.cls(class WaitJudge extends $.PyObject {
  *look(view) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [view] = $.bindKw(arguments, ["view"]);
    const self = this;
  }
});
WaitJudge.__module__ = "freefall.brain.settle";
export function _rect(f) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [f] = $.bindKw(arguments, ["f"]);
  let r;
  r = f.meta.get("changed_rect");
  if (($.isinstance(r, $.list) && (!$.t(r) || ($.eq($.len(r), 4) && $.all((function* ($first) { for (const v of $.iter($first)) { yield $.isinstance(v, $.tup($.int, $.float)); } })($.iter(r))))))) {
    return r;
  }
  return null;
}
export function _inside(r, area, margin) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [r, area, margin] = $.bindKw(arguments, ["r", "area", "margin"]);
  if (margin === undefined) margin = 8;
  let x, y, w, h, ax, ay, aw, ah;
  [x, y, w, h] = $.unpack(r, 4);
  [ax, ay, aw, ah] = $.unpack(area, 4);
  return ($.ge(x, $.sub(ax, margin)) && $.ge(y, $.sub(ay, margin)) && $.le($.add(x, w), $.add($.add(ax, aw), margin)) && $.le($.add(y, h), $.add($.add(ay, ah), margin)));
}
export function _caret(r) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [r] = $.bindKw(arguments, ["r"]);
  return $.le($.min($.getitem(r, 2), $.getitem(r, 3)), CARET_PX);
}
export function churn_areas(frames, since, client_t) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frames, since, client_t] = $.bindKw(arguments, ["frames", "since", "client_t"]);
  if (client_t === undefined) client_t = null;
  let rects, r, $t1;
  rects = (() => { const $r = []; for (const f of $.iter(frames)) { if (!(!$.t(shows_after(f, since, client_t)) && $.t(f.changed) && $.t((r = _rect(f))) && !$.t(_caret(r)) && $.lt($.mul($.getitem(r, 2), $.getitem(r, 3)), $.mul($.mul(0.5, f.width), f.height)))) continue; $r.push(r); } return $r; })();
  return (() => { const $r = []; for (const [i, r] of $.iter($.enumerate(rects))) { if (!$.any((function* ($first) { for (const o of $.iter($first)) { yield ($.t($t1 = _inside(r, o)) ? $t1 : _inside(o, r)); } })($.iter($.slice(rects, null, i))))) continue; $r.push(r); } return $r; })();
}
export function real_changes(view) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [view] = $.bindKw(arguments, ["view"]);
  let churn, out, f, r;
  churn = view.churn_areas();
  out = [];
  for (f of $.iter(view.frames)) {
    if ((!$.t(f.changed) || !$.t(view.after(f)))) {
      continue;
    }
    r = _rect(f);
    if (($.t(r) && ($.t(_caret(r)) || $.any((function* ($first) { for (const a of $.iter($first)) { yield _inside(r, a); } })($.iter(churn)))))) {
      continue;
    }
    $m.append(out, f);
  }
  return out;
}
export function changing_until(view, quiet_s) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [view, quiet_s] = $.bindKw(arguments, ["view", "quiet_s"]);
  let changes, still_at;
  changes = real_changes(view);
  if (!$.t(changes)) {
    return null;
  }
  still_at = $.add($.getitem(changes, -1).t, quiet_s);
  return ($.gt(still_at, $.attr(view, "now")) ? still_at : null);
}
export function _small_square(f) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [f] = $.bindKw(arguments, ["f"]);
  let r, $t1;
  r = _rect(f);
  if ((!$.t(r) || $.t(_caret(r)) || $.gt($.mul($.getitem(r, 2), $.getitem(r, 3)), $.mul($.mul(SPINNER_SHARE, f.width), f.height)) || !($.le(0.5, ($t1 = $.truediv($.getitem(r, 2), $.getitem(r, 3)))) && $.le($t1, 2)))) {
    return null;
  }
  return r;
}
export function _spinner(view) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [view] = $.bindKw(arguments, ["view"]);
  let recent, r, same, o;
  recent = (() => { const $r = []; for (const f of $.iter(view.frames)) { if (!($.t(f.changed) && $.t(_rect(f)) && $.gt(f.t, $.sub($.attr(view, "now"), 1.0)) && $.t(view.after(f)))) continue; $r.push(f); } return $r; })();
  if ((!$.t(recent) || ((r = _small_square($.getitem(recent, -1))) == null))) {
    return false;
  }
  same = $.sum((function* ($first) { for (const f of $.iter($first)) { if (!(((o = _small_square(f)) != null) && ($.t(_inside(o, r)) || $.t(_inside(r, o))))) continue; yield 1; } })($.iter(recent)));
  return $.ge(same, SPINNER_REPEATS);
}
export function _overlaps(a, b) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [a, b] = $.bindKw(arguments, ["a", "b"]);
  return ($.lt($.getitem(a, 0), $.add($.getitem(b, 0), $.getitem(b, 2))) && $.lt($.getitem(b, 0), $.add($.getitem(a, 0), $.getitem(a, 2))) && $.lt($.getitem(a, 1), $.add($.getitem(b, 1), $.getitem(b, 3))) && $.lt($.getitem(b, 1), $.add($.getitem(a, 1), $.getitem(a, 3))));
}
export function _busy_table(view) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [view] = $.bindKw(arguments, ["view"]);
  let table, newest, els, moved, r, el, box;
  [table, newest] = $.unpack($.tup(view.table, view.newest()), 2);
  els = $.getattr(table, "elements", null);
  if ((!$.isinstance(els, $.dict) || (newest == null) || $.lt($.getattr(table, "frame_seq", newest.seq), newest.seq))) {
    return false;
  }
  moved = (() => { const $r = []; for (const f of $.iter(view.frames)) { if (!($.t(f.changed) && $.gt(f.t, $.sub($.attr(view, "now"), 1.0)) && $.t(view.after(f)) && $.t((r = _rect(f))))) continue; $r.push(r); } return $r; })();
  for (el of $.iter(els.values())) {
    if (!($.isinstance(el, $.dict) && $.in_(el.get("role"), BUSY_ROLES))) {
      continue;
    }
    box = (() => { const $r = []; for (const k of $.iter($.tup("x", "y", "w", "h"))) { $r.push(el.get(k)); } return $r; })();
    if (($.all((function* ($first) { for (const v of $.iter($first)) { yield $.isinstance(v, $.tup($.int, $.float)); } })($.iter(box))) && $.any((function* ($first) { for (const r of $.iter($first)) { yield _overlaps(box, r); } })($.iter(moved))))) {
      return true;
    }
  }
  return false;
}
export function _window_opened(view) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [view] = $.bindKw(arguments, ["view"]);
  let before, newest, w0, w1;
  before = view.frame_before();
  newest = view.newest();
  if (((before == null) || (newest == null) || !$.t(view.after(newest)))) {
    return false;
  }
  [w0, w1] = $.unpack($.tup(before.meta.get("windows"), newest.meta.get("windows")), 2);
  if (((w0 == null) || (w1 == null) || $.eq(w0, w1))) {
    return false;
  }
  return $.lt($.sub($.attr(view, "now"), newest.t), OPEN_S);
}
const $default1_recheck_s = QUIET_S;
LocalJudge = $.cls(class LocalJudge extends $.PyObject {
  __init__(recheck_s) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [recheck_s] = $.bindKw(arguments, ["recheck_s"]);
    if (recheck_s === undefined) recheck_s = $default1_recheck_s;
    const self = this;
    self.recheck_s = recheck_s;
  }
  *look(view) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [view] = $.bindKw(arguments, ["view"]);
    const self = this;
    return Signals($.kw({ loading: (($.t(_busy_table(view)) || $.t(_spinner(view))) ? 1.0 : 0.0), opening: ($.t(_window_opened(view)) ? 1.0 : 0.0), other_acting: ($.t(view.other_acting) ? 1.0 : 0.0) }));
  }
});
$.classattr(LocalJudge, "name", "local");
LocalJudge.__module__ = "freefall.brain.settle";
const $default2_recheck_s = QUIET_S;
DecisionJudge = $.cls(class DecisionJudge extends $.PyObject {
  __init__(decider, recheck_s, context) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [decider, recheck_s, context] = $.bindKw(arguments, ["decider", "recheck_s", "context"]);
    if (recheck_s === undefined) recheck_s = $default2_recheck_s;
    if (context === undefined) context = null;
    const self = this;
    let $t1;
    self.decider = decider;
    self.recheck_s = recheck_s;
    self.context = ($.t($t1 = context) ? $t1 : (() => ""));
    self._asked = null;
  }
  seed(frame, answers) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame, answers] = $.bindKw(arguments, ["frame", "answers"]);
    const self = this;
    let got, $t1;
    got = (() => { const $r = $.dictOf(); for (const a of $.iter(($.t($t1 = answers) ? $t1 : $.tup()))) { $r.set(a.name, a.probability); } return $r; })();
    self._asked = $.tup(frame.seq, Signals(got.get("page_loading"), got.get("sheet_opening"), got.get("agent_acting")));
  }
  *look(view) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [view] = $.bindKw(arguments, ["view"]);
    const self = this;
    let frame, cached, qs, budget, answers, got, model, $t1, $t2, $t3, $t4;
    frame = view.newest();
    if ((frame == null)) {
      return Signals();
    }
    if ((($.attr(self, "_asked") != null) && $.eq($.getitem($.attr(self, "_asked"), 0), frame.seq))) {
      cached = $.getitem($.attr(self, "_asked"), 1);
      return Signals(cached.loading, cached.opening, ($.t(view.other_acting) ? 1.0 : cached.other_acting));
    }
    qs = wait_questions();
    budget = ((view.deadline == null) ? null : $.max(0.01, $.sub(view.deadline, $.attr(view, "now"))));
    try {
      $t1 = asyncio.timeout(budget);
      yield* $t1.__aenter__();
      $t2 = true;
      try {
        answers = (yield* self.decider.decide(qs, $.kw({ text: self.context(), images: [frame] })));
      } catch ($e3) {
        $t2 = false;
        if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
      } finally {
        if ($t2) yield* $t1.__aexit__(null, null, null);
      }
    } catch ($e4) {
      const $e = $.exc($e4);
      if ($.isinstance($e, $.Exception)) {
        self._asked = $.tup(frame.seq, Signals($.kw({ loading: 1.0 })));
        return Signals($.kw({ loading: 1.0, other_acting: ($.t(view.other_acting) ? 1.0 : null), asks: 1 }));
      } else {
        throw $e4;
      }
    }
    got = (() => { const $r = $.dictOf(); for (const a of $.iter(answers)) { $r.set(a.name, a.probability); } return $r; })();
    model = Signals(got.get("page_loading"), got.get("sheet_opening"), got.get("agent_acting"));
    self._asked = $.tup(frame.seq, model);
    return Signals(model.loading, model.opening, ($.t(view.other_acting) ? 1.0 : model.other_acting), $.kw({ asks: 1, cost_s: $.truediv($.max((function* ($first) { for (const a of $.iter($first)) { yield a.latency_ms; } })($.iter(answers)), $.kw({ default: 0.0 })), 1000) }));
  }
});
$.classattr(DecisionJudge, "name", "decision");
DecisionJudge.__module__ = "freefall.brain.settle";
Decision = $.cls(class Decision extends $.PyObject {
});
$.dataclass(Decision, [["act"], ["reason"], ["wake_at", null]], {"floats": ["wake_at"]});
Decision.__module__ = "freefall.brain.settle";
StepPlan = $.cls(class StepPlan extends $.PyObject {
  still(view) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [view] = $.bindKw(arguments, ["view"]);
    const self = this;
    return changing_until(view, self.quiet_s);
  }
  decide(view, signals, recheck_s) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [view, signals, recheck_s] = $.bindKw(arguments, ["view", "signals", "recheck_s"]);
    const self = this;
    let name, p, wake, newest;
    for ([name, p] of $.iter(signals.items())) {
      if (((p != null) && $.ge(p, self.threshold))) {
        wake = $.add($.attr(view, "now"), recheck_s);
        if (($.eq(name, "opening") && ((newest = view.newest()) != null) && $.gt($.add(newest.t, OPEN_S), $.attr(view, "now")))) {
          wake = $.min(wake, $.add(newest.t, OPEN_S));
        }
        return Decision(false, name, wake);
      }
    }
    for ([name, p] of $.iter(signals.items())) {
      if (((p != null) && $.ge(p, self.unsure) && !$.in_(name, self.rechecked))) {
        self.rechecked.add(name);
        return Decision(false, ("unsure:" + $.fmt(name)), $.add($.attr(view, "now"), recheck_s));
      }
    }
    return Decision(true, "settled");
  }
});
$.dataclass(StepPlan, [["quiet_s", QUIET_S], ["threshold", WAIT_THRESHOLD], ["unsure", UNSURE], ["rechecked", null, () => $.call($.setOf_)]], {"floats": ["quiet_s", "threshold", "unsure"]});
StepPlan.__module__ = "freefall.brain.settle";
export function settle_rule(react_s) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [react_s] = $.bindKw(arguments, ["react_s"]);
  return $.dict($.kw({ react_s, cap_s: $.add(react_s, SETTLE_EXTRA_S), need_reaction: true, trust_first: true }));
}
export function early_wait_rule() {
  return $.dict($.kw({ react_s: 0.0, cap_s: $.add(SETTLE_EXTRA_S, QUIET_S), need_reaction: false, min_changes: 0 }));
}
EARLY_END_OK = $.frozenset($.setOf("el_press", "el_type", "el_focus", "say", "answer", "el_answer", "done", "note", "task", "wait"));
MAX_EARLY_WAITS = 2;
export function may_end_early(after) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [after] = $.bindKw(arguments, ["after"]);
  return ($.bool(after) && $.all((function* ($first) { for (const c of $.iter($first)) { yield $.in_($.getattr(c, "verb", null), EARLY_END_OK); } })($.iter(after))));
}
export function wait_questions() {
  return [dq.page_loading(), dq.sheet_opening(), dq.agent_acting()];
}
const $default3_threshold = WAIT_THRESHOLD;
export function wait_reason(answers, threshold) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [answers, threshold] = $.bindKw(arguments, ["answers", "threshold"]);
  if (threshold === undefined) threshold = $default3_threshold;
  let names, a, p, $t1;
  names = $.dictOf(["page_loading", "loading"], ["sheet_opening", "opening"], ["agent_acting", "other_acting"]);
  for (a of $.iter(($.t($t1 = answers) ? $t1 : $.tup()))) {
    p = $.getattr(a, "probability", null);
    if (($.in_(a.name, names) && (p != null) && $.ge(p, threshold))) {
      return $.getitem(names, a.name);
    }
  }
  return null;
}
export function wait_line_rule(cap_s) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cap_s] = $.bindKw(arguments, ["cap_s"]);
  let quiet;
  quiet = $.max(QUIET_S, $.min(WAIT_LINE_QUIET_S, $.truediv(cap_s, 4)));
  return $.dict($.kw({ react_s: cap_s, cap_s, need_reaction: false, min_changes: 2, quiet_s: quiet }));
}
StepWait = $.cls(class StepWait extends $.PyObject {
});
$.dataclass(StepWait, [["waited_s"], ["reason"], ["changed", null], ["looks", 0], ["asks", 0], ["waits", null, () => $.call($.list)]], {"floats": ["waited_s"]});
StepWait.__module__ = "freefall.brain.settle";
const $default4_stopped = (() => false);
const $default5_table = ((f) => null);
const $default6_other_acting = (() => false);
const $default7_quiet_s = QUIET_S;
const $default8_threshold = WAIT_THRESHOLD;
ActOrWait = $.cls(class ActOrWait extends $.PyObject {
  __init__(...$args) {
    let [ring, judge, clock, stopped, table, other_acting, quiet_s, threshold] = $.params($args, ["ring", "judge", "clock"], false, ["stopped", "table", "other_acting", "quiet_s", "threshold"], false);
    if (stopped === undefined) stopped = $default4_stopped;
    if (table === undefined) table = $default5_table;
    if (other_acting === undefined) other_acting = $default6_other_acting;
    if (quiet_s === undefined) quiet_s = $default7_quiet_s;
    if (threshold === undefined) threshold = $default8_threshold;
    const self = this;
    self.ring = ring;
    self.judge = judge;
    self.clock = clock;
    self.stopped = stopped;
    self.table = table;
    self.other_acting = other_acting;
    self.quiet_s = quiet_s;
    self.threshold = threshold;
  }
  _view(since, baseline, deadline, client_t) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [since, baseline, deadline, client_t] = $.bindKw(arguments, ["since", "baseline", "deadline", "client_t"]);
    const self = this;
    let frames, newest;
    frames = self.ring.latest($.lshift(1, 16));
    newest = ($.t(frames) ? $.getitem(frames, -1) : null);
    return View(since, self.clock.now(), frames, ((newest != null) ? self.table(newest) : null), $.bool(self.other_acting()), $.kw({ churn: $.getitem(baseline, 0), before: $.getitem(baseline, 1), deadline, client_t }));
  }
  *_next_frame_or(at, deadline) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [at, deadline] = $.bindKw(arguments, ["at", "deadline"]);
    const self = this;
    let seq, end, left;
    seq = self.ring.seq;
    end = $.min(at, deadline);
    yield* asyncio.sleep(0);
    while ((!$.t(self.stopped()) && $.gt((left = $.sub(end, self.clock.now())), 0))) {
      if ($.t((yield* self.ring.wait_for(((f) => { let $t1; return ($.t($t1 = $.gt(f.seq, seq)) ? $t1 : self.stopped()); }), $.min(left, STOP_POLL_S))))) {
        return null;
      }
    }
  }
  *_reaction(since, react, client_t) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [since, react, client_t] = $.bindKw(arguments, ["since", "react", "client_t"]);
    const self = this;
    let task, $t1, $t2, $t3;
    task = asyncio.ensure_future(self.ring.wait_change_after(since, react, $.kw({ client_t })));
    try {
      while (!$.t(task.done())) {
        if ($.t(self.stopped())) {
          task.cancel();
          $t1 = suppress(asyncio.CancelledError);
          $.enter($t1);
          $t2 = true;
          try {
            yield* task;
          } catch ($e3) {
            $t2 = false;
            if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
          } finally {
            if ($t2) $t1.__exit__(null, null, null);
          }
          return null;
        }
        yield* asyncio.wait($.setOf(task), $.kw({ timeout: STOP_POLL_S }));
      }
      return task.result();
    } finally {
      if (!$.t(task.done())) {
        task.cancel();
      }
    }
  }
  *wait(...$args) {
    let [since, react_s, cap_s, need_reaction, trust_first, min_changes, quiet_s, client_t] = $.params($args, ["since"], false, ["react_s", "cap_s", "need_reaction", "trust_first", "min_changes", "quiet_s", "client_t"], false);
    if (trust_first === undefined) trust_first = false;
    if (min_changes === undefined) min_changes = 1;
    if (quiet_s === undefined) quiet_s = null;
    if (client_t === undefined) client_t = null;
    const self = this;
    let t0, deadline, quiet, frames, before, baseline, out, react, plan, first, view, changes, still_at, signals, d, $t1, $t2;
    t0 = self.clock.now();
    deadline = $.add(t0, cap_s);
    quiet = ((quiet_s == null) ? self.quiet_s : quiet_s);
    frames = self.ring.latest($.lshift(1, 16));
    before = (() => { const $r = []; for (const f of $.iter(frames)) { if (!!$.t(shows_after(f, since, client_t))) continue; $r.push(f); } return $r; })();
    baseline = $.tup(churn_areas(frames, since, client_t), ($.t(before) ? $.getitem(before, -1) : null));
    out = StepWait(0.0, "settled");
    react = $.min(react_s, cap_s);
    if ($.gt(react, 0)) {
      out.changed = (yield* self._reaction(since, react, client_t));
    }
    if ($.t(self.stopped())) {
      out.reason = "stopped";
    } else if (((out.changed == null) && $.t(need_reaction))) {
      out.reason = "no_change";
    } else {
      plan = StepPlan(quiet, self.threshold);
      first = ($.t($t1 = trust_first) ? (out.changed != null) : $t1);
      while (true) {
        if ($.t(self.stopped())) {
          out.reason = "stopped";
          break;
        }
        if ($.ge(self.clock.now(), deadline)) {
          out.reason = "cap";
          break;
        }
        view = self._view(since, baseline, deadline, client_t);
        changes = real_changes(view);
        if (((out.changed != null) && !$.in_(out.changed, changes))) {
          $m.append(changes, out.changed);
        }
        if ($.lt($.len(changes), min_changes)) {
          if ((!$.t($.attr(out, "waits")) || !$.eq($.getitem($.attr(out, "waits"), -1), "reaction"))) {
            $m.append($.attr(out, "waits"), "reaction");
          }
          yield* self._next_frame_or(deadline, deadline);
          continue;
        }
        if ((!$.t(first) && ((still_at = plan.still(view)) != null))) {
          if ((!$.t($.attr(out, "waits")) || !$.eq($.getitem($.attr(out, "waits"), -1), "changing"))) {
            $m.append($.attr(out, "waits"), "changing");
          }
          yield* self._next_frame_or(still_at, deadline);
          continue;
        }
        signals = (yield* self.judge.look(view));
        out.looks = out.looks + 1;
        out.asks = $.iadd(out.asks, signals.asks);
        d = plan.decide(view, signals, self.judge.recheck_s);
        if ($.t(d.act)) {
          break;
        }
        first = false;
        $m.append($.attr(out, "waits"), d.reason);
        yield* self._next_frame_or(($.t($t2 = d.wake_at) ? $t2 : deadline), deadline);
      }
    }
    out.waited_s = $.sub(self.clock.now(), t0);
    return out;
  }
});
ActOrWait.__module__ = "freefall.brain.settle";
export const $set = (name, value) => {
  switch (name) {
    case "_rect": _rect = value; break;
    case "_inside": _inside = value; break;
    case "_caret": _caret = value; break;
    case "churn_areas": churn_areas = value; break;
    case "real_changes": real_changes = value; break;
    case "changing_until": changing_until = value; break;
    case "_small_square": _small_square = value; break;
    case "_spinner": _spinner = value; break;
    case "_overlaps": _overlaps = value; break;
    case "_busy_table": _busy_table = value; break;
    case "_window_opened": _window_opened = value; break;
    case "settle_rule": settle_rule = value; break;
    case "early_wait_rule": early_wait_rule = value; break;
    case "may_end_early": may_end_early = value; break;
    case "wait_questions": wait_questions = value; break;
    case "wait_reason": wait_reason = value; break;
    case "wait_line_rule": wait_line_rule = value; break;
    case "QUIET_S": QUIET_S = value; break;
    case "OPEN_S": OPEN_S = value; break;
    case "SETTLE_EXTRA_S": SETTLE_EXTRA_S = value; break;
    case "WAIT_THRESHOLD": WAIT_THRESHOLD = value; break;
    case "UNSURE": UNSURE = value; break;
    case "CARET_PX": CARET_PX = value; break;
    case "SPINNER_SHARE": SPINNER_SHARE = value; break;
    case "SPINNER_REPEATS": SPINNER_REPEATS = value; break;
    case "BUSY_ROLES": BUSY_ROLES = value; break;
    case "STOP_POLL_S": STOP_POLL_S = value; break;
    case "WAIT_LINE_QUIET_S": WAIT_LINE_QUIET_S = value; break;
    case "QUESTIONS": QUESTIONS = value; break;
    case "Signals": Signals = value; break;
    case "View": View = value; break;
    case "WaitJudge": WaitJudge = value; break;
    case "LocalJudge": LocalJudge = value; break;
    case "DecisionJudge": DecisionJudge = value; break;
    case "Decision": Decision = value; break;
    case "StepPlan": StepPlan = value; break;
    case "EARLY_END_OK": EARLY_END_OK = value; break;
    case "MAX_EARLY_WAITS": MAX_EARLY_WAITS = value; break;
    case "StepWait": StepWait = value; break;
    case "ActOrWait": ActOrWait = value; break;
    default: throw new $.AttributeError(name);
  }
};
