import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as re from "../../py/re.js";
import { MUTATING, Command, command_element, element_dialog, element_name, parse_line, quote } from "../commands.js";
import { readings } from "../decide/local.js";
import { ACTIONABLE } from "../elements.js";
import { redact } from "../redact.js";
import { SENSITIVE_FIELD, SafetyGate, fast_name_ok } from "../safety/gate.js";
export const __name__ = "freefall.tasks.routines";
export let MAX_STEPS, DIALOG_ANSWER, RoutineError, Step, Routine, Recording;
MAX_STEPS = 40;
DIALOG_ANSWER = re.compile("^(ok|okay|yes|no|cancel|continue|allow|accept|confirm|apply|replace|overwrite|retry|ignore|abort|close|done)\\W*$", re.I);
export function _blind_dialog(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  return (!$m.startswith($.str(el.get("role", "")), "AX") && $.bool(DIALOG_ANSWER.match(element_name(el))));
}
RoutineError = $.cls(class RoutineError extends $.ValueError {
});
RoutineError.__module__ = "freefall.tasks.routines";
export function _public_line(value, limit) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value, limit] = $.bindKw(arguments, ["value", "limit"]);
  let $t1;
  return ($.isinstance(value, $.str) && ($.lt(0, ($t1 = $.len(value))) && $.le($t1, limit)) && $.bool($m.strip(value)) && $m.isprintable(value) && $.eq(redact(value), value));
}
export function _search_field(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let $t1;
  return ($.t($t1 = SafetyGate.fast_field(el)) ? ($.eq($.getitem(el, "role"), "AXSearchField") || $.in_("search", $m.casefold(element_name(el)))) : $t1);
}
export function _word(request, index) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [request, index] = $.bindKw(arguments, ["request", "index"]);
  let words, word;
  words = $m.split(request);
  if ((($.type(index) !== $.int) || !($.le(1, index) && $.le(index, $.len(words))))) {
    throw $.ValueError("invalid routine word");
  }
  word = $.getitem(words, $.sub(index, 1));
  if (($.gt($.len(word), 40) || !$m.isalpha(word) || !$.t(fast_name_ok(word)))) {
    throw $.ValueError("not a plain search term");
  }
  return word;
}
export function _valid_goal(request, target) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [request, target] = $.bindKw(arguments, ["request", "target"]);
  let $t1, $t2;
  return ($.t($t2 = _public_line(request, 512)) ? ($.t($t1 = _public_line(target, 256)) ? !$.any((function* ($first) { for (const r of $.iter($first)) { yield SENSITIVE_FIELD.search(r); } })($.iter(readings(request)))) : $t1) : $t2);
}
Step = $.cls(class Step extends $.PyObject {
  payload() {
    const self = this;
    let result;
    if (($.eq(self.action, "plan") && !$.t(self.role))) {
      return $.dictOf(["action", "plan"]);
    }
    result = $.dict($.kw({ action: self.action, role: self.role, label: $.attr(self, "label") }));
    if ((self.word != null)) {
      $.setitem(result, "word", self.word);
    }
    return result;
  }
  read(data, request, where) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [data, request, where] = $.bindKw(arguments, ["data", "request", "where"]);
    if (where === undefined) where = "routine step";
    const cls = this.__class__ ?? this;
    let action, role, label, step, exc, extra, detail, $t1;
    if ($.eq(data, $.dictOf(["action", "plan"]))) {
      return cls("plan");
    }
    if (!$.isinstance(data, $.dict)) {
      throw RoutineError(($.fmt(where) + ": expected an object, not " + $.fmt($.type(data).__name__)));
    }
    [action, role, label] = $.unpack($.tup(data.get("action"), data.get("role"), data.get("label")), 3);
    if (!$.in_(action, $.tup("press", "focus", "type", "plan"))) {
      throw RoutineError(($.fmt(where) + ": unknown action " + $.fmt(action, "", "r") + "; a step is press, focus, type or plan"));
    }
    if ((!$.isinstance(role, $.str) || !$.in_(role, ACTIONABLE))) {
      throw RoutineError(($.fmt(where) + ": role " + $.fmt(role, "", "r") + " is not one a routine can replay"));
    }
    if (!$.t(_public_line(label, 200))) {
      throw RoutineError(($.fmt(where) + ": the label must be 1-200 printable characters with nothing secret in it"));
    }
    step = cls(action, role, label, data.get("word"));
    if ($.eq(action, "type")) {
      if (!$.t(_search_field($.dictOf(["role", role], ["title", label])))) {
        throw RoutineError(($.fmt(where) + ": " + $.fmt(label, "", "r") + " is not a search field, so a typed word cannot be replayed"));
      }
      try {
        _word(request, step.word);
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, $.ValueError)) {
          exc = $e;
          throw $.thrown(RoutineError(($.fmt(where) + ": " + $.fmt(exc))), null);
        } else {
          throw $e1;
        }
      }
    } else if ($.in_("word", data)) {
      throw RoutineError(($.fmt(where) + ": only a type step carries a word"));
    }
    if (!$.eq(data, step.payload())) {
      extra = $.sorted($.sub($.setOf_(data), $.setOf_(step.payload())));
      detail = ($.t(extra) ? ("unexpected field " + $.fmt($m.join(", ", $.map($.repr, extra)))) : "the step does not say what it does");
      throw RoutineError(($.fmt(where) + ": " + $.fmt(detail)));
    }
    return step;
  }
  resolve(table, request) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table, request] = $.bindKw(arguments, ["table", "request"]);
    const self = this;
    let matches, n, el, line, cmd;
    if (($.eq(self.action, "plan") || $.t(table.truncated))) {
      return null;
    }
    matches = (() => { const $r = []; for (const [n, el] of $.iter(table.elements.items())) { if (!($.eq($.getitem(el, "role"), self.role) && $.eq(element_name(el), $.attr(self, "label")))) continue; $r.push($.tup(n, el)); } return $r; })();
    if (!$.eq($.len(matches), 1)) {
      return null;
    }
    [n, el] = $.unpack($.getitem(matches, 0), 2);
    if (((el.get("enabled") === false) || $.t(element_dialog(el)) || $.t(_blind_dialog(el)))) {
      return null;
    }
    line = ($.fmt(self.action) + " #" + $.fmt(n));
    if ($.eq(self.action, "type")) {
      if (!$.t(_search_field(el))) {
        return null;
      }
      line = $.iadd(line, $.add(" ", quote(_word(request, self.word))));
    }
    cmd = parse_line(line, $.kw({ width: table.width, height: table.height, elements: table }));
    return ($.isinstance(cmd, Command) ? cmd : null);
  }
});
$.dataclass(Step, [["action"], ["role", ""], ["label", ""], ["word", null]], {"frozen": true});
$.classmethod(Step, "read");
Step.__module__ = "freefall.tasks.routines";
Routine = $.cls(class Routine extends $.PyObject {
  payload() {
    const self = this;
    return $.dict($.kw({ request: $.attr(self, "request"), target: self.target, steps: (() => { const $r = []; for (const step of $.iter(self.steps)) { $r.push(step.payload()); } return $r; })() }));
  }
  read(data, where) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [data, where] = $.bindKw(arguments, ["data", "where"]);
    if (where === undefined) where = "routine";
    const cls = this.__class__ ?? this;
    let request, target, steps, $t1;
    if ((!$.isinstance(data, $.dict) || !$.eq($.setOf_(data), $.setOf("request", "target", "steps")))) {
      throw RoutineError(($.fmt(where) + ": a plan holds exactly request, target and steps"));
    }
    [request, target, steps] = $.unpack($.tup($.getitem(data, "request"), $.getitem(data, "target"), $.getitem(data, "steps")), 3);
    if (!$.t(_public_line(request, 512))) {
      throw RoutineError(($.fmt(where) + ": the request must be 1-512 printable characters with nothing secret in it"));
    }
    if ($.any((function* ($first) { for (const r of $.iter($first)) { yield SENSITIVE_FIELD.search(r); } })($.iter(readings(request))))) {
      throw RoutineError(($.fmt(where) + ": the request reads like it holds a secret, so it is never saved"));
    }
    if (!$.t(_public_line(target, 256))) {
      throw RoutineError(($.fmt(where) + ": the target must be 1-256 printable characters with nothing secret in it"));
    }
    if ((!$.isinstance(steps, $.list) || !($.le(1, ($t1 = $.len(steps))) && $.le($t1, MAX_STEPS)))) {
      throw RoutineError(($.fmt(where) + ": a plan needs 1-" + $.fmt(MAX_STEPS) + " steps"));
    }
    return cls(request, target, $.tuple((function* ($first) { for (const [k, step] of $.iter($first)) { yield Step.read(step, request, $.kw({ where: ($.fmt(where) + " step " + $.fmt(k)) })); } })($.iter($.enumerate(steps, 1)))));
  }
});
$.dataclass(Routine, [["request"], ["target"], ["steps"]], {"frozen": true});
$.classmethod(Routine, "read");
Routine.__module__ = "freefall.tasks.routines";
Recording = $.cls(class Recording extends $.PyObject {
  acknowledge(cmd, hit) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, hit] = $.bindKw(arguments, ["cmd", "hit"]);
    if (hit === undefined) hit = null;
    const self = this;
    let el, action, word, $t1;
    if ((!$.t(self.eligible) || !$.in_(cmd.verb, MUTATING))) {
      return null;
    }
    if (($.ge($.len(self.steps), MAX_STEPS) || $.eq(cmd.verb, "type") || $.in_("dictation_id", cmd.args))) {
      self.eligible = false;
      return null;
    }
    el = command_element(cmd);
    action = ($.t(el) ? $m.removeprefix(cmd.verb, "el_") : "plan");
    if ((hit != null)) {
      el = hit;
    }
    if (($.eq(cmd.verb, "click") && $.eq($.getitem(cmd.args, "button"), "left") && $.eq($.getitem(cmd.args, "count"), 1))) {
      [el, action] = $.unpack($.tup(hit, "press"), 2);
    }
    word = null;
    if ($.eq(cmd.verb, "el_type")) {
      try {
        if ((!$.t(el) || !$.t(_search_field(el)))) {
          self.eligible = false;
          return null;
        }
        word = $.add($m.index($m.split($.attr(self, "request")), $.getitem(cmd.args, "text")), 1);
        _word($.attr(self, "request"), word);
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, $.ValueError)) {
          self.eligible = false;
          return null;
        } else {
          throw $e1;
        }
      }
    }
    if ((!$.t(el) || !$.in_($.getitem(el, "role"), ACTIONABLE) || !$.t(element_name(el)) || $.t(element_dialog(el)) || $.t(_blind_dialog(el)))) {
      $m.append(self.steps, Step("plan"));
    } else {
      $m.append(self.steps, Step(action, $.getitem(el, "role"), element_name(el), word));
    }
  }
  candidate(status) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [status] = $.bindKw(arguments, ["status"]);
    const self = this;
    if ((!$.eq(status, "done") || !$.t(self.eligible) || !$.t(self.steps) || !$.t(_valid_goal($.attr(self, "request"), self.target)))) {
      return null;
    }
    if (!$.all((function* ($first) { for (const s of $.iter($first)) { if (!$.t(s.role)) continue; yield _public_line($.attr(s, "label"), 200); } })($.iter(self.steps)))) {
      return null;
    }
    return Routine($.attr(self, "request"), self.target, $.tuple(self.steps));
  }
});
$.dataclass(Recording, [["request"], ["target"], ["steps", null, () => $.call($.list)], ["eligible", true]], {});
Recording.__module__ = "freefall.tasks.routines";
export const $set = (name, value) => {
  switch (name) {
    case "_blind_dialog": _blind_dialog = value; break;
    case "_public_line": _public_line = value; break;
    case "_search_field": _search_field = value; break;
    case "_word": _word = value; break;
    case "_valid_goal": _valid_goal = value; break;
    case "MAX_STEPS": MAX_STEPS = value; break;
    case "DIALOG_ANSWER": DIALOG_ANSWER = value; break;
    case "RoutineError": RoutineError = value; break;
    case "Step": Step = value; break;
    case "Routine": Routine = value; break;
    case "Recording": Recording = value; break;
    default: throw new $.AttributeError(name);
  }
};
