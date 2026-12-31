import * as $ from "../../py/rt.js";
import * as re from "../../py/re.js";
import { risky_task } from "./table_proof.js";
export const __name__ = "freefall.brain.say_turn";
export let QUESTION_MARKS, CONFIRM_ASK, USER_ASK, REFUSAL, POLITE_ASK, SAY_ONLY_FEEDBACK, ACT_KINDS, SAID_CONFIRM;
QUESTION_MARKS = $.tup("?", "¿", "？");
CONFIRM_ASK = re.compile("\\b(?:please\\s+confirm|can\\s+you\\s+confirm|could\\s+you\\s+confirm|confirm\\s+(?:that|before|you|if|whether)|do\\s+you\\s+want\\s+me\\s+to|would\\s+you\\s+like\\s+me\\s+to|should\\s+i|shall\\s+i|are\\s+you\\s+sure|(?:is\\s+it\\s+)?ok(?:ay)?\\s+(?:if\\s+i|to)|may\\s+i)\\b", re.IGNORECASE);
USER_ASK = re.compile("\\b(?:please|let\\s+me\\s+know|tell\\s+me|could\\s+you|can\\s+you|would\\s+you|i\\s+need\\s+you\\s+to|s'il\\s+(?:te|vous)\\s+pla[iî]t|por\\s+favor|bitte)\\b", re.IGNORECASE);
REFUSAL = re.compile("\\b(?:can['’]?t|cannot|can\\s+not|won['’]?t|unable|not\\s+able|not\\s+allowed|blocked|denied|refus\\w*|need\\s+your|your\\s+password|your\\s+code|your\\s+permission)\\b", re.IGNORECASE);
POLITE_ASK = re.compile("\\b(?:m[öo]chten\\s+sie|w[üu]rden\\s+sie|k[öo]nnen\\s+sie|soll\\s+ich|voulez-vous|souhaitez-vous|pourriez-vous|voudriez-vous|puis-je|dois-je|desea|quiere\\s+que|podr[íi]a\\s+usted|le\\s+gustar[íi]a)\\b", re.IGNORECASE);
SAY_ONLY_FEEDBACK = "You only said {said!r} and wrote no command, and a reply with only say lines ends the task. The task is not done: write the next command now. Use say alone only to ask the user a question you cannot answer from the screen.";
export function is_question(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return $.any((function* ($first) { for (const q of $.iter($first)) { yield $.in_(q, text); } })($.iter(QUESTION_MARKS)));
}
export function asks_to_confirm(text, task) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, task] = $.bindKw(arguments, ["text", "task"]);
  let $t1;
  return ($.t($t1 = $.bool(CONFIRM_ASK.search(text))) ? risky_task(task) : $t1);
}
export function narration(said, task, question_task) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [said, task, question_task] = $.bindKw(arguments, ["said", "task", "question_task"]);
  let asks, $t1;
  if (($.t(question_task) || !$.t(said))) {
    return false;
  }
  asks = $.tup(CONFIRM_ASK, USER_ASK, REFUSAL, POLITE_ASK);
  return !$.any((function* ($first) { for (const s of $.iter($first)) { yield ($.t($t1 = is_question(s)) ? $t1 : $.any((function* ($first) { for (const r of $.iter($first)) { yield r.search(s); } })($.iter(asks)))); } })($.iter(said)));
}
ACT_KINDS = $.dictOf(["delete", re.compile("\\b(?:delete\\w*|remov\\w*|trash\\w*|eras\\w*|bin)\\b", re.I)], ["send", re.compile("\\b(?:send\\w*|sent|reply\\w*|replies|forward\\w*|post|submit\\w*)\\b", re.I)], ["purchase", re.compile("\\b(?:buy\\w*|purchas\\w*|order\\w*|check ?out|subscri\\w*)\\b", re.I)], ["payment", re.compile("\\b(?:pay|pays|paying|payment\\w*|charge\\w*)\\b", re.I)]);
SAID_CONFIRM = "the model asks: ";
export function act_kinds(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let $t1;
  return $.frozenset((function* ($first) { for (const [k, rx] of $.iter($first)) { if (!$.t(rx.search(($.t($t1 = text) ? $t1 : "")))) continue; yield k; } })($.iter(ACT_KINDS.items())));
}
export function confirm_ask(said, task) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [said, task] = $.bindKw(arguments, ["said", "task"]);
  let task_kinds, line;
  task_kinds = act_kinds(task);
  for (line of $.iter($.reversed(said))) {
    if (($.t(CONFIRM_ASK.search(line)) && $.t($.and_(act_kinds(line), task_kinds)))) {
      return line;
    }
  }
  return null;
}
export const $set = (name, value) => {
  switch (name) {
    case "is_question": is_question = value; break;
    case "asks_to_confirm": asks_to_confirm = value; break;
    case "narration": narration = value; break;
    case "act_kinds": act_kinds = value; break;
    case "confirm_ask": confirm_ask = value; break;
    case "QUESTION_MARKS": QUESTION_MARKS = value; break;
    case "CONFIRM_ASK": CONFIRM_ASK = value; break;
    case "USER_ASK": USER_ASK = value; break;
    case "REFUSAL": REFUSAL = value; break;
    case "POLITE_ASK": POLITE_ASK = value; break;
    case "SAY_ONLY_FEEDBACK": SAY_ONLY_FEEDBACK = value; break;
    case "ACT_KINDS": ACT_KINDS = value; break;
    case "SAID_CONFIRM": SAID_CONFIRM = value; break;
    default: throw new $.AttributeError(name);
  }
};
