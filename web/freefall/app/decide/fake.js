import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as asyncio from "../../py/asyncio.js";
import * as json from "../../py/json.js";
import * as os from "../../py/os.js";
import { Answer } from "./base.js";
export const __name__ = "freefall.decide.fake";
export let FakeDecider;
FakeDecider = $.cls(class FakeDecider extends $.PyObject {
  __init__(answers, delay_s) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [answers, delay_s] = $.bindKw(arguments, ["answers", "delay_s"]);
    if (answers === undefined) answers = null;
    if (delay_s === undefined) delay_s = 0.0;
    const self = this;
    let $t1;
    self.answers = ($.t($t1 = answers) ? $t1 : $.dictOf());
    self.delay_s = delay_s;
    self.calls = [];
  }
  *decide(...$args) {
    let [questions, text, images, state] = $.params($args, ["questions"], false, ["text", "images", "state"], false);
    if (text === undefined) text = "";
    if (images === undefined) images = $.tup();
    if (state === undefined) state = null;
    const self = this;
    let out, q, v, a, $t1;
    $m.append(self.calls, $.dictOf(["questions", (() => { const $r = []; for (const q of $.iter(questions)) { $r.push(q.name); } return $r; })()], ["text", text], ["images", $.len(images)]));
    if ($.t(self.delay_s)) {
      yield* asyncio.sleep(self.delay_s);
    }
    out = [];
    for (q of $.iter(questions)) {
      v = self.answers.get(q.name);
      if (((v == null) && $m.startswith(q.name, "step_done_part_"))) {
        v = self.answers.get("step_done");
      }
      a = Answer(q.name, q.kind, $.kw({ backend: self.name }));
      if ($.eq(q.kind, "predicate")) {
        a.probability = ((v == null) ? 0.5 : $.float(v));
      } else if ($.eq(q.kind, "choice")) {
        a.choice = ((v != null) ? v : $.getitem(($.t($t1 = q.options) ? $t1 : [null]), 0));
      } else {
        a.score = ((v == null) ? 0.0 : $.float(v));
      }
      $m.append(out, a);
    }
    return out;
  }
});
$.classattr(FakeDecider, "name", "fake");
FakeDecider.__module__ = "freefall.decide.fake";
export function create(spec_rest, config) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec_rest, config] = $.bindKw(arguments, ["spec_rest", "config"]);
  let answers, delay, $t1, $t2;
  answers = json.loads(($.t($t1 = os.environ.get("FREEFALL_FAKE_ANSWERS")) ? $t1 : "{}"));
  delay = $.truediv($.float(($.t($t2 = os.environ.get("FREEFALL_FAKE_DECIDE_MS")) ? $t2 : 0)), 1000);
  return FakeDecider(answers, $.kw({ delay_s: delay }));
}
export const $set = (name, value) => {
  switch (name) {
    case "create": create = value; break;
    case "FakeDecider": FakeDecider = value; break;
    default: throw new $.AttributeError(name);
  }
};
