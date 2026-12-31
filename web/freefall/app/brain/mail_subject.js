import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as re from "../../py/re.js";
export const __name__ = "freefall.brain.mail_subject";
export let SUBJECT_TITLE, _PREFIX, _TASK_SUBJECT, _TEXT_ROLES, _MOVERS, _KEEP_FOCUS, REFUSED, DONE_REFUSED;
SUBJECT_TITLE = "Mail.subjectField";
_PREFIX = re.compile("^\\s*(?:re|fwd?|aw|wg|tr|sv|vs|rv|antw)\\s*:", re.I);
_TASK_SUBJECT = re.compile("\\bsubject\\b|\\bbetreff\\b|\\bobjet\\b|\\basunto\\b|\\boggetto\\b", re.I);
_TEXT_ROLES = $.frozenset($.setOf("AXTextField", "textfield", "AXTextArea", "textarea"));
_MOVERS = $.frozenset($.setOf("click", "double", "el_press", "el_focus", "press", "open", "drag"));
_KEEP_FOCUS = $.tup($.setOf("cmd", "a"), $.setOf("ctrl", "a"));
REFUSED = "{line} was not run: #{n} is the Subject field of this reply, which already holds its subject, and the task names no subject to change. Type the message into the message body instead: {how}.";
DONE_REFUSED = "You wrote done, but text typed in this task went into the Subject field of the reply (#{n}), which the task did not ask to change, so the message went out with that subject. Do not write done; tell the user what was sent.";
export function is_subject(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let name, $t1, $t2;
  if ((!$.isinstance(el, $.dict) || !$.in_(el.get("role"), _TEXT_ROLES))) {
    return false;
  }
  if ($.in_(SUBJECT_TITLE, $.tup(el.get("id"), el.get("title"), el.get("label")))) {
    return true;
  }
  name = $m.join(" ", $m.split($.str(($.t($t2 = el.get("title")) ? $t2 : ($.t($t1 = el.get("label")) ? $t1 : "")))));
  return $.eq($m.rstrip($m.casefold(name), ":"), "subject");
}
export function kept_subject(el, task) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, task] = $.bindKw(arguments, ["el", "task"]);
  let value, $t1;
  if ((!$.t(is_subject(el)) || $.t(_TASK_SUBJECT.search(($.t($t1 = task) ? $t1 : ""))))) {
    return false;
  }
  value = el.get("value");
  return ($.isinstance(value, $.str) && $.bool(_PREFIX.match(value)));
}
export function _focused_after(lines) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [lines] = $.bindKw(arguments, ["lines"]);
  let r;
  for (r of $.iter($.reversed(lines))) {
    if (!$.t($.getattr(r, "ok", false))) {
      continue;
    }
    if ($.in_(r.verb, $.tup("el_focus", "el_press", "el_type"))) {
      return r.element;
    }
    if (($.eq(r.verb, "press") && $.in_($.setOf_($.attr(r, "keys")), _KEEP_FOCUS))) {
      continue;
    }
    if ($.in_(r.verb, _MOVERS)) {
      return null;
    }
  }
  return null;
}
export function typing_into(verb, element, lines) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [verb, element, lines] = $.bindKw(arguments, ["verb", "element", "lines"]);
  if ($.eq(verb, "el_type")) {
    return element;
  }
  if ($.eq(verb, "type")) {
    return _focused_after(lines);
  }
  return null;
}
export function typed_into_subject(lines, task) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [lines, task] = $.bindKw(arguments, ["lines", "task"]);
  let i, r, el, $t1;
  for ([i, r] of $.iter($.enumerate(lines))) {
    if ((!$.t($.getattr(r, "ok", false)) || !$.in_(r.verb, $.tup("type", "el_type")) || !$.t($m.strip($.str(($.t($t1 = r.text) ? $t1 : "")))))) {
      continue;
    }
    el = typing_into(r.verb, r.element, $.slice(lines, null, i));
    if ($.t(kept_subject(el, task))) {
      return el;
    }
  }
  return null;
}
export const $set = (name, value) => {
  switch (name) {
    case "is_subject": is_subject = value; break;
    case "kept_subject": kept_subject = value; break;
    case "_focused_after": _focused_after = value; break;
    case "typing_into": typing_into = value; break;
    case "typed_into_subject": typed_into_subject = value; break;
    case "SUBJECT_TITLE": SUBJECT_TITLE = value; break;
    case "_PREFIX": _PREFIX = value; break;
    case "_TASK_SUBJECT": _TASK_SUBJECT = value; break;
    case "_TEXT_ROLES": _TEXT_ROLES = value; break;
    case "_MOVERS": _MOVERS = value; break;
    case "_KEEP_FOCUS": _KEEP_FOCUS = value; break;
    case "REFUSED": REFUSED = value; break;
    case "DONE_REFUSED": DONE_REFUSED = value; break;
    default: throw new $.AttributeError(name);
  }
};
