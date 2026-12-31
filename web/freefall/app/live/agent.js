import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as $aio from "../../py/asyncio.js";
import * as asyncio from "../../py/asyncio.js";
import * as json from "../../py/json.js";
import * as re from "../../py/re.js";
import * as sys from "../../py/sys.js";
import * as time from "../../py/time.js";
import * as draw from "../draw.js";
import * as array from "../../py/array.js";
import * as math from "../../py/math.js";
import { BytesIO } from "../../py/io.js";
import { Image, ImageChops } from "../../py/pil.js";
import { is_stop } from "../audio/utterance.js";
import { MAX_ACT_LINES, POINTER, VERB_ALIASES, Command, Rejected, parse_line } from "../commands.js";
import { Question } from "../decide/base.js";
import { describe_error } from "../redact.js";
import { Frame, ToolSpec } from "../types.js";
import { PER_MINUTE, Usage } from "./base.js";
import { TranscriptEcho, word_count } from "./echo.js";
export const __name__ = "freefall.live.agent";
export let _DEFAULT_TURN, _SPOKEN_TURN, LIVE_PROMPT, ACT_LINE_LIMIT, DRAW_LINE_LIMIT, OUT_RATE, VERDICT_WAIT_S, VERDICT_STALE_S, VERDICT_MIN_WORDS, VERDICT_FREE_TOOLS, VERDICT_FREE_TASK_OPS, UNHEARD, UNCLEAR, PLAYBACK_SLACK_S, NOT_PLAYING, BARGED_IN, HEARD_STOP, HEARD_ECHO, HEARD_TAIL, TOOLS, _VERB, REF, REF_VERBS, RAW_TOLERANCE_PX, LiveMetrics, QUEUED_AFTER_DENY, _ACT_FAIL, ACT_UNVERIFIED_NOTE, PUMP_CLOSE_WAIT_S, LiveAgent;
_DEFAULT_TURN = "Act with tools as soon as the request is clear, even mid-sentence; harmless steps need no permission. Keep spoken replies to a few words and never read out coordinates.";
_SPOKEN_TURN = "Wait for a clear request directed to you. Ignore background chatter, your own voice and screen changes alone. Let the user finish before acting. Respond once in a short, complete sentence unless asked for detail. Avoid narrating routine steps and never read out coordinates.";
LIVE_PROMPT = ("You are Freefall, a voice and screen assistant on the user's " + $.fmt(($.eq(sys.platform, "win32") ? "Windows PC" : "Mac")) + ". You hear the user live and see their screen as a video (about one frame per second; the newest frame is the current screen).\n\n" + $.fmt(_DEFAULT_TURN) + "\n\nTools:\n- act(lines): run Freefall command lines in order, one per item:\n    click @\"target\"    double @\"target\"    move @\"target\"    scroll @\"target\" 0 5\n    type \"text\"        press enter         press " + $.fmt(($.eq(sys.platform, "win32") ? "ctrl" : "cmd")) + "+a       wait 300\n  @\"target\" is a short description of a visible element (\"search field\", \"Search button\", \"second result\"); Freefall locates it. A ref from find (@t1) also works. Never write pixel coordinates.\n  To fill a field: click @\"the field\", then type \"text\", then press enter if it should submit." + $.fmt(($.eq(sys.platform, "win32") ? "" : "\n  To launch an app or bring it to the front: open \"App Name\" (open \"Notes\"). Never press cmd+space or cmd+tab: app search and the app switcher are refused in Background mode.")) + "\n- find(target): check whether an element exists and where; returns a ref like t1.\n- check(question): yes/no question about the current screen, answered by a fast verifier. Use it to confirm an outcome instead of guessing.\n- say(text): show a short message on screen (for things the user must read).\n- draw(lines): draw on the user's screen to show where, never acting, one line per item:\n    circle @\"target\" 30    step 1 @\"target\" \"Type here\"    label @\"target\" \"This one\"    arrow 40 40 @\"target\"\n    answer \"a written answer with details\"    clear\n  @\"target\" becomes the target's centre. Drawings fade after a few seconds; Esc clears them.\n- task(op, text): op \"delegate\" hands long or multi-app jobs to the planner (it works while you keep talking; you get a note when it ends), \"add\" notes a task for later, \"status\" lists tasks, \"stop\" stops the delegated job.\n\nIf a tool fails, fix it or tell the user in a few words. If the user corrects you, follow the correction. Spelled letters (\"J E V\") mean that exact word.");
ACT_LINE_LIMIT = MAX_ACT_LINES;
DRAW_LINE_LIMIT = 12;
OUT_RATE = 24000;
VERDICT_WAIT_S = 3.0;
VERDICT_STALE_S = 10.0;
VERDICT_MIN_WORDS = 3;
VERDICT_FREE_TOOLS = $.frozenset($.setOf("find", "check"));
VERDICT_FREE_TASK_OPS = $.frozenset($.setOf("status", "stop"));
UNHEARD = "refused: what the user just said was not transcribed in time, so it may be Freefall's own voice coming back; nothing ran. Ask the user to say it again";
UNCLEAR = "refused: right after Freefall's own words came back, too few words were heard to tell the user from that echo; nothing ran. Ask the user to say it again in a few more words";
PLAYBACK_SLACK_S = 1.0;
NOT_PLAYING = $.float("-inf");
BARGED_IN = "stopped: the user started talking over you";
HEARD_STOP = "refused: the user said stop; nothing runs until they ask again";
HEARD_ECHO = "refused: that was Freefall's own words coming back, not the user; nothing runs until the user speaks";
HEARD_TAIL = "refused: those words are your own question as it played, without its first words, so they may be its echo; nothing runs until the user speaks again (ask them to say yes or no)";
TOOLS = [ToolSpec("act", "Run Freefall command lines in order (click @\"target\", type \"text\", press KEY, scroll, wait; on a Mac open \"App Name\" to launch or switch apps). Use @\"description\" or a find ref instead of coordinates.", $.dictOf(["type", "object"], ["properties", $.dictOf(["lines", $.dictOf(["type", "array"], ["items", $.dictOf(["type", "string"])], ["description", ("One command per item, at most " + $.fmt(ACT_LINE_LIMIT) + " per call.")])])], ["required", ["lines"]])), ToolSpec("find", "Locate a visible UI element by description. Returns a ref (t1, t2...) for act, or found=false.", $.dictOf(["type", "object"], ["properties", $.dictOf(["target", $.dictOf(["type", "string"])])], ["required", ["target"]])), ToolSpec("check", "Ask a fast verifier a yes/no question about the current screen, e.g. 'Does the result list show Jev?'.", $.dictOf(["type", "object"], ["properties", $.dictOf(["question", $.dictOf(["type", "string"])])], ["required", ["question"]])), ToolSpec("say", "Show a short message to the user on screen.", $.dictOf(["type", "object"], ["properties", $.dictOf(["text", $.dictOf(["type", "string"])])], ["required", ["text"]])), ToolSpec("draw", "Draw on the user's screen to show where (circle, arrow, step badge, label, answer card, clear). Never acts. Use @\"description\" for a place.", $.dictOf(["type", "object"], ["properties", $.dictOf(["lines", $.dictOf(["type", "array"], ["items", $.dictOf(["type", "string"])], ["description", ("One draw line per item, at most " + $.fmt(DRAW_LINE_LIMIT) + " per call.")])])], ["required", ["lines"]])), ToolSpec("task", "Task list and delegation. op: delegate (planner runs a long job in the background), add, status, stop.", $.dictOf(["type", "object"], ["properties", $.dictOf(["op", $.dictOf(["type", "string"], ["enum", ["delegate", "add", "status", "stop"]])], ["text", $.dictOf(["type", "string"])])], ["required", ["op"]]))];
_VERB = re.compile("^\\s*(?:[-*•>]+\\s*|\\d+[.)]\\s+|`+)?([A-Za-z_]+)\\b");
REF = re.compile("(?:(?<=^)|(?<=[\\s(,]))@(?:\"([^\"]+)\"|\\'([^\\']+)\\'|(t\\d+)\\b)");
REF_VERBS = $.or_(POINTER, $.setOf("point"));
RAW_TOLERANCE_PX = 16;
LiveMetrics = $.cls(class LiveMetrics extends $.PyObject {
});
$.dataclass(LiveMetrics, [["started_t", 0.0], ["frames_sent", 0], ["frames_skipped", 0], ["crops_sent", 0], ["audio_s", 0.0], ["dropped_audio_chunks", 0], ["tool_calls", null, () => $.call($.list)], ["usage", null, () => $.call(Usage)], ["decisions", 0], ["decision_tokens", 0], ["interrupts", 0], ["errors", null, () => $.call($.list)], ["speech_events", null, () => $.call($.list)]], {"floats": ["started_t", "audio_s"]});
LiveMetrics.__module__ = "freefall.live.agent";
export function voiced(pcm, threshold) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, threshold] = $.bindKw(arguments, ["pcm", "threshold"]);
  if (threshold === undefined) threshold = 0.01;
  let a;
  a = array.array("h");
  a.frombytes($.slice($.slice(pcm, null, $.mul($.floordiv($.len(pcm), 2), 2)), null, 4800));
  if (!$.t(a)) {
    return false;
  }
  return $.gt($.truediv(math.sqrt($.truediv($.sum((function* ($first) { for (const x of $.iter($first)) { yield $.mul(x, x); } })($.iter($.slice(a, null, null, 4)))), $.len($.slice(a, null, null, 4)))), 32768), threshold);
}
export function diff_box(prev, cur, threshold) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [prev, cur, threshold] = $.bindKw(arguments, ["prev", "cur", "threshold"]);
  if (threshold === undefined) threshold = 24;
  let w, h, a, b, d, box, sx, sy, full, frac;
  if (((prev == null) || !$.eq(prev.size, cur.size))) {
    return $.tup(1.0, $.tup(0, 0, cur.width, cur.height));
  }
  w = 160;
  h = $.max(1, $.round($.truediv($.mul(cur.height, w), cur.width)));
  a = prev.convert("L").resize($.tup(w, h));
  b = cur.convert("L").resize($.tup(w, h));
  d = ImageChops.difference(a, b).point(((v) => ($.gt(v, threshold) ? 255 : 0)));
  box = d.getbbox();
  if ((box == null)) {
    return $.tup(0.0, null);
  }
  [sx, sy] = $.unpack($.tup($.truediv(cur.width, w), $.truediv(cur.height, h)), 2);
  full = $.tup($.int($.mul($.getitem(box, 0), sx)), $.int($.mul($.getitem(box, 1), sy)), ($.int($.mul($.getitem(box, 2), sx)) + 1), ($.int($.mul($.getitem(box, 3), sy)) + 1));
  frac = $.truediv($.mul($.sub($.getitem(box, 2), $.getitem(box, 0)), $.sub($.getitem(box, 3), $.getitem(box, 1))), $.mul(w, h));
  return $.tup(frac, full);
}
QUEUED_AFTER_DENY = "skipped: an earlier action was denied, so this one did not run";
_ACT_FAIL = $.tup("denied", "error", "skipped", "busy", "refused");
export function _escaped(text, i) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, i] = $.bindKw(arguments, ["text", "i"]);
  let n;
  n = 0;
  while (($.ge($.sub($.sub(i, n), 1), 0) && $.eq($.getitem(text, $.sub($.sub(i, n), 1)), "\\"))) {
    n += 1;
  }
  return $.eq($.mod(n, 2, $.percent), 1);
}
export function _trailing_group(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let depth, quoted, i, c;
  if (!$m.endswith(text, ")")) {
    return null;
  }
  [depth, quoted] = $.unpack($.tup(0, false), 2);
  for (i of $.iter($.range(($.len(text) - 1), -1, -1))) {
    c = $.getitem(text, i);
    if (($.eq(c, "\"") && !$.t(_escaped(text, i)))) {
      quoted = !$.t(quoted);
    } else if ($.t(quoted)) {
      continue;
    } else if ($.eq(c, ")")) {
      depth += 1;
    } else if ($.eq(c, "(")) {
      depth -= 1;
      if ($.eq(depth, 0)) {
        return $.slice(text, $.add(i, 1), -1);
      }
    }
  }
  return null;
}
export function act_denied(status) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [status] = $.bindKw(arguments, ["status"]);
  let text, $t1, $t2;
  text = $m.strip(($.t($t1 = status) ? $t1 : ""));
  if ($m.startswith(text, "denied")) {
    return true;
  }
  return $m.startswith(($.t($t2 = _trailing_group(text)) ? $t2 : ""), "denied");
}
export function act_unverified(status) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [status] = $.bindKw(arguments, ["status"]);
  let $t1, $t2;
  return $m.startswith(($.t($t1 = _trailing_group($m.strip(($.t($t2 = status) ? $t2 : "")))) ? $t1 : ""), "sent, not verified (");
}
ACT_UNVERIFIED_NOTE = "The last line was sent, but the app's text could not be read back, so it is not known that the text arrived. The lines after it did not run. Check the field on the screen before typing again: type it again only if it is missing, then send the rest.";
export function act_failed(status) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [status] = $.bindKw(arguments, ["status"]);
  let text, outcome, kind, $t1;
  text = $m.strip(($.t($t1 = status) ? $t1 : ""));
  if ((!$.t(text) || $.eq(text, "no result"))) {
    return true;
  }
  outcome = _trailing_group(text);
  if (((outcome == null) || !$m.startswith(outcome, $.tup(...$.spread(_ACT_FAIL), "ok", "pointer ")))) {
    return !$m.endswith(text, "(ok)");
  }
  if ($m.startswith(outcome, "ok")) {
    return false;
  }
  if ($m.startswith(outcome, "pointer ")) {
    kind = ($.gt($.len($m.split(outcome)), 1) ? $m.rstrip($.getitem($m.split(outcome), 1), ",") : "");
    return !$.in_(kind, $.setOf("done", "pressed"));
  }
  return $m.startswith(outcome, _ACT_FAIL);
}
PUMP_CLOSE_WAIT_S = 2.0;
export function _consume_result(task) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task] = $.bindKw(arguments, ["task"]);
  if (!$.t(task.cancelled())) {
    task.exception();
  }
}
LiveAgent = $.cls(class LiveAgent extends $.PyObject {
  __init__(...$args) {
    let [session, backend, resolver, decider, crop_below, keepalive_s, idle_gap_s, busy_hold_s, burst_s, speak] = $.params($args, ["session", "backend", "resolver", "decider"], false, ["crop_below", "keepalive_s", "idle_gap_s", "busy_hold_s", "burst_s", "speak"], false);
    if (crop_below === undefined) crop_below = 0.3;
    if (keepalive_s === undefined) keepalive_s = 60.0;
    if (idle_gap_s === undefined) idle_gap_s = 3.0;
    if (busy_hold_s === undefined) busy_hold_s = 4.0;
    if (burst_s === undefined) burst_s = 2.0;
    if (speak === undefined) speak = false;
    const self = this;
    self.s = session;
    self.backend = backend;
    self.resolver = resolver;
    self.decider = decider;
    self.crop_below = crop_below;
    self.keepalive_s = keepalive_s;
    self.idle_gap_s = idle_gap_s;
    self.busy_hold_s = busy_hold_s;
    self.burst_s = burst_s;
    self.speak = speak;
    self.last_voice_t = -1000000000.0;
    self.last_tool_t = -1000000000.0;
    self.trace = [];
    self.metrics = LiveMetrics();
    self.refs = $.dictOf();
    self.tasks = $.setOf_();
    self._tool_tasks = $.dictOf();
    self._cancelled_calls = $.setOf_();
    self._queued = $.dictOf();
    self._answered = $.dictOf();
    self.repeated_calls = 0;
    self.loops = [];
    self.audio_q = asyncio.Queue($.kw({ maxsize: 500 }));
    self.audio_overrun = false;
    self.act_lock = asyncio.Lock();
    self.denials = 0;
    self.last_act_t = null;
    self.agent_text = "";
    self.user_text = "";
    self.closed = false;
    self.duplex = ($.getattr(backend, "full_duplex", false) === true);
    self.playing_until = NOT_PLAYING;
    self._barged = $.setOf_();
    self.heard_stop = false;
    self.echo = TranscriptEcho();
    self.echo_turn = false;
    self.echo_error = HEARD_ECHO;
    self._reply_played = false;
    self.tails_held = 0;
    self.speech_start_t = NOT_PLAYING;
    self._tool_start = $.dictOf();
    self._echoed = $.setOf_();
    self.echoes_dropped = 0;
    self._due = [];
    self._echo_t = NOT_PLAYING;
    self.voice_out_t = NOT_PLAYING;
    self._after_echo = false;
    self.calls_held = 0;
    self.calls_unheard = 0;
  }
  *start() {
    const self = this;
    let prompt;
    prompt = LIVE_PROMPT;
    if (($.t(self.speak) && $m.startswith(self.backend.name, "openai-realtime:"))) {
      prompt = $m.replace(prompt, _DEFAULT_TURN, _SPOKEN_TURN);
    }
    yield* self.backend.connect(prompt, TOOLS);
    self.metrics.started_t = self.s.clock.now();
    self.loops = [asyncio.create_task(self._events()), asyncio.create_task(self._frames()), asyncio.create_task(self._audio())];
  }
  *close() {
    const self = this;
    let tools, others, t, waits;
    self.closed = true;
    tools = self.cancel_tools();
    others = (() => { const $r = []; for (const t of $.iter(self.loops)) { if (!(t !== asyncio.current_task())) continue; $r.push(t); } return $r; })();
    for (t of $.iter(others)) {
      t.cancel();
      t.add_done_callback(_consume_result);
    }
    for (t of $.iter(tools)) {
      t.add_done_callback(_consume_result);
    }
    if ($.t((waits = [...$.spread(others), ...$.spread(tools)]))) {
      yield* asyncio.wait(waits, $.kw({ timeout: PUMP_CLOSE_WAIT_S }));
    }
    yield* $.close(self.backend);
  }
  cancel_tools(...$args) {
    let [reply_queued] = $.params($args, [], false, ["reply_queued"], false);
    if (reply_queued === undefined) reply_queued = false;
    const self = this;
    let caller, cancelled, t;
    caller = asyncio.current_task();
    cancelled = (() => { const $r = []; for (const t of $.iter($.list(self.tasks))) { if (!((t !== caller) && !$.t(t.done()))) continue; $r.push(t); } return $r; })();
    for (t of $.iter(cancelled)) {
      if (($.t(reply_queued) && !$.t(self.closed) && $.in_(t, self._queued))) {
        $.setitem(self._queued, t, true);
      } else {
        t.cancel();
      }
    }
    return cancelled;
  }
  feed_audio(pcm) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm] = $.bindKw(arguments, ["pcm"]);
    const self = this;
    let $t1, $t2;
    if (!$.t(pcm)) {
      return null;
    }
    try {
      self.audio_q.put_nowait(pcm);
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, asyncio.QueueFull)) {
        self.audio_overrun = true;
        $t2 = self.metrics;
        $t2.dropped_audio_chunks = $t2.dropped_audio_chunks + 1;
      } else {
        throw $e1;
      }
    }
  }
  *_send_failed(what, exc) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [what, exc] = $.bindKw(arguments, ["what", "exc"]);
    const self = this;
    $m.append(self.metrics.errors, $.slice(($.fmt(what) + ": " + $.fmt($.type(exc).__name__) + ": " + $.fmt(exc)), null, 200));
    if ((self.s.live === self)) {
      yield* self.s.live_stop($.kw({ disconnected: true, reason: ("Live stopped: " + $.fmt(what) + " could not be sent") }));
    }
  }
  *_audio() {
    const self = this;
    let pcm, exc, $t1, $t2;
    while (true) {
      pcm = (yield* self.audio_q.get());
      if ((pcm == null)) {
        return null;
      }
      $t1 = self.metrics;
      $t1.audio_s = $.iadd($t1.audio_s, $.truediv($.truediv($.len(pcm), 2), 24000));
      if ($.t(voiced(pcm))) {
        self.last_voice_t = self.s.clock.now();
      }
      try {
        yield* self.backend.send_audio(pcm, 24000);
      } catch ($e2) {
        const $e = $.exc($e2);
        if ($.isinstance($e, asyncio.CancelledError)) {
          throw $e;
        } else if ($.isinstance($e, $.Exception)) {
          exc = $e;
          yield* self._send_failed("audio", exc);
          return null;
        } else {
          throw $e2;
        }
      }
      if (($.t(self.audio_overrun) && $.t(self.audio_q.empty()))) {
        self.audio_overrun = false;
      }
    }
  }
  frame_gap() {
    const self = this;
    let now, fast, burst, busy;
    now = self.s.clock.now();
    fast = $.truediv(1.0, $.max(0.05, self.backend.max_fps));
    if (((self.last_act_t != null) && $.lt($.sub(now, self.last_act_t), self.burst_s))) {
      burst = $.getattr(self.backend, "burst_fps", self.backend.max_fps);
      return $.min(fast, $.truediv(1.0, $.max(0.05, burst)));
    }
    busy = ($.lt($.sub(now, self.last_voice_t), 1.0) || $.lt($.sub(now, self.last_tool_t), self.busy_hold_s) || $.bool(self.tasks));
    return ($.t(busy) ? fast : $.max(fast, self.idle_gap_s));
  }
  frame_held(f) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [f] = $.bindKw(arguments, ["f"]);
    const self = this;
    let hold;
    hold = $.getattr(self.s, "frame_hold", null);
    return ((hold != null) && (hold(f) != null));
  }
  *_frames() {
    const self = this;
    let ring, last_seq, last_sent, prev, f, idle, held, wait, im, img, frac, box, send, note, sent, exc, $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8, $t9, $t10, $t11;
    ring = self.s.ring;
    [last_seq, last_sent, prev] = $.unpack($.tup(0, -1000000000.0, null), 3);
    while (true) {
      f = (yield* ring.wait_for((($default1_after) => ((f, after) => { if (after === undefined) after = $default1_after; return $.gt(f.seq, after); }))(last_seq), $.kw({ timeout: 5 })));
      if ((f == null)) {
        f = ring.newest();
        idle = $.getattr(self.backend, "idle_s", 0.0);
        held = ($.t($t2 = ($.getattr(self.s, "frames_held", null) != null)) ? $t2 : ($.t($t1 = (f != null)) ? self.frame_held(f) : $t1));
        if (((f != null) && (prev != null) && $.gt(idle, self.keepalive_s) && !$.t(held))) {
          yield* self.backend.send_frame(f);
        }
        continue;
      }
      while ($.gt((wait = $.sub(self.frame_gap(), $.sub(time.monotonic(), last_sent))), 0)) {
        yield* asyncio.sleep($.min(wait, 0.1));
      }
      f = ring.newest();
      last_seq = f.seq;
      if ($.t(self.frame_held(f))) {
        $t3 = self.metrics;
        $t3.frames_skipped = $t3.frames_skipped + 1;
        continue;
      }
      try {
        $t4 = Image.open(BytesIO(f.jpeg));
        im = $.enter($t4);
        $t5 = true;
        try {
          img = im.convert("RGB");
        } catch ($e6) {
          $t5 = false;
          if (!$.t($t4.__exit__($.exc($e6).constructor, $.exc($e6), null))) throw $e6;
        } finally {
          if ($t5) $t4.__exit__(null, null, null);
        }
      } catch ($e7) {
        const $e = $.exc($e7);
        if ($.isinstance($e, $.Exception)) {
          continue;
        } else {
          throw $e7;
        }
      }
      [frac, box] = $.unpack(diff_box(prev, img), 2);
      if ((box == null)) {
        $t8 = self.metrics;
        $t8.frames_skipped = $t8.frames_skipped + 1;
        continue;
      }
      [send, note] = $.unpack($.tup(f, ""), 2);
      if (($.t(self.backend.prefers_crops) && (prev != null) && $.lt(frac, self.crop_below))) {
        [send, note] = $.unpack(self._crop(f, img, box), 2);
        $t9 = self.metrics;
        $t9.crops_sent = $t9.crops_sent + 1;
      }
      try {
        sent = (yield* self.backend.send_frame(send, note));
      } catch ($e10) {
        const $e = $.exc($e10);
        if ($.isinstance($e, asyncio.CancelledError)) {
          throw $e;
        } else if ($.isinstance($e, $.Exception)) {
          exc = $e;
          yield* self._send_failed("screen", exc);
          return null;
        } else {
          throw $e10;
        }
      }
      if ($.t(sent)) {
        $t11 = self.metrics;
        $t11.frames_sent = $t11.frames_sent + 1;
        last_sent = time.monotonic();
        prev = img;
      }
    }
  }
  _crop(f, img, box) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [f, img, box] = $.bindKw(arguments, ["f", "img", "box"]);
    const self = this;
    let x0, y0, x1, y1, pad, buf, note;
    [x0, y0, x1, y1] = $.unpack(box, 4);
    pad = 24;
    [x0, y0] = $.unpack($.tup($.max(0, $.sub(x0, pad)), $.max(0, $.sub(y0, pad))), 2);
    [x1, y1] = $.unpack($.tup($.min(img.width, $.add(x1, pad)), $.min(img.height, $.add(y1, pad))), 2);
    buf = BytesIO();
    img.crop($.tup(x0, y0, x1, y1)).save(buf, "JPEG", $.kw({ quality: 75 }));
    note = ("Screen update: only the region x=" + $.fmt(x0) + " y=" + $.fmt(y0) + " w=" + $.fmt($.sub(x1, x0)) + " h=" + $.fmt($.sub(y1, y0)) + " of the " + $.fmt(img.width) + "x" + $.fmt(img.height) + " screen changed; this image is that region.");
    return $.tup(Frame(buf.getvalue(), $.sub(x1, x0), $.sub(y1, y0), f.t, $.kw({ seq: f.seq, meta: $.dict(f.meta, $.kw({ crop: [x0, y0, $.sub(x1, x0), $.sub(y1, y0)] })) })), note);
  }
  *_events() {
    const self = this;
    let ev, exc, $t1, $t2, $t3;
    $t1 = $aio.aiter(self.backend.events());
    while (true) {
      $t2 = yield* $aio.anext($t1);
      if ($t2.done) break;
      ev = $t2.value;
      try {
        yield* self._on_event(ev);
      } catch ($e3) {
        const $e = $.exc($e3);
        if ($.isinstance($e, asyncio.CancelledError)) {
          throw $e;
        } else if ($.isinstance($e, $.Exception)) {
          exc = $e;
          $m.append(self.metrics.errors, describe_error(exc, 200));
        } else {
          throw $e3;
        }
      }
      if ($.eq(ev.kind, "closed")) {
        if ((self.s.live === self)) {
          yield* self.s.live_stop($.kw({ disconnected: true }));
        }
        return null;
      }
    }
  }
  *_on_event(ev) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ev] = $.bindKw(arguments, ["ev"]);
    const self = this;
    let after_echo, future, outcome, recent, short, $t1, $t2;
    after_echo = ($.t($t1 = self._after_echo) ? $t1 : self.echo_turn);
    yield* self._handle_event(ev);
    if (($.eq(ev.kind, "activity") && $.t($.attr(ev, "active")))) {
      self._after_echo = after_echo;
      future = asyncio.get_running_loop().create_future();
      $m.append(self._due, $.tup(($.t($t2 = ev.args.get("item_id")) ? $t2 : null), self.s.clock.now(), future));
    } else if ($.eq(ev.kind, "transcript_failed")) {
      self._settle_speech(ev.args.get("item_id"), "failed");
    } else if (($.eq(ev.kind, "transcript_in") && $.t(ev.final))) {
      if ($.t(self.echo_turn)) {
        outcome = "echo";
        self._echo_t = self.s.clock.now();
      } else if (!$.t(word_count(ev.text))) {
        outcome = "empty";
      } else {
        recent = $.le($.sub(self.s.clock.now(), self._echo_t), self.echo.window);
        short = $.lt(word_count(ev.text), VERDICT_MIN_WORDS);
        outcome = (($.t(self._after_echo) && $.t(recent) && $.t(short)) ? "short" : "judged");
        self._after_echo = false;
      }
      self._settle_speech(ev.args.get("item_id"), outcome);
    }
  }
  _settle_speech(item_id, outcome) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [item_id, outcome] = $.bindKw(arguments, ["item_id", "outcome"]);
    const self = this;
    let i, _, future;
    self._prune_due();
    if (!$.t(self._due)) {
      return null;
    }
    if (($.t(item_id) && $.any((function* ($first) { for (const [item, _, $dup3] of $.iter($first)) { yield item; } })($.iter(self._due))))) {
      i = $.next((function* ($first) { for (const [i, [item, _, $dup4]] of $.iter($first)) { if (!$.eq(item, item_id)) continue; yield i; } })($.iter($.enumerate(self._due))), null);
      if ((i == null)) {
        return null;
      }
    } else {
      i = 0;
    }
    [_, _, future] = $.unpack($m.pop(self._due, i), 3);
    if (!$.t(future.done())) {
      future.set_result(outcome);
    }
  }
  _prune_due() {
    const self = this;
    let now, _, future;
    now = self.s.clock.now();
    while (($.t(self._due) && $.gt($.sub(now, $.getitem($.getitem(self._due, 0), 1)), VERDICT_STALE_S))) {
      [_, _, future] = $.unpack($m.pop(self._due, 0), 3);
      if (!$.t(future.done())) {
        future.set_result("lost");
      }
    }
  }
  *_handle_event(ev) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ev] = $.bindKw(arguments, ["ev"]);
    const self = this;
    let s, t, _done, cid, cid_str, task, text, verdict, now, $t1, $t2, $t3;
    s = self.s;
    if (($.eq(ev.kind, "tool_call") && $.t(self.closed))) {
      $m.append(self.trace, $.dictOf(["t", $.round(s.clock.now(), 3)], ["after_close", ev.name]));
      return null;
    }
    if ($.eq(ev.kind, "tool_call")) {
      if (($.t(ev.call_id) && ($.in_(ev.call_id, self._tool_tasks) || $.in_(ev.call_id, self._answered)))) {
        self.repeated_calls = self.repeated_calls + 1;
        $m.append(self.trace, $.dictOf(["t", $.round(s.clock.now(), 3)], ["repeated_call", ev.name]));
        if ($.in_(ev.call_id, self._answered)) {
          yield* self._reply(ev, $.getitem(self._answered, ev.call_id));
        }
        return null;
      }
      if ($.t(self.heard_stop)) {
        $m.append(self.trace, $.dictOf(["t", $.round(s.clock.now(), 3)], ["refused_after_stop", ev.name]));
        yield* self._reply(ev, $.dictOf(["ok", false], ["error", HEARD_STOP]));
        return null;
      }
      if ($.t(self.echo_turn)) {
        $m.append(self.trace, $.dictOf(["t", $.round(s.clock.now(), 3)], ["refused_echo", ev.name]));
        yield* self._reply(ev, $.dictOf(["ok", false], ["error", self.echo_error]));
        return null;
      }
      t = asyncio.create_task(self._tool(ev, self._verdict_due()));
      self.tasks.add(t);
      if ($.t(ev.call_id)) {
        $.setitem(self._tool_tasks, ev.call_id, t);
        $.setitem(self._tool_start, ev.call_id, s.clock.now());
        $.setitem(self._queued, t, false);
      }
      _done = (($default2_cid) => function _done(task, cid) {
        if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, cid] = $.bindKw(arguments, ["task", "cid"]);
        if (cid === undefined) cid = $default2_cid;
        self.tasks.discard(task);
        $m.pop(self._queued, task, null);
        if ($.t(cid)) {
          self._cancelled_calls.discard(cid);
          self._barged.discard(cid);
          self._echoed.discard(cid);
          $m.pop(self._tool_start, cid, null);
          self._answered.setdefault(cid, $.dictOf(["ok", false], ["error", "cancelled"]));
          if ((self._tool_tasks.get(cid) === task)) {
            $m.pop(self._tool_tasks, cid, null);
          }
        }
      })(ev.call_id);
      t.add_done_callback(_done);
    } else if ($.eq(ev.kind, "tool_cancel")) {
      for (cid of $.iter(($.t($t1 = ev.args.get("ids")) ? $t1 : $.tup()))) {
        cid_str = $.str(cid);
        task = self._tool_tasks.get(cid_str);
        if (((task != null) && !$.t(task.done()))) {
          self._cancelled_calls.add(cid_str);
          task.cancel();
        }
      }
    } else if ($.eq(ev.kind, "transcript_in")) {
      text = (!$.t(ev.final) ? $.add(self.user_text, ev.text) : ev.text);
      self.user_text = ($.t(ev.final) ? "" : text);
      verdict = ($.t(ev.final) ? self.echo.verdict(ev.text, s.clock.now()) : "user");
      if ($.eq(verdict, "echo")) {
        yield* self._heard_echo(ev.text);
        return null;
      }
      if ($.t(ev.final)) {
        self.echo_turn = false;
      }
      $m.append(self.trace, $.dictOf(["t", $.round(s.clock.now(), 3)], ["user", $.slice(text, -200)]));
      yield* s.emit("live.transcript", $.kw({ role: "user", text: $.slice(text, -400), final: ev.final }));
      if ($.eq(verdict, "tail")) {
        yield* self._held_tail(ev.text);
      }
      if (($.t(ev.final) && $.t(self.duplex) && ($.t(is_stop(ev.text)) || $.t(is_stop(($.t($t2 = ev.args.get("last")) ? $t2 : "")))))) {
        yield* self._spoken_stop();
      }
    } else if ($.eq(ev.kind, "transcript_out")) {
      if ($.t(self.heard_stop)) {
        return null;
      }
      self.agent_text = $.iadd(self.agent_text, ev.text);
      yield* s.emit("live.transcript", $.kw({ role: "agent", text: $.slice(self.agent_text, -400), final: false }));
    } else if ($.eq(ev.kind, "audio_out")) {
      if (($.t(self.speak) && !$.t(self.heard_stop))) {
        now = s.clock.now();
        self.playing_until = $.add($.max(now, self.playing_until), $.truediv($.truediv($.len(ev.audio), 2), OUT_RATE));
        self._reply_played = true;
        yield* s.emit_media(3, ev.audio);
        self.voice_out_t = now;
      }
    } else if ($.eq(ev.kind, "activity")) {
      $m.append(self.metrics.speech_events, $.tup(s.clock.now(), $.attr(ev, "active")));
      $m.append(self.trace, $.dictOf(["t", $.round(s.clock.now(), 3)], ["vad", ($.t($.attr(ev, "active")) ? "start" : "end")]));
      if ($.t($.attr(ev, "active"))) {
        self.user_text = "";
        self.echo_turn = false;
        self.speech_start_t = s.clock.now();
        if ($.t(self.duplex)) {
          self.heard_stop = false;
          yield* self._barge_in();
        }
      }
      yield* s.emit("live.activity", $.kw({ who: "user", active: $.attr(ev, "active") }));
    } else if ($.eq(ev.kind, "interrupted")) {
      self.echo.note(self.agent_text, s.clock.now(), $.kw({ played: self._reply_played }));
      self._reply_played = false;
      self.agent_text = "";
      self.playing_until = NOT_PLAYING;
      $t3 = self.metrics;
      $t3.interrupts = $t3.interrupts + 1;
      yield* s.emit("live.activity", $.kw({ who: "agent", active: false, interrupted: true }));
    } else if ($.eq(ev.kind, "turn_complete")) {
      if (($.t(ev.text) && !$.t(self.heard_stop))) {
        self.agent_text = ev.text;
      }
      if ($.t($m.strip(self.agent_text))) {
        self.echo.note(self.agent_text, s.clock.now(), $.kw({ played: self._reply_played }));
        $m.append(self.trace, $.dictOf(["t", $.round(s.clock.now(), 3)], ["agent", $.slice(self.agent_text, -200)]));
        yield* s.emit("live.transcript", $.kw({ role: "agent", text: $.slice(self.agent_text, -400), final: true }));
      }
      self.agent_text = "";
      self._reply_played = false;
    } else if (($.eq(ev.kind, "usage") && $.t(ev.usage))) {
      self.metrics.usage.add(ev.usage);
    } else if ($.eq(ev.kind, "error")) {
      $m.append(self.metrics.errors, $.slice(ev.text, null, 200));
    }
  }
  *_barge_in() {
    const self = this;
    let s, cid, task, $t1;
    s = self.s;
    for ([cid, task] of $.iter($.list(self._tool_tasks.items()))) {
      if (!$.t(task.done())) {
        self._barged.add(cid);
        task.cancel();
      }
    }
    if ($.lt(s.clock.now(), $.add(self.playing_until, PLAYBACK_SLACK_S))) {
      self.playing_until = NOT_PLAYING;
      self.echo.note(self.agent_text, s.clock.now(), $.kw({ played: self._reply_played }));
      self.agent_text = "";
      self._reply_played = false;
      $t1 = self.metrics;
      $t1.interrupts = $t1.interrupts + 1;
      $m.append(self.trace, $.dictOf(["t", $.round(s.clock.now(), 3)], ["barge_in", true]));
      yield* s.emit("live.activity", $.kw({ who: "agent", active: false, interrupted: true }));
    }
  }
  *_heard_echo(text) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
    const self = this;
    let s;
    s = self.s;
    self.echoes_dropped = self.echoes_dropped + 1;
    $m.append(self.trace, $.dictOf(["t", $.round(s.clock.now(), 3)], ["echo_dropped", $.slice(text, -200)]));
    self._refuse_turn(HEARD_ECHO);
  }
  *_held_tail(text) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
    const self = this;
    self.tails_held = self.tails_held + 1;
    $m.append(self.trace, $.dictOf(["t", $.round(self.s.clock.now(), 3)], ["tail_held", $.slice(text, -200)]));
    self._refuse_turn(HEARD_TAIL);
  }
  _refuse_turn(error) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [error] = $.bindKw(arguments, ["error"]);
    const self = this;
    let cid, task;
    self.echo_turn = true;
    self.echo_error = error;
    for ([cid, task] of $.iter($.list(self._tool_tasks.items()))) {
      if ((!$.t(task.done()) && $.ge(self._tool_start.get(cid, NOT_PLAYING), self.speech_start_t))) {
        self._echoed.add(cid);
        task.cancel();
      }
    }
  }
  *_spoken_stop() {
    const self = this;
    let s;
    s = self.s;
    self.heard_stop = true;
    self.playing_until = NOT_PLAYING;
    self.agent_text = "";
    $m.append(self.trace, $.dictOf(["t", $.round(s.clock.now(), 3)], ["spoken_stop", true]));
    yield* s.emit("live.activity", $.kw({ who: "agent", active: false, interrupted: true }));
    yield* s.stop();
  }
  _verdict_due() {
    const self = this;
    let played, voiced, $t1;
    self._prune_due();
    if ((!$.t(self._due) || ($.getattr(self.backend, "late_user_transcripts", false) !== true))) {
      return [];
    }
    played = $.max(self.voice_out_t, self.playing_until);
    voiced = ($.t($t1 = self.speak) ? $.le($.sub(self.s.clock.now(), played), self.echo.window) : $t1);
    return (($.t(voiced) || $.t(self._after_echo)) ? (() => { const $r = []; for (const [_, $dup2, future] of $.iter(self._due)) { $r.push(future); } return $r; })() : []);
  }
  *_wait_verdict(ev, due) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ev, due] = $.bindKw(arguments, ["ev", "due"]);
    const self = this;
    let outcomes, $t1, $t2, $t3, $t4;
    if (($.in_(ev.name, VERDICT_FREE_TOOLS) || ($.eq(ev.name, "task") && $.in_(ev.args.get("op", "status"), VERDICT_FREE_TASK_OPS)))) {
      return null;
    }
    if (!$.t(due)) {
      return null;
    }
    self.calls_held = self.calls_held + 1;
    $m.append(self.trace, $.dictOf(["t", $.round(self.s.clock.now(), 3)], ["held_for_verdict", ev.name]));
    try {
      $t1 = asyncio.timeout(VERDICT_WAIT_S);
      yield* $t1.__aenter__();
      $t2 = true;
      try {
        yield* asyncio.gather(...$.spread($.map(asyncio.shield, due)));
      } catch ($e3) {
        $t2 = false;
        if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
      } finally {
        if ($t2) yield* $t1.__aexit__(null, null, null);
      }
    } catch ($e4) {
      const $e = $.exc($e4);
      if ($.isinstance($e, $.TimeoutError)) {
      } else {
        throw $e4;
      }
    }
    outcomes = (() => { const $r = $.setOf(); for (const f of $.iter(due)) { $r.add(($.t(f.done()) ? f.result() : "timeout")); } return $r; })();
    if ($.eq(outcomes, $.setOf("judged"))) {
      return null;
    }
    self.calls_unheard = self.calls_unheard + 1;
    $m.append(self.trace, $.dictOf(["t", $.round(self.s.clock.now(), 3)], ["unheard", ev.name], ["why", $.sorted(outcomes)]));
    if ($.in_("echo", outcomes)) {
      return $.getattr(self, "echo_error", HEARD_ECHO);
    }
    return ($.in_("short", outcomes) ? UNCLEAR : UNHEARD);
  }
  *_tool(ev, due) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ev, due] = $.bindKw(arguments, ["ev", "due"]);
    if (due === undefined) due = null;
    const self = this;
    let t0, handler, task, refused, result, barged, echoed, exc, done, err, outcome, $t1, $t2;
    t0 = self.s.clock.now();
    self.last_tool_t = t0;
    handler = $.dictOf(["act", $.attr(self, "tool_act")], ["find", $.attr(self, "tool_find")], ["check", $.attr(self, "tool_check")], ["say", $.attr(self, "tool_say")], ["task", $.attr(self, "tool_task")], ["draw", $.attr(self, "tool_draw")]).get(ev.name);
    try {
      task = asyncio.current_task();
      if (((task != null) && $.t($m.pop(self._queued, task, false)))) {
        throw $.thrown(asyncio.CancelledError);
      }
      refused = (yield* self._wait_verdict(ev, ($.t($t1 = due) ? $t1 : [])));
      if ($.t(self.closed)) {
        result = $.dictOf(["ok", false], ["error", "stopped: Live is off"]);
      } else if ($.t(refused)) {
        result = $.dictOf(["ok", false], ["error", refused]);
      } else if ($.t(self.heard_stop)) {
        result = $.dictOf(["ok", false], ["error", HEARD_STOP]);
      } else if ($.t(handler)) {
        result = (yield* handler($.kw({ ...$.obj(ev.args) })));
      } else {
        result = $.dictOf(["ok", false], ["error", ("unknown tool " + $.fmt(ev.name))]);
      }
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, asyncio.CancelledError)) {
        if ($.in_(ev.call_id, self._cancelled_calls)) {
          self._cancelled_calls.discard(ev.call_id);
          throw $e;
        }
        barged = $.in_(ev.call_id, self._barged);
        echoed = $.in_(ev.call_id, self._echoed);
        self._barged.discard(ev.call_id);
        self._echoed.discard(ev.call_id);
        result = ($.t(echoed) ? $.dictOf(["ok", false], ["error", self.echo_error]) : ($.t(barged) ? $.dictOf(["ok", false], ["error", BARGED_IN]) : $.dictOf(["ok", false], ["cancelled", true], ["error", "stopped by the user"])));
        yield* self._reply(ev, result);
        throw $e;
      } else if ($.isinstance($e, $.TypeError)) {
        exc = $e;
        result = $.dictOf(["ok", false], ["error", $.slice(("bad arguments: " + $.fmt(exc)), null, 200)]);
      } else if ($.isinstance($e, $.Exception)) {
        exc = $e;
        result = $.dictOf(["ok", false], ["error", describe_error(exc, 200)]);
      } else {
        throw $e2;
      }
    }
    done = self.s.clock.now();
    self.last_tool_t = done;
    $m.append(self.metrics.tool_calls, $.dictOf(["t", t0], ["done_t", done], ["name", ev.name], ["args", ev.args], ["ok", $.bool(result.get("ok", true))]));
    $m.append(self.trace, $.dictOf(["t", $.round(t0, 3)], ["ms", $.round($.mul($.sub(done, t0), 1000))], ["tool", ev.name], ["args", ev.args], ["result", result]));
    err = $.slice(re.sub("\"[^\"]*\"", "\"...\"", $.str(result.get("error", ""))), null, 160);
    outcome = ($.t(result.get("ok", true)) ? "ok" : ("error: " + $.fmt(err)));
    $.print(("live tool " + $.fmt(ev.name) + ": " + $.fmt(outcome) + " (" + $.fmt($.round($.mul($.sub(done, t0), 1000))) + " ms)"), $.kw({ flush: true }));
    yield* self._reply(ev, result);
  }
  *_reply(ev, result) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ev, result] = $.bindKw(arguments, ["ev", "result"]);
    const self = this;
    let exc, $t1;
    if ($.t(ev.call_id)) {
      $.setitem(self._answered, ev.call_id, result);
      while ($.gt($.len(self._answered), 64)) {
        $m.pop(self._answered, $.next($.iterator(self._answered)));
      }
    }
    try {
      yield* self.backend.send_tool_result(ev.call_id, ev.name, result);
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        exc = $e;
        $m.append(self.metrics.errors, $.slice(("tool reply: " + $.fmt(exc)), null, 200));
      } else {
        throw $e1;
      }
    }
  }
  _ref(found) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [found] = $.bindKw(arguments, ["found"]);
    const self = this;
    let key;
    key = ("t" + $.fmt(($.len(self.refs) + 1)));
    $.setitem(self.refs, key, found);
    return key;
  }
  *tool_find(target) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [target] = $.bindKw(arguments, ["target"]);
    if (target === undefined) target = "";
    const self = this;
    let f;
    f = (yield* $m.find(self.resolver, target, $.kw({ wait_s: 0.6 })));
    if ((f == null)) {
      return $.dictOf(["ok", true], ["found", false], ["target", target]);
    }
    yield* self.s.emit("ink.draw", $.kw({ shape: "circle", params: $.dictOf(["x", $.sub(f.x, 14)], ["y", $.sub(f.y, 14)], ["w", 28], ["h", 28]), color: "#4285ff", ttl_ms: 900 }));
    return $.dictOf(["ok", true], ["found", true], ["ref", self._ref(f)], ["label", $.attr(f, "label")], ["via", f.via]);
  }
  *_resolve_line(line) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [line] = $.bindKw(arguments, ["line"]);
    const self = this;
    let m_verb, verb, resolved, parts, pos, target_at, m, desc, f, frame, p, pts, x, y, near, $t1;
    m_verb = _VERB.match(line);
    verb = ($.t(m_verb) ? VERB_ALIASES.get($m.lower(m_verb.group(1)), $m.lower(m_verb.group(1))) : "");
    resolved = line;
    if (($.in_(verb, REF_VERBS) && $.t(REF.search(resolved)))) {
      parts = [];
      pos = 0;
      target_at = ($.len(line) - $.len($m.lstrip($.slice(line, m_verb.end()))));
      for (m of $.iter(REF.finditer(resolved))) {
        if (($.eq(verb, "point") && !$.eq(m.start(), target_at))) {
          continue;
        }
        $m.append(parts, $.slice(resolved, pos, m.start()));
        desc = ($.t($t1 = m.group(1)) ? $t1 : m.group(2));
        if ($.t(desc)) {
          f = (yield* $m.find(self.resolver, desc));
          if ((f == null)) {
            return $.tup(null, ("could not find " + $.fmt(desc, "", "r") + " on screen"));
          }
          self._ref(f);
        } else {
          f = self.refs.get(m.group(3));
          if ((f == null)) {
            return $.tup(null, ("unknown ref " + $.fmt(m.group(3))));
          }
        }
        $m.append(parts, ($.fmt(f.x) + " " + $.fmt(f.y)));
        pos = m.end();
      }
      $m.append(parts, $.slice(resolved, pos));
      resolved = $m.join("", parts);
    }
    frame = self.s.ring.newest();
    p = parse_line(resolved, $.kw({ width: ($.t(frame) ? frame.width : null), height: ($.t(frame) ? frame.height : null) }));
    if ($.isinstance(p, Rejected)) {
      return $.tup(null, ("bad line " + $.fmt(line, "", "r") + ": " + $.fmt(p.reason)));
    }
    if ((p == null)) {
      return $.tup(null, ("not a command: " + $.fmt(line, "", "r")));
    }
    if ($.in_(p.verb, POINTER)) {
      pts = ($.eq(p.verb, "drag") ? [$.tup($.getitem(p.args, "x1"), $.getitem(p.args, "y1")), $.tup($.getitem(p.args, "x2"), $.getitem(p.args, "y2"))] : [$.tup($.getitem(p.args, "x"), $.getitem(p.args, "y"))]);
      for ([x, y] of $.iter(pts)) {
        near = $.any((function* ($first) { for (const f of $.iter($first)) { yield ($.le($.abs($.sub(f.x, x)), RAW_TOLERANCE_PX) && $.le($.abs($.sub(f.y, y)), RAW_TOLERANCE_PX)); } })($.iter(self.refs.values())));
        if (!$.t(near)) {
          return $.tup(null, ($.fmt(line, "", "r") + ": use @\"description\" or a find ref, not raw coordinates"));
        }
      }
    }
    return $.tup(resolved, null);
  }
  *tool_act(lines) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [lines] = $.bindKw(arguments, ["lines"]);
    if (lines === undefined) lines = $.tup();
    const self = this;
    let batch, done, denials, held, line, resolved, err, exc, out, status, $t1, $t2, $t3, $t4, $t5, $t6, $t7;
    if ($.isinstance(lines, $.str)) {
      lines = (() => { const $r = []; for (const l of $.iter($m.splitlines(lines))) { if (!$.t($m.strip(l))) continue; $r.push(l); } return $r; })();
    }
    if (!$.t(lines)) {
      return $.dictOf(["ok", false], ["error", "no lines"]);
    }
    if ($.gt($.len(lines), ACT_LINE_LIMIT)) {
      return $.dictOf(["ok", false], ["done", []], ["error", ("act accepts at most " + $.fmt(ACT_LINE_LIMIT) + " lines. No lines ran.")]);
    }
    batch = $.tuple(lines);
    done = [];
    denials = self.denials;
    $t1 = self.act_lock;
    yield* $t1.__aenter__();
    $t2 = true;
    try {
      if (!$.eq(self.denials, denials)) {
        return $.dictOf(["ok", false], ["done", done], ["error", QUEUED_AFTER_DENY]);
      }
      $t4 = self.s.live_turn();
      held = $.enter($t4);
      $t5 = true;
      try {
        if (!$.t(held)) {
          return $.dictOf(["ok", false], ["done", done], ["error", "busy: another action is running (task stop to cancel it)"]);
        }
        for (line of $.iter(batch)) {
          if ($.t(self.closed)) {
            return $.dictOf(["ok", false], ["done", done], ["error", "stopped: Live is off"]);
          }
          try {
            [resolved, err] = $.unpack((yield* self._resolve_line($m.strip(line))), 2);
          } catch ($e7) {
            const $e = $.exc($e7);
            if ($.isinstance($e, $.Exception)) {
              exc = $e;
              return $.dictOf(["ok", false], ["done", done], ["error", describe_error(exc, 200)]);
            } else {
              throw $e7;
            }
          }
          if ($.t(err)) {
            return $.dictOf(["ok", false], ["done", done], ["error", err]);
          }
          out = (yield* self.s.live_act([resolved]));
          status = ($.t(out) ? $.getitem(out, -1) : "no result");
          $m.append(done, status);
          self.last_act_t = self.s.clock.now();
          if ($.t(act_unverified(status))) {
            return $.dictOf(["ok", true], ["verified", false], ["done", done], ["not_run", $.list($.slice(batch, $.len(done)))], ["note", ACT_UNVERIFIED_NOTE]);
          }
          if ($.t(act_failed(status))) {
            if ($.t(act_denied(status))) {
              self.denials = self.denials + 1;
            }
            return $.dictOf(["ok", false], ["done", done], ["error", status]);
          }
        }
      } catch ($e6) {
        $t5 = false;
        if (!$.t($t4.__exit__($.exc($e6).constructor, $.exc($e6), null))) throw $e6;
      } finally {
        if ($t5) $t4.__exit__(null, null, null);
      }
    } catch ($e3) {
      $t2 = false;
      if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
    } finally {
      if ($t2) yield* $t1.__aexit__(null, null, null);
    }
    return $.dictOf(["ok", true], ["done", done]);
  }
  *tool_draw(lines) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [lines] = $.bindKw(arguments, ["lines"]);
    if (lines === undefined) lines = $.tup();
    const self = this;
    let frame, ready, line, m, desc, f, p, reason, denials, out, failed, $t1, $t2, $t3, $t4, $t5;
    if ($.isinstance(lines, $.str)) {
      lines = (() => { const $r = []; for (const l of $.iter($m.splitlines(lines))) { if (!$.t($m.strip(l))) continue; $r.push(l); } return $r; })();
    }
    if (!$.t(lines)) {
      return $.dictOf(["ok", false], ["error", "no lines"]);
    }
    if ($.gt($.len(lines), DRAW_LINE_LIMIT)) {
      return $.dictOf(["ok", false], ["done", []], ["error", ("draw accepts at most " + $.fmt(DRAW_LINE_LIMIT) + " lines. No lines ran.")]);
    }
    frame = self.s.ring.newest();
    ready = [];
    for (line of $.iter(lines)) {
      line = $m.strip(line);
      while ($.t((m = REF.search(line)))) {
        desc = ($.t($t1 = m.group(1)) ? $t1 : m.group(2));
        f = ($.t(desc) ? (yield* $m.find(self.resolver, desc)) : self.refs.get(m.group(3)));
        if ((f == null)) {
          return $.dictOf(["ok", false], ["error", ("could not find " + $.fmt(($.t($t2 = desc) ? $t2 : m.group(3)), "", "r") + " on screen")]);
        }
        if ($.t(desc)) {
          self._ref(f);
        }
        line = $.add($.add($.slice(line, null, m.start()), ($.fmt(f.x) + " " + $.fmt(f.y))), $.slice(line, m.end()));
      }
      p = parse_line(line, $.kw({ width: ($.t(frame) ? frame.width : null), height: ($.t(frame) ? frame.height : null) }));
      if ((!$.isinstance(p, Command) || !$.in_(p.verb, draw.ALL_DRAW_VERBS))) {
        reason = ($.isinstance(p, Rejected) ? p.reason : "not a draw line");
        return $.dictOf(["ok", false], ["error", ($.fmt(line, "", "r") + ": " + $.fmt(reason))]);
      }
      $m.append(ready, $.attr(p, "raw"));
    }
    denials = self.denials;
    $t3 = self.act_lock;
    yield* $t3.__aenter__();
    $t4 = true;
    try {
      if (!$.eq(self.denials, denials)) {
        return $.dictOf(["ok", false], ["done", []], ["error", QUEUED_AFTER_DENY]);
      }
      if ($.t(self.closed)) {
        return $.dictOf(["ok", false], ["done", []], ["error", "stopped: Live is off"]);
      }
      out = (yield* self.s.live_act(ready));
      if ($.any((function* ($first) { for (const o of $.iter($first)) { yield act_denied(o); } })($.iter(out)))) {
        self.denials = self.denials + 1;
      }
    } catch ($e5) {
      $t4 = false;
      if (!$.t((yield* $t3.__aexit__($.exc($e5).constructor, $.exc($e5), null)))) throw $e5;
    } finally {
      if ($t4) yield* $t3.__aexit__(null, null, null);
    }
    failed = $.any((function* ($first) { for (const o of $.iter($first)) { yield ($m.startswith(o, "busy") || $.in_("denied", o) || $.in_("error", o) || $.in_("not drawn", o)); } })($.iter(out)));
    return $.dictOf(["ok", !$.t(failed)], ["done", out]);
  }
  *tool_check(question) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [question] = $.bindKw(arguments, ["question"]);
    if (question === undefined) question = "";
    const self = this;
    let frame, q, answers, p, $t1, $t2, $t3, $t4, $t5;
    if ((self.last_act_t != null)) {
      yield* self.s.ring.wait_for(((f) => $.gt(f.t, $.add(self.last_act_t, 0.15))), $.kw({ timeout: 1.2 }));
    }
    frame = self.s.ring.newest();
    if ((frame == null)) {
      return $.dictOf(["ok", false], ["error", "no screen frame"]);
    }
    q = Question($.kw({ name: "check", kind: "predicate", instructions: ($.t($t1 = question) ? $t1 : "Is the task done?") }));
    $t2 = asyncio.timeout(8);
    yield* $t2.__aenter__();
    $t3 = true;
    try {
      answers = (yield* self.decider.decide([q], $.kw({ images: [frame] })));
    } catch ($e4) {
      $t3 = false;
      if (!$.t((yield* $t2.__aexit__($.exc($e4).constructor, $.exc($e4), null)))) throw $e4;
    } finally {
      if ($t3) yield* $t2.__aexit__(null, null, null);
    }
    $t5 = self.metrics;
    $t5.decisions = $t5.decisions + 1;
    p = ($.t(answers) ? $.getitem(answers, 0).probability : null);
    if ((p == null)) {
      return $.dictOf(["ok", false], ["error", "no answer"]);
    }
    return $.dictOf(["ok", true], ["answer", ($.ge(p, 0.5) ? "yes" : "no")], ["probability", $.round(p, 2)]);
  }
  *tool_say(text) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
    if (text === undefined) text = "";
    const self = this;
    self.echo.note($.slice(text, null, 300), self.s.clock.now(), $.kw({ played: self.speak }));
    yield* self.s.emit("say", $.kw({ text: $.slice(text, null, 300) }));
    return $.dictOf(["ok", true]);
  }
  *tool_task(op, text) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [op, text] = $.bindKw(arguments, ["op", "text"]);
    if (op === undefined) op = "status";
    if (text === undefined) text = "";
    const self = this;
    let s, t, exc, watcher, $t1;
    s = self.s;
    if ($.eq(op, "delegate")) {
      if (!$.t($m.strip(text))) {
        return $.dictOf(["ok", false], ["error", "delegate needs text"]);
      }
      try {
        t = (yield* s.start(text, $.kw({ user: false })));
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, $.ValueError)) {
          exc = $e;
          return $.dictOf(["ok", false], ["error", $.str(exc)]);
        } else {
          throw $e1;
        }
      }
      watcher = asyncio.create_task(self._watch_delegate($.getitem(t, "task_id"), t.get("list")));
      self.tasks.add(watcher);
      watcher.add_done_callback($.attr(self.tasks, "discard"));
      return $.dictOf(["ok", true], ["task_id", $.getitem(t, "task_id")], ["state", $.getitem(t, "state")], ...$.pairs(($.t(t.get("list")) ? $.dictOf(["list", $.getitem(t, "list")]) : $.dictOf())), ["note", "the planner is working; you will get a note when it ends"]);
    }
    if ($.eq(op, "add")) {
      t = s.tasks.add(text);
      yield* s.publish_tasks();
      return $.dictOf(["ok", true], ["task_id", t.id]);
    }
    if ($.eq(op, "stop")) {
      yield* s.stop($.kw({ reason: "The live conversation stopped the task" }));
      return $.dictOf(["ok", true]);
    }
    return $.dictOf(["ok", true], ["tasks", (() => { const $r = []; for (const t of $.iter(s.tasks.recent(8))) { $r.push(s.describe(t)); } return $r; })()]);
  }
  *_watch_delegate(task_id, listed) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task_id, listed] = $.bindKw(arguments, ["task_id", "listed"]);
    if (listed === undefined) listed = null;
    const self = this;
    let s, job, d, note, runner, parts, tid, t, $t1, $t2, $t3;
    s = self.s;
    job = s.job;
    if (!$.t(listed)) {
      if ((job != null)) {
        yield* asyncio.gather(job, $.kw({ return_exceptions: true }));
      }
      d = s.describe(s.tasks.get(task_id));
      note = $.getitem(($.t($t1 = d.get("notes")) ? $t1 : [""]), -1);
      yield* self.backend.send_text($.slice(("[Freefall note] Delegated task #" + $.fmt(task_id) + " ended (" + $.fmt($.getitem(d, "state")) + "): " + $.fmt(note)), null, 500));
      return null;
    }
    runner = s.list_job;
    try {
      if ((runner != null)) {
        yield* asyncio.shield(runner);
      }
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, asyncio.CancelledError)) {
        if (((runner != null) && !$.t(runner.done()))) {
          runner.cancel();
        }
        if (((s.list_job === runner) && (s.job != null) && !$.t(s.job.done()))) {
          s.job.cancel();
        }
        throw $e;
      } else if ($.isinstance($e, $.Exception)) {
      } else {
        throw $e2;
      }
    }
    parts = [];
    for (tid of $.iter(listed)) {
      if (((t = s.tasks.get(tid)) == null)) {
        continue;
      }
      d = s.describe(t);
      note = $.getitem(($.t($t3 = d.get("notes")) ? $t3 : [""]), -1);
      $m.append(parts, $.add(("#" + $.fmt(tid) + " " + $.fmt($.getitem(d, "state"))), ($.t(note) ? (": " + $.fmt(note)) : "")));
    }
    yield* self.backend.send_text($.slice($.add("[Freefall note] Delegated task list ended. ", $m.join("; ", parts)), null, 500));
  }
  summary() {
    const self = this;
    let m, mins, errors, dropped, unit;
    m = self.metrics;
    mins = $.max(1e-06, $.truediv($.sub(self.s.clock.now(), m.started_t), 60));
    errors = $.slice(m.errors, -5);
    if ($.t((dropped = m.dropped_audio_chunks))) {
      unit = ($.eq(dropped, 1) ? "chunk" : "chunks");
      $m.append(errors, ("Live audio queue full. Dropped " + $.fmt(dropped) + " " + $.fmt(unit) + "."));
    }
    return $.dictOf(["provider", self.backend.name], ["frames_sent", m.frames_sent], ["frames_per_min", $.round($.truediv(m.frames_sent, mins), 1)], ["crops_sent", m.crops_sent], ["audio_s", $.round(m.audio_s, 1)], ["tool_calls", $.len(m.tool_calls)], ["usage", json.loads(json.dumps($.attrs(m.usage)))], ["cost_usd", $.round($.add(m.usage.cost(self.backend.model), $.mul(mins, PER_MINUTE.get(self.backend.model, 0.0))), 5)], ["resolver", $.dict(self.resolver.stats)], ["decisions", m.decisions], ["interrupts", m.interrupts], ["errors", $.slice(errors, -5)]);
  }
});
$.classattr(LiveAgent, "closed", false);
LiveAgent.__module__ = "freefall.live.agent";
LiveAgent.__params__ = ["session", "backend", "resolver", "decider", "crop_below", "keepalive_s", "idle_gap_s", "busy_hold_s", "burst_s", "speak"];
export const $set = (name, value) => {
  switch (name) {
    case "voiced": voiced = value; break;
    case "diff_box": diff_box = value; break;
    case "_escaped": _escaped = value; break;
    case "_trailing_group": _trailing_group = value; break;
    case "act_denied": act_denied = value; break;
    case "act_unverified": act_unverified = value; break;
    case "act_failed": act_failed = value; break;
    case "_consume_result": _consume_result = value; break;
    case "_DEFAULT_TURN": _DEFAULT_TURN = value; break;
    case "_SPOKEN_TURN": _SPOKEN_TURN = value; break;
    case "LIVE_PROMPT": LIVE_PROMPT = value; break;
    case "ACT_LINE_LIMIT": ACT_LINE_LIMIT = value; break;
    case "DRAW_LINE_LIMIT": DRAW_LINE_LIMIT = value; break;
    case "OUT_RATE": OUT_RATE = value; break;
    case "VERDICT_WAIT_S": VERDICT_WAIT_S = value; break;
    case "VERDICT_STALE_S": VERDICT_STALE_S = value; break;
    case "VERDICT_MIN_WORDS": VERDICT_MIN_WORDS = value; break;
    case "VERDICT_FREE_TOOLS": VERDICT_FREE_TOOLS = value; break;
    case "VERDICT_FREE_TASK_OPS": VERDICT_FREE_TASK_OPS = value; break;
    case "UNHEARD": UNHEARD = value; break;
    case "UNCLEAR": UNCLEAR = value; break;
    case "PLAYBACK_SLACK_S": PLAYBACK_SLACK_S = value; break;
    case "NOT_PLAYING": NOT_PLAYING = value; break;
    case "BARGED_IN": BARGED_IN = value; break;
    case "HEARD_STOP": HEARD_STOP = value; break;
    case "HEARD_ECHO": HEARD_ECHO = value; break;
    case "HEARD_TAIL": HEARD_TAIL = value; break;
    case "TOOLS": TOOLS = value; break;
    case "_VERB": _VERB = value; break;
    case "REF": REF = value; break;
    case "REF_VERBS": REF_VERBS = value; break;
    case "RAW_TOLERANCE_PX": RAW_TOLERANCE_PX = value; break;
    case "LiveMetrics": LiveMetrics = value; break;
    case "QUEUED_AFTER_DENY": QUEUED_AFTER_DENY = value; break;
    case "_ACT_FAIL": _ACT_FAIL = value; break;
    case "ACT_UNVERIFIED_NOTE": ACT_UNVERIFIED_NOTE = value; break;
    case "PUMP_CLOSE_WAIT_S": PUMP_CLOSE_WAIT_S = value; break;
    case "LiveAgent": LiveAgent = value; break;
    default: throw new $.AttributeError(name);
  }
};
