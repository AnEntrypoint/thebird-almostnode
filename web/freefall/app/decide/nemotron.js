import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import { perf_counter } from "../../py/time.js";
import { client } from "../providers/_http.js";
import { MalformedDecision } from "./base.js";
import { systemone_answers, systemone_questions } from "./jev.js";
import { validate } from "./structured.js";
export const __name__ = "freefall.decide.nemotron";
export let MODEL, NemotronDecider;
MODEL = "nvidia/NVIDIA-Nemotron-3.5-Decision-8B-NVFP4";
const $default1_model = MODEL;
NemotronDecider = $.cls(class NemotronDecider extends $.PyObject {
  __init__(...$args) {
    let [model, base_url] = $.params($args, ["model"], false, ["base_url"], false);
    if (model === undefined) model = $default1_model;
    if (base_url === undefined) base_url = "http://127.0.0.1:8000/v1";
    const self = this;
    self.model = model;
    self.base_url = $m.rstrip(base_url, "/");
    self.name = ("nemotron:" + $.fmt(model));
  }
  *decide(...$args) {
    let [questions, text, images, state] = $.params($args, ["questions"], false, ["text", "images", "state"], false);
    if (text === undefined) text = "";
    if (images === undefined) images = $.tup();
    if (state === undefined) state = null;
    const self = this;
    let start, body, response, $t1, $t2;
    if (!$.t(questions)) {
      return [];
    }
    validate(questions);
    if (($.t(images) && !$.t(text) && !$.t(state))) {
      throw $.ValueError("Nemotron Decision reads text only and got only a screenshot");
    }
    start = perf_counter();
    body = $.dictOf(["model", self.model], ["state", $.dictOf(["text", text], ["context", ($.t($t1 = state) ? $t1 : $.dictOf())])], ["questions", systemone_questions(questions)]);
    response = (yield* client($.attr(self, "base_url")).post(($.fmt($.attr(self, "base_url")) + "/systemone"), $.kw({ json: body, timeout: 10 })));
    if ($.ge(response.status_code, 400)) {
      throw MalformedDecision(("Nemotron server answered HTTP " + $.fmt(response.status_code)));
    }
    try {
      return systemone_answers(questions, response.json(), self.name, start);
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, $.ValueError) || $.isinstance($e, $.RecursionError)) {
        throw $.thrown(MalformedDecision("Nemotron server sent no usable answers"), null);
      } else {
        throw $e2;
      }
    }
  }
});
$.classattr(NemotronDecider, "text_only", true);
NemotronDecider.__module__ = "freefall.decide.nemotron";
export function create(model, config) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, config] = $.bindKw(arguments, ["model", "config"]);
  let $t1, $t2;
  return NemotronDecider(($.t($t1 = model) ? $t1 : MODEL), $.kw({ base_url: ($.t($t2 = config.base_url("nemotron")) ? $t2 : "http://127.0.0.1:8000/v1") }));
}
export const $set = (name, value) => {
  switch (name) {
    case "create": create = value; break;
    case "MODEL": MODEL = value; break;
    case "NemotronDecider": NemotronDecider = value; break;
    default: throw new $.AttributeError(name);
  }
};
