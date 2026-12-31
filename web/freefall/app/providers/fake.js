import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as $aio from "../../py/asyncio.js";
import * as asyncio from "../../py/asyncio.js";
import * as random from "../../py/random.js";
import * as os from "../../py/os.js";
import { Delta, StreamTiming } from "./base.js";
import { Path } from "../../py/pathlib.js";
export const __name__ = "freefall.providers.fake";
export let DEFAULT_SCRIPT, DEMO_SCRIPT, SCRIPTS, FakeProvider;
DEFAULT_SCRIPT = "open \"Safari\"\nwait 500\ndone \"opened Safari (scripted)\"\n";
export function _demo_script(frame) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame] = $.bindKw(arguments, ["frame"]);
  if (frame === undefined) frame = null;
  let x, y;
  [x, y] = $.unpack($.tup(640, 360), 2);
  if (((frame != null) && ($.ge(x, frame.width) || $.ge(y, frame.height)))) {
    [x, y] = $.unpack($.tup($.floordiv(frame.width, 2), $.floordiv(frame.height, 2)), 2);
  }
  return ("say \"This is a dry run. I plan every click and key, and post nothing.\"\nmove " + $.fmt(x) + " " + $.fmt(y) + "\nclick " + $.fmt(x) + " " + $.fmt(y) + "\ntype \"hello from Freefall\"\ndone \"dry run finished, nothing was sent to your apps\"\n");
}
DEMO_SCRIPT = _demo_script();
SCRIPTS = $.dictOf(["demo", DEMO_SCRIPT]);
export function unreliable(text, chunk, seed, restart_after) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, chunk, seed, restart_after] = $.bindKw(arguments, ["text", "chunk", "seed", "restart_after"]);
  if (restart_after === undefined) restart_after = null;
  let rng, parts, out, p, i, early, again, $t1;
  rng = random.Random(seed);
  parts = (() => { const $r = []; for (const i of $.iter($.range(0, $.len(text), chunk))) { $r.push(Delta($.slice(text, i, $.add(i, chunk)), i)); } return $r; })();
  out = [];
  for (p of $.iter(parts)) {
    $m.append(out, p);
    if ($.lt(rng.random(), 0.25)) {
      $m.append(out, Delta($.str(p), p.offset, p.attempt));
    }
  }
  for (i of $.iter($.range(0, ($.len(out) - 1), 3))) {
    if ($.lt(rng.random(), 0.5)) {
      $t1 = $.unpack($.tup($.getitem(out, $.add(i, 1)), $.getitem(out, i)), 2);
      $.setitem(out, i, $t1[0]);
      $.setitem(out, $.add(i, 1), $t1[1]);
    }
  }
  if ($.gt($.len(parts), 2)) {
    early = $.getitem(parts, rng.randrange($.floordiv($.len(parts), 2)));
    $m.insert(out, ($.len(out) - 1), Delta($.str(early), early.offset, early.attempt));
  }
  if ((restart_after != null)) {
    again = (() => { const $r = []; for (const p of $.iter(parts)) { $r.push(Delta($.str(p), p.offset, 1)); } return $r; })();
    out = $.add($.slice(out, null, restart_after), again);
  }
  return out;
}
FakeProvider = $.cls(class FakeProvider extends $.PyObject {
  __init__(model, script, chunk, delay_s, first_token_s, unreliable_seed, restart_after) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, script, chunk, delay_s, first_token_s, unreliable_seed, restart_after] = $.bindKw(arguments, ["model", "script", "chunk", "delay_s", "first_token_s", "unreliable_seed", "restart_after"]);
    if (model === undefined) model = "";
    if (script === undefined) script = null;
    if (chunk === undefined) chunk = 7;
    if (delay_s === undefined) delay_s = 0.0;
    if (first_token_s === undefined) first_token_s = 0.0;
    if (unreliable_seed === undefined) unreliable_seed = null;
    if (restart_after === undefined) restart_after = null;
    const self = this;
    let $t1, $t2;
    self.unreliable_seed = unreliable_seed;
    self.restart_after = restart_after;
    self.model = ($.t($t1 = model) ? $t1 : "scripted");
    self.name = ("fake:" + $.fmt(self.model));
    self.scripts = ($.isinstance(script, $.str) ? [script] : $.list(($.t($t2 = script) ? $t2 : [DEFAULT_SCRIPT])));
    self.chunk = chunk;
    self.delay_s = delay_s;
    self.first_token_s = first_token_s;
    self.calls = [];
    self.timing = StreamTiming();
  }
  stream(...$args) {
    let [messages, images, tools, max_tokens] = $.params($args, ["messages"], false, ["images", "tools", "max_tokens"], false);
    if (images === undefined) images = $.tup();
    if (tools === undefined) tools = $.tup();
    if (max_tokens === undefined) max_tokens = 800;
    return $aio.agen((function* () {
      const self = this;
      let idx, text, seed, pieces, piece;
      self.timing = StreamTiming();
      $m.append(self.calls, $.dictOf(["messages", messages], ["images", $.len(images)]));
      idx = $.min(($.len(self.calls) - 1), ($.len(self.scripts) - 1));
      text = $.getitem(self.scripts, idx);
      if (($.eq(self.model, "demo") && $.eq(text, DEMO_SCRIPT) && $.t(images))) {
        text = _demo_script($.getitem(images, -1));
      }
      if ($.t(self.first_token_s)) {
        yield* asyncio.sleep(self.first_token_s);
      }
      self.timing.mark_headers();
      if ((self.unreliable_seed != null)) {
        seed = $.sub($.add(self.unreliable_seed, $.len(self.calls)), 1);
        pieces = $.list(unreliable(text, self.chunk, seed, self.restart_after));
      } else {
        pieces = (() => { const $r = []; for (const i of $.iter($.range(0, $.len(text), self.chunk))) { $r.push($.slice(text, i, $.add(i, self.chunk))); } return $r; })();
      }
      for (piece of $.iter(pieces)) {
        if ($.t(self.delay_s)) {
          yield* asyncio.sleep(self.delay_s);
        }
        self.timing.mark_token();
        yield $aio.item(piece);
      }
      self.timing.mark_done();
    }).call(this));
  }
});
$.classattr(FakeProvider, "supports_images", true);
$.classattr(FakeProvider, "supports_audio_in", false);
FakeProvider.__module__ = "freefall.providers.fake";
FakeProvider.__params__ = ["model", "script", "chunk", "delay_s", "first_token_s", "unreliable_seed", "restart_after"];
export function create(model, config) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [model, config] = $.bindKw(arguments, ["model", "config"]);
  let path, raw, exc, script, seed, $t1, $t2, $t3, $t4, $t5;
  path = os.environ.get("FREEFALL_FAKE_SCRIPT_FILE");
  raw = "";
  if ($.t(path)) {
    try {
      raw = Path(path).read_text($.kw({ encoding: "utf-8" }));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.OSError)) {
        exc = $e;
        throw $.thrown($.ValueError(("FREEFALL_FAKE_SCRIPT_FILE: cannot read " + $.fmt(path) + " (" + $.fmt(($.t($t2 = exc.strerror) ? $t2 : exc)) + ")")), exc);
      } else if ($.isinstance($e, $.UnicodeDecodeError)) {
        exc = $e;
        throw $.thrown($.ValueError(("FREEFALL_FAKE_SCRIPT_FILE: " + $.fmt(path) + " is not UTF-8 text")), exc);
      } else {
        throw $e1;
      }
    }
  }
  script = ($.t($m.strip(raw)) ? (() => { const $r = []; for (const part of $.iter($m.split(raw, "\n---\n"))) { $r.push($.add($m.strip(part, "\n"), "\n")); } return $r; })() : null);
  seed = os.environ.get("FREEFALL_FAKE_UNRELIABLE");
  return FakeProvider(model, ($.t($t3 = SCRIPTS.get(model)) ? $t3 : script), $.kw({ delay_s: $.truediv($.float(($.t($t4 = os.environ.get("FREEFALL_FAKE_CHUNK_MS")) ? $t4 : 0)), 1000), first_token_s: $.truediv($.float(($.t($t5 = os.environ.get("FREEFALL_FAKE_TTFT_MS")) ? $t5 : 0)), 1000), unreliable_seed: (($.t(seed) && $m.isdigit($m.strip(seed))) ? $.int(seed) : null) }));
}
export const $set = (name, value) => {
  switch (name) {
    case "_demo_script": _demo_script = value; break;
    case "unreliable": unreliable = value; break;
    case "create": create = value; break;
    case "DEFAULT_SCRIPT": DEFAULT_SCRIPT = value; break;
    case "DEMO_SCRIPT": DEMO_SCRIPT = value; break;
    case "SCRIPTS": SCRIPTS = value; break;
    case "FakeProvider": FakeProvider = value; break;
    default: throw new $.AttributeError(name);
  }
};
