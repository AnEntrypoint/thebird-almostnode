import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as asyncio from "../../py/asyncio.js";
import * as base64 from "../../py/base64.js";
import * as json from "../../py/json.js";
import * as math from "../../py/math.js";
import * as os from "../../py/os.js";
import * as re from "../../py/re.js";
import * as time from "../../py/time.js";
import * as uuid from "../../py/uuid.js";
import * as activity from "../activity.js";
import * as draw from "../draw.js";
import * as loop_mod from "../brain/loop.js";
import { parse } from "../../py/urllib.js";
import { suppress } from "../../py/contextlib.js";
import { BytesIO } from "../../py/io.js";
import { Image } from "../../py/pil.js";
import { DryRunBackend } from "../act/quartz.js";
import { sync_held } from "../act/events.js";
import { Executor, ExecResult, take_copied_text } from "../act/executor.js";
import { NO_ACKNOWLEDGEMENT, QUESTION_TASK, STOPPED_BEFORE_SEND, TASK_COMMIT_ASK, Brain, global_shortcut, stepped_focus } from "../brain/loop.js";
import { _NAME_TASK as NAME_TASK } from "../brain/done_proof.js";
import { SAID_CONFIRM } from "../brain/say_turn.js";
import { BACKGROUND_HINT } from "../brain/prompt.js";
import { ActionTiming } from "../clock.js";
import { COORD_VERBS, ELEMENT_REF_VERBS, GUIDE_VERBS, MAX_ACT_LINES, MUTATING, Command, describe_command, parse_line, quote } from "../commands.js";
import { split_spec } from "../config.js";
import { SCHEME, planner_link } from "../open_links.js";
import { _clean_text } from "../elements.js";
import { redact } from "../redact.js";
import { scrub as scrub_typed } from "../typed_text.js";
import { resolve_platform } from "../platforms.js";
import { normalize_key } from "../act/keys.js";
import { FLOOR_UNASKED_NOTE, MODIFIER_KEYS, TEXT_VERBS, SafetyGate, _unside, floor_unasked, secure_field } from "../safety/gate.js";
export const __name__ = "freefall.server.dispatch";
export let CLIPBOARD_NOTICE, WINDOWS_DRIVE_TYPE_CHARS, READS_ITS_FRAME, WireGate, DryRunOnly, VENDOR_NAMES, MissingKey, SCRIPTED_VENDORS, QUIET_BLOCKED, WireSink, OPEN_KINDS, UNVERIFIED_CODE, STEPPED_FOCUS_HINT, STEPPED_FOCUS_NOT_TYPED, RECOVERY_HINTS, WINDOWS_REFUSALS, MAX_RECOVERIES, FOCUS_REPORT_LAG_S, FINDER_BUNDLE, FINDER_FIELDS, FINDER_CLIP_KEYS, FILE_EXTENSION, FINDER_RENAME_CLIP, FINDER_RENAME_EXTENSION, RETURN_KEYS, FINDER_FILE_VIEW_ROLES, SELECT_ALL_KEYS, MANY_FILES_TASK, FINDER_SELECT_ALL_FILES, FINDER_PATH_RELATIVE, FRONT_STALE_S, FOCUS_SETTLED_S, FOCUS_WAIT_S, FOCUS_READ_S, FOCUS_READ_LIMIT_S, FOCUS_READ_RETRY_MIN_S, POSTED_BUT_FAILED, DRIVE_RECOVERABLE, DRIVE_NEEDS, NO_EFFECT_ASKS, DRIVE_ASK_TIMEOUT_S, DRIVE_ASKS, DRIVE_YES, DRIVE_NO, DRIVE_HINTS, DRIVE_RETRYABLE, RUN_ENDED, SessionBrain;
export function target(cmd, frame) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, frame] = $.bindKw(arguments, ["cmd", "frame"]);
  let el, a;
  if ($.in_(cmd.verb, ELEMENT_REF_VERBS)) {
    el = $.getitem(cmd.args, "element");
    return $.dict($.kw({ x: $.add($.getitem(el, "x"), $.floordiv($.getitem(el, "w"), 2)), y: $.add($.getitem(el, "y"), $.floordiv($.getitem(el, "h"), 2)), display: frame.meta.get("display", 0) }));
  }
  if (!$.in_(cmd.verb, COORD_VERBS)) {
    return null;
  }
  a = cmd.args;
  return $.dict($.kw({ x: a.get("x", a.get("x1")), y: a.get("y", a.get("y1")), display: frame.meta.get("display", 0) }));
}
CLIPBOARD_NOTICE = "I copied a picture to your clipboard. It replaced what you had copied before.";
WINDOWS_DRIVE_TYPE_CHARS = 1000;
export function type_too_long(cmd, mode, platform) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, mode, platform] = $.bindKw(arguments, ["cmd", "mode", "platform"]);
  let n;
  if ((!$.eq(cmd.verb, "type") || !$.eq(mode, "drive") || !$.eq(resolve_platform(platform), "windows"))) {
    return null;
  }
  n = $.len(cmd.args.get("text", ""));
  if ($.le(n, WINDOWS_DRIVE_TYPE_CHARS)) {
    return null;
  }
  return ("type of " + $.fmt(n) + " characters refused: Windows Drive types at most " + $.fmt(WINDOWS_DRIVE_TYPE_CHARS) + " characters in one type line. Nothing was typed. Split the text into type lines of at most " + $.fmt(WINDOWS_DRIVE_TYPE_CHARS) + " characters each.");
}
export function crop_png(frame, a) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame, a] = $.bindKw(arguments, ["frame", "a"]);
  let img, box, crop, buf, $t1;
  try {
    img = Image.open(BytesIO(frame.jpeg));
    box = $.tup($.max(0, $.getitem(a, "x")), $.max(0, $.getitem(a, "y")), $.min(img.width, $.add($.getitem(a, "x"), $.getitem(a, "w"))), $.min(img.height, $.add($.getitem(a, "y"), $.getitem(a, "h"))));
    if (($.lt($.sub($.getitem(box, 2), $.getitem(box, 0)), 2) || $.lt($.sub($.getitem(box, 3), $.getitem(box, 1)), 2))) {
      return null;
    }
    crop = img.crop(box).convert("RGB");
    buf = BytesIO();
    crop.save(buf, "PNG");
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.Exception)) {
      return null;
    } else {
      throw $e1;
    }
  }
  return $.dict($.kw({ png: $m.decode(base64.b64encode(buf.getvalue()), "ascii"), width: crop.width, height: crop.height }));
}
READS_ITS_FRAME = $.frozenset($.setOf("inspect"));
export function stale(cmd, frame, latest, now) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, frame, latest, now] = $.bindKw(arguments, ["cmd", "frame", "latest", "now"]);
  let point, x, y, u, v, box, pixels;
  if ($.in_(cmd.verb, ELEMENT_REF_VERBS)) {
    return false;
  }
  if ($.in_(cmd.verb, READS_ITS_FRAME)) {
    return false;
  }
  point = target(cmd, frame);
  if ((!$.t(point) || (latest === frame))) {
    return false;
  }
  if (!$.eq($.tup(frame.width, frame.height), $.tup(latest.width, latest.height))) {
    return true;
  }
  if ($.any((function* ($first) { for (const k of $.iter($first)) { yield !$.eq(frame.meta.get(k), latest.meta.get(k)); } })($.iter($.tup("display", "scale", "region"))))) {
    return true;
  }
  if (($.le($.sub(now, frame.t), 1.5) || $.eq(frame.jpeg, latest.jpeg))) {
    return false;
  }
  [x, y] = $.unpack($.tup($.getitem(point, "x"), $.getitem(point, "y")), 2);
  [u, v] = $.unpack($.tup(cmd.args.get("x2", x), cmd.args.get("y2", y)), 2);
  box = $.tup($.sub($.min(x, u), 8), $.sub($.min(y, v), 8), $.add($.max(x, u), 9), $.add($.max(y, v), 9));
  pixels = function pixels(f) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [f] = $.bindKw(arguments, ["f"]);
    let im, $t1, $t2, $t3;
    $t1 = Image.open(BytesIO(f.jpeg));
    im = $.enter($t1);
    $t2 = true;
    try {
      return im.crop(box).tobytes();
    } catch ($e3) {
      $t2 = false;
      if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
    } finally {
      if ($t2) $t1.__exit__(null, null, null);
    }
  };
  return !$.eq(pixels(frame), pixels(latest));
}
export function _reported_name(name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name] = $.bindKw(arguments, ["name"]);
  let k, $t1;
  k = $m.lower($m.strip(name));
  if ($m.startswith(k, "mouse")) {
    return "mouse";
  }
  return _unside(($.t($t1 = normalize_key(k)) ? $t1 : k));
}
WireGate = $.cls(class WireGate extends SafetyGate {
  __init__(session, decider) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [session, decider] = $.bindKw(arguments, ["session", "decider"]);
    const self = this;
    let cfg, live;
    self.s = session;
    cfg = session.cfg;
    live = !$.eq(session.mode, "dry-run");
    super.__init__(decider, $.kw({ live, confirm: $.attr(self, "ask"), threshold: cfg.risk_threshold, timeout_s: cfg.risk_timeout_s, mode: (!$.t(live) ? cfg.risk_check : "mutating"), confirmations: $.getattr(session, "confirmations", true), platform: $.getattr(session, "platform", null), fast_path: cfg.risk_fast_path, profile: $.getattr(cfg, "gate_profile", "main") }));
    self.held = session.held;
    self.line = session.typed_line;
  }
  *_decider_failed(cls) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cls] = $.bindKw(arguments, ["cls"]);
    const self = this;
    let told, $t1;
    yield* super._decider_failed(cls);
    told = $.getattr(self.s, "decider_unavailable", null);
    if ((told != null)) {
      try {
        yield* told(cls);
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, $.Exception)) {
        } else {
          throw $e1;
        }
      }
    }
  }
  *_decider_refused(cls) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cls] = $.bindKw(arguments, ["cls"]);
    const self = this;
    let told, $t1;
    yield* super._decider_refused(cls);
    told = $.getattr(self.s, "decider_refused", null);
    if ((told != null)) {
      try {
        yield* told(cls);
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, $.Exception)) {
        } else {
          throw $e1;
        }
      }
    }
  }
  target_app() {
    const self = this;
    let target;
    target = $.getattr(self.s, "target_app", null);
    return ($.isinstance(target, $.str) ? target : null);
  }
  reported_held() {
    const self = this;
    let names;
    if (!$.in_("held", self.s.state)) {
      return $.setOf_();
    }
    names = $.getitem(self.s.state, "held");
    if ((!$.isinstance(names, $.list) || !$.all((function* ($first) { for (const k of $.iter($first)) { yield $.isinstance(k, $.str); } })($.iter(names))))) {
      return $.setOf_(MODIFIER_KEYS);
    }
    return (() => { const $r = $.setOf(); for (const k of $.iter(names)) { $r.add(_reported_name(k)); } return $r; })();
  }
  held_keys(held) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [held] = $.bindKw(arguments, ["held"]);
    if (held === undefined) held = $.tup();
    const self = this;
    return super.held_keys($.or_($.setOf_(held), self.reported_held()));
  }
  mouse_held(held) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [held] = $.bindKw(arguments, ["held"]);
    if (held === undefined) held = $.tup();
    const self = this;
    return super.mouse_held($.or_($.setOf_(held), self.reported_held()));
  }
  *ask(cmd, verdict) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, verdict] = $.bindKw(arguments, ["cmd", "verdict"]);
    const self = this;
    let s, key, target, what, said, approved;
    s = self.s;
    self.asked_cmd = s.cmd_id;
    key = $.attr(uuid.uuid4(), "hex");
    yield* s.label("Waiting for you");
    target = ($m.startswith(verdict.reason, "target is ") ? $m.removeprefix(verdict.reason, "target is ") : ($m.startswith(verdict.reason, "the focused element") ? verdict.reason : ""));
    what = ($.t(target) ? ($.fmt($.attr(cmd, "raw")) + " (" + $.fmt(target) + ")") : describe_command(cmd));
    said = $m.startswith(verdict.reason, SAID_CONFIRM);
    if ($.t(said)) {
      what = $m.removeprefix(verdict.reason, SAID_CONFIRM);
    }
    if ($m.startswith(verdict.reason, TASK_COMMIT_ASK)) {
      what = verdict.reason;
    }
    if (($.t(verdict.force) && !$.eq(verdict.reason, target) && !$.t(said))) {
      what = $.iadd(what, (" (" + $.fmt(verdict.reason) + ")"));
    }
    approved = (yield* s.request(key, "confirm.request", 60, $.kw({ confirm_id: key, cmd_id: s.cmd_id, summary: $.add(what, ($.t(self.held) ? $.add($.add(" (held: ", $m.join(", ", $.sorted(self.held))), ")") : "")), countdown_s: 60 })));
    yield* s.label("Working");
    return (approved === true);
  }
  *finalize(cmd, v) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, v] = $.bindKw(arguments, ["cmd", "v"]);
    const self = this;
    let s;
    v = self.in_order_verdict(cmd, v);
    s = self.s;
    yield* s.emit("computer.safety.finished", $.kw({ cmd_id: s.cmd_id, outcome: ($.eq(v.action, "deny") ? "block" : v.action), risk: $.attr(v, "risk"), reason: v.reason }));
    return (yield* super.finalize(cmd, v));
  }
});
$.classattr(WireGate, "asked_cmd", null);
WireGate.__module__ = "freefall.server.dispatch";
DryRunOnly = $.cls(class DryRunOnly extends $.ValueError {
  __init__(message) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [message] = $.bindKw(arguments, ["message"]);
    if (message === undefined) message = DryRunOnly.MESSAGE;
    const self = this;
    super.__init__(message);
  }
});
$.classattr(DryRunOnly, "MESSAGE", "The Demo model is scripted and runs in dry-run only. Switch to Dry-run, or pick a real model for Background or Drive.");
DryRunOnly.__module__ = "freefall.server.dispatch";
VENDOR_NAMES = $.dictOf(["openrouter", "OpenRouter"], ["openai", "OpenAI"], ["anthropic", "Anthropic"], ["gemini", "Gemini"], ["deepseek", "DeepSeek"], ["vercel", "Vercel AI Gateway"], ["typesafe", "Typesafe"]);
MissingKey = $.cls(class MissingKey extends $.ValueError {
  __init__(vendor, env, platform) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [vendor, env, platform] = $.bindKw(arguments, ["vendor", "env", "platform"]);
    if (platform === undefined) platform = null;
    const self = this;
    let name;
    [self.vendor, self.env] = $.unpack($.tup(vendor, env), 2);
    name = VENDOR_NAMES.get(vendor, vendor);
    if ((os.environ.get("FREEFALL_APP_KEYS") != null)) {
      super.__init__(("No key for " + $.fmt(name) + ". Paste it in Settings > Models."));
    } else if ($.eq(platform, "windows")) {
      super.__init__(("No key for " + $.fmt(name) + ". Run setx " + $.fmt(env) + " <your key> in a terminal, then start Freefall again."));
    } else if ($.eq(platform, "linux")) {
      super.__init__(("No key for " + $.fmt(name) + ". Run export " + $.fmt(env) + "=<your key>, then start Freefall from that terminal."));
    } else {
      super.__init__(("No key for " + $.fmt(name) + ". Add it in Settings > Models, or export " + $.fmt(env) + "=<your key>."));
    }
  }
});
MissingKey.__module__ = "freefall.server.dispatch";
SCRIPTED_VENDORS = $.setOf("fake");
export function scripted(spec) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec] = $.bindKw(arguments, ["spec"]);
  let $t1;
  return $.in_($m.lower($m.strip($.getitem($m.partition(($.t($t1 = spec) ? $t1 : ""), ":"), 0))), SCRIPTED_VENDORS);
}
export function demo_planner(spec) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec] = $.bindKw(arguments, ["spec"]);
  let vendor, model, $t1;
  [vendor, model] = $.unpack(split_spec($.str(($.t($t1 = spec) ? $t1 : ""))), 2);
  return ($.eq(vendor, "fake") && $.eq($m.lower(model), "demo"));
}
export function must_say(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return $.any((function* ($first) { for (const q of $.iter($first)) { yield $.in_(q, text); } })($.iter($.tup("?", "¿", "？"))));
}
export function question_task(task) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task] = $.bindKw(arguments, ["task"]);
  let t, $t1;
  t = $m.strip(($.t($t1 = task) ? $t1 : ""));
  return ($.bool(QUESTION_TASK.search(t)) || $m.endswith(t, $.tup("?", "？")));
}
QUIET_BLOCKED = $.frozenset($.setOf("stuck", "max_turns", "timeout", "error"));
WireSink = $.cls(class WireSink extends Executor {
  __init__(...$args) {
    let [session, scripted, provider] = $.params($args, ["session", "scripted"], false, ["provider"], false);
    if (scripted === undefined) scripted = false;
    if (provider === undefined) provider = null;
    const self = this;
    super.__init__(DryRunBackend(), session.clock);
    self.s = session;
    self.scripted = scripted;
    self.provider = provider;
    self.clipboard_said = false;
    self.stopping = (() => false);
    self.releasing = (() => false);
    self.drive_task = null;
    self.keys_elsewhere = null;
    self.before_send = null;
    self.opened = ((result) => null);
    self.kept_front = ((app) => null);
    self.say_open = false;
    self._sending = $.setOf_();
    self.quiet = false;
    self.held_says = [];
  }
  *partial(text) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
    const self = this;
    let $t1, $t2, $t3;
    if ($.t(self.quiet)) {
      return null;
    }
    self.say_open = true;
    $t1 = suppress($.Exception);
    $.enter($t1);
    $t2 = true;
    try {
      yield* self.s.emit("say.partial", $.kw({ text }));
    } catch ($e3) {
      $t2 = false;
      if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
    } finally {
      if ($t2) $t1.__exit__(null, null, null);
    }
  }
  withdraw() {
    const self = this;
    let task;
    if ($.t(self.say_open)) {
      self.say_open = false;
      task = asyncio.ensure_future(self._withdrawn());
      self._sending.add(task);
      task.add_done_callback($.attr(self._sending, "discard"));
    }
  }
  *_withdrawn() {
    const self = this;
    let $t1, $t2, $t3;
    $t1 = suppress($.Exception);
    $.enter($t1);
    $t2 = true;
    try {
      yield* self.s.emit("say.partial", $.kw({ text: "", withdrawn: true }));
    } catch ($e3) {
      $t2 = false;
      if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
    } finally {
      if ($t2) $t1.__exit__(null, null, null);
    }
  }
  item_mode() {
    const self = this;
    return ((self.drive_task != null) ? "drive" : self.s.mode);
  }
  *execute(cmd, frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, frame] = $.bindKw(arguments, ["cmd", "frame"]);
    const self = this;
    let s, res, latest, mode, item, point, image, decided, why, reply, error, refused, observed, acked, at, client_t, copied, unconfirmed, result, switches, brought, display, before, $t1, $t2, $t3;
    s = self.s;
    if (($.t(self.scripted) && !$.t(s.scripted_ok(self.item_mode(), self.provider)))) {
      return ExecResult(cmd, $.kw({ error: "dry_run_only" }));
    }
    if (($.eq(s.mode, "guide") && !$.in_(cmd.verb, GUIDE_VERBS))) {
      return ExecResult(cmd, $.kw({ error: "guide_mode: Guide never acts" }));
    }
    if ($.eq(cmd.verb, "say")) {
      self.say_open = false;
      if (($.t(self.quiet) && !$.t(must_say($.getitem(cmd.args, "text"))))) {
        $m.append(self.held_says, $.getitem(cmd.args, "text"));
      } else {
        yield* s.emit("say", $.kw({ text: $.getitem(cmd.args, "text") }));
      }
    }
    if ($.t(s.local)) {
      s.sent_cmd_id = s.cmd_id;
      res = (yield* super.execute(cmd, frame));
      if (($.eq(cmd.verb, "scroll") && (res.error == null))) {
        s.last_scroll = $.tup(s.clock.now(), $.getitem(cmd.args, "dx"), $.getitem(cmd.args, "dy"));
      }
      return res;
    }
    latest = s.ring.newest();
    if (($.in_(cmd.verb, COORD_VERBS) && (latest !== frame))) {
      if (!$.eq(frame.meta.get("meta_received"), latest.meta.get("meta_received"))) {
        if ((!$.t((yield* s.wait_for_frame_meta(frame, latest))) || (s.ring.newest() !== latest))) {
          return ExecResult(cmd, $.kw({ error: "stale_target" }));
        }
      }
    }
    mode = self.item_mode();
    try {
      s.validate_mode(mode);
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.ValueError)) {
        if ((self.drive_task == null)) {
          throw $e;
        }
        return ExecResult(cmd, $.kw({ error: "mode_unavailable: Drive is no longer allowed" }));
      } else {
        throw $e1;
      }
    }
    if ($.t(stale(cmd, frame, latest, s.clock.now()))) {
      return ExecResult(cmd, $.kw({ error: "stale_target" }));
    }
    if ((($.attr(self, "keys_elsewhere") != null) && $.t((yield* self.keys_elsewhere(cmd))))) {
      return ExecResult(cmd, $.kw({ error: "stale_target" }));
    }
    if ($.eq(cmd.verb, "inspect")) {
      yield* s.emit("ink.draw", $.kw({ shape: "rect", params: cmd.args, color: "#4285ff", ttl_ms: 1200 }));
    }
    item = $.dict($.kw({ cmd_id: s.cmd_id, line: $.attr(cmd, "raw"), seq: frame.seq, frame_seq: frame.seq, mode }));
    if ((self.drive_task != null)) {
      $.setitem(item, "task_id", $.getitem(self.drive_task, 0));
    }
    if ($.t((point = target(cmd, frame)))) {
      $.setitem(item, "target", point);
    }
    if (($.eq(cmd.verb, "open") && $.eq(s.mode, "background") && $.t($.getattr(s, "activate_open", false)))) {
      $.setitem(item, "activate", true);
    }
    if ($.eq(cmd.verb, "copy")) {
      image = crop_png(frame, cmd.args);
      if ((image == null)) {
        return ExecResult(cmd, $.kw({ error: "bad_command: nothing to copy in that region" }));
      }
      $.setitem(item, "image", image);
    }
    if ($.in_(cmd.verb, ELEMENT_REF_VERBS)) {
      if ((cmd.args.get("table") == null)) {
        return ExecResult(cmd, $.kw({ error: "no element table" }));
      }
      $.setitem(item, "element", $.dict($.kw({ table: $.getitem(cmd.args, "table"), n: $.getitem(cmd.args, "el") })));
      if ($.t(cmd.args.get("ax_only"))) {
        $.setitem(item, "ax_only", true);
      }
    }
    if ($.t(cmd.args.get("confirmed"))) {
      $.setitem(item, "confirmed", true);
    }
    if (($.eq(cmd.verb, "el_press") && $.t(cmd.args.get("toggle")))) {
      $.setitem(item, "toggle", true);
    }
    if ($.isinstance(cmd.args.get("expect_focus"), $.dict)) {
      $.setitem(item, "expect_focus", $.dict($.getitem(cmd.args, "expect_focus")));
    }
    decided = s.clock.now();
    yield* s.label("Working");
    if ($.t(self.stopping())) {
      return ExecResult(cmd, $.kw({ error: STOPPED_BEFORE_SEND }));
    }
    if ((!$.eq(cmd.verb, "release") && !$.t(self.releasing()) && (s.frame_hold(frame) != null))) {
      return ExecResult(cmd, $.kw({ error: s.held_message() }));
    }
    if (((self.before_send != null) && $.t((why = self.before_send(cmd))))) {
      return ExecResult(cmd, $.kw({ error: why }));
    }
    s.sent_cmd_id = s.cmd_id;
    reply = (yield* s.request(s.cmd_id, "computer.commands", 30, $.kw({ cmds: [item] })));
    if ((reply == null)) {
      return ExecResult(cmd, $.kw({ error: NO_ACKNOWLEDGEMENT }));
    }
    if ((!$.isinstance(reply, $.dict) || (reply.get("ok") !== true))) {
      error = ($.isinstance(reply, $.dict) ? reply.get("error") : null);
      refused = ExecResult(cmd, $.kw({ error: ($.t($t2 = error) ? $t2 : "refused by the app") }));
      observed = ($.isinstance(reply, $.dict) ? reply.get("observed") : null);
      if (($.isinstance(observed, $.dict) && $.isinstance(observed.get("detail"), $.str))) {
        refused.refusal_detail = $.slice($.getitem(observed, "detail"), null, 200);
      }
      return refused;
    }
    if ($.in_(cmd.verb, MUTATING)) {
      acked = s.clock.now();
      $m.append(s.acted, $.tup(acked, cmd.verb, $.attr(cmd, "raw")));
      $m.append(s.action_times, $.dict($.kw({ line: $.attr(cmd, "raw"), frame_t: frame.t, decided_t: decided, posted_t: client_to_session(reply.get("at"), s.ring.newest()), acked_t: acked })));
    }
    if (($.eq(cmd.verb, "copy") && !$.eq(s.mode, "dry-run") && !$.t(self.clipboard_said))) {
      self.clipboard_said = true;
      yield* s.emit("say", $.kw({ text: CLIPBOARD_NOTICE }));
    }
    if ($.eq(cmd.verb, "scroll")) {
      s.last_scroll = $.tup(s.clock.now(), $.getitem(cmd.args, "dx"), $.getitem(cmd.args, "dy"));
    }
    at = reply.get("at");
    client_t = (($.isinstance(at, $.tup($.int, $.float)) && !$.isinstance(at, $.bool) && $.t(math.isfinite(at))) ? $.float(at) : null);
    observed = reply.get("observed");
    copied = take_copied_text(cmd.verb, observed);
    unconfirmed = ($.isinstance(observed, $.dict) && $.eq(observed.get("confirm"), "unconfirmed"));
    result = ExecResult(cmd, $.kw({ posted_t: s.clock.now(), posted_client_t: client_t, unconfirmed }));
    result.copied_text = copied;
    if ($.isinstance(observed, $.dict)) {
      result.observed = observed;
    }
    if (($.isinstance(observed, $.dict) && $.isinstance(observed.get("via"), $.str))) {
      result.via = $.slice($.getitem(observed, "via"), null, 32);
    }
    if (($.in_(cmd.verb, TEXT_VERBS) && $.isinstance(observed, $.dict) && (observed.get("verified") === false))) {
      why = observed.get("unverified");
      result.unverified = (($.isinstance(why, $.str) && $.t(UNVERIFIED_CODE.fullmatch(why))) ? why : "unknown");
    }
    if (($.eq(cmd.verb, "open") && $.isinstance(observed, $.dict) && $.in_(observed.get("open"), OPEN_KINDS))) {
      result.opened_kind = $.getitem(observed, "open");
    }
    if ($.eq(cmd.verb, "open")) {
      s.opened_kind = result.opened_kind;
    }
    switches = ($.eq(cmd.verb, "open") && $.eq(s.mode, "background") && $.in_("target.switch", $.getattr(s, "capabilities", $.tup())) && !$.t(s.private_capture));
    brought = ($.t($t3 = $.eq(s.mode, "background")) ? $.getattr(s, "activate_open", false) : $t3);
    if (($.eq(cmd.verb, "open") && ($.eq(mode, "drive") || $.t(switches) || $.t(brought)) && $.isinstance(observed, $.dict))) {
      display = observed.get("opened_app");
      if (($.isinstance(display, $.str) && $m.isprintable(display) && $.le($.len(display), 256))) {
        result.opened_app = display;
      }
    }
    if (($.t(switches) && $.t(result.opened_app) && $.isinstance(observed, $.dict) && (observed.get("retargeted") === true))) {
      [before, s.target_app] = $.unpack($.tup($.attr(s, "target_app"), result.opened_app), 2);
      if (($.t(s.telemetry) && !$.eq(before, $.attr(s, "target_app")))) {
        s.telemetry.event("retargeted", $.kw({ task_id: $.str(s.current), from_app: before, to_app: $.attr(s, "target_app") }));
      }
    }
    if ($.eq(cmd.verb, "open")) {
      self.opened(result);
    }
    return result;
  }
});
WireSink.__module__ = "freefall.server.dispatch";
OPEN_KINDS = $.frozenset($.setOf("app", "folder", "url", "draft"));
UNVERIFIED_CODE = re.compile("[a-z_]{1,32}");
STEPPED_FOCUS_HINT = "That control is a slider or stepper: it takes key presses, not typed text. With it focused, press up or down to step it by one; in a native app, press one digit key to set a value under 10 (each digit replaces the value). Then read its value.";
STEPPED_FOCUS_NOT_TYPED = "the text was not typed: keyboard focus is on a control that takes no typed text.";
RECOVERY_HINTS = $.dictOf(["input_not_focused", "the text was not typed: no text field had keyboard focus, focus was in a different field than the one clicked, or the app does not say which field has focus. Click inside the text field itself (or use type #N with the field's id), then type again; if that cannot work, use say to ask the user to type it."], ["no_target_app", "no app is receiving input yet. Write open \"App name\" for the app you need, or click inside one of its windows first; system-wide shortcuts such as Spotlight do not work here."], ["open_not_found", "no app or folder has that name on this computer. Use the exact app name, or do the job in an app that is already open."], ["off_target_app", "this session is limited to one app, so another app or a folder cannot be opened. Do the task inside the shared app, or tell the user with say what you need them to share."], ["background_web_click", "the page did not take that click: in this browser a Background click works only on a link, button, field or other element with a press action. Click one of those, use press #N or keys such as Tab and Return, or ask the user with say to switch to Drive mode."], ["element_disabled", "that element is disabled right now. Look at the screenshot for what must happen first."], ["inside_control", "that text sits inside a control, so clicking it would press the control; nothing was clicked. Press the control itself (its #N in the list, or press \"Name\" with the control's own name) if the task needs it, or pick another element."], ["off_target_element", "that element is not in the app you are working in. Use the elements listed this turn."], ["read_only_field", "nothing was typed: that text area shows text but cannot be edited (a message's header, a label). In a Mail compose window the body is not in the element list: focus Subject, press tab, then type; never click a point. Elsewhere, type into an editable field from this turn's elements."], ["not_selected", "the file is not selected: pressing its name selected nothing. Click the file's icon by its position instead, and check on the screenshot that it is highlighted before you copy, move or open it."], ["system_prompt_in_front", "a macOS permission prompt is in front of the app, and nothing was pressed. Never answer it yourself: use say to tell the user what it asks and that they must answer it, then look again."], ["background_focus", "focusing that element would bring its app to the front, which Background mode never does. Click it by its position, or type into it with type #N; for a password field, click it, then type (type \"text\", not type #N); if it really needs focus, say so with say and ask the user to switch to Drive mode."], ["file_window_unreachable", "a file window (Open or Save) is open there and Background mode cannot click or type in it, so nothing was sent. Do the rest of the task without it if you can; otherwise ask the user with say to close or use that window, or to switch to Drive mode."], ["covered_by_window", "another app's window is over that place, so nothing was clicked. Use a listed element (press #N, type #N), which works behind other windows, or ask the user with say to move that window."], ["element_no_press", "that control has no press action, so nothing was pressed. Click it by its position, use another listed element that leads to the same place, or say so with say."], ["element_read_only", "that field cannot be written to, so nothing was typed. Look for another way to change it, or say so with say."], ["background_drag", "the mouse button cannot be held down in Background mode on Windows, so nothing was drawn, selected or moved. Use the listed elements, menus or single keys instead, or say so with say."]);
WINDOWS_REFUSALS = $.dictOf(["bad_command: element has no press action", "element_no_press"], ["bad_command: the field is read-only", "element_read_only"], ["bad_command: could not read the current field value", "element_read_only"], ["bad_command: no point for the click", "background_drag"]);
MAX_RECOVERIES = 2;
FOCUS_REPORT_LAG_S = 1.2;
FINDER_BUNDLE = "com.apple.finder";
FINDER_FIELDS = $.dictOf(["ShrinkToFit Text Field", "rename"], ["PathTextField", "path"]);
FINDER_CLIP_KEYS = $.tup($.frozenset($.setOf("cmd", "c")), $.frozenset($.setOf("cmd", "x")), $.frozenset($.setOf("cmd", "v")), $.frozenset($.setOf("cmd", "option", "v")));
FILE_EXTENSION = re.compile("\\.[A-Za-z0-9]{1,6}\\s*$");
FINDER_RENAME_CLIP = "{line} did not run: Finder is renaming a file (a click on the name of a selected file starts a rename), so it would copy or paste the name's text, not the file. Press escape, then select the file by pressing its icon or its #N.";
FINDER_RENAME_EXTENSION = "{line} did not run: Finder's rename field selected only the name before the extension, so the name typed with its extension now ends in the extension twice. Press cmd+a, type the full name again, then press return.";
RETURN_KEYS = $.tup($.frozenset($.setOf("return")), $.frozenset($.setOf("enter")));
FINDER_FILE_VIEW_ROLES = $.frozenset($.setOf("AXList", "AXOutline", "AXBrowser", "AXTable"));
SELECT_ALL_KEYS = $.frozenset($.setOf("cmd", "a"));
MANY_FILES_TASK = re.compile("\\b(?:all|every|everything|both|files|folders|items)\\b", re.I);
FINDER_SELECT_ALL_FILES = "{line} did not run: focus is Finder's file list, not a name field, so cmd+a would select every file in the folder, and Return renames nothing while more than one is selected. To rename a file, click it once so it is the only one selected, press return to open its name field, then press cmd+a, type the full new name and press return.";
FINDER_PATH_RELATIVE = "{line} did not run: Go to Folder needs a full path that starts with ~/ or /, such as ~/Documents/Reports. Or write open \"~/Documents/Reports\".";
FRONT_STALE_S = 0.4;
FOCUS_SETTLED_S = $.add(FOCUS_REPORT_LAG_S, 0.6);
FOCUS_WAIT_S = 0.6;
FOCUS_READ_S = 0.45;
FOCUS_READ_LIMIT_S = 1.2;
FOCUS_READ_RETRY_MIN_S = 0.3;
export function _focus_read_refused(f, sent) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [f, sent] = $.bindKw(arguments, ["f", "sent"]);
  if (!$.isinstance(f, $.dict)) {
    return "no answer";
  }
  if (!$.eq(f.get("after_cmd"), sent)) {
    return "another command";
  }
  if ((_report_element(f) == null)) {
    return "no role";
  }
  if (!$.t(_same_app(f.get("bundle"), f.get("keys_bundle")))) {
    return "read in another app";
  }
  return "";
}
export function _report_element(f) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [f] = $.bindKw(arguments, ["f"]);
  let role, title, context, el;
  [role, title, context] = $.unpack((function* ($first) { for (const k of $.iter($first)) { yield _clean_text(f.get(k)); } })($.iter($.tup("role", "title", "context"))), 3);
  if (!$.t(role)) {
    return null;
  }
  el = $.dictOf(["role", $.slice(role, null, 64)]);
  if ($.t(title)) {
    $.setitem(el, "title", title);
  }
  if ($.t(context)) {
    $.setitem(el, "dialog", context);
  }
  if ($.isinstance(f.get("chrome"), $.bool)) {
    $.setitem(el, "chrome_ui", $.getitem(f, "chrome"));
  }
  return el;
}
export function _same_app(read_in, front) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [read_in, front] = $.bindKw(arguments, ["read_in", "front"]);
  let ok, $t1, $t2;
  ok = $.all((function* ($first) { for (const b of $.iter($first)) { yield ($.isinstance(b, $.str) && ($.lt(0, ($t1 = $.len(b))) && $.le($t1, 255))); } })($.iter($.tup(read_in, front))));
  return ($.t($t2 = ok) ? $.eq($m.casefold(read_in), $m.casefold(front)) : $t2);
}
export function _cmd_serial(cmd_id) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd_id] = $.bindKw(arguments, ["cmd_id"]);
  if (($.isinstance(cmd_id, $.str) && $m.startswith(cmd_id, "c_") && $m.isdigit($.slice(cmd_id, 2)) && $.le($.len(cmd_id), 24))) {
    return $.int($.slice(cmd_id, 2));
  }
  return 0;
}
export function refusal_reason(cmd, error, denied) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, error, denied] = $.bindKw(arguments, ["cmd", "error", "denied"]);
  if (denied === undefined) denied = null;
  let secret, line, core, why, did, $t1;
  secret = ($.in_("text", cmd.args) && !$.eq(cmd.verb, "open"));
  line = ($.t(secret) ? ($.fmt(cmd.verb) + " [redacted]") : $.attr(cmd, "raw"));
  if ((!($.isinstance(error, $.str) && $.t($m.strip(error))) && $.isinstance(denied, $.str) && $.t($m.strip(denied)))) {
    core = $m.join(" ", $m.split(scrub_typed(denied)));
    if ($m.endswith(core, "(not confirmed)")) {
      core = $m.strip($m.removesuffix(core, "(not confirmed)"));
      why = ("it needed your confirmation and was not confirmed (" + $.fmt(core) + "). Nothing was sent");
    } else {
      why = ("the safety check refused it (" + $.fmt(core) + "). Nothing was sent");
    }
    return $.slice(redact(($.fmt(line) + " did not run: " + $.fmt(why))), null, 280);
  }
  why = (($.isinstance(error, $.str) && $.t($m.strip(error))) ? $m.join(" ", $m.split($.str(error))) : "denied");
  if ($.t(secret)) {
    why = ($.t($t1 = $m.strip($.getitem($m.split(why, ":"), 0))) ? $t1 : "denied");
  }
  did = ($m.startswith(why, POSTED_BUT_FAILED) ? "failed" : "did not run");
  return $.slice(redact(($.fmt(line) + " " + $.fmt(did) + ": " + $.fmt(why))), null, 280);
}
POSTED_BUT_FAILED = $.tup("typed_text_not_seen", "type_not_delivered");
export function _host(link) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [link] = $.bindKw(arguments, ["link"]);
  let host, $t1;
  host = $m.lower(($.t($t1 = parse.urlsplit(link).hostname) ? $t1 : ""));
  return ($m.startswith(host, "www.") ? $.slice(host, 4) : host);
}
export function as_sent(cmd, front) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, front] = $.bindKw(arguments, ["cmd", "front"]);
  if (front === undefined) front = null;
  let link, link_line;
  if (($.eq(cmd.verb, "open") && $.t((link = planner_link(cmd.args.get("text", ""), front))))) {
    link_line = $.add("open ", quote(link));
    return Command(cmd.verb, $.dictOf(...$.pairs(cmd.args), ["text", link]), link_line, $.attr(cmd, "index"), cmd.as_written, cmd.comment);
  }
  return cmd;
}
DRIVE_RECOVERABLE = $.frozenset($.setOf("open_not_found"));
DRIVE_NEEDS = $.dictOf(["background_web_click", "pointer"], ["background_drag", "pointer"], ["background_focus", "keys"]);
NO_EFFECT_ASKS = 2;
DRIVE_ASK_TIMEOUT_S = 60;
DRIVE_ASKS = $.dictOf(["keys", "This task needs control of your keyboard. Allow Drive for this task?"], ["pointer", "This task needs control of your mouse. Allow Drive for this task?"]);
DRIVE_YES = $.frozenset($.setOf("yes", "yeah", "yep", "sure", "ok", "okay", "allow", "allow it", "yes please", "do it", "oui", "vas-y", "d'accord"));
DRIVE_NO = $.frozenset($.setOf("no", "nope", "no thanks", "don't", "do not", "deny", "not now", "non"));
export function drive_answer(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let words;
  if ((!$.isinstance(text, $.str) || $.gt($.len(text), 40))) {
    return null;
  }
  words = $m.join(" ", $m.split($m.strip($m.replace($m.casefold(text), "’", "'"), " .!?,")));
  if ($.in_(words, DRIVE_YES)) {
    return true;
  }
  if ($.in_(words, DRIVE_NO)) {
    return false;
  }
  return null;
}
export function drive_step(cmd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
  let keys, $t1;
  if ($.in_(cmd.verb, $.tup("press", "hold"))) {
    keys = ($.t($t1 = cmd.args.get("keys")) ? $t1 : cmd.args.get("key"));
    if ($.isinstance(keys, $.tup($.list, $.tuple))) {
      keys = $m.join("+", (function* ($first) { for (const k of $.iter($first)) { yield $.str(k); } })($.iter(keys)));
    }
    return (($.isinstance(keys, $.str) && $.t(keys)) ? ("pressing " + $.fmt(keys)) : "pressing keys");
  }
  return $.dictOf(["type", "typing"], ["drag", "a drag"], ["open", "opening an app"]).get(cmd.verb, "a click");
}
export function drive_refused(cmd, consent) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, consent] = $.bindKw(arguments, ["cmd", "consent"]);
  if (!$.t(consent)) {
    return ("This task needs Drive (control of your keyboard and mouse), and Drive is not allowed in Freefall on this computer. Left undone: " + $.fmt(drive_step(cmd)) + " and the rest of the task.");
  }
  return ("This task needs control of your keyboard and mouse (Drive), which was not allowed. Left undone: " + $.fmt(drive_step(cmd)) + " and the rest of the task.");
}
DRIVE_HINTS = $.dictOf(["open_not_found", "no app or folder has that name on this computer. You get one more try: write open with the app's exact name if you know it (a spelling fix or its full name). Do not search the web, open a link or download anything instead. If it is not installed, tell the user with say and end with done."]);
export function error_code(error) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [error] = $.bindKw(arguments, ["error"]);
  if (!$.isinstance(error, $.str)) {
    return "";
  }
  return $m.strip($.next((function* ($first) { for (const [text, code] of $.iter($first)) { if (!$m.startswith(error, text)) continue; yield code; } })($.iter(WINDOWS_REFUSALS.items())), $.getitem($m.split(error, ":"), 0)));
}
export function did_you_mean(error) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [error] = $.bindKw(arguments, ["error"]);
  let _, sep, guess, text, $t1, $t2;
  if (!$.eq(error_code(error), "open_not_found")) {
    return null;
  }
  [_, sep, guess] = $.unpack($m.partition(error, "did_you_mean="), 3);
  text = ($.t(sep) ? $m.strip(($.t($t1 = _clean_text(guess)) ? $t1 : ""), "\"'“”‘’ ") : "");
  return ($.t($t2 = $.slice(text, null, 80)) ? $t2 : null);
}
export function guess_hint(guess) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [guess] = $.bindKw(arguments, ["guess"]);
  if (!$.t(guess)) {
    return "";
  }
  return (" The app looked for a close match: did you mean \"" + $.fmt(guess) + "\"? If that is the app the user meant, write open \"" + $.fmt(guess) + "\".");
}
export function not_installed(name, guess) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name, guess] = $.bindKw(arguments, ["name", "guess"]);
  if (guess === undefined) guess = null;
  let shown, $t1;
  shown = ($.t($t1 = $.slice($m.strip(name), null, 80)) ? $t1 : "that app");
  if ($.t(guess)) {
    return ("I could not find an app called “" + $.fmt(shown) + "”; did you mean “" + $.fmt(guess) + "”? Freefall does not search the web or download apps for it.");
  }
  return ("No app named “" + $.fmt(shown) + "” is on this Mac. Freefall does not search the web or download apps for it.");
}
export function recoverable(error, mode) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [error, mode] = $.bindKw(arguments, ["error", "mode"]);
  let code;
  if ((!$.isinstance(error, $.str) || !$.in_(mode, $.tup("background", "dry-run", "drive")))) {
    return null;
  }
  code = error_code(error);
  if ($.eq(mode, "drive")) {
    if ($.in_(code, DRIVE_RECOVERABLE)) {
      return DRIVE_HINTS.get(code);
    }
    return ($.in_(code, DRIVE_RETRYABLE) ? RECOVERY_HINTS.get(code) : null);
  }
  return RECOVERY_HINTS.get(code);
}
DRIVE_RETRYABLE = $.frozenset($.setOf("input_not_focused", "read_only_field", "inside_control", "not_selected"));
export function in_parts(cmd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
  let $t1, $t2, $t3, $t4;
  return ($.t($t4 = $.in_(cmd.verb, $.tup("click", "double", "drag"))) ? $t4 : ($.t($t1 = ($.t($t3 = $.eq(cmd.verb, "scroll")) ? ($.t($t2 = $.getitem(cmd.args, "dx")) ? $.getitem(cmd.args, "dy") : $t2) : $t3)) ? $t1 : ($.eq(cmd.verb, "type") && $.any((function* ($first) { for (const c of $.iter($first)) { yield $.in_(c, $.getitem(cmd.args, "text")); } })($.iter("\n\r\t"))))));
}
export function covered(error, cmd, session) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [error, cmd, session] = $.bindKw(arguments, ["error", "cmd", "session"]);
  let instead;
  if ((!$.eq(error, "off_target_window") || !$.eq(session.mode, "background") || !$.eq(session.platform, "windows"))) {
    return null;
  }
  if ($.eq(cmd.verb, "drag")) {
    return null;
  }
  instead = "Use a listed element (press #N, type #N) where there is one: that works behind other windows. If there is none, ask the user with say to bring the window back.";
  if ($.t(in_parts(cmd))) {
    return ($.fmt($.attr(cmd, "raw")) + " was refused: another window is over that place. It may have been partly done, so look at the new screenshot before you try again. " + $.fmt(instead));
  }
  return ($.fmt($.attr(cmd, "raw")) + " did not run: another window is in front there, or the app's window is minimized. " + $.fmt(instead));
}
export function held_back(error, session, frame) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [error, session, frame] = $.bindKw(arguments, ["error", "session", "frame"]);
  return ($.isinstance(error, $.str) && ($m.startswith(error, "held:") || ($.in_(error, $.tup("stale_target", "off_target_window")) && (session.frame_hold(frame) != null))));
}
export function posted_nothing(error, cmd, session) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [error, cmd, session] = $.bindKw(arguments, ["error", "cmd", "session"]);
  let $t1, $t2;
  if (($.eq(error, "off_target_window") && $.t(in_parts(cmd)))) {
    return false;
  }
  return ($.t($t2 = held_back(error, session, null)) ? $t2 : $.bool(($.t($t1 = covered(error, cmd, session)) ? $t1 : recoverable(error, session.mode))));
}
export function client_to_session(at, frame) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [at, frame] = $.bindKw(arguments, ["at", "frame"]);
  let client_ts;
  client_ts = ((frame != null) ? frame.meta.get("client_ts") : null);
  if ((!$.isinstance(at, $.tup($.int, $.float)) || !$.isinstance(client_ts, $.tup($.int, $.float)))) {
    return null;
  }
  return $.add(at, $.sub(frame.t, client_ts));
}
RUN_ENDED = "run ended with an error or a cancel";
export function task_mode(brain) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [brain] = $.bindKw(arguments, ["brain"]);
  let item_mode;
  item_mode = $.getattr(brain.executor, "item_mode", null);
  return ($.callable(item_mode) ? item_mode() : brain.executor.s.mode);
}
const $default1_limit_s = FOCUS_WAIT_S;
SessionBrain = $.cls(class SessionBrain extends Brain {
  effective_mode() {
    const self = this;
    return task_mode(self);
  }
  drive_can_ask() {
    const self = this;
    let s;
    s = self.executor.s;
    return ($.isinstance(self.executor, WireSink) && !$.t(self.executor.scripted) && !$.t(self.killswitch.stopped) && !$.t(s.local) && $.eq(s.mode, "background") && $.in_("drive.ask", s.capabilities) && !$.t($.getattr(s, "private_capture", false)) && (s.planning === self) && !$.t(self._drive_asked) && (self.drive_grant == null) && !$.t(self.cfg.guide) && !$.t(self.cfg.dry_run));
  }
  *ask_drive(reason, cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [reason, cmd] = $.bindKw(arguments, ["reason", "cmd"]);
    const self = this;
    let s, rid, task_id, loop, deadline, left, asked_at, answer, by, consent, approved, $t1, $t2, $t3;
    s = self.executor.s;
    self._drive_asked = true;
    s.drive_serial = s.drive_serial + 1;
    rid = ("d_" + $.fmt(s.drive_serial, "04d"));
    task_id = $.str(s.current);
    self._log("drive_asked", $.kw({ task_id, request_id: rid, reason, verb: cmd.verb }));
    loop = asyncio.get_running_loop();
    deadline = s.task_deadline;
    left = null;
    if (((deadline != null) && !$.t(deadline.expired()) && (deadline.when() != null))) {
      left = $.max(0.0, $.sub(deadline.when(), loop.time()));
      deadline.reschedule(null);
    }
    asked_at = loop.time();
    s.drive_open = rid;
    try {
      answer = (yield* s.request(rid, "drive.request", DRIVE_ASK_TIMEOUT_S, $.kw({ request_id: rid, task_id, reason, summary: $.getitem(DRIVE_ASKS, reason), countdown_s: DRIVE_ASK_TIMEOUT_S })));
    } finally {
      s.drive_open = null;
      if (((left != null) && !$.t(deadline.expired()))) {
        deadline.reschedule($.add(loop.time(), left));
      }
      $t1 = self.cfg;
      $t1.max_seconds = $.iadd($t1.max_seconds, $.sub(loop.time(), asked_at));
    }
    by = ($.t($t2 = $m.pop(s.drive_by, rid, null)) ? $t2 : ((answer != null) ? "button" : "timeout"));
    consent = ($.bool(s.consent) && $.in_("drive", s.modes));
    approved = ($.t($t3 = (answer === true)) ? consent : $t3);
    self._log("drive_answered", $.kw({ task_id, request_id: rid, approved, by }));
    if (!$.t(approved)) {
      self._log("drive_ended", $.kw({ task_id, request_id: rid, why: "refused" }));
      self.killswitch.trigger(drive_refused(cmd, consent));
      return null;
    }
    self._hold_drive($.tup(task_id, rid));
    yield* s.emit("drive.task", $.kw({ task_id, request_id: rid, active: true }));
    $m.append(self.feedback, "The user allowed Drive for this task: your lines now move the real pointer and keyboard, in the app in front. The screen may have changed while they answered: look at it again and do that step.");
  }
  _hold_drive(grant) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [grant] = $.bindKw(arguments, ["grant"]);
    const self = this;
    let hints;
    self.drive_grant = grant;
    self.executor.drive_task = grant;
    self.cfg.background = false;
    for (hints of $.iter($.tup(self.hints, self.private_hints))) {
      while ($.in_(BACKGROUND_HINT, hints)) {
        $m.remove(hints, BACKGROUND_HINT);
      }
    }
  }
  carry_drive(replayed) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [replayed] = $.bindKw(arguments, ["replayed"]);
    const self = this;
    let grant;
    self._drive_asked = replayed._drive_asked;
    if ((replayed.drive_grant != null)) {
      [grant, replayed.drive_grant] = $.unpack($.tup(replayed.drive_grant, null), 2);
      replayed.executor.drive_task = null;
      self._hold_drive(grant);
    }
  }
  *asks_drive_first(cmd, timing, frame, assessment) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, timing, frame, assessment] = $.bindKw(arguments, ["cmd", "timing", "frame", "assessment"]);
    const self = this;
    if (!($.t(self.cfg.background) && !$.t(self._releasing) && !$.t(self._refused_turn) && !$.t(self.interrupted.is_set()) && $.t(self.drive_can_ask()) && $.t(global_shortcut(cmd, self.cfg.platform, $.kw({ held: self.gate.held_keys() }))))) {
      return false;
    }
    self._not_run(cmd);
    if ((assessment != null)) {
      assessment.cancel();
    }
    timing.dispatched_t = self.clock.now();
    $.setitem(timing.extra, "verdict", "deny");
    $.setitem(timing.extra, "drive_asked", true);
    self._finish_timing(timing);
    self._refused_turn = true;
    yield* self._release_held_keys(timing, frame);
    self.interrupt("drive asked");
    yield* self.ask_drive("keys", cmd);
    return true;
  }
  *_settle() {
    const self = this;
    let cmd, via, no_change;
    [cmd, via] = $.unpack($.tup(self._last_mutating_cmd, self._last_mutating_via), 2);
    no_change = (yield* super._settle());
    if (($.t(no_change) && (cmd != null) && $.eq(via, "pid-events") && $.t(self.cfg.background))) {
      self._no_effect_posts = self._no_effect_posts + 1;
      if (($.ge(self._no_effect_posts, NO_EFFECT_ASKS) && $.lt(self._turn_no, self.cfg.max_turns) && $.t(self.drive_can_ask()) && !$.t(self.killswitch.stopped))) {
        self._log("drive_no_effect", $.kw({ count: self._no_effect_posts, verb: cmd.verb }));
        yield* self.ask_drive("pointer", cmd);
      }
    }
    return no_change;
  }
  _posted_nothing(cmd, error) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, error] = $.bindKw(arguments, ["cmd", "error"]);
    const self = this;
    return posted_nothing(error, cmd, self.executor.s);
  }
  carry_not_found(replayed) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [replayed] = $.bindKw(arguments, ["replayed"]);
    const self = this;
    self._not_found = $.getattr(replayed, "_not_found", null);
  }
  link_front() {
    const self = this;
    let s, focus, after;
    s = self.executor.s;
    if ($.eq(task_mode(self), "background")) {
      return $.getattr(s, "target_app", null);
    }
    if ($.lt($.getattr(s, "state_t", 0.0), $.add($.getattr(s, "focus_moved_t", 0.0), FOCUS_REPORT_LAG_S))) {
      return null;
    }
    focus = s.state.get("ax_focus");
    after = ($.isinstance(focus, $.dict) ? _cmd_serial(focus.get("after_cmd")) : 0);
    if (($.lt(after, $.getattr(s, "focus_moved_serial", 0)) || $.gt(after, s.serial))) {
      return null;
    }
    return self.frontmost_app();
  }
  *_let_go_bounded(why) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [why] = $.bindKw(arguments, ["why"]);
    const self = this;
    let frame, now, timing, $t1, $t2, $t3, $t4;
    yield* super._let_go_bounded(why);
    if ((!$.eq(why, RUN_ENDED) || !$.t($.getattr(self.executor.s, "shutting_down", false)))) {
      return null;
    }
    frame = self.ring.newest();
    if (((frame == null) || !$.t($.sub(self.gate.held, $.setOf("mouse"))))) {
      return null;
    }
    now = self.clock.now();
    timing = ActionTiming(0, 0, ("release keys  [" + $.fmt(why) + "]"), frame.t, now, now, now, now);
    try {
      $t1 = asyncio.timeout(loop_mod.LET_GO_TIMEOUT_S);
      yield* $t1.__aenter__();
      $t2 = true;
      try {
        yield* self._release_held_keys(timing, frame);
      } catch ($e3) {
        $t2 = false;
        if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
      } finally {
        if ($t2) yield* $t1.__aexit__(null, null, null);
      }
    } catch ($e4) {
      const $e = $.exc($e4);
      if ($.isinstance($e, $.BaseException)) {
      } else {
        throw $e4;
      }
    }
  }
  _ended_unrefused() {
    const self = this;
    let $t1;
    if (((self._ran_turn_no != null) && ($.lt(self._refused_turn_no, ($t1 = self._ran_turn_no)) && $.lt($t1, self._turn_no)))) {
      self._recoveries = 0;
    }
  }
  _count_refusal() {
    const self = this;
    if ($.ge(self._turn_no, 1)) {
      self._ended_unrefused();
      self._refused_turn_no = self._turn_no;
    }
    return self._recoveries;
  }
  __init__(...$args) {
    let [args, kwargs] = $.params($args, [], true, [], true);
    const self = this;
    super.__init__(...$.spread(args), $.kw({ ...$.obj(kwargs) }));
    if ($.isinstance(self.executor, WireSink)) {
      self.executor.stopping = $.attr(self, "_stopping");
      self.executor.releasing = (() => self._releasing);
      self.executor.keys_elsewhere = $.attr(self, "keys_elsewhere");
      self.executor.before_send = $.attr(self, "_check_before_send");
      self.executor.opened = $.attr(self, "_key_app_opened");
      self.executor.kept_front = $.attr(self, "_key_app_kept");
    }
  }
  _check_before_send(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    if ($.t(self._promoted_stale(cmd))) {
      self._promoted_aborted = true;
      return "stale_target";
    }
    return null;
  }
  _may_have_sent(cmd, error) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, error] = $.bindKw(arguments, ["cmd", "error"]);
    const self = this;
    let $t1;
    if ($.t(super._may_have_sent(cmd, error))) {
      return true;
    }
    return ($.t($t1 = $.bool(covered(error, cmd, self.executor.s))) ? in_parts(cmd) : $t1);
  }
  frontmost_app() {
    const self = this;
    let name;
    name = self.executor.s.state.get("frontmost_app");
    return ($.isinstance(name, $.str) ? name : null);
  }
  state_hints() {
    const self = this;
    let state, out, shown;
    state = self.executor.s.state;
    out = [];
    shown = (() => { const $r = $.dictOf(); for (const [k, v] of $.iter(state.items())) { if (!!$.in_(k, $.tup("ax_focus", "drive_consent"))) continue; $r.set(k, v); } return $r; })();
    if ($.t(shown)) {
      $m.append(out, $.add("Client state (untrusted): ", $.slice(json.dumps(shown), null, 1024)));
    }
    if ((state.get("page_unreadable") === true)) {
      $m.append(out, loop_mod.PAGE_UNREADABLE_HINT);
    }
    return out;
  }
  *window_now() {
    const self = this;
    return null;
  }
  notes_app() {
    const self = this;
    let $t1;
    return ($.t($t1 = $.attr(self.executor.s, "target_app")) ? $t1 : self.frontmost_app());
  }
  *target_windows(frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame] = $.bindKw(arguments, ["frame"]);
    const self = this;
    let s, reply, covers, $t1;
    s = self.executor.s;
    if (!$.in_("ax.query", $.getattr(s, "capabilities", $.tup()))) {
      return null;
    }
    try {
      reply = (yield* s.window_query());
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e1;
      }
    }
    covers = ($.isinstance(reply, $.dict) ? reply.get("covers") : null);
    if ((!$.isinstance(covers, $.list) || !$.eq(reply.get("frame"), [frame.width, frame.height]))) {
      return null;
    }
    return (() => { const $r = []; for (const r of $.iter(covers)) { if (!($.isinstance(r, $.list) && $.eq($.len(r), 4) && $.all((function* ($first) { for (const v of $.iter($first)) { yield ($.type(v) === $.int); } })($.iter(r))) && $.gt($.getitem(r, 2), 0) && $.gt($.getitem(r, 3), 0))) continue; $r.push(r); } return $r; })();
  }
  *read_controls() {
    const self = this;
    let s, elements, app, front, store, latest, shown, $t1, $t2;
    s = self.executor.s;
    if (!$.in_("ax.query", $.getattr(s, "capabilities", $.tup()))) {
      return null;
    }
    try {
      elements = (yield* s.ax_query());
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e1;
      }
    }
    app = $.getattr(s, "ax_app", null);
    front = ($.t($t2 = $.getattr(s, "state", null)) ? $t2 : $.dictOf()).get("frontmost_app");
    store = $.getattr(self, "elements", null);
    latest = ($.t(store) ? $.attr(store, "latest") : null);
    shown = $.getattr(latest, "app", null);
    if (((elements == null) || !$.t(app) || ($.t(front) && !$.eq(app, front) && !$.eq(app, shown)))) {
      return null;
    }
    return elements;
  }
  clicks_keep_app() {
    const self = this;
    let s;
    s = self.executor.s;
    return ($.bool($.attr(s, "target_app")) && ($.eq(task_mode(self), "background") || $.bool(s.private_capture)));
  }
  *front_bundle() {
    const self = this;
    return self._reported_app(self.executor.s.serial);
  }
  last_front_bundle() {
    const self = this;
    let bundle;
    bundle = self.executor.s.state.get("frontmost_bundle");
    return ($.isinstance(bundle, $.str) ? bundle : null);
  }
  plan_app_now() {
    const self = this;
    return self._reported_app(_cmd_serial($.getattr(self.executor.s, "sent_cmd_id", null)));
  }
  *app_after_last_line() {
    const self = this;
    let s, serial, t0, moved, deadline, app;
    s = self.executor.s;
    serial = _cmd_serial($.getattr(s, "sent_cmd_id", null));
    if (!$.t(serial)) {
      return null;
    }
    t0 = time.monotonic();
    moved = $.max(self._app_left_t, $.getattr(s, "focus_moved_t", 0.0));
    deadline = $.min($.add(moved, FOCUS_SETTLED_S), $.add(t0, FOCUS_WAIT_S));
    while ((((app = self._app_report(serial)) == null) && $.lt(time.monotonic(), deadline) && !$.t(self._stopping()))) {
      yield* asyncio.sleep(0.05);
    }
    self._log("app_report_wait", $.kw({ waited_s: $.round($.sub(time.monotonic(), t0), 3), found: (app != null) }));
    return app;
  }
  _app_report(serial) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [serial] = $.bindKw(arguments, ["serial"]);
    const self = this;
    let s, bundle, focus, state_t;
    s = self.executor.s;
    bundle = s.state.get("frontmost_bundle");
    focus = s.state.get("ax_focus");
    if ((!$.isinstance(bundle, $.str) || !$.t(bundle) || $.gt($.len(bundle), 255))) {
      return null;
    }
    if ((!$.isinstance(focus, $.dict) || !$.eq(_cmd_serial(focus.get("after_cmd")), serial))) {
      return null;
    }
    state_t = $.getattr(s, "state_t", 0.0);
    if ($.lt(state_t, $.add(self._app_left_t, FOCUS_REPORT_LAG_S))) {
      return null;
    }
    if ($.gt($.getattr(s, "front_changed_t", 0.0), self._app_left_t)) {
      return null;
    }
    return bundle;
  }
  _reported_app(serial) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [serial] = $.bindKw(arguments, ["serial"]);
    const self = this;
    let s, bundle, focus;
    s = self.executor.s;
    bundle = s.state.get("frontmost_bundle");
    if ((!$.isinstance(bundle, $.str) || $.gt($.len(bundle), 255) || (self.client_focus() == null))) {
      return null;
    }
    focus = s.state.get("ax_focus");
    if ((!$.isinstance(focus, $.dict) || !$.eq(_cmd_serial(focus.get("after_cmd")), serial))) {
      return null;
    }
    return bundle;
  }
  _note_focus_moved() {
    const self = this;
    let s;
    if ($.t(self._keys_refused)) {
      self._keys_refused = false;
      return null;
    }
    super._note_focus_moved();
    s = self.executor.s;
    s.focus_moved_t = self._focus_moved_t;
    s.focus_moved_serial = s.serial;
  }
  _focus_stayed(cmd, res) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, res] = $.bindKw(arguments, ["cmd", "res"]);
    const self = this;
    let $t1;
    return ($.t($t1 = !$.t($.attr(self.executor.s, "target_app"))) ? super._focus_stayed(cmd, res) : $t1);
  }
  client_focus() {
    const self = this;
    let s, f, after;
    s = self.executor.s;
    if ($.lt($.getattr(s, "state_t", 0.0), $.add($.getattr(s, "focus_moved_t", 0.0), FOCUS_REPORT_LAG_S))) {
      return null;
    }
    if ($.t(self._read_in_another_app())) {
      return null;
    }
    f = s.state.get("ax_focus");
    if (!$.isinstance(f, $.dict)) {
      return null;
    }
    after = _cmd_serial(f.get("after_cmd"));
    if (($.lt(after, $.getattr(s, "focus_moved_serial", 0)) || $.gt(after, s.serial))) {
      return null;
    }
    return _report_element(f);
  }
  _reported_secure_focus() {
    const self = this;
    let s, f, el, after, rb, kb;
    s = self.executor.s;
    f = s.state.get("ax_focus");
    if (!$.isinstance(f, $.dict)) {
      return null;
    }
    el = _report_element(f);
    if (((el == null) || !$.t(secure_field(el)))) {
      return null;
    }
    after = _cmd_serial(f.get("after_cmd"));
    if (($.lt(after, $.getattr(s, "focus_moved_serial", 0)) || $.gt(after, s.serial))) {
      return null;
    }
    [rb, kb] = $.unpack($.tup(f.get("bundle"), s.state.get("keys_bundle")), 2);
    if (($.isinstance(rb, $.str) && $.t(rb) && $.isinstance(kb, $.str) && $.t(kb) && !$.t(_same_app(rb, kb)))) {
      return null;
    }
    return el;
  }
  _focus_report_pending() {
    const self = this;
    let s, moved, f;
    s = self.executor.s;
    moved = $.getattr(s, "focus_moved_serial", 0);
    if ((!$.t(moved) || !$.eq(moved, _cmd_serial($.getattr(s, "sent_cmd_id", null))))) {
      return false;
    }
    f = s.state.get("ax_focus");
    if (!$.isinstance(f, $.dict)) {
      return false;
    }
    return $.lt(_cmd_serial(f.get("after_cmd")), moved);
  }
  *_await_promotion_focus(limit_s) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [limit_s] = $.bindKw(arguments, ["limit_s"]);
    if (limit_s === undefined) limit_s = 1.1;
    const self = this;
    let s, sent, t0, deadline;
    if (!$.t(self._focus_report_pending())) {
      return null;
    }
    s = self.executor.s;
    sent = $.getattr(s, "sent_cmd_id", null);
    t0 = time.monotonic();
    deadline = $.min($.add($.getattr(s, "focus_moved_t", 0.0), FOCUS_SETTLED_S), $.add(t0, limit_s));
    while (($.lt(time.monotonic(), deadline) && !$.t(self._stopping()))) {
      yield* asyncio.sleep(0.05);
      if ((!$.t(self._focus_report_pending()) || !$.eq($.getattr(s, "sent_cmd_id", null), sent))) {
        break;
      }
    }
  }
  _read_in_another_app() {
    const self = this;
    let s, f;
    s = self.executor.s;
    if ($.in_("focus.bundle", $.getattr(s, "capabilities", $.tup()))) {
      f = s.state.get("ax_focus");
      return ($.isinstance(f, $.dict) && !$.t(_same_app(f.get("bundle"), s.state.get("keys_bundle"))));
    }
    return $.lt($.getattr(s, "state_t", 0.0), $.add($.getattr(s, "front_changed_t", 0.0), FRONT_STALE_S));
  }
  _focus_unknown_after_switch() {
    const self = this;
    let s, changed;
    if ($.t(self._report_held_back())) {
      return true;
    }
    s = self.executor.s;
    changed = $.getattr(s, "front_changed_t", 0.0);
    if ($.le(changed, self._focus_planned_t)) {
      return false;
    }
    if ($.lt($.abs($.sub(changed, $.getattr(s, "focus_moved_t", 0.0))), FOCUS_REPORT_LAG_S)) {
      return false;
    }
    return (self.client_focus() == null);
  }
  _report_held_back() {
    const self = this;
    let s, f, after;
    s = self.executor.s;
    if ($.lt($.getattr(s, "state_t", 0.0), $.add($.getattr(s, "focus_moved_t", 0.0), FOCUS_REPORT_LAG_S))) {
      return false;
    }
    f = s.state.get("ax_focus");
    if ((!$.isinstance(f, $.dict) || (_report_element(f) == null))) {
      return false;
    }
    after = _cmd_serial(f.get("after_cmd"));
    if (($.lt(after, $.getattr(s, "focus_moved_serial", 0)) || $.gt(after, s.serial))) {
      return false;
    }
    return self._read_in_another_app();
  }
  _report_element() {
    const self = this;
    let f;
    f = self.executor.s.state.get("ax_focus");
    return ($.isinstance(f, $.dict) ? _report_element(f) : null);
  }
  focus_due() {
    const self = this;
    let s, moved;
    s = self.executor.s;
    moved = $.getattr(s, "focus_moved_serial", 0);
    if ((!$.t(moved) || !$.eq(moved, _cmd_serial($.getattr(s, "sent_cmd_id", null))) || !$.in_("ax_focus", s.state))) {
      return false;
    }
    if ($.ge(time.monotonic(), $.add($.getattr(s, "focus_moved_t", 0.0), FOCUS_SETTLED_S))) {
      return false;
    }
    return (self.client_focus() == null);
  }
  *await_focus(limit_s) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [limit_s] = $.bindKw(arguments, ["limit_s"]);
    if (limit_s === undefined) limit_s = $default1_limit_s;
    const self = this;
    let s, sent, t0, deadline;
    if (!$.t(self.focus_due())) {
      return null;
    }
    s = self.executor.s;
    sent = $.getattr(s, "sent_cmd_id", null);
    t0 = time.monotonic();
    deadline = $.min($.add($.getattr(s, "focus_moved_t", 0.0), FOCUS_SETTLED_S), $.add(t0, limit_s));
    while (($.lt(time.monotonic(), deadline) && !$.t(self._stopping()))) {
      yield* asyncio.sleep(0.05);
      if (((self.client_focus() != null) || !$.eq($.getattr(s, "sent_cmd_id", null), sent))) {
        break;
      }
    }
    self._log("focus_wait", $.kw({ waited_s: $.round($.sub(time.monotonic(), t0), 3), fresh: (self.client_focus() != null) }));
  }
  focus_hint() {
    const self = this;
    let s, f, after;
    s = self.executor.s;
    f = s.state.get("ax_focus");
    if ((!$.isinstance(f, $.dict) || $.t(self._read_in_another_app()))) {
      return null;
    }
    after = _cmd_serial(f.get("after_cmd"));
    if (($.lt(after, $.getattr(s, "focus_moved_serial", 0)) || $.gt(after, s.serial))) {
      return null;
    }
    return _report_element(f);
  }
  *read_focus_now() {
    const self = this;
    let s, sent, serial, t0, f, retried, left, why, el, $t1, $t2, $t3, $t4, $t5;
    s = self.executor.s;
    if ((!$.in_("ax.focus", $.getattr(s, "capabilities", $.tup())) || $.t(self._stopping()))) {
      return null;
    }
    sent = $.getattr(s, "sent_cmd_id", null);
    serial = _cmd_serial(sent);
    if ((!$.t(serial) || $.gt(serial, s.serial))) {
      return null;
    }
    t0 = time.monotonic();
    try {
      f = (yield* s.focus_query(sent, FOCUS_READ_S));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        f = null;
      } else {
        throw $e1;
      }
    }
    retried = false;
    if (((f == null) && !$.t(self._stopping()) && $.eq($.getattr(s, "sent_cmd_id", null), sent))) {
      left = $.sub(FOCUS_READ_LIMIT_S, $.sub(time.monotonic(), t0));
      if ($.ge(left, FOCUS_READ_RETRY_MIN_S)) {
        retried = true;
        try {
          f = (yield* s.focus_query(sent, left));
        } catch ($e2) {
          const $e = $.exc($e2);
          if ($.isinstance($e, $.Exception)) {
            f = null;
          } else {
            throw $e2;
          }
        }
      }
    }
    why = _focus_read_refused(f, sent);
    if ((!$.t(why) && $.t(self.clicks_keep_app()) && !$.t(_same_app(f.get("keys_bundle"), s.state.get("keys_bundle"))))) {
      why = "not the bound app";
    }
    if ((!$.t(why) && !$.eq($.getattr(s, "sent_cmd_id", null), sent))) {
      why = "a line was sent meanwhile";
    }
    self._log("focus_read", $.kw({ waited_s: $.round($.sub(time.monotonic(), t0), 3), ok: !$.t(why), why: ($.t($t3 = why) ? $t3 : null), retried }));
    if ($.t(why)) {
      return null;
    }
    el = _report_element(f);
    if ((f.get("secure") === true)) {
      $.setitem(el, "role", "AXSecureTextField");
    }
    self._read_raw = $.dictOf(["role", $.slice($.str(($.t($t4 = f.get("role")) ? $t4 : "")), null, 128)], ["title", $.slice($.str(($.t($t5 = f.get("title")) ? $t5 : "")), null, 256)]);
    return $.tup(el, $.getitem(f, "keys_bundle"));
  }
  *_start_cmd(cmd, frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, frame] = $.bindKw(arguments, ["cmd", "frame"]);
    const self = this;
    let s, preview;
    s = self.executor.s;
    s.serial = s.serial + 1;
    s.cmd_id = ("c_" + $.fmt(s.serial, "012d"));
    preview = (($.in_(cmd.verb, MUTATING) && !$.eq(cmd.verb, "copy") && !$.eq(s.mode, "guide")) ? target(cmd, frame) : null);
    if ($.t(preview)) {
      yield* s.emit("computer.safety.started", $.kw({ cmd_id: s.cmd_id, target: preview, frame_seq: frame.seq }));
    } else {
      yield* s.emit("computer.safety.started", $.kw({ cmd_id: s.cmd_id }));
    }
    return preview;
  }
  *_start_retry(cmd, frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, frame] = $.bindKw(arguments, ["cmd", "frame"]);
    const self = this;
    yield* self._start_cmd(cmd, frame);
  }
  _task_cmd(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let s;
    super._task_cmd(cmd);
    if (($.in_($.getitem(cmd.args, "op"), $.tup("activate", "done")) && (self.tasks.get($.getitem(cmd.args, "id")) != null))) {
      s = self.executor.s;
      s.stopped.discard($.getitem(cmd.args, "id"));
      s.asked.discard($.getitem(cmd.args, "id"));
    }
  }
  *_dispatch(cmd, timing, frame, assessment, plan) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, timing, frame, assessment, plan] = $.bindKw(arguments, ["cmd", "timing", "frame", "assessment", "plan"]);
    if (assessment === undefined) assessment = null;
    if (plan === undefined) plan = null;
    const self = this;
    let s, preview, error, why, seen, name, reason, hint, stepped, note, inside, hit, x, y, $t1, $t2, $t3, $t4, $t5;
    if ($.t((yield* self.asks_drive_first(cmd, timing, frame, assessment)))) {
      return null;
    }
    if (($.eq(cmd.verb, "point") || $.t(self.refuses(cmd)))) {
      return (yield* Brain._dispatch(self, cmd, timing, frame, assessment, plan));
    }
    s = self.executor.s;
    if ((($.t(self.interrupted.is_set()) || $.t(self.killswitch.stopped)) && !$.t(self._releasing))) {
      self._not_run(cmd);
      if ($.t(assessment)) {
        assessment.cancel();
      }
      return null;
    }
    if ($.t(self.refuses_draw(cmd, timing, assessment))) {
      return null;
    }
    if ($.t(self.skips_past_stroke_limit(cmd, timing, assessment))) {
      return null;
    }
    if ($.t(self.refuses_long_type(cmd, timing, assessment))) {
      return null;
    }
    if ($.t(self.refuses_link_after_not_found(cmd, timing, assessment))) {
      return null;
    }
    if (!$.t(s.local)) {
      sync_held(self.executor.held, s.state.get("held", []));
    }
    preview = (yield* self._start_cmd(cmd, frame));
    try {
      yield* super._dispatch(as_sent(cmd, self.link_front()), timing, frame, assessment, plan);
    } finally {
      if (($.t(preview) && !$.eq(s.sent_cmd_id, s.cmd_id))) {
        $t1 = suppress($.Exception);
        $.enter($t1);
        $t2 = true;
        try {
          yield* s.emit("computer.safety.finished", $.kw({ cmd_id: s.cmd_id, withdrawn: true }));
        } catch ($e3) {
          $t2 = false;
          if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
        } finally {
          if ($t2) $t1.__exit__(null, null, null);
        }
      }
    }
    $.setitem(timing.extra, "cmd_id", s.cmd_id);
    yield* self.report(timing);
    if (($.t(timing.extra.get("repeat_skipped")) && $.eq(self._refused_line, cmd.as_written))) {
      self._done_summary = null;
      self.killswitch.trigger("command failed or denied");
      return null;
    }
    if (($.t(timing.extra.get("repeat_skipped")) || $.t(timing.extra.get("skipped")))) {
      return null;
    }
    error = timing.extra.get("error");
    if (($.t(error) && ($.in_(cmd.verb, draw.ALL_DRAW_VERBS) || $.in_(cmd.verb, READS_ITS_FRAME)))) {
      return null;
    }
    if (($.t(error) || $.eq(timing.extra.get("verdict"), "deny"))) {
      self._done_summary = null;
      self._refused_turn = true;
      self._refused_line = cmd.as_written;
      if (($.t(self._turn_actions) && $.eq($.getitem(self._turn_actions, -1), self._action_entry(cmd)) && !$.eq(self.gate.asked_cmd, s.cmd_id) && $.t(posted_nothing(error, cmd, s)))) {
        $m.pop(self._turn_actions);
      }
      self.interrupt("command rejected");
      if (($.t(timing.extra.get("focus_not_text")) && $.lt(self._count_refusal(), MAX_RECOVERIES))) {
        self._recoveries = self._recoveries + 1;
      } else if ((!$.t(error) && $.t(floor_unasked(timing.extra.get("deny_reason"))) && $.lt(self._count_refusal(), MAX_RECOVERIES))) {
        self._recoveries = self._recoveries + 1;
        $m.append(self.feedback, ($.fmt($.attr(cmd, "raw")) + " was not run: " + $.fmt(FLOOR_UNASKED_NOTE) + "."));
      } else if ((!$.t(error) && $.t(timing.extra.get("hold_needs_point")) && $.lt(self._count_refusal(), MAX_RECOVERIES))) {
        self._recoveries = self._recoveries + 1;
      } else if ($.t(held_back(error, s, frame))) {
      } else if ($.eq(error, "stale_target")) {
        if (!$.t((yield* s.ring.wait_for(((f) => $.gt(f.seq, frame.seq)), 5)))) {
          self.killswitch.trigger("no fresh frame");
        }
      } else if (($.t((why = covered(error, cmd, s))) && $.lt(self._count_refusal(), MAX_RECOVERIES))) {
        self._recoveries = self._recoveries + 1;
        $m.append(self.feedback, why);
        self._refused_may_have_run = in_parts(cmd);
        seen = s.ring.newest();
        if (($.t(in_parts(cmd)) && !$.t((yield* s.ring.wait_for(((f) => $.gt(f.seq, seen.seq)), 5))))) {
          self.killswitch.trigger("no fresh frame");
        }
      } else if (($.eq(task_mode(self), "drive") && $.in_(error_code(error), DRIVE_RECOVERABLE))) {
        if (((self._not_found == null) && $.lt(self._count_refusal(), MAX_RECOVERIES))) {
          self._not_found = $.tup(self._turn_no, cmd.args.get("text", ""));
          self._guess = did_you_mean(error);
          self._recoveries = self._recoveries + 1;
          $m.append(self.feedback, $.add(($.fmt($.attr(cmd, "raw")) + " did not run (open_not_found): " + $.fmt(recoverable(error, task_mode(self)))), guess_hint(self._guess)));
        } else {
          name = ($.t(self._not_found) ? $.getitem(self._not_found, 1) : $.getitem(cmd.args, "text"));
          self.killswitch.trigger(not_installed(name, ($.t($t4 = did_you_mean(error)) ? $t4 : self._guess)));
        }
      } else if (($.t(self.drive_can_ask()) && $.t((reason = DRIVE_NEEDS.get(error_code(error)))))) {
        yield* self.ask_drive(reason, cmd);
      } else if (((self.drive_grant != null) && $.eq(error_code(error), "mode_unavailable"))) {
        self.drive_end_why = "mode_unavailable";
        self.killswitch.trigger(("Drive for this task ended before it was done. Left undone: " + $.fmt(drive_step(cmd)) + " and the rest of the task."));
      } else if (($.t((hint = recoverable(error, task_mode(self)))) && $.lt(self._count_refusal(), MAX_RECOVERIES))) {
        self._recoveries = self._recoveries + 1;
        if ($.t((stepped = stepped_focus(error)))) {
          hint = STEPPED_FOCUS_NOT_TYPED;
        }
        note = ($.fmt($.attr(cmd, "raw")) + " did not run (" + $.fmt($.getitem($m.split(error, ":"), 0)) + "): " + $.fmt(hint));
        if ($m.startswith(error, "input_not_focused:")) {
          note = $.iadd(note, (" The app said: " + $.fmt($.slice($m.join(" ", $m.split($.getitem($m.split(error, ":", 1), 1))), null, 240))));
          if ($.t(stepped)) {
            note = $.iadd(note, $.add(" ", STEPPED_FOCUS_HINT));
          }
        } else if ($m.startswith(error, "inside_control:")) {
          inside = $.slice($m.join(" ", $m.split($.getitem($m.split(error, ":", 1), 1))), null, 120);
          if ($m.startswith(inside, "could not read")) {
            note = $.iadd(note, " The app could not read what the text sits in, so it was not clicked.");
          } else {
            note = $.iadd(note, (" The text is inside: " + $.fmt(inside) + "."));
          }
        }
        $m.append(self.feedback, note);
      } else if (($.t(self._repeat_blocked) && ($.t(why) || $.t(hint)))) {
      } else {
        self.killswitch.trigger(($.t($t5 = timing.extra.get("stop_reason")) ? $t5 : refusal_reason(cmd, error, timing.extra.get("deny_reason"))));
      }
    } else if ($.in_(cmd.verb, $.tup("note", "task"))) {
      yield* s.publish_tasks();
    } else if ($.in_(cmd.verb, MUTATING)) {
      if ($.ge(self._turn_no, 1)) {
        self._ended_unrefused();
        self._ran_turn_no = self._turn_no;
      } else {
        self._recoveries = 0;
      }
      self._refused_line = null;
      self._not_found = null;
      if (((self.recording != null) && $.in_(timing.extra.get("verdict"), $.tup("allow", "confirm")))) {
        if ($.t(cmd.args.get("promoted"))) {
          self.recording.eligible = false;
        } else {
          hit = null;
          if ($.in_(cmd.verb, COORD_VERBS)) {
            [x, y] = $.unpack(($.eq(cmd.verb, "drag") ? $.tup("x1", "y1") : $.tup("x", "y")), 2);
            hit = self._hit($.getitem(cmd.args, x), $.getitem(cmd.args, y));
          }
          self.recording.acknowledge(cmd, hit);
        }
      }
    }
  }
  refuses_link_after_not_found(cmd, timing, assessment) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, timing, assessment] = $.bindKw(arguments, ["cmd", "timing", "assessment"]);
    const self = this;
    let text, link, missed, $t1;
    if (((self._not_found == null) || !$.eq(task_mode(self), "drive") || !$.eq(cmd.verb, "open"))) {
      return false;
    }
    text = cmd.args.get("text", "");
    link = ($.t($t1 = planner_link(text, self.link_front())) ? $t1 : ($.t(SCHEME.match($m.strip(text))) ? $m.strip(text) : null));
    if (!$.t(link)) {
      return false;
    }
    missed = planner_link($.getitem(self._not_found, 1));
    if (($.t(missed) && $.eq(_host(missed), _host(link)) && $m.startswith(link, "https://"))) {
      return false;
    }
    self._not_run(cmd);
    if ((assessment != null)) {
      assessment.cancel();
    }
    timing.dispatched_t = self.clock.now();
    $.setitem(timing.extra, "verdict", "deny");
    $.setitem(timing.extra, "link_after_not_found", true);
    self.print(("  REFUSED " + $.fmt($.attr(cmd, "raw")) + ": a link after no app was found"));
    self._log("link_after_not_found");
    self._finish_timing(timing);
    self._done_summary = null;
    self._refused_turn = true;
    self.interrupt("command rejected");
    self.killswitch.trigger(not_installed($.getitem(self._not_found, 1), self._guess));
    return true;
  }
  refuses_long_type(cmd, timing, assessment) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, timing, assessment] = $.bindKw(arguments, ["cmd", "timing", "assessment"]);
    const self = this;
    let s, why;
    s = self.executor.s;
    why = type_too_long(cmd, task_mode(self), s.platform);
    if ((why == null)) {
      return false;
    }
    self._not_run(cmd);
    if ((assessment != null)) {
      assessment.cancel();
    }
    timing.dispatched_t = self.clock.now();
    $.setitem(timing.extra, "verdict", "deny");
    $.setitem(timing.extra, "type_too_long", true);
    $m.append(self.confirmed, ("type (" + $.fmt($.len($.getitem(cmd.args, "text"))) + " characters) (refused: too long for Windows Drive)"));
    self.print(("  REFUSED type of " + $.fmt($.len($.getitem(cmd.args, "text"))) + " characters: over " + $.fmt(WINDOWS_DRIVE_TYPE_CHARS)));
    self._log("type_too_long", $.kw({ chars: $.len($.getitem(cmd.args, "text")) }));
    self._finish_timing(timing);
    self._done_summary = null;
    self._refused_turn = true;
    self.interrupt("command rejected");
    if ($.lt(self._recoveries, MAX_RECOVERIES)) {
      self._recoveries = self._recoveries + 1;
      $m.append(self.feedback, why);
    } else {
      self.killswitch.trigger(("type (" + $.fmt($.len($.getitem(cmd.args, "text"))) + " characters) did not run: too long for Windows Drive"));
    }
    return true;
  }
  *model_called(...$args) {
    let [turn, timing, images] = $.params($args, [], false, ["turn", "timing", "images"], false);
    const self = this;
    let s, name, cmd_ids, current, record, $t1, $t2, $t3;
    s = self.executor.s;
    if ((!$.in_("activity.log", $.getattr(s, "capabilities", $.tup())) || $.t($.getattr(s, "local", false)))) {
      return null;
    }
    name = $.getattr(self.provider, "name", "");
    if ((!$.t(name) || $.eq(name, "instant"))) {
      return null;
    }
    cmd_ids = (() => { const $r = []; for (const t of $.iter(self.timings)) { if (!($.eq(t.turn, turn) && $.t(t.extra.get("cmd_id")))) continue; $r.push($.getitem(t.extra, "cmd_id")); } return $r; })();
    current = $.getattr(s, "current", null);
    record = activity.model_call($.kw({ source: "planner", provider_name: name, timing, images, task_id: current, turn, cmd_ids }));
    $t1 = suppress($.Exception);
    $.enter($t1);
    $t2 = true;
    try {
      yield* s.emit("model.call", $.kw({ ...$.obj(record) }));
    } catch ($e3) {
      $t2 = false;
      if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
    } finally {
      if ($t2) $t1.__exit__(null, null, null);
    }
  }
  *report(timing) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [timing] = $.bindKw(arguments, ["timing"]);
    const self = this;
    let cmd_id, c;
    cmd_id = timing.extra.get("cmd_id");
    if ((cmd_id == null)) {
      return null;
    }
    c = timing.clocks();
    yield* self.executor.s.emit("clock.report", $.kw({ cmd_id, obs: $.getitem(c, "observation"), net: $.getitem(c, "transport"), inf: $.getitem(c, "inference"), line: $.getitem(c, "line"), disp: $.getitem(c, "dispatch"), app: $.getitem(c, "app_response"), fb: $.getitem(c, "feedback") }));
  }
  *report_updates() {
    const self = this;
    let t;
    for (t of $.iter(self.timings)) {
      if (((t.app_response_t != null) && !$.eq(t.extra.get("reported"), $.tup(t.app_response_t, t.feedback_t)))) {
        yield* self.report(t);
        $.setitem(t.extra, "reported", $.tup(t.app_response_t, t.feedback_t));
      }
    }
  }
  _note_line_result(cmd, res) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, res] = $.bindKw(arguments, ["cmd", "res"]);
    const self = this;
    let before, observed, name;
    if (((res.error != null) && (res.posted_t == null))) {
      return null;
    }
    before = self._finder_field;
    observed = (((res.error == null) && $.isinstance(res.observed, $.dict)) ? res.observed : $.dictOf());
    name = observed.get("focus_name");
    if (($.isinstance(name, $.str) && $.eq(self.executor.s.state.get("frontmost_bundle"), FINDER_BUNDLE))) {
      self._finder_field = FINDER_FIELDS.get(name);
    } else if (($.t(loop_mod.moves_focus(cmd)) || $.in_(cmd.verb, $.tup("open", "scroll", "move")))) {
      self._finder_field = null;
    }
    if (!$.eq(self._finder_field, "rename")) {
      self._rename_doubled = false;
    } else if (($.eq(cmd.verb, "type") && $.eq(before, "rename"))) {
      self._rename_doubled = $.bool(FILE_EXTENSION.search($.str(cmd.args.get("text", ""))));
    }
  }
  _finder_field_refused(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let s, field, why, keys, focus, text_focus, task, $t1, $t2;
    s = self.executor.s;
    if (!$.eq(s.state.get("frontmost_bundle"), FINDER_BUNDLE)) {
      self._finder_field = null;
      return false;
    }
    field = self._finder_field;
    why = null;
    keys = ($.eq(cmd.verb, "press") ? $.frozenset(cmd.args.get("keys", $.tup())) : $.frozenset());
    if ($.in_(keys, FINDER_CLIP_KEYS)) {
      focus = s.state.get("ax_focus");
      text_focus = ($.isinstance(focus, $.dict) && $.eq(focus.get("role"), "AXTextField"));
      if (($.eq(field, "rename") || ($.t(text_focus) && !$.eq(field, "path") && (self.fresh_front() != null)))) {
        why = FINDER_RENAME_CLIP;
      }
    } else if (($.in_(keys, RETURN_KEYS) && $.eq(field, "rename") && $.t(self._rename_doubled))) {
      why = FINDER_RENAME_EXTENSION;
    } else if (($.eq(keys, SELECT_ALL_KEYS) && (field == null) && $.t(self._finder_file_view_focused()))) {
      task = $.str(($.t($t1 = $.getattr(self, "task", "")) ? $t1 : ""));
      if (($.t(NAME_TASK.search(task)) && !$.t(MANY_FILES_TASK.search(task)))) {
        why = FINDER_SELECT_ALL_FILES;
      }
    } else if (($.eq(cmd.verb, "type") && $.eq(field, "path") && !$m.startswith($m.lstrip($.str(cmd.args.get("text", ""))), $.tup("/", "~")))) {
      why = FINDER_PATH_RELATIVE;
    }
    if ((why == null)) {
      return false;
    }
    self._log("finder_field_refused", $.kw({ verb: cmd.verb, field: ($.t($t2 = field) ? $t2 : "text") }));
    $m.append(self.feedback, $m.format(why, $.kw({ line: $.attr(cmd, "raw") })));
    self._keys_refused = true;
    return true;
  }
  _finder_file_view_focused() {
    const self = this;
    let focus;
    focus = self.executor.s.state.get("ax_focus");
    if ((!$.isinstance(focus, $.dict) || !$.in_(focus.get("role"), FINDER_FILE_VIEW_ROLES))) {
      return false;
    }
    return (self.fresh_front() != null);
  }
  fresh_front() {
    const self = this;
    let s, name, focus, after, serial;
    s = self.executor.s;
    name = s.state.get("frontmost_app");
    if (!$.isinstance(name, $.str)) {
      return null;
    }
    focus = s.state.get("ax_focus");
    after = ($.isinstance(focus, $.dict) ? focus.get("after_cmd") : null);
    if ((after != null)) {
      serial = _cmd_serial(after);
      if (($.lt(serial, $.getattr(s, "focus_moved_serial", 0)) || $.gt(serial, s.serial))) {
        return null;
      }
    } else if ($.le($.getattr(s, "state_t", 0.0), $.getattr(s, "focus_moved_t", 0.0))) {
      return null;
    }
    return name;
  }
  _key_app_opened(result) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [result] = $.bindKw(arguments, ["result"]);
    const self = this;
    let left, $t1;
    if (!$.eq(task_mode(self), "drive")) {
      return null;
    }
    [left, self._key_left] = $.unpack($.tup(self._key_app, null), 2);
    if ($.t(result.opened_app)) {
      self._key_app = result.opened_app;
    } else if ($.in_(result.opened_kind, $.tup("url", "draft"))) {
      [self._key_app, self._key_left] = $.unpack($.tup(null, left), 2);
    } else if ($.eq(result.opened_kind, "app")) {
      self._key_app = ($.t($t1 = $.slice(_clean_text(result.command.args.get("text", "")), null, 80)) ? $t1 : null);
    } else {
      self._key_app = null;
    }
  }
  _key_app_kept(app) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [app] = $.bindKw(arguments, ["app"]);
    const self = this;
    if ((!$.eq(task_mode(self), "drive") || $.t($.attr(self.executor.s, "target_app")) || !$.isinstance(app, $.str))) {
      return null;
    }
    app = $.slice(_clean_text(app), null, 80);
    if ($.t(app)) {
      [self._key_app, self._key_left] = $.unpack($.tup(app, null), 2);
    }
  }
  *keys_elsewhere(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let s, keys, expected, t0, deadline, front, left, name, shown, $t1, $t2, $t3, $t4;
    s = self.executor.s;
    self._keys_refused = false;
    keys = ($.t($t3 = $.in_(cmd.verb, $.tup("type", "press"))) ? $t3 : ($.t($t1 = ($.t($t2 = $.eq(cmd.verb, "el_type")) ? cmd.args.get("promoted") : $t2)) ? $t1 : ($.eq(cmd.verb, "hold") && !$.eq(cmd.args.get("key"), "mouse"))));
    if ((!$.t(keys) || !$.eq(task_mode(self), "drive") || $.in_($.getattr(s, "platform", null), $.tup("windows", "linux")) || !$.in_("frontmost_app", s.state))) {
      return false;
    }
    expected = ($.t($t4 = $.attr(s, "target_app")) ? $t4 : self._key_app);
    t0 = time.monotonic();
    deadline = $.add(t0, FOCUS_REPORT_LAG_S);
    while (true) {
      front = self.fresh_front();
      left = ((expected == null) ? self._key_left : null);
      if (((front != null) && ((expected == null) || $.eq($m.casefold(front), $m.casefold(expected))) && !($.t(left) && $.eq($m.casefold(front), $m.casefold(left))))) {
        if (!$.t($.attr(s, "target_app"))) {
          [self._key_app, self._key_left] = $.unpack($.tup(front, null), 2);
        }
        self._log("keys_front", $.kw({ verb: cmd.verb, expected, front, waited_s: $.round($.sub(time.monotonic(), t0), 3) }));
        return self._finder_field_refused(cmd);
      }
      if (($.ge(time.monotonic(), deadline) || $.t(self._stopping()))) {
        break;
      }
      yield* asyncio.sleep(0.05);
    }
    name = s.state.get("frontmost_app");
    shown = ($.isinstance(name, $.str) ? $.slice(_clean_text(name), null, 80) : "");
    self._log("keys_front", $.kw({ verb: cmd.verb, expected, front, reported: shown, refused: true }));
    self._keys_refused = true;
    expected = ($.t(expected) ? $.slice(_clean_text(expected), null, 80) : "");
    if (($.t(expected) && $.t(shown) && !$.eq($m.casefold(shown), $m.casefold(expected)))) {
      $m.append(self.feedback, ($.fmt($.attr(cmd, "raw")) + " did not run: " + $.fmt(shown) + " is in front, not " + $.fmt(expected) + ", so its keys would have gone to " + $.fmt(shown) + ". Write open \"" + $.fmt(expected) + "\" to go back first, or open \"" + $.fmt(shown) + "\" if that is the app you need."));
    } else if (($.t(self._key_left) && $.t(shown) && $.eq($m.casefold(shown), $m.casefold(self._key_left)))) {
      $m.append(self.feedback, ($.fmt($.attr(cmd, "raw")) + " did not run: " + $.fmt(shown) + " is still in front, and the app the link opened in has not come forward yet. Look at the screen, and open the app you mean before typing."));
    } else {
      $m.append(self.feedback, ($.fmt($.attr(cmd, "raw")) + " did not run: the app in front is not known yet. Look at the screen, and open the app you mean before typing."));
    }
    return true;
  }
  *_turn(turn) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [turn] = $.bindKw(arguments, ["turn"]);
    const self = this;
    let name, sink, result, $t1;
    if (!$.t(self._key_anchored)) {
      self._key_anchored = true;
      name = self.executor.s.state.get("frontmost_app");
      self._key_app = ($.t($t1 = self.fresh_front()) ? $t1 : ($.isinstance(name, $.str) ? name : null));
    }
    sink = self.executor;
    if (($.isinstance(sink, WireSink) && $.t(sink.quiet) && $.t(sink.held_says))) {
      self._log("say_quiet", $.kw({ before_turn: turn, held: $.len(sink.held_says) }));
      sink.held_says = [];
    }
    result = (yield* super._turn(turn));
    yield* self.report_updates();
    return result;
  }
  *run(...$args) {
    let [task, kw] = $.params($args, ["task"], false, [], true);
    const self = this;
    let sink, quiet, result;
    sink = self.executor;
    quiet = ($.isinstance(sink, WireSink) && !$.t(self.cfg.guide) && !$.t(question_task(task)) && !$.t(demo_planner(sink.provider)));
    if ($.t(quiet)) {
      [sink.quiet, sink.held_says] = $.unpack($.tup(true, []), 2);
    }
    try {
      result = (yield* super.run(task, $.kw({ ...$.obj(kw) })));
    } finally {
      if ($.t(quiet)) {
        sink.quiet = false;
      }
    }
    if ($.t(quiet)) {
      yield* self._show_needed(result);
    }
    yield* self.report_updates();
    return result;
  }
  *_show_needed(result) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [result] = $.bindKw(arguments, ["result"]);
    const self = this;
    let sink, held, shown, text;
    sink = self.executor;
    [held, sink.held_says] = $.unpack($.tup(sink.held_says, []), 2);
    if ($.eq(result.status, "asked")) {
      shown = held;
    } else if ($.in_(result.status, QUIET_BLOCKED)) {
      shown = $.slice(held, -1);
    } else if (($.eq(result.status, "done") && !$.t(self._ran_action) && !$.t(self._answered))) {
      shown = held;
    } else {
      shown = [];
    }
    for (text of $.iter(shown)) {
      yield* sink.s.emit("say", $.kw({ text }));
    }
    if ($.t(held)) {
      self._log("say_quiet", $.kw({ status: result.status, held: $.len(held), shown: $.len(shown) }));
    }
  }
  *raw(...$args) {
    let [lines, untasked, frame, check] = $.params($args, ["lines", "untasked"], false, ["frame", "check"], false);
    if (untasked === undefined) untasked = true;
    if (frame === undefined) frame = null;
    if (check === undefined) check = null;
    const self = this;
    let table, commands, i, cmd, newest, t, last, $t1, $t2, $t3, $t4;
    if ((frame == null)) {
      frame = self.ring.newest();
    }
    if ((!$.t(frame) || !$.t(lines))) {
      throw $.ValueError("need a frame and at least one command");
    }
    if ($.any((function* ($first) { for (const line of $.iter($first)) { yield !$.isinstance(line, $.str); } })($.iter(lines)))) {
      throw $.ValueError("invalid command batch: every line must be a string");
    }
    if ($.gt($.len(lines), MAX_ACT_LINES)) {
      throw $.ValueError(("invalid command batch: " + $.fmt($.len(lines)) + " lines; one act call takes at most " + $.fmt(MAX_ACT_LINES) + " and none ran"));
    }
    table = ($.t(self.elements) ? (yield* self.elements.wait_for(frame.seq, frame.width, frame.height)) : null);
    if ((check != null)) {
      check(table);
    }
    commands = (() => { const $r = []; for (const line of $.iter(lines)) { $r.push(parse_line(line, $.kw({ width: frame.width, height: frame.height, elements: table }))); } return $r; })();
    if ($.any((function* ($first) { for (const [c, line] of $.iter($first)) { yield (!$.isinstance(c, Command) || $.in_("\n", line) || $.in_("\r", line)); } })($.iter($.zip(commands, lines))))) {
      throw $.ValueError("invalid command batch");
    }
    self.task = "Direct commands";
    self._step_start_t = self.clock.now();
    [self.table, self._table_for] = $.unpack($.tup(table, frame.seq), 2);
    self._planned_held = $.setOf_(self.gate.held);
    self._plan_app_lost = true;
    self.gate.untasked = untasked;
    self._user_pointed = !$.t(untasked);
    $t1 = self.acting();
    $.enter($t1);
    $t2 = true;
    try {
      try {
        for ([i, cmd] of $.iter($.enumerate(commands, 1))) {
          if ($.t(self.elements)) {
            newest = ($.t($t4 = self.ring.newest()) ? $t4 : frame);
            self.table = (yield* self.elements.wait_for(newest.seq, frame.width, frame.height));
            self._table_for = newest.seq;
          }
          t = self.clock.now();
          self._lines_after = (($default2_i) => ((i) => { if (i === undefined) i = $default2_i; return $.list($.slice(commands, i)); }))(i);
          yield* self._dispatch(cmd, ActionTiming(1, i, $.attr(cmd, "raw"), frame.t, t, t, t, t), frame);
          last = $.getitem(self.timings, -1).extra;
          if (($.t(self.interrupted.is_set()) || ($.eq($.getitem(last, "verdict"), "deny") && !$.t(last.get("soft"))))) {
            break;
          }
        }
      } finally {
        self._lines_after = loop_mod.no_remaining_lines;
        yield* self._let_go_bounded("direct commands ended");
        self.gate.untasked = false;
        self._user_pointed = false;
      }
    } catch ($e3) {
      $t2 = false;
      if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
    } finally {
      if ($t2) $t1.__exit__(null, null, null);
    }
    return self.confirmed;
  }
  *_release_after_stalled_move() {
    const self = this;
    let s, frame, item;
    s = self.executor.s;
    frame = self.ring.newest();
    if (($.t(s.local) || (frame == null))) {
      return null;
    }
    s.serial = s.serial + 1;
    s.cmd_id = ("c_" + $.fmt(s.serial, "012d"));
    item = $.dict($.kw({ cmd_id: s.cmd_id, line: "release mouse", seq: frame.seq, frame_seq: frame.seq, mode: self.executor.item_mode() }));
    if ((self.executor.drive_task != null)) {
      $.setitem(item, "task_id", $.getitem(self.executor.drive_task, 0));
    }
    yield* s.emit("computer.commands", $.kw({ cmds: [item] }));
    s.sent_cmd_id = s.cmd_id;
  }
});
$.classattr(SessionBrain, "recording", null);
$.classattr(SessionBrain, "_recoveries", 0);
$.classattr(SessionBrain, "_refused_line", null);
$.classattr(SessionBrain, "stops_on_refused_line", false);
$.classattr(SessionBrain, "_refused_turn_no", 0);
$.classattr(SessionBrain, "_ran_turn_no", null);
$.classattr(SessionBrain, "_not_found", null);
$.classattr(SessionBrain, "_guess", null);
$.classattr(SessionBrain, "_drive_asked", false);
$.classattr(SessionBrain, "drive_grant", null);
$.classattr(SessionBrain, "drive_end_why", null);
$.classattr(SessionBrain, "_no_effect_posts", 0);
$.classattr(SessionBrain, "_key_app", null);
$.classattr(SessionBrain, "_key_left", null);
$.classattr(SessionBrain, "_key_anchored", false);
$.classattr(SessionBrain, "_keys_refused", false);
$.classattr(SessionBrain, "_finder_field", null);
$.classattr(SessionBrain, "_rename_doubled", false);
SessionBrain.__module__ = "freefall.server.dispatch";
export const $set = (name, value) => {
  switch (name) {
    case "target": target = value; break;
    case "type_too_long": type_too_long = value; break;
    case "crop_png": crop_png = value; break;
    case "stale": stale = value; break;
    case "_reported_name": _reported_name = value; break;
    case "scripted": scripted = value; break;
    case "demo_planner": demo_planner = value; break;
    case "must_say": must_say = value; break;
    case "question_task": question_task = value; break;
    case "_focus_read_refused": _focus_read_refused = value; break;
    case "_report_element": _report_element = value; break;
    case "_same_app": _same_app = value; break;
    case "_cmd_serial": _cmd_serial = value; break;
    case "refusal_reason": refusal_reason = value; break;
    case "_host": _host = value; break;
    case "as_sent": as_sent = value; break;
    case "drive_answer": drive_answer = value; break;
    case "drive_step": drive_step = value; break;
    case "drive_refused": drive_refused = value; break;
    case "error_code": error_code = value; break;
    case "did_you_mean": did_you_mean = value; break;
    case "guess_hint": guess_hint = value; break;
    case "not_installed": not_installed = value; break;
    case "recoverable": recoverable = value; break;
    case "in_parts": in_parts = value; break;
    case "covered": covered = value; break;
    case "held_back": held_back = value; break;
    case "posted_nothing": posted_nothing = value; break;
    case "client_to_session": client_to_session = value; break;
    case "task_mode": task_mode = value; break;
    case "CLIPBOARD_NOTICE": CLIPBOARD_NOTICE = value; break;
    case "WINDOWS_DRIVE_TYPE_CHARS": WINDOWS_DRIVE_TYPE_CHARS = value; break;
    case "READS_ITS_FRAME": READS_ITS_FRAME = value; break;
    case "WireGate": WireGate = value; break;
    case "DryRunOnly": DryRunOnly = value; break;
    case "VENDOR_NAMES": VENDOR_NAMES = value; break;
    case "MissingKey": MissingKey = value; break;
    case "SCRIPTED_VENDORS": SCRIPTED_VENDORS = value; break;
    case "QUIET_BLOCKED": QUIET_BLOCKED = value; break;
    case "WireSink": WireSink = value; break;
    case "OPEN_KINDS": OPEN_KINDS = value; break;
    case "UNVERIFIED_CODE": UNVERIFIED_CODE = value; break;
    case "STEPPED_FOCUS_HINT": STEPPED_FOCUS_HINT = value; break;
    case "STEPPED_FOCUS_NOT_TYPED": STEPPED_FOCUS_NOT_TYPED = value; break;
    case "RECOVERY_HINTS": RECOVERY_HINTS = value; break;
    case "WINDOWS_REFUSALS": WINDOWS_REFUSALS = value; break;
    case "MAX_RECOVERIES": MAX_RECOVERIES = value; break;
    case "FOCUS_REPORT_LAG_S": FOCUS_REPORT_LAG_S = value; break;
    case "FINDER_BUNDLE": FINDER_BUNDLE = value; break;
    case "FINDER_FIELDS": FINDER_FIELDS = value; break;
    case "FINDER_CLIP_KEYS": FINDER_CLIP_KEYS = value; break;
    case "FILE_EXTENSION": FILE_EXTENSION = value; break;
    case "FINDER_RENAME_CLIP": FINDER_RENAME_CLIP = value; break;
    case "FINDER_RENAME_EXTENSION": FINDER_RENAME_EXTENSION = value; break;
    case "RETURN_KEYS": RETURN_KEYS = value; break;
    case "FINDER_FILE_VIEW_ROLES": FINDER_FILE_VIEW_ROLES = value; break;
    case "SELECT_ALL_KEYS": SELECT_ALL_KEYS = value; break;
    case "MANY_FILES_TASK": MANY_FILES_TASK = value; break;
    case "FINDER_SELECT_ALL_FILES": FINDER_SELECT_ALL_FILES = value; break;
    case "FINDER_PATH_RELATIVE": FINDER_PATH_RELATIVE = value; break;
    case "FRONT_STALE_S": FRONT_STALE_S = value; break;
    case "FOCUS_SETTLED_S": FOCUS_SETTLED_S = value; break;
    case "FOCUS_WAIT_S": FOCUS_WAIT_S = value; break;
    case "FOCUS_READ_S": FOCUS_READ_S = value; break;
    case "FOCUS_READ_LIMIT_S": FOCUS_READ_LIMIT_S = value; break;
    case "FOCUS_READ_RETRY_MIN_S": FOCUS_READ_RETRY_MIN_S = value; break;
    case "POSTED_BUT_FAILED": POSTED_BUT_FAILED = value; break;
    case "DRIVE_RECOVERABLE": DRIVE_RECOVERABLE = value; break;
    case "DRIVE_NEEDS": DRIVE_NEEDS = value; break;
    case "NO_EFFECT_ASKS": NO_EFFECT_ASKS = value; break;
    case "DRIVE_ASK_TIMEOUT_S": DRIVE_ASK_TIMEOUT_S = value; break;
    case "DRIVE_ASKS": DRIVE_ASKS = value; break;
    case "DRIVE_YES": DRIVE_YES = value; break;
    case "DRIVE_NO": DRIVE_NO = value; break;
    case "DRIVE_HINTS": DRIVE_HINTS = value; break;
    case "DRIVE_RETRYABLE": DRIVE_RETRYABLE = value; break;
    case "RUN_ENDED": RUN_ENDED = value; break;
    case "SessionBrain": SessionBrain = value; break;
    default: throw new $.AttributeError(name);
  }
};
