import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as json from "../../py/json.js";
import { Protocol, runtime_checkable } from "../../py/typing.js";
import { scrub_secrets } from "../typed_text.js";
export const __name__ = "freefall.decide.base";
export let __all__, MalformedDecision, _NO_CREDIT_CODES, Question, Answer, Decider, LINES_THAT_RAN, LINES_THAT_RAN_LAST;
__all__ = ["Question", "Answer", "Decider", "Frame", "addressed_to_agent", "target", "step_done", "lines_that_ran", "lines_that_ran_text", "risk", "needs_replan", "MalformedDecision", "http_refusal"];
MalformedDecision = $.cls(class MalformedDecision extends $.ValueError {
  __init__(...$args) {
    let [args, status] = $.params($args, [], true, ["status"], false);
    if (status === undefined) status = null;
    const self = this;
    super.__init__(...$.spread(args));
    self.status = status;
  }
});
MalformedDecision.__module__ = "freefall.decide.base";
_NO_CREDIT_CODES = $.frozenset($.setOf("insufficient_quota", "billing_hard_limit_reached", "billing_not_active"));
export function _no_credit(response) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [response] = $.bindKw(arguments, ["response"]);
  let error, $t1;
  if ($.eq(response.status_code, 402)) {
    return true;
  }
  try {
    error = response.json().get("error");
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.ValueError) || $.isinstance($e, $.RecursionError) || $.isinstance($e, $.AttributeError)) {
      return false;
    } else {
      throw $e1;
    }
  }
  if (!$.isinstance(error, $.dict)) {
    return false;
  }
  return $.any((function* ($first) { for (const v of $.iter($first)) { yield ($.isinstance(v, $.str) && $.in_(v, _NO_CREDIT_CODES)); } })($.iter($.tup(error.get("code"), error.get("type")))));
}
export function http_refusal(label, response) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [label, response] = $.bindKw(arguments, ["label", "response"]);
  let code, no_credit, text, ProviderError, parse_retry_after;
  ProviderError = $.module("freefall.providers.base").ProviderError;
  parse_retry_after = $.module("freefall.providers.base").parse_retry_after;
  code = response.status_code;
  no_credit = _no_credit(response);
  text = $.add(($.fmt(label) + " answered HTTP " + $.fmt(code)), ($.t(no_credit) ? " (no credit left)" : ""));
  if (($.eq(code, 408) || ($.eq(code, 429) && !$.t(no_credit)) || $.ge(code, 500))) {
    return ProviderError(text, $.kw({ status: code, retry_after: parse_retry_after($.attr(response, "headers").get("retry-after")) }));
  }
  return MalformedDecision(text, $.kw({ status: code }));
}
Question = $.cls(class Question extends $.PyObject {
});
$.dataclass(Question, [["name"], ["kind"], ["instructions"], ["options", null], ["levels", null]], {});
Question.__module__ = "freefall.decide.base";
Answer = $.cls(class Answer extends $.PyObject {
});
$.dataclass(Answer, [["name"], ["kind"], ["probability", null], ["choice", null], ["probabilities", null], ["score", null], ["latency_ms", 0.0], ["backend", ""], ["confidence", null]], {"floats": ["probability", "score", "latency_ms", "confidence"]});
Answer.__module__ = "freefall.decide.base";
Decider = $.cls(class Decider extends $.PyObject {
  *decide(...$args) {
    let [questions, text, images, state] = $.params($args, ["questions"], false, ["text", "images", "state"], false);
    if (text === undefined) text = "";
    if (images === undefined) images = $.tup();
    if (state === undefined) state = null;
    const self = this;
  }
});
Decider.__module__ = "freefall.decide.base";
Decider.__protocol__ = ["name", "decide"];
Decider.__runtime_protocol__ = true;
export function addressed_to_agent() {
  return Question($.kw({ name: "addressed_to_agent", kind: "predicate", instructions: "Is this transcript chunk a request or instruction addressed to the computer assistant (as opposed to background talk, a phone call, or the user talking to someone else)?" }));
}
export function target(options) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [options] = $.bindKw(arguments, ["options"]);
  return Question($.kw({ name: "target", kind: "choice", instructions: "The user referred to something on screen (for example 'this' or 'that'). Which candidate element do they most likely mean?", options }));
}
export function step_done() {
  return Question($.kw({ name: "step_done", kind: "predicate", instructions: "Looking at the latest screenshot, has the expected effect described in the text happened?" }));
}
LINES_THAT_RAN = "\nLines that ran (oldest first): ";
LINES_THAT_RAN_LAST = 12;
export function lines_that_ran_text(confirmed) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [confirmed] = $.bindKw(arguments, ["confirmed"]);
  let lines;
  lines = $.slice((() => { const $r = []; for (const c of $.iter(confirmed)) { if (!!($.eq(c, "done") || $m.startswith(c, $.tup("done ", "done(")))) continue; $r.push(c); } return $r; })(), $.neg(LINES_THAT_RAN_LAST));
  lines = (() => { const $r = []; for (const c of $.iter(lines)) { $r.push(scrub_secrets(c)); } return $r; })();
  return ($.t(lines) ? $.add(LINES_THAT_RAN, json.dumps(lines, $.kw({ ensure_ascii: false }))) : "");
}
export function lines_that_ran(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let at, lines, _, $t1;
  at = $m.find(text, LINES_THAT_RAN);
  if ($.lt(at, 0)) {
    return [];
  }
  try {
    [lines, _] = $.unpack(json.JSONDecoder().raw_decode(text, $.add(at, $.len(LINES_THAT_RAN))), 2);
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.ValueError)) {
      return [];
    } else {
      throw $e1;
    }
  }
  return ($.isinstance(lines, $.list) ? (() => { const $r = []; for (const x of $.iter(lines)) { $r.push($.str(x)); } return $r; })() : []);
}
export function risk(levels) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [levels] = $.bindKw(arguments, ["levels"]);
  if (levels === undefined) levels = 5;
  return Question($.kw({ name: "risk", kind: "score", instructions: "Is executing this computer action right now irreversible and high-risk? High only for: sending a message, email or post (pressing Send, or Return in a message box), deleting files or data, purchases and payments, entering a password or other credentials. Everything else is low, even when it changes something: opening, navigating, scrolling, typing into ordinary fields, editing a draft, saving, closing or quitting an app, dragging, copying, pasting.", levels }));
}
export function page_loading() {
  return Question($.kw({ name: "page_loading", kind: "predicate", instructions: "Is a page or app in the screenshot still loading? Yes: a spinner, a progress bar, a blank or half-drawn page, or grey placeholder blocks where content will appear. No: the page or window is fully drawn, even if it shows an error." }));
}
export function sheet_opening() {
  return Question($.kw({ name: "sheet_opening", kind: "predicate", instructions: "Is a dialog, sheet, menu or popover in the screenshot caught partway through opening or closing? Yes: it is faded, cut off at an edge or drawn mid-slide. No: it is fully drawn, or none is on screen." }));
}
export function agent_acting() {
  return Question($.kw({ name: "agent_acting", kind: "predicate", instructions: "Is an assistant or agent in the screenshot still writing its reply or still working? Yes: a typing indicator, a stop or cancel button next to a reply in progress, or a 'thinking' or 'working' label. No: its reply is finished, or no assistant is on screen." }));
}
export function needs_replan() {
  return Question($.kw({ name: "needs_replan", kind: "predicate", instructions: "Given the latest screenshot and the plan in the text, is the plan stale (the screen changed in a way that makes the remaining steps wrong, e.g. a dialog, error, login wall or a different app appeared)?" }));
}
export const $set = (name, value) => {
  switch (name) {
    case "_no_credit": _no_credit = value; break;
    case "http_refusal": http_refusal = value; break;
    case "addressed_to_agent": addressed_to_agent = value; break;
    case "target": target = value; break;
    case "step_done": step_done = value; break;
    case "lines_that_ran_text": lines_that_ran_text = value; break;
    case "lines_that_ran": lines_that_ran = value; break;
    case "risk": risk = value; break;
    case "page_loading": page_loading = value; break;
    case "sheet_opening": sheet_opening = value; break;
    case "agent_acting": agent_acting = value; break;
    case "needs_replan": needs_replan = value; break;
    case "__all__": __all__ = value; break;
    case "MalformedDecision": MalformedDecision = value; break;
    case "_NO_CREDIT_CODES": _NO_CREDIT_CODES = value; break;
    case "Question": Question = value; break;
    case "Answer": Answer = value; break;
    case "Decider": Decider = value; break;
    case "LINES_THAT_RAN": LINES_THAT_RAN = value; break;
    case "LINES_THAT_RAN_LAST": LINES_THAT_RAN_LAST = value; break;
    default: throw new $.AttributeError(name);
  }
};
