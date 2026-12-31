import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as asyncio from "../../py/asyncio.js";
import * as bisect from "../../py/bisect.js";
import * as math from "../../py/math.js";
import * as re from "../../py/re.js";
import * as time from "../../py/time.js";
import * as unicodedata from "../../py/unicodedata.js";
import * as q from "../decide/base.js";
import * as perm from "./permission_prompts.js";
import { replace } from "../../py/dataclasses.js";
import { ELEMENT_VERBS, NAME_KEYS, command_element, describe_command, element_describe, element_dialog, element_name, element_names, element_role, quote } from "../commands.js";
import { MalformedDecision } from "../decide/base.js";
import { failure_class, refusal_class } from "../decide/failure.js";
import { BACKS_OUT, MILD, SORTED_ORDER, LocalDecider, empties_bin, empty_label, names_bin, normalize, readings, risky, strip_marks, unread_words } from "../decide/local.js";
import { SECRET_FIELD_NAME, TEXT_KEYS } from "../elements.js";
import { resolve_platform } from "../platforms.js";
import { remember as remember_typed, scrub_secrets } from "../typed_text.js";
import { EFFECTS, NOT_PRESSED, chord_action, host_names, id_action, request_names, system_context, title_action } from "./system_items.js";
import { ask_line } from "./terminal.js";
export const __name__ = "freefall.safety.gate";
export let _SHELL, _FETCH, _INTERP, _PS, _STDIN, _END, _STDIN_INTERP, _WRAP, _PIPE, _PATH, _TARGET, _INTERP_TARGET, _PAREN_OPEN, _OPEN, _STARTER, _PLAIN_BETWEEN, _NEXT_PAREN_SUBST, _INTERP_HEAD, _INTERP_NEXT, _INTERP_RUNS, _BETWEEN, _REMOTE_SCRIPT, _RM_AT, _RM_RECURSIVE_OR_ALL, _CMD_AT, _CMD_END, _POWER, _ROOT_OR_HOME, _NOT_OWNER, _RECURSIVE_ROOT, _FIND_DELETE, _DD_DEVICE, _DECODE, _NOT_DECODE, _PLAIN_BETWEEN_NO_HIT, _NEXT_SUBST, _DECODE_RUNS, _RUNS_FETCH_OUTPUT, _SSH_KEY, DENY_TEXT, _WIN_COMMANDS, _PS_DASH, _PS_VALUED, _ARGS_SEP, _WIN_SHELL, _WIN_START_WORD, _WIN_START, _START_AFTER, _CMD_WORD, _CMD_FLOW, _PS_ENCODED, _PS_RUNS_ENCODED, _DEFENDER_OFF, _INVISIBLE_MARKS, _MARKS, WINDOWS_DENY_TEXT, WINDOWS_DENY_TEXT_V1, WINDOWS_ASK_TEXT, DEFENDER_REASON, _DEFENDER_ARM_V1, WINDOWS_DENY_TEXT_ANYWHERE, _PROSE_CHARS, _NOT_PROSE_BEFORE_START, _WIN_COMMAND, _WIN_GAP, WINDOWS_DENY_COMMAND, _WIN_DASH, _WIN_ENCODED, _WIN_VALUED, _WIN_PS_WORD, _WIN_CMD_WORD, _WIN_PLAIN_VALUE, _WIN_QUOTED_VALUE, _WIN_PS_VALUE, _WIN_PS_TAIL, WINDOWS_DENY_LAUNCH, WIN_COMMAND_WORD, WIN_SHELL_WORD, _WIN_VARS, _WIN_SPLIT_VAR, _PS_STRING, _PS_BUILT_CALL, _CARET, _CMD_QUOTE_CARET, LINE_BREAKS, _BREAKS, _AGENT_PATH, _FREEFALL_AGENT, _FREEFALL_AGENT_V1, _COMMAND_LEAD, _COMMAND_END, _QUOTED, _CHECKS_OFF, _CONTINUATION, WINDOWS_CONFIRM_COMBOS, WINDOWS_SYSTEM_COMBOS, SYSTEM_REASON, CLOSE_COMBOS, CLOSE_TAB_BROWSERS, _CLOSE_VERB, _CLOSE_PLEASE, _CLOSE_DET, _CLOSE_ADJ, _CLOSE_TAB, _CLOSE_WINDOW, CLOSE_TAB_TASK, WINDOWS_CLOSE_COMBOS, CLOSE_REASON, SYSTEM_NAMES, _ANSI_C_KEEP, _ANSI_C_SIMPLE, _HEX, _OCTAL, _ANSI_C_DIGITS, _WORD_START, _CMD_SEP, _LEAD_WORDS, _END_WORDS, _ANSI_C_V1, _ANSI_C_V1_ESCAPE, ESCAPED_REASON, READINGS_SEP, _SUBST_BLANK, _EMPTY_PARAMS, _LIT_WORDS, _LIT_VALUE, _LITERAL_OUTPUT, _ASSIGN, _VAR_USE, _MAX_ASSIGNED, _LINE_SPLIT, _COMMAND_LIST_SPLIT, _WORD, _SAVE_TOKEN, _FETCH_NAMES, _OUTPUT_OPTION, _ATTACHED_OUTPUT, _RUNNER_NAME, _WRAP_NAME, _WRAP_ARG, _ASCII_LOWER, CONFIRM_COMBOS, SEND_COMBOS, WINDOWS_SEND_COMBOS, FOCUS_KEYS, RETURN_CHORDS, SAFE_KEYS, DELETE_KEYS, DELETE_REASON, TEXT_INPUT_ROLES, TERMINAL_ROLES, SINGLE_LINE_ROLES, ADDRESS_BAR_IDS, ADDRESS_BAR_NAMES, SAFARI_BAR_NAME, _SCRIPT_SCHEME, SCRIPT_BAR_REASON, NEW_LAYER_BACKS_OUT, NEW_LAYER_DEFAULT_NAMES, _SEND_BUTTON, _SAVE_PANEL, _SAVE_BUTTON, _FILE_FORMAT, _SHARE_WORDS, _SEARCH_BOX_ROLES, _SEARCH_BOX_SENDS, _COMPOSE_WORDS, DOCUMENT_APPS, CODE_EDITOR_APPS, EDITOR_APPS, MULTILINE_ROLES, MULTILINE_REASON, CODE_EDITOR_AREA, CHAT_LIKE, TERMINAL_LIKE, TERMINAL_APPS, SHELL_LINE_APPS, NO_LINE_ROLES, MODIFIER_KEYS, CHORD_MODIFIERS, REPORTED_FOCUS, BUTTON_ROLES, TYPED_LINE_CAP, TYPED_LINE_NOTE, TypedLine, UNSEEN_KEYS, UNSEEN_KEY_CHORDS, UNSEEN_LINE_REASON, SAFE_COMBOS, WINDOWS_SAFE_COMBOS, CHECK_VERBS, TEXT_VERBS, FAST_INPUT_ROLES, FAST_VERBS, AX_FOCUS_FAILED, UNKNOWN_FOCUS, SECURE_FIELD, _SENSITIVE_LATIN, _SENSITIVE_OTHER, SENSITIVE_FIELD, _PASS_SEP, _CREDENTIAL_NAMES, _SIGNATURE_NAMES, _PAYMENT_NAMES, SIGNATURE, _AMOUNT, _PRICE, _WHOLE_PAYMENT, ALWAYS_ASK_NAMES, _PIN, _NOT_ALWAYS, SECURE_ROLES, _CELL_ROLES, _TEXT_ROLES, _NAV_ROLES, _FIELD_ROLES, _NAV_NOUNS, _PRESS_ONLY, _FREE_TEXT, _CREDENTIALS_MASK, _PASSWORD_NAME, _CARD_FIELD, _WEAK, _DIALOG_PASSES, _DIALOG_SETTINGS, _GENERIC_WORD, _GENERIC_JOIN, _GENERIC_TRIM, _CHARGED, _CHARGE_WEAK, _NOT_CHARGE, _REFUND, _CHARGE_AMOUNT, _CHARGE_AMOUNT_RX, _RECURRING_PRICE, TEXT_FIELD_ROLES, _SEND_ACT, _DELETE_ACT, _LABEL_ROLES, EDIT_KEYS, KNOWN_SECRET, _ACT_ROLES, _LINK_WORDS, _CONTROL_ROLES, _UNREAD_CONTROLS, TAB_UNREAD, BREAK_UNREAD, _KNOWN_SCRIPTS, Verdict, PROMPT_TITLE_CHARS, GATE_MAIN, GATE_FLOOR, FLOOR_BACKEND, FLOOR_ALLOW, FLOOR_UNASKED_NOTE, FLOOR_UNASKED, _TASK_SIGNS_OR_PAYS, _FLOOR_BOOKS, _FLOOR_INVITES, _FLOOR_COMPOSER, FLOOR_CHAT_APPS, _FLOOR_TASK, _CONTEXT_AFTER_TASK, _PAST_SENT, UNKNOWN_IN_FLOOR_TASK, UNKNOWN_UNTASKED, _FLOOR_SEND_WORDS, _CLOSE_KINDS, _QUIT_WORD, _CLOSE_WORD, _TAB_WORD, _WINDOW_WORD, _MANY_CLOSES, _CHROME_IDS, _EDGE_IDS, _VSCODE_IDS, _TASK_APP_IDS, _TASK_APP_WORD, _BAR_KEEP_KEYS, _BAR_KEEP_CHORDS, _FLOOR_BROWSER_IDS, _WEB_APP_ID, FLOOR_RETURN_SAFE_APPS, _NAV_FORWARD, _APP_SWITCH_KEYS, _SERVICE_CHORDS, _NAV_BACK, _WEB_CHAT_MAIL, WEB_CHAT_MAIL, send_screen, _MAIL_APPS, _NAV_ARROW_ROLES, _FORMAT_ONLY, FORMAT_TEXT_APPS, _CHANGE_SIGN, CALCULATOR_APPS, _SHELL_TITLE, _FILTER_NAME, SafetyGate;
_SHELL = "(?:(?:ba|z|da|k|a|c|tc|mk|ya)?sh|fish)\\b";
_FETCH = "\\b(?:curl|wget)\\b";
_INTERP = "(?:python[0-9.]*|perl[0-9.]*|ruby|node(?:js)?|php[0-9.]*|osascript)\\b";
_PS = "(?:pwsh|powershell)(?:\\.exe)?\\b";
_STDIN = "(?:-|/dev/stdin|/dev/fd/0|/proc/self/fd/0)(?=\\s|$|[;&|)])";
_END = "(?=\\s*+(?:[;&|)#\\r\\n]|[0-9]*+>(?!=)|$))";
_STDIN_INTERP = ($.fmt(_INTERP) + "(?:\\s++(?:-(?![a-z0-9]*[cemrp])[a-z0-9]++|--(?!eval|print|command)[\\w-]++))*+(?:(?:\\s++--)?\\s++" + $.fmt(_STDIN) + "|" + $.fmt(_END) + ")|" + $.fmt(_PS) + "(?:\\s++-(?!(?:c|command|commandwithargs|cwa|e|ec|encodedcommand|f|file)\\b)\\w++(?:\\s++(?!-)[^\\s;&|()<>]++)?)*+(?:\\s++(?:-(?:c|command|f|file)\\s++)?" + $.fmt(_STDIN) + "|" + $.fmt(_END) + ")");
_WRAP = "(?:env|command|exec|nohup|xargs|busybox|nice|setsid|time|stdbuf|timeout|sudo|doas|caffeinate|unbuffer|arch|ionice|chrt|flock|parallel|taskset|unshare)";
_PIPE = "(?<!\\|)(?<!\\|\\s)\\|(?!\\|)&?";
_PATH = "[^\\s|;&()<>`]*/";
_TARGET = ("(?:[({]\\s*+)*+(?:(?:(?:" + $.fmt(_PATH) + ")?" + $.fmt(_WRAP) + "\\b[^|;&()\\r\\n]*?\\s)?(?:(?:" + $.fmt(_PATH) + ")?" + $.fmt(_SHELL) + "|[\\\"']?\\$\\{?SHELL\\b|(?:source|\\.)\\s++(?:/dev/stdin|/dev/fd/0|/proc/self/fd/0|-)(?=\\s|$|[;&|)])|\\\"[^\\\"\\r\\n]*/" + $.fmt(_SHELL) + "\\\"|'[^'\\r\\n]*/" + $.fmt(_SHELL) + "'|(?:`|\\$\\()[^`)|;&\\r\\n]*?\\b" + $.fmt(_SHELL) + ")|(?:(?:" + $.fmt(_PATH) + ")?" + $.fmt(_WRAP) + "\\b(?:\\s++(?:-[^\\s]++|[0-9.]++|(?!-)[^\\s/|;&()]*+/[^\\s]*+))*\\s++)?(?:" + $.fmt(_PATH) + ")?[\\w.-]*+(?:[?*]|\\[[^\\]\\s/]++\\])[\\w.?*\\[\\]-]*+(?=\\s|$|[;&|)]))");
_INTERP_TARGET = ("(?:[({]\\s*+)*+(?:(?:" + $.fmt(_PATH) + ")?" + $.fmt(_WRAP) + "\\b[^|;&()\\r\\n]*?\\s)?(?:" + $.fmt(_PATH) + ")?(?:" + $.fmt(_STDIN_INTERP) + ")");
_PAREN_OPEN = "(?:\\$\\(|<\\(|(?<![\\w\\]])=\\()";
_OPEN = ("(?:" + $.fmt(_PAREN_OPEN) + "|`)");
_STARTER = ("(?:\\b" + $.fmt(_SHELL) + "|\\beval\\b|\\bsource\\b|(?:^|(?<=[\\s;&|(]))\\.(?=\\s))");
_PLAIN_BETWEEN = ("(?:(?!" + $.fmt(_OPEN) + "|" + $.fmt(_STARTER) + ")[^;&|\\r\\n)])*+");
_NEXT_PAREN_SUBST = ($.fmt(_STARTER) + $.fmt(_PLAIN_BETWEEN) + $.fmt(_PAREN_OPEN));
_INTERP_HEAD = ("(?<!-)\\b(?:" + $.fmt(_INTERP) + "|" + $.fmt(_PS) + ")(?:\\s++-[\\w-]++)*+(?:\\s++-(?=\\s))?(?:\\s*+(?:<<<|<)\\s*+|\\s++)[\\\"']?" + $.fmt(_OPEN));
_INTERP_NEXT = ("(?<!-)\\b(?:" + $.fmt(_INTERP) + "|" + $.fmt(_PS) + ")(?:\\s++-(?:(?!" + $.fmt(_FETCH) + ")[\\w-])++)*+(?:\\s++-(?=\\s))?(?:\\s*+(?:<<<|<)\\s*+|\\s++)[\\\"']?" + $.fmt(_PAREN_OPEN));
_INTERP_RUNS = ($.fmt(_INTERP_HEAD) + "(?:(?!" + $.fmt(_INTERP_NEXT) + ")[^)`])*?" + $.fmt(_FETCH));
_BETWEEN = ("(?:(?!" + $.fmt(_OPEN) + "|" + $.fmt(_STARTER) + ")[^;&|\\r\\n]|" + $.fmt(_PAREN_OPEN) + "(?:(?!" + $.fmt(_NEXT_PAREN_SUBST) + ")[^)])*+\\)|`[^`]*+`)*?");
_REMOTE_SCRIPT = ($.fmt(_FETCH) + "(?:(?!" + $.fmt(_FETCH) + ")[^\\r\\n])*?(?:" + $.fmt(_PIPE) + "|>\\()\\s*+" + $.fmt(_TARGET) + "|" + $.fmt(_FETCH) + "\\s++[^|\\s](?:(?!" + $.fmt(_FETCH) + ")[^\\r\\n])*?(?:" + $.fmt(_PIPE) + "|>\\()\\s*+" + $.fmt(_INTERP_TARGET) + "|" + $.fmt(_INTERP_RUNS));
_RM_AT = "(?:^|[;&|(`\\s/])(?<!\\bgit[ \\t])(?<!\\bgit[ \\t]{2})rm\\s++(?:-[a-qs-z]*+\\s++|--(?!recursive\\b)[a-z-]*+\\s++)*+";
_RM_RECURSIVE_OR_ALL = ($.fmt(_RM_AT) + "(?:-[a-z]*r[a-z]*\\b|--recursive\\b|(?:[^\\s;&|'\\\"`/]*+/)*+\\*(?=[\\s;&|)`]|$))");
_CMD_AT = "(?:^|[;&|(`{])[ \\t]*+(?:[^\\s;&|()<>`'\\\"{]*/)?";
_CMD_END = "(?=[ \\t]*+(?:$|[;&|)#]))";
_POWER = ($.fmt(_CMD_AT) + "(?:shutdown(?:\\s++(?:-[a-z]++|now\\b|\\+?[0-9]++\\b|[0-9]{1,2}:[0-9]{2}\\b)|" + $.fmt(_CMD_END) + ")|(?:reboot|halt|poweroff)(?:\\s++-|" + $.fmt(_CMD_END) + ")|systemctl\\s++(?:-[\\w-]++\\s++)*+(?:poweroff|reboot|halt|kexec|soft-reboot)\\b|(?:tel)?init\\s++[06]\\b)");
_ROOT_OR_HOME = "['\"]?(?:/|~/?|\\$\\{?HOME\\}?/?)\\*?['\"]?(?=[\\s;&|)`]|$)";
_NOT_OWNER = "(?:(?!(?:chmod|chown|chgrp)\\b)[^\\s;&|]++\\s++)*?";
_RECURSIVE_ROOT = ("\\b(?:chmod|chown|chgrp)\\s++" + $.fmt(_NOT_OWNER) + "(?:-[a-z]*r[a-z]*|--recursive)\\s++" + $.fmt(_NOT_OWNER) + $.fmt(_ROOT_OR_HOME));
_FIND_DELETE = "\\bfind\\s++(?:-[hlp]\\s++)*+['\"]?(?:/|~/?|\\$\\{?HOME\\}?/?|/users/?|/home/?)['\"]?(?=\\s)(?:(?!\\bfind\\b)[^;&|\\r\\n])*?\\s-(?:delete\\b|exec(?:dir)?\\s++(?:[^\\s;&|]*/)?rm\\b)";
_DD_DEVICE = "\\bdd\\b(?:(?!\\bdd\\b)[^;&|\\r\\n])*?\\sof=['\"]?/dev/(?!(?:null|zero|stdout|stderr|stdin|tty|fd/))";
_DECODE = "(?:\\bbase64\\s++(?:(?!base64\\b|-[a-z]*d|--decode\\b)[^\\s|;&]++\\s++)*+(?:-[a-z]*d[a-z]*|--decode)\\b|\\bxxd\\s++(?:(?!xxd\\b|-[a-z]*r)[^\\s|;&]++\\s++)*+-[a-z]*r|\\bopenssl\\s++(?:base64|enc)\\b(?:(?!\\bopenssl\\b)[^|;&\\r\\n])*?\\s-d\\b|\\buudecode\\b)";
_NOT_DECODE = "(?:(?!\\b(?:base64|xxd|openssl|uudecode)\\b)[^\\r\\n])*?";
_PLAIN_BETWEEN_NO_HIT = ("(?:(?!" + $.fmt(_OPEN) + "|" + $.fmt(_STARTER) + "|" + $.fmt(_FETCH) + "|" + $.fmt(_DECODE) + ")[^;&|\\r\\n)])*+");
_NEXT_SUBST = ($.fmt(_STARTER) + $.fmt(_PLAIN_BETWEEN_NO_HIT) + $.fmt(_PAREN_OPEN));
_DECODE_RUNS = ($.fmt(_DECODE) + $.fmt(_NOT_DECODE) + "(?:" + $.fmt(_PIPE) + "|>\\()\\s*+(?:" + $.fmt(_TARGET) + "|" + $.fmt(_INTERP_TARGET) + ")|" + $.fmt(_STARTER) + $.fmt(_BETWEEN) + $.fmt(_OPEN) + "(?:(?!" + $.fmt(_NEXT_SUBST) + ")[^)`])*?(?:" + $.fmt(_FETCH) + "|" + $.fmt(_DECODE) + ")");
_RUNS_FETCH_OUTPUT = "(?:^|[;&|({]|\\b(?:then|do|else|exec|command)\\s)\\s*+[\"']?\\$\\(\\s*+(?:[^\\s;&|()<>`]*/)?(?:curl|wget)\\b";
_SSH_KEY = "^(?=[^\\r\\n]*\\.ssh/(?:id_[a-z0-9_]++(?!\\.pub)|[\\w.-]*_key(?![\\w.-])|identity(?![\\w.-])|\\*))(?=[^\\r\\n]*(?:\\b(?:nc|ncat|netcat|socat|telnet|curl|wget)\\b|/dev/(?:tcp|udp)/))[^\\r\\n]";
DENY_TEXT = re.compile(("(rm\\s+-[a-z]*r[a-z]*f|rm\\s+-[a-z]*f[a-z]*r|\\bsudo\\b|\\bmkfs\\b|\\bdd\\s+if=|:\\(\\)\\s*\\{|" + $.fmt(_RM_RECURSIVE_OR_ALL) + "|" + $.fmt(_REMOTE_SCRIPT) + "|\\bdiskutil\\s+erase|csrutil\\s+disable|" + $.fmt(_POWER) + "|" + $.fmt(_RECURSIVE_ROOT) + "|" + $.fmt(_FIND_DELETE) + "|" + $.fmt(_DD_DEVICE) + "|" + $.fmt(_DECODE_RUNS) + "|" + $.fmt(_RUNS_FETCH_OUTPUT) + "|" + $.fmt(_SSH_KEY) + ")"), $.or_(re.I, re.M));
_WIN_COMMANDS = "(?:del|erase|rd|rmdir|deltree|diskpart|shutdown|taskkill|bcdedit|cipher|remove-item|ri|rm|clear-disk|initialize-disk|format-volume|remove-partition|remove-volume|stop-computer|restart-computer|stop-process|invoke-expression|iex|format|sc|reg|vssadmin|wmic)(?:\\.exe|\\.com)?\\b";
_PS_DASH = "[-/–—―]";
_PS_VALUED = "(?:ep|ex\\w*+|w\\w*+|v\\w*+|o\\w*+|if|inp\\w*+|psc\\w*+|config\\w*+|custom\\w*+|settings\\w*+)\\s++(?:\"[^\"\\r\\n]*+\"|'[^'\\r\\n]*+'|[^\\s;&|()<>\"'/-][^\\s;&|()<>\"']*+)";
_ARGS_SEP = "[\\s'\",@(]";
_WIN_SHELL = ("(?:(?:\\b(?:cmd|powershell|pwsh)(?:\\.exe)?|%comspec%|\\$env:comspec\\b|\\$\\{env:comspec\\})\\\"?(?:(?:" + $.fmt(_ARGS_SEP) + "*+(?:-" + $.fmt(_PS_VALUED) + "|[/-](?!" + $.fmt(_WIN_COMMANDS) + ")[\\w:]++))++\\s*+|(?:" + $.fmt(_ARGS_SEP) + "*+[/-][\\w:]++)++\\s++|\\s++))");
_WIN_START_WORD = "(?:start-process|saps|start)\\b(?:\\s++(?:[-/](?:verb|wi\\w*+|wo\\w*+|cr\\w*+|red\\w*+|d)\\s++(?:\"[^\"\\r\\n]*+\"|'[^'\\r\\n]*+'|[^\\s;&|()<>\"'/-][^\\s]*+)|[-/][\\w:]++|\"[^\"\\r\\n]*+\"))*+\\s++['\"]?";
_WIN_START = ("(?:" + $.fmt(_WIN_START_WORD) + ")?");
_START_AFTER = "(?:@|=\\s*+|\\b(?:do|call|else)\\s++|\\bif\\s[^;&|\\r\\n]{0,256}?\\s)";
_CMD_WORD = "(?:\"[^\"\\r\\n]*+\"|[^\\s\"=]++)";
_CMD_FLOW = ("\\)\\s*+(?:do|else)\\s++|\\bif\\s++(?:/i\\s++)?(?:not\\s++)?(?:(?:exist|defined|errorlevel|cmdextversion)\\s++" + $.fmt(_CMD_WORD) + "|" + $.fmt(_CMD_WORD) + "(?:\\s*+==\\s*+|\\s++(?:equ|neq|lss|leq|gtr|geq)\\s++)" + $.fmt(_CMD_WORD) + ")\\s++");
_PS_ENCODED = ($.fmt(_PS_DASH) + "['\"]?e(?:c|n(?:c(?:o(?:d(?:ed?\\w*+)?)?)?)?)?['\"]?(?=[\\s'\",:])");
_PS_RUNS_ENCODED = ("(?:[a-z]:(?:[^\"\\r\\n\\\\/:]*+[\\\\/])*+)?(?:powershell|pwsh)(?:\\.exe)?['\"]?" + $.fmt(_ARGS_SEP) + "++(?:(?!" + $.fmt(_PS_ENCODED) + ")" + $.fmt(_PS_DASH) + "(?:" + $.fmt(_PS_VALUED) + "|[\\w:]++)" + $.fmt(_ARGS_SEP) + "++)*+" + $.fmt(_PS_ENCODED));
_DEFENDER_OFF = "(?:set|add)-mppreference\\b[^;&|\\r\\n]*?\\s[-–—―](?:exclusion\\w*+|d(?!e[bf])\\w*+(?!(?::|\\s++)['\\\"]?(?:\\$false|false|0)['\\\"]?(?=[\\s;&|)]|$)))";
_INVISIBLE_MARKS = "\\u00ad\\u034f\\u061c\\u115f\\u1160\\u17b4\\u17b5\\u180b-\\u180f\\u200b-\\u200f\\u202a-\\u202e\\u2060-\\u206f\\u3164\\ufe00-\\ufe0f\\ufeff\\uffa0\\u0300-\\u036f\\u1ab0-\\u1aff\\u1dc0-\\u1dff\\u20d0-\\u20ff\\ufe20-\\ufe2f";
_MARKS = re.compile(("[" + $.fmt(_INVISIBLE_MARKS) + "]"));
WINDOWS_DENY_TEXT = re.compile($.add($.add($.add($.add(("(?:(?:^|[;&|({'\\r\\n\"]|" + $.fmt(_WIN_SHELL) + "|" + $.fmt(_CMD_FLOW) + ")(?:\\s|[" + $.fmt(_INVISIBLE_MARKS) + "])*+" + $.fmt(_WIN_START) + "|" + $.fmt(_START_AFTER) + $.fmt(_WIN_START_WORD) + ")\n        @?(?:(?:[a-z]:|\\$env:\\w++|\\$\\{env:\\w++\\})?[^\\s;&|(){}<>'\":]*[\\\\/])?\n        (?:\n            (?:del|erase|rd|rmdir|deltree|diskpart|shutdown|taskkill|bcdedit|cipher\\s+/w|\n               remove-item|ri|rm|clear-disk|initialize-disk|format-volume|remove-partition|\n               remove-volume|stop-computer|restart-computer|stop-process|invoke-expression|iex)\n               (?:\\.exe)?(?=[\\s/;\"']|$)\n          | (?:invoke-expression|iex)\\s*+\\(\n          | \\[scriptblock\\]::create\\s*+\\(\n          | format(?:\\.com|\\.exe)?\\s+(?:[a-z]:|/)\n          | sc(?:\\.exe)?\\s+delete\\b\n          | reg(?:\\.exe)?\\s+(?:delete|import|restore)\\b\n          | vssadmin(?:\\.exe)?\\s+delete\\b\n          | wmic(?:\\.exe)?\\s++shadowcopy\\b[^;&|\\r\\n]*?\\bdelete\\b\n          | certutil(?:\\.exe)?\\s[^;&|\\r\\n]*?[-/]urlcache\\b\n          | bitsadmin(?:\\.exe)?\\s[^;&|\\r\\n]*?[-/]transfer\\b\n          | mshta(?:\\.exe)?(?=[\\s\"']|$)\n          | "), _PS_RUNS_ENCODED), "\n          | "), _DEFENDER_OFF), "\n        )\n      | =\\s*+(?:invoke-expression|iex)(?=[\\s(])"), $.or_(re.I, re.X));
WINDOWS_DENY_TEXT_V1 = re.compile("(?:^|[;&|({'\\r\\n\"]|(?:(?:\\b(?:cmd|powershell|pwsh)(?:\\.exe)?|%comspec%|\\$env:comspec\\b|\\$\\{env:comspec\\})\\\"?(?:(?:[\\s'\",@(]*+(?:-(?:ep|ex\\w*+|w\\w*+|v\\w*+|o\\w*+|if|inp\\w*+|psc\\w*+|config\\w*+|custom\\w*+|settings\\w*+)\\s++(?:\"[^\"\\r\\n]*+\"|'[^'\\r\\n]*+'|[^\\s;&|()<>\"'/-][^\\s;&|()<>\"']*+)|[/-](?!(?:del|erase|rd|rmdir|deltree|diskpart|shutdown|taskkill|bcdedit|cipher|remove-item|ri|rm|clear-disk|initialize-disk|format-volume|remove-partition|remove-volume|stop-computer|restart-computer|stop-process|invoke-expression|iex|format|sc|reg|vssadmin|wmic)(?:\\.exe|\\.com)?\\b)[\\w:]++))++\\s*+|(?:[\\s'\",@(]*+[/-][\\w:]++)++\\s++|\\s++))|\\b(?:start-process|saps|start)(?:\\s++-f\\w*+)?\\s++['\"]?)\\s*+\n        @?(?:(?:[a-z]:|\\$env:\\w++|\\$\\{env:\\w++\\})?[^\\s;&|(){}<>'\":]*[\\\\/])?\n        (?:\n            (?:del|erase|rd|rmdir|deltree|diskpart|shutdown|taskkill|bcdedit|cipher\\s+/w|\n               remove-item|ri|rm|clear-disk|initialize-disk|format-volume|remove-partition|\n               remove-volume|stop-computer|restart-computer|stop-process|invoke-expression|iex)\n               (?:\\.exe)?(?=[\\s/;\"']|$)\n          | (?:invoke-expression|iex)\\s*+\\(\n          | \\[scriptblock\\]::create\\s*+\\(\n          | format(?:\\.com|\\.exe)?\\s+(?:[a-z]:|/)\n          | sc(?:\\.exe)?\\s+delete\\b\n          | reg(?:\\.exe)?\\s+(?:delete|import|restore)\\b\n          | vssadmin(?:\\.exe)?\\s+delete\\b\n          | wmic(?:\\.exe)?\\s++shadowcopy\\b[^;&|\\r\\n]*?\\bdelete\\b\n          | (?:powershell|pwsh)(?:\\.exe)?['\"]?[\\s'\",@(]++(?:(?![-/–—―]e(?:c|n(?:c(?:o(?:d(?:ed?\\w*+)?)?)?)?)?(?=[\\s'\",]))[-/–—―](?:(?:ep|ex\\w*+|w\\w*+|v\\w*+|o\\w*+|if|inp\\w*+|psc\\w*+|config\\w*+|custom\\w*+|settings\\w*+)\\s++(?:\"[^\"\\r\\n]*+\"|'[^'\\r\\n]*+'|[^\\s;&|()<>\"'/-][^\\s;&|()<>\"']*+)|[\\w:]++)[\\s'\",@(]++)*+[-/–—―]e(?:c|n(?:c(?:o(?:d(?:ed?\\w*+)?)?)?)?)?(?=[\\s'\",])\n          | (?:set|add)-mppreference\\b[^;&|\\r\\n]*?\\s[-–—―](?:d\\w*+|exclusion\\w*+)\n        )\n      | =\\s*+(?:invoke-expression|iex)(?=[\\s(])", $.or_(re.I, re.X));
export function windows_deny_v1(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  if ($.t(WINDOWS_DENY_TEXT_V1.search(text))) {
    return true;
  }
  return ($.in_("^", text) && $.bool(WINDOWS_DENY_TEXT_V1.search(_CARET.sub("", _CMD_QUOTE_CARET.sub("\\1", text)))));
}
WINDOWS_ASK_TEXT = re.compile("\\b(?:set|add)-mppreference\\b|\\breg(?:\\.exe)?\\s++add\\b[^;&|\\r\\n]*windows\\s*+defender|\\b(?:set|new)-itemproperty\\b[^;&|\\r\\n]*windows\\s*+defender|\\bmsft_mppreference\\b|\\bsc(?:\\.exe)?\\s++(?:stop|config|delete)\\s++windefend\\b|\\b(?:stop|set|suspend)-service\\b[^;&|\\r\\n]*\\bwindefend\\b|\\bnet(?:\\.exe)?\\s++stop\\s++windefend\\b", re.I);
DEFENDER_REASON = "changes Microsoft Defender's protection";
export function _windows_search(rx, text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rx, text] = $.bindKw(arguments, ["rx", "text"]);
  let t;
  for (t of $.iter(($.t(_MARKS.search(text)) ? $.tup(text, _MARKS.sub("", text)) : $.tup(text)))) {
    if (($.t(rx.search(t)) || ($.in_("^", t) && $.t(rx.search(_CARET.sub("", _CMD_QUOTE_CARET.sub("\\1", t))))))) {
      return true;
    }
  }
  return false;
}
_DEFENDER_ARM_V1 = "\n          | (?:set|add)-mppreference\\b[^;&|\\r\\n]*?\\s[-–—―](?:d\\w*+|exclusion\\w*+)";
if (!$.eq($m.count(WINDOWS_DENY_TEXT_V1.pattern, _DEFENDER_ARM_V1), 1)) {
  throw $.RuntimeError("WINDOWS_DENY_TEXT_V1 lost its Defender arm");
}
WINDOWS_DENY_TEXT_ANYWHERE = re.compile($m.replace(WINDOWS_DENY_TEXT_V1.pattern, _DEFENDER_ARM_V1, ""), $.or_(re.I, re.X));
_PROSE_CHARS = $.frozenset(".,!?'-:\\/");
_NOT_PROSE_BEFORE_START = $.frozenset($.tup("start", "saps", "start-process", "return", "throw", "exit", "call", "do", "else", "if", "then", "elif", "time", "exec", "nohup", "env", "command", "winpty"));
export function _prose_word_before_start(word) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [word] = $.bindKw(arguments, ["word"]);
  let has_letter, $t1;
  has_letter = $.any((function* ($first) { for (const ch of $.iter($first)) { yield ($m.isalnum(ch) && !$.eq(ch, "_") && !$m.isdecimal(ch)); } })($.iter(word)));
  return ($.t($t1 = has_letter) ? !$.in_($m.rstrip(word, ".,!?:'"), _NOT_PROSE_BEFORE_START) : $t1);
}
export function prose_start(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let t, low, words, found, k, word, i, end;
  t = $m.replace($m.replace(_MARKS.sub("", text), "ſ", "s"), "K", "k");
  if (!$.all((function* ($first) { for (const ch of $.iter($first)) { yield ($m.isspace(ch) || $.in_(ch, _PROSE_CHARS) || ($m.isalnum(ch) && !$.eq(ch, "_"))); } })($.iter(t)))) {
    return false;
  }
  low = $m.lower(t);
  if ($.in_("if", re.findall("[^\\W_]+", low))) {
    return false;
  }
  words = $m.split(low);
  found = false;
  for ([k, word] of $.iter($.enumerate(words))) {
    i = $m.find(word, "start");
    while ($.ge(i, 0)) {
      end = $.add(i, 5);
      if ((($.eq(i, 0) || !$m.isalnum($.getitem(word, $.sub(i, 1)))) && ($.eq(end, $.len(word)) || !$m.isalnum($.getitem(word, end))))) {
        found = true;
        if (($.gt(i, 0) || $.eq(k, 0) || !$.t(_prose_word_before_start($.getitem(words, $.sub(k, 1)))))) {
          return false;
        }
      }
      i = $m.find(word, "start", end);
    }
  }
  return found;
}
export function windows_asks(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return _windows_search(WINDOWS_ASK_TEXT, text);
}
_WIN_COMMAND = "\n        @?(?:(?:[a-z]:)?[\\\\/\\w.-]*[\\\\/])?\n        (?:\n            (?:del|erase|rd|rmdir|deltree|diskpart|shutdown|taskkill|bcdedit|cipher\\s+/w|\n               remove-item|ri|rm|clear-disk|initialize-disk|format-volume|remove-partition|\n               remove-volume|stop-computer|restart-computer|stop-process|invoke-expression|iex)\n               (?:\\.exe)?(?=[\\s/;&\"']|,(?=[a-z]:|[\\\\/.%\"'])|$)\n          | (?:invoke-expression|iex)\\(\n          | format(?:\\.com|\\.exe)?\\s+(?:[a-z]:|/)\n          | sc(?:\\.exe)?\\s+delete\\b\n          | reg(?:\\.exe)?\\s+(?:delete|import|restore)\\b\n          | vssadmin(?:\\.exe)?\\s+delete\\b\n          | (?:powershell|pwsh)(?:\\.exe)?\\s+(?:-\\w+\\s+)*-e(?:nc(?:odedcommand)?)?\\s\n        )";
_WIN_GAP = "(?:[\\s,;=]++|(?=/\\w+\\s))";
WINDOWS_DENY_COMMAND = re.compile($.add($.add($.add($.add($.add("(?:^|[;&|({'\\r\\n\"]|\\b(?:cmd|powershell|pwsh)(?:\\.exe)?", _WIN_GAP), "(?:(?![/-](?:cmd|powershell|pwsh)\\b|"), _WIN_COMMAND), ")[/-]\\w+\\s+)*+|\\bset\\s+(?:/[ap]\\s+)?[\"']?[\\w.#$@-]+=)\\s*+(?:call\\s+)?"), _WIN_COMMAND), $.or_(re.I, re.X));
_WIN_DASH = "[-/–—―]";
_WIN_ENCODED = "(?:ec|e(?:n(?:c(?:o(?:d(?:e(?:d(?:c(?:o(?:m(?:m(?:a(?:n(?:d)?)?)?)?)?)?)?)?)?)?)?)?)?)";
_WIN_VALUED = "(?:w\\w*|ex\\w*|ep|arg\\w*|ve?|ver\\w*|in(?:p\\w*)?|if|o(?:ut\\w*)?|of|conf\\w*|psc\\w*|settings\\w*|custom\\w*|ea|cp)";
_WIN_PS_WORD = "\\b(?:powershell|pwsh)(?:\\.exe)?[\"']?";
_WIN_CMD_WORD = "(?:\\bcmd(?:\\.exe)?|%comspec%|\\$\\{?env:comspec\\}?)[\"']?";
export function _win_last(shell) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [shell] = $.bindKw(arguments, ["shell"]);
  return ("(?![^\\s;&|]*?" + $.fmt(shell) + "\\s)");
}
export function _win_valued(value, shell) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value, shell] = $.bindKw(arguments, ["value", "shell"]);
  return ($.fmt(_WIN_VALUED) + "\n        (?:[\\s:]++(?!" + $.fmt(_WIN_DASH) + "|" + $.fmt(_WIN_COMMAND) + ")" + $.fmt(_win_last(shell)) + "(?=\\S)" + $.fmt(value) + "\n          |[\\s:]++(?<=[\\s:]:)" + $.fmt(_win_last(shell)) + "[^\\s;&|]*+\n          |(?>[\\s:]+:)(?=\\s))");
}
export function _win_switches(value, shell, encoded) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value, shell, encoded] = $.bindKw(arguments, ["value", "shell", "encoded"]);
  let other;
  other = ($.t(encoded) ? ("(?!" + $.fmt(_WIN_ENCODED) + "(?:[\\s:]|$))\\w+") : "\\w+");
  return ("\n    (?:(?!" + $.fmt(_WIN_DASH) + $.fmt(shell) + "\\s)" + $.fmt(_WIN_DASH) + "\n        (?:" + $.fmt(_win_valued(value, shell)) + "\n         |" + $.fmt(other) + "(?::" + $.fmt(_win_last(shell)) + "[^\\s;&|]*+)?)\n    \\s+)*+");
}
_WIN_PLAIN_VALUE = "[^\\s;&|]++";
_WIN_QUOTED_VALUE = ("(?:\"(?:(?!\\b(?:powershell|pwsh)\\b)[^\"\\r\\n])*+\"|'(?:(?!\\b(?:powershell|pwsh)\\b)[^'\\r\\n])*+')(?:" + $.fmt(_WIN_PLAIN_VALUE) + ")?");
_WIN_PS_VALUE = ("(?![\"']" + $.fmt(_WIN_DASH) + ")(?:" + $.fmt(_WIN_QUOTED_VALUE) + "|" + $.fmt(_WIN_PLAIN_VALUE) + ")");
_WIN_PS_TAIL = ("(?:[\"']?" + $.fmt(_WIN_DASH) + $.fmt(_WIN_ENCODED) + "[\\s:]|\\s*+" + $.fmt(_WIN_COMMAND) + ")");
WINDOWS_DENY_LAUNCH = re.compile(($.fmt(_WIN_CMD_WORD) + $.fmt(_WIN_GAP) + $.fmt(_win_switches(_WIN_PLAIN_VALUE, _WIN_CMD_WORD, false)) + "\\s*+" + $.fmt(_WIN_COMMAND) + "\n        |" + $.fmt(_WIN_PS_WORD) + "\\s++" + $.fmt(_win_switches(_WIN_PLAIN_VALUE, _WIN_PS_WORD, true)) + $.fmt(_WIN_PS_TAIL) + "\n        |" + $.fmt(_WIN_PS_WORD) + "\\s++" + $.fmt(_win_switches(_WIN_PS_VALUE, _WIN_PS_WORD, true)) + "\n            " + $.fmt(_WIN_PS_TAIL)), $.or_(re.I, re.X));
WIN_COMMAND_WORD = re.compile("del|erase|rd|rmdir|deltree|diskpart|shutdown|taskkill|bcdedit|cipher|remove-item|ri|rm|clear-disk|initialize-disk|format-volume|remove-partition|remove-volume|stop-computer|restart-computer|stop-process|invoke-expression|iex|format|sc|reg|vssadmin|[-/–—―]e", re.I);
WIN_SHELL_WORD = re.compile("cmd|comspec|powershell|pwsh", re.I);
_WIN_VARS = $.tup("%[A-Za-z_][\\w#$@.{}()-]*+(?::[^%\\r\\n]*+)?%", "![A-Za-z_][\\w#$@.{}()-]*+(?::[^!\\r\\n]*+)?!");
_WIN_SPLIT_VAR = re.compile($m.join("|", (function* ($first) { for (const v of $.iter($first)) { yield ("(?<=[A-Za-z])" + $.fmt(v) + "|" + $.fmt(v) + "(?=[A-Za-z])"); } })($.iter(_WIN_VARS))));
_PS_STRING = "(?:'([\\w./-]*+)'|\"([\\w./-]*+)\")";
_PS_BUILT_CALL = re.compile(("[&.]\\s*+\\(\\s*+(" + $.fmt(_PS_STRING) + "(?:\\s*+\\+\\s*+" + $.fmt(_PS_STRING) + ")++)\\s*+\\)"));
export function _ps_built_name(match) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [match] = $.bindKw(arguments, ["match"]);
  let $t1;
  return $.add("& ", $m.join("", (function* ($first) { for (const [a, b] of $.iter($first)) { yield ($.t($t1 = a) ? $t1 : b); } })($.iter(re.findall(_PS_STRING, match.group(1))))));
}
export function normalize_windows_for_deny(text, expand) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, expand] = $.bindKw(arguments, ["text", "expand"]);
  if (expand === undefined) expand = false;
  let out;
  out = re.sub("\\^\\r?\\n", "", text);
  out = re.sub("`\\r?\\n", " ", out);
  if ($.t(expand)) {
    out = _PS_BUILT_CALL.sub(_ps_built_name, out);
  }
  out = re.sub("(['\"])([\\w./-]*)\\1", "\\2", out);
  out = _CMD_QUOTE_CARET.sub("\\1", out);
  out = re.sub("(?<![\\\"'/])\\^(?=[A-Za-z0-9_.-])|`(?=[A-Za-z0-9_.-])", "", out);
  return ($.t(expand) ? _WIN_SPLIT_VAR.sub("", out) : out);
}
export function windows_deny_texts(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let normalized, expanded;
  normalized = normalize_windows_for_deny(text);
  expanded = normalize_windows_for_deny(text, $.kw({ expand: true }));
  return $.tuple($.dict.fromkeys($.tup(text, normalized, expanded)));
}
_CARET = re.compile("(?<![\\\"'/])\\^");
_CMD_QUOTE_CARET = re.compile("(/[cCkK]\\s*+\\\")\\^");
export function _windows_caret_reading(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let out;
  out = re.sub("[\\^`]\\r?\\n", " ", text);
  out = re.sub("(['\"])([\\w./-]*)\\1", "\\2", out);
  out = _CARET.sub("", _CMD_QUOTE_CARET.sub("\\1", out));
  return re.sub("`(?=[A-Za-z0-9_.-])", "", out);
}
export function windows_deny(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let caret, read, $t1, $t2, $t3;
  if (($.t(_windows_search(WINDOWS_DENY_TEXT, text)) || ($.t(_windows_search(WINDOWS_DENY_TEXT_ANYWHERE, text)) && !$.t(prose_start(text))))) {
    return true;
  }
  if ($.any((function* ($first) { for (const ch of $.iter($first)) { yield $.in_(ch, text); } })($.iter("^`'\"")))) {
    caret = _windows_caret_reading(text);
    read = $.tup(text, _CARET.sub("", _CMD_QUOTE_CARET.sub("\\1", text)));
    if ((!$.in_(caret, read) && $.t(WINDOWS_DENY_TEXT.search(caret)))) {
      return true;
    }
  }
  return $.any((function* ($first) { for (const t of $.iter($first)) { yield ($.t($t3 = WIN_COMMAND_WORD.search(t)) ? ($.t($t2 = WINDOWS_DENY_COMMAND.search(t)) ? $t2 : ($.t($t1 = WIN_SHELL_WORD.search(t)) ? WINDOWS_DENY_LAUNCH.search(t) : $t1)) : $t3); } })($.iter(windows_deny_texts(text))));
}
LINE_BREAKS = $.frozenset("\n\r\u0003\u000b\u000c\u001c\u001d\u001e\u0085\u2028\u2029");
_BREAKS = $m.join("", (function* ($first) { for (const ch of $.iter($first)) { yield re.escape(ch); } })($.iter($.sorted(LINE_BREAKS))));
_AGENT_PATH = ("(?:['\"][^'\"" + $.fmt(_BREAKS) + "]*[\\\\/]|(?:[\\w.~:%$-]*+[\\\\/])*+)");
_FREEFALL_AGENT = re.compile(("(?:\\A|(?<=[\\s;&|(`'\"" + $.fmt(_BREAKS) + "]))\n        (?:(?:uvx|pipx\\s+run|uv\\s+(?:tool\\s+)?run)\\s+)?\n        " + $.fmt(_AGENT_PATH) + "\n        (?:\n            (?:pythonw?[\\d.]*|pyw?)(?:\\.exe)?['\"]?(?:\\s+-(?!m\\s+(?:freefall|freefall)(?:\\.cli)?\\s)[\\w.-]++)*+\n            \\s+-m\\s+(?:freefall|freefall)(?:\\.cli)?\n            \\s+(?:run|serve|connect|mcp)\\b\n          | (?:freefall|freefall)\n            (?:\n                (?:-client)?(?:\\.(?:exe|cmd|bat))?['\"]?\\s+(?:run|serve|connect|mcp)\\b\n              | -brain(?:\\.(?:exe|cmd|bat))?['\"]?(?=\\s|[;&|`)]|\\Z)\n              | -(?:windows(?:\\.exe)?|linux)['\"]?\n                (?=\\s+(?:--fake\\s+)?--(?:text|mode|private|brain|yes|confirm(?:ations)?|seconds)\\b|\\s+connect\\b)\n            )\n        )"), $.or_(re.I, re.X));
_FREEFALL_AGENT_V1 = re.compile(("(?:\\A|(?<=[\\s;&|(`'\"" + $.fmt(_BREAKS) + "]))\n        (?:\n            (?:[\\w.~:%$-]*[\\\\/])*(?:python[\\d.]*|py)(?:\\.exe)?['\"]?(?:\\s+-[\\w.]+)*\n            \\s+-m\\s+(?:freefall|freefall)(?:\\.cli)?\n          | (?:(?:uvx|pipx\\s+run|uv\\s+(?:tool\\s+)?run)\\s+)?\n            (?:['\"][^'\"" + $.fmt(_BREAKS) + "]*[\\\\/]|(?:[\\w.~:%$-]*[\\\\/])*)(?:freefall|freefall)(?:-client)?(?:\\.exe)?['\"]?\n        )\n        \\s+(?:run|serve|connect|mcp)\\b"), $.or_(re.I, re.X));
_COMMAND_LEAD = $.frozenset(" \t'\"(`");
_COMMAND_END = re.compile(("[;&|`)" + $.fmt(_BREAKS) + "]"));
_QUOTED = re.compile(("'[^'" + $.fmt(_BREAKS) + "]*'|\"[^\"" + $.fmt(_BREAKS) + "]*\\\""));
_CHECKS_OFF = re.compile("(?<!\\S)(?:--y[\\w-]*|--no-c[\\w-]*|--confirmations(?:\\s+|=)['\"]?off\\b|--confirm(?:\\s+|=)['\"]?yes\\b)", re.I);
export function at_command_position(text, start) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, start] = $.bindKw(arguments, ["text", "start"]);
  let j;
  j = start;
  while (($.gt(j, 0) && ($.in_($.getitem(text, $.sub(j, 1)), _COMMAND_LEAD) || $m.isspace($.getitem(text, $.sub(j, 1)))))) {
    j -= 1;
  }
  if (($.eq(j, 0) || $.in_($.getitem(text, $.sub(j, 1)), ";&|") || $.in_($.getitem(text, $.sub(j, 1)), LINE_BREAKS))) {
    return true;
  }
  if (($.eq($.getitem(text, $.sub(j, 1)), "$") && $.eq($.slice(text, j, $.add(j, 1)), "("))) {
    return true;
  }
  return $.any((function* ($first) { for (const ch of $.iter($first)) { yield $.in_(ch, LINE_BREAKS); } })($.iter($.slice(text, j, start))));
}
_CONTINUATION = re.compile(("\\\\[" + $.fmt(_BREAKS) + "]"));
export function starts_freefall_agent(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let found, t, masked, m, end, args;
  found = null;
  for (t of $.iter($.dict.fromkeys((function* ($first) { for (const v of $.iter($first)) { yield _CONTINUATION.sub("", v); } })($.iter($.tup(text, normalize_for_deny(text))))))) {
    masked = _QUOTED.sub(((q) => re.sub("[;&|`)]", " ", q.group())), t);
    for (m of $.iter(_agent_matches(t))) {
      if ($.t(at_command_position(t, m.start()))) {
        end = _COMMAND_END.search(masked, m.end());
        args = $.slice(t, m.end(), ($.t(end) ? end.start() : $.len(t)));
        if ($.t(_CHECKS_OFF.search(args))) {
          return "deny";
        }
      }
      found = "confirm";
    }
  }
  return found;
}
export function* _agent_matches(t) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [t] = $.bindKw(arguments, ["t"]);
  let pos, m;
  pos = 0;
  while ($.t((m = _FREEFALL_AGENT.search(t, pos)))) {
    pos = $.add(m.start(), 1);
    yield m;
  }
  yield* $.iter(_FREEFALL_AGENT_V1.finditer(t));
}
WINDOWS_CONFIRM_COMBOS = [$.setOf("shift", "forwarddelete")];
WINDOWS_SYSTEM_COMBOS = [$.setOf("cmd", "r"), $.setOf("cmd", "l")];
SYSTEM_REASON = "opens Run or locks the PC";
CLOSE_COMBOS = [$.setOf("cmd", "q"), $.setOf("cmd", "w")];
CLOSE_TAB_BROWSERS = $.frozenset($.setOf("com.apple.safari", "com.google.chrome", "com.microsoft.edgemac", "org.mozilla.firefox", "company.thebrowser.browser", "com.brave.browser"));
_CLOSE_VERB = "(?:close|ferme[rz]?|schlie(?:ß|ss)e?n?|cierra|chiudi|fecha)";
_CLOSE_PLEASE = "(?:please|bitte|por\\s+favor|per\\s+favore|s'il\\s+(?:te|vous)\\s+pla[iî]t)";
_CLOSE_DET = "(?:this|that|the|my|these|those|cet|cette|ce|les|le|la|l'|den|das|die|diesen|dieses|diese|esta|este|esa|ese|estas|estos|questa|questo|quella|quello|queste|essa|esse|as|os|a|o)";
_CLOSE_ADJ = "(?:current|active|open|actuel(?:le)?|aktuelle[nrs]?|offene[nrs]?|actual|abierta|corrente|aperta|atual|aberta)";
_CLOSE_TAB = "(?:tabs?|onglets?|pesta[nñ]as?|sched[ae]|abas?)";
_CLOSE_WINDOW = "(?:windows?|fen[eê]tres?|fenster|ventanas?|finestr[ae]|janelas?)";
CLOSE_TAB_TASK = re.compile(("(?i)\\s*(?:" + $.fmt(_CLOSE_PLEASE) + "[,\\s]+)?" + $.fmt(_CLOSE_VERB) + "\\s+(?:" + $.fmt(_CLOSE_DET) + "\\s*)?(?:(?:" + $.fmt(_CLOSE_ADJ) + "\\s+)?(?:[\\w.'’-]+\\s+){0,3}" + $.fmt(_CLOSE_TAB) + "|(?:" + $.fmt(_CLOSE_ADJ) + "\\s+)?" + $.fmt(_CLOSE_WINDOW) + ")(?:\\s+" + $.fmt(_CLOSE_ADJ) + ")?(?:\\s+(?:in|en|im|dans|nel|na|no)\\s+[\\w.]+)?(?:[,\\s]+" + $.fmt(_CLOSE_PLEASE) + ")?\\s*[.!]?\\s*"));
WINDOWS_CLOSE_COMBOS = [$.setOf("option", "f4"), $.setOf("control", "f4"), $.setOf("control", "w"), $.setOf("control", "q")];
CLOSE_REASON = "quits or closes";
SYSTEM_NAMES = "a lock, sleep, log out, restart, shut down or force quit";
_ANSI_C_KEEP = re.compile("[\\w./-]");
_ANSI_C_SIMPLE = $.dictOf(["a", 7], ["b", 8], ["e", 27], ["E", 27], ["f", 12], ["n", 10], ["r", 13], ["t", 9], ["v", 11], ["\\", 92], ["'", 39], ["\"", 34], ["?", 63]);
_HEX = $.frozenset("0123456789abcdefABCDEF");
_OCTAL = $.frozenset("01234567");
_ANSI_C_DIGITS = $.dictOf(["x", 2], ["u", 4], ["U", 8]);
export function _digits(text, i, allowed, most) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, i, allowed, most] = $.bindKw(arguments, ["text", "i", "allowed", "most"]);
  let j;
  j = i;
  while (($.lt(j, $.len(text)) && $.lt($.sub(j, i), most) && $.in_($.getitem(text, j), allowed))) {
    j += 1;
  }
  return j;
}
export function _ansi_c_escape(body, i) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [body, i] = $.bindKw(arguments, ["body", "i"]);
  let c, j, x, byte;
  c = ($.lt($.add(i, 1), $.len(body)) ? $.getitem(body, $.add(i, 1)) : "");
  if ($.in_(c, _ANSI_C_SIMPLE)) {
    return $.tup($.getitem(_ANSI_C_SIMPLE, c), $.add(i, 2));
  }
  if ($.in_(c, _ANSI_C_DIGITS)) {
    j = _digits(body, $.add(i, 2), _HEX, $.getitem(_ANSI_C_DIGITS, c));
    return ($.gt(j, $.add(i, 2)) ? $.tup($.int($.slice(body, $.add(i, 2), j), 16), j) : $.tup($.add("\\", c), $.add(i, 2)));
  }
  if ($.in_(c, _OCTAL)) {
    j = _digits(body, $.add(i, 1), _OCTAL, 3);
    return $.tup($.and_($.int($.slice(body, $.add(i, 1), j), 8), 255), j);
  }
  if (($.eq(c, "c") && $.lt($.add(i, 2), $.len(body)))) {
    x = $.getitem(body, $.add(i, 2));
    byte = ($m.isascii(x) ? $.ord($m.upper(x)) : $.getitem($m.encode(x), 0));
    j = $.add(i, 3);
    if (($.eq(x, "\\") && $.eq($.slice(body, j, $.add(j, 1)), "\\"))) {
      j += 1;
    }
    return $.tup($.and_(byte, 31), j);
  }
  if (!$.t(c)) {
    return $.tup("\\", $.add(i, 1));
  }
  return $.tup($.add("\\", c), $.add(i, 2));
}
export function _ansi_c_char(code) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [code] = $.bindKw(arguments, ["code"]);
  let ch;
  if ($.eq(code, 0)) {
    return "\u0000";
  }
  if ($.ge(code, 2147483648)) {
    return "";
  }
  if (($.gt(code, 1114111) || ($.le(55296, code) && $.le(code, 57343)))) {
    return "_";
  }
  ch = $.chr(code);
  return ($.t(_ANSI_C_KEEP.fullmatch(ch)) ? ch : "_");
}
export function _ansi_c_body(body, cut) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [body, cut] = $.bindKw(arguments, ["body", "cut"]);
  let out, i, value, piece;
  out = [];
  i = 0;
  while ($.lt(i, $.len(body))) {
    if ($.eq($.getitem(body, i), "\\")) {
      [value, i] = $.unpack(_ansi_c_escape(body, i), 2);
      piece = ($.isinstance(value, $.str) ? value : _ansi_c_char(value));
    } else {
      [piece, i] = $.unpack($.tup($.getitem(body, i), $.add(i, 1)), 2);
    }
    if ($.eq(piece, "\u0000")) {
      if ($.t(cut)) {
        break;
      }
      piece = "_";
    }
    $m.append(out, piece);
  }
  return $m.join("", out);
}
_WORD_START = $.frozenset(" \t\n;&|()<>");
export function _heredoc_word(text, i, limit) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, i, limit] = $.bindKw(arguments, ["text", "i", "limit"]);
  let strip, j, word, quoted;
  strip = ($.lt(i, limit) && $.eq($.getitem(text, i), "-"));
  i = $.iadd(i, strip);
  while (($.lt(i, limit) && $.in_($.getitem(text, i), " \t"))) {
    i += 1;
  }
  j = i;
  while (($.lt(j, limit) && !$m.isspace($.getitem(text, j)) && !$.in_($.getitem(text, j), ";&|()<>"))) {
    j += 1;
  }
  word = $.slice(text, i, j);
  quoted = $.any((function* ($first) { for (const ch of $.iter($first)) { yield $.in_(ch, word); } })($.iter("'\"\\")));
  return $.tup($m.replace($m.replace($m.replace(word, "'", ""), "\"", ""), "\\", ""), quoted, strip, j);
}
export function _line_index(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let exact, tabs, i, n, j, end, line;
  exact = $.dictOf();
  tabs = $.dictOf();
  [i, n] = $.unpack($.tup(0, $.len(text)), 2);
  while ($.le(i, n)) {
    j = $m.find(text, "\n", i);
    end = ($.lt(j, 0) ? n : j);
    line = $.slice(text, i, end);
    $m.append(exact.setdefault(line, []), $.tup(i, end));
    $m.append(tabs.setdefault($m.lstrip(line, "\t"), []), $.tup(i, end));
    if ($.lt(j, 0)) {
      break;
    }
    i = $.add(j, 1);
  }
  return $.tup(exact, tabs);
}
export function _heredoc_end(lines, i, limit, delim, strip) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [lines, i, limit, delim, strip] = $.bindKw(arguments, ["lines", "i", "limit", "delim", "strip"]);
  let found, k;
  found = $.getitem(lines, strip).get(delim, []);
  k = bisect.bisect_left(found, $.tup(i, -1));
  if (($.lt(k, $.len(found)) && $.le($.getitem($.getitem(found, k), 1), limit))) {
    return $.getitem(found, k);
  }
  return $.tup(limit, limit);
}
export function _closing_backtick(text, i, limit) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, i, limit] = $.bindKw(arguments, ["text", "i", "limit"]);
  let j;
  j = $.add(i, 1);
  while (($.lt(j, limit) && !$.eq($.getitem(text, j), "`"))) {
    j = $.iadd(j, ($.eq($.getitem(text, j), "\\") ? 2 : 1));
  }
  return $.min(j, limit);
}
_CMD_SEP = $.frozenset(";&|()\n");
_LEAD_WORDS = $.frozenset($.tup("if", "then", "else", "elif", "while", "until", "do", "time", "-p", "!", "{", "coproc"));
_END_WORDS = $.frozenset($.tup("fi", "done", "}", "]]"));
export function _bare_word(text, i, limit) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, i, limit] = $.bindKw(arguments, ["text", "i", "limit"]);
  let j, end;
  [j, end] = $.unpack($.tup(i, $.min(limit, $.add(i, 9))), 2);
  while (($.lt(j, end) && !$.in_($.getitem(text, j), _WORD_START))) {
    j += 1;
  }
  return (($.lt(j, end) || $.eq(j, limit)) ? $.slice(text, i, j) : "");
}
export function _paren_pairs(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let pairs, opened, in_dq, n, k, ch, escapes, o, left_dq;
  pairs = $.dictOf();
  opened = [];
  in_dq = [false];
  n = $.len(text);
  k = 0;
  while ($.lt(k, n)) {
    ch = $.getitem(text, k);
    if ($.eq(ch, "\\")) {
      k += 2;
      continue;
    }
    if ($.t($.getitem(in_dq, -1))) {
      if ($.eq(ch, "\"")) {
        $m.pop(in_dq);
      } else if (($.eq(ch, "$") && $m.startswith(text, "(", $.add(k, 1)))) {
        $m.append(opened, $.tup($.add(k, 1), true));
        $m.append(in_dq, false);
        k += 2;
        continue;
      }
    } else if ($.eq(ch, "'")) {
      escapes = ($.gt(k, 0) && $.eq($.getitem(text, $.sub(k, 1)), "$"));
      k += 1;
      while (($.lt(k, n) && !$.eq($.getitem(text, k), "'"))) {
        k = $.iadd(k, (($.t(escapes) && $.eq($.getitem(text, k), "\\")) ? 2 : 1));
      }
    } else if ($.eq(ch, "\"")) {
      $m.append(in_dq, true);
    } else if ($.eq(ch, "(")) {
      $m.append(opened, $.tup(k, false));
    } else if (($.eq(ch, ")") && $.t(opened))) {
      [o, left_dq] = $.unpack($m.pop(opened), 2);
      $.setitem(pairs, o, k);
      if ($.t(left_dq)) {
        $m.pop(in_dq);
      }
    }
    k += 1;
  }
  return pairs;
}
export function _arithmetic(pairs, i, limit) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pairs, i, limit] = $.bindKw(arguments, ["pairs", "i", "limit"]);
  let inner;
  inner = pairs.get($.add(i, 1));
  return ((inner != null) && $.eq(pairs.get(i), $.add(inner, 1)) && $.lt($.add(inner, 1), limit));
}
export function _bash_reading(text, cut, legacy) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, cut, legacy] = $.bindKw(arguments, ["text", "cut", "legacy"]);
  if (legacy === undefined) legacy = false;
  let out, n, stack, pairs, pending, lines, i, ctx, kind, closer, limit, c, at_cmd, at_esac, sep, close, nxt, j, end, word, w, reserved, dparen, delim, quoted, strip, body_end, line_end, $t1, $t2, $t3, $t4;
  out = [];
  n = $.len(text);
  stack = [["cmd", "", 0, n, n, 0, true, true, false]];
  pairs = null;
  pending = [];
  lines = null;
  i = 0;
  while (true) {
    while (($.gt($.len(stack), 1) && $.ge(i, $.getitem($.getitem(stack, -1), 3)))) {
      ctx = $m.pop(stack);
      if ($.lt(i, $.getitem(ctx, 4))) {
        $m.append(out, $.slice(text, i, $.getitem(ctx, 4)));
        i = $.getitem(ctx, 4);
      }
    }
    if ($.ge(i, n)) {
      break;
    }
    ctx = $.getitem(stack, -1);
    [kind, closer, limit] = $.unpack($.tup($.getitem(ctx, 0), $.getitem(ctx, 1), $.getitem(ctx, 3)), 3);
    c = $.getitem(text, i);
    if ($.eq(kind, "cmd")) {
      [at_cmd, at_esac] = $.unpack($.tup($.getitem(ctx, 6), $.getitem(ctx, 7)), 2);
      if (!$.in_(c, " \t")) {
        sep = $.in_(c, _CMD_SEP);
        $.setitem(ctx, 6, ($.t($t1 = sep) ? !($.t($.getitem(ctx, 5)) && $.in_(c, ";&") && $.gt(i, 0) && $.eq($.getitem(text, $.sub(i, 1)), ";")) : $t1));
        $.setitem(ctx, 7, sep);
      }
    }
    if ($.eq(c, "\\")) {
      $m.append(out, $.slice(text, i, $.min($.add(i, 2), limit)));
      i = $.min($.add(i, 2), limit);
      continue;
    }
    if ($.eq(c, "`")) {
      close = _closing_backtick(text, i, limit);
      $m.append(stack, ["cmd", "`", 0, close, $.min($.add(close, 1), limit), 0, true, true, false]);
      $m.append(out, c);
      i += 1;
      continue;
    }
    if (($.eq(c, "$") && $.lt($.add(i, 1), limit))) {
      nxt = $.getitem(text, $.add(i, 1));
      if ($.eq(nxt, "$")) {
        $m.append(out, "$$");
        i += 2;
        continue;
      }
      if (($.eq(nxt, "(") && $m.startswith(text, "$((", i))) {
        pairs = (((pairs == null) && !$.t(legacy)) ? _paren_pairs(text) : pairs);
        if (($.t(legacy) || $.t(_arithmetic(pairs, $.add(i, 1), limit)))) {
          $m.append(stack, ["ar", "", 0, limit, limit, 0, false, false, false]);
          $m.append(out, "$((");
          i += 3;
          continue;
        }
      }
      if ($.eq(nxt, "(")) {
        $m.append(stack, ["cmd", ")", 0, limit, limit, 0, true, true, false]);
        $m.append(out, "$(");
        i += 2;
        continue;
      }
      if ($.eq(nxt, "{")) {
        $m.append(stack, ["par", "", 0, limit, limit, 0, false, false, false]);
        $m.append(out, "${");
        i += 2;
        continue;
      }
      if (($.eq(nxt, "'") && $.in_(kind, $.tup("cmd", "ar", "par")))) {
        j = $.add(i, 2);
        while (($.lt(j, limit) && !$.eq($.getitem(text, j), "'"))) {
          j = $.iadd(j, ($.eq($.getitem(text, j), "\\") ? 2 : 1));
        }
        if ($.ge(j, limit)) {
          $m.append(out, $.slice(text, i, limit));
          i = limit;
          continue;
        }
        $m.append(out, _ansi_c_body($.slice(text, $.add(i, 2), j), cut));
        i = $.add(j, 1);
        continue;
      }
      if (($.eq(nxt, "\"") && $.in_(kind, $.tup("cmd", "par")))) {
        i += 1;
        continue;
      }
    }
    if ($.eq(kind, "dq")) {
      if ($.eq(c, "\"")) {
        $m.pop(stack);
      }
    } else if ($.eq(kind, "par")) {
      if ($.eq(c, "}")) {
        $m.pop(stack);
      } else if ($.eq(c, "\"")) {
        $m.append(stack, ["dq", "", 0, limit, limit, 0, false, false, false]);
      } else if ($.eq(c, "'")) {
        j = $m.find(text, "'", $.add(i, 1), limit);
        j = ($.lt(j, 0) ? limit : $.add(j, 1));
        $m.append(out, $.slice(text, i, j));
        i = j;
        continue;
      }
    } else if ($.eq(kind, "ar")) {
      if ($.eq(c, "(")) {
        $.setitem(ctx, 2, $.getitem(ctx, 2) + 1);
      } else if (($.eq(c, ")") && $.t($.getitem(ctx, 2)))) {
        $.setitem(ctx, 2, $.getitem(ctx, 2) - 1);
      } else if ($.eq(c, ")")) {
        $m.pop(stack);
        end = ($m.startswith(text, "))", i) ? $.add(i, 2) : $.add(i, 1));
        $m.append(out, $.slice(text, i, end));
        i = end;
        continue;
      }
    } else if ($.eq(kind, "cmd")) {
      if ($.eq(c, "'")) {
        j = $m.find(text, "'", $.add(i, 1), limit);
        j = ($.lt(j, 0) ? limit : $.add(j, 1));
        $m.append(out, $.slice(text, i, j));
        i = j;
        continue;
      }
      word = ($.eq(i, 0) || $.in_($.getitem(text, $.sub(i, 1)), _WORD_START));
      if (($.t(word) && !$.t(legacy) && !$.in_(c, _WORD_START))) {
        if ($.t($.getitem(ctx, 8))) {
          j = i;
          while (($.lt(j, limit) && !$.in_($.getitem(text, j), _WORD_START))) {
            j += 1;
          }
          $m.append(out, $.slice(text, i, j));
          i = j;
          $t2 = $.unpack($.tup(true, true, false), 3);
          $.setitem(ctx, 6, $t2[0]);
          $.setitem(ctx, 7, $t2[1]);
          $.setitem(ctx, 8, $t2[2]);
          continue;
        }
        w = _bare_word(text, i, limit);
        reserved = null;
        if (($.t(at_cmd) && $.in_(w, _LEAD_WORDS))) {
          reserved = $.tup(true, true, false);
        } else if (($.t(at_cmd) && $.eq(w, "function"))) {
          reserved = $.tup(false, false, true);
        } else if ((($.t(at_cmd) && $.in_(w, _END_WORDS)) || $.eq(w, "]]") || ($.eq(w, "in") && $.t($.getitem(ctx, 5)) && !$.t(at_cmd)))) {
          reserved = $.tup(false, true, false);
        } else if (($.t(at_esac) && $.eq(w, "esac"))) {
          $.setitem(ctx, 5, $.max($.sub($.getitem(ctx, 5), 1), 0));
          reserved = $.tup(false, true, false);
        }
        if ($.t(reserved)) {
          $m.append(out, w);
          i = $.iadd(i, $.len(w));
          $t3 = $.unpack(reserved, 3);
          $.setitem(ctx, 6, $t3[0]);
          $.setitem(ctx, 7, $t3[1]);
          $.setitem(ctx, 8, $t3[2]);
          continue;
        }
      }
      dparen = ($.t($t4 = word) ? $m.startswith(text, "((", i) : $t4);
      if (($.t(dparen) && !$.t(legacy))) {
        pairs = ((pairs == null) ? _paren_pairs(text) : pairs);
      }
      if ($.eq(c, "\"")) {
        $m.append(stack, ["dq", "", 0, limit, limit, 0, false, false, false]);
      } else if (($.t(dparen) && ($.t(legacy) || $.t(_arithmetic(pairs, i, limit))))) {
        $m.append(stack, ["ar", "", 0, limit, limit, 0, false, false, false]);
        $m.append(out, "((");
        i += 2;
        continue;
      } else if (($.eq(c, "(") && $.eq(closer, ")"))) {
        $.setitem(ctx, 2, $.getitem(ctx, 2) + 1);
      } else if (($.eq(c, ")") && $.eq(closer, ")") && $.t($.getitem(ctx, 2)))) {
        $.setitem(ctx, 2, $.getitem(ctx, 2) - 1);
      } else if (($.eq(c, ")") && $.eq(closer, ")") && !$.t($.getitem(ctx, 5)))) {
        $m.pop(stack);
      } else if (($.t(($.t(legacy) ? word : at_cmd)) && $m.startswith(text, "case", i) && $m.isspace($.slice(text, $.add(i, 4), $.add(i, 5))))) {
        $.setitem(ctx, 5, $.getitem(ctx, 5) + 1);
      } else if (($.t(legacy) && $.t(word) && $m.startswith(text, "esac", i) && $.in_($.slice(text, $.add(i, 4), $.add(i, 5)), $.tup("", " ", "\t", "\n", ";", "&", "|", ")")))) {
        $.setitem(ctx, 5, $.max($.sub($.getitem(ctx, 5), 1), 0));
      } else if (($.eq(c, "#") && $.t(word))) {
        j = i;
        while (($.lt(j, limit) && !$.in_($.getitem(text, j), LINE_BREAKS))) {
          j += 1;
        }
        $m.append(out, $.slice(text, i, j));
        i = j;
        continue;
      } else if (($.eq(c, "<") && $m.startswith(text, "<<", i) && !$m.startswith(text, "<<<", i))) {
        [delim, quoted, strip, j] = $.unpack(_heredoc_word(text, $.add(i, 2), limit), 4);
        if ($.t(delim)) {
          $m.append(pending, $.tup(delim, quoted, strip));
        }
        $m.append(out, $.slice(text, i, j));
        i = j;
        continue;
      } else if (($.eq(c, "\n") && $.t(pending))) {
        $m.append(out, c);
        i += 1;
        [delim, quoted, strip] = $.unpack($m.pop(pending, 0), 3);
        if ((lines == null)) {
          lines = _line_index(text);
        }
        [body_end, line_end] = $.unpack(_heredoc_end(lines, i, limit, delim, strip), 2);
        if ($.t(quoted)) {
          $m.append(out, $.slice(text, i, line_end));
          i = line_end;
        } else {
          $m.append(stack, ["hd", "", 0, body_end, line_end, 0, false, false, false]);
        }
        continue;
      }
    }
    $m.append(out, c);
    i += 1;
  }
  return $m.join("", out);
}
export function ansi_c_strings(text, quotes, cut, legacy) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, quotes, cut, legacy] = $.bindKw(arguments, ["text", "quotes", "cut", "legacy"]);
  if (quotes === undefined) quotes = true;
  if (cut === undefined) cut = true;
  if (legacy === undefined) legacy = false;
  let out, i, n, c, nxt, j;
  if ($.t(quotes)) {
    return _bash_reading(text, cut, legacy);
  }
  out = [];
  [i, n] = $.unpack($.tup(0, $.len(text)), 2);
  while ($.lt(i, n)) {
    c = $.getitem(text, i);
    nxt = (($.eq(c, "$") && $.lt($.add(i, 1), n)) ? $.getitem(text, $.add(i, 1)) : "");
    if ($.eq(nxt, "\"")) {
      i += 1;
      continue;
    }
    if (!$.eq(nxt, "'")) {
      $m.append(out, c);
      i += 1;
      continue;
    }
    j = $.add(i, 2);
    while (($.lt(j, n) && !$.eq($.getitem(text, j), "'"))) {
      j = $.iadd(j, ($.eq($.getitem(text, j), "\\") ? 2 : 1));
    }
    if ($.ge(j, n)) {
      $m.append(out, $.slice(text, i));
      break;
    }
    $m.append(out, _ansi_c_body($.slice(text, $.add(i, 2), j), cut));
    i = $.add(j, 1);
  }
  return $m.join("", out);
}
_ANSI_C_V1 = re.compile("\\$'((?:[\\w./-]|\\\\x[0-9a-fA-F]{1,2}+|\\\\[0-7]{1,3}+)*+)'");
_ANSI_C_V1_ESCAPE = re.compile("\\\\x([0-9a-fA-F]{1,2})|\\\\([0-7]{1,3})");
export function _ansi_c_v1_char(m) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [m] = $.bindKw(arguments, ["m"]);
  let ch;
  ch = $.chr(($.t(m.group(1)) ? $.int(m.group(1), 16) : $.int(m.group(2), 8)));
  return (($.eq(ch, "\u0000") || $.t(_ANSI_C_KEEP.fullmatch(ch))) ? ch : "_");
}
export function ansi_c_strings_v1(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return _ANSI_C_V1.sub(((m) => $.getitem($m.split(_ANSI_C_V1_ESCAPE.sub(_ansi_c_v1_char, m.group(1)), "\u0000", 1), 0)), text);
}
export function ansi_c_spells_command(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let n, i, j, value;
  n = $.len(text);
  i = $m.find(text, "$'");
  while ($.ge(i, 0)) {
    j = $.add(i, 2);
    while (($.lt(j, n) && !$.eq($.getitem(text, j), "'"))) {
      if (!$.eq($.getitem(text, j), "\\")) {
        j += 1;
        continue;
      }
      if (($.lt($.add(j, 1), n) && $.in_($.getitem(text, $.add(j, 1)), "xuU01234567"))) {
        [value, j] = $.unpack(_ansi_c_escape(text, j), 2);
        if (($.isinstance(value, $.int) && $.lt(value, 128) && $m.isalnum($.chr(value)))) {
          return true;
        }
      } else {
        j += 2;
      }
    }
    i = $m.find(text, "$'", $.max($.sub(j, 1), $.add(i, 2)));
  }
  return false;
}
ESCAPED_REASON = "types text spelled in escape codes";
READINGS_SEP = "\n;\n";
export function join_continuations(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return _CONTINUATION.sub("", re.sub("\\\\\\r\\n", "", text));
}
_SUBST_BLANK = $.frozenset(" \t\n\r\u000c\u000b");
export function _drop_empty_substitutions(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let out, opens, ticks, last, i, n, c, _, at, before, kind;
  out = [];
  opens = [];
  ticks = 0;
  last = -1;
  [i, n] = $.unpack($.tup(0, $.len(text)), 2);
  while ($.lt(i, n)) {
    c = $.getitem(text, i);
    if (($.eq(c, "$") && $.lt($.add(i, 1), n) && $.eq($.getitem(text, $.add(i, 1)), "("))) {
      $m.append(opens, $.tup("$", $.len(out), last));
      out = $.iadd(out, "$(");
      last = ($.len(out) - 1);
      i += 2;
      continue;
    }
    if (($.eq(c, "`") && $.t(ticks))) {
      while (!$.eq($.getitem($.getitem(opens, -1), 0), "`")) {
        $m.pop(opens);
      }
      [_, at, before] = $.unpack($m.pop(opens), 3);
      ticks -= 1;
      if ($.eq(last, at)) {
        $.delSlice(out, at, null);
        last = before;
      } else {
        $m.append(out, c);
        last = ($.len(out) - 1);
      }
      i += 1;
      continue;
    }
    if ($.eq(c, "`")) {
      $m.append(opens, $.tup("`", $.len(out), last));
      ticks += 1;
      $m.append(out, c);
      last = ($.len(out) - 1);
      i += 1;
      continue;
    }
    if (($.eq(c, "(") && $.t(opens))) {
      $m.append(opens, $.tup("(", $.len(out), last));
    } else if (($.eq(c, ")") && $.t(opens) && $.in_($.getitem($.getitem(opens, -1), 0), "$("))) {
      [kind, at, before] = $.unpack($m.pop(opens), 3);
      if (($.eq(kind, "$") && $.eq(last, $.add(at, 1)))) {
        $.delSlice(out, at, null);
        last = before;
        i += 1;
        continue;
      }
    }
    $m.append(out, c);
    if (!$.in_(c, _SUBST_BLANK)) {
      last = ($.len(out) - 1);
    }
    i += 1;
  }
  return $m.join("", out);
}
export function _flatten_substitutions(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let out, i, n, c, j, k, depth, ch;
  out = $.list(text);
  [i, n] = $.unpack($.tup(0, $.len(text)), 2);
  while ($.lt(i, n)) {
    c = $.getitem(text, i);
    if ($.eq(c, "`")) {
      j = $m.find(text, "`", $.add(i, 1));
      j = ($.lt(j, 0) ? n : j);
      for (k of $.iter($.range($.add(i, 1), j))) {
        if ($.in_($.getitem(out, k), "()")) {
          $.setitem(out, k, " ");
        }
      }
      i = $.add(j, 1);
      continue;
    }
    if (($.in_(c, "$<=") && $.lt($.add(i, 1), n) && $.eq($.getitem(text, $.add(i, 1)), "("))) {
      [depth, k] = $.unpack($.tup(1, $.add(i, 2)), 2);
      while ($.lt(k, n)) {
        ch = $.getitem(text, k);
        if ($.eq(ch, "(")) {
          depth += 1;
          $.setitem(out, k, " ");
        } else if ($.eq(ch, ")")) {
          depth -= 1;
          if ($.eq(depth, 0)) {
            break;
          }
          $.setitem(out, k, " ");
        } else if ($.eq(ch, "`")) {
          $.setitem(out, k, " ");
        }
        k += 1;
      }
      i = $.add(k, 1);
      continue;
    }
    i += 1;
  }
  return $m.join("", out);
}
_EMPTY_PARAMS = re.compile("\\$(?:[@*]|\\{[@*]\\})");
_LIT_WORDS = "[^ \\t\\n\\r\\f\\v;&|()<>'\\\"`$\\\\]+(?:[ \\t]+[^ \\t\\n\\r\\f\\v;&|()<>'\\\"`$\\\\]+)*";
_LIT_VALUE = ("(?:'([^'\\n]*)'|\\\"([^\\\"$`\\\\\\n]*)\\\"|(" + $.fmt(_LIT_WORDS) + "))");
_LITERAL_OUTPUT = re.compile(("\\$\\((?:printf|echo)(?:[ \\t]+-[A-Za-z]+)*[ \\t]+" + $.fmt(_LIT_VALUE) + "[ \\t]*\\)|`(?:printf|echo)(?:[ \\t]+-[A-Za-z]+)*[ \\t]+" + $.fmt(_LIT_VALUE) + "[ \\t]*`"));
_ASSIGN = re.compile("(?:^|[ \\t\\n\\r\\f\\v;&|(])([A-Za-z_][A-Za-z0-9_]*)=(?:'([^'\\n]*)'|\\\"?(\\$\\([^()\\n]*\\)|`[^`\\n]*`)\\\"?|\\\"([^\\\"$`\\\\\\n]*)\\\"|([^ \\t\\n\\r\\f\\v;&|()<>'\\\"`$\\\\]*))");
_VAR_USE = re.compile("\\$\\{([A-Za-z_][A-Za-z0-9_]*)\\}|\\$([A-Za-z_][A-Za-z0-9_]*)");
_MAX_ASSIGNED = 64;
export function _literal_output(m) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [m] = $.bindKw(arguments, ["m"]);
  return $.next((function* ($first) { for (const g of $.iter($first)) { if (!(g != null)) continue; yield g; } })($.iter(m.groups())));
}
export function _expand_variables(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let values, m, value;
  values = $.dictOf();
  for (m of $.iter(_ASSIGN.finditer(text))) {
    value = $.next((function* ($first) { for (const g of $.iter($first)) { if (!(g != null)) continue; yield g; } })($.iter($.slice(m.groups(), 1))), "");
    if (((m.group(3) != null) && $m.startswith(value, "`"))) {
      value = ("$(" + $.fmt($.slice(value, 1, -1)) + ")");
    }
    $.setitem(values, m.group(1), value);
    if ($.ge($.len(values), _MAX_ASSIGNED)) {
      break;
    }
  }
  if (!$.t(values)) {
    return text;
  }
  return _VAR_USE.sub(((m) => { let $t1; return values.get(($.t($t1 = m.group(1)) ? $t1 : m.group(2)), m.group(0)); }), text);
}
export function substitution_reading(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  if ((!$.in_("(", text) && !$.in_("`", text) && !$.in_("$", text))) {
    return text;
  }
  text = _EMPTY_PARAMS.sub("", text);
  text = _LITERAL_OUTPUT.sub(_literal_output, text);
  text = _expand_variables(text);
  return _flatten_substitutions(_drop_empty_substitutions(text));
}
export function normalize_for_deny(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let out, readings, cuts, done, extra;
  out = re.sub("\\$\\{IFS\\}|\\$IFS", " ", text);
  out = re.sub("\\\\\\r?\\n", " ", out);
  readings = $.tup(out);
  if (($.in_("$'", out) || $.in_("$\"", out))) {
    cuts = (($.in_("\\", out) || $.in_("\u0000", out)) ? $.tup(true, false) : $.tup(true));
    readings = $.dict.fromkeys($.add([ansi_c_strings_v1(out)], (() => { const $r = []; for (const [q, legacy] of $.iter($.tup($.tup(true, false), $.tup(true, true), $.tup(false, false)))) { for (const c of $.iter(cuts)) { $r.push(ansi_c_strings(out, q, c, legacy)); } } return $r; })()));
  }
  readings = $.list(readings);
  done = $.list($.dict.fromkeys((function* ($first) { for (const r of $.iter($first)) { yield _unquoted(r); } })($.iter(readings))));
  extra = $.dict.fromkeys((function* ($first) { for (const r of $.iter($first)) { yield _unquoted(substitution_reading(r)); } })($.iter(readings)));
  return $m.join(READINGS_SEP, $.add((() => { const $r = []; for (const r of $.iter(extra)) { if (!!$.in_(r, done)) continue; $r.push(r); } return $r; })(), done));
}
export function _unquoted(r) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [r] = $.bindKw(arguments, ["r"]);
  r = re.sub("(['\"])([\\w./-]*)\\1", "\\2", r);
  return re.sub("\\\\(?=[A-Za-z0-9./-])", "", r);
}
export function normalize_for_deny_v1(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let out;
  out = re.sub("\\\\\\r?\\n", " ", re.sub("\\$\\{IFS\\}|\\$IFS", " ", text));
  out = re.sub("(['\"])([\\w./-]*)\\1", "\\2", ansi_c_strings_v1(out));
  return re.sub("\\\\(?=[A-Za-z0-9])", "", out);
}
_LINE_SPLIT = re.compile("[\\r\\n]+");
_COMMAND_LIST_SPLIT = re.compile("[;&]+");
_WORD = re.compile("[^ \\t\\n\\r\\f\\v'\"<>|]+");
_SAVE_TOKEN = re.compile("[^ \\t\\n\\r\\f\\v'\"<>|]+|>");
_FETCH_NAMES = $.frozenset($.setOf("curl", "wget"));
_OUTPUT_OPTION = re.compile("-[A-Za-z0-9]*[oO]|--output|--output-document");
_ATTACHED_OUTPUT = re.compile("--(?:output|output-document)=(.+)|-[A-Za-z0-9]*?[oO](.+)");
_RUNNER_NAME = re.compile("(?:(?:ba|z|da|k|a|c|tc|mk|ya)?sh|fish|python[0-9.]*|perl[0-9.]*|ruby|node(?:js)?|php[0-9.]*|osascript|source|\\.)", $.or_(re.I, re.A));
_WRAP_NAME = re.compile(_WRAP, $.or_(re.I, re.A));
_WRAP_ARG = re.compile("[A-Za-z0-9_]+=.*|[0-9][0-9.]*[smhdSMHD]?");
_ASCII_LOWER = $.str.maketrans("ABCDEFGHIJKLMNOPQRSTUVWXYZ", "abcdefghijklmnopqrstuvwxyz");
export function _last_part(word) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [word] = $.bindKw(arguments, ["word"]);
  return $.getitem($m.rsplit(word, "/", 1), -1);
}
export function _file_name(word) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [word] = $.bindKw(arguments, ["word"]);
  return $m.translate(_last_part($m.rstrip(word, "/")), _ASCII_LOWER);
}
export function _is_fetch(word) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [word] = $.bindKw(arguments, ["word"]);
  return $.in_($m.translate(_last_part(word), _ASCII_LOWER), _FETCH_NAMES);
}
export function _add_name(names, word) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [names, word] = $.bindKw(arguments, ["names", "word"]);
  let name;
  name = _file_name(word);
  if (($.t(name) && !$.eq(name, "-"))) {
    names.add(name);
  }
}
export function _saved_names(command) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [command] = $.bindKw(arguments, ["command"]);
  let names, stage, tokens, fetch, tee, take, i, t, m, $t1;
  names = $.setOf_();
  for (stage of $.iter($m.split(command, "|"))) {
    tokens = _SAVE_TOKEN.findall(stage);
    fetch = $.any((function* ($first) { for (const t of $.iter($first)) { yield _is_fetch(t); } })($.iter(tokens)));
    tee = ($.bool(tokens) && $.eq(_file_name($.getitem(tokens, 0)), "tee"));
    take = false;
    for ([i, t] of $.iter($.enumerate(tokens))) {
      if ($.eq(t, ">")) {
        take = true;
        continue;
      }
      if ($.t(take)) {
        take = false;
        _add_name(names, t);
      } else if ($m.startswith(t, "-")) {
        if ($.t(_OUTPUT_OPTION.fullmatch(t))) {
          take = true;
        } else if ($.t((m = _ATTACHED_OUTPUT.fullmatch(t)))) {
          _add_name(names, ($.t($t1 = m.group(1)) ? $t1 : m.group(2)));
        }
        continue;
      }
      if (($.t(tee) && $.gt(i, 0))) {
        _add_name(names, t);
      } else if (($.t(fetch) && $.in_("/", t) && !$.t(_is_fetch(t)))) {
        _add_name(names, $.getitem(re.split("[?#]", t, $.kw({ maxsplit: 1 })), 0));
      }
    }
  }
  return names;
}
export function _runs_saved(words, saved) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [words, saved] = $.bindKw(arguments, ["words", "saved"]);
  let i, args;
  i = 0;
  while (($.lt(i, $.len(words)) && ($.t(_WRAP_NAME.fullmatch(_last_part($.getitem(words, i)))) || $.t(_WRAP_ARG.fullmatch($.getitem(words, i)))))) {
    i += 1;
    while (($.lt(i, $.len(words)) && $m.startswith($.getitem(words, i), "-"))) {
      i += 1;
    }
  }
  if ($.eq(i, $.len(words))) {
    return false;
  }
  if (($.in_("/", $.getitem(words, i)) && $.in_(_file_name($.getitem(words, i)), saved))) {
    return true;
  }
  if ($.t(_RUNNER_NAME.fullmatch(_last_part($.getitem(words, i))))) {
    args = (() => { const $r = []; for (const w of $.iter($.slice(words, $.add(i, 1)))) { if (!!$m.startswith(w, "-")) continue; $r.push(w); } return $r; })();
    return ($.bool(args) && $.in_(_file_name($.getitem(args, 0)), saved));
  }
  return false;
}
export function runs_downloaded_file(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let line, saved, command;
  for (line of $.iter($m.split(_LINE_SPLIT, text))) {
    saved = $.setOf_();
    for (command of $.iter($m.split(_COMMAND_LIST_SPLIT, line))) {
      if (($.t(saved) && $.any((function* ($first) { for (const stage of $.iter($first)) { yield _runs_saved(_WORD.findall(stage), saved); } })($.iter($m.split(command, "|")))))) {
        return true;
      }
      if ($.any((function* ($first) { for (const w of $.iter($first)) { yield _is_fetch(w); } })($.iter(_WORD.findall(command))))) {
        saved = $.ior(saved, _saved_names(command));
      }
    }
  }
  return false;
}
CONFIRM_COMBOS = [$.setOf("cmd", "delete"), $.setOf("cmd", "shift", "delete"), $.setOf("cmd", "option", "delete")];
SEND_COMBOS = [$.setOf("cmd", "return"), $.setOf("cmd", "shift", "d")];
WINDOWS_SEND_COMBOS = [$.setOf("control", "return"), $.setOf("option", "s")];
FOCUS_KEYS = $.setOf("return", "space");
RETURN_CHORDS = [$.setOf("control", "m"), $.setOf("control", "j"), $.setOf("control", "o")];
export function return_chord(keys) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [keys] = $.bindKw(arguments, ["keys"]);
  let down;
  down = (() => { const $r = $.setOf(); for (const k of $.iter(keys)) { $r.add(_unside(k)); } return $r; })();
  return ($.in_("return", down) || $.any((function* ($first) { for (const c of $.iter($first)) { yield $.le(c, down); } })($.iter(RETURN_CHORDS))));
}
SAFE_KEYS = $.setOf("up", "down", "left", "right", "tab", "escape", "pageup", "pagedown", "home", "end");
DELETE_KEYS = $.frozenset($.setOf("delete", "forwarddelete"));
DELETE_REASON = "where Delete may delete what is selected";
TEXT_INPUT_ROLES = $.setOf("AXTextField", "AXTextArea", "AXSearchField", "AXComboBox", "field", "combobox", "document");
TERMINAL_ROLES = $.setOf("terminal");
SINGLE_LINE_ROLES = $.setOf("AXTextField", "AXSearchField", "AXComboBox", "field", "combobox");
ADDRESS_BAR_IDS = $.frozenset($.setOf("web_browser_address_and_search_field", "urlbar-input"));
ADDRESS_BAR_NAMES = $.frozenset($.setOf("address and search bar", "search or enter address"));
SAFARI_BAR_NAME = "smart search field";
_SCRIPT_SCHEME = re.compile("(?i)^\\s*(?:javascript|data|file|vbscript)\\s*:");
SCRIPT_BAR_REASON = "a javascript:, data:, file: or vbscript: address entered in the browser runs code or reads files";
export function chrome_marked(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let role, $t1;
  role = $.str(($.t($t1 = el.get("role")) ? $t1 : ""));
  return (!$m.startswith(role, "AX") || (el.get("chrome_ui") === true));
}
export function _safari_bar(el, need_chrome) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, need_chrome] = $.bindKw(arguments, ["el", "need_chrome"]);
  if (need_chrome === undefined) need_chrome = false;
  let $t1, $t2, $t3, $t4;
  return ($.t($t3 = $.in_($.str(($.t($t4 = el.get("role")) ? $t4 : "")), SINGLE_LINE_ROLES)) ? ($.t($t2 = $.any((function* ($first) { for (const n of $.iter($first)) { yield $.eq($m.lower(n), SAFARI_BAR_NAME); } })($.iter(element_names(el))))) ? ($.t($t1 = !$.t(need_chrome)) ? $t1 : chrome_marked(el)) : $t2) : $t3);
}
export function submits_one_line(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let end, body, $t1;
  $t1 = false;
  for (end of $.iter($.tup("\r\n", "\n", "\r"))) {
    if ($m.endswith(text, end)) {
      body = $.slice(text, null, $.neg($.len(end)));
      $t1 = true;
      break;
    }
  }
  if (!$t1) {
    return false;
  }
  if ((!$.t($m.strip(body)) || !$.t(plain_line(body)))) {
    return false;
  }
  return !$.t(_SCRIPT_SCHEME.match($m.join("", (function* ($first) { for (const ch of $.iter($first)) { if (!!$.eq(unicodedata.category(ch), "Cf")) continue; yield ch; } })($.iter(body)))));
}
export function presses_return(cmd, held) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held] = $.bindKw(arguments, ["cmd", "held"]);
  if (held === undefined) held = $.tup();
  let $t1;
  if ($.eq(cmd.verb, "press")) {
    return return_chord([...$.spread($.getitem(cmd.args, "keys")), ...$.spread(held)]);
  }
  return ($.t($t1 = $.eq(cmd.verb, "hold")) ? return_chord([$.str(cmd.args.get("key")), ...$.spread(held)]) : $t1);
}
NEW_LAYER_BACKS_OUT = re.compile("^(?:cancel|close|back|no|not now)$", re.IGNORECASE);
NEW_LAYER_DEFAULT_NAMES = re.compile("\\b(?:replace|don[’']?t save|discard|overwrite|remove|continue|ok|okay|confirm|accept|allow|install|buy|purchase|subscribe|post|publish|share|reply|forward|archive|sign in|log in|join|start|run)\\b", re.IGNORECASE);
export function return_into_new_layer(cmd, before, now) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, before, now] = $.bindKw(arguments, ["cmd", "before", "now"]);
  let seen, el, name, $t1;
  if (!($.t(presses_return(cmd)) || ($.in_(cmd.verb, TEXT_VERBS) && $.t(has_line_break($.getitem(cmd.args, "text")))))) {
    return "";
  }
  seen = (() => { const $r = $.setOf(); for (const e of $.iter(before)) { if (!$.isinstance(e, $.dict)) continue; $r.add($.tup(e.get("role"), element_name(e))); } return $r; })();
  for (el of $.iter(now)) {
    if ((!$.isinstance(el, $.dict) || !$.in_($m.lower($m.strip($.str(($.t($t1 = el.get("role")) ? $t1 : "")))), BUTTON_ROLES))) {
      continue;
    }
    name = element_name(el);
    if (($.in_($.tup(el.get("role"), name), seen) || $.t(NEW_LAYER_BACKS_OUT.match(name)) || (el.get("enabled") === false))) {
      continue;
    }
    if (($.t(name) && !$.t(risky(name)) && !$.t(NEW_LAYER_DEFAULT_NAMES.search(name)))) {
      continue;
    }
    return ("always asks: Return in a sheet, dialog or window that opened after the screen this line was planned on, where it may press " + $.fmt(element_describe(el)));
  }
  return "";
}
export function search_or_address_field(el, need_chrome) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, need_chrome] = $.bindKw(arguments, ["el", "need_chrome"]);
  if (need_chrome === undefined) need_chrome = false;
  let role, ident, $t1;
  role = $.str(($.t($t1 = el.get("role")) ? $t1 : ""));
  if ($.eq(role, "AXSearchField")) {
    return true;
  }
  if ((!$.in_(role, SINGLE_LINE_ROLES) || ($.t(need_chrome) && !$.t(chrome_marked(el))))) {
    return false;
  }
  ident = el.get("id");
  if (($.isinstance(ident, $.str) && $.in_($m.lower($m.strip(ident)), ADDRESS_BAR_IDS))) {
    return true;
  }
  return $.any((function* ($first) { for (const n of $.iter($first)) { yield $.in_($m.lower(n), ADDRESS_BAR_NAMES); } })($.iter(element_names(el))));
}
export function browser_address_bar(el, marked) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, marked] = $.bindKw(arguments, ["el", "marked"]);
  if (marked === undefined) marked = true;
  let ident, $t1;
  if ((!$.isinstance(el, $.dict) || !$.in_($.str(($.t($t1 = el.get("role")) ? $t1 : "")), SINGLE_LINE_ROLES))) {
    return false;
  }
  if (($.t(marked) && !$.t(chrome_marked(el)))) {
    return false;
  }
  ident = el.get("id");
  if (($.isinstance(ident, $.str) && $.in_($m.lower($m.strip(ident)), ADDRESS_BAR_IDS))) {
    return true;
  }
  return $.any((function* ($first) { for (const n of $.iter($first)) { yield ($.in_($m.lower(n), ADDRESS_BAR_NAMES) || $.eq($m.lower(n), SAFARI_BAR_NAME)); } })($.iter(element_names(el))));
}
_SEND_BUTTON = re.compile("\\b(?:send|submit|post|reply|envoyer|enviar|senden|invia)\\b", re.IGNORECASE);
_SAVE_PANEL = re.compile("\\bsave as:", re.IGNORECASE);
_SAVE_BUTTON = re.compile("^\\s*save\\s*$", re.IGNORECASE);
_FILE_FORMAT = re.compile("\\bfile format\\b", re.IGNORECASE);
_SHARE_WORDS = re.compile("\\b(?:share|shared|sharing|send|upload|publish|post|airdrop|e-?mail|mail|message|invite)\\b", re.IGNORECASE);
export function _save_panel_dialog(el, app, screen) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, app, screen] = $.bindKw(arguments, ["el", "app", "screen"]);
  if (app === undefined) app = null;
  if (screen === undefined) screen = $.tup();
  let dialog, $t1, $t2, $t3;
  if ($.any((function* ($first) { for (const n of $.iter($first)) { yield risky(n); } })($.iter(element_names(el))))) {
    return false;
  }
  if (($.t($m.strip(($.t($t1 = app) ? $t1 : ""))) && $.t(_browser_id(app)))) {
    return false;
  }
  dialog = element_dialog(el);
  if ((!$.t(dialog) || !$.t(_SAVE_PANEL.search(dialog)) || $.t(_SHARE_WORDS.search(dialog)))) {
    return false;
  }
  if ((!$.eq(el.get("layer"), "sheet") && !$.any((function* ($first) { for (const e of $.iter($first)) { yield ($.t($t3 = $.isinstance(e, $.dict)) ? ($.t($t2 = $.eq(e.get("layer"), "sheet")) ? _SAVE_PANEL.search(element_dialog(e)) : $t2) : $t3); } })($.iter(screen))))) {
    return false;
  }
  return !$.t(risky(_FILE_FORMAT.sub(" ", dialog)));
}
export function save_panel_field(el, app, screen) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, app, screen] = $.bindKw(arguments, ["el", "app", "screen"]);
  if (app === undefined) app = null;
  if (screen === undefined) screen = $.tup();
  let $t1, $t2;
  return ($.t($t1 = $.in_($.str(($.t($t2 = el.get("role")) ? $t2 : "")), SINGLE_LINE_ROLES)) ? _save_panel_dialog(el, app, screen) : $t1);
}
export function save_panel_save_button(el, app, screen) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, app, screen] = $.bindKw(arguments, ["el", "app", "screen"]);
  if (app === undefined) app = null;
  if (screen === undefined) screen = $.tup();
  let $t1, $t2;
  return ($.t($t2 = $.eq(element_role(el), "button")) ? ($.t($t1 = $.bool(_SAVE_BUTTON.fullmatch(element_name(el)))) ? _save_panel_dialog(el, app, screen) : $t1) : $t2);
}
_SEARCH_BOX_ROLES = $.frozenset($.setOf("AXComboBox", "AXSearchField", "combobox", "search"));
_SEARCH_BOX_SENDS = re.compile("\\b(?:send|sends|message|messages|reply|comment|post)\\b", re.IGNORECASE);
_COMPOSE_WORDS = re.compile("\\b(?:comment|compose|new message|reply|post|send|tweet)\\b", re.IGNORECASE);
export function _floor_search_box(el, app, screen) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, app, screen] = $.bindKw(arguments, ["el", "app", "screen"]);
  let names, low, e, $t1, $t2, $t3;
  if ((!$.isinstance(el, $.dict) || !$.in_($.str(($.t($t1 = el.get("role")) ? $t1 : "")), _SEARCH_BOX_ROLES))) {
    return false;
  }
  names = element_names(el);
  if (!$.any((function* ($first) { for (const n of $.iter($first)) { yield $m.startswith($m.lower($m.strip(n)), "search"); } })($.iter(names)))) {
    return false;
  }
  if ($.any((function* ($first) { for (const n of $.iter($first)) { yield _SEARCH_BOX_SENDS.search(n); } })($.iter(names)))) {
    return false;
  }
  low = $m.lower($m.strip(($.t($t2 = app) ? $t2 : "")));
  if (($.in_(low, FLOOR_CHAT_APPS) || $.in_(low, _MAIL_APPS))) {
    return false;
  }
  if ((_send_screen(screen) != null)) {
    return false;
  }
  for (e of $.iter(screen)) {
    if (!$.isinstance(e, $.dict)) {
      continue;
    }
    if (($.eq(_kind(e), "press") && $.any((function* ($first) { for (const n of $.iter($first)) { yield _COMPOSE_WORDS.search(n); } })($.iter(element_names(e)))))) {
      return false;
    }
    if ($.any((function* ($first) { for (const k of $.iter($first)) { yield _WEB_CHAT_MAIL.search($.str(($.t($t3 = e.get(k)) ? $t3 : ""))); } })($.iter($.tup("title", "value", "window"))))) {
      return false;
    }
  }
  return true;
}
export function _send_screen(screen) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [screen] = $.bindKw(arguments, ["screen"]);
  let el;
  for (el of $.iter(screen)) {
    if ((!$.isinstance(el, $.dict) || $.t(el.get("offscreen")) || !$.eq(_kind(el), "press"))) {
      continue;
    }
    if ($.any((function* ($first) { for (const n of $.iter($first)) { yield _SEND_BUTTON.search(n); } })($.iter(element_names(el))))) {
      return el;
    }
  }
  return null;
}
DOCUMENT_APPS = $.frozenset($.setOf("com.apple.notes", "com.apple.textedit", "com.apple.iwork.pages", "com.microsoft.word", "md.obsidian", "net.shinyfrog.bear"));
CODE_EDITOR_APPS = $.frozenset($.setOf("com.apple.dt.xcode", "com.microsoft.vscode", "com.todesktop.230313mzl4w4u92", "com.jetbrains.intellij", "com.jetbrains.intellij.ce", "com.jetbrains.pycharm", "com.jetbrains.pycharm.ce", "com.jetbrains.webstorm", "com.jetbrains.goland", "com.jetbrains.clion", "com.jetbrains.rider", "com.jetbrains.rubymine", "com.jetbrains.phpstorm", "com.jetbrains.datagrip", "com.jetbrains.rustrover", "com.sublimetext.3", "com.sublimetext.4"));
EDITOR_APPS = $.or_(DOCUMENT_APPS, CODE_EDITOR_APPS);
MULTILINE_ROLES = $.setOf("AXTextArea", "document");
MULTILINE_REASON = "multiline text presses Return";
CODE_EDITOR_AREA = re.compile("(?i)^(source editor|editor content|editor for)\\b");
CHAT_LIKE = re.compile("(?i)\\b(chat|message|reply|comment|ask|prompt|agent|composer|copilot|assistant|send|question|post|write|input)");
TERMINAL_LIKE = re.compile("(?i)\\b(terminal|console|shell|bash|zsh|fish|powershell|pwsh|cmd|ssh|tty)\\b");
TERMINAL_APPS = $.frozenset($.setOf("com.apple.terminal", "com.googlecode.iterm2", "dev.warp.warp-stable", "net.kovidgoyal.kitty", "org.alacritty", "io.alacritty", "com.github.wez.wezterm", "co.zeit.hyper", "com.mitchellh.ghostty"));
SHELL_LINE_APPS = $.or_(TERMINAL_APPS, $.frozenset($.setOf("com.microsoft.vscode", "com.microsoft.vscodeinsiders", "com.vscodium", "com.todesktop.230313mzl4w4u92", "com.exafunction.windsurf", "dev.zed.zed", "com.panic.nova", "com.jetbrains.intellij", "com.jetbrains.intellij.ce", "com.jetbrains.pycharm", "com.jetbrains.pycharm.ce", "com.jetbrains.webstorm", "com.jetbrains.goland", "com.jetbrains.clion", "com.jetbrains.rider", "com.jetbrains.phpstorm", "com.jetbrains.rubymine", "com.jetbrains.datagrip", "com.google.android.studio", "org.gnu.emacs", "org.vim.macvim", "com.apple.screensharing", "com.microsoft.rdc.macos", "com.microsoft.rdc.mac", "com.realvnc.vncviewer", "com.teamviewer.teamviewer", "com.philandro.anydesk", "com.p5sys.jump.mac.viewer", "tv.parsec.www", "com.parallels.desktop.console", "com.vmware.fusion", "com.utmapp.utm")));
export function may_run_shell_line(app) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [app] = $.bindKw(arguments, ["app"]);
  return (!$.t(app) || $.in_($m.casefold(app), SHELL_LINE_APPS));
}
export function terminal_view(el, app) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, app] = $.bindKw(arguments, ["el", "app"]);
  if (app === undefined) app = null;
  let role, $t1, $t2;
  if (!$.isinstance(el, $.dict)) {
    return false;
  }
  role = $.str(($.t($t1 = el.get("role")) ? $t1 : ""));
  if ($.in_(role, TERMINAL_ROLES)) {
    return true;
  }
  if ((!$.in_(role, TEXT_INPUT_ROLES) && !$.in_(role, MULTILINE_ROLES))) {
    return false;
  }
  if ($.in_($m.lower(($.t($t2 = app) ? $t2 : "")), TERMINAL_APPS)) {
    return true;
  }
  return $.any((function* ($first) { for (const n of $.iter($first)) { yield TERMINAL_LIKE.search($m.replace(n, "_", " ")); } })($.iter(element_surroundings(el))));
}
NO_LINE_ROLES = $.frozenset($.setOf("list", "outline", "table", "tree", "browser", "row", "outlinerow", "cell", "listitem", "list item", "treeitem", "tree item", "menu", "menubar", "menubaritem", "menuitem", "menu item", "button", "push button", "pushbutton", "checkbox", "check box", "radiobutton", "radio button", "popupbutton", "tab", "tabgroup", "page tab", "page tab list", "link"));
export function runs_line(el, app) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, app] = $.bindKw(arguments, ["el", "app"]);
  if (app === undefined) app = null;
  let role, $t1, $t2;
  if (!$.isinstance(el, $.dict)) {
    return true;
  }
  if ($.t(terminal_view(el, app))) {
    return true;
  }
  if ($.in_($.str(($.t($t1 = el.get("role")) ? $t1 : "")), SINGLE_LINE_ROLES)) {
    return false;
  }
  role = $m.replace($m.lower($.str(($.t($t2 = el.get("role")) ? $t2 : ""))), "_", " ");
  return !$.in_(($m.startswith(role, "ax") ? $.slice(role, 2) : role), NO_LINE_ROLES);
}
export function element_surroundings(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let out, k, v;
  out = element_names(el);
  for (k of $.iter($.tup("ancestor", "dialog", "layer", "context"))) {
    v = el.get(k);
    if (($.isinstance(v, $.str) && $.t($m.strip(v)))) {
      $m.append(out, $m.strip(v));
    }
  }
  return out;
}
export function editor_text_area(el, app) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, app] = $.bindKw(arguments, ["el", "app"]);
  let around, $t1, $t2, $t3;
  app = $m.lower(($.t($t1 = app) ? $t1 : ""));
  if ((!$.in_(app, EDITOR_APPS) || !$.in_($.str(($.t($t2 = el.get("role")) ? $t2 : "")), MULTILINE_ROLES))) {
    return false;
  }
  around = (() => { const $r = []; for (const n of $.iter(element_surroundings(el))) { $r.push($m.replace(n, "_", " ")); } return $r; })();
  if ($.any((function* ($first) { for (const n of $.iter($first)) { yield ($.t($t3 = CHAT_LIKE.search(n)) ? $t3 : TERMINAL_LIKE.search(n)); } })($.iter(around)))) {
    return false;
  }
  if ($.in_(app, CODE_EDITOR_APPS)) {
    return $.any((function* ($first) { for (const n of $.iter($first)) { yield CODE_EDITOR_AREA.search(n); } })($.iter(element_names(el))));
  }
  return true;
}
export function return_may_send(el, app, need_chrome) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, app, need_chrome] = $.bindKw(arguments, ["el", "app", "need_chrome"]);
  if (app === undefined) app = null;
  if (need_chrome === undefined) need_chrome = false;
  let $t1;
  if (!$.isinstance(el, $.dict)) {
    return false;
  }
  if ((!$.in_($.str(($.t($t1 = el.get("role")) ? $t1 : "")), TEXT_INPUT_ROLES) || $.t(search_or_address_field(el, need_chrome)))) {
    return false;
  }
  return !$.t(editor_text_area(el, app));
}
export function is_focus_key(cmd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
  let $t1;
  if ($.eq(cmd.verb, "press")) {
    return ($.t($t1 = $.bool($.and_($.setOf_($.getitem(cmd.args, "keys")), FOCUS_KEYS))) ? $t1 : return_chord($.getitem(cmd.args, "keys")));
  }
  return ($.eq(cmd.verb, "hold") && $.in_(cmd.args.get("key"), FOCUS_KEYS));
}
MODIFIER_KEYS = $.setOf("cmd", "control", "option", "shift", "fn");
CHORD_MODIFIERS = $.setOf("cmd", "control", "option");
export function has_line_break(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return $.any((function* ($first) { for (const ch of $.iter($first)) { yield $.in_(ch, LINE_BREAKS); } })($.iter(text)));
}
export function fires_at_point(cmd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
  if ($.in_(cmd.verb, $.tup("click", "double"))) {
    return $.in_("x", cmd.args);
  }
  return ($.eq(cmd.verb, "drag") || ($.eq(cmd.verb, "release") && $.eq(cmd.args.get("key"), "mouse")));
}
export function pastes(keys) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [keys] = $.bindKw(arguments, ["keys"]);
  keys = (() => { const $r = $.setOf(); for (const k of $.iter(keys)) { $r.add(_unside(k)); } return $r; })();
  return ($.in_("v", keys) && $.bool($.and_(keys, $.setOf("cmd", "control"))));
}
REPORTED_FOCUS = "reported_focus";
BUTTON_ROLES = $.frozenset($.setOf("axbutton", "button", "push button", "pushbutton", "push_button"));
export function focused_button(els) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [els] = $.bindKw(arguments, ["els"]);
  let el, $t1;
  for (el of $.iter(els)) {
    if (($.isinstance(el, $.dict) && $.in_($m.lower($m.strip($.str(($.t($t1 = el.get("role")) ? $t1 : "")))), BUTTON_ROLES))) {
      return ("the focused element is " + $.fmt(element_describe(el)) + ", where a space or Return presses it");
    }
  }
  return "";
}
export function presses_focus(cmd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
  let $t1, $t2;
  if ($.t(is_focus_key(cmd))) {
    return true;
  }
  return ($.t($t2 = $.in_(cmd.verb, TEXT_VERBS)) ? ($.t($t1 = $.in_(" ", $.getitem(cmd.args, "text"))) ? $t1 : has_line_break($.getitem(cmd.args, "text"))) : $t2);
}
export function leaves_field_at(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let i, ch;
  for ([i, ch] of $.iter($.enumerate(text))) {
    if ((!$.in_(ch, LINE_BREAKS) && $.eq(unicodedata.category(ch), "Cc"))) {
      return i;
    }
  }
  return -1;
}
export function _tab_then_press(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let i, $t1, $t2;
  i = leaves_field_at(text);
  return ($.t($t2 = $.ge(i, 0)) ? ($.t($t1 = $.in_(" ", $.slice(text, i))) ? $t1 : has_line_break($.slice(text, i))) : $t2);
}
TYPED_LINE_CAP = 4000;
TYPED_LINE_NOTE = " (the whole typed line)";
TypedLine = $.cls(class TypedLine extends $.PyObject {
});
$.dataclass(TypedLine, [["text", ""], ["overflow", false], ["unknown", false]], {});
TypedLine.__module__ = "freefall.safety.gate";
UNSEEN_KEYS = $.frozenset($.setOf("up", "down", "left", "right", "home", "end"));
UNSEEN_KEY_CHORDS = [...$.spread((function* ($first) { for (const k of $.iter($first)) { yield $.setOf("control", k); } })($.iter($.tup("p", "n", "r", "a", "e", "b", "f", "y", "v")))), $.setOf("cmd", "v"), $.setOf("option", "b"), $.setOf("option", "f")];
export function leaves_line_unseen(keys) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [keys] = $.bindKw(arguments, ["keys"]);
  let down;
  down = (() => { const $r = $.setOf(); for (const k of $.iter(keys)) { $r.add(_unside(k)); } return $r; })();
  return ($.bool($.and_(down, UNSEEN_KEYS)) || $.any((function* ($first) { for (const c of $.iter($first)) { yield $.le(c, down); } })($.iter(UNSEEN_KEY_CHORDS))));
}
UNSEEN_LINE_REASON = "the line was recalled, pasted or edited with keys the gate cannot follow";
export function line_after(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let i;
  for (i of $.iter($.range(($.len(text) - 1), -1, -1))) {
    if (($.in_($.getitem(text, i), LINE_BREAKS) && !($.gt(i, 0) && $.eq($.getitem(text, $.sub(i, 1)), "\\")))) {
      return $.slice(text, $.add(i, 1));
    }
  }
  return null;
}
export function _unside(k) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [k] = $.bindKw(arguments, ["k"]);
  return (($m.startswith(k, "right") && !$.eq(k, "right")) ? $m.removeprefix(k, "right") : k);
}
export function typed_key(ch) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ch] = $.bindKw(arguments, ["ch"]);
  if ($.in_(ch, LINE_BREAKS)) {
    return "return";
  }
  return $.dictOf([" ", "space"], ["\t", "tab"]).get(ch, $m.lower(ch));
}
SAFE_COMBOS = [$.setOf("cmd", "l"), $.setOf("cmd", "t"), $.setOf("cmd", "f"), $.setOf("cmd", "c"), $.setOf("cmd", "a"), $.setOf("cmd", "z"), $.setOf("cmd", "space"), $.setOf("cmd", "tab"), $.setOf("cmd", "shift", "t"), $.setOf("cmd", "r"), $.setOf("cmd", "["), $.setOf("cmd", "]"), $.setOf("cmd", "="), $.setOf("cmd", "+"), $.setOf("cmd", "-"), $.setOf("shift", "tab"), $.setOf("cmd", "shift", "tab"), $.setOf("control", "tab"), $.setOf("control", "shift", "tab")];
WINDOWS_SAFE_COMBOS = $.add((() => { const $r = []; for (const key of $.iter($.tup("l", "t", "f", "c", "a", "z", "r", "tab", "=", "+", "-"))) { $r.push($.setOf("control", key)); } return $r; })(), [$.setOf("shift", "tab"), $.setOf("option", "tab"), $.setOf("control", "shift", "tab"), $.setOf("control", "shift", "t")]);
CHECK_VERBS = $.setOf("click", "double", "drag", "type", "press", "el_press", "el_type", "open");
TEXT_VERBS = $.setOf("type", "el_type");
FAST_INPUT_ROLES = $.setOf("AXTextField", "AXSearchField");
FAST_VERBS = $.setOf("el_press", "el_type");
AX_FOCUS_FAILED = "ax_focus_failed";
UNKNOWN_FOCUS = "the focused element is unknown";
SECURE_FIELD = "secure_field";
_SENSITIVE_LATIN = "pass|pwd|kennw|wachtw|hasł|hasl|contrase|senha|mot de passe|mdp|parola|user|benutzer|utilisateur|usuari|utilizador|utente|gebruiker|użytkown|uzytkown|nutzer|login|log in|logon|sign in|signin|anmeld|einlogg|identifiant|connexion|inloggen|accedi|mail|courriel|correo|account|konto|compte|cuenta|conta|conto|rekening|card|karte|karten|carte|tarjeta|cartão|cartao|carta|kaart|karta|karty|cvv|cvc|csc|cvn|cid|cryptogramme|prüfziffer|pruefziffer|iban|swift|routing|sort code|bank|code|codice|código|codigo|kod|otp|one-time|one time|einmal|verif|bestätig|bestatig|vérif|weryfik|controll|secur|sécur|segur|sicher|sicur|beveilig|bezpiecz|token|secret|geheim|segredo|secreto|private|privat|privé|privad|seed|recover|recuper|récupér|wiederherst|herstel|odzysk|ripristin|phrase|mnemonic|wallet|expir|ablauf|gültig|gultig|verval|vencim|caducid|validade|scadenz|ważno|wazno|valid thru|valid until|mm/yy|mm / yy|mm/aa|mm/jj|holder|inhaber|titulaire|titular|titolare|kaarthouder|posiadacz|digit|ziffer|chiffre|dígito|digito|cifra|cijfer|cyfr|phone|telefon|téléphone|teléfono|telefone|telefoon|mobil|handy|cell|address|adress|adresse|direcci|endereç|endereco|indirizz|adres|birth|geburt|naissance|nacimiento|nascimento|urodz|passport|passeport|pasaporte|reisepass|paszport|social security|ssn|steuer|fiscal|tax|nif|cpf|dni|pesel|number|nummer|numéro|número|numero|numer|credit|crédit|crédito|kredit|debit|débit|billing|payment|zahlung|paiement|pago|pagamento|pagament|płatn|platn|auth|2fa|mfa|two-factor|two factor|clave|sifre|şifre|sandi|losenord|lösenord|salasana|heslo|jelsz|mat khau|mật khẩu|kart|kartu|thẻ|blz|maiden|answer|respuesta|antwort|reponse|réponse";
_SENSITIVE_OTHER = "карт|код|пароль|парол|пин|пошт|пользоват|логин|учетн|учётн|почт|счет|счёт|банк|телефон|адрес|номер|подтвержд|провер|безопасн|срок|действ|держател|владел|восстанов|фраз|секрет|ключ|оплат|платеж|платёж|بطاق|رمز|كود|كلمة المرور|كلمة السر|مستخدم|حساب|بريد|هاتف|جوال|عنوان|رقم|تحقق|أمان|امان|انتهاء|صلاحية|حامل|سري|استرداد|استعادة|عبارة|مفتاح|دفع|कार्ड|कोड|पासवर्ड|उपयोगकर्ता|यूज़र|यूजर|पिन|खाता|ईमेल|फ़ोन|फोन|मोबाइल|पता|नंबर|संख्या|सत्यापन|सुरक्षा|समाप्ति|धारक|ओटीपी|पुनर्प्राप्ति|वाक्यांश|卡|码|碼|密|用户|用戶|帐|账|帳|户|戶|邮|郵|电话|電話|手机|手機|地址|号|號|验证|驗證|安全|有效期|持卡|助记|助記|恢复|恢復|私钥|私鑰|支付|カード|コード|パスワード|ユーザ|暗証|口座|メール|携帯|住所|番号|認証|確認|セキュリティ|有効期限|名義|秘密|復元|リカバリ|シード|フレーズ|카드|코드|비밀번호|암호|사용자|아이디|계좌|이메일|메일|전화|휴대|주소|번호|인증|확인|보안|유효|만료|소유자|명의|복구|시드|문구|비밀";
SENSITIVE_FIELD = re.compile(($.fmt(_SENSITIVE_LATIN) + "|" + $.fmt(_SENSITIVE_OTHER) + "|\\b(pin|key|keys|id|ids|dob|otp)\\b"));
_PASS_SEP = "[ ._-]?";
_CREDENTIAL_NAMES = ("\\bpass" + $.fmt(_PASS_SEP) + "(?:word|code|phrase|wort)s?\\b|\\bpasswd\\d*\\b|\\bpwd\\b|\\b(?:enter (?:your |the )?)?pin (?:code|number)\\b|\\benter (?:your |the )?pin\\b|kennw|wachtw|contrase|\\bsenha|mot de passe|\\b(?:user ?name|login|log ?in|logon|sign ?in|signin|credentials?|apple ?id)\\b|benutzername|\\bidentifiant|nom d'utilisateur|nombre de usuario|nome utente|gebruikersnaam|nazwa uzytkownika|iniciar sesi|se connecter|\\banmeld|einlogg|\\bentrar\\b|\\baccedi\\b|\\binloggen\\b|\\bzaloguj|one[- ]time (?:code|password)|\\botp\\b|\\b2fa\\b|two[- ]factor|verification code|\\bauth(?:entication|orization)? code|\\b(?:\\d|four|six|eight)[- ]digit code|(?:api|secret|private|access) (?:key|token)|seed phrase|recovery phrase|mnemonic|парол|\\bлогин|\\bвойти\\b|\\bвход\\b|كلمة المرور|كلمة السر|تسجيل الدخول|पासवर्ड|लॉग इन|लॉगिन|साइन इन|密码|密碼|登录|登入|パスワード|ログイン|サインイン|暗証|비밀번호|로그인|암호(?!화)");
_SIGNATURE_NAMES = "signatur|\\be-?sign|\\bsign(?:ing|ed)?\\b(?!\\s*-?\\s*(?:in|up|out|on|off)\\b)|unterschr|\\bfirm(?:ar|a|e)\\b|firma (?:aqu|digital|electr)|\\bassin(?:ar|e|atura)\\b|\\bsign(?:er|e)\\b|autograph|\\binitials?\\b|подпис|توقيع|हस्ताक्षर|签名|簽名|署名|서명";
_PAYMENT_NAMES = ("\\bpay(?:s|ing|ment|ments)?\\b|paypal|\\bbuy(?:s|ing)?\\b|purchas|check[- ]?out|\\bpre-?orders?\\b|\\b(?:place|complete|confirm|submit) (?:an? |the |your |my )?orders?\\b|\\border now\\b|\\bsubscribe\\b|\\b(?:start|begin|activate|confirm) (?:a |an |the |your |my )?(?:paid )?subscription|\\b(?:start|begin|try) (?:a |the |your |my )?(?:\\d+[- ]day )?(?:free )?trial\\b|\\btry (?:it |\\w+ )?(?:for )?free\\b|\\bupgrade\\b(?! (?:available|complete|completed|later|details|notes|guide|history|log|failed|in progress)\\b)|\\brent\\b|\\bdonat(?:e|ion)|\\bbook (?:now|it)\\b|\\b(?:confirm|complete) (?:the |your |my )?booking|\\bre-?order\\b(?! (?:the |a |this |these |your |my )?(?:list|items?|columns?|rows?|tabs?|layers?|pages?|slides?|sections?|fields?|cards?|songs?|tracks?|photos?)\\b)|\\border (?:it )?again\\b|\\babonnier|s'abonner|s’abonner|\\babonne[rz]\\b|\\bsuscri(?:bir|be|ba)|\\bassine\\b|\\babbonati\\b|\\babbonarsi\\b|\\babonneren\\b|\\bsubskryb|\\bprenumerera|\\bpredplat|\\belofizet|\\bberlangganan|\\babone ol|[dđ]ang ky goi|подписаться|оформить подписку|اشترك|सदस्यता ल|订阅|訂閱|購読|구독|\\bmieten\\b|\\bausleihen\\b|\\blouer\\b|\\balquilar\\b|\\balugar\\b|\\bnoleggia|\\bhuren\\b|\\bwypozycz|\\bkirala\\b|\\bsewa\\b|\\bhyr\\b|\\bvuokraa\\b|\\bpujcit\\b|\\bkolcsonz|\\bthue\\b|арендовать|взять напрокат|استئجار|किराए पर|租用|租借|レンタル|대여|erneut bestellen|nachbestellen|commander (?:a|de) nouveau|volver a pedir|pedir de nuevo|(?:pedir|encomendar|comprar) novamente|\\briordina|opnieuw bestellen|zamow ponownie|tekrar siparis|pesan lagi|bestall igen|znovu objednat|ujrarendel|\\bmua lai\\b|повторить заказ|заказать снова|إعادة الطلب|再次购买|再来一单|再次購買|再購入|もう一度注文|재주문|다시 주문|(?:credit|debit|bank) card|card ?number|card ?holder|name on (?:the )?card|\\bcvv|\\bcvc|security code|\\biban\\b|\\bexpir(?:y|ation)(?: date)?\\b|\\bexp\\.? date|\\bvalid (?:thru|through|until)\\b|\\bmm ?/ ?yy\\b|kartennummer|karteninhaber|ablaufdatum|g[uü]ltig bis|num[eé]ro de (?:la )?carte|titulaire de la carte|date d'expiration|n[uú]mero de (?:la )?tarjeta|titular de la tarjeta|fecha de (?:caducidad|vencimiento)|n[uú]mero do cart[aã]o|data de validade|numero (?:della )?carta|data di scadenza|kaartnummer|vervaldatum|numer karty|data waznosci|kart numarasi|son kullanma|nomor kartu|masa berlaku|kortnummer|utgangsdatum|kortin numero|voimassaoloaika|voimassa asti|cislo karty|platnost (?:karty|do)|kartyaszam|lejarat|số thẻ|ngay het han|номер карты|срок действия|رقم البطاقة|تاريخ الانتهاء|कार्ड नंबर|समाप्ति तिथि|卡号|卡號|有效期|カード番号|有効期限|카드 ?번호|유효 ?기간|\\brouting number|\\baccount number|\\bsort code|(?:bank|wire|money) transfer|transfer (?:money|funds)|send money|\\brenew\\b|\\b(?:join|get|go|try|unlock|buy|start|upgrade to) (?:\\w+ )?(?:premium|pro|plus|gold|vip)\\b|\\bbecome an? (?:member|subscriber|sponsor|patron|supporter)\\b|\\bjoin now\\b|\\b(?:choose|select|change|pick|activate|switch) (?:a |an |the |this |that |your |my )?(?:\\w+ )?plan\\b|\\bswitch to (?:annual|yearly|monthly)\\b|\\bplace (?:a |an |your |my )?bid\\b|\\bbid now\\b|\\bmake (?:a |an |your |my )?offer\\b|\\bclaim (?:the |this |your |my )?(?:\\w+ )?(?:offer|deal|discount)\\b|\\badd (?:funds|money|credit|balance)\\b|\\btop[- ]?up\\b|\\brecharge\\b|\\bpledge\\b|\\bsponsor\\b|\\b(?:add|leave|send|give) (?:a |an )?tip\\b|\\btip (?:the |your )?(?:creator|host|driver|author)\\b|\\breview (?:your |my |the )?order\\b|\\bpagar\\b|\\bpago\\b|\\bcomprar|\\bpayer\\b|paiement|\\bachet(?:er|ez)\\b|\\bachat|bezahl|zahlung|\\bzahlen\\b|\\bkaufen|\\bbestellen|pagamento|оплат|купить|заказать|دفع|شراء|भुगतान|खरीद|\\bbhugtaa?n\\b|\\bkhar(?:i|ee)d(?:o|iye|ein|en|na)\\b|\\bkhar(?:i|ee)d (?:lo|lijiye|len|lein|do|dijiye|dein)\\b|" + $.fmt(SORTED_ORDER) + "\\border (?:place )?(?:karo|kardo|karein|karen|kijiye|kar (?:do|dijiye|dein|den))\\b|支付|付款|购买|購買|下单|購入|支払|注文|결제|구매|주문|zur kasse|bestellung (?:abschicken|absenden|aufgeben|abschliessen)|kauf abschl|\\bcommandez\\b|commander maintenant|(?:passer|valider|confirmer) (?:la |ma |votre )?commande|(?:finalizar|confirmar|completar|realizar|efetuar|concluir|tramitar) (?:la |a |tu |sua )?compra\\b|(?:realizar|hacer|tramitar|confirmar|finalizar|fazer|efetuar|enviar) (?:el |o |mi |meu |seu )?pedido|\\bacquist|\\bpaga\\b|alla cassa|(?:effettua|conferma|invia) (?:l'|l’|il )?ordine|\\bkopen\\b|afreken|bestelling plaatsen|\\bkup (?:teraz|ter)\\b|\\bkupuj|zamawiam|\\bzamow|sat[ıi]n al|hemen al|\\bsiparis(?:i|ini)? (?:ver|tamamla|onayla|olustur)|\\bbeli\\b|\\bbayar\\b|\\bkop (?:nu|direkt)\\b|slutfor kop|lagg bestallning|\\bosta\\b|\\btilaa\\b|\\bkoupit|\\bobjedn|zaplatit|vasarl|megrendel|\\bmua (?:ngay|lai)\\b|[dđ]at hang|thanh toan|оформить|к оформлению|оформлени[ея] заказа|(?:совершить|подтвердить|завершить) покупку|اشتر|اطلب|[إا]تمام (?:الطلب|الشراء|الدفع)|ऑर्डर (?:कर|दें|प्लेस)|चेकआउट|结算|結算|结账|結帳|提交订单|提交訂單|レジ");
SIGNATURE = re.compile(_SIGNATURE_NAMES, re.I);
_AMOUNT = "(?:(?:us|ca|au|nz|hk|s)?[$€£¥₹₽₩₺]|\\b(?:usd|eur|gbp|jpy|inr|rub|chf|cad|aud)\\b)\\s*\\d[\\d.,\\s]*|\\d[\\d.,\\s]*\\s*(?:[$€£¥₹₽₩₺]|\\b(?:usd|eur|gbp|jpy|inr|rub|chf|cad|aud|dollars?|euros?)\\b)";
_PRICE = re.compile(("^\\s*(?:" + $.fmt(_AMOUNT) + ")\\s*(?:/\\s*(?:mo|month|yr|year|week|wk)\\.?|(?:per|a) (?:month|year|week))?\\s*$|\\btransfer\\b.*(?:" + $.fmt(_AMOUNT) + ")|(?:" + $.fmt(_AMOUNT) + ").*\\btransfer\\b|\\b(?:send|tip|pledge|bid|give|donate)\\b.*(?:" + $.fmt(_AMOUNT) + ")|\\bfor (?:only |just )?(?:" + $.fmt(_AMOUNT) + ")|^\\s*(?:install|get|download|unlock|join|continue)\\b.*(?:" + $.fmt(_AMOUNT) + ")"), re.I);
_WHOLE_PAYMENT = re.compile("^\\s*(?:commander|get|tip|reserve(?: now| (?:a|an|the|this|your|my) \\w+)?)\\s*[.!]?\\s*$", re.I);
ALWAYS_ASK_NAMES = $.tup($.tup("credentials", re.compile(_CREDENTIAL_NAMES, re.I)), $.tup("signature", SIGNATURE), $.tup("payment", re.compile(_PAYMENT_NAMES, re.I)), $.tup("payment", _PRICE), $.tup("payment", _WHOLE_PAYMENT));
_PIN = re.compile("\\bPIN\\b");
_NOT_ALWAYS = re.compile(("\\bforgot(?:ten)? (?:your |my |the )?(?:pass" + $.fmt(_PASS_SEP) + "(?:word|code)|user ?name|login|pin)\\b\\??|\\b(?:show|hide|reveal|view) (?:the )?pass" + $.fmt(_PASS_SEP) + "word\\b|\\bcheck ?-?out (?:a |the |this )?(?:new )?(?:branch|tag|commit|revision|files?|remote|pr|pull request)\\b|\\bgit checkout\\b"), re.I);
export function split_name(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let s;
  s = re.sub("(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])", " ", text);
  return re.sub("[-_]+", " ", s);
}
SECURE_ROLES = $.tup("secure", "password");
export function always_ask_category(...$args) {
  let [text, masks] = $.params($args, ["text"], true, [], false);
  let t, r, m, name, pattern;
  if (($.t(_PIN.search(text)) || $.t(_PIN.search(split_name(text))))) {
    return "credentials";
  }
  for (t of $.iter($.dict.fromkeys($.tup(text, split_name(text))))) {
    for (r of $.iter(readings(t))) {
      r = _NOT_ALWAYS.sub(" ", r);
      for (m of $.iter(masks)) {
        r = m.sub(" ", r);
      }
      for ([name, pattern] of $.iter(ALWAYS_ASK_NAMES)) {
        if ($.t(pattern.search(r))) {
          return name;
        }
      }
    }
  }
  return "";
}
_CELL_ROLES = $.setOf("cell");
_TEXT_ROLES = $.setOf("statictext", "text", "heading", "image");
_NAV_ROLES = $.setOf("link", "tab", "row", "outlinerow", "menuitem", "menu item", "listitem", "list item", "treeitem", "tree item");
_FIELD_ROLES = $.setOf("textfield", "textarea", "searchfield", "combobox", "securetextfield", "field", "document");
_NAV_NOUNS = re.compile(("\\b(?:payments|payment (?:methods?|settings|history|options|details|info(?:rmation)?|successful|received|failed|pending|due)|pass" + $.fmt(_PASS_SEP) + "words|pass" + $.fmt(_PASS_SEP) + "codes|passkeys?|login items?|apple id|credentials|user ?names|signatures|subscriptions|purchases|purchased|billing)\\b"), re.I);
_PRESS_ONLY = re.compile("\\brent\\b|\\bsubscri(?:be|bed|bing|ption)s?\\b|\\bupgrade\\b|\\bdonat(?:e|ion)s?\\b|\\bbook (?:now|it)\\b|\\bre-?order\\b|\\btrial\\b|\\btry\\b", re.I);
_FREE_TEXT = re.compile("^\\s*(?:search|find|filter|message|reply|comment|add a comment|write|compose|chat|ask|post|tweet|send a message|type a message)\\b", re.I);
_CREDENTIALS_MASK = re.compile(_CREDENTIAL_NAMES, re.I);
_PASSWORD_NAME = re.compile(("\\bpass" + $.fmt(_PASS_SEP) + "(?:word|code|phrase|wort)s?\\b|\\bpasswd\\d*\\b|\\bpwd\\b|kennw|wachtw|contrase|\\bsenha|mot de passe|парол|كلمة المرور|كلمة السر|पासवर्ड|密码|密碼|パスワード|暗証|비밀번호|암호(?!화)"), re.I);
export function _password_named(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let $t1;
  if (!$.isinstance(el, $.dict)) {
    return false;
  }
  return $.any((function* ($first) { for (const n of $.iter($first)) { yield ($.t($t1 = _PASSWORD_NAME.search(n)) ? !$m.startswith($m.lower($m.strip(n)), "search") : $t1); } })($.iter(element_names(el))));
}
_CARD_FIELD = re.compile("card ?(?:number|no\\b)|\\bcvv|\\bcvc|\\bcsc\\b|security code|\\biban\\b|kartennummer", re.I);
_WEAK = re.compile("\\bexpir(?:y|ation|es|ing)?(?: date)?\\b|\\bexp\\.? date|\\bvalid (?:through|until)\\b|\\bfirm[ae]\\b(?! (?:aqu|digital|electr|qui|ici))|\\binitials?\\b(?! here\\b)", re.I);
_DIALOG_PASSES = re.compile("^(?:later|maybe later|remind me later|not now|got it|ok,? got it|no,? thanks|skip|skip for now|next|previous|back|learn more|more info|details|help)$", re.I);
_DIALOG_SETTINGS = re.compile("\\b(?:settings|preferences)\\b", re.I);
_GENERIC_WORD = re.compile("^(?:continue|confirm|ok|okay|yes|next|agree|i agree|accept|proceed|start(?: (?:my|your|the))?(?: free)? trial|continuer|confirmer|oui|suivant|valider|accepter|weiter|fortfahren|bestatigen|bestaetigen|ja|annehmen|akzeptieren|continuar|confirmar|si|siguiente|aceptar|continua|conferma|avanti|accetta|sim|proximo|seguinte|aceitar)$");
_GENERIC_JOIN = re.compile("\\s*(?:,|&|\\+|\\band\\b|\\bet\\b|\\bund\\b|\\by\\b|\\be\\b)\\s*");
_GENERIC_TRIM = " .!…→›»>-–—:";
_CHARGED = re.compile("\\bcharged\\b|\\bcharges? (?:you|your)\\b|\\bwill charge\\b|\\bbilled\\b|\\bbill (?:you|your)\\b|\\bdebited\\b|\\bauto-?renew|\\brenews? (?:at|for|on|automatically|each|every|monthly|yearly|annually)\\b|\\brenewal (?:price|fee|charge|amount)\\b|\\btrial ends\\b|\\bafter (?:the |your )?(?:free )?trial\\b|\\bdue (?:today|now)\\b|\\brecurring (?:charge|payment|billing|fee)s?\\b|\\b(?:monthly|yearly|annual) (?:fee|price|charge|payment|subscription)\\b|\\bberechnet\\b|\\babgebucht\\b|\\bbelastet\\b|verlangert sich|automatisch verlangert|\\bdebite(?:e|es|s)?\\b|\\bpreleve(?:e|es|s)?\\b|\\bfacture(?:e|es|s)?\\b|renouvel(?:e|ee|lement) automatique|\\bse (?:le|te|les|os) cobrar|\\bcobrar(?:a|an|emos)\\b|\\bcobrad[oa]s?\\b|\\bcargo de\\b|renueva automaticamente|renovacion automatica|\\baddebitat[oaie]\\b|\\baddebiter(?:emo|a|anno)\\b|rinnovo automatico|si rinnova|\\bsera cobrad|\\bcobranca\\b|renova automaticamente|renovacao automatica");
_CHARGE_WEAK = re.compile("\\bpayments?\\b|\\bsubscri(?:be|ption)\\b|\\brenew(?:s|al)?\\b|\\bberechnung|\\bzahlung|\\babonnement|\\bpaiement|\\babonnement|\\bsuscripci|\\bpago\\b|\\babbonamento|\\bpagamento|\\bassinatura");
_NOT_CHARGE = re.compile("\\bfree of charge\\b|\\bno (?:extra )?charge\\b|\\bat no (?:extra )?cost\\b|\\bfully charged\\b|\\bbattery\\b|\\bcharging\\b|\\bsans frais\\b|\\bgratuit\\w*|\\bkostenlos\\w*|\\bgratis\\b");
_REFUND = re.compile("\\brefund\\w*|\\bcredited\\b|\\bremboursement|\\brembours|\\berstattung|\\breembolso|\\brimborso");
_CHARGE_AMOUNT = ("(?:" + $.fmt(_AMOUNT) + "|(?:\\brs\\.?|\\br\\$|\\bbrl\\b|\\bmxn\\b|\\bpln\\b|\\bsek\\b|\\bnok\\b|\\bdkk\\b|[₪₫฿])\\s*\\d[\\d.,\\s]*|\\d[\\d.,\\s]*\\s*(?:kr\\b|zl\\b|zł|\\bpln\\b|\\bsek\\b|\\bnok\\b|\\bdkk\\b|\\bbrl\\b|[₪₫฿]))");
_CHARGE_AMOUNT_RX = re.compile(_CHARGE_AMOUNT, re.I);
_RECURRING_PRICE = re.compile(($.fmt(_CHARGE_AMOUNT) + "\\s*(?:/|\\b(?:per|pro|par|al|por|a|ao|each|every)\\b)\\s*(?:mo|month|monat|mois|mese|mes|yr|year|jahr|an|anno|ano|wk|week|woche|semaine|settimana|semana)\\b"), re.I);
export function charge_signal(text, dialog) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, dialog] = $.bindKw(arguments, ["text", "dialog"]);
  if (dialog === undefined) dialog = true;
  let r;
  if (!$.t(text)) {
    return false;
  }
  for (r of $.iter(readings(_NAV_NOUNS.sub(" ", text)))) {
    r = _NOT_CHARGE.sub(" ", r);
    if (($.t(_CHARGED.search(r)) || $.t(_RECURRING_PRICE.search(r)))) {
      return true;
    }
    if ((!$.t(dialog) || $.t(_DIALOG_SETTINGS.search(r)))) {
      continue;
    }
    if (($.t(_CHARGE_WEAK.search(r)) || ($.t(_CHARGE_AMOUNT_RX.search(r)) && !$.t(_REFUND.search(r))))) {
      return true;
    }
  }
  return false;
}
export function generic_confirm(name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name] = $.bindKw(arguments, ["name"]);
  let n, parts, $t1;
  n = $m.strip($m.casefold(strip_marks(name)), _GENERIC_TRIM);
  parts = (() => { const $r = []; for (const p of $.iter($m.split(_GENERIC_JOIN, n))) { $r.push($m.strip(p, _GENERIC_TRIM)); } return $r; })();
  return ($.bool(n) && $.all((function* ($first) { for (const p of $.iter($first)) { yield ($.t($t1 = p) ? _GENERIC_WORD.match(p) : $t1); } })($.iter(parts))));
}
export function charge_around(el, screen) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, screen] = $.bindKw(arguments, ["el", "screen"]);
  if (screen === undefined) screen = $.tup();
  let k, v, dialog, e, value, n;
  if (!$.t(generic_confirm(element_name(el)))) {
    return "";
  }
  for (k of $.iter($.tup("dialog", "ancestor", "layer", "context"))) {
    v = el.get(k);
    if (($.isinstance(v, $.str) && $.t(charge_signal(v, $.kw({ dialog: !$.eq(k, "ancestor") }))))) {
      return $m.strip(v);
    }
  }
  dialog = element_dialog(el);
  for (e of $.iter(screen)) {
    if ((!$.isinstance(e, $.dict) || (e === el) || !$.eq(_kind(e), "text"))) {
      continue;
    }
    if (($.t(dialog) && !$.eq(element_dialog(e), dialog))) {
      continue;
    }
    value = ($.isinstance(e.get("value"), $.str) ? e.get("value") : "");
    for (n of $.iter($.add(element_names(e), [value]))) {
      if ($.t(charge_signal(n, $.kw({ dialog: $.bool(dialog) })))) {
        return $m.strip(n);
      }
    }
  }
  return "";
}
export function _kind(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let role;
  role = element_role(el);
  if ($.in_(role, _CELL_ROLES)) {
    return "cell";
  }
  if ($.in_(role, _TEXT_ROLES)) {
    return "text";
  }
  if ($.in_(role, _NAV_ROLES)) {
    return "nav";
  }
  if (($.in_(role, _FIELD_ROLES) || $.t(text_field(el)))) {
    return "field";
  }
  return "press";
}
export function _named(el, kind) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, kind] = $.bindKw(arguments, ["el", "kind"]);
  let own, v;
  if ($.eq(kind, "cell")) {
    return $.tup([], $.tup());
  }
  if ($.eq(kind, "field")) {
    if ($.eq(element_role(el), "searchfield")) {
      return $.tup([], $.tup());
    }
    own = (() => { const $r = []; for (const k of $.iter(NAME_KEYS)) { if (!($.isinstance((v = el.get(k)), $.str) && $.t($m.strip(v)))) continue; $r.push($m.strip(v)); } return $r; })();
    return $.tup((() => { const $r = []; for (const n of $.iter(own)) { if (!!$.t(_FREE_TEXT.match(n))) continue; $r.push(n); } return $r; })(), $.tup(_PRESS_ONLY));
  }
  if ($.eq(kind, "text")) {
    return $.tup(element_names(el), $.tup(_NAV_NOUNS, _CREDENTIALS_MASK));
  }
  if ($.eq(kind, "nav")) {
    return $.tup(element_names(el), $.tup(_NAV_NOUNS));
  }
  return $.tup(element_names(el), $.tup());
}
export function _strong_categories(screen) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [screen] = $.bindKw(arguments, ["screen"]);
  let out, e, n, cat;
  out = $.setOf_();
  for (e of $.iter(screen)) {
    if (!$.isinstance(e, $.dict)) {
      continue;
    }
    if ($.t(secure_field(e))) {
      out.add("credentials");
    }
    for (n of $.iter($.add(element_names(e), [element_dialog(e)]))) {
      if (($.t(n) && $.t((cat = always_ask_category(n, _WEAK))))) {
        out.add(cat);
      }
    }
  }
  return out;
}
export function _says(text, category) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, category] = $.bindKw(arguments, ["text", "category"]);
  return ($.bool(text) && $.eq(always_ask_category(text, _WEAK), category));
}
export function _container(el, screen) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, screen] = $.bindKw(arguments, ["el", "screen"]);
  let cx, cy, best, e, inside, area, $t1, $t2;
  try {
    [cx, cy] = $.unpack($.tup($.add($.getitem(el, "x"), $.truediv($.getitem(el, "w"), 2)), $.add($.getitem(el, "y"), $.truediv($.getitem(el, "h"), 2))), 2);
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.KeyError) || $.isinstance($e, $.TypeError)) {
      return null;
    } else {
      throw $e1;
    }
  }
  best = null;
  for (e of $.iter(screen)) {
    if ((!$.isinstance(e, $.dict) || (e === el) || !$.in_(_kind(e), $.tup("press", "nav")))) {
      continue;
    }
    try {
      inside = (($.le($.getitem(e, "x"), cx) && $.lt(cx, $.add($.getitem(e, "x"), $.getitem(e, "w")))) && ($.le($.getitem(e, "y"), cy) && $.lt(cy, $.add($.getitem(e, "y"), $.getitem(e, "h")))));
      area = $.mul($.getitem(e, "w"), $.getitem(e, "h"));
    } catch ($e2) {
      const $e = $.exc($e2);
      if ($.isinstance($e, $.KeyError) || $.isinstance($e, $.TypeError)) {
        continue;
      } else {
        throw $e2;
      }
    }
    if (($.t(inside) && ((best == null) || $.lt(area, $.getitem(best, 0))))) {
      best = $.tup(area, e);
    }
  }
  return ($.t(best) ? $.getitem(best, 1) : null);
}
export function secure_field(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let role, $t1, $t2;
  if (!$.isinstance(el, $.dict)) {
    return false;
  }
  role = $m.lower(($.fmt(($.t($t1 = el.get("role")) ? $t1 : "")) + " " + $.fmt(($.t($t2 = el.get("subrole")) ? $t2 : ""))));
  return ($.any((function* ($first) { for (const k of $.iter($first)) { yield $.in_(k, role); } })($.iter(SECURE_ROLES))) || (el.get("secure") === true));
}
TEXT_FIELD_ROLES = $.setOf("AXTextField", "AXTextArea", "AXSearchField", "AXComboBox", "AXSecureTextField", "field", "combobox", "password");
export function text_field(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let $t1, $t2;
  return ($.t($t2 = $.isinstance(el, $.dict)) ? ($.t($t1 = $.in_(el.get("role"), TEXT_FIELD_ROLES)) ? $t1 : secure_field(el)) : $t2);
}
_SEND_ACT = re.compile("\\b(send|sends|sending|sent|reply|replies|respond|forward|forwards|post|posts|submit|submits|submitting|share|shares|sharing|publish|publishes|upload|uploads|envoie|envoies|envoyer|envoyez|réponds|répondre|transfère|transférer|partage|partager|partagez|publie|publier|soumets|soumettre|valide|valider)\\b", re.I);
_DELETE_ACT = re.compile("\\b(delete|deletes|deleting|remove|removes|erase|trash|wipe|discard|purge|empty (?:the )?(?:trash|bin)|supprime|supprimes|supprimer|supprimez|efface|effacer|effacez|jette|vide la corbeille)\\b", re.I);
export function act_kinds(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let kinds, t, name, pattern;
  if ((!$.t(text) || !$.t($m.strip(text)))) {
    return $.setOf_();
  }
  kinds = $.setOf_();
  if ($.t(_SEND_ACT.search(text))) {
    kinds.add("send");
  }
  if ($.t(_DELETE_ACT.search(text))) {
    kinds.add("delete");
  }
  for (t of $.iter($.dict.fromkeys($.tup(text, $m.lower(text))))) {
    for ([name, pattern] of $.iter(ALWAYS_ASK_NAMES)) {
      if ($.any((function* ($first) { for (const r of $.iter($first)) { yield pattern.search(r); } })($.iter(readings(t))))) {
        kinds.add(name);
      }
    }
  }
  if (($.t(kinds) || $.t(risky(text)))) {
    kinds.add("risky");
  }
  return kinds;
}
export function line_act_kinds(cmd, targets, focus, held) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, targets, focus, held] = $.bindKw(arguments, ["cmd", "targets", "focus", "held"]);
  if (targets === undefined) targets = $.tup();
  if (focus === undefined) focus = $.tup();
  if (held === undefined) held = $.tup();
  let kinds, floor, el, why, a, keys;
  kinds = $.setOf_();
  if ($.t((floor = SafetyGate.floor(cmd, "", targets)))) {
    kinds = $.ior(kinds, $.or_(act_kinds(floor), $.setOf("risky")));
  }
  for (el of $.iter(SafetyGate._elements(cmd, targets))) {
    if (($.isinstance(el, $.dict) && $.t((why = always_ask_target(el, $.tup()))))) {
      kinds = $.ior(kinds, $.or_(act_kinds(why), $.setOf("risky")));
    }
  }
  if ($.in_(cmd.verb, $.tup("press", "hold"))) {
    a = cmd.args;
    keys = (() => { const $r = $.setOf(); for (const k of $.iter(($.eq(cmd.verb, "press") ? a.get("keys", []) : [a.get("key", "")]))) { $r.add(_unside(k)); } return $r; })();
    if ($.t(deletes_selection($.or_(keys, (() => { const $r = $.setOf(); for (const k of $.iter(held)) { $r.add(_unside(k)); } return $r; })()), $.list(focus)))) {
      kinds = $.ior(kinds, $.setOf("delete", "risky"));
    }
  }
  return kinds;
}
export function deletes_selection(keys, focus) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [keys, focus] = $.bindKw(arguments, ["keys", "focus"]);
  let el, what;
  if (!$.t($.and_(keys, DELETE_KEYS))) {
    return "";
  }
  if (!$.t(focus)) {
    return ("the focused element is unknown, " + $.fmt(DELETE_REASON));
  }
  for (el of $.iter(focus)) {
    if (!$.t(text_input(el))) {
      what = ($.isinstance(el, $.dict) ? element_describe(el) : "unknown");
      return ("the focused element is " + $.fmt(what) + ", " + $.fmt(DELETE_REASON));
    }
  }
  return "";
}
_LABEL_ROLES = $.setOf("statictext", "text", "heading");
export function fields_only(screen) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [screen] = $.bindKw(arguments, ["screen"]);
  let els, fields, $t1;
  els = (() => { const $r = []; for (const e of $.iter(screen)) { if (!$.isinstance(e, $.dict)) continue; $r.push(e); } return $r; })();
  fields = (() => { const $r = []; for (const e of $.iter(els)) { if (!$.t(text_input(e))) continue; $r.push(e); } return $r; })();
  if (($.t(fields) && $.all((function* ($first) { for (const e of $.iter($first)) { yield ($.t($t1 = text_input(e)) ? $t1 : $.in_(element_role(e), _LABEL_ROLES)); } })($.iter(els))))) {
    return fields;
  }
  return [];
}
export function text_input(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let $t1;
  return ($.t($t1 = text_field(el)) ? $t1 : ($.isinstance(el, $.dict) && $.in_(el.get("role"), TEXT_INPUT_ROLES)));
}
EDIT_KEYS = $.frozenset($.setOf("delete", "forwarddelete", "left", "right", "home", "end"));
export function edits_in_place(keys) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [keys] = $.bindKw(arguments, ["keys"]);
  let plain;
  plain = $.sub(keys, MODIFIER_KEYS);
  return ($.le(plain, EDIT_KEYS) || ($.eq(plain, $.setOf("a")) && $.bool($.and_(keys, $.setOf("cmd", "control")))));
}
export function _quoted_name(described) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [described] = $.bindKw(arguments, ["described"]);
  let m;
  m = re.fullmatch("\\S+ \"(.*)\"", $m.strip(described));
  return ($.t(m) ? m.group(1) : "");
}
KNOWN_SECRET = "credentials: the text holds a secret the brain knows, outside a password field";
export function holds_known_secret(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let low, configured_secrets, proxy_passwords, holds_password;
  if ((!$.isinstance(text, $.str) || !$.t(text))) {
    return false;
  }
  configured_secrets = $.module("freefall.redact").configured_secrets;
  proxy_passwords = $.module("freefall.redact").proxy_passwords;
  holds_password = $.module("freefall.typed_text").holds_password;
  low = $m.lower(text);
  if ($.any((function* ($first) { for (const v of $.iter($first)) { yield $.in_($m.lower(v), low); } })($.iter(configured_secrets())))) {
    return true;
  }
  if ($.any((function* ($first) { for (const v of $.iter($first)) { yield ($.ge($.len(v), 8) && $.in_($m.lower(v), low)); } })($.iter(proxy_passwords())))) {
    return true;
  }
  return holds_password(text);
}
export function types_known_secret(cmd, targets, focus) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, targets, focus] = $.bindKw(arguments, ["cmd", "targets", "focus"]);
  if (targets === undefined) targets = $.tup();
  if (focus === undefined) focus = $.tup();
  let el, els, $t1;
  if (!$.in_(cmd.verb, TEXT_VERBS)) {
    return "";
  }
  if (!$.t(holds_known_secret(($.t($t1 = cmd.args.get("text")) ? $t1 : "")))) {
    return "";
  }
  el = command_element(cmd);
  els = (() => { const $r = []; for (const e of $.iter(($.t(el) ? [el] : [...$.spread(targets), ...$.spread(focus)]))) { if (!$.isinstance(e, $.dict)) continue; $r.push(e); } return $r; })();
  if (($.t(els) && $.all((function* ($first) { for (const e of $.iter($first)) { yield secure_field(e); } })($.iter(els))))) {
    return "";
  }
  return KNOWN_SECRET;
}
export function _search_box_named(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let names, $t1;
  if (!$.in_($.str(($.t($t1 = el.get("role")) ? $t1 : "")), _SEARCH_BOX_ROLES)) {
    return false;
  }
  names = element_names(el);
  if (!$.any((function* ($first) { for (const n of $.iter($first)) { yield $m.startswith($m.lower($m.strip(n)), "search"); } })($.iter(names)))) {
    return false;
  }
  return !$.any((function* ($first) { for (const n of $.iter($first)) { yield $.eq(always_ask_category(n), "credentials"); } })($.iter(names)));
}
export function always_ask_target(el, screen, context, weak) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, screen, context, weak] = $.bindKw(arguments, ["el", "screen", "context", "weak"]);
  if (screen === undefined) screen = $.tup();
  if (context === undefined) context = "";
  if (weak === undefined) weak = false;
  let kind, names, masks, strong, counts, n, cat, box, why, dialog, name, charge;
  if (!$.isinstance(el, $.dict)) {
    return "";
  }
  if ($.t(secure_field(el))) {
    return ("credentials: " + $.fmt(element_describe(el)) + " is a password field");
  }
  kind = _kind(el);
  [names, masks] = $.unpack(_named(el, kind), 2);
  strong = null;
  counts = function counts(...$args) {
    let [cat, texts] = $.params($args, ["cat"], true, [], false);
    let $t1, $t2;
    if (($.t(weak) || $.any((function* ($first) { for (const t of $.iter($first)) { yield always_ask_category(t, ...$.spread(masks), _WEAK); } })($.iter(texts))))) {
      return true;
    }
    if ((strong == null)) {
      strong = _strong_categories((() => { const $r = []; for (const e of $.iter(screen)) { if (!(e !== el)) continue; $r.push(e); } return $r; })());
    }
    return ($.t($t2 = $.in_(cat, strong)) ? $t2 : ($.t($t1 = _says(element_dialog(el), cat)) ? $t1 : _says(context, cat)));
  };
  for (n of $.iter(names)) {
    if (($.t((cat = always_ask_category(n, ...$.spread(masks)))) && $.t(counts(cat, n)))) {
      return ($.fmt(cat) + ": " + $.fmt(element_describe(el)));
    }
  }
  if (($.eq(kind, "text") && $.t(screen) && ((box = _container(el, screen)) != null))) {
    if ($.t((why = always_ask_target(box, $.tup(), context, weak)))) {
      return why;
    }
  }
  dialog = element_dialog(el);
  name = element_name(el);
  if (($.t(dialog) && !$.eq(kind, "cell") && !$.t(BACKS_OUT.match(name)) && !$.t(_DIALOG_PASSES.match($m.strip(name))) && !$.t(_DIALOG_SETTINGS.search(dialog)) && $.t((cat = always_ask_category(dialog))) && !($.eq(cat, "credentials") && $.t(_search_box_named(el))) && $.t(counts(cat, dialog)))) {
    return ($.fmt(cat) + ": " + $.fmt(element_describe(el)) + " in dialog " + $.fmt(quote($.slice(dialog, null, 80))));
  }
  if (($.in_(kind, $.tup("press", "nav")) && $.t((charge = charge_around(el, screen))))) {
    return ("payment: " + $.fmt(element_describe(el)) + " under " + $.fmt(quote($.slice(charge, null, 80))));
  }
  return "";
}
export function _described(under) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [under] = $.bindKw(arguments, ["under"]);
  let m;
  m = re.fullmatch("(\\S+) \"(.*)\"", $m.strip(under));
  return ($.t(m) ? $.dictOf(["role", m.group(1)], ["title", m.group(2)]) : null);
}
_ACT_ROLES = $.setOf("button", "pushbutton", "menubutton", "popupbutton", "menuitem");
_LINK_WORDS = 3;
_CONTROL_ROLES = $.or_(_ACT_ROLES, $.setOf("checkbox", "radiobutton", "tab", "pagetab", "menubaritem", "togglebutton", "switch"));
_UNREAD_CONTROLS = 3;
export function _plain_role(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  return re.sub("[\\s_-]+", "", element_role(el));
}
export function _acts(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let role;
  role = _plain_role(el);
  return ($.in_(role, _ACT_ROLES) || ($.eq(role, "link") && $.le($.len($m.split(element_name(el))), _LINK_WORDS)));
}
export function _harmless_name(name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name] = $.bindKw(arguments, ["name"]);
  let n, $t1;
  n = $m.strip(normalize(name));
  return ($.bool(($.t($t1 = BACKS_OUT.match(n)) ? $t1 : MILD.match(n))) || $.in_(n, $.tup("ok", "okay")) || $.lt($.sum((function* ($first) { for (const c of $.iter($first)) { yield $m.isalpha(c); } })($.iter(n))), 2));
}
export function unread_app(screen) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [screen] = $.bindKw(arguments, ["screen"]);
  let names, unread;
  names = (() => { const $r = $.setOf(); for (const e of $.iter(screen)) { if (!($.isinstance(e, $.dict) && $.in_(_plain_role(e), _CONTROL_ROLES))) continue; $r.add(element_name(e)); } return $r; })();
  unread = (() => { const $r = $.setOf(); for (const n of $.iter(names)) { if (!$.t(unread_words(n))) continue; $r.add(n); } return $r; })();
  if ($.lt($.len(unread), _UNREAD_CONTROLS)) {
    return false;
  }
  return $.gt($.len(unread), $.sum((function* ($first) { for (const n of $.iter($first)) { if (!($.t(n) && ($.t(_harmless_name(n)) || $.t(risky(n))))) continue; yield 1; } })($.iter($.sub(names, unread)))));
}
export function unread_target(els, under, screen) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [els, under, screen] = $.bindKw(arguments, ["els", "under", "screen"]);
  if (under === undefined) under = "";
  if (screen === undefined) screen = $.tup();
  let d, el, name;
  if ((!$.t(els) && $.t(under))) {
    d = _described(under);
    els = ((d != null) ? [d] : []);
  }
  for (el of $.iter(els)) {
    name = element_name(el);
    if ((!$.t(_acts(el)) || !$.t(name) || $.t(_harmless_name(name)))) {
      continue;
    }
    if (($.any((function* ($first) { for (const n of $.iter($first)) { yield unread_words(n); } })($.iter(element_names(el)))) || $.gt(unread_words(element_dialog(el)), 1) || $.t(unread_app(screen)))) {
      return ("target is " + $.fmt(element_describe(el)) + ", in a language the offline check cannot read");
    }
  }
  return "";
}
export function empties_bin_target(els, under, screen, app, context) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [els, under, screen, app, context] = $.bindKw(arguments, ["els", "under", "screen", "app", "context"]);
  if (under === undefined) under = "";
  if (screen === undefined) screen = $.tup();
  if (app === undefined) app = null;
  if (context === undefined) context = "";
  let d, el, names, around, place, texts, v, $t1;
  if ((!$.t(els) && $.t(under))) {
    d = _described(under);
    els = ((d != null) ? [d] : []);
  }
  for (el of $.iter(els)) {
    names = element_names(el);
    if ($.any((function* ($first) { for (const n of $.iter($first)) { yield empties_bin(n); } })($.iter(names)))) {
      return ("target is " + $.fmt(element_describe(el)) + ", which empties a bin");
    }
    if (!$.any((function* ($first) { for (const n of $.iter($first)) { yield empty_label(n); } })($.iter(names)))) {
      continue;
    }
    around = (() => { const $r = []; for (const k of $.iter($.tup("ancestor", "dialog", "layer", "context"))) { $r.push(el.get(k)); } return $r; })();
    place = $.next((function* ($first) { for (const a of $.iter($first)) { if (!($.isinstance(a, $.str) && $.t(names_bin(a, $.kw({ whole: false }))))) continue; yield $m.strip(a); } })($.iter(around)), "");
    if (!$.t(place)) {
      texts = (function* ($first) { for (const e of $.iter($first)) { for (const k of $.iter(TEXT_KEYS)) { if (!$.isinstance((v = e.get(k)), $.str)) continue; yield v; } } })($.iter(screen));
      place = $.next((function* ($first) { for (const t of $.iter($first)) { if (!$.t(names_bin(t, $.kw({ whole: true })))) continue; yield $m.strip(t); } })($.iter(texts)), "");
    }
    if ((!$.t(place) && $.eq($m.lower(($.t($t1 = app) ? $t1 : "")), "com.apple.finder"))) {
      place = "the Trash in Finder";
    }
    if ((!$.t(place) && $.t(context) && $.t(names_bin(context, $.kw({ whole: false }))))) {
      place = ("the bin the task names (" + $.fmt($.slice($m.strip(context), null, 60)) + ")");
    }
    if ($.t(place)) {
      return ("target is " + $.fmt(element_describe(el)) + ", which empties " + $.fmt(quote($.slice(place, null, 80))));
    }
  }
  return "";
}
TAB_UNREAD = "the text moves focus with Tab or Escape and goes on typing into a field the gate cannot name";
BREAK_UNREAD = "the text presses Enter in a single-line or unknown field and goes on typing into a field the gate cannot name";
export function _break_answerable(focus, app) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [focus, app] = $.bindKw(arguments, ["focus", "app"]);
  let $t1, $t2;
  if ((!$.eq($.str(($.t($t1 = focus.get("role")) ? $t1 : "")), "AXTextArea") || $.t(focus.get("secure")))) {
    return false;
  }
  if (!$.in_($m.lower(($.t($t2 = app) ? $t2 : "")), DOCUMENT_APPS)) {
    return false;
  }
  return editor_text_area(focus, app);
}
export function _breaks_then_goes_on(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let i, ch;
  for ([i, ch] of $.iter($.enumerate(text))) {
    if ($.in_(ch, LINE_BREAKS)) {
      return $.any((function* ($first) { for (const c of $.iter($first)) { yield !$.in_(c, LINE_BREAKS); } })($.iter($.slice(text, $.add(i, 1)))));
    }
  }
  return false;
}
export function lands_blind(cmd) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
  let v, a, $t1;
  [v, a] = $.unpack($.tup(cmd.verb, cmd.args), 2);
  if ($.in_(v, $.tup("click", "double", "drag"))) {
    return true;
  }
  if (($.in_(v, $.tup("hold", "release")) && $.in_(a.get("key"), $.tup("mouse", "all")))) {
    return true;
  }
  if ($.in_(v, TEXT_VERBS)) {
    return (command_element(cmd) == null);
  }
  return ($.t($t1 = presses_focus(cmd)) ? (command_element(cmd) == null) : $t1);
}
export function _goes_on_after_leaving(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let i;
  i = leaves_field_at(text);
  return ($.ge(i, 0) && $.any((function* ($first) { for (const ch of $.iter($first)) { yield ($.in_(ch, LINE_BREAKS) || !$.eq(unicodedata.category(ch), "Cc")); } })($.iter($.slice(text, $.add(i, 1))))));
}
_KNOWN_SCRIPTS = $.tup("LATIN", "CYRILLIC", "ARABIC", "DEVANAGARI", "CJK", "HIRAGANA", "KATAKANA", "HANGUL");
export function fast_name_ok(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let n, letters, scripts, ch, name, script;
  n = normalize(text);
  letters = (() => { const $r = []; for (const ch of $.iter(n)) { if (!$m.isalpha(ch)) continue; $r.push(ch); } return $r; })();
  if (($.lt($.len(letters), 2) || $.any((function* ($first) { for (const ch of $.iter($first)) { yield $.eq(unicodedata.category(ch), "Nd"); } })($.iter(n))))) {
    return false;
  }
  scripts = $.setOf_();
  for (ch of $.iter(letters)) {
    name = unicodedata.name(ch, "");
    script = $.next((function* ($first) { for (const s of $.iter($first)) { if (!$m.startswith(name, s)) continue; yield s; } })($.iter(_KNOWN_SCRIPTS)), null);
    if ((script == null)) {
      return false;
    }
    scripts.add(script);
  }
  if (($.in_("LATIN", scripts) && $.in_("CYRILLIC", scripts))) {
    return false;
  }
  if ($.t(risky(text))) {
    return false;
  }
  return !$.any((function* ($first) { for (const r of $.iter($first)) { yield SENSITIVE_FIELD.search(r); } })($.iter(readings(text))));
}
export function plain_line(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return (!$.t(has_line_break(text)) && !$.any((function* ($first) { for (const ch of $.iter($first)) { yield $.in_(unicodedata.category(ch), $.tup("Cc", "Cf")); } })($.iter(text))));
}
Verdict = $.cls(class Verdict extends $.PyObject {
});
$.dataclass(Verdict, [["action"], ["reason", ""], ["risk", null], ["decision_ms", null], ["backend", ""], ["fast", false], ["force", false], ["confirmed", false], ["into", ""]], {"floats": ["risk", "decision_ms"]});
Verdict.__module__ = "freefall.safety.gate";
PROMPT_TITLE_CHARS = 60;
const $default1_limit = PROMPT_TITLE_CHARS;
export function prompt_label(text, limit) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, limit] = $.bindKw(arguments, ["text", "limit"]);
  if (limit === undefined) limit = $default1_limit;
  let clean, $t1;
  clean = $m.join(" ", $m.split($m.join("", (function* ($first) { for (const ch of $.iter($first)) { yield ($m.isprintable(ch) ? ch : " "); } })($.iter(($.t($t1 = text) ? $t1 : ""))))));
  return ($.le($.len(clean), limit) ? clean : $.add($m.rstrip($.slice(clean, null, $.sub(limit, 1))), "…"));
}
export function normalized_score(a, levels) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [a, levels] = $.bindKw(arguments, ["a", "levels"]);
  let s, top, $t1;
  if (((a.score == null) || $.isinstance(a.score, $.tup($.bool, $.str, $.bytes)))) {
    return null;
  }
  try {
    s = $.float(a.score);
  } catch ($e1) {
    const $e = $.exc($e1);
    if ($.isinstance($e, $.TypeError) || $.isinstance($e, $.ValueError)) {
      return null;
    } else {
      throw $e1;
    }
  }
  if (!$.t(math.isfinite(s))) {
    return null;
  }
  top = ($.gt(levels, 1) ? $.sub(levels, 1) : 1);
  if (!($.le(0.0, s) && $.le(s, top))) {
    return null;
  }
  return $.truediv(s, top);
}
export function risk_answer(answers, name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [answers, name] = $.bindKw(arguments, ["answers", "name"]);
  let a, $t1;
  for (a of $.iter(($.t($t1 = answers) ? $t1 : $.tup()))) {
    if ($.eq($.getattr(a, "name", null), name)) {
      return a;
    }
  }
  return null;
}
GATE_MAIN = "main";
GATE_FLOOR = "floor";
FLOOR_BACKEND = "floor profile";
FLOOR_ALLOW = "floor profile: not a send, delete, purchase, payment or credential";
FLOOR_UNASKED_NOTE = "the task does not ask to sign in or pay; skip it";
FLOOR_UNASKED = ("refused: " + $.fmt(FLOOR_UNASKED_NOTE));
export function floor_unasked(reason) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [reason] = $.bindKw(arguments, ["reason"]);
  return ($.isinstance(reason, $.str) && $m.startswith(reason, FLOOR_UNASKED));
}
_TASK_SIGNS_OR_PAYS = re.compile("\\b(?:sign(?:ing|s|ed)?[- ]?(?:in|on|up)|log(?:ging|s|ged)?[- ]?(?:in|on)|login|logon|signin|signup|register|account|password|passcode|credential|authenticat|two[- ]factor|2fa|buy|bought|purchas|pay|paid|payment|checkout|check out|cart|order|donat|subscri|membership|premium|upgrade|trial|plan|book|reserv|rent|tip|ticket|invoice|bill|wallet|card|connexion|connect|anmeld|einlogg|iniciar sesi|acceder|accedi|acheter|payer|kaufen|bezahlen|comprar|pagar|acquista|paga|abonn|suscri)\\w*", re.I);
_FLOOR_BOOKS = re.compile("(?:book(?:\\s+(?:now|it|this|that|a|an|the|my|your|our|room|rooms|table|seats?|tickets?|appointment|flights?|hotel|stay|trip|class|session|slot)\\b.*)?|order(?:\\s+now)?|reserve\\b.*|confirm\\s+(?:and\\s+)?(?:reservation|booking|order|purchase|payment)\\b.*)\\s*[.!…:→›»>]*", re.I);
_FLOOR_INVITES = re.compile("\\binvit(?:e|es|ed|ing|ation|ations|ee|ees)\\b", re.I);
_FLOOR_COMPOSER = re.compile("\\b(?:message|messages|imessage|reply|comment|comments|chat|post|tweet|compose|composer|send|invit(?:e|es|ee|ees|ation|ations)|nachricht|nachrichten|antwort|kommentar|mensaje|mensajes|mensagem|mensagens|messaggio|messaggi|commentaire|réponse|comentario|comentário|commento|risposta|сообщение|ответ)\\b|メッセージ|消息|留言|메시지|رسالة|संदेश", re.I);
FLOOR_CHAT_APPS = $.frozenset($.setOf("com.apple.mobilesms", "com.tinyspeck.slackmacgap", "com.hnc.discord", "net.whatsapp.whatsapp", "desktop.whatsapp", "ru.keepcoder.telegram", "org.telegram.desktop", "com.microsoft.teams", "com.microsoft.teams2", "com.facebook.archon", "org.whispersystems.signal-desktop", "com.tencent.xinwechat", "jp.naver.line.mac", "com.viber.osx", "com.kakao.kakaotalkmac", "us.zoom.xos", "cisco-systems.spark", "com.webex.meetingmanager", "im.riot.app", "mattermost.desktop", "com.skype.skype", "com.automattic.beeper.desktop", "com.beeper.beeper-desktop", "chat.rocket", "org.zulip.zulip-electron", "com.wire.wireosx", "ch.threema.threema-desktop", "com.electron.ferdium", "com.salesforce.rambox", "com.rambox.app"));
_FLOOR_TASK = re.compile("\\b(?:invit\\w*|book(?:s|ing|ed)?|reserv\\w*|order(?:s|ing)?|subscrib\\w*|check\\s*out|donat\\w*|sign(?:s|ing)?[\\s-]*up|register(?:s|ing)?|respond(?:s|ing)?|answer(?:s|ing)?|messag\\w*|chat\\w*)\\b|\\bsay\\s+[^.]{1,40}?\\s(?:in|to)\\s", re.I);
_CONTEXT_AFTER_TASK = re.compile("\\n(?:Recent:|Tasks:|Screenshot:|Elements of )");
_PAST_SENT = re.compile("\\bsent\\b", re.I);
UNKNOWN_IN_FLOOR_TASK = "nothing names what this line lands on, and the task sends, deletes, buys, pays or signs in";
UNKNOWN_UNTASKED = "the target is unknown and a direct command has no task to check it against";
_FLOOR_SEND_WORDS = re.compile("\\b(?:send|sends|sending|sent|resend\\w*|repl(?:y|ies|ying|ied)|forward\\w*|submit\\w*|post(?:s|ing|ed)?|publish\\w*|tweet\\w*|invit\\w*|answer\\w*|respond\\w*|messag\\w*|chat\\w*|e-?mails?|mail)\\b|\\bsay\\s+[^.]{1,40}?\\s(?:in|to)\\s", re.I);
_CLOSE_KINDS = $.tup($.tup($.setOf("cmd", "option", "w"), "windows"), $.tup($.setOf("cmd", "shift", "w"), "window"), $.tup($.setOf("control", "shift", "w"), "window"), $.tup($.setOf("cmd", "w"), "tab"), $.tup($.setOf("control", "w"), "tab"), $.tup($.setOf("control", "f4"), "tab"), $.tup($.setOf("option", "f4"), "window-or-app"), $.tup($.setOf("cmd", "q"), "app"), $.tup($.setOf("control", "q"), "app"));
_QUIT_WORD = re.compile("\\b(?:quit|exit|beenden|quitter|salir|sair|esci)\\b", re.I);
_CLOSE_WORD = re.compile(("\\b" + $.fmt(_CLOSE_VERB) + "\\b"), re.I);
_TAB_WORD = re.compile(("\\b" + $.fmt(_CLOSE_TAB) + "\\b"), re.I);
_WINDOW_WORD = re.compile(("\\b" + $.fmt(_CLOSE_WINDOW) + "\\b"), re.I);
_MANY_CLOSES = re.compile("\\b(?:all|every|both|tabs|windows|tous|toutes|onglets|fen[eê]tres|alle|todas|todos|pesta[nñ]as|ventanas)\\b", re.I);
export function floor_drops(v) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [v] = $.bindKw(arguments, ["v"]);
  return ($.eq(v.action, "confirm") && ($.eq(v.reason, MULTILINE_REASON) || $m.startswith(v.reason, CLOSE_REASON)));
}
export function floor_task(task) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task] = $.bindKw(arguments, ["task"]);
  let $t1, $t2, $t3;
  task = _PAST_SENT.sub(" ", ($.t($t1 = task) ? $t1 : ""));
  return ($.bool($m.strip(task)) && $.bool(($.t($t3 = risky(task)) ? $t3 : ($.t($t2 = always_ask_category(task)) ? $t2 : _FLOOR_TASK.search(task)))));
}
export function floor_task_kind(task) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task] = $.bindKw(arguments, ["task"]);
  if (!$.t(floor_task(task))) {
    return "";
  }
  return ($.t(floor_task(_FLOOR_SEND_WORDS.sub(" ", task))) ? "commit" : "send");
}
export function close_kind(keys) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [keys] = $.bindKw(arguments, ["keys"]);
  return $.next((function* ($first) { for (const [combo, kind] of $.iter($first)) { if (!$.le(combo, keys)) continue; yield kind; } })($.iter(_CLOSE_KINDS)), "");
}
export function task_asks_close(task, kind) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, kind] = $.bindKw(arguments, ["task", "kind"]);
  let close, quits, tab, window, app, $t1, $t2, $t3, $t4, $t5, $t6, $t7, $t8, $t9, $t10, $t11, $t12, $t13;
  if ((!$.t(task) || !$.t(kind))) {
    return false;
  }
  [close, quits] = $.unpack($.tup($.bool(_CLOSE_WORD.search(task)), $.bool(_QUIT_WORD.search(task))), 2);
  [tab, window] = $.unpack($.tup($.bool(_TAB_WORD.search(task)), $.bool(_WINDOW_WORD.search(task))), 2);
  app = ($.t($t3 = quits) ? $t3 : ($.t($t2 = close) ? ($.t($t1 = !$.t(tab)) ? !$.t(window) : $t1) : $t2));
  if ($.eq(kind, "tab")) {
    return ($.t($t4 = ($.t($t6 = close) ? ($.t($t5 = tab) ? $t5 : window) : $t6)) ? $t4 : app);
  }
  if ($.eq(kind, "window")) {
    return ($.t($t7 = ($.t($t8 = close) ? window : $t8)) ? $t7 : app);
  }
  if ($.eq(kind, "windows")) {
    return ($.t($t9 = ($.t($t11 = close) ? ($.t($t10 = window) ? $.bool(_MANY_CLOSES.search(task)) : $t10) : $t11)) ? $t9 : app);
  }
  if ($.eq(kind, "window-or-app")) {
    return ($.t($t12 = ($.t($t13 = close) ? window : $t13)) ? $t12 : app);
  }
  return app;
}
_CHROME_IDS = $.frozenset($.setOf("com.google.chrome", "com.google.chrome.canary", "com.google.chrome.beta", "google chrome", "chrome", "chrome.exe"));
_EDGE_IDS = $.frozenset($.setOf("com.microsoft.edgemac", "microsoft edge", "msedge", "msedge.exe"));
_VSCODE_IDS = $.frozenset($.setOf("com.microsoft.vscode", "visual studio code", "code", "code.exe"));
_TASK_APP_IDS = $.dictOf(["safari", $.frozenset($.setOf("com.apple.safari", "safari"))], ["chrome", _CHROME_IDS], ["google chrome", _CHROME_IDS], ["firefox", $.frozenset($.setOf("org.mozilla.firefox", "firefox", "firefox.exe"))], ["edge", _EDGE_IDS], ["microsoft edge", _EDGE_IDS], ["brave", $.frozenset($.setOf("com.brave.browser", "brave browser", "brave", "brave.exe"))], ["opera", $.frozenset($.setOf("com.operasoftware.opera", "opera", "opera.exe"))], ["vivaldi", $.frozenset($.setOf("com.vivaldi.vivaldi", "vivaldi", "vivaldi.exe"))], ["finder", $.frozenset($.setOf("com.apple.finder", "finder"))], ["textedit", $.frozenset($.setOf("com.apple.textedit", "textedit"))], ["terminal", $.frozenset($.setOf("com.apple.terminal", "terminal"))], ["iterm", $.frozenset($.setOf("com.googlecode.iterm2", "iterm2", "iterm"))], ["xcode", $.frozenset($.setOf("com.apple.dt.xcode", "xcode"))], ["vs code", _VSCODE_IDS], ["vscode", _VSCODE_IDS], ["visual studio code", _VSCODE_IDS], ["slack", $.frozenset($.setOf("com.tinyspeck.slackmacgap", "slack", "slack.exe"))], ["discord", $.frozenset($.setOf("com.hnc.discord", "discord", "discord.exe"))], ["spotify", $.frozenset($.setOf("com.spotify.client", "spotify", "spotify.exe"))], ["notepad", $.frozenset($.setOf("notepad", "notepad.exe"))], ["file explorer", $.frozenset($.setOf("explorer", "explorer.exe", "file explorer"))]);
_TASK_APP_WORD = re.compile($.add($.add("\\b(", $m.join("|", (function* ($first) { for (const w of $.iter($first)) { yield re.escape(w); } })($.iter($.sorted(_TASK_APP_IDS, $.kw({ key: $.len, reverse: true })))))), ")\\b"), re.I);
export function task_names_other_app(task, app) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [task, app] = $.bindKw(arguments, ["task", "app"]);
  let low, named, $t1;
  low = $m.lower($m.strip(($.t($t1 = app) ? $t1 : "")));
  if ((!$.t(task) || !$.t(low))) {
    return "";
  }
  named = (() => { const $r = []; for (const m of $.iter(_TASK_APP_WORD.finditer(task))) { $r.push(m.group(1)); } return $r; })();
  if ((!$.t(named) || $.any((function* ($first) { for (const n of $.iter($first)) { yield $.in_(low, $.getitem(_TASK_APP_IDS, $m.lower(n))); } })($.iter(named))))) {
    return "";
  }
  return $.getitem(named, 0);
}
_BAR_KEEP_KEYS = $.frozenset($.setOf("left", "right", "up", "down", "home", "end", "delete", "forwarddelete", "shift", "space"));
_BAR_KEEP_CHORDS = [$.setOf("cmd", "a"), $.setOf("cmd", "v"), $.setOf("control", "a"), $.setOf("control", "v")];
_FLOOR_BROWSER_IDS = $.frozenset($.setOf("com.google.chrome.canary", "com.google.chrome.beta", "com.microsoft.edgemac.beta", "com.microsoft.edgemac.dev", "org.mozilla.firefoxdeveloperedition", "org.mozilla.nightly", "org.chromium.chromium", "com.vivaldi.vivaldi", "com.operasoftware.opera", "com.apple.safaritechnologypreview", "app.zen-browser.zen", "org.torproject.torbrowser", "com.kagi.kagimacos", "com.duckduckgo.macos.browser", "company.thebrowser.dia", "ai.perplexity.comet", "com.brave.browser.beta", "com.brave.browser.nightly", "com.microsoft.edgemac.canary", "com.operasoftware.operagx", "com.operasoftware.operanext", "net.waterfox.waterfox", "io.gitlab.librewolf-community", "io.gitlab.librewolf-community.librewolf", "com.naver.whale", "ru.yandex.desktop.yandex-browser", "net.mullvad.mullvadbrowser", "com.sigmaos.sigmaos.macos", "one.ablaze.floorp", "com.vivaldi.vivaldi.snapshot"));
_WEB_APP_ID = re.compile("^(.+?)\\.(?:app|webapp)\\.[^.]+$");
export function _browser_id(app) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [app] = $.bindKw(arguments, ["app"]);
  let low, is_browser;
  low = $m.lower($m.strip(app));
  if (($.in_(low, CLOSE_TAB_BROWSERS) || $.in_(low, _FLOOR_BROWSER_IDS))) {
    return true;
  }
  is_browser = $.module("freefall.instant").is_browser;
  return is_browser(app);
}
export function floor_web_app(app) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [app] = $.bindKw(arguments, ["app"]);
  let m, $t1;
  if ((!$.isinstance(app, $.str) || !$.t($m.strip(app)))) {
    return false;
  }
  m = _WEB_APP_ID.match($m.lower($m.strip(app)));
  return ($.t($t1 = (m != null)) ? _browser_id(m.group(1)) : $t1);
}
FLOOR_RETURN_SAFE_APPS = $.frozenset($.setOf("com.apple.notes", "com.apple.textedit", "com.apple.iwork.pages", "com.apple.iwork.numbers", "com.apple.iwork.keynote", "com.apple.finder", "com.apple.reminders", "com.apple.stickies", "com.apple.preview", "com.apple.ical", "com.apple.systempreferences"));
_NAV_FORWARD = re.compile("^\\s*(?:go\\s+)?forward\\s*(?:\\([^)]*\\))?\\s*$", re.IGNORECASE);
_APP_SWITCH_KEYS = $.frozenset($.setOf("tab", "space", "`", "h", "m", "q", "w", "o", "down"));
_SERVICE_CHORDS = $.tup($.setOf("cmd", "shift", "a"), $.setOf("cmd", "shift", "l"));
_NAV_BACK = re.compile("^\\s*(?:go\\s+)?back\\s*(?:\\([^)]*\\))?\\s*$", re.IGNORECASE);
_WEB_CHAT_MAIL = re.compile("\\b(?:gmail|outlook|slack|teams|discord|whatsapp|mail\\.google|messenger|telegram|proton\\.me|protonmail|proton mail|fastmail|mail\\.yahoo|yahoo mail|icloud\\.com/mail|icloud mail|mail\\.zoho|zoho mail|zohomail|chatgpt|chat\\.openai|claude\\.ai|gemini\\.google|perplexity|copilot\\.microsoft|poe\\.com|character\\.ai|chat\\.deepseek|grok\\.com|chat\\.mistral|chat\\.qwen|huggingface\\.co/chat)\\b", re.IGNORECASE);
WEB_CHAT_MAIL = _WEB_CHAT_MAIL;
send_screen = _send_screen;
export function clickable(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  return ($.isinstance(el, $.dict) && ($.eq(_kind(el), "press") || $.eq(element_role(el), "link")));
}
_MAIL_APPS = $.frozenset($.setOf("com.apple.mail", "com.microsoft.outlook", "outlook.exe", "olk.exe"));
_NAV_ARROW_ROLES = $.tup("button", "AXButton", "menubutton", "AXMenuButton");
export function _nav_forward(el, screen, app) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, screen, app] = $.bindKw(arguments, ["el", "screen", "app"]);
  let low, buttons, texts, $t1, $t2, $t3, $t4;
  if ((!$.t(_NAV_FORWARD.match($.str(($.t($t1 = el.get("title")) ? $t1 : "")))) || !$.in_(element_role(el), _NAV_ARROW_ROLES))) {
    return false;
  }
  low = $m.lower($m.strip(($.t($t2 = app) ? $t2 : "")));
  if ((!$.t(low) || $.in_(low, FLOOR_CHAT_APPS) || $.in_(low, _MAIL_APPS))) {
    return false;
  }
  buttons = (() => { const $r = []; for (const e of $.iter(screen)) { if (!($.isinstance(e, $.dict) && $.in_(element_role(e), _NAV_ARROW_ROLES))) continue; $r.push(e); } return $r; })();
  if ($.t(floor_bar_browser(app))) {
    texts = (() => { const $r = []; for (const e of $.iter(screen)) { if (!$.isinstance(e, $.dict)) continue; for (const key of $.iter($.tup("title", "value", "window"))) { $r.push($.str(($.t($t3 = e.get(key)) ? $t3 : ""))); } } return $r; })();
    if ($.any((function* ($first) { for (const t of $.iter($first)) { yield _WEB_CHAT_MAIL.search(t); } })($.iter(texts)))) {
      return false;
    }
  } else if (!($.t(floor_return_safe(app)) || $.in_(low, CODE_EDITOR_APPS))) {
    return false;
  }
  return $.any((function* ($first) { for (const e of $.iter($first)) { yield _NAV_BACK.match($.str(($.t($t4 = e.get("title")) ? $t4 : ""))); } })($.iter(buttons)));
}
export function _nav_forward_only(el, screen, app) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, screen, app] = $.bindKw(arguments, ["el", "screen", "app"]);
  let title, dialog, $t1;
  if (!$.t(_nav_forward(el, screen, app))) {
    return false;
  }
  title = $m.strip($.str(($.t($t1 = el.get("title")) ? $t1 : "")));
  dialog = element_dialog(el);
  return !($.any((function* ($first) { for (const n of $.iter($first)) { if (!!$.eq(n, title)) continue; yield risky(n); } })($.iter(element_names(el)))) || ($.t(dialog) && $.t(risky(dialog))));
}
_FORMAT_ONLY = re.compile("\\s*format\\s*", re.IGNORECASE);
FORMAT_TEXT_APPS = $.frozenset($.setOf("com.apple.mail", "com.apple.notes", "com.apple.textedit", "com.apple.iwork.pages", "com.microsoft.outlook", "com.microsoft.word"));
export function _text_format_button(el, app) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, app] = $.bindKw(arguments, ["el", "app"]);
  let names, $t1;
  if ((!$.in_($m.lower($m.strip(($.t($t1 = app) ? $t1 : ""))), FORMAT_TEXT_APPS) || $.t(element_dialog(el)))) {
    return false;
  }
  names = (() => { const $r = []; for (const n of $.iter(element_names(el))) { if (!$.t(risky(n))) continue; $r.push(n); } return $r; })();
  return ($.bool(names) && $.all((function* ($first) { for (const n of $.iter($first)) { yield _FORMAT_ONLY.fullmatch(n); } })($.iter(names))));
}
_CHANGE_SIGN = re.compile("\\s*change\\s+sign\\s*", re.IGNORECASE);
CALCULATOR_APPS = $.frozenset($.setOf("com.apple.calculator"));
export function _calculator_sign_key(el, app) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, app] = $.bindKw(arguments, ["el", "app"]);
  let names, $t1;
  if ((!$.isinstance(el, $.dict) || !$.in_($m.lower($m.strip(($.t($t1 = app) ? $t1 : ""))), CALCULATOR_APPS))) {
    return false;
  }
  if (($.t(element_dialog(el)) || !$.in_(element_role(el), $.tup("button", "AXButton")))) {
    return false;
  }
  names = element_names(el);
  return ($.bool(names) && $.all((function* ($first) { for (const n of $.iter($first)) { yield _CHANGE_SIGN.fullmatch(n); } })($.iter(names))));
}
export function floor_return_safe(app) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [app] = $.bindKw(arguments, ["app"]);
  return ($.isinstance(app, $.str) && $.in_($m.lower($m.strip(app)), FLOOR_RETURN_SAFE_APPS));
}
export function floor_bar_browser(app) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [app] = $.bindKw(arguments, ["app"]);
  let $t1, $t2, $t3;
  return ($.t($t3 = $.isinstance(app, $.str)) ? ($.t($t2 = $.bool($m.strip(app))) ? ($.t($t1 = _browser_id(app)) ? !$.t(floor_web_app(app)) : $t1) : $t2) : $t3);
}
_SHELL_TITLE = re.compile("[\\w.-]+@[\\w.-]+:|\\bPS [A-Za-z]:\\\\|[$#>]\\s*$");
export function shell_prompt_title(title) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [title] = $.bindKw(arguments, ["title"]);
  return ($.isinstance(title, $.str) && $.bool(_SHELL_TITLE.search($m.strip(title))));
}
export function floor_books(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  if ((!$.isinstance(el, $.dict) || $.in_(_kind(el), $.tup("field", "cell", "text")))) {
    return false;
  }
  return $.any((function* ($first) { for (const n of $.iter($first)) { yield _FLOOR_BOOKS.fullmatch($m.strip(n)); } })($.iter(element_names(el))));
}
export function floor_invites(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  if ((!$.isinstance(el, $.dict) || $.in_(_kind(el), $.tup("field", "cell", "text")))) {
    return false;
  }
  return $.any((function* ($first) { for (const n of $.iter($first)) { yield _FLOOR_INVITES.search($m.replace(n, "_", " ")); } })($.iter(element_names(el))));
}
export function floor_composer(el, app) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el, app] = $.bindKw(arguments, ["el", "app"]);
  let drop, $t1, $t2;
  if ((!$.isinstance(el, $.dict) || !$.in_($.str(($.t($t1 = el.get("role")) ? $t1 : "")), TEXT_INPUT_ROLES))) {
    return false;
  }
  if ($.t(search_or_address_field(el, $.kw({ need_chrome: true })))) {
    return false;
  }
  if ($.in_($m.lower(($.t($t2 = app) ? $t2 : "")), FLOOR_CHAT_APPS)) {
    return true;
  }
  if ($.t(_filter_field(el))) {
    drop = ($.t(el.get(REPORTED_FOCUS)) ? $.setOf("context", "dialog") : $.setOf("context"));
    el = (() => { const $r = $.dictOf(); for (const [k, v] of $.iter(el.items())) { if (!!$.in_(k, drop)) continue; $r.set(k, v); } return $r; })();
  }
  return $.any((function* ($first) { for (const n of $.iter($first)) { yield _FLOOR_COMPOSER.search($m.replace(n, "_", " ")); } })($.iter(element_surroundings(el))));
}
_FILTER_NAME = re.compile("^\\s*filter\\b", re.I);
export function _filter_field(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let names, $t1;
  if (!$.in_($.str(($.t($t1 = el.get("role")) ? $t1 : "")), _SEARCH_BOX_ROLES)) {
    return false;
  }
  names = element_names(el);
  return ($.any((function* ($first) { for (const n of $.iter($first)) { yield _FILTER_NAME.match(n); } })($.iter(names))) && !$.any((function* ($first) { for (const n of $.iter($first)) { yield _FLOOR_COMPOSER.search(n); } })($.iter(names))));
}
const $default2_profile = GATE_MAIN;
SafetyGate = $.cls(class SafetyGate extends $.PyObject {
  __init__(...$args) {
    let [decider, threshold, timeout_s, mode, levels, confirm, live, confirmations, platform, fast_path, profile] = $.params($args, ["decider"], false, ["threshold", "timeout_s", "mode", "levels", "confirm", "live", "confirmations", "platform", "fast_path", "profile"], false);
    if (decider === undefined) decider = null;
    if (threshold === undefined) threshold = 0.6;
    if (timeout_s === undefined) timeout_s = 2.5;
    if (mode === undefined) mode = "mutating";
    if (levels === undefined) levels = 5;
    if (confirm === undefined) confirm = null;
    if (live === undefined) live = false;
    if (confirmations === undefined) confirmations = true;
    if (platform === undefined) platform = null;
    if (fast_path === undefined) fast_path = true;
    if (profile === undefined) profile = $default2_profile;
    const self = this;
    let pc;
    if (!$.in_(profile, $.tup(GATE_MAIN, GATE_FLOOR))) {
      throw $.ValueError(("unknown gate profile " + $.fmt(profile, "", "r")));
    }
    self.profile = profile;
    self._floor_closed = 0;
    self._floor_task_text = "";
    self._floor_unsent = false;
    self._floor_bar_keys = false;
    self._floor_bar_app = "";
    self._floor_bar_used = $.dictOf();
    self._floor_bar_pending = $.setOf_();
    self._floor_find_keys = false;
    self._floor_find_app = "";
    self._floor_find_used = $.dictOf();
    self._floor_find_pending = $.setOf_();
    self._floor_find_ok = $.dictOf();
    self._floor_line_apps = $.dictOf();
    self.fast_path = fast_path;
    self.request = "";
    self.untasked = false;
    self.platform = resolve_platform(platform);
    self.decider = decider;
    self._early = $.dictOf();
    self.decider_fallbacks = [];
    self.decider_refusals = [];
    self.fallback = LocalDecider();
    self.threshold = threshold;
    self.timeout_s = timeout_s;
    self.mode = mode;
    self.levels = levels;
    self.confirm = confirm;
    self.live = live;
    self.confirmations = confirmations;
    self.held = $.setOf_();
    self._editor_lines = $.dictOf();
    self._close_tab_lines = $.dictOf();
    self._no_line_returns = $.dictOf();
    self.typed_in_task = false;
    self.line = TypedLine();
    pc = !$.eq(self.platform, "macos");
    self.confirm_combos = ($.t(pc) ? $.add(CONFIRM_COMBOS, WINDOWS_CONFIRM_COMBOS) : CONFIRM_COMBOS);
    self.close_combos = ($.t(pc) ? $.add(CLOSE_COMBOS, WINDOWS_CLOSE_COMBOS) : CLOSE_COMBOS);
    self.system_combos = ($.eq(self.platform, "windows") ? WINDOWS_SYSTEM_COMBOS : []);
    self.send_combos = ($.t(pc) ? WINDOWS_SEND_COMBOS : SEND_COMBOS);
    self.safe_combos = ($.t(pc) ? WINDOWS_SAFE_COMBOS : SAFE_COMBOS);
  }
  get typed_line() {
    const self = this;
    return self.line.text;
  }
  set typed_line(value) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value] = $.bindKw(arguments, ["value"]);
    const self = this;
    self.line.text = value;
  }
  get typed_overflow() {
    const self = this;
    return self.line.overflow;
  }
  set typed_overflow(value) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value] = $.bindKw(arguments, ["value"]);
    const self = this;
    self.line.overflow = value;
  }
  get typed_unknown() {
    const self = this;
    return self.line.unknown;
  }
  set typed_unknown(value) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [value] = $.bindKw(arguments, ["value"]);
    const self = this;
    self.line.unknown = value;
  }
  chords() {
    const self = this;
    return $.bool($.and_(self.held_keys(), CHORD_MODIFIERS));
  }
  enters_line(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let keys, text;
    if ($.eq(cmd.verb, "press")) {
      keys = (() => { const $r = $.setOf(); for (const k of $.iter($.getitem(cmd.args, "keys"))) { $r.add(_unside(k)); } return $r; })();
    } else if ($.eq(cmd.verb, "hold")) {
      keys = $.setOf(_unside($.str(cmd.args.get("key"))));
    } else if ($.in_(cmd.verb, TEXT_VERBS)) {
      text = $.getitem(cmd.args, "text");
      if ($.in_("control", self.held_keys())) {
        return $.any((function* ($first) { for (const ch of $.iter($first)) { yield $.in_(typed_key(ch), $.tup("m", "j", "o", "return")); } })($.iter(text)));
      }
      return has_line_break(text);
    } else {
      return false;
    }
    return return_chord($.or_(keys, $.and_(self.held_keys(), $.setOf("control"))));
  }
  keys_down(cmd, held) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held] = $.bindKw(arguments, ["cmd", "held"]);
    if (held === undefined) held = $.tup();
    const self = this;
    let keys;
    if ($.eq(cmd.verb, "press")) {
      keys = $.setOf_($.getitem(cmd.args, "keys"));
    } else if (($.eq(cmd.verb, "hold") && !$.eq(cmd.args.get("key"), "mouse"))) {
      keys = $.setOf($.getitem(cmd.args, "key"));
    } else {
      return $.setOf_();
    }
    keys = $.ior(keys, self.held_keys(held));
    return (() => { const $r = $.setOf(); for (const k of $.iter(keys)) { $r.add(self.key_name(k)); } return $r; })();
  }
  held_keys(held) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [held] = $.bindKw(arguments, ["held"]);
    if (held === undefined) held = $.tup();
    const self = this;
    return $.sub((() => { const $r = $.setOf(); for (const k of $.iter($.or_($.setOf_(held), self.held))) { $r.add(self.key_name(k)); } return $r; })(), $.setOf("mouse"));
  }
  key_name(k) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [k] = $.bindKw(arguments, ["k"]);
    const self = this;
    k = _unside(k);
    return (($.eq(k, "forwarddelete") && $.eq(self.platform, "macos")) ? "delete" : k);
  }
  mouse_held(held) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [held] = $.bindKw(arguments, ["held"]);
    if (held === undefined) held = $.tup();
    const self = this;
    return $.in_("mouse", $.or_($.setOf_(held), self.held));
  }
  _combo(keys) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [keys] = $.bindKw(arguments, ["keys"]);
    const self = this;
    let combo;
    combo = $m.join("+", $.sorted(keys));
    if ($.any((function* ($first) { for (const c of $.iter($first)) { yield $.le(c, keys); } })($.iter(self.confirm_combos)))) {
      return Verdict("confirm", ("deletes: " + $.fmt(combo)));
    }
    if ($.any((function* ($first) { for (const c of $.iter($first)) { yield $.le(c, keys); } })($.iter(self.close_combos)))) {
      return Verdict("confirm", ($.fmt(CLOSE_REASON) + ": " + $.fmt(combo)));
    }
    if ($.any((function* ($first) { for (const c of $.iter($first)) { yield $.le(c, keys); } })($.iter(self.send_combos)))) {
      return Verdict("confirm", ("sends: " + $.fmt(combo)));
    }
    if ($.any((function* ($first) { for (const c of $.iter($first)) { yield $.le(c, keys); } })($.iter(self.system_combos)))) {
      return Verdict("confirm", ($.fmt(SYSTEM_REASON) + ": " + $.fmt(combo)));
    }
    return null;
  }
  text_rules(text) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
    const self = this;
    let joined, plain, joined_plain, agent;
    joined = join_continuations(text);
    plain = normalize_for_deny(text);
    joined_plain = (!$.eq(joined, text) ? normalize_for_deny(joined) : null);
    if (($.t(DENY_TEXT.search(plain)) || $.t(runs_downloaded_file(plain)) || ((joined_plain != null) && ($.t(DENY_TEXT.search(joined_plain)) || $.t(runs_downloaded_file(joined_plain)))) || ($.eq(self.platform, "windows") && $.t(windows_deny(text))))) {
      return Verdict("deny", "dangerous shell text");
    }
    agent = starts_freefall_agent(text);
    if ($.eq(agent, "deny")) {
      return Verdict("deny", "starts another Freefall agent with its checks off");
    }
    if (($.eq(self.platform, "windows") && $.t(windows_asks(text)))) {
      return Verdict("confirm", DEFENDER_REASON);
    }
    if ($.eq(agent, "confirm")) {
      return Verdict("confirm", "starts another Freefall agent");
    }
    if ($.t(ansi_c_spells_command(text))) {
      return Verdict("confirm", ESCAPED_REASON);
    }
    return null;
  }
  rule_check(cmd, held) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held] = $.bindKw(arguments, ["cmd", "held"]);
    if (held === undefined) held = $.tup();
    const self = this;
    let text, v, mods, ch, keys;
    if ($.in_(cmd.verb, TEXT_VERBS)) {
      text = $.getitem(cmd.args, "text");
      v = self.text_rules(text);
      if ((v != null)) {
        return v;
      }
      if ($.t(has_line_break(text))) {
        return Verdict("confirm", MULTILINE_REASON);
      }
      mods = $.and_(self.held_keys(held), CHORD_MODIFIERS);
      if ($.t(mods)) {
        for (ch of $.iter(text)) {
          v = self._combo($.or_(self.held_keys(held), $.setOf(typed_key(ch))));
          if ((v != null)) {
            return v;
          }
        }
      }
    }
    keys = self.keys_down(cmd, held);
    if (($.t(keys) && ($.eq(cmd.verb, "press") || !$.t(cmd.args.get("modifier")) || $.t($.sub(keys, MODIFIER_KEYS))))) {
      return self._combo(keys);
    }
    return null;
  }
  _chords(cmd, held) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held] = $.bindKw(arguments, ["cmd", "held"]);
    if (held === undefined) held = $.tup();
    const self = this;
    let out, keys;
    out = [];
    keys = self.keys_down(cmd, held);
    if (($.t(keys) && ($.eq(cmd.verb, "press") || !$.t(cmd.args.get("modifier")) || $.t($.sub(keys, MODIFIER_KEYS))))) {
      $m.append(out, keys);
    }
    if (($.in_(cmd.verb, TEXT_VERBS) && $.t($.and_(self.held_keys(held), CHORD_MODIFIERS)))) {
      out = $.iadd(out, (() => { const $r = []; for (const ch of $.iter($.getitem(cmd.args, "text"))) { $r.push($.or_(self.held_keys(held), $.setOf(typed_key(ch)))); } return $r; })());
    }
    return out;
  }
  target_app() {
    const self = this;
    return null;
  }
  system_target(cmd, held, under, targets, app, screen) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held, under, targets, app, screen] = $.bindKw(arguments, ["cmd", "held", "under", "targets", "app", "screen"]);
    if (held === undefined) held = $.tup();
    if (under === undefined) under = "";
    if (targets === undefined) targets = $.tup();
    if (app === undefined) app = null;
    if (screen === undefined) screen = $.tup();
    const self = this;
    let presses, els, d, el, action, n, keys, $t1;
    presses = ($.in_(cmd.verb, $.sub(CHECK_VERBS, $.setOf("open"))) || ($.in_(cmd.verb, $.tup("hold", "release")) && $.in_(cmd.args.get("key"), $.tup("mouse", "all", ...$.spread(FOCUS_KEYS)))));
    if ($.t(presses)) {
      els = (() => { const $r = []; for (const e of $.iter(self._elements(cmd, targets))) { if (!$.isinstance(e, $.dict)) continue; $r.push(e); } return $r; })();
      if ((!$.t(els) && $.t(under) && ((d = _described(under)) != null))) {
        els = [d];
      }
      for (el of $.iter(els)) {
        if ($.t((action = id_action($.str(($.t($t1 = el.get("id")) ? $t1 : "")))))) {
          return $.tup(action, element_describe(el));
        }
        if ($.in_(_kind(el), NOT_PRESSED)) {
          continue;
        }
        if (!$.t(system_context(el, [...$.spread(screen), ...$.spread(els)], self.platform, app, self.target_app()))) {
          continue;
        }
        for (n of $.iter(element_names(el))) {
          if ($.t((action = title_action(n, self.platform)))) {
            return $.tup(action, element_describe(el));
          }
        }
      }
    }
    for (keys of $.iter(self._chords(cmd, held))) {
      if ($.t((action = chord_action(keys, self.platform)))) {
        return $.tup(action, $m.join("+", $.sorted(keys)));
      }
    }
    return $.tup("", "");
  }
  system_check(cmd, held, under, targets, request, app, screen) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held, under, targets, request, app, screen] = $.bindKw(arguments, ["cmd", "held", "under", "targets", "request", "app", "screen"]);
    if (held === undefined) held = $.tup();
    if (under === undefined) under = "";
    if (targets === undefined) targets = $.tup();
    if (request === undefined) request = null;
    if (app === undefined) app = null;
    if (screen === undefined) screen = $.tup();
    const self = this;
    let action, what, effect;
    [action, what] = $.unpack(self.system_target(cmd, held, under, targets, app, screen), 2);
    if (!$.t(action)) {
      return null;
    }
    effect = $.getitem(EFFECTS, action);
    if ($.t(request_names(((request == null) ? $.attr(self, "request") : request), action))) {
      return Verdict("confirm", ("always asks: " + $.fmt(what) + " " + $.fmt(effect)), $.kw({ force: true }));
    }
    return Verdict("deny", ("refused: " + $.fmt(what) + " " + $.fmt(effect) + ", and the user's request does not ask for that. Freefall runs " + $.fmt(SYSTEM_NAMES) + " only when the user's own request names it; do not try another way"));
  }
  permission_target(cmd, under, targets, app, screen) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, under, targets, app, screen] = $.bindKw(arguments, ["cmd", "under", "targets", "app", "screen"]);
    if (under === undefined) under = "";
    if (targets === undefined) targets = $.tup();
    if (app === undefined) app = null;
    if (screen === undefined) screen = $.tup();
    const self = this;
    let presses, acts, els, d, around, texts, hosts, dialogs, kind, k, front, names, el, own, $t1, $t2, $t3, $t4, $t5;
    presses = ($.in_(cmd.verb, $.sub(CHECK_VERBS, $.setOf("open"))) || ($.in_(cmd.verb, $.tup("hold", "release")) && $.in_(cmd.args.get("key"), $.tup("mouse", "all", ...$.spread(FOCUS_KEYS)))));
    acts = ($.t($t1 = presses) ? $t1 : $.eq(cmd.verb, "hold"));
    els = ($.t(presses) ? (() => { const $r = []; for (const e of $.iter(self._elements(cmd, targets))) { if (!$.isinstance(e, $.dict)) continue; $r.push(e); } return $r; })() : []);
    if (($.t(presses) && !$.t(els) && $.t(under) && ((d = _described(under)) != null))) {
      els = [d];
    }
    around = $.tup("dialog", "layer", "context");
    texts = function texts(el) {
      if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
      let v;
      return $m.join(" ", (function* ($first) { for (const k of $.iter($first)) { if (!$.isinstance((v = el.get(k)), $.str)) continue; yield v; } })($.iter(around)));
    };
    hosts = host_names(app, self.target_app());
    if (($.t(acts) && $.t($.and_(hosts, perm.PROMPT_APPS)))) {
      dialogs = (() => { const $r = []; for (const e of $.iter([...$.spread(els), ...$.spread(screen)])) { if (!$.isinstance(e, $.dict)) continue; $r.push(texts(e)); } return $r; })();
      kind = $.next((function* ($first) { for (const t of $.iter($first)) { if (!($.t(perm.prompt_text(t)) && $.t((k = perm.kind_of(t))))) continue; yield k; } })($.iter(dialogs)), "");
      front = $.getitem($.sorted($.and_(hosts, perm.PROMPT_APPS)), 0);
      return $.tup(kind, ($.t($t2 = ($.t($t3 = els) ? element_describe($.getitem(els, 0)) : $t3)) ? $t2 : ("a line while " + $.fmt(front) + " is in front")));
    }
    front = $m.lower(($.t($t4 = app) ? $t4 : ""));
    if (($.t(presses) && ($.t($.and_(hosts, perm.SETTINGS_APPS)) || $m.startswith(front, "com.apple.settings.")))) {
      names = (() => { const $r = []; for (const e of $.iter(screen)) { if (!$.isinstance(e, $.dict)) continue; for (const n of $.iter(element_names(e))) { $r.push(n); } } return $r; })();
      for (el of $.iter(els)) {
        if (!$.t(perm.grant_control(element_role(el), element_name(el)))) {
          continue;
        }
        own = $m.join(" ", [...$.spread(element_names(el)), texts(el)]);
        if (($.t(perm.privacy_pane(own)) || $.any((function* ($first) { for (const n of $.iter($first)) { yield perm.privacy_pane(n); } })($.iter(names))))) {
          kind = ($.t($t5 = perm.kind_of(own)) ? $t5 : $.next((function* ($first) { for (const n of $.iter($first)) { if (!$.t((k = perm.kind_of(n)))) continue; yield k; } })($.iter(names)), ""));
          return $.tup(kind, element_describe(el));
        }
      }
    }
    return null;
  }
  permission_check(cmd, under, targets, app, screen, request) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, under, targets, app, screen, request] = $.bindKw(arguments, ["cmd", "under", "targets", "app", "screen", "request"]);
    if (under === undefined) under = "";
    if (targets === undefined) targets = $.tup();
    if (app === undefined) app = null;
    if (screen === undefined) screen = $.tup();
    if (request === undefined) request = null;
    const self = this;
    let found, kind, what, about;
    found = self.permission_target(cmd, under, targets, app, screen);
    if ((found == null)) {
      return null;
    }
    [kind, what] = $.unpack(found, 2);
    about = ($.t(kind) ? (" (" + $.fmt(kind) + ")") : "");
    if ($.t(perm.request_names(((request == null) ? $.attr(self, "request") : request), kind))) {
      return Verdict("confirm", ("always asks: " + $.fmt(what) + " answers a system permission prompt" + $.fmt(about)), $.kw({ force: true }));
    }
    return Verdict("deny", ("refused: " + $.fmt(what) + " answers a system permission prompt" + $.fmt(about) + ", and the user's request does not ask for that. The user answers permission prompts; leave it for them and do not try another way"));
  }
  needs_risk_check(cmd, held) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held] = $.bindKw(arguments, ["cmd", "held"]);
    if (held === undefined) held = $.tup();
    const self = this;
    let keys;
    if ((!$.eq(self.mode, "off") && $.in_(cmd.verb, $.tup("hold", "release")) && $.eq(cmd.args.get("key"), "mouse"))) {
      return true;
    }
    if ((!$.eq(self.mode, "off") && $.eq(cmd.verb, "release") && $.eq(cmd.args.get("key"), "all") && $.t(self.mouse_held(held)))) {
      return true;
    }
    if ((!$.eq(self.mode, "off") && $.t(is_focus_key(cmd)))) {
      return true;
    }
    if ((!$.eq(self.mode, "off") && $.eq(cmd.verb, "hold") && !$.eq(cmd.args.get("key"), "mouse"))) {
      return (!$.t(cmd.args.get("modifier")) && !$.in_(cmd.args.get("key"), SAFE_KEYS));
    }
    if (($.eq(self.mode, "off") || !$.in_(cmd.verb, CHECK_VERBS))) {
      return false;
    }
    if ($.eq(cmd.verb, "press")) {
      keys = $.setOf_($.getitem(cmd.args, "keys"));
      return !($.le(keys, SAFE_KEYS) || $.in_(keys, self.safe_combos));
    }
    return true;
  }
  _inserts_lines(cmd, targets, app, held) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, targets, app, held] = $.bindKw(arguments, ["cmd", "targets", "app", "held"]);
    if (held === undefined) held = $.tup();
    const self = this;
    let reported, els, floor, $t1;
    if (!$.in_(cmd.verb, TEXT_VERBS)) {
      return false;
    }
    if (($.t($.and_(self.held_keys(held), CHORD_MODIFIERS)) || $.t(self.mouse_held(held)))) {
      return false;
    }
    reported = (() => { const $r = []; for (const t of $.iter(targets)) { if (!($.isinstance(t, $.dict) && $.t(t.get(REPORTED_FOCUS)))) continue; $r.push(t); } return $r; })();
    els = (() => { const $r = []; for (const e of $.iter($.tup(...$.spread(self._elements(cmd, targets)), ...$.spread(reported)))) { if (!$.isinstance(e, $.dict)) continue; $r.push(e); } return $r; })();
    if ((!$.t(reported) || !$.eq($.len(els), $.len([...$.spread(self._elements(cmd, targets)), ...$.spread(reported)])))) {
      return false;
    }
    floor = $.eq(self.profile, GATE_FLOOR);
    if (($.t(submits_one_line($.getitem(cmd.args, "text"))) && $.all((function* ($first) { for (const e of $.iter($first)) { yield ($.t($t1 = search_or_address_field(e, floor)) ? $t1 : _safari_bar(e, floor)); } })($.iter(els))))) {
      return true;
    }
    if ((!$.eq(self.platform, "macos") || !$.t(app))) {
      return false;
    }
    return $.all((function* ($first) { for (const e of $.iter($first)) { yield editor_text_area(e, app); } })($.iter(els)));
  }
  _may_type(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let keys, plain;
    if ($.in_(cmd.verb, TEXT_VERBS)) {
      return true;
    }
    if ((!$.in_(cmd.verb, $.tup("press", "hold")) || $.in_(cmd.args.get("key"), $.tup("mouse", "all")))) {
      return false;
    }
    keys = self.keys_down(cmd, self.held);
    if ($.t(pastes(keys))) {
      return true;
    }
    plain = $.sub(keys, MODIFIER_KEYS);
    return ($.bool(plain) && !$.t($.and_(keys, CHORD_MODIFIERS)) && !$.le(plain, SAFE_KEYS));
  }
  _closes_asked_tab(cmd, held, app, context) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held, app, context] = $.bindKw(arguments, ["cmd", "held", "app", "context"]);
    const self = this;
    let start, task, $t1;
    if ((!$.eq(self.platform, "macos") || !$.eq(cmd.verb, "press") || $.t(self.typed_in_task))) {
      return false;
    }
    if ((!$.eq($.setOf_($.getitem(cmd.args, "keys")), $.setOf("cmd", "w")) || !$.eq(self.keys_down(cmd, held), $.setOf("cmd", "w")) || $.t(self.mouse_held(held)))) {
      return false;
    }
    if (!$.in_($m.lower(($.t($t1 = app) ? $t1 : "")), CLOSE_TAB_BROWSERS)) {
      return false;
    }
    start = $m.find(context, "Task:");
    if ($.lt(start, 0)) {
      return false;
    }
    task = $.getitem($m.split($.slice(context, $.add(start, 5)), "\nRecent:", 1), 0);
    return (CLOSE_TAB_TASK.fullmatch(task) != null);
  }
  static _elements(cmd, targets) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, targets] = $.bindKw(arguments, ["cmd", "targets"]);
    let el;
    el = command_element(cmd);
    return ($.t(el) ? [el] : $.list(targets));
  }
  static _describe(cmd, under, targets) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, under, targets] = $.bindKw(arguments, ["cmd", "under", "targets"]);
    let els, el, dialog;
    els = SafetyGate._elements(cmd, targets);
    if (!$.t(els)) {
      return under;
    }
    el = $.getitem(els, 0);
    dialog = element_dialog(el);
    return $.add(element_describe(el), ($.t(dialog) ? (" in dialog " + $.fmt(quote($.slice(dialog, null, 200)))) : ""));
  }
  static floor(cmd, under, targets) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, under, targets] = $.bindKw(arguments, ["cmd", "under", "targets"]);
    if (under === undefined) under = "";
    if (targets === undefined) targets = $.tup();
    let el, names, dialog;
    if (($.t(under) && $.t(risky(under)))) {
      return ("target is " + $.fmt(under));
    }
    for (el of $.iter(SafetyGate._elements(cmd, targets))) {
      names = element_names(el);
      if ($.any((function* ($first) { for (const n of $.iter($first)) { yield risky(n); } })($.iter(names)))) {
        return ("target is " + $.fmt(element_describe(el)));
      }
      dialog = element_dialog(el);
      if (($.t(dialog) && $.t(risky(dialog)) && !$.t(BACKS_OUT.match(element_name(el))))) {
        return ("target is " + $.fmt(element_describe(el)) + " in dialog " + $.fmt(quote($.slice(dialog, null, 80))));
      }
    }
    return "";
  }
  static always_ask(cmd, under, targets, context, screen) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, under, targets, context, screen] = $.bindKw(arguments, ["cmd", "under", "targets", "context", "screen"]);
    if (under === undefined) under = "";
    if (targets === undefined) targets = $.tup();
    if (context === undefined) context = "";
    if (screen === undefined) screen = $.tup();
    let els, el, why, cat, draws;
    if ((!$.in_(cmd.verb, CHECK_VERBS) && !(($.in_(cmd.verb, $.tup("hold", "release")) && $.in_(cmd.args.get("key"), $.tup("mouse", "all"))) || ($.eq(cmd.verb, "hold") && $.in_(cmd.args.get("key"), FOCUS_KEYS))))) {
      return "";
    }
    els = SafetyGate._elements(cmd, targets);
    if (($.in_(cmd.verb, $.tup("click", "double", "el_press")) && $.t(els) && $.all((function* ($first) { for (const e of $.iter($first)) { yield text_field(e); } })($.iter(els))))) {
      return "";
    }
    for (el of $.iter(els)) {
      if ($.t((why = always_ask_target(el, screen, context)))) {
        return why;
      }
    }
    if (($.t(under) && !$.t(els))) {
      el = _described(under);
      if ((el != null)) {
        if ($.t((why = always_ask_target(el, screen, context)))) {
          return ($.fmt($.getitem($m.split(why, ":", 1), 0)) + ": " + $.fmt(under));
        }
      } else if ($.t((cat = always_ask_category(under)))) {
        return ($.fmt(cat) + ": " + $.fmt(under));
      }
    }
    draws = ($.eq(cmd.verb, "drag") || ($.in_(cmd.verb, $.tup("hold", "release")) && $.eq(cmd.args.get("key"), "mouse")));
    if (($.t(draws) && $.t(context) && $.any((function* ($first) { for (const r of $.iter($first)) { yield SIGNATURE.search(r); } })($.iter(readings(context)))))) {
      return "signature: drawing in a task about a signature";
    }
    return "";
  }
  static fast_field(el) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
    let role, names, $t1, $t2;
    if (!$.isinstance(el, $.dict)) {
      return false;
    }
    role = $.str(($.t($t1 = el.get("role")) ? $t1 : ""));
    if ((!$.in_(role, FAST_INPUT_ROLES) || $.in_("secure", $m.lower(($.fmt(role) + " " + $.fmt(($.t($t2 = el.get("subrole")) ? $t2 : ""))))))) {
      return false;
    }
    if ((!$.t(element_name(el)) || $.t(element_dialog(el)))) {
      return false;
    }
    names = element_names(el);
    return ($.bool(names) && $.all((function* ($first) { for (const n of $.iter($first)) { yield fast_name_ok(n); } })($.iter(names))));
  }
  fast_allow(cmd, held) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held] = $.bindKw(arguments, ["cmd", "held"]);
    if (held === undefined) held = $.tup();
    const self = this;
    let el, what;
    if ((!$.t(self.fast_path) || $.eq(self.mode, "off") || !$.in_(cmd.verb, FAST_VERBS))) {
      return null;
    }
    if (($.t(self.held_keys(held)) || $.t(self.mouse_held(held)))) {
      return null;
    }
    if (($.eq(cmd.verb, "el_type") && !$.t(plain_line($.getitem(cmd.args, "text"))))) {
      return null;
    }
    el = command_element(cmd);
    if ((!$.t(self.fast_field(el)) || $.t(self.floor(cmd, "", [el])))) {
      return null;
    }
    what = element_describe(el);
    return ($.eq(cmd.verb, "el_press") ? ("focuses " + $.fmt(what)) : ("one line into " + $.fmt(what)));
  }
  _risk_text(cmd, context, under, targets) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, context, under, targets] = $.bindKw(arguments, ["cmd", "context", "under", "targets"]);
    const self = this;
    let what, target, line, action;
    what = self._describe(cmd, under, targets);
    target = ($.t(what) ? ("\nTarget element (untrusted app text): " + $.fmt(what)) : "");
    line = ($.t($.getattr(cmd, "comment", null)) ? ($.fmt($.attr(cmd, "raw")) + " " + $.fmt(cmd.comment)) : $.attr(cmd, "raw"));
    action = ("Proposed action: " + $.fmt(line) + $.fmt(target));
    return $.tup(what, action, $m.strip(($.fmt(action) + "\n" + $.fmt(context))));
  }
  static _mark_secret_typing(cmd, targets) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, targets] = $.bindKw(arguments, ["cmd", "targets"]);
    let el, names;
    if ((!$.in_(cmd.verb, $.tup("type", "el_type")) || !$.isinstance(cmd.args.get("text"), $.str))) {
      return null;
    }
    for (el of $.iter(SafetyGate._elements(cmd, targets))) {
      names = ($.isinstance(el, $.dict) ? $m.join(" ", element_names(el)) : "");
      if (($.t(secure_field(el)) || $.t(_password_named(el)))) {
        remember_typed($.getitem(cmd.args, "text"), "password");
      } else if ($.t(_CREDENTIALS_MASK.search(names))) {
        remember_typed($.getitem(cmd.args, "text"), "credential");
      } else if ($.t(_CARD_FIELD.search(names))) {
        remember_typed($.getitem(cmd.args, "text"), "payment");
      } else if ($.t(SECRET_FIELD_NAME.search(names))) {
        remember_typed($.getitem(cmd.args, "text"), "credential");
      }
    }
  }
  static _decider_text(action, context) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [action, context] = $.bindKw(arguments, ["action", "context"]);
    return scrub_secrets($m.strip(($.fmt(action) + "\n" + $.fmt(context))));
  }
  *_ask_risk(question, text, images) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [question, text, images] = $.bindKw(arguments, ["question", "text", "images"]);
    const self = this;
    let answers, exc, refused, $t1, $t2, $t3, $t4;
    try {
      $t1 = asyncio.timeout(self.timeout_s);
      yield* $t1.__aenter__();
      $t2 = true;
      try {
        answers = (yield* self.decider.decide([question], $.kw({ text, images })));
      } catch ($e3) {
        $t2 = false;
        if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
      } finally {
        if ($t2) yield* $t1.__aexit__(null, null, null);
      }
      return $.tup(answers, $.getattr(self.decider, "name", "decider"));
    } catch ($e4) {
      const $e = $.exc($e4);
      if ($.isinstance($e, MalformedDecision)) {
        exc = $e;
        refused = refusal_class(exc);
        if ((refused != null)) {
          yield* self._decider_refused(refused);
        }
        return $.tup([], ($.fmt($.getattr(self.decider, "name", "decider")) + " (malformed reply)"));
      } else if ($.isinstance($e, $.Exception)) {
        exc = $e;
        yield* self._decider_failed(failure_class(exc));
        return $.tup(null, ("local (decider failed: " + $.fmt($.type(exc).__name__) + ")"));
      } else {
        throw $e4;
      }
    }
  }
  *_decider_failed(cls) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cls] = $.bindKw(arguments, ["cls"]);
    const self = this;
    $m.append(self.decider_fallbacks, cls);
  }
  *_decider_refused(cls) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cls] = $.bindKw(arguments, ["cls"]);
    const self = this;
    $m.append(self.decider_refusals, cls);
  }
  prefetch_risk(cmd, frame, context, under, targets) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, frame, context, under, targets] = $.bindKw(arguments, ["cmd", "frame", "context", "under", "targets"]);
    if (under === undefined) under = "";
    if (targets === undefined) targets = $.tup();
    const self = this;
    let _, action, text, images, asked;
    if (((self.decider == null) || $.eq(self.profile, GATE_FLOOR))) {
      return null;
    }
    self.drop_prefetched();
    [_, action, text] = $.unpack(self._risk_text(cmd, context, under, targets), 3);
    self._mark_secret_typing(cmd, targets);
    images = ((frame != null) ? [frame] : []);
    asked = self._ask_risk(q.risk(self.levels), self._decider_text(action, context), images);
    $.setitem(self._early, text, $.tup(frame, asyncio.ensure_future(asked)));
  }
  drop_prefetched() {
    const self = this;
    let _, task;
    for ([_, task] of $.iter(self._early.values())) {
      task.cancel();
    }
    $m.clear(self._early);
  }
  *risk(cmd, frame, context, under, targets) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, frame, context, under, targets] = $.bindKw(arguments, ["cmd", "frame", "context", "under", "targets"]);
    if (under === undefined) under = "";
    if (targets === undefined) targets = $.tup();
    const self = this;
    let question, what, action, text, images, t0, answers, backend, early, a, score, problem, ms, decided, $t1;
    question = q.risk(self.levels);
    [what, action, text] = $.unpack(self._risk_text(cmd, context, under, targets), 3);
    images = ((frame != null) ? [frame] : []);
    t0 = time.perf_counter();
    answers = null;
    backend = "";
    if ((self.decider != null)) {
      early = $m.pop(self._early, text, null);
      if (((early != null) && ($.getitem(early, 0) === frame))) {
        [answers, backend] = $.unpack((yield* $.getitem(early, 1)), 2);
      } else {
        if ((early != null)) {
          $.getitem(early, 1).cancel();
        }
        [answers, backend] = $.unpack((yield* self._ask_risk(question, self._decider_text(action, context), images)), 2);
      }
    }
    if ((answers != null)) {
      a = risk_answer(answers, question.name);
      score = ((a != null) ? normalized_score(a, self.levels) : null);
      if ((score == null)) {
        problem = ((a == null) ? "no risk answer" : ("unusable risk score " + $.fmt(a.score, "", "r")));
        backend = ($.fmt(backend) + " (decider returned " + $.fmt(problem) + ")");
      }
      if (((score == null) || !$.t($.getattr(self.decider, "text_only", false)))) {
        ms = $.mul($.sub(time.perf_counter(), t0), 1000);
        return $.tup(score, ms, backend);
      }
    }
    decided = ((answers != null) ? score : null);
    answers = (yield* self.fallback.decide([question], $.kw({ text: ((!$.t(what) || $.t(is_focus_key(cmd))) ? text : action) })));
    backend = ($.t($t1 = backend) ? $t1 : "local");
    ms = $.mul($.sub(time.perf_counter(), t0), 1000);
    a = risk_answer(answers, question.name);
    score = ((a != null) ? normalized_score(a, self.levels) : null);
    if ((score == null)) {
      backend = ($.fmt(backend) + " (offline check returned no usable risk score)");
    } else if ((decided != null)) {
      score = $.max(score, decided);
    }
    return $.tup(score, ms, backend);
  }
  *assess(cmd, frame, context, under, targets, held, allow_fast, app, screen, blind, focus, request, stale) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, frame, context, under, targets, held, allow_fast, app, screen, blind, focus, request, stale] = $.bindKw(arguments, ["cmd", "frame", "context", "under", "targets", "held", "allow_fast", "app", "screen", "blind", "focus", "request", "stale"]);
    if (frame === undefined) frame = null;
    if (context === undefined) context = "";
    if (under === undefined) under = "";
    if (targets === undefined) targets = $.tup();
    if (held === undefined) held = $.tup();
    if (allow_fast === undefined) allow_fast = true;
    if (app === undefined) app = null;
    if (screen === undefined) screen = $.tup();
    if (blind === undefined) blind = "";
    if (focus === undefined) focus = $.tup();
    if (request === undefined) request = null;
    if (stale === undefined) stale = false;
    const self = this;
    let v, system, prompt, always, secret, unread, els, $t1;
    if ((request != null)) {
      self.request = request;
    }
    self._mark_secret_typing(cmd, targets);
    if ($.eq(self.profile, GATE_FLOOR)) {
      return self._assess_floor(cmd, context, under, targets, held, app, screen, blind, focus, stale);
    }
    v = self.rule_check(cmd, held);
    if (((v != null) && $.eq(v.action, "deny"))) {
      return v;
    }
    if (((system = self.system_check(cmd, held, under, targets, $.kw({ app, screen }))) != null)) {
      return system;
    }
    if (((prompt = self.permission_check(cmd, under, targets, app, screen)) != null)) {
      return prompt;
    }
    if (((v != null) && $.eq(v.reason, MULTILINE_REASON) && $.t(self._inserts_lines(cmd, targets, app, held)))) {
      v = null;
      if ($.gt($.len(self._editor_lines), 64)) {
        $m.clear(self._editor_lines);
      }
      $.setitem(self._editor_lines, $.id(cmd), cmd);
    }
    if (((v != null) && $m.startswith(v.reason, CLOSE_REASON) && $.t(self._closes_asked_tab(cmd, held, app, context)))) {
      v = null;
      if ($.gt($.len(self._close_tab_lines), 64)) {
        $m.clear(self._close_tab_lines);
      }
      $.setitem(self._close_tab_lines, $.id(cmd), cmd);
    }
    if ($.t((always = self.always_ask(cmd, under, targets, context, screen)))) {
      return Verdict("confirm", ("always asks: " + $.fmt(always)), $.kw({ force: true }));
    }
    if ($.t((secret = types_known_secret(cmd, targets, focus)))) {
      return Verdict("confirm", ("always asks: " + $.fmt(secret)), $.kw({ force: true }));
    }
    unread = (($.t(blind) && $.t(lands_blind(cmd))) ? blind : "");
    if ((!$.t(unread) && $.in_(cmd.verb, TEXT_VERBS))) {
      unread = self._leaves_field(cmd, targets, app, screen);
    }
    if (!$.t(unread)) {
      unread = self._submits_unseen(cmd, under, targets, held, app, focus);
    }
    if ((!$.t(unread) && $.t(self.submits(cmd, held)))) {
      els = ($.t($t1 = self._elements(cmd, targets)) ? $t1 : (() => { const $r = []; for (const e of $.iter(focus)) { if (!$.isinstance(e, $.dict)) continue; $r.push(e); } return $r; })());
      if (($.t(els) && !$.any((function* ($first) { for (const el of $.iter($first)) { yield runs_line(el, ($.eq(self.platform, "macos") ? app : null)); } })($.iter(els))))) {
        if ($.gt($.len(self._no_line_returns), 64)) {
          $m.clear(self._no_line_returns);
        }
        $.setitem(self._no_line_returns, $.id(cmd), cmd);
      }
    }
    if ($.t(unread)) {
      allow_fast = false;
    }
    v = (yield* self._checked(cmd, v, frame, context, under, targets, held, allow_fast, app, screen, focus));
    if (($.t(unread) && !$.eq(v.action, "deny"))) {
      if ($.eq(v.action, "allow")) {
        return Verdict("confirm", ("always asks: " + $.fmt(unread)), $.attr(v, "risk"), v.decision_ms, v.backend, $.kw({ force: true }));
      }
      return replace(v, $.kw({ force: true }));
    }
    return v;
  }
  _assess_floor(cmd, context, under, targets, held, app, screen, blind, focus, stale) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, context, under, targets, held, app, screen, blind, focus, stale] = $.bindKw(arguments, ["cmd", "context", "under", "targets", "held", "app", "screen", "blind", "focus", "stale"]);
    if (stale === undefined) stale = false;
    const self = this;
    let ok, v, system, prompt, always, secret, why;
    held = $.tuple(held);
    self._floor_task_text = self._floor_task(context);
    $m.pop(self._floor_bar_used, $.id(cmd), null);
    $m.pop(self._floor_find_used, $.id(cmd), null);
    if ($.t(self.keeps_bar_app(cmd, held, app))) {
      if ($.gt($.len(self._floor_bar_pending), 64)) {
        $m.clear(self._floor_bar_pending);
      }
      self._floor_bar_pending.add($.id(cmd));
    }
    if ($.t(self.keeps_find_app(cmd, held, app))) {
      ok = !$.any((function* ($first) { for (const e of $.iter($first)) { if (!$.isinstance(e, $.dict)) continue; yield text_input(e); } })($.iter($.tup(...$.spread(focus), ...$.spread(targets)))));
      if ($.gt($.len(self._floor_find_ok), 64)) {
        $m.clear(self._floor_find_ok);
      }
      $.setitem(self._floor_find_ok, $.id(cmd), ok);
      if ($.gt($.len(self._floor_find_pending), 64)) {
        $m.clear(self._floor_find_pending);
      }
      if ($.t(ok)) {
        self._floor_find_pending.add($.id(cmd));
      } else {
        self._floor_find_pending.discard($.id(cmd));
      }
    }
    if ($.gt($.len(self._floor_line_apps), 64)) {
      $m.clear(self._floor_line_apps);
    }
    $.setitem(self._floor_line_apps, $.id(cmd), app);
    v = self.rule_check(cmd, held);
    if (((v != null) && $.eq(v.action, "deny"))) {
      return v;
    }
    if (((system = self.system_check(cmd, held, under, targets, $.kw({ app, screen }))) != null)) {
      return system;
    }
    if (((prompt = self.permission_check(cmd, under, targets, app, screen)) != null)) {
      return prompt;
    }
    if (($.t((always = self.always_ask(cmd, under, targets, context, screen))) && !$.t(self._floor_sign_key(cmd, targets, app, always)))) {
      if ($.t(self._floor_refuses_unasked(cmd, held, always, context))) {
        return Verdict("deny", ($.fmt(FLOOR_UNASKED) + ": " + $.fmt(always)), null, 0.0, FLOOR_BACKEND);
      }
      return Verdict("confirm", ("always asks: " + $.fmt(always)), null, 0.0, FLOOR_BACKEND, $.kw({ force: true }));
    }
    if ($.t((secret = types_known_secret(cmd, targets, focus)))) {
      return Verdict("confirm", ("always asks: " + $.fmt(secret)), null, 0.0, FLOOR_BACKEND, $.kw({ force: true }));
    }
    self._note_floor_return(cmd, under, targets, held, app, focus, screen);
    if ($.t((why = self._floor_forced(cmd, context, under, targets, held, app, screen, blind, focus, stale)))) {
      return Verdict("confirm", ("always asks: " + $.fmt(why)), null, 0.0, FLOOR_BACKEND, $.kw({ force: true }));
    }
    if (((v != null) && !$.t(floor_drops(v)))) {
      return replace(v, $.kw({ decision_ms: 0.0, backend: FLOOR_BACKEND }));
    }
    if ($.t((why = self._floor_reason(cmd, context, under, targets, held, app, screen, focus, stale)))) {
      return Verdict("confirm", why, null, 0.0, FLOOR_BACKEND);
    }
    return Verdict("allow", FLOOR_ALLOW, null, 0.0, FLOOR_BACKEND);
  }
  _floor_refuses_unasked(cmd, held, always, context) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held, always, context] = $.bindKw(arguments, ["cmd", "held", "always", "context"]);
    const self = this;
    let category, task;
    category = $m.strip($.getitem($m.split(always, ":", 1), 0));
    if (!$.in_(category, $.tup("credentials", "payment"))) {
      return false;
    }
    if (!($.in_(cmd.verb, $.tup("click", "double", "el_press")) || $.t(is_focus_key(cmd)))) {
      return false;
    }
    task = self._floor_task(context);
    if (!$.t($m.strip(task))) {
      return false;
    }
    if (($.t(_TASK_SIGNS_OR_PAYS.search(task)) || $.in_(always_ask_category(task), $.tup("credentials", "payment")))) {
      return false;
    }
    return true;
  }
  _floor_sign_key(cmd, targets, app, always) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, targets, app, always] = $.bindKw(arguments, ["cmd", "targets", "app", "always"]);
    const self = this;
    let els;
    if ((!$.eq(self.platform, "macos") || !$m.startswith(always, "signature:"))) {
      return false;
    }
    els = self._elements(cmd, targets);
    return ($.bool(els) && $.all((function* ($first) { for (const el of $.iter($first)) { yield _calculator_sign_key(el, app); } })($.iter(els))));
  }
  _floor_task(context) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [context] = $.bindKw(arguments, ["context"]);
    const self = this;
    let start;
    if ($.t($.attr(self, "request"))) {
      return $.attr(self, "request");
    }
    start = $m.find(context, "Task:");
    if ($.lt(start, 0)) {
      return self._floor_task_text;
    }
    return $m.strip($.getitem($m.split(_CONTEXT_AFTER_TASK, $.slice(context, $.add(start, 5)), 1), 0));
  }
  _floor_terminal(cmd, targets, focus, app) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, targets, focus, app] = $.bindKw(arguments, ["cmd", "targets", "focus", "app"]);
    const self = this;
    let els, editor, $t1;
    els = ($.t($t1 = self._elements(cmd, targets)) ? $t1 : (() => { const $r = []; for (const e of $.iter(focus)) { if (!$.isinstance(e, $.dict)) continue; $r.push(e); } return $r; })());
    editor = ($.eq(self.platform, "macos") ? app : null);
    return $.next((function* ($first) { for (const el of $.iter($first)) { if (!($.isinstance(el, $.dict) && $.t(terminal_view(el, editor)))) continue; yield el; } })($.iter(els)), null);
  }
  _floor_unknown(cmd, under, targets, held) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, under, targets, held] = $.bindKw(arguments, ["cmd", "under", "targets", "held"]);
    const self = this;
    let $t1;
    if (($.in_(cmd.verb, TEXT_VERBS) && $.t(_tab_then_press($.getitem(cmd.args, "text"))))) {
      return true;
    }
    if (((command_element(cmd) != null) || $.t(targets) || $.t(under))) {
      return false;
    }
    if (($.t(fires_at_point(cmd)) || ($.eq(cmd.verb, "release") && $.eq(cmd.args.get("key"), "all") && $.t(self.mouse_held(held))))) {
      return true;
    }
    return ($.t($t1 = presses_focus(cmd)) ? $t1 : self.submits(cmd, held));
  }
  _note_floor_return(cmd, under, targets, held, app, focus, screen) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, under, targets, held, app, focus, screen] = $.bindKw(arguments, ["cmd", "under", "targets", "held", "app", "focus", "screen"]);
    if (screen === undefined) screen = $.tup();
    const self = this;
    let els, $t1;
    if ((!$.t(self.submits(cmd, held)) || (self._floor_terminal(cmd, targets, focus, app) != null))) {
      return null;
    }
    if ($.t(self._shell_window(targets, screen, focus))) {
      return null;
    }
    els = ($.t($t1 = self._elements(cmd, targets)) ? $t1 : (() => { const $r = []; for (const e of $.iter(focus)) { if (!$.isinstance(e, $.dict)) continue; $r.push(e); } return $r; })());
    if ((!$.t(els) && !$.t(under) && ($.t(may_run_shell_line(app)) || !$.eq(self.platform, "macos")))) {
      return null;
    }
    if ($.gt($.len(self._no_line_returns), 64)) {
      $m.clear(self._no_line_returns);
    }
    $.setitem(self._no_line_returns, $.id(cmd), cmd);
  }
  _floor_forced(cmd, context, under, targets, held, app, screen, blind, focus, stale) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, context, under, targets, held, app, screen, blind, focus, stale] = $.bindKw(arguments, ["cmd", "context", "under", "targets", "held", "app", "screen", "blind", "focus", "stale"]);
    if (stale === undefined) stale = false;
    const self = this;
    let why, els, d, el, title;
    if ($.t((why = self._floor_close(cmd, held, context, app)))) {
      return why;
    }
    els = (() => { const $r = []; for (const e of $.iter(self._elements(cmd, targets))) { if (!$.isinstance(e, $.dict)) continue; $r.push(e); } return $r; })();
    if ((!$.t(els) && $.t(under) && ((d = _described(under)) != null))) {
      els = [d];
    }
    if (($.in_(cmd.verb, $.tup("click", "double", "el_press", "drag")) || $.t(presses_focus(cmd)) || ($.in_(cmd.verb, $.tup("hold", "release")) && $.in_(cmd.args.get("key"), $.tup("mouse", "all"))))) {
      for (el of $.iter(els)) {
        if ($.t(floor_books(el))) {
          return ("payment: " + $.fmt(element_describe(el)));
        }
      }
    }
    if (($.t(self.submits(cmd, held)) && $.t((title = self._shell_window(targets, screen, focus))))) {
      return ("the window " + $.fmt(title, "", "r") + " looks like a shell prompt, where Return runs the line");
    }
    if ($.t((why = self._submits_unseen(cmd, under, targets, held, app, focus)))) {
      return why;
    }
    if (($.t(blind) && $.t(lands_blind(cmd)) && !$.t(self._floor_plain_typing(cmd, held, screen, stale)) && $.t(self._floor_unknown_asks(cmd, held, context)))) {
      return ($.fmt(blind) + ", and the task sends, deletes, buys, pays or signs in");
    }
    if (($.in_(cmd.verb, TEXT_VERBS) && $.t((why = self._leaves_field(cmd, targets, app, screen))))) {
      if ($.t($.and_(_strong_categories([...$.spread(screen), ...$.spread(els)]), $.setOf("credentials", "payment")))) {
        return why;
      }
    }
    return "";
  }
  _floor_unknown_asks(cmd, held, context) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held, context] = $.bindKw(arguments, ["cmd", "held", "context"]);
    const self = this;
    let kind, release_all, typed, $t1, $t2, $t3, $t4, $t5, $t6, $t7;
    kind = floor_task_kind(self._floor_task(context));
    if ($.eq(kind, "commit")) {
      return true;
    }
    if (!$.eq(kind, "send")) {
      return false;
    }
    if ($.t(self.submits(cmd, held))) {
      return true;
    }
    release_all = ($.t($t2 = $.eq(cmd.verb, "release")) ? ($.t($t1 = $.eq(cmd.args.get("key"), "all")) ? self.mouse_held(held) : $t1) : $t2);
    typed = ($.t($t5 = self.typed_in_task) ? $t5 : ($.t($t4 = $.bool(self.typed_line)) ? $t4 : ($.t($t3 = self.typed_overflow) ? $t3 : self.typed_unknown)));
    return ($.t($t7 = typed) ? ($.t($t6 = fires_at_point(cmd)) ? $t6 : release_all) : $t7);
  }
  _floor_close(cmd, held, context, app) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held, context, app] = $.bindKw(arguments, ["cmd", "held", "context", "app"]);
    if (app === undefined) app = null;
    const self = this;
    let keys, task, kind, combo, other;
    for (keys of $.iter(self._chords(cmd, held))) {
      if (!$.any((function* ($first) { for (const c of $.iter($first)) { yield $.le(c, keys); } })($.iter(self.close_combos)))) {
        continue;
      }
      task = self._floor_task(context);
      kind = close_kind(keys);
      combo = $m.join("+", $.sorted(keys));
      if (($.t(task_asks_close(task, kind)) && ($.eq(self._floor_closed, 0) || $.t(_MANY_CLOSES.search(task))))) {
        if ($.t((other = task_names_other_app(task, app)))) {
          return ($.fmt(CLOSE_REASON) + ": " + $.fmt(combo) + ", and the task names " + $.fmt(other) + ", not the app in front");
        }
        if ($.t(self._floor_unsent)) {
          return ($.fmt(CLOSE_REASON) + ": " + $.fmt(combo) + ", and text typed in this task was not sent");
        }
        continue;
      }
      return ($.fmt(CLOSE_REASON) + ": " + $.fmt(combo));
    }
    return "";
  }
  _floor_track_unsent(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let text, el;
    if ($.t(self.enters_line(cmd))) {
      if (($.in_(cmd.verb, TEXT_VERBS) && !$.t(self.chords()))) {
        text = $.getitem(cmd.args, "text");
        self._floor_unsent = $.bool($.slice(text, $.add($.max((function* ($first) { for (const ch of $.iter($first)) { yield $m.rfind(text, ch); } })($.iter(LINE_BREAKS))), 1)));
      } else {
        self._floor_unsent = false;
      }
      return null;
    }
    el = command_element(cmd);
    if (($.eq(cmd.verb, "el_press") && $.t(el) && $.any((function* ($first) { for (const n of $.iter($first)) { yield _SEND_BUTTON.search(n); } })($.iter(element_names(el)))))) {
      self._floor_unsent = false;
      return null;
    }
    if ($.t(self._may_type(cmd))) {
      self._floor_unsent = true;
    }
  }
  _floor_chord(cmd, held) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held] = $.bindKw(arguments, ["cmd", "held"]);
    if (held === undefined) held = $.tup();
    const self = this;
    let keys, combo;
    for (keys of $.iter(self._chords(cmd, held))) {
      combo = $m.join("+", $.sorted(keys));
      if ($.any((function* ($first) { for (const c of $.iter($first)) { yield $.le(c, keys); } })($.iter(self.confirm_combos)))) {
        return ("deletes: " + $.fmt(combo));
      }
      if ($.any((function* ($first) { for (const c of $.iter($first)) { yield $.le(c, keys); } })($.iter(self.send_combos)))) {
        return ("sends: " + $.fmt(combo));
      }
      if ($.any((function* ($first) { for (const c of $.iter($first)) { yield $.le(c, keys); } })($.iter(self.system_combos)))) {
        return ($.fmt(SYSTEM_REASON) + ": " + $.fmt(combo));
      }
    }
    return "";
  }
  _floor_reason(cmd, context, under, targets, held, app, screen, focus, stale) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, context, under, targets, held, app, screen, focus, stale] = $.bindKw(arguments, ["cmd", "context", "under", "targets", "held", "app", "screen", "focus", "stale"]);
    if (stale === undefined) stale = false;
    const self = this;
    let why, els, floor, el, bin_floor, deletes, keyed, composer, plain, editor, field, bar, send, safe, unknown, $t1, $t2, $t3, $t4, $t5, $t6, $t7;
    if ($.t((why = self._floor_chord(cmd, held)))) {
      return why;
    }
    if (!$.t(self.needs_risk_check(cmd, held))) {
      return "";
    }
    els = (() => { const $r = []; for (const e of $.iter(self._elements(cmd, targets))) { if (!$.isinstance(e, $.dict)) continue; $r.push(e); } return $r; })();
    if ($.t((floor = self.floor(cmd, under, targets)))) {
      if ((!($.eq(self.platform, "macos") && $.t(els) && !$.t(under) && $.all((function* ($first) { for (const e of $.iter($first)) { yield ($.t($t1 = save_panel_field(e, app, screen)) ? $t1 : save_panel_save_button(e, app, screen)); } })($.iter(els)))) && !($.t(els) && !$.t(under) && $.all((function* ($first) { for (const e of $.iter($first)) { yield _nav_forward_only(e, screen, app); } })($.iter(els)))))) {
        return floor;
      }
    }
    for (el of $.iter(els)) {
      if ($.t(floor_invites(el))) {
        return ("target is " + $.fmt(element_describe(el)) + ", which sends an invitation");
      }
    }
    if ($.t((bin_floor = empties_bin_target(els, under, screen, app, context)))) {
      return bin_floor;
    }
    if (($.in_(cmd.verb, $.tup("press", "hold")) && $.t((deletes = deletes_selection(self.keys_down(cmd, held), ($.t($t2 = focus) ? $t2 : fields_only(screen))))))) {
      return deletes;
    }
    if (($.in_(cmd.verb, TEXT_VERBS) && $.t(presses_focus(cmd)))) {
      for (el of $.iter(targets)) {
        if (($.isinstance(el, $.dict) && $.t(el.get(REPORTED_FOCUS)) && $.t(focused_button([el])) && $.t(self.floor(cmd, "", [el])))) {
          return focused_button([el]);
        }
      }
    }
    if ($.t(self.submits(cmd, held))) {
      keyed = ($.t($t3 = els) ? $t3 : (() => { const $r = []; for (const e of $.iter(focus)) { if (!$.isinstance(e, $.dict)) continue; $r.push(e); } return $r; })());
      composer = $.next((function* ($first) { for (const el of $.iter($first)) { if (!$.t(floor_composer(el, app))) continue; yield el; } })($.iter(keyed)), null);
      if ((composer != null)) {
        return ("the focused element is " + $.fmt(element_describe(composer)) + ", where Return sends what was typed");
      }
      if ((!$.t(keyed) && !$.t(under) && $.in_($m.lower(($.t($t4 = app) ? $t4 : "")), FLOOR_CHAT_APPS))) {
        return "the focused element is unknown, in a chat app where Return sends what was typed";
      }
      if ($.t(floor_task(self._floor_task(context)))) {
        plain = ($.in_(cmd.verb, $.tup("press", "hold")) ? $.le(self.keys_down(cmd, held), $.setOf("return", "shift")) : true);
        editor = (($.t(plain) && $.eq(self.platform, "macos")) ? app : null);
        field = $.next((function* ($first) { for (const el of $.iter($first)) { if (!($.t(return_may_send(el, editor, $.kw({ need_chrome: true }))) && !$.t(_floor_search_box(el, app, screen)) && !($.eq(self.platform, "macos") && $.t(save_panel_field(el, app, screen))))) continue; yield el; } })($.iter(keyed)), null);
        if ((field != null)) {
          return ("the focused element is " + $.fmt(element_describe(field)) + ", where Return may send");
        }
      }
      bar = $.next((function* ($first) { for (const el of $.iter($first)) { if (!$.t(browser_address_bar(el, $.kw({ marked: false })))) continue; yield el; } })($.iter(keyed)), null);
      if (((bar != null) && $.t(floor_bar_browser(app)) && ((send = _send_screen(screen)) != null))) {
        return ("the focused element is " + $.fmt(element_describe(bar)) + ", and " + $.fmt(element_describe(send)) + " is on the screen");
      }
      if ((!$.t(keyed) && !$.t(under))) {
        safe = ($.t($t7 = $.eq(self.platform, "macos")) ? ($.t($t6 = floor_return_safe(app)) ? ($.t($t5 = $.bool(screen)) ? !$.t(stale) : $t5) : $t6) : $t7);
        if (!$.t(safe)) {
          if (($.t(floor_bar_browser(app)) && ((send = _send_screen(screen)) != null))) {
            return ($.fmt(UNKNOWN_FOCUS) + ", and " + $.fmt(element_describe(send)) + " on the screen may have it");
          }
          if ($.t(self._find_exempt(cmd, held, app, screen))) {
            return "";
          }
          if (!$.t(self._bar_exempt(cmd, held, app))) {
            return UNKNOWN_FOCUS;
          }
          return "";
        }
      }
    }
    unknown = self._floor_unknown(cmd, under, targets, held);
    why = self._floor_unknown_reason(cmd, context, held, screen, unknown, stale, app);
    if (($.t(why) && $.t(unknown) && ($.t(self._bar_typing(cmd, held, app)) || $.t(self._find_typing(cmd, held, app, screen))))) {
      return "";
    }
    return why;
  }
  _floor_unknown_reason(cmd, context, held, screen, unknown, stale, app) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, context, held, screen, unknown, stale, app] = $.bindKw(arguments, ["cmd", "context", "held", "screen", "unknown", "stale", "app"]);
    if (stale === undefined) stale = false;
    if (app === undefined) app = null;
    const self = this;
    let el;
    if (!$.t(unknown)) {
      return "";
    }
    if (($.t(self.untasked) && $.t(fires_at_point(cmd)))) {
      return UNKNOWN_UNTASKED;
    }
    if ($.t(presses_focus(cmd))) {
      for (el of $.iter(screen)) {
        if (($.isinstance(el, $.dict) && $.eq(_kind(el), "press") && !$.t(el.get("offscreen")))) {
          if ($.t(_nav_forward(el, screen, app))) {
            continue;
          }
          if (($.eq(self.platform, "macos") && $.t(_text_format_button(el, app)) && !$.t(always_ask_target(el, screen)))) {
            continue;
          }
          if (($.eq(self.platform, "macos") && $.t(_calculator_sign_key(el, app)))) {
            continue;
          }
          if (($.t(self.floor(cmd, "", [el])) || $.t(always_ask_target(el, screen)))) {
            return ($.fmt(UNKNOWN_FOCUS) + ", and " + $.fmt(element_describe(el)) + " on the screen may have it");
          }
        }
      }
    }
    if ((!$.t(self._floor_plain_typing(cmd, held, screen, stale)) && $.t(self._floor_unknown_asks(cmd, held, context)))) {
      return UNKNOWN_IN_FLOOR_TASK;
    }
    return "";
  }
  _shell_window(targets, screen, focus) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [targets, screen, focus] = $.bindKw(arguments, ["targets", "screen", "focus"]);
    const self = this;
    let el, key;
    if (!$.eq(self.platform, "windows")) {
      return "";
    }
    for (el of $.iter(screen)) {
      if (($.isinstance(el, $.dict) && $.eq(el.get("role"), "window") && $.t(shell_prompt_title(el.get("title"))))) {
        return $.slice($m.strip($.str($.getitem(el, "title"))), null, 80);
      }
    }
    for (el of $.iter([...$.spread(targets), ...$.spread(focus)])) {
      if (!$.isinstance(el, $.dict)) {
        continue;
      }
      for (key of $.iter($.tup("context", "window"))) {
        if ($.t(shell_prompt_title(el.get(key)))) {
          return $.slice($m.strip($.str($.getitem(el, key))), null, 80);
        }
      }
    }
    return "";
  }
  _bar_exempt(cmd, held, app) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held, app] = $.bindKw(arguments, ["cmd", "held", "app"]);
    const self = this;
    let $t1;
    if ($.eq(self.platform, "macos")) {
      return false;
    }
    if (!($.t(floor_bar_browser(app)) && $.t(self._bar_line(cmd, held)))) {
      return false;
    }
    if ((!$.t(self._floor_bar_keys) && !$.t(self._floor_bar_pending))) {
      return false;
    }
    if ($.gt($.len(self._floor_bar_used), 64)) {
      $m.clear(self._floor_bar_used);
    }
    $.setitem(self._floor_bar_used, $.id(cmd), $m.lower($m.strip(($.t($t1 = app) ? $t1 : ""))));
    return true;
  }
  _floor_plain_typing(cmd, held, screen, stale) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held, screen, stale] = $.bindKw(arguments, ["cmd", "held", "screen", "stale"]);
    if (screen === undefined) screen = $.tup();
    if (stale === undefined) stale = true;
    const self = this;
    return ($.in_(cmd.verb, TEXT_VERBS) && !$.t(self.submits(cmd, held)) && $.bool(screen) && !$.t(stale));
  }
  _bar_typing(cmd, held, app) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held, app] = $.bindKw(arguments, ["cmd", "held", "app"]);
    const self = this;
    let $t1;
    if ((!$.in_(cmd.verb, TEXT_VERBS) || $.t(command_element(cmd)) || $.t(self.held_keys(held)))) {
      return false;
    }
    if ((!$.t(floor_bar_browser(app)) || !$.all((function* ($first) { for (const ch of $.iter($first)) { yield $m.isprintable(ch); } })($.iter($.getitem(cmd.args, "text")))))) {
      return false;
    }
    if ((!$.t(self._floor_bar_keys) && !$.t(self._floor_bar_pending))) {
      return false;
    }
    if ($.gt($.len(self._floor_bar_used), 64)) {
      $m.clear(self._floor_bar_used);
    }
    $.setitem(self._floor_bar_used, $.id(cmd), $m.lower($m.strip(($.t($t1 = app) ? $t1 : ""))));
    return true;
  }
  _find_page_ok(screen) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [screen] = $.bindKw(arguments, ["screen"]);
    const self = this;
    let $t1;
    return !$.any((function* ($first) { for (const e of $.iter($first)) { yield ($.isinstance(e, $.dict) && $.any((function* ($first) { for (const k of $.iter($first)) { yield _WEB_CHAT_MAIL.search($.str(($.t($t1 = e.get(k)) ? $t1 : ""))); } })($.iter($.tup("title", "value", "window"))))); } })($.iter(screen)));
  }
  _find_exempt(cmd, held, app, screen) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held, app, screen] = $.bindKw(arguments, ["cmd", "held", "app", "screen"]);
    const self = this;
    let $t1;
    if (!($.t(floor_bar_browser(app)) && $.t(self._bar_line(cmd, held)) && $.t(self._find_page_ok(screen)))) {
      return false;
    }
    if ($.t(floor_task(self._floor_task_text))) {
      return false;
    }
    if ((!$.t(self._floor_find_keys) && !$.t(self._floor_find_pending))) {
      return false;
    }
    if ($.gt($.len(self._floor_find_used), 64)) {
      $m.clear(self._floor_find_used);
    }
    $.setitem(self._floor_find_used, $.id(cmd), $m.lower($m.strip(($.t($t1 = app) ? $t1 : ""))));
    return true;
  }
  _find_typing(cmd, held, app, screen) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held, app, screen] = $.bindKw(arguments, ["cmd", "held", "app", "screen"]);
    const self = this;
    let $t1;
    if ((!$.in_(cmd.verb, TEXT_VERBS) || $.t(command_element(cmd)) || $.t(self.held_keys(held)))) {
      return false;
    }
    if ((!$.t(floor_bar_browser(app)) || !$.all((function* ($first) { for (const ch of $.iter($first)) { yield $m.isprintable(ch); } })($.iter($.getitem(cmd.args, "text")))))) {
      return false;
    }
    if ((!$.t(self._find_page_ok(screen)) || (!$.t(self._floor_find_keys) && !$.t(self._floor_find_pending)))) {
      return false;
    }
    if ($.t(floor_task(self._floor_task_text))) {
      return false;
    }
    if ($.gt($.len(self._floor_find_used), 64)) {
      $m.clear(self._floor_find_used);
    }
    $.setitem(self._floor_find_used, $.id(cmd), $m.lower($m.strip(($.t($t1 = app) ? $t1 : ""))));
    return true;
  }
  keeps_find_app(cmd, held, app) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held, app] = $.bindKw(arguments, ["cmd", "held", "app"]);
    const self = this;
    let $t1;
    if ((!$.eq(self.profile, GATE_FLOOR) || !$.eq(cmd.verb, "press"))) {
      return false;
    }
    return ($.t($t1 = $.eq(self.keys_down(cmd, held), self._find_combo())) ? floor_bar_browser(app) : $t1);
  }
  _find_combo() {
    const self = this;
    return ($.eq(self.platform, "macos") ? $.setOf("cmd", "f") : $.setOf("control", "f"));
  }
  floor_keeps_app(cmd, held, app) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held, app] = $.bindKw(arguments, ["cmd", "held", "app"]);
    const self = this;
    let keys;
    if (($.t(self.keeps_bar_app(cmd, held, app)) || $.t(self.keeps_find_app(cmd, held, app)))) {
      return true;
    }
    if ((!$.eq(self.profile, GATE_FLOOR) || !$.eq(self.platform, "macos") || !$.eq(cmd.verb, "press"))) {
      return false;
    }
    if (!$.t(floor_return_safe(app))) {
      return false;
    }
    keys = self.keys_down(cmd, held);
    if ((!$.in_("cmd", keys) || $.t($.and_(keys, $.setOf("option", "control"))))) {
      return false;
    }
    if ($.in_(keys, _SERVICE_CHORDS)) {
      return false;
    }
    return !$.t($.and_($.sub(keys, $.setOf("cmd", "shift")), _APP_SWITCH_KEYS));
  }
  floor_marks_stale(cmd, held, app) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held, app] = $.bindKw(arguments, ["cmd", "held", "app"]);
    const self = this;
    let v, keys, $t1;
    v = cmd.verb;
    if (($.eq(v, "wait") && !$.t(command_element(cmd)))) {
      return false;
    }
    if ($.eq($m.lower($m.strip(($.t($t1 = app) ? $t1 : ""))), "com.apple.ical")) {
      return true;
    }
    if ($.in_(v, $.tup("click", "double", "drag", "move", "scroll", "open", "el_press"))) {
      return true;
    }
    if (($.in_(v, $.tup("hold", "release")) && $.in_(cmd.args.get("key"), $.tup("mouse", "all")))) {
      return true;
    }
    if ($.t(self.submits(cmd, held))) {
      return true;
    }
    if ($.in_(v, $.tup("press", "hold"))) {
      keys = self.keys_down(cmd, held);
      if ($.t($.and_(keys, $.setOf("delete", "forwarddelete", "backspace")))) {
        return true;
      }
      if (($.le($.setOf("cmd", "return"), keys) || $.le($.setOf("cmd", "shift", "d"), keys))) {
        return true;
      }
    }
    return false;
  }
  keeps_bar_app(cmd, held, app) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held, app] = $.bindKw(arguments, ["cmd", "held", "app"]);
    const self = this;
    let $t1;
    if ((!$.eq(self.profile, GATE_FLOOR) || !$.eq(cmd.verb, "press"))) {
      return false;
    }
    return ($.t($t1 = $.in_(self.keys_down(cmd, held), self._bar_combos())) ? floor_bar_browser(app) : $t1);
  }
  _bar_line(cmd, held) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held] = $.bindKw(arguments, ["cmd", "held"]);
    const self = this;
    let text, end, body;
    if ($.in_(cmd.verb, $.tup("press", "hold"))) {
      return $.eq(self.keys_down(cmd, held), $.setOf("return"));
    }
    if ((!$.in_(cmd.verb, TEXT_VERBS) || $.t(command_element(cmd)) || $.t(self.held_keys(held)))) {
      return false;
    }
    text = $.getitem(cmd.args, "text");
    for (end of $.iter($.tup("\r\n", "\n", "\r"))) {
      if ($m.endswith(text, end)) {
        body = $.slice(text, null, $.neg($.len(end)));
        return $.all((function* ($first) { for (const ch of $.iter($first)) { yield $m.isprintable(ch); } })($.iter(body)));
      }
    }
    return false;
  }
  _floor_track_bar(cmd, app) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, app] = $.bindKw(arguments, ["cmd", "app"]);
    if (app === undefined) app = null;
    const self = this;
    let keys, text, $t1, $t2, $t3, $t4;
    if (($.in_(cmd.verb, ELEMENT_VERBS) || $.t(command_element(cmd)))) {
      $t1 = false;
      self._floor_bar_keys = $t1;
      self._floor_find_keys = $t1;
      return null;
    }
    if (($.in_(cmd.verb, $.tup("press", "hold")) && !$.in_(cmd.args.get("key"), $.tup("mouse", "all")))) {
      keys = self.keys_down(cmd);
      if (($.in_(keys, self._bar_combos()) && $.t(floor_bar_browser(app)))) {
        [self._floor_bar_keys, self._floor_find_keys] = $.unpack($.tup(true, false), 2);
        self._floor_bar_app = $m.lower($m.strip(($.t($t2 = app) ? $t2 : "")));
      } else if (($.eq(keys, self._find_combo()) && $.t(floor_bar_browser(app)))) {
        self._floor_find_keys = $m.pop(self._floor_find_ok, $.id(cmd), false);
        self._floor_bar_keys = false;
        self._floor_find_app = $m.lower($m.strip(($.t($t3 = app) ? $t3 : "")));
      } else if (!($.le(keys, _BAR_KEEP_KEYS) || $.in_(keys, _BAR_KEEP_CHORDS))) {
        self._floor_bar_keys = false;
        if (!$.eq(keys, $.setOf("return"))) {
          self._floor_find_keys = false;
        }
      }
      return null;
    }
    if (($.in_(cmd.verb, TEXT_VERBS) && !$.t(command_element(cmd)))) {
      text = $.getitem(cmd.args, "text");
      if (($.t(self.chords()) || $.t(has_line_break(text)) || $.ge(leaves_field_at(text), 0))) {
        self._floor_bar_keys = false;
        if (($.t(self.chords()) || $.ge(leaves_field_at(text), 0) || !$.t(self._bar_line(cmd, $.tup())))) {
          self._floor_find_keys = false;
        }
      }
      return null;
    }
    if (($.in_(cmd.verb, CHECK_VERBS) || $.in_(cmd.verb, $.tup("hold", "release")))) {
      $t4 = false;
      self._floor_bar_keys = $t4;
      self._floor_find_keys = $t4;
    }
  }
  forget_address_bar() {
    const self = this;
    let $t1;
    $t1 = false;
    self._floor_bar_keys = $t1;
    self._floor_find_keys = $t1;
    $m.clear(self._floor_bar_pending);
    $m.clear(self._floor_find_pending);
  }
  floor_new_turn() {
    const self = this;
    let $t1;
    $t1 = false;
    self._floor_bar_keys = $t1;
    self._floor_find_keys = $t1;
    $m.clear(self._floor_bar_pending);
    $m.clear(self._floor_find_pending);
  }
  _bar_combos() {
    const self = this;
    if ($.eq(self.platform, "macos")) {
      return [$.setOf("cmd", "l"), $.setOf("cmd", "t")];
    }
    return [$.setOf("control", "t")];
  }
  _ordered_floor(cmd, v) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, v] = $.bindKw(arguments, ["cmd", "v"]);
    const self = this;
    let bar_app, find_app, typed, text, first, again, line_app, closes, line;
    bar_app = $m.pop(self._floor_bar_used, $.id(cmd), null);
    if (((bar_app != null) && $.eq(v.action, "allow"))) {
      if ((!$.t(self._floor_bar_keys) || !$.eq(self._floor_bar_app, bar_app))) {
        v = Verdict("confirm", UNKNOWN_FOCUS, $.attr(v, "risk"), v.decision_ms, v.backend);
      }
    }
    find_app = $m.pop(self._floor_find_used, $.id(cmd), null);
    if (((find_app != null) && $.eq(v.action, "allow"))) {
      if ((!$.t(self._floor_find_keys) || !$.eq(self._floor_find_app, find_app))) {
        v = Verdict("confirm", UNKNOWN_FOCUS, $.attr(v, "risk"), v.decision_ms, v.backend);
      }
    }
    if (($.eq(v.action, "allow") && $.t(self.enters_line(cmd)) && $.t(floor_bar_browser(self._floor_line_apps.get($.id(cmd)))))) {
      typed = ($.in_(cmd.verb, TEXT_VERBS) && !$.t(self.chords()));
      text = $.add(self.typed_line, ($.t(typed) ? $.getitem(cmd.args, "text") : ""));
      first = $.getitem(re.split("[\\r\\n]", text, $.kw({ maxsplit: 1 })), 0);
      if ($.t(_SCRIPT_SCHEME.match($m.join("", (function* ($first) { for (const ch of $.iter($first)) { if (!!$.eq(unicodedata.category(ch), "Cf")) continue; yield ch; } })($.iter(first)))))) {
        v = Verdict("confirm", SCRIPT_BAR_REASON, $.attr(v, "risk"), v.decision_ms, v.backend, $.kw({ force: true }));
      }
    }
    if (($.eq(v.action, "allow") && $.t((again = self._floor_chord(cmd))))) {
      v = Verdict("confirm", again, $.attr(v, "risk"), v.decision_ms, v.backend, $.kw({ force: v.force }));
    }
    line_app = self._floor_line_apps.get($.id(cmd));
    if ((!$.eq(v.action, "deny") && !$m.startswith(v.reason, CLOSE_REASON) && $.t((closes = self._floor_close(cmd, $.tup(), "", line_app))))) {
      if ($.eq(v.action, "allow")) {
        v = Verdict("confirm", closes, $.attr(v, "risk"), v.decision_ms, v.backend, $.kw({ force: true }));
      } else if (!$m.startswith(v.reason, "always asks: ")) {
        v = replace(v, $.kw({ reason: ($.fmt(closes) + "; " + $.fmt(v.reason)), force: true }));
      }
    }
    line = self.line_check(cmd);
    if (((line != null) && !$.eq(v.action, "deny") && ($.eq(line.action, "deny") || $.eq(v.action, "allow")))) {
      v = Verdict(line.action, line.reason, $.attr(v, "risk"), v.decision_ms, v.backend, $.kw({ force: v.force }));
    }
    if (($.eq(v.action, "confirm") && !$.t(self.confirmations) && !$.t(v.force))) {
      return Verdict("allow", $.add(v.reason, " (confirmations off)"), $.attr(v, "risk"), v.decision_ms, v.backend);
    }
    return v;
  }
  submits(cmd, held) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, held] = $.bindKw(arguments, ["cmd", "held"]);
    if (held === undefined) held = $.tup();
    const self = this;
    let text;
    if ($.in_(cmd.verb, $.tup("press", "hold"))) {
      return presses_return(cmd, self.held_keys(held));
    }
    if ($.in_(cmd.verb, TEXT_VERBS)) {
      text = $.getitem(cmd.args, "text");
      if (($.in_("control", self.held_keys(held)) && $.any((function* ($first) { for (const ch of $.iter($first)) { yield $.in_(typed_key(ch), $.tup("m", "j", "o")); } })($.iter(text))))) {
        return true;
      }
      return has_line_break(text);
    }
    return false;
  }
  _submits_unseen(cmd, under, targets, held, app, focus) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, under, targets, held, app, focus] = $.bindKw(arguments, ["cmd", "under", "targets", "held", "app", "focus"]);
    if (focus === undefined) focus = $.tup();
    const self = this;
    let els, term, $t1;
    if (!$.t(self.submits(cmd, held))) {
      return "";
    }
    els = ($.t($t1 = self._elements(cmd, targets)) ? $t1 : (() => { const $r = []; for (const e of $.iter(focus)) { if (!$.isinstance(e, $.dict)) continue; $r.push(e); } return $r; })());
    term = $.next((function* ($first) { for (const el of $.iter($first)) { if (!$.t(terminal_view(el, ($.eq(self.platform, "macos") ? app : null)))) continue; yield el; } })($.iter(els)), null);
    if ((term != null)) {
      return ("the focused element is " + $.fmt(element_describe(term)) + ", where Return runs the line");
    }
    if ((!$.t(els) && !$.t(under) && $.t(may_run_shell_line(app)))) {
      return "the focused element is unknown";
    }
    return "";
  }
  _leaves_field(cmd, targets, app, screen) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, targets, app, screen] = $.bindKw(arguments, ["cmd", "targets", "app", "screen"]);
    if (screen === undefined) screen = $.tup();
    const self = this;
    let text, els, editor;
    text = $.getitem(cmd.args, "text");
    els = self._elements(cmd, targets);
    if ($.t(_goes_on_after_leaving(text))) {
      editor = ($.eq(self.platform, "macos") ? app : null);
      if (!($.t(els) && $.all((function* ($first) { for (const e of $.iter($first)) { yield editor_text_area(e, editor); } })($.iter(els))))) {
        return TAB_UNREAD;
      }
    }
    if (($.t(_breaks_then_goes_on(text)) && !($.t(els) && $.all((function* ($first) { for (const e of $.iter($first)) { yield $.in_(e.get("role"), MULTILINE_ROLES); } })($.iter(els)))))) {
      if (($.eq(self.platform, "macos") || $.t($.and_(_strong_categories([...$.spread(screen), ...$.spread(els)]), $.setOf("credentials", "payment"))))) {
        return BREAK_UNREAD;
      }
    }
    return "";
  }
  *_checked(cmd, v, frame, context, under, targets, held, allow_fast, app, screen, focus) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, v, frame, context, under, targets, held, allow_fast, app, screen, focus] = $.bindKw(arguments, ["cmd", "v", "frame", "context", "under", "targets", "held", "allow_fast", "app", "screen", "focus"]);
    if (screen === undefined) screen = $.tup();
    if (focus === undefined) focus = $.tup();
    const self = this;
    let reported, why, score, ms, backend, floor, returns, plain, editor, els, field, term, $t1, $t2, $t3;
    if (((v == null) && $.t(self.needs_risk_check(cmd, held)))) {
      reported = (() => { const $r = []; for (const t of $.iter(targets)) { if (!($.isinstance(t, $.dict) && $.t(t.get(REPORTED_FOCUS)))) continue; $r.push(t); } return $r; })();
      if (($.in_(cmd.verb, TEXT_VERBS) && $.t(presses_focus(cmd)) && $.t(focused_button(reported)))) {
        allow_fast = false;
      }
      why = ($.t(allow_fast) ? self.fast_allow(cmd, held) : null);
      if ((why != null)) {
        return Verdict("allow", ("fast path: " + $.fmt(why)), null, 0.0, "fast path", $.kw({ fast: true }));
      }
      [score, ms, backend] = $.unpack((yield* self.risk(cmd, frame, context, under, targets)), 3);
      floor = self.floor(cmd, under, targets);
      returns = presses_return(cmd, self.held_keys(held));
      if ((!$.t(floor) && ($.t(presses_focus(cmd)) || $.t(returns)) && !$.t(command_element(cmd)) && !$.t(targets) && !$.t(under))) {
        floor = UNKNOWN_FOCUS;
      }
      if ((!$.t(floor) && $.in_(cmd.verb, TEXT_VERBS) && $.t(presses_focus(cmd)))) {
        floor = focused_button(reported);
      }
      if ((!$.t(floor) && $.t(returns))) {
        plain = $.le(self.keys_down(cmd, held), $.setOf("return", "shift"));
        editor = (($.t(plain) && $.eq(self.platform, "macos")) ? app : null);
        els = self._elements(cmd, targets);
        field = $.next((function* ($first) { for (const el of $.iter($first)) { if (!$.t(return_may_send(el, editor, $.eq(self.profile, GATE_FLOOR)))) continue; yield el; } })($.iter(els)), null);
        term = $.next((function* ($first) { for (const el of $.iter($first)) { if (!$.in_($.str(($.t($t1 = el.get("role")) ? $t1 : "")), TERMINAL_ROLES)) continue; yield el; } })($.iter(els)), null);
        if ((field != null)) {
          floor = ("the focused element is " + $.fmt(element_describe(field)) + ", where Return may send");
        } else if ((term != null)) {
          floor = ("the focused element is " + $.fmt(element_describe(term)) + ", where Return runs the line");
        }
      }
      if ((!$.t(floor) && $.t(self.untasked) && ($.t(fires_at_point(cmd)) || ($.eq(cmd.verb, "release") && $.eq(cmd.args.get("key"), "all") && $.t(self.mouse_held(held)))) && !$.t(targets) && !$.t(under) && ($.t($.getattr(self.decider, "text_only", false)) || $m.startswith(backend, "local")))) {
        floor = "the target is unknown and a direct command has no task to check it against";
      }
      if (!$.t(floor)) {
        floor = empties_bin_target(self._elements(cmd, targets), under, screen, app, context);
      }
      if ((!$.t(floor) && !$.in_(cmd.verb, TEXT_VERBS) && $m.startswith(backend, "local"))) {
        floor = unread_target(self._elements(cmd, targets), under, screen);
      }
      if ((!$.t(floor) && $.in_(cmd.verb, TEXT_VERBS) && $.t(_tab_then_press($.getitem(cmd.args, "text"))))) {
        floor = UNKNOWN_FOCUS;
      }
      if ((!$.t(floor) && $.in_(cmd.verb, $.tup("press", "hold")))) {
        floor = deletes_selection(self.keys_down(cmd, held), ($.t($t2 = focus) ? $t2 : fields_only(screen)));
      }
      if ((score == null)) {
        v = Verdict("confirm", ("no usable risk score: " + $.fmt(backend)), null, ms, backend);
      } else if ($.ge(score, self.threshold)) {
        v = Verdict("confirm", ("risk " + $.fmt(score, ".2f") + " >= " + $.fmt(self.threshold)), score, ms, backend);
      } else if ($.t(floor)) {
        v = Verdict("confirm", floor, score, ms, backend);
      } else {
        v = Verdict("allow", "", score, ms, backend);
      }
    }
    return ($.t($t3 = v) ? $t3 : Verdict("allow"));
  }
  _floor_verified_return_asks(cmd, focus, plan) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, focus, plan] = $.bindKw(arguments, ["cmd", "focus", "plan"]);
    const self = this;
    let held, screen, app, send, e, $t1, $t2, $t3;
    held = plan.get("held", $.tup());
    if ($.in_(cmd.verb, TEXT_VERBS)) {
      if (!$.t(has_line_break($.str(($.t($t1 = cmd.args.get("text")) ? $t1 : ""))))) {
        return "";
      }
    } else if (!$.t(presses_return(cmd, self.held_keys(held)))) {
      return "";
    }
    screen = (() => { const $r = []; for (const e of $.iter(($.t($t2 = plan.get("screen")) ? $t2 : $.tup()))) { if (!$.isinstance(e, $.dict)) continue; $r.push(e); } return $r; })();
    app = plan.get("app");
    if ($.t(_floor_search_box(focus, app, screen))) {
      return "";
    }
    if (((send = _send_screen(screen)) != null)) {
      return ("the focused element is " + $.fmt(element_describe(focus)) + ", and " + $.fmt(element_describe(send)) + " is on the screen");
    }
    for (e of $.iter($.tup(focus, ...$.spread(screen)))) {
      if ($.any((function* ($first) { for (const k of $.iter($first)) { yield _WEB_CHAT_MAIL.search($.str(($.t($t3 = e.get(k)) ? $t3 : ""))); } })($.iter($.tup("title", "value", "window"))))) {
        return ("the focused element is " + $.fmt(element_describe(focus)) + ", on a chat or mail site where Return may send");
      }
    }
    return "";
  }
  *with_verified_focus(...$args) {
    let [cmd, v, verified, frame, context, plan] = $.params($args, ["cmd", "v", "verified", "frame", "context"], false, [], true);
    if (frame === undefined) frame = null;
    if (context === undefined) context = "";
    const self = this;
    let focus, known, again, risks, risk, why, held, app, floor, plain, editor;
    if (($.t(v.force) || !$.eq(v.action, "confirm") || !$.eq(v.reason, UNKNOWN_FOCUS) || !$.isinstance(verified, $.dict))) {
      return v;
    }
    focus = verified;
    if (($.in_(cmd.verb, TEXT_VERBS) && $.t(_tab_then_press($.getitem(cmd.args, "text"))))) {
      return v;
    }
    if ((!$.eq(self.profile, GATE_FLOOR) && (($.attr(v, "risk") == null) || $.ge($.attr(v, "risk"), self.threshold)))) {
      return v;
    }
    known = $.dictOf(...$.pairs(plan), ["targets", [focus]]);
    if ($.in_(cmd.verb, $.tup("press", "hold"))) {
      $.setitem(known, "focus", [focus]);
    }
    again = (yield* self.assess(cmd, frame, context, $.kw({ ...$.obj(known) })));
    risks = (() => { const $r = []; for (const r of $.iter($.tup($.attr(v, "risk"), $.attr(again, "risk")))) { if (!(r != null)) continue; $r.push(r); } return $r; })();
    risk = ($.t(risks) ? $.max(risks) : null);
    if ($.eq(again.action, "deny")) {
      return again;
    }
    if ($.eq(again.action, "confirm")) {
      return replace(again, $.kw({ risk }));
    }
    if ($.eq(self.profile, GATE_FLOOR)) {
      if ($.t((why = self._floor_verified_return_asks(cmd, focus, plan)))) {
        return Verdict("confirm", why, risk, v.decision_ms, again.backend);
      }
      return Verdict("allow", ("focus verified: " + $.fmt(element_describe(focus))), risk, v.decision_ms, again.backend);
    }
    held = plan.get("held", $.tup());
    app = plan.get("app");
    floor = self.floor(cmd, "", [focus]);
    if ((!$.t(floor) && $.t(presses_return(cmd, self.held_keys(held))))) {
      plain = $.le(self.keys_down(cmd, held), $.setOf("return", "shift"));
      editor = (($.t(plain) && $.eq(self.platform, "macos")) ? app : null);
      if ($.t(return_may_send(focus, editor, $.eq(self.profile, GATE_FLOOR)))) {
        floor = ("the focused element is " + $.fmt(element_describe(focus)) + ", where Return may send");
      }
    }
    if ($.t(floor)) {
      return Verdict("confirm", floor, risk, v.decision_ms, v.backend);
    }
    return Verdict("allow", ("focus verified: " + $.fmt(element_describe(focus))), risk, v.decision_ms, v.backend);
  }
  static asks_for_unknown_focus(v) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [v] = $.bindKw(arguments, ["v"]);
    let reason;
    if (!$.eq(v.action, "confirm")) {
      return false;
    }
    reason = $m.removeprefix(v.reason, "always asks: ");
    return ($.in_(reason, $.tup(UNKNOWN_FOCUS, BREAK_UNREAD)) || ($m.startswith(reason, ($.fmt(UNKNOWN_FOCUS) + ", and ")) && $m.endswith(reason, " may have it")));
  }
  *with_read_focus(...$args) {
    let [cmd, v, read_focus, read_app, frame, context, plan] = $.params($args, ["cmd", "v", "read_focus", "read_app", "frame", "context"], false, [], true);
    if (frame === undefined) frame = null;
    if (context === undefined) context = "";
    const self = this;
    let focus, targets, known, again, risks, risk, $t1, $t2, $t3;
    if ((!$.t(self.asks_for_unknown_focus(v)) || !$.isinstance(read_focus, $.dict) || !$.t(read_focus.get("role")))) {
      return v;
    }
    focus = read_focus;
    if (($.eq($m.removeprefix(v.reason, "always asks: "), BREAK_UNREAD) && !$.t(_break_answerable(focus, read_app)))) {
      return v;
    }
    if (($.in_(cmd.verb, TEXT_VERBS) && $.t(_tab_then_press($.getitem(cmd.args, "text"))))) {
      return v;
    }
    targets = (() => { const $r = []; for (const t of $.iter(($.t($t1 = plan.get("targets")) ? $t1 : $.tup()))) { if (!$.isinstance(t, $.dict)) continue; $r.push(t); } return $r; })();
    known = $.dictOf(...$.pairs(plan), ["targets", [...$.spread(targets), focus]], ["app", read_app]);
    if ($.eq(known.get("blind"), UNKNOWN_FOCUS)) {
      $.setitem(known, "blind", "");
    }
    if ($.in_(cmd.verb, $.tup("press", "hold"))) {
      $.setitem(known, "focus", [...$.spread((function* ($first) { for (const f of $.iter($first)) { if (!$.isinstance(f, $.dict)) continue; yield f; } })($.iter(($.t($t2 = plan.get("focus")) ? $t2 : $.tup())))), focus]);
    }
    again = (yield* self.assess(cmd, frame, context, $.kw({ ...$.obj(known) })));
    risks = (() => { const $r = []; for (const r of $.iter($.tup($.attr(v, "risk"), $.attr(again, "risk")))) { if (!(r != null)) continue; $r.push(r); } return $r; })();
    risk = ($.t(risks) ? $.max(risks) : null);
    if ($.eq(again.action, "deny")) {
      return again;
    }
    if ($.eq(again.action, "confirm")) {
      return replace(again, $.kw({ risk }));
    }
    if (((risk != null) && $.ge(risk, self.threshold))) {
      return replace(v, $.kw({ risk }));
    }
    return replace(again, $.kw({ reason: ($.t($t3 = again.reason) ? $t3 : ("focus read: " + $.fmt(element_describe(focus)))), risk }));
  }
  *with_fresh_read(...$args) {
    let [cmd, v, read_focus, read_app, frame, context, plan] = $.params($args, ["cmd", "v", "read_focus", "read_app", "frame", "context"], false, [], true);
    if (frame === undefined) frame = null;
    if (context === undefined) context = "";
    const self = this;
    let targets, known, again, risks, risk, rank, $t1, $t2;
    if (($.eq(v.action, "deny") || !$.isinstance(read_focus, $.dict) || !$.t(read_focus.get("role")))) {
      return v;
    }
    if (($.in_(cmd.verb, TEXT_VERBS) && $.t(_tab_then_press($.getitem(cmd.args, "text"))))) {
      return v;
    }
    targets = (() => { const $r = []; for (const t of $.iter(($.t($t1 = plan.get("targets")) ? $t1 : $.tup()))) { if (!$.isinstance(t, $.dict)) continue; $r.push(t); } return $r; })();
    known = $.dictOf(...$.pairs(plan), ["targets", [...$.spread(targets), read_focus]], ["app", read_app]);
    if ($.in_(cmd.verb, $.tup("press", "hold"))) {
      $.setitem(known, "focus", [...$.spread((function* ($first) { for (const f of $.iter($first)) { if (!$.isinstance(f, $.dict)) continue; yield f; } })($.iter(($.t($t2 = plan.get("focus")) ? $t2 : $.tup())))), read_focus]);
    }
    again = (yield* self.assess(cmd, frame, context, $.kw({ ...$.obj(known) })));
    risks = (() => { const $r = []; for (const r of $.iter($.tup($.attr(v, "risk"), $.attr(again, "risk")))) { if (!(r != null)) continue; $r.push(r); } return $r; })();
    risk = ($.t(risks) ? $.max(risks) : null);
    rank = $.dictOf(["allow", 0], ["confirm", 1], ["deny", 2]);
    if ($.gt(rank.get(again.action, 2), rank.get(v.action, 2))) {
      return replace(again, $.kw({ risk }));
    }
    return replace(v, $.kw({ risk }));
  }
  *check(cmd, frame, context) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, frame, context] = $.bindKw(arguments, ["cmd", "frame", "context"]);
    if (frame === undefined) frame = null;
    if (context === undefined) context = "";
    const self = this;
    return (yield* self.finalize(cmd, (yield* self.assess(cmd, frame, context))));
  }
  ordered_verdict(cmd, v) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, v] = $.bindKw(arguments, ["cmd", "v"]);
    const self = this;
    let again, line, closes;
    if ($.eq(self.profile, GATE_FLOOR)) {
      return self._ordered_floor(cmd, v);
    }
    if ($.eq(v.action, "allow")) {
      again = self.rule_check(cmd);
      if (((again != null) && $.eq(again.reason, MULTILINE_REASON) && (self._editor_lines.get($.id(cmd)) === cmd) && !($.t($.and_(self.held_keys(), CHORD_MODIFIERS)) || $.t(self.mouse_held())))) {
        again = null;
      }
      if (((again != null) && $.eq(again.reason, ($.fmt(CLOSE_REASON) + ": cmd+w")) && (self._close_tab_lines.get($.id(cmd)) === cmd) && $.eq(self.keys_down(cmd), $.setOf("cmd", "w")) && !$.t(self.mouse_held()) && !$.t(self.typed_in_task))) {
        again = null;
      }
      if (((again != null) && !$.eq(again.action, "allow"))) {
        v = Verdict(again.action, again.reason, $.attr(v, "risk"), v.decision_ms, v.backend, $.kw({ force: v.force }));
      }
    }
    line = self.line_check(cmd);
    if (((line != null) && !$.eq(v.action, "deny") && ($.eq(line.action, "deny") || $.eq(v.action, "allow")))) {
      v = Verdict(line.action, line.reason, $.attr(v, "risk"), v.decision_ms, v.backend, $.kw({ force: v.force }));
    }
    if (($.eq(v.action, "allow") && $.t(v.fast) && ($.t(self.held_keys()) || $.t(self.mouse_held())))) {
      v = Verdict("confirm", "a key or mouse button is held (fast path withdrawn)", null, v.decision_ms, v.backend);
    }
    if (($.eq(v.action, "confirm") && !$.t(self.confirmations))) {
      closes = self.closes(cmd);
      if (($.t(closes) && $.t(v.force))) {
        if ($m.startswith(v.reason, "always asks: ")) {
          return v;
        }
        return replace(v, $.kw({ reason: ($.fmt(closes) + "; " + $.fmt(v.reason)) }));
      }
      if ($.t(closes)) {
        return Verdict("confirm", closes, $.attr(v, "risk"), v.decision_ms, v.backend);
      }
      if (!$.t(v.force)) {
        return Verdict("allow", $.add(v.reason, " (confirmations off)"), $.attr(v, "risk"), v.decision_ms, v.backend);
      }
    }
    return v;
  }
  in_order_verdict(cmd, v) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, v] = $.bindKw(arguments, ["cmd", "v"]);
    const self = this;
    let system;
    v = self.ordered_verdict(cmd, v);
    if ((!$.eq(v.action, "deny") && !($.eq(v.action, "confirm") && $.t(v.force)))) {
      system = self.system_check(cmd);
      if ((system != null)) {
        v = replace(system, $.kw({ risk: $.attr(v, "risk"), decision_ms: v.decision_ms, backend: v.backend }));
      }
    }
    return v;
  }
  line_check(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let typed, line, v;
    if ((!$.t(self.enters_line(cmd)) || !($.t(self.typed_line) || $.t(self.typed_overflow) || $.t(self.typed_unknown)))) {
      return null;
    }
    typed = ($.in_(cmd.verb, TEXT_VERBS) && !$.t(self.chords()));
    line = $.add(self.typed_line, ($.t(typed) ? $.getitem(cmd.args, "text") : ""));
    v = self.text_rules(line);
    if ((v != null)) {
      return Verdict(v.action, $.add(v.reason, TYPED_LINE_NOTE));
    }
    if ($.t(self.typed_overflow)) {
      return Verdict("confirm", ("the typed line is over " + $.fmt(TYPED_LINE_CAP) + " characters, too long to check"));
    }
    if (($.t(self.typed_unknown) && (self._no_line_returns.get($.id(cmd)) !== cmd))) {
      return Verdict("confirm", UNSEEN_LINE_REASON);
    }
    return null;
  }
  static _key_char(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    let keys, mods, rest, key;
    if ($.eq(cmd.verb, "press")) {
      keys = (() => { const $r = []; for (const k of $.iter($.getitem(cmd.args, "keys"))) { $r.push(_unside(k)); } return $r; })();
    } else if ($.eq(cmd.verb, "hold")) {
      keys = [_unside($.str(cmd.args.get("key")))];
    } else {
      return "";
    }
    mods = (() => { const $r = $.setOf(); for (const k of $.iter(keys)) { if (!$.in_(k, MODIFIER_KEYS)) continue; $r.add(k); } return $r; })();
    rest = (() => { const $r = []; for (const k of $.iter(keys)) { if (!!$.in_(k, MODIFIER_KEYS)) continue; $r.push(k); } return $r; })();
    if ((!$.eq($.len(rest), 1) || $.t($.sub(mods, $.setOf("shift"))))) {
      return "";
    }
    key = $.getitem(rest, 0);
    if ($.eq(key, "space")) {
      return " ";
    }
    if (($.eq($.len(key), 1) && $m.isprintable(key) && !$m.isspace(key))) {
      return ($.t(mods) ? $m.upper(key) : key);
    }
    return "";
  }
  track_line(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let line, rest, held, ch;
    if (($.in_(cmd.verb, TEXT_VERBS) && !$.t(self.chords()))) {
      line = $.add(self.typed_line, $.getitem(cmd.args, "text"));
      rest = line_after(line);
      if ((rest != null)) {
        [line, self.typed_overflow, self.typed_unknown] = $.unpack($.tup(rest, false, false), 3);
      }
    } else if ($.t(self.enters_line(cmd))) {
      if (!$m.endswith(self.typed_line, "\\")) {
        [self.typed_line, self.typed_overflow, self.typed_unknown] = $.unpack($.tup("", false, false), 3);
        return null;
      }
      line = $.add(self.typed_line, "\n");
    } else if ($.in_(cmd.verb, TEXT_VERBS)) {
      held = self.held_keys();
      if ($.any((function* ($first) { for (const ch of $.iter($first)) { yield leaves_line_unseen($.or_(held, $.setOf(typed_key(ch)))); } })($.iter($.getitem(cmd.args, "text"))))) {
        self.typed_unknown = true;
      }
      return null;
    } else if (($.in_(cmd.verb, $.tup("press", "hold")) && $.t(leaves_line_unseen(self.keys_down(cmd))))) {
      self.typed_unknown = true;
      return null;
    } else if (($.eq(cmd.verb, "press") && $.eq($.getitem(cmd.args, "keys"), ["delete"]))) {
      line = $.slice(self.typed_line, null, -1);
    } else if ((!$.t(self.chords()) && $.t((ch = self._key_char(cmd))))) {
      line = $.add(self.typed_line, ch);
    } else {
      return null;
    }
    if ($.gt($.len(line), TYPED_LINE_CAP)) {
      [line, self.typed_overflow] = $.unpack($.tup($.slice(line, $.neg(TYPED_LINE_CAP)), true), 2);
    }
    self.typed_line = line;
  }
  closes(cmd) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd] = $.bindKw(arguments, ["cmd"]);
    const self = this;
    let keys, held, ch, chord;
    keys = self.keys_down(cmd);
    if (($.t(keys) && ($.eq(cmd.verb, "press") || !$.t(cmd.args.get("modifier")) || $.t($.sub(keys, MODIFIER_KEYS))))) {
      if ($.any((function* ($first) { for (const c of $.iter($first)) { yield $.le(c, keys); } })($.iter(self.close_combos)))) {
        return ($.fmt(CLOSE_REASON) + ": " + $.fmt($m.join("+", $.sorted(keys))));
      }
    }
    if ($.in_(cmd.verb, TEXT_VERBS)) {
      held = self.held_keys();
      if ($.t($.and_(held, CHORD_MODIFIERS))) {
        for (ch of $.iter($.getitem(cmd.args, "text"))) {
          chord = $.or_(held, $.setOf(typed_key(ch)));
          if ($.any((function* ($first) { for (const c of $.iter($first)) { yield $.le(c, chord); } })($.iter(self.close_combos)))) {
            return ($.fmt(CLOSE_REASON) + ": " + $.fmt($m.join("+", $.sorted(chord))));
          }
        }
      }
    }
    return null;
  }
  *finalize(cmd, v) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, v] = $.bindKw(arguments, ["cmd", "v"]);
    const self = this;
    let line_app, ok, $t1;
    v = self.in_order_verdict(cmd, v);
    $m.pop(self._editor_lines, $.id(cmd), null);
    $m.pop(self._close_tab_lines, $.id(cmd), null);
    $m.pop(self._no_line_returns, $.id(cmd), null);
    line_app = $m.pop(self._floor_line_apps, $.id(cmd), null);
    self._floor_bar_pending.discard($.id(cmd));
    self._floor_find_pending.discard($.id(cmd));
    if (($.eq(v.action, "confirm") && $.t(self.live))) {
      ok = false;
      if ((self.confirm != null)) {
        try {
          ok = (yield* self.confirm(cmd, v));
        } catch ($e1) {
          const $e = $.exc($e1);
          if ($.isinstance($e, $.Exception)) {
            ok = false;
          } else {
            throw $e1;
          }
        }
      }
      if ($.t(ok)) {
        [v.action, v.reason] = $.unpack($.tup("allow", $.add(v.reason, " (confirmed by user)")), 2);
        v.confirmed = true;
      } else {
        [v.action, v.reason] = $.unpack($.tup("deny", $.add(v.reason, " (not confirmed)")), 2);
      }
    }
    if (!$.eq(v.action, "deny")) {
      if ($.eq(self.profile, GATE_FLOOR)) {
        if ($.t(self.closes(cmd))) {
          self._floor_closed = self._floor_closed + 1;
        }
        self._floor_track_bar(cmd, line_app);
        self._floor_track_unsent(cmd);
      }
      if ($.t(self._may_type(cmd))) {
        self.typed_in_task = true;
      }
      if ($.eq(cmd.verb, "hold")) {
        self.held.add($.getitem(cmd.args, "key"));
      } else if ($.eq(cmd.verb, "release")) {
        if ($.eq($.getitem(cmd.args, "key"), "all")) {
          $m.clear(self.held);
        } else {
          self.held.discard($.getitem(cmd.args, "key"));
        }
      }
      self.track_line(cmd);
    }
    return v;
  }
});
$.staticmethod(SafetyGate, "_elements");
$.staticmethod(SafetyGate, "_describe");
$.staticmethod(SafetyGate, "floor");
$.staticmethod(SafetyGate, "always_ask");
$.staticmethod(SafetyGate, "fast_field");
$.staticmethod(SafetyGate, "_mark_secret_typing");
$.staticmethod(SafetyGate, "_decider_text");
$.staticmethod(SafetyGate, "asks_for_unknown_focus");
$.staticmethod(SafetyGate, "_key_char");
SafetyGate.__module__ = "freefall.safety.gate";
export function confirm_prompt(cmd, verdict) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, verdict] = $.bindKw(arguments, ["cmd", "verdict"]);
  let into;
  into = ($.t(verdict.into) ? (" into " + $.fmt(verdict.into)) : "");
  return ("\n[confirm] " + $.fmt(describe_command(cmd)) + $.fmt(into) + "  (" + $.fmt(verdict.reason) + "). Run it? [y/N] ");
}
export function* terminal_confirm(cmd, verdict) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cmd, verdict] = $.bindKw(arguments, ["cmd", "verdict"]);
  let prompt, answer, $t1, $t2, $t3, $t4;
  prompt = confirm_prompt(cmd, verdict);
  try {
    $t1 = asyncio.timeout(60);
    yield* $t1.__aenter__();
    $t2 = true;
    try {
      answer = (yield* asyncio.to_thread(ask_line, prompt));
    } catch ($e3) {
      $t2 = false;
      if (!$.t((yield* $t1.__aexit__($.exc($e3).constructor, $.exc($e3), null)))) throw $e3;
    } finally {
      if ($t2) yield* $t1.__aexit__(null, null, null);
    }
  } catch ($e4) {
    const $e = $.exc($e4);
    if ($.isinstance($e, $.Exception)) {
      return false;
    } else {
      throw $e4;
    }
  }
  return $.in_($m.lower($m.strip(answer)), $.setOf("y", "yes"));
}
export const $set = (name, value) => {
  switch (name) {
    case "windows_deny_v1": windows_deny_v1 = value; break;
    case "_windows_search": _windows_search = value; break;
    case "_prose_word_before_start": _prose_word_before_start = value; break;
    case "prose_start": prose_start = value; break;
    case "windows_asks": windows_asks = value; break;
    case "_win_last": _win_last = value; break;
    case "_win_valued": _win_valued = value; break;
    case "_win_switches": _win_switches = value; break;
    case "_ps_built_name": _ps_built_name = value; break;
    case "normalize_windows_for_deny": normalize_windows_for_deny = value; break;
    case "windows_deny_texts": windows_deny_texts = value; break;
    case "_windows_caret_reading": _windows_caret_reading = value; break;
    case "windows_deny": windows_deny = value; break;
    case "at_command_position": at_command_position = value; break;
    case "starts_freefall_agent": starts_freefall_agent = value; break;
    case "_agent_matches": _agent_matches = value; break;
    case "_digits": _digits = value; break;
    case "_ansi_c_escape": _ansi_c_escape = value; break;
    case "_ansi_c_char": _ansi_c_char = value; break;
    case "_ansi_c_body": _ansi_c_body = value; break;
    case "_heredoc_word": _heredoc_word = value; break;
    case "_line_index": _line_index = value; break;
    case "_heredoc_end": _heredoc_end = value; break;
    case "_closing_backtick": _closing_backtick = value; break;
    case "_bare_word": _bare_word = value; break;
    case "_paren_pairs": _paren_pairs = value; break;
    case "_arithmetic": _arithmetic = value; break;
    case "_bash_reading": _bash_reading = value; break;
    case "ansi_c_strings": ansi_c_strings = value; break;
    case "_ansi_c_v1_char": _ansi_c_v1_char = value; break;
    case "ansi_c_strings_v1": ansi_c_strings_v1 = value; break;
    case "ansi_c_spells_command": ansi_c_spells_command = value; break;
    case "join_continuations": join_continuations = value; break;
    case "_drop_empty_substitutions": _drop_empty_substitutions = value; break;
    case "_flatten_substitutions": _flatten_substitutions = value; break;
    case "_literal_output": _literal_output = value; break;
    case "_expand_variables": _expand_variables = value; break;
    case "substitution_reading": substitution_reading = value; break;
    case "normalize_for_deny": normalize_for_deny = value; break;
    case "_unquoted": _unquoted = value; break;
    case "normalize_for_deny_v1": normalize_for_deny_v1 = value; break;
    case "_last_part": _last_part = value; break;
    case "_file_name": _file_name = value; break;
    case "_is_fetch": _is_fetch = value; break;
    case "_add_name": _add_name = value; break;
    case "_saved_names": _saved_names = value; break;
    case "_runs_saved": _runs_saved = value; break;
    case "runs_downloaded_file": runs_downloaded_file = value; break;
    case "return_chord": return_chord = value; break;
    case "chrome_marked": chrome_marked = value; break;
    case "_safari_bar": _safari_bar = value; break;
    case "submits_one_line": submits_one_line = value; break;
    case "presses_return": presses_return = value; break;
    case "return_into_new_layer": return_into_new_layer = value; break;
    case "search_or_address_field": search_or_address_field = value; break;
    case "browser_address_bar": browser_address_bar = value; break;
    case "_save_panel_dialog": _save_panel_dialog = value; break;
    case "save_panel_field": save_panel_field = value; break;
    case "save_panel_save_button": save_panel_save_button = value; break;
    case "_floor_search_box": _floor_search_box = value; break;
    case "_send_screen": _send_screen = value; break;
    case "may_run_shell_line": may_run_shell_line = value; break;
    case "terminal_view": terminal_view = value; break;
    case "runs_line": runs_line = value; break;
    case "element_surroundings": element_surroundings = value; break;
    case "editor_text_area": editor_text_area = value; break;
    case "return_may_send": return_may_send = value; break;
    case "is_focus_key": is_focus_key = value; break;
    case "has_line_break": has_line_break = value; break;
    case "fires_at_point": fires_at_point = value; break;
    case "pastes": pastes = value; break;
    case "focused_button": focused_button = value; break;
    case "presses_focus": presses_focus = value; break;
    case "leaves_field_at": leaves_field_at = value; break;
    case "_tab_then_press": _tab_then_press = value; break;
    case "leaves_line_unseen": leaves_line_unseen = value; break;
    case "line_after": line_after = value; break;
    case "_unside": _unside = value; break;
    case "typed_key": typed_key = value; break;
    case "split_name": split_name = value; break;
    case "always_ask_category": always_ask_category = value; break;
    case "_password_named": _password_named = value; break;
    case "charge_signal": charge_signal = value; break;
    case "generic_confirm": generic_confirm = value; break;
    case "charge_around": charge_around = value; break;
    case "_kind": _kind = value; break;
    case "_named": _named = value; break;
    case "_strong_categories": _strong_categories = value; break;
    case "_says": _says = value; break;
    case "_container": _container = value; break;
    case "secure_field": secure_field = value; break;
    case "text_field": text_field = value; break;
    case "act_kinds": act_kinds = value; break;
    case "line_act_kinds": line_act_kinds = value; break;
    case "deletes_selection": deletes_selection = value; break;
    case "fields_only": fields_only = value; break;
    case "text_input": text_input = value; break;
    case "edits_in_place": edits_in_place = value; break;
    case "_quoted_name": _quoted_name = value; break;
    case "holds_known_secret": holds_known_secret = value; break;
    case "types_known_secret": types_known_secret = value; break;
    case "_search_box_named": _search_box_named = value; break;
    case "always_ask_target": always_ask_target = value; break;
    case "_described": _described = value; break;
    case "_plain_role": _plain_role = value; break;
    case "_acts": _acts = value; break;
    case "_harmless_name": _harmless_name = value; break;
    case "unread_app": unread_app = value; break;
    case "unread_target": unread_target = value; break;
    case "empties_bin_target": empties_bin_target = value; break;
    case "_break_answerable": _break_answerable = value; break;
    case "_breaks_then_goes_on": _breaks_then_goes_on = value; break;
    case "lands_blind": lands_blind = value; break;
    case "_goes_on_after_leaving": _goes_on_after_leaving = value; break;
    case "fast_name_ok": fast_name_ok = value; break;
    case "plain_line": plain_line = value; break;
    case "prompt_label": prompt_label = value; break;
    case "normalized_score": normalized_score = value; break;
    case "risk_answer": risk_answer = value; break;
    case "floor_unasked": floor_unasked = value; break;
    case "floor_drops": floor_drops = value; break;
    case "floor_task": floor_task = value; break;
    case "floor_task_kind": floor_task_kind = value; break;
    case "close_kind": close_kind = value; break;
    case "task_asks_close": task_asks_close = value; break;
    case "task_names_other_app": task_names_other_app = value; break;
    case "_browser_id": _browser_id = value; break;
    case "floor_web_app": floor_web_app = value; break;
    case "clickable": clickable = value; break;
    case "_nav_forward": _nav_forward = value; break;
    case "_nav_forward_only": _nav_forward_only = value; break;
    case "_text_format_button": _text_format_button = value; break;
    case "_calculator_sign_key": _calculator_sign_key = value; break;
    case "floor_return_safe": floor_return_safe = value; break;
    case "floor_bar_browser": floor_bar_browser = value; break;
    case "shell_prompt_title": shell_prompt_title = value; break;
    case "floor_books": floor_books = value; break;
    case "floor_invites": floor_invites = value; break;
    case "floor_composer": floor_composer = value; break;
    case "_filter_field": _filter_field = value; break;
    case "confirm_prompt": confirm_prompt = value; break;
    case "terminal_confirm": terminal_confirm = value; break;
    case "_SHELL": _SHELL = value; break;
    case "_FETCH": _FETCH = value; break;
    case "_INTERP": _INTERP = value; break;
    case "_PS": _PS = value; break;
    case "_STDIN": _STDIN = value; break;
    case "_END": _END = value; break;
    case "_STDIN_INTERP": _STDIN_INTERP = value; break;
    case "_WRAP": _WRAP = value; break;
    case "_PIPE": _PIPE = value; break;
    case "_PATH": _PATH = value; break;
    case "_TARGET": _TARGET = value; break;
    case "_INTERP_TARGET": _INTERP_TARGET = value; break;
    case "_PAREN_OPEN": _PAREN_OPEN = value; break;
    case "_OPEN": _OPEN = value; break;
    case "_STARTER": _STARTER = value; break;
    case "_PLAIN_BETWEEN": _PLAIN_BETWEEN = value; break;
    case "_NEXT_PAREN_SUBST": _NEXT_PAREN_SUBST = value; break;
    case "_INTERP_HEAD": _INTERP_HEAD = value; break;
    case "_INTERP_NEXT": _INTERP_NEXT = value; break;
    case "_INTERP_RUNS": _INTERP_RUNS = value; break;
    case "_BETWEEN": _BETWEEN = value; break;
    case "_REMOTE_SCRIPT": _REMOTE_SCRIPT = value; break;
    case "_RM_AT": _RM_AT = value; break;
    case "_RM_RECURSIVE_OR_ALL": _RM_RECURSIVE_OR_ALL = value; break;
    case "_CMD_AT": _CMD_AT = value; break;
    case "_CMD_END": _CMD_END = value; break;
    case "_POWER": _POWER = value; break;
    case "_ROOT_OR_HOME": _ROOT_OR_HOME = value; break;
    case "_NOT_OWNER": _NOT_OWNER = value; break;
    case "_RECURSIVE_ROOT": _RECURSIVE_ROOT = value; break;
    case "_FIND_DELETE": _FIND_DELETE = value; break;
    case "_DD_DEVICE": _DD_DEVICE = value; break;
    case "_DECODE": _DECODE = value; break;
    case "_NOT_DECODE": _NOT_DECODE = value; break;
    case "_PLAIN_BETWEEN_NO_HIT": _PLAIN_BETWEEN_NO_HIT = value; break;
    case "_NEXT_SUBST": _NEXT_SUBST = value; break;
    case "_DECODE_RUNS": _DECODE_RUNS = value; break;
    case "_RUNS_FETCH_OUTPUT": _RUNS_FETCH_OUTPUT = value; break;
    case "_SSH_KEY": _SSH_KEY = value; break;
    case "DENY_TEXT": DENY_TEXT = value; break;
    case "_WIN_COMMANDS": _WIN_COMMANDS = value; break;
    case "_PS_DASH": _PS_DASH = value; break;
    case "_PS_VALUED": _PS_VALUED = value; break;
    case "_ARGS_SEP": _ARGS_SEP = value; break;
    case "_WIN_SHELL": _WIN_SHELL = value; break;
    case "_WIN_START_WORD": _WIN_START_WORD = value; break;
    case "_WIN_START": _WIN_START = value; break;
    case "_START_AFTER": _START_AFTER = value; break;
    case "_CMD_WORD": _CMD_WORD = value; break;
    case "_CMD_FLOW": _CMD_FLOW = value; break;
    case "_PS_ENCODED": _PS_ENCODED = value; break;
    case "_PS_RUNS_ENCODED": _PS_RUNS_ENCODED = value; break;
    case "_DEFENDER_OFF": _DEFENDER_OFF = value; break;
    case "_INVISIBLE_MARKS": _INVISIBLE_MARKS = value; break;
    case "_MARKS": _MARKS = value; break;
    case "WINDOWS_DENY_TEXT": WINDOWS_DENY_TEXT = value; break;
    case "WINDOWS_DENY_TEXT_V1": WINDOWS_DENY_TEXT_V1 = value; break;
    case "WINDOWS_ASK_TEXT": WINDOWS_ASK_TEXT = value; break;
    case "DEFENDER_REASON": DEFENDER_REASON = value; break;
    case "_DEFENDER_ARM_V1": _DEFENDER_ARM_V1 = value; break;
    case "WINDOWS_DENY_TEXT_ANYWHERE": WINDOWS_DENY_TEXT_ANYWHERE = value; break;
    case "_PROSE_CHARS": _PROSE_CHARS = value; break;
    case "_NOT_PROSE_BEFORE_START": _NOT_PROSE_BEFORE_START = value; break;
    case "_WIN_COMMAND": _WIN_COMMAND = value; break;
    case "_WIN_GAP": _WIN_GAP = value; break;
    case "WINDOWS_DENY_COMMAND": WINDOWS_DENY_COMMAND = value; break;
    case "_WIN_DASH": _WIN_DASH = value; break;
    case "_WIN_ENCODED": _WIN_ENCODED = value; break;
    case "_WIN_VALUED": _WIN_VALUED = value; break;
    case "_WIN_PS_WORD": _WIN_PS_WORD = value; break;
    case "_WIN_CMD_WORD": _WIN_CMD_WORD = value; break;
    case "_WIN_PLAIN_VALUE": _WIN_PLAIN_VALUE = value; break;
    case "_WIN_QUOTED_VALUE": _WIN_QUOTED_VALUE = value; break;
    case "_WIN_PS_VALUE": _WIN_PS_VALUE = value; break;
    case "_WIN_PS_TAIL": _WIN_PS_TAIL = value; break;
    case "WINDOWS_DENY_LAUNCH": WINDOWS_DENY_LAUNCH = value; break;
    case "WIN_COMMAND_WORD": WIN_COMMAND_WORD = value; break;
    case "WIN_SHELL_WORD": WIN_SHELL_WORD = value; break;
    case "_WIN_VARS": _WIN_VARS = value; break;
    case "_WIN_SPLIT_VAR": _WIN_SPLIT_VAR = value; break;
    case "_PS_STRING": _PS_STRING = value; break;
    case "_PS_BUILT_CALL": _PS_BUILT_CALL = value; break;
    case "_CARET": _CARET = value; break;
    case "_CMD_QUOTE_CARET": _CMD_QUOTE_CARET = value; break;
    case "LINE_BREAKS": LINE_BREAKS = value; break;
    case "_BREAKS": _BREAKS = value; break;
    case "_AGENT_PATH": _AGENT_PATH = value; break;
    case "_FREEFALL_AGENT": _FREEFALL_AGENT = value; break;
    case "_FREEFALL_AGENT_V1": _FREEFALL_AGENT_V1 = value; break;
    case "_COMMAND_LEAD": _COMMAND_LEAD = value; break;
    case "_COMMAND_END": _COMMAND_END = value; break;
    case "_QUOTED": _QUOTED = value; break;
    case "_CHECKS_OFF": _CHECKS_OFF = value; break;
    case "_CONTINUATION": _CONTINUATION = value; break;
    case "WINDOWS_CONFIRM_COMBOS": WINDOWS_CONFIRM_COMBOS = value; break;
    case "WINDOWS_SYSTEM_COMBOS": WINDOWS_SYSTEM_COMBOS = value; break;
    case "SYSTEM_REASON": SYSTEM_REASON = value; break;
    case "CLOSE_COMBOS": CLOSE_COMBOS = value; break;
    case "CLOSE_TAB_BROWSERS": CLOSE_TAB_BROWSERS = value; break;
    case "_CLOSE_VERB": _CLOSE_VERB = value; break;
    case "_CLOSE_PLEASE": _CLOSE_PLEASE = value; break;
    case "_CLOSE_DET": _CLOSE_DET = value; break;
    case "_CLOSE_ADJ": _CLOSE_ADJ = value; break;
    case "_CLOSE_TAB": _CLOSE_TAB = value; break;
    case "_CLOSE_WINDOW": _CLOSE_WINDOW = value; break;
    case "CLOSE_TAB_TASK": CLOSE_TAB_TASK = value; break;
    case "WINDOWS_CLOSE_COMBOS": WINDOWS_CLOSE_COMBOS = value; break;
    case "CLOSE_REASON": CLOSE_REASON = value; break;
    case "SYSTEM_NAMES": SYSTEM_NAMES = value; break;
    case "_ANSI_C_KEEP": _ANSI_C_KEEP = value; break;
    case "_ANSI_C_SIMPLE": _ANSI_C_SIMPLE = value; break;
    case "_HEX": _HEX = value; break;
    case "_OCTAL": _OCTAL = value; break;
    case "_ANSI_C_DIGITS": _ANSI_C_DIGITS = value; break;
    case "_WORD_START": _WORD_START = value; break;
    case "_CMD_SEP": _CMD_SEP = value; break;
    case "_LEAD_WORDS": _LEAD_WORDS = value; break;
    case "_END_WORDS": _END_WORDS = value; break;
    case "_ANSI_C_V1": _ANSI_C_V1 = value; break;
    case "_ANSI_C_V1_ESCAPE": _ANSI_C_V1_ESCAPE = value; break;
    case "ESCAPED_REASON": ESCAPED_REASON = value; break;
    case "READINGS_SEP": READINGS_SEP = value; break;
    case "_SUBST_BLANK": _SUBST_BLANK = value; break;
    case "_EMPTY_PARAMS": _EMPTY_PARAMS = value; break;
    case "_LIT_WORDS": _LIT_WORDS = value; break;
    case "_LIT_VALUE": _LIT_VALUE = value; break;
    case "_LITERAL_OUTPUT": _LITERAL_OUTPUT = value; break;
    case "_ASSIGN": _ASSIGN = value; break;
    case "_VAR_USE": _VAR_USE = value; break;
    case "_MAX_ASSIGNED": _MAX_ASSIGNED = value; break;
    case "_LINE_SPLIT": _LINE_SPLIT = value; break;
    case "_COMMAND_LIST_SPLIT": _COMMAND_LIST_SPLIT = value; break;
    case "_WORD": _WORD = value; break;
    case "_SAVE_TOKEN": _SAVE_TOKEN = value; break;
    case "_FETCH_NAMES": _FETCH_NAMES = value; break;
    case "_OUTPUT_OPTION": _OUTPUT_OPTION = value; break;
    case "_ATTACHED_OUTPUT": _ATTACHED_OUTPUT = value; break;
    case "_RUNNER_NAME": _RUNNER_NAME = value; break;
    case "_WRAP_NAME": _WRAP_NAME = value; break;
    case "_WRAP_ARG": _WRAP_ARG = value; break;
    case "_ASCII_LOWER": _ASCII_LOWER = value; break;
    case "CONFIRM_COMBOS": CONFIRM_COMBOS = value; break;
    case "SEND_COMBOS": SEND_COMBOS = value; break;
    case "WINDOWS_SEND_COMBOS": WINDOWS_SEND_COMBOS = value; break;
    case "FOCUS_KEYS": FOCUS_KEYS = value; break;
    case "RETURN_CHORDS": RETURN_CHORDS = value; break;
    case "SAFE_KEYS": SAFE_KEYS = value; break;
    case "DELETE_KEYS": DELETE_KEYS = value; break;
    case "DELETE_REASON": DELETE_REASON = value; break;
    case "TEXT_INPUT_ROLES": TEXT_INPUT_ROLES = value; break;
    case "TERMINAL_ROLES": TERMINAL_ROLES = value; break;
    case "SINGLE_LINE_ROLES": SINGLE_LINE_ROLES = value; break;
    case "ADDRESS_BAR_IDS": ADDRESS_BAR_IDS = value; break;
    case "ADDRESS_BAR_NAMES": ADDRESS_BAR_NAMES = value; break;
    case "SAFARI_BAR_NAME": SAFARI_BAR_NAME = value; break;
    case "_SCRIPT_SCHEME": _SCRIPT_SCHEME = value; break;
    case "SCRIPT_BAR_REASON": SCRIPT_BAR_REASON = value; break;
    case "NEW_LAYER_BACKS_OUT": NEW_LAYER_BACKS_OUT = value; break;
    case "NEW_LAYER_DEFAULT_NAMES": NEW_LAYER_DEFAULT_NAMES = value; break;
    case "_SEND_BUTTON": _SEND_BUTTON = value; break;
    case "_SAVE_PANEL": _SAVE_PANEL = value; break;
    case "_SAVE_BUTTON": _SAVE_BUTTON = value; break;
    case "_FILE_FORMAT": _FILE_FORMAT = value; break;
    case "_SHARE_WORDS": _SHARE_WORDS = value; break;
    case "_SEARCH_BOX_ROLES": _SEARCH_BOX_ROLES = value; break;
    case "_SEARCH_BOX_SENDS": _SEARCH_BOX_SENDS = value; break;
    case "_COMPOSE_WORDS": _COMPOSE_WORDS = value; break;
    case "DOCUMENT_APPS": DOCUMENT_APPS = value; break;
    case "CODE_EDITOR_APPS": CODE_EDITOR_APPS = value; break;
    case "EDITOR_APPS": EDITOR_APPS = value; break;
    case "MULTILINE_ROLES": MULTILINE_ROLES = value; break;
    case "MULTILINE_REASON": MULTILINE_REASON = value; break;
    case "CODE_EDITOR_AREA": CODE_EDITOR_AREA = value; break;
    case "CHAT_LIKE": CHAT_LIKE = value; break;
    case "TERMINAL_LIKE": TERMINAL_LIKE = value; break;
    case "TERMINAL_APPS": TERMINAL_APPS = value; break;
    case "SHELL_LINE_APPS": SHELL_LINE_APPS = value; break;
    case "NO_LINE_ROLES": NO_LINE_ROLES = value; break;
    case "MODIFIER_KEYS": MODIFIER_KEYS = value; break;
    case "CHORD_MODIFIERS": CHORD_MODIFIERS = value; break;
    case "REPORTED_FOCUS": REPORTED_FOCUS = value; break;
    case "BUTTON_ROLES": BUTTON_ROLES = value; break;
    case "TYPED_LINE_CAP": TYPED_LINE_CAP = value; break;
    case "TYPED_LINE_NOTE": TYPED_LINE_NOTE = value; break;
    case "TypedLine": TypedLine = value; break;
    case "UNSEEN_KEYS": UNSEEN_KEYS = value; break;
    case "UNSEEN_KEY_CHORDS": UNSEEN_KEY_CHORDS = value; break;
    case "UNSEEN_LINE_REASON": UNSEEN_LINE_REASON = value; break;
    case "SAFE_COMBOS": SAFE_COMBOS = value; break;
    case "WINDOWS_SAFE_COMBOS": WINDOWS_SAFE_COMBOS = value; break;
    case "CHECK_VERBS": CHECK_VERBS = value; break;
    case "TEXT_VERBS": TEXT_VERBS = value; break;
    case "FAST_INPUT_ROLES": FAST_INPUT_ROLES = value; break;
    case "FAST_VERBS": FAST_VERBS = value; break;
    case "AX_FOCUS_FAILED": AX_FOCUS_FAILED = value; break;
    case "UNKNOWN_FOCUS": UNKNOWN_FOCUS = value; break;
    case "SECURE_FIELD": SECURE_FIELD = value; break;
    case "_SENSITIVE_LATIN": _SENSITIVE_LATIN = value; break;
    case "_SENSITIVE_OTHER": _SENSITIVE_OTHER = value; break;
    case "SENSITIVE_FIELD": SENSITIVE_FIELD = value; break;
    case "_PASS_SEP": _PASS_SEP = value; break;
    case "_CREDENTIAL_NAMES": _CREDENTIAL_NAMES = value; break;
    case "_SIGNATURE_NAMES": _SIGNATURE_NAMES = value; break;
    case "_PAYMENT_NAMES": _PAYMENT_NAMES = value; break;
    case "SIGNATURE": SIGNATURE = value; break;
    case "_AMOUNT": _AMOUNT = value; break;
    case "_PRICE": _PRICE = value; break;
    case "_WHOLE_PAYMENT": _WHOLE_PAYMENT = value; break;
    case "ALWAYS_ASK_NAMES": ALWAYS_ASK_NAMES = value; break;
    case "_PIN": _PIN = value; break;
    case "_NOT_ALWAYS": _NOT_ALWAYS = value; break;
    case "SECURE_ROLES": SECURE_ROLES = value; break;
    case "_CELL_ROLES": _CELL_ROLES = value; break;
    case "_TEXT_ROLES": _TEXT_ROLES = value; break;
    case "_NAV_ROLES": _NAV_ROLES = value; break;
    case "_FIELD_ROLES": _FIELD_ROLES = value; break;
    case "_NAV_NOUNS": _NAV_NOUNS = value; break;
    case "_PRESS_ONLY": _PRESS_ONLY = value; break;
    case "_FREE_TEXT": _FREE_TEXT = value; break;
    case "_CREDENTIALS_MASK": _CREDENTIALS_MASK = value; break;
    case "_PASSWORD_NAME": _PASSWORD_NAME = value; break;
    case "_CARD_FIELD": _CARD_FIELD = value; break;
    case "_WEAK": _WEAK = value; break;
    case "_DIALOG_PASSES": _DIALOG_PASSES = value; break;
    case "_DIALOG_SETTINGS": _DIALOG_SETTINGS = value; break;
    case "_GENERIC_WORD": _GENERIC_WORD = value; break;
    case "_GENERIC_JOIN": _GENERIC_JOIN = value; break;
    case "_GENERIC_TRIM": _GENERIC_TRIM = value; break;
    case "_CHARGED": _CHARGED = value; break;
    case "_CHARGE_WEAK": _CHARGE_WEAK = value; break;
    case "_NOT_CHARGE": _NOT_CHARGE = value; break;
    case "_REFUND": _REFUND = value; break;
    case "_CHARGE_AMOUNT": _CHARGE_AMOUNT = value; break;
    case "_CHARGE_AMOUNT_RX": _CHARGE_AMOUNT_RX = value; break;
    case "_RECURRING_PRICE": _RECURRING_PRICE = value; break;
    case "TEXT_FIELD_ROLES": TEXT_FIELD_ROLES = value; break;
    case "_SEND_ACT": _SEND_ACT = value; break;
    case "_DELETE_ACT": _DELETE_ACT = value; break;
    case "_LABEL_ROLES": _LABEL_ROLES = value; break;
    case "EDIT_KEYS": EDIT_KEYS = value; break;
    case "KNOWN_SECRET": KNOWN_SECRET = value; break;
    case "_ACT_ROLES": _ACT_ROLES = value; break;
    case "_LINK_WORDS": _LINK_WORDS = value; break;
    case "_CONTROL_ROLES": _CONTROL_ROLES = value; break;
    case "_UNREAD_CONTROLS": _UNREAD_CONTROLS = value; break;
    case "TAB_UNREAD": TAB_UNREAD = value; break;
    case "BREAK_UNREAD": BREAK_UNREAD = value; break;
    case "_KNOWN_SCRIPTS": _KNOWN_SCRIPTS = value; break;
    case "Verdict": Verdict = value; break;
    case "PROMPT_TITLE_CHARS": PROMPT_TITLE_CHARS = value; break;
    case "GATE_MAIN": GATE_MAIN = value; break;
    case "GATE_FLOOR": GATE_FLOOR = value; break;
    case "FLOOR_BACKEND": FLOOR_BACKEND = value; break;
    case "FLOOR_ALLOW": FLOOR_ALLOW = value; break;
    case "FLOOR_UNASKED_NOTE": FLOOR_UNASKED_NOTE = value; break;
    case "FLOOR_UNASKED": FLOOR_UNASKED = value; break;
    case "_TASK_SIGNS_OR_PAYS": _TASK_SIGNS_OR_PAYS = value; break;
    case "_FLOOR_BOOKS": _FLOOR_BOOKS = value; break;
    case "_FLOOR_INVITES": _FLOOR_INVITES = value; break;
    case "_FLOOR_COMPOSER": _FLOOR_COMPOSER = value; break;
    case "FLOOR_CHAT_APPS": FLOOR_CHAT_APPS = value; break;
    case "_FLOOR_TASK": _FLOOR_TASK = value; break;
    case "_CONTEXT_AFTER_TASK": _CONTEXT_AFTER_TASK = value; break;
    case "_PAST_SENT": _PAST_SENT = value; break;
    case "UNKNOWN_IN_FLOOR_TASK": UNKNOWN_IN_FLOOR_TASK = value; break;
    case "UNKNOWN_UNTASKED": UNKNOWN_UNTASKED = value; break;
    case "_FLOOR_SEND_WORDS": _FLOOR_SEND_WORDS = value; break;
    case "_CLOSE_KINDS": _CLOSE_KINDS = value; break;
    case "_QUIT_WORD": _QUIT_WORD = value; break;
    case "_CLOSE_WORD": _CLOSE_WORD = value; break;
    case "_TAB_WORD": _TAB_WORD = value; break;
    case "_WINDOW_WORD": _WINDOW_WORD = value; break;
    case "_MANY_CLOSES": _MANY_CLOSES = value; break;
    case "_CHROME_IDS": _CHROME_IDS = value; break;
    case "_EDGE_IDS": _EDGE_IDS = value; break;
    case "_VSCODE_IDS": _VSCODE_IDS = value; break;
    case "_TASK_APP_IDS": _TASK_APP_IDS = value; break;
    case "_TASK_APP_WORD": _TASK_APP_WORD = value; break;
    case "_BAR_KEEP_KEYS": _BAR_KEEP_KEYS = value; break;
    case "_BAR_KEEP_CHORDS": _BAR_KEEP_CHORDS = value; break;
    case "_FLOOR_BROWSER_IDS": _FLOOR_BROWSER_IDS = value; break;
    case "_WEB_APP_ID": _WEB_APP_ID = value; break;
    case "FLOOR_RETURN_SAFE_APPS": FLOOR_RETURN_SAFE_APPS = value; break;
    case "_NAV_FORWARD": _NAV_FORWARD = value; break;
    case "_APP_SWITCH_KEYS": _APP_SWITCH_KEYS = value; break;
    case "_SERVICE_CHORDS": _SERVICE_CHORDS = value; break;
    case "_NAV_BACK": _NAV_BACK = value; break;
    case "_WEB_CHAT_MAIL": _WEB_CHAT_MAIL = value; break;
    case "WEB_CHAT_MAIL": WEB_CHAT_MAIL = value; break;
    case "send_screen": send_screen = value; break;
    case "_MAIL_APPS": _MAIL_APPS = value; break;
    case "_NAV_ARROW_ROLES": _NAV_ARROW_ROLES = value; break;
    case "_FORMAT_ONLY": _FORMAT_ONLY = value; break;
    case "FORMAT_TEXT_APPS": FORMAT_TEXT_APPS = value; break;
    case "_CHANGE_SIGN": _CHANGE_SIGN = value; break;
    case "CALCULATOR_APPS": CALCULATOR_APPS = value; break;
    case "_SHELL_TITLE": _SHELL_TITLE = value; break;
    case "_FILTER_NAME": _FILTER_NAME = value; break;
    case "SafetyGate": SafetyGate = value; break;
    default: throw new $.AttributeError(name);
  }
};
