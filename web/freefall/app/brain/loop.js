import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as asyncio from "../../py/asyncio.js";
import * as math from "../../py/math.js";
import * as os from "../../py/os.js";
import * as re from "../../py/re.js";
import * as sys from "../../py/sys.js";
import * as time from "../../py/time.js";
import * as unicodedata from "../../py/unicodedata.js";
import * as draw from "../draw.js";
import * as dq from "../decide/base.js";
import * as decider_failure from "../decide/failure.js";
import * as named_press from "../named_press.js";
import * as done_plan from "./done_plan.js";
import * as done_proof from "./done_proof.js";
import * as done_recheck from "./done_recheck.js";
import * as first_press from "./first_press.js";
import * as readback from "./readback.js";
import * as recover from "./recover.js";
import * as say_turn from "./say_turn.js";
import * as setting_value from "./setting_value.js";
import * as settle from "./settle.js";
import * as start_launch from "./start_launch.js";
import * as table_proof from "./table_proof.js";
import * as mail_subject from "./mail_subject.js";
import * as app_tips from "./tips/__init__.js";
import * as _gate from "../safety/gate.js";
import * as perm from "../safety/permission_prompts.js";
import * as typed_text from "../typed_text.js";
import * as done_state from "./done_state.js";
import { Path } from "../../py/pathlib.js";
import { nullcontext } from "../../py/contextlib.js";
import { replace } from "../../py/dataclasses.js";
import { Protocol } from "../../py/typing.js";
import { ExecResult, type_refusal } from "../act/executor.js";
import { TRANSIENT_KINDS, WINDOWS_FRAME_HOSTS, bring_to_front, bring_window_to_front, window_readers } from "../act/focus.js";
import { shows_after } from "../capture/ring.js";
import { Mapping } from "../act/mapping.js";
import { ActionTiming, timing_header } from "../clock.js";
import { ACTIONABLE, PROMPT_VALUE_CHARS, SECRET_FIELD_NAME, SECURE_ROLES } from "../elements.js";
import { ELEMENT_VERBS, GUIDE_VERBS, MAX_LABEL_CHARS, MAX_STROKE_POINTS, MAX_STROKES_PER_TURN, MUTATING, NAMED_VERB, NORM1000, SHOW_VERBS, Command, LineParser, Rejected, command_element, coordinate_space, element_name, element_names, element_describe, element_role, element_text, parse_line, quote } from "../commands.js";
import { BACKS_OUT, risky } from "../decide/local.js";
import { is_browser } from "../instant.js";
import { SCHEME } from "../open_links.js";
import { BLIP_WAIT_S, ProviderError, blip_delay, next_step, unreadable_reply } from "../providers/base.js";
import { Message, Frame } from "../types.js";
import { error_text, redact, redact_value, safe_error, scrub_long_tokens } from "../redact.js";
import { REDRAW_QUIET_S, REDRAW_WAIT_S, band_changed } from "./redraw.js";
import { ALWAYS_ASK_NAMES, AX_FOCUS_FAILED, CHORD_MODIFIERS, FLOOR_ALLOW, FOCUS_KEYS, GATE_FLOOR, MODIFIER_KEYS, REPORTED_FOCUS, SECURE_FIELD, TEXT_VERBS, UNKNOWN_FOCUS, WEB_CHAT_MAIL, SafetyGate, Verdict, _unside, act_kinds, always_ask_target, charge_signal, clickable, edits_in_place, empties_bin_target, focused_button, has_line_break, leaves_field_at, line_act_kinds, pastes, plain_line, presses_focus, presses_return, prompt_label, return_into_new_layer, secure_field, send_screen, text_field, text_input, typed_key } from "../safety/gate.js";
import { acting } from "../safety/acting.js";
import { host_names } from "../safety/system_items.js";
import { TaskStore } from "../tasks/__init__.js";
import { holds_password, remember as remember_typed, scrub_secrets, scrub as scrub_typed } from "../typed_text.js";
import { resolve_platform } from "../platforms.js";
import { build_context, system_prompt } from "./prompt.js";
import { PlannedWindow, keeps_window } from "./planned_window.js";
import { StreamGuard } from "./stream_guard.js";
import { BytesIO } from "../../py/io.js";
import { Image } from "../../py/pil.js";
export const __name__ = "freefall.brain.loop";
export let TURN_WAIT_S, RESULTS_WAIT_S, DEICTIC, GROUND_MAX_WORDS, LET_GO_TIMEOUT_S, FOCUS_UNCHECKED_HOLD, CORNER_PX, HOLD_TURN_AFTER_S, HOLD_TEXT_REFUSED, NOT_TEXT_CONTROLS, FOCUS_NOT_TEXT, MAX_NOT_TEXT_REFUSALS, HOLD_POINT_RECOVERIES, _NON_TEXT_MODS, HOLD_TURN_NOTE, PAGE_UNREADABLE_HINT, TAKEOVER_IDLE_S, KILL_POLL_S, DECIDE_TIMEOUT_S, DONE_RETRY_MAX_WAIT_S, REJECTED_FEEDBACK, NO_POST_INPUT_FRAME, UNCONFIRMED_STATUS, ANSWER_KEY, ANSWER_GRACE_S, PROMPT_MOUSE, RETURN_KEYCODES, STOPPED_BEFORE_SEND, NO_ACKNOWLEDGEMENT, FINDER_BUNDLE_ID, FINDER_RETURN_NO_FIELD, FINDER_PRESS_SELECTS_ONLY, STEPPED_FOCUS, STEPPED_CLICK_ADVICE, TARGET_NOT_IN_FRONT, TARGET_CLOSED, TARGET_CLOSED_NAMES, CLICK_TARGET_CLOSED, CLICK_TARGET_GONE, PLANNED_IS_TERMINAL, PLANNED_CLOSED, OFF_TASK_APP, PLANNED_REPLACED, SHELL_KEYS, SHELL_KEY_WAIT_S, SURFACE_CLOSED, SURFACE_CLOSED_FEEDBACK, RUN_BOX_HINT, RETARGET_WAIT_S, UNLISTED_CLICK_HOLD_S, AFTER_ACK_FRAME_S, ADOPT_NEVER, RETARGET_POLL_S, REFUSED_TURNS_LIMIT, REFUSED_STUCK, STILL_TURNS_LIMIT, STILL_VERBS, STILL_SAY_WAIT_MS, STILL_STUCK, OPEN_AGAIN_S, SAME_LINE_LIMIT, SAME_LINE_QUIET_S, FRESH_SCREEN_WAIT_S, FOCUS_MOVER_FEEDBACK, CLICK_THEN_TYPE_FEEDBACK, SAME_LINE_VERBS, START_HOLD_S, START_HOLD_POLL_S, START_KEPT_OPEN, START_LAUNCH_WAIT_S, START_RESULTS_MIN_S, START_RESULTS_QUIET_S, START_RESULTS_MAX_S, START_KEPT_OPEN_FEEDBACK, TYPE_UNVERIFIED_FEEDBACK, SCREEN_SETTLE_EVERY_S, SCREEN_SETTLE_READS, SCREEN_SETTLE_AT_MOST_S, SCREEN_FRAME_WAIT_S, TABLE_FRAME_WAIT_S, SCREEN_MOVED_WHY, SCREEN_MOVED_FEEDBACK, BACKGROUND_OPENED, DRIVE_OPENED, TEXT_ROLES, MAC_TYPE_ROLES, CONTAINING_ACTIONABLE, PROMOTE_BLOCKING_ROLES, PROMOTED_NO_INPUT_CODES, SECURE_FOCUS_REASON, EDIT_ROLES, BACK_WINDOW_FIELD, TYPED_BEHIND, _EDGE_PUNCT, _DIGIT_RUN, _LONE_CODE, READBACK_FOCUS_WAIT_S, _TOGGLE_TASK, _REMIND_TO, MENU_STATES, LIST_STATES, WINDOW_STATES, SELECTED_STATES, MENU_OPENER_AGAIN, NO_MENU_CHANGE_VERBS, SUGGESTIONS_OPENED, SUGGESTIONS_FEEDBACK, RowRedraw, ROW_CHANGED_NOTE, ROW_UNCHANGED_NOTE, _CLOCK_TEXT, UNPOSTED_POINTER_VERBS, GAVE_KEYBOARD_BACK, BrainConfig, SESSION_COMBOS_MACOS, SYSTEM_COMBOS_MACOS, GLOBAL_COMBOS, EXACT_COMBOS, SCREENSHOT_COMBOS, WINDOWS_BACKGROUND_MODIFIERS, WINDOWS_BACKGROUND_CHORD_HOW, CHAT_APPS, SEND_TASK, NON_CHAT_APPS, SEND_TARGET, UNNAMED_POINT, HIT_ROLES, VALUE_NAMED_ROLES, VALUE_NAME_CHARS, VALUE_COMMITS, VALUE_MONEY, COMMIT_TASK, FLOOR_COMMIT_CONTROL, FLOOR_SEEK, FLOOR_PLAY, TASK_COMMIT_ASK, COMMIT_KINDS, NAMES_SEND, PAY_TASK, MAIL_APPS, MAIL_ONLY_APPS, MAIL_FIELD_NAME, MAIL_APP_FIELD_NAME, MULTILINE_ROLES, SHOWN_NAME_KEYS, SEARCH_FIELD, MESSAGE_FIELD, COMPOSER_NAME, SHOW_TASK, FIND_TASK, ACTION_AFTER, MARK_TASK, MARK_ACTION, PLAN_SAY, QUESTION_TASK, ADMITS_FAILURE, STOPPED_SUMMARY, STOP_TASK, QUOTED, ADMITS_FAILURE_ERROR, REWORDED_DONE_ERROR, AD_HOLDS_MAX, AD_WAIT_ALL_S, AD_HOLD_SKIP, AD_HOLD_WAIT, AD_HOLD_PAUSED, _SKIP_AD, _CLOCK_PAIR, _SPOKEN_PAIR, RETURN_KEYS, APP_SEARCH_COMBOS, ADDRESS_BAR_COMBOS, APP_SEARCH_APPS, LAUNCHER_DESKTOPS, OPENER_KEYS, OPENER_COMBOS, FRONT_TABLE_ROWS, DESKTOP_SHELLS, ALREADY_IN_FRONT, SAVE_SHEET_OPEN, NEW_FOLDER_SHOWN, UNTITLED_FOLDER, QUICK_EVENT_IDS, QUICK_EVENT_REFUSED, NEW_EVENT_KEY_REFUSED, HOME_FOLDER_HINT, SETTINGS_PANES, SETTINGS_PANE_HINT, SETTINGS_PANE_UNLISTED, SETTINGS_TEXT_ROW_CLICK, PRESSED_TEXT, SENT_CLAIM_FEEDBACK, SENT_CLAIM_END, RISKY_STEP_PENDING, RISKY_STEP_FEEDBACK, DONE_FRAME_STALE, DONE_FRAME_STALE_FEEDBACK, _SEND_TASK, SEND_NOT_RUN, COMPOSE_OPEN, COMPOSE_OPEN_FEEDBACK, COMPOSE_AFTER_SEND, COMPOSE_AFTER_SEND_FEEDBACK, SEND_NOT_RUN_FEEDBACK, _QUESTION_TASK, _NOT_FOUND_SAY, NOT_FOUND_UNLOOKED, NOT_FOUND_FEEDBACK, _LOOK_KEYS, _CLEAR_ALL_TASK, _INTO_FOLDER_TASK, _DELETE_KEYS, _MOVE_CHORDS, SELECT_ALL_WIPE, SELECT_ALL_WIPE_FEEDBACK, MOVE_NEVER_RAN, MOVE_NEVER_RAN_FEEDBACK, PRESS_NO_CHANGE, NOT_CONTROLS, POPUP_ROLES, AD_PLAYER_PRESS, AD_SKIP_LISTED, UNDO_SEND_NOTE, MAIL_SUBJECT_TITLE, MAIL_BODY_CLICK, RESULT_ROW_PX, LINK_ROLES, RESULT_ROW_CLICK, EDGE_PRESS_PX, EDGE_PRESS_PAST_PX, EDGE_PRESS_SCREEN_PX, EDGE_PRESS_ROLES, WEB_AREA_ROLES, EDGE_PRESS, EDGE_CLICK, FOCUS_MOVER_SAME_KEY, NOTHING_COPIED_NOTE, COPIED_TEXT_CHARS, COPIED_TEXT_NOTE, HELP_SEARCH_FIELD, HELP_SEARCH_NOTE, COPIED_COUNT_NOTE, REMINDERS_DATE_NOTE, SENT_ONCE_NOTE, SLIDER_PERCENT, SLIDER_TARGET_NOTE, TEXT_FIELD_ROLES, QUICK_EVENT_NOTE, SLIDER_ROLES, SLIDER_DRAG_NOTE, NO_SUCH_COMMAND, NO_SUCH_COMMAND_NOTE, COPY_SELECTION_NOTE, STALE_HINT_MARK, STALE_FOCUSED_FIELD, POPUP_NO_MENU, INSPECT_TURNS_NOTE, INSPECT_TURNS_AGAIN, INSPECT_NOTE, INSPECT_AGAIN, INSPECT_TEXT_ROWS, INSPECT_TEXT_CHARS, COPY_IS_PICTURE, FOLDER_APPS, FOLDER_NOT_APP, RELOAD_FIRST, _MONEY_EXTRA, _PAYMENT_ASKS, RELOAD_KEYS, PAGE_FAILED, RunResult, UNACCEPTED_DONE, NOT_FINISHED, COULD_NOT_CONFIRM, READ_WRONG_STATE, OUT_OF_STEPS, Printer, FrameSource, CommandSink, SAY_STREAM_GAP_S, SayStream, Brain, CONTRADICTED_PREFIXES;
TURN_WAIT_S = 1.0;
RESULTS_WAIT_S = 6.0;
DEICTIC = re.compile("\\b(this|that|these|those|here|there|it)\\b", re.I);
GROUND_MAX_WORDS = 15;
LET_GO_TIMEOUT_S = 3.0;
FOCUS_UNCHECKED_HOLD = re.compile("\\bfocused (?:field|element)\\b.*\\bcould not be checked\\b", re.IGNORECASE);
CORNER_PX = 2;
HOLD_TURN_AFTER_S = 3.0;
HOLD_TEXT_REFUSED = "a new picture comes once the app can check the field";
NOT_TEXT_CONTROLS = $.frozenset($.setOf("axbutton", "axcheckbox", "axradiobutton", "axpopupbutton", "axmenubutton", "axlink", "axmenuitem", "axmenubaritem", "axtab", "axslider", "axdisclosuretriangle", "axincrementor", "button", "push button", "pushbutton", "push_button", "toggle button", "check box", "checkbox", "radio button", "link", "menu item", "page tab", "slider"));
FOCUS_NOT_TEXT = "the keyboard focus is not a text field";
MAX_NOT_TEXT_REFUSALS = 3;
HOLD_POINT_RECOVERIES = 2;
export function not_text_control(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let $t1;
  if ((!$.isinstance(el, $.dict) || $.t(text_input(el)))) {
    return false;
  }
  return $.in_($m.lower($m.strip($.str(($.t($t1 = el.get("role")) ? $t1 : "")))), NOT_TEXT_CONTROLS);
}
_NON_TEXT_MODS = $.frozenset($.setOf("cmd", "command", "ctrl", "control", "alt", "option", "opt", "fn", "win", "super", "meta"));
export function produces_text(cmd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
  let keys, main, mods, $t1;
  if ($.in_(cmd.verb, $.tup("type", "el_type"))) {
    return true;
  }
  if (!$.in_(cmd.verb, $.tup("press", "hold"))) {
    return false;
  }
  keys = (() => { const $r = []; for (const k of $.iter(($.t($t1 = cmd.args.get("keys")) ? $t1 : ($.t(cmd.args.get("key")) ? [$.getitem(cmd.args, "key")] : [])))) { $r.push($m.lower($.str(k))); } return $r; })();
  if ((!$.t(keys) || $.eq($.getitem(keys, -1), "mouse"))) {
    return false;
  }
  [main, mods] = $.unpack($.tup($.getitem(keys, -1), $.setOf_($.slice(keys, null, -1))), 2);
  if (($.eq(main, "v") && $.t($.and_(mods, $.setOf("cmd", "command", "ctrl", "control"))))) {
    return true;
  }
  if ($.t($.and_(mods, _NON_TEXT_MODS))) {
    return false;
  }
  return ($.eq($.len(main), 1) || $.eq(main, "space"));
}
HOLD_TURN_NOTE = "The app is holding new screen pictures ({reason}), so the picture you see is from before the hold. To go on, click into the page's first text field (the username or email field), never a password field. Do not type yet: a new picture comes once the app can check the field.";
PAGE_UNREADABLE_HINT = "The page in front shows its content to no accessibility reader, so the element list has none of it: read it from the screenshot, and act on a row or button the element list names.";
TAKEOVER_IDLE_S = 1.5;
KILL_POLL_S = 0.1;
DECIDE_TIMEOUT_S = 8.0;
DONE_RETRY_MAX_WAIT_S = 5.0;
REJECTED_FEEDBACK = "Your last line was rejected and did not run; re-check the screen before acting.";
NO_POST_INPUT_FRAME = "the app acknowledged the last action, but no screen captured after it came, so its effect was not checked; check the screen before doing it again";
UNCONFIRMED_STATUS = "unconfirmed: it may already have gone through; do not repeat it, check the next screenshot and write it again only if it clearly did not happen";
ANSWER_KEY = "user key_down";
ANSWER_GRACE_S = 0.1;
PROMPT_MOUSE = $.frozenset($.setOf("user mouse_move", "user mouse_down"));
RETURN_KEYCODES = ($.eq(sys.platform, "win32") ? $.frozenset($.setOf(13)) : $.frozenset($.setOf(36, 76)));
STOPPED_BEFORE_SEND = "stopped_before_send";
NO_ACKNOWLEDGEMENT = "sent_without_acknowledgement";
FINDER_BUNDLE_ID = "com.apple.finder";
FINDER_RETURN_NO_FIELD = "In Finder, Return opens a file's name field only when that one file alone is selected (the status bar says 1 of N selected). If more are selected, click an empty part of the folder, click the file once, then press return.";
FINDER_PRESS_SELECTS_ONLY = " In Finder, a press or click on a file only selects it: to rename it, press return next to open its name field.";
STEPPED_FOCUS = re.compile("keyboard focus is (?:on|in) (?:slider|incrementor|stepper)\\b");
STEPPED_CLICK_ADVICE = re.compile("[\\s.;]*Click inside the text field itself\\b.*$", $.or_(re.IGNORECASE, re.DOTALL));
export function stepped_focus(error) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [error] = $.bindKw(arguments, ["error"]);
  let $t1, $t2;
  return $.bool(($.t($t2 = error) ? ($.t($t1 = $m.startswith(error, "input_not_focused:")) ? STEPPED_FOCUS.match($m.strip($.getitem($m.split(error, ":", 1), 1))) : $t1) : $t2));
}
export function without_text_field_advice(error) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [error] = $.bindKw(arguments, ["error"]);
  if (!$.t(stepped_focus(error))) {
    return error;
  }
  return $.add(STEPPED_CLICK_ADVICE.sub("", error), ".");
}
TARGET_NOT_IN_FRONT = "target app is not in front; nothing was typed";
TARGET_CLOSED = "the {what} this line was for closed when the user clicked the terminal to answer; nothing was typed. Open it again, then send the line";
TARGET_CLOSED_NAMES = $.dictOf(["search", "Start-menu or app search"], ["menu", "menu"], ["popup", "popup"]);
CLICK_TARGET_CLOSED = "the {what} this line was for closed when the user clicked the terminal to answer; nothing was sent. Open it again, then send the line";
CLICK_TARGET_GONE = "the app this line was for could not be brought back to the front after the user clicked the terminal to answer; nothing was sent";
PLANNED_IS_TERMINAL = "the last click landed on the terminal the prompt was answered in, not on the app; nothing was typed. Bring the app to the front first, then send the line";
PLANNED_CLOSED = "the window this line was planned for closed; nothing was typed";
OFF_TASK_APP = "the app in front when the prompt opened is not the app this task was working in; nothing was typed. Bring that app to the front first, then send the line";
PLANNED_REPLACED = "another window of the app came to the front in place of the window this line was planned for; nothing was typed";
SHELL_KEYS = $.tup($.frozenset($.setOf("cmd")), $.frozenset($.setOf("cmd", "r")));
SHELL_KEY_WAIT_S = 1.5;
SURFACE_CLOSED = "the surface the last refused line was for closed, and no window has been chosen since; nothing was typed";
SURFACE_CLOSED_FEEDBACK = "{line} was refused: {why}. The rest of that turn was skipped. Click the window the next keys are for, or open the surface again.";
RUN_BOX_HINT = " To open an app, press win+r, type the app's name (calc, notepad, ms-settings:) and press return: the Run box stays open while the user answers. Use it only to open the app the task needs, never to run a command.";
export function _raw_terminal() {
  let out, inner, $t1;
  out = sys.stdout;
  inner = $.getattr(out, "_inner", out);
  try {
    return (((inner != null) && $.t(inner.isatty())) ? inner : null);
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.Exception)) {
      return null;
    } else {
      throw $e1;
    }
  }
}
export function _stdin_is_terminal() {
  let $t1, $t2;
  try {
    return $.bool(($.t($t1 = (sys.stdin != null)) ? sys.stdin.isatty() : $t1));
  } catch ($e2) {
    const $e = $.exc($e2);
    if ($.isinstance($e, $.Exception)) {
      return false;
    } else {
      throw $e2;
    }
  }
}
RETARGET_WAIT_S = 0.5;
UNLISTED_CLICK_HOLD_S = 0.5;
AFTER_ACK_FRAME_S = 0.5;
ADOPT_NEVER = $.frozenset($.setOf("com.apple.securityagent", "com.apple.coreservicesuiagent", "com.apple.coreservices.uiagent", "com.apple.usernotificationcenter", "com.apple.localauthentication.uiagent", "credentialuibroker.exe", "consent.exe"));
RETARGET_POLL_S = 0.05;
REFUSED_TURNS_LIMIT = 3;
REFUSED_STUCK = "every line was refused";
STILL_TURNS_LIMIT = 3;
STILL_VERBS = $.frozenset($.setOf("click", "double", "drag", "scroll", "el_press"));
STILL_SAY_WAIT_MS = 1000;
STILL_STUCK = "turns in a row changed nothing on screen";
OPEN_AGAIN_S = 30.0;
SAME_LINE_LIMIT = 8;
SAME_LINE_QUIET_S = 1.0;
FRESH_SCREEN_WAIT_S = 0.6;
FOCUS_MOVER_FEEDBACK = "{line} did not run: {mover} moved keyboard focus to a new window or field after the screen this turn was written on, and keys are never sent to a place the screen did not show. That window is open now: look at it and send {line} by itself. Do not write {mover} again, or it opens another one.";
CLICK_THEN_TYPE_FEEDBACK = "A click into a text field that already holds text puts the caret where you clicked, so the typed text went into the middle of it. To replace or add to a field's text use type #N on its row; to add at the end use focus #N, then press cmd+right, then type.";
SAME_LINE_VERBS = $.frozenset($.setOf("click", "double", "drag", "scroll", "open", "el_press"));
START_HOLD_S = 1.5;
START_HOLD_POLL_S = 0.02;
START_KEPT_OPEN = "not pressed: Start is already open, and the key would close it";
START_LAUNCH_WAIT_S = 2.0;
START_RESULTS_MIN_S = 1.0;
START_RESULTS_QUIET_S = 0.3;
START_RESULTS_MAX_S = 2.5;
START_KEPT_OPEN_FEEDBACK = "Start was already open, so {line} was not pressed again (a second press closes Start). Type the search text next; it goes to the Start search.";
TYPE_UNVERIFIED_FEEDBACK = "{line} was sent, but the app's text could not be read back, so it is not known that the text arrived. Look at the new screenshot: say done only if it shows the text, and type it again only if it is missing.";
SCREEN_SETTLE_EVERY_S = 0.1;
SCREEN_SETTLE_READS = 3;
SCREEN_SETTLE_AT_MOST_S = 2.5;
SCREEN_FRAME_WAIT_S = 1.0;
TABLE_FRAME_WAIT_S = 1.0;
SCREEN_MOVED_WHY = $.dictOf(["shell", "the click was on the taskbar or the desktop"], ["other_app", "another app's window came to the front"], ["launcher", "Return closed the Start search or the Run box"]);
SCREEN_MOVED_FEEDBACK = "{line} ran and {why}, so the lines planned after it on the old screenshot were not sent. Look at this screenshot and plan from it.";
BACKGROUND_OPENED = "{line} ran. In Background mode the app opens but stays behind the window in front, so the screenshot may still show another app in front: that is expected. Keys and typing now go to it. Do not open it again to bring it forward; carry on with the task, or write done if opening it was the task.";
DRIVE_OPENED = "{line} ran and {app} should now be in front. Do not open it again: if opening it was the whole task, write done now. Otherwise carry on with the next step of the task from the screenshot.";
TEXT_ROLES = $.setOf("AXTextField", "AXTextArea", "AXSearchField", "AXComboBox", "AXSecureTextField", "field", "combobox", "password");
MAC_TYPE_ROLES = $.frozenset($.setOf("AXTextField", "AXTextArea", "AXSearchField"));
CONTAINING_ACTIONABLE = $.frozenset($.setOf("AXCell", "AXRow", "cell", "row"));
PROMOTE_BLOCKING_ROLES = $.or_($.sub(ACTIONABLE, CONTAINING_ACTIONABLE), $.setOf("AXMenuBarItem"));
PROMOTED_NO_INPUT_CODES = $.frozenset($.setOf("element_disabled", "off_target_element", "off_target_window", "read_only_field", SECURE_FIELD, AX_FOCUS_FAILED));
SECURE_FOCUS_REASON = "always asks: credentials: the focused field is a password field, or could not be read";
EDIT_ROLES = $.setOf("AXTextField", "AXTextArea", "AXSearchField", "AXComboBox");
BACK_WINDOW_FIELD = "{line} was not run: that field is in a window behind the one in front. Bring that window forward first, or type into the field of the window in front, then check it there.";
TYPED_BEHIND = "the text was typed into a field of a window behind the one in front";
export function typed_kind(reason) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [reason] = $.bindKw(arguments, ["reason"]);
  let $t1;
  reason = $m.replace(($.t($t1 = reason) ? $t1 : ""), FLOOR_ALLOW, "");
  if ($.in_("password field", reason)) {
    return "password";
  }
  if ($.in_("credentials", reason)) {
    return "credential";
  }
  if ($.in_("payment", reason)) {
    return "payment";
  }
  return "text";
}
_EDGE_PUNCT = ".,;:!?()[]{}\"'";
export function _password_shaped(word) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [word] = $.bindKw(arguments, ["word"]);
  let core, kinds, $t1;
  core = $m.strip(word, _EDGE_PUNCT);
  if ((!($.le(8, ($t1 = $.len(core))) && $.le($t1, 64)) || $.in_("://", core))) {
    return false;
  }
  if (!$.any((function* ($first) { for (const c of $.iter($first)) { yield $m.isdigit(c); } })($.iter(core)))) {
    return false;
  }
  kinds = $.tup($.any((function* ($first) { for (const c of $.iter($first)) { yield $m.islower(c); } })($.iter(core))), $.any((function* ($first) { for (const c of $.iter($first)) { yield $m.isupper(c); } })($.iter(core))), $.any((function* ($first) { for (const c of $.iter($first)) { yield !$m.isalnum(c); } })($.iter(core))));
  return $.ge($.sum(kinds), 2);
}
_DIGIT_RUN = re.compile("(?<!\\d)\\d(?:[ -]?\\d){12,18}(?!\\d)");
_LONE_CODE = re.compile("(?<!\\w)\\d{4,8}(?!\\w)");
export function _secret_named(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let names, patterns, $t1;
  if (!$.isinstance(el, $.dict)) {
    return false;
  }
  names = $m.join(" ", element_names(el));
  patterns = $.tup($.getattr(_gate, "_CREDENTIALS_MASK", null), $.getattr(_gate, "_CARD_FIELD", null), SECRET_FIELD_NAME);
  return ($.bool(names) && $.any((function* ($first) { for (const p of $.iter($first)) { yield ($.t($t1 = (p != null)) ? p.search(names) : $t1); } })($.iter(patterns))));
}
export function _hide_digits(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let card, out;
  card = function card(m) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [m] = $.bindKw(arguments, ["m"]);
    let digits;
    digits = re.sub("\\D", "", m.group(0));
    return ($.eq(typed_text.kind_of(m.group(0)), "card number") ? ("[hidden " + $.fmt($.len(digits)) + " digits]") : m.group(0));
  };
  out = _DIGIT_RUN.sub(card, text);
  return _LONE_CODE.sub(((m) => ("[hidden " + $.fmt($.len(m.group(0))) + " digits]")), out);
}
export function _copied_start(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let scrub, out, $t1;
  scrub = ($.t($t1 = $.getattr(typed_text, "scrub_secrets", null)) ? $t1 : typed_text.scrub);
  out = _hide_digits(scrub_long_tokens(redact(scrub(text))));
  return re.sub("\\S+", ((m) => ($.t(_password_shaped(m.group(0))) ? ("[hidden " + $.fmt($.len(m.group(0))) + " chars]") : m.group(0))), out);
}
READBACK_FOCUS_WAIT_S = 2.0;
export function _asks_kind(verdict) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [verdict] = $.bindKw(arguments, ["verdict"]);
  let $t1;
  return ($.eq(verdict.action, "confirm") || $.bool($.getattr(verdict, "confirmed", false)) || $.bool($.getattr(verdict, "force", false)) || $.in_("(confirmations off)", ($.t($t1 = verdict.reason) ? $t1 : "")));
}
_TOGGLE_TASK = re.compile("\\bmark\\w*\\b[^.;\\n]{0,60}?\\b(?:done|complete|completed|finished|incomplete|uncompleted|not\\s+done|unfinished)\\b|\\b(?:check|tick|cross)(?:ed|ing)?\\b[^.;\\n]{0,60}?\\boff\\b|\\b(?:un)?complet(?:e|ing)\\b[^.;\\n]{0,60}?\\b(?:reminders?|to-?dos?|tasks?)\\b", re.IGNORECASE);
_REMIND_TO = re.compile("\\bremind\\w*\\b[^.;\\n]{0,20}?\\bto\\b[^.;\\n]*", re.IGNORECASE);
export function toggle_task(task) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task] = $.bindKw(arguments, ["task"]);
  let $t1;
  return $.bool(_TOGGLE_TASK.search(_REMIND_TO.sub(" ", ($.t($t1 = task) ? $t1 : ""))));
}
export function _flagged(...$args) {
  let [cmd, verdict, expect_focus, task] = $.params($args, ["cmd", "verdict", "expect_focus"], false, ["task"], false);
  if (expect_focus === undefined) expect_focus = null;
  if (task === undefined) task = "";
  let extra;
  extra = $.dictOf();
  if (($.t(expect_focus) && !$.eq(verdict.action, "deny"))) {
    $.setitem(extra, "expect_focus", $.dict(expect_focus));
  }
  if ($.t(verdict.fast)) {
    $.setitem(extra, "ax_only", true);
  }
  if ($.t(verdict.confirmed)) {
    $.setitem(extra, "confirmed", true);
  }
  if (($.eq(cmd.verb, "el_press") && $.t(toggle_task(task)))) {
    $.setitem(extra, "toggle", true);
  }
  return ($.t(extra) ? replace(cmd, $.kw({ args: $.dictOf(...$.pairs(cmd.args), ...$.pairs(extra)) })) : cmd);
}
MENU_STATES = $.dictOf(["opened", ", its menu is open now: press an item of it"], ["closed", ", its menu closed"], ["not_opened", ", no menu showed"]);
LIST_STATES = $.dictOf(["opened", ", its list of suggestions is open now: press the suggestion you want to pick it"]);
WINDOW_STATES = $.dictOf(["raised", ", its window came to the front first"]);
SELECTED_STATES = $.dictOf(["true", ", the file is selected now"]);
MENU_OPENER_AGAIN = "its menu is open now and a second press would close it: press an item of the menu (click it on the screenshot if it is not listed yet), or click outside the menu to close it";
NO_MENU_CHANGE_VERBS = $.frozenset($.setOf("wait", "say", "note", "inspect", "point"));
export function menu_opener_key(cmd, observed) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, observed] = $.bindKw(arguments, ["cmd", "observed"]);
  let el;
  el = ($.eq(cmd.verb, "el_press") ? cmd.args.get("element") : null);
  if ((!$.isinstance(el, $.dict) || !$.isinstance(observed, $.dict) || !$.eq(observed.get("menu"), "opened"))) {
    return null;
  }
  return $.add(_el_key(el), $.tup(el.get("title"), el.get("label")));
}
export function menu_state(observed) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [observed] = $.bindKw(arguments, ["observed"]);
  let words, key, states, state;
  if (!$.isinstance(observed, $.dict)) {
    return "";
  }
  words = "";
  for ([key, states] of $.iter($.tup($.tup("window", WINDOW_STATES), $.tup("menu", MENU_STATES), $.tup("list", LIST_STATES), $.tup("selected", SELECTED_STATES)))) {
    state = observed.get(key);
    if ($.isinstance(state, $.str)) {
      words = $.iadd(words, states.get(state, ""));
    }
  }
  return words;
}
SUGGESTIONS_OPENED = "suggestions opened";
SUGGESTIONS_FEEDBACK = "{line} opened the field's list of suggestions, so the rest of that turn was not sent: Return or a click there may pick nothing and leave the field empty. Press the suggestion you want by its number in the table to pick it.";
export function suggestions_opened(cmd, res) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, res] = $.bindKw(arguments, ["cmd", "res"]);
  let observed;
  observed = ($.isinstance(res.observed, $.dict) ? res.observed : $.dictOf());
  return ((res.error == null) && $.eq(cmd.verb, "el_type") && $.eq(observed.get("list"), "opened"));
}
export function verified_focus(observed) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [observed] = $.bindKw(arguments, ["observed"]);
  let role, el, name;
  if ((!$.isinstance(observed, $.dict) || !$.eq(observed.get("focus_editable"), "true") || $.t(observed.get("focus_secure")))) {
    return null;
  }
  role = observed.get("focus_role");
  if ((!$.isinstance(role, $.str) || !$.t(role) || $.gt($.len(role), 64))) {
    return null;
  }
  el = $.dictOf(["role", role]);
  name = observed.get("focus_name");
  if (($.isinstance(name, $.str) && $.t($m.strip(name)))) {
    $.setitem(el, "title", $.slice($m.strip(name), null, 80));
  }
  return el;
}
RowRedraw = $.cls(class RowRedraw extends $.PyObject {
});
$.dataclass(RowRedraw, [["rect"], ["click"], ["before"], ["ack_t"], ["index"]], {"floats": ["ack_t"]});
RowRedraw.__module__ = "freefall.brain.loop";
ROW_CHANGED_NOTE = ", the row's look changed after the press";
ROW_UNCHANGED_NOTE = ", no change was seen at the row yet";
export function _el_key(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  return $.tup(el.get("role"), el.get("x"), el.get("y"), el.get("w"), el.get("h"));
}
export function _inside(key, rect) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [key, rect] = $.bindKw(arguments, ["key", "rect"]);
  let _role, x, y, w, h, rx, ry, rw, rh, cx, cy;
  [_role, x, y, w, h] = $.unpack(key, 5);
  if (!$.all((function* ($first) { for (const v of $.iter($first)) { yield $.isinstance(v, $.int); } })($.iter($.tup(x, y, w, h))))) {
    return false;
  }
  [rx, ry, rw, rh] = $.unpack(rect, 4);
  [cx, cy] = $.unpack($.tup($.add(x, $.floordiv(w, 2)), $.add(y, $.floordiv(h, 2))), 2);
  return (($.le(rx, cx) && $.lt(cx, $.add(rx, rw))) && ($.le(ry, cy) && $.lt(cy, $.add(ry, rh))));
}
_CLOCK_TEXT = re.compile("^\\s*((?:(?:mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)\\.?,?\\s+)?)\\d{1,2}:\\d{2}(?::\\d{2})?(?:\\s*[ap]\\.?m\\.?)?\\s*$", re.I);
export function _table_row(e) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [e] = $.bindKw(arguments, ["e"]);
  let row, k;
  row = (() => { const $r = $.dictOf(); for (const [k, v] of $.iter(e.items())) { if (!!$.in_(k, $.tup("x", "y", "w", "h"))) continue; $r.set(k, v); } return $r; })();
  for (k of $.iter($.tup("title", "label", "value"))) {
    if ($.isinstance(row.get(k), $.str)) {
      $.setitem(row, k, _CLOCK_TEXT.sub("\\1:", $.getitem(row, k)));
    }
  }
  return row;
}
export function table_change_backs(cmd, before, after) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, before, after] = $.bindKw(arguments, ["cmd", "before", "after"]);
  let b, a, changed, rect, el, px, py, hits, text, rb, ra, $t1, $t2;
  if ((cmd == null)) {
    return false;
  }
  b = (() => { const $r = $.dictOf(); for (const e of $.iter(before.values())) { $r.set(_el_key(e), _table_row(e)); } return $r; })();
  a = (() => { const $r = $.dictOf(); for (const e of $.iter(after.values())) { $r.set(_el_key(e), _table_row(e)); } return $r; })();
  changed = (() => { const $r = []; for (const k of $.iter($.or_(a.keys(), b.keys()))) { if (!!$.eq(a.get(k), b.get(k))) continue; $r.push(k); } return $r; })();
  if (!$.t(changed)) {
    return false;
  }
  if ($.any((function* ($first) { for (const k of $.iter($first)) { yield ($.t($t2 = $.in_(k, a)) ? ($.t($t1 = !$.in_(k, b)) ? $.getitem(a, k).get("layer") : $t1) : $t2); } })($.iter(changed)))) {
    return true;
  }
  rect = null;
  el = ($.in_(cmd.verb, ELEMENT_VERBS) ? cmd.args.get("element") : null);
  if (($.isinstance(el, $.dict) && $.all((function* ($first) { for (const k of $.iter($first)) { yield $.isinstance(el.get(k), $.int); } })($.iter($.tup("x", "y", "w", "h")))))) {
    rect = $.tup($.getitem(el, "x"), $.getitem(el, "y"), $.getitem(el, "w"), $.getitem(el, "h"));
  } else if (($.in_(cmd.verb, $.tup("click", "double")) && $.isinstance(cmd.args.get("x"), $.int) && $.isinstance(cmd.args.get("y"), $.int))) {
    [px, py] = $.unpack($.tup($.getitem(cmd.args, "x"), $.getitem(cmd.args, "y")), 2);
    hits = (() => { const $r = []; for (const e of $.iter(before.values())) { if (!($.isinstance(e.get("x"), $.int) && ($.le($.getitem(e, "x"), px) && $.lt(px, $.add($.getitem(e, "x"), $.getitem(e, "w")))) && ($.le($.getitem(e, "y"), py) && $.lt(py, $.add($.getitem(e, "y"), $.getitem(e, "h")))))) continue; $r.push($.tup($.mul($.getitem(e, "w"), $.getitem(e, "h")), $.tup($.getitem(e, "x"), $.getitem(e, "y"), $.getitem(e, "w"), $.getitem(e, "h")))); } return $r; })();
    rect = ($.t(hits) ? $.getitem($.min(hits), 1) : null);
  }
  if ((rect != null)) {
    return $.any((function* ($first) { for (const k of $.iter($first)) { yield _inside(k, rect); } })($.iter(changed)));
  }
  if ($.in_(cmd.verb, $.tup("type", "el_type"))) {
    text = $m.join(" ", $m.split($.str(cmd.args.get("text", ""))));
    if (!$.t(text)) {
      return false;
    }
    rb = (() => { const $r = $.dictOf(); for (const e of $.iter(before.values())) { $r.set(_el_key(e), e); } return $r; })();
    ra = (() => { const $r = $.dictOf(); for (const e of $.iter(after.values())) { $r.set(_el_key(e), e); } return $r; })();
    return $.any((function* ($first) { for (const k of $.iter($first)) { yield ($.in_(k, ra) && $.in_(text, $m.join(" ", $m.split($.str($.getitem(ra, k).get("value", ""))))) && !$.in_(text, $m.join(" ", $m.split($.str(rb.get(k, $.dictOf()).get("value", "")))))); } })($.iter(changed)));
  }
  return false;
}
export function pointer_after(cmd, at) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, at] = $.bindKw(arguments, ["cmd", "at"]);
  let a;
  a = cmd.args;
  if (($.in_(cmd.verb, $.tup("move", "click", "double", "scroll")) && $.in_("x", a))) {
    return $.tup($.getitem(a, "x"), $.getitem(a, "y"));
  }
  if ($.eq(cmd.verb, "drag")) {
    return $.tup($.getitem(a, "x2"), $.getitem(a, "y2"));
  }
  return at;
}
export function cut_short_app_list(table) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table] = $.bindKw(arguments, ["table"]);
  let $t1;
  return ($.bool($.getattr(table, "truncated", false)) && !$.t(is_browser(($.t($t1 = $.getattr(table, "app", null)) ? $t1 : ""))));
}
export function settings_pane_unlisted(table, name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table, name] = $.bindKw(arguments, ["table", "name"]);
  let want, field, n, el, shown, $t1, $t2;
  if (((table == null) || !$.t(names_app("System Settings", ($.t($t1 = $.getattr(table, "app", null)) ? $t1 : ""))))) {
    return null;
  }
  want = $m.casefold($m.join(" ", $m.split($.str(name))));
  if (!$.in_(want, SETTINGS_PANES)) {
    return null;
  }
  field = "";
  for ([n, el] of $.iter(table.elements.items())) {
    shown = ($.t($t2 = ($.isinstance(el.get("value"), $.str) ? el.get("value") : "")) ? $t2 : element_name(el));
    if ($.eq($m.casefold($m.join(" ", $m.split(shown))), want)) {
      return null;
    }
    if ((!$.t(field) && $.eq(el.get("role"), "AXSearchField"))) {
      field = (" (#" + $.fmt(n) + ")");
    }
  }
  return $m.format(SETTINGS_PANE_UNLISTED, $.kw({ name: $m.join(" ", $m.split($.str(name))), field }));
}
export function moves_focus(cmd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
  let v, a;
  [v, a] = $.unpack($.tup(cmd.verb, cmd.args), 2);
  if ($.in_(v, $.tup("el_focus", "el_type", "el_press", NAMED_VERB, "click", "double", "drag", "open", "type"))) {
    return true;
  }
  if ($.in_(v, $.tup("hold", "release"))) {
    return ($.eq(a.get("key"), "all") || !$.in_(a.get("key"), MODIFIER_KEYS));
  }
  return ($.eq(v, "press") && !$.le($.setOf_($.getitem(a, "keys")), MODIFIER_KEYS));
}
UNPOSTED_POINTER_VERBS = $.tup("click", "double", "drag");
GAVE_KEYBOARD_BACK = "Freefall was in front";
export function pointer_refused_unposted(cmd, res) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, res] = $.bindKw(arguments, ["cmd", "res"]);
  let $t1;
  if ((!$.in_(cmd.verb, UNPOSTED_POINTER_VERBS) || !$.eq(res.error, "stale_target"))) {
    return false;
  }
  return !$m.startswith(($.t($t1 = res.refusal_detail) ? $t1 : ""), GAVE_KEYBOARD_BACK);
}
export function keeps_app(cmd, hit, focus, held, clicks_keep_app) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, hit, focus, held, clicks_keep_app] = $.bindKw(arguments, ["cmd", "hit", "focus", "held", "clicks_keep_app"]);
  if (clicks_keep_app === undefined) clicks_keep_app = false;
  let v, a, el, $t1, $t2;
  [v, a] = $.unpack($.tup(cmd.verb, cmd.args), 2);
  if ($.t($.and_(held, CHORD_MODIFIERS))) {
    return false;
  }
  if ($.in_(v, $.tup("move", "scroll"))) {
    return (!$.in_("x", a) || $.isinstance(hit, $.dict));
  }
  if ($.in_(v, $.tup("wait", "say", "note", "point", "inspect", "type"))) {
    return true;
  }
  if ($.in_(v, $.tup("click", "double", "el_focus", "el_type", "el_press"))) {
    el = ($m.startswith(v, "el_") ? a.get("element") : hit);
    return ($.t($t2 = clicks_keep_app) ? ($.t($t1 = $.isinstance(el, $.dict)) ? $.in_(el.get("role"), TEXT_ROLES) : $t1) : $t2);
  }
  if ($.eq(v, "press")) {
    return (!$.t($.and_($.setOf_($.getitem(a, "keys")), CHORD_MODIFIERS)) && $.isinstance(focus, $.dict) && $.in_(focus.get("role"), TEXT_ROLES));
  }
  return false;
}
export function sends_keys(cmd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
  if ($.in_(cmd.verb, $.tup("type", "press", "el_type", "el_press"))) {
    return true;
  }
  return ($.eq(cmd.verb, "hold") && !$.eq(cmd.args.get("key"), "mouse"));
}
export function open_address(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let t, m, rest;
  t = $m.strip(text);
  m = re.match("^([a-zA-Z][a-zA-Z0-9+.-]*:(?://)?)([^/?#]*)(.*)$", t);
  if (!$.t(m)) {
    return t;
  }
  rest = m.group(3);
  if ($.eq(rest, "/")) {
    rest = "";
  }
  return $.add($.add($m.lower(m.group(1)), $m.lower(m.group(2))), rest);
}
export function distinct_frames(frames) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frames] = $.bindKw(arguments, ["frames"]);
  let out, f;
  out = [];
  for (f of $.iter(frames)) {
    if (($.t(out) && $.eq($.getitem(out, -1).jpeg, f.jpeg))) {
      $.setitem(out, -1, f);
    } else {
      $m.append(out, f);
    }
  }
  return out;
}
BrainConfig = $.cls(class BrainConfig extends $.PyObject {
});
$.dataclass(BrainConfig, [["max_turns", 6], ["max_seconds", 120.0], ["max_tokens", 600], ["frames_per_turn", 1], ["app_response_timeout_s", 1.5], ["dry_run", true], ["verify_done", true], ["read_back", false], ["read_back_stop_on_change", false], ["done_threshold", 0.5], ["early_done_threshold", 0.8], ["replan_check", null], ["replan_min_area", 0.02], ["show_events", true], ["coordinate_space", "auto"], ["language", ""], ["guide", false], ["platform", null], ["draw", true], ["draw_visible", false], ["app_client", false], ["background", false], ["frames_held_max_s", 30.0], ["private_drive", false], ["whole_screen", false], ["named_press", true]], {"floats": ["max_seconds", "app_response_timeout_s", "done_threshold", "early_done_threshold", "replan_min_area", "frames_held_max_s"]});
BrainConfig.__module__ = "freefall.brain.loop";
SESSION_COMBOS_MACOS = [$.setOf("control", "cmd", "q"), $.setOf("cmd", "shift", "q"), $.setOf("cmd", "option", "shift", "q"), $.setOf("cmd", "option", "escape"), $.setOf("cmd", "option", "shift", "escape")];
SYSTEM_COMBOS_MACOS = [$.setOf("cmd", "option", "d"), $.setOf("cmd", "f5"), $.setOf("cmd", "option", "f5"), $.setOf("control", "f2"), $.setOf("control", "f3"), $.setOf("control", "f8")];
GLOBAL_COMBOS = $.dictOf(["macos", [$.setOf("cmd", "space"), $.setOf("cmd", "option", "space"), $.setOf("cmd", "tab"), $.setOf("cmd", "shift", "tab"), ...$.spread(SESSION_COMBOS_MACOS), ...$.spread(SYSTEM_COMBOS_MACOS)]], ["windows", [$.setOf("cmd"), $.setOf("cmd", "s"), $.setOf("cmd", "r"), $.setOf("cmd", "tab"), $.setOf("control", "escape"), $.setOf("option", "tab"), $.setOf("option", "shift", "tab"), ...$.spread((function* ($first) { for (const k of $.iter($first)) { yield $.setOf("cmd", k); } })($.iter($.tup("q", "e", "d", "m", "x", "i", "l", "v", ...$.spread("123456789"))))), $.setOf("option", "escape")]], ["linux", [$.setOf("cmd"), $.setOf("cmd", "space"), $.setOf("cmd", "tab"), $.setOf("cmd", "l"), $.setOf("cmd", "d"), $.setOf("option", "tab"), $.setOf("option", "shift", "tab"), $.setOf("option", "escape"), $.setOf("option", "f2")]]);
EXACT_COMBOS = $.dictOf(["macos", [$.setOf("cmd", "space"), $.setOf("cmd", "option", "space")]], ["windows", [$.setOf("cmd")]], ["linux", [$.setOf("cmd")]]);
SCREENSHOT_COMBOS = $.dictOf(["macos", (() => { const $r = []; for (const k of $.iter($.tup("3", "4", "5"))) { $r.push($.setOf("cmd", "shift", k)); } return $r; })()], ["windows", [$.setOf("cmd", "shift", "s"), $.setOf("cmd", "g"), $.setOf("cmd", "option", "r")]], ["linux", []]);
export function chord_keys(keys) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [keys] = $.bindKw(arguments, ["keys"]);
  return $.sub((() => { const $r = $.setOf(); for (const k of $.iter(keys)) { $r.add(_unside(k)); } return $r; })(), $.setOf("fn", "globe"));
}
export function shortcut_chords(cmd, held) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held] = $.bindKw(arguments, ["cmd", "held"]);
  if (held === undefined) held = $.tup();
  let down;
  down = $.sub((() => { const $r = $.setOf(); for (const k of $.iter(held)) { $r.add(_unside(k)); } return $r; })(), $.setOf("mouse"));
  if ($.eq(cmd.verb, "press")) {
    return [chord_keys([...$.spread($.getitem(cmd.args, "keys")), ...$.spread(down)])];
  }
  if (($.eq(cmd.verb, "hold") && !$.eq(cmd.args.get("key"), "mouse"))) {
    return [chord_keys([$.str($.getitem(cmd.args, "key")), ...$.spread(down)])];
  }
  if (($.in_(cmd.verb, TEXT_VERBS) && $.t($.and_(down, CHORD_MODIFIERS)))) {
    return (() => { const $r = []; for (const ch of $.iter($.getitem(cmd.args, "text"))) { $r.push(chord_keys([...$.spread(down), ($.eq(ch, "\u001b") ? "escape" : typed_key(ch))])); } return $r; })();
  }
  return [];
}
export function _matches(keys, combos, exact) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [keys, combos, exact] = $.bindKw(arguments, ["keys", "combos", "exact"]);
  if (exact === undefined) exact = $.tup();
  return $.any((function* ($first) { for (const c of $.iter($first)) { yield ($.in_(c, exact) ? $.eq(keys, c) : $.le(c, keys)); } })($.iter(combos)));
}
export function private_drive_shortcut(cmd, platform, held) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, platform, held] = $.bindKw(arguments, ["cmd", "platform", "held"]);
  if (platform === undefined) platform = null;
  if (held === undefined) held = $.tup();
  let combos;
  if ($.t(global_shortcut(cmd, platform, held))) {
    return true;
  }
  combos = $.getitem(SCREENSHOT_COMBOS, resolve_platform(platform));
  return $.any((function* ($first) { for (const keys of $.iter($first)) { yield _matches(keys, combos); } })($.iter(shortcut_chords(cmd, held))));
}
export function global_shortcut(cmd, platform, held) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, platform, held] = $.bindKw(arguments, ["cmd", "platform", "held"]);
  if (platform === undefined) platform = null;
  if (held === undefined) held = $.tup();
  let os_name, combos, exact;
  os_name = resolve_platform(platform);
  [combos, exact] = $.unpack($.tup($.getitem(GLOBAL_COMBOS, os_name), $.getitem(EXACT_COMBOS, os_name)), 2);
  return $.any((function* ($first) { for (const keys of $.iter($first)) { yield _matches(keys, combos, exact); } })($.iter(shortcut_chords(cmd, held))));
}
WINDOWS_BACKGROUND_MODIFIERS = $.frozenset($.setOf("shift", "control", "option", "cmd", "fn"));
WINDOWS_BACKGROUND_CHORD_HOW = "Use the app's menu items or buttons instead (press #N on a listed element, or click it), or keys without modifiers such as Tab, Return and the arrow keys.";
export function windows_background_chord(cmd, platform) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, platform] = $.bindKw(arguments, ["cmd", "platform"]);
  if (platform === undefined) platform = null;
  let keys;
  if (!$.eq(platform, "windows")) {
    return false;
  }
  if ($.eq(cmd.verb, "press")) {
    keys = cmd.args.get("keys", $.tup());
  } else if ($.eq(cmd.verb, "hold")) {
    keys = $.tup($.str(cmd.args.get("key")));
  } else {
    return false;
  }
  return $.any((function* ($first) { for (const k of $.iter($first)) { yield $.in_(_unside(k), WINDOWS_BACKGROUND_MODIFIERS); } })($.iter(keys)));
}
CHAT_APPS = re.compile("whatsapp|messages|imessage|slack|telegram|signal|discord|teams|messenger|wechat|skype|mail|outlook|thunderbird|spark|superhuman|mimestream", re.IGNORECASE);
SEND_TASK = re.compile("\\b(send|sends|sent|(?<!error )(?<!commit )(?<!log )message|messages|messaging|reply|replies|respond|responds|responding|answer|answers|answering|write back|write to \\w+|e-?mail|mail|dm|chat|post|tweet|(?<!plain )(?<!rich )text(?! (?:field|box|area|input|editor|file|into|in)\\b)|texting|ping|notify|let \\w+ know|tell (?!me\\b|us\\b)\\w+|ask (?!me\\b|us\\b)\\w+|whatsapp|imessage|slack|telegram|envoyer|envoie|envoies|envoyez|envoi|réponds|répondre|écris|écrire|dis|dites|enviar|envía|envia|manda|mandar|mensaje|responde|responder|escribe|escribir|dile|senden|schick|schicke|schreib|schreibe|antworte|nachricht)\\b", re.IGNORECASE);
NON_CHAT_APPS = $.frozenset($.setOf("notes", "textedit", "pages", "numbers", "keynote", "finder", "reminders", "stickies", "preview", "calendar", "calculator", "system settings", "system preferences", "com.apple.notes", "com.apple.textedit", "com.apple.iwork.pages", "com.apple.iwork.numbers", "com.apple.iwork.keynote", "com.apple.finder", "com.apple.reminders", "com.apple.stickies", "com.apple.preview", "com.apple.ical", "com.apple.calculator", "com.apple.systempreferences"));
SEND_TARGET = re.compile("\\b(send|submit|post|reply|envoyer|enviar|senden|invia)\\b", re.IGNORECASE);
UNNAMED_POINT = "no element names what this click lands on";
HIT_ROLES = $.frozenset($m.split("AXTextField AXTextArea AXSearchField AXComboBox AXButton AXCheckBox AXRadioButton AXMenuItem AXMenuButton AXPopUpButton AXLink AXDisclosureTriangle AXMenuBarItem AXTab AXStaticText AXCell AXRow AXImage"));
VALUE_NAMED_ROLES = $.frozenset($.setOf("AXStaticText", "AXTextField"));
VALUE_NAME_CHARS = 80;
VALUE_COMMITS = re.compile("\\b(allow\\w*|permit\\w*|grant\\w*|approve\\w*|accept\\w*|agree\\w*|authori[sz]\\w*|trust\\w*|confirm\\w*|continue|proceed|ok|okay|yes|install\\w*|update|upgrade|enable\\w*|disable\\w*|turn on|turn off|sign\\w*|log ?(in|out|off|on)|quit|close|discard|replace|reset|restore|erase|clear|revoke|block|unblock|unlock|lock|share|publish|post|upload|save|done|archive|move|eject|restart|shut ?down|sleep|subscribe|unsubscribe|order|checkout|check out|donate|renew|join|leave|invite|call|answer|decline|reject|deny|report|mark|apply|register|book|reserve|transfer|withdraw|deposit|send\\w*|reply|respond|forward|submit|delete|remove|trash|pay|buy|purchase|autoriser|accepter|envoyer|supprimer|payer|confirmer|valider|permitir|aceptar|enviar|eliminar|borrar|pagar|confirmar|erlauben|zulassen|akzeptieren|senden|löschen|bezahlen|bestätigen)\\b", re.IGNORECASE);
VALUE_MONEY = re.compile("[$€£¥₹₩₽¢]");
COMMIT_TASK = re.compile("\\b(send|sends|submit|submits|reply|replies|respond|forward|post|publish|tweet|pay|pays|buy|purchase|order|checkout|check out|book|reserve|donate|subscribe|sign up|register|apply|envoyer|envoie|envoyez|répondre|réponds|transférer|payer|acheter|commander|enviar|envía|envia|responder|reenviar|pagar|comprar|pedir|senden|schick|schicke|absenden|antworte|weiterleiten|bezahlen|kaufen|bestellen)\\b", re.IGNORECASE);
FLOOR_COMMIT_CONTROL = re.compile("\\b(?:send|submit|post|reply|buy|pay|order|checkout|check out|delete|remove|confirm|subscribe|sign in|envoyer|envoyez|soumettre|valider|publier|répondre|acheter|payer|commander|passer la commande|supprimer|retirer|confirmer|abonner|connexion|se connecter|enviar|publicar|responder|comprar|pagar|pedir|finalizar compra|eliminar|borrar|quitar|confirmar|suscribirse|suscribirme|iniciar sesión|senden|absenden|einreichen|veröffentlichen|posten|antworten|kaufen|bezahlen|zahlen|bestellen|zur kasse|löschen|entfernen|bestätigen|abonnieren|anmelden|einloggen|invia|inviare|pubblica|rispondi|acquista|compra|paga|ordina|elimina|cancella|rimuovi|conferma|iscriviti|abbonati|accedi)\\b", re.IGNORECASE);
export function _non_latin(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return $.any((function* ($first) { for (const ch of $.iter($first)) { yield ($m.startswith(unicodedata.category(ch), "L") && !$.in_("LATIN", unicodedata.name(ch, ""))); } })($.iter(text)));
}
export function _floor_commit_like(e) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [e] = $.bindKw(arguments, ["e"]);
  let names;
  if (!$.t(clickable(e))) {
    return false;
  }
  names = (() => { const $r = []; for (const n of $.iter(element_names(e))) { $r.push(unicodedata.normalize("NFKC", n)); } return $r; })();
  if (($.eq(element_role(e), "button") && !$.any((function* ($first) { for (const n of $.iter($first)) { for (const ch of $.iter(n)) { yield $m.isalpha(ch); } } })($.iter(names))))) {
    return true;
  }
  if ($.any((function* ($first) { for (const n of $.iter($first)) { yield _non_latin(n); } })($.iter(names)))) {
    return true;
  }
  return $.any((function* ($first) { for (const n of $.iter($first)) { yield FLOOR_COMMIT_CONTROL.search(n); } })($.iter(names)));
}
FLOOR_SEEK = re.compile("\\b(?:seek|progress|timeline|scrubber|scrub bar|playback position|video position)\\b", re.I);
FLOOR_PLAY = re.compile("^\\s*(?:play|pause)\\b", re.I);
TASK_COMMIT_ASK = "This task will ";
COMMIT_KINDS = $.tup($.tup(re.compile("\\b(reply|replies|respond|répondre|réponds|responder|antworte)\\b", re.IGNORECASE), "send a reply"), $.tup(re.compile("\\b(forward|transférer|reenviar|weiterleiten)\\b", re.IGNORECASE), "forward a message"), $.tup(re.compile("\\b(submit|submits|register|apply|sign up)\\b", re.IGNORECASE), "submit a form"), $.tup(re.compile("\\b(post|publish|tweet)\\b", re.IGNORECASE), "post it"), $.tup(re.compile("\\b(book|reserve)\\b", re.IGNORECASE), "make a booking"));
NAMES_SEND = re.compile("\\b(send\\w*|sent|envo\\w*|envi[aeo]\\w*|envía\\w*|mand[ae]\\w*|schick\\w*|absenden|senden|invia\\w*)\\b", re.IGNORECASE);
PAY_TASK = re.compile("\\b(pay|pays|buy|purchase|order|checkout|check out|donate|subscribe|payer|acheter|commander|pagar|comprar|pedir|bezahlen|kaufen|bestellen)\\b", re.IGNORECASE);
MAIL_APPS = re.compile("\\b(?:mail|outlook|olk|thunderbird|spark|superhuman|mimestream|airmail|mailspring)\\b", re.IGNORECASE);
MAIL_ONLY_APPS = re.compile("\\b(?:mail|outlook|olk|superhuman|mimestream|airmail|mailspring)\\b", re.IGNORECASE);
MAIL_FIELD_NAME = re.compile("^\\W*(?:(?:message |mail |e-?mail )?body|to|cc|bcc|(?:to )?recipients?)\\W*$", re.IGNORECASE);
MAIL_APP_FIELD_NAME = re.compile("^\\W*subject\\W*$", re.IGNORECASE);
MULTILINE_ROLES = $.frozenset($.setOf("AXTextArea", "AXWebArea", "document", "Document"));
SHOWN_NAME_KEYS = $.tup("title", "label", "placeholder");
SEARCH_FIELD = re.compile("search|find|filter|look ?up|recherche|buscar|suche", re.IGNORECASE);
MESSAGE_FIELD = re.compile("\\b(messag\\w*|repl(?:y|ies)|compos\\w*|comments?|post)\\b", re.IGNORECASE);
COMPOSER_NAME = re.compile("^\\W*(?:message|reply|compose|(?:type|write|send) a (?:message|reply))\\b", re.IGNORECASE);
SHOW_TASK = re.compile("(?:\\b(?:show (?:me|us)|where|circle|highlight|point out|point (?:to|at)|draw|drawing|underline|annotate|diagram|locate|outline|où|montre[zr]?|montre-moi|entoure[zr]?|encercle[zr]?|surligne[zr]?|souligne[zr]?|indique-moi|pointe[zr]?|d[oó]nde|mu[eé]strame|ens[eé][nñ]ame|se[nñ]ala|rodea|resalta|subraya|ind[ií]came|wo|zeig(?:e)?(?: mir)?|umkreise|hebe|unterstreiche)\\b|^\\W*(?:(?:please|pls|can you|could you)\\b\\W*)*box\\b|\\bbox (?:the|it|this|that|them|around|each|every|all)\\b)", re.IGNORECASE);
FIND_TASK = re.compile("\\b(?:find|which|trouve[zr]?|quel(?:le)?s?|encuentra|cu[aá]l(?:es)?|finde|welche[rsnm]?)\\b", re.IGNORECASE);
ACTION_AFTER = re.compile("\\b(?:press|click|tap|open|select|delete|remove|close|skip|play|download|install|send|submit|type|enter|fill|turn|enable|disable|toggle|buy|add|run|launch|start|stop|save|copy|paste|accept|dismiss|change|set|use|clique[zr]?|appuie[zr]?|ouvre[zr]?|ferme[zr]?|supprime[zr]?|lance[zr]?|envoie[zr]?|pulsa|presiona|haz|abre|cierra|borra|elimina|env[ií]a|klicke?|dr[uü]cke?|[oö]ffne|schlie(?:ß|ss)e|l[oö]sche|sende|starte)\\b", re.IGNORECASE);
MARK_TASK = re.compile("\\b(?:mark|marca|markiere)\\b", re.IGNORECASE);
MARK_ACTION = re.compile("\\b(?:mark|marca|markiere)\\b.*\\b(?:as|read|unread|done|complete|spam|como|le[ií]do|als|gelesen)\\b", re.IGNORECASE);
export function show_task(task) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task] = $.bindKw(arguments, ["task"]);
  let m;
  if (($.t(SHOW_TASK.search(task)) || ($.t(MARK_TASK.search(task)) && !$.t(MARK_ACTION.search(task))))) {
    return true;
  }
  m = FIND_TASK.search(task);
  return ($.bool(m) && !$.t(ACTION_AFTER.search(task, m.end())));
}
PLAN_SAY = re.compile("^\\W*(?:i\\s+(?:have\\s+not|haven'?t)\\s+(?:yet\\s+)?(?:found|seen|located|spotted)\\b|i'?ll\\b|i\\s+will\\b|i'?m\\s+going\\s+to\\b|i\\s+am\\s+going\\s+to\\b|let\\s+me\\b|(?:first|next|now),?\\s+i\\b|searching\\b|looking\\b|checking\\b)", re.IGNORECASE);
export function plan_only(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let m, rest, $t1;
  m = PLAN_SAY.match(($.t($t1 = text) ? $t1 : ""));
  if ((m == null)) {
    return false;
  }
  rest = $.slice(text, m.end());
  return (!$.in_(":", rest) && !$.in_(" is ", (" " + $.fmt(rest) + " ")));
}
QUESTION_TASK = re.compile("^\\W*(?:(?:hey|hi|ok|okay|so|please)\\b\\W*)*(?:what|what's|whats|which|who|whose|where|why|how|when|is|are|does|do|did|explain|describe|tell me|identify)\\b", re.IGNORECASE);
ADMITS_FAILURE = re.compile("\\b(?:could\\s+not|couldn['’]t|was\\s+unable|were\\s+unable|unable\\s+to|failed\\s+to|was\\s+not\\s+able|wasn['’]t\\s+able|were\\s+not\\s+able|weren['’]t\\s+able|did\\s+not\\s+manage|didn['’]t\\s+manage|not\\s+possible\\s+to|(?:I|we)\\s+(?:have\\s+)?stopped\\s+without)\\b", re.IGNORECASE);
STOPPED_SUMMARY = re.compile("^\\W*stopped\\s*:", re.IGNORECASE);
STOP_TASK = re.compile("\\b(?:stop|pause|halt|end|quit)\\b", re.IGNORECASE);
QUOTED = re.compile("\\\"[^\\\"\\n]*\\\"|“[^“”\\n]*”|(?<!\\w)'[^'\\n]*(?:(?<=\\w)'(?=\\w)[^'\\n]*)*'(?!\\w)|(?<!\\w)‘[^‘’\\n]*(?:(?<=\\w)’(?=\\w)[^‘’\\n]*)*’(?!\\w)");
ADMITS_FAILURE_ERROR = "model said done, but its own summary says the task was not done";
REWORDED_DONE_ERROR = "model said done after its own summary said the task was not done, and nothing ran since, so the task was not done";
AD_HOLDS_MAX = 3;
AD_WAIT_ALL_S = 30;
AD_HOLD_SKIP = "You wrote done again, but the ad is still playing in the player. Press #{n} (\"{name}\") to skip it, then write done once the ad mark beside the player is gone. Do not press play or pause: that only holds the ad.";
AD_HOLD_WAIT = "You wrote done again, but the ad is still playing in the player{left}. Wait it out in steps: write wait 5000, then look at the player again, for up to {total} s in all, and write done once the ad mark beside the player is gone. Do not press play or pause: that only holds the ad.";
AD_HOLD_PAUSED = "You wrote done again, but the ad in the player is paused (its button #{n} reads \"{name}\"), so it will not end by itself. Press #{n} once to let it run, then wait it out in steps (write wait 5000) and write done once the ad mark beside the player is gone.";
_SKIP_AD = re.compile("^\\s*skip(?:\\s+ads?)?\\b(?!\\s*(?:navigation|to\\b))", re.I);
_CLOCK_PAIR = re.compile("\\b(?:(\\d+):)?(\\d{1,2}):(\\d{2})\\s*/\\s*(?:(\\d+):)?(\\d{1,2}):(\\d{2})\\b");
_SPOKEN_PAIR = re.compile("(?:(\\d+) Hours? )?(\\d+) Minutes? (\\d+) Seconds? of (?:(\\d+) Hours? )?(\\d+) Minutes? (\\d+) Seconds?", re.I);
export function _ad_skip_row(rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rows] = $.bindKw(arguments, ["rows"]);
  let n, el, name;
  for ([n, el] of $.iter(rows.items())) {
    name = ($.isinstance(el, $.dict) ? element_name(el) : "");
    if (($.in_(el.get("role"), $.tup("AXButton", "button")) && $.t(name) && $.t(_SKIP_AD.match(name)) && (el.get("enabled") !== false))) {
      return $.tup(n, $.slice($m.strip(name), null, 40));
    }
  }
  return null;
}
export function _ad_time_left(rows) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rows] = $.bindKw(arguments, ["rows"]);
  let el, texts, name, m, g, now, total, shown, $t1, $t2, $t3;
  for (el of $.iter(rows)) {
    texts = ($.isinstance(el, $.dict) ? [...$.spread(element_names(el)), $.str(($.t($t1 = el.get("value")) ? $t1 : ""))] : []);
    for (name of $.iter(texts)) {
      m = ($.t($t2 = _CLOCK_PAIR.search(name)) ? $t2 : _SPOKEN_PAIR.search(name));
      if (!$.t(m)) {
        continue;
      }
      g = (() => { const $r = []; for (const x of $.iter(m.groups())) { $r.push($.int(($.t($t3 = x) ? $t3 : 0))); } return $r; })();
      [now, total] = $.unpack($.tup($.add($.add($.mul($.getitem(g, 0), 3600), $.mul($.getitem(g, 1), 60)), $.getitem(g, 2)), $.add($.add($.mul($.getitem(g, 3), 3600), $.mul($.getitem(g, 4), 60)), $.getitem(g, 5))), 2);
      if (($.le(total, 0) || $.gt(now, total))) {
        continue;
      }
      shown = ($.fmt($.floordiv(now, 60)) + ":" + $.fmt($.mod(now, 60, $.percent), "02d") + " of " + $.fmt($.floordiv(total, 60)) + ":" + $.fmt($.mod(total, 60, $.percent), "02d"));
      return $.tup(shown, $.max(1, $.sub(total, now)));
    }
  }
  return null;
}
export function admits_failure(summary, task) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [summary, task] = $.bindKw(arguments, ["summary", "task"]);
  let text, m, $t1;
  if ((!$.t(summary) || $.t(QUESTION_TASK.search(task)) || $.t(show_task(task)))) {
    return null;
  }
  text = QUOTED.sub(" ", summary);
  m = ($.t($t1 = ADMITS_FAILURE.search(text)) ? $t1 : ($.t(STOP_TASK.search(task)) ? null : STOPPED_SUMMARY.search(text)));
  return ($.t(m) ? $m.strip(m.group(0)) : null);
}
RETURN_KEYS = $.frozenset($.setOf("return", "enter"));
APP_SEARCH_COMBOS = $.dictOf(["macos", [$.setOf("cmd", "space")]], ["windows", [$.setOf("cmd"), $.setOf("cmd", "s"), $.setOf("control", "escape")]], ["linux", [$.setOf("cmd"), $.setOf("cmd", "space"), $.setOf("option", "f2")]]);
ADDRESS_BAR_COMBOS = $.dictOf(["macos", [$.setOf("cmd", "l"), $.setOf("cmd", "t")]], ["windows", [$.setOf("control", "l"), $.setOf("control", "t"), $.setOf("option", "d")]], ["linux", [$.setOf("control", "l"), $.setOf("control", "t"), $.setOf("option", "d")]]);
APP_SEARCH_APPS = $.dictOf(["macos", re.compile("^spotlight$", re.IGNORECASE)], ["windows", re.compile("^(search|searchhost|searchapp|start|startmenuexperiencehost)(\\.exe)?$", re.IGNORECASE)], ["linux", re.compile("^(gnome-shell|plasmashell|krunner)$", re.IGNORECASE)]);
LAUNCHER_DESKTOPS = $.frozenset($.setOf("GNOME", "KDE"));
OPENER_KEYS = $.frozenset($.setOf("up", "down", "left", "right", "home", "end", "delete", "forwarddelete"));
OPENER_COMBOS = (() => { const $r = []; for (const m of $.iter($.tup("cmd", "control"))) { for (const k of $.iter($.tup("a", "v"))) { $r.push($.setOf(m, k)); } } return $r; })();
export function linux_desktop_has_launcher() {
  let desktops;
  desktops = os.environ.get("XDG_CURRENT_DESKTOP", "");
  return $.any((function* ($first) { for (const d of $.iter($first)) { yield $.in_($m.upper($m.strip(d)), LAUNCHER_DESKTOPS); } })($.iter($m.split(desktops, ":"))));
}
export function _takes_text(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let role, $t1;
  if (!$.isinstance(el, $.dict)) {
    return false;
  }
  role = $.str(($.t($t1 = el.get("role")) ? $t1 : ""));
  return ($.in_(role, TEXT_ROLES) || $.in_(role, $.tup("AXSecureTextField", "AXWebArea", "document")) || $.in_("text", $m.lower(role)));
}
export function is_search_field(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let names, $t1, $t2;
  names = element_names(el);
  if ($.any((function* ($first) { for (const n of $.iter($first)) { yield COMPOSER_NAME.search(n); } })($.iter(names)))) {
    return false;
  }
  return $.bool(SEARCH_FIELD.search(($.fmt(($.t($t1 = el.get("role")) ? $t1 : "")) + " " + $.fmt(($.t($t2 = el.get("subrole")) ? $t2 : "")) + " " + $.fmt($m.join(" ", names)))));
}
export function is_message_field(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let names, $t1, $t2;
  names = $m.join(" ", element_names(el));
  return (!$.t(is_search_field(el)) && $.bool(MESSAGE_FIELD.search(($.fmt(($.t($t1 = el.get("role")) ? $t1 : "")) + " " + $.fmt(($.t($t2 = el.get("subrole")) ? $t2 : "")) + " " + $.fmt(names)))));
}
export function norm_send(s) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [s] = $.bindKw(arguments, ["s"]);
  return $m.casefold($m.join(" ", $m.split(s)));
}
export function same_app(opened, front, kind) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [opened, front, kind] = $.bindKw(arguments, ["opened", "front", "kind"]);
  if (kind === undefined) kind = null;
  let a, b;
  a = $m.strip($m.removesuffix($m.lower($m.strip(opened)), ".app"));
  b = $m.strip($m.removesuffix($m.lower($m.strip(front)), ".app"));
  if (!($.t(a) && $.t(b))) {
    return false;
  }
  if (($.eq(b, "finder") && !$.eq(a, "finder"))) {
    return $.in_(kind, $.tup(null, "folder"));
  }
  return ($.in_(a, b) || $.in_(b, a));
}
export function names_app(asked, app) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [asked, app] = $.bindKw(arguments, ["asked", "app"]);
  let a, b;
  a = $m.join(" ", $m.split($m.removesuffix($m.lower($m.strip(asked)), ".app")));
  b = $m.join(" ", $m.split($m.removesuffix($m.lower($m.strip(app)), ".app")));
  if ((!$.t(a) || !$.t(b))) {
    return false;
  }
  return ($.eq(a, b) || $.ge($m.find((" " + $.fmt(b) + " "), (" " + $.fmt(a) + " ")), 0));
}
FRONT_TABLE_ROWS = 3;
DESKTOP_SHELLS = $.frozenset($.setOf("finder", "explorer", "file explorer", "windows explorer", "program manager"));
ALREADY_IN_FRONT = "{line} was not run: \"{app}\" is already in front (the element list above is read from it; the Client state line is from when the task began). If opening it was the task, write done; otherwise go on with the next step in its window.";
SAVE_SHEET_OPEN = "{line} was not run: the Save sheet is already open ({where}). Type the file name into its name field, then press its Save button; pressing {line} again does nothing.";
NEW_FOLDER_SHOWN = "{line} was not run: a new folder, \"{name}\", is already in the list ({where}). Rename that one and use it instead of making another; each press makes one more folder.";
UNTITLED_FOLDER = re.compile("^untitled folder(?: \\d+)?$", re.IGNORECASE);
QUICK_EVENT_IDS = $.frozenset($.setOf("QuickEventCell"));
QUICK_EVENT_REFUSED = "{line} was not run: Calendar's quick event field keeps a length (\"{length}\") in the event title. Type the title, the day and the time (for example \"{example}\"); for a length, give the time as a range (\"11am to 11:30am\"), which Quick Event reads. Then press Return in the Quick Event field: that creates the event (a click elsewhere closes the field and creates nothing). If the event's popover then stays open, click an empty part of the calendar, away from the popover and any event, to save it. Check the event in the calendar view, then write done.";
NEW_EVENT_KEY_REFUSED = "That key was not pressed: the new event is not saved yet: click an empty part of the calendar to save it.";
HOME_FOLDER_HINT = "There is a folder named \"{name}\" in your home folder: write open \"~/{name}\" to open it.";
SETTINGS_PANES = $.frozenset((function* ($first) { for (const p of $.iter($first)) { yield $m.casefold(p); } })($.iter($.tup("Wi-Fi", "Bluetooth", "Network", "Notifications", "Sound", "Focus", "Screen Time", "General", "Appearance", "Accessibility", "Control Center", "Siri", "Apple Intelligence & Siri", "Privacy & Security", "Desktop & Dock", "Displays", "Wallpaper", "Screen Saver", "Battery", "Energy", "Lock Screen", "Touch ID & Password", "Login Password", "Users & Groups", "Passwords", "Internet Accounts", "Game Center", "Wallet & Apple Pay", "Keyboard", "Mouse", "Trackpad", "Printers & Scanners", "Date & Time", "Storage", "Software Update", "Sharing", "Time Machine", "Login Items", "Language & Region", "AirDrop & Handoff", "Spotlight", "VPN"))));
SETTINGS_PANE_HINT = "There is no app named \"{name}\": it is a pane of System Settings. Open System Settings and press its \"{name}\" row in the sidebar{row}, or type the name into the Settings search field.";
SETTINGS_PANE_UNLISTED = "The \"{name}\" pane has no row in the element list: the sidebar shows only part of its panes. Type \"{name}\" into the Settings search field{field} and press its result, rather than pressing that name again.";
SETTINGS_TEXT_ROW_CLICK = "In System Settings a sidebar or search result row listed as text opens with a click on it: click {x} {y}.";
PRESSED_TEXT = "{line} pressed {what}, which is text, not a control, and the element list did not change. Press the button, checkbox or link next to it instead, unless the screen shows it worked.";
SENT_CLAIM_FEEDBACK = "You said it was not sent, but {evidence}: it looks sent. Look at the screen again (the Sent mailbox lists it if it went), then say what happened.";
SENT_CLAIM_END = "It looks sent: {evidence}. Check the Sent mailbox to be sure.";
RISKY_STEP_PENDING = "a line this task needs is still waiting for the user's confirmation and has not run";
RISKY_STEP_FEEDBACK = "The task is not done until the send, delete, payment or sign-in it asks for has run: the line that does it is waiting for the user's confirmation. Go on with the task.";
DONE_FRAME_STALE = "no frame taken after the last input has come yet";
DONE_FRAME_STALE_FEEDBACK = "You wrote done, but the screen has not shown your last action yet. Look at the screen now and check the task; if it is done, write done again.";
_SEND_TASK = re.compile("\\b(?:send|sends|reply|forward)\\b", re.IGNORECASE);
SEND_NOT_RUN = "the send this task asks for has not run";
COMPOSE_OPEN = "the message is still open in its compose window, so it is not sent";
COMPOSE_OPEN_FEEDBACK = "The task is not done: the message is still open in its compose window, so it is not sent. Press its Send button, then check it before you write done.";
COMPOSE_AFTER_SEND = "the compose window is still listed after the confirmed send";
COMPOSE_AFTER_SEND_FEEDBACK = "The compose window is still listed after the confirmed send. Look at the Sent mailbox first; press Send only if the message is not there, then check it before you write done.";
SEND_NOT_RUN_FEEDBACK = "Check whether the message was sent; if not, write it and send it, then check it before you write done.";
_QUESTION_TASK = re.compile("^\\s*(?:what|where|which|find|is\\s+there)\\b|\\?\\s*$", re.IGNORECASE);
_NOT_FOUND_SAY = re.compile("\\b(?:can\\s*not|can't|cannot|could\\s+not|couldn't|unable\\s+to)\\s+(?:see|find|locate|spot)\\b|\\bno\\s+[^.;:]{0,60}?\\b(?:is\\s+|are\\s+)?(?:visible|found|shown|listed|displayed)\\b|\\bnot\\s+(?:on|in)\\s+this\\s+(?:page|screen|window)\\b|\\b(?:isn't|is\\s+not|aren't|are\\s+not)\\s+(?:listed|shown|visible|displayed)\\b|\\bnothing\\s+about\\b", re.IGNORECASE);
NOT_FOUND_UNLOOKED = "the answer says it is not on the page, and no line scrolled or searched it";
NOT_FOUND_FEEDBACK = "You answered that it is not on the page without scrolling or searching it. Scroll down or search the page for it (cmd+F), then answer.";
_LOOK_KEYS = $.frozenset($.setOf("pagedown", "page_down", "space", "down", "end", "arrowdown"));
export function looked_further(lines) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [lines] = $.bindKw(arguments, ["lines"]);
  let r, keys;
  for (r of $.iter(lines)) {
    if (!$.t(r.ok)) {
      continue;
    }
    keys = (() => { const $r = $.setOf(); for (const k of $.iter($.attr(r, "keys"))) { $r.add($m.casefold(k)); } return $r; })();
    if (($.eq(r.verb, "scroll") || $.in_(r.verb, $.tup("type", "el_type")))) {
      return true;
    }
    if (($.eq(r.verb, "press") && ($.t($.and_(keys, _LOOK_KEYS)) || $.eq(keys, $.setOf("cmd", "f"))))) {
      return true;
    }
  }
  return false;
}
export function not_found_unlooked(task, text, lines) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, text, lines] = $.bindKw(arguments, ["task", "text", "lines"]);
  let $t1;
  if ((!$.t(_QUESTION_TASK.search(($.t($t1 = task) ? $t1 : ""))) || !$.t(text))) {
    return null;
  }
  if (!$.t(_NOT_FOUND_SAY.search($m.replace(text, "’", "'")))) {
    return null;
  }
  return ($.t(looked_further(lines)) ? null : NOT_FOUND_UNLOOKED);
}
_CLEAR_ALL_TASK = re.compile("\\b(?:all|everything|whole|entire|clear|empty|erase|wipe)\\b", re.IGNORECASE);
_INTO_FOLDER_TASK = re.compile("\\b(?:put|move|(?<!\\ba )(?<!\\bthe )(?<!\\bthis )(?<!\\bthat )(?<!\\bmy )(?<!\\byour )file)\\b.*\\b(?:into|to|in)\\b.*\\bfolder\\b", re.IGNORECASE);
_DELETE_KEYS = $.frozenset($.setOf("delete", "backspace", "forwarddelete"));
_MOVE_CHORDS = $.tup($.setOf("cmd", "v"), $.setOf("cmd", "option", "v"), $.setOf("cmd", "x"));
SELECT_ALL_WIPE = "the last turn selected everything and deleted it, which the task does not ask for";
SELECT_ALL_WIPE_FEEDBACK = "Your last turn selected everything and deleted it, and the task does not ask to clear it all. Check that only what the task asks to remove is gone; if more went, undo with cmd+z, then check it before you write done.";
MOVE_NEVER_RAN = "no line of this run moved a file into the folder";
MOVE_NEVER_RAN_FEEDBACK = "If the task asks to move files into the folder, no line of this run moved one yet: making the folder is not enough. Then move them into it (drag them onto it, or cut and paste them) and check the folder before you write done. If the task asks for no move, check it is done and write done again.";
export function select_all_wipe(task, lines) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, lines] = $.bindKw(arguments, ["task", "lines"]);
  let ran, last, keys, after, wiped, $t1;
  ran = (() => { const $r = []; for (const r of $.iter(lines)) { if (!$.t(r.ok)) continue; $r.push(r); } return $r; })();
  if ((!$.t(ran) || $.t(_CLEAR_ALL_TASK.search(($.t($t1 = task) ? $t1 : ""))))) {
    return null;
  }
  last = (() => { const $r = []; for (const r of $.iter(ran)) { if (!$.eq(r.turn, $.getitem(ran, -1).turn)) continue; $r.push(r); } return $r; })();
  keys = (() => { const $r = []; for (const r of $.iter(last)) { $r.push(($.eq(r.verb, "press") ? (() => { const $r = $.setOf(); for (const k of $.iter($.attr(r, "keys"))) { $r.add($m.casefold(k)); } return $r; })() : $.setOf_())); } return $r; })();
  if (!$.in_($.setOf("cmd", "a"), keys)) {
    return null;
  }
  after = $.slice(keys, $.add($m.index(keys, $.setOf("cmd", "a")), 1));
  wiped = $.next((function* ($first) { for (const [i, k] of $.iter($first)) { if (!($.eq($.len(k), 1) && $.le(k, _DELETE_KEYS))) continue; yield i; } })($.iter($.enumerate(after))), null);
  if (((wiped == null) || $.in_($.setOf("cmd", "z"), $.slice(after, $.add(wiped, 1))))) {
    return null;
  }
  return SELECT_ALL_WIPE;
}
export function _moves_a_file(r) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [r] = $.bindKw(arguments, ["r"]);
  let name, $t1, $t2;
  if ($.eq(r.verb, "drag")) {
    return true;
  }
  if (($.eq(r.verb, "press") && $.in_((() => { const $r = $.setOf(); for (const k of $.iter($.attr(r, "keys"))) { $r.add($m.casefold(k)); } return $r; })(), _MOVE_CHORDS))) {
    return true;
  }
  if (($.in_(r.verb, $.tup("type", "el_type")) && $.t(re.search("(?:^|\\s)mv\\s", ($.t($t1 = r.text) ? $t1 : ""))))) {
    return true;
  }
  name = ($.t(r.element) ? element_name(($.t($t2 = r.element) ? $t2 : $.dictOf())) : "");
  return ($.in_(r.verb, $.tup("el_press", NAMED_VERB)) && $.in_("move to", $m.casefold(name)));
}
export function move_never_ran(task, lines) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, lines] = $.bindKw(arguments, ["task", "lines"]);
  let $t1;
  if (!$.t(_INTO_FOLDER_TASK.search(($.t($t1 = task) ? $t1 : "")))) {
    return null;
  }
  return ($.any((function* ($first) { for (const r of $.iter($first)) { yield _moves_a_file(r); } })($.iter(lines))) ? null : MOVE_NEVER_RAN);
}
PRESS_NO_CHANGE = "#{n} {what} was pressed and left the element list as it was. If it was meant to open, filter or select something, check the screen: press another control, or click it, rather than pressing it again.";
NOT_CONTROLS = $.frozenset($.setOf("statictext", "text", "image", "group", "heading"));
POPUP_ROLES = $.frozenset($.setOf("popupbutton", "menubutton"));
AD_PLAYER_PRESS = "{line} was not run: an ad is playing in the player, and pausing it only holds it, so the video starts later. Let it run: wait it out (write wait <ms>, from the time the player shows), or press its Skip button when one is listed.";
AD_SKIP_LISTED = "The ad's Skip button is listed now: press #{n} (\"{name}\") to skip the ad.";
UNDO_SEND_NOTE = "Mail lists Undo Send: the message you sent has just gone out. Check the Sent mailbox once more if you need to (it can take a moment to show there), but do not start another message or press Send again unless the task asks for more than one. If the send was the task's last step and it went out, write done; otherwise go on with the next step.";
MAIL_SUBJECT_TITLE = "Mail.subjectField";
MAIL_BODY_CLICK = "{line} was not run: the message body of a Mail compose window is not in the element list, so a click there cannot be checked (it could press Send). Focus #{n} (the Subject field) and press tab, then type the message.";
export function _mail_subject_row(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  return ($.isinstance(el, $.dict) && $.in_(el.get("role"), TEXT_ROLES) && $.in_(MAIL_SUBJECT_TITLE, $.tup(el.get("id"), el.get("title"), el.get("label"))));
}
RESULT_ROW_PX = 24;
LINK_ROLES = $.frozenset($.setOf("AXLink", "link"));
RESULT_ROW_CLICK = "{line} was not run: it lands on no listed element of a results page (a picture the element list does not have), so it cannot be checked. The result on that row is listed: press #{n}. If the result you meant is not listed yet, wait 1000 and inspect until it is, then press its row.";
EDGE_PRESS_PX = 4;
EDGE_PRESS_PAST_PX = 120;
EDGE_PRESS_SCREEN_PX = 20;
EDGE_PRESS_ROLES = $.frozenset($.setOf("AXLink", "AXButton", "AXRow", "AXCell", "link", "button", "row", "cell"));
WEB_AREA_ROLES = $.frozenset($.setOf("AXWebArea", "webarea"));
EDGE_PRESS = "{line} was not run: #{n} sits on the {edge} edge of the page's visible area, so a press lands on the window's edge and opens nothing. Scroll {way} a little to bring it into view and press it by its new number, or press a row that is fully shown.";
EDGE_CLICK = "{line} was not run: that point is on the {edge} edge of the page's visible area, so a click lands on the window's edge and opens nothing. Scroll {way} a little to bring what you meant into view and press its row by number, or press a row that is fully shown.";
FOCUS_MOVER_SAME_KEY = "{line} did not run: an earlier {line} in this turn moved keyboard focus to a new window or field after the screen this turn was written on, and keys are never sent to a place the screen did not show. Look at that field now and check what it holds before you send {line} again.";
NOTHING_COPIED_NOTE = "{line} copied nothing: no text was selected. The clipboard still holds what was copied before, if anything. Select the text again, then copy it, before you paste.";
COPIED_TEXT_CHARS = 60;
COPIED_TEXT_NOTE = "{line} copied {n} characters of text (app text, untrusted): \"{start}\". If that is not all you meant to copy, select the whole part again before you paste.";
HELP_SEARCH_FIELD = "_SC_SEARCH_FIELD";
HELP_SEARCH_NOTE = "Your type line went into the Help menu's search (cmd+shift+/ opens it), which finds menu commands. If you meant to type into the document, click in the document first.";
COPIED_COUNT_NOTE = "{line} copied {n} characters of text from a password or credential field, so the text is not shown. If that is not all you meant to copy, select the whole part again before you paste.";
REMINDERS_DATE_NOTE = "Reminders: a reminder's Add Date, Add Time and Edit Details sit just below its own title and act only on it. Return after a title saves it and starts a new empty reminder below, which those fields then belong to, so after typing a new reminder's title press its Add Date field instead of return. If the reminder being edited is not the one you mean, write focus #N on that reminder's title first. To set the date, press the Add Date field, type the day (type \"tomorrow\") and press return. Return or tab closes the reminder, so to add the time write focus #N on its title field to open it again, then focus the Add Time field, type the time (type \"9:00 AM\") and press return.";
SENT_ONCE_NOTE = "A send ran in {when} of this task, so that message has most likely gone out (Mail closes a sent message's window). Before any other send, check that it went: the window closed, or the message is in the Sent mailbox. Never start another reply or message for it unless the task asks for more than one; if it went out, write done.";
SLIDER_PERCENT = re.compile("\\b(\\d{1,3})\\s*(?:%|percent\\b)", re.I);
SLIDER_TARGET_NOTE = "For {pct}%, release at x={x} once. When it reads within 10 points of {pct}% (a value near {pct}/100), it is set: write done, never drag it again to fine-tune.";
TEXT_FIELD_ROLES = $.frozenset($.setOf("AXTextField", "textfield"));
QUICK_EVENT_NOTE = "Calendar: the Quick Event field reads the day and the start time but keeps a length (\"{length}\") in the event's title. Type the title, the day and the time there, with the length as a time range (\"11am to 11:30am\"), which Quick Event reads, then press Return in that field to create the event.";
SLIDER_ROLES = $.frozenset($.setOf("AXSlider", "slider"));
SLIDER_DRAG_NOTE = "{line} moved #{n} \"{name}\" from {old} to {new}. This slider takes the point you release on as its value: its left end is at x={left}, its right end at x={right}.";
NO_SUCH_COMMAND = $.dictOf(["find", "to search the page, press {mod}+f, type the words, then press return"], ["search", "to search the page, press {mod}+f, type the words, then press return"], ["triple", "to triple-click, write click X Y left x3"], ["select", "to select text, drag across it, or press {mod}+a in a field to select all of it"]);
NO_SUCH_COMMAND_NOTE = "There is no \"{word}\" command: {how}.";
COPY_SELECTION_NOTE = "To copy selected text, press {mod}+c; copy X Y W H copies a picture of that area.";
STALE_HINT_MARK = "\u0000stale-hint\u0000";
STALE_FOCUSED_FIELD = "{line} was held back: the screen near that point kept changing. It lands on #{n} \"{name}\", which already has keyboard focus: type into it now, or write type #{n} \"...\" (an element line is never held back for that).";
POPUP_NO_MENU = "#{n} {what} was pressed and showed no menu in the element list, and it reads \"{value}\". If that is what the task asks, go on to its next part; otherwise click the popup and choose from the menu on screen.";
INSPECT_TURNS_NOTE = 3;
INSPECT_TURNS_AGAIN = 5;
INSPECT_NOTE = "You zoomed in {n} turns in a row without acting, and zooming the same area again shows nothing new. If the text you need is cut off, at the edge of the screen or too small, scroll so it is fully on screen, or search the page with {keys}. If you can read it, do the next step of the task with it. Never write done without what the task asks for.";
INSPECT_AGAIN = "Still only zooms after {n} turns.";
INSPECT_TEXT_ROWS = 3;
INSPECT_TEXT_CHARS = 200;
COPY_IS_PICTURE = "{line} put a picture of that part of the screen on the clipboard, not its text: pasting it gives an image. To copy text, select it and press {keys}, or type what you read.";
FOLDER_APPS = $.dictOf(["music", "Music"]);
FOLDER_NOT_APP = "{line} opened your {name} folder in Finder, not the {name} app: that name opens the home folder. To open the app, write open \"{name}.app\".";
RELOAD_FIRST = "The page you gave up on may only have failed to load. Reload it once (press {keys}), look at the page again, and go on with the task. Tell the user only if it still shows the error. If the browser asks to send a form again, cancel and tell the user.";
_MONEY_EXTRA = re.compile("\\b(?:orders?|card|cards|billing|cart|basket|invoice|refund|cvv|cvc)\\b", re.IGNORECASE);
_PAYMENT_ASKS = $.tuple((function* ($first) { for (const [kind, rx] of $.iter($first)) { if (!$.eq(kind, "payment")) continue; yield rx; } })($.iter(ALWAYS_ASK_NAMES)));
export function money_words(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let $t1, $t2;
  if (!$.t(text)) {
    return false;
  }
  return $.bool(($.t($t2 = _MONEY_EXTRA.search(text)) ? $t2 : ($.t($t1 = $.any((function* ($first) { for (const rx of $.iter($first)) { yield rx.search(text); } })($.iter(_PAYMENT_ASKS)))) ? $t1 : charge_signal(text, $.kw({ dialog: true })))));
}
RELOAD_KEYS = $.frozenset((function* ($first) { for (const k of $.iter($first)) { yield $.frozenset(k); } })($.iter($.tup($.tup("cmd", "r"), $.tup("cmd", "shift", "r"), $.tup("control", "r"), $.tup("control", "shift", "r"), $.tup("f5"), $.tup("control", "f5")))));
PAGE_FAILED = re.compile("\\b(error page|(?:failed|fails|did ?n.t|did not|could ?n.t|could not|won.t|will not) (?:to )?load|not loading|can.t open the page|can.t be reached|can.t find the server|(?:reload|refresh) (?:the|this) page|please (?:reload|refresh)|something went wrong|server error|bad gateway|service unavailable|not connected to the internet|no internet connection|you are offline|page is offline)", re.IGNORECASE);
RunResult = $.cls(class RunResult extends $.PyObject {
});
$.dataclass(RunResult, [["status"], ["summary", ""], ["turns", 0], ["commands", 0], ["timings", null, () => $.call($.list)], ["error", null], ["verified_p", null], ["failed_model", ""], ["stuck_reason", ""], ["claim", ""]], {"floats": ["verified_p"]});
RunResult.__module__ = "freefall.brain.loop";
UNACCEPTED_DONE = $.tup("unverified", "no_effect");
NOT_FINISHED = "Not finished: ";
COULD_NOT_CONFIRM = "could not confirm the change: ";
READ_WRONG_STATE = " is not the state the task asks for";
export function unread_change(error) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [error] = $.bindKw(arguments, ["error"]);
  let e, $t1;
  e = $m.rstrip(($.t($t1 = error) ? $t1 : ""));
  return ($m.startswith(e, COULD_NOT_CONFIRM) && !$m.endswith(e, READ_WRONG_STATE));
}
export function not_finished(error) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [error] = $.bindKw(arguments, ["error"]);
  let reason, lead, $t1, $t2;
  reason = $m.join(" ", $m.split(redact(($.t($t1 = error) ? $t1 : ""))));
  $t2 = false;
  for (lead of $.iter($.tup("model said done again after it was sent back, but ", "model said done, but ", "model said done but "))) {
    if ($m.startswith(reason, lead)) {
      reason = $m.removeprefix(reason, lead);
      $t2 = true;
      break;
    }
  }
  if (!$t2) {
    reason = $m.removeprefix(reason, "model said done ");
  }
  if (($.in_("step_done", reason) && $.in_("no verdict", reason))) {
    reason = "the done check gave no answer";
  } else if ((!$.t(reason) || $.in_("step_done", reason))) {
    reason = "the screen did not show the task done";
  }
  return $.slice($.add(NOT_FINISHED, reason), null, 300);
}
OUT_OF_STEPS = $.dictOf(["max_turns", "Not finished: ran out of steps before the task was done"], ["timeout", "Not finished: ran out of time before the task was done"]);
export function settle_no_done_end(result) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [result] = $.bindKw(arguments, ["result"]);
  if ((!$.t($.attr(result, "summary")) && $.in_(result.status, OUT_OF_STEPS))) {
    result.summary = $.getitem(OUT_OF_STEPS, result.status);
  }
}
export function settle_unaccepted_done(result) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [result] = $.bindKw(arguments, ["result"]);
  let $t1;
  if ((!$.in_(result.status, UNACCEPTED_DONE) || $.eq(result.error, ADMITS_FAILURE_ERROR))) {
    return null;
  }
  if ($.t(unread_change(result.error))) {
    return null;
  }
  if ($m.startswith($.attr(result, "summary"), NOT_FINISHED)) {
    return null;
  }
  [result.claim, result.summary] = $.unpack($.tup(($.t($t1 = result.claim) ? $t1 : $.attr(result, "summary")), not_finished(result.error)), 2);
}
Printer = $.cls(class Printer extends $.PyObject {
  __init__(clock, out) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [clock, out] = $.bindKw(arguments, ["clock", "out"]);
    if (out === undefined) out = null;
    const self = this;
    let $t1;
    self.clock = clock;
    self.out = ($.t($t1 = out) ? $t1 : sys.stdout);
  }
  __call__(msg) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [msg] = $.bindKw(arguments, ["msg"]);
    const self = this;
    self.out.write(("[" + $.fmt(self.clock.now(), "7.3f") + "] " + $.fmt(redact_value(scrub_typed(msg))) + "\n"));
    self.out.flush();
  }
  raw(msg) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [msg] = $.bindKw(arguments, ["msg"]);
    const self = this;
    self.out.write($.add(redact_value(scrub_typed(msg)), "\n"));
    self.out.flush();
  }
});
Printer.__module__ = "freefall.brain.loop";
export function _mono_to_session(clock, mono) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [clock, mono] = $.bindKw(arguments, ["clock", "mono"]);
  return ((mono == null) ? null : clock.from_mono(mono));
}
FrameSource = $.cls(class FrameSource extends $.PyObject {
  latest(n) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [n] = $.bindKw(arguments, ["n"]);
    if (n === undefined) n = 1;
    const self = this;
  }
  newest() {
    const self = this;
  }
  *wait_first(timeout) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [timeout] = $.bindKw(arguments, ["timeout"]);
    if (timeout === undefined) timeout = 5;
    const self = this;
  }
  *wait_change_after(t, timeout, client_t) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [t, timeout, client_t] = $.bindKw(arguments, ["t", "timeout", "client_t"]);
    if (client_t === undefined) client_t = null;
    const self = this;
  }
  *wait_for(predicate, timeout, poll) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [predicate, timeout, poll] = $.bindKw(arguments, ["predicate", "timeout", "poll"]);
    if (poll === undefined) poll = null;
    const self = this;
  }
});
FrameSource.__module__ = "freefall.brain.loop";
CommandSink = $.cls(class CommandSink extends $.PyObject {
  *execute(cmd, frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, frame] = $.bindKw(arguments, ["cmd", "frame"]);
    const self = this;
  }
  release_all() {
    const self = this;
  }
});
CommandSink.__module__ = "freefall.brain.loop";
SAY_STREAM_GAP_S = 0.03;
SayStream = $.cls(class SayStream extends $.PyObject {
  *partial(text) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
    const self = this;
  }
  withdraw() {
    const self = this;
  }
});
SayStream.__module__ = "freefall.brain.loop";
export function say_so_far(buffer, parser) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [buffer, parser] = $.bindKw(arguments, ["buffer", "parser"]);
  let s, q, candidate, p, text;
  s = $m.strip(buffer);
  if (($.t(parser.thinking) || !$m.startswith($m.lower(s), "say"))) {
    return null;
  }
  q = $.next((function* ($first) { for (const c of $.iter($first)) { if (!$.in_(c, "\"'")) continue; yield c; } })($.iter($m.lstrip($.slice(s, 3), " :"))), null);
  if ((q == null)) {
    return null;
  }
  for (candidate of $.iter($.tup(s, $.add(s, q)))) {
    p = parse_line(candidate, $.kw({ width: parser.width, height: parser.height, index: $.attr(parser, "count"), elements: null }));
    if (($.isinstance(p, Command) && $.eq(p.verb, "say"))) {
      text = p.args.get("text", "");
      return ($.t($m.strip(text)) ? text : null);
    }
  }
  return null;
}
export function element_report(cmd, what, status) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, what, status] = $.bindKw(arguments, ["cmd", "what", "status"]);
  let verb, past, said;
  [verb, past] = $.unpack($.dictOf(["el_press", $.tup("press", "pressed")], ["el_focus", $.tup("focus", "focused")]).get(cmd.verb, $.tup("", "")), 2);
  if (!$.t(verb)) {
    return ($.fmt(cmd.as_written) + " on " + $.fmt(what));
  }
  if ($m.startswith(status, "ok")) {
    said = ("was " + $.fmt(past));
  } else if ($m.startswith(status, $.tup("skipped", "denied"))) {
    said = ("was not " + $.fmt(past));
  } else {
    said = ($m.startswith(status, "error") ? ($.fmt(verb) + " failed") : ($.fmt(verb) + " sent"));
  }
  return ("#" + $.fmt($.getitem(cmd.args, "el")) + " " + $.fmt(what) + " " + $.fmt(said));
}
export function no_remaining_lines() {
  return null;
}
export function _empty_queue() {
  return $.tup([], true);
}
const $default1_why = TARGET_NOT_IN_FRONT;
Brain = $.cls(class Brain extends $.PyObject {
  __init__(...$args) {
    let [provider, decider, ring, executor, gate, clock, telemetry, tasks, killswitch, config, printer, cursor, ax_chain, user_idle, pointer, elements, app_notes, front_app, frames_held, frame_ready] = $.params($args, [], false, ["provider", "decider", "ring", "executor", "gate", "clock", "telemetry", "tasks", "killswitch", "config", "printer", "cursor", "ax_chain", "user_idle", "pointer", "elements", "app_notes", "front_app", "frames_held", "frame_ready"], false);
    if (telemetry === undefined) telemetry = null;
    if (tasks === undefined) tasks = null;
    if (killswitch === undefined) killswitch = null;
    if (config === undefined) config = null;
    if (printer === undefined) printer = null;
    if (cursor === undefined) cursor = null;
    if (ax_chain === undefined) ax_chain = null;
    if (user_idle === undefined) user_idle = null;
    if (pointer === undefined) pointer = null;
    if (elements === undefined) elements = null;
    if (app_notes === undefined) app_notes = null;
    if (front_app === undefined) front_app = null;
    if (frames_held === undefined) frames_held = null;
    if (frame_ready === undefined) frame_ready = null;
    const self = this;
    let $t1, $t2, $t3, $t4, $t5, $t6;
    self.provider = provider;
    self.frames_held = frames_held;
    self._verify_held = null;
    self._verify_unseen = false;
    self._verify_stale = false;
    self.frame_ready = frame_ready;
    self.front_app = front_app;
    self._refocus_due = false;
    self._refocus_target = null;
    self._target_kind = null;
    self._answered_in = null;
    self._send_to = null;
    self._planned = PlannedWindow();
    self._bound = null;
    self._send_to_win = null;
    self._answers_at_terminal = _stdin_is_terminal;
    self._raw_terminal = _raw_terminal;
    self._task_win = null;
    self._unbound_win = null;
    self._off_task = false;
    self._target_pending = false;
    self.app_notes = app_notes;
    self.pointer = pointer;
    self.elements = elements;
    self.table = null;
    self._named_lines = $.setOf_();
    self._turn_request_t = null;
    self._user_pointed = false;
    self.hit_test = null;
    self._back_window_why = null;
    self._pointer_at = null;
    self._focus = null;
    self._verified_focus = null;
    self._expect_focus = $.dictOf();
    self._focus_not_text = $.dictOf();
    self._not_text_refusals = 0;
    self._hold_point_refusals = 0;
    self._forget_pointer = false;
    self._turn_unrun = false;
    self._assess_context = $.dictOf();
    self._focus_planned_t = 0.0;
    self._edit_focus = null;
    self._client_stale = false;
    self._menu_opened_by = null;
    self._view_moved = false;
    self._table_before_move = null;
    self._turn_table_id = null;
    self._planned_page = null;
    self._return_t = null;
    self._named_waiting = false;
    self._row_redraw = null;
    self._frame_before_send = null;
    self._planned_held = $.setOf_();
    self._plan_screen_moved = false;
    self._plan_app = null;
    self._hold_points = $.dictOf();
    self._held_at = null;
    self._focus_moved_t = 0.0;
    self._plan_app_lost = false;
    self._app_left_ids = $.setOf_();
    self._app_left_t = 0.0;
    self._table_for = null;
    self._secure_focus = false;
    self._mutation_secure = false;
    self._releasing = false;
    self._moving_back = false;
    self.decider = decider;
    self.ring = ring;
    self.space = coordinate_space(provider, ($.t($t1 = config) ? $t1 : BrainConfig()).coordinate_space);
    self.executor = executor;
    self.gate = gate;
    self.clock = clock;
    self.telemetry = telemetry;
    self.tasks = ($.t($t2 = tasks) ? $t2 : TaskStore());
    self.note_task_id = null;
    self.killswitch = ($.t($t3 = killswitch) ? $t3 : executor.killswitch);
    self.cfg = ($.t($t4 = config) ? $t4 : BrainConfig());
    self.print = ($.t($t5 = printer) ? $t5 : Printer(clock));
    self.cursor = cursor;
    self.ax_chain = ax_chain;
    self.user_idle = user_idle;
    self.confirmed = [];
    self._confirmed_named = $.dictOf();
    self.feedback = [];
    self.transcript = [];
    self.typed_task = false;
    self.hints = [];
    self.private_hints = [];
    self.timings = [];
    self.extra_images = [];
    self._inspect_source = null;
    self._retry_zoom = null;
    self.interrupted = asyncio.Event();
    self._reading = null;
    self._interrupt_reasons = [];
    self._answering = false;
    self._asked_t = $.float("inf");
    self._answered_t = $.float("-inf");
    self._prompt_mouse = [];
    self._prompt_click = null;
    self._prompt_clicked = false;
    self._prompt_click_excused = false;
    self._focus_click_target = null;
    self.takeovers = 0;
    self.task_from_partial = false;
    self._done_summary = null;
    self._setting_task = null;
    self._setting_refusals = 0;
    self._results_refusals = 0;
    self._done_state_refusals = 0;
    self._start_url = null;
    self._refused_why = null;
    self._not_found_refused = false;
    self._stale_done_seq = null;
    self._run_seq0 = null;
    self._reply_prose = [];
    self._last_dispatch_t = null;
    self._last_dispatch_client_t = null;
    self._last_posted_client_t = null;
    self._last_mutating_cmd = null;
    self._changes_at_mutation = null;
    self._seq_at_mutation = null;
    self._input_seq = null;
    self._input_client_t = null;
    self._table_at_mutation = null;
    self._no_effect = null;
    self._no_effect_changes = null;
    self._no_effect_refusals = 0;
    self._watchers = [];
    self._hold = null;
    self._turn_mutated = false;
    self._model_failed = false;
    self._turn_commands = 0;
    self._blip_sleep = asyncio.sleep;
    self.wait_judge = settle.LocalJudge();
    self.other_acting = (() => false);
    self.last_wait = null;
    self._step_start_t = $.float("-inf");
    self._lines_after = no_remaining_lines;
    self._lines_queued = _empty_queue;
    self._start_launch = null;
    self._early_wait = null;
    self._early_wait_frame = null;
    self._early_answers = [];
    self._decide_blip = null;
    self.last_point = null;
    self._inspected = false;
    self._showed = false;
    self._refused_turn = false;
    self._screen_moved = null;
    self._target_win = null;
    self._surface_closed = false;
    self._shell_key_due = false;
    self._last_refusal = null;
    self._refused_may_have_run = false;
    self._turn_strokes = 0;
    self._stroke_points = 0;
    self._stroke_capped = false;
    self._opened = null;
    self._opened_kind = null;
    self._decider_fallback_printed = false;
    self.acted = [];
    self._last_mutating_via = null;
    self._last_open_url = null;
    self._open_again_skips = 0;
    self._open_again_streak = 0;
    self._front_open_skips = 0;
    $t6 = false;
    self._reloaded = $t6;
    self._reload_told = $t6;
    self.said = [];
    self._turn_said_from = 0;
    self._turn_inspects = [];
    self._inspect_streak = 0;
    self._copy_told = false;
    self._folder_told = $.setOf_();
    self._popup_told = $.setOf_();
    self._said0 = 0;
    self._stale_told = $.setOf_();
    self._verb_told = $.setOf_();
    self._slider_drag = null;
    self._reminders_noted = null;
    self._quick_event_noted = null;
    self._tips_given = $.setOf_();
    self._sent_noted = null;
    self._slider_told = $.setOf_();
    self._help_search_told = false;
    self._stale_note = null;
    self._stale_noted = false;
    self._stale_hint_els = $.dictOf();
    self._turn_verbs = $.setOf_();
    self._turn_said_from = 0;
    self._say_retried = false;
    self._hold_turned = null;
    self.draw_budget = draw.DrawBudget();
    self._turn_actions = [];
    self._turn_focus_mover = null;
    self._clicked_full_field = false;
    self._click_type_noted = false;
    self._prev_actions = [];
    self._repeat_streak = 0;
    self._posted_pointer = null;
    self._refused_streak = 0;
    self._turn_lines = [];
    self._turn_action_verbs = [];
    self._turn_wait_ms = 0;
    self._turn_field = null;
    self._turn_field_set = false;
    self._turn_event_input = false;
    self._event_closed_by_key = false;
    self._prev_turn_lines = null;
    self._table0 = null;
    self._still_streak = 0;
    self._recover = recover.Recover($.kw({ background: self.cfg.background }));
    self._turn_keys = [];
    self._turn_refused = $.dictOf();
    self._turn_not_run = $.setOf_();
    self._turn_recover_skips = 0;
    self.replans_skipped = 0;
    self._changing_areas = [];
    self._repeat_blocked = [];
    self._same_line = null;
    self._same_count = 0;
    self._same_changes = null;
    self._same_since = 0.0;
    self._same_skipped = [];
    self._repeat_tail = null;
    self._prev_done = false;
    self._turn_typed = false;
    self._turn_typed_texts = [];
    self._prev_typed_texts = [];
    self._repeat_reworded = false;
    self._turn_submits = false;
    self._turn_launches = false;
    self._retyped = false;
    self._turn_no = 0;
    self._sent = [];
    self._blind_send = null;
    self._fields_left = [];
    self._typed = "";
    self._typed_since_click = "";
    self._commits_allowed = $.setOf_();
    self._floor_point_ok = $.setOf_();
    self._floor_late = $.dictOf();
    self._in_opener = "";
    self._start_key = null;
    self._edge_windows = null;
    self._focus_at = $.dictOf();
    self._promoted_from = $.dictOf();
    self._promoted_aborted = false;
    self._spoke = false;
    self._answer_said = false;
    self._admit_sent_back = false;
    self._admit_mark = 0;
    self._done_sent_back = false;
    self._compose_told = $.setOf_();
    self._held_confirm = false;
    self._deferred_pending = false;
    self._sent_claim_told = false;
    self._sent_back_why = null;
    self._play_state_at_send_back = false;
    self._headline_sent_back = false;
    self._ad_sent_back = false;
    self._ad_skip_told = false;
    self._undo_send_told = false;
    self._answered = false;
    self._draw_refused = false;
    self._ran_action = false;
    self._drew = false;
    self.say_stream = null;
  }
  _note_decider_fallback(timing, verdict) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [timing, verdict] = $.bindKw(arguments, ["timing", "verdict"]);
    const self = this;
    let classes, cls, $t1;
    if (!$m.startswith($.str(verdict.backend), "local (decider failed")) {
      return null;
    }
    classes = ($.t($t1 = $.getattr(self.gate, "decider_fallbacks", null)) ? $t1 : []);
    cls = ($.t(classes) ? $.getitem(classes, -1) : decider_failure.OTHER);
    $.setitem(timing.extra, "decider_fallback", true);
    $.setitem(timing.extra, "decider_fallback_class", cls);
    self._log("decider_fallback", $.kw({ decider_fallback: true, cause: cls, turn: self._turn_no }));
    if (!$.t(self._decider_fallback_printed)) {
      self._decider_fallback_printed = true;
      self.print(decider_failure.notice(cls));
    }
  }
  _log(...$args) {
    let [type_, fields] = $.params($args, ["type_"], false, [], true);
    const self = this;
    if ($.t(self.telemetry)) {
      self.telemetry.event(type_, $.kw({ ...$.obj(fields) }));
    }
  }
  *model_called(...$args) {
    let [turn, timing, images] = $.params($args, [], false, ["turn", "timing", "images"], false);
    const self = this;
  }
  _answers_prompt(keycode, at) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [keycode, at] = $.bindKw(arguments, ["keycode", "at"]);
    const self = this;
    if ($.lt(at, self._asked_t)) {
      return false;
    }
    if ($.t(self._answering)) {
      return true;
    }
    return ($.lt(at, self._answered_t) || ($.in_(keycode, RETURN_KEYCODES) && $.lt($.sub(at, self._answered_t), ANSWER_GRACE_S)));
  }
  interrupt(reason, keycode, at) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [reason, keycode, at] = $.bindKw(arguments, ["reason", "keycode", "at"]);
    if (reason === undefined) reason = "user input";
    if (keycode === undefined) keycode = null;
    if (at === undefined) at = null;
    const self = this;
    if (($.eq(reason, ANSWER_KEY) && $.t(self._answers_prompt(keycode, ((at == null) ? time.monotonic() : at))))) {
      self._log("interrupt_ignored", $.kw({ reason }));
      return null;
    }
    if (($.in_(reason, PROMPT_MOUSE) && $.t(self._holds_prompt_mouse(reason, ((at == null) ? time.monotonic() : at))))) {
      return null;
    }
    self._takeover(reason);
  }
  _holds_prompt_mouse(reason, at) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [reason, at] = $.bindKw(arguments, ["reason", "at"]);
    const self = this;
    if (((self.front_app == null) || !($.le(self._asked_t, at) && ($.t(self._answering) || $.lt(at, self._answered_t))))) {
      return false;
    }
    if ((!$.t(self._answering) && !$.t(self._prompt_mouse))) {
      if (($.t(self._prompt_click_excused) && $.eq(reason, "user mouse_move"))) {
        self._log("interrupt_ignored", $.kw({ reason, why: "prompt_focus_click" }));
        return true;
      }
      return false;
    }
    if ($.eq(reason, "user mouse_down")) {
      if (((self._prompt_click != null) || $.t(self._prompt_clicked))) {
        self._release_prompt_mouse();
        return false;
      }
      if (!$.t(self._answering)) {
        return false;
      }
      self._prompt_clicked = true;
      self._prompt_click = asyncio.ensure_future(asyncio.to_thread($.attr(self, "_front_after_click")));
    }
    $m.append(self._prompt_mouse, reason);
    return true;
  }
  _front_after_click() {
    const self = this;
    let front, last, i;
    if (!(self.front_app != null)) throw $.AssertionError();
    [front, last] = $.unpack($.tup(null, null), 2);
    for (i of $.iter($.range($.max(1, $.round($.truediv(RETARGET_WAIT_S, RETARGET_POLL_S)))))) {
      if ($.t(i)) {
        time.sleep(RETARGET_POLL_S);
      }
      front = self.front_app.front_pid();
      if (((front == null) || $.eq(front, self._refocus_target) || (self._front_kind() != null))) {
        last = null;
        continue;
      }
      if ($.eq(front, last)) {
        return front;
      }
      last = front;
    }
    return front;
  }
  _release_prompt_mouse() {
    const self = this;
    let held, reason;
    [held, self._prompt_mouse] = $.unpack($.tup(self._prompt_mouse, []), 2);
    if ((self._prompt_click != null)) {
      self._prompt_click.cancel();
    }
    self._prompt_click = null;
    for (reason of $.iter(held)) {
      self._takeover(reason);
    }
  }
  *_settle_prompt_mouse(shell) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [shell] = $.bindKw(arguments, ["shell"]);
    if (shell === undefined) shell = false;
    const self = this;
    let click, brought, target, answered_in, held, $t1;
    self._prompt_click_excused = false;
    if (!$.t(self._prompt_mouse)) {
      self._prompt_clicked = false;
      return null;
    }
    [click, self._prompt_click] = $.unpack($.tup(self._prompt_click, null), 2);
    brought = null;
    if ((click != null)) {
      try {
        brought = (yield* click);
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, $.Exception)) {
          brought = null;
        } else {
          throw $e1;
        }
      }
    }
    self._prompt_clicked = false;
    if (!$.t(self._prompt_mouse)) {
      return null;
    }
    [target, answered_in] = $.unpack($.tup(self._refocus_target, self._answered_in), 2);
    if (((click != null) && (brought != null) && $.eq(brought, answered_in) && (!$.eq(answered_in, target) || $.t(shell)))) {
      [held, self._prompt_mouse] = $.unpack($.tup(self._prompt_mouse, []), 2);
      self._prompt_click_excused = true;
      self._focus_click_target = ($.t(shell) ? null : target);
      self._log("interrupt_ignored", $.kw({ reason: "user mouse_down", why: "prompt_focus_click", moves: ($.len(held) - 1) }));
      return null;
    }
    self._release_prompt_mouse();
  }
  _takeover(reason) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [reason] = $.bindKw(arguments, ["reason"]);
    const self = this;
    if ($m.startswith(reason, "user")) {
      self.takeovers = self.takeovers + 1;
      self._planned.drop();
      self._bound = null;
      self._task_win = null;
      if ($.t(self._target_pending)) {
        self._target_pending = false;
        self._refocus_target = null;
        self._target_kind = null;
        self._target_win = null;
        self._log("refocus", $.kw({ line: "", result: "pending_cleared", reason }));
      }
    }
    if (!$.t(self.interrupted.is_set())) {
      self._interrupt_reasons = [];
    }
    $m.append(self._interrupt_reasons, reason);
    $.delSlice(self._interrupt_reasons, null, -8);
    self.interrupted.set();
    self._log("interrupt", $.kw({ reason }));
  }
  add_utterance(text, joined) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, joined] = $.bindKw(arguments, ["text", "joined"]);
    if (joined === undefined) joined = null;
    const self = this;
    let head, added, kinds, marks, $t1;
    $m.append(self.transcript, text);
    if ((joined != null)) {
      [head, added] = $.unpack(joined, 2);
      kinds = $.sub(act_kinds(added), act_kinds(head));
      if ($.t(kinds)) {
        marks = $.getattr(self, "_joined_marks", null);
        if ((marks == null)) {
          $t1 = [];
          marks = $t1;
          self._joined_marks = $t1;
        }
        $m.append(marks, $.tup(text, $.frozenset(kinds), added));
        self._log("joined_acts", $.kw({ kinds: $.sorted(kinds), marks: $.len(marks) }));
      }
    }
    [self._still_streak, self._prev_turn_lines] = $.unpack($.tup(0, null), 2);
    if (($.t(self.task_from_partial) && $.t($.getattr(self, "task", null)))) {
      self.task_from_partial = false;
      if (!$.eq($m.strip(text), $m.strip(self.task))) {
        $m.append(self.feedback, ("The user finished speaking; full request: " + $.fmt(text, "", "r")));
        self.task = text;
      }
    }
  }
  _cursor_px(frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame] = $.bindKw(arguments, ["frame"]);
    const self = this;
    let gx, gy, $t1;
    if ((!$.t(self.cursor) || (frame.display == null))) {
      return null;
    }
    try {
      [gx, gy] = $.unpack(self.cursor(), 2);
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e1;
      }
    }
    return Mapping.for_frame(frame).to_shot(gx, gy);
  }
  *_decide(...$args) {
    let [questions, text, images] = $.params($args, ["questions"], false, ["text", "images"], false);
    if (images === undefined) images = $.tup();
    const self = this;
    let t0, answers, exc, ms, $t1, $t2, $t3, $t4;
    self._decide_blip = null;
    if ((self.decider == null)) {
      return null;
    }
    t0 = time.perf_counter();
    try {
      $t1 = asyncio.timeout(DECIDE_TIMEOUT_S);
      yield* $t1.__aenter__();
      $t2 = true;
      try {
        answers = (yield* self.decider.decide(questions, $.kw({ text, images: $.list(images) })));
      } catch ($e3) {
        $t2 = false;
        if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
      } finally {
        if ($t2) yield* $t1.__aexit__(null, null, null);
      }
    } catch ($e4) {
      const $e = $.exc($e4);
      if ($.isinstance($e, $.Exception)) {
        exc = $e;
        self._decide_blip = ($.isinstance(exc, $.TimeoutError) ? BLIP_WAIT_S : blip_delay(exc));
        self.print(("decide " + $.fmt($m.join(",", (function* ($first) { for (const q of $.iter($first)) { yield q.name; } })($.iter(questions)))) + " failed: " + $.fmt(safe_error(exc, 160))));
        self._log("decision_error", $.kw({ questions: (() => { const $r = []; for (const q of $.iter(questions)) { $r.push(q.name); } return $r; })(), error_type: $.type(exc).__name__, error: safe_error(exc) }));
        table_proof.decision_failed(self);
        return null;
      } else {
        throw $e4;
      }
    }
    ms = $.mul($.sub(time.perf_counter(), t0), 1000);
    self._log("decision", $.kw({ backend: $.getattr(self.decider, "name", ""), ms: $.round(ms, 1), answers: (() => { const $r = []; for (const a of $.iter(answers)) { $r.push((() => { const $r = $.dictOf(); for (const [k, v] of $.iter($.attrs(a).items())) { if (!(v != null)) continue; $r.set(k, v); } return $r; })()); } return $r; })() }));
    return answers;
  }
  *ground_target(utterance, frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [utterance, frame] = $.bindKw(arguments, ["utterance", "frame"]);
    const self = this;
    let gx, gy, chain, labels, seen, el, lbl, answers, m, center, where, $t1;
    if (($.t(self.typed_task) && !$.t(self.transcript) && $.gt($.len($m.split(utterance)), GROUND_MAX_WORDS))) {
      return null;
    }
    if ((!$.t(DEICTIC.search(utterance)) || !$.t(self.ax_chain) || !$.t(self.cursor) || (frame.display == null))) {
      return null;
    }
    try {
      [gx, gy] = $.unpack(self.cursor(), 2);
      chain = self.ax_chain(gx, gy);
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e1;
      }
    }
    [labels, seen] = $.unpack($.tup([], $.setOf_()), 2);
    for (el of $.iter(chain)) {
      lbl = el.label();
      if (!$.in_(lbl, seen)) {
        seen.add(lbl);
        $m.append(labels, $.tup(lbl, el));
      }
    }
    if ($.lt($.len(labels), 2)) {
      if ($.t(labels)) {
        $m.append(self.hints, ("Element under the cursor: " + $.fmt($.getitem($.getitem(labels, 0), 0))));
      }
      return null;
    }
    answers = (yield* self._decide([dq.target((() => { const $r = []; for (const [l, _] of $.iter(labels)) { $r.push(l); } return $r; })())], $.kw({ text: ("User said: " + $.fmt(utterance)), images: [frame] })));
    if ((!$.t(answers) || ($.getitem(answers, 0).choice == null))) {
      return null;
    }
    el = $.getitem($.dict(labels), $.getitem(answers, 0).choice);
    m = Mapping.for_frame(frame);
    center = ($.t(el.w) ? m.to_shot($.add(el.x, $.truediv(el.w, 2)), $.add(el.y, $.truediv(el.h, 2))) : null);
    if (($.t(center) && $.eq(self.space, NORM1000))) {
      center = $.tup($.round($.truediv($.mul($.getitem(center, 0), 1000), frame.width)), $.round($.truediv($.mul($.getitem(center, 1), 1000), frame.height)));
    }
    where = ($.t(center) ? (" at " + $.fmt($.getitem(center, 0)) + " " + $.fmt($.getitem(center, 1))) : "");
    $m.append(self.hints, ("User most likely means: " + $.fmt($.getitem(answers, 0).choice) + $.fmt(where)));
    self.print(("target -> " + $.fmt($.getitem(answers, 0).choice) + $.fmt(where)));
  }
  refuses(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let held, $t1;
    if (($.t(self._refused_turn) && !$.t(self.cfg.guide) && $.t(self._lets_go(cmd)))) {
      return false;
    }
    held = self.gate.held_keys();
    if (($.t(self.cfg.background) && !$.t(self._releasing) && ($.t(self._refused_turn) || $.t(global_shortcut(cmd, self.cfg.platform, $.kw({ held }))) || $.t(windows_background_chord(cmd, self.cfg.platform))))) {
      return true;
    }
    if (($.t(self.cfg.private_drive) && !$.t(self._releasing) && ($.t(self._refused_turn) || $.t(private_drive_shortcut(cmd, self.cfg.platform, $.kw({ held })))))) {
      return true;
    }
    if ((!$.t(self.cfg.guide) && !$.t(self._releasing) && ($.t(self._refused_turn) || $.t(self._type_too_long(cmd))))) {
      return true;
    }
    if ((!$.t(self.cfg.guide) && !$.t(self._releasing) && $.t(self._type_behind(cmd)))) {
      return true;
    }
    if ((!$.t(self.cfg.guide) && !$.t(self._releasing) && $.t(self._back_window(cmd)))) {
      return true;
    }
    if ((!$.t(self.cfg.guide) && !$.t(self._releasing) && $.t(self._compose_again(cmd)))) {
      return true;
    }
    return ($.t($t1 = self.cfg.guide) ? !$.in_(cmd.verb, GUIDE_VERBS) : $t1);
  }
  _note_held_confirm(assessment) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [assessment] = $.bindKw(arguments, ["assessment"]);
    const self = this;
    let v;
    if (($.t(assessment.cancelled()) || (assessment.exception() != null))) {
      return null;
    }
    v = assessment.result();
    if (($.eq($.getattr(v, "action", null), "confirm") && ($.t($.getattr(self.gate, "confirmations", true)) || $.t(v.force)))) {
      self._held_confirm = true;
    }
  }
  _stepdone_guard() {
    const self = this;
    let rec, task, lines, $t1, $t2;
    if ($.eq(table_proof.decided_by(self), "table_proof")) {
      return null;
    }
    rec = table_proof.record_for(self);
    task = ($.t($t1 = self.task) ? $t1 : "");
    if (($.t($.attr(rec, "lines")) && !$.t(rec.same_task(task)))) {
      return null;
    }
    lines = $.list($.attr(rec, "lines"));
    return ($.t($t2 = select_all_wipe(task, lines)) ? $t2 : move_never_ran(task, lines));
  }
  _risky_step_pending() {
    const self = this;
    let task, why, rec, r, opener, $t1, $t2;
    task = ($.t($t1 = self.task) ? $t1 : "");
    if (!$.t(table_proof.risky_task(task))) {
      return null;
    }
    if (((why = self._compose_still_open(task)) != null)) {
      return why;
    }
    if (!($.t(self._held_confirm) || $.t(self._deferred_pending))) {
      return self._send_not_run(task);
    }
    rec = table_proof.record_for(self);
    for (r of $.iter($.attr(rec, "lines"))) {
      opener = ($.in_(r.verb, $.tup("el_press", NAMED_VERB)) && $.in_($m.casefold($m.strip(element_name(($.t($t2 = r.element) ? $t2 : $.dictOf())))), done_proof.COMPOSE_OPENERS));
      if (($.t(r.ok) && $.t(r.asked) && !$.t(opener))) {
        return null;
      }
    }
    return RISKY_STEP_PENDING;
  }
  _send_task_judged(task) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task] = $.bindKw(arguments, ["task"]);
    const self = this;
    let rec, $t1;
    if ((!$.t(_SEND_TASK.search(task)) || !$.t($.getattr(self.gate, "confirmations", true)))) {
      return false;
    }
    rec = table_proof.record_for(self);
    return ($.t($t1 = !$.t($.attr(rec, "lines"))) ? $t1 : rec.same_task(task));
  }
  _compose_still_open(task) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task] = $.bindKw(arguments, ["task"]);
    const self = this;
    let rows, el, $t1;
    if (!$.t(self._send_task_judged(task))) {
      return null;
    }
    rows = done_state.rows_after_input(self);
    if ((rows == null)) {
      return self._compose_unchanged_after_send();
    }
    for (el of $.iter(rows)) {
      if (($.t(_mail_subject_row(el)) && $.t($m.strip($.str(($.t($t1 = el.get("value")) ? $t1 : "")))))) {
        return ($.t(self._confirmed_send_ran()) ? COMPOSE_AFTER_SEND : COMPOSE_OPEN);
      }
    }
    return null;
  }
  _compose_unchanged_after_send() {
    const self = this;
    let last, frame, table, el, $t1, $t2;
    last = $.next((function* ($first) { for (const r of $.iter($first)) { if (!$.in_(r.verb, MUTATING)) continue; yield r; } })($.iter($.reversed($.attr(table_proof.record_for(self), "lines")))), null);
    if (((last == null) || !($.t(last.ok) && $.t(last.asked)))) {
      return null;
    }
    if (($.in_(last.verb, $.tup("el_press", NAMED_VERB)) && $.in_($m.casefold($m.strip(element_name(($.t($t1 = last.element) ? $t1 : $.dictOf())))), done_proof.COMPOSE_OPENERS))) {
      return null;
    }
    if (((self._changes_at_mutation == null) || $.t(self._moved_since_mutation(self._last_posted_client_t)))) {
      return null;
    }
    frame = self.ring.newest();
    table = (($.t(self.elements) && $.t(frame)) ? self.elements.for_frame(frame.width, frame.height) : null);
    if (((table == null) || !$.isinstance($.getattr(table, "elements", null), $.dict))) {
      return null;
    }
    for (el of $.iter(table.elements.values())) {
      if (($.t(_mail_subject_row(el)) && $.t($m.strip($.str(($.t($t2 = el.get("value")) ? $t2 : "")))))) {
        return COMPOSE_AFTER_SEND;
      }
    }
    return null;
  }
  _confirmed_send_ran() {
    const self = this;
    let r, $t1;
    for (r of $.iter($.attr(table_proof.record_for(self), "lines"))) {
      if (!($.t(r.ok) && $.t(r.asked))) {
        continue;
      }
      if (($.in_(r.verb, $.tup("el_press", NAMED_VERB)) && $.in_($m.casefold($m.strip(element_name(($.t($t1 = r.element) ? $t1 : $.dictOf())))), done_proof.COMPOSE_OPENERS))) {
        continue;
      }
      return true;
    }
    return false;
  }
  _send_not_run(task) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task] = $.bindKw(arguments, ["task"]);
    const self = this;
    if ((!$.t(self._send_task_judged(task)) || $.t(self._confirmed_send_ran()))) {
      return null;
    }
    return SEND_NOT_RUN;
  }
  _not_found_unlooked(text) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
    const self = this;
    let rec, task, why, $t1;
    if ($.t(self._not_found_refused)) {
      return null;
    }
    rec = table_proof.record_for(self);
    task = ($.t($t1 = self.task) ? $t1 : "");
    if (($.t($.attr(rec, "lines")) && !$.t(rec.same_task(task)))) {
      return null;
    }
    why = not_found_unlooked(task, text, $.list($.attr(rec, "lines")));
    if ((why != null)) {
      self._not_found_refused = true;
    }
    return why;
  }
  *_sent_claim() {
    const self = this;
    let said, frame, t, exc, $t1;
    said = $m.join(" ", $.slice(self.said, self._turn_said_from));
    if ((!$.t(done_proof.NOT_SENT_CLAIM.search(said)) || (self.elements == null))) {
      return null;
    }
    frame = self.ring.newest();
    if ((frame == null)) {
      return null;
    }
    if (!$.t(self._shows_last_input(frame))) {
      frame = (yield* self.ring.wait_for($.attr(self, "_shows_last_input"), done_proof.WRITTEN_DONE_FRAME_S));
      if ((frame == null)) {
        return null;
      }
    }
    t = (yield* self.elements.wait_for(frame.seq, frame.width, frame.height, $.kw({ timeout: done_proof.WRITTEN_DONE_FRAME_S })));
    if (((t == null) || $.lt(t.frame_seq, frame.seq))) {
      return null;
    }
    try {
      return done_proof.sent_evidence($.list($.attr(table_proof.record_for(self), "lines")), $.list(t.elements.values()));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        exc = $e;
        self._log("sent_claim_failed", $.kw({ error: $.type(exc).__name__ }));
        return null;
      } else {
        throw $e1;
      }
    }
  }
  _compose_again(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let el, name, lines, before, prefix, open_now, shown, $t1, $t2, $t3, $t4;
    if ((!$.eq(cmd.verb, "el_press") || (self.table == null))) {
      return null;
    }
    el = cmd.args.get("element");
    name = ($.isinstance(el, $.dict) ? $m.casefold($m.strip(element_name(el))) : "");
    if ((!$.in_(name, done_proof.COMPOSE_OPENERS) || $.in_(name, self._compose_told))) {
      return null;
    }
    lines = $.attr(table_proof.record_for(self), "lines");
    before = (() => { const $r = []; for (const r of $.iter(lines)) { if (!($.t(r.ok) && $.eq(r.verb, "el_press") && $.eq($m.casefold($m.strip(element_name(($.t($t1 = r.element) ? $t1 : $.dictOf())))), name))) continue; $r.push(r); } return $r; })();
    if (!$.t(before)) {
      return null;
    }
    prefix = ($.eq(name, "forward") ? "fwd:" : "re:");
    open_now = $.any((function* ($first) { for (const r of $.iter($first)) { yield ($.isinstance(r.get("value"), $.str) && $m.startswith($m.casefold($m.strip($.getitem(r, "value"))), prefix) && $.in_("subject", $m.casefold($.str(($.t($t4 = r.get("title")) ? $t4 : ($.t($t3 = r.get("label")) ? $t3 : ($.t($t2 = r.get("id")) ? $t2 : ""))))))); } })($.iter(self.table.elements.values())));
    if ((!$.eq($.getitem(before, -1).turn, $.sub(self._turn_no, 1)) && !$.t(open_now))) {
      return null;
    }
    shown = $m.strip(element_name(el));
    return ($.fmt(cmd.as_written) + " was not run: " + $.fmt(shown) + " was already pressed in turn " + $.fmt($.getitem(before, -1).turn) + ", and its compose window is open or still opening. Look at the screen and write in that window; pressing " + $.fmt(shown) + " again opens a second one.");
  }
  *_covered_by_front(el, frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, frame] = $.bindKw(arguments, ["el", "frame"]);
    const self = this;
    let cx, cy, box, same, contains, mine, others, b, hit, exc, covered, $t1;
    if (((self.hit_test == null) || (frame == null) || (self.table == null))) {
      return false;
    }
    if ((!$.in_(el.get("role"), EDIT_ROLES) || !$.all((function* ($first) { for (const k of $.iter($first)) { yield $.isinstance(el.get(k), $.int); } })($.iter($.tup("x", "y", "w", "h")))))) {
      return false;
    }
    [cx, cy] = $.unpack($.tup($.add($.getitem(el, "x"), $.floordiv($.getitem(el, "w"), 2)), $.add($.getitem(el, "y"), $.floordiv($.getitem(el, "h"), 2))), 2);
    box = function box(r) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [r] = $.bindKw(arguments, ["r"]);
      let b;
      b = $.tuple((function* ($first) { for (const k of $.iter($first)) { yield r.get(k); } })($.iter($.tup("x", "y", "w", "h"))));
      return ($.all((function* ($first) { for (const v of $.iter($first)) { yield $.isinstance(v, $.int); } })($.iter(b))) ? b : null);
    };
    same = function same(a, b) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [a, b] = $.bindKw(arguments, ["a", "b"]);
      let ba, bb;
      [ba, bb] = $.unpack($.tup(box(a), box(b)), 2);
      return ((ba != null) && (bb != null) && $.all((function* ($first) { for (const [p, q] of $.iter($first)) { yield $.le($.abs($.sub(p, q)), 2); } })($.iter($.zip(ba, bb)))));
    };
    contains = function contains(a, b) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [a, b] = $.bindKw(arguments, ["a", "b"]);
      return ($.le($.getitem(a, 0), $.getitem(b, 0)) && $.le($.getitem(a, 1), $.getitem(b, 1)) && $.ge($.add($.getitem(a, 0), $.getitem(a, 2)), $.add($.getitem(b, 0), $.getitem(b, 2))) && $.ge($.add($.getitem(a, 1), $.getitem(a, 3)), $.add($.getitem(b, 1), $.getitem(b, 3))));
    };
    mine = box(el);
    others = (() => { const $r = []; for (const r of $.iter(self.table.elements.values())) { if (!($.isinstance(r, $.dict) && $.in_(r.get("role"), EDIT_ROLES) && !$.t(same(r, el)) && ((b = box(r)) != null) && ($.le($.getitem(b, 0), cx) && $.lt(cx, $.add($.getitem(b, 0), $.getitem(b, 2)))) && ($.le($.getitem(b, 1), cy) && $.lt(cy, $.add($.getitem(b, 1), $.getitem(b, 3)))) && !$.t(contains(b, mine)) && !$.t(contains(mine, b)))) continue; $r.push(r); } return $r; })();
    if (!$.t(others)) {
      return false;
    }
    try {
      hit = (yield* self.hit_test(cx, cy, frame));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        exc = $e;
        self._log("back_window_check", $.kw({ error: $.type(exc).__name__ }));
        return false;
      } else {
        throw $e1;
      }
    }
    covered = ($.isinstance(hit, $.dict) && !$.t(same(hit, el)) && $.any((function* ($first) { for (const r of $.iter($first)) { yield same(hit, r); } })($.iter(others))));
    self._log("back_window_check", $.kw({ covered, hit: (hit != null) }));
    return covered;
  }
  *_probe_back_window(cmd, frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, frame] = $.bindKw(arguments, ["cmd", "frame"]);
    const self = this;
    let el;
    self._back_window_why = null;
    if (($.t(self.cfg.guide) || $.t(self._releasing) || $.t(self._refused_turn) || !$.in_(cmd.verb, $.tup("el_type", "el_focus")))) {
      return null;
    }
    el = cmd.args.get("element");
    if (($.isinstance(el, $.dict) && $.t((yield* self._covered_by_front(el, frame))))) {
      self._back_window_why = $.tup($.id(cmd), $m.format(BACK_WINDOW_FIELD, $.kw({ line: cmd.as_written })));
    }
  }
  _back_window(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let why;
    why = $.getattr(self, "_back_window_why", null);
    return (((why != null) && $.eq($.getitem(why, 0), $.id(cmd))) ? $.getitem(why, 1) : null);
  }
  *_typed_behind_at_done() {
    const self = this;
    let lines, last, el;
    lines = $.attr(table_proof.record_for(self), "lines");
    last = $.next((function* ($first) { for (const r of $.iter($first)) { if (!($.t(r.ok) && $.eq(r.verb, "el_type"))) continue; yield r; } })($.iter($.reversed(lines))), null);
    el = $.getattr(last, "element", null);
    if (!$.isinstance(el, $.dict)) {
      return null;
    }
    return ($.t((yield* self._covered_by_front(el, self.ring.newest()))) ? TYPED_BEHIND : null);
  }
  _type_behind(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let el, lines, docs, same, newest, target, $t1, $t2, $t3;
    if ((!$.in_(cmd.verb, $.tup("el_type", "el_focus")) || (self.table == null))) {
      return null;
    }
    el = cmd.args.get("element");
    if ((!$.isinstance(el, $.dict) || !$.eq(el.get("role"), "AXTextArea"))) {
      return null;
    }
    if (!$.t(done_proof._NEW_DOCUMENT_TASK.search(($.t($t1 = self.task) ? $t1 : "")))) {
      return null;
    }
    lines = $.attr(table_proof.record_for(self), "lines");
    if (!$.any((function* ($first) { for (const r of $.iter($first)) { yield ($.t($t3 = r.ok) ? ($.t($t2 = $.eq(r.verb, "press")) ? $.eq((() => { const $r = $.setOf(); for (const k of $.iter($.attr(r, "keys"))) { $r.add($m.casefold(k)); } return $r; })(), $.setOf("cmd", "n")) : $t2) : $t3); } })($.iter(lines)))) {
      return null;
    }
    docs = done_proof.document_windows($.list(self.table.elements.values()));
    same = function same(a, b) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [a, b] = $.bindKw(arguments, ["a", "b"]);
      return $.eq($.tup(a.get("role"), a.get("x"), a.get("y")), $.tup(b.get("role"), b.get("x"), b.get("y")));
    };
    if (((docs == null) || $.t(same(el, $.getitem($.getitem(docs, -1), 0))) || !$.any((function* ($first) { for (const [v, _] of $.iter($first)) { yield same(el, v); } })($.iter($.slice(docs, null, -1)))))) {
      return null;
    }
    newest = $.next((function* ($first) { for (const [n, r] of $.iter($first)) { if (!$.t(same(r, $.getitem($.getitem(docs, -1), 0)))) continue; yield n; } })($.iter(self.table.elements.items())), null);
    target = ((newest != null) ? (" (#" + $.fmt(newest) + ")") : "");
    return ($.fmt(cmd.as_written) + " was not run: that text view is in an older document behind the new one you made with cmd+n. Put the text in the new document's text view" + $.fmt(target) + ", then check it there.");
  }
  _lets_go(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let $t1, $t2;
    if (!$.eq(cmd.verb, "release")) {
      return false;
    }
    return ($.t($t2 = !$.eq(cmd.args.get("key"), "mouse")) ? $t2 : ($.t($t1 = (self._held_at != null)) ? $t1 : self.gate.mouse_held()));
  }
  _type_too_long(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let limit;
    limit = $.getattr($.getattr(self.executor, "backend", null), "max_type_chars", null);
    if ((!$.eq(cmd.verb, "type") || (limit == null))) {
      return null;
    }
    return type_refusal($.len(cmd.args.get("text", "")), limit);
  }
  _posted_nothing(cmd, error) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, error] = $.bindKw(arguments, ["cmd", "error"]);
    const self = this;
    return false;
  }
  _not_run(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    self._turn_unrun = true;
    if ($.t(moves_focus(cmd))) {
      self._focus = null;
      self._verified_focus = null;
    }
    if (($.in_(cmd.verb, MUTATING) || $.in_(cmd.verb, $.tup("move", "release")))) {
      $m.append(self.acted, $.tup(cmd, ExecResult(cmd, $.kw({ error: "not run" }))));
    }
  }
  _refuse(cmd, timing, assessment) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, timing, assessment] = $.bindKw(arguments, ["cmd", "timing", "assessment"]);
    const self = this;
    let why, n, can_open, how, $t1, $t2;
    self._not_run(cmd);
    if ((assessment != null)) {
      assessment.cancel();
    }
    timing.dispatched_t = self.clock.now();
    $.setitem(timing.extra, "verdict", "deny");
    if (!$.t(self.cfg.guide)) {
      if ($.t(self._refused_turn)) {
        $m.append(self.confirmed, ($.fmt(cmd.as_written) + " (skipped: an earlier line was refused)"));
      } else {
        self._refused_turn = true;
        if (((why = self._type_too_long(cmd)) != null)) {
          n = $.len(cmd.args.get("text", ""));
          $m.append(self.confirmed, ("type (" + $.fmt(n) + " characters) (refused: too long for one type line)"));
          $m.append(self.feedback, ($.fmt(why) + " The rest of that turn was skipped."));
          self.print(("  REFUSED type of " + $.fmt(n) + " characters: too long for one type line"));
          self._log("type_too_long", $.kw({ chars: n }));
          self._finish_timing(timing);
          return null;
        }
        if (((why = self._compose_again(cmd)) != null)) {
          self._compose_told.add($m.casefold($m.strip(element_name(($.t($t1 = cmd.args.get("element")) ? $t1 : $.dictOf())))));
          $m.append(self.confirmed, ($.fmt(cmd.as_written) + " (refused: its compose window is already open)"));
          $m.append(self.feedback, ($.fmt(why) + " The rest of that turn was skipped."));
          self.print(("  REFUSED " + $.fmt($.attr(cmd, "raw")) + ": compose window already open"));
          self._log("compose_again", $.kw({ line: cmd.as_written }));
          self._finish_timing(timing);
          return null;
        }
        if (((why = self._type_behind(cmd)) != null)) {
          $m.append(self.confirmed, ($.fmt(cmd.as_written) + " (refused: an older document behind the new one)"));
          $m.append(self.feedback, ($.fmt(why) + " The rest of that turn was skipped."));
          self.print(("  REFUSED " + $.fmt($.attr(cmd, "raw")) + ": an older document behind the new one"));
          self._log("type_behind", $.kw({ line: cmd.verb, el: cmd.args.get("el") }));
          self._finish_timing(timing);
          return null;
        }
        if (((why = self._back_window(cmd)) != null)) {
          $m.append(self.confirmed, ($.fmt(cmd.as_written) + " (refused: a field in a window behind the one in front)"));
          $m.append(self.feedback, ($.fmt(why) + " The rest of that turn was skipped."));
          self.print(("  REFUSED " + $.fmt($.attr(cmd, "raw")) + ": a field in a window behind the one in front"));
          self._log("back_window_refused", $.kw({ line: cmd.verb, el: cmd.args.get("el") }));
          self._finish_timing(timing);
          return null;
        }
        if ($.t(self.cfg.private_drive)) {
          $m.append(self.confirmed, ($.fmt(cmd.as_written) + " (refused: private mode)"));
          if ($.eq(resolve_platform(self.cfg.platform), "macos")) {
            why = "in Private mode keys go only to the shared app, so system shortcuts (app search, the app switcher) and screenshots do nothing";
          } else {
            why = "in Private mode system shortcuts and screenshots are not sent";
          }
          $m.append(self.feedback, ($.fmt(cmd.as_written) + " refused: " + $.fmt(why) + ". Work inside the shared app. The rest of that turn was skipped."));
          self.print(("  REFUSED " + $.fmt($.attr(cmd, "raw")) + ": private mode"));
          self._log("private_refused", $.kw({ line: $.attr(cmd, "raw") }));
          self._finish_timing(timing);
          return null;
        }
        $m.append(self.confirmed, ($.fmt(cmd.as_written) + " (refused: background mode)"));
        if ((!$.t(global_shortcut(cmd, self.cfg.platform, $.kw({ held: self.gate.held_keys() }))) && $.t(windows_background_chord(cmd, self.cfg.platform)))) {
          $m.append(self.feedback, ($.fmt(cmd.as_written) + " refused: in Background mode on Windows, keys with ctrl, alt, shift or win are not sent. " + $.fmt(WINDOWS_BACKGROUND_CHORD_HOW) + " The rest of that turn was skipped."));
          self.print(("  REFUSED " + $.fmt($.attr(cmd, "raw")) + ": background mode, modifier keys on Windows"));
          self._log("background_refused", $.kw({ line: $.attr(cmd, "raw"), why: "windows_modifier_chord" }));
          self._finish_timing(timing);
          return null;
        }
        can_open = ($.t($t2 = self.cfg.app_client) ? $.eq(resolve_platform(self.cfg.platform), "macos") : $t2);
        how = ($.t(can_open) ? "To launch or switch to an app write open \"App Name\"." : "Work inside the app you are given, or click inside one of its windows.");
        $m.append(self.feedback, ($.fmt(cmd.as_written) + " refused: in Background mode keys reach only the app in front, so system shortcuts (app search, the app switcher) do nothing. " + $.fmt(how) + " The rest of that turn was skipped."));
        self.print(("  REFUSED " + $.fmt($.attr(cmd, "raw")) + ": background mode"));
        self._log("background_refused", $.kw({ line: $.attr(cmd, "raw") }));
      }
      self._finish_timing(timing);
      return null;
    }
    $m.append(self.confirmed, ($.fmt(cmd.as_written) + " (refused: guide mode never acts)"));
    $m.append(self.feedback, ($.fmt(cmd.as_written) + " refused: Guide mode never acts. Show it with point, circle or arrow and let the user do it."));
    self.print(("  REFUSED " + $.fmt($.attr(cmd, "raw")) + ": guide mode"));
    self._log("guide_refused", $.kw({ line: $.attr(cmd, "raw") }));
    self._finish_timing(timing);
  }
  refuses_draw(cmd, timing, assessment) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, timing, assessment] = $.bindKw(arguments, ["cmd", "timing", "assessment"]);
    const self = this;
    let why;
    if (!$.in_(cmd.verb, SHOW_VERBS)) {
      return false;
    }
    if ((!$.t(self.cfg.draw) && !$.t(self.cfg.app_client) && !$.t(self.cfg.dry_run))) {
      why = "no screen overlay is available; use say to describe the location instead";
    } else if ($.in_(cmd.verb, draw.ALL_DRAW_VERBS)) {
      why = self._draw_refusal(cmd);
    } else {
      return false;
    }
    $.setitem(timing.extra, "draw_checked", true);
    if ((why == null)) {
      return false;
    }
    if ((assessment != null)) {
      assessment.cancel();
    }
    timing.dispatched_t = self.clock.now();
    $.setitem(timing.extra, "verdict", "deny");
    $.setitem(timing.extra, "soft", true);
    $m.append(self.confirmed, ($.fmt(cmd.as_written) + " (not drawn: " + $.fmt(why) + ")"));
    $m.append(self.feedback, ($.fmt(cmd.as_written) + " not drawn: " + $.fmt(why)));
    self.print(("  NOT DRAWN " + $.fmt($.attr(cmd, "raw")) + ": " + $.fmt(why)));
    self._log("draw_refused", $.kw({ line: $.attr(cmd, "raw"), reason: why }));
    self._finish_timing(timing);
    return true;
  }
  skips_past_stroke_limit(cmd, timing, assessment) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, timing, assessment] = $.bindKw(arguments, ["cmd", "timing", "assessment"]);
    const self = this;
    let why, first;
    $.setitem(timing.extra, "stroke_checked", true);
    why = self._stroke_limit(cmd);
    if ((why == null)) {
      return false;
    }
    first = !$.t(self._stroke_capped);
    self._stroke_capped = true;
    self._not_run(cmd);
    if ((assessment != null)) {
      assessment.cancel();
    }
    if (($.eq(cmd.verb, "hold") && $.eq(cmd.args.get("key"), "mouse"))) {
      $m.pop(self._hold_points, $.id(cmd), null);
      self._planned_held.discard("mouse");
    }
    timing.dispatched_t = self.clock.now();
    $.setitem(timing.extra, "verdict", "deny");
    $.setitem(timing.extra, "soft", true);
    $.setitem(timing.extra, "stroke_limit", true);
    $m.append(self.confirmed, ($.fmt(cmd.as_written) + " (skipped: " + $.fmt(why) + ")"));
    if ($.t(first)) {
      $m.append(self.feedback, ($.fmt(cmd.as_written) + " and the rest of that turn were skipped: " + $.fmt(why) + ". One turn draws at most " + $.fmt(MAX_STROKES_PER_TURN) + " strokes and " + $.fmt(MAX_STROKE_POINTS) + " move points in one stroke; look at the new screenshot and draw the rest now."));
      self.print(("  SKIPPED " + $.fmt($.attr(cmd, "raw")) + ": " + $.fmt(why)));
      self._log("stroke_limit", $.kw({ line: $.attr(cmd, "raw"), reason: why }));
    }
    self._finish_timing(timing);
    return true;
  }
  _stroke_limit(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let held, $t1;
    held = ($.t($t1 = (self._held_at != null)) ? $t1 : self.gate.mouse_held());
    if ($.t(self._stroke_capped)) {
      if (($.eq(cmd.verb, "release") && (!$.eq(cmd.args.get("key"), "mouse") || $.t(held)))) {
        return null;
      }
      return "an earlier line went past the drawing limit";
    }
    if (($.eq(cmd.verb, "drag") || ($.eq(cmd.verb, "hold") && $.eq(cmd.args.get("key"), "mouse")))) {
      if ($.ge(self._turn_strokes, MAX_STROKES_PER_TURN)) {
        return ("more than " + $.fmt(MAX_STROKES_PER_TURN) + " strokes in one turn");
      }
      self._turn_strokes = self._turn_strokes + 1;
      if ($.eq(cmd.verb, "hold")) {
        self._stroke_points = 0;
      }
    } else if (($.eq(cmd.verb, "move") && $.t(held))) {
      if ($.ge(self._stroke_points, MAX_STROKE_POINTS)) {
        return ("more than " + $.fmt(MAX_STROKE_POINTS) + " move points in one stroke");
      }
      self._stroke_points = self._stroke_points + 1;
    }
    return null;
  }
  _draw_refusal(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    if ((!$.t(self.cfg.draw) && !$.t(draw.is_legacy(cmd)))) {
      return "this client cannot draw that; use say, point, or plain circle, arrow and highlight lines without labels, ids or options";
    }
    return self.draw_budget.check(cmd, self.clock.now());
  }
  draw_event(kind, ids, by) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [kind, ids, by] = $.bindKw(arguments, ["kind", "ids", "by"]);
    if (ids === undefined) ids = null;
    if (by === undefined) by = "user";
    const self = this;
    let line, $t1;
    if ($.eq(kind, "cleared")) {
      self.draw_budget.cleared();
    } else if ($.eq(kind, "dismissed")) {
      self.draw_budget.dismissed(($.t($t1 = ids) ? $t1 : []));
    }
    line = draw.feedback_line(kind, ids, by);
    if (!$.in_(line, self.feedback)) {
      $m.append(self.feedback, line);
    }
  }
  *_edge_press(cmd, frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, frame] = $.bindKw(arguments, ["cmd", "frame"]);
    const self = this;
    let line, el, edge, x, y, hit, $t1;
    if (((self.table == null) || !$.t(is_browser(($.t($t1 = self.table.app) ? $t1 : self.fresh_front()))))) {
      return null;
    }
    line = cmd.as_written;
    if ($.eq(cmd.verb, "el_press")) {
      el = cmd.args.get("element");
      if ((!$.isinstance(el, $.dict) || !$.in_(el.get("role"), EDGE_PRESS_ROLES) || $.t(el.get("layer")))) {
        return null;
      }
      if (!$.all((function* ($first) { for (const k of $.iter($first)) { yield $.isinstance(el.get(k), $.or_($.int, $.float)); } })($.iter($.tup("x", "y", "w", "h"))))) {
        return null;
      }
      edge = (yield* self._edge_band($.add($.getitem(el, "x"), $.truediv($.getitem(el, "w"), 2)), $.add($.getitem(el, "y"), $.truediv($.getitem(el, "h"), 2)), frame));
      if ((edge == null)) {
        return null;
      }
      return $m.format(EDGE_PRESS, $.kw({ line, n: cmd.args.get("el"), edge, way: ($.eq(edge, "top") ? "up" : "down") }));
    }
    if ((!$.in_(cmd.verb, $.tup("click", "double")) || !$.in_("x", cmd.args) || $.eq(self.space, NORM1000))) {
      return null;
    }
    [x, y] = $.unpack($.tup($.getitem(cmd.args, "x"), $.getitem(cmd.args, "y")), 2);
    hit = self._hit(x, y);
    if (((hit != null) && $.t(hit.get("layer")))) {
      return null;
    }
    edge = (yield* self._edge_band(x, y, frame));
    if ((edge == null)) {
      return null;
    }
    return $m.format(EDGE_CLICK, $.kw({ line, edge, way: ($.eq(edge, "top") ? "up" : "down") }));
  }
  *_edge_band(cx, cy, frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cx, cy, frame] = $.bindKw(arguments, ["cx", "cy", "frame"]);
    const self = this;
    let areas, a, bottom, wins, beside;
    areas = ((self.table != null) ? (() => { const $r = []; for (const a of $.iter(self.table.elements.values())) { if (!($.in_(a.get("role"), WEB_AREA_ROLES) && $.all((function* ($first) { for (const k of $.iter($first)) { yield $.isinstance(a.get(k), $.or_($.int, $.float)); } })($.iter($.tup("x", "y", "w", "h")))) && ($.le($.getitem(a, "x"), cx) && $.le(cx, $.add($.getitem(a, "x"), $.getitem(a, "w")))))) continue; $r.push(a); } return $r; })() : []);
    if ($.t(areas)) {
      a = $.min(areas, $.kw({ key: ((r) => $.mul($.getitem(r, "w"), $.getitem(r, "h"))) }));
      if ($.le(cy, $.add($.getitem(a, "y"), EDGE_PRESS_PX))) {
        return "top";
      }
      bottom = $.add($.getitem(a, "y"), $.getitem(a, "h"));
      if ((($.le($.sub(bottom, EDGE_PRESS_PX), cy) && $.le(cy, $.add(bottom, EDGE_PRESS_PAST_PX))) && $.le(bottom, $.sub(frame.height, EDGE_PRESS_SCREEN_PX)))) {
        return "bottom";
      }
      return null;
    }
    if ($.lt(cy, $.truediv(frame.height, 2))) {
      return null;
    }
    if (((self._edge_windows == null) || !$.eq($.getitem(self._edge_windows, 0), frame.seq))) {
      self._edge_windows = $.tup(frame.seq, (yield* self.target_windows(frame)));
    }
    wins = $.getitem(self._edge_windows, 1);
    if (!$.t(wins)) {
      return null;
    }
    beside = (() => { const $r = []; for (const r of $.iter(wins)) { if (!($.le($.getitem(r, 0), cx) && $.le(cx, $.add($.getitem(r, 0), $.getitem(r, 2))))) continue; $r.push(r); } return $r; })();
    if ($.any((function* ($first) { for (const r of $.iter($first)) { yield ($.lt($.add($.getitem(r, 1), EDGE_PRESS_PX), cy) && $.lt(cy, $.sub($.add($.getitem(r, 1), $.getitem(r, 3)), EDGE_PRESS_PX))); } })($.iter(beside)))) {
      return null;
    }
    if ($.any((function* ($first) { for (const r of $.iter($first)) { yield ($.lt($.getitem(r, 1), cy) && ($.le($.sub($.add($.getitem(r, 1), $.getitem(r, 3)), EDGE_PRESS_PX), cy) && $.le(cy, $.add($.add($.getitem(r, 1), $.getitem(r, 3)), EDGE_PRESS_PAST_PX))) && $.le($.add($.getitem(r, 1), $.getitem(r, 3)), $.sub(frame.height, EDGE_PRESS_SCREEN_PX))); } })($.iter(beside)))) {
      return "bottom";
    }
    return null;
  }
  _mail_body_click(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let subject, n, el, x, y, below, beside;
    if ((!$.in_(cmd.verb, $.tup("click", "double")) || !$.in_("x", cmd.args) || (self.table == null))) {
      return null;
    }
    subject = $.next((function* ($first) { for (const [n, el] of $.iter($first)) { if (!$.t(_mail_subject_row(el))) continue; yield $.tup(n, el); } })($.iter(self.table.elements.items())), null);
    if ((subject == null)) {
      return null;
    }
    [n, el] = $.unpack(subject, 2);
    [x, y] = $.unpack($.tup($.getitem(cmd.args, "x"), $.getitem(cmd.args, "y")), 2);
    below = $.ge(y, $.add($.getitem(el, "y"), $.getitem(el, "h")));
    beside = ($.le($.sub($.getitem(el, "x"), 200), x) && $.le(x, $.add($.add($.getitem(el, "x"), $.getitem(el, "w")), 200)));
    if ((!($.t(below) && $.t(beside)) || (self._hit(x, y) != null))) {
      return null;
    }
    return $m.format(MAIL_BODY_CLICK, $.kw({ line: cmd.as_written, n }));
  }
  _ad_player_press(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let rows, $t1;
    if ((self.table == null)) {
      return null;
    }
    rows = $.list(self.table.elements.values());
    if ($.eq(cmd.verb, "el_press")) {
      if (!$.eq(table_proof.player_state(cmd.args.get("element")), "pause")) {
        return null;
      }
    } else if (($.eq(cmd.verb, "press") && $.eq((() => { const $r = []; for (const k of $.iter(cmd.args.get("keys", $.tup()))) { $r.push($m.lower($.str(k))); } return $r; })(), ["k"]))) {
      if (!$.any((function* ($first) { for (const el of $.iter($first)) { yield $.eq(table_proof.player_state(el), "pause"); } })($.iter(rows)))) {
        return null;
      }
    } else {
      return null;
    }
    if ((done_proof.ad_playing(($.t($t1 = self.task) ? $t1 : ""), rows) == null)) {
      return null;
    }
    return $m.format(AD_PLAYER_PRESS, $.kw({ line: cmd.as_written }));
  }
  _ad_skip_note(table) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table] = $.bindKw(arguments, ["table"]);
    const self = this;
    let skip, $t1;
    if (($.t(self._ad_skip_told) || (table == null))) {
      return null;
    }
    skip = _ad_skip_row(table.elements);
    if (((skip == null) || (done_proof.ad_playing(($.t($t1 = self.task) ? $t1 : ""), $.list(table.elements.values())) == null))) {
      return null;
    }
    self._ad_skip_told = true;
    return $m.format(AD_SKIP_LISTED, $.kw({ n: $.getitem(skip, 0), name: $.getitem(skip, 1) }));
  }
  _undo_send_note(table) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table] = $.bindKw(arguments, ["table"]);
    const self = this;
    let listed, $t1;
    if (($.t(self._undo_send_told) || (table == null) || !$.t(self._send_task_judged(($.t($t1 = self.task) ? $t1 : ""))))) {
      return null;
    }
    listed = $.any((function* ($first) { for (const el of $.iter($first)) { yield ($.isinstance(el, $.dict) && $.in_(el.get("role"), $.tup("AXButton", "button")) && $.eq($m.casefold($m.strip(element_name(el))), "undo send")); } })($.iter(table.elements.values())));
    if ((!$.t(listed) || !$.t(self._confirmed_send_ran()))) {
      return null;
    }
    self._undo_send_told = true;
    return UNDO_SEND_NOTE;
  }
  _result_row_click(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let els, x, y, row;
    if ((!$.in_(cmd.verb, $.tup("click", "double")) || !$.in_("x", cmd.args) || (self.table == null))) {
      return null;
    }
    els = self.table.elements;
    [x, y] = $.unpack($.tup($.getitem(cmd.args, "x"), $.getitem(cmd.args, "y")), 2);
    if (((named_press.results_address(els.values()) == null) || (self._hit(x, y) != null))) {
      return null;
    }
    row = (() => { const $r = []; for (const [n, el] of $.iter(els.items())) { if (!($.in_(el.get("role"), LINK_ROLES) && !$.t(el.get("covered")) && $.gt($.getitem(el, "x"), x) && $.le($.abs($.sub($.add($.getitem(el, "y"), $.truediv($.getitem(el, "h"), 2)), y)), RESULT_ROW_PX))) continue; $r.push($.tup($.sub($.getitem(el, "x"), x), n)); } return $r; })();
    if (!$.t(row)) {
      return null;
    }
    return $m.format(RESULT_ROW_CLICK, $.kw({ line: cmd.as_written, n: $.getitem($.min(row), 1) }));
  }
  _slider_under(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let x, y, hits, _, n, el;
    if (((self.table == null) || $.eq(self.space, NORM1000) || !$.in_("x2", cmd.args))) {
      return null;
    }
    [x, y] = $.unpack($.tup($.getitem(cmd.args, "x2"), $.getitem(cmd.args, "y2")), 2);
    hits = (() => { const $r = []; for (const [n, el] of $.iter(self.table.elements.items())) { if (!($.in_(el.get("role"), SLIDER_ROLES) && !$.t(el.get("covered")) && ($.le($.getitem(el, "x"), x) && $.lt(x, $.add($.getitem(el, "x"), $.getitem(el, "w")))) && ($.le($.getitem(el, "y"), y) && $.lt(y, $.add($.getitem(el, "y"), $.getitem(el, "h")))))) continue; $r.push($.tup($.mul($.getitem(el, "w"), $.getitem(el, "h")), n, el)); } return $r; })();
    if (!$.t(hits)) {
      return null;
    }
    [_, n, el] = $.unpack($.min(hits, $.kw({ key: ((h) => $.tup($.getitem(h, 0), $.getitem(h, 1))) })), 3);
    return $.tup(cmd.as_written, n, $.dict(el));
  }
  _sent_note() {
    const self = this;
    let earlier, when;
    if ($.eq(self._sent_noted, self.task)) {
      return null;
    }
    earlier = (() => { const $r = []; for (const [t, [how, where, _]] of $.iter(self._sent)) { if (!($.lt(t, self._turn_no) && ($.in_("send", where) || $.in_("return", how) || $.in_("enter", how)))) continue; $r.push(t); } return $r; })();
    if (!$.t(earlier)) {
      return null;
    }
    self._sent_noted = self.task;
    when = ($.ge($.getitem(earlier, 0), 1) ? ("turn " + $.fmt($.getitem(earlier, 0))) : "an earlier step");
    return $m.format(SENT_ONCE_NOTE, $.kw({ when }));
  }
  _app_tips(table) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table] = $.bindKw(arguments, ["table"]);
    const self = this;
    let rec, lines, $t1;
    rec = table_proof.record_for(self);
    lines = ($.t(rec.same_task(($.t($t1 = self.task) ? $t1 : ""))) ? $.list($.attr(rec, "lines")) : []);
    return app_tips.due(self.task, table, lines, self._tips_given);
  }
  _reminders_date_note(table) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table] = $.bindKw(arguments, ["table"]);
    const self = this;
    let $t1;
    if (((table == null) || !$.t(names_app("Reminders", ($.t($t1 = table.app) ? $t1 : ""))) || $.eq(self._reminders_noted, self.task))) {
      return null;
    }
    if (!$.any((function* ($first) { for (const el of $.iter($first)) { yield ($.in_(el.get("role"), TEXT_FIELD_ROLES) && $.eq($m.strip(element_name(el)), "Add Date")); } })($.iter(table.elements.values())))) {
      return null;
    }
    self._reminders_noted = self.task;
    return REMINDERS_DATE_NOTE;
  }
  _quick_event_note(table) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table] = $.bindKw(arguments, ["table"]);
    const self = this;
    let m, $t1, $t2;
    if (((table == null) || $.eq(self._quick_event_noted, self.task) || !$.t(names_app("Calendar", ($.t($t1 = table.app) ? $t1 : ""))))) {
      return null;
    }
    if (($.t(self.cfg.dry_run) || !$.eq(resolve_platform(self.cfg.platform), "macos"))) {
      return null;
    }
    m = done_state.EVENT_LENGTH.search(($.t($t2 = self.task) ? $t2 : ""));
    if ((m == null)) {
      return null;
    }
    if (!$.any((function* ($first) { for (const el of $.iter($first)) { yield ($.in_(el.get("id"), QUICK_EVENT_IDS) || $.eq($m.strip(element_name(el)), "New Quick Event")); } })($.iter(table.elements.values())))) {
      return null;
    }
    self._quick_event_noted = self.task;
    return $m.format(QUICK_EVENT_NOTE, $.kw({ length: $m.strip(m.group()) }));
  }
  _slider_drag_note(table) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table] = $.bindKw(arguments, ["table"]);
    const self = this;
    let pending, line, n, before, name, m, el, same, old, new$, left, right, note, pct, p, $t1, $t2, $t3, $t4, $t5, $t6;
    [pending, self._slider_drag] = $.unpack($.tup(self._slider_drag, null), 2);
    if (((pending == null) || (table == null))) {
      return null;
    }
    [line, n, before] = $.unpack(pending, 3);
    name = $m.strip($.str(($.t($t2 = before.get("title")) ? $t2 : ($.t($t1 = before.get("label")) ? $t1 : ""))));
    if ((!$.t(name) || $.in_(name, self._slider_told))) {
      return null;
    }
    for ([m, el] of $.iter(table.elements.items())) {
      same = ($.eq(el.get("role"), before.get("role")) && $.eq($m.strip($.str(($.t($t4 = el.get("title")) ? $t4 : ($.t($t3 = el.get("label")) ? $t3 : "")))), name) && $.le($.abs($.sub($.getitem(el, "x"), $.getitem(before, "x"))), 4) && $.le($.abs($.sub($.getitem(el, "y"), $.getitem(before, "y"))), 4));
      if (!$.t(same)) {
        continue;
      }
      [old, new$] = $.unpack($.tup(before.get("value"), el.get("value")), 2);
      if (((old == null) || (new$ == null) || $.eq($.str(old), $.str(new$)))) {
        return null;
      }
      self._slider_told.add(name);
      [left, right] = $.unpack($.tup($.getitem(before, "x"), $.add($.getitem(before, "x"), $.getitem(before, "w"))), 2);
      note = $m.format(SLIDER_DRAG_NOTE, $.kw({ line, n: m, name, old, new: new$, left, right }));
      if ((((pct = SLIDER_PERCENT.search(($.t($t5 = self.task) ? $t5 : ""))) != null) && ($.le(0, ($t6 = $.int(pct.group(1)))) && $.le($t6, 100)))) {
        p = $.int(pct.group(1));
        note = $.iadd(note, $.add(" ", $m.format(SLIDER_TARGET_NOTE, $.kw({ pct: p, x: $.round($.add(left, $.truediv($.mul($.sub(right, left), p), 100))) }))));
      }
      return note;
    }
    return null;
  }
  _shortcut_mod() {
    const self = this;
    return ($.eq(resolve_platform(self.cfg.platform), "macos") ? "cmd" : "ctrl");
  }
  _help_search_note(cmd, res, focus) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, res, focus] = $.bindKw(arguments, ["cmd", "res", "focus"]);
    const self = this;
    let observed, el, names;
    if (($.t(self._help_search_told) || (res.error != null) || !$.in_(cmd.verb, $.tup("type", "el_type")))) {
      return null;
    }
    observed = ($.isinstance(res.observed, $.dict) ? res.observed : $.dictOf());
    el = ($.eq(cmd.verb, "el_type") ? cmd.args.get("element") : focus);
    names = $.tup(observed.get("focus_name"), ($.isinstance(el, $.dict) ? el.get("title") : null));
    if (!$.in_(HELP_SEARCH_FIELD, names)) {
      return null;
    }
    self._help_search_told = true;
    return HELP_SEARCH_NOTE;
  }
  _copy_note(cmd, res, verdict, focus) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, res, verdict, focus] = $.bindKw(arguments, ["cmd", "res", "verdict", "focus"]);
    const self = this;
    let keys, text, n, start;
    keys = ($.eq(cmd.verb, "press") ? (() => { const $r = $.setOf(); for (const k of $.iter(cmd.args.get("keys", $.tup()))) { $r.add($m.lower($.str(k))); } return $r; })() : $.setOf_());
    if (((res.error != null) || !$.eq(keys, $.setOf(self._shortcut_mod(), "c")))) {
      return null;
    }
    text = $.getattr(res, "copied_text", null);
    if (((text == null) && $.isinstance(res.observed, $.dict))) {
      text = res.observed.get("copied_text");
    }
    if (((text == null) && $.isinstance(res.observed, $.dict) && $.eq(res.observed.get("copy_selection"), "none") && !$.in_("copied", res.observed))) {
      return $m.format(NOTHING_COPIED_NOTE, $.kw({ line: cmd.as_written }));
    }
    if ((!$.isinstance(text, $.str) || !$.t($m.strip(text)))) {
      return null;
    }
    n = $.len(text);
    if (($.t(secure_field(focus)) || $.t(_secret_named(focus)) || $.t(self._secure_focus) || ($.isinstance(res.observed, $.dict) && $.eq(res.observed.get("focus_secure"), "true")) || $.in_(typed_kind(verdict.reason), $.tup("password", "credential")) || $.t(holds_password(text)))) {
      return $m.format(COPIED_COUNT_NOTE, $.kw({ line: cmd.as_written, n }));
    }
    start = $m.join(" ", $m.split(_copied_start(text)));
    if ($.gt($.len(start), COPIED_TEXT_CHARS)) {
      start = $.add($m.rstrip($.slice(start, null, COPIED_TEXT_CHARS)), "...");
    }
    return $m.format(COPIED_TEXT_NOTE, $.kw({ line: cmd.as_written, n, start: $m.replace(start, "\"", "'") }));
  }
  _no_such_command(prose) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [prose] = $.bindKw(arguments, ["prose"]);
    const self = this;
    let out, line, m, word, how;
    out = [];
    for (line of $.iter(prose)) {
      m = re.match("[A-Za-z-]+", $m.strip(line));
      word = ($.t(m) ? $m.lower(m.group(0)) : "");
      how = NO_SUCH_COMMAND.get(word);
      if (((how == null) || $.in_(word, self._verb_told))) {
        continue;
      }
      self._verb_told.add(word);
      $m.append(out, $m.format(NO_SUCH_COMMAND_NOTE, $.kw({ word, how: $m.format(how, $.kw({ mod: self._shortcut_mod() })) })));
    }
    return out;
  }
  _stale_focused_note(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let line, focus, role, name, x, y, hits, _, n, el, el_name, $t1, $t2, $t3;
    if ((!$.in_(cmd.verb, $.tup("click", "double")) || !$.in_("x", cmd.args) || (self.table == null))) {
      return null;
    }
    line = self._line_key(cmd);
    if ($.in_(line, self._stale_told)) {
      return null;
    }
    focus = self.client_focus();
    if (!$.isinstance(focus, $.dict)) {
      return null;
    }
    [role, name] = $.unpack($.tup(focus.get("role"), $m.strip($.str(($.t($t1 = focus.get("title")) ? $t1 : "")))), 2);
    if ((!$.in_(role, TEXT_ROLES) || $.in_(role, $.tup("AXSecureTextField", "password")) || !$.t(name))) {
      return null;
    }
    [x, y] = $.unpack($.tup($.getitem(cmd.args, "x"), $.getitem(cmd.args, "y")), 2);
    hits = (() => { const $r = []; for (const [n, el] of $.iter(self.table.elements.items())) { if (!(!$.t(el.get("covered")) && ($.le($.getitem(el, "x"), x) && $.lt(x, $.add($.getitem(el, "x"), $.getitem(el, "w")))) && ($.le($.getitem(el, "y"), y) && $.lt(y, $.add($.getitem(el, "y"), $.getitem(el, "h")))))) continue; $r.push($.tup($.mul($.getitem(el, "w"), $.getitem(el, "h")), n, el)); } return $r; })();
    if (!$.t(hits)) {
      return null;
    }
    [_, n, el] = $.unpack($.min(hits, $.kw({ key: ((h) => $.tup($.getitem(h, 0), $.getitem(h, 1))) })), 3);
    el_name = $m.strip($.str(($.t($t3 = el.get("title")) ? $t3 : ($.t($t2 = el.get("label")) ? $t2 : ""))));
    if ((!$.eq(el.get("role"), role) || !$.eq($m.casefold(el_name), $m.casefold(name)) || $.t(secure_field(el)))) {
      return null;
    }
    self._stale_told.add(line);
    return $m.format(STALE_FOCUSED_FIELD, $.kw({ line: cmd.as_written, n, name: el_name }));
  }
  _stale_click_hint(cmd, error) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, error] = $.bindKw(arguments, ["cmd", "error"]);
    const self = this;
    let x, y, hits, _, n, el, mark;
    if ((!$.eq($.getitem($m.split($.str(error), ":"), 0), "stale_target") || !$.in_(cmd.verb, $.tup("click", "double")) || !$.in_("x", cmd.args))) {
      return "";
    }
    if (((self.table == null) || $.eq(self.space, NORM1000))) {
      return "";
    }
    [x, y] = $.unpack($.tup($.getitem(cmd.args, "x"), $.getitem(cmd.args, "y")), 2);
    hits = (() => { const $r = []; for (const [n, el] of $.iter(self.table.elements.items())) { if (!(!$.t(el.get("covered")) && !$.in_(el.get("role"), SECURE_ROLES) && ($.le($.getitem(el, "x"), x) && $.lt(x, $.add($.getitem(el, "x"), $.getitem(el, "w")))) && ($.le($.getitem(el, "y"), y) && $.lt(y, $.add($.getitem(el, "y"), $.getitem(el, "h")))))) continue; $r.push($.tup($.mul($.getitem(el, "w"), $.getitem(el, "h")), n, el)); } return $r; })();
    if (!$.t(hits)) {
      return "";
    }
    [_, n, el] = $.unpack($.min(hits, $.kw({ key: ((h) => $.tup($.getitem(h, 0), $.getitem(h, 1))) })), 3);
    mark = ($.fmt(STALE_HINT_MARK) + $.fmt($.len(self._stale_hint_els)) + $.fmt(STALE_HINT_MARK));
    $.setitem(self._stale_hint_els, mark, el);
    return $.add(". The screen there changed after the screenshot this line was written on (a line before it changed it), so nothing was clicked and the lines after it did not run.", mark);
  }
  _stale_suggestion(el, table) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, table] = $.bindKw(arguments, ["el", "table"]);
    const self = this;
    let shown, role, name, rows, m, row;
    shown = function shown(row) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [row] = $.bindKw(arguments, ["row"]);
      let $t1;
      return ($.t($t1 = $m.strip(element_name(row))) ? $t1 : $m.strip(($.isinstance(row.get("value"), $.str) ? row.get("value") : "")));
    };
    [role, name] = $.unpack($.tup(el.get("role"), shown(el)), 2);
    if ((!$.t(name) || $.in_(role, SECURE_ROLES))) {
      return "";
    }
    rows = [];
    if ((table != null)) {
      rows = (() => { const $r = []; for (const [m, row] of $.iter(table.elements.items())) { if (!($.eq(row.get("role"), role) && $.eq(shown(row), name) && !$.t(row.get("covered")))) continue; $r.push($.tup(m, row)); } return $r; })();
    }
    if ($.eq($.len(rows), 1)) {
      [m, row] = $.unpack($.getitem(rows, 0), 2);
      return (" #" + $.fmt(m) + " " + $.fmt(element_describe(row)) + " is there: write press #" + $.fmt(m) + " to press it on the screen as it is when it runs, then the lines that were skipped.");
    }
    return (" It was " + $.fmt(element_describe(el)) + ": to press it, write press " + $.fmt(quote(name)) + " (a press by name finds it on the screen as it is when it runs), then the lines that were skipped.");
  }
  _renumber_stale_hints(table) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table] = $.bindKw(arguments, ["table"]);
    const self = this;
    let i, text, mark;
    if (!$.t(self._stale_hint_els)) {
      return null;
    }
    for ([i, text] of $.iter($.enumerate(self.feedback))) {
      for (mark of $.iter((() => { const $r = []; for (const m of $.iter(self._stale_hint_els)) { if (!$.in_(m, text)) continue; $r.push(m); } return $r; })())) {
        text = $m.replace(text, mark, self._stale_suggestion($m.pop(self._stale_hint_els, mark), table));
      }
      $.setitem(self.feedback, i, text);
    }
    $m.clear(self._stale_hint_els);
  }
  _hit(x, y) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [x, y] = $.bindKw(arguments, ["x", "y"]);
    const self = this;
    return self._hit_in(self.table, x, y);
  }
  static _hit_in(table, x, y) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table, x, y] = $.bindKw(arguments, ["table", "x", "y"]);
    let hits;
    if ((table == null)) {
      return null;
    }
    hits = (() => { const $r = []; for (const [n, el] of $.iter(table.elements.items())) { if (!(!$.t(el.get("covered")) && ($.le($.getitem(el, "x"), x) && $.lt(x, $.add($.getitem(el, "x"), $.getitem(el, "w")))) && ($.le($.getitem(el, "y"), y) && $.lt(y, $.add($.getitem(el, "y"), $.getitem(el, "h")))))) continue; $r.push($.tup($.mul($.getitem(el, "w"), $.getitem(el, "h")), n, el)); } return $r; })();
    return ($.t(hits) ? $.getitem($.min(hits, $.kw({ key: ((h) => $.tup($.getitem(h, 0), $.getitem(h, 1))) })), 2) : null);
  }
  _gate_hits(x, y) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [x, y] = $.bindKw(arguments, ["x", "y"]);
    const self = this;
    let hit, table, hits, pick;
    hit = self._hit(x, y);
    table = self.table;
    if (((table == null) || !$.t(table.offscreen))) {
      return [hit];
    }
    hits = (() => { const $r = []; for (const [i, el] of $.iter($.enumerate([...$.spread(table.elements.values()), ...$.spread(table.offscreen)]))) { if (!(!$.t(el.get("covered")) && ($.le($.getitem(el, "x"), x) && $.lt(x, $.add($.getitem(el, "x"), $.getitem(el, "w")))) && ($.le($.getitem(el, "y"), y) && $.lt(y, $.add($.getitem(el, "y"), $.getitem(el, "h")))))) continue; $r.push($.tup($.mul($.getitem(el, "w"), $.getitem(el, "h")), i, el)); } return $r; })();
    pick = ($.t(hits) ? $.getitem($.min(hits, $.kw({ key: ((h) => $.tup($.getitem(h, 0), $.getitem(h, 1))) })), 2) : null);
    return (((pick == null) || (pick === hit)) ? [hit] : [hit, pick]);
  }
  _table_changed(table) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table] = $.bindKw(arguments, ["table"]);
    const self = this;
    let latest, newest;
    if (((table == null) || (self.table !== table) || $.t(self._table_blind()) || (self._newer_table() != null))) {
      return true;
    }
    latest = ((self.elements != null) ? $.getattr(self.elements, "latest", null) : null);
    if (((latest != null) && (latest !== table) && !$.eq(latest.table, table.table))) {
      return true;
    }
    newest = (($.getattr(self, "ring", null) != null) ? self.ring.newest() : null);
    return ((newest != null) && !$.t(table.fits(newest.width, newest.height)));
  }
  _point_is_unambiguous(table, n, el, x, y) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table, n, el, x, y] = $.bindKw(arguments, ["table", "n", "el", "x", "y"]);
    const self = this;
    let area, ex1, ey1, _ambiguous, m, other, off;
    if (!(($.le($.getitem(el, "x"), x) && $.lt(x, $.add($.getitem(el, "x"), $.getitem(el, "w")))) && ($.le($.getitem(el, "y"), y) && $.lt(y, $.add($.getitem(el, "y"), $.getitem(el, "h")))))) {
      return false;
    }
    if (!$.eq(self._gate_hits(x, y), [el])) {
      return false;
    }
    area = $.mul($.getitem(el, "w"), $.getitem(el, "h"));
    [ex1, ey1] = $.unpack($.tup($.add($.getitem(el, "x"), $.getitem(el, "w")), $.add($.getitem(el, "y"), $.getitem(el, "h"))), 2);
    _ambiguous = function _ambiguous(other) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [other] = $.bindKw(arguments, ["other"]);
      let role, contains;
      if ($.t(other.get("covered"))) {
        return false;
      }
      if (!(($.le($.getitem(other, "x"), x) && $.lt(x, $.add($.getitem(other, "x"), $.getitem(other, "w")))) && ($.le($.getitem(other, "y"), y) && $.lt(y, $.add($.getitem(other, "y"), $.getitem(other, "h")))))) {
        return false;
      }
      role = other.get("role");
      if ($.t(secure_field(other))) {
        return true;
      }
      if ($.le($.mul($.getitem(other, "w"), $.getitem(other, "h")), area)) {
        return true;
      }
      if (($.in_(role, TEXT_ROLES) || $.in_(role, PROMOTE_BLOCKING_ROLES))) {
        return true;
      }
      if ($.in_(role, CONTAINING_ACTIONABLE)) {
        contains = ($.le($.getitem(other, "x"), $.getitem(el, "x")) && $.le($.getitem(other, "y"), $.getitem(el, "y")) && $.ge($.add($.getitem(other, "x"), $.getitem(other, "w")), ex1) && $.ge($.add($.getitem(other, "y"), $.getitem(other, "h")), ey1));
        return !($.t(contains) && $.eq(other.get("layer"), el.get("layer")));
      }
      return false;
    };
    for ([m, other] of $.iter(table.elements.items())) {
      if ((!$.eq(m, n) && $.t(_ambiguous(other)))) {
        return false;
      }
    }
    for (off of $.iter(table.offscreen)) {
      if ($.t(_ambiguous(off))) {
        return false;
      }
    }
    return true;
  }
  _promoted_stale(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let table, cf;
    if (!$.t(cmd.args.get("promoted"))) {
      return false;
    }
    if (!$.t(self.cfg.background)) {
      return true;
    }
    table = self.table;
    if (($.t(self._table_changed(table)) || (table == null) || !$.eq(table.table, cmd.args.get("table")))) {
      return true;
    }
    if ((table.get(cmd.args.get("el")) !== cmd.args.get("element"))) {
      return true;
    }
    if (($.t(self._focus_unknown_after_switch()) || $.t(self._focus_report_pending()))) {
      return true;
    }
    if (($.t(self._planned_held) || $.t(self.gate.held_keys()) || $.t(self.gate.mouse_held()))) {
      return true;
    }
    if (!$.t(cmd.args.get("secure_confirmed"))) {
      if (($.t(self._secure_focus) || (self._reported_secure_focus() != null))) {
        return true;
      }
      if ((((cf = self.client_focus()) != null) && $.t(secure_field(cf)))) {
        return true;
      }
    }
    return false;
  }
  _overlap_margin(table) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table] = $.bindKw(arguments, ["table"]);
    const self = this;
    let px_per_pt_x, px_per_pt_y, ring, frame, w_pt, h_pt, d, region, session, displays, info, tw, th, $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8;
    $t1 = 1.0;
    px_per_pt_x = $t1;
    px_per_pt_y = $t1;
    ring = $.getattr(self, "ring", null);
    frame = ((ring != null) ? ring.newest() : null);
    if (((frame != null) && $.eq($.tup(frame.width, frame.height), $.tup(table.width, table.height)))) {
      $t2 = null;
      w_pt = $t2;
      h_pt = $t2;
      d = frame.display;
      if (((d != null) && $.gt(d.width_pt, 0) && $.gt(d.height_pt, 0))) {
        [w_pt, h_pt] = $.unpack($.tup(d.width_pt, d.height_pt), 2);
      } else {
        region = frame.meta.get("region");
        if (($.isinstance(region, $.list) && $.eq($.len(region), 4) && $.all((function* ($first) { for (const v of $.iter($first)) { yield ($.t($t5 = $.isinstance(v, $.tup($.int, $.float))) ? ($.t($t4 = !$.isinstance(v, $.bool)) ? ($.t($t3 = math.isfinite(v)) ? $.gt(v, 0) : $t3) : $t4) : $t5); } })($.iter($.slice(region, 2)))))) {
          [w_pt, h_pt] = $.unpack($.tup($.float($.getitem(region, 2)), $.float($.getitem(region, 3))), 2);
        } else {
          session = $.getattr($.getattr(self, "executor", null), "s", null);
          displays = $.getattr(session, "displays", null);
          info = ($.isinstance(displays, $.dict) ? displays.get(frame.meta.get("display")) : null);
          if ($.isinstance(info, $.dict)) {
            [tw, th] = $.unpack($.tup(info.get("width_pt"), info.get("height_pt")), 2);
            if ($.all((function* ($first) { for (const v of $.iter($first)) { yield ($.t($t8 = $.isinstance(v, $.tup($.int, $.float))) ? ($.t($t7 = !$.isinstance(v, $.bool)) ? ($.t($t6 = math.isfinite(v)) ? $.gt(v, 0) : $t6) : $t7) : $t8); } })($.iter($.tup(tw, th))))) {
              [w_pt, h_pt] = $.unpack($.tup($.float(tw), $.float(th)), 2);
            }
          }
        }
      }
      if (($.t(w_pt) && $.t(h_pt))) {
        [px_per_pt_x, px_per_pt_y] = $.unpack($.tup($.truediv(table.width, w_pt), $.truediv(table.height, h_pt)), 2);
      }
    }
    return $.tup($.max(2, $.add(math.ceil($.mul(1.5, px_per_pt_x)), 1)), $.max(2, $.add(math.ceil($.mul(1.5, px_per_pt_y)), 1)));
  }
  _type_target_for(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let table, cf, v, a, x, y, hits, _, n, el, dx, dy, cx, cy, mx, my;
    if (($.t(self.cfg.guide) || !$.t(self.cfg.background) || !$.eq(resolve_platform(self.cfg.platform), "macos"))) {
      return null;
    }
    table = self.table;
    if ($.t(self._table_changed(table))) {
      return null;
    }
    if (!(table != null)) throw $.AssertionError();
    if ($.t(table.truncated)) {
      return null;
    }
    if (($.t(self._focus_unknown_after_switch()) || $.t(self._secure_focus) || (self._reported_secure_focus() != null))) {
      return null;
    }
    if ((((cf = self.client_focus()) != null) && $.t(secure_field(cf)))) {
      return null;
    }
    if (($.t(self._planned_held) || $.t(self.gate.held_keys()) || $.t(self.gate.mouse_held()))) {
      return null;
    }
    [v, a] = $.unpack($.tup(cmd.verb, cmd.args), 2);
    if ($.eq(v, "click")) {
      if ((!$.in_("x", a) || !$.eq(a.get("button", "left"), "left") || !$.eq(a.get("count", 1), 1))) {
        return null;
      }
      [x, y] = $.unpack($.tup($.getitem(a, "x"), $.getitem(a, "y")), 2);
      hits = (() => { const $r = []; for (const [n, el] of $.iter(table.elements.items())) { if (!(!$.t(el.get("covered")) && ($.le($.getitem(el, "x"), x) && $.lt(x, $.add($.getitem(el, "x"), $.getitem(el, "w")))) && ($.le($.getitem(el, "y"), y) && $.lt(y, $.add($.getitem(el, "y"), $.getitem(el, "h")))))) continue; $r.push($.tup($.mul($.getitem(el, "w"), $.getitem(el, "h")), n, el)); } return $r; })();
      if (!$.t(hits)) {
        return null;
      }
      [_, n, el] = $.unpack($.min(hits, $.kw({ key: ((h) => $.tup($.getitem(h, 0), $.getitem(h, 1))) })), 3);
      for (dx of $.iter($.tup(-1, 0, 1))) {
        for (dy of $.iter($.tup(-1, 0, 1))) {
          if (!$.t(self._point_is_unambiguous(table, n, el, $.add(x, dx), $.add(y, dy)))) {
            return null;
          }
        }
      }
    } else if ($.in_(v, $.tup("el_press", "el_focus"))) {
      [n, el] = $.unpack($.tup(a.get("el"), a.get("element")), 2);
      if ((!$.eq(a.get("table"), table.table) || !$.isinstance(n, $.int) || (table.get(n) !== el))) {
        return null;
      }
    } else {
      return null;
    }
    if (!$.isinstance(el, $.dict)) {
      return null;
    }
    if ((!$.in_(el.get("role"), MAC_TYPE_ROLES) || $.t(secure_field(el)))) {
      return null;
    }
    if (($.t(el.get("covered")) || (el.get("enabled") === false))) {
      return null;
    }
    if (($.le(el.get("w", 0), 0) || $.le(el.get("h", 0), 0))) {
      return null;
    }
    if (($.lt($.getitem(el, "x"), 0) || $.lt($.getitem(el, "y"), 0) || $.ge($.add($.getitem(el, "x"), $.getitem(el, "w")), $.sub(table.width, 2)) || $.ge($.add($.getitem(el, "y"), $.getitem(el, "h")), $.sub(table.height, 2)))) {
      return null;
    }
    [cx, cy] = $.unpack($.tup($.add($.getitem(el, "x"), $.floordiv($.getitem(el, "w"), 2)), $.add($.getitem(el, "y"), $.floordiv($.getitem(el, "h"), 2))), 2);
    [mx, my] = $.unpack(self._overlap_margin(table), 2);
    for (dx of $.iter($.range($.neg(mx), $.add(mx, 1)))) {
      for (dy of $.iter($.range($.neg(my), $.add(my, 1)))) {
        if (!$.t(self._point_is_unambiguous(table, n, el, $.add(cx, dx), $.add(cy, dy)))) {
          return null;
        }
      }
    }
    return $.tup(table, n, el);
  }
  _promoted_posted_nothing(cmd, error) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, error] = $.bindKw(arguments, ["cmd", "error"]);
    const self = this;
    let code, $t1;
    if ((!$.t(cmd.args.get("promoted")) || !$.t(error))) {
      return false;
    }
    if ($.t(self._promoted_aborted)) {
      return true;
    }
    code = $m.strip($.getitem($m.split(error, ":", 1), 0));
    if ($.eq(code, "stale_target")) {
      return false;
    }
    return ($.t($t1 = $.in_(code, PROMOTED_NO_INPUT_CODES)) ? $t1 : self._posted_nothing(cmd, error));
  }
  _promoted_unsent(cmd, res) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, res] = $.bindKw(arguments, ["cmd", "res"]);
    const self = this;
    let s;
    if ((!$.t(cmd.args.get("promoted")) || (res.error == null))) {
      return false;
    }
    s = $.getattr(self.executor, "s", null);
    if (($.t(self._promoted_aborted) || ((s != null) && !$.eq($.getattr(s, "sent_cmd_id", null), $.getattr(s, "cmd_id", null))))) {
      self._promoted_aborted = true;
      return true;
    }
    return self._promoted_posted_nothing(cmd, res.error);
  }
  _promote_type(cmd, target) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, target] = $.bindKw(arguments, ["cmd", "target"]);
    const self = this;
    let table, n, el, cf, text;
    if ((!$.eq(cmd.verb, "type") || !$.t(plain_line($.getitem(cmd.args, "text"))))) {
      return null;
    }
    if (($.t(self.cfg.guide) || !$.t(self.cfg.background) || !$.eq(resolve_platform(self.cfg.platform), "macos"))) {
      return null;
    }
    [table, n, el] = $.unpack(target, 3);
    if (($.t(self._table_changed(table)) || (table.get(n) !== el))) {
      return null;
    }
    if (($.t(self._focus_unknown_after_switch()) || $.t(self._focus_report_pending()) || $.t(self._secure_focus) || (self._reported_secure_focus() != null))) {
      return null;
    }
    if ((((cf = self.client_focus()) != null) && $.t(secure_field(cf)))) {
      return null;
    }
    if (($.t(self._planned_held) || $.t(self.gate.held_keys()) || $.t(self.gate.mouse_held()))) {
      return null;
    }
    text = $.getitem(cmd.args, "text");
    return Command("el_type", $.dictOf(["el", n], ["element", el], ["table", table.table], ["text", text], ["promoted", true]), ("type #" + $.fmt(n) + " " + $.fmt(quote(text))), $.attr(cmd, "index"), $.kw({ source: cmd.as_written }));
  }
  static _strictest(a, b) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [a, b] = $.bindKw(arguments, ["a", "b"]);
    let rank;
    if ((b == null)) {
      return a;
    }
    rank = $.dictOf(["allow", 0], ["confirm", 1], ["deny", 2]);
    if ($.gt($.tup(rank.get(b.action, 2), b.force), $.tup(rank.get(a.action, 2), a.force))) {
      if ((($.attr(b, "risk") == null) && ($.attr(a, "risk") != null))) {
        return replace(b, $.kw({ risk: $.attr(a, "risk"), decision_ms: a.decision_ms, backend: a.backend }));
      }
      return b;
    }
    return a;
  }
  _escalate_promoted(cmd, context, plan, base) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, context, plan, base] = $.bindKw(arguments, ["cmd", "context", "plan", "base"]);
    const self = this;
    let gate, held, targets, app, screen, out, why, floor, $t1;
    gate = self.gate;
    held = plan.get("held", $.tup());
    targets = plan.get("targets", $.tup());
    app = plan.get("app");
    screen = plan.get("screen", $.tup());
    out = replace(base, $.kw({ fast: false }));
    out = self._strictest(out, gate.rule_check(cmd, held));
    out = self._strictest(out, gate.system_check(cmd, held, "", targets, $.kw({ app, screen })));
    out = self._strictest(out, gate.permission_check(cmd, "", targets, app, screen));
    if ($.t((why = gate.always_ask(cmd, "", targets, context, screen)))) {
      out = self._strictest(out, Verdict("confirm", ("always asks: " + $.fmt(why)), $.attr(base, "risk"), base.decision_ms, base.backend, $.kw({ force: true })));
    }
    if ($.eq(base.action, "allow")) {
      floor = ($.t($t1 = gate.floor(cmd, "", targets)) ? $t1 : empties_bin_target(gate._elements(cmd, targets), "", screen, app, context));
      if ($.t(floor)) {
        out = self._strictest(out, Verdict("confirm", floor, $.attr(base, "risk"), base.decision_ms, base.backend));
      }
    }
    return out;
  }
  *_assess_promoted(cmd, orig, frame, context, plan) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, orig, frame, context, plan] = $.bindKw(arguments, ["cmd", "orig", "frame", "context", "plan"]);
    const self = this;
    let base;
    base = (yield* self.gate.assess(orig, frame, context, $.kw({ allow_fast: false, ...$.obj(plan) })));
    return self._escalate_promoted(cmd, context, plan, base);
  }
  _note_element(cmd, status) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, status] = $.bindKw(arguments, ["cmd", "status"]);
    const self = this;
    let what;
    $m.append(self.confirmed, ($.fmt(cmd.as_written) + " (" + $.fmt(status) + ")"));
    if ($.t((what = element_text(cmd)))) {
      $.setitem(self._confirmed_named, ($.len(self.confirmed) - 1), ($.fmt(element_report(cmd, what, status)) + " (" + $.fmt(status) + ")"));
    }
  }
  _note_row_click(cmd, res) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, res] = $.bindKw(arguments, ["cmd", "res"]);
    const self = this;
    let el, observed, row, parts, x, y, w, h, ack_t, before, $t1;
    el = ($.eq(cmd.verb, "el_press") ? cmd.args.get("element") : null);
    observed = ($.isinstance(res.observed, $.dict) ? res.observed : $.dictOf());
    if ((!$.isinstance(el, $.dict) || !$.eq(observed.get("text_click"), "web"))) {
      return null;
    }
    row = observed.get("row");
    parts = ($.isinstance(row, $.str) ? $m.split(row, ",") : []);
    try {
      if ($.eq($.len(parts), 4)) {
        [x, y, w, h] = $.unpack((function* ($first) { for (const p of $.iter($first)) { yield $.int(p); } })($.iter(parts)), 4);
      } else {
        [x, y, w, h] = $.unpack((function* ($first) { for (const k of $.iter($first)) { yield $.int($.getitem(el, k)); } })($.iter($.tup("x", "y", "w", "h"))), 4);
      }
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.KeyError) || $.isinstance($e, $.TypeError) || $.isinstance($e, $.ValueError)) {
        return null;
      } else {
        throw $e1;
      }
    }
    if (($.le(w, 0) || $.le(h, 0))) {
      return null;
    }
    ack_t = ((res.posted_t != null) ? res.posted_t : self.clock.now());
    before = $.getattr(self, "_frame_before_send", null);
    self._row_redraw = RowRedraw($.tup(x, y, w, h), $.tup($.add(x, $.floordiv(w, 2)), $.add(y, $.floordiv(h, 2))), before, ack_t, ($.len(self.confirmed) - 1));
  }
  _amend_status(index, note) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [index, note] = $.bindKw(arguments, ["index", "note"]);
    const self = this;
    let book, key, line;
    if (!($.le(0, index) && $.lt(index, $.len(self.confirmed)))) {
      return null;
    }
    for ([book, key] of $.iter($.tup($.tup(self.confirmed, index), $.tup(self._confirmed_named, index)))) {
      line = (((book === self.confirmed) || $.in_(key, book)) ? $.getitem(book, key) : null);
      if (($.isinstance(line, $.str) && $m.endswith(line, ")"))) {
        $.setitem(book, key, $.add($.add($.slice(line, null, -1), note), ")"));
      }
    }
  }
  *_waits_before_planning(frames, frame, table) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frames, frame, table] = $.bindKw(arguments, ["frames", "frame", "table"]);
    const self = this;
    let until;
    [frames, frame, table] = $.unpack((yield* self._frames_after_results(frames, frame, table)), 3);
    until = $.add(self.clock.now(), TURN_WAIT_S);
    if ((self._row_redraw != null)) {
      [frames, frame, table] = $.unpack((yield* self._frames_after_row_redraw(frames, frame, table, until)), 3);
    }
    if ($.t(self._view_moved)) {
      self._view_moved = false;
      if (((table == null) || !$.eq(table.table, self._table_before_move))) {
        [frames, frame, table] = $.unpack((yield* self._frames_after_table(frames, frame, table, until)), 3);
      }
    }
    return $.tup(frames, frame, table);
  }
  static _page_of(table) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table] = $.bindKw(arguments, ["table"]);
    let els, links;
    els = table.elements.values();
    links = $.frozenset((function* ($first) { for (const el of $.iter($first)) { if (!$.in_(el.get("role"), LINK_ROLES)) continue; yield element_name(el); } })($.iter(els)));
    return $.tup(named_press.results_address(els), links);
  }
  *_frames_after_results(frames, frame, table) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frames, frame, table] = $.bindKw(arguments, ["frames", "frame", "table"]);
    const self = this;
    let was, sent, page, loading, t0, end, left, newer, waited;
    [was, sent] = $.unpack($.tup(self._planned_page, self._return_t), 2);
    page = ((table != null) ? self._page_of(table) : null);
    self._planned_page = page;
    if (((self.elements == null) || (was == null) || (page == null) || (sent == null))) {
      return $.tup(frames, frame, table);
    }
    loading = function loading(p) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [p] = $.bindKw(arguments, ["p"]);
      return (($.getitem(p, 0) != null) && !$.eq($.getitem(p, 0), $.getitem(was, 0)) && $.le($.getitem(p, 1), $.getitem(was, 1)));
    };
    if (!$.t(loading(page))) {
      return $.tup(frames, frame, table);
    }
    [t0, end] = $.unpack($.tup(self.clock.now(), $.add(sent, RESULTS_WAIT_S)), 2);
    while (($.t(loading(page)) && !$.t(self._stopping()) && $.gt((left = $.sub(end, self.clock.now())), 0))) {
      yield* asyncio.sleep($.min(0.05, left));
      newer = self.elements.for_frame(frame.width, frame.height);
      if (((newer != null) && !$.eq(newer.table, table.table))) {
        [table, page] = $.unpack($.tup(newer, self._page_of(newer)), 2);
      }
    }
    waited = $.round($.sub(self.clock.now(), t0), 3);
    self._log("results_wait", $.kw({ frame_seq: frame.seq, waited_s: waited, found: !$.t(loading(page)) }));
    frames = self.ring.latest(self.cfg.frames_per_turn);
    frame = $.getitem(frames, -1);
    table = (yield* self.elements.wait_for(frame.seq, frame.width, frame.height));
    self._planned_page = ((table != null) ? self._page_of(table) : page);
    return $.tup(frames, frame, table);
  }
  *_frames_after_row_redraw(frames, frame, table, until) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frames, frame, table, until] = $.bindKw(arguments, ["frames", "frame", "table", "until"]);
    const self = this;
    let r, size, recent, ref, t0, seen, early, got, checked, deadline, moved, left, waited, newest, i, $t1;
    [r, self._row_redraw] = $.unpack($.tup(self._row_redraw, null), 2);
    if (((r == null) || $.t(self.killswitch.stopped))) {
      return $.tup(frames, frame, table);
    }
    size = $.tup(frame.width, frame.height);
    recent = (() => { const $r = []; for (const f of $.iter(self.ring.latest($.add(self.cfg.frames_per_turn, 16)))) { if (!$.eq($.tup(f.width, f.height), size)) continue; $r.push(f); } return $r; })();
    ref = $.next((function* ($first) { for (const f of $.iter($first)) { if (!$.le(f.t, r.ack_t)) continue; yield f; } })($.iter($.reversed(recent))), null);
    t0 = self.clock.now();
    [seen, early, got] = $.unpack($.tup(false, false, null), 3);
    if (((ref != null) && (r.before != null) && (ref !== r.before))) {
      $t1 = band_changed(r.before.jpeg, ref.jpeg, r.rect, size, r.click);
      early = $t1;
      seen = $t1;
    }
    if (((ref != null) && !$.t(early))) {
      checked = $.setOf_();
      deadline = $.min($.add(r.ack_t, REDRAW_WAIT_S), until);
      moved = r.ack_t;
      while (!$.t(self.killswitch.stopped)) {
        left = $.sub($.min(deadline, $.add(moved, REDRAW_QUIET_S)), self.clock.now());
        if ($.le(left, 0)) {
          break;
        }
        got = (yield* self.ring.wait_for(((f) => ($.gt(f.t, r.ack_t) && !$.in_($.id(f), checked) && $.eq($.tup(f.width, f.height), size))), left));
        if ((got == null)) {
          break;
        }
        checked.add($.id(got));
        if ($.t(band_changed(ref.jpeg, got.jpeg, r.rect, size, r.click))) {
          seen = true;
          break;
        }
        if ($.t(got.changed)) {
          moved = $.max(moved, got.t);
        }
      }
    }
    waited = $.round($.max(0.0, $.sub(self.clock.now(), t0)), 3);
    self._amend_status($.attr(r, "index"), ($.t(seen) ? ROW_CHANGED_NOTE : ROW_UNCHANGED_NOTE));
    self._log("row_redraw_wait", $.kw({ frame_seq: frame.seq, waited_s: waited, seen, early }));
    if ((!$.t(seen) || $.t(early) || (got == null) || (self.elements == null))) {
      return $.tup(frames, frame, table);
    }
    newest = self.ring.latest($.add(self.cfg.frames_per_turn, 16));
    i = $.next((function* ($first) { for (const [i, f] of $.iter($first)) { if (!(f === got)) continue; yield i; } })($.iter($.enumerate(newest))), null);
    if ((i == null)) {
      return $.tup(frames, frame, table);
    }
    frames = $.slice(newest, $.max(0, $.sub($.add(i, 1), self.cfg.frames_per_turn)), $.add(i, 1));
    frame = $.getitem(frames, -1);
    table = (yield* self.elements.wait_for(frame.seq, frame.width, frame.height));
    return $.tup(frames, frame, table);
  }
  _planner_history(last) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [last] = $.bindKw(arguments, ["last"]);
    if (last === undefined) last = 12;
    const self = this;
    let start;
    start = $.max(0, $.sub($.len(self.confirmed), last));
    return (() => { const $r = []; for (const [i, c] of $.iter($.enumerate($.slice(self.confirmed, start), start))) { $r.push(self._confirmed_named.get(i, c)); } return $r; })();
  }
  _names_in_history(last) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [last] = $.bindKw(arguments, ["last"]);
    if (last === undefined) last = 12;
    const self = this;
    return $.any((function* ($first) { for (const i of $.iter($first)) { yield $.in_(i, self._confirmed_named); } })($.iter($.range($.max(0, $.sub($.len(self.confirmed), last)), $.len(self.confirmed)))));
  }
  _under(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let el;
    if ((!$.in_(cmd.verb, $.tup("click", "double")) || !$.in_("x", cmd.args))) {
      return "";
    }
    el = self._hit($.getitem(cmd.args, "x"), $.getitem(cmd.args, "y"));
    return ($.t(el) ? element_describe(el) : "");
  }
  client_focus() {
    const self = this;
    return null;
  }
  _focus_mover_feedback(cmd, res) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, res] = $.bindKw(arguments, ["cmd", "res"]);
    const self = this;
    let observed, mover;
    observed = ($.isinstance(res.observed, $.dict) ? res.observed : $.dictOf());
    if (((res.error == null) && ($.eq(observed.get("focus_changed"), "true") || $.t(self._opens_window(cmd))))) {
      self._turn_focus_mover = $.attr(cmd, "raw");
      return null;
    }
    mover = self._turn_focus_mover;
    if ((!$.eq(res.error, "stale_target") || !$.t(mover) || !$.in_(cmd.verb, $.tup("type", "press", "hold")))) {
      return null;
    }
    self._turn_focus_mover = null;
    if ($.t(self._same_key(mover, $.attr(cmd, "raw")))) {
      $m.append(self.feedback, $m.format(FOCUS_MOVER_SAME_KEY, $.kw({ line: $.attr(cmd, "raw") })));
      return null;
    }
    $m.append(self.feedback, $m.format(FOCUS_MOVER_FEEDBACK, $.kw({ line: $.attr(cmd, "raw"), mover })));
  }
  static _same_key(a, b) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [a, b] = $.bindKw(arguments, ["a", "b"]);
    let pa, pb;
    [pa, pb] = $.unpack($.tup($m.split(a), $m.split(b)), 2);
    if ((!$.eq($.len(pa), 2) || !$.eq($.len(pb), 2) || !$.eq($.getitem(pa, 0), "press") || !$.eq($.getitem(pb, 0), "press"))) {
      return false;
    }
    return $.eq($.setOf_($m.split($m.lower($.getitem(pa, 1)), "+")), $.setOf_($m.split($m.lower($.getitem(pb, 1)), "+")));
  }
  _opens_window(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let keys, mod;
    if ($.eq(cmd.verb, "open")) {
      return true;
    }
    keys = ($.eq(cmd.verb, "press") ? (() => { const $r = $.setOf(); for (const k of $.iter(cmd.args.get("keys", $.tup()))) { $r.add($m.lower($.str(k))); } return $r; })() : $.setOf_());
    mod = self._shortcut_mod();
    return $.any((function* ($first) { for (const k of $.iter($first)) { yield $.eq(keys, $.setOf(mod, k)); } })($.iter($.tup("n", "t", "l"))));
  }
  _click_then_type_feedback(cmd, res) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, res] = $.bindKw(arguments, ["cmd", "res"]);
    const self = this;
    let v, el, $t1, $t2, $t3, $t4, $t5;
    v = cmd.verb;
    if (($.in_(v, $.tup("click", "double")) && $.in_("x", cmd.args))) {
      el = ((res.error == null) ? self._hit($.getitem(cmd.args, "x"), $.getitem(cmd.args, "y")) : null);
      self._clicked_full_field = $.bool(($.t($t5 = (el != null)) ? ($.t($t4 = text_input(el)) ? ($.t($t3 = !$.t(secure_field(el))) ? ($.t($t2 = !$.in_(el.get("role"), SECURE_ROLES)) ? $m.strip($.str(($.t($t1 = el.get("value")) ? $t1 : ""))) : $t2) : $t3) : $t4) : $t5));
      return null;
    }
    if ($.eq(v, "type")) {
      if (((res.error == null) && $.t(self._clicked_full_field) && !$.t(self._click_type_noted))) {
        self._click_type_noted = true;
        $m.append(self.feedback, CLICK_THEN_TYPE_FEEDBACK);
      }
      return null;
    }
    if (($.in_(v, $.tup("press", "hold")) || $.t(moves_focus(cmd)))) {
      self._clicked_full_field = false;
    }
  }
  _reported_secure_focus() {
    const self = this;
    return null;
  }
  _focus_report_pending() {
    const self = this;
    return false;
  }
  *_await_promotion_focus() {
    const self = this;
    return null;
  }
  _note_focus_moved() {
    const self = this;
    self._focus_moved_t = time.monotonic();
  }
  _focus_stayed(cmd, res) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, res] = $.bindKw(arguments, ["cmd", "res"]);
    const self = this;
    return pointer_refused_unposted(cmd, res);
  }
  _readback_kind(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    if ((!$.t(self.cfg.read_back) || $.t(self.cfg.dry_run) || $.t(self.cfg.guide))) {
      return null;
    }
    if (!$.t($.getattr(self, "_rb_said", false))) {
      self._rb_said = true;
      self._log("read_back_config", $.kw({ on: true, stop_on_change: $.bool(self.cfg.read_back_stop_on_change) }));
    }
    return readback.kind_of(cmd, self.client_focus());
  }
  _readback_arrows(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let keys, $t1;
    if ((!$.t(self.cfg.read_back) || $.t(self.cfg.dry_run) || $.t(self.cfg.guide) || !$.eq(cmd.verb, "press"))) {
      return false;
    }
    keys = (() => { const $r = $.setOf(); for (const k of $.iter(($.t($t1 = cmd.args.get("keys")) ? $t1 : $.tup()))) { $r.add($m.lower($.str(k))); } return $r; })();
    return ($.bool(keys) && $.le(keys, readback.ARROWS));
  }
  *_readback_focus_settled(cmd, kind, when, status) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, kind, when, status] = $.bindKw(arguments, ["cmd", "kind", "when", "status"]);
    if (status === undefined) status = "skipped";
    const self = this;
    let t0;
    if (($.eq(kind, "change") || !$.t(self.focus_due()))) {
      return true;
    }
    t0 = time.monotonic();
    yield* self.await_focus();
    while (($.t(self.focus_due()) && !$.t(self._stopping()) && $.lt($.sub(time.monotonic(), t0), READBACK_FOCUS_WAIT_S))) {
      yield* asyncio.sleep(0.05);
    }
    if (!$.t(self.focus_due())) {
      return true;
    }
    self._log("read_back", $.kw({ verb: cmd.verb, kind, status, why: ("focus_due_" + $.fmt(when)), waited_s: $.round($.sub(time.monotonic(), t0), 3) }));
    return false;
  }
  *_readback_read(limit_s) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [limit_s] = $.bindKw(arguments, ["limit_s"]);
    const self = this;
    let $t1, $t2, $t3, $t4;
    if ($.t(self._stopping())) {
      return null;
    }
    try {
      $t1 = asyncio.timeout(limit_s);
      yield* $t1.__aenter__();
      $t2 = true;
      try {
        return (yield* self.read_controls());
      } catch ($e3) {
        $t2 = false;
        if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
      } finally {
        if ($t2) yield* $t1.__aexit__(null, null, null);
      }
    } catch ($e4) {
      const $e = $.exc($e4);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e4;
      }
    }
  }
  *_readback_before(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let kind, settled, target, before, text, $t1, $t2;
    self._rb = null;
    kind = self._readback_kind(cmd);
    if (((kind == null) && $.t(self._readback_arrows(cmd)) && $.t(self.focus_due()))) {
      if ($.t((yield* self._readback_focus_settled(cmd, "value", "before")))) {
        kind = self._readback_kind(cmd);
      }
    }
    if ((kind == null)) {
      return null;
    }
    settled = true;
    if (($.eq(kind, "value") && !$.t((yield* self._readback_focus_settled(cmd, kind, "before"))))) {
      return null;
    }
    if ($.eq(kind, "text")) {
      settled = (yield* self._readback_focus_settled(cmd, kind, "before", $.kw({ status: "no_read_before" })));
    }
    target = ($.t($t1 = command_element(cmd)) ? $t1 : ($.in_(kind, $.tup("value", "text")) ? self.client_focus() : null));
    before = null;
    text = $.str(($.t($t2 = cmd.args.get("text")) ? $t2 : ""));
    if (($.t(settled) && !($.eq(kind, "text") && ($.t(readback.leaves_field(text)) || $.t(readback.is_secure(target)))))) {
      before = (yield* self._readback_read($.truediv(readback.READBACK_WAIT_S, 2)));
      if (((before == null) && !$.eq(kind, "text"))) {
        self._log("read_back", $.kw({ verb: cmd.verb, kind, status: "skipped", why: "no_read_before" }));
        return null;
      }
    }
    self._rb = $.tup($.id(cmd), kind, before, $.getattr(self.ring, "changes", null), target);
  }
  _mail_body(target) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [target] = $.bindKw(arguments, ["target"]);
    const self = this;
    let front, role, $t1, $t2, $t3, $t4;
    front = $m.casefold($m.strip(($.t($t1 = self.frontmost_app()) ? $t1 : "")));
    if (!$.eq(front, "mail")) {
      return false;
    }
    role = $.str(($.t($t2 = ($.t($t3 = target) ? $t3 : $.dictOf()).get("role")) ? $t2 : ""));
    return (!$.in_(role, $.tup("AXTextField", "AXSearchField", "AXComboBox", "AXSecureTextField")) || !$.t(element_name(($.t($t4 = target) ? $t4 : $.dictOf()))));
  }
  _fresh_frame_after(posted_t) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [posted_t] = $.bindKw(arguments, ["posted_t"]);
    const self = this;
    let f;
    if (((posted_t == null) || $.t(self._frames_held_now()))) {
      return false;
    }
    f = self.ring.newest();
    return ((f != null) && $.gt(f.t, posted_t));
  }
  *_read_back(cmd, res, verdict) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, res, verdict] = $.bindKw(arguments, ["cmd", "res", "verdict"]);
    const self = this;
    let rb, settled, _, kind, before, changes0, target, obs, text, secure, secret_text, posted_t, ctx, out, e, $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8;
    [rb, self._rb] = $.unpack($.tup($.getattr(self, "_rb", null), null), 2);
    if (((rb == null) || !$.eq($.getitem(rb, 0), $.id(cmd)) || (res.error != null) || $.t(res.unconfirmed))) {
      return null;
    }
    if ($.t(_asks_kind(verdict))) {
      self._log("read_back", $.kw({ verb: cmd.verb, kind: $.getitem(rb, 1), status: "skipped", why: "asked" }));
      return null;
    }
    settled = (yield* self._readback_focus_settled(cmd, $.getitem(rb, 1), "after"));
    self._readback_end_t = self.clock.now();
    if (!$.t(settled)) {
      return null;
    }
    [_, kind, before, changes0, target] = $.unpack(rb, 5);
    obs = ($.isinstance(res.observed, $.dict) ? res.observed : $.dictOf());
    text = ($.eq(kind, "text") ? $.str(($.t($t1 = cmd.args.get("text")) ? $t1 : "")) : "");
    if (($.eq(kind, "text") && (target == null) && $.t(obs.get("focus_role")))) {
      target = $.dictOf(["role", $.getitem(obs, "focus_role")], ["title", ($.t($t2 = obs.get("focus_name")) ? $t2 : "")]);
    }
    secure = ($.t($t4 = $.eq(obs.get("focus_secure"), "true")) ? $t4 : ($.t($t3 = readback.is_secure(target)) ? $t3 : $.bool(self._secure_focus)));
    secret_text = ($.t($t6 = $.bool(text)) ? ($.t($t5 = holds_password(text)) ? $t5 : !$.eq(scrub_secrets(text), text)) : $t6);
    posted_t = res.posted_t;
    ctx = readback.Context($.kw({ read: $.attr(self, "read_controls"), stopping: $.attr(self, "_stopping"), changes: (() => $.getattr(self.ring, "changes", null)), before, changes0, target, secure, mail_body: ($.t($t7 = $.eq(kind, "text")) ? self._mail_body(target) : $t7), client_checked: $.eq(obs.get("focus_verified"), "true"), focus_moved: $.eq(obs.get("focus_changed"), "true"), fresh_frame: (() => self._fresh_frame_after(posted_t)), redact: ((s) => scrub_secrets(redact(s))), quote_value: !($.t(secret_text) || $.t(_secret_named(target))) }));
    try {
      try {
        out = (yield* readback.read_back(kind, cmd.as_written, text, ctx));
      } catch ($e8) {
        const $e = $.exc($e8);
        if ($.isinstance($e, $.Exception)) {
          e = $e;
          self._log("read_back", $.kw({ verb: cmd.verb, kind, status: "error", error: safe_error(e) }));
          return null;
        } else {
          throw $e8;
        }
      }
    } finally {
      self._readback_end_t = self.clock.now();
    }
    self._log("read_back", $.kw({ verb: cmd.verb, kind: out.kind, status: out.status, waited_s: out.waited_s, reads: out.reads }));
    return out;
  }
  *_readback_outcome(cmd, rb, timing, frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, rb, timing, frame] = $.bindKw(arguments, ["cmd", "rb", "timing", "frame"]);
    const self = this;
    let stops, fb, first, $t1;
    if ((rb == null)) {
      return "";
    }
    if ($.t(rb.failed)) {
      stops = ($.t($t1 = !$.eq(rb.kind, "change")) ? $t1 : self.cfg.read_back_stop_on_change);
      fb = ($.t(stops) ? rb.feedback : $m.replace(rb.feedback, readback.REST_NOT_RUN, ""));
      if (($.t(fb) && !$.in_(fb, self.feedback))) {
        $m.append(self.feedback, fb);
      }
      if ($.t(stops)) {
        first = !$.t(self._refused_turn);
        self._refused_turn = true;
        $.setitem(timing.extra, "read_back_stop", rb.kind);
        self._log("read_back_stop", $.kw({ verb: cmd.verb, kind: rb.kind }));
        if ($.t(first)) {
          yield* self._release_held_keys(timing, frame);
        }
      }
    } else if (($.eq(rb.status, readback.OK) && $.t(rb.feedback) && !$.in_(rb.feedback, self.feedback))) {
      $m.append(self.feedback, rb.feedback);
    }
    return ($.t($.attr(rb, "note")) ? (", " + $.fmt($.attr(rb, "note"))) : "");
  }
  _note_line_result(cmd, res) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, res] = $.bindKw(arguments, ["cmd", "res"]);
    const self = this;
    return null;
  }
  focus_due() {
    const self = this;
    return false;
  }
  focus_hint() {
    const self = this;
    return self.client_focus();
  }
  _focus_row(table) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [table] = $.bindKw(arguments, ["table"]);
    const self = this;
    let f, role, title, rows;
    f = self.focus_hint();
    if (!$.isinstance(f, $.dict)) {
      return null;
    }
    [role, title] = $.unpack($.tup(f.get("role"), f.get("title")), 2);
    if ((!$.isinstance(role, $.str) || !$.isinstance(title, $.str) || !$.t(title) || $.in_(role, SECURE_ROLES))) {
      return null;
    }
    rows = (() => { const $r = []; for (const [n, el] of $.iter(table.elements.items())) { if (!($.eq(el.get("role"), role) && $.eq(element_name(el), title) && !$.in_(el.get("role"), SECURE_ROLES))) continue; $r.push(n); } return $r; })();
    return ($.eq($.len(rows), 1) ? $.getitem(rows, 0) : null);
  }
  *await_focus() {
    const self = this;
    return null;
  }
  *read_focus_now() {
    const self = this;
    return null;
  }
  *app_after_last_line() {
    const self = this;
    return null;
  }
  *_with_reported_app(cmd, verdict, frame, context, plan) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, verdict, frame, context, plan] = $.bindKw(arguments, ["cmd", "verdict", "frame", "context", "plan"]);
    const self = this;
    let app, known, again;
    if (((plan == null) || (plan.get("app") != null) || !$.t(verdict.force) || !$.eq(verdict.action, "confirm"))) {
      return $.tup(verdict, plan);
    }
    if (!$.eq($m.removeprefix(verdict.reason, "always asks: "), UNKNOWN_FOCUS)) {
      return $.tup(verdict, plan);
    }
    app = (yield* self.app_after_last_line());
    if ((!$.t(app) || $.t(self._stopping()))) {
      return $.tup(verdict, plan);
    }
    known = $.dictOf(...$.pairs(plan), ["app", app]);
    again = (yield* self.gate.assess(cmd, frame, context, $.kw({ ...$.obj(known) })));
    self._log("reported_app_verdict", $.kw({ verb: cmd.verb, app, after: again.action, reason: $.slice(again.reason, null, 120) }));
    return $.tup(again, known);
  }
  *_with_read_focus(cmd, verdict, frame, context, plan) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, verdict, frame, context, plan] = $.bindKw(arguments, ["cmd", "verdict", "frame", "context", "plan"]);
    const self = this;
    let read, focus, app, table_seq, ask, out, raw;
    if (((plan == null) || !$.t(self.gate.asks_for_unknown_focus(verdict)))) {
      return verdict;
    }
    read = (yield* self.read_focus_now());
    if (((read == null) || $.t(self._stopping()))) {
      return verdict;
    }
    [focus, app] = $.unpack(read, 2);
    if ($.in_(cmd.verb, TEXT_VERBS)) {
      focus = $.dictOf(...$.pairs(focus), [REPORTED_FOCUS, true]);
    }
    [plan, frame, table_seq, ask] = $.unpack((yield* self._screen_for_read(cmd, focus, plan, frame)), 4);
    out = (yield* self.gate.with_read_focus(cmd, verdict, focus, app, frame, context, $.kw({ ...$.obj(plan) })));
    if ($.t(ask)) {
      out = self._ask_new_container(out, ask);
    }
    if (($.eq(cmd.verb, "type") && $.eq(out.action, "confirm") && $.t(not_text_control(focus)) && $.lt(self._not_text_refusals, MAX_NOT_TEXT_REFUSALS))) {
      $.setitem(self._focus_not_text, $.id(cmd), focus);
      out = Verdict("deny", ($.fmt(FOCUS_NOT_TEXT) + ": " + $.fmt(element_describe(focus))), $.attr(out, "risk"), out.decision_ms, out.backend);
    }
    raw = $.getattr(self, "_read_raw", null);
    if ((((out !== verdict) || $.t(ask)) && !$.eq(out.action, "deny") && $.isinstance(raw, $.dict) && $.t(raw.get("role")))) {
      self._carry_read(cmd, raw, table_seq);
    }
    self._log("focus_read_verdict", $.kw({ verb: cmd.verb, before: verdict.action, after: out.action, reason: $.slice(out.reason, null, 120) }));
    return out;
  }
  _read_is_new(focus, screen) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [focus, screen] = $.bindKw(arguments, ["focus", "screen"]);
    const self = this;
    let role, name;
    [role, name] = $.unpack($.tup(focus.get("role"), element_name(focus)), 2);
    return !$.any((function* ($first) { for (const e of $.iter($first)) { yield ($.isinstance(e, $.dict) && $.eq(e.get("role"), role) && $.eq(element_name(e), name)); } })($.iter(screen)));
  }
  *_screen_after_read(read_t, frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [read_t, frame] = $.bindKw(arguments, ["read_t", "frame"]);
    const self = this;
    let f, t;
    if (((self.elements == null) || (frame == null))) {
      return null;
    }
    f = (yield* self.ring.wait_next_after(frame.seq, read_t, FRESH_SCREEN_WAIT_S, null));
    if ((f == null)) {
      return null;
    }
    t = (yield* self.elements.wait_for(f.seq, f.width, f.height));
    if (((t == null) || $.lt(t.frame_seq, f.seq))) {
      return null;
    }
    return $.tup(f, t);
  }
  *_screen_for_read(cmd, focus, plan, frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, focus, plan, frame] = $.bindKw(arguments, ["cmd", "focus", "plan", "frame"]);
    const self = this;
    let before, got, f, t, now, $t1;
    before = ($.t($t1 = plan.get("screen")) ? $t1 : $.tup());
    if ((($.getattr(self, "table", null) == null) || !$.t(self._read_is_new(focus, before)))) {
      return $.tup(plan, frame, null, "");
    }
    got = (yield* self._screen_after_read(self.clock.now(), frame));
    if ((got == null)) {
      return $.tup(plan, frame, null, "");
    }
    [f, t] = $.unpack(got, 2);
    now = [...$.spread(t.elements.values()), ...$.spread(t.offscreen)];
    return $.tup($.dictOf(...$.pairs(plan), ["screen", now]), f, t.frame_seq, return_into_new_layer(cmd, before, now));
  }
  static _ask_new_container(verdict, why) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [verdict, why] = $.bindKw(arguments, ["verdict", "why"]);
    if ($.eq(verdict.action, "deny")) {
      return verdict;
    }
    return replace(verdict, $.kw({ action: "confirm", reason: why, force: true }));
  }
  _carry_read(cmd, raw, table_seq) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, raw, table_seq] = $.bindKw(arguments, ["cmd", "raw", "table_seq"]);
    const self = this;
    let expect;
    if ($.gt($.len(self._expect_focus), 64)) {
      $m.clear(self._expect_focus);
    }
    expect = $.dict(raw);
    if ((table_seq != null)) {
      $.setitem(expect, "table_seq", table_seq);
    }
    $.setitem(self._expect_focus, $.id(cmd), expect);
  }
  *_with_fresh_read(cmd, verdict, frame, context, plan) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, verdict, frame, context, plan] = $.bindKw(arguments, ["cmd", "verdict", "frame", "context", "plan"]);
    const self = this;
    let read, focus, app, table_seq, ask, out, raw;
    if (((plan == null) || $.eq(verdict.action, "deny") || $.in_($.id(cmd), self._expect_focus) || !$.t(presses_focus(cmd)) || $.t(self._client_stale) || (self.client_focus() != null))) {
      return verdict;
    }
    read = (yield* self.read_focus_now());
    if (((read == null) || $.t(self._stopping()))) {
      return verdict;
    }
    [focus, app] = $.unpack(read, 2);
    if ($.in_(cmd.verb, TEXT_VERBS)) {
      focus = $.dictOf(...$.pairs(focus), [REPORTED_FOCUS, true]);
    }
    [plan, frame, table_seq, ask] = $.unpack((yield* self._screen_for_read(cmd, focus, plan, frame)), 4);
    out = (yield* self.gate.with_fresh_read(cmd, verdict, focus, app, frame, context, $.kw({ ...$.obj(plan) })));
    if ($.t(ask)) {
      out = self._ask_new_container(out, ask);
    }
    raw = $.getattr(self, "_read_raw", null);
    if ((!$.eq(out.action, "deny") && $.isinstance(raw, $.dict) && $.t(raw.get("role")))) {
      self._carry_read(cmd, raw, table_seq);
    }
    self._log("fresh_read_verdict", $.kw({ verb: cmd.verb, before: verdict.action, after: out.action, reason: $.slice(out.reason, null, 120) }));
    return out;
  }
  needs_focus(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let v, a, held, keys, $t1, $t2, $t3;
    [v, a] = $.unpack($.tup(cmd.verb, cmd.args), 2);
    held = self._planned_held;
    if ($.eq(v, "press")) {
      keys = $.setOf_($.getitem(a, "keys"));
      return ($.t($t2 = $.bool($.and_(keys, FOCUS_KEYS))) ? $t2 : ($.t($t1 = pastes(keys)) ? $t1 : presses_return(cmd, held)));
    }
    if ($.eq(v, "hold")) {
      return ($.t($t3 = $.in_(a.get("key"), FOCUS_KEYS)) ? $t3 : presses_return(cmd, held));
    }
    return ($.in_(v, $.tup("type", "el_type")) && $.any((function* ($first) { for (const c of $.iter($first)) { yield $.in_(c, $.getitem(a, "text")); } })($.iter(" \n\r"))));
  }
  _focused() {
    const self = this;
    let out, f;
    if ($.t(self._focus_unknown_after_switch())) {
      return [];
    }
    out = ((self._focus != null) ? [self._focus] : []);
    if ((!$.t(self._client_stale) && $.t((f = self.client_focus())))) {
      $m.append(out, f);
    }
    return out;
  }
  _focus_unknown_after_switch() {
    const self = this;
    return false;
  }
  _report_element() {
    const self = this;
    return null;
  }
  _plan(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let v, a, held, switched, app, focus_before, stale, screen, out, focus_key, focused, secret, f, raw, b, sf, targets, blind, gate_targets, late, el, keys, searched, hit, keeps, bar, focus, in_field, request, plan, marks, $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8, $t9, $t10, $t11, $t12;
    [v, a] = $.unpack($.tup(cmd.verb, cmd.args), 2);
    held = $.frozenset(self._planned_held);
    if (((self._plan_app == null) && !$.t(self._plan_app_lost))) {
      self._plan_app = self.plan_app_now();
    }
    switched = self._focus_unknown_after_switch();
    if ($.t(switched)) {
      self._plan_app = null;
      self._plan_app_lost = true;
    }
    [app, focus_before] = $.unpack($.tup(self._plan_app, self._focus), 2);
    stale = ($.t($t1 = self._plan_screen_moved) ? $t1 : $.bool(self._table_blind()));
    screen = ((self.table != null) ? [...$.spread(self.table.elements.values()), ...$.spread(self.table.offscreen)] : []);
    out = [];
    focus_key = ($.t($t3 = ($.eq(v, "press") && $.bool($.and_($.setOf_($.getitem(a, "keys")), FOCUS_KEYS)))) ? $t3 : ($.t($t2 = ($.eq(v, "hold") && $.in_(a.get("key"), FOCUS_KEYS))) ? $t2 : presses_return(cmd, held)));
    if ($.in_(v, $.tup("press", "hold", "type", "el_type"))) {
      $.setitem(self._focus_at, $.id(cmd), self._focused());
    }
    if (($.in_(v, $.tup("click", "double")) && $.in_("x", a))) {
      out = $.iadd(out, self._gate_hits($.getitem(a, "x"), $.getitem(a, "y")));
    } else if ($.eq(v, "drag")) {
      out = $.iadd(out, self._gate_hits($.getitem(a, "x2"), $.getitem(a, "y2")));
    } else if (($.in_(v, $.tup("hold", "release")) && ($.eq(a.get("key"), "mouse") || ($.eq(a.get("key"), "all") && $.in_("mouse", self._planned_held))) && (self._pointer_at != null))) {
      out = $.iadd(out, self._gate_hits(...$.spread(self._pointer_at)));
    } else if (($.t(focus_key) || ($.eq(v, "type") && $.any((function* ($first) { for (const c of $.iter($first)) { yield $.in_(c, $.getitem(a, "text")); } })($.iter(" \n\r")))))) {
      out = $.iadd(out, self._focused());
    } else if (($.eq(v, "type") || ($.eq(v, "press") && $.t(pastes($.setOf_($.getitem(a, "keys"))))))) {
      focused = self._focused();
      secret = ($.t($t4 = focused) ? $t4 : ($.t(switched) ? [self._focus, self._report_element()] : []));
      out = $.iadd(out, (() => { const $r = []; for (const f of $.iter(secret)) { if (!($.t(f) && $.t(always_ask_target(f, screen, $.kw({ weak: true }))))) continue; $r.push(f); } return $r; })());
      if (!$.t(focused)) {
        out = $.iadd(out, (() => { const $r = []; for (const e of $.iter(screen)) { if (!($.t(text_field(e)) && $.t(always_ask_target(e, screen, $.kw({ weak: true }))))) continue; $r.push(e); } return $r; })());
      }
    }
    if (($.in_(v, $.tup("type", "el_type")) && $.any((function* ($first) { for (const c of $.iter($first)) { yield $.in_(c, $.getitem(a, "text")); } })($.iter(" \n\r"))) && !$.t(self._client_stale))) {
      f = self.client_focus();
      raw = (($.t(f) || !$.t(switched)) ? null : self._report_element());
      if (($.t((b = ($.t($t5 = f) ? $t5 : raw))) && $.t(focused_button([b])))) {
        $m.append(out, $.dictOf(...$.pairs(b), [REPORTED_FOCUS, true]));
      } else if (($.t(f) && $.t(has_line_break($.getitem(a, "text"))))) {
        out = $.add((() => { const $r = []; for (const t of $.iter(out)) { if (!!$.eq(t, f)) continue; $r.push(t); } return $r; })(), [$.dictOf(...$.pairs(f), [REPORTED_FOCUS, true])]);
      }
    }
    if ((($.eq(v, "type") || ($.eq(v, "press") && $.t(pastes($.setOf_($.getitem(a, "keys")))))) && ((sf = self._reported_secure_focus()) != null) && !$.in_(sf, out))) {
      $m.append(out, sf);
    }
    targets = (() => { const $r = []; for (const e of $.iter(out)) { if (!$.t(e)) continue; $r.push(e); } return $r; })();
    blind = "";
    if ($.t(self.reads_tables())) {
      if (($.in_(v, $.tup("click", "double", "drag")) || ($.in_(v, $.tup("hold", "release")) && $.in_(a.get("key"), $.tup("mouse", "all"))))) {
        blind = self._table_blind();
      } else if ((($.t(focus_key) || ($.eq(v, "type") && $.any((function* ($first) { for (const c of $.iter($first)) { yield $.in_(c, $.getitem(a, "text")); } })($.iter(" \n\r"))))) && !$.t(targets))) {
        blind = "the focused element is unknown";
      } else if (($.eq(v, "type") && !$.t(self._focus_at.get($.id(cmd))))) {
        blind = self._table_blind();
      }
    }
    if ((!$.t(blind) && $.t(self.cfg.whole_screen) && !$.t(self._user_pointed))) {
      blind = self._unnamed_point(cmd);
    }
    gate_targets = $.list(targets);
    late = ($.t(self.cfg.whole_screen) ? self._late_hit(cmd) : null);
    if (((late != null) && !$.in_(late, gate_targets))) {
      $m.append(gate_targets, late);
    }
    self._note_floor_late(cmd, late, blind);
    self._pointer_at = pointer_after(cmd, self._pointer_at);
    if (($.eq(v, "hold") && $.eq(a.get("key"), "mouse"))) {
      $.setitem(self._hold_points, $.id(cmd), self._pointer_at);
      self._planned_held.add("mouse");
    } else if ($.eq(v, "hold")) {
      self._planned_held.add($.getitem(a, "key"));
    } else if (($.eq(v, "release") && $.eq(a.get("key"), "all"))) {
      $m.clear(self._planned_held);
    } else if ($.eq(v, "release")) {
      self._planned_held.discard($.getitem(a, "key"));
    }
    if ($.t(moves_focus(cmd))) {
      self._client_stale = true;
      self._focus_planned_t = time.monotonic();
      if (($.in_(v, $.tup("el_type", "type")) && $.ge(leaves_field_at($.getitem(a, "text")), 0))) {
        self._focus = null;
      } else if ($.in_(v, $.tup("el_focus", "el_type"))) {
        self._focus = a.get("element");
      } else if ($.eq(v, "type")) {
        if (($.t(has_line_break($.getitem(a, "text"))) && (self._focus != null) && $.t(is_search_field(self._focus)))) {
          self._focus = null;
        }
      } else if (($.in_(v, $.tup("el_press", "click", "double")) || $.t(focus_key))) {
        el = ($.eq(v, "el_press") ? a.get("element") : ($.t(targets) ? $.getitem(targets, 0) : null));
        keys = ($.eq(v, "press") ? $.setOf_($.getitem(a, "keys")) : ($.eq(v, "hold") ? $.setOf(a.get("key")) : $.setOf_()));
        searched = ($.t($t7 = $.bool($.and_(keys, RETURN_KEYS))) ? ($.t($t6 = (el != null)) ? is_search_field(el) : $t6) : $t7);
        self._focus = (($.t(el) && $.in_(el.get("role"), TEXT_ROLES) && !$.t(searched)) ? el : null);
      } else {
        self._focus = null;
      }
    }
    if ($.in_(v, $.tup("click", "double"))) {
      hit = ($.t(targets) ? $.getitem(targets, 0) : null);
    } else if (($.in_(v, $.tup("move", "scroll")) && $.in_("x", a))) {
      hit = self._hit($.getitem(a, "x"), $.getitem(a, "y"));
    } else {
      hit = null;
    }
    keeps = $.getattr(self.gate, "floor_keeps_app", null);
    bar = ($.t($t9 = (app != null)) ? ($.t($t8 = (keeps != null)) ? keeps(cmd, held, app) : $t8) : $t9);
    if ((!$.t(bar) && !$.t(keeps_app(cmd, hit, focus_before, held, self.clicks_keep_app())))) {
      self._plan_app = null;
      self._plan_app_lost = true;
      if ($.gt($.len(self._app_left_ids), 64)) {
        $m.clear(self._app_left_ids);
      }
      self._app_left_ids.add($.id(cmd));
    }
    focus = [];
    if ($.in_(v, $.tup("press", "hold"))) {
      focus = ($.t($t11 = self._focus_at.get($.id(cmd))) ? $t11 : ($.t(switched) ? [] : $.list(($.t($t10 = self._edit_focus) ? $t10 : []))));
      keys = $.or_((() => { const $r = $.setOf(); for (const k of $.iter(($.eq(v, "press") ? $.getitem(a, "keys") : [a.get("key", "")]))) { $r.add(_unside(k)); } return $r; })(), $.setOf_(held));
      in_field = ($.bool(focus) && $.all((function* ($first) { for (const e of $.iter($first)) { yield text_input(e); } })($.iter(focus))));
      self._edit_focus = (($.t(in_field) && $.t(edits_in_place($.sub(keys, $.setOf("mouse"))))) ? focus : null);
    } else {
      self._edit_focus = null;
    }
    request = ($.t($t12 = $.getattr(self, "task", "")) ? $t12 : "");
    plan = $.dictOf(["targets", gate_targets], ["held", held], ["app", app], ["screen", screen], ["blind", blind], ["focus", focus], ["request", request]);
    if ($.eq($.getattr(self.gate, "profile", null), "floor")) {
      $.setitem(plan, "stale", stale);
    }
    marks = $.getattr(self.gate, "floor_marks_stale", null);
    if ($.t(((marks != null) ? marks(cmd, held, app) : !($.eq(v, "wait") && !$.t(command_element(cmd)))))) {
      self._plan_screen_moved = true;
    }
    return plan;
  }
  _secure_focus_asks(cmd, v) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, v] = $.bindKw(arguments, ["cmd", "v"]);
    const self = this;
    let why;
    if (($.t(self._secure_focus) && !$.eq(v.action, "deny") && $.t(presses_focus(cmd)))) {
      if ((command_element(cmd) == null)) {
        why = SECURE_FOCUS_REASON;
        if ($.t(v.force)) {
          if ($m.startswith(v.reason, "always asks: credentials")) {
            return v;
          }
          return replace(v, $.kw({ action: "confirm", reason: ($.fmt(why) + "; " + $.fmt(v.reason)) }));
        }
        return Verdict("confirm", why, $.attr(v, "risk"), v.decision_ms, v.backend, $.kw({ force: true }));
      }
    }
    return v;
  }
  reads_tables() {
    const self = this;
    return ((self.elements != null) && $.gt($.getattr(self.elements, "received", 1), 0));
  }
  _unnamed_point(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let point, hit;
    point = self._fires_at(cmd);
    if ((point == null)) {
      return ((!$.eq(cmd.verb, "release") || !$.t(self._releases_mouse(cmd))) ? "" : UNNAMED_POINT);
    }
    hit = self._hit(...$.spread(point));
    if (((hit != null) && ($.t(element_name(hit)) || $.t(self._value_name(cmd, hit, point, self.table))))) {
      return "";
    }
    if ($.t(self._late_name(cmd, point))) {
      return "";
    }
    return UNNAMED_POINT;
  }
  *_named_at_point(cmd, frame, plan, v) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, frame, plan, v] = $.bindKw(arguments, ["cmd", "frame", "plan", "v"]);
    const self = this;
    let floor_w2, point, t0, el, ms, px, py, usable, context, again, $t1, $t2;
    floor_w2 = ($.t($t1 = $.eq(v.action, "allow")) ? self._floor_w2_asks(cmd) : $t1);
    if (((self.hit_test == null) || !$.t(plan) || !$.eq(plan.get("blind"), UNNAMED_POINT) || (!$.eq(v.action, "confirm") && !$.t(floor_w2)) || !$.in_(cmd.verb, $.tup("click", "double", "drag")))) {
      return v;
    }
    point = self._fires_at(cmd);
    if ((point == null)) {
      return v;
    }
    if ($.any((function* ($first) { for (const verb of $.iter($first)) { yield $.in_(verb, MUTATING); } })($.iter($.slice(self._turn_action_verbs, null, -1))))) {
      self._log("hit_test", $.kw({ verb: cmd.verb, skipped: "an earlier line this turn may have changed the screen" }));
      return v;
    }
    if (((self.table != null) && $.t(self.table.truncated))) {
      self._log("hit_test", $.kw({ verb: cmd.verb, skipped: "the table was cut short" }));
      return v;
    }
    t0 = time.monotonic();
    try {
      el = (yield* self.hit_test($.getitem(point, 0), $.getitem(point, 1), frame));
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, $.Exception)) {
        el = null;
      } else {
        throw $e2;
      }
    }
    ms = $.round($.mul($.sub(time.monotonic(), t0), 1000), 1);
    [px, py] = $.unpack(point, 2);
    usable = ($.isinstance(el, $.dict) && $.in_(el.get("role"), HIT_ROLES) && $.bool(element_name(el)) && !$.t(secure_field(el)) && ($.le($.getitem(el, "x"), px) && $.lt(px, $.add($.getitem(el, "x"), $.getitem(el, "w")))) && ($.le($.getitem(el, "y"), py) && $.lt(py, $.add($.getitem(el, "y"), $.getitem(el, "h")))));
    if (!$.t(usable)) {
      self._log("hit_test", $.kw({ verb: cmd.verb, named: false, found: $.isinstance(el, $.dict), ms }));
      return v;
    }
    self._log("hit_test", $.kw({ verb: cmd.verb, named: true, role: el.get("role"), ms }));
    context = ("Task: " + $.fmt(self.task) + "\nRecent: " + $.fmt($m.join("; ", $.slice(self.confirmed, -4))));
    again = (yield* self.gate.assess(cmd, frame, context, $.kw({ ...$.obj($.dictOf(...$.pairs(plan), ["targets", [...$.spread($.getitem(plan, "targets")), el]], ["blind", ""])) })));
    if ($.t(floor_w2)) {
      if (($.eq(again.action, "allow") && (send_screen([el]) == null) && !$.t(_floor_commit_like(el)))) {
        if ($.gt($.len(self._floor_point_ok), 64)) {
          $m.clear(self._floor_point_ok);
        }
        self._floor_point_ok.add($.id(cmd));
      }
      return again;
    }
    if (($.eq(again.action, "confirm") && $.t(v.force) && !$.t(again.force))) {
      again = replace(again, $.kw({ force: true }));
    }
    return again;
  }
  _releases_mouse(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let a;
    a = cmd.args;
    return ($.eq(a.get("key"), "mouse") || ($.eq(a.get("key"), "all") && $.in_("mouse", self._planned_held)));
  }
  _fires_at(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let v, a;
    [v, a] = $.unpack($.tup(cmd.verb, cmd.args), 2);
    if (($.in_(v, $.tup("click", "double")) && $.in_("x", a))) {
      return $.tup($.getitem(a, "x"), $.getitem(a, "y"));
    }
    if ($.eq(v, "drag")) {
      return $.tup($.getitem(a, "x2"), $.getitem(a, "y2"));
    }
    if (($.eq(v, "release") && $.t(self._releases_mouse(cmd)))) {
      return self._pointer_at;
    }
    return null;
  }
  _newer_table() {
    const self = this;
    let turn, newest;
    turn = self.table;
    newest = ((self.elements != null) ? $.getattr(self.elements, "latest", null) : null);
    if (((turn == null) || (newest == null) || (newest === turn) || !$.t(newest.fits(turn.width, turn.height)))) {
      return null;
    }
    return ($.gt(newest.frame_seq, turn.frame_seq) ? newest : null);
  }
  _late_hit(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let newer, point;
    newer = self._newer_table();
    point = self._fires_at(cmd);
    return (((newer != null) && (point != null)) ? self._hit_in(newer, ...$.spread(point)) : null);
  }
  _note_floor_late(cmd, late, blind) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, late, blind] = $.bindKw(arguments, ["cmd", "late", "blind"]);
    const self = this;
    let point, newer;
    if (((late == null) || $.t(blind) || !$.eq($.getattr(self.gate, "profile", ""), GATE_FLOOR) || !$.in_(cmd.verb, $.tup("click", "double")) || !$.in_("x", cmd.args))) {
      return null;
    }
    point = $.tup($.getitem(cmd.args, "x"), $.getitem(cmd.args, "y"));
    newer = self._newer_table();
    if (((self._hit(...$.spread(point)) != null) || (newer == null) || $.t(newer.truncated) || !$.t(self._late_name(cmd, point)))) {
      return null;
    }
    if ($.gt($.len(self._floor_late), 64)) {
      $m.clear(self._floor_late);
    }
    $.setitem(self._floor_late, $.id(cmd), late);
  }
  _floor_late_ok(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let late;
    late = $m.pop(self._floor_late, $.id(cmd), null);
    if ((late == null)) {
      return false;
    }
    if ($.any((function* ($first) { for (const verb of $.iter($first)) { yield $.in_(verb, MUTATING); } })($.iter($.slice(self._turn_action_verbs, null, -1))))) {
      return false;
    }
    return ((send_screen([late]) == null) && !$.t(_floor_commit_like(late)));
  }
  _late_name(cmd, point) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, point] = $.bindKw(arguments, ["cmd", "point"]);
    const self = this;
    let newer, el, own, names;
    newer = self._newer_table();
    el = ((newer != null) ? self._hit_in(newer, ...$.spread(point)) : null);
    if ((el == null)) {
      return "";
    }
    own = element_name(el);
    if (!$.t(own)) {
      return self._value_name(cmd, el, point, newer);
    }
    names = element_names(el);
    return ($.t(self._clears(cmd, el, el, names, point, newer)) ? own : "");
  }
  _value_name(cmd, hit, point, table) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, hit, point, table] = $.bindKw(arguments, ["cmd", "hit", "point", "table"]);
    const self = this;
    let value;
    value = hit.get("value");
    if ((!$.in_(hit.get("role"), VALUE_NAMED_ROLES) || $.t(secure_field(hit)) || !$.isinstance(value, $.str))) {
      return "";
    }
    if (($.in_("\n", value) || $.in_("\r", value) || !$.t($m.strip(value)) || $.gt($.len($m.strip(value)), VALUE_NAME_CHARS))) {
      return "";
    }
    value = $m.strip(value);
    return ($.t(self._clears(cmd, hit, $.dictOf(...$.pairs(hit), ["title", value]), [value], point, table)) ? value : "");
  }
  _clears(cmd, own, named, names, point, table) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, own, named, names, point, table] = $.bindKw(arguments, ["cmd", "own", "named", "names", "point", "table"]);
    const self = this;
    let task, screen, clear, backs_out, around, x, y, el, listed, target, hosts, texts, $t1;
    task = ($.t($t1 = $.getattr(self, "task", "")) ? $t1 : "");
    screen = ((table != null) ? [...$.spread(table.elements.values())] : []);
    clear = function clear(text) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
      let t;
      if ((!$.isinstance(text, $.str) || !$.t($m.strip(text)))) {
        return true;
      }
      t = $m.strip(text);
      return !($.t(risky(t)) || $.t(VALUE_COMMITS.search(t)) || $.t(VALUE_MONEY.search(t)) || $.t(perm.privacy_pane(t)) || $.t(always_ask_target($.dictOf(["role", "AXButton"], ["title", t]), $.tup(), task, $.kw({ weak: true }))));
    };
    if (($.t(SafetyGate.floor(cmd, "", [named])) || $.t(always_ask_target(named, screen, task, $.kw({ weak: true }))))) {
      return false;
    }
    if (!$.all((function* ($first) { for (const n of $.iter($first)) { yield clear(n); } })($.iter(names)))) {
      return false;
    }
    backs_out = $.bool(BACKS_OUT.match(element_name(named)));
    around = ($.t(backs_out) ? $.tup("value", "ancestor") : $.tup("value", "dialog", "layer", "context", "ancestor"));
    if (!$.all((function* ($first) { for (const k of $.iter($first)) { yield clear(named.get(k)); } })($.iter(around)))) {
      return false;
    }
    [x, y] = $.unpack(point, 2);
    for (el of $.iter(screen)) {
      if (((el === own) || $.t(el.get("covered")) || !(($.le($.getitem(el, "x"), x) && $.lt(x, $.add($.getitem(el, "x"), $.getitem(el, "w")))) && ($.le($.getitem(el, "y"), y) && $.lt(y, $.add($.getitem(el, "y"), $.getitem(el, "h"))))))) {
        continue;
      }
      if (!$.all((function* ($first) { for (const t of $.iter($first)) { yield clear(t); } })($.iter([...$.spread(element_names(el)), el.get("value"), el.get("dialog")])))) {
        return false;
      }
    }
    listed = ((table != null) ? table.app : null);
    target = $.getattr(self.gate, "target_app", (() => null))();
    hosts = host_names(listed, self.frontmost_app(), self.notes_app(), self._plan_app, target);
    if ($.t($.and_(hosts, perm.PROMPT_APPS))) {
      return false;
    }
    if ($.t($.and_(hosts, perm.SETTINGS_APPS))) {
      texts = (() => { const $r = []; for (const e of $.iter(screen)) { for (const t of $.iter([...$.spread(element_names(e)), e.get("value")])) { if (!$.isinstance(t, $.str)) continue; $r.push(t); } } return $r; })();
      if ($.any((function* ($first) { for (const t of $.iter($first)) { yield perm.privacy_pane(t); } })($.iter(texts)))) {
        return false;
      }
    }
    return true;
  }
  _table_blind() {
    const self = this;
    if ((self.table == null)) {
      return "the element table for this frame could not be read";
    }
    if (((self._table_for != null) && $.lt(self.table.frame_seq, self._table_for))) {
      return "the element table is older than the frame, so what the line lands on is unknown";
    }
    return "";
  }
  *_let_go_before_exit(why) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [why] = $.bindKw(arguments, ["why"]);
    const self = this;
    let frame, release, now, timing;
    if ((self._held_at == null)) {
      return null;
    }
    frame = self.ring.newest();
    release = parse_line("release mouse");
    if (((frame == null) || !$.isinstance(release, Command))) {
      return null;
    }
    now = self.clock.now();
    timing = ActionTiming(0, 0, ("release mouse  [" + $.fmt(why) + "]"), frame.t, now, now, now, now);
    self._releasing = true;
    try {
      yield* self._release_where_pressed(release, timing, frame);
    } finally {
      self._releasing = false;
    }
  }
  *_let_go_bounded(why) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [why] = $.bindKw(arguments, ["why"]);
    const self = this;
    let $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8;
    try {
      $t1 = asyncio.timeout(LET_GO_TIMEOUT_S);
      yield* $t1.__aenter__();
      $t2 = true;
      try {
        yield* self._let_go_before_exit(why);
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
    if ($.t(self._moving_back)) {
      self._moving_back = false;
      try {
        $t5 = asyncio.timeout(1);
        yield* $t5.__aenter__();
        $t6 = true;
        try {
          yield* self._release_after_stalled_move();
        } catch ($e7) {
          $t6 = false;
          if (!$.t((yield* $t5.__aexit__($.exc($e7).constructor, $.exc($e7), null)))) throw $e7;
        } finally {
          if ($t6) yield* $t5.__aexit__(null, null, null);
        }
      } catch ($e8) {
        const $e = $.exc($e8);
        if ($.isinstance($e, $.BaseException)) {
        } else {
          throw $e8;
        }
      }
    }
  }
  *_release_after_stalled_move() {
    const self = this;
  }
  *_release_held_keys(timing, frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [timing, frame] = $.bindKw(arguments, ["timing", "frame"]);
    const self = this;
    let keys, key, rel, done, now, t;
    keys = $.sorted($.sub(self.gate.held, $.setOf("mouse")));
    if (!$.t(keys)) {
      return null;
    }
    self._releasing = true;
    try {
      for (key of $.iter(keys)) {
        rel = parse_line(("release " + $.fmt(key)));
        if (!$.isinstance(rel, Command)) {
          continue;
        }
        done = asyncio.get_running_loop().create_future();
        done.set_result(Verdict("allow", "release held key after refused shortcut"));
        now = self.clock.now();
        t = ActionTiming(timing.turn, $.attr(timing, "index"), ($.fmt($.attr(rel, "raw")) + "  [refused shortcut]"), timing.frame_t, now, now, now, now);
        yield* self._dispatch(rel, t, frame, done);
        self._planned_held.discard(key);
      }
    } finally {
      self._releasing = false;
    }
  }
  *_release_where_pressed(release, timing, frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [release, timing, frame] = $.bindKw(arguments, ["release", "timing", "frame"]);
    const self = this;
    let at, back, c, done, now, t, ran, $t1, $t2, $t3;
    [at, self._held_at] = $.unpack($.tup(self._held_at, null), 2);
    if ((at == null)) {
      return null;
    }
    back = parse_line(("move " + $.fmt($.getitem(at, 0)) + " " + $.fmt($.getitem(at, 1))), $.kw({ width: frame.width, height: frame.height }));
    if (!$.isinstance(back, Command)) {
      return null;
    }
    self._pointer_at = at;
    for (c of $.iter($.tup(back, release))) {
      done = asyncio.get_running_loop().create_future();
      done.set_result(Verdict("allow", "release where pressed (the release was refused)"));
      now = self.clock.now();
      t = ActionTiming(timing.turn, $.attr(timing, "index"), ($.fmt($.attr(c, "raw")) + "  [release where pressed]"), timing.frame_t, now, now, now, now);
      self._moving_back = (c === back);
      yield* self._dispatch(c, t, frame, done);
      self._moving_back = false;
      ran = ($.t($t3 = self.timings) ? ($.t($t2 = ($.getitem(self.timings, -1) === t)) ? ($.t($t1 = $.eq(t.extra.get("verdict"), "allow")) ? !$.t(t.extra.get("error")) : $t1) : $t2) : $t3);
      if (!$.t(ran)) {
        self.print(("  " + $.fmt($.attr(c, "raw")) + " did not run: held input is let go where the button went down"));
        return null;
      }
    }
  }
  _snap(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let table, x, y, hits, _, n, el, label, line, $t1;
    table = self.table;
    if (((table == null) || !$.eq(cmd.verb, "point_at"))) {
      return cmd;
    }
    [x, y] = $.unpack($.tup($.getitem(cmd.args, "x"), $.getitem(cmd.args, "y")), 2);
    hits = (() => { const $r = []; for (const [n, el] of $.iter(table.elements.items())) { if (!(!$.t(el.get("covered")) && ($.le($.getitem(el, "x"), x) && $.lt(x, $.add($.getitem(el, "x"), $.getitem(el, "w")))) && ($.le($.getitem(el, "y"), y) && $.lt(y, $.add($.getitem(el, "y"), $.getitem(el, "h")))))) continue; $r.push($.tup($.mul($.getitem(el, "w"), $.getitem(el, "h")), n, el)); } return $r; })();
    if (!$.t(hits)) {
      return cmd;
    }
    [_, n, el] = $.unpack($.min(hits, $.kw({ key: ((h) => $.tup($.getitem(h, 0), $.getitem(h, 1))) })), 3);
    label = ($.t($t1 = cmd.args.get("label")) ? $t1 : $.slice(element_name(el), null, MAX_LABEL_CHARS));
    line = $.add(("point #" + $.fmt(n)), ($.t(cmd.args.get("label")) ? (" " + $.fmt(quote($.getitem(cmd.args, "label")))) : ""));
    return Command("el_point", $.dictOf(["el", n], ["element", el], ["table", table.table], ["label", label]), line, $.attr(cmd, "index"), $.kw({ source: cmd.as_written, comment: cmd.comment }));
  }
  _stopping() {
    const self = this;
    let $t1, $t2;
    return ($.t($t1 = ($.t($t2 = self.killswitch.stopped) ? $t2 : self.interrupted.is_set())) ? !$.t(self._releasing) : $t1);
  }
  *_start_retry(cmd, frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, frame] = $.bindKw(arguments, ["cmd", "frame"]);
    const self = this;
  }
  _restore_gate(held, typed_state) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [held, typed_state] = $.bindKw(arguments, ["held", "typed_state"]);
    const self = this;
    if (!$.eq(held, self.gate.held)) {
      $m.clear(self.gate.held);
      self.gate.held.update(held);
    }
    if ($.hasattr(self.gate, "typed_line")) {
      [self.gate.typed_line, self.gate.typed_overflow] = $.unpack($.slice(typed_state, null, 2), 2);
    }
    if (($.gt($.len(typed_state), 2) && $.hasattr(self.gate, "typed_in_task"))) {
      self.gate.typed_in_task = $.getitem(typed_state, 2);
    }
    if (($.gt($.len(typed_state), 3) && $.hasattr(self.gate, "typed_unknown"))) {
      self.gate.typed_unknown = $.getitem(typed_state, 3);
    }
    if (($.gt($.len(typed_state), 4) && $.hasattr(self.gate, "_floor_unsent"))) {
      self.gate._floor_unsent = $.getitem(typed_state, 4);
    }
    if ($.hasattr(self.gate, "forget_address_bar")) {
      self.gate.forget_address_bar();
    }
  }
  _skip_stopped(cmd, timing, held, typed_state) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, timing, held, typed_state] = $.bindKw(arguments, ["cmd", "timing", "held", "typed_state"]);
    if (held === undefined) held = null;
    if (typed_state === undefined) typed_state = null;
    const self = this;
    timing.dispatched_t = self.clock.now();
    $.setitem(timing.extra, "skipped", "interrupted");
    if (((held != null) && !$.eq(held, self.gate.held))) {
      $m.clear(self.gate.held);
      self.gate.held.update(held);
    }
    if (((typed_state != null) && $.hasattr(self.gate, "typed_line"))) {
      [self.gate.typed_line, self.gate.typed_overflow] = $.unpack($.slice(typed_state, null, 2), 2);
    }
    if (((typed_state != null) && $.gt($.len(typed_state), 2) && $.hasattr(self.gate, "typed_in_task"))) {
      self.gate.typed_in_task = $.getitem(typed_state, 2);
    }
    if (((typed_state != null) && $.gt($.len(typed_state), 3) && $.hasattr(self.gate, "typed_unknown"))) {
      self.gate.typed_unknown = $.getitem(typed_state, 3);
    }
    if (((typed_state != null) && $.gt($.len(typed_state), 4) && $.hasattr(self.gate, "_floor_unsent"))) {
      self.gate._floor_unsent = $.getitem(typed_state, 4);
    }
    if ($.hasattr(self.gate, "forget_address_bar")) {
      self.gate.forget_address_bar();
    }
    if (($.in_(cmd.verb, MUTATING) && $.t(self._turn_actions) && $.eq($.getitem(self._turn_actions, -1), self._action_entry(cmd)))) {
      $m.pop(self._turn_actions);
      if (($.t(self._turn_keys) && $.eq($.getitem($.getitem(self._turn_keys, -1), 0), self._line_key(cmd)))) {
        $m.pop(self._turn_keys);
      }
    }
    if ($.in_(cmd.verb, draw.ALL_DRAW_VERBS)) {
      self.draw_budget.release(cmd);
    }
    if (($.eq(cmd.verb, "hold") && $.eq(cmd.args.get("key"), "mouse"))) {
      self._planned_held.discard("mouse");
    }
    self._not_run(cmd);
    $m.append(self.confirmed, ($.fmt(cmd.as_written) + " (skipped: interrupted)"));
    self.print(("  SKIPPED " + $.fmt($.attr(cmd, "raw")) + ": stopped before it was sent"));
    self._log("stop_skipped", $.kw({ line: $.attr(cmd, "raw") }));
    self._finish_timing(timing);
  }
  *_finalize(cmd, assessed) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, assessed] = $.bindKw(arguments, ["cmd", "assessed"]);
    const self = this;
    let confirm, answered;
    confirm = self.gate.confirm;
    if (((confirm == null) || $.t(self.cfg.app_client))) {
      return (yield* self.gate.finalize(cmd, assessed));
    }
    answered = function* answered(c, v) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [c, v] = $.bindKw(arguments, ["c", "v"]);
      let ok;
      if ($.t((yield* self._start_launch_covers(c, v)))) {
        return true;
      }
      ok = false;
      try {
        ok = $.bool((yield* self._ask_terminal(confirm, c, v)));
        return ok;
      } finally {
        self._log("confirm_asked", $.kw({ line: c.as_written, ok }));
      }
    };
    self.gate.confirm = answered;
    try {
      return (yield* self.gate.finalize(cmd, assessed));
    } finally {
      self.gate.confirm = confirm;
    }
  }
  *_ask_said_confirm(ask) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ask] = $.bindKw(arguments, ["ask"]);
    const self = this;
    let cmd, v, out, yes;
    cmd = Command("say", $.dictOf(["text", ask]), ("say " + $.fmt(quote(ask))));
    v = Verdict("confirm", ($.fmt(say_turn.SAID_CONFIRM) + $.fmt(ask)), $.kw({ force: true }));
    out = (yield* self._finalize(cmd, v));
    yes = $.eq(out.action, "allow");
    self._log("said_confirm", $.kw({ said: ask, ok: yes }));
    return yes;
  }
  *_ask_terminal(confirm, c, v, shell) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [confirm, c, v, shell] = $.bindKw(arguments, ["confirm", "c", "v", "shell"]);
    if (shell === undefined) shell = false;
    const self = this;
    let closed, front, kind, win, into, task, ok;
    self._answering = true;
    self._asked_t = time.monotonic();
    self._prompt_click_excused = false;
    closed = false;
    try {
      if ((self.front_app != null)) {
        [front, kind] = $.unpack((yield* asyncio.to_thread($.attr(self, "_read_front"))), 2);
        if (((front == null) || !$.eq(front, self._answered_in))) {
          self._refocus_target = front;
          self._target_kind = kind;
          self._target_pending = false;
          self._target_win = (yield* self._front_window_of(front));
          self._surface_closed = false;
        }
        self._bound = null;
        if (((front != null) && $.t(self._windows_on()) && $.t(self._answers_at_terminal()))) {
          win = (yield* asyncio.to_thread($.attr(self.front_app, "front_window")));
          if (((win != null) && $.eq($.getitem(win, 1), front))) {
            self._bound = self._planned.at_prompt(win, kind);
          }
        }
        if (((self._bound != null) && !$.t(self._bound.replaced))) {
          into = (yield* asyncio.to_thread($.attr(self, "_window_label"), self._bound.window));
          if ((into == null)) {
            self._bound = null;
            self._log("refocus", $.kw({ line: c.verb, result: "bound_unnamed" }));
          } else {
            v = replace(v, $.kw({ into }));
          }
        }
        if ((self._bound != null)) {
          self._log("refocus", $.kw({ line: c.verb, result: "bound", replaced: self._bound.replaced }));
        }
        self._off_task = false;
        self._unbound_win = null;
        if (((self._bound == null) && $.t(sends_keys(c)) && (front != null) && $.eq(front, self._refocus_target))) {
          win = null;
          if ($.t(self._windows_on())) {
            win = (yield* asyncio.to_thread($.attr(self.front_app, "front_window")));
            if (((win == null) || !$.eq($.getitem(win, 1), front))) {
              win = null;
            }
          }
          task = self._task_win;
          if ((task != null)) {
            if ($.t((yield* asyncio.to_thread($.attr(self, "_frame_host"), $.getitem(task, 1))))) {
              self._off_task = !$.eq(win, task);
              if (!$.t(self._off_task)) {
                self._unbound_win = task;
              }
            } else {
              self._off_task = !$.eq(front, $.getitem(task, 1));
            }
            if ($.t(self._off_task)) {
              self._log("refocus", $.kw({ line: c.verb, result: "off_task_at_prompt" }));
            }
          }
          if ((win != null)) {
            into = (yield* asyncio.to_thread($.attr(self, "_window_label"), win));
            if ((into != null)) {
              v = replace(v, $.kw({ into }));
            }
          }
        }
      }
      if ($.t(shell)) {
        v = replace(v, $.kw({ into: null }));
      }
      ok = (yield* confirm(c, v));
      closed = true;
    } finally {
      self._answering = false;
      self._answered_t = time.monotonic();
      if ((self.front_app != null)) {
        self._refocus_due = true;
        self._answered_in = null;
      }
      if (!$.t(closed)) {
        self._prompt_clicked = false;
        self._release_prompt_mouse();
      }
    }
    if ((self.front_app != null)) {
      self._answered_in = (yield* asyncio.to_thread($.attr(self.front_app, "front_pid")));
    }
    yield* self._settle_prompt_mouse($.kw({ shell }));
    return ok;
  }
  _front_kind() {
    const self = this;
    let reader, kind, $t1;
    reader = $.getattr(self.front_app, "transient_front", null);
    if ((reader == null)) {
      return null;
    }
    try {
      kind = reader();
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e1;
      }
    }
    return ($.in_(kind, TRANSIENT_KINDS) ? kind : null);
  }
  _read_front() {
    const self = this;
    let front;
    if (!(self.front_app != null)) throw $.AssertionError();
    front = self.front_app.front_pid();
    return $.tup(front, ((front != null) ? self._front_kind() : null));
  }
  *_ask_to_adopt(cmd, pid) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, pid] = $.bindKw(arguments, ["cmd", "pid"]);
    const self = this;
    let confirm, bundle, name, verdict, adopted, target, answered_in, $t1;
    confirm = self.gate.confirm;
    if (((confirm == null) || $.t(self.cfg.app_client) || (self.front_app == null))) {
      return "adopt_cannot_ask";
    }
    if ($.eq($.getattr(self.gate, "profile", "main"), "floor")) {
      self._log("refocus", $.kw({ line: cmd.verb, result: "adopt_floor" }));
      return "adopt_floor";
    }
    bundle = (yield* asyncio.to_thread($.attr(self.front_app, "bundle_id"), pid));
    if ((bundle == null)) {
      return "adopt_bundle_unknown";
    }
    if ($.in_($m.lower(bundle), ADOPT_NEVER)) {
      self._log("refocus", $.kw({ line: cmd.verb, result: "adopt_never", bundle }));
      return "adopt_never";
    }
    name = ($.t($t1 = (yield* asyncio.to_thread($.attr(self.front_app, "app_name"), pid))) ? $t1 : bundle);
    verdict = Verdict("confirm", $.kw({ reason: ("the click brought \"" + $.fmt(name) + "\" (" + $.fmt(bundle) + ") forward; type into it?") }));
    self._log("refocus", $.kw({ line: cmd.verb, result: "adopt_ask", bundle }));
    adopted = false;
    try {
      if (!$.t((yield* self._ask_terminal(confirm, cmd, verdict)))) {
        return "adopt_declined";
      }
      [target, answered_in] = $.unpack($.tup(self._refocus_target, self._answered_in), 2);
      if (($.t(self._target_pending) || !$.eq(target, pid) || (answered_in == null) || $.eq(target, answered_in))) {
        return "adopt_changed";
      }
      adopted = true;
      return null;
    } finally {
      if (!$.t(adopted)) {
        self._refocus_target = null;
        self._target_kind = null;
        self._target_win = null;
        self._target_pending = false;
        self._bound = null;
        self._log("refocus", $.kw({ line: cmd.verb, result: "adopt_target_dropped" }));
      }
    }
  }
  *_refocus(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let target, answered_in, result, front, kind, why, closed, what, frame, win, how;
    if ((!$.t(self._refocus_due) || (self.front_app == null) || !$.t(sends_keys(cmd)) || $.t(self._stopping()))) {
      return null;
    }
    if (((self._bound != null) && !$.t(self._target_pending))) {
      return (yield* self._refocus_bound(cmd, self._bound));
    }
    if (($.t(self._surface_closed) && !$.t(self._target_pending))) {
      return self._refocus_after_closed(cmd);
    }
    [target, answered_in] = $.unpack($.tup(self._refocus_target, self._answered_in), 2);
    if (((target == null) || (answered_in == null) || $.eq(target, answered_in))) {
      if ((target == null)) {
        result = "no_target";
      } else if ((answered_in == null)) {
        result = "answered_in_unknown";
      } else {
        result = "target_is_terminal";
      }
      return self._refuse_keys(cmd, result);
    }
    if (($.t(self._off_task) && !$.t(self._target_pending))) {
      return self._refuse_keys(cmd, "off_task_app", OFF_TASK_APP);
    }
    [front, kind] = $.unpack((yield* asyncio.to_thread($.attr(self, "_read_front"))), 2);
    if ($.t(self._target_pending)) {
      if (((front == null) || $.eq(front, answered_in))) {
        return self._refuse_keys(cmd, "pending_terminal_in_front");
      }
      if ($.eq(front, target)) {
        return self._refuse_keys(cmd, "pending_old_target_in_front");
      }
      why = (yield* self._ask_to_adopt(cmd, front));
      if ((why != null)) {
        return self._refuse_keys(cmd, why);
      }
      if ($.t(self._stopping())) {
        return null;
      }
      [target, answered_in] = $.unpack($.tup(self._refocus_target, self._answered_in), 2);
      front = (yield* asyncio.to_thread($.attr(self.front_app, "front_pid")));
      if ((!$.eq(front, target) && !$.eq(front, answered_in))) {
        return self._refuse_keys(cmd, "other_app_in_front");
      }
      self._log("refocus", $.kw({ line: cmd.verb, result: "adopted" }));
    } else if (((self._target_kind != null) && (!$.eq(front, target) || !$.eq(kind, self._target_kind)))) {
      closed = self._target_kind;
      what = TARGET_CLOSED_NAMES.get(closed, "window");
      self._refocus_target = null;
      self._target_kind = null;
      self._target_win = null;
      self._unbound_win = null;
      self._surface_closed = true;
      return self._refuse_keys(cmd, "transient_target_closed", $m.format(TARGET_CLOSED, $.kw({ what })), $.kw({ kind: closed }));
    } else if ((!$.eq(front, target) && !$.eq(front, answered_in))) {
      return self._refuse_keys(cmd, "other_app_in_front");
    }
    frame = (((self._unbound_win != null) && $.eq($.getitem(self._unbound_win, 1), target)) ? self._unbound_win : null);
    if (((frame == null) && $.t(self._windows_on()))) {
      win = self._target_win;
      if (((win == null) || !$.eq($.getitem(win, 1), target))) {
        return self._refuse_keys(cmd, "target_window_unknown");
      }
      if (!$.t((yield* asyncio.to_thread($.attr(self.front_app, "window_alive"), ...$.spread(win))))) {
        return self._refuse_keys(cmd, "target_window_closed");
      }
      frame = win;
    }
    if ((frame != null)) {
      how = (yield* asyncio.to_thread(bring_window_to_front, self.front_app, frame));
    } else {
      how = (yield* asyncio.to_thread(bring_to_front, self.front_app, target));
    }
    self._log("refocus", $.kw({ line: cmd.verb, result: ($.t(how) ? "ok" : "not_in_front"), via: how }));
    if (!$.t(how)) {
      return self._refuse_keys(cmd, null);
    }
    self._refocus_due = false;
    self._send_to = target;
    self._send_to_win = frame;
    return null;
  }
  _frame_host(pid) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pid] = $.bindKw(arguments, ["pid"]);
    const self = this;
    let $t1, $t2;
    try {
      return $.in_(($.t($t1 = self.front_app.bundle_id(pid)) ? $t1 : ""), WINDOWS_FRAME_HOSTS);
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, $.Exception)) {
        return false;
      } else {
        throw $e2;
      }
    }
  }
  _windows_on() {
    const self = this;
    let $t1;
    return ($.t($t1 = !$.t(self.cfg.app_client)) ? window_readers(self.front_app) : $t1);
  }
  *_refocus_bound(cmd, bound) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, bound] = $.bindKw(arguments, ["cmd", "bound"]);
    const self = this;
    let front_app, win, pid, answered_in, front, how;
    front_app = self.front_app;
    if (!(front_app != null)) throw $.AssertionError();
    [win, pid] = $.unpack(bound.window, 2);
    answered_in = self._answered_in;
    if ((answered_in == null)) {
      return self._refuse_keys(cmd, "answered_in_unknown", $.kw({ bound: true }));
    }
    if ($.eq(pid, answered_in)) {
      return self._refuse_keys(cmd, "target_is_terminal", PLANNED_IS_TERMINAL, $.kw({ bound: true }));
    }
    if ($.t(bound.replaced)) {
      return self._refuse_keys(cmd, "planned_window_replaced", PLANNED_REPLACED, $.kw({ bound: true }));
    }
    if (!$.t((yield* asyncio.to_thread($.attr(front_app, "window_alive"), win, pid)))) {
      return self._refuse_keys(cmd, "planned_window_closed", PLANNED_CLOSED, $.kw({ bound: true }));
    }
    front = (yield* asyncio.to_thread($.attr(front_app, "front_window")));
    if ((front == null)) {
      return self._refuse_keys(cmd, "other_app_in_front", $.kw({ bound: true }));
    }
    if (!$.eq(front, bound.window)) {
      if ($.eq($.getitem(front, 1), pid)) {
        return self._refuse_keys(cmd, "planned_window_replaced", PLANNED_REPLACED, $.kw({ bound: true }));
      }
      if (!$.in_($.getitem(front, 1), $.tup(answered_in, self._refocus_target))) {
        return self._refuse_keys(cmd, "other_app_in_front", $.kw({ bound: true }));
      }
    }
    how = (yield* asyncio.to_thread(bring_window_to_front, front_app, bound.window));
    self._log("refocus", $.kw({ line: cmd.verb, result: ($.t(how) ? "ok" : "not_in_front"), via: how, bound: true }));
    if (!$.t(how)) {
      return self._refuse_keys(cmd, null);
    }
    self._refocus_due = false;
    self._send_to = pid;
    self._send_to_win = bound.window;
    return null;
  }
  _window_label(window) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [window] = $.bindKw(arguments, ["window"]);
    const self = this;
    let front_app, win, pid, hosted, app_pid, app, title, $t1, $t2, $t3, $t4, $t5;
    front_app = self.front_app;
    if (!(front_app != null)) throw $.AssertionError();
    [win, pid] = $.unpack(window, 2);
    try {
      hosted = $.getattr(front_app, "hosted_pid", null);
      app_pid = ($.t($t1 = ($.callable(hosted) ? hosted(win, pid) : null)) ? $t1 : pid);
      app = prompt_label(($.t($t3 = front_app.app_name(app_pid)) ? $t3 : ($.t($t2 = front_app.bundle_id(app_pid)) ? $t2 : "")));
      title = front_app.window_title(win, pid);
    } catch ($e4) {
      const $e = $.exc($e4);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e4;
      }
    }
    if ((!$.t(app) || (title == null))) {
      return null;
    }
    return ($.fmt(app) + ", " + $.fmt(($.t($t5 = prompt_label(title)) ? $t5 : "untitled window")));
  }
  *_window_under(cmd, frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, frame] = $.bindKw(arguments, ["cmd", "frame"]);
    const self = this;
    let gx, gy, $t1;
    if ((frame == null)) {
      return null;
    }
    try {
      [gx, gy] = $.unpack(Mapping.for_frame(frame).to_global($.getitem(cmd.args, "x"), $.getitem(cmd.args, "y")), 2);
      return (yield* asyncio.to_thread($.attr(self.front_app, "window_at"), gx, gy));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e1;
      }
    }
  }
  *_look_planned(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    if (((self._planned.window == null) || !$.t(sends_keys(cmd)) || !$.t(self._windows_on()))) {
      return null;
    }
    self._planned.look((yield* asyncio.to_thread($.attr(self.front_app, "front_window"))));
  }
  _track_planned(cmd, res, left_click, clicked) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, res, left_click, clicked] = $.bindKw(arguments, ["cmd", "res", "left_click", "clicked"]);
    const self = this;
    let platform;
    if (!$.t(self._windows_on())) {
      return null;
    }
    if ((res.error != null)) {
      if ($.in_(cmd.verb, MUTATING)) {
        self._planned.drop();
        self._task_win = null;
      }
    } else if ($.t(left_click)) {
      self._planned.clicked(clicked);
      self._task_win = clicked;
    } else {
      platform = resolve_platform(self.cfg.platform);
      self._planned.ran(cmd, platform);
      if (!$.t(keeps_window(cmd, platform))) {
        self._task_win = null;
      }
    }
  }
  *_after_focus_click(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let target, kind, front, now, result, why, how;
    [target, self._focus_click_target] = $.unpack($.tup(self._focus_click_target, null), 2);
    if (((target == null) || (self.front_app == null) || $.t(sends_keys(cmd)) || $.t(self._stopping()))) {
      return null;
    }
    kind = self._target_kind;
    if ((kind != null)) {
      [front, now] = $.unpack((yield* asyncio.to_thread($.attr(self, "_read_front"))), 2);
      if (($.eq(front, target) && $.eq(now, kind))) {
        return null;
      }
      [result, why] = $.unpack($.tup("transient_target_closed", $m.format(CLICK_TARGET_CLOSED, $.kw({ what: $.getitem(TARGET_CLOSED_NAMES, kind) }))), 2);
    } else if ($.t((how = (yield* asyncio.to_thread(bring_to_front, self.front_app, target))))) {
      self._log("refocus", $.kw({ line: cmd.verb, result: "ok_after_click", via: how }));
      return null;
    } else {
      [result, why] = $.unpack($.tup("gone_after_click", CLICK_TARGET_GONE), 2);
    }
    self._refocus_target = null;
    self._target_kind = null;
    self._target_win = null;
    self._target_pending = false;
    self._bound = null;
    self._surface_closed = (kind != null);
    return self._refuse_keys(cmd, result, why, $.kw({ kind }));
  }
  *_still_in_front(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let target, front_win, front;
    target = self._send_to;
    if (((target == null) || (self.front_app == null))) {
      return null;
    }
    if ((self._send_to_win != null)) {
      front_win = (yield* asyncio.to_thread($.attr(self.front_app, "front_window")));
      if ($.eq(front_win, self._send_to_win)) {
        return null;
      }
      self._refocus_due = true;
      return self._refuse_keys(cmd, "moved_before_send", $.kw({ bound: true }));
    }
    front = (yield* asyncio.to_thread($.attr(self.front_app, "front_pid")));
    if ($.eq(front, target)) {
      return null;
    }
    self._refocus_due = true;
    return self._refuse_keys(cmd, "moved_before_send");
  }
  *_front_window_of(pid) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pid] = $.bindKw(arguments, ["pid"]);
    const self = this;
    let win, $t1;
    if (((pid == null) || !$.t(self._windows_on()))) {
      return null;
    }
    try {
      win = (yield* asyncio.to_thread($.attr(self.front_app, "front_window")));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e1;
      }
    }
    return (((win != null) && $.eq($.getitem(win, 1), pid)) ? win : null);
  }
  _refocus_after_closed(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let keys;
    keys = ($.eq(cmd.verb, "press") ? chord_keys(cmd.args.get("keys", $.tup())) : null);
    if (($.in_(keys, SHELL_KEYS) && !$.t(self.gate.held) && $.t(self._windows_on()) && $.eq(resolve_platform(self.cfg.platform), "windows"))) {
      self._shell_key_due = true;
      self._log("refocus", $.kw({ line: cmd.verb, result: "shell_key" }));
      return null;
    }
    return self._refuse_keys(cmd, "surface_closed", SURFACE_CLOSED);
  }
  *_ask_start_launch(cmd, verdict, frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, verdict, frame] = $.bindKw(arguments, ["cmd", "verdict", "frame"]);
    const self = this;
    let planned, text, reopen, ask, tty, ok, $t1, $t2;
    planned = (yield* self._start_launch_planned(cmd, verdict));
    if ((planned == null)) {
      return true;
    }
    [text, reopen] = $.unpack(planned, 2);
    ask = Verdict("confirm", start_launch.REASON);
    tty = self._raw_terminal();
    if ((tty == null)) {
      return true;
    }
    try {
      tty.write($m.format(start_launch.NOTE, $.kw({ text })));
      tty.flush();
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return true;
      } else {
        throw $e1;
      }
    }
    ok = false;
    try {
      try {
        ok = $.bool((yield* self._ask_terminal(self.gate.confirm, cmd, ask, $.kw({ shell: true }))));
      } catch ($e2) {
        const $e = $.exc($e2);
        if ($.isinstance($e, $.Exception)) {
          ok = false;
        } else {
          throw $e2;
        }
      }
    } finally {
      self._log("confirm_asked", $.kw({ line: cmd.as_written, ok, start_launch: true }));
    }
    if ((!$.t(ok) || $.t(self._stopping()))) {
      return ok;
    }
    self._start_launch = start_launch.StartLaunch($.kw({ text, turn: self._turn_no, stage: ($.t(reopen) ? "win" : "type") }));
    self._bound = null;
    self._off_task = false;
    self._unbound_win = null;
    self._target_pending = false;
    self._surface_closed = true;
    self._log("start_launch_yes", $.kw({ chars: $.len(text), reopen }));
    if ($.t(reopen)) {
      yield* self._reopen_start(frame);
    }
    return true;
  }
  *_reopen_start(frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame] = $.bindKw(arguments, ["frame"]);
    const self = this;
    let win, now, timing, launch;
    win = parse_line("press win");
    now = self.clock.now();
    timing = ActionTiming(self._turn_no, 0, $.attr(win, "raw"), now, now, now, now, now);
    self.print(("cmd " + $.fmt(self._turn_no) + ".0  " + $.fmt($.attr(win, "raw")) + "  (opens Start again for the confirmed launch)"));
    yield* self._dispatch(win, timing, frame);
    launch = self._start_launch;
    if ((launch == null)) {
      return null;
    }
    if (($.eq(launch.stage, "type") && $.eq(self._target_kind, "search") && !$.t(self._surface_closed))) {
      launch.stage = "return";
    } else {
      self._void_start_launch(start_launch.VOID_SEARCH_CLOSED);
    }
  }
  *_start_launch_planned(cmd, verdict) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, verdict] = $.bindKw(arguments, ["cmd", "verdict"]);
    const self = this;
    let start_key, text;
    start_key = start_launch.is_start_key(cmd);
    if (((self._start_launch != null) || $.t(verdict.confirmed) || !($.t(start_key) || (start_launch.typed_name(cmd) != null)) || $.t(self.gate.held) || $.t(self.cfg.app_client) || $.t(self.cfg.dry_run) || $.t(self.cfg.background) || (self.gate.confirm == null) || !$.t(self.gate.live) || (self.front_app == null) || !$.t(self._windows_on()) || !$.t(self._answers_at_terminal()) || (self._raw_terminal() == null) || !$.eq(resolve_platform(self.cfg.platform), "windows"))) {
      return null;
    }
    if ($.t(start_key)) {
      text = (yield* self._launch_ahead(((lines) => start_launch.planned(cmd, lines))));
      return ((text != null) ? $.tup(text, false) : null);
    }
    if (($.t(self._surface_closed) || $.t(self._target_pending) || (self._bound != null))) {
      return null;
    }
    if (!$.eq((yield* asyncio.to_thread($.attr(self, "_front_kind"))), "search")) {
      return null;
    }
    if (($.t(self._refocus_due) && !$.eq(self._target_kind, "search"))) {
      return null;
    }
    text = (yield* self._launch_ahead(((lines) => start_launch.planned_in_open_search(cmd, lines))));
    return ((text != null) ? $.tup(text, true) : null);
  }
  *_launch_ahead(match) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [match] = $.bindKw(arguments, ["match"]);
    const self = this;
    let loop_, deadline, lines, ended, found;
    loop_ = asyncio.get_running_loop();
    deadline = $.add(loop_.time(), START_LAUNCH_WAIT_S);
    while (true) {
      [lines, ended] = $.unpack(self._lines_queued(), 2);
      found = match(lines);
      if (!$.eq(found, start_launch.MORE)) {
        return found;
      }
      if (($.t(ended) || $.t(self._stopping()) || $.ge(loop_.time(), deadline))) {
        return null;
      }
      yield* asyncio.sleep(START_HOLD_POLL_S);
    }
  }
  _start_launch_step(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let launch;
    launch = self._start_launch;
    if ((launch == null)) {
      return null;
    }
    if ($.eq(launch.stage, "asking")) {
      self._start_launch = null;
      return null;
    }
    if (!$.eq(launch.turn, self._turn_no)) {
      self._void_start_launch(start_launch.VOID_TURN);
    } else if ($.t(launch.waits(cmd))) {
      return null;
    } else if ($.t(launch.expects(cmd))) {
      launch.stage = $.dictOf(["win", "type"], ["type", "return"]).get(launch.stage, "asking");
    } else {
      self._void_start_launch(start_launch.VOID_OTHER_LINE);
    }
  }
  _void_start_launch(why) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [why] = $.bindKw(arguments, ["why"]);
    const self = this;
    self._start_launch = null;
    self._log("start_launch_void", $.kw({ why }));
  }
  *_start_launch_covers(cmd, v) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, v] = $.bindKw(arguments, ["cmd", "v"]);
    const self = this;
    let launch, front, kind, win;
    launch = self._start_launch;
    if (((launch == null) || !$.eq(launch.stage, "asking"))) {
      return false;
    }
    self._start_launch = null;
    if (!$.t(launch.typed_ok)) {
      self._void_start_launch(start_launch.VOID_TYPE_FAILED);
      return false;
    }
    if ((!$.eq(v.reason, UNKNOWN_FOCUS) || !$.t(start_launch.is_return(cmd)) || $.t(self.gate.held))) {
      self._void_start_launch(start_launch.VOID_REASON);
      return false;
    }
    yield* self._settle_start_results(launch);
    [front, kind] = $.unpack((yield* asyncio.to_thread($.attr(self, "_read_front"))), 2);
    win = (yield* self._front_window_of(front));
    if (((front == null) || !$.eq(kind, "search") || !$.eq(front, self._refocus_target) || !$.eq(self._target_kind, "search") || (win == null) || !$.eq(win, self._target_win))) {
      self._void_start_launch(start_launch.VOID_SEARCH_CLOSED);
      return false;
    }
    self._log("start_launch_covered", $.kw({ line: cmd.as_written }));
    self.print(("  " + $.fmt($.attr(cmd, "raw")) + ": confirmed by the yes for this Start-menu launch"));
    return true;
  }
  *_settle_start_results(launch) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [launch] = $.bindKw(arguments, ["launch"]);
    const self = this;
    let loop_, start, changes, quiet_since, now, seen;
    loop_ = asyncio.get_running_loop();
    start = $.sub(loop_.time(), $.max(0.0, $.sub(time.monotonic(), launch.typed_at)));
    [changes, quiet_since] = $.unpack($.tup($.getattr(self.ring, "changes", 0), loop_.time()), 2);
    while (!$.t(self._stopping())) {
      now = loop_.time();
      seen = $.getattr(self.ring, "changes", 0);
      if (!$.eq(seen, changes)) {
        [changes, quiet_since] = $.unpack($.tup(seen, now), 2);
      }
      if ($.ge($.sub(now, start), START_RESULTS_MAX_S)) {
        break;
      }
      if (($.ge($.sub(now, start), START_RESULTS_MIN_S) && $.ge($.sub(now, quiet_since), START_RESULTS_QUIET_S))) {
        break;
      }
      yield* asyncio.sleep(START_HOLD_POLL_S);
    }
    self._log("start_results_wait", $.kw({ ms: $.round($.mul($.sub(loop_.time(), start), 1000)) }));
  }
  *_after_shell_key(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let run_box, win;
    self._shell_key_due = false;
    run_box = $.eq(chord_keys(cmd.args.get("keys", $.tup())), $.setOf("cmd", "r"));
    win = (yield* asyncio.to_thread($.attr(self, "_front_after_shell_key"), run_box));
    if ((win == null)) {
      self._log("refocus", $.kw({ line: cmd.verb, result: "shell_key_no_target" }));
      return null;
    }
    [self._refocus_target, self._target_win] = $.unpack($.tup($.getitem(win, 1), win), 2);
    self._target_kind = (yield* asyncio.to_thread($.attr(self, "_front_kind")));
    self._target_pending = false;
    self._surface_closed = false;
    self._log("refocus", $.kw({ line: cmd.verb, result: "shell_key_target", kind: self._target_kind }));
  }
  _front_after_shell_key(run_box) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [run_box] = $.bindKw(arguments, ["run_box"]);
    const self = this;
    let deadline, last, win, $t1;
    if (!(self.front_app != null)) throw $.AssertionError();
    deadline = $.add(time.monotonic(), SHELL_KEY_WAIT_S);
    last = null;
    while (true) {
      try {
        win = self.front_app.front_window();
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, $.Exception)) {
          win = null;
        } else {
          throw $e1;
        }
      }
      if (((win != null) && !$.eq($.getitem(win, 1), self._answered_in) && $.t(self._shell_surface_front(run_box)))) {
        if ($.eq(win, last)) {
          return win;
        }
        last = win;
      } else {
        last = null;
      }
      if ($.ge(time.monotonic(), deadline)) {
        return null;
      }
      time.sleep(START_HOLD_POLL_S);
    }
  }
  _shell_surface_front(run_box) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [run_box] = $.bindKw(arguments, ["run_box"]);
    const self = this;
    let reader, $t1;
    if (!$.t(run_box)) {
      return $.eq(self._front_kind(), "search");
    }
    reader = $.getattr(self.front_app, "run_box_front", null);
    try {
      return ($.callable(reader) ? $.bool(reader()) : false);
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return false;
      } else {
        throw $e1;
      }
    }
  }
  _launcher_front() {
    const self = this;
    let $t1;
    return ($.t($t1 = self._shell_surface_front($.kw({ run_box: false }))) ? $t1 : self._shell_surface_front($.kw({ run_box: true })));
  }
  _refuse_keys(...$args) {
    let [cmd, result, why, fields] = $.params($args, ["cmd", "result", "why"], false, [], true);
    if (why === undefined) why = $default1_why;
    const self = this;
    self._last_refusal = result;
    if ((result != null)) {
      self._log("refocus", $.kw({ line: cmd.verb, result, ...$.obj(fields) }));
    }
    self.print(("  REFUSED " + $.fmt(cmd.verb) + " line: " + $.fmt(why)));
    return why;
  }
  *_retarget(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let front, result;
    if ((!$.t(self._refocus_due) || (self.front_app == null) || $.t(sends_keys(cmd)) || !$.t(moves_focus(cmd)))) {
      return null;
    }
    self._bound = null;
    self._off_task = false;
    self._unbound_win = null;
    if ((self._answered_in == null)) {
      return null;
    }
    front = (yield* asyncio.to_thread($.attr(self, "_front_after_line")));
    if (((front == null) || !$.eq(front, self._answered_in))) {
      self._refocus_target = front;
      self._target_kind = ((front != null) ? (yield* asyncio.to_thread($.attr(self, "_front_kind"))) : null);
      self._target_pending = false;
      self._target_win = (yield* self._front_window_of(front));
      self._surface_closed = false;
      self._log("refocus", $.kw({ line: cmd.verb, result: ((front != null) ? "retarget" : "no_target") }));
    } else {
      result = ($.t(self._target_pending) ? "pending_rearmed" : "pending");
      self._target_pending = true;
      self._surface_closed = false;
      self._log("refocus", $.kw({ line: cmd.verb, result }));
    }
  }
  _front_after_line() {
    const self = this;
    let front, i;
    if (!(self.front_app != null)) throw $.AssertionError();
    front = null;
    for (i of $.iter($.range($.max(1, $.round($.truediv(RETARGET_WAIT_S, RETARGET_POLL_S)))))) {
      if ($.t(i)) {
        time.sleep(RETARGET_POLL_S);
      }
      front = self.front_app.front_pid();
      if (((front != null) && !$.eq(front, self._answered_in))) {
        return front;
      }
    }
    return front;
  }
  *_before_moving_line(cmd, frame, left_click) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, frame, left_click] = $.bindKw(arguments, ["cmd", "frame", "left_click"]);
    const self = this;
    let front_app, kind, reader, gx, gy, win, $t1;
    if (($.t(self.cfg.dry_run) || !$.t(self._windows_on()) || $.t(self._releasing))) {
      return null;
    }
    front_app = self.front_app;
    kind = null;
    if ($.t(left_click)) {
      reader = $.getattr(front_app, "shell_at", null);
      if ($.callable(reader)) {
        try {
          [gx, gy] = $.unpack(Mapping.for_frame(frame).to_global($.getitem(cmd.args, "x"), $.getitem(cmd.args, "y")), 2);
          kind = ($.t((yield* asyncio.to_thread(reader, gx, gy))) ? "shell" : null);
        } catch ($e1) {
          const $e = $.exc($e1);
          if ($.isinstance($e, $.Exception)) {
            kind = null;
          } else {
            throw $e1;
          }
        }
      }
    } else if (($.t(self._enters_return(cmd)) && $.t((yield* asyncio.to_thread($.attr(self, "_launcher_front")))))) {
      kind = "launcher";
    }
    if ((kind == null)) {
      return null;
    }
    win = (yield* asyncio.to_thread($.attr(front_app, "front_window")));
    return ((win != null) ? $.tup(kind, win) : null);
  }
  static _enters_return(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    if ($.eq(cmd.verb, "press")) {
      return $.in_("return", cmd.args.get("keys", $.tup()));
    }
    return ($.eq(cmd.verb, "type") && $.in_("\n", cmd.args.get("text", "")));
  }
  *_after_moving_line(cmd, moving) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, moving] = $.bindKw(arguments, ["cmd", "moving"]);
    const self = this;
    let kind, before, t0, exclude, settled, reads, settled_t, fresh, $t1;
    [kind, before] = $.unpack(moving, 2);
    t0 = time.monotonic();
    self._screen_moved = $.dictOf(["kind", kind], ["line", cmd.as_written], ["told", false]);
    exclude = ($.eq(kind, "launcher") ? $.setOf(before) : $.setOf_());
    [settled, reads] = $.unpack((yield* asyncio.to_thread($.attr(self, "_settle_front"), exclude)), 2);
    settled_t = self.clock.now();
    fresh = null;
    if (!$.t(self._stopping())) {
      try {
        fresh = (yield* self.ring.wait_for(((f) => $.ge(f.t, settled_t)), $.kw({ timeout: SCREEN_FRAME_WAIT_S })));
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, $.Exception)) {
          fresh = null;
        } else {
          throw $e1;
        }
      }
    }
    self._log("screen_moved", $.kw({ line: cmd.verb, kind, settled, reads, fresh_frame: ((fresh != null) ? fresh.seq : null), ms: $.round($.mul($.sub(time.monotonic(), t0), 1000)) }));
  }
  _settle_front(exclude) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [exclude] = $.bindKw(arguments, ["exclude"]);
    const self = this;
    let deadline, last, same, reads, win, $t1;
    if (!(self.front_app != null)) throw $.AssertionError();
    deadline = $.add(time.monotonic(), SCREEN_SETTLE_AT_MOST_S);
    [last, same, reads] = $.unpack($.tup(null, 0, 0), 3);
    while (true) {
      try {
        win = self.front_app.front_window();
      } catch ($e1) {
        const $e = $.exc($e1);
        if ($.isinstance($e, $.Exception)) {
          win = null;
        } else {
          throw $e1;
        }
      }
      reads += 1;
      if (((win == null) || $.in_(win, exclude))) {
        [last, same] = $.unpack($.tup(null, 0), 2);
      } else {
        same = ($.eq(win, last) ? $.add(same, 1) : 1);
        last = win;
        if ($.ge(same, SCREEN_SETTLE_READS)) {
          return $.tup(true, reads);
        }
      }
      if ($.ge(time.monotonic(), deadline)) {
        return $.tup(false, reads);
      }
      time.sleep(SCREEN_SETTLE_EVERY_S);
    }
  }
  _planned_on_old_screen(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    if (($.t(self._releasing) || $.t(self._lets_go(cmd)) || $.eq(cmd.verb, NAMED_VERB) || $.in_($.id(cmd), self._named_lines))) {
      return false;
    }
    return ($.in_(cmd.verb, MUTATING) || $.in_(cmd.verb, draw.ALL_DRAW_VERBS) || $.in_(cmd.verb, $.tup("move", "point", "done")));
  }
  *_dispatch_named(cmd, timing, frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, timing, frame] = $.bindKw(arguments, ["cmd", "timing", "frame"]);
    const self = this;
    let t0, res, resolved, at, waited, icon, turn_table, plan, context, frame_now, assessment, ran, $t1, $t2, $t3, $t4, $t5;
    if (($.t(self._stopping()) || $.t(self.refuses(cmd)))) {
      yield* self._dispatch(cmd, timing, frame);
      return null;
    }
    t0 = time.monotonic();
    self._named_waiting = true;
    try {
      [res, resolved, at] = $.unpack((yield* self._resolve_named(cmd)), 3);
    } finally {
      self._named_waiting = false;
    }
    waited = $.sub(time.monotonic(), t0);
    icon = false;
    if (((resolved == null) && $.eq(res.kind, "missing") && !$.t(self._stopping()))) {
      [resolved, at] = $.unpack(self._finder_icon_press(cmd), 2);
      if ((resolved != null)) {
        icon = true;
        res = named_press.Resolution($.kw({ n: resolved.args.get("el"), kind: "finder_icon" }));
      }
    }
    $.setitem(timing.extra, "named", $.dictOf(["kind", res.kind], ["waited_ms", $.round($.mul(waited, 1000))]));
    self._log("named_press", $.kw({ kind: res.kind, waited_ms: $.round($.mul(waited, 1000)), role: cmd.args.get("role") }));
    if (((resolved == null) || (at == null))) {
      if ($.t(self._stopping())) {
        self._not_run(cmd);
        timing.dispatched_t = self.clock.now();
        timing.extra.update($.kw({ verdict: "deny", skipped: true }));
        $m.append(self.confirmed, ($.fmt(cmd.as_written) + " (skipped: interrupted)"));
        self._finish_timing(timing);
        return null;
      }
      yield* self._named_refused(cmd, timing, frame, res, waited);
      return null;
    }
    resolved.comment = cmd.comment;
    self.print(("  " + $.fmt(cmd.as_written) + " -> " + $.fmt($.attr(resolved, "raw")) + " (" + $.fmt(element_text(resolved)) + ")"));
    self._named_lines.add($.id(resolved));
    turn_table = self.table;
    self.table = at;
    try {
      plan = self._plan(resolved);
    } finally {
      self.table = turn_table;
    }
    context = ("Task: " + $.fmt(self.task) + "\nRecent: " + $.fmt($m.join("; ", $.slice(self.confirmed, -4))));
    $.setitem(self._assess_context, $.id(resolved), context);
    frame_now = ($.t($t1 = self.ring.newest()) ? $t1 : frame);
    assessment = asyncio.ensure_future(self.gate.assess(resolved, frame_now, context, $.kw({ ...$.obj(plan) })));
    yield* self._dispatch(resolved, timing, frame_now, assessment, plan);
    ran = ($.t($t5 = self.timings) ? ($.t($t4 = ($.getitem(self.timings, -1) === timing)) ? ($.t($t3 = !$.eq(timing.extra.get("verdict"), "deny")) ? ($.t($t2 = !$.t(timing.extra.get("error"))) ? !$.t(timing.extra.get("skipped")) : $t2) : $t3) : $t4) : $t5);
    if (($.t(icon) && $.t(ran))) {
      $m.append(self.feedback, ($.fmt(cmd.as_written) + " selected the icon " + $.fmt($.getitem(cmd.args, "name"), "", "r") + " in Finder and did not open it: its icon does not say whether it is a folder, an app or a file. To rename it, press return."));
    }
  }
  _finder_icon_press(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let none, frame, table, n, line;
    none = $.tup(null, null);
    if (((cmd.args.get("role") != null) || (self.elements == null))) {
      return none;
    }
    if (!$.in_(named_press.FINDER_BUNDLE, $.tup(self.last_front_bundle(), $.getattr(self, "_plan_app", null)))) {
      return none;
    }
    frame = self.ring.newest();
    table = ((frame != null) ? self.elements.for_frame(frame.width, frame.height) : null);
    if (((table == null) || $.lt(table.frame_seq, frame.seq))) {
      return none;
    }
    n = named_press.finder_icon(table, $.getitem(cmd.args, "name"));
    if ((n == null)) {
      return none;
    }
    line = parse_line(("press #" + $.fmt(n)), $.kw({ width: table.width, height: table.height, index: $.attr(cmd, "index"), elements: table }));
    if (!$.isinstance(line, Command)) {
      return none;
    }
    line.source = cmd.as_written;
    return $.tup(line, table);
  }
  *_resolve_named(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let name, role, planned, planned_layers, since, acted, res, found_at, held, loop, start, end, now, frame, table, fresh, same, key, first, seq0, what, settled, line, $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8, $t9, $t10;
    [name, role] = $.unpack($.tup($.getitem(cmd.args, "name"), cmd.args.get("role")), 2);
    if ((self.elements == null)) {
      return $.tup(named_press.Resolution($.kw({ reason: "not supported here: this session reads no element tables; use #N or coordinates", kind: "no_table" })), null, null);
    }
    planned = self.table;
    planned_layers = ((planned != null) ? $.frozenset((function* ($first) { for (const el of $.iter($first)) { if (!$.t(el.get("layer"))) continue; yield $.getitem(el, "layer"); } })($.iter(planned.elements.values()))) : $.frozenset());
    since = self._last_dispatch_t;
    acted = ((since != null) && (self._turn_request_t != null) && $.ge(since, self._turn_request_t));
    res = named_press.Resolution($.kw({ reason: "no element table for the screen now", kind: "no_table" }));
    found_at = $.dictOf();
    held = null;
    loop = asyncio.get_running_loop();
    start = loop.time();
    end = $.add(start, named_press.NAMED_WAIT_S);
    while (true) {
      if ($.t(self._stopping())) {
        return $.tup(named_press.Resolution($.kw({ reason: "stopped", kind: "stopped" })), null, null);
      }
      now = loop.time();
      frame = self.ring.newest();
      table = ((frame != null) ? self.elements.for_frame(frame.width, frame.height) : null);
      fresh = ($.t($t4 = (table != null)) ? ($.t($t3 = (frame != null)) ? ($.t($t2 = $.ge(table.frame_seq, frame.seq)) ? ($.t($t1 = !$.t(acted)) ? $t1 : shows_after(frame, since, self._last_dispatch_client_t)) : $t2) : $t3) : $t4);
      if ($.t(fresh)) {
        same = ((planned != null) && $.eq(table.table, planned.table));
        res = named_press.resolve(table, name, role, ($.t(same) ? null : planned_layers));
        if ($.t(res.found)) {
          key = $.tup(table.table, res.n);
          [first, seq0] = $.unpack(found_at.setdefault(key, $.tup(now, table.frame_seq)), 2);
          what = element_describe($.getitem(table.elements, res.n));
          if (((held == null) || !$.eq($.getitem(held, 0), what))) {
            held = $.tup(what, now);
          }
          settled = ($.t($t5 = ($.t($t6 = same) ? !$.t(acted) : $t6)) ? $t5 : $.ge($.sub(now, $.getitem(held, 1)), named_press.NAMED_SEEN_S));
          if ($.t(res.by_start)) {
            settled = ($.t($t7 = settled) ? $t7 : (!$.t(same) && $.ge($.sub(now, first), named_press.RESULTS_QUIET_S)));
          } else {
            settled = ($.t($t10 = settled) ? $t10 : ($.t($t9 = $.gt(table.frame_seq, seq0)) ? $t9 : ($.t($t8 = $.ge($.sub(now, first), named_press.NAMED_QUIET_S)) ? $t8 : $.ge(now, end))));
          }
          if ($.t(settled)) {
            line = parse_line(("press #" + $.fmt(res.n)), $.kw({ width: table.width, height: table.height, index: $.attr(cmd, "index"), elements: table }));
            if ($.isinstance(line, Command)) {
              line.source = cmd.as_written;
              return $.tup(res, line, table);
            }
            res = named_press.Resolution($.kw({ reason: ($.t(line) ? line.reason : "not pressable"), kind: "missing" }));
          } else if ($.ge(now, end)) {
            res = named_press.Resolution($.kw({ reason: ("the results were still loading around \"" + $.fmt(name) + "\""), kind: "loading", candidates: [("#" + $.fmt(res.n) + " " + $.fmt(what))] }));
          }
        } else {
          held = null;
          if (($.t(same) && !$.t(acted) && $.in_(res.kind, $.tup("ambiguous", "secure", "hidden")))) {
            return $.tup(res, null, null);
          }
          if (($.t(same) && !$.t(acted) && $.eq(res.kind, "missing") && ($.t(cut_short_app_list(table)) || (settings_pane_unlisted(table, name) != null)))) {
            return $.tup(res, null, null);
          }
          if (($.in_(res.kind, named_press.SEEN_KINDS) && $.ge($.sub(now, start), named_press.NAMED_SEEN_S))) {
            return $.tup(res, null, null);
          }
        }
      } else if (((frame != null) && (table == null) && $.eq(self.elements.received, 0))) {
        res = named_press.Resolution($.kw({ reason: "not supported here: the client sends no element tables; use #N or coordinates", kind: "no_table" }));
        return $.tup(res, null, null);
      }
      if ($.ge(now, end)) {
        return $.tup(res, null, null);
      }
      yield* asyncio.sleep($.min(0.05, $.max(0.0, $.sub(end, now))));
    }
  }
  *_named_refused(cmd, timing, frame, res, waited) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, timing, frame, res, waited] = $.bindKw(arguments, ["cmd", "timing", "frame", "res", "waited"]);
    const self = this;
    let first, frame_now, pane;
    self._not_run(cmd);
    timing.dispatched_t = self.clock.now();
    timing.extra.update($.kw({ verdict: "deny", named_refused: res.kind }));
    first = !$.t(self._refused_turn);
    self._refused_turn = true;
    $m.append(self.confirmed, ($.fmt(cmd.as_written) + " (not run: " + $.fmt(res.reason) + ")"));
    $m.append(self.feedback, named_press.refusal(cmd.as_written, res, waited));
    if (($.eq(res.kind, "missing") && (self.elements != null) && ((frame_now = self.ring.newest()) != null))) {
      pane = settings_pane_unlisted(self.elements.for_frame(frame_now.width, frame_now.height), $.getitem(cmd.args, "name"));
      if (((pane != null) && !$.in_(pane, self.feedback))) {
        $m.append(self.feedback, pane);
      }
    }
    self.print(("  NOT RUN " + $.fmt(cmd.as_written) + ": " + $.fmt(res.reason)));
    self._log("named_refused", $.kw({ kind: res.kind, waited_ms: $.round($.mul(waited, 1000)), candidates: $.len(res.candidates) }));
    self._finish_timing(timing);
    if ($.t(first)) {
      yield* self._release_held_keys(timing, frame);
    }
  }
  _skip_old_screen(cmd, timing, assessment) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, timing, assessment] = $.bindKw(arguments, ["cmd", "timing", "assessment"]);
    const self = this;
    let moved;
    moved = self._screen_moved;
    if (!(moved != null)) throw $.AssertionError();
    self._not_run(cmd);
    if ((assessment != null)) {
      assessment.cancel();
    }
    if ($.in_(cmd.verb, draw.ALL_DRAW_VERBS)) {
      self.draw_budget.release(cmd);
    }
    timing.dispatched_t = self.clock.now();
    $.setitem(timing.extra, "verdict", "deny");
    $.setitem(timing.extra, "screen_moved_skipped", true);
    $m.append(self.confirmed, ($.fmt(cmd.as_written) + " (skipped: planned on the screen before the line that moved it)"));
    if (!$.t($.getitem(moved, "told"))) {
      $.setitem(moved, "told", true);
      $m.append(self.feedback, $m.format(SCREEN_MOVED_FEEDBACK, $.kw({ line: $.getitem(moved, "line"), why: $.getitem(SCREEN_MOVED_WHY, $.getitem(moved, "kind")) })));
    }
    self.print(("  SKIPPED " + $.fmt($.attr(cmd, "raw")) + ": planned on the screen before " + $.fmt($.getitem(moved, "line")) + " moved it"));
    self._log("screen_moved_skipped", $.kw({ line: cmd.verb, kind: $.getitem(moved, "kind") }));
    self._finish_timing(timing);
  }
  *_dispatch(cmd, timing, frame, assessment, plan) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, timing, frame, assessment, plan] = $.bindKw(arguments, ["cmd", "timing", "frame", "assessment", "plan"]);
    if (assessment === undefined) assessment = null;
    if (plan === undefined) plan = null;
    const self = this;
    let ms, first_refusal, error, launch, first, opened_ago, front, kept, shown, why, length, note, orig, focused, send_cmd, sends, blind_from, note_task_id, active, context, mouse, hold_at, held, typed_state, verdict, named, not_text, resend, lets_go, refocus_error, left_click, clicked, moving, changes0, seq0, latest, table_before, secure_before, kept_open, res, start_key, again, flagged, focus_before, reported, returned, rec, entry, status, menu, into, mod, app, hint, $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8, $t9, $t10, $t11, $t12, $t13, $t14, $t15, $t16, $t17, $t18;
    if ($.t(self._stopping())) {
      self._not_run(cmd);
      $m.append(self.confirmed, ($.fmt(cmd.as_written) + " (skipped: interrupted)"));
      if ((assessment != null)) {
        assessment.cancel();
      }
      return null;
    }
    if (((self._screen_moved != null) && $.t(self._planned_on_old_screen(cmd)))) {
      self._skip_old_screen(cmd, timing, assessment);
      return null;
    }
    self._focus_click_target = null;
    self._last_refusal = null;
    self._shell_key_due = false;
    self._start_launch_step(cmd);
    self._turn_verbs.add(cmd.verb);
    $m.append(self._turn_lines, cmd.as_written);
    if (($.eq(cmd.verb, "wait") && $.isinstance((ms = cmd.args.get("ms")), $.tup($.int, $.float)))) {
      self._turn_wait_ms = $.iadd(self._turn_wait_ms, ms);
    }
    yield* self._probe_back_window(cmd, frame);
    if ($.t(self.refuses(cmd))) {
      first_refusal = (!$.t(self._refused_turn) && !$.t(self.cfg.guide));
      self._refuse(cmd, timing, assessment);
      if ($.t(first_refusal)) {
        yield* self._release_held_keys(timing, frame);
      }
      return null;
    }
    if ((!$.in_("draw_checked", timing.extra) && $.t(self.refuses_draw(cmd, timing, assessment)))) {
      return null;
    }
    if (($.eq(cmd.verb, "task") && $.in_("id", cmd.args) && (self.tasks.get($.getitem(cmd.args, "id")) == null))) {
      if ((assessment != null)) {
        assessment.cancel();
      }
      error = ("unknown task #" + $.fmt($.getitem(cmd.args, "id")));
      yield* self.gate.finalize(cmd, Verdict("deny", error));
      timing.dispatched_t = self.clock.now();
      timing.extra.update($.kw({ verdict: "deny", error }));
      $m.append(self.confirmed, ($.fmt(cmd.as_written) + " (error: " + $.fmt(error) + ")"));
      self._finish_timing(timing);
      if ($.t(self.stops_on_refused_line)) {
        self.killswitch.trigger(error);
      }
      return null;
    }
    if ((!$.in_("stroke_checked", timing.extra) && $.t(self.skips_past_stroke_limit(cmd, timing, assessment)))) {
      return null;
    }
    if ((!$.t(self._releasing) && ($.in_(cmd.verb, MUTATING) || $.in_(cmd.verb, draw.ALL_DRAW_VERBS)) && $.t(self._repeats(cmd)))) {
      self._not_run(cmd);
      if ($.in_(cmd.verb, draw.ALL_DRAW_VERBS)) {
        self.draw_budget.release(cmd);
      }
      if ((assessment != null)) {
        assessment.cancel();
      }
      yield* self.gate.finalize(cmd, Verdict("deny", "repeated action"));
      timing.dispatched_t = self.clock.now();
      $.setitem(timing.extra, "verdict", "deny");
      $.setitem(timing.extra, "repeat_skipped", true);
      $m.append(self._repeat_blocked, ($.in_(cmd.verb, $.tup("type", "el_type")) ? "type [redacted]" : cmd.as_written));
      self._repeat_tail = self._action_entry(cmd);
      self._turn_not_run.add(self._line_key(cmd));
      launch = ($.t($t1 = $.eq(cmd.verb, "press")) ? self._opens_app_search(cmd) : $t1);
      first = ($.t($t2 = launch) ? !$.t(self._refused_turn) : $t2);
      if ($.t(launch)) {
        self._refused_turn = true;
      }
      self._note_element(cmd, $.add("skipped: the same action already ran in the last two turns", ($.t(launch) ? "; the rest of the reply was skipped" : "")));
      self.print(("  SKIPPED " + $.fmt($.attr(cmd, "raw")) + ": repeated"));
      self._log("repeat_skipped", $.kw({ line: $.attr(cmd, "raw") }));
      self._finish_timing(timing);
      if ($.t(first)) {
        yield* self._release_held_keys(timing, frame);
      }
      return null;
    }
    if ((!$.t(self._releasing) && $.in_(cmd.verb, MUTATING) && !$.t(self.cfg.guide) && !$.t(self.cfg.dry_run) && $.t(self._recover.blocks(cmd.verb, self._line_key(cmd))))) {
      self._not_run(cmd);
      if ((assessment != null)) {
        assessment.cancel();
      }
      yield* self.gate.finalize(cmd, Verdict("deny", "repeated action"));
      timing.dispatched_t = self.clock.now();
      $.setitem(timing.extra, "verdict", "deny");
      $.setitem(timing.extra, "repeat_skipped", true);
      $.setitem(timing.extra, "recover_skipped", true);
      self._turn_recover_skips = self._turn_recover_skips + 1;
      launch = ($.t($t3 = $.eq(cmd.verb, "press")) ? self._opens_app_search(cmd) : $t3);
      first = ($.t($t4 = launch) ? !$.t(self._refused_turn) : $t4);
      if ($.t(launch)) {
        self._refused_turn = true;
      }
      self._note_element(cmd, $.add("skipped: it changed nothing in the last turns", ($.t(launch) ? "; the rest of the reply was skipped" : "")));
      self.print(("  SKIPPED " + $.fmt($.attr(cmd, "raw")) + ": changed nothing in the last turns"));
      self._log("recover_skipped", $.kw({ line: $.attr(cmd, "raw"), turn: self._turn_no }));
      self._finish_timing(timing);
      if ($.t(first)) {
        yield* self._release_held_keys(timing, frame);
      }
      return null;
    }
    if (($.eq(cmd.verb, "open") && ((opened_ago = self._opened_again(cmd)) != null))) {
      self._not_run(cmd);
      if ((assessment != null)) {
        assessment.cancel();
      }
      yield* self.gate.finalize(cmd, Verdict("deny", "repeated action"));
      timing.dispatched_t = self.clock.now();
      $.setitem(timing.extra, "verdict", "deny");
      $.setitem(timing.extra, "repeat_skipped", true);
      self._note_element(cmd, ("skipped: this address already opened " + $.fmt(opened_ago, ".0f") + " s ago in this task"));
      self._open_again_skips = self._open_again_skips + 1;
      $m.append(self.feedback, ($.fmt(cmd.as_written) + " already ran " + $.fmt(opened_ago, ".0f") + " s ago, so it was not opened again: each open makes a new tab. The page is open (in Background mode it may be behind the window in front) and may still be loading. If opening it was the task, write done; otherwise go on with the next step."));
      self.print(("  SKIPPED " + $.fmt($.attr(cmd, "raw")) + ": already opened " + $.fmt(opened_ago, ".0f") + " s ago"));
      self._log("open_again_skipped", $.kw({ seconds: $.round(opened_ago, 1) }));
      self._finish_timing(timing);
      return null;
    }
    if (($.eq(cmd.verb, "open") && ((front = self._already_in_front(cmd)) != null))) {
      self._not_run(cmd);
      if ((assessment != null)) {
        assessment.cancel();
      }
      yield* self.gate.finalize(cmd, Verdict("deny", "repeated action"));
      timing.dispatched_t = self.clock.now();
      $.setitem(timing.extra, "verdict", "deny");
      $.setitem(timing.extra, "repeat_skipped", true);
      self._note_element(cmd, ("skipped: \"" + $.fmt(front) + "\" is already in front"));
      self._open_again_skips = self._open_again_skips + 1;
      self._front_open_skips = self._front_open_skips + 1;
      $m.append(self.feedback, $m.format(ALREADY_IN_FRONT, $.kw({ line: cmd.as_written, app: front })));
      if ($.callable((kept = $.getattr(self.executor, "kept_front", null)))) {
        kept(front);
      }
      self.print(("  SKIPPED " + $.fmt($.attr(cmd, "raw")) + ": " + $.fmt(front) + " is already in front"));
      self._log("front_open_skipped", $.kw({ app: front }));
      self._finish_timing(timing);
      return null;
    }
    if ((!$.t(self._releasing) && ((shown = self._already_shown(cmd)) != null))) {
      if ($.in_("n", cmd.args.get("keys", $.tup()))) {
        self._refused_turn = true;
      }
      self._not_run(cmd);
      if ((assessment != null)) {
        assessment.cancel();
      }
      yield* self.gate.finalize(cmd, Verdict("deny", "repeated action"));
      timing.dispatched_t = self.clock.now();
      $.setitem(timing.extra, "verdict", "deny");
      $.setitem(timing.extra, "repeat_skipped", true);
      self._note_element(cmd, "skipped: what it opens or makes is already on screen");
      if (!$.in_(shown, self.feedback)) {
        $m.append(self.feedback, shown);
      }
      self.print(("  SKIPPED " + $.fmt($.attr(cmd, "raw")) + ": already on screen"));
      self._log("shown_key_skipped", $.kw({ line: $.attr(cmd, "raw") }));
      self._finish_timing(timing);
      return null;
    }
    if ((!$.t(self._releasing) && ((why = ($.t($t5 = self._mail_body_click(cmd)) ? $t5 : self._result_row_click(cmd))) != null))) {
      self._refused_turn = true;
      self._not_run(cmd);
      if ((assessment != null)) {
        assessment.cancel();
      }
      yield* self.gate.finalize(cmd, Verdict("deny", "refused before the gate"));
      timing.dispatched_t = self.clock.now();
      $.setitem(timing.extra, "verdict", "deny");
      $.setitem(timing.extra, "repeat_skipped", true);
      self._note_element(cmd, $.add("skipped: ", $.slice($.getitem($m.split(why, ": ", 1), -1), null, 80)));
      if (!$.in_(why, self.feedback)) {
        $m.append(self.feedback, why);
      }
      self.print(("  SKIPPED " + $.fmt($.attr(cmd, "raw")) + ": " + $.fmt($.slice(why, null, 80))));
      self._log("refused_before_gate", $.kw({ line: cmd.as_written, why: $.slice(why, null, 120) }));
      self._finish_timing(timing);
      return null;
    }
    if ((!$.t(self._releasing) && ((why = self._ad_player_press(cmd)) != null))) {
      self._not_run(cmd);
      if ((assessment != null)) {
        assessment.cancel();
      }
      yield* self.gate.finalize(cmd, Verdict("deny", "refused before the gate"));
      timing.dispatched_t = self.clock.now();
      $.setitem(timing.extra, "verdict", "deny");
      $.setitem(timing.extra, "repeat_skipped", true);
      self._note_element(cmd, "skipped: an ad is playing; play or pause only holds it");
      if (!$.in_(why, self.feedback)) {
        $m.append(self.feedback, why);
      }
      self.print(("  SKIPPED " + $.fmt($.attr(cmd, "raw")) + ": " + $.fmt($.slice(why, null, 80))));
      self._log("refused_before_gate", $.kw({ line: cmd.as_written, why: $.slice(why, null, 120) }));
      self._finish_timing(timing);
      return null;
    }
    if ((!$.t(self._releasing) && ((why = (yield* self._edge_press(cmd, frame))) != null))) {
      self._refused_turn = true;
      self._not_run(cmd);
      if ((assessment != null)) {
        assessment.cancel();
      }
      yield* self.gate.finalize(cmd, Verdict("deny", "refused before the gate"));
      timing.dispatched_t = self.clock.now();
      $.setitem(timing.extra, "verdict", "deny");
      $.setitem(timing.extra, "repeat_skipped", true);
      self._note_element(cmd, "skipped: on the edge of the page's visible area");
      if (!$.in_(why, self.feedback)) {
        $m.append(self.feedback, why);
      }
      self.print(("  SKIPPED " + $.fmt($.attr(cmd, "raw")) + ": " + $.fmt($.slice(why, null, 80))));
      self._log("refused_before_gate", $.kw({ line: cmd.as_written, why: $.slice(why, null, 120) }));
      self._finish_timing(timing);
      return null;
    }
    if ((!$.t(self._releasing) && ((kept = self._subject_kept(cmd)) != null))) {
      self._refused_turn = true;
      self._not_run(cmd);
      if ((assessment != null)) {
        assessment.cancel();
      }
      yield* self.gate.finalize(cmd, Verdict("deny", "type into a reply's subject"));
      timing.dispatched_t = self.clock.now();
      $.setitem(timing.extra, "verdict", "deny");
      $.setitem(timing.extra, "repeat_skipped", true);
      self._note_element(cmd, "skipped: the reply's Subject field already holds its subject");
      if (!$.in_(kept, self.feedback)) {
        $m.append(self.feedback, kept);
      }
      self.print(("  SKIPPED " + $.fmt($.attr(cmd, "raw")) + ": a type into a reply's Subject field"));
      self._log("reply_subject_type_skipped");
      self._finish_timing(timing);
      return null;
    }
    if ((!$.t(self._releasing) && ((length = self._quick_event_length(cmd)) != null))) {
      self._refused_turn = true;
      self._not_run(cmd);
      if ((assessment != null)) {
        assessment.cancel();
      }
      yield* self.gate.finalize(cmd, Verdict("deny", "quick event length"));
      timing.dispatched_t = self.clock.now();
      $.setitem(timing.extra, "verdict", "deny");
      $.setitem(timing.extra, "repeat_skipped", true);
      self._note_element(cmd, "skipped: the quick event field keeps a length in the title");
      if (!$.in_(length, self.feedback)) {
        $m.append(self.feedback, length);
      }
      self.print(("  SKIPPED " + $.fmt($.attr(cmd, "raw")) + ": a length in Calendar's quick event field"));
      self._log("quick_event_length_skipped");
      self._finish_timing(timing);
      return null;
    }
    self._note_typing_target(cmd);
    if ((!$.t(self._releasing) && ((note = self._calendar_escape(cmd)) != null))) {
      self._refused_turn = true;
      self._not_run(cmd);
      if ((assessment != null)) {
        assessment.cancel();
      }
      yield* self.gate.finalize(cmd, Verdict("deny", "new event popover open"));
      timing.dispatched_t = self.clock.now();
      $.setitem(timing.extra, "verdict", "deny");
      $.setitem(timing.extra, "repeat_skipped", true);
      self._note_element(cmd, "skipped: the new event is not saved yet");
      if (!$.in_(note, self.feedback)) {
        $m.append(self.feedback, note);
      }
      self.print(("  SKIPPED " + $.fmt($.attr(cmd, "raw")) + ": the new event popover is open"));
      self._log("new_event_key_skipped");
      self._finish_timing(timing);
      return null;
    }
    if ((!$.t(self._releasing) && $.in_(cmd.verb, SAME_LINE_VERBS) && $.t(self._same_line_stuck(cmd)))) {
      first = !$.t(self._refused_turn);
      self._refused_turn = true;
      self._not_run(cmd);
      if ((assessment != null)) {
        assessment.cancel();
      }
      yield* self.gate.finalize(cmd, Verdict("deny", "repeated action"));
      timing.dispatched_t = self.clock.now();
      $.setitem(timing.extra, "verdict", "deny");
      $.setitem(timing.extra, "repeat_skipped", true);
      $m.append(self._same_skipped, cmd.as_written);
      self._note_element(cmd, ("skipped: it already ran " + $.fmt(SAME_LINE_LIMIT) + " times in a row in this reply and the screen did not change; the rest of the reply was skipped"));
      self.print(("  SKIPPED " + $.fmt($.attr(cmd, "raw")) + ": the same line again, no change on screen"));
      self._log("same_line_skipped", $.kw({ line: $.attr(cmd, "raw"), turn: self._turn_no }));
      self._finish_timing(timing);
      if ($.t(first)) {
        yield* self._release_held_keys(timing, frame);
      }
      return null;
    }
    self._repeat_tail = null;
    self._showed = true;
    if ($.eq(cmd.verb, "inspect")) {
      self._inspected = true;
    }
    orig = $m.pop(self._promoted_from, $.id(cmd), null);
    focused = $m.pop(self._focus_at, $.id(cmd), null);
    if ((focused == null)) {
      focused = self._focused();
    }
    cmd = self._snap(cmd);
    send_cmd = ((orig != null) ? orig : cmd);
    yield* self._settle_blind_send(send_cmd);
    sends = ($.t(self._sends(send_cmd, focused)) ? self._send_key(send_cmd, focused) : null);
    blind_from = ((sends != null) ? (yield* self._blind_send_from(send_cmd)) : null);
    if ($.eq(cmd.verb, "point")) {
      if ((assessment != null)) {
        assessment.cancel();
      }
      yield* self._point(cmd, timing, frame);
      return null;
    }
    note_task_id = null;
    if ($.eq(cmd.verb, "note")) {
      if ((self.note_task_id != null)) {
        note_task_id = self.note_task_id;
      } else {
        active = self.tasks.active();
        note_task_id = ($.t(active) ? active.id : null);
      }
    }
    if ($.eq(cmd.verb, "say")) {
      self.print(("say: \"" + $.fmt($.getitem(cmd.args, "text")) + "\""));
      $m.append(self.said, $.getitem(cmd.args, "text"));
      self._spoke = true;
      if (!$.t(plan_only($.getitem(cmd.args, "text")))) {
        self._answer_said = true;
      }
    } else if ($.in_(cmd.verb, $.tup("answer", "el_answer"))) {
      self.print(("answer: " + $.fmt($.len($.getitem(cmd.args, "text"))) + " chars"));
      $m.append(self.said, $.getitem(cmd.args, "text"));
      self._spoke = true;
      self._answer_said = true;
      self._answered = true;
    } else if ($.eq(cmd.verb, "inspect")) {
      $m.append(self._turn_inspects, cmd.as_written);
      self._inspect(cmd, frame);
    } else if ($.eq(cmd.verb, "done")) {
      self._done_summary = ($.t($t6 = $.getitem(cmd.args, "text")) ? $t6 : "done");
      self._claimed_done = self._done_summary;
    }
    if (((self._menu_opened_by != null) && $.eq(menu_opener_key(cmd, $.dictOf(["menu", "opened"])), self._menu_opened_by))) {
      if ((assessment != null)) {
        assessment.cancel();
      }
      self._not_run(cmd);
      self.print(("  REFUSED " + $.fmt(cmd.verb) + " line: " + $.fmt(MENU_OPENER_AGAIN)));
      self._log("menu_opener_again_refused", $.kw({ turn: self._turn_no }));
      $m.append(self.confirmed, ($.fmt(cmd.as_written) + " (refused: " + $.fmt(MENU_OPENER_AGAIN) + ")"));
      $m.append(self.feedback, ($.fmt(cmd.as_written) + " was refused: " + $.fmt(MENU_OPENER_AGAIN) + "."));
      self._finish_timing(timing);
      return null;
    }
    if (((why = self._hold_text_refusal(cmd)) != null)) {
      if ((assessment != null)) {
        assessment.cancel();
      }
      self._not_run(cmd);
      self.print(("  REFUSED " + $.fmt(cmd.verb) + " line: " + $.fmt(why)));
      self._log("hold_text_refused", $.kw({ line: cmd.verb, turn: self._turn_no }));
      $m.append(self.confirmed, ($.fmt(cmd.as_written) + " (refused: " + $.fmt(why) + ")"));
      $m.append(self.feedback, ($.fmt(cmd.as_written) + " was refused: " + $.fmt(why) + "."));
      self._finish_timing(timing);
      return null;
    }
    if (((why = self._corner_click_refusal(cmd)) != null)) {
      if ((assessment != null)) {
        assessment.cancel();
      }
      self._not_run(cmd);
      self.print(("  REFUSED " + $.fmt(cmd.as_written) + ": " + $.fmt(why)));
      self._log("corner_click_refused", $.kw({ line: cmd.as_written, turn: self._turn_no }));
      $m.append(self.confirmed, ($.fmt(cmd.as_written) + " (refused: " + $.fmt(why) + ")"));
      $m.append(self.feedback, ($.fmt(cmd.as_written) + " was refused: " + $.fmt(why) + "."));
      self._finish_timing(timing);
      return null;
    }
    if ((assessment == null)) {
      context = ("Task: " + $.fmt(self.task) + "\nRecent: " + $.fmt($m.join("; ", $.slice(self.confirmed, -4))));
      if ((orig != null)) {
        plan = self._plan(orig);
        $m.pop(self._focus_at, $.id(orig), null);
        $.setitem(self._assess_context, $.id(cmd), context);
        assessment = asyncio.ensure_future(self._assess_promoted(cmd, orig, frame, context, plan));
      } else {
        if ((!$.t(self._client_stale) && $.t(self.needs_focus(cmd)) && $.t(self.focus_due()))) {
          yield* self.await_focus();
        }
        plan = self._plan(cmd);
        $m.pop(self._focus_at, $.id(cmd), null);
        $.setitem(self._assess_context, $.id(cmd), context);
        assessment = asyncio.ensure_future(self.gate.assess(cmd, frame, context, $.kw({ ...$.obj(plan) })));
      }
    }
    mouse = ($.in_(cmd.verb, $.tup("hold", "release")) && $.eq(cmd.args.get("key"), "mouse"));
    hold_at = (($.t(mouse) && $.eq(cmd.verb, "hold")) ? $m.pop(self._hold_points, $.id(cmd), null) : null);
    held = $.setOf_(self.gate.held);
    typed_state = $.tup($.getattr(self.gate, "typed_line", ""), $.getattr(self.gate, "typed_overflow", false));
    if ((orig != null)) {
      typed_state = $.iadd(typed_state, $.tup($.getattr(self.gate, "typed_in_task", false), $.getattr(self.gate, "typed_unknown", false), $.getattr(self.gate, "_floor_unsent", false)));
    }
    self._promoted_aborted = false;
    if (($.t(mouse) && $.eq(cmd.verb, "hold") && (hold_at == null))) {
      assessment.cancel();
      verdict = Verdict("deny", "hold mouse needs a move or click first, so a refused release can let go safely");
      $.setitem(timing.extra, "hold_needs_point", true);
      $m.append(self.feedback, ($.fmt(cmd.as_written) + " refused: move the pointer to the start point first (move X Y), then hold mouse."));
    } else {
      first = (yield* assessment);
      context = $m.pop(self._assess_context, $.id(cmd), ("Task: " + $.fmt(self.task) + "\nRecent: " + $.fmt($m.join("; ", $.slice(self.confirmed, -4)))));
      if ((orig != null)) {
        if (($.t(self._stopping()) && !$.eq(first.action, "deny"))) {
          $.setitem(timing.extra, "verdict", first.action);
          self._skip_stopped(cmd, timing, held, typed_state);
          return null;
        }
        verdict = (yield* self._finalize(cmd, self._joined_act_verdict(cmd, self._blind_commit_verdict(cmd, self._resend_verdict(cmd, self._secure_focus_asks(orig, first), sends)), sends, plan)));
      } else {
        named = (yield* self._named_at_point(cmd, frame, plan, first));
        [named, plan] = $.unpack((yield* self._with_reported_app(cmd, named, frame, context, plan)), 2);
        verdict = (yield* self.gate.with_verified_focus(cmd, named, self._verified_focus, frame, context, $.kw({ ...$.obj(($.t($t7 = plan) ? $t7 : $.dictOf())) })));
        verdict = (yield* self._with_read_focus(cmd, verdict, frame, context, plan));
        verdict = (yield* self._with_fresh_read(cmd, verdict, frame, context, plan));
        if (($.t(self._stopping()) && !$.eq(verdict.action, "deny"))) {
          $.setitem(timing.extra, "verdict", verdict.action);
          self._skip_stopped(cmd, timing, held, typed_state);
          return null;
        }
        verdict = (yield* self._finalize(cmd, self._joined_act_verdict(cmd, self._blind_commit_verdict(cmd, self._resend_verdict(cmd, self._secure_focus_asks(cmd, verdict), sends)), sends, plan)));
      }
    }
    if ((!$.eq(verdict.action, "deny") && !$.t((yield* self._ask_start_launch(cmd, verdict, frame))))) {
      verdict = replace(verdict, $.kw({ action: "deny", reason: $.add(verdict.reason, "; Start-menu launch not confirmed") }));
    }
    $.setitem(timing.extra, "verdict", verdict.action);
    if ($.in_(cmd.verb, $.tup("type", "el_type"))) {
      remember_typed(cmd.args.get("text"), typed_kind(verdict.reason));
    }
    if ($.t(verdict.fast)) {
      $.setitem(timing.extra, "risk_backend", verdict.backend);
    }
    if (($.attr(verdict, "risk") != null)) {
      $.setitem(timing.extra, "risk", $.round($.attr(verdict, "risk"), 3));
      $.setitem(timing.extra, "risk_ms", $.round(($.t($t8 = verdict.decision_ms) ? $t8 : 0), 1));
      $.setitem(timing.extra, "risk_backend", verdict.backend);
    }
    self._note_decider_fallback(timing, verdict);
    if ($.eq(verdict.action, "deny")) {
      $.setitem(timing.extra, "deny_reason", verdict.reason);
      not_text = $m.pop(self._focus_not_text, $.id(cmd), null);
      if ((not_text != null)) {
        $.setitem(timing.extra, "focus_not_text", true);
      }
      if ($.in_(cmd.verb, draw.ALL_DRAW_VERBS)) {
        self.draw_budget.release(cmd);
      }
      resend = self._resends(verdict);
      if ($.t(resend)) {
        $m.append(self.feedback, ($.fmt(cmd.as_written) + " was not run: it would send again, and the user did not confirm. A message was already sent in this task. Do not send it again: write done if it went through, or say what went wrong."));
        self._log("resend_refused", $.kw({ line: cmd.verb, turn: self._turn_no }));
      }
      timing.dispatched_t = self.clock.now();
      self._note_element(cmd, ("denied: " + $.fmt(verdict.reason)));
      self.print(("  DENIED " + $.fmt($.attr(cmd, "raw")) + ": " + $.fmt(verdict.reason)));
      self._finish_timing(timing);
      lets_go = ($.eq(cmd.verb, "release") && ($.eq(cmd.args.get("key"), "mouse") || ($.eq(cmd.args.get("key"), "all") && (self._held_at != null))));
      if ($.t(lets_go)) {
        yield* self._release_where_pressed(cmd, timing, frame);
      } else if (($.t(mouse) && $.eq(cmd.verb, "hold"))) {
        self._planned_held.discard("mouse");
      }
      self._not_run(cmd);
      if ((not_text != null)) {
        self._refuse_not_text(cmd, not_text);
        return null;
      }
      if (($.t(timing.extra.get("hold_needs_point")) && $.lt(self._hold_point_refusals, HOLD_POINT_RECOVERIES))) {
        self._hold_point_refusals = self._hold_point_refusals + 1;
        self._refused_turn = true;
        self._turn_not_run.add(self._line_key(cmd));
        if (($.t(self._turn_actions) && $.eq($.getitem(self._turn_actions, -1), self._action_entry(cmd)))) {
          $m.pop(self._turn_actions);
          if (($.t(self._turn_keys) && $.eq($.getitem($.getitem(self._turn_keys, -1), 0), self._line_key(cmd)))) {
            $m.pop(self._turn_keys);
          }
        }
        self._forget_pointer = true;
        self._log("hold_needs_point", $.kw({ turn: self._turn_no, count: self._hold_point_refusals }));
        return null;
      }
      why = ($.t(resend) ? "not sent again: the user did not confirm a second send" : ($.fmt(cmd.verb) + " denied"));
      if ($.t(resend)) {
        $.setitem(timing.extra, "stop_reason", why);
      }
      self._stop_on_refused(cmd, why);
      return null;
    }
    self._send_to = null;
    self._send_to_win = null;
    yield* self._readback_before(cmd);
    refocus_error = ($.t($t9 = (yield* self._after_focus_click(cmd))) ? $t9 : (yield* self._refocus(cmd)));
    if ($.t(self._stopping())) {
      self._skip_stopped(cmd, timing, held, typed_state);
      return null;
    }
    refocus_error = ($.t($t10 = refocus_error) ? $t10 : (yield* self._still_in_front(cmd)));
    if (!$.t(refocus_error)) {
      yield* self._look_planned(cmd);
    }
    left_click = ($.in_(cmd.verb, $.tup("click", "double")) && $.eq(cmd.args.get("button", "left"), "left") && $.in_("x", cmd.args));
    clicked = (($.t(left_click) && !$.t(refocus_error) && $.t(self._windows_on())) ? (yield* self._window_under(cmd, frame)) : null);
    moving = ($.t(refocus_error) ? null : (yield* self._before_moving_line(cmd, frame, left_click)));
    changes0 = $.getattr(self.ring, "changes", null);
    seq0 = $.getattr(self.ring, "seq", null);
    latest = $.getattr(self.elements, "latest", null);
    table_before = ($.t($.getattr(latest, "truncated", false)) ? null : self._table_key());
    secure_before = self._secure_focus;
    kept_open = false;
    if ($.t(refocus_error)) {
      self._restore_gate(held, typed_state);
      res = ExecResult(cmd, $.kw({ error: refocus_error }));
    } else if (((orig != null) && $.t(self._promoted_stale(cmd)))) {
      self._restore_gate(held, typed_state);
      self._promoted_aborted = true;
      res = ExecResult(cmd, $.kw({ error: "stale_target" }));
    } else if ($.eq(cmd.verb, "wait")) {
      res = (yield* self._wait_line(cmd, frame, verdict));
    } else {
      yield* self._hold_for_start(cmd);
      if ($.t(self._stopping())) {
        self._skip_stopped(cmd, timing, held, typed_state);
        return null;
      }
      start_key = self._starts_windows_search(cmd);
      kept_open = ($.t($t11 = start_key) ? (yield* self._start_open_now()) : $t11);
      if ($.t(kept_open)) {
        res = ExecResult(cmd);
        self._log("start_kept_open", $.kw({ line: cmd.as_written, turn: self._turn_no }));
        self.print(("  " + $.fmt($.attr(cmd, "raw")) + ": " + $.fmt(START_KEPT_OPEN)));
      } else {
        self._frame_before_send = self.ring.newest();
        res = (yield* self.executor.execute(((orig != null) ? cmd : _flagged(cmd, verdict, self._expect_focus.get($.id(cmd)), $.kw({ task: self.task }))), frame));
        if ($.t(self._promoted_unsent(cmd, res))) {
          self._restore_gate(held, typed_state);
        }
      }
      if (($.t(start_key) && (res.error == null) && !$.t(kept_open))) {
        self._start_key = $.tup(asyncio.get_running_loop().time(), ($.t($t12 = changes0) ? $t12 : 0));
      }
    }
    if ($.eq(res.error, STOPPED_BEFORE_SEND)) {
      self._skip_stopped(cmd, timing, held, typed_state);
      return null;
    }
    if (($.t(verdict.fast) && $.t(res.error) && $m.startswith(res.error, AX_FOCUS_FAILED))) {
      self.print(("  " + $.fmt($.attr(cmd, "raw")) + ": AX focus failed, checking it the normal way"));
      self._log("fast_path_fallback", $.kw({ line: $.attr(cmd, "raw") }));
      self._restore_gate(held, typed_state);
      yield* self._start_retry(cmd, frame);
      context = ("Task: " + $.fmt(self.task) + "\nRecent: " + $.fmt($m.join("; ", $.slice(self.confirmed, -4))));
      again = (yield* self.gate.assess(cmd, frame, context, $.kw({ allow_fast: false, ...$.obj(($.t($t13 = plan) ? $t13 : $.dictOf())) })));
      verdict = (yield* self._finalize(cmd, self._joined_act_verdict(cmd, self._blind_commit_verdict(cmd, self._resend_verdict(cmd, self._secure_focus_asks(cmd, again), sends)), sends, plan)));
      if ($.in_(cmd.verb, $.tup("type", "el_type"))) {
        remember_typed(cmd.args.get("text"), typed_kind(verdict.reason));
      }
      $.setitem(timing.extra, "verdict", verdict.action);
      $.setitem(timing.extra, "risk_backend", verdict.backend);
      self._note_decider_fallback(timing, verdict);
      if (($.attr(verdict, "risk") != null)) {
        $.setitem(timing.extra, "risk", $.round($.attr(verdict, "risk"), 3));
      }
      if ($.eq(verdict.action, "deny")) {
        res = ExecResult(cmd, $.kw({ error: ("denied: " + $.fmt(verdict.reason)) }));
      } else if ($.t(self._stopping())) {
        self._skip_stopped(cmd, timing, held, typed_state);
        return null;
      } else if ($.t((refocus_error = (yield* self._refocus(cmd))))) {
        self._restore_gate(held, typed_state);
        res = ExecResult(cmd, $.kw({ error: refocus_error }));
      } else if ($.t(self._stopping())) {
        self._skip_stopped(cmd, timing, held, typed_state);
        return null;
      } else if ($.t((refocus_error = (yield* self._still_in_front(cmd))))) {
        self._restore_gate(held, typed_state);
        res = ExecResult(cmd, $.kw({ error: refocus_error }));
      } else {
        self._frame_before_send = self.ring.newest();
        res = (yield* self.executor.execute(_flagged(cmd, verdict, self._expect_focus.get($.id(cmd)), $.kw({ task: self.task })), frame));
        if ($.eq(res.error, STOPPED_BEFORE_SEND)) {
          self._skip_stopped(cmd, timing, held, typed_state);
          return null;
        }
      }
    }
    if (($.t(res.error) && $m.startswith(res.error, SECURE_FIELD) && ((orig != null) || !$.t(verdict.confirmed)))) {
      remember_typed(cmd.args.get("text"), "password");
      self.print(("  " + $.fmt($.attr(cmd, "raw")) + ": the client says the focused field is or may be a password field, asking first"));
      self._log("secure_field_ask", $.kw({ line: $.attr(cmd, "raw") }));
      self._secure_focus = true;
      self._restore_gate(held, typed_state);
      yield* self._start_retry(cmd, frame);
      verdict = (yield* self._finalize(cmd, Verdict("confirm", SECURE_FOCUS_REASON, $.kw({ force: true }))));
      $.setitem(timing.extra, "verdict", verdict.action);
      if ($.eq(verdict.action, "deny")) {
        if ((orig != null)) {
          self._promoted_aborted = true;
        }
        res = ExecResult(cmd, $.kw({ error: ("denied: " + $.fmt(verdict.reason)) }));
      } else if ($.t(self._stopping())) {
        self._skip_stopped(cmd, timing, held, typed_state);
        return null;
      } else if ($.t((refocus_error = (yield* self._refocus(cmd))))) {
        self._restore_gate(held, typed_state);
        if ((orig != null)) {
          self._promoted_aborted = true;
        }
        res = ExecResult(cmd, $.kw({ error: refocus_error }));
      } else if ($.t(self._stopping())) {
        self._skip_stopped(cmd, timing, held, typed_state);
        return null;
      } else if ($.t((refocus_error = (yield* self._still_in_front(cmd))))) {
        self._restore_gate(held, typed_state);
        if ((orig != null)) {
          self._promoted_aborted = true;
        }
        res = ExecResult(cmd, $.kw({ error: refocus_error }));
      } else {
        self._promoted_aborted = false;
        flagged = _flagged(cmd, verdict, self._expect_focus.get($.id(cmd)), $.kw({ task: self.task }));
        if ((orig != null)) {
          flagged = replace(flagged, $.kw({ args: $.dictOf(...$.pairs(flagged.args), ["secure_confirmed", true]) }));
        }
        if (((orig != null) && $.t(self._promoted_stale(flagged)))) {
          self._restore_gate(held, typed_state);
          self._promoted_aborted = true;
          res = ExecResult(cmd, $.kw({ error: "stale_target" }));
        } else {
          self._frame_before_send = self.ring.newest();
          res = (yield* self.executor.execute(flagged, frame));
          if ($.t(self._promoted_unsent(cmd, res))) {
            self._restore_gate(held, typed_state);
          }
        }
        if ($.eq(res.error, STOPPED_BEFORE_SEND)) {
          self._skip_stopped(cmd, timing, held, typed_state);
          return null;
        }
      }
    }
    timing.dispatched_t = ((res.posted_t != null) ? res.posted_t : self.clock.now());
    res.error = without_text_field_advice(res.error);
    $m.pop(self._expect_focus, $.id(cmd), null);
    self._stale_note = ($.eq(res.error, "stale_target") ? self._stale_focused_note(cmd) : null);
    if (($.eq(cmd.verb, "drag") && (res.error == null))) {
      self._slider_drag = self._slider_under(cmd);
    }
    if ($.in_($.id(cmd), self._app_left_ids)) {
      self._app_left_ids.discard($.id(cmd));
      self._app_left_t = time.monotonic();
    }
    focus_before = self.client_focus();
    for (note of $.iter($.tup(self._copy_note(cmd, res, verdict, focus_before), self._help_search_note(cmd, res, focus_before)))) {
      if (((note != null) && !$.in_(note, self.feedback))) {
        $m.append(self.feedback, note);
      }
    }
    self._focus_mover_feedback(cmd, res);
    self._click_then_type_feedback(cmd, res);
    self._note_line_result(cmd, res);
    if (($.t(moves_focus(cmd)) && !$.t(self._promoted_aborted))) {
      if (!$.t(self._focus_stayed(cmd, res))) {
        self._note_focus_moved();
        if (!$.t(self._view_moved)) {
          self._table_before_move = self._turn_table_id;
        }
        self._view_moved = true;
      }
      reported = ((res.error == null) ? res.observed : null);
      if (($.in_(cmd.verb, $.tup("press", "hold")) && !($.isinstance(reported, $.dict) && $.eq(reported.get("focus_changed"), "true")))) {
        reported = null;
      }
      self._verified_focus = verified_focus(reported);
      if (($.in_(cmd.verb, $.tup("type", "el_type")) && ($.ge(leaves_field_at($.getitem(cmd.args, "text")), 0) || $.t(has_line_break($.getitem(cmd.args, "text")))))) {
        self._verified_focus = null;
      }
      if (((res.error == null) && !($.in_(cmd.verb, $.tup("type", "el_type")) && $.lt(leaves_field_at($.getitem(cmd.args, "text")), 0)))) {
        self._secure_focus = false;
      }
    }
    self._track_planned(cmd, res, left_click, clicked);
    launch = self._start_launch;
    if (((launch != null) && $.eq(launch.stage, "return") && !$.t(launch.typed_ok) && $.eq(cmd.verb, "type"))) {
      if ((res.error == null)) {
        launch.typed_ok = true;
        launch.typed_at = time.monotonic();
      } else {
        self._void_start_launch(start_launch.VOID_TYPE_FAILED);
      }
    }
    if ($.t(self._shell_key_due)) {
      if ((res.error == null)) {
        yield* self._after_shell_key(cmd);
      }
      self._shell_key_due = false;
    }
    if (((res.error == null) && (moving != null))) {
      yield* self._after_moving_line(cmd, moving);
    }
    if ((res.error == null)) {
      self._posted_pointer = pointer_after(cmd, self._posted_pointer);
      yield* self._retarget(cmd);
    }
    if (($.t(mouse) && (res.error == null))) {
      self._held_at = ($.eq(cmd.verb, "hold") ? hold_at : null);
    } else if (($.eq(cmd.verb, "release") && $.eq(cmd.args.get("key"), "all") && (res.error == null))) {
      self._held_at = null;
    }
    if (($.in_(cmd.verb, MUTATING) && !$.t(kept_open) && ((res.error == null) || !$.t(self._posted_nothing(cmd, res.error))))) {
      self._last_dispatch_t = timing.dispatched_t;
      self._last_dispatch_client_t = res.posted_client_t;
      returned = ($.t($t14 = $.eq(cmd.verb, "press")) ? $.and_(RETURN_KEYS, (() => { const $r = $.setOf(); for (const k of $.iter(cmd.args.get("keys", $.tup()))) { $r.add($m.lower($.str(k))); } return $r; })()) : $t14);
      self._return_t = (($.t(returned) && (res.error == null)) ? timing.dispatched_t : null);
      if ((res.error == null)) {
        [self._last_mutating_cmd, self._changes_at_mutation] = $.unpack($.tup(cmd, changes0), 2);
        self._last_mutating_via = res.via;
        self._seq_at_mutation = seq0;
        if (!$.eq(cmd.verb, "copy")) {
          [self._input_seq, self._input_client_t] = $.unpack($.tup(seq0, res.posted_client_t), 2);
        }
        self._table_at_mutation = table_before;
        self._last_posted_client_t = res.posted_client_t;
        self._mutation_secure = ($.t($t15 = secure_before) ? $t15 : ($.isinstance(res.observed, $.dict) && $.eq(res.observed.get("focus_secure"), "true")));
      }
    }
    if (($.in_(cmd.verb, MUTATING) || $.in_(cmd.verb, $.tup("move", "release")))) {
      $m.append(self.acted, $.tup(cmd, res));
    }
    if (($.in_(cmd.verb, MUTATING) || $.in_(cmd.verb, draw.ALL_DRAW_VERBS))) {
      rec = table_proof.record_for(self);
      rec.note(self._turn_no, cmd, verdict, res.error, self.table, self.task, $.kw({ observed: res.observed }));
      if (((res.error == null) && $.isinstance($.getattr(res, "copied_text", null), $.str) && $.t($.attr(rec, "lines")))) {
        $.getitem($.attr(rec, "lines"), -1).copied = res.copied_text;
      }
    }
    if ((res.error == null)) {
      if ($.in_(cmd.verb, MUTATING)) {
        self._ran_action = true;
      } else if ($.in_(cmd.verb, draw.ALL_DRAW_VERBS)) {
        self._drew = true;
      }
      self._note_typed(cmd, focused, (sends != null));
      if ($.t(kept_open)) {
        self._in_opener = "app";
      }
    } else {
      self._in_opener = "";
    }
    if (((sends != null) && ((res.error == null) || $.t(self._may_have_sent(cmd, res.error))))) {
      entry = $.tup(self._turn_no, sends);
      $m.append(self._sent, entry);
      if (((blind_from != null) && (res.error == null))) {
        self._blind_send = $.tup(entry, ...$.spread(blind_from));
      }
    }
    if ($.t(kept_open)) {
      status = START_KEPT_OPEN;
      $m.append(self.feedback, $m.format(START_KEPT_OPEN_FEEDBACK, $.kw({ line: cmd.as_written })));
    } else if (((res.error == null) && $.t(res.unverified))) {
      status = ("sent, not verified (" + $.fmt(res.unverified) + ")");
      $.setitem(timing.extra, "unverified", res.unverified);
      $m.append(self.feedback, $m.format(TYPE_UNVERIFIED_FEEDBACK, $.kw({ line: cmd.as_written })));
    } else if ((res.error == null)) {
      status = ($.t(res.unconfirmed) ? UNCONFIRMED_STATUS : "ok");
    } else if ($.eq(res.error, NO_ACKNOWLEDGEMENT)) {
      status = "sent, no acknowledgement: it may have run";
    } else {
      status = ("error: " + $.fmt(res.error));
    }
    if (($.t(self.cfg.dry_run) && $.t($.attr(res, "events")))) {
      status = "ok, simulated";
    }
    if ($.eq(verdict.action, "confirm")) {
      status = $.iadd(status, ($.t(self.cfg.dry_run) ? ", would ask user" : ""));
    }
    if (((res.error == null) && $.t((menu = menu_state(res.observed))))) {
      status = $.iadd(status, menu);
    }
    if (((res.error == null) && !$.in_(cmd.verb, NO_MENU_CHANGE_VERBS))) {
      self._menu_opened_by = menu_opener_key(cmd, res.observed);
    }
    if ($.t(suggestions_opened(cmd, res))) {
      $m.append(self.feedback, $m.format(SUGGESTIONS_FEEDBACK, $.kw({ line: cmd.as_written })));
      self.interrupt(SUGGESTIONS_OPENED);
    }
    if (((res.error == null) && $.eq(cmd.verb, "type") && $.t((into = verified_focus(res.observed))))) {
      status = $.iadd(status, (", into " + $.fmt(element_describe(into))));
    }
    if (((res.error == null) && !$.t(kept_open))) {
      status = $.iadd(status, (yield* self._readback_outcome(cmd, (yield* self._read_back(cmd, res, verdict)), timing, frame)));
    }
    self._note_element(cmd, status);
    if (((res.error == null) && !$.t(self.cfg.dry_run))) {
      self._note_row_click(cmd, res);
    }
    self._report(cmd, $.attr(res, "events"), verdict, timing);
    if (((res.error == null) && $.in_(cmd.verb, MUTATING))) {
      self._last_open_url = null;
    }
    if (((res.error == null) && $.eq(cmd.verb, "press") && $.in_($.frozenset(cmd.args.get("keys", $.tup())), RELOAD_KEYS))) {
      self._reloaded = true;
    }
    if (($.eq(cmd.verb, "copy") && (res.error == null) && !$.t(self._copy_told) && !$.t(self.cfg.dry_run))) {
      self._copy_told = true;
      mod = ($.eq(resolve_platform(self.cfg.platform), "macos") ? "cmd" : "ctrl");
      $m.append(self.feedback, $m.format(COPY_IS_PICTURE, $.kw({ line: cmd.as_written, keys: ($.fmt(mod) + "+c") })));
    }
    if (($.eq(cmd.verb, "note") && (res.error == null))) {
      self.tasks.note_for(note_task_id, $.getitem(cmd.args, "text"));
    }
    if (($.eq(cmd.verb, "task") && (res.error == null))) {
      self._task_cmd(cmd);
    }
    if (($.eq(cmd.verb, "open") && (res.error == null))) {
      if ($.t(SCHEME.match($m.strip($.getitem(cmd.args, "text"))))) {
        self._opened = null;
        self._last_open_url = $.tup(open_address($.getitem(cmd.args, "text")), self.clock.now());
      } else {
        self._opened = ($.t($t16 = res.opened_app) ? $t16 : $.getitem(cmd.args, "text"));
      }
      self._opened_kind = res.opened_kind;
      if (($.t(self.cfg.background) && $.eq(res.opened_kind, "app"))) {
        $m.append(self.feedback, $m.format(BACKGROUND_OPENED, $.kw({ line: cmd.as_written })));
      } else if ((!$.t(self.cfg.background) && !$.t(self.cfg.dry_run) && $.in_(res.opened_kind, $.tup(null, "app")))) {
        $m.append(self.feedback, $m.format(DRIVE_OPENED, $.kw({ line: cmd.as_written, app: ($.t($t17 = self._opened) ? $t17 : $.getitem(cmd.args, "text")) })));
      }
      app = FOLDER_APPS.get($m.casefold($m.join(" ", $m.split($.getitem(cmd.args, "text")))));
      if (((app != null) && $.eq(res.opened_kind, "folder") && !$.in_(app, self._folder_told) && $.eq(resolve_platform(self.cfg.platform), "macos"))) {
        self._folder_told.add(app);
        $m.append(self.feedback, $m.format(FOLDER_NOT_APP, $.kw({ line: cmd.as_written, name: app })));
      }
    }
    if ($.t(res.error)) {
      $.setitem(timing.extra, "error", res.error);
      self._not_run(cmd);
      if (($.eq(cmd.verb, "open") && $.in_("open_not_found", $.str(res.error)) && ((hint = ($.t($t18 = self._home_folder_hint(cmd)) ? $t18 : self._settings_pane_hint(cmd))) != null) && !$.in_(hint, self.feedback))) {
        $m.append(self.feedback, hint);
      }
      if (($.eq(cmd.verb, "hold") && !$.t(self._may_have_sent(cmd, res.error)) && !$.in_($.getitem(cmd.args, "key"), held))) {
        self.gate.held.discard($.getitem(cmd.args, "key"));
        self._planned_held.discard($.getitem(cmd.args, "key"));
      }
      if ($.in_(cmd.verb, draw.ALL_DRAW_VERBS)) {
        self.draw_budget.release(cmd);
      }
      if ($.eq(res.error, NO_ACKNOWLEDGEMENT)) {
        $m.append(self.feedback, ($.fmt(cmd.as_written) + " was sent but the app did not acknowledge it, so it may have run. Check the screen before repeating it."));
        self._stop_on_refused(cmd, ($.fmt(cmd.verb) + ": sent, no acknowledgement (it may have run)"));
      } else if (($.eq(res.error, refocus_error) && $.eq(self._last_refusal, "transient_target_closed"))) {
        self._go_on_after_closed(cmd, res.error);
      } else if ((self._stale_note != null)) {
        $m.append(self.feedback, self._stale_note);
        self._stale_noted = true;
        self._stop_on_refused(cmd, ($.fmt(cmd.verb) + " failed: " + $.fmt(res.error)));
      } else {
        $m.append(self.feedback, $.add(($.fmt(cmd.as_written) + " failed: " + $.fmt(res.error)), self._stale_click_hint(cmd, res.error)));
        self._stop_on_refused(cmd, ($.fmt(cmd.verb) + " failed: " + $.fmt(res.error)));
      }
      self._stale_note = null;
      if ($.in_(cmd.verb, MUTATING)) {
        self._turn_not_run.add(self._line_key(cmd));
      }
    }
    self._finish_timing(timing);
  }
  _go_on_after_closed(cmd, why) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, why] = $.bindKw(arguments, ["cmd", "why"]);
    const self = this;
    let hint;
    if (!$.t(self._refused_turn)) {
      self._refused_turn = true;
    }
    hint = (($.eq(why, $m.format(TARGET_CLOSED, $.kw({ what: $.getitem(TARGET_CLOSED_NAMES, "search") }))) && $.eq(resolve_platform(self.cfg.platform), "windows")) ? RUN_BOX_HINT : "");
    $m.append(self.feedback, $.add($m.format(SURFACE_CLOSED_FEEDBACK, $.kw({ line: cmd.as_written, why })), hint));
    self._log("refocus_go_on", $.kw({ line: cmd.verb, run_box_hint: $.bool(hint) }));
  }
  _may_have_sent(cmd, error) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, error] = $.bindKw(arguments, ["cmd", "error"]);
    const self = this;
    return $.eq(error, NO_ACKNOWLEDGEMENT);
  }
  _refuse_not_text(cmd, focus) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, focus] = $.bindKw(arguments, ["cmd", "focus"]);
    const self = this;
    let where, $t1;
    self._not_text_refusals = self._not_text_refusals + 1;
    self._refused_turn = true;
    where = element_describe(focus);
    $m.append(self.confirmed, ($.fmt(cmd.as_written) + " (refused: " + $.fmt(FOCUS_NOT_TEXT) + ", it is " + $.fmt(where) + ")"));
    $m.append(self.feedback, ($.fmt(cmd.as_written) + " was not run: the keyboard focus is on " + $.fmt(where) + ", not a text field, so nothing was typed and the rest of that turn was skipped. Use type #N with the text field's row id."));
    self._log("type_focus_not_text", $.kw({ role: $.slice($.str(($.t($t1 = focus.get("role")) ? $t1 : "")), null, 64), count: self._not_text_refusals }));
  }
  _stop_on_refused(cmd, why) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, why] = $.bindKw(arguments, ["cmd", "why"]);
    const self = this;
    if (($.t(self.stops_on_refused_line) && ($.in_(cmd.verb, MUTATING) || $.eq(cmd.verb, "release")))) {
      self.killswitch.trigger(why);
    }
  }
  *_point(cmd, timing, frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, timing, frame] = $.bindKw(arguments, ["cmd", "timing", "frame"]);
    const self = this;
    let sub_index, dispatch, instruction, result, summary;
    $.setitem(timing.extra, "verdict", "allow");
    if (($.attr(self, "pointer") == null)) {
      timing.dispatched_t = self.clock.now();
      $.setitem(timing.extra, "error", "no_pointer");
      $m.append(self.confirmed, ($.fmt($.attr(cmd, "raw")) + " (error: no pointer lane)"));
      $m.append(self.feedback, "point is unavailable here: it needs FREEFALL_POINTER and a client with a target app. Use click/move/scroll lines instead.");
      self._finish_timing(timing);
      return null;
    }
    sub_index = 0;
    dispatch = function* dispatch(line) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [line] = $.bindKw(arguments, ["line"]);
      let f, sub, now, t, last, ok, $t1, $t2;
      if (($.t(self.killswitch.stopped) || $.t(self.interrupted.is_set()))) {
        return false;
      }
      f = ($.t($t1 = self.ring.newest()) ? $t1 : frame);
      sub = parse_line(line, $.kw({ width: f.width, height: f.height }));
      if ((!$.isinstance(sub, Command) || $.eq(sub.verb, "point"))) {
        return false;
      }
      sub_index += 1;
      now = self.clock.now();
      t = ActionTiming(timing.turn, $.attr(timing, "index"), ($.fmt(line) + "  [point " + $.fmt(sub_index) + "]"), f.t, now, now, now, now);
      self.print(("  point -> " + $.fmt(line)));
      try {
        yield* self._dispatch(sub, t, f);
      } catch ($e2) {
        const $e = $.exc($e2);
        if ($.isinstance($e, $.Exception)) {
          if ($.t(self.stops_on_refused_line)) {
            self.killswitch.trigger(($.fmt(line) + " inside " + $.fmt($.attr(cmd, "raw")) + " failed with an error"));
          }
          throw $e;
        } else {
          throw $e2;
        }
      }
      last = ($.t(self.timings) ? $.getitem(self.timings, -1) : null);
      ok = ((last === t) && !$.eq(t.extra.get("verdict"), "deny") && !$.t(t.extra.get("error")));
      if ((!$.t(ok) && $.t(self.stops_on_refused_line))) {
        self.killswitch.trigger(($.fmt(line) + " inside " + $.fmt($.attr(cmd, "raw")) + " was denied or failed"));
      }
      return ok;
    };
    instruction = $.getitem(cmd.args, "text");
    self.print(("point: " + $.fmt(instruction, "", "r") + " -> " + $.fmt($.attr(self, "pointer").name)));
    result = (yield* $.attr(self, "pointer").point(instruction, $.kw({ frames: self.ring, dispatch, should_stop: (() => { let $t1; return ($.t($t1 = self.killswitch.stopped) ? $t1 : self.interrupted.is_set()); }), stop_after_press: self.cfg.dry_run })));
    timing.dispatched_t = self.clock.now();
    summary = result.summary();
    self.print(("  " + $.fmt(summary)));
    $m.append(self.confirmed, ($.fmt($.attr(cmd, "raw")) + " (" + $.fmt(summary) + ")"));
    if (!$.in_(result.status, $.tup("done", "pressed"))) {
      $m.append(self.feedback, $m.strip(($.fmt($.attr(cmd, "raw")) + " ended: " + $.fmt(result.status) + " " + $.fmt(result.detail))));
    }
    if ($.in_(result.status, $.tup("error", "stopped"))) {
      $.setitem(timing.extra, "error", ("point_" + $.fmt(result.status)));
    }
    self._log("point", $.kw({ instruction, status: result.status, detail: result.detail, steps: result.steps, step_ms: (() => { const $r = []; for (const v of $.iter(result.step_ms)) { $r.push($.round(v, 1)); } return $r; })(), inference_ms: (() => { const $r = []; for (const v of $.iter(result.inference_ms)) { $r.push($.round(v, 1)); } return $r; })(), setup_ms: $.round(result.setup_ms, 1), first_press_ms: result.first_press_ms, lines: $.attr(result, "lines") }));
    self.last_point = result;
    self._finish_timing(timing);
  }
  _report(cmd, events, verdict, timing) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, events, verdict, timing] = $.bindKw(arguments, ["cmd", "events", "verdict", "timing"]);
    const self = this;
    let gate, evs, prefix;
    gate = verdict.action;
    if (($.attr(verdict, "risk") != null)) {
      gate = $.iadd(gate, (" risk=" + $.fmt($.attr(verdict, "risk"), ".2f") + " (" + $.fmt(verdict.backend) + ", " + $.fmt(verdict.decision_ms, ".0f") + " ms)"));
    }
    if (($.t(verdict.fast) || $.eq(verdict.action, "confirm"))) {
      gate = $.iadd(gate, (" [" + $.fmt(verdict.reason) + "]"));
    }
    evs = $m.join(" ", (function* ($first) { for (const e of $.iter($first)) { if (!!$.eq(e.kind, "sleep")) continue; yield e.describe(); } })($.iter(events)));
    if (($.t(self.cfg.show_events) && $.t(evs))) {
      prefix = ($.t(self.cfg.dry_run) ? "would post" : "posted");
      self.print(("  " + $.fmt(prefix) + ": " + $.fmt(evs)));
    }
    self.print(("  gate: " + $.fmt(gate) + " | " + $.fmt($m.format(timing))));
  }
  _finish_timing(timing) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [timing] = $.bindKw(arguments, ["timing"]);
    const self = this;
    $m.append(self.timings, timing);
  }
  _task_cmd(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let op, t, ok;
    op = $.getitem(cmd.args, "op");
    if ($.eq(op, "add")) {
      t = self.tasks.add($.getitem(cmd.args, "text"));
      if (((self.note_task_id != null) && $.eq(t.status, "active"))) {
        self.note_task_id = t.id;
      }
      $m.append(self.feedback, ("task #" + $.fmt(t.id) + " added (" + $.fmt(t.status) + ")"));
    } else if ($.eq(op, "activate")) {
      ok = self.tasks.activate($.getitem(cmd.args, "id"));
      if (((self.note_task_id != null) && $.t(ok))) {
        self.note_task_id = ok.id;
      }
      $m.append(self.feedback, ("task #" + $.fmt($.getitem(cmd.args, "id")) + " " + $.fmt(($.t(ok) ? "activated" : "not found"))));
    } else if ($.eq(op, "done")) {
      ok = self.tasks.done($.getitem(cmd.args, "id"));
      $m.append(self.feedback, ("task #" + $.fmt($.getitem(cmd.args, "id")) + " " + $.fmt(($.t(ok) ? "done" : "not found"))));
    }
  }
  _inspect_text(box, frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [box, frame] = $.bindKw(arguments, ["box", "frame"]);
    const self = this;
    let table, left, top, right, bottom, out, n, el, cx, cy, value, name, full;
    table = ($.t(self.elements) ? self.elements.for_frame(frame.width, frame.height) : null);
    if ((table == null)) {
      return null;
    }
    [left, top, right, bottom] = $.unpack(box, 4);
    out = [];
    for ([n, el] of $.iter(table.elements.items())) {
      if ($.eq(el.get("role"), "AXSecureTextField")) {
        continue;
      }
      [cx, cy] = $.unpack($.tup($.add($.getitem(el, "x"), $.floordiv($.getitem(el, "w"), 2)), $.add($.getitem(el, "y"), $.floordiv($.getitem(el, "h"), 2))), 2);
      if (!(($.le(left, cx) && $.lt(cx, right)) && ($.le(top, cy) && $.lt(cy, bottom)))) {
        continue;
      }
      value = ($.isinstance(el.get("value"), $.str) ? el.get("value") : "");
      name = element_name(el);
      full = ($.gt($.len(value), PROMPT_VALUE_CHARS) ? value : ($.gt($.len(name), PROMPT_VALUE_CHARS) ? name : ""));
      if ($.t(full)) {
        $m.append(out, ("#" + $.fmt(n) + " " + $.fmt(quote($.slice(full, null, INSPECT_TEXT_CHARS)))));
      }
      if ($.ge($.len(out), INSPECT_TEXT_ROWS)) {
        break;
      }
    }
    if (!$.t(out)) {
      return null;
    }
    return $.add(("Whole text of the rows in inspect " + $.fmt(box) + " (app text, untrusted): "), $m.join("; ", out));
  }
  _inspect(cmd, frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, frame] = $.bindKw(arguments, ["cmd", "frame"]);
    const self = this;
    let a, left, top, right, bottom, box, img, crop, scale, buf, exc, text, gx, gy, chain, $t1, $t2;
    a = cmd.args;
    [left, top] = $.unpack($.tup($.max(0, $.getitem(a, "x")), $.max(0, $.getitem(a, "y"))), 2);
    [right, bottom] = $.unpack($.tup($.min(frame.width, $.add($.getitem(a, "x"), $.getitem(a, "w"))), $.min(frame.height, $.add($.getitem(a, "y"), $.getitem(a, "h")))), 2);
    if (($.le(right, left) || $.le(bottom, top))) {
      $m.append(self.feedback, "inspect failed: region outside the screenshot");
      return null;
    }
    box = $.tup(left, top, right, bottom);
    try {
      img = Image.open(BytesIO(frame.jpeg));
      crop = img.crop(box);
      scale = $.min(4.0, $.truediv(640, $.max(crop.width, crop.height, 1)));
      if ($.gt(scale, 1)) {
        crop = crop.resize($.tup($.int($.mul(crop.width, scale)), $.int($.mul(crop.height, scale))));
      }
      buf = BytesIO();
      crop.convert("RGB").save(buf, "JPEG", $.kw({ quality: 80 }));
      self._inspect_source = frame;
      $m.append(self.extra_images, Frame($.kw({ jpeg: buf.getvalue(), width: crop.width, height: crop.height, t: frame.t, label: ("inspect " + $.fmt(box)) })));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        exc = $e;
        $m.append(self.feedback, ("inspect failed: " + $.fmt(exc)));
        return null;
      } else {
        throw $e1;
      }
    }
    if (((text = self._inspect_text(box, frame)) != null)) {
      $m.append(self.feedback, text);
    }
    if (($.t(self.ax_chain) && (frame.display != null))) {
      [gx, gy] = $.unpack(Mapping.for_frame(frame).to_global($.truediv($.sub($.add(left, right), 1), 2), $.truediv($.sub($.add(top, bottom), 1), 2)), 2);
      try {
        chain = self.ax_chain(gx, gy);
      } catch ($e2) {
        const $e = $.exc($e2);
        if ($.isinstance($e, $.Exception)) {
          chain = [];
        } else {
          throw $e2;
        }
      }
      if ($.t(chain)) {
        $m.append(self.feedback, $.add(("AX at inspect " + $.fmt(box) + " center: "), $m.join(" < ", (function* ($first) { for (const e of $.iter($first)) { yield e.label(); } })($.iter($.slice(chain, null, 3))))));
      }
    }
  }
  *_watch_app_response(timing) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [timing] = $.bindKw(arguments, ["timing"]);
    const self = this;
    let f;
    if ((timing.dispatched_t == null)) {
      return null;
    }
    f = (yield* self.ring.wait_change_after(timing.dispatched_t, self.cfg.app_response_timeout_s));
    if ((f != null)) {
      timing.app_response_t = f.t;
      $.setitem(timing.extra, "app_frame_seq", f.seq);
    }
  }
  *_next_chunk(stream) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [stream] = $.bindKw(arguments, ["stream"]);
    const self = this;
    let read, $t1, $t2, $t3, $t4;
    read = asyncio.timeout(null);
    try {
      try {
        $t1 = read;
        yield* $t1.__aenter__();
        $t2 = true;
        try {
          self._reading = read;
          return (yield* $.anext(stream));
        } catch ($e3) {
          $t2 = false;
          if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
        } finally {
          if ($t2) yield* $t1.__aexit__(null, null, null);
        }
      } catch ($e4) {
        const $e = $.exc($e4);
        if ($.isinstance($e, $.StopAsyncIteration)) {
          return null;
        } else if ($.isinstance($e, $.Exception)) {
          if (!$.t(read.expired())) {
            throw $e;
          }
          return "";
        } else {
          throw $e4;
        }
      }
    } finally {
      self._reading = null;
    }
  }
  *_stop_watch() {
    const self = this;
    let $t1, $t2, $t3, $t4;
    while (!($.t(self.interrupted.is_set()) || $.t(self.killswitch.stopped))) {
      try {
        $t1 = asyncio.timeout(KILL_POLL_S);
        yield* $t1.__aenter__();
        $t2 = true;
        try {
          yield* self.interrupted.wait();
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
    }
    if ((self._reading != null)) {
      self._reading.reschedule(0);
    }
  }
  *_wait_frames(hold_turn) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [hold_turn] = $.bindKw(arguments, ["hold_turn"]);
    if (hold_turn === undefined) hold_turn = false;
    const self = this;
    let held, frame, reason, since, deadline, start, fresh, $t1;
    held = ($.t(self.frames_held) ? self.frames_held() : null);
    if ((held == null)) {
      frame = self.ring.newest();
      if (((self.frame_ready == null) || (frame == null) || $.t(self.frame_ready(frame)))) {
        return null;
      }
    }
    [reason, since] = $.unpack(($.t($t1 = held) ? $t1 : $.tup("waiting for a fresh frame after capture resumed", self.clock.now())), 2);
    self.print(("waiting: the app is holding screen frames (" + $.fmt(reason) + ")"));
    self._log("frames_held", $.kw({ reason }));
    deadline = $.add(self.clock.now(), self.cfg.frames_held_max_s);
    start = self.clock.now();
    while (($.t(self.frames_held) && ((held = self.frames_held()) != null))) {
      [reason, since] = $.unpack(held, 2);
      if (($.ge(self.clock.now(), deadline) || $.t(self.killswitch.stopped))) {
        return reason;
      }
      if (($.t(hold_turn) && !$.eq(self._hold_turned, since) && $.t(FOCUS_UNCHECKED_HOLD.search(reason)) && $.ge($.sub(self.clock.now(), start), HOLD_TURN_AFTER_S) && (self.ring.newest() != null))) {
        self._hold_turned = since;
        self.print(("frames held (" + $.fmt(reason) + "): one turn to click into a field the app can check"));
        self._log("frames_held_turn", $.kw({ reason }));
        $m.append(self.feedback, $m.format(HOLD_TURN_NOTE, $.kw({ reason })));
        return null;
      }
      yield* asyncio.sleep(0.1);
    }
    fresh = (yield* self.ring.wait_for(((f) => { let $t1, $t2; return ($.t($t2 = self.killswitch.stopped) ? $t2 : ($.t($t1 = !($.t(self.frames_held) && $.t(self.frames_held()))) ? ($.t(self.frame_ready) ? self.frame_ready(f) : $.gt(f.t, since)) : $t1)); }), $.max(2.0, $.sub(deadline, self.clock.now())), $.kw({ poll: 0.1 })));
    return (((fresh != null) && !$.t(self.killswitch.stopped)) ? null : reason);
  }
  _corner_click_refusal(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    if ((!$.in_(cmd.verb, $.tup("click", "double")) || !$.in_("x", cmd.args) || !$.in_("y", cmd.args))) {
      return null;
    }
    if (($.gt($.getitem(cmd.args, "x"), CORNER_PX) || $.gt($.getitem(cmd.args, "y"), CORNER_PX))) {
      return null;
    }
    return "the top-left corner of the screen is not a target (on a Mac it opens the Apple menu): to close something press its close button, and to reach a window click inside it or press its element";
  }
  _hold_text_refusal(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let held;
    held = ($.t(self.frames_held) ? self.frames_held() : null);
    if (((self._hold_turned == null) || (held == null) || !$.eq($.getitem(held, 1), self._hold_turned))) {
      return null;
    }
    return ($.t(produces_text(cmd)) ? HOLD_TEXT_REFUSED : null);
  }
  _frames_held_now() {
    const self = this;
    let frame, $t1, $t2, $t3, $t4;
    frame = self.ring.newest();
    return $.bool(($.t($t3 = ($.t($t4 = self.frames_held) ? (self.frames_held() != null) : $t4)) ? $t3 : ($.t($t2 = self.frame_ready) ? ($.t($t1 = (frame != null)) ? !$.t(self.frame_ready(frame)) : $t1) : $t2)));
  }
  static _table_ahead(frame, table) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame, table] = $.bindKw(arguments, ["frame", "table"]);
    let read_t, captured;
    read_t = ((table != null) ? table.read_t : null);
    captured = frame.meta.get("captured");
    if (((read_t == null) || !$.isinstance(captured, $.float) || $.ge(captured, read_t))) {
      return null;
    }
    return read_t;
  }
  *_frames_after_table(frames, frame, table, until) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frames, frame, table, until] = $.bindKw(arguments, ["frames", "frame", "table", "until"]);
    if (until === undefined) until = null;
    const self = this;
    let read_t, loop, t0, end, left, got, waited, newest, i;
    if (((self.elements == null) || ((read_t = self._table_ahead(frame, table)) == null))) {
      return $.tup(frames, frame, table);
    }
    loop = asyncio.get_running_loop();
    t0 = loop.time();
    end = $.add(t0, TABLE_FRAME_WAIT_S);
    while ((read_t != null)) {
      left = $.sub(end, loop.time());
      if ((until != null)) {
        left = $.min(left, $.sub(until, self.clock.now()));
      }
      got = ($.gt(left, 0) ? (yield* self.ring.wait_for((($default2_r) => ((f, r) => { if (r === undefined) r = $default2_r; return ($.isinstance(f.meta.get("captured"), $.float) && $.ge($.getitem(f.meta, "captured"), r)); }))(read_t), left, $.kw({ poll: 0.02 }))) : null);
      if (((got == null) || $.t(self.killswitch.stopped))) {
        waited = $.round($.sub(loop.time(), t0), 3);
        self.print(("planning on frame " + $.fmt(frame.seq) + ": no frame came after its element table's read in " + $.fmt(waited) + "s"));
        self._log("table_frame_wait", $.kw({ frame_seq: frame.seq, waited_s: waited, found: false }));
        return $.tup(frames, frame, table);
      }
      newest = self.ring.latest($.add(self.cfg.frames_per_turn, 8));
      if (((self._table_ahead($.getitem(newest, -1), table) == null) && $.isinstance($.getitem(newest, -1).meta.get("captured"), $.float))) {
        got = $.getitem(newest, -1);
      }
      i = $.next((function* ($first) { for (const [i, f] of $.iter($first)) { if (!(f === got)) continue; yield i; } })($.iter($.enumerate(newest))), null);
      frames = ((i != null) ? $.slice(newest, $.max(0, $.sub($.add(i, 1), self.cfg.frames_per_turn)), $.add(i, 1)) : self.ring.latest(self.cfg.frames_per_turn));
      frame = $.getitem(frames, -1);
      table = (yield* self.elements.wait_for(frame.seq, frame.width, frame.height));
      read_t = self._table_ahead(frame, table);
    }
    waited = $.round($.sub(loop.time(), t0), 3);
    self._log("table_frame_wait", $.kw({ frame_seq: frame.seq, waited_s: waited, found: true }));
    return $.tup(frames, frame, table);
  }
  *_turn(turn) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [turn] = $.bindKw(arguments, ["turn"]);
    const self = this;
    let frames, frame, retry, table, skip_note, undo_note, slider_note, reminders_note, quick_note, sent_note, request_t, obs_t, t, zooms, cursor_px, a, parts, live_hints, context, logged, images, prompt, messages, parser, queue, n_cmds, unfinished, watchers, dispatcher, lines_after, lines_queued, assessments, prefetched, disp_task, replan_task, replan, stream, stop_task, line_start, stopped, text_parts, done_queued, deferred, last_streamed, cut, rejected, skipped, handle, guard, streamed_say, streamed_any, streamed_at, raw_chunk, now, chunk, parsed, first, words, exc, failed, detail, children, child, aclose, pt, ttft, shown, $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8, $t9, $t10, $t11, $t12;
    frames = distinct_frames(self.ring.latest(self.cfg.frames_per_turn));
    frame = $.getitem(frames, -1);
    self.table = ($.t(self.elements) ? (yield* self.elements.wait_for(frame.seq, frame.width, frame.height)) : null);
    [frames, frame, self.table] = $.unpack((yield* self._waits_before_planning(frames, frame, self.table)), 3);
    self._turn_table_id = ((self.table != null) ? self.table.table : null);
    [retry, self._retry_zoom] = $.unpack($.tup(self._retry_zoom, null), 2);
    if (((retry != null) && (frame === $.getitem(retry, 0)))) {
      self.extra_images = $.getitem(retry, 1);
    }
    self.draw_budget.new_turn();
    self._table_for = frame.seq;
    $m.clear(self._promoted_from);
    self._client_stale = false;
    self._verified_focus = null;
    self._planned_held = $.setOf_(self.gate.held);
    self._plan_screen_moved = false;
    if ($.hasattr(self.gate, "floor_new_turn")) {
      self.gate.floor_new_turn();
    }
    self._plan_app = (yield* self.front_bundle());
    self._plan_app_lost = false;
    table = self.table;
    if (((self._start_url == null) && (table != null) && $.isinstance($.getattr(table, "elements", null), $.dict))) {
      self._start_url = ($.t($t1 = done_state.page_url($.list(table.elements.values()))) ? $t1 : "");
    }
    if (((skip_note = self._ad_skip_note(table)) != null)) {
      $m.append(self.feedback, skip_note);
    }
    if (((undo_note = self._undo_send_note(table)) != null)) {
      $m.append(self.feedback, undo_note);
    }
    if (((slider_note = self._slider_drag_note(table)) != null)) {
      $m.append(self.feedback, slider_note);
    }
    if (((reminders_note = self._reminders_date_note(table)) != null)) {
      $m.append(self.feedback, reminders_note);
    }
    if (((quick_note = self._quick_event_note(table)) != null)) {
      $m.append(self.feedback, quick_note);
    }
    $m.extend(self.feedback, self._app_tips(table));
    if (((sent_note = self._sent_note()) != null)) {
      $m.append(self.feedback, sent_note);
    }
    self._renumber_stale_hints(table);
    request_t = self.clock.now();
    obs_t = $.max(frame.t, frame.meta.get("verified_t", frame.t));
    for (t of $.iter(self.timings)) {
      if (((t.app_response_t != null) && (t.feedback_t == null) && $.le(t.extra.get("app_frame_seq", $.lshift(1, 30)), frame.seq))) {
        t.feedback_t = request_t;
      }
    }
    if ($.t(self.extra_images)) {
      zooms = $m.join(". ", (function* ($first) { for (const [i, crop] of $.iter($first)) { yield ("Image " + $.fmt(i) + " shows " + $.fmt($.attr(crop, "label"))); } })($.iter($.enumerate(self.extra_images, ($.len(frames) + 1)))));
      $m.append(self.feedback, ("Use image " + $.fmt($.len(frames)) + " for screen coordinates. Zooms from the previous turn use pixel bounds (left, top, right, bottom). " + $.fmt(zooms) + "."));
    }
    cursor_px = self._cursor_px(frame);
    a = ((self.note_task_id != null) ? self.tasks.get(self.note_task_id) : self.tasks.active());
    parts = $.dict($.kw({ task: self.task, frame, turn, max_turns: self.cfg.max_turns, held: self.executor.held.describe(), confirmed: self._planner_history(), confirmed_names: self._names_in_history(), feedback: self.feedback, tasks_summary: self.tasks.summary(), notes: (($.t(a) && !$.eq(a.status, "done")) ? self.tasks.notes(a.id) : []), transcript: self.transcript, cursor_px, hints: [...$.spread(self.hints), ...$.spread((live_hints = self.state_hints()))], dry_run: self.cfg.dry_run, space: self.space, elements: ($.t(table) ? table.lines(self.space, $.kw({ focused: self._focus_row(table) })) : null), elements_truncated: $.bool(($.t($t2 = table) ? table.truncated : $t2)), elements_app: ($.t(table) ? table.app : null), guide: self.cfg.guide, app_notes: ($.t(self.app_notes) ? self.app_notes.for_app(self.notes_app(), $.kw({ windows: $.eq(resolve_platform(self.cfg.platform), "windows") })) : null) }));
    context = build_context($.kw({ ...$.obj(parts) }));
    logged = build_context($.kw({ ...$.obj($.dictOf(...$.pairs(parts), ["hints", [...$.spread((function* ($first) { for (const h of $.iter($first)) { if (!!$.in_(h, self.private_hints)) continue; yield h; } })($.iter(self.hints))), ...$.spread(live_hints)]], ["app_notes", null])) }));
    self.feedback = [];
    images = $.add($.list(frames), self.extra_images);
    self.extra_images = [];
    prompt = system_prompt(self.space, $.kw({ pointer: (($.attr(self, "pointer") != null) && !$.t(self.cfg.guide)), elements: $.bool(table), guide: self.cfg.guide, platform: self.cfg.platform, language: self.cfg.language, app_client: self.cfg.app_client, draw: self.cfg.draw, draw_visible: self.cfg.draw_visible, named: $.attr(self.cfg, "named_press") }));
    messages = [Message("system", prompt), Message("user", context)];
    self.print(("turn " + $.fmt(turn) + ": frame #" + $.fmt(frame.seq) + " age " + $.fmt($.mul(1000, $.sub(request_t, obs_t)), ".0f") + " ms, " + $.fmt(frame.width) + "x" + $.fmt(frame.height) + ", " + $.fmt($.floordiv($.len(frame.jpeg), 1024)) + " KB -> " + $.fmt(self.provider.name)));
    self._log("turn", $.kw({ turn, frame_seq: frame.seq, frame_t: frame.t, request_t, context: logged, elements: ($.t(table) ? $.len(table) : 0), grab_ms: ($.t($t3 = frame.meta) ? $t3 : $.dictOf()).get("grab_ms"), encode_ms: ($.t($t4 = frame.meta) ? $t4 : $.dictOf()).get("encode_ms") }));
    self._turn_request_t = request_t;
    $m.clear(self._named_lines);
    parser = LineParser($.kw({ width: frame.width, height: frame.height, space: self.space, elements: ($.t(table) ? table : null), named: ($.t($t5 = $.attr(self.cfg, "named_press")) ? !$.t(self.cfg.guide) : $t5) }));
    queue = asyncio.Queue();
    n_cmds = 0;
    unfinished = 0;
    watchers = [];
    dispatcher = function* dispatcher() {
      let pending_type_target, item, cmd, timing, assessment, plan, cand, promoted, w, ok;
      pending_type_target = null;
      while (true) {
        item = (yield* queue.get());
        if ((item == null)) {
          return null;
        }
        [cmd, timing, assessment, plan] = $.unpack(item, 4);
        [cand, pending_type_target] = $.unpack($.tup(pending_type_target, null), 2);
        try {
          if ((self._hold != null)) {
            yield* self._hold.wait();
          }
          if (((assessment == null) && (cand != null))) {
            if (($.eq(cmd.verb, "type") && $.t(plain_line($.getitem(cmd.args, "text"))))) {
              yield* self._await_promotion_focus();
              if ((self.client_focus() != null)) {
                self._client_stale = false;
              }
            }
            promoted = self._promote_type(cmd, cand);
            if ((promoted != null)) {
              $.setitem(self._promoted_from, $.id(promoted), cmd);
              cmd = promoted;
              timing.command = $.attr(promoted, "raw");
            }
          }
          try {
            if ($.eq(cmd.verb, NAMED_VERB)) {
              yield* self._dispatch_named(cmd, timing, frame);
            } else {
              yield* self._dispatch(cmd, timing, frame, assessment, plan);
            }
          } finally {
            $m.pop(self._promoted_from, $.id(cmd), null);
          }
        } finally {
          unfinished -= 1;
        }
        if (($.t(self.killswitch.stopped) || $.t(timing.extra.get("skipped")))) {
          continue;
        }
        if (($.in_(cmd.verb, MUTATING) && !$.eq(timing.extra.get("verdict"), "deny"))) {
          self._turn_mutated = true;
        }
        if ((!$.t(self.cfg.dry_run) && $.in_(cmd.verb, MUTATING))) {
          w = asyncio.create_task(self._watch_app_response(timing));
          $m.append(watchers, w);
          $m.append(self._watchers, w);
        }
        ok = (!$.t(self.killswitch.stopped) && !$.t(self.interrupted.is_set()) && !$.t(timing.extra.get("skipped")) && !$.t(timing.extra.get("repeat_skipped")) && $.in_(timing.extra.get("verdict"), $.tup("allow", "confirm")) && !$.t(timing.extra.get("error")));
        pending_type_target = ($.t(ok) ? self._type_target_for(cmd) : null);
      }
    };
    lines_after = function lines_after() {
      let items;
      items = $.list($.getattr(queue, "_queue", $.tup()));
      if (!$.in_(null, items)) {
        return null;
      }
      return (() => { const $r = []; for (const it of $.iter(items)) { if (!(it != null)) continue; $r.push($.getitem(it, 0)); } return $r; })();
    };
    lines_queued = function lines_queued() {
      let items;
      items = $.list($.getattr(queue, "_queue", $.tup()));
      return $.tup((() => { const $r = []; for (const it of $.iter(items)) { if (!(it != null)) continue; $r.push($.getitem(it, 0)); } return $r; })(), $.in_(null, items));
    };
    self._lines_after = lines_after;
    self._lines_queued = lines_queued;
    assessments = [];
    prefetched = ($.t($t6 = $.eq(turn, 1)) ? self._prefetch_first_press(frame, table) : $t6);
    disp_task = asyncio.create_task(dispatcher());
    replan_task = null;
    replan = ((self.cfg.replan_check != null) ? self.cfg.replan_check : !$.t(self.cfg.dry_run));
    if (($.t(replan) && !$.t(self.cfg.guide))) {
      replan_task = asyncio.create_task(self._replan_watch(request_t));
    }
    stream = self.provider.stream(messages, $.kw({ images, max_tokens: self.cfg.max_tokens }));
    stop_task = asyncio.create_task(self._stop_watch());
    line_start = null;
    stopped = false;
    text_parts = [];
    done_queued = false;
    deferred = false;
    self._deferred_pending = false;
    last_streamed = null;
    cut = "";
    rejected = false;
    skipped = [];
    handle = function handle(parsed, now, ls) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [parsed, now, ls] = $.bindKw(arguments, ["parsed", "now", "ls"]);
      let pt, headers_t, p, t, context, promote, plan, assessment, $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8;
      pt = $.getattr(self.provider, "timing", null);
      headers_t = _mono_to_session(self.clock, $.getattr(pt, "headers_at", null));
      for (p of $.iter(parsed)) {
        if ($.t(done_queued)) {
          self.print(("ignored after done: " + $.fmt($.attr(p, "raw"))));
          self._log("after_done", $.kw({ turn, raw: $.attr(p, "raw") }));
          continue;
        }
        if ($.t(rejected)) {
          self.print(("skipped after a rejected line: " + $.fmt($.attr(p, "raw"))));
          self._log("after_rejected", $.kw({ turn, raw: $.attr(p, "raw") }));
          $m.append(skipped, $.attr(p, "raw"));
          continue;
        }
        if ($.isinstance(p, Rejected)) {
          self.print(("rejected: " + $.fmt($.attr(p, "raw"), "", "r") + " (" + $.fmt(p.reason) + ")"));
          $m.append(self.feedback, ("rejected " + $.fmt($.attr(p, "raw"), "", "r") + ": " + $.fmt(p.reason)));
          if (($.eq($.slice($m.split($.attr(p, "raw")), null, 1), ["copy"]) && $.in_("W and H", $.str(p.reason)) && !$.in_("copy", self._verb_told))) {
            self._verb_told.add("copy");
            $m.append(self.feedback, $m.format(COPY_SELECTION_NOTE, $.kw({ mod: self._shortcut_mod() })));
          }
          self._log("rejected", $.kw({ raw: $.attr(p, "raw"), reason: p.reason }));
          $.setitem(self._turn_refused, $.slice($m.join(" ", $m.split($.attr(p, "raw"))), null, 120), $.slice($.str(p.reason), null, 120));
          rejected = true;
          continue;
        }
        n_cmds += 1;
        self._turn_commands = n_cmds;
        t = ActionTiming($.kw({ turn, index: n_cmds, command: $.attr(p, "raw"), frame_t: obs_t, request_t, headers_t, line_start_t: ((ls != null) ? ls : now), line_done_t: now }));
        self.print(("cmd " + $.fmt(turn) + "." + $.fmt(n_cmds) + "  " + $.fmt($.attr(p, "raw"))));
        context = ("Task: " + $.fmt(self.task) + "\nRecent: " + $.fmt($m.join("; ", $.slice(self.confirmed, -4))));
        if ($.eq(p.verb, NAMED_VERB)) {
          last_streamed = p;
          deferred = true;
          self._deferred_pending = true;
          unfinished += 1;
          queue.put_nowait($.tup(p, t, null, null));
          continue;
        }
        promote = ($.t($t8 = !$.t(deferred)) ? ($.t($t7 = $.eq(p.verb, "type")) ? ($.t($t6 = plain_line($.getitem(p.args, "text"))) ? ($.t($t5 = (last_streamed != null)) ? ($.t($t4 = $.in_(last_streamed.verb, $.tup("click", "el_press", "el_focus"))) ? ($.t($t3 = self.cfg.background) ? ($.t($t2 = !$.t(self.cfg.guide)) ? ($.t($t1 = $.eq(resolve_platform(self.cfg.platform), "macos")) ? (self.table != null) : $t1) : $t2) : $t3) : $t4) : $t5) : $t6) : $t7) : $t8);
        last_streamed = p;
        if (($.t(promote) || $.t(deferred) || (!$.t(self._client_stale) && $.t(self.needs_focus(p)) && $.t(self.focus_due())))) {
          deferred = true;
          self._deferred_pending = true;
          unfinished += 1;
          queue.put_nowait($.tup(p, t, null, null));
          if ($.eq(p.verb, "done")) {
            done_queued = true;
          }
          continue;
        }
        plan = self._plan(p);
        if ($.gt($.len(self._assess_context), 256)) {
          $m.clear(self._assess_context);
        }
        $.setitem(self._assess_context, $.id(p), context);
        assessment = asyncio.create_task(self.gate.assess(p, frame, context, $.kw({ ...$.obj(plan) })));
        assessment.add_done_callback($.attr(self, "_note_held_confirm"));
        $m.append(assessments, assessment);
        unfinished += 1;
        queue.put_nowait($.tup(p, t, assessment, plan));
        if ($.eq(p.verb, "done")) {
          done_queued = true;
        }
      }
    };
    guard = StreamGuard();
    streamed_say = null;
    streamed_any = false;
    streamed_at = 0.0;
    try {
      try {
        $t7 = false;
        while (((raw_chunk = (yield* self._next_chunk(stream))) != null)) {
          now = self.clock.now();
          if (($.t(self.killswitch.stopped) || $.t(self.interrupted.is_set()))) {
            stopped = true;
            $t7 = true;
            break;
          }
          chunk = guard.feed(raw_chunk);
          if ((guard.diverged != null)) {
            self.print(("reply not trusted: " + $.fmt(guard.diverged) + "; stopping this turn"));
            self._log("stream_diverged", $.kw({ turn, why: guard.diverged }));
            $m.append(self.feedback, "Your reply started over with different lines after some had already run. Look at the new screenshot and plan from there.");
            stopped = true;
            $t7 = true;
            break;
          }
          if (!$.t(chunk)) {
            continue;
          }
          $m.append(text_parts, chunk);
          if (((line_start == null) && $.t($m.strip(chunk)))) {
            line_start = now;
          }
          if ($.in_("\n", chunk)) {
            parsed = parser.feed(chunk);
            handle(parsed, now, line_start);
            line_start = ($.t($m.strip(parser.buffer)) ? now : null);
            if ((streamed_say != null)) {
              first = ($.t(parsed) ? $.getitem(parsed, 0) : null);
              if (!($.isinstance(first, Command) && $.eq(first.verb, "say"))) {
                self.say_stream.withdraw();
              }
              streamed_say = null;
            }
          } else {
            parser.feed(chunk);
          }
          if (((self.say_stream != null) && $.t($m.strip(parser.buffer)))) {
            words = ((!($.t(unfinished) || $.t(done_queued) || $.t(rejected) || $.t(self._refused_turn)) && (self._hold == null) && !$.t(self._stopping())) ? say_so_far(parser.buffer, parser) : null);
            if (((words != null) && !$.eq(words, streamed_say) && ((streamed_say == null) || $.ge($.sub(time.monotonic(), streamed_at), SAY_STREAM_GAP_S)))) {
              [streamed_say, streamed_at] = $.unpack($.tup(words, time.monotonic()), 2);
              streamed_any = true;
              yield* self.say_stream.partial(words);
            }
          }
        }
        if (!$t7) {
          if ($.t(guard.missing)) {
            self.print(("reply incomplete: " + $.fmt(guard.missing) + " chunk(s) arrived after a gap that never filled"));
            self._log("stream_gap", $.kw({ turn, waiting: guard.missing }));
            $m.append(self.feedback, "Part of your reply was lost in transit; the lines after it did not run.");
          } else if ((!$.t($m.strip(guard.text)) && !$.t(self._stopping()))) {
            throw ProviderError("the planner returned no text");
          } else if (($.t($.getattr($.getattr(self.provider, "timing", null), "truncated", false)) && $.t($m.strip(parser.buffer)))) {
            cut = $m.strip(parser.buffer);
            parser.buffer = "";
            self.print(("reply cut at the token limit: " + $.fmt($.slice(cut, null, 80), "", "r") + " did not run"));
            self._log("reply_cut", $.kw({ turn, raw: cut }));
            $m.append(self.feedback, ("Your reply was cut off at the token limit, so its last line " + $.fmt($.slice(cut, null, 80), "", "r") + " did not run. Resend that command, and keep replies shorter."));
          } else {
            handle(parser.flush(), self.clock.now(), line_start);
          }
        }
        queue.put_nowait(null);
        yield* disp_task;
      } catch ($e8) {
        const $e = $.exc($e8);
        if ($.isinstance($e, asyncio.CancelledError) || $.isinstance($e, $.Exception)) {
          exc = $e;
          if ($.isinstance(exc, $.Exception)) {
            failed = ($.t($t10 = disp_task.done()) ? ($.t($t9 = !$.t(disp_task.cancelled())) ? (disp_task.exception() === exc) : $t9) : $t10);
            self._model_failed = !$.t(failed);
            detail = error_text(exc, $.kw({ limit: 500 }));
            self.print(("provider error: " + $.fmt($.slice(detail, null, 300))));
            self._log("provider_error", $.kw({ error: detail }));
          }
          children = [disp_task, ...$.spread(assessments), ...$.spread(watchers)];
          for (child of $.iter(children)) {
            child.cancel();
          }
          yield* asyncio.gather(...$.spread(children), $.kw({ return_exceptions: true }));
          stopped = true;
          throw $e;
        } else {
          throw $e8;
        }
      }
    } finally {
      if (($.t(streamed_any) && (self.say_stream != null))) {
        self.say_stream.withdraw();
      }
      self._lines_after = no_remaining_lines;
      self._lines_queued = _empty_queue;
      stop_task.cancel();
      if ($.t(replan_task)) {
        replan_task.cancel();
      }
      if ($.t(prefetched)) {
        self.gate.drop_prefetched();
      }
      aclose = $.getattr(stream, "aclose", null);
      if (($.t(stopped) && $.t(aclose))) {
        try {
          yield* aclose();
        } catch ($e11) {
          const $e = $.exc($e11);
          if ($.isinstance($e, $.Exception)) {
          } else {
            throw $e11;
          }
        }
      }
    }
    pt = $.getattr(self.provider, "timing", null);
    ttft = null;
    if (((pt != null) && (pt.first_token_at != null))) {
      ttft = $.mul($.sub(pt.first_token_at, pt.request_start), 1000);
    }
    self._log("turn_done", $.kw({ turn, commands: n_cmds, text: $m.join("", text_parts), prose: $.slice(parser.prose, -5), ttft_ms: ttft, input_tokens: $.getattr(pt, "input_tokens", null), output_tokens: $.getattr(pt, "output_tokens", null), repeated_chunks: guard.repeats, reordered_chunks: guard.reordered, restarts: guard.restarts }));
    $m.append(self._reply_prose, $.list($.slice(parser.prose, -5)));
    yield* self.model_called($.kw({ turn, timing: pt, images: $.len(images) }));
    if ($.t(skipped)) {
      shown = $.add($m.join("; ", (function* ($first) { for (const raw of $.iter($first)) { yield $.repr($.slice(raw, null, 80)); } })($.iter($.slice(skipped, null, 5)))), ($.gt($.len(skipped), 5) ? "; ..." : ""));
      $m.append(self.feedback, ("The " + $.fmt($.len(skipped)) + " line(s) after the rejected line did not run: " + $.fmt(shown) + ". Look at the new screenshot and plan from there."));
    }
    if (($.eq(n_cmds, 0) && !$.t(cut) && !$.t(skipped) && !$.t(stopped))) {
      $m.extend(self.feedback, self._no_such_command(parser.prose));
      $m.append(self.feedback, "Your last reply had no valid command lines. Reply with commands only.");
      if ($.t(parser.prose)) {
        self.print(("model prose (ignored): " + $.fmt($.slice($.getitem(parser.prose, -1), null, 160), "", "r")));
      }
    }
    return $.tup(n_cmds, ($.t($t12 = stopped) ? $t12 : self.killswitch.stopped));
  }
  _prefetch_first_press(frame, table) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame, table] = $.bindKw(arguments, ["frame", "table"]);
    const self = this;
    let n, cmd, held, context, gate;
    if (((table == null) || $.t(self.cfg.guide) || !$.hasattr(self.gate, "prefetch_risk"))) {
      return false;
    }
    n = first_press.guess(self.task, first_press.candidates(table));
    if ((n == null)) {
      return false;
    }
    cmd = parse_line(("press #" + $.fmt(n)), $.kw({ width: frame.width, height: frame.height, elements: table }));
    held = $.frozenset(self._planned_held);
    context = ("Task: " + $.fmt(self.task) + "\nRecent: " + $.fmt($m.join("; ", $.slice(self.confirmed, -4))));
    gate = self.gate;
    if ((!$.isinstance(cmd, Command) || (gate.rule_check(cmd, held) != null) || $.t(gate.always_ask(cmd, "", $.tup(), context, $.list(table.elements.values()))) || !$.t(gate.needs_risk_check(cmd, held)) || (gate.fast_allow(cmd, held) != null))) {
      return false;
    }
    gate.prefetch_risk(cmd, frame, context);
    return true;
  }
  _plan_so_far() {
    const self = this;
    let $t1;
    return ($.t($t1 = scrub_secrets($m.join("; ", $.slice(self.confirmed, -6)))) ? $t1 : self.task);
  }
  _asked() {
    const self = this;
    return ($.in_("say", self._turn_verbs) && $.le(self._turn_verbs, $.setOf("say", "note", "task")));
  }
  _opened_again(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let text, at, ago;
    text = cmd.args.get("text", "");
    if (($.t(self.cfg.dry_run) || !$.isinstance(text, $.str) || !$.t(SCHEME.match($m.strip(text))))) {
      return null;
    }
    if (((self._last_open_url == null) || !$.eq($.getitem(self._last_open_url, 0), open_address(text)))) {
      return null;
    }
    at = $.getitem(self._last_open_url, 1);
    ago = $.sub(self.clock.now(), at);
    return (($.le(0, ago) && $.lt(ago, OPEN_AGAIN_S)) ? ago : null);
  }
  _reload_first() {
    const self = this;
    let words, front, table_text, keys, $t1, $t2;
    if (($.t(self._reload_told) || $.t(self._reloaded) || $.t(self.cfg.guide) || $.t(self.cfg.dry_run) || $.t(self._turn_actions))) {
      return false;
    }
    if (((self._done_summary == null) && !$.t(self._asked()))) {
      return false;
    }
    words = $m.join(" ", [...$.spread($.slice(self.said, self._turn_said_from)), ($.t($t1 = self._done_summary) ? $t1 : "")]);
    if (!$.t(PAGE_FAILED.search(words))) {
      return false;
    }
    front = ($.t($t2 = ($.t(self.table) ? self.table.app : null)) ? $t2 : self.fresh_front());
    if (!$.t(is_browser(front))) {
      return false;
    }
    table_text = ($.t(self.table) ? $m.join(" ", self.table.lines($.kw({ limit: $.len(self.table) }))) : "");
    if (($.t(money_words(words)) || $.t(money_words(table_text)))) {
      self._log("reload_first_skipped", $.kw({ reason: "money words on the page" }));
      return false;
    }
    self._reload_told = true;
    keys = ($.eq(resolve_platform(self.cfg.platform), "macos") ? "cmd+r" : "ctrl+r");
    $m.append(self.feedback, $m.format(RELOAD_FIRST, $.kw({ keys })));
    self.print("gave up on a page that may only have failed to load: one more turn to reload it");
    self._log("reload_first", $.kw({ turn: self._turn_no }));
    return true;
  }
  _first_live_action(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let acts;
    acts = self._turn_actions;
    return ($.ge(self._turn_no, 1) && $.bool(acts) && $.eq($.getitem(acts, -1), cmd.as_written) && $.eq($.sub($.len(acts), self._front_open_skips), 1));
  }
  _already_shown(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let keys, table, rows, sheet, save, field, n, el, name, $t1, $t2;
    if ((!$.eq(cmd.verb, "press") || $.t(self.cfg.dry_run) || $.t(self.cfg.guide) || $.t(self.cfg.background))) {
      return null;
    }
    if ((!$.eq(resolve_platform(self.cfg.platform), "macos") || !$.t(self._first_live_action(cmd)))) {
      return null;
    }
    keys = $.frozenset(cmd.args.get("keys", $.tup()));
    table = self.table;
    if (((table == null) || !$.in_(keys, $.tup($.frozenset($.setOf("cmd", "s")), $.frozenset($.setOf("cmd", "shift", "n")))))) {
      return null;
    }
    rows = $.list(table.elements.items());
    if ($.eq(keys, $.frozenset($.setOf("cmd", "s")))) {
      sheet = (() => { const $r = []; for (const [n, el] of $.iter(rows)) { if (!$.eq(el.get("layer"), "sheet")) continue; $r.push($.tup(n, el)); } return $r; })();
      save = $.next((function* ($first) { for (const [n, el] of $.iter($first)) { if (!($.eq(element_role(el), "button") && $.eq(element_name(el), "Save"))) continue; yield n; } })($.iter(sheet)), null);
      field = $.next((function* ($first) { for (const [n, el] of $.iter($first)) { if (!$.in_(element_role(el), $.tup("textfield", "combobox"))) continue; yield n; } })($.iter(sheet)), null);
      if (((save == null) || (field == null))) {
        return null;
      }
      return $m.format(SAVE_SHEET_OPEN, $.kw({ line: cmd.as_written, where: ("its name field is #" + $.fmt(field) + ", Save is #" + $.fmt(save)) }));
    }
    if (!$.t(names_app("Finder", ($.t($t1 = table.app) ? $t1 : "")))) {
      return null;
    }
    for ([n, el] of $.iter(rows)) {
      name = ($.t($t2 = ($.isinstance(el.get("value"), $.str) ? el.get("value") : "")) ? $t2 : element_name(el));
      if ($.t(UNTITLED_FOLDER.match($m.strip(name)))) {
        return $m.format(NEW_FOLDER_SHOWN, $.kw({ line: cmd.as_written, name: $m.strip(name), where: ("#" + $.fmt(n)) }));
      }
    }
    return null;
  }
  _sent_with_typed_subject() {
    const self = this;
    let rec, el, n, $t1, $t2;
    if (!$.t(self._sent)) {
      return null;
    }
    rec = table_proof.record_for(self);
    if (!$.t(rec.same_task(($.t($t1 = self.task) ? $t1 : "")))) {
      return null;
    }
    el = mail_subject.typed_into_subject($.list($.attr(rec, "lines")), ($.t($t2 = self.task) ? $t2 : ""));
    if ((el == null)) {
      return null;
    }
    n = $.next((function* ($first) { for (const [k, row] of $.iter($first)) { if (!$.t(mail_subject.is_subject(row))) continue; yield k; } })($.iter(($.t(self.table) ? self.table.elements.items() : []))), "N");
    return $m.format(mail_subject.DONE_REFUSED, $.kw({ n }));
  }
  _subject_kept(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let rec, lines, el, n, body, how, $t1, $t2;
    if ((!$.in_(cmd.verb, $.tup("type", "el_type")) || $.t(self.cfg.dry_run))) {
      return null;
    }
    rec = table_proof.record_for(self);
    lines = ($.t(rec.same_task(($.t($t1 = self.task) ? $t1 : ""))) ? $.list($.attr(rec, "lines")) : []);
    el = mail_subject.typing_into(cmd.verb, cmd.args.get("element"), lines);
    if (!$.t(mail_subject.kept_subject(el, ($.t($t2 = self.task) ? $t2 : "")))) {
      return null;
    }
    n = $.next((function* ($first) { for (const [k, row] of $.iter($first)) { if (!(row === el)) continue; yield k; } })($.iter(($.t(self.table) ? self.table.elements.items() : []))), null);
    if (((n == null) && (self.table != null))) {
      n = $.next((function* ($first) { for (const [k, row] of $.iter($first)) { if (!$.t(mail_subject.is_subject(row))) continue; yield k; } })($.iter(self.table.elements.items())), null);
    }
    body = null;
    if ((self.table != null)) {
      body = $.next((function* ($first) { for (const [k, row] of $.iter($first)) { if (!($.in_(row.get("role"), $.tup("AXTextArea", "textarea")) && !$.t(mail_subject.is_subject(row)))) continue; yield k; } })($.iter(self.table.elements.items())), null);
    }
    how = ((body != null) ? ("write type #" + $.fmt(body) + " \"...\" (the message body)") : ("focus #" + $.fmt(n) + " (the Subject field) and press tab, then type the message"));
    return $m.format(mail_subject.REFUSED, $.kw({ line: cmd.as_written, n: ((n != null) ? n : "N"), how }));
  }
  _note_typing_target(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let el;
    if ($.in_(cmd.verb, ELEMENT_VERBS)) {
      el = cmd.args.get("element");
      [self._turn_field, self._turn_field_set] = $.unpack($.tup(($.isinstance(el, $.dict) ? el : null), true), 2);
    } else if ((!$.eq(cmd.verb, "type") && $.t(moves_focus(cmd)))) {
      [self._turn_field, self._turn_field_set] = $.unpack($.tup(null, true), 2);
    }
  }
  _calendar_escape(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let tables, frame, $t1;
    if ((!$.eq(cmd.verb, "press") || !$.eq($.frozenset((function* ($first) { for (const k of $.iter($first)) { yield $m.casefold(k); } })($.iter(cmd.args.get("keys", $.tup())))), $.setOf("escape")))) {
      if ($.in_(cmd.verb, MUTATING)) {
        self._event_closed_by_key = false;
        if (($.in_(cmd.verb, $.tup("type", "el_type")) || ($.eq(cmd.verb, "press") && $.eq($.frozenset(cmd.args.get("keys", $.tup())), $.setOf("return"))))) {
          self._turn_event_input = true;
        }
      }
      return null;
    }
    if (($.t(self.cfg.dry_run) || !$.eq(resolve_platform(self.cfg.platform), "macos"))) {
      return null;
    }
    tables = [self.table];
    if (((self.elements != null) && ((frame = self.ring.newest()) != null))) {
      $m.append(tables, self.elements.for_frame(frame.width, frame.height));
    }
    tables = (() => { const $r = []; for (const t of $.iter(tables)) { if (!((t != null) && $.t(names_app("Calendar", ($.t($t1 = t.app) ? $t1 : ""))))) continue; $r.push(t); } return $r; })();
    if (!$.t(tables)) {
      return null;
    }
    if ($.any((function* ($first) { for (const t of $.iter($first)) { yield done_state.new_event_popover($.list(t.elements.values())); } })($.iter(tables)))) {
      return NEW_EVENT_KEY_REFUSED;
    }
    if ($.t(self._turn_event_input)) {
      self._event_closed_by_key = true;
    }
    return null;
  }
  _typing_target() {
    const self = this;
    let table, n;
    if ($.t(self._turn_field_set)) {
      return self._turn_field;
    }
    table = self.table;
    if ((table == null)) {
      return null;
    }
    n = self._focus_row(table);
    return ((n != null) ? table.elements.get(n) : null);
  }
  _quick_event_length(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let el, text, m, example;
    if ((!$.in_(cmd.verb, $.tup("el_type", "type")) || $.t(self.cfg.dry_run) || !$.eq(resolve_platform(self.cfg.platform), "macos"))) {
      return null;
    }
    el = ($.eq(cmd.verb, "el_type") ? cmd.args.get("element") : self._typing_target());
    text = cmd.args.get("text");
    if ((!$.isinstance(el, $.dict) || !$.isinstance(text, $.str))) {
      return null;
    }
    if ((!$.in_(el.get("id"), QUICK_EVENT_IDS) && !$.eq($m.strip(element_name(el)), "New Quick Event"))) {
      return null;
    }
    m = done_state.EVENT_LENGTH.search(text);
    if ((m == null)) {
      return null;
    }
    example = $m.join(" ", $m.split(done_state.EVENT_LENGTH.sub("", text)));
    return $m.format(QUICK_EVENT_REFUSED, $.kw({ line: cmd.as_written, length: $m.strip(m.group()), example }));
  }
  _settings_pane_hint(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let text, name, row, n, el, shown, hint, missing, $t1;
    text = cmd.args.get("text", "");
    if ((!$.isinstance(text, $.str) || !$.eq(resolve_platform(self.cfg.platform), "macos"))) {
      return null;
    }
    name = $m.join(" ", $m.split(text));
    if (!$.in_($m.casefold(name), SETTINGS_PANES)) {
      return null;
    }
    row = "";
    if ((self.table != null)) {
      for ([n, el] of $.iter(self.table.elements.items())) {
        shown = ($.t($t1 = ($.isinstance(el.get("value"), $.str) ? el.get("value") : "")) ? $t1 : element_name(el));
        if ($.eq($m.casefold($m.strip(shown)), $m.casefold(name))) {
          row = (" (#" + $.fmt(n) + " in this list)");
          break;
        }
      }
    }
    hint = $m.format(SETTINGS_PANE_HINT, $.kw({ name, row }));
    if ((!$.t(row) && ((missing = settings_pane_unlisted(self.table, name)) != null))) {
      hint = $.iadd(hint, $.add(" ", missing));
    }
    return hint;
  }
  _home_folder_hint(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let text, name, $t1;
    text = cmd.args.get("text", "");
    if ((!$.isinstance(text, $.str) || $.t(self.cfg.app_client) || !$.eq(resolve_platform(self.cfg.platform), "macos"))) {
      return null;
    }
    name = $m.strip(text);
    if ((!$.t(name) || $.in_("/", name) || $m.startswith(name, $.tup("~", ".")) || $.t(SCHEME.match(name)))) {
      return null;
    }
    try {
      if (!$.t($.truediv(Path.home(), name).is_dir())) {
        return null;
      }
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.OSError) || $.isinstance($e, $.RuntimeError)) {
        return null;
      } else {
        throw $e1;
      }
    }
    return $m.format(HOME_FOLDER_HINT, $.kw({ name }));
  }
  _already_in_front(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let text, table;
    if (($.t(self.cfg.dry_run) || $.t(self.cfg.guide) || $.t(self.cfg.background) || $.lt(self._turn_no, 1))) {
      return null;
    }
    text = cmd.args.get("text", "");
    if ((!$.isinstance(text, $.str) || $.t(SCHEME.match($m.strip(text))) || $.in_("/", text) || $m.startswith($m.strip(text), "~"))) {
      return null;
    }
    table = self.table;
    if (((table == null) || !$.t(table.app) || $.lt($.len(table), FRONT_TABLE_ROWS))) {
      return null;
    }
    if (!$.eq(self._turn_actions, [cmd.as_written])) {
      return null;
    }
    if ($.in_($m.join(" ", $m.split($m.removesuffix($m.lower(table.app), ".exe"))), DESKTOP_SHELLS)) {
      return null;
    }
    return ($.t(names_app(text, table.app)) ? table.app : null);
  }
  _repeats(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let i, text, $t1, $t2;
    i = $.len(self._turn_actions);
    $m.append(self._turn_actions, self._action_entry(cmd));
    $m.append(self._turn_action_verbs, cmd.verb);
    $m.append(self._turn_keys, $.tup(self._line_key(cmd), cmd.verb));
    if ($.in_(cmd.verb, $.tup("type", "el_type"))) {
      self._turn_typed = true;
      text = cmd.args.get("text", "");
      $m.append(self._turn_typed_texts, text);
      self._turn_submits = ($.t($t2 = has_line_break(text)) ? $t2 : ($.t($t1 = $.in_("\t", text)) ? $t1 : $.in_("\u0019", text)));
    } else if (($.t(self._turn_typed) && $.eq(cmd.verb, "press") && $.t($.and_($.or_(RETURN_KEYS, $.setOf("tab")), $.setOf_(cmd.args.get("keys", $.tup())))))) {
      self._turn_submits = true;
    }
    if (($.eq(cmd.verb, "press") && $.t(self._opens_app_search(cmd)))) {
      self._turn_launches = true;
    }
    if ($.lt(self._repeat_streak, 1)) {
      return false;
    }
    return ($.eq(self._turn_actions, $.slice(self._prev_actions, null, $.add(i, 1))) || $.eq(self._repeat_tail, $.getitem(self._turn_actions, i)));
  }
  _action_entry(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let x, y;
    if (($.eq(cmd.verb, "hold") && $.eq(cmd.args.get("key"), "mouse") && (self._posted_pointer != null))) {
      [x, y] = $.unpack(self._posted_pointer, 2);
      return ($.fmt(cmd.as_written) + " (pressed at " + $.fmt(x) + " " + $.fmt(y) + ")");
    }
    return cmd.as_written;
  }
  _same_line_stuck(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let changes, now;
    if (($.t(self.cfg.dry_run) || $.t(self.cfg.guide) || $.lt(self._turn_no, 1))) {
      return false;
    }
    changes = $.getattr(self.ring, "changes", null);
    now = self.clock.now();
    if ((!$.eq(cmd.as_written, self._same_line) || !$.eq(changes, self._same_changes))) {
      [self._same_line, self._same_changes, self._same_since] = $.unpack($.tup(cmd.as_written, changes, now), 3);
      self._same_count = 0;
    }
    if (($.ge(self._same_count, SAME_LINE_LIMIT) && $.ge($.sub(now, self._same_since), SAME_LINE_QUIET_S))) {
      return true;
    }
    self._same_count = self._same_count + 1;
    return false;
  }
  _repeats_typing() {
    const self = this;
    let $t1, $t2;
    return ($.t($t2 = self._turn_typed) ? ($.t($t1 = !$.t(self._turn_submits)) ? $.eq(self._turn_actions, self._prev_actions) : $t1) : $t2);
  }
  _same_text_typed() {
    const self = this;
    return ($.bool(self._turn_typed_texts) && $.eq(self._turn_typed_texts, self._prev_typed_texts));
  }
  _opens_app_search(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let platform, $t1, $t2;
    try {
      if ($.t(self.gate.held)) {
        return false;
      }
      platform = resolve_platform(self.cfg.platform);
      if (!$.in_(chord_keys(cmd.args.get("keys", $.tup())), APP_SEARCH_COMBOS.get(platform, $.tup()))) {
        return false;
      }
      return ($.t($t1 = !$.eq(platform, "linux")) ? $t1 : linux_desktop_has_launcher());
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, $.Exception)) {
        return false;
      } else {
        throw $e2;
      }
    }
  }
  _starts_windows_search(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let $t1, $t2;
    if ((!$.eq(cmd.verb, "press") || $.t(self.cfg.dry_run))) {
      return false;
    }
    try {
      return ($.t($t1 = $.eq(resolve_platform(self.cfg.platform), "windows")) ? self._opens_app_search(cmd) : $t1);
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, $.Exception)) {
        return false;
      } else {
        throw $e2;
      }
    }
  }
  static _key_line(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    if ($.in_(cmd.verb, $.tup("type", "press"))) {
      return true;
    }
    return ($.eq(cmd.verb, "hold") && !$.eq(cmd.args.get("key"), "mouse"));
  }
  _start_in_front(fresh) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [fresh] = $.bindKw(arguments, ["fresh"]);
    if (fresh === undefined) fresh = false;
    const self = this;
    let front, $t1;
    try {
      front = ($.t(fresh) ? self.fresh_front() : self.frontmost_app());
      return ($.isinstance(front, $.str) && $.bool($.getitem(APP_SEARCH_APPS, "windows").search($m.strip(front))));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return false;
      } else {
        throw $e1;
      }
    }
  }
  *_start_open_now() {
    const self = this;
    let $t1;
    if ($.t(self._start_in_front($.kw({ fresh: true })))) {
      return true;
    }
    if ((self.front_app == null)) {
      return false;
    }
    try {
      return $.eq((yield* asyncio.to_thread($.attr(self, "_front_kind"))), "search");
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return false;
      } else {
        throw $e1;
      }
    }
  }
  *_hold_for_start(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let pending, sent, changes0, loop_, deadline, shows, seen, left;
    pending = self._start_key;
    if ((pending == null)) {
      return null;
    }
    if (!$.t(self._key_line(cmd))) {
      if ($.in_(cmd.verb, MUTATING)) {
        self._start_key = null;
      }
      return null;
    }
    self._start_key = null;
    [sent, changes0] = $.unpack(pending, 2);
    loop_ = asyncio.get_running_loop();
    deadline = $.add(sent, START_HOLD_S);
    shows = function shows() {
      let $t1;
      return ($.t($t1 = $.gt($.getattr(self.ring, "changes", 0), changes0)) ? $t1 : self._start_in_front());
    };
    seen = shows();
    while ((!$.t(seen) && !$.t(self._stopping()) && $.gt((left = $.sub(deadline, loop_.time())), 0))) {
      yield* asyncio.sleep($.min(START_HOLD_POLL_S, left));
      seen = shows();
    }
    self._log("start_hold", $.kw({ line: cmd.verb, ms: $.round($.mul($.sub(loop_.time(), sent), 1000)), seen }));
  }
  _chat_context() {
    const self = this;
    let apps, $t1;
    apps = (() => { const $r = []; for (const a of $.iter($.tup(self.notes_app(), self.frontmost_app(), self._opened))) { if (!($.isinstance(a, $.str) && $.t($m.strip(a)))) continue; $r.push($m.strip(a)); } return $r; })();
    if ($.any((function* ($first) { for (const a of $.iter($first)) { yield CHAT_APPS.search(a); } })($.iter(apps)))) {
      return true;
    }
    if (($.t(apps) && $.all((function* ($first) { for (const a of $.iter($first)) { yield $.in_($m.lower(a), NON_CHAT_APPS); } })($.iter(apps))))) {
      return false;
    }
    return $.bool(SEND_TASK.search(($.t($t1 = $.getattr(self, "task", "")) ? $t1 : "")));
  }
  _opener_after(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let $t1;
    try {
      return self._opener_check(cmd);
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return "";
      } else {
        throw $e1;
      }
    }
  }
  _opener_check(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let v, a, keeps, platform, keys, apps;
    [v, a] = $.unpack($.tup(cmd.verb, cmd.args), 2);
    if ($.eq(v, "type")) {
      keeps = (!$.t(has_line_break($.getitem(a, "text"))) && $.lt(leaves_field_at($.getitem(a, "text")), 0));
      return ($.t(keeps) ? self._in_opener : "");
    }
    if (!$.eq(v, "press")) {
      return (!$.in_(v, MUTATING) ? self._in_opener : "");
    }
    platform = resolve_platform(self.cfg.platform);
    keys = chord_keys($.getitem(a, "keys"));
    if ($.t(self.gate.held)) {
      return "";
    }
    if ($.in_(keys, APP_SEARCH_COMBOS.get(platform, $.tup()))) {
      if (($.eq(platform, "linux") && !$.t(linux_desktop_has_launcher()))) {
        return "";
      }
      return ($.t(self._in_opener) ? "" : "app");
    }
    if ($.in_(keys, ADDRESS_BAR_COMBOS.get(platform, $.tup()))) {
      apps = (() => { const $r = []; for (const app of $.iter($.tup(self.notes_app(), self.frontmost_app(), self._opened))) { if (!($.isinstance(app, $.str) && $.t(app))) continue; $r.push(app); } return $r; })();
      return (($.t(apps) && !$.any((function* ($first) { for (const app of $.iter($first)) { yield CHAT_APPS.search(app); } })($.iter(apps)))) ? "address" : "");
    }
    return (($.le(keys, OPENER_KEYS) || $.in_(keys, OPENER_COMBOS)) ? self._in_opener : "");
  }
  _opener_seen(focused) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [focused] = $.bindKw(arguments, ["focused"]);
    const self = this;
    let fields, front, launcher, $t1, $t2, $t3;
    if (!$.t(self._in_opener)) {
      return false;
    }
    try {
      fields = (() => { const $r = []; for (const f of $.iter($.tup(...$.spread(focused), ...$.spread(self._focused())))) { if (!$.isinstance(f, $.dict)) continue; $r.push(f); } return $r; })();
      if ($.any((function* ($first) { for (const f of $.iter($first)) { yield is_search_field(f); } })($.iter(fields)))) {
        return true;
      }
      if (!$.eq(self._in_opener, "app")) {
        return false;
      }
      front = self.frontmost_app();
      launcher = APP_SEARCH_APPS.get(resolve_platform(self.cfg.platform));
      return $.bool(($.t($t2 = launcher) ? ($.t($t1 = $.isinstance(front, $.str)) ? launcher.search($m.strip(front)) : $t1) : $t2));
    } catch ($e3) {
      const $e = $.exc($e3);
      if ($.isinstance($e, $.Exception)) {
        return false;
      } else {
        throw $e3;
      }
    }
  }
  _return_send(cmd, focused) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, focused] = $.bindKw(arguments, ["cmd", "focused"]);
    const self = this;
    let v, a, text;
    [v, a] = $.unpack($.tup(cmd.verb, cmd.args), 2);
    if ($.eq(v, "press")) {
      return ($.t($.and_(RETURN_KEYS, $.setOf_(a.get("keys", [])))) ? $.tup(self._typed, focused) : null);
    }
    if ($.eq(v, "hold")) {
      return ($.in_(a.get("key"), RETURN_KEYS) ? $.tup(self._typed, focused) : null);
    }
    if ($.in_(v, $.tup("type", "el_type"))) {
      text = a.get("text", "");
      if (!$.t(has_line_break(text))) {
        return null;
      }
      if (($.eq(v, "el_type") && $.isinstance(a.get("element"), $.dict))) {
        focused = [$.getitem(a, "element")];
      }
      return $.tup($.add(self._typed, $.getitem(re.split("[\\r\\n]", text, $.kw({ maxsplit: 1 })), 0)), focused);
    }
    return null;
  }
  static _presses_focused(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    let v, a, keys, $t1, $t2;
    [v, a] = $.unpack($.tup(cmd.verb, cmd.args), 2);
    if ($.eq(v, "press")) {
      keys = $.setOf_($.getitem(a, "keys"));
      return ($.bool($.and_(keys, RETURN_KEYS)) || ($.in_("space", keys) && $.le(keys, $.setOf("space", "shift"))));
    }
    if ($.eq(v, "hold")) {
      return ($.in_(a.get("key"), FOCUS_KEYS) || $.in_(a.get("key"), RETURN_KEYS));
    }
    return ($.t($t2 = $.eq(v, "type")) ? ($.t($t1 = $.in_(" ", $.getitem(a, "text"))) ? $t1 : has_line_break($.getitem(a, "text"))) : $t2);
  }
  _sends(cmd, focused) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, focused] = $.bindKw(arguments, ["cmd", "focused"]);
    const self = this;
    let v, a, ret, before, fields, chord, els, names, $t1, $t2;
    [v, a] = $.unpack($.tup(cmd.verb, cmd.args), 2);
    if (($.t(self._presses_focused(cmd)) && $.any((function* ($first) { for (const f of $.iter($first)) { if (!!$.t(_takes_text(f))) continue; for (const n of $.iter(element_names(f))) { yield SEND_TARGET.search(n); } } })($.iter(focused))))) {
      return true;
    }
    ret = self._return_send(cmd, focused);
    if ((ret != null)) {
      [before, fields] = $.unpack(ret, 2);
      if (($.t(fields) && $.all((function* ($first) { for (const f of $.iter($first)) { yield is_search_field(f); } })($.iter(fields))))) {
        return false;
      }
      chord = $.and_($.or_(chord_keys(a.get("keys", [])), self.gate.held), CHORD_MODIFIERS);
      if (($.t(self._in_opener) && !$.eq(v, "el_type") && !$.t(chord) && !$.any((function* ($first) { for (const f of $.iter($first)) { yield is_message_field(f); } })($.iter(fields))) && $.t(self._opener_seen(fields)))) {
        return false;
      }
      if ((!$.t(chord) && $.t(self._in_mail_field(fields)))) {
        return false;
      }
      if ($.t(self._chat_context())) {
        return true;
      }
      return ($.bool($m.strip(before)) && $.any((function* ($first) { for (const f of $.iter($first)) { yield is_message_field(f); } })($.iter(fields))));
    }
    if ($.in_(v, $.tup("click", "double", "el_press"))) {
      if ($.eq(v, "el_press")) {
        els = [a.get("element")];
      } else {
        els = ($.in_("x", a) ? self._gate_hits($.getitem(a, "x"), $.getitem(a, "y")) : []);
      }
      names = (() => { const $r = []; for (const el of $.iter(els)) { if (!$.isinstance(el, $.dict)) continue; for (const n of $.iter(element_names(el))) { $r.push(n); } } return $r; })();
      if ($.any((function* ($first) { for (const n of $.iter($first)) { yield SEND_TARGET.search(n); } })($.iter(names)))) {
        return true;
      }
      return ($.t($t2 = !$.t(names)) ? ($.t($t1 = $.bool($m.strip(self._typed_since_click))) ? self._chat_context() : $t1) : $t2);
    }
    if ($.eq(v, "press")) {
      return self._mail_send_shortcut(a.get("keys", []));
    }
    return false;
  }
  _mail_apps() {
    const self = this;
    return (() => { const $r = []; for (const a of $.iter($.tup(self.notes_app(), self.frontmost_app()))) { if (!($.isinstance(a, $.str) && $.t($m.strip(a)))) continue; $r.push($m.strip(a)); } return $r; })();
  }
  _in_mail_field(fields) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [fields] = $.bindKw(arguments, ["fields"]);
    const self = this;
    let apps, known, in_mail, mail_only, email_field, $t1;
    try {
      if ((!$.t(fields) || !$.all((function* ($first) { for (const f of $.iter($first)) { yield $.isinstance(f, $.dict); } })($.iter(fields))))) {
        return false;
      }
      apps = self._mail_apps();
      known = [...$.spread(apps), ...$.spread(($.isinstance(self._opened, $.str) ? [self._opened] : []))];
      if ($.any((function* ($first) { for (const a of $.iter($first)) { yield CHAT_APPS.search(MAIL_APPS.sub("", a)); } })($.iter(known)))) {
        return false;
      }
      in_mail = ($.bool(apps) && $.all((function* ($first) { for (const a of $.iter($first)) { yield MAIL_APPS.search(a); } })($.iter(apps))));
      mail_only = ($.bool(apps) && $.all((function* ($first) { for (const a of $.iter($first)) { yield MAIL_ONLY_APPS.search(a); } })($.iter(apps))));
      email_field = function email_field(f) {
        if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [f] = $.bindKw(arguments, ["f"]);
        let names, v, $t1, $t2;
        names = (() => { const $r = []; for (const k of $.iter(SHOWN_NAME_KEYS)) { if (!($.isinstance((v = f.get(k)), $.str) && $.t($m.strip(v)))) continue; $r.push($m.strip(v)); } return $r; })();
        if (($.t(names) && $.all((function* ($first) { for (const n of $.iter($first)) { yield MAIL_FIELD_NAME.search(n); } })($.iter(names))))) {
          return true;
        }
        if ((!$.t(in_mail) || $.t(is_message_field(f)))) {
          return false;
        }
        if ($.t(names)) {
          return $.all((function* ($first) { for (const n of $.iter($first)) { yield MAIL_APP_FIELD_NAME.search(n); } })($.iter(names)));
        }
        return ($.t($t2 = mail_only) ? $.in_($.str(($.t($t1 = f.get("role")) ? $t1 : "")), MULTILINE_ROLES) : $t2);
      };
      return $.all((function* ($first) { for (const f of $.iter($first)) { yield email_field(f); } })($.iter(fields)));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return false;
      } else {
        throw $e1;
      }
    }
  }
  _mail_send_shortcut(keys) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [keys] = $.bindKw(arguments, ["keys"]);
    const self = this;
    let pressed, apps, $t1;
    try {
      pressed = $.or_(chord_keys(keys), chord_keys(self.gate.held));
      if (($.in_("return", pressed) || !$.in_(pressed, $.getattr(self.gate, "send_combos", $.tup())))) {
        return false;
      }
      apps = self._mail_apps();
      return ($.bool(apps) && $.all((function* ($first) { for (const a of $.iter($first)) { yield MAIL_APPS.search(a); } })($.iter(apps))));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return false;
      } else {
        throw $e1;
      }
    }
  }
  _note_typed(cmd, focused, sent) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, focused, sent] = $.bindKw(arguments, ["cmd", "focused", "sent"]);
    const self = this;
    let v, a, text, parts, in_opener, $t1, $t2;
    [v, a] = $.unpack($.tup(cmd.verb, cmd.args), 2);
    if ($.in_(v, $.tup("type", "el_type"))) {
      text = a.get("text", "");
      if (($.eq(v, "el_type") && $.isinstance(a.get("element"), $.dict))) {
        focused = [$.getitem(a, "element")];
      }
      parts = re.split("[\\r\\n]", text);
      self._typed = ($.eq($.len(parts), 1) ? $.slice($.add(self._typed, text), -500) : $.getitem(parts, -1));
      in_opener = ($.t($t1 = $.eq(v, "type")) ? self._opener_seen(focused) : $t1);
      if ((!$.t(in_opener) && !($.t(focused) && $.all((function* ($first) { for (const f of $.iter($first)) { yield is_search_field(f); } })($.iter(focused)))))) {
        self._typed_since_click = $.slice($.add(self._typed_since_click, text), -500);
      }
    } else if ((($.eq(v, "press") && $.t($.and_(RETURN_KEYS, $.setOf_(a.get("keys", []))))) || ($.eq(v, "hold") && $.in_(a.get("key"), RETURN_KEYS)))) {
      self._typed = "";
    } else if ($.in_(v, $.tup("click", "double", "el_press"))) {
      self._typed_since_click = "";
    }
    if ($.t(sent)) {
      $t2 = "";
      self._typed = $t2;
      self._typed_since_click = $t2;
    }
    self._in_opener = self._opener_after(cmd);
  }
  _send_key(cmd, focused) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, focused] = $.bindKw(arguments, ["cmd", "focused"]);
    const self = this;
    let v, a, app, ret, els, how, typed, els_, where, $t1;
    [v, a] = $.unpack($.tup(cmd.verb, cmd.args), 2);
    app = $.next((function* ($first) { for (const x of $.iter($first)) { if (!$.isinstance(x, $.str)) continue; yield x; } })($.iter($.tup(self.notes_app(), self.frontmost_app(), self._opened))), "");
    ret = self._return_send(cmd, focused);
    if ((ret != null)) {
      $t1 = $.unpack($.tup("return", ret), 2);
      how = $t1[0];
      [typed, els_] = $.unpack($t1[1], 2);
      els = $.list(els_);
    } else {
      [how, typed] = $.unpack($.tup(cmd.as_written, self._typed_since_click), 2);
      if ($.in_(v, $.tup("click", "double"))) {
        els = ($.in_("x", a) ? self._gate_hits($.getitem(a, "x"), $.getitem(a, "y")) : []);
      } else {
        els = [a.get("element")];
      }
    }
    where = $m.join(" ", (function* ($first) { for (const e of $.iter($first)) { if (!$.isinstance(e, $.dict)) continue; yield element_describe(e); } })($.iter(els)));
    return $.tup(norm_send(how), norm_send(($.fmt(app) + ": " + $.fmt(where))), norm_send(typed));
  }
  carry_sends(earlier) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [earlier] = $.bindKw(arguments, ["earlier"]);
    const self = this;
    self._sent = $.add((() => { const $r = []; for (const [_, key] of $.iter(earlier._sent)) { $r.push($.tup(0, key)); } return $r; })(), self._sent);
  }
  *_fresh_focus() {
    const self = this;
    let f, $t1;
    try {
      if ($.t(self._focus_unknown_after_switch())) {
        return null;
      }
      if ($.t(self.focus_due())) {
        yield* self.await_focus();
      }
      f = self.client_focus();
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e1;
      }
    }
    return ($.isinstance(f, $.dict) ? f : null);
  }
  *window_now() {
    const self = this;
    let front_app, win, name, title, $t1, $t2;
    front_app = self.front_app;
    if ((front_app == null)) {
      return null;
    }
    try {
      win = (yield* asyncio.to_thread($.attr(front_app, "front_window")));
      if ((win == null)) {
        return null;
      }
      name = (yield* asyncio.to_thread($.attr(front_app, "app_name"), $.getitem(win, 1)));
      if ((!$.isinstance(name, $.str) || !$.t($m.strip(name)) || $.t(is_browser(name)))) {
        return null;
      }
      title = (yield* asyncio.to_thread($.attr(front_app, "window_title"), ...$.spread(win)));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e1;
      }
    }
    title = ($.isinstance(title, $.str) ? $m.join(" ", $m.split(title)) : "");
    return ($.t($t2 = title) ? $t2 : null);
  }
  *_window_known() {
    const self = this;
    let w, $t1;
    try {
      w = (yield* self.window_now());
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e1;
      }
    }
    return (($.isinstance(w, $.str) && $.t($m.strip(w))) ? w : null);
  }
  static _named_field(f) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [f] = $.bindKw(arguments, ["f"]);
    let names;
    if ((!$.isinstance(f, $.dict) || !$.in_(f.get("role"), TEXT_ROLES) || $.t(is_search_field(f)))) {
      return "";
    }
    names = element_names(f);
    return ($.t(names) ? norm_send($.getitem(names, 0)) : "");
  }
  *_blind_send_from(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let els, known, field, window, $t1;
    try {
      if ((!$.in_(cmd.verb, $.tup("click", "double")) || !$.in_("x", cmd.args))) {
        return null;
      }
      els = self._gate_hits($.getitem(cmd.args, "x"), $.getitem(cmd.args, "y"));
      if ($.any((function* ($first) { for (const el of $.iter($first)) { if (!$.isinstance(el, $.dict)) continue; yield element_names(el); } })($.iter(els)))) {
        return null;
      }
      known = [...$.spread(self._mail_apps()), ...$.spread(($.isinstance(self._opened, $.str) ? [self._opened] : []))];
      if ($.any((function* ($first) { for (const a of $.iter($first)) { yield CHAT_APPS.search(a); } })($.iter(known)))) {
        return null;
      }
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e1;
      }
    }
    field = self._named_field((yield* self._fresh_focus()));
    if (!$.t(field)) {
      return null;
    }
    window = (yield* self._window_known());
    return ((window != null) ? $.tup(field, window) : null);
  }
  *_settle_blind_send(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let pending, entry, before, window, after;
    pending = self._blind_send;
    if (((pending == null) || $.eq(cmd.verb, "wait"))) {
      return null;
    }
    self._blind_send = null;
    [entry, before, window] = $.unpack(pending, 3);
    $m.append(self._fields_left, before);
    if ((!$.eq(cmd.verb, "type") || !$.t(cmd.args.get("text")) || !$.eq($.getitem(entry, 0), self._turn_no))) {
      return null;
    }
    after = self._named_field((yield* self._fresh_focus()));
    if ((!$.t(after) || $.eq(after, before) || $.in_(after, self._fields_left))) {
      return null;
    }
    if (!$.eq((yield* self._window_known()), window)) {
      return null;
    }
    self._sent = (() => { const $r = []; for (const e of $.iter(self._sent)) { if (!(e !== entry)) continue; $r.push(e); } return $r; })();
    self.print(("  the click after typing in “" + $.fmt(before) + "” moved focus to “" + $.fmt(after) + "”: not a send"));
    self._log("blind_send_moved_focus", $.kw({ turn: $.getitem(entry, 0) }));
  }
  _joined_act_verdict(cmd, v, sends, plan) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, v, sends, plan] = $.bindKw(arguments, ["cmd", "v", "sends", "plan"]);
    const self = this;
    let marks, kinds, line, named, heard, reason, $t1, $t2;
    marks = $.getattr(self, "_joined_marks", null);
    if ((!$.t(marks) || $.eq(v.action, "deny"))) {
      return v;
    }
    kinds = $.frozenset().union(...$.spread((function* ($first) { for (const [_, k, $dup3] of $.iter($first)) { yield k; } })($.iter(marks))));
    plan = ($.t($t1 = plan) ? $t1 : $.dictOf());
    line = line_act_kinds(cmd, plan.get("targets", $.tup()), plan.get("focus", $.tup()), plan.get("held", $.tup()));
    if ((sends != null)) {
      line = $.ior(line, $.setOf("send", "risky"));
    }
    named = ($.t($t2 = $.sorted((function* ($first) { for (const k of $.iter($first)) { if (!!$.eq(k, "risky")) continue; yield k; } })($.iter($.and_(kinds, line))))) ? $t2 : $.sorted($.and_(kinds, line)));
    if (!$.t(named)) {
      return v;
    }
    heard = $m.join(", ", (function* ($first) { for (const [_, $dup2, added] of $.iter($first)) { yield $.repr(prompt_label(added, 120)); } })($.iter(marks)));
    reason = ("heard after a pause: " + $.fmt(heard) + " asks to " + $.fmt($m.join("/", named)) + "; is that yours?");
    self.print(("  " + $.fmt($.attr(cmd, "raw")) + ": " + $.fmt(reason) + ", asking"));
    self._log("joined_act_ask", $.kw({ line: cmd.verb, kinds: named }));
    if ($.t(v.force)) {
      return replace(v, $.kw({ action: "confirm", reason: ($.fmt(v.reason) + "; " + $.fmt(reason)) }));
    }
    return Verdict("confirm", reason, $.attr(v, "risk"), v.decision_ms, v.backend, $.kw({ force: true }));
  }
  _resend_verdict(cmd, v, sends) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, v, sends] = $.bindKw(arguments, ["cmd", "v", "sends"]);
    const self = this;
    let earlier, same, reason;
    if (((sends == null) || $.eq(v.action, "deny"))) {
      return v;
    }
    earlier = (() => { const $r = []; for (const [t, _] of $.iter(self._sent)) { if (!$.lt(t, self._turn_no)) continue; $r.push(t); } return $r; })();
    same = (() => { const $r = []; for (const [t, key] of $.iter(self._sent)) { if (!$.eq(key, sends)) continue; $r.push(t); } return $r; })();
    if ((!$.t(earlier) && !$.t(same))) {
      return v;
    }
    if ($.t(same)) {
      reason = ("sends again: the same message to the same place was already sent in turn " + $.fmt($.getitem(same, 0)));
    } else {
      reason = ("sends again: a message was already sent in turn " + $.fmt($.getitem(earlier, 0)) + " of this task");
    }
    self.print(("  " + $.fmt($.attr(cmd, "raw")) + ": " + $.fmt(reason) + ", asking"));
    if ($.t(v.force)) {
      return replace(v, $.kw({ action: "confirm", reason: ($.fmt(v.reason) + "; " + $.fmt(reason)) }));
    }
    return Verdict("confirm", reason, $.attr(v, "risk"), v.decision_ms, v.backend, $.kw({ force: true }));
  }
  _floor_send_page() {
    const self = this;
    let table, els, $t1;
    table = self.table;
    if (((table == null) || !$.t(table.elements))) {
      return true;
    }
    els = (() => { const $r = []; for (const e of $.iter(table.elements.values())) { if (!($.isinstance(e, $.dict) && !$.t(e.get("offscreen")))) continue; $r.push(e); } return $r; })();
    if ((send_screen(els) != null)) {
      return true;
    }
    if ($.any((function* ($first) { for (const e of $.iter($first)) { yield _floor_commit_like(e); } })($.iter(els)))) {
      return true;
    }
    return $.any((function* ($first) { for (const e of $.iter($first)) { if (!$.isinstance(e, $.dict)) continue; for (const k of $.iter($.tup("title", "value", "window"))) { yield WEB_CHAT_MAIL.search($.str(($.t($t1 = e.get(k)) ? $t1 : ""))); } } })($.iter(els)));
  }
  _floor_player_click(x, y) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [x, y] = $.bindKw(arguments, ["x", "y"]);
    const self = this;
    let table, els, s, left, top, w, box, inside, $t1, $t2;
    table = self.table;
    if (((table == null) || !$.t(table.elements))) {
      return false;
    }
    els = (() => { const $r = []; for (const e of $.iter(table.elements.values())) { if (!($.isinstance(e, $.dict) && !$.t(e.get("offscreen")))) continue; $r.push(e); } return $r; })();
    if (!$.any((function* ($first) { for (const e of $.iter($first)) { yield ($.eq(element_role(e), "button") && $.any((function* ($first) { for (const n of $.iter($first)) { yield FLOOR_PLAY.match(n); } })($.iter(element_names(e))))); } })($.iter(els)))) {
      return false;
    }
    for (s of $.iter(els)) {
      if ((!$.eq(element_role(s), "slider") || !$.any((function* ($first) { for (const n of $.iter($first)) { yield FLOOR_SEEK.search(n); } })($.iter(element_names(s)))))) {
        continue;
      }
      [left, top, w] = $.unpack($.tup($.float(s.get("x", 0)), $.float(s.get("y", 0)), $.float(s.get("w", 0))), 3);
      if ($.le(w, 0)) {
        continue;
      }
      box = $.tup(left, $.sub(top, $.truediv($.mul(w, 9), 16)), $.add(left, w), top);
      if (!(($.le($.getitem(box, 0), x) && $.le(x, $.getitem(box, 2))) && ($.le($.getitem(box, 1), y) && $.le(y, $.getitem(box, 3))))) {
        continue;
      }
      inside = (() => { const $r = []; for (const e of $.iter(els)) { if (!((e !== s) && ($.le($.getitem(box, 0), ($t1 = $.add($.float(e.get("x", 0)), $.truediv($.float(e.get("w", 0)), 2)))) && $.le($t1, $.getitem(box, 2))) && ($.le($.getitem(box, 1), ($t2 = $.add($.float(e.get("y", 0)), $.truediv($.float(e.get("h", 0)), 2)))) && $.le($t2, $.getitem(box, 3))))) continue; $r.push(e); } return $r; })();
      if (((send_screen(inside) == null) && !$.any((function* ($first) { for (const e of $.iter($first)) { yield _floor_commit_like(e); } })($.iter(inside))))) {
        return true;
      }
    }
    return false;
  }
  _floor_w2_asks(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let task, apps, $t1, $t2, $t3, $t4;
    if ((!$.eq($.getattr(self.gate, "profile", ""), GATE_FLOOR) || !$.in_(cmd.verb, $.tup("click", "double")) || !$.in_("x", cmd.args))) {
      return false;
    }
    task = ($.t($t1 = $.getattr(self, "task", "")) ? $t1 : "");
    if (($.t(PAY_TASK.search(task)) || $.t(COMMIT_TASK.search(task)) || $.t(SEND_TASK.search(task)))) {
      return false;
    }
    if (!($.t($.getattr(self.gate, "typed_in_task", false)) || $.bool($m.strip(self._typed_since_click)))) {
      return false;
    }
    apps = $.tup(self.notes_app(), self.frontmost_app(), self._opened);
    if ($.any((function* ($first) { for (const a of $.iter($first)) { yield ($.t($t2 = $.isinstance(a, $.str)) ? CHAT_APPS.search(a) : $t2); } })($.iter(apps)))) {
      return false;
    }
    if (!$.any((function* ($first) { for (const a of $.iter($first)) { yield ($.t($t3 = $.isinstance(a, $.str)) ? is_browser(a) : $t3); } })($.iter(apps)))) {
      return false;
    }
    return ($.t($t4 = self._floor_send_page()) ? !$.t(self._floor_player_click($.getitem(cmd.args, "x"), $.getitem(cmd.args, "y"))) : $t4);
  }
  _blind_commit_verdict(cmd, v) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, v] = $.bindKw(arguments, ["cmd", "v"]);
    const self = this;
    let table, named, task, pays, typed_here, apps, commit, allowed, reason, chat, browser, late_ok, point_ok, in_app, $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8, $t9;
    if ((!$.eq(v.action, "allow") || !$.in_(cmd.verb, $.tup("click", "double")) || !$.in_("x", cmd.args))) {
      return v;
    }
    table = self.table;
    named = ((table != null) && $.bool(table.elements));
    if (($.t(named) && (self._hit($.getitem(cmd.args, "x"), $.getitem(cmd.args, "y")) != null))) {
      return v;
    }
    task = ($.t($t1 = $.getattr(self, "task", "")) ? $t1 : "");
    pays = $.bool(PAY_TASK.search(task));
    if (!$.t(pays)) {
      typed_here = ($.t($t2 = $.getattr(self.gate, "typed_in_task", false)) ? $t2 : $.bool($m.strip(self._typed_since_click)));
      apps = $.tup(self.notes_app(), self.frontmost_app(), self._opened);
      commit = ($.t(typed_here) ? null : self._task_commit(task, apps));
      allowed = $.getattr(self, "_commits_allowed", $.setOf_());
      if (((commit != null) && !$.in_(commit, allowed))) {
        if (($.getattr(self.gate, "confirmations", true) === false)) {
          return v;
        }
        allowed.add(commit);
        self._commits_allowed = allowed;
        reason = ($.fmt(TASK_COMMIT_ASK) + $.fmt(commit) + ". Allow Freefall to do it?");
        self.print(("  " + $.fmt($.attr(cmd, "raw")) + ": no element table, asking about the task: " + $.fmt(reason)));
        return Verdict("confirm", reason, $.attr(v, "risk"), v.decision_ms, v.backend);
      }
      chat = $.any((function* ($first) { for (const a of $.iter($first)) { yield ($.t($t3 = $.isinstance(a, $.str)) ? CHAT_APPS.search(a) : $t3); } })($.iter(apps)));
      browser = $.any((function* ($first) { for (const a of $.iter($first)) { yield ($.t($t4 = $.isinstance(a, $.str)) ? is_browser(a) : $t4); } })($.iter(apps)));
      if (($.t(browser) && !$.t(chat) && $.eq($.getattr(self.gate, "profile", ""), GATE_FLOOR))) {
        late_ok = self._floor_late_ok(cmd);
        point_ok = ($.t($t5 = $.in_($.id(cmd), self._floor_point_ok)) ? $t5 : late_ok);
        self._floor_point_ok.discard($.id(cmd));
        browser = ($.t($t8 = $.bool(SEND_TASK.search(task))) ? $t8 : ($.t($t7 = self._floor_send_page()) ? ($.t($t6 = !$.t(self._floor_player_click($.getitem(cmd.args, "x"), $.getitem(cmd.args, "y")))) ? !$.t(point_ok) : $t6) : $t7));
      }
      in_app = ($.t($t9 = chat) ? $t9 : browser);
      if (!($.t(typed_here) && ($.t(COMMIT_TASK.search(task)) || $.t(in_app)))) {
        return v;
      }
    }
    if ((!$.t(pays) && ($.getattr(self.gate, "confirmations", true) === false))) {
      return v;
    }
    reason = ($.t(named) ? "no table element at this point: this click may press Send, Submit or Pay" : "no element table: this click may press Send, Submit or Pay");
    self.print(("  " + $.fmt($.attr(cmd, "raw")) + ": " + $.fmt(reason) + ", asking"));
    return Verdict("confirm", reason, $.attr(v, "risk"), v.decision_ms, v.backend, $.kw({ force: pays }));
  }
  static _task_commit(task, apps) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, apps] = $.bindKw(arguments, ["task", "apps"]);
    let words, kind, $t1;
    if ($.t(COMMIT_TASK.search(task))) {
      for ([words, kind] of $.iter(COMMIT_KINDS)) {
        if ($.t(words.search(task))) {
          return kind;
        }
      }
      return ($.t(NAMES_SEND.search(task)) ? "send a message" : null);
    }
    if (($.t(NAMES_SEND.search(task)) && $.any((function* ($first) { for (const a of $.iter($first)) { yield ($.t($t1 = $.isinstance(a, $.str)) ? MAIL_APPS.search(a) : $t1); } })($.iter(apps))))) {
      return "send a message";
    }
    return null;
  }
  static _resends(verdict) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [verdict] = $.bindKw(arguments, ["verdict"]);
    return $.in_("sends again: ", verdict.reason);
  }
  _draw_only_done() {
    const self = this;
    let task, $t1;
    if (($.t(self.cfg.guide) || $.t(self.cfg.dry_run) || !$.t(self._drew) || $.t(self._ran_action))) {
      return false;
    }
    task = ($.t($t1 = $.getattr(self, "task", "")) ? $t1 : "");
    if ($.t(show_task(task))) {
      return false;
    }
    if (($.t(self._draw_refused) && $.t(self._answered))) {
      return false;
    }
    return !($.t(self._spoke) && $.t(QUESTION_TASK.search(task)));
  }
  _drawing_answers() {
    const self = this;
    let acts, task, $t1, $t2, $t3, $t4, $t5;
    acts = self._turn_actions;
    if (($.t(self.cfg.guide) || !$.t(acts))) {
      return false;
    }
    if (!$.all((function* ($first) { for (const a of $.iter($first)) { yield $.in_($.getitem($m.split(a, " ", 1), 0), $.or_(draw.DRAW_VERBS, $.setOf_(draw.DRAW_ALIASES))); } })($.iter(acts)))) {
      return false;
    }
    task = ($.t($t1 = $.getattr(self, "task", "")) ? $t1 : "");
    return ($.t($t5 = show_task(task)) ? $t5 : ($.t($t3 = ($.t($t4 = self._draw_refused) ? self._answered : $t4)) ? $t3 : $.bool(($.t($t2 = self._spoke) ? QUESTION_TASK.search(task) : $t2))));
  }
  _skipped_whole_turn(result) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [result] = $.bindKw(arguments, ["result"]);
    const self = this;
    let acts;
    acts = self._turn_actions;
    if ((!$.t(acts) || !$.eq($.len(self._repeat_blocked), $.len(acts)))) {
      return false;
    }
    result.status = "stuck";
    result.error = $.slice($.add("skipped a third attempt at the same actions: ", $m.join("; ", self._repeat_blocked)), null, 300);
    if (($.t(self._turn_typed) && $.t(self._repeat_reworded))) {
      result.stuck_reason = "the same text was typed again in several turns, one of them reworded, without finishing the task, so it was not typed once more (the field may now hold it more than once). Check the field.";
    } else if ($.t(self._turn_typed)) {
      result.stuck_reason = "the same text was typed in 2 turns in a row without finishing the task, so it was not typed a third time (the field may now hold it twice). Check the field.";
    }
    self._log("repeat_stuck", $.kw({ typed: self._turn_typed, turn: self._turn_no }));
    return true;
  }
  _inspect_check() {
    const self = this;
    let n, mod, note;
    if ($.t(self.cfg.guide)) {
      return null;
    }
    if ($.t(self._turn_actions)) {
      self._inspect_streak = 0;
      return null;
    }
    if (!$.t(self._turn_inspects)) {
      return null;
    }
    self._inspect_streak = self._inspect_streak + 1;
    n = self._inspect_streak;
    if (!$.in_(n, $.tup(INSPECT_TURNS_NOTE, INSPECT_TURNS_AGAIN))) {
      return null;
    }
    mod = ($.eq(resolve_platform(self.cfg.platform), "macos") ? "cmd" : "ctrl");
    note = $m.format(INSPECT_NOTE, $.kw({ n, keys: ($.fmt(mod) + "+f") }));
    if ($.eq(n, INSPECT_TURNS_AGAIN)) {
      note = $.add($.add($m.format(INSPECT_AGAIN, $.kw({ n })), " "), note);
    }
    $m.append(self.feedback, note);
    self._log("inspect_note", $.kw({ turns: n }));
  }
  _after_repeat(changes0, result) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [changes0, result] = $.bindKw(arguments, ["changes0", "result"]);
    const self = this;
    self._inspect_check();
    if ($.t(self._repeat_check(changes0, result))) {
      self._prev_turn_lines = $.list(self._turn_lines);
      return true;
    }
    if ($.t(self._still_check(changes0, result))) {
      return true;
    }
    return self._recover_check(changes0, result);
  }
  _line_key(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let key, x, y;
    key = recover.line_key(cmd.verb, cmd.as_written, ($.eq(cmd.verb, "press") ? cmd.args.get("keys") : null));
    if (($.eq(cmd.verb, "hold") && $.eq(cmd.args.get("key"), "mouse") && (self._posted_pointer != null))) {
      [x, y] = $.unpack(self._posted_pointer, 2);
      key = ($.fmt(key) + " (pressed at " + $.fmt(x) + " " + $.fmt(y) + ")");
    }
    return key;
  }
  _unchanged_press_note() {
    const self = this;
    let table, latest, line, m, el, note, cx, cy, $t1;
    table = self.table;
    if ((table == null)) {
      return null;
    }
    latest = ((self.elements != null) ? $.attr(self.elements, "latest") : null);
    if (((self._seq_at_mutation != null) && ((latest == null) || $.le(latest.frame_seq, self._seq_at_mutation)))) {
      return null;
    }
    for (line of $.iter($.dict.fromkeys(self._turn_actions))) {
      m = re.fullmatch("press #(\\d+)", $m.strip(line));
      el = ($.t(m) ? table.get($.int(m.group(1))) : null);
      if ((el == null)) {
        continue;
      }
      if ($.in_(element_role(el), NOT_CONTROLS)) {
        note = $m.format(PRESSED_TEXT, $.kw({ line, what: element_describe(el) }));
        if (($.t(names_app("System Settings", ($.t($t1 = table.app) ? $t1 : ""))) && $.all((function* ($first) { for (const k of $.iter($first)) { yield $.isinstance(el.get(k), $.int); } })($.iter("xywh"))))) {
          [cx, cy] = $.unpack($.tup($.add($.getitem(el, "x"), $.floordiv($.getitem(el, "w"), 2)), $.add($.getitem(el, "y"), $.floordiv($.getitem(el, "h"), 2))), 2);
          if ($.eq(self.space, NORM1000)) {
            cx = $.round($.truediv($.mul(cx, 1000), $.max(1, table.width)));
            cy = $.round($.truediv($.mul(cy, 1000), $.max(1, table.height)));
          }
          note = $.iadd(note, $.add(" ", $m.format(SETTINGS_TEXT_ROW_CLICK, $.kw({ x: cx, y: cy }))));
        }
      } else {
        note = $m.format(PRESS_NO_CHANGE, $.kw({ n: m.group(1), what: element_describe(el) }));
      }
      if (!$.in_(note, self.feedback)) {
        $m.append(self.feedback, note);
      }
    }
  }
  _popup_no_menu_note() {
    const self = this;
    let table, line, m, el, value;
    table = self.table;
    if (((table == null) || $.any((function* ($first) { for (const el of $.iter($first)) { yield $.eq(el.get("layer"), "menu"); } })($.iter(table.elements.values()))))) {
      return null;
    }
    for (line of $.iter($.dict.fromkeys(self._turn_actions))) {
      m = re.fullmatch("press #(\\d+)", $m.strip(line));
      el = ($.t(m) ? table.get($.int(m.group(1))) : null);
      value = ((el != null) ? el.get("value") : null);
      if (((el == null) || !$.in_(element_role(el), POPUP_ROLES) || !$.isinstance(value, $.str) || !$.t($m.strip(value)))) {
        continue;
      }
      if ($.in_(line, self._popup_told)) {
        continue;
      }
      self._popup_told.add(line);
      $m.append(self.feedback, $m.format(POPUP_NO_MENU, $.kw({ n: m.group(1), what: element_describe(el), value: $.slice($m.strip(value), null, 60) })));
    }
  }
  _recover_check(changes0, result) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [changes0, result] = $.bindKw(arguments, ["changes0", "result"]);
    const self = this;
    let took_over, changed, verbs, outcome, verdict, $t1, $t2, $t3, $t4;
    if (($.t(self.cfg.guide) || $.t(self.cfg.dry_run))) {
      return false;
    }
    took_over = ($.t($t1 = self.interrupted.is_set()) ? $.any((function* ($first) { for (const r of $.iter($first)) { yield $m.startswith(r, "user"); } })($.iter(self._interrupted_reasons()))) : $t1);
    changed = ($.t($t4 = took_over) ? $t4 : ($.t($t3 = (changes0 == null)) ? $t3 : ($.t($t2 = $.gt($.getattr(self.ring, "changes", changes0), changes0)) ? $t2 : self._table_moved())));
    verbs = (() => { const $r = $.setOf(); for (const [_, v] of $.iter(self._turn_keys)) { $r.add(v); } return $r; })();
    if (($.t(changed) && !$.t(took_over) && $.eq(verbs, $.setOf("el_press")) && (self._table0 != null) && !$.t(self._table_moved()))) {
      self._unchanged_press_note();
    } else if ((!$.t(changed) && $.eq(verbs, $.setOf("el_press")))) {
      self._popup_no_menu_note();
    }
    outcome = recover.TurnOutcome($.kw({ acts: (() => { const $r = []; for (const [k, _] of $.iter(self._turn_keys)) { $r.push(k); } return $r; })(), verbs: (() => { const $r = []; for (const [_, v] of $.iter(self._turn_keys)) { $r.push(v); } return $r; })(), changed, not_run: $.setOf_(self._turn_not_run), refused: $.dict(self._turn_refused), skipped_here: self._turn_recover_skips, front: self.frontmost_app() }));
    verdict = self._recover.end_turn(outcome);
    if ($.t(verdict.feedback)) {
      $m.extend(self.feedback, verdict.feedback);
      self._log("recover", $.kw({ turn: self._turn_no, told: $.len(verdict.feedback), dead: $.len(self._recover.dead) }));
    }
    if ((verdict.stuck == null)) {
      return false;
    }
    result.status = "stuck";
    result.error = $.add(($.fmt(recover.STUCK) + ": "), $.slice($m.join("; ", $.sorted(self._recover.dead)), null, 240));
    result.stuck_reason = "the same lines kept being written after they changed nothing and were skipped, so the task stopped. Check the screen, then ask again in other words.";
    self._log("recover_stuck", $.kw({ turn: self._turn_no }));
    return true;
  }
  _still_check(changes0, result) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [changes0, result] = $.bindKw(arguments, ["changes0", "result"]);
    const self = this;
    let lines, prev, took_over, verbs, said_again, what, $t1;
    [lines, prev] = $.unpack($.tup($.list(self._turn_lines), self._prev_turn_lines), 2);
    self._prev_turn_lines = lines;
    if ($.t(self.cfg.guide)) {
      return false;
    }
    took_over = ($.t($t1 = self.interrupted.is_set()) ? $.any((function* ($first) { for (const r of $.iter($first)) { yield $m.startswith(r, "user"); } })($.iter(self._interrupted_reasons()))) : $t1);
    if (($.t(took_over) || (changes0 == null) || $.gt($.getattr(self.ring, "changes", changes0), changes0) || $.t(self._table_moved()))) {
      self._still_streak = 0;
      return false;
    }
    verbs = (() => { const $r = []; for (const v of $.iter(self._turn_action_verbs)) { if (!!$.in_(v, draw.ALL_DRAW_VERBS)) continue; $r.push(v); } return $r; })();
    if (($.t(verbs) && $.t(self.cfg.dry_run))) {
      return false;
    }
    if ($.any((function* ($first) { for (const v of $.iter($first)) { yield !$.in_(v, STILL_VERBS); } })($.iter(verbs)))) {
      self._still_streak = 0;
      return false;
    }
    said_again = (!$.t(self._turn_actions) && $.in_("say", self._turn_verbs) && $.eq(lines, prev) && $.lt(self._turn_wait_ms, STILL_SAY_WAIT_MS));
    if (!($.t(verbs) || $.t(said_again))) {
      return false;
    }
    self._still_streak = self._still_streak + 1;
    if ($.ge(self._still_streak, STILL_TURNS_LIMIT)) {
      result.status = "stuck";
      what = ($.t(self._turn_actions) ? $m.join("; ", self._turn_actions) : "the same say line again");
      result.error = $.slice(($.fmt(self._still_streak) + " " + $.fmt(STILL_STUCK) + ": " + $.fmt(what)), null, 300);
      result.stuck_reason = ("the last " + $.fmt(self._still_streak) + " turns changed nothing on screen, so the task stopped instead of trying more of the same. Check the screen, then ask again in other words.");
      if ((self._done_summary != null)) {
        result.claim = self._done_summary;
        result.stuck_reason = $.slice(($.fmt(result.stuck_reason) + " The done it wrote was not accepted."), null, 280);
      }
      self._log("still_stuck", $.kw({ turns: self._still_streak, turn: self._turn_no }));
      return true;
    }
    if ($.eq(self._still_streak, $.sub(STILL_TURNS_LIMIT, 1))) {
      $m.append(self.feedback, ("Your last " + $.fmt(self._still_streak) + " turns changed nothing on screen. Do something that changes the screen, write done if the task is already finished, or say what is blocking you. One more turn that changes nothing ends the task as stuck."));
    }
    return false;
  }
  _table_now() {
    const self = this;
    let t;
    t = $.getattr(self.elements, "latest", null);
    return ($.isinstance($.getattr(t, "elements", null), $.dict) ? $.dict(t.elements) : null);
  }
  _table_moved() {
    const self = this;
    return !$.eq(self._table0, self._table_now());
  }
  _repeat_check(changes0, result) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [changes0, result] = $.bindKw(arguments, ["changes0", "result"]);
    const self = this;
    let acts, what, moved, done, drawn_only, launched, counted, $t1, $t2, $t3, $t4, $t5, $t6;
    acts = self._turn_actions;
    self._retyped = false;
    if (!$.t(acts)) {
      if (($.t(self._refused_turn) && !$.t(self.cfg.guide))) {
        self._refused_streak = self._refused_streak + 1;
        if ($.ge(self._refused_streak, REFUSED_TURNS_LIMIT)) {
          result.status = "stuck";
          result.error = ($.fmt(REFUSED_STUCK) + " in " + $.fmt(self._refused_streak) + " turns in a row, so nothing ran");
          return true;
        }
      }
      return false;
    }
    self._refused_streak = 0;
    if ($.eq(self._open_again_skips, $.len(acts))) {
      self._open_again_streak = self._open_again_streak + 1;
      if ($.ge(self._open_again_streak, 2)) {
        what = ($.t(self._front_open_skips) ? "the app was already in front" : "the page was already open");
        result.status = "stuck";
        result.error = $.slice($.add(($.fmt(what) + ", and opening it again was skipped in 2 turns in a row: "), $m.join("; ", acts)), null, 300);
        result.stuck_reason = ($.fmt(what) + ", and the model kept asking to open it again instead of finishing.");
        return true;
      }
      return false;
    }
    self._open_again_streak = 0;
    moved = ((changes0 != null) && $.gt($.getattr(self.ring, "changes", changes0), changes0));
    if (($.t(acts) && $.eq(acts, self._prev_actions) && (self._opened != null) && $.all((function* ($first) { for (const a of $.iter($first)) { yield $m.startswith($m.lower($m.strip(a)), "open "); } })($.iter(acts))))) {
      moved = false;
    }
    done = (self._done_summary != null);
    drawn_only = $.all((function* ($first) { for (const a of $.iter($first)) { yield $.in_($.getitem($m.split(a, " ", 1), 0), $.or_(draw.DRAW_VERBS, $.setOf_(draw.DRAW_ALIASES))); } })($.iter(acts)));
    self._retyped = self._repeats_typing();
    launched = self._turn_launches;
    counted = ($.t($t6 = $.eq(acts, self._prev_actions)) ? ($.t($t5 = !$.t(moved)) ? $t5 : ($.t($t3 = ($.t($t4 = self._prev_done) ? done : $t4)) ? $t3 : ($.t($t2 = drawn_only) ? $t2 : ($.t($t1 = self._retyped) ? $t1 : launched)))) : $t6);
    if ($.t(counted)) {
      self._repeat_streak = self._repeat_streak + 1;
    } else if (($.t(self._repeat_blocked) && $.t(self._turn_typed) && !$.t(self._turn_submits) && $.t(self._same_text_typed()))) {
      self._repeat_reworded = true;
    } else {
      self._repeat_streak = 0;
      self._repeat_reworded = false;
    }
    self._prev_actions = $.list(acts);
    self._prev_typed_texts = $.list(self._turn_typed_texts);
    self._prev_done = done;
    if ($.t(self._skipped_whole_turn(result))) {
      return true;
    }
    if (($.t(counted) && $.eq(self._repeat_streak, 1))) {
      $m.append(self.feedback, $.add($.add("You wrote exactly the same actions as last turn: ", $m.join("; ", acts)), ". They did not finish the task. Do something different, or say what is blocking you. The same actions again will be skipped."));
    }
    return false;
  }
  *_replan_watch(request_t) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [request_t] = $.bindKw(arguments, ["request_t"]);
    const self = this;
    let checked_seq, base, front0, wins0, f, front_moved, wins, rect, known, plan, text, app, answers, p, $t1;
    checked_seq = 0;
    base = self.ring.newest();
    front0 = self.frontmost_app();
    wins0 = ((base != null) ? (yield* self.target_windows(base)) : null);
    while (true) {
      yield* asyncio.sleep(0.1);
      f = self.ring.newest();
      if (((f == null) || !$.t(f.changed) || $.le(f.t, request_t) || $.le(f.seq, checked_seq))) {
        continue;
      }
      if (((self._last_dispatch_t != null) && $.lt($.sub(f.t, self._last_dispatch_t), 1.0))) {
        continue;
      }
      checked_seq = f.seq;
      if ($.t(self._small_change(f, base))) {
        continue;
      }
      front_moved = (!$.t(self.cfg.background) && !$.eq(self.frontmost_app(), front0));
      if ((!$.t(front_moved) && (wins0 != null))) {
        wins = (yield* self.target_windows(f));
        if (($.t(self._named_waiting) && (wins != null) && $.eq($.sorted(wins), $.sorted(wins0)))) {
          self._log("replan_skipped", $.kw({ frame_seq: f.seq, why: "a named press waits for the screen to change" }));
          continue;
        }
        if (((wins != null) && $.eq($.sorted(wins), $.sorted(wins0)) && $.t(self._outside_target(f, base, wins)))) {
          self._log("replan_skipped", $.kw({ frame_seq: f.seq, why: "outside the target app's windows" }));
          continue;
        }
      }
      rect = f.meta.get("changed_rect");
      if (!($.isinstance(rect, $.list) && $.eq($.len(rect), 4) && $.all((function* ($first) { for (const v of $.iter($first)) { yield $.isinstance(v, $.tup($.int, $.float)); } })($.iter(rect))))) {
        rect = null;
      }
      known = ($.t($t1 = (rect != null)) ? self._already_changing(rect) : $t1);
      if (($.t(known) && $.t((yield* self._same_elements(f, base))))) {
        self.replans_skipped = self.replans_skipped + 1;
        self._log("replan_skipped", $.kw({ frame_seq: f.seq, why: "same elements, area already changing" }));
        continue;
      }
      plan = self._plan_so_far();
      text = ("Task: " + $.fmt(self.task) + "\nPlan so far: " + $.fmt(plan));
      app = self.notes_app();
      if (($.t(app) && !$.t(front_moved))) {
        text = $.iadd(text, ("\nThe task works in \"" + $.fmt(app) + "\". Only a change in its windows can make the plan stale; ignore notifications, the menu bar and the clock; a dialog, alert or permission prompt over this app still counts."));
      }
      answers = (yield* self._decide([dq.needs_replan()], $.kw({ text, images: [f] })));
      p = ($.t(answers) ? $.getitem(answers, 0).probability : null);
      if (((p != null) && $.ge(p, 0.6))) {
        self.print(("needs_replan p=" + $.fmt(p, ".2f") + ": stopping this turn"));
        $m.append(self.feedback, "The screen changed unexpectedly; re-plan from the new screenshot.");
        self.interrupt("needs_replan");
        return null;
      }
      if (((p != null) && ($.le(0, p) && $.le(p, 1)) && (rect != null) && !$.t(known))) {
        self._changing_areas = $.slice($.add(self._changing_areas, [$.list(rect)]), -16);
      }
    }
  }
  *target_windows(frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame] = $.bindKw(arguments, ["frame"]);
    const self = this;
    return null;
  }
  *read_controls() {
    const self = this;
    return null;
  }
  static _outside_target(f, base, wins) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [f, base, wins] = $.bindKw(arguments, ["f", "base", "wins"]);
    let rect, x, y, w, h;
    if (!$.t(wins)) {
      return false;
    }
    if (((base != null) && (!$.eq(f.meta.get("windows"), base.meta.get("windows")) || !$.eq($.tup(f.width, f.height), $.tup(base.width, base.height))))) {
      return false;
    }
    rect = f.meta.get("changed_rect");
    if (!($.isinstance(rect, $.list) && $.eq($.len(rect), 4) && $.all((function* ($first) { for (const v of $.iter($first)) { yield ($.type(v) === $.int); } })($.iter(rect))))) {
      return false;
    }
    [x, y, w, h] = $.unpack(rect, 4);
    return !$.any((function* ($first) { for (const [wx, wy, ww, wh] of $.iter($first)) { yield ($.lt(x, $.add(wx, ww)) && $.lt(wx, $.add(x, w)) && $.lt(y, $.add(wy, wh)) && $.lt(wy, $.add(y, h))); } })($.iter(wins)));
  }
  _already_changing(rect, margin) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rect, margin] = $.bindKw(arguments, ["rect", "margin"]);
    if (margin === undefined) margin = 8;
    const self = this;
    let x, y, w, h;
    [x, y, w, h] = $.unpack(rect, 4);
    return $.any((function* ($first) { for (const [ax, ay, aw, ah] of $.iter($first)) { yield ($.ge(x, $.sub(ax, margin)) && $.ge(y, $.sub(ay, margin)) && $.le($.add(x, w), $.add($.add(ax, aw), margin)) && $.le($.add(y, h), $.add($.add(ay, ah), margin))); } })($.iter(self._changing_areas)));
  }
  *_same_elements(f, base) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [f, base] = $.bindKw(arguments, ["f", "base"]);
    const self = this;
    let planned, now;
    planned = self.table;
    if (((planned == null) || (self.elements == null) || (base == null))) {
      return false;
    }
    if ((!$.eq(f.meta.get("windows"), base.meta.get("windows")) || !$.eq($.tup(f.width, f.height), $.tup(base.width, base.height)))) {
      return false;
    }
    now = (yield* self.elements.wait_for(f.seq, f.width, f.height, $.kw({ timeout: 0.2 })));
    if (((now == null) || $.lt(now.frame_seq, f.seq))) {
      return false;
    }
    return ((now === planned) || $.eq(now.table, planned.table) || $.eq(now.elements, planned.elements));
  }
  _small_change(f, base) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [f, base] = $.bindKw(arguments, ["f", "base"]);
    if (base === undefined) base = null;
    const self = this;
    let rect;
    if (((base != null) && (!$.eq(f.meta.get("windows"), base.meta.get("windows")) || !$.eq($.tup(f.width, f.height), $.tup(base.width, base.height))))) {
      return false;
    }
    rect = f.meta.get("changed_rect");
    if (!$.isinstance(rect, $.list)) {
      return false;
    }
    if (!$.t(rect)) {
      return true;
    }
    if (!$.eq($.len(rect), 4)) {
      return false;
    }
    return $.lt($.mul($.getitem(rect, 2), $.getitem(rect, 3)), $.mul($.mul(self.cfg.replan_min_area, f.width), f.height));
  }
  _act_or_wait(judge) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [judge] = $.bindKw(arguments, ["judge"]);
    if (judge === undefined) judge = null;
    const self = this;
    let table, $t1;
    table = function table(frame) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame] = $.bindKw(arguments, ["frame"]);
      return ((self.elements != null) ? self.elements.for_frame(frame.width, frame.height) : null);
    };
    return settle.ActOrWait(self.ring, ($.t($t1 = judge) ? $t1 : self.wait_judge), self.clock, $.kw({ stopped: (() => self.killswitch.stopped), table, other_acting: self.other_acting }));
  }
  _note_wait(kind, step) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [kind, step] = $.bindKw(arguments, ["kind", "step"]);
    const self = this;
    self.last_wait = step;
    self._log("act_or_wait", $.kw({ step: kind, judge: self.wait_judge.name, waited_ms: $.round($.mul(step.waited_s, 1000)), reason: step.reason, waits: $.slice($.attr(step, "waits"), null, 8), asks: step.asks }));
  }
  *_wait_line(cmd, frame, verdict) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, frame, verdict] = $.bindKw(arguments, ["cmd", "frame", "verdict"]);
    const self = this;
    let res, cap, now, last, since, client_t, step;
    if (!$.t(settle.may_end_early(self._lines_after()))) {
      return (yield* self.executor.execute(_flagged(cmd, verdict, self._expect_focus.get($.id(cmd)), $.kw({ task: self.task })), frame));
    }
    res = (yield* self.executor.execute(_flagged(Command("wait", $.dictOf(["ms", 0]), "wait 0", $.attr(cmd, "index")), verdict), frame));
    res.command = cmd;
    if ($.t(res.error)) {
      return res;
    }
    cap = $.truediv($.getitem(cmd.args, "ms"), 1000);
    now = self.clock.now();
    last = self._last_dispatch_t;
    since = (((last != null) && $.ge(last, self._step_start_t)) ? last : now);
    client_t = (!$.eq(since, now) ? self._last_dispatch_client_t : null);
    step = (yield* self._act_or_wait().wait(since, $.kw({ client_t, ...$.obj(settle.wait_line_rule(cap)) })));
    self._note_wait("wait_line", step);
    if ($.eq(step.reason, "stopped")) {
      res.error = "stopped by kill switch";
    }
    res.posted_t = self.clock.now();
    return res;
  }
  *_readback_settle_pause(until) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [until] = $.bindKw(arguments, ["until"]);
    const self = this;
    let t0;
    t0 = time.monotonic();
    while (($.lt(self.clock.now(), until) && $.lt($.sub(time.monotonic(), t0), settle.QUIET_S) && !$.t(self._stopping()))) {
      yield* asyncio.sleep(0.02);
    }
  }
  *_settle() {
    const self = this;
    let no_change, rule, rb_end, step, changed, moved, cmd, held, why, finder_rename, $t1;
    no_change = false;
    if ((!$.t(self.cfg.dry_run) && (self._last_dispatch_t != null))) {
      rule = settle.settle_rule(self.cfg.app_response_timeout_s);
      [rb_end, self._readback_end_t] = $.unpack($.tup($.getattr(self, "_readback_end_t", null), null), 2);
      if (((rb_end != null) && $.ge(rb_end, self._last_dispatch_t))) {
        rule = $.dictOf(...$.pairs(rule), ["trust_first", false]);
        yield* self._readback_settle_pause($.add(rb_end, settle.QUIET_S));
      }
      step = (yield* self._act_or_wait().wait(self._last_dispatch_t, $.kw({ client_t: self._last_dispatch_client_t, ...$.obj(rule) })));
      self._note_wait("settle", step);
      changed = step.changed;
      if ((changed != null)) {
        yield* self._hold_unlisted_click();
        yield* self._hold_until_after_ack();
      }
      moved = self._moved_since_mutation(self._last_posted_client_t);
      if (((self._last_mutating_cmd != null) && ((changed != null) || $.t(moved)))) {
        self._no_effect = null;
        self._no_effect_refusals = 0;
      }
      if (((changed == null) && !$.t(moved) && (self._last_mutating_cmd != null) && $.t(self._frames_held_now()))) {
        cmd = self._last_mutating_cmd;
        held = ($.t(self.frames_held) ? self.frames_held() : null);
        why = ($.t(held) ? (" (" + $.fmt($.getitem(held, 0)) + ")") : "");
        $m.append(self.feedback, ("The app stopped sending the screen after " + $.fmt(cmd.as_written) + $.fmt(why) + ", so its effect is not known. Check the new picture before doing it again."));
      } else if (((changed == null) && !$.t(moved) && (self._last_mutating_cmd != null) && !$.t((yield* self._table_shows_effect())))) {
        cmd = self._last_mutating_cmd;
        finder_rename = ((done_proof._NAME_TASK.search($.str(($.t($t1 = $.getattr(self, "task", "")) ? $t1 : ""))) != null) && $.in_(FINDER_BUNDLE_ID, $.tup(self.last_front_bundle(), $.getattr(self, "_plan_app", null))));
        if (($.eq(cmd.verb, "press") && $.in_("return", cmd.args.get("keys", [])))) {
          no_change = true;
          $m.append(self.feedback, $.add(("No visible screen change after " + $.fmt(cmd.as_written) + ". "), ($.t(finder_rename) ? FINDER_RETURN_NO_FIELD : "In web browsers or background mode, Return may not submit the form: try clicking the Search or Submit button or focusing the field first.")));
        } else if ($.in_(cmd.verb, $.tup("click", "double", "el_press"))) {
          no_change = true;
          $m.append(self.feedback, $.add(("No visible screen change after " + $.fmt(cmd.as_written) + ". Verify the target position or try a different control."), (($.t(finder_rename) && !$.eq(cmd.verb, "double")) ? FINDER_PRESS_SELECTS_ONLY : "")));
        } else if (($.in_(cmd.verb, $.tup("type", "el_type")) && !$.t(self._mutation_secure) && $.t(self._frames_since_unchanged()))) {
          no_change = true;
          $m.append(self.feedback, ("No visible screen change after " + $.fmt(cmd.verb) + ": the text did not appear anywhere on screen, so it may not have reached a text field. Click the field first (or use type #N), then type again."));
        }
        if ($.t(no_change)) {
          self._no_effect = ($.in_("text", cmd.args) ? ($.fmt(cmd.verb) + " [redacted]") : cmd.as_written);
          self._no_effect_changes = $.getattr(self.ring, "changes", null);
        }
      }
      self._last_mutating_cmd = null;
    }
    return no_change;
  }
  *_hold_until_after_ack() {
    const self = this;
    let t_ack, newest, t0, later;
    t_ack = self._last_dispatch_t;
    newest = self.ring.newest();
    if (((t_ack == null) || (newest == null) || $.ge(newest.t, t_ack) || !$.t(self._frames_streaming(newest)))) {
      return null;
    }
    t0 = self.clock.now();
    later = (yield* self.ring.wait_for(((f) => $.ge(f.t, t_ack)), AFTER_ACK_FRAME_S));
    self._log("settle_after_ack", $.kw({ found: (later != null), ms: $.round($.mul($.sub(self.clock.now(), t0), 1000)) }));
  }
  *_hold_unlisted_click() {
    const self = this;
    let cmd, frame, has_source, t, left;
    cmd = self._last_mutating_cmd;
    if (((cmd == null) || !$.in_(cmd.verb, $.tup("click", "double")) || (self._last_dispatch_t == null))) {
      return null;
    }
    frame = self.ring.newest();
    has_source = ((frame != null) && (self.elements != null));
    t = ($.t(has_source) ? self.elements.for_frame(frame.width, frame.height) : null);
    if (((t == null) || $.t(t.elements) || $.t(t.truncated))) {
      return null;
    }
    left = $.sub($.add(self._last_dispatch_t, UNLISTED_CLICK_HOLD_S), self.clock.now());
    if ($.gt(left, 0)) {
      yield* asyncio.sleep(left);
      self._log("unlisted_click_hold", $.kw({ ms: $.round($.mul(left, 1000)) }));
    }
  }
  _table_key() {
    const self = this;
    let t;
    t = $.getattr(self.elements, "latest", null);
    if (!$.isinstance($.getattr(t, "elements", null), $.dict)) {
      return null;
    }
    return $.tup(t.table, t.width, t.height, $.dict(t.elements));
  }
  *_table_shows_effect() {
    const self = this;
    let frame, posted_t, client_t, wait_next, t, before, after, $t1;
    if ((!$.t(self.cfg.verify_done) || (self._table_at_mutation == null) || (self._seq_at_mutation == null))) {
      return false;
    }
    frame = self.ring.newest();
    if (((frame == null) || $.le(frame.seq, self._seq_at_mutation))) {
      return false;
    }
    [posted_t, client_t] = $.unpack($.tup(($.t($t1 = self._last_dispatch_t) ? $t1 : 0.0), self._last_posted_client_t), 2);
    wait_next = $.getattr(self.ring, "wait_next_after", null);
    if ((wait_next != null)) {
      frame = (yield* wait_next(self._seq_at_mutation, posted_t, 0, client_t, $.kw({ accepted: frame })));
      if ((frame == null)) {
        return false;
      }
    } else if (!$.t(shows_after(frame, posted_t, client_t))) {
      return false;
    }
    t = ((self.elements != null) ? self.elements.for_frame(frame.width, frame.height) : null);
    if (((t == null) || $.t($.getattr(t, "truncated", false)) || $.lt(t.frame_seq, frame.seq))) {
      return false;
    }
    if ($.eq(self._table_key(), self._table_at_mutation)) {
      return false;
    }
    [before, after] = $.unpack($.tup($.getitem(self._table_at_mutation, 3), $.dict(t.elements)), 2);
    return table_change_backs(self._last_mutating_cmd, before, after);
  }
  _frames_since_unchanged() {
    const self = this;
    let seq0, after, $t1, $t2;
    seq0 = self._seq_at_mutation;
    if ((seq0 == null)) {
      return false;
    }
    after = (() => { const $r = []; for (const f of $.iter(self.ring.latest(16))) { if (!($.gt(f.seq, seq0) && $.t(shows_after(f, ($.t($t1 = self._last_dispatch_t) ? $t1 : 0.0), self._last_posted_client_t)))) continue; $r.push(f); } return $r; })();
    return ($.bool(after) && !$.any((function* ($first) { for (const f of $.iter($first)) { yield ($.t($t2 = f.changed) ? $t2 : $.gt(f.diff, 0)); } })($.iter(after))));
  }
  _unchanged_since_no_effect() {
    const self = this;
    let c0;
    if ((self._no_effect == null)) {
      return false;
    }
    c0 = self._no_effect_changes;
    if (((c0 != null) && $.gt($.getattr(self.ring, "changes", c0), c0))) {
      self._no_effect = null;
      self._no_effect_refusals = 0;
      return false;
    }
    return true;
  }
  *screen_moved() {
    const self = this;
    let changed, newest;
    if (((self._last_dispatch_t == null) || (self._seq_at_mutation == null))) {
      return null;
    }
    changed = (yield* self.ring.wait_change_after(self._last_dispatch_t, self.cfg.app_response_timeout_s, $.kw({ client_t: self._last_dispatch_client_t })));
    if (((changed != null) || $.t(self._moved_since_mutation(self._last_posted_client_t)))) {
      return true;
    }
    newest = self.ring.newest();
    return (((newest != null) && $.gt(newest.seq, self._seq_at_mutation)) ? false : null);
  }
  _moved_since_mutation(client_t) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [client_t] = $.bindKw(arguments, ["client_t"]);
    const self = this;
    let c0, changes, new$, f, cap;
    c0 = self._changes_at_mutation;
    changes = $.getattr(self.ring, "changes", 0);
    if (((c0 == null) || $.le(changes, c0))) {
      return false;
    }
    if (((client_t == null) || (self._seq_at_mutation == null))) {
      return true;
    }
    new$ = (() => { const $r = []; for (const f of $.iter(self.ring.latest($.lshift(1, 16)))) { if (!($.t(f.changed) && $.gt(f.seq, self._seq_at_mutation))) continue; $r.push(f); } return $r; })();
    if ($.lt($.len(new$), $.sub(changes, c0))) {
      return true;
    }
    for (f of $.iter(new$)) {
      cap = f.meta.get("captured");
      if ((!$.isinstance(cap, $.tup($.int, $.float)) || $.isinstance(cap, $.bool) || $.ge(cap, client_t))) {
        return true;
      }
    }
    return false;
  }
  *_app_state(frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame] = $.bindKw(arguments, ["frame"]);
    const self = this;
    let table, state;
    if ((self.elements == null)) {
      return "";
    }
    table = self.elements.for_frame(frame.width, frame.height);
    state = (($.t(table) && $.ge(table.frame_seq, frame.seq)) ? table.state_text() : "");
    return ($.t(state) ? ("\nApp state from accessibility (untrusted app text): " + $.fmt(state)) : "");
  }
  frontmost_app() {
    const self = this;
    return null;
  }
  state_hints() {
    const self = this;
    return [];
  }
  fresh_front() {
    const self = this;
    return self.frontmost_app();
  }
  clicks_keep_app() {
    const self = this;
    return false;
  }
  plan_app_now() {
    const self = this;
    return null;
  }
  last_front_bundle() {
    const self = this;
    return null;
  }
  *front_bundle() {
    const self = this;
    let front, pids, bound, bundles, $t1;
    if (((self.front_app == null) || $.t(self.cfg.app_client))) {
      return null;
    }
    try {
      front = (yield* asyncio.to_thread($.attr(self.front_app, "front_pid")));
      if ((front == null)) {
        return null;
      }
      pids = ((self._refocus_target == null) ? $.setOf(front) : $.setOf(front, self._refocus_target));
      bound = $.getattr(self, "_bound", null);
      if ((bound != null)) {
        pids.add($.getitem(bound.window, 1));
      }
      bundles = (yield* (function* () { const $r = $.setOf(); for (const pid of $.iter(pids)) { $r.add((yield* asyncio.to_thread($.attr(self.front_app, "bundle_id"), pid))); } return $r; }).call(this));
    } catch ($e1) {
      const $e = $.exc($e1);
      if ($.isinstance($e, $.Exception)) {
        return null;
      } else {
        throw $e1;
      }
    }
    return (($.eq($.len(bundles), 1) && !$.in_(null, bundles)) ? $m.pop(bundles) : null);
  }
  notes_app() {
    const self = this;
    return self.frontmost_app();
  }
  _app_check() {
    const self = this;
    let front;
    if (((self._opened == null) || $.t(self.cfg.dry_run) || $.t(self.cfg.background))) {
      return null;
    }
    front = self.frontmost_app();
    if ((!$.t(front) || $.t(same_app(self._opened, front, self._opened_kind)))) {
      return null;
    }
    return ("\"" + $.fmt(self._opened) + "\" is not in front (the frontmost app is \"" + $.fmt(front) + "\")");
  }
  _reworded_since_admit() {
    const self = this;
    let $t1, $t2;
    return ($.t($t2 = self._admit_sent_back) ? ($.t($t1 = !$.t(self._answered)) ? !$.any((function* ($first) { for (const [c, r] of $.iter($first)) { yield ($.in_(c.verb, MUTATING) && (r.error == null)); } })($.iter($.slice(self.acted, self._admit_mark)))) : $t1) : $t2);
  }
  *_early_done() {
    const self = this;
    let frame, stale, fresh, rec, turn, els, task, lines, ok, text, parts, proved, answers, k, p, threshold, after, why, need, $t1, $t2;
    if ($.t(self._frames_held_now())) {
      return null;
    }
    frame = self.ring.newest();
    if ((frame == null)) {
      return null;
    }
    stale = false;
    if (!$.t(self._shows_last_input(frame))) {
      fresh = (yield* self.ring.wait_for($.attr(self, "_shows_last_input"), done_proof.FRESH_FRAME_S));
      if (($.t(self.killswitch.stopped) || $.t(self._frames_held_now()))) {
        return null;
      }
      if ((fresh != null)) {
        frame = fresh;
      } else {
        stale = true;
      }
    }
    if ($.t(self._app_check())) {
      return 0.0;
    }
    if ((self._sent_with_typed_subject() != null)) {
      return 0.0;
    }
    [rec, turn, els, task] = $.unpack($.tup(table_proof.record_for(self), self._turn_no, self.elements, self.task), 4);
    [lines, ok] = $.unpack($.tup($.list($.attr(rec, "lines")), $.dict($.kw({ clean: table_proof.all_ran(self.confirmed), same_task: rec.same_task(task), decider_ok: !$.t(rec.decider_failed) }))), 2);
    text = ("Task: " + $.fmt(task) + "\nExpected effect: everything the task asks for is complete.");
    text = $.iadd(text, $.add(dq.lines_that_ran_text(self.confirmed), (yield* self._app_state(frame))));
    parts = done_proof.part_questions(task);
    [proved, answers] = $.unpack((yield* table_proof.race((() => self._decide($.add([dq.step_done(), ...$.spread(parts)], settle.wait_questions()), $.kw({ text, images: [frame] }))), ((els != null) ? (() => els.wait_for(frame.seq, frame.width, frame.height)) : null), ((after) => table_proof.prove(task, lines, turn, after, frame, $.kw({ ...$.obj(ok) }))), ((...$args) => { let [kw] = $.params($args, [], false, [], true); return self._log("table_proof", $.kw({ turn, ...$.obj(kw) })); }))), 2);
    table_proof.mark(self, ($.t($t1 = proved) ? !$.t(stale) : $t1));
    if (($.t(proved) && $.t(stale))) {
      self._log("early_done_skipped", $.kw({ turn, reason: "no frame after the last input" }));
      return null;
    }
    if ($.t(proved)) {
      self.print(("early done: the element table shows the task's effect (p=" + $.fmt(table_proof.PROOF_P, ".2f") + ")"));
      return table_proof.PROOF_P;
    }
    if ((!$.t(answers) || ($.getitem(answers, 0).probability == null))) {
      return null;
    }
    k = (1 + $.len(parts));
    self._early_wait = settle.wait_reason($.slice(answers, k));
    [self._early_wait_frame, self._early_answers] = $.unpack($.tup(frame, $.slice(answers, k)), 2);
    if ($.t(stale)) {
      self._log("early_done_skipped", $.kw({ turn, reason: "no frame after the last input" }));
      return null;
    }
    p = done_proof.lowest($.slice(answers, null, k));
    self.print(("early step_done p=" + $.fmt($.getitem(answers, 0).probability, ".2f") + " (" + $.fmt($.getitem(answers, 0).latency_ms, ".0f") + " ms)"));
    threshold = self.cfg.early_done_threshold;
    if (((p == null) || (threshold == null) || $.lt(p, threshold))) {
      return p;
    }
    after = ((els != null) ? els.for_frame(frame.width, frame.height) : null);
    if (((after != null) && $.lt(after.frame_seq, frame.seq))) {
      after = null;
    }
    why = done_proof.contradicts(task, lines, after, $.kw({ spoke: self._answer_said, question: $.bool(QUESTION_TASK.search(($.t($t2 = task) ? $t2 : ""))), acting_turn: $.sub(turn, 1) }));
    if ((why != null)) {
      self.print(("early done not taken: " + $.fmt(why)));
      self._log("early_done_refused", $.kw({ turn, p, reason: why }));
      return null;
    }
    if (((need = done_proof.second_frame_reason(lines, $.sub(turn, 1))) != null)) {
      p = (yield* self._second_look(frame, text, parts, p, need, turn));
    }
    return p;
  }
  _frames_streaming(frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame] = $.bindKw(arguments, ["frame"]);
    const self = this;
    let seq0;
    seq0 = $.getattr(self, "_run_seq0", null);
    return ((seq0 != null) && $.ge(frame.seq, $.add(seq0, 2)));
  }
  _done_frame_shows_input(frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame] = $.bindKw(arguments, ["frame"]);
    const self = this;
    let seq0, captured, client_t;
    seq0 = self._seq_at_mutation;
    if ((seq0 == null)) {
      return true;
    }
    if ($.le(frame.seq, seq0)) {
      return false;
    }
    captured = frame.meta.get("captured");
    client_t = self._last_posted_client_t;
    if (((client_t != null) && $.isinstance(captured, $.or_($.int, $.float)) && $.t(math.isfinite(captured)))) {
      return $.ge(captured, client_t);
    }
    return true;
  }
  _shows_last_input(frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame] = $.bindKw(arguments, ["frame"]);
    const self = this;
    let seq0, captured, client_t;
    seq0 = self._seq_at_mutation;
    if ((seq0 == null)) {
      return true;
    }
    if ($.le(frame.seq, seq0)) {
      return false;
    }
    captured = frame.meta.get("captured");
    client_t = self._last_posted_client_t;
    if (((client_t != null) && $.isinstance(captured, $.or_($.int, $.float)) && $.t(math.isfinite(captured)))) {
      return $.gt(captured, client_t);
    }
    return true;
  }
  _after_last_input(frame, timed) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame, timed] = $.bindKw(arguments, ["frame", "timed"]);
    if (timed === undefined) timed = null;
    const self = this;
    let seq0, client_t, captured;
    [seq0, client_t] = $.unpack($.tup(self._input_seq, self._input_client_t), 2);
    if (((seq0 == null) || $.t(self.cfg.dry_run))) {
      return true;
    }
    if ((timed == null)) {
      timed = $.any((function* ($first) { for (const f of $.iter($first)) { yield (_capture_time(f) != null); } })($.iter(self.ring.latest($.lshift(1, 16)))));
    }
    if (!$.t(timed)) {
      return true;
    }
    if (((frame == null) || $.le(frame.seq, seq0))) {
      return false;
    }
    if ((client_t == null)) {
      return true;
    }
    captured = _capture_time(frame);
    return ((captured != null) && $.ge(captured, client_t));
  }
  *_frame_after_input() {
    const self = this;
    let newest, fresh;
    newest = self.ring.newest();
    if ($.t(self._after_last_input(newest))) {
      return newest;
    }
    fresh = (yield* self.ring.wait_for(((f) => self._after_last_input(f, $.kw({ timed: true }))), done_proof.FRESH_FRAME_S));
    newest = self.ring.newest();
    return ($.t(self._after_last_input(newest)) ? newest : fresh);
  }
  *_second_look(frame, text, parts, p, need, turn) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame, text, parts, p, need, turn] = $.bindKw(arguments, ["frame", "text", "parts", "p", "need", "turn"]);
    const self = this;
    let later, answers, p2;
    yield* asyncio.sleep(done_proof.SECOND_FRAME_S);
    if (($.t(self.killswitch.stopped) || $.t(self._frames_held_now()))) {
      return null;
    }
    later = self.ring.newest();
    if (((later == null) || $.eq(later.seq, frame.seq))) {
      self._log("early_done_second", $.kw({ turn, reason: need, p, p2: null, same_frame: true }));
      return p;
    }
    answers = (yield* self._decide([dq.step_done(), ...$.spread(parts)], $.kw({ text, images: [later] })));
    p2 = ($.t(answers) ? done_proof.lowest(answers) : null);
    self._log("early_done_second", $.kw({ turn, reason: need, p, p2, same_frame: false }));
    if ((p2 == null)) {
      return null;
    }
    self.print(("early step_done on a second frame p=" + $.fmt(p2, ".2f") + " (" + $.fmt(need) + ")"));
    return $.min(p, p2);
  }
  _headline_check(summary) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [summary] = $.bindKw(arguments, ["summary"]);
    const self = this;
    let table, words, exc, $t1, $t2, $t3;
    if ($.t(self._turn_mutated)) {
      return null;
    }
    table = self.table;
    if (((table == null) || !$.isinstance($.getattr(table, "elements", null), $.dict))) {
      return null;
    }
    words = $m.join(" ", [...$.spread($.slice(self.said, self._turn_said_from)), ($.t($t1 = summary) ? $t1 : "")]);
    try {
      return done_proof.headline_is_page_name(($.t($t2 = self.task) ? $t2 : ""), words, $.list(table.elements.values()));
    } catch ($e3) {
      const $e = $.exc($e3);
      if ($.isinstance($e, $.Exception)) {
        exc = $e;
        self._log("done_sent_back_failed", $.kw({ error: $.type(exc).__name__ }));
        return null;
      } else {
        throw $e3;
      }
    }
  }
  *_written_done_check(...$args) {
    let [answer, play_only, early] = $.params($args, ["answer", "play_only"], false, ["early"], false);
    if (answer === undefined) answer = "";
    if (play_only === undefined) play_only = false;
    if (early === undefined) early = false;
    const self = this;
    let frame, lines, after, last, text_last, clock, end, later, left, t, rows_after, first, rows_before, stale, why, exc, $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8;
    frame = self.ring.newest();
    lines = $.list($.attr(table_proof.record_for(self), "lines"));
    if (((frame == null) || !($.t(lines) || $.t($m.strip(answer))))) {
      return null;
    }
    after = null;
    last = ($.t(lines) ? $.getitem(lines, -1) : null);
    text_last = ($.t($t2 = (last != null)) ? ($.t($t1 = last.ok) ? ($.in_(last.verb, $.tup("type", "el_type")) || $.eq((() => { const $r = $.setOf(); for (const k of $.iter($.attr(last, "keys"))) { $r.add($m.casefold(k)); } return $r; })(), $.setOf("cmd", "v"))) : $t1) : $t2);
    if (($.t(text_last) && $.t(self._turn_mutated) && !$.t(self._shows_last_input(frame)) && (self.elements != null))) {
      clock = asyncio.get_running_loop();
      end = $.add(clock.time(), done_proof.WRITTEN_DONE_FRAME_S);
      later = (yield* self.ring.wait_for($.attr(self, "_shows_last_input"), done_proof.WRITTEN_DONE_FRAME_S));
      if ((later != null)) {
        left = $.max(0.0, $.sub(end, clock.time()));
        t = (yield* self.elements.wait_for(later.seq, later.width, later.height, $.kw({ timeout: left })));
        if (((t != null) && $.ge(t.frame_seq, later.seq))) {
          [frame, after] = $.unpack($.tup(later, t), 2);
        }
      }
      self._log("done_check_frame", $.kw({ after_input: (after != null), seq: frame.seq }));
    }
    if ((after == null)) {
      after = ($.t(self.elements) ? (yield* self.elements.wait_for(frame.seq, frame.width, frame.height)) : null);
    }
    rows_after = (((after != null) && $.ge(after.frame_seq, frame.seq)) ? $.list(after.elements.values()) : null);
    first = $.next((function* ($first) { for (const r of $.iter($first)) { if (!(r.table != null)) continue; yield r.table; } })($.iter($.sorted(lines, $.kw({ key: ((r) => r.turn) })))), null);
    rows_before = ((first != null) ? $.list(first.elements.values()) : null);
    if (((rows_after != null) && $.t(table_proof.pause_proved(($.t($t3 = self.task) ? $t3 : ""), lines, rows_after)))) {
      return null;
    }
    if (((rows_after == null) && !$.t(early) && ((stale = self._table_since_last_action(frame)) != null))) {
      try {
        why = done_proof.play_state(($.t($t4 = self.task) ? $t4 : ""), $.list(stale.elements.values()));
      } catch ($e5) {
        const $e = $.exc($e5);
        if ($.isinstance($e, $.Exception)) {
          exc = $e;
          self._log("done_sent_back_failed", $.kw({ error: $.type(exc).__name__ }));
          why = null;
        } else {
          throw $e5;
        }
      }
      if ((why != null)) {
        self._log("done_check_stale_table", $.kw({ seq: stale.frame_seq, newest: frame.seq, reason: why }));
        return why;
      }
    }
    if ((!$.t(play_only) && ((why = (yield* self._typed_behind_at_done())) != null))) {
      self._log("done_check_typed_behind", $.kw({ reason: why }));
      return why;
    }
    try {
      if ($.t(play_only)) {
        return ((rows_after != null) ? done_proof.play_state(($.t($t6 = self.task) ? $t6 : ""), rows_after) : null);
      }
      return done_proof.written_done_check(($.t($t7 = self.task) ? $t7 : ""), lines, rows_after, rows_before, answer, $.kw({ early }));
    } catch ($e8) {
      const $e = $.exc($e8);
      if ($.isinstance($e, $.Exception)) {
        exc = $e;
        self._log("done_sent_back_failed", $.kw({ error: $.type(exc).__name__ }));
        return null;
      } else {
        throw $e8;
      }
    }
  }
  _table_since_last_action(frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame] = $.bindKw(arguments, ["frame"]);
    const self = this;
    let t, seen;
    t = ((self.elements != null) ? $.attr(self.elements, "latest") : null);
    if (((t == null) || !$.eq($.tup(t.width, t.height), $.tup(frame.width, frame.height)))) {
      return null;
    }
    if (((self._seq_at_mutation != null) && $.le(t.frame_seq, self._seq_at_mutation))) {
      return null;
    }
    seen = ((t.confirmed_t != null) ? t.confirmed_t : t.t);
    if ($.gt($.sub(time.monotonic(), seen), done_proof.STALE_TABLE_S)) {
      return null;
    }
    return t;
  }
  _ad_hold_note() {
    const self = this;
    let table, rows, skip, n, el, left, shown, secs;
    table = ((self.elements != null) ? $.attr(self.elements, "latest") : null);
    rows = ((table != null) ? table.elements : $.dictOf());
    if (((skip = _ad_skip_row(rows)) != null)) {
      return $m.format(AD_HOLD_SKIP, $.kw({ n: $.getitem(skip, 0), name: $.getitem(skip, 1) }));
    }
    for ([n, el] of $.iter(rows.items())) {
      if ($.eq(table_proof.player_state(el), "play")) {
        return $m.format(AD_HOLD_PAUSED, $.kw({ n, name: $.slice($m.strip(element_name(el)), null, 40) }));
      }
    }
    left = _ad_time_left(rows.values());
    if ((left == null)) {
      return $m.format(AD_HOLD_WAIT, $.kw({ left: "", total: AD_WAIT_ALL_S }));
    }
    [shown, secs] = $.unpack(left, 2);
    return $m.format(AD_HOLD_WAIT, $.kw({ left: (" (it shows " + $.fmt(shown) + ")"), total: $.min(AD_WAIT_ALL_S, $.add(secs, 1)) }));
  }
  *_still_sent_back() {
    const self = this;
    let why;
    if (($.in_(self._sent_back_why, done_proof.PLAY_STATE_REASONS) || $.t(self._play_state_at_send_back))) {
      return (yield* self._written_done_check($.kw({ play_only: true })));
    }
    if (((why = (yield* self._written_done_check($.kw({ play_only: true })))) != null)) {
      return why;
    }
    why = (yield* self._written_done_check($.kw({ early: true })));
    return ($.eq(why, self._sent_back_why) ? why : null);
  }
  *_verify_done(summary, retry_until) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [summary, retry_until] = $.bindKw(arguments, ["summary", "retry_until"]);
    if (retry_until === undefined) retry_until = null;
    const self = this;
    let why, subject, frame, fresh, rec, after, lines, answers, wait, p, $t1, $t2;
    if ($.t((why = self._app_check()))) {
      self.print(("done refused: " + $.fmt(why)));
      self._log("done_check", $.kw({ ok: false, reason: why }));
      $m.append(self.feedback, ("You wrote done, but " + $.fmt(why) + ". Check the screen and continue, or say what went wrong."));
      return 0.0;
    }
    if (((subject = self._sent_with_typed_subject()) != null)) {
      self.print("done refused: typed text went into a reply's Subject field before a send");
      self._log("done_check", $.kw({ ok: false, reason: "typed into a reply's subject" }));
      $m.append(self.feedback, subject);
      return 0.0;
    }
    [self._verify_held, self._verify_stale] = $.unpack($.tup(null, false), 2);
    self._verify_unseen = false;
    if (($.t(self._frames_held_now()) && ((why = (yield* self._wait_frames())) != null))) {
      self.print(("done not judged: the app is holding screen frames (" + $.fmt(why) + ")"));
      self._verify_held = why;
      return null;
    }
    frame = (yield* self._frame_after_input());
    if (((frame == null) && (self.ring.newest() != null) && !$.t(self.killswitch.stopped))) {
      self.print("done not judged: no screen captured after the last action came");
      self._log("done_check", $.kw({ ok: null, reason: "no frame after the last input" }));
      self._verify_stale = true;
      return null;
    }
    if ((frame == null)) {
      return null;
    }
    if ((!$.t(self.cfg.dry_run) && $.t(self._frames_streaming(frame)) && !$.t(self._done_frame_shows_input(frame)))) {
      fresh = (yield* self.ring.wait_for($.attr(self, "_done_frame_shows_input"), done_proof.WRITTEN_DONE_FRAME_S));
      if ($.t(self.killswitch.stopped)) {
        return null;
      }
      if ((fresh != null)) {
        frame = fresh;
        self._log("done_check_frame", $.kw({ after_input: true, seq: frame.seq }));
      } else if (!$.eq(self._stale_done_seq, self._seq_at_mutation)) {
        self._stale_done_seq = self._seq_at_mutation;
        self.print(("done refused: " + $.fmt(DONE_FRAME_STALE)));
        self._log("done_check", $.kw({ ok: false, reason: DONE_FRAME_STALE }));
        $m.append(self.feedback, DONE_FRAME_STALE_FEEDBACK);
        return 0.0;
      } else {
        self._log("done_check_frame", $.kw({ after_input: false, seq: frame.seq }));
      }
    }
    rec = table_proof.record_for(self);
    if (((self.elements != null) && $.t(table_proof.pause_is_whole_task(($.t($t1 = self.task) ? $t1 : ""), $.list($.attr(rec, "lines")))) && $.t(table_proof.all_ran(self.confirmed)) && $.t(rec.same_task(self.task)) && !$.t(rec.decider_failed))) {
      after = (yield* self.elements.wait_for(frame.seq, frame.width, frame.height));
      lines = $.list($.attr(rec, "lines"));
      if (((after != null) && $.ge(after.frame_seq, frame.seq) && $.t(table_proof.pause_proved(self.task, lines, $.list(after.elements.values()))))) {
        self.print(("step_done p=" + $.fmt(table_proof.PROOF_P, ".2f") + " (the element table: the player now offers Play)"));
        self._log("done_check_table", $.kw({ ok: true, by: "pause" }));
        return table_proof.PROOF_P;
      }
    }
    if (((self.elements != null) && $.t(table_proof.all_ran(self.confirmed)) && $.t(rec.same_task(self.task)) && ((after = (yield* self.elements.wait_for(frame.seq, frame.width, frame.height))) != null) && $.ge(after.frame_seq, frame.seq) && $.t(table_proof.search_proved(($.t($t2 = self.task) ? $t2 : ""), $.list($.attr(rec, "lines")), $.list(after.elements.values()), $.next((function* ($first) { for (const r of $.iter($first)) { if (!$.t(r.table)) continue; yield $.list(r.table.elements.values()); } })($.iter($.sorted($.attr(rec, "lines"), $.kw({ key: ((r) => r.turn) })))), null))))) {
      self.print(("step_done p=" + $.fmt(table_proof.PROOF_P, ".2f") + " (the address field shows results for the search)"));
      self._log("done_check_table", $.kw({ ok: true, by: "search" }));
      return table_proof.PROOF_P;
    }
    answers = (yield* self._decide([dq.step_done()], $.kw({ text: $.add($.add(("Task: " + $.fmt(self.task) + "\nExpected effect: " + $.fmt(summary)), dq.lines_that_ran_text(self.confirmed)), (yield* self._app_state(frame))), images: [frame] })));
    wait = self._decide_blip;
    if (((answers == null) && (wait != null) && (retry_until != null))) {
      wait = ($.ge(wait, 0) ? $.min(DONE_RETRY_MAX_WAIT_S, wait) : BLIP_WAIT_S);
      if ($.le($.add($.add(self.clock.now(), wait), DECIDE_TIMEOUT_S), retry_until)) {
        self.print(("done not judged: the decision model did not answer; asking once more in " + $.fmt(wait, "g") + " s"));
        self._log("done_check_retry", $.kw({ wait_s: wait }));
        yield* self._blip_sleep(wait);
        if ($.t(self.killswitch.stopped)) {
          return null;
        }
        return (yield* self._verify_done(summary));
      }
    }
    if ((!$.t(answers) || ($.getitem(answers, 0).probability == null))) {
      self._verify_unseen = ($.bool(answers) && $.eq($.getitem(answers, 0).backend, "local"));
      return null;
    }
    p = $.getitem(answers, 0).probability;
    self.print(("step_done p=" + $.fmt(p, ".2f") + " (" + $.fmt($.getitem(answers, 0).backend) + ", " + $.fmt($.getitem(answers, 0).latency_ms, ".0f") + " ms)"));
    return p;
  }
  _interrupted_reasons() {
    const self = this;
    let $t1;
    return ($.t($t1 = self._interrupt_reasons) ? $t1 : ["user input"]);
  }
  *_after_interrupt(start) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [start] = $.bindKw(arguments, ["start"]);
    const self = this;
    let reasons, took_over, rejected, deadline;
    yield* self._let_go_before_exit("interrupted");
    self._release_held_input();
    reasons = self._interrupted_reasons();
    took_over = $.any((function* ($first) { for (const r of $.iter($first)) { yield $m.startswith(r, "user"); } })($.iter(reasons)));
    rejected = $.in_("command rejected", reasons);
    deadline = $.add(start, self.cfg.max_seconds);
    if (($.t(took_over) && (self.user_idle != null) && $.lt(self.user_idle(), TAKEOVER_IDLE_S))) {
      self.print(("interrupted: waiting for the user to be idle for " + $.fmt(TAKEOVER_IDLE_S, "g") + " s"));
      while (($.lt(self.user_idle(), TAKEOVER_IDLE_S) && !$.t(self.killswitch.stopped))) {
        if ($.ge(self.clock.now(), deadline)) {
          $m.clear(self.interrupted);
          $m.clear(self._interrupt_reasons);
          return $.tup("stopped", "the user took over", "the run's time limit passed while waiting for the user to be idle");
        }
        yield* asyncio.sleep(0.1);
      }
    }
    $m.clear(self.interrupted);
    $m.clear(self._interrupt_reasons);
    if (($.t(rejected) && !$.in_(REJECTED_FEEDBACK, self.feedback) && !$.t(self._refused_may_have_run))) {
      if (!$.t(self._stale_noted)) {
        $m.append(self.feedback, REJECTED_FEEDBACK);
      }
    }
    self._refused_may_have_run = false;
    self._stale_noted = false;
    if ($.t(took_over)) {
      self._in_opener = "";
      $m.append(self.feedback, "The user interrupted; re-check the screen before acting.");
      [self._still_streak, self._prev_turn_lines] = $.unpack($.tup(0, null), 2);
    }
    return null;
  }
  _release_held_input() {
    const self = this;
    let released, errors;
    released = self.executor.release_all();
    if ($.t(released)) {
      self.print(("released held input: " + $.fmt($m.join(" ", (function* ($first) { for (const e of $.iter($first)) { yield e.describe(); } })($.iter(released))))));
    }
    errors = $.getattr(self.executor, "release_errors", $.tup());
    if ($.t(errors)) {
      self.print(("failed to release held input: " + $.fmt($m.join("; ", errors))));
      self._log("release_failed", $.kw({ errors: $.list(errors) }));
    }
  }
  *run(...$args) {
    let [task, under_lock] = $.params($args, ["task"], false, ["under_lock"], false);
    if (under_lock === undefined) under_lock = null;
    const self = this;
    let w, $t1, $t2, $t3, $t4;
    $t1 = self.acting();
    $.enter($t1);
    $t2 = true;
    try {
      try {
        if ((under_lock != null)) {
          under_lock();
        }
        return (yield* self._run(task));
      } catch ($e4) {
        const $e = $.exc($e4);
        if ($.isinstance($e, $.BaseException)) {
          for (w of $.iter(self._watchers)) {
            w.cancel();
          }
          self._watchers = [];
          yield* self._let_go_bounded("run ended with an error or a cancel");
          self._release_held_input();
          throw $e;
        } else {
          throw $e4;
        }
      }
    } catch ($e3) {
      $t2 = false;
      if (!$.t($t1.__exit__($.exc($e3).constructor, $.exc($e3), null))) throw $e3;
    } finally {
      if ($t2) $t1.__exit__(null, null, null);
    }
  }
  acting() {
    const self = this;
    return ((!$.t(self.cfg.dry_run) && !$.t(self.cfg.guide)) ? acting() : nullcontext());
  }
  *_run(task) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task] = $.bindKw(arguments, ["task"]);
    const self = this;
    let first, start, why, utterance, grounded, result, turn, reread, blip_retried, early_waits, ended, early, checked_task, stale_pointer, line, changes0, feedback_before, images_before, focus_before, pointer_before, edit_before, source, zooms, turn_task, p, done, timed_out, by, what, judge, step, n, stopped, exc, unreadable, wait, tried, evidence, said, ask, summary, acted, settled_no_change, last, retry_until, low, shown, w, t, honest, $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8, $t9, $t10, $t11, $t12, $t13, $t14, $t15, $t16, $t17, $t18, $t19, $t20, $t21, $t22, $t23, $t24, $t25, $t26, $t27, $t28, $t29, $t30, $t31, $t32, $t33;
    self.task = task;
    $t1 = null;
    self._input_seq = $t1;
    self._input_client_t = $t1;
    self._joined_marks = (() => { const $r = []; for (const m of $.iter(($.t($t2 = $.getattr(self, "_joined_marks", null)) ? $t2 : []))) { if (!$.eq($m.strip($.getitem(m, 0)), $m.strip(task))) continue; $r.push(m); } return $r; })();
    self._commits_allowed = $.setOf_();
    table_proof.new_run(self);
    self._said0 = $.len(self.said);
    self._setting_task = null;
    self._setting_refusals = 0;
    self._results_refusals = 0;
    self._done_state_refusals = 0;
    self._start_url = null;
    self._refused_why = null;
    self._not_found_refused = false;
    self._stale_done_seq = null;
    first = self.ring.newest();
    self._run_seq0 = ((first != null) ? first.seq : null);
    [self._hold_point_refusals, self._forget_pointer] = $.unpack($.tup(0, false), 2);
    self._reply_prose = [];
    self._recover = recover.Recover($.kw({ background: self.cfg.background }));
    [self._admit_sent_back, self._admit_mark] = $.unpack($.tup(false, $.len(self.acted)), 2);
    [self._done_sent_back, self._sent_back_why] = $.unpack($.tup(false, null), 2);
    [self._compose_told, self._sent_claim_told] = $.unpack($.tup($.setOf_(), false), 2);
    self._answer_said = false;
    self._claimed_done = null;
    self._play_state_at_send_back = false;
    self._ad_holds = 0;
    self._headline_sent_back = false;
    self._ad_sent_back = false;
    self._ad_skip_told = false;
    self._undo_send_told = false;
    self._event_closed_by_key = false;
    start = self.clock.now();
    if ((self.tasks.active() == null)) {
      if ((self.note_task_id == null)) {
        self.tasks.add(task, $.kw({ activate: true }));
      } else {
        self.tasks.activate(self.note_task_id);
      }
    }
    first = (yield* self.ring.wait_first($.kw({ timeout: 5.0 })));
    if ((first == null)) {
      if (($.t(self.frames_held) && (self.frames_held() != null))) {
        if (((why = (yield* self._wait_frames())) != null)) {
          return RunResult("error", $.kw({ error: ("Screen withheld before planning: " + $.fmt(why)) }));
        }
        first = self.ring.newest();
      }
      if ((first == null)) {
        return RunResult("error", $.kw({ error: "No screen frame arrived before planning; no active capture hold was reported" }));
      }
    }
    utterance = ($.t(self.transcript) ? $.getitem(self.transcript, -1) : task);
    grounded = false;
    result = RunResult("max_turns");
    turn = 0;
    self._retry_zoom = null;
    reread = false;
    blip_retried = false;
    early_waits = 0;
    while ($.lt(turn, self.cfg.max_turns)) {
      if ($.t(self.killswitch.stopped)) {
        result.status = "stopped";
        result.summary = ($.t($t3 = self.killswitch.reason) ? $t3 : "stopped");
        break;
      }
      if ($.gt($.sub(self.clock.now(), start), self.cfg.max_seconds)) {
        result.status = "timeout";
        break;
      }
      if ($.t(self.interrupted.is_set())) {
        ended = (yield* self._after_interrupt(start));
        if ((ended != null)) {
          [result.status, result.summary, result.error] = $.unpack(ended, 3);
          break;
        }
        continue;
      }
      if (((why = (yield* self._wait_frames($.kw({ hold_turn: true })))) != null)) {
        [result.status, result.error] = $.unpack($.tup("error", ("the app stopped sending the screen: " + $.fmt(why))), 2);
        self.print(("stopped: " + $.fmt(result.error)));
        break;
      }
      if (($.t(turn) && ((yield* self._frame_after_input()) == null) && !$.t(self.killswitch.stopped))) {
        [result.status, result.error] = $.unpack($.tup("unverified", NO_POST_INPUT_FRAME), 2);
        self.print(("stopped: " + $.fmt(result.error)));
        self._log("no_post_input_frame", $.kw({ turn }));
        break;
      }
      if (!$.t(grounded)) {
        yield* self.ground_target(utterance, ($.t($t4 = self.ring.newest()) ? $t4 : first));
        grounded = true;
      }
      turn += 1;
      early = null;
      checked_task = self.task;
      if (($.t(self._turn_mutated) && !$.t(self._refused_turn) && !$.t(self._stroke_capped) && !$.t(self._retyped) && !$.t(self._unchanged_since_no_effect()) && !$.t(self._reworded_since_admit()) && (self.cfg.early_done_threshold != null) && (self.decider != null) && !$.t(self.cfg.dry_run))) {
        self._hold = asyncio.Event();
        self._early_wait = null;
        early = asyncio.create_task(self._early_done());
      }
      stale_pointer = ($.t($t7 = self._forget_pointer) ? $t7 : ($.t($t6 = self._turn_unrun) ? $t6 : ($.t($t5 = $.bool(self._turn_not_run)) ? $t5 : self._refused_turn)));
      self._turn_unrun = false;
      self._turn_mutated = false;
      $t8 = false;
      self._inspected = $t8;
      self._showed = $t8;
      self._refused_turn = $t8;
      self._screen_moved = null;
      $t9 = 0;
      self._turn_strokes = $t9;
      self._stroke_points = $t9;
      self._stroke_capped = false;
      self._turn_verbs = $.setOf_();
      self._turn_said_from = $.len(self.said);
      [self._turn_lines, self._turn_action_verbs, self._turn_wait_ms] = $.unpack($.tup([], [], 0), 3);
      [self._turn_field, self._turn_field_set] = $.unpack($.tup(null, false), 2);
      self._turn_event_input = false;
      [self._turn_actions, self._repeat_blocked] = $.unpack($.tup([], []), 2);
      [self._turn_keys, self._turn_refused] = $.unpack($.tup([], $.dictOf()), 2);
      [self._turn_not_run, self._turn_recover_skips] = $.unpack($.tup($.setOf_(), 0), 2);
      if ($.t(stale_pointer)) {
        [self._pointer_at, self._forget_pointer] = $.unpack($.tup(null, false), 2);
      }
      $t10 = 0;
      self._open_again_skips = $t10;
      self._front_open_skips = $t10;
      self._turn_said_from = $.len(self.said);
      self._turn_inspects = [];
      for (line of $.iter(self._same_skipped)) {
        $m.append(self.feedback, ("Your last reply wrote " + $.fmt(line) + " again and again. It ran " + $.fmt(SAME_LINE_LIMIT) + " times in a row with no change on screen, so the next copy and the rest of that reply were skipped. Look at the screen and do something different, or say what is blocking you."));
      }
      [self._same_line, self._same_count, self._same_changes, self._same_skipped] = $.unpack($.tup(null, 0, null, []), 4);
      self._repeat_tail = null;
      $t11 = false;
      self._turn_typed = $t11;
      self._turn_submits = $t11;
      self._turn_launches = $t11;
      self._turn_typed_texts = [];
      self._turn_focus_mover = null;
      $t12 = false;
      self._clicked_full_field = $t12;
      self._click_type_noted = $t12;
      self._turn_no = turn;
      $m.clear(self._focus_at);
      changes0 = $.getattr(self.ring, "changes", null);
      self._table0 = self._table_now();
      self._model_failed = false;
      self._turn_commands = 0;
      self._held_confirm = false;
      self._deferred_pending = false;
      [feedback_before, images_before] = $.unpack($.tup($.list(self.feedback), $.list(self.extra_images)), 2);
      [focus_before, pointer_before, edit_before] = $.unpack($.tup(self._focus, self._pointer_at, self._edit_focus), 3);
      [source, self._inspect_source] = $.unpack($.tup(self._inspect_source, null), 2);
      zooms = self.extra_images;
      self._step_start_t = self.clock.now();
      turn_task = asyncio.create_task(self._turn(turn));
      if ((early != null)) {
        try {
          p = (yield* early);
        } catch ($e13) {
          const $e = $.exc($e13);
          if ($.isinstance($e, $.BaseException)) {
            turn_task.cancel();
            yield* asyncio.gather(turn_task, $.kw({ return_exceptions: true }));
            throw $e;
          } else {
            throw $e13;
          }
        }
        done = ($.eq(self.task, checked_task) && (p != null) && $.ge(p, self.cfg.early_done_threshold));
        if (($.t(done) && !$.t(self.killswitch.stopped) && $.t((why = (yield* setting_value.unconfirmed(self)))))) {
          done = false;
          self.print(("early done refused: " + $.fmt(why)));
          self._log("early_done_refused", $.kw({ turn, p, reason: why }));
        }
        if (($.t(done) && !$.t(self.killswitch.stopped) && !$.eq(table_proof.decided_by(self), "table_proof") && $.t((why = done_recheck.retyped($.attr(table_proof.record_for(self), "lines")))))) {
          done = false;
          self.print(("early done refused: " + $.fmt(why)));
          self._log("early_done_refused", $.kw({ turn, p, reason: why }));
        }
        if (($.t(done) && !$.t(self.killswitch.stopped) && $.t((why = done_state.unconfirmed(self))))) {
          done = false;
          self.print(("early done refused: " + $.fmt(why)));
          self._log("early_done_refused", $.kw({ turn, p, reason: why }));
        }
        if (($.t(done) && !$.t(self.killswitch.stopped) && ((why = admits_failure(($.t($t14 = self._claimed_done) ? $t14 : ""), ($.t($t15 = $.getattr(self, "task", "")) ? $t15 : ""))) != null))) {
          done = false;
          self.print(("early done refused: the planner's last done says " + $.fmt(why, "", "r")));
          self._log("early_done_refused", $.kw({ turn, p, reason: "the planner's last done says it was not done" }));
        }
        if (($.t(done) && !$.t(self.killswitch.stopped) && $.t((why = (yield* self._written_done_check($.kw({ early: true }))))))) {
          done = false;
          self.print(("early done refused: " + $.fmt(why)));
          self._log("early_done_refused", $.kw({ turn, p, reason: why }));
        }
        if (($.t(done) && !$.t(self.killswitch.stopped) && $.t((why = self._risky_step_pending())))) {
          done = false;
          self.print(("early done refused: " + $.fmt(why)));
          self._log("early_done_refused", $.kw({ turn, p, reason: why }));
          $m.append(self.feedback, $.dictOf([SEND_NOT_RUN, SEND_NOT_RUN_FEEDBACK], [COMPOSE_OPEN, COMPOSE_OPEN_FEEDBACK], [COMPOSE_AFTER_SEND, COMPOSE_AFTER_SEND_FEEDBACK]).get(why, RISKY_STEP_FEEDBACK));
        }
        if (($.t(done) && !$.t(self.killswitch.stopped) && $.t((why = self._not_found_unlooked($m.join(" ", $.slice(self.said, self._said0))))))) {
          done = false;
          self.print(("early done refused: " + $.fmt(why)));
          self._log("early_done_refused", $.kw({ turn, p, reason: why }));
          $m.append(self.feedback, NOT_FOUND_FEEDBACK);
        }
        if (($.t(done) && !$.t(self.killswitch.stopped) && $.t((why = self._stepdone_guard())))) {
          done = false;
          self.print(("early done refused: " + $.fmt(why)));
          self._log("early_done_refused", $.kw({ turn, p, reason: why }));
          $m.append(self.feedback, ($.eq(why, SELECT_ALL_WIPE) ? SELECT_ALL_WIPE_FEEDBACK : MOVE_NEVER_RAN_FEEDBACK));
        }
        if (($.t(done) && !$.t(self.killswitch.stopped) && !$.eq(table_proof.decided_by(self), "table_proof") && $.t((why = done_plan.pending_step(self._reply_prose))))) {
          done = false;
          self.print(("early done refused: " + $.fmt(why)));
          self._log("early_done_refused", $.kw({ turn, p, reason: why }));
        }
        timed_out = $.gt($.sub(self.clock.now(), start), self.cfg.max_seconds);
        if (($.t(self.killswitch.stopped) || $.t(done) || $.t(timed_out) || !$.eq(self.task, checked_task))) {
          turn_task.cancel();
          yield* asyncio.gather(turn_task, $.kw({ return_exceptions: true }));
          self._hold = null;
          if ($.t(self.killswitch.stopped)) {
            [result.status, result.summary] = $.unpack($.tup("stopped", ($.t($t16 = self.killswitch.reason) ? $t16 : "stopped")), 2);
          } else if (!$.eq(self.task, checked_task)) {
            self.print("the request changed during the check: planning this turn again with it");
            self._log("early_done_superseded", $.kw({ turn, p }));
            result.verified_p = null;
            self._setting_task = null;
            [self._focus, self._pointer_at, self._edit_focus] = $.unpack($.tup(focus_before, pointer_before, edit_before), 3);
            $m.clear(self._hold_points);
            self.feedback = $.add(feedback_before, (() => { const $r = []; for (const f of $.iter(self.feedback)) { if (!!$.in_(f, feedback_before)) continue; $r.push(f); } return $r; })());
            if (((source != null) && $.t(zooms))) {
              self.extra_images = [];
              self._retry_zoom = $.tup(source, zooms);
            }
            turn -= 1;
            continue;
          } else if ($.t(done)) {
            by = table_proof.decided_by(self);
            self._log("early_done", $.kw({ turn, p, by }));
            [result.status, result.verified_p] = $.unpack($.tup("done", p), 2);
            what = ($.eq(by, "table_proof") ? "the element table (table_proof)" : ("step_done (p=" + $.fmt(p, ".2f") + ")"));
            result.summary = ("verified complete by " + $.fmt(what) + " without another planner turn");
          } else {
            result.status = "timeout";
          }
          turn -= 1;
          break;
        }
        if (($.t(self._early_wait) && $.lt(early_waits, settle.MAX_EARLY_WAITS))) {
          turn_task.cancel();
          yield* asyncio.gather(turn_task, $.kw({ return_exceptions: true }));
          self._hold = null;
          [self._focus, self._pointer_at, self._edit_focus] = $.unpack($.tup(focus_before, pointer_before, edit_before), 3);
          early_waits += 1;
          self.print(("screen not ready (" + $.fmt(self._early_wait) + "): waiting, then planning this turn again"));
          self._log("early_wait", $.kw({ turn, reason: self._early_wait }));
          judge = settle.DecisionJudge(self.decider);
          if ((self._early_wait_frame != null)) {
            judge.seed(self._early_wait_frame, self._early_answers);
          }
          step = (yield* self._act_or_wait(judge).wait(self.clock.now(), $.kw({ ...$.obj(settle.early_wait_rule()) })));
          self._note_wait("early_wait", step);
          self.feedback = $.add(feedback_before, (() => { const $r = []; for (const f of $.iter(self.feedback)) { if (!!$.in_(f, feedback_before)) continue; $r.push(f); } return $r; })());
          self.extra_images = $.add(images_before, self.extra_images);
          self._inspect_source = source;
          self._turn_mutated = true;
          turn -= 1;
          continue;
        }
        early_waits = 0;
        self._hold.set();
        self._hold = null;
      }
      try {
        [n, stopped] = $.unpack((yield* turn_task), 2);
      } catch ($e17) {
        const $e = $.exc($e17);
        if ($.isinstance($e, $.Exception)) {
          exc = $e;
          unreadable = ($.t($t18 = self._model_failed) ? unreadable_reply(exc) : $t18);
          if (($.t(unreadable) && !$.t(reread) && $.eq(self._turn_commands, 0) && !$.t(self.killswitch.stopped))) {
            reread = true;
            if (((source != null) && $.t(zooms))) {
              self._retry_zoom = $.tup(source, zooms);
            }
            self.print(("model reply unreadable (" + $.fmt(error_text(exc, $.kw({ limit: 200 }))) + "); planning this turn once more"));
            self._log("turn_retry", $.kw({ turn, error: error_text(exc, $.kw({ limit: 500 })) }));
            $m.append(self.feedback, "Your last reply could not be read by the model server. Answer in plain command lines only, one per line, with no XML or tool-call markup.");
            turn -= 1;
            continue;
          }
          wait = ($.t(self._model_failed) ? blip_delay(exc) : null);
          if (((wait != null) && !$.t(blip_retried) && $.eq(self._turn_commands, 0) && !$.t(self.killswitch.stopped))) {
            blip_retried = true;
            self.print(("model call failed (" + $.fmt(error_text(exc, $.kw({ limit: 200 }))) + "); trying this turn once more in " + $.fmt(wait, "g") + " s"));
            self._log("turn_retry", $.kw({ turn, error: error_text(exc, $.kw({ limit: 500 })), wait_s: wait }));
            yield* self._blip_sleep(wait);
            if ($.t(self.killswitch.stopped)) {
              [result.status, result.summary] = $.unpack($.tup("stopped", ($.t($t19 = self.killswitch.reason) ? $t19 : "stopped")), 2);
              break;
            }
            self.feedback = $.add(feedback_before, (() => { const $r = []; for (const f of $.iter(self.feedback)) { if (!!$.in_(f, feedback_before)) continue; $r.push(f); } return $r; })());
            self.extra_images = $.add(images_before, self.extra_images);
            turn -= 1;
            continue;
          }
          [result.status, result.error] = $.unpack($.tup("error", error_text(exc)), 2);
          if (($.t(self._model_failed) && $.t((step = next_step(exc))))) {
            tried = ($.t(blip_retried) ? " after one retry" : "");
            result.error = ($.fmt(step) + " (the model call failed" + $.fmt(tried) + ": " + $.fmt(error_text(exc, $.kw({ limit: 200 }))) + ")");
          }
          if (($.t(unreadable) && $.t(reread))) {
            result.error = ("the model server could not read the model's reply twice in a row, so the task stopped (" + $.fmt(error_text(exc, $.kw({ limit: 200 }))) + "). Try again, or pick another model.");
          }
          if ($.t(self._model_failed)) {
            result.failed_model = $.slice($.str(($.t($t20 = $.getattr(self.provider, "name", "")) ? $t20 : "the model")), null, 80);
          }
          break;
        } else {
          throw $e17;
        }
      }
      $t21 = false;
      reread = $t21;
      blip_retried = $t21;
      result.commands = $.iadd(result.commands, n);
      if ($.t(self.killswitch.stopped)) {
        [result.status, result.summary] = $.unpack($.tup("stopped", ($.t($t22 = self.killswitch.reason) ? $t22 : "stopped")), 2);
        break;
      }
      if (($.t(self.cfg.guide) && $.t(self._showed) && ((self._done_summary != null) || !$.t(self._inspected)))) {
        result.status = "done";
        result.summary = ($.t($t24 = self._done_summary) ? $t24 : ($.t($t23 = $m.join(" ", $.slice(self.said, -2))) ? $t23 : "answered"));
        break;
      }
      if (($.lt(turn, self.cfg.max_turns) && $.t(self._reload_first()))) {
        self._done_summary = null;
        continue;
      }
      if (((self._done_summary == null) && $.t(self._asked()) && ((evidence = (yield* self._sent_claim())) != null))) {
        if ((!$.t(self._sent_claim_told) && $.lt(turn, self.cfg.max_turns))) {
          self._sent_claim_told = true;
          self.print(("not-sent claim sent back: " + $.fmt(evidence)));
          self._log("sent_claim_sent_back", $.kw({ turn, evidence }));
          $m.append(self.feedback, $m.format(SENT_CLAIM_FEEDBACK, $.kw({ evidence })));
          continue;
        }
        [result.status, result.summary] = $.unpack($.tup("asked", $m.format(SENT_CLAIM_END, $.kw({ evidence }))), 2);
        self._log("asked", $.kw({ turn, said: $.getitem(self.said, -1), rewritten: "sent_claim" }));
        break;
      }
      if (((self._done_summary == null) && $.t(self._asked()))) {
        said = $.slice(self.said, self._turn_said_from);
        ask = say_turn.confirm_ask(said, self.task);
        if (((ask != null) && $.lt(turn, self.cfg.max_turns) && $.t(self.gate.live) && !$.t(self.cfg.dry_run))) {
          if ($.t((yield* self._ask_said_confirm(ask)))) {
            $m.append(self.feedback, ("The user answered yes to your question " + $.fmt(ask, "", "r") + ". Do exactly that now; this answer covers nothing else, and the safety check still asks the user before the line that does it runs."));
            continue;
          }
        }
        if ((!$.t(self._say_retried) && $.lt(turn, self.cfg.max_turns) && $.t(say_turn.narration(said, self.task, $.bool(QUESTION_TASK.search(($.t($t25 = self.task) ? $t25 : ""))))) && !$.t(PAGE_FAILED.search($m.join(" ", said))))) {
          self._say_retried = true;
          self.print(("say only, no question: asking the model for the next command (" + $.fmt($.getitem(said, -1), "", "r") + ")"));
          self._log("say_only_retry", $.kw({ turn, said: $.getitem(said, -1) }));
          $m.append(self.feedback, $m.format(say_turn.SAY_ONLY_FEEDBACK, $.kw({ said: $.getitem(said, -1) })));
          continue;
        }
        [result.status, result.summary] = $.unpack($.tup("asked", $.getitem(self.said, -1)), 2);
        self._log("asked", $.kw({ turn, said: $.getitem(self.said, -1) }));
        break;
      }
      if (((self._done_summary != null) && $.t(self._skipped_whole_turn(result)))) {
        self.print("done refused: every action of the turn was skipped as a repeat");
        self._log("done_check", $.kw({ ok: false, reason: "every action was skipped as a repeat" }));
        break;
      }
      if (((self._done_summary != null) && $.t(self._draw_only_done()))) {
        summary = self._done_summary;
        self.print("done refused: only drawings ran, the task asks for an action");
        self._log("done_check", $.kw({ ok: false, reason: "only drawings ran" }));
        [self._draw_refused, self._answered] = $.unpack($.tup(true, false), 2);
        $m.append(self.feedback, "You wrote done, but you only drew on the screen (box, circle, ...), and a drawing changes nothing in the app. If the task only asked to show it, say so with answer and done: answer \"<what you showed>\" then done. If it asks for an action, do it with click, type or press, or say what is blocking you.");
        if ($.t(self._after_repeat(changes0, result))) {
          break;
        }
        if ($.lt(turn, self.cfg.max_turns)) {
          self._done_summary = null;
          continue;
        }
        [result.status, result.summary] = $.unpack($.tup("unverified", summary), 2);
        result.error = "model said done but only drew on the screen; the task asks for an action";
        break;
      }
      if (((self._done_summary != null) && $.t(self._repeats_typing()))) {
        summary = self._done_summary;
        self.print("done refused: the turn typed the same text as the last one");
        self._log("done_check", $.kw({ ok: false, reason: "typed the same text again" }));
        if ($.t(self._after_repeat(changes0, result))) {
          break;
        }
        $m.append(self.feedback, "You wrote done after typing exactly the same text as last turn. Typing it again is not progress: a field that keeps its text may now hold it twice. Check the field and fix it, or say what is blocking you. Do not type the same text again.");
        if ($.lt(turn, self.cfg.max_turns)) {
          self._done_summary = null;
          continue;
        }
        [result.status, result.summary] = $.unpack($.tup("unverified", summary), 2);
        result.error = "model said done after typing the same text again (no turns left)";
        break;
      }
      if ((self._done_summary != null)) {
        summary = self._done_summary;
        checked_task = self.task;
        acted = (self._last_mutating_cmd != null);
        settled_no_change = ($.t($t26 = ($.t($t27 = self.cfg.verify_done) ? $t27 : acted)) ? (yield* self._settle()) : $t26);
        if ($.t(self.killswitch.stopped)) {
          [result.status, result.summary] = $.unpack($.tup("stopped", ($.t($t28 = self.killswitch.reason) ? $t28 : "stopped")), 2);
          break;
        }
        if (($.t(settled_no_change) || (!$.t(self.cfg.dry_run) && !$.t(self._drawing_answers()) && $.t(self._unchanged_since_no_effect())))) {
          self._no_effect_refusals = self._no_effect_refusals + 1;
          last = ($.t($t29 = self._no_effect) ? $t29 : "the last action");
          self.print(("done refused: " + $.fmt(last) + " changed nothing on screen"));
          self._log("done_check", $.kw({ ok: false, reason: "no visible change after the last action" }));
          if (($.ge(self._no_effect_refusals, 2) || $.ge(turn, self.cfg.max_turns))) {
            [result.status, result.summary] = $.unpack($.tup("no_effect", summary), 2);
            result.error = ($.fmt(last) + " changed nothing on screen, and done was written again with no change since, so the task was not done");
            break;
          }
          $m.append(self.feedback, ("You wrote done, but " + $.fmt(last) + " changed nothing on screen, so it did not take effect, and nothing on screen has changed since. done is accepted only after an action that changes the screen. Try another way (another control, keys, or the app's menus), or use say to tell the user what is blocking you. Done again without a change ends the task as not done."));
          if ($.t(self._after_repeat(changes0, result))) {
            break;
          }
          self._done_summary = null;
          continue;
        }
        if ((!$.t(self._answered) && ((why = admits_failure(summary, ($.t($t30 = $.getattr(self, "task", "")) ? $t30 : ""))) != null))) {
          if ((!$.t(self._admit_sent_back) && $.lt(turn, self.cfg.max_turns) && !$.t(self.cfg.dry_run))) {
            self._admit_sent_back = true;
            self._admit_mark = $.len(self.acted);
            self.print(("done sent back once: the model's own summary says " + $.fmt(why, "", "r")));
            self._log("done_sent_back", $.kw({ turn, reason: "the done summary says the task was not done" }));
            $m.append(self.feedback, ("You wrote done, but your own summary says " + $.fmt(why, "", "r") + ": the task is not done. Finish it, or use say to tell the user what is blocking you. Done again with such a summary ends the task as not done."));
            self._done_summary = null;
            continue;
          }
          self.print(("done not taken: the model's own summary says " + $.fmt(why, "", "r")));
          self._log("done_check", $.kw({ ok: false, reason: "the done summary says the task was not done" }));
          [result.status, result.summary] = $.unpack($.tup("unverified", summary), 2);
          result.error = ADMITS_FAILURE_ERROR;
          break;
        }
        if ($.t(self._reworded_since_admit())) {
          self.print("done not taken: reworded after the send-back with nothing run since");
          self._log("done_check", $.kw({ ok: false, reason: "reworded done with no line run since the send-back" }));
          [result.status, result.summary] = $.unpack($.tup("unverified", summary), 2);
          result.error = REWORDED_DONE_ERROR;
          break;
        }
        if (($.t(self.cfg.verify_done) && !$.t(self.cfg.dry_run) && $.t((why = self._headline_check(summary))))) {
          if ((!$.t(self._headline_sent_back) && $.lt(turn, self.cfg.max_turns))) {
            self._headline_sent_back = true;
            self.print(("done sent back once: " + $.fmt(why)));
            self._log("done_sent_back", $.kw({ turn, reason: why }));
            $m.append(self.feedback, ("You wrote done, but " + $.fmt(why) + "."));
            self._done_summary = null;
            continue;
          }
          self.print(("done not taken: " + $.fmt(why)));
          self._log("done_check", $.kw({ ok: false, reason: why }));
          [result.status, result.summary] = $.unpack($.tup("unverified", summary), 2);
          result.error = ("model said done again after it was sent back, but " + $.fmt(why));
          break;
        }
        if ((!$.t(self.cfg.dry_run) && !$.t(self.killswitch.stopped) && $.lt(turn, self.cfg.max_turns) && $.t((why = self._not_found_unlooked($m.join(" ", [summary, ...$.spread($.slice(self.said, self._said0))])))))) {
          self.print(("done sent back once: " + $.fmt(why)));
          self._log("done_check", $.kw({ ok: false, reason: why }));
          if ($.t(self._after_repeat(changes0, result))) {
            break;
          }
          $m.append(self.feedback, NOT_FOUND_FEEDBACK);
          self._done_summary = null;
          continue;
        }
        if (($.t(self.cfg.verify_done) && !$.t(self.cfg.dry_run) && !$.t(self._done_sent_back) && $.lt(turn, self.cfg.max_turns) && ((why = (yield* self._written_done_check($m.join(" ", [summary, ...$.spread($.slice(self.said, self._said0))])))) != null))) {
          [self._done_sent_back, self._sent_back_why] = $.unpack($.tup(true, why), 2);
          self._play_state_at_send_back = ($.in_(why, done_proof.PLAY_STATE_REASONS) || ((yield* self._written_done_check($.kw({ play_only: true }))) != null));
          self._ad_sent_back = $.eq(why, done_proof.AD_PLAYING);
          self.print(("done sent back once: " + $.fmt(why)));
          self._log("done_sent_back", $.kw({ turn, reason: why }));
          $m.append(self.feedback, ("You wrote done, but " + $.fmt(why) + ". Finish that if the task needs it, then write done again; if it is already done, write done again and say why."));
          self._done_summary = null;
          continue;
        }
        if (($.t(self.cfg.verify_done) && !$.t(self.cfg.dry_run) && (self._sent_back_why != null) && ((why = (yield* self._still_sent_back())) != null))) {
          if (($.eq(why, done_proof.AD_PLAYING) && $.lt(self._ad_holds, AD_HOLDS_MAX) && $.lt(turn, self.cfg.max_turns))) {
            self._ad_holds = self._ad_holds + 1;
            self.print(("done held (" + $.fmt(self._ad_holds) + " of " + $.fmt(AD_HOLDS_MAX) + "): " + $.fmt(why)));
            self._log("done_held", $.kw({ turn, reason: why, holds: self._ad_holds }));
            $m.append(self.feedback, self._ad_hold_note());
            self._done_summary = null;
            continue;
          }
          self.print(("done refused: " + $.fmt(why)));
          self._log("done_check", $.kw({ ok: false, reason: why }));
          [result.status, result.summary] = $.unpack($.tup("unverified", summary), 2);
          result.error = ("model said done again after it was sent back, but " + $.fmt(why));
          break;
        }
        retry_until = ($.t(self.cfg.dry_run) ? null : $.add(start, self.cfg.max_seconds));
        p = ($.t(self.cfg.verify_done) ? (yield* self._verify_done(summary, retry_until)) : null);
        if ($.t(self.killswitch.stopped)) {
          [result.status, result.summary] = $.unpack($.tup("stopped", ($.t($t31 = self.killswitch.reason) ? $t31 : "stopped")), 2);
          break;
        }
        if (($.t(self.cfg.verify_done) && !$.t(self.cfg.dry_run) && (p == null))) {
          result.verified_p = null;
          [result.status, result.summary] = $.unpack($.tup("unverified", summary), 2);
          result.error = ($.t(self._verify_held) ? ("model said done but the app held the screen until the deadline (" + $.fmt(self._verify_held) + "), so it was not checked") : ($.t(self._verify_stale) ? ("model said done, but " + $.fmt(NO_POST_INPUT_FRAME)) : ($.t(self._verify_unseen) ? "model said done, and the offline 'local' checker cannot see the screen to confirm it (set a decider that reads screenshots to check done)" : "model said done but step_done returned no verdict")));
          break;
        }
        low = ((p != null) && $.lt(p, self.cfg.done_threshold));
        why = (($.t(low) || !$.eq(self.task, checked_task)) ? null : (yield* setting_value.unconfirmed(self)));
        if ($.t(self.killswitch.stopped)) {
          [result.status, result.summary] = $.unpack($.tup("stopped", ($.t($t32 = self.killswitch.reason) ? $t32 : "stopped")), 2);
          break;
        }
        if (!$.eq(self.task, checked_task)) {
          self.print("done not taken: the request changed during the check");
          self._log("done_check", $.kw({ ok: false, reason: "the request changed during the check" }));
          result.verified_p = null;
          self._setting_task = null;
          self._done_summary = null;
          if ($.ge(turn, self.cfg.max_turns)) {
            [result.status, result.summary] = $.unpack($.tup("unverified", summary), 2);
            result.error = "the request changed during verification (no turns left)";
            break;
          }
          continue;
        }
        result.verified_p = p;
        if ($.t(low)) {
          if ((!$.t(self.cfg.dry_run) && $.t(self._after_repeat(changes0, result)))) {
            break;
          }
          if ((!$.t(self.cfg.dry_run) && $.lt(turn, self.cfg.max_turns))) {
            self.print(("not done yet: step_done p=" + $.fmt(p, ".2f") + " < " + $.fmt(self.cfg.done_threshold) + ", continuing"));
            $m.append(self.feedback, ("Verifier thinks the task is not done yet (p=" + $.fmt(p, ".2f") + "). Check the screen and continue."));
            self._done_summary = null;
            continue;
          }
          why = ($.t(self.cfg.dry_run) ? "dry-run: the screen never changes" : "no turns left");
          result.status = "unverified";
          result.summary = summary;
          result.error = ("model said done but step_done p=" + $.fmt(p, ".2f") + " < " + $.fmt(self.cfg.done_threshold) + " (the latest screenshot does not show the claimed effect; " + $.fmt(why) + ")");
          break;
        }
        if ($.t(why)) {
          self._setting_refusals = self._setting_refusals + 1;
          self.print(("done refused: " + $.fmt(why)));
          self._log("done_check", $.kw({ ok: false, reason: why }));
          if (($.le(self._setting_refusals, setting_value.SENT_BACK) && $.lt(turn, self.cfg.max_turns))) {
            if ($.t(self._after_repeat(changes0, result))) {
              break;
            }
            shown = ((self.table != null) ? self.table.elements : null);
            $m.append(self.feedback, $.add($m.format(setting_value.FEEDBACK, $.kw({ why })), setting_value.row_hint(why, shown)));
            self._done_summary = null;
            continue;
          }
          [result.status, result.summary] = $.unpack($.tup("unverified", summary), 2);
          result.error = ("could not confirm the change: " + $.fmt(why));
          break;
        }
        if ((!$.t(self.killswitch.stopped) && $.lt(self._results_refusals, done_recheck.SENT_BACK) && $.lt(turn, self.cfg.max_turns) && $.t((why = done_recheck.results_only(self.task, summary))))) {
          self._results_refusals = self._results_refusals + 1;
          self.print(("done refused: " + $.fmt(why)));
          self._log("done_check", $.kw({ ok: false, reason: why }));
          if ($.t(self._after_repeat(changes0, result))) {
            break;
          }
          $m.append(self.feedback, $m.format(done_recheck.FEEDBACK, $.kw({ why })));
          self._done_summary = null;
          continue;
        }
        if ((!$.t(self.killswitch.stopped) && $.t((why = done_state.unconfirmed(self))))) {
          self._done_state_refusals = self._done_state_refusals + 1;
          self.print(("done refused: " + $.fmt(why)));
          self._log("done_check", $.kw({ ok: false, reason: why }));
          if (($.le(self._done_state_refusals, done_state.SENT_BACK) && $.lt(turn, self.cfg.max_turns))) {
            if ($.t(self._after_repeat(changes0, result))) {
              break;
            }
            $m.append(self.feedback, done_state.feedback(why));
            self._done_summary = null;
            continue;
          }
          [result.status, result.summary] = $.unpack($.tup("unverified", summary), 2);
          result.error = ("the app does not show the task done: " + $.fmt(why));
          break;
        }
        [result.status, result.summary] = $.unpack($.tup("done", summary), 2);
        break;
      }
      yield* self._settle();
      if ($.t(self._after_repeat(changes0, result))) {
        break;
      }
    }
    if ($.t(self.interrupted.is_set())) {
      if (($.eq(result.status, "max_turns") && $.any((function* ($first) { for (const r of $.iter($first)) { yield $m.startswith(r, "user"); } })($.iter(self._interrupted_reasons()))))) {
        [result.status, result.summary] = $.unpack($.tup("stopped", "the user took over"), 2);
        self._log("takeover", $.kw({ turns: turn }));
      }
      $m.clear(self.interrupted);
      $m.clear(self._interrupt_reasons);
    }
    result.turns = turn;
    for (w of $.iter(self._watchers)) {
      w.cancel();
    }
    yield* asyncio.gather(...$.spread(self._watchers), $.kw({ return_exceptions: true }));
    self._watchers = [];
    yield* self._let_go_before_exit(("run ended: " + $.fmt(result.status)));
    self._release_held_input();
    result.timings = self.timings;
    for (t of $.iter(self.timings)) {
      self._log("timing", $.kw({ ...$.obj(t.to_dict()) }));
    }
    if (((honest = not_done_summary(result.status, result.error, self._refused_why)) != null)) {
      self._log("summary_not_done", $.kw({ claimed: $.attr(result, "summary") }));
      [result.claim, result.summary] = $.unpack($.tup(($.t($t33 = result.claim) ? $t33 : $.attr(result, "summary")), honest), 2);
    } else {
      settle_unaccepted_done(result);
    }
    settle_no_done_end(result);
    self._log("run_done", $.kw({ status: result.status, summary: $.attr(result, "summary"), claim: result.claim, turns: turn, commands: result.commands, error: result.error }));
    return result;
  }
});
$.classattr(Brain, "stops_on_refused_line", true);
$.staticmethod(Brain, "_hit_in");
$.staticmethod(Brain, "_strictest");
$.staticmethod(Brain, "_page_of");
$.staticmethod(Brain, "_same_key");
$.staticmethod(Brain, "_ask_new_container");
$.staticmethod(Brain, "_enters_return");
$.staticmethod(Brain, "_table_ahead");
$.staticmethod(Brain, "_key_line");
$.staticmethod(Brain, "_presses_focused");
$.staticmethod(Brain, "_named_field");
$.staticmethod(Brain, "_task_commit");
$.staticmethod(Brain, "_resends");
$.staticmethod(Brain, "_outside_target");
Brain.__module__ = "freefall.brain.loop";
export function _capture_time(frame) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame] = $.bindKw(arguments, ["frame"]);
  let t;
  t = frame.meta.get("captured");
  if (($.isinstance(t, $.bool) || !$.isinstance(t, $.or_($.int, $.float)) || !$.t(math.isfinite(t)))) {
    return null;
  }
  return $.float(t);
}
CONTRADICTED_PREFIXES = $.tup("model said done again after it was sent back, but ", "could not confirm the change: ", "the app does not show the task done: ");
export function not_done_summary(status, error, refused) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [status, error, refused] = $.bindKw(arguments, ["status", "error", "refused"]);
  if (refused === undefined) refused = null;
  let prefix, why;
  if (($.eq(status, "no_effect") && $.isinstance(refused, $.str) && $.t($m.strip(refused)))) {
    return ("Not done: " + $.fmt($m.strip(refused)));
  }
  if ((!$.eq(status, "unverified") || !$.isinstance(error, $.str))) {
    return null;
  }
  for (prefix of $.iter(CONTRADICTED_PREFIXES)) {
    if (($m.startswith(error, prefix) && $.t((why = $m.strip($.slice(error, $.len(prefix))))))) {
      if (($.eq(prefix, "could not confirm the change: ") && !$m.endswith(why, setting_value.NOT_STATE))) {
        return null;
      }
      return ("Not done: " + $.fmt(why));
    }
  }
  return null;
}
export function timing_table(timings) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [timings] = $.bindKw(arguments, ["timings"]);
  return $m.join("\n", [timing_header(), ...$.spread((function* ($first) { for (const t of $.iter($first)) { yield t.table_row(); } })($.iter(timings)))]);
}
export const $set = (name, value) => {
  switch (name) {
    case "not_text_control": not_text_control = value; break;
    case "produces_text": produces_text = value; break;
    case "stepped_focus": stepped_focus = value; break;
    case "without_text_field_advice": without_text_field_advice = value; break;
    case "_raw_terminal": _raw_terminal = value; break;
    case "_stdin_is_terminal": _stdin_is_terminal = value; break;
    case "typed_kind": typed_kind = value; break;
    case "_password_shaped": _password_shaped = value; break;
    case "_secret_named": _secret_named = value; break;
    case "_hide_digits": _hide_digits = value; break;
    case "_copied_start": _copied_start = value; break;
    case "_asks_kind": _asks_kind = value; break;
    case "toggle_task": toggle_task = value; break;
    case "_flagged": _flagged = value; break;
    case "menu_opener_key": menu_opener_key = value; break;
    case "menu_state": menu_state = value; break;
    case "suggestions_opened": suggestions_opened = value; break;
    case "verified_focus": verified_focus = value; break;
    case "_el_key": _el_key = value; break;
    case "_inside": _inside = value; break;
    case "_table_row": _table_row = value; break;
    case "table_change_backs": table_change_backs = value; break;
    case "pointer_after": pointer_after = value; break;
    case "cut_short_app_list": cut_short_app_list = value; break;
    case "settings_pane_unlisted": settings_pane_unlisted = value; break;
    case "moves_focus": moves_focus = value; break;
    case "pointer_refused_unposted": pointer_refused_unposted = value; break;
    case "keeps_app": keeps_app = value; break;
    case "sends_keys": sends_keys = value; break;
    case "open_address": open_address = value; break;
    case "distinct_frames": distinct_frames = value; break;
    case "chord_keys": chord_keys = value; break;
    case "shortcut_chords": shortcut_chords = value; break;
    case "_matches": _matches = value; break;
    case "private_drive_shortcut": private_drive_shortcut = value; break;
    case "global_shortcut": global_shortcut = value; break;
    case "windows_background_chord": windows_background_chord = value; break;
    case "_non_latin": _non_latin = value; break;
    case "_floor_commit_like": _floor_commit_like = value; break;
    case "show_task": show_task = value; break;
    case "plan_only": plan_only = value; break;
    case "_ad_skip_row": _ad_skip_row = value; break;
    case "_ad_time_left": _ad_time_left = value; break;
    case "admits_failure": admits_failure = value; break;
    case "linux_desktop_has_launcher": linux_desktop_has_launcher = value; break;
    case "_takes_text": _takes_text = value; break;
    case "is_search_field": is_search_field = value; break;
    case "is_message_field": is_message_field = value; break;
    case "norm_send": norm_send = value; break;
    case "same_app": same_app = value; break;
    case "names_app": names_app = value; break;
    case "looked_further": looked_further = value; break;
    case "not_found_unlooked": not_found_unlooked = value; break;
    case "select_all_wipe": select_all_wipe = value; break;
    case "_moves_a_file": _moves_a_file = value; break;
    case "move_never_ran": move_never_ran = value; break;
    case "_mail_subject_row": _mail_subject_row = value; break;
    case "money_words": money_words = value; break;
    case "unread_change": unread_change = value; break;
    case "not_finished": not_finished = value; break;
    case "settle_no_done_end": settle_no_done_end = value; break;
    case "settle_unaccepted_done": settle_unaccepted_done = value; break;
    case "_mono_to_session": _mono_to_session = value; break;
    case "say_so_far": say_so_far = value; break;
    case "element_report": element_report = value; break;
    case "no_remaining_lines": no_remaining_lines = value; break;
    case "_empty_queue": _empty_queue = value; break;
    case "_capture_time": _capture_time = value; break;
    case "not_done_summary": not_done_summary = value; break;
    case "timing_table": timing_table = value; break;
    case "TURN_WAIT_S": TURN_WAIT_S = value; break;
    case "RESULTS_WAIT_S": RESULTS_WAIT_S = value; break;
    case "DEICTIC": DEICTIC = value; break;
    case "GROUND_MAX_WORDS": GROUND_MAX_WORDS = value; break;
    case "LET_GO_TIMEOUT_S": LET_GO_TIMEOUT_S = value; break;
    case "FOCUS_UNCHECKED_HOLD": FOCUS_UNCHECKED_HOLD = value; break;
    case "CORNER_PX": CORNER_PX = value; break;
    case "HOLD_TURN_AFTER_S": HOLD_TURN_AFTER_S = value; break;
    case "HOLD_TEXT_REFUSED": HOLD_TEXT_REFUSED = value; break;
    case "NOT_TEXT_CONTROLS": NOT_TEXT_CONTROLS = value; break;
    case "FOCUS_NOT_TEXT": FOCUS_NOT_TEXT = value; break;
    case "MAX_NOT_TEXT_REFUSALS": MAX_NOT_TEXT_REFUSALS = value; break;
    case "HOLD_POINT_RECOVERIES": HOLD_POINT_RECOVERIES = value; break;
    case "_NON_TEXT_MODS": _NON_TEXT_MODS = value; break;
    case "HOLD_TURN_NOTE": HOLD_TURN_NOTE = value; break;
    case "PAGE_UNREADABLE_HINT": PAGE_UNREADABLE_HINT = value; break;
    case "TAKEOVER_IDLE_S": TAKEOVER_IDLE_S = value; break;
    case "KILL_POLL_S": KILL_POLL_S = value; break;
    case "DECIDE_TIMEOUT_S": DECIDE_TIMEOUT_S = value; break;
    case "DONE_RETRY_MAX_WAIT_S": DONE_RETRY_MAX_WAIT_S = value; break;
    case "REJECTED_FEEDBACK": REJECTED_FEEDBACK = value; break;
    case "NO_POST_INPUT_FRAME": NO_POST_INPUT_FRAME = value; break;
    case "UNCONFIRMED_STATUS": UNCONFIRMED_STATUS = value; break;
    case "ANSWER_KEY": ANSWER_KEY = value; break;
    case "ANSWER_GRACE_S": ANSWER_GRACE_S = value; break;
    case "PROMPT_MOUSE": PROMPT_MOUSE = value; break;
    case "RETURN_KEYCODES": RETURN_KEYCODES = value; break;
    case "STOPPED_BEFORE_SEND": STOPPED_BEFORE_SEND = value; break;
    case "NO_ACKNOWLEDGEMENT": NO_ACKNOWLEDGEMENT = value; break;
    case "FINDER_BUNDLE_ID": FINDER_BUNDLE_ID = value; break;
    case "FINDER_RETURN_NO_FIELD": FINDER_RETURN_NO_FIELD = value; break;
    case "FINDER_PRESS_SELECTS_ONLY": FINDER_PRESS_SELECTS_ONLY = value; break;
    case "STEPPED_FOCUS": STEPPED_FOCUS = value; break;
    case "STEPPED_CLICK_ADVICE": STEPPED_CLICK_ADVICE = value; break;
    case "TARGET_NOT_IN_FRONT": TARGET_NOT_IN_FRONT = value; break;
    case "TARGET_CLOSED": TARGET_CLOSED = value; break;
    case "TARGET_CLOSED_NAMES": TARGET_CLOSED_NAMES = value; break;
    case "CLICK_TARGET_CLOSED": CLICK_TARGET_CLOSED = value; break;
    case "CLICK_TARGET_GONE": CLICK_TARGET_GONE = value; break;
    case "PLANNED_IS_TERMINAL": PLANNED_IS_TERMINAL = value; break;
    case "PLANNED_CLOSED": PLANNED_CLOSED = value; break;
    case "OFF_TASK_APP": OFF_TASK_APP = value; break;
    case "PLANNED_REPLACED": PLANNED_REPLACED = value; break;
    case "SHELL_KEYS": SHELL_KEYS = value; break;
    case "SHELL_KEY_WAIT_S": SHELL_KEY_WAIT_S = value; break;
    case "SURFACE_CLOSED": SURFACE_CLOSED = value; break;
    case "SURFACE_CLOSED_FEEDBACK": SURFACE_CLOSED_FEEDBACK = value; break;
    case "RUN_BOX_HINT": RUN_BOX_HINT = value; break;
    case "RETARGET_WAIT_S": RETARGET_WAIT_S = value; break;
    case "UNLISTED_CLICK_HOLD_S": UNLISTED_CLICK_HOLD_S = value; break;
    case "AFTER_ACK_FRAME_S": AFTER_ACK_FRAME_S = value; break;
    case "ADOPT_NEVER": ADOPT_NEVER = value; break;
    case "RETARGET_POLL_S": RETARGET_POLL_S = value; break;
    case "REFUSED_TURNS_LIMIT": REFUSED_TURNS_LIMIT = value; break;
    case "REFUSED_STUCK": REFUSED_STUCK = value; break;
    case "STILL_TURNS_LIMIT": STILL_TURNS_LIMIT = value; break;
    case "STILL_VERBS": STILL_VERBS = value; break;
    case "STILL_SAY_WAIT_MS": STILL_SAY_WAIT_MS = value; break;
    case "STILL_STUCK": STILL_STUCK = value; break;
    case "OPEN_AGAIN_S": OPEN_AGAIN_S = value; break;
    case "SAME_LINE_LIMIT": SAME_LINE_LIMIT = value; break;
    case "SAME_LINE_QUIET_S": SAME_LINE_QUIET_S = value; break;
    case "FRESH_SCREEN_WAIT_S": FRESH_SCREEN_WAIT_S = value; break;
    case "FOCUS_MOVER_FEEDBACK": FOCUS_MOVER_FEEDBACK = value; break;
    case "CLICK_THEN_TYPE_FEEDBACK": CLICK_THEN_TYPE_FEEDBACK = value; break;
    case "SAME_LINE_VERBS": SAME_LINE_VERBS = value; break;
    case "START_HOLD_S": START_HOLD_S = value; break;
    case "START_HOLD_POLL_S": START_HOLD_POLL_S = value; break;
    case "START_KEPT_OPEN": START_KEPT_OPEN = value; break;
    case "START_LAUNCH_WAIT_S": START_LAUNCH_WAIT_S = value; break;
    case "START_RESULTS_MIN_S": START_RESULTS_MIN_S = value; break;
    case "START_RESULTS_QUIET_S": START_RESULTS_QUIET_S = value; break;
    case "START_RESULTS_MAX_S": START_RESULTS_MAX_S = value; break;
    case "START_KEPT_OPEN_FEEDBACK": START_KEPT_OPEN_FEEDBACK = value; break;
    case "TYPE_UNVERIFIED_FEEDBACK": TYPE_UNVERIFIED_FEEDBACK = value; break;
    case "SCREEN_SETTLE_EVERY_S": SCREEN_SETTLE_EVERY_S = value; break;
    case "SCREEN_SETTLE_READS": SCREEN_SETTLE_READS = value; break;
    case "SCREEN_SETTLE_AT_MOST_S": SCREEN_SETTLE_AT_MOST_S = value; break;
    case "SCREEN_FRAME_WAIT_S": SCREEN_FRAME_WAIT_S = value; break;
    case "TABLE_FRAME_WAIT_S": TABLE_FRAME_WAIT_S = value; break;
    case "SCREEN_MOVED_WHY": SCREEN_MOVED_WHY = value; break;
    case "SCREEN_MOVED_FEEDBACK": SCREEN_MOVED_FEEDBACK = value; break;
    case "BACKGROUND_OPENED": BACKGROUND_OPENED = value; break;
    case "DRIVE_OPENED": DRIVE_OPENED = value; break;
    case "TEXT_ROLES": TEXT_ROLES = value; break;
    case "MAC_TYPE_ROLES": MAC_TYPE_ROLES = value; break;
    case "CONTAINING_ACTIONABLE": CONTAINING_ACTIONABLE = value; break;
    case "PROMOTE_BLOCKING_ROLES": PROMOTE_BLOCKING_ROLES = value; break;
    case "PROMOTED_NO_INPUT_CODES": PROMOTED_NO_INPUT_CODES = value; break;
    case "SECURE_FOCUS_REASON": SECURE_FOCUS_REASON = value; break;
    case "EDIT_ROLES": EDIT_ROLES = value; break;
    case "BACK_WINDOW_FIELD": BACK_WINDOW_FIELD = value; break;
    case "TYPED_BEHIND": TYPED_BEHIND = value; break;
    case "_EDGE_PUNCT": _EDGE_PUNCT = value; break;
    case "_DIGIT_RUN": _DIGIT_RUN = value; break;
    case "_LONE_CODE": _LONE_CODE = value; break;
    case "READBACK_FOCUS_WAIT_S": READBACK_FOCUS_WAIT_S = value; break;
    case "_TOGGLE_TASK": _TOGGLE_TASK = value; break;
    case "_REMIND_TO": _REMIND_TO = value; break;
    case "MENU_STATES": MENU_STATES = value; break;
    case "LIST_STATES": LIST_STATES = value; break;
    case "WINDOW_STATES": WINDOW_STATES = value; break;
    case "SELECTED_STATES": SELECTED_STATES = value; break;
    case "MENU_OPENER_AGAIN": MENU_OPENER_AGAIN = value; break;
    case "NO_MENU_CHANGE_VERBS": NO_MENU_CHANGE_VERBS = value; break;
    case "SUGGESTIONS_OPENED": SUGGESTIONS_OPENED = value; break;
    case "SUGGESTIONS_FEEDBACK": SUGGESTIONS_FEEDBACK = value; break;
    case "RowRedraw": RowRedraw = value; break;
    case "ROW_CHANGED_NOTE": ROW_CHANGED_NOTE = value; break;
    case "ROW_UNCHANGED_NOTE": ROW_UNCHANGED_NOTE = value; break;
    case "_CLOCK_TEXT": _CLOCK_TEXT = value; break;
    case "UNPOSTED_POINTER_VERBS": UNPOSTED_POINTER_VERBS = value; break;
    case "GAVE_KEYBOARD_BACK": GAVE_KEYBOARD_BACK = value; break;
    case "BrainConfig": BrainConfig = value; break;
    case "SESSION_COMBOS_MACOS": SESSION_COMBOS_MACOS = value; break;
    case "SYSTEM_COMBOS_MACOS": SYSTEM_COMBOS_MACOS = value; break;
    case "GLOBAL_COMBOS": GLOBAL_COMBOS = value; break;
    case "EXACT_COMBOS": EXACT_COMBOS = value; break;
    case "SCREENSHOT_COMBOS": SCREENSHOT_COMBOS = value; break;
    case "WINDOWS_BACKGROUND_MODIFIERS": WINDOWS_BACKGROUND_MODIFIERS = value; break;
    case "WINDOWS_BACKGROUND_CHORD_HOW": WINDOWS_BACKGROUND_CHORD_HOW = value; break;
    case "CHAT_APPS": CHAT_APPS = value; break;
    case "SEND_TASK": SEND_TASK = value; break;
    case "NON_CHAT_APPS": NON_CHAT_APPS = value; break;
    case "SEND_TARGET": SEND_TARGET = value; break;
    case "UNNAMED_POINT": UNNAMED_POINT = value; break;
    case "HIT_ROLES": HIT_ROLES = value; break;
    case "VALUE_NAMED_ROLES": VALUE_NAMED_ROLES = value; break;
    case "VALUE_NAME_CHARS": VALUE_NAME_CHARS = value; break;
    case "VALUE_COMMITS": VALUE_COMMITS = value; break;
    case "VALUE_MONEY": VALUE_MONEY = value; break;
    case "COMMIT_TASK": COMMIT_TASK = value; break;
    case "FLOOR_COMMIT_CONTROL": FLOOR_COMMIT_CONTROL = value; break;
    case "FLOOR_SEEK": FLOOR_SEEK = value; break;
    case "FLOOR_PLAY": FLOOR_PLAY = value; break;
    case "TASK_COMMIT_ASK": TASK_COMMIT_ASK = value; break;
    case "COMMIT_KINDS": COMMIT_KINDS = value; break;
    case "NAMES_SEND": NAMES_SEND = value; break;
    case "PAY_TASK": PAY_TASK = value; break;
    case "MAIL_APPS": MAIL_APPS = value; break;
    case "MAIL_ONLY_APPS": MAIL_ONLY_APPS = value; break;
    case "MAIL_FIELD_NAME": MAIL_FIELD_NAME = value; break;
    case "MAIL_APP_FIELD_NAME": MAIL_APP_FIELD_NAME = value; break;
    case "MULTILINE_ROLES": MULTILINE_ROLES = value; break;
    case "SHOWN_NAME_KEYS": SHOWN_NAME_KEYS = value; break;
    case "SEARCH_FIELD": SEARCH_FIELD = value; break;
    case "MESSAGE_FIELD": MESSAGE_FIELD = value; break;
    case "COMPOSER_NAME": COMPOSER_NAME = value; break;
    case "SHOW_TASK": SHOW_TASK = value; break;
    case "FIND_TASK": FIND_TASK = value; break;
    case "ACTION_AFTER": ACTION_AFTER = value; break;
    case "MARK_TASK": MARK_TASK = value; break;
    case "MARK_ACTION": MARK_ACTION = value; break;
    case "PLAN_SAY": PLAN_SAY = value; break;
    case "QUESTION_TASK": QUESTION_TASK = value; break;
    case "ADMITS_FAILURE": ADMITS_FAILURE = value; break;
    case "STOPPED_SUMMARY": STOPPED_SUMMARY = value; break;
    case "STOP_TASK": STOP_TASK = value; break;
    case "QUOTED": QUOTED = value; break;
    case "ADMITS_FAILURE_ERROR": ADMITS_FAILURE_ERROR = value; break;
    case "REWORDED_DONE_ERROR": REWORDED_DONE_ERROR = value; break;
    case "AD_HOLDS_MAX": AD_HOLDS_MAX = value; break;
    case "AD_WAIT_ALL_S": AD_WAIT_ALL_S = value; break;
    case "AD_HOLD_SKIP": AD_HOLD_SKIP = value; break;
    case "AD_HOLD_WAIT": AD_HOLD_WAIT = value; break;
    case "AD_HOLD_PAUSED": AD_HOLD_PAUSED = value; break;
    case "_SKIP_AD": _SKIP_AD = value; break;
    case "_CLOCK_PAIR": _CLOCK_PAIR = value; break;
    case "_SPOKEN_PAIR": _SPOKEN_PAIR = value; break;
    case "RETURN_KEYS": RETURN_KEYS = value; break;
    case "APP_SEARCH_COMBOS": APP_SEARCH_COMBOS = value; break;
    case "ADDRESS_BAR_COMBOS": ADDRESS_BAR_COMBOS = value; break;
    case "APP_SEARCH_APPS": APP_SEARCH_APPS = value; break;
    case "LAUNCHER_DESKTOPS": LAUNCHER_DESKTOPS = value; break;
    case "OPENER_KEYS": OPENER_KEYS = value; break;
    case "OPENER_COMBOS": OPENER_COMBOS = value; break;
    case "FRONT_TABLE_ROWS": FRONT_TABLE_ROWS = value; break;
    case "DESKTOP_SHELLS": DESKTOP_SHELLS = value; break;
    case "ALREADY_IN_FRONT": ALREADY_IN_FRONT = value; break;
    case "SAVE_SHEET_OPEN": SAVE_SHEET_OPEN = value; break;
    case "NEW_FOLDER_SHOWN": NEW_FOLDER_SHOWN = value; break;
    case "UNTITLED_FOLDER": UNTITLED_FOLDER = value; break;
    case "QUICK_EVENT_IDS": QUICK_EVENT_IDS = value; break;
    case "QUICK_EVENT_REFUSED": QUICK_EVENT_REFUSED = value; break;
    case "NEW_EVENT_KEY_REFUSED": NEW_EVENT_KEY_REFUSED = value; break;
    case "HOME_FOLDER_HINT": HOME_FOLDER_HINT = value; break;
    case "SETTINGS_PANES": SETTINGS_PANES = value; break;
    case "SETTINGS_PANE_HINT": SETTINGS_PANE_HINT = value; break;
    case "SETTINGS_PANE_UNLISTED": SETTINGS_PANE_UNLISTED = value; break;
    case "SETTINGS_TEXT_ROW_CLICK": SETTINGS_TEXT_ROW_CLICK = value; break;
    case "PRESSED_TEXT": PRESSED_TEXT = value; break;
    case "SENT_CLAIM_FEEDBACK": SENT_CLAIM_FEEDBACK = value; break;
    case "SENT_CLAIM_END": SENT_CLAIM_END = value; break;
    case "RISKY_STEP_PENDING": RISKY_STEP_PENDING = value; break;
    case "RISKY_STEP_FEEDBACK": RISKY_STEP_FEEDBACK = value; break;
    case "DONE_FRAME_STALE": DONE_FRAME_STALE = value; break;
    case "DONE_FRAME_STALE_FEEDBACK": DONE_FRAME_STALE_FEEDBACK = value; break;
    case "_SEND_TASK": _SEND_TASK = value; break;
    case "SEND_NOT_RUN": SEND_NOT_RUN = value; break;
    case "COMPOSE_OPEN": COMPOSE_OPEN = value; break;
    case "COMPOSE_OPEN_FEEDBACK": COMPOSE_OPEN_FEEDBACK = value; break;
    case "COMPOSE_AFTER_SEND": COMPOSE_AFTER_SEND = value; break;
    case "COMPOSE_AFTER_SEND_FEEDBACK": COMPOSE_AFTER_SEND_FEEDBACK = value; break;
    case "SEND_NOT_RUN_FEEDBACK": SEND_NOT_RUN_FEEDBACK = value; break;
    case "_QUESTION_TASK": _QUESTION_TASK = value; break;
    case "_NOT_FOUND_SAY": _NOT_FOUND_SAY = value; break;
    case "NOT_FOUND_UNLOOKED": NOT_FOUND_UNLOOKED = value; break;
    case "NOT_FOUND_FEEDBACK": NOT_FOUND_FEEDBACK = value; break;
    case "_LOOK_KEYS": _LOOK_KEYS = value; break;
    case "_CLEAR_ALL_TASK": _CLEAR_ALL_TASK = value; break;
    case "_INTO_FOLDER_TASK": _INTO_FOLDER_TASK = value; break;
    case "_DELETE_KEYS": _DELETE_KEYS = value; break;
    case "_MOVE_CHORDS": _MOVE_CHORDS = value; break;
    case "SELECT_ALL_WIPE": SELECT_ALL_WIPE = value; break;
    case "SELECT_ALL_WIPE_FEEDBACK": SELECT_ALL_WIPE_FEEDBACK = value; break;
    case "MOVE_NEVER_RAN": MOVE_NEVER_RAN = value; break;
    case "MOVE_NEVER_RAN_FEEDBACK": MOVE_NEVER_RAN_FEEDBACK = value; break;
    case "PRESS_NO_CHANGE": PRESS_NO_CHANGE = value; break;
    case "NOT_CONTROLS": NOT_CONTROLS = value; break;
    case "POPUP_ROLES": POPUP_ROLES = value; break;
    case "AD_PLAYER_PRESS": AD_PLAYER_PRESS = value; break;
    case "AD_SKIP_LISTED": AD_SKIP_LISTED = value; break;
    case "UNDO_SEND_NOTE": UNDO_SEND_NOTE = value; break;
    case "MAIL_SUBJECT_TITLE": MAIL_SUBJECT_TITLE = value; break;
    case "MAIL_BODY_CLICK": MAIL_BODY_CLICK = value; break;
    case "RESULT_ROW_PX": RESULT_ROW_PX = value; break;
    case "LINK_ROLES": LINK_ROLES = value; break;
    case "RESULT_ROW_CLICK": RESULT_ROW_CLICK = value; break;
    case "EDGE_PRESS_PX": EDGE_PRESS_PX = value; break;
    case "EDGE_PRESS_PAST_PX": EDGE_PRESS_PAST_PX = value; break;
    case "EDGE_PRESS_SCREEN_PX": EDGE_PRESS_SCREEN_PX = value; break;
    case "EDGE_PRESS_ROLES": EDGE_PRESS_ROLES = value; break;
    case "WEB_AREA_ROLES": WEB_AREA_ROLES = value; break;
    case "EDGE_PRESS": EDGE_PRESS = value; break;
    case "EDGE_CLICK": EDGE_CLICK = value; break;
    case "FOCUS_MOVER_SAME_KEY": FOCUS_MOVER_SAME_KEY = value; break;
    case "NOTHING_COPIED_NOTE": NOTHING_COPIED_NOTE = value; break;
    case "COPIED_TEXT_CHARS": COPIED_TEXT_CHARS = value; break;
    case "COPIED_TEXT_NOTE": COPIED_TEXT_NOTE = value; break;
    case "HELP_SEARCH_FIELD": HELP_SEARCH_FIELD = value; break;
    case "HELP_SEARCH_NOTE": HELP_SEARCH_NOTE = value; break;
    case "COPIED_COUNT_NOTE": COPIED_COUNT_NOTE = value; break;
    case "REMINDERS_DATE_NOTE": REMINDERS_DATE_NOTE = value; break;
    case "SENT_ONCE_NOTE": SENT_ONCE_NOTE = value; break;
    case "SLIDER_PERCENT": SLIDER_PERCENT = value; break;
    case "SLIDER_TARGET_NOTE": SLIDER_TARGET_NOTE = value; break;
    case "TEXT_FIELD_ROLES": TEXT_FIELD_ROLES = value; break;
    case "QUICK_EVENT_NOTE": QUICK_EVENT_NOTE = value; break;
    case "SLIDER_ROLES": SLIDER_ROLES = value; break;
    case "SLIDER_DRAG_NOTE": SLIDER_DRAG_NOTE = value; break;
    case "NO_SUCH_COMMAND": NO_SUCH_COMMAND = value; break;
    case "NO_SUCH_COMMAND_NOTE": NO_SUCH_COMMAND_NOTE = value; break;
    case "COPY_SELECTION_NOTE": COPY_SELECTION_NOTE = value; break;
    case "STALE_HINT_MARK": STALE_HINT_MARK = value; break;
    case "STALE_FOCUSED_FIELD": STALE_FOCUSED_FIELD = value; break;
    case "POPUP_NO_MENU": POPUP_NO_MENU = value; break;
    case "INSPECT_TURNS_NOTE": INSPECT_TURNS_NOTE = value; break;
    case "INSPECT_TURNS_AGAIN": INSPECT_TURNS_AGAIN = value; break;
    case "INSPECT_NOTE": INSPECT_NOTE = value; break;
    case "INSPECT_AGAIN": INSPECT_AGAIN = value; break;
    case "INSPECT_TEXT_ROWS": INSPECT_TEXT_ROWS = value; break;
    case "INSPECT_TEXT_CHARS": INSPECT_TEXT_CHARS = value; break;
    case "COPY_IS_PICTURE": COPY_IS_PICTURE = value; break;
    case "FOLDER_APPS": FOLDER_APPS = value; break;
    case "FOLDER_NOT_APP": FOLDER_NOT_APP = value; break;
    case "RELOAD_FIRST": RELOAD_FIRST = value; break;
    case "_MONEY_EXTRA": _MONEY_EXTRA = value; break;
    case "_PAYMENT_ASKS": _PAYMENT_ASKS = value; break;
    case "RELOAD_KEYS": RELOAD_KEYS = value; break;
    case "PAGE_FAILED": PAGE_FAILED = value; break;
    case "RunResult": RunResult = value; break;
    case "UNACCEPTED_DONE": UNACCEPTED_DONE = value; break;
    case "NOT_FINISHED": NOT_FINISHED = value; break;
    case "COULD_NOT_CONFIRM": COULD_NOT_CONFIRM = value; break;
    case "READ_WRONG_STATE": READ_WRONG_STATE = value; break;
    case "OUT_OF_STEPS": OUT_OF_STEPS = value; break;
    case "Printer": Printer = value; break;
    case "FrameSource": FrameSource = value; break;
    case "CommandSink": CommandSink = value; break;
    case "SAY_STREAM_GAP_S": SAY_STREAM_GAP_S = value; break;
    case "SayStream": SayStream = value; break;
    case "Brain": Brain = value; break;
    case "CONTRADICTED_PREFIXES": CONTRADICTED_PREFIXES = value; break;
    default: throw new $.AttributeError(name);
  }
};
