import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as $aio from "../../py/asyncio.js";
import * as asyncio from "../../py/asyncio.js";
import * as re from "../../py/re.js";
import * as time from "../../py/time.js";
import { Awaitable, Callable } from "../../py/typing.js";
import { POINTER, Command, parse_line } from "../commands.js";
import { Message } from "../types.js";
export const __name__ = "freefall.live.resolve";
export let TEXT_ROLES, BUTTON_ROLES, ROLE_WORDS, ORDINALS, STOP, INTERACTIVE, Found, ProviderGrounder, AxQuery, AX_POLL_S, Resolver;
TEXT_ROLES = $.setOf("AXTextField", "AXTextArea", "AXSearchField", "AXComboBox", "AXSecureTextField");
BUTTON_ROLES = $.setOf("AXButton", "AXMenuButton", "AXPopUpButton", "AXLink", "AXCheckBox", "AXRadioButton", "AXTab", "AXMenuItem");
ROLE_WORDS = $.dictOf(["field", TEXT_ROLES], ["box", TEXT_ROLES], ["input", TEXT_ROLES], ["textbox", TEXT_ROLES], ["searchbox", TEXT_ROLES], ["bar", TEXT_ROLES], ["button", BUTTON_ROLES], ["password", $.setOf("AXSecureTextField")], ["link", $.setOf("AXLink")], ["checkbox", $.setOf("AXCheckBox")], ["tab", $.setOf("AXTab", "AXRadioButton")], ["menu", $.setOf("AXMenuItem", "AXMenuButton", "AXPopUpButton", "AXMenuBarItem")]);
ORDINALS = $.dictOf(["first", 1], ["1st", 1], ["second", 2], ["2nd", 2], ["third", 3], ["3rd", 3], ["fourth", 4], ["4th", 4], ["fifth", 5], ["5th", 5], ["sixth", 6], ["6th", 6], ["seventh", 7], ["eighth", 8], ["ninth", 9], ["tenth", 10], ["last", -1]);
STOP = $.setOf("the", "a", "an", "on", "in", "of", "to", "at", "for", "please", "that", "this", "it", "one", "item", "element", "named", "called", "labeled", "with", "list", "page", "screen", "window", "click", "open", "press", "tap");
INTERACTIVE = $.or_($.or_(TEXT_ROLES, BUTTON_ROLES), $.setOf("AXCell", "AXRow", "AXMenuBarItem", "AXDisclosureTriangle", "AXImage", "AXStaticText"));
export function words(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let out, w;
  out = [];
  for (w of $.iter(re.findall("[a-z0-9]+", $m.lower(text)))) {
    $m.append(out, (($.gt($.len(w), 3) && $m.endswith(w, "s") && !$m.endswith(w, "ss")) ? $.slice(w, null, -1) : w));
  }
  return out;
}
Found = $.cls(class Found extends $.PyObject {
  as_dict() {
    const self = this;
    return $.dictOf(["x", self.x], ["y", self.y], ["label", $.attr(self, "label")], ["via", self.via], ["ms", $.round(self.ms, 1)]);
  }
});
$.dataclass(Found, [["x"], ["y"], ["label"], ["via"], ["ms"], ["score", 1.0], ["role", ""]], {"floats": ["ms", "score"]});
Found.__module__ = "freefall.live.resolve";
export function candidate_text(c) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [c] = $.bindKw(arguments, ["c"]);
  let $t1;
  return $m.join(" ", (function* ($first) { for (const k of $.iter($first)) { yield $.str(($.t($t1 = c.get(k)) ? $t1 : "")); } })($.iter($.tup("title", "label", "placeholder", "id", "value"))));
}
export function describe(c) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [c] = $.bindKw(arguments, ["c"]);
  let name;
  name = $.next((function* ($first) { for (const k of $.iter($first)) { if (!$.t(c.get(k))) continue; yield $.getitem(c, k); } })($.iter($.tup("title", "label", "placeholder", "id"))), "");
  return $m.strip(($.fmt(c.get("role", "")) + " '" + $.fmt(name) + "'"));
}
export function score_candidate(target_words, roles, c) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [target_words, roles, c] = $.bindKw(arguments, ["target_words", "roles", "c"]);
  let cw, s, hit, role;
  cw = $.setOf_(words(candidate_text(c)));
  if (!$.t(target_words)) {
    s = ($.t(roles) ? 0.6 : 0.0);
  } else {
    hit = $.sum((function* ($first) { for (const w of $.iter($first)) { if (!($.in_(w, cw) || $.any((function* ($first) { for (const x of $.iter($first)) { if (!$.gt($.len(x), 2)) continue; yield ($m.startswith(x, w) || $m.startswith(w, x)); } })($.iter(cw))))) continue; yield 1; } })($.iter(target_words)));
    s = $.truediv(hit, $.len(target_words));
  }
  role = c.get("role", "");
  if ($.t(roles)) {
    s = ($.in_(role, roles) ? $.add(s, 0.3) : $.mul(s, 0.5));
  }
  if ($.eq(role, "AXStaticText")) {
    s = $.mul(s, 0.8);
  } else if (!$.in_(role, INTERACTIVE)) {
    s = $.mul(s, 0.6);
  }
  if (($.le(c.get("w", 1), 0) || $.le(c.get("h", 1), 0))) {
    s = 0.0;
  }
  return $.min(s, 1.0);
}
export function match_ax(target, candidates, threshold) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [target, candidates, threshold] = $.bindKw(arguments, ["target", "candidates", "threshold"]);
  if (threshold === undefined) threshold = 0.5;
  let toks, ordinal, roles, t, content, scored, best, s, c, group, counts, _, role, i, $t1;
  toks = words(target);
  ordinal = $.next((function* ($first) { for (const t of $.iter($first)) { if (!$.in_(t, ORDINALS)) continue; yield $.getitem(ORDINALS, t); } })($.iter(toks)), null);
  roles = null;
  for (t of $.iter(toks)) {
    if ($.in_(t, ROLE_WORDS)) {
      roles = $.or_(($.t($t1 = roles) ? $t1 : $.setOf_()), $.getitem(ROLE_WORDS, t));
    }
  }
  content = (() => { const $r = []; for (const t of $.iter(toks)) { if (!(!$.in_(t, STOP) && !$.in_(t, ORDINALS) && !$.in_(t, ROLE_WORDS))) continue; $r.push(t); } return $r; })();
  scored = (() => { const $r = []; for (const c of $.iter(candidates)) { $r.push($.tup(score_candidate(content, roles, c), c)); } return $r; })();
  scored = (() => { const $r = []; for (const [s, c] of $.iter(scored)) { if (!$.gt(s, 0)) continue; $r.push($.tup(s, c)); } return $r; })();
  if (!$.t(scored)) {
    return null;
  }
  best = $.max((function* ($first) { for (const [s, _] of $.iter($first)) { yield s; } })($.iter(scored)));
  if ($.lt(best, threshold)) {
    return null;
  }
  if ((ordinal == null)) {
    [s, c] = $.unpack($.max(scored, $.kw({ key: ((sc) => $.tup($.getitem(sc, 0), $.bool($.getitem(sc, 1).get("layer")), $.neg($.getitem(sc, 1).get("y", 0)))) })), 2);
    return $.tup(c, s);
  }
  group = (() => { const $r = []; for (const [s, c] of $.iter(scored)) { if (!$.ge(s, $.sub(best, 0.15))) continue; $r.push($.tup(s, c)); } return $r; })();
  counts = $.dictOf();
  for ([_, c] of $.iter(group)) {
    $.setitem(counts, c.get("role", ""), $.add(counts.get(c.get("role", ""), 0), 1));
  }
  role = $.max(counts, $.kw({ key: ((r) => $.tup($.getitem(counts, r), ($.in_(r, INTERACTIVE) && !$.eq(r, "AXStaticText")))) }));
  group = $.sorted((function* ($first) { for (const [_, c] of $.iter($first)) { if (!$.eq(c.get("role", ""), role)) continue; yield c; } })($.iter(group)), $.kw({ key: ((c) => $.tup($.round($.truediv(c.get("y", 0), 8)), c.get("x", 0))) }));
  if (!$.t(group)) {
    return null;
  }
  i = ($.eq(ordinal, -1) ? ($.len(group) - 1) : $.sub(ordinal, 1));
  if ($.ge(i, $.len(group))) {
    return null;
  }
  return $.tup($.getitem(group, i), best);
}
ProviderGrounder = $.cls(class ProviderGrounder extends $.PyObject {
  __init__(spec, config) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec, config] = $.bindKw(arguments, ["spec", "config"]);
    const self = this;
    let get_provider;
    get_provider = $.module("freefall.providers").get_provider;
    self.spec = spec;
    self.provider = get_provider(spec, config);
    self.name = spec;
    self.calls = 0;
    self.input_tokens = 0;
    self.output_tokens = 0;
  }
  *locate(target, frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [target, frame] = $.bindKw(arguments, ["target", "frame"]);
    const self = this;
    let grid, units, prompt, msgs, text, chunk, t, line, p, GRID, NORM1000, coordinate_space, grid_to_frame, $t1, $t2, $t3, $t4;
    GRID = $.module("freefall.commands").GRID;
    NORM1000 = $.module("freefall.commands").NORM1000;
    coordinate_space = $.module("freefall.commands").coordinate_space;
    grid_to_frame = $.module("freefall.commands").grid_to_frame;
    grid = $.eq(coordinate_space(self.provider), NORM1000);
    units = ($.t(grid) ? ("on a 0-" + $.fmt(GRID) + " grid (0 0 top-left, " + $.fmt(GRID) + " " + $.fmt(GRID) + " bottom-right)") : ("in screenshot pixels (the screenshot is " + $.fmt(frame.width) + "x" + $.fmt(frame.height) + ")"));
    prompt = ("Click the center of: " + $.fmt(target) + ".\nReply with exactly one line `click X Y` " + $.fmt(units) + ", or `say \"not found\"` if it is not visible.");
    msgs = [Message("system", "You are a GUI grounding model. Output one command line only."), Message("user", prompt)];
    text = "";
    self.calls = self.calls + 1;
    $t1 = $aio.aiter(self.provider.stream(msgs, $.kw({ images: [frame], max_tokens: 200 })));
    while (true) {
      $t2 = yield* $aio.anext($t1);
      if ($t2.done) break;
      chunk = $t2.value;
      text = $.iadd(text, chunk);
    }
    t = $.getattr(self.provider, "timing", null);
    self.input_tokens = $.iadd(self.input_tokens, ($.t($t3 = $.getattr(t, "input_tokens", 0)) ? $t3 : 0));
    self.output_tokens = $.iadd(self.output_tokens, ($.t($t4 = $.getattr(t, "output_tokens", 0)) ? $t4 : 0));
    for (line of $.iter($m.splitlines(text))) {
      if ($.t(grid)) {
        p = parse_line(line, $.kw({ width: $.add(GRID, 1), height: $.add(GRID, 1) }));
        p = ($.isinstance(p, Command) ? grid_to_frame(p, frame.width, frame.height) : p);
      } else {
        p = parse_line(line, $.kw({ width: frame.width, height: frame.height }));
      }
      if (($.isinstance(p, Command) && $.in_(p.verb, POINTER) && $.in_("x", p.args))) {
        return $.tup($.int($.getitem(p.args, "x")), $.int($.getitem(p.args, "y")));
      }
    }
    return null;
  }
});
ProviderGrounder.__module__ = "freefall.live.resolve";
ProviderGrounder.__params__ = ["spec", "config"];
AxQuery = null;
AX_POLL_S = 0.25;
Resolver = $.cls(class Resolver extends $.PyObject {
  __init__(...$args) {
    let [ax_query, grounder, frame, chooser, max_choices, elements, ring] = $.params($args, ["ax_query", "grounder", "frame", "chooser", "max_choices"], false, ["elements", "ring"], false);
    if (chooser === undefined) chooser = null;
    if (max_choices === undefined) max_choices = 40;
    if (elements === undefined) elements = null;
    if (ring === undefined) ring = null;
    const self = this;
    self.ax_query = ax_query;
    self.elements = elements;
    self.ring = ring;
    self.grounder = grounder;
    self.frame = frame;
    self.chooser = chooser;
    self.max_choices = max_choices;
    self.stats = $.dictOf(["ax", 0], ["ax_choice", 0], ["grounder", 0], ["miss", 0]);
  }
  _found(c, via, t0, score) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [c, via, t0, score] = $.bindKw(arguments, ["c", "via", "t0", "score"]);
    const self = this;
    return Found($.int($.add($.getitem(c, "x"), $.truediv($.getitem(c, "w"), 2))), $.int($.add($.getitem(c, "y"), $.truediv($.getitem(c, "h"), 2))), describe(c), via, $.mul($.sub(time.perf_counter(), t0), 1000), score, c.get("role", ""));
  }
  *_choose(target, cands) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [target, cands] = $.bindKw(arguments, ["target", "cands"]);
    const self = this;
    let usable, options, q, answers, a, p, Question, $t1, $t2, $t3, $t4, $t5;
    Question = $.module("freefall.decide.base").Question;
    usable = $.slice((() => { const $r = []; for (const c of $.iter(cands)) { if (!($.gt(c.get("w", 0), 0) && $.gt(c.get("h", 0), 0))) continue; $r.push(c); } return $r; })(), null, self.max_choices);
    if (!$.t(usable)) {
      return null;
    }
    $m.sort(usable, $.kw({ key: ((c) => $.tup($.round($.truediv(c.get("y", 0), 8)), c.get("x", 0))) }));
    options = (() => { const $r = []; for (const [i, c] of $.iter($.enumerate(usable))) { $r.push($.add(($.fmt($.add(i, 1)) + ". " + $.fmt(describe(c))), ($.t(c.get("value")) ? (" = " + $.fmt($.slice($.getitem(c, "value"), null, 40), "", "r")) : ""))); } return $r; })();
    $m.append(options, "none of these");
    q = Question($.kw({ name: "target", kind: "choice", instructions: ("Elements of the app on screen, in reading order (top to bottom). Which one does the user mean by: " + $.fmt(target, "", "r") + "?"), options }));
    try {
      $t1 = asyncio.timeout(6);
      yield* $t1.__aenter__();
      $t2 = true;
      try {
        answers = (yield* self.chooser.decide([q]));
      } catch ($e3) {
        $t2 = false;
        if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
      } finally {
        if ($t2) yield* $t1.__aexit__(null, null, null);
      }
    } catch ($e4) {
      const $e = $.exc($e4);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e4;
      }
    }
    a = ($.t(answers) ? $.getitem(answers, 0) : null);
    if (((a == null) || !$.t(a.choice) || $.eq(a.choice, "none of these"))) {
      return null;
    }
    p = ($.t($t5 = a.probabilities) ? $t5 : $.dictOf()).get(a.choice, ((a.confidence != null) ? a.confidence : 1.0));
    if (((p != null) && $.lt(p, 0.4))) {
      return null;
    }
    return ($.in_(a.choice, options) ? $.getitem(usable, $m.index(options, a.choice)) : null);
  }
  *_matching_table(target, previous) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [target, previous] = $.bindKw(arguments, ["target", "previous"]);
    const self = this;
    while (true) {
      previous = (yield* self.elements.next_table(previous));
      if ($.t(match_ax(target, $.list(previous.elements.values())))) {
        return null;
      }
    }
  }
  *_wait_for_retry(target, previous, delay, seq) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [target, previous, delay, seq] = $.bindKw(arguments, ["target", "previous", "delay", "seq"]);
    const self = this;
    let waits, tasks, t;
    waits = [];
    if ((self.elements != null)) {
      $m.append(waits, self._matching_table(target, previous));
    }
    if ((self.ring != null)) {
      $m.append(waits, self.ring.wait_for(((f) => { let $t1; return ($.t($t1 = $.gt(f.seq, seq)) ? f.changed : $t1); }), $.kw({ timeout: delay })));
    }
    if (!$.t(waits)) {
      yield* asyncio.sleep(delay);
      return null;
    }
    tasks = (() => { const $r = []; for (const w of $.iter(waits)) { $r.push(asyncio.ensure_future(w)); } return $r; })();
    try {
      yield* asyncio.wait(tasks, $.kw({ timeout: delay, return_when: asyncio.FIRST_COMPLETED }));
    } finally {
      for (t of $.iter(tasks)) {
        t.cancel();
      }
      yield* asyncio.gather(...$.spread(tasks), $.kw({ return_exceptions: true }));
    }
  }
  *find(...$args) {
    let [target, wait_s] = $.params($args, ["target"], false, ["wait_s"], false);
    if (wait_s === undefined) wait_s = 1.5;
    const self = this;
    let t0, deadline, cands, previous, seq, m, c, s, remaining, frame, pt, $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8;
    t0 = time.perf_counter();
    deadline = $.add(t0, wait_s);
    cands = null;
    while (($.attr(self, "ax_query") != null)) {
      previous = ((self.elements != null) ? $.attr(self.elements, "latest") : null);
      seq = ((self.ring != null) ? self.ring.seq : 0);
      cands = (yield* self.ax_query());
      if ((cands == null)) {
        break;
      }
      m = match_ax(target, cands);
      if ($.t(m)) {
        [c, s] = $.unpack(m, 2);
        $t1 = self.stats;
        $.setitem($t1, "ax", $.getitem($t1, "ax") + 1);
        return self._found(c, "ax", t0, s);
      }
      remaining = $.sub(deadline, time.perf_counter());
      if ($.le(remaining, 0)) {
        break;
      }
      yield* self._wait_for_retry(target, previous, $.min(AX_POLL_S, remaining), seq);
    }
    if (($.t(cands) && (self.chooser != null))) {
      c = (yield* self._choose(target, cands));
      if ((c != null)) {
        $t2 = self.stats;
        $.setitem($t2, "ax_choice", $.getitem($t2, "ax_choice") + 1);
        return self._found(c, "ax+choice", t0, 0.8);
      }
    }
    frame = self.frame();
    if (((self.grounder != null) && (frame != null))) {
      try {
        $t3 = asyncio.timeout(15);
        yield* $t3.__aenter__();
        $t4 = true;
        try {
          pt = (yield* self.grounder.locate(target, frame));
        } catch ($e5) {
          $t4 = false;
          if (!$.t((yield* $t3.__aexit__($.exc($e5).constructor, $.exc($e5), null)))) throw $e5;
        } finally {
          if ($t4) yield* $t3.__aexit__(null, null, null);
        }
      } catch ($e6) {
        const $e = $.exc($e6);
        if ($.isinstance($e, $.Exception)) {
          pt = null;
        } else {
          throw $e6;
        }
      }
      if ($.t(pt)) {
        $t7 = self.stats;
        $.setitem($t7, "grounder", $.getitem($t7, "grounder") + 1);
        return Found($.getitem(pt, 0), $.getitem(pt, 1), target, ("grounder:" + $.fmt(self.grounder.name)), $.mul($.sub(time.perf_counter(), t0), 1000), 0.7);
      }
    }
    $t8 = self.stats;
    $.setitem($t8, "miss", $.getitem($t8, "miss") + 1);
    return null;
  }
});
Resolver.__module__ = "freefall.live.resolve";
Resolver.__params__ = ["ax_query", "grounder", "frame", "chooser", "max_choices", "elements", "ring"];
export const $set = (name, value) => {
  switch (name) {
    case "words": words = value; break;
    case "candidate_text": candidate_text = value; break;
    case "describe": describe = value; break;
    case "score_candidate": score_candidate = value; break;
    case "match_ax": match_ax = value; break;
    case "TEXT_ROLES": TEXT_ROLES = value; break;
    case "BUTTON_ROLES": BUTTON_ROLES = value; break;
    case "ROLE_WORDS": ROLE_WORDS = value; break;
    case "ORDINALS": ORDINALS = value; break;
    case "STOP": STOP = value; break;
    case "INTERACTIVE": INTERACTIVE = value; break;
    case "Found": Found = value; break;
    case "ProviderGrounder": ProviderGrounder = value; break;
    case "AxQuery": AxQuery = value; break;
    case "AX_POLL_S": AX_POLL_S = value; break;
    case "Resolver": Resolver = value; break;
    default: throw new $.AttributeError(name);
  }
};
