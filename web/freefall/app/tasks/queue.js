import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as re from "../../py/re.js";
export const __name__ = "freefall.tasks.queue";
export let MAX_ITEMS, ITEM, BOX, ALL_CHECKED, AllChecked, HEADING, CJK_HEADING, CJK_NUMBER, CJK_ITEM, CJK_PAIRS, HAN_NUMBERS, CJK_DEPENDENCY, CJK_COUNT, CJK_REFERENCE, KEEP_GOING, OK, SKIPPED, ASKED, STOPPED, FAILED, TaskList, ListResult;
MAX_ITEMS = 20;
ITEM = re.compile("^\\s*(?:\\d{1,2}[.)]|[-*•])\\s+(?P<text>\\S.*?)\\s*$");
BOX = re.compile("^\\[(?P<mark>[ xX])\\]\\s+(?P<text>\\S.*)$");
ALL_CHECKED = "nothing to do: every task in the list is already checked off";
const $default1_message = ALL_CHECKED;
AllChecked = $.cls(class AllChecked extends $.ValueError {
  __init__(message) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [message] = $.bindKw(arguments, ["message"]);
    if (message === undefined) message = $default1_message;
    const self = this;
    super.__init__(message);
  }
});
AllChecked.__module__ = "freefall.tasks.queue";
HEADING = re.compile("^\\s*(?:please[,\\s]+)?(?:(?:do|run)\\s+(?:these|the following)(?:\\s+(?:tasks|things))?|(?:my\\s+)?(?:tasks|to-?dos|todo list|to do list))(?:\\s+(?:in order|one (?:after|by) (?:another|one)|for me))?\\s*:\\s*$", re.I);
CJK_HEADING = re.compile("(?:任务清单|任务列表|任務清單|任務列表|タスク一覧|タスクリスト)\\s*[:：]");
CJK_NUMBER = "(?:[0-9０-９]{1,2}|[一二三四五六七八九十]{1,2})";
CJK_ITEM = re.compile(("(?:（(?P<wrapped>" + $.fmt(CJK_NUMBER) + ")）|(?P<plain>" + $.fmt(CJK_NUMBER) + ")[、．.）)])\\s*(?P<text>\\S.*)"));
CJK_PAIRS = $.tup($.tup("“", "”"), $.tup("‘", "’"), $.tup("「", "」"), $.tup("『", "』"), $.tup("《", "》"), $.tup("〈", "〉"), $.tup("(", ")"), $.tup("（", "）"));
HAN_NUMBERS = (() => { const $r = $.dictOf(); for (const [i, label] of $.iter($.enumerate($m.split("一 二 三 四 五 六 七 八 九 十 十一 十二 十三 十四 十五 十六 十七 十八 十九 二十"), 1))) { $r.set(label, i); } return $r; })();
CJK_DEPENDENCY = re.compile("^(?:如果|若|假如|仅当|僅當|只有|除非|否则|否則|然后|然後|才|もし|ただし)|[后後]\\s*(?:[,，、;；]|$|再|才|请|請|方可|发[送给]|發[送給]|下单|下單|に)|[时時]\\s*(?:才|のみ|だけ|[,，、])|的[话話](?:[,，、]|就|才|$)|方可|前(?:请勿|請勿|不要|不得|不能)|場合|たら|なら|れば|てから|までは|\\b(?:if|unless|when|then|otherwise)\\b", re.I);
CJK_COUNT = "[0-9０-９一二三四五六七八九十两兩]{1,2}\\s*";
CJK_REFERENCE = re.compile(("下列|如下|下記|上記|原样|原樣|上一[行条條项項]|前の行|(?:下面|[后後]面|以下)的?\\s*" + $.fmt(CJK_COUNT) + "[点點](?![钟鐘半整0-9０-９])|(?:下面|[后後]面|以下|次の|下の)(?:的|の)?\\s*(?:" + $.fmt(CJK_COUNT) + ")?(?:[行句条條项項段文]|内容|內容|テキスト|リスト|$)"));
KEEP_GOING = re.compile("^\\s*(?:please[,\\s]+)?(?:keep going|continue|carry on|go on|(?:do not|don'?t|never) stop)(?:\\s+even)?\\s+(?:if|when|on|after)(?:\\s+(?:one|a task|any task|one of them|any of them|a step|any|anything|something|it))?\\s+(?:fails?|failed|errors?|failures?|goes wrong|is refused|gets refused|refusals?)[\\s.!]*$", re.I);
OK = "done";
SKIPPED = "skipped";
ASKED = "asked";
STOPPED = "stopped";
FAILED = "failed";
TaskList = $.cls(class TaskList extends $.PyObject {
});
$.dataclass(TaskList, [["items"], ["keep_going", false], ["checked", null, () => $.call($.list)]], {});
TaskList.__module__ = "freefall.tasks.queue";
export function _cjk_list(...$args) {
  let [lines, japanese] = $.params($args, ["lines"], false, ["japanese"], false);
  let items, expected, line, match, number, index, text, $t1, $t2;
  if (!($.le(2, ($t1 = $.len(lines))) && $.le($t1, MAX_ITEMS))) {
    return null;
  }
  items = [];
  for ([expected, line] of $.iter($.enumerate(lines, 1))) {
    match = CJK_ITEM.fullmatch($m.strip(line));
    if (!$.t(match)) {
      return null;
    }
    number = ($.t($t2 = $.getitem(match, "wrapped")) ? $t2 : $.getitem(match, "plain"));
    index = ($m.isdecimal(number) ? $.int(number) : HAN_NUMBERS.get(number));
    text = $.getitem(match, "text");
    if ((!$.eq(index, expected) || !$m.isalpha($.getitem(text, 0)) || $m.endswith(text, $.tup(":", "：", ",", "，", "、")))) {
      return null;
    }
    if (($m.startswith(text, "再") && !($.t(japanese) && $.t(re.search("[ぁ-ゖァ-ヺ]", text))))) {
      return null;
    }
    if (($.t(CJK_DEPENDENCY.search(text)) || $.t(CJK_REFERENCE.search(text)))) {
      return null;
    }
    if (($.t($.mod($m.count(text, "\""), 2, $.percent)) || $.t($.mod($m.count(text, "`"), 2, $.percent)) || $.any((function* ($first) { for (const [a, b] of $.iter($first)) { yield !$.eq($m.count(text, a), $m.count(text, b)); } })($.iter(CJK_PAIRS))))) {
      return null;
    }
    $m.append(items, text);
  }
  return TaskList(items);
}
export function split(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let items, checked, keep_going, lines, owner, owner_indent, i, line, m, indent, box, $t1, $t2;
  items = [];
  checked = [];
  keep_going = false;
  lines = (() => { const $r = []; for (const ln of $.iter($m.splitlines(($.t($t1 = text) ? $t1 : "")))) { if (!$.t($m.strip(ln))) continue; $r.push(ln); } return $r; })();
  if (($.t(lines) && $.t(CJK_HEADING.fullmatch($m.strip($.getitem(lines, 0)))))) {
    return _cjk_list($.slice(lines, 1), $.kw({ japanese: $m.startswith($m.lstrip($.getitem(lines, 0)), "タスク") }));
  }
  owner = null;
  owner_indent = 0;
  for ([i, line] of $.iter($.enumerate(lines))) {
    if ($.t((m = ITEM.match(line)))) {
      indent = ($.len(line) - $.len($m.lstrip(line)));
      box = BOX.match($.getitem(m, "text"));
      if (((owner != null) && $.gt(indent, owner_indent) && !$.t(box))) {
        $t2 = -1;
        $.setitem(owner, $t2, $.iadd($.getitem(owner, $t2), $.add("\n", $m.rstrip(line))));
        continue;
      }
      if ($.t(box)) {
        owner = ($.eq($.getitem(box, "mark"), " ") ? items : checked);
        $m.append(owner, $.getitem(box, "text"));
      } else {
        owner = items;
        $m.append(owner, $.getitem(m, "text"));
      }
      owner_indent = indent;
    } else if ($.t(KEEP_GOING.match(line))) {
      keep_going = true;
    } else if (($.eq(i, 0) && $.t(HEADING.match(line)))) {
      continue;
    } else {
      return null;
    }
  }
  if (($.lt(($.len(items) + $.len(checked)), 2) || $.gt($.len(items), MAX_ITEMS))) {
    return null;
  }
  return TaskList(items, keep_going, checked);
}
export function from_texts(texts) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [texts] = $.bindKw(arguments, ["texts"]);
  let items, checked, keep, t, sub, $t1, $t2, $t3;
  texts = (() => { const $r = []; for (const t of $.iter(texts)) { if (!($.t(t) && $.t($m.strip(t)))) continue; $r.push(t); } return $r; })();
  if ($.eq($.len(texts), 1)) {
    return ($.t($t1 = split($.getitem(texts, 0))) ? $t1 : TaskList([$m.strip($.getitem(texts, 0))]));
  }
  items = [];
  checked = [];
  keep = false;
  for (t of $.iter(texts)) {
    if ($.t(KEEP_GOING.match(t))) {
      keep = true;
    } else if (((sub = split(t)) != null)) {
      $m.extend(items, $.attr(sub, "items"));
      $m.extend(checked, sub.checked);
      keep = ($.t($t2 = keep) ? $t2 : sub.keep_going);
    } else {
      $m.append(items, $m.strip(t));
    }
  }
  return TaskList(items, $.kw({ keep_going: ($.t($t3 = keep) ? $.gt($.len(items), 1) : $t3), checked }));
}
export function outcome(status) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [status] = $.bindKw(arguments, ["status"]);
  if ($.eq(status, "done")) {
    return OK;
  }
  if ($.eq(status, "skipped")) {
    return SKIPPED;
  }
  if ($.eq(status, "asked")) {
    return ASKED;
  }
  if ($.eq(status, "stopped")) {
    return STOPPED;
  }
  return FAILED;
}
ListResult = $.cls(class ListResult extends $.PyObject {
  get ok() {
    const self = this;
    return (!$.t(self.not_run) && $.all((function* ($first) { for (const [_, o] of $.iter($first)) { yield $.in_(o, $.tup(OK, SKIPPED)); } })($.iter($.attr(self, "ran")))));
  }
});
$.dataclass(ListResult, [["ran", null, () => $.call($.list)], ["not_run", null, () => $.call($.list)], ["why", ""]], {});
ListResult.__module__ = "freefall.tasks.queue";
const $default2_answers = ((i) => false);
export function* run_list(tasks, run_one, stopped, answers) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [tasks, run_one, stopped, answers] = $.bindKw(arguments, ["tasks", "run_one", "stopped", "answers"]);
  if (answers === undefined) answers = $default2_answers;
  let out, i, text, result, rest;
  out = ListResult();
  for ([i, text] of $.iter($.enumerate($.attr(tasks, "items")))) {
    if ($.t(stopped())) {
      out.not_run = $.slice($.attr(tasks, "items"), i);
      out.why = "stopped";
      break;
    }
    result = outcome((yield* run_one(i, text)));
    $m.append($.attr(out, "ran"), $.tup(text, result));
    rest = $.slice($.attr(tasks, "items"), $.add(i, 1));
    if (!$.t(rest)) {
      break;
    }
    if (($.eq(result, STOPPED) || $.t(stopped()))) {
      [out.not_run, out.why] = $.unpack($.tup(rest, "stopped"), 2);
      break;
    }
    if (($.eq(result, ASKED) && !$.t(answers($.add(i, 1))))) {
      [out.not_run, out.why] = $.unpack($.tup(rest, ("task " + $.fmt($.add(i, 1)) + " asked you a question")), 2);
      break;
    }
    if (($.eq(result, FAILED) && !$.t(tasks.keep_going))) {
      [out.not_run, out.why] = $.unpack($.tup(rest, ("task " + $.fmt($.add(i, 1)) + " did not finish")), 2);
      break;
    }
  }
  return out;
}
export function report(result, total) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [result, total] = $.bindKw(arguments, ["result", "total"]);
  let done, head, dismissed, failed, rest, hint;
  done = $.sum((function* ($first) { for (const [_, o] of $.iter($first)) { yield $.eq(o, OK); } })($.iter($.attr(result, "ran"))));
  head = ("task list: " + $.fmt(done) + " of " + $.fmt(total) + " done");
  if ($.t((dismissed = (() => { const $r = []; for (const [t, o] of $.iter($.attr(result, "ran"))) { if (!$.eq(o, SKIPPED)) continue; $r.push(t); } return $r; })()))) {
    head = $.iadd(head, ("; dismissed: " + $.fmt($m.join("; ", dismissed))));
  }
  if (!$.t(result.not_run)) {
    failed = (() => { const $r = []; for (const [t, o] of $.iter($.attr(result, "ran"))) { if (!!$.in_(o, $.tup(OK, SKIPPED))) continue; $r.push(t); } return $r; })();
    return $.add(head, ($.t(failed) ? ("; not finished: " + $.fmt($m.join("; ", failed))) : ""));
  }
  rest = $m.join("; ", result.not_run);
  if ($.eq(result.why, "stopped")) {
    return ($.fmt(head) + "; stopped, not started: " + $.fmt(rest));
  }
  hint = ($m.endswith(result.why, "question") ? "" : " (add \"keep going if one fails\" to the list to go on)");
  return ($.fmt(head) + "; " + $.fmt(result.why) + ", so these did not start: " + $.fmt(rest) + ". Run them again when ready" + $.fmt(hint));
}
export const $set = (name, value) => {
  switch (name) {
    case "_cjk_list": _cjk_list = value; break;
    case "split": split = value; break;
    case "from_texts": from_texts = value; break;
    case "outcome": outcome = value; break;
    case "run_list": run_list = value; break;
    case "report": report = value; break;
    case "MAX_ITEMS": MAX_ITEMS = value; break;
    case "ITEM": ITEM = value; break;
    case "BOX": BOX = value; break;
    case "ALL_CHECKED": ALL_CHECKED = value; break;
    case "AllChecked": AllChecked = value; break;
    case "HEADING": HEADING = value; break;
    case "CJK_HEADING": CJK_HEADING = value; break;
    case "CJK_NUMBER": CJK_NUMBER = value; break;
    case "CJK_ITEM": CJK_ITEM = value; break;
    case "CJK_PAIRS": CJK_PAIRS = value; break;
    case "HAN_NUMBERS": HAN_NUMBERS = value; break;
    case "CJK_DEPENDENCY": CJK_DEPENDENCY = value; break;
    case "CJK_COUNT": CJK_COUNT = value; break;
    case "CJK_REFERENCE": CJK_REFERENCE = value; break;
    case "KEEP_GOING": KEEP_GOING = value; break;
    case "OK": OK = value; break;
    case "SKIPPED": SKIPPED = value; break;
    case "ASKED": ASKED = value; break;
    case "STOPPED": STOPPED = value; break;
    case "FAILED": FAILED = value; break;
    case "TaskList": TaskList = value; break;
    case "ListResult": ListResult = value; break;
    default: throw new $.AttributeError(name);
  }
};
