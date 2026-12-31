import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as math from "../../py/math.js";
import * as operator from "../../py/operator.js";
import * as re from "../../py/re.js";
import * as sys from "../../py/sys.js";
import { array } from "../../py/array.js";
import { _STOP_WORDS, _norm, clean_transcript } from "../audio/utterance.js";
export const __name__ = "freefall.live.echo";
export let _RATE, _STRIDE, _LAG, _RESIDUAL, PlaybackMatch, _ECHO_WINDOW_S, _ECHO_MIN_WORDS, _ECHO_FLOOR_WORDS, _TAIL_FLOOR_WORDS, _ECHO_COVER, _ECHO_KEEP, _ECHO_MAX_WORDS, _NO_SPACE, _TOKENS, _PERSON, _DOUBLE, _ANSWERS, _SENTENCE, _Said, TranscriptEcho;
_RATE = 24000;
_STRIDE = 8;
_LAG = 0.4;
_RESIDUAL = 0.02;
export function _samples(pcm) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm] = $.bindKw(arguments, ["pcm"]);
  let samples;
  samples = array("h", pcm);
  if (!$.eq(sys.byteorder, "little")) {
    samples.byteswap();
  }
  return samples;
}
export function _downsample(pcm) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm] = $.bindKw(arguments, ["pcm"]);
  let samples;
  samples = _samples(pcm);
  return (() => { const $r = []; for (const i of $.iter($.range(0, $.add($.sub($.len(samples), _STRIDE), 1), _STRIDE))) { $r.push($.sum($.slice(samples, i, $.add(i, _STRIDE)))); } return $r; })();
}
export function _dot(a, b) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [a, b] = $.bindKw(arguments, ["a", "b"]);
  if ($.ge(sys.version_info, $.tup(3, 12))) {
    return math.sumprod(a, b);
  }
  return $.sum($.map(operator.mul, a, b));
}
PlaybackMatch = $.cls(class PlaybackMatch extends $.PyObject {
  __init__() {
    const self = this;
    self.reference = $.bytearray();
    self.end = 0.0;
    self.delay = null;
  }
  clear() {
    const self = this;
    $m.clear(self.reference);
    self.end = 0.0;
    self.delay = null;
  }
  append(pcm, now) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, now] = $.bindKw(arguments, ["pcm", "now"]);
    const self = this;
    if ((!$.t(pcm) || $.t($.mod($.len(pcm), 2, $.percent)))) {
      return null;
    }
    if ($.gt(now, $.add(self.end, _LAG))) {
      self.clear();
    }
    self.end = $.add($.max(now, self.end), $.truediv($.len(pcm), $.mul(2, _RATE)));
    $m.extend(self.reference, pcm);
    $.delSlice(self.reference, null, $.mul($.mul(-12, 2), _RATE));
  }
  filter(pcm, now) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pcm, now] = $.bindKw(arguments, ["pcm", "now"]);
    const self = this;
    let end, start, mic, power, ref, n, energy, expected, best, offset, i, score, candidate, delay, aligned, threshold, raw, target, first, last, reference, part, strength, fit, residual, $t1;
    if ($.gt(now, $.add(self.end, _LAG))) {
      self.clear();
    }
    if ((!$.t(self.reference) || !($.le(960, ($t1 = $.len(pcm))) && $.le($t1, 1920)) || $.t($.mod($.len(pcm), 2, $.percent)))) {
      return pcm;
    }
    end = $.sub($.len(self.reference), $.mul($.round($.mul($.max(0.0, $.sub(self.end, now)), _RATE)), 2));
    if ($.lt(end, $.len(pcm))) {
      return pcm;
    }
    start = $.max(0, $.sub($.sub(end, $.len(pcm)), ($.int($.mul(_LAG, _RATE)) * 2)));
    mic = _downsample(pcm);
    power = _dot(mic, mic);
    if (!$.t(power)) {
      return pcm;
    }
    ref = _downsample($.slice(self.reference, start, end));
    n = $.len(mic);
    energy = _dot($.slice(ref, null, n), $.slice(ref, null, n));
    expected = $.add($.round($.mul($.sub(now, self.end), _RATE)), $.floordiv(($.len(self.reference) - $.len(pcm)), 2));
    best = (0.76 ** 2);
    offset = null;
    for (i of $.iter($.range($.add($.sub($.len(ref), n), 1)))) {
      if ($.t(i)) {
        energy = $.iadd(energy, $.sub(($.getitem(ref, $.sub($.add(i, n), 1)) ** 2), ($.getitem(ref, $.sub(i, 1)) ** 2)));
      }
      if ($.gt(energy, power)) {
        score = $.truediv((_dot(mic, $.slice(ref, i, $.add(i, n))) ** 2), $.mul(power, energy));
        candidate = $.add($.floordiv(start, 2), $.mul(i, _STRIDE));
        if (((self.delay != null) && $.lt($.abs($.sub($.sub(expected, candidate), self.delay)), $.floordiv(_RATE, 40)))) {
          score = $.mul(score, 1.08);
        }
        if ($.gt(score, best)) {
          best = score;
          offset = candidate;
        }
      }
    }
    if ((offset == null)) {
      self.delay = null;
      return pcm;
    }
    delay = $.sub(expected, offset);
    aligned = ((self.delay != null) && $.lt($.abs($.sub(delay, self.delay)), $.floordiv(_RATE, 40)));
    self.delay = ($.ge(best, (0.85 ** 2)) ? delay : null);
    threshold = ($.t(aligned) ? 0.92 : 0.98);
    raw = _samples(pcm).tolist();
    target = _dot(raw, raw);
    first = $.max(0, $.sub(offset, $.floordiv(_STRIDE, 2)));
    last = $.add(offset, $.floordiv(_STRIDE, 2));
    reference = _samples($.slice(self.reference, $.mul(first, 2), $.add($.mul(last, 2), $.len(pcm)))).tolist();
    for (i of $.iter($.range((($.len(reference) - $.len(raw)) + 1)))) {
      part = $.slice(reference, i, $.add(i, $.len(raw)));
      strength = _dot(part, part);
      if ($.le(strength, target)) {
        continue;
      }
      fit = (_dot(raw, part) ** 2);
      residual = $.sub(target, $.truediv(fit, strength));
      if (($.ge(fit, $.mul($.mul((threshold ** 2), strength), target)) && $.le(residual, $.mul(_RESIDUAL, target)))) {
        return $.bytes($.len(pcm));
      }
    }
    return pcm;
  }
});
PlaybackMatch.__module__ = "freefall.live.echo";
PlaybackMatch.__params__ = [];
_ECHO_WINDOW_S = 10.0;
_ECHO_MIN_WORDS = 6;
_ECHO_FLOOR_WORDS = 4;
_TAIL_FLOOR_WORDS = 2;
_ECHO_COVER = 0.8;
_ECHO_KEEP = 8;
_ECHO_MAX_WORDS = 400;
_NO_SPACE = "\u3040-ヿ㐀-䶿一-鿿豈-\ufaff";
_TOKENS = re.compile(("[" + $.fmt(_NO_SPACE) + "]|[^\\s" + $.fmt(_NO_SPACE) + "]+"));
export function _words(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return $.slice(_TOKENS.findall(_norm(clean_transcript(text))), null, _ECHO_MAX_WORDS);
}
export function word_count(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return $.len(_words(text));
}
_PERSON = $.dictOf(["i", "_p"], ["you", "_p"], ["we", "_p"], ["me", "_p"], ["us", "_p"], ["my", "_pp"], ["your", "_pp"], ["our", "_pp"]);
_DOUBLE = re.compile("([b-df-hj-np-tv-z])\\1$");
_ANSWERS = $.setOf("yes", "yeah", "yep", "ok", "okay", "sure", "please", "no", "nope", "oui", "si", "sí", "ja", "نعم");
export function _stem(w) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [w] = $.bindKw(arguments, ["w"]);
  let suffix, keep;
  if ($.in_(w, _PERSON)) {
    return $.getitem(_PERSON, w);
  }
  if ($m.endswith(w, "'s")) {
    w = $.slice(w, null, -2);
  }
  if ((!$m.isascii(w) || $.le($.len(w), 3))) {
    return w;
  }
  for ([suffix, keep] of $.iter($.tup($.tup("ies", "y"), $.tup("ied", "y"), $.tup("ing", ""), $.tup("ed", ""), $.tup("s", "")))) {
    if (($m.endswith(w, suffix) && $.ge(($.len(w) - $.len(suffix)), 3) && !$m.endswith(w, "ss"))) {
      w = $.add($.slice(w, null, ($.len(w) - $.len(suffix))), keep);
      break;
    }
  }
  w = _DOUBLE.sub("\\1", w);
  return (($.gt($.len(w), 3) && $m.endswith(w, "e")) ? $.slice(w, null, -1) : w);
}
export function _says_stop(words) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [words] = $.bindKw(arguments, ["words"]);
  let joined;
  if ($.any((function* ($first) { for (const w of $.iter($first)) { yield $.in_(w, _STOP_WORDS); } })($.iter(words)))) {
    return true;
  }
  joined = $m.join("", words);
  return ($.any((function* ($first) { for (const [a, b] of $.iter($first)) { yield $.in_(($.fmt(a) + " " + $.fmt(b)), _STOP_WORDS); } })($.iter($.zip(words, $.slice(words, 1))))) || $.any((function* ($first) { for (const w of $.iter($first)) { if (!($.gt($.len(w), 1) && $.t(re.fullmatch(("[" + $.fmt(_NO_SPACE) + "]+"), w)))) continue; yield $.in_(w, joined); } })($.iter(_STOP_WORDS))));
}
export function _common(a, b) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [a, b] = $.bindKw(arguments, ["a", "b"]);
  let rows, x, prev, cur, j, y, i, hits;
  rows = [$.mul([0], ($.len(b) + 1))];
  for (x of $.iter(a)) {
    [prev, cur] = $.unpack($.tup($.getitem(rows, -1), [0]), 2);
    for ([j, y] of $.iter($.enumerate(b))) {
      $m.append(cur, ($.eq(x, y) ? $.add($.getitem(prev, j), 1) : $.max($.getitem(prev, $.add(j, 1)), $.getitem(cur, j))));
    }
    $m.append(rows, cur);
  }
  [i, j, hits] = $.unpack($.tup($.len(a), $.len(b), []), 3);
  while (($.t(i) && $.t(j))) {
    if ($.eq($.getitem(a, $.sub(i, 1)), $.getitem(b, $.sub(j, 1)))) {
      $m.append(hits, $.sub(j, 1));
      [i, j] = $.unpack($.tup($.sub(i, 1), $.sub(j, 1)), 2);
    } else if ($.ge($.getitem($.getitem(rows, $.sub(i, 1)), j), $.getitem($.getitem(rows, i), $.sub(j, 1)))) {
      i -= 1;
    } else {
      j -= 1;
    }
  }
  return $.slice(hits, null, null, -1);
}
_SENTENCE = re.compile(".+?(?:[.?!]+(?=\\s|$)|[。？！]+|$)", re.S);
_Said = $.cls(class _Said extends $.PyObject {
  __init__(text, played) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, played] = $.bindKw(arguments, ["text", "played"]);
    if (played === undefined) played = true;
    const self = this;
    let part, stems, asks;
    self.played = played;
    self.stems = [];
    self.sentences = [];
    for (part of $.iter(_SENTENCE.findall(text))) {
      stems = $.slice((() => { const $r = []; for (const w of $.iter(_words(part))) { $r.push(_stem(w)); } return $r; })(), null, $.sub(_ECHO_MAX_WORDS, $.len(self.stems)));
      if ($.t(stems)) {
        asks = $m.endswith($m.rstrip(part), $.tup("?", "？"));
        $m.append(self.sentences, $.tup($.len(self.stems), ($.len(self.stems) + $.len(stems)), asks));
      }
      $m.extend(self.stems, stems);
    }
    self.heard_to = null;
  }
  _sentence(i) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [i] = $.bindKw(arguments, ["i"]);
    const self = this;
    return $.next((function* ($first) { for (const s of $.iter($first)) { if (!($.le($.getitem(s, 0), i) && $.lt(i, $.getitem(s, 1)))) continue; yield s; } })($.iter(self.sentences)));
  }
  _leads(hits) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [hits] = $.bindKw(arguments, ["hits"]);
    const self = this;
    let taken;
    taken = $.setOf_(hits);
    return $.any((function* ($first) { for (const [start, _, $dup3] of $.iter($first)) { yield ($.in_(start, taken) || $.in_($.add(start, 1), taken)); } })($.iter((() => { const $r = $.setOf(); for (const h of $.iter(hits)) { $r.add(self._sentence(h)); } return $r; })())));
  }
  _skips_option(i, taken) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [i, taken] = $.bindKw(arguments, ["i", "taken"]);
    const self = this;
    let lo, hi, $t1;
    if ((!$.eq($.getitem(self.stems, i), "or") || $.in_(i, taken))) {
      return false;
    }
    $t1 = i;
    lo = $t1;
    hi = $t1;
    while (($.ge($.sub(lo, 1), 0) && !$.in_($.sub(lo, 1), taken))) {
      lo -= 1;
    }
    while (($.lt($.add(hi, 1), $.len(self.stems)) && !$.in_($.add(hi, 1), taken))) {
      hi += 1;
    }
    return $.gt(hi, lo);
  }
  hear(hits) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [hits] = $.bindKw(arguments, ["hits"]);
    const self = this;
    let answer;
    answer = self.answered(hits);
    if (($.t(hits) && $.t(self._leads(hits)))) {
      self.heard_to = $.getitem(hits, -1);
    }
    return answer;
  }
  answered(hits) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [hits] = $.bindKw(arguments, ["hits"]);
    const self = this;
    let taken;
    if ((!$.t(hits) || !$.any((function* ($first) { for (const [_, $dup2, asks] of $.iter($first)) { yield asks; } })($.iter(self.sentences))))) {
      return null;
    }
    if ($.t(self._leads(hits))) {
      return null;
    }
    if (((self.heard_to != null) && $.gt($.getitem(hits, 0), self.heard_to))) {
      return null;
    }
    taken = $.setOf_(hits);
    if ($.any((function* ($first) { for (const i of $.iter($first)) { yield self._skips_option(i, taken); } })($.iter($.range($.getitem(hits, 0), $.getitem(hits, -1)))))) {
      return "or";
    }
    if ($.all((function* ($first) { for (const h of $.iter($first)) { yield $.getitem(self._sentence(h), 2); } })($.iter(hits)))) {
      return "tail";
    }
    return null;
  }
});
_Said.__module__ = "freefall.live.echo";
_Said.__params__ = ["text", "played"];
const $default1_window = _ECHO_WINDOW_S;
TranscriptEcho = $.cls(class TranscriptEcho extends $.PyObject {
  __init__(window) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [window] = $.bindKw(arguments, ["window"]);
    if (window === undefined) window = $default1_window;
    const self = this;
    self.window = window;
    self.recent = [];
  }
  clear() {
    const self = this;
    $m.clear($.attr(self, "recent"));
  }
  note(text, now, played) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, now, played] = $.bindKw(arguments, ["text", "now", "played"]);
    if (played === undefined) played = true;
    const self = this;
    let said;
    said = _Said(text, $.kw({ played }));
    if ($.ge($.len(said.stems), _ECHO_FLOOR_WORDS)) {
      $m.append($.attr(self, "recent"), $.tup(now, said));
      $.delSlice($.attr(self, "recent"), null, $.neg(_ECHO_KEEP));
    }
  }
  verdict(text, now) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, now] = $.bindKw(arguments, ["text", "now"]);
    const self = this;
    let words, heard, verdict, _, reply, said, need, hits, answer, $t1, $t2;
    self.recent = (() => { const $r = []; for (const [t, w] of $.iter($.attr(self, "recent"))) { if (!$.le($.sub(now, t), self.window)) continue; $r.push($.tup(t, w)); } return $r; })();
    words = _words(text);
    if ((!$.t(words) || $.t(_says_stop(words)))) {
      return "user";
    }
    heard = (() => { const $r = []; for (const w of $.iter(words)) { $r.push(_stem(w)); } return $r; })();
    verdict = "user";
    for ([_, reply] of $.iter($.attr(self, "recent"))) {
      said = reply.stems;
      if (($.in_($.getitem(words, 0), _ANSWERS) && !$.eq($.getitem(said, 0), _stem($.getitem(words, 0))))) {
        continue;
      }
      need = $.max(_ECHO_FLOOR_WORDS, $.min(_ECHO_MIN_WORDS, $.len(said)));
      hits = _common(heard, said);
      answer = reply.hear(hits);
      if ($.lt($.len(hits), $.mul(_ECHO_COVER, $.len(heard)))) {
        continue;
      }
      if (((answer == null) && $.ge($.len(words), _ECHO_FLOOR_WORDS) && $.ge($.len(hits), need))) {
        verdict = "echo";
      } else {
        if (($.eq(answer, "tail") && $.t(reply.played) && $.eq(verdict, "user") && ($.ge($.len(words), _ECHO_FLOOR_WORDS) || ($.le(_TAIL_FLOOR_WORDS, ($t2 = $.len(words))) && $.eq($t2, $.len(hits)))))) {
          verdict = "tail";
        }
      }
    }
    return verdict;
  }
  is_echo(text, now) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, now] = $.bindKw(arguments, ["text", "now"]);
    const self = this;
    return $.eq(self.verdict(text, now), "echo");
  }
});
TranscriptEcho.__module__ = "freefall.live.echo";
TranscriptEcho.__params__ = ["window"];
export const $set = (name, value) => {
  switch (name) {
    case "_samples": _samples = value; break;
    case "_downsample": _downsample = value; break;
    case "_dot": _dot = value; break;
    case "_words": _words = value; break;
    case "word_count": word_count = value; break;
    case "_stem": _stem = value; break;
    case "_says_stop": _says_stop = value; break;
    case "_common": _common = value; break;
    case "_RATE": _RATE = value; break;
    case "_STRIDE": _STRIDE = value; break;
    case "_LAG": _LAG = value; break;
    case "_RESIDUAL": _RESIDUAL = value; break;
    case "PlaybackMatch": PlaybackMatch = value; break;
    case "_ECHO_WINDOW_S": _ECHO_WINDOW_S = value; break;
    case "_ECHO_MIN_WORDS": _ECHO_MIN_WORDS = value; break;
    case "_ECHO_FLOOR_WORDS": _ECHO_FLOOR_WORDS = value; break;
    case "_TAIL_FLOOR_WORDS": _TAIL_FLOOR_WORDS = value; break;
    case "_ECHO_COVER": _ECHO_COVER = value; break;
    case "_ECHO_KEEP": _ECHO_KEEP = value; break;
    case "_ECHO_MAX_WORDS": _ECHO_MAX_WORDS = value; break;
    case "_NO_SPACE": _NO_SPACE = value; break;
    case "_TOKENS": _TOKENS = value; break;
    case "_PERSON": _PERSON = value; break;
    case "_DOUBLE": _DOUBLE = value; break;
    case "_ANSWERS": _ANSWERS = value; break;
    case "_SENTENCE": _SENTENCE = value; break;
    case "_Said": _Said = value; break;
    case "TranscriptEcho": TranscriptEcho = value; break;
    default: throw new $.AttributeError(name);
  }
};
