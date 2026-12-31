import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as re from "../../py/re.js";
export const __name__ = "freefall.brain.done_plan";
export let LOOK_BACK, _CHECK, _BY_ACTION, _NOT_YET, _SENTENCE;
LOOK_BACK = 2;
_CHECK = re.compile("\\b(?:i['‘’]?ll|i\\s+will|let\\s+me|i\\s+(?:want|need)\\s+to|need\\s+to|then|first)\\s+(?:now\\s+|also\\s+|first\\s+)?(?:confirm|verify|double[- ]check|make\\s+sure|check\\s+(?:that|whether|if|it|again|the\\s+result))\\b|\\bbefore\\s+(?:finishing|i\\s+finish|writing\\s+done|i\\s+write\\s+done|calling\\s+it\\s+done)\\b", re.IGNORECASE);
_BY_ACTION = re.compile("\\bby\\s+\\w+ing\\b|\\b(?:press|click|type|save|select|open|retype|close|choose|switch)\\b", re.IGNORECASE);
_NOT_YET = re.compile("\\bnot\\s+(?:yet|been)\\s+(?:confirmed|saved|created|set|added|applied|done)\\b|\\bstill\\s+(?:being\\s+\\w+|needs?\\s+to|has\\s+to|to\\s+be)\\b|\\b(?:needs?|has|have)\\s+to\\s+be\\s+(?:set|changed|\\d)|\\bi\\s+(?:still\\s+)?need\\s+to\\s+(?:set|change|adjust|update|select|choose|pick)\\b|\\bso\\s+i['‘’]?ll\\s+\\w+(?:\\s+\\w+){0,6}\\s+to\\s+(?:adjust|change|set)\\b", re.IGNORECASE);
_SENTENCE = re.compile("(?<=[.!?;])\\s+|\\n+");
export function latest_words(replies) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [replies] = $.bindKw(arguments, ["replies"]);
  let prose;
  for (prose of $.iter($.reversed($.slice(replies, $.neg(LOOK_BACK))))) {
    if ($.any((function* ($first) { for (const p of $.iter($first)) { yield $m.strip(p); } })($.iter(prose)))) {
      return prose;
    }
  }
  return [];
}
export function _looks_again(sentence) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [sentence] = $.bindKw(arguments, ["sentence"]);
  return ($.bool(_CHECK.search(sentence)) && !$.t(_BY_ACTION.search($.slice(sentence, _CHECK.search(sentence).start()))));
}
export function pending_step(replies) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [replies] = $.bindKw(arguments, ["replies"]);
  let sentences;
  sentences = (() => { const $r = []; for (const t of $.iter(latest_words(replies))) { for (const s of $.iter($m.split(_SENTENCE, t))) { if (!$.t($m.strip(s))) continue; $r.push(s); } } return $r; })();
  if ($.any((function* ($first) { for (const s of $.iter($first)) { yield _looks_again(s); } })($.iter(sentences)))) {
    return "the planner's last words say it will check the result first";
  }
  if ($.any((function* ($first) { for (const s of $.iter($first)) { yield _NOT_YET.search(s); } })($.iter(sentences)))) {
    return "the planner's last words say a part is not done yet";
  }
  return null;
}
export const $set = (name, value) => {
  switch (name) {
    case "latest_words": latest_words = value; break;
    case "_looks_again": _looks_again = value; break;
    case "pending_step": pending_step = value; break;
    case "LOOK_BACK": LOOK_BACK = value; break;
    case "_CHECK": _CHECK = value; break;
    case "_BY_ACTION": _BY_ACTION = value; break;
    case "_NOT_YET": _NOT_YET = value; break;
    case "_SENTENCE": _SENTENCE = value; break;
    default: throw new $.AttributeError(name);
  }
};
