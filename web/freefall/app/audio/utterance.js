import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as re from "../../py/re.js";
import * as unicodedata from "../../py/unicodedata.js";
import { rms_dbfs } from "./vad.js";
export const __name__ = "freefall.audio.utterance";
export let SILENCE_DBFS, _WINDOW_S, _TAGS, _TAG_WORDS, _WORD, _STOP_WORDS, _POLITE, _LEAD, _TRAIL, _ASCII_TAGS;
SILENCE_DBFS = -55.0;
_WINDOW_S = 0.03;
export function heard_speech(pcm, rate) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, rate] = $.bindKw(arguments, ["pcm", "rate"]);
  let step;
  step = $.max(2, ($.int($.mul(rate, _WINDOW_S)) * 2));
  return $.any((function* ($first) { for (const i of $.iter($first)) { yield $.gt(rms_dbfs($.slice(pcm, i, $.add(i, step))), SILENCE_DBFS); } })($.iter($.range(0, $.len(pcm), step))));
}
_TAGS = re.compile("\\[[^\\]]*\\]|\\([^)]*\\)|（[^）]*）|［[^］]*］|【[^】]*】|\\*[^*]*\\*|[♪♫]+");
_TAG_WORDS = $.frozenset($.setOf("blank", "audio", "silence", "silent", "pause", "noise", "noises", "music", "laughs", "laughing", "laughter", "cough", "coughs", "coughing", "sigh", "sighs", "sighing", "applause", "clapping", "claps", "beep", "beeps", "static", "gunshot", "gunshots", "rustling", "shuffling", "unintelligible", "inaudible", "indistinct", "mumbling", "humming", "singing", "breathing", "typing", "ringing", "barking", "音楽", "雑音", "拍手", "無音", "咳", "笑い"));
_WORD = re.compile("[^\\W_]+");
export function _drop_tag(m) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [m] = $.bindKw(arguments, ["m"]);
  let text, words;
  text = m.group(0);
  words = _WORD.findall(text);
  if ((!$.t(words) || $.any((function* ($first) { for (const ch of $.iter($first)) { yield $m.isdigit(ch); } })($.iter(text))))) {
    return (!$.t(words) ? " " : text);
  }
  return ($.any((function* ($first) { for (const w of $.iter($first)) { yield $.in_($m.lower(w), _TAG_WORDS); } })($.iter(words))) ? " " : text);
}
export function clean_transcript(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let $t1;
  text = ($.t($t1 = text) ? $t1 : "");
  if (!$.any((function* ($first) { for (const ch of $.iter($first)) { yield $.in_($.getitem(unicodedata.category(ch), 0), "LN"); } })($.iter(_TAGS.sub(" ", text))))) {
    return "";
  }
  return $m.join(" ", $m.split(_TAGS.sub(_drop_tag, text)));
}
export function _norm(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let s;
  s = unicodedata.normalize("NFD", $m.lower($m.replace(text, "’", "'")));
  s = $m.join("", (function* ($first) { for (const ch of $.iter($first)) { if (!!$.eq(unicodedata.category(ch), "Mn")) continue; yield (($.eq($.getitem(unicodedata.category(ch), 0), "P") && !$.in_(ch, "'-")) ? " " : ch); } })($.iter(s)));
  return $m.strip($m.join(" ", $m.split(s)), " '-");
}
_STOP_WORDS = $.setOf("stop", "stop it", "stop now", "stop that", "stop stop", "cancel", "cancel that", "cancel it", "abort", "halt", "never mind", "nevermind", "freeze", "arrête", "arrete", "arrêtez", "arretez", "arrête-toi", "arrête toi", "arrête ça", "stoppe", "annule", "annuler", "para", "pare", "detente", "alto", "cancela", "basta", "parar", "stopp", "abbrechen", "aufhören", "hör auf", "توقف", "وقف", "قف", "أوقف", "اوقف", "كفى", "إلغاء", "الغاء", "ألغ", "الغ", "रुको", "बंद करो", "रुक जाओ", "停", "停止", "停下", "别动", "取消", "止めて", "やめて", "ストップ", "止まれ", "멈춰", "그만", "정지", "стоп", "остановись", "хватит", "отмена");
_STOP_WORDS = (() => { const $r = $.setOf(); for (const w of $.iter(_STOP_WORDS)) { $r.add(_norm(w)); } return $r; })();
_POLITE = "hey|ok|okay|please|freefall|s'il te plait|por favor|bitte|من فضلك";
_LEAD = re.compile(("^(?:(?:" + $.fmt(_POLITE) + ")\\s+)+"));
_TRAIL = re.compile(("(?:\\s+(?:" + $.fmt(_POLITE) + "))+$"));
_ASCII_TAGS = re.compile("\\[[^\\]]*\\]|\\([^)]*\\)|\\*[^*]*\\*|[♪♫]+");
export function _ascii_clean(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let words, $t1;
  words = _ASCII_TAGS.sub(" ", ($.t($t1 = text) ? $t1 : ""));
  if (!$.any((function* ($first) { for (const ch of $.iter($first)) { yield $.in_($.getitem(unicodedata.category(ch), 0), "LN"); } })($.iter(words)))) {
    return "";
  }
  return $m.join(" ", $m.split(words));
}
export function _is_stop_words(cleaned) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [cleaned] = $.bindKw(arguments, ["cleaned"]);
  let s, parts;
  s = _norm(cleaned);
  s = $m.strip(_TRAIL.sub("", _LEAD.sub("", s)));
  if ($.in_(s, _STOP_WORDS)) {
    return true;
  }
  parts = $m.split(s);
  return ($.in_($.len(parts), $.tup(2, 3)) && $.eq($.len($.setOf_(parts)), 1) && $.in_($.getitem(parts, 0), _STOP_WORDS));
}
export function is_stop(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let $t1;
  return ($.t($t1 = _is_stop_words(_TAGS.sub(" ", clean_transcript(text)))) ? $t1 : _is_stop_words(_ascii_clean(text)));
}
export const $set = (name, value) => {
  switch (name) {
    case "heard_speech": heard_speech = value; break;
    case "_drop_tag": _drop_tag = value; break;
    case "clean_transcript": clean_transcript = value; break;
    case "_norm": _norm = value; break;
    case "_ascii_clean": _ascii_clean = value; break;
    case "_is_stop_words": _is_stop_words = value; break;
    case "is_stop": is_stop = value; break;
    case "SILENCE_DBFS": SILENCE_DBFS = value; break;
    case "_WINDOW_S": _WINDOW_S = value; break;
    case "_TAGS": _TAGS = value; break;
    case "_TAG_WORDS": _TAG_WORDS = value; break;
    case "_WORD": _WORD = value; break;
    case "_STOP_WORDS": _STOP_WORDS = value; break;
    case "_POLITE": _POLITE = value; break;
    case "_LEAD": _LEAD = value; break;
    case "_TRAIL": _TRAIL = value; break;
    case "_ASCII_TAGS": _ASCII_TAGS = value; break;
    default: throw new $.AttributeError(name);
  }
};
