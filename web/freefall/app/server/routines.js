import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as asyncio from "../../py/asyncio.js";
import { RunResult } from "../brain/loop.js";
import { ActionTiming } from "../clock.js";
import { Routine, RoutineError } from "../tasks/routines.js";
import { recoverable } from "./dispatch.js";
export const __name__ = "freefall.server.routines";
export let MAX_ROUTINES;
export function _key(name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name] = $.bindKw(arguments, ["name"]);
  return $m.casefold($m.join(" ", $m.split(name)));
}
MAX_ROUTINES = 32;
export function catalog(data) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [data] = $.bindKw(arguments, ["data"]);
  let rows, result, first, position, row, where, name, key;
  rows = data.get("routines");
  if (!$.isinstance(rows, $.list)) {
    throw RoutineError("routines: expected a list of named routines");
  }
  if ($.gt($.len(rows), MAX_ROUTINES)) {
    throw RoutineError(("routines: at most " + $.fmt(MAX_ROUTINES) + " named routines (this set has " + $.fmt($.len(rows)) + ")"));
  }
  result = $.dictOf();
  first = $.dictOf();
  for ([position, row] of $.iter($.enumerate(rows, 1))) {
    where = ("routine " + $.fmt(position));
    if ((!$.isinstance(row, $.dict) || !$.eq($.setOf_(row), $.setOf("name", "plan")))) {
      throw RoutineError(($.fmt(where) + ": expected exactly name and plan"));
    }
    name = $.getitem(row, "name");
    if ((!$.isinstance(name, $.str) || !$m.isprintable(name) || !$.t(_key(name)))) {
      throw RoutineError(($.fmt(where) + ": the name must be printable text with at least one word"));
    }
    if ($.gt($.len(name), 80)) {
      throw RoutineError(($.fmt(where) + ": the name is " + $.fmt($.len(name)) + " characters; at most 80"));
    }
    key = _key(name);
    if ($.in_(key, first)) {
      throw RoutineError(($.fmt(where) + " (" + $.fmt(name, "", "r") + "): the name is already used by routine " + $.fmt($.getitem(first, key))));
    }
    $.setitem(first, key, position);
    $.setitem(result, key, Routine.read($.getitem(row, "plan"), $.kw({ where: ($.fmt(where) + " (" + $.fmt(name, "", "r") + ")") })));
  }
  return result;
}
export function match(...$args) {
  let [routines, text, exact] = $.params($args, ["routines", "text"], false, ["exact"], false);
  if (exact === undefined) exact = false;
  let verb, _, name;
  [verb, _, name] = $.unpack($m.partition(_key(text), " "), 3);
  if (!$.eq(verb, "run")) {
    return null;
  }
  if (($.t(exact) || $.in_(name, routines))) {
    return routines.get(name);
  }
  return routines.get($m.removesuffix(name, "."));
}
export function* replay(brain, routine) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [brain, routine] = $.bindKw(arguments, ["brain", "routine"]);
  let result, $t1, $t2, $t3;
  $t1 = brain.acting();
  $.enter($t1);
  $t2 = true;
  try {
    result = (yield* _replay(brain, routine));
  } catch ($e3) {
    $t2 = false;
    if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
  } finally {
    if ($t2) $t1.__exit__(null, null, null);
  }
  if (($.t(_halted(brain.executor.s, brain)) && ((result == null) || !$.eq(result.status, "stopped")))) {
    return RunResult("stopped");
  }
  return result;
}
export function _halted(session, brain) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [session, brain] = $.bindKw(arguments, ["session", "brain"]);
  let $t1, $t2;
  return ($.t($t2 = session.guard_tripped()) ? $t2 : ($.t($t1 = session.stopping) ? $t1 : brain.killswitch.stopped));
}
export function _stopped(session, brain) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [session, brain] = $.bindKw(arguments, ["session", "brain"]);
  let $t1;
  return ($.t($t1 = _halted(session, brain)) ? $t1 : brain.interrupted.is_set());
}
export function* _replay(brain, routine) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [brain, routine] = $.bindKw(arguments, ["brain", "routine"]);
  let session, previous_seq, posted_t, client_t, index, step, why, frame, table, loop, deadline, accepted, hold, remaining, cmd, now, timing, error, result, $t1;
  session = brain.executor.s;
  brain.task = $.attr(routine, "request");
  if (!$.t((yield* brain.ring.wait_first()))) {
    return RunResult("error", $.kw({ error: "No screen frame for this routine" }));
  }
  previous_seq = null;
  posted_t = 0.0;
  client_t = null;
  for ([index, step] of $.iter($.enumerate(routine.steps, 1))) {
    if ($.t(_stopped(session, brain))) {
      return RunResult("stopped");
    }
    why = (yield* brain._wait_frames());
    if ($.t(_stopped(session, brain))) {
      return RunResult("stopped");
    }
    if ((why != null)) {
      return RunResult("error", $.kw({ error: ("the app stopped sending the screen: " + $.fmt(why)) }));
    }
    frame = brain.ring.newest();
    if ((previous_seq == null)) {
      if ((!$.t(frame) || !$.t(brain.elements) || $.eq(step.action, "plan"))) {
        return null;
      }
      table = (yield* brain.elements.wait_for(frame.seq, frame.width, frame.height));
      if ($.t(_stopped(session, brain))) {
        return RunResult("stopped");
      }
      frame = brain.ring.newest();
    } else {
      loop = asyncio.get_running_loop();
      deadline = $.add(loop.time(), brain.cfg.app_response_timeout_s);
      $t1 = null;
      accepted = $t1;
      table = $t1;
      while (true) {
        frame = (yield* brain.ring.wait_next_after(previous_seq, posted_t, $.max(0, $.sub(deadline, loop.time())), client_t, $.kw({ accepted })));
        if ($.t(_stopped(session, brain))) {
          return RunResult("stopped");
        }
        if ((frame == null)) {
          return RunResult("stopped", "No fresh screen arrived after the routine action");
        }
        hold = session.frame_hold(frame);
        if ((hold != null)) {
          return RunResult("error", $.kw({ error: ("the app stopped sending the screen: " + $.fmt($.getitem(hold, 0))) }));
        }
        if ((!$.t(brain.elements) || $.eq(step.action, "plan"))) {
          return null;
        }
        if (((accepted != null) && ((frame === accepted) || ($.t(table) && $.eq(table.frame_seq, frame.seq))))) {
          break;
        }
        remaining = $.sub(deadline, loop.time());
        if ($.le(remaining, 0)) {
          return null;
        }
        accepted = frame;
        table = (yield* brain.elements.wait_for(frame.seq, frame.width, frame.height, $.min(0.3, remaining)));
        if ($.t(_stopped(session, brain))) {
          return RunResult("stopped");
        }
      }
    }
    if ((!$.t(table) || !$.t(frame) || !$.eq(table.frame_seq, frame.seq) || !$.t(table.fits(frame.width, frame.height)))) {
      return null;
    }
    cmd = step.resolve(table, $.attr(routine, "request"));
    if ((cmd == null)) {
      return null;
    }
    brain.table = table;
    now = brain.clock.now();
    timing = ActionTiming(1, index, $.attr(cmd, "raw"), frame.t, now, now, now, now);
    yield* brain._dispatch(cmd, timing, frame);
    error = timing.extra.get("error");
    if ($.t(timing.extra.get("skipped"))) {
      return RunResult("stopped");
    }
    if (($.t(brain.killswitch.stopped) || !$.in_(timing.extra.get("verdict"), $.tup("allow", "confirm")))) {
      return RunResult("stopped", "routine action refused");
    }
    if (($.t(error) && $.t(_halted(session, brain)))) {
      return RunResult("stopped");
    }
    if ((!$.t(error) && $.t(_stopped(session, brain)))) {
      return RunResult("stopped");
    }
    if ($.t(error)) {
      if (($.eq(error, "stale_target") || $.t(recoverable(error, session.mode)))) {
        return null;
      }
      return RunResult("stopped", "routine action failed");
    }
    if (($.lt(index, $.len(routine.steps)) && !$.t(brain.cfg.dry_run))) {
      previous_seq = frame.seq;
      posted_t = timing.dispatched_t;
      client_t = brain._last_dispatch_client_t;
    }
  }
  if ($.t(_stopped(session, brain))) {
    return RunResult("stopped");
  }
  result = RunResult("done", "Routine finished", $.kw({ commands: $.len(routine.steps), timings: brain.timings }));
  brain._log("run_done", $.kw({ status: result.status, summary: $.attr(result, "summary"), turns: 0, commands: result.commands }));
  return result;
}
export function handoff(brain, routine) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [brain, routine] = $.bindKw(arguments, ["brain", "routine"]);
  let completed, step, label;
  completed = $.sum((function* ($first) { for (const t of $.iter($first)) { yield !$.t(t.extra.get("error")); } })($.iter(brain.timings)));
  step = $.getitem(routine.steps, completed);
  label = ($.t($.attr(step, "label")) ? (" Next target (untrusted app text): " + $.fmt(step.role) + " " + $.fmt($.attr(step, "label"), "", "r") + ".") : "");
  return $.add(("Saved routine: " + $.fmt(completed) + " of " + $.fmt($.len(routine.steps)) + " actions already completed. Check the current screen and finish the original request without repeating successful actions."), label);
}
export const $set = (name, value) => {
  switch (name) {
    case "_key": _key = value; break;
    case "catalog": catalog = value; break;
    case "match": match = value; break;
    case "replay": replay = value; break;
    case "_halted": _halted = value; break;
    case "_stopped": _stopped = value; break;
    case "_replay": _replay = value; break;
    case "handoff": handoff = value; break;
    case "MAX_ROUTINES": MAX_ROUTINES = value; break;
    default: throw new $.AttributeError(name);
  }
};
