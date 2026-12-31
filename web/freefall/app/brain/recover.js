import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
export const __name__ = "freefall.brain.recover";
export let NO_PROGRESS_TURNS, REPEAT_TURNS, SKIPPED_TURNS_LIMIT, SILENT_KEYS, NEVER_SKIPPED, POINTER_VERBS, STUCK, TurnOutcome, Verdict, Recover;
NO_PROGRESS_TURNS = 2;
REPEAT_TURNS = 3;
SKIPPED_TURNS_LIMIT = 2;
SILENT_KEYS = $.frozenset($.setOf("press cmd+s", "press cmd+c", "press ctrl+s", "press ctrl+c"));
NEVER_SKIPPED = $.frozenset($.setOf("type", "el_type"));
POINTER_VERBS = $.frozenset($.setOf("click", "double", "drag", "scroll", "el_press"));
STUCK = "lines that changed nothing were written again after they were skipped";
export function line_key(verb, as_written, keys) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [verb, as_written, keys] = $.bindKw(arguments, ["verb", "as_written", "keys"]);
  if (keys === undefined) keys = null;
  let mods, last;
  if (($.eq(verb, "press") && $.t(keys))) {
    [mods, last] = $.unpack($.tup($.sorted((function* ($first) { for (const k of $.iter($first)) { yield $m.lower(k); } })($.iter($.slice(keys, null, -1)))), $m.lower($.getitem(keys, -1))), 2);
    return $.add("press ", $m.join("+", [...$.spread(mods), last]));
  }
  return $m.join(" ", $m.split(as_written));
}
TurnOutcome = $.cls(class TurnOutcome extends $.PyObject {
});
$.dataclass(TurnOutcome, [["acts"], ["verbs"], ["changed"], ["not_run", null, () => $.call($.setOf_)], ["refused", null, () => $.call($.dict)], ["skipped_here", 0], ["front", null]], {});
TurnOutcome.__module__ = "freefall.brain.recover";
Verdict = $.cls(class Verdict extends $.PyObject {
});
$.dataclass(Verdict, [["feedback"], ["stuck", null]], {});
Verdict.__module__ = "freefall.brain.recover";
Recover = $.cls(class Recover extends $.PyObject {
  __init__(background) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [background] = $.bindKw(arguments, ["background"]);
    if (background === undefined) background = false;
    const self = this;
    self.background = background;
    self.history = [];
    self.dead = $.setOf_();
    self._np_streak = 0;
    self._skipped_turns = 0;
    self._told_at = -10;
  }
  _counted(o) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [o] = $.bindKw(arguments, ["o"]);
    const self = this;
    let out, key, verb;
    out = [];
    for ([key, verb] of $.iter($.zip(o.acts, o.verbs))) {
      if ($.in_(key, o.not_run)) {
        continue;
      }
      if (($.in_($m.lower(key), SILENT_KEYS) || $.in_(verb, NEVER_SKIPPED))) {
        continue;
      }
      if (($.t(self.background) && !$.in_(verb, POINTER_VERBS))) {
        continue;
      }
      $m.append(out, key);
    }
    return out;
  }
  _maybe_progress(o) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [o] = $.bindKw(arguments, ["o"]);
    const self = this;
    let ran;
    ran = (() => { const $r = []; for (const k of $.iter(o.acts)) { if (!!$.in_(k, o.not_run)) continue; $r.push(k); } return $r; })();
    return $.lt($.len(self._counted(o)), $.len(ran));
  }
  _no_progress(o) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [o] = $.bindKw(arguments, ["o"]);
    const self = this;
    let acts;
    acts = self._counted(o);
    if (((!$.t(acts) && !$.t(o.refused)) || $.t(self._maybe_progress(o)))) {
      return false;
    }
    return !$.t(o.changed);
  }
  blocks(verb, key) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [verb, key] = $.bindKw(arguments, ["verb", "key"]);
    const self = this;
    return (!$.in_(verb, NEVER_SKIPPED) && $.in_(key, self.dead));
  }
  end_turn(o) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [o] = $.bindKw(arguments, ["o"]);
    const self = this;
    let n, fb, acts, skipped, why, failed, t;
    $m.append(self.history, o);
    n = $.len(self.history);
    fb = [];
    acts = self._counted(o);
    if (($.t(acts) && $.ge(o.skipped_here, $.len(acts)))) {
      self._skipped_turns = self._skipped_turns + 1;
      if ($.ge(self._skipped_turns, SKIPPED_TURNS_LIMIT)) {
        return Verdict([], STUCK);
      }
    } else {
      self._skipped_turns = 0;
    }
    if ($.t(o.skipped_here)) {
      skipped = (() => { const $r = []; for (const k of $.iter(o.acts)) { if (!$.in_(k, self.dead)) continue; $r.push(k); } return $r; })();
      $m.append(fb, ("Not run: " + $.fmt($m.join("; ", $.dict.fromkeys(skipped))) + ". These changed nothing in your last turns, so Freefall did not run them again. Write a different action."));
    }
    if ($.t(self._no_progress(o))) {
      self._np_streak = self._np_streak + 1;
    } else {
      self._np_streak = 0;
      if (($.t(o.changed) || $.t(self._maybe_progress(o)))) {
        $m.clear(self.dead);
      }
    }
    why = null;
    if ($.ge(self._np_streak, NO_PROGRESS_TURNS)) {
      why = "np";
    } else if ($.t(self._refused_twice())) {
      why = "refused";
    } else if ($.t(self._repeats_no_progress())) {
      why = "repeat_np";
    } else if ($.t(self._same_actions())) {
      why = "repeat";
    }
    if ((why == null)) {
      return Verdict(fb);
    }
    failed = self._recent_acts();
    if (!$.eq(why, "repeat")) {
      for (t of $.iter($.slice(self.history, $.neg(NO_PROGRESS_TURNS)))) {
        if ($.t(self._no_progress(t))) {
          self.dead.update(self._counted(t));
        }
      }
    }
    if ($.gt($.sub(n, self._told_at), 1)) {
      self._told_at = n;
      $m.append(fb, why_text(failed, self._recent_refused(), o.front, self.background));
    }
    return Verdict(fb);
  }
  _recent_acts() {
    const self = this;
    let out, t, k;
    out = [];
    for (t of $.iter($.slice(self.history, $.neg(NO_PROGRESS_TURNS)))) {
      for (k of $.iter([...$.spread(self._counted(t)), ...$.spread(t.refused)])) {
        if (!$.in_(k, out)) {
          $m.append(out, k);
        }
      }
    }
    return out;
  }
  _recent_refused() {
    const self = this;
    let out, t;
    out = $.dictOf();
    for (t of $.iter($.slice(self.history, $.neg(NO_PROGRESS_TURNS)))) {
      out.update(t.refused);
    }
    return out;
  }
  _refused_twice() {
    const self = this;
    let a, b;
    if ($.lt($.len(self.history), 2)) {
      return false;
    }
    [a, b] = $.unpack($.tup($.getitem(self.history, -1), $.getitem(self.history, -2)), 2);
    return $.bool($.and_($.setOf_(a.refused), $.setOf_(b.refused)));
  }
  _same_actions() {
    const self = this;
    let h, $t1;
    h = (() => { const $r = []; for (const t of $.iter($.slice(self.history, -4))) { $r.push(self._counted(t)); } return $r; })();
    if (($.ge($.len(h), REPEAT_TURNS) && $.t($.getitem(h, -1)) && $.all((function* ($first) { for (const x of $.iter($first)) { yield $.eq(x, $.getitem(h, -1)); } })($.iter($.slice(h, $.neg(REPEAT_TURNS))))))) {
      return true;
    }
    return ($.eq($.len(h), 4) && $.bool(($.t($t1 = $.getitem(h, 0)) ? $.getitem(h, 1) : $t1)) && !$.eq($.getitem(h, 0), $.getitem(h, 1)) && $.eq($.getitem(h, 0), $.getitem(h, 2)) && $.eq($.getitem(h, 1), $.getitem(h, 3)));
  }
  _repeats_no_progress() {
    const self = this;
    let core, last, $t1;
    if ($.lt($.len(self.history), 2)) {
      return false;
    }
    core = function core(t) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [t] = $.bindKw(arguments, ["t"]);
      return (() => { const $r = []; for (const k of $.iter(self._counted(t))) { if (!!$m.startswith(k, "open ")) continue; $r.push(k); } return $r; })();
    };
    last = core($.getitem(self.history, -1));
    if (!$.t(last)) {
      return false;
    }
    return $.any((function* ($first) { for (const t of $.iter($first)) { yield ($.t($t1 = self._no_progress(t)) ? $.eq(core(t), last) : $t1); } })($.iter($.slice(self.history, -4, -1))));
  }
});
Recover.__module__ = "freefall.brain.recover";
export function why_text(failed, refused, front, background) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [failed, refused, front, background] = $.bindKw(arguments, ["failed", "refused", "front", "background"]);
  if (background === undefined) background = false;
  let shown, keys, opens, clicks, why, who, line, reason, $t1, $t2, $t3;
  front = ($.t(front) ? ($.t($t1 = $.slice($m.join(" ", $m.split(front)), null, 60)) ? $t1 : null) : null);
  shown = ($.t($t2 = $m.join("; ", $.slice(failed, null, 4))) ? $t2 : "the same actions");
  keys = (() => { const $r = []; for (const k of $.iter(failed)) { if (!($m.startswith(k, "press ") && !$m.startswith(k, "press #"))) continue; $r.push(k); } return $r; })();
  opens = (() => { const $r = []; for (const k of $.iter(failed)) { if (!$m.startswith(k, "open ")) continue; $r.push(k); } return $r; })();
  clicks = (() => { const $r = []; for (const k of $.iter(failed)) { if (!$.in_($.getitem($m.split(k, " ", 1), 0), $.tup("click", "double", "drag", "scroll"))) continue; $r.push(k); } return $r; })();
  why = [];
  if ($.t(keys)) {
    who = ($.t($t3 = front) ? $t3 : "the app");
    $m.append(why, ("a shortcut does nothing when " + $.fmt(who) + " has no window open, when the wrong field or window has focus, or when it does not apply here (Back with no earlier page in this tab)"));
  }
  if ($.t(opens)) {
    $m.append(why, $.add(($.fmt($m.join("; ", $.slice(opens, null, 2))) + " ran but "), ($.t(front) ? ($.fmt(front) + " is still in front") : "nothing changed")));
  }
  if ($.t(clicks)) {
    $m.append(why, "the click hit nothing that reacts there");
  }
  for ([line, reason] of $.iter($.slice($.list(refused.items()), null, 3))) {
    $m.append(why, ($.fmt(line) + " was refused (" + $.fmt(reason) + ") and will be refused again"));
  }
  if (!$.t(why)) {
    $m.append(why, "the action had no effect here");
  }
  return ("No progress: your last turns ran " + $.fmt(shown) + " and nothing changed on screen or in the element table. Likely why: " + $.fmt($m.join("; ", why)) + ". Fix that first (open a window, focus the right field, switch to the tab or window that has it, pick an enabled control) or take another way to the goal, such as the menu bar item. Prefer press #N from the element table or a keyboard path to a click on coordinates. Never use Send, Delete, Buy or Pay as a way around: do only what the task asked.");
}
export const $set = (name, value) => {
  switch (name) {
    case "line_key": line_key = value; break;
    case "why_text": why_text = value; break;
    case "NO_PROGRESS_TURNS": NO_PROGRESS_TURNS = value; break;
    case "REPEAT_TURNS": REPEAT_TURNS = value; break;
    case "SKIPPED_TURNS_LIMIT": SKIPPED_TURNS_LIMIT = value; break;
    case "SILENT_KEYS": SILENT_KEYS = value; break;
    case "NEVER_SKIPPED": NEVER_SKIPPED = value; break;
    case "POINTER_VERBS": POINTER_VERBS = value; break;
    case "STUCK": STUCK = value; break;
    case "TurnOutcome": TurnOutcome = value; break;
    case "Verdict": Verdict = value; break;
    case "Recover": Recover = value; break;
    default: throw new $.AttributeError(name);
  }
};
