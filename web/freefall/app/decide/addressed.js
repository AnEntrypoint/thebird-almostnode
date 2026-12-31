import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as re from "../../py/re.js";
export const __name__ = "freefall.decide.addressed";
export let REQUEST, WAKE, QUESTION, UNSURE, TO_A_PERSON, NAMED_PERSON, WAKE_WORDS, GREETINGS, FILLERS, COMPUTER_VERBS, SHARED_VERBS, COMPUTER_USES, ONLY_WITH_USES, WITH_MINE, NEEDS_A_THING, COMPUTER_WORDS, EVERYDAY_WORDS, ROLLED_BACK, COMPUTER_PHRASES, NOT_A_COMMAND, _IS, _CLAUSE, _OBJECT_ONLY, _AFTER_PRONOUN, _POINTERS, _DETERMINERS, PERSON_USES, REACHES, SECOND_PERSON, POLITE, WISH, WISH_A_THING, WH, CHAT, _PAST, MARKS, MODIFIERS, NOT_A_NAME, _SENTENCE, _WORD, _HYPHEN;
REQUEST = 0.85;
WAKE = REQUEST;
QUESTION = 0.65;
UNSURE = 0.3;
TO_A_PERSON = 0.2;
NAMED_PERSON = 0.1;
WAKE_WORDS = $.frozenset($.setOf("freefall"));
GREETINGS = $.frozenset($m.split("there hello hola ehi ciao hallo oi ola salut bonjour привет"));
FILLERS = $.frozenset($m.split("okay ok alright so um uh uhm er hmm hey hi yes yeah yep no nope now please just quickly then and also actually oh well right first next finally again sorry thanks great cool perfect fine good wow"));
COMPUTER_VERBS = $.frozenset($m.split("\n    click scroll bookmark zoom reload refresh archive rename screenshot mute unmute bold underline\n    italicize paste undo redo google browse navigate download upload install uninstall minimize\n    minimise maximize maximise zip unzip sync retweet upvote downvote highlight summarize summarise\n    translate facetime shuffle rewind duplicate unhide unpin compress insert indent format compose\n    draft attach unsubscribe search type toggle enable disable filter sort print crop resize rotate\n    proofread remind schedule reschedule forward reply email message text skip replay unfollow\n    favorite favourite compare resume\n    revert reinstall reboot relaunch reopen unarchive unsend unstar unflag transcribe dictate\n    spellcheck fullscreen rsvp repost\n    "));
SHARED_VERBS = $.frozenset($m.split("\n    open close quit exit find show display press enter write play pause stop start launch run move\n    copy cut save delete remove erase trash create add extract empty clear select fix correct change\n    edit update replace increase decrease raise lower reduce switch connect disconnect mark flag star\n    pin send tell call dial join share invite accept decline explain describe define read list count\n    calculate convert fill drag drop expand collapse center centre align go take bring pull put turn\n    make set check help visit subscribe follow block unblock lock unlock restart submit post publish\n    tweet order buy purchase pay transfer slow speed jump load merge split record capture note jot\n    answer respond approve reject dismiss repeat track hide look cancel see view use leave tap sign\n    log double get give keep end tidy roll export import restore preview recover reorder\n    "));
COMPUTER_USES = $.dictOf(["take", $.tup("me to", "me back", "a screenshot", "a screen shot", "a note", "notes")], ["bring", $.tup("up", "back up")], ["pull", $.tup("up")], ["look", $.tup("up", "for")], ["double", $.tup("click", "tap")]);
ONLY_WITH_USES = $.frozenset($.setOf("take", "bring", "pull", "look", "double"));
WITH_MINE = $.frozenset($.setOf("take", "bring", "pull", "look"));
NEEDS_A_THING = $.frozenset($.setOf("see", "use", "leave", "get", "give", "keep", "end", "tidy", "export", "import", "restore", "preview", "recover"));
COMPUTER_WORDS = $.frozenset($m.split("\n    page pages tab tabs app apps application browser website site link links url web internet online\n    file files folder folders document documents doc docs pdf spreadsheet sheet slide slides\n    presentation email emails mail inbox message messages chat chats thread channel dm texts\n    notification notifications screen desktop downloads video videos song songs music playlist\n    track tracks album episode episodes subtitles captions volume playback podcast podcasts\n    audiobook radio jazz calendar meeting meetings event events appointment appointments reminder\n    reminders timer cart checkout orders prices price results result reviews shipping options\n    settings setting mode brightness wallpaper keyboard layout font title paragraph sentence column\n    columns row rows cell cells bluetooth wifi network battery disturb photo photos picture pictures\n    screenshot image images icon tweet feed account profile notes draft drafts sidebar menu button\n    field toolbar bar bookmarks history fullscreen trash contacts spelling invoice highlighted\n    selected selection text gmail outlook safari chrome firefox finder spotify slack teams excel\n    powerpoint keynote notion figma youtube netflix whatsapp telegram discord terminal xcode maps\n    commit commits repo repository diff formatting indentation download\n    "));
EVERYDAY_WORDS = $.frozenset($m.split("\n    order code call calls display flight flights address directions recipe recipes basket build edit\n    edits calculator headphones speaker speakers monitor laptop computer printer webcam airpods\n    earbuds weather forecast reply replies module function functions spacing margins attachment\n    attachments disk\n    "));
ROLLED_BACK = $.frozenset($m.split("update updates upgrade change changes edit edits install version"));
COMPUTER_PHRASES = $.tup($.tup("external", "drive"), $.tup("hard", "drive"), $.tup("local", "server"), $.tup("on", "screen"));
NOT_A_COMMAND = $.frozenset($m.split("\n    is isn't was wasn't are aren't were weren't 's has hasn't had hadn't have haven't said says told\n    tells thinks thought did didn't does doesn't do don't will won't would wouldn't can can't could\n    couldn't should shouldn't might must may went goes got gets came comes made makes took takes left\n    wants wanted likes liked loves loved never always really closes opens starts ends late till until\n    from\n    "));
_IS = $.frozenset($m.split("is isn't was wasn't are aren't were weren't 's has had said says told"));
_CLAUSE = $.frozenset($m.split("that what how which if whether where who when why"));
_OBJECT_ONLY = $.frozenset($.setOf("it", "this", "that", "these", "those", "them", "all", "everything"));
_AFTER_PRONOUN = $.frozenset($.add($m.split("for to into in on as of please again up down off back later here there too aloud"), [","]));
_POINTERS = $.frozenset($m.split("my this these that those"));
_DETERMINERS = $.or_(_POINTERS, $.frozenset($m.split("the any next last latest unread new")));
PERSON_USES = $.dictOf(["go", $.tup("ahead", "away", "on", "home", "outside", "inside", "upstairs", "downstairs", "get", "and", "play", "out", "with", "easy", "to bed", "to sleep", "to school", "to work", "to class", "to church", "to the bathroom", "to the kitchen", "to the car", "to the store", "to the shop", "to the gym", "to the doctor", "to the dentist", "to the park", "to the beach", "to your", "to his", "to her", "to their")], ["turn", $.tup("left", "right", "around", "back", "over", "into")], ["make", $.tup("sure", "yourself", "up", "do", "friends", "a mess")], ["set", $.tup("the table", "off", "aside", "foot", "out for")], ["check", $.tup("this out", "it out", "that out", "out", "on", "with", "in")], ["stop", $.tup("it", "that", "talking", "fighting", "crying", "being", "doing", "there", "by", "worrying")], ["start", $.tup("without", "eating", "walking", "talking", "over", "with")], ["move", $.tup("over", "out", "in", "along", "on", "faster", "it")], ["play", $.tup("nice", "outside", "inside", "together", "with", "fair", "along", "dead", "it cool", "ball")], ["read", $.tup("the room", "between")], ["write", $.tup("it down", "that down", "this down", "down", "back")], ["send", $.tup("my love", "my regards", "him", "her", "them")], ["call", $.tup("it a day", "it a night", "it quits", "back", "him", "her", "them")], ["tell", $.tup("him", "her", "them", "us", "the truth", "me about")], ["show", $.tup("him", "her", "them", "us", "off")], ["put", $.tup("it down", "that down", "this down", "down", "away", "back", "up with")], ["help", $.tup("him", "her", "them", "us", "out", "yourself")], ["run", $.tup("away", "along", "home", "upstairs", "downstairs", "outside", "faster", "for")], ["jump", $.tup("in", "on the", "off", "over")], ["join", $.tup("us", "me")], ["pay", $.tup("attention", "him", "her", "them", "me", "it forward")], ["restore", $.tup("order", "peace", "calm", "faith", "trust")], ["get", $.tup("ready", "dressed", "up", "out", "in", "off", "over", "going", "lost", "away", "home", "here", "back to", "to bed", "to sleep", "to school", "to work", "a grip", "some", "well", "better", "along", "on with", "together", "him", "her", "them", "us")], ["give", $.tup("him", "her", "them", "us", "it", "up", "back", "in", "way", "me a hand", "me a break", "me a hug")], ["keep", $.tup("going", "quiet", "still", "calm", "up", "away", "out", "it down", "the change", "an eye", "in touch")], ["end", $.tup("it", "this", "that", "of")], ["recover", $.tup("from", "quickly", "soon")]);
REACHES = $.frozenset($.setOf("call", "text", "message", "email", "send", "ring", "ping", "phone", "facetime", "dial"));
SECOND_PERSON = $.frozenset($.setOf("you", "your", "yourself", "you're", "you'll", "yours", "u"));
POLITE = $.tup($.tup("can", "you"), $.tup("could", "you"), $.tup("would", "you"), $.tup("will", "you"), $.tup("can", "u"), $.tup("would", "you", "mind"), $.tup("i", "want", "you", "to"), $.tup("i", "need", "you", "to"), $.tup("i'd", "like", "you", "to"), $.tup("help", "me"), $.tup("go", "ahead", "and"));
WISH = $.tup($.tup("i", "want", "to"), $.tup("i'd", "like", "to"), $.tup("i", "would", "like", "to"));
WISH_A_THING = $.tup($.tup("i", "want"), $.tup("i'd", "like"), $.tup("i", "would", "like"));
WH = $.frozenset($.setOf("what", "what's", "whats", "when", "when's", "where", "where's", "which", "how", "who", "who's"));
CHAT = $.frozenset($m.split("you your you're yours we our we're us he his him she her they their them i i'm i've did didn't was were had"));
_PAST = $.frozenset($m.split("did didn't was were had"));
MARKS = $.frozenset($m.split("read unread important spam junk done complete completed favorite favourite starred"));
MODIFIERS = $.frozenset($m.split("last latest new old work home current own main other next first recent favorite favourite shared"));
NOT_A_NAME = $.or_($.or_(FILLERS, COMPUTER_WORDS), $.frozenset($.setOf("too", "thank", "now", "again", "though", "later")));
_SENTENCE = re.compile("[^.?!;]+");
_WORD = re.compile("[^\\W_]+(?:'[^\\W_]+)?|,");
export function _starts(words, phrase) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [words, phrase] = $.bindKw(arguments, ["words", "phrase"]);
  let p;
  p = $m.split(phrase);
  return $.eq($.slice(words, null, $.len(p)), p);
}
export function _imperative(words) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [words] = $.bindKw(arguments, ["words"]);
  let verb, rest, head, i, w, uses, back, ends, $t1;
  verb = ($.t(words) ? $.getitem(words, 0) : "");
  if ((!$.in_(verb, COMPUTER_VERBS) && !$.in_(verb, SHARED_VERBS))) {
    return UNSURE;
  }
  rest = (() => { const $r = []; for (const w of $.iter($.slice(words, 1))) { if (!!$.eq(w, ",")) continue; $r.push(w); } return $r; })();
  if (($.t($.slice(rest, null, 1)) && $.in_($.getitem(rest, 0), NOT_A_COMMAND))) {
    return UNSURE;
  }
  head = $.slice(rest, null, 3);
  for ([i, w] of $.iter($.enumerate($.slice(head, 1), 1))) {
    if (($.in_(w, _IS) && !$.t($.and_(_CLAUSE, $.setOf_($.slice(head, null, i)))))) {
      return UNSURE;
    }
  }
  if ($.any((function* ($first) { for (const p of $.iter($first)) { yield _starts(rest, p); } })($.iter(PERSON_USES.get(verb, $.tup()))))) {
    return TO_A_PERSON;
  }
  if (($.eq(verb, "put") && $.in_("away", $.slice(rest, null, 4)))) {
    return TO_A_PERSON;
  }
  if (($.eq(verb, "leave") && $.eq($.slice(rest, -2, -1), ["to"]) && $.in_($.getitem(rest, -1), $.tup("me", "us", "him", "her", "them")))) {
    return TO_A_PERSON;
  }
  if (($.in_(verb, REACHES) && $.eq($.slice(rest, null, 1), ["me"]))) {
    return TO_A_PERSON;
  }
  if ($.t($.and_(SECOND_PERSON, $.setOf_($m.split($m.replace($m.join(" ", rest), "thank you", " ")))))) {
    return TO_A_PERSON;
  }
  if ($.in_(verb, $.tup("sign", "log"))) {
    return ($.t(_account(rest)) ? REQUEST : UNSURE);
  }
  if ($.eq(verb, "roll")) {
    return ($.t(_roll_back(rest)) ? REQUEST : UNSURE);
  }
  uses = $.any((function* ($first) { for (const p of $.iter($first)) { yield _starts(rest, p); } })($.iter(COMPUTER_USES.get(verb, $.tup()))));
  if (($.in_(verb, ONLY_WITH_USES) && !$.t(uses))) {
    back = ($.t($t1 = $.eq($.slice(rest, null, 1), ["back"])) ? _names_a_thing(rest) : $t1);
    return (($.in_(verb, WITH_MINE) && ($.t(_pointed(rest)) || $.t(back))) ? REQUEST : UNSURE);
  }
  if (($.in_(verb, COMPUTER_VERBS) || $.t(uses))) {
    return REQUEST;
  }
  if (($.in_(verb, $.tup("mark", "flag")) && $.any((function* ($first) { for (const i of $.iter($first)) { yield ($.eq($.getitem(rest, i), "as") && $.in_($.getitem(rest, $.add(i, 1)), MARKS)); } })($.iter($.range(($.len(rest) - 1))))))) {
    return REQUEST;
  }
  if ($.t(_names_a_thing(rest))) {
    return REQUEST;
  }
  if ($.in_(verb, NEEDS_A_THING)) {
    return UNSURE;
  }
  ends = ($.eq($.len(rest), 1) || ($.gt($.len(rest), 1) && $.in_($.getitem(rest, 1), _AFTER_PRONOUN)) || $.eq($.slice(rest, 1, 3), ["out", "loud"]));
  if (($.t(rest) && $.in_($.getitem(rest, 0), _OBJECT_ONLY) && $.t(ends))) {
    return REQUEST;
  }
  return UNSURE;
}
export function _things(words) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [words] = $.bindKw(arguments, ["words"]);
  return (() => { const $r = $.setOf(); for (const [i, w] of $.iter($.enumerate(words))) { if (!!($.eq(w, "order") && $.t(i) && $.eq($.getitem(words, $.sub(i, 1)), "in"))) continue; $r.add(w); } return $r; })();
}
export function _after(words, i, starts) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [words, i, starts] = $.bindKw(arguments, ["words", "i", "starts"]);
  if (($.t(i) && $.in_($.getitem(words, $.sub(i, 1)), starts))) {
    return true;
  }
  return ($.gt(i, 1) && $.in_($.getitem(words, $.sub(i, 2)), starts) && $.in_($.getitem(words, $.sub(i, 1)), MODIFIERS));
}
export function _strong(words) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [words] = $.bindKw(arguments, ["words"]);
  if ($.t($.and_(COMPUTER_WORDS, _things(words)))) {
    return true;
  }
  return $.any((function* ($first) { for (const i of $.iter($first)) { yield $.in_($.tuple($.slice(words, i, $.add(i, 2))), COMPUTER_PHRASES); } })($.iter($.range(($.len(words) - 1)))));
}
export function _names_a_thing(words) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [words] = $.bindKw(arguments, ["words"]);
  let $t1;
  if ($.t(_strong(words))) {
    return true;
  }
  return $.any((function* ($first) { for (const [i, w] of $.iter($first)) { yield ($.t($t1 = $.in_(w, EVERYDAY_WORDS)) ? _after(words, i, _POINTERS) : $t1); } })($.iter($.enumerate(words))));
}
export function _pointed(words) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [words] = $.bindKw(arguments, ["words"]);
  let things, $t1;
  things = $.or_(COMPUTER_WORDS, EVERYDAY_WORDS);
  return $.any((function* ($first) { for (const [i, w] of $.iter($first)) { yield ($.t($t1 = $.in_(w, things)) ? _after(words, i, _POINTERS) : $t1); } })($.iter($.enumerate(words))));
}
export function _mine(words, strong_only) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [words, strong_only] = $.bindKw(arguments, ["words", "strong_only"]);
  if (strong_only === undefined) strong_only = false;
  let things, $t1;
  things = ($.t(strong_only) ? COMPUTER_WORDS : $.or_(COMPUTER_WORDS, EVERYDAY_WORDS));
  return $.any((function* ($first) { for (const [i, w] of $.iter($first)) { yield ($.t($t1 = $.in_(w, things)) ? _after(words, i, $.frozenset($.setOf("my"))) : $t1); } })($.iter($.enumerate(words))));
}
export function _account(rest) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rest] = $.bindKw(arguments, ["rest"]);
  let words, after, $t1;
  words = ($.in_($.slice(rest, null, 1), $.tup(["me"], ["back"])) ? $.slice(rest, 1) : rest);
  if ((!$.t(words) || !$.in_($.getitem(words, 0), $.tup("in", "out", "into", "on", "off")))) {
    return false;
  }
  after = $.slice(words, 1);
  while (($.t(after) && $.in_($.getitem(after, -1), $.tup("please", "now", "again", "here")))) {
    after = $.slice(after, null, -1);
  }
  if (!$.t(after)) {
    return true;
  }
  if ($.eq($.getitem(words, 0), "into")) {
    return _strong(after);
  }
  return ($.t($t1 = $.in_($.getitem(after, 0), $.tup("to", "of", "from", "into"))) ? _strong($.slice(after, 1)) : $t1);
}
export function _roll_back(rest) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [rest] = $.bindKw(arguments, ["rest"]);
  let target, $t1;
  if (!$.eq($.slice(rest, null, 1), ["back"])) {
    return false;
  }
  target = $.slice(rest, 1);
  return ($.t($t1 = _names_a_thing(target)) ? $t1 : $.bool($.and_(ROLLED_BACK, $.setOf_($.slice(target, null, 4)))));
}
export function _about_the_computer(body, wh) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [body, wh] = $.bindKw(arguments, ["body", "wh"]);
  let $t1, $t2, $t3;
  if ($.in_(wh, $.tup("who", "who's"))) {
    return _pointed(body);
  }
  if (($.in_(wh, $.tup("what", "which")) && $.t($.slice(body, null, 1)) && $.in_($.getitem(body, 0), COMPUTER_WORDS))) {
    return true;
  }
  if ($.any((function* ($first) { for (const [i, w] of $.iter($first)) { yield ($.t($t2 = $.in_(w, COMPUTER_WORDS)) ? ($.t($t1 = i) ? $.in_($.getitem(body, $.sub(i, 1)), _DETERMINERS) : $t1) : $t2); } })($.iter($.enumerate(body))))) {
    return true;
  }
  return $.any((function* ($first) { for (const [i, w] of $.iter($first)) { yield ($.t($t3 = $.in_(w, EVERYDAY_WORDS)) ? _after(body, i, _POINTERS) : $t3); } })($.iter($.enumerate(body))));
}
export function _sentence(words) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [words] = $.bindKw(arguments, ["words"]);
  let n, i, w, after, cue, rest, body;
  n = $.len(words);
  for ([i, w] of $.iter($.enumerate($.slice(words, null, 4)))) {
    if ($.in_(w, WAKE_WORDS)) {
      after = ($.lt($.add(i, 1), n) ? $.getitem(words, $.add(i, 1)) : ",");
      if (($.eq(after, ",") || (!$.in_(after, NOT_A_COMMAND) && !$.in_(after, $.tup("or", "and"))))) {
        if ($.all((function* ($first) { for (const x of $.iter($first)) { yield ($.in_(x, FILLERS) || $.eq(x, ",") || $.in_(x, GREETINGS)); } })($.iter($.slice(words, null, i))))) {
          return WAKE;
        }
      }
    }
  }
  if (($.gt(n, 2) && $.eq($.getitem(words, -2), ",") && $.in_($.getitem(words, -1), WAKE_WORDS))) {
    return WAKE;
  }
  i = 0;
  while (($.lt(i, n) && ($.in_($.getitem(words, i), FILLERS) || $.eq($.getitem(words, i), ",") || $.eq($.slice(words, i, $.add(i, 2)), ["like", ","])))) {
    i += 1;
  }
  words = $.slice(words, i);
  if (!$.t(words)) {
    return UNSURE;
  }
  if (($.gt($.len(words), 1) && $.eq($.getitem(words, 1), ","))) {
    return NAMED_PERSON;
  }
  if (($.gt($.len(words), 2) && $.eq($.getitem(words, -2), ",") && !$.in_($.getitem(words, -1), NOT_A_NAME))) {
    return NAMED_PERSON;
  }
  for (cue of $.iter(POLITE)) {
    if ($.eq($.tuple($.slice(words, null, $.len(cue))), cue)) {
      rest = $.slice(words, $.len(cue));
      while (($.t(rest) && $.in_($.getitem(rest, 0), $.tup("please", "just", ",")))) {
        rest = $.slice(rest, 1);
      }
      return _imperative(rest);
    }
  }
  for (cue of $.iter(WISH)) {
    if ($.eq($.tuple($.slice(words, null, $.len(cue))), cue)) {
      rest = $.slice(words, $.len(cue));
      return ($.t(_mine(rest)) ? _imperative(rest) : UNSURE);
    }
  }
  for (cue of $.iter(WISH_A_THING)) {
    if ($.eq($.tuple($.slice(words, null, $.len(cue))), cue)) {
      rest = $.slice(words, $.len(cue));
      if (($.t($.slice(rest, null, 1)) && $.in_($.getitem(rest, 0), $.tup("a", "an", "the")) && $.t($.and_(COMPUTER_WORDS, _things($.slice(rest, 1, 3)))))) {
        if (!$.t($.and_(SECOND_PERSON, $.setOf_(rest)))) {
          return REQUEST;
        }
      }
      return UNSURE;
    }
  }
  if ($.in_($.getitem(words, 0), WH)) {
    body = $.slice(words, 1);
    if (($.t(_about_the_computer(body, $.getitem(words, 0))) && !$.t($.and_($.setOf_(body), CHAT)))) {
      return QUESTION;
    }
    if (($.t(_mine(body, $.kw({ strong_only: true }))) && !$.t($.and_($.setOf_(body), $.sub(CHAT, _PAST))))) {
      return QUESTION;
    }
    return UNSURE;
  }
  return _imperative(words);
}
_HYPHEN = re.compile("\\b([^\\W_]+)-([^\\W_]+)\\b");
export function _join(m) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [m] = $.bindKw(arguments, ["m"]);
  let joined;
  joined = $m.lower($.add(m.group(1), m.group(2)));
  return (($.in_(joined, COMPUTER_WORDS) || $.in_(joined, COMPUTER_VERBS)) ? joined : m.group(0));
}
export function addressed(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let best, s, words, p;
  text = $m.replace($m.replace(text, "’", "'"), "‘", "'");
  text = _HYPHEN.sub(_join, text);
  best = null;
  for (s of $.iter(_SENTENCE.findall(text))) {
    words = _WORD.findall($m.lower(s));
    if ($.t(words)) {
      p = _sentence(words);
      best = ((best == null) ? p : $.max(best, p));
    }
  }
  return ((best == null) ? UNSURE : best);
}
export const $set = (name, value) => {
  switch (name) {
    case "_starts": _starts = value; break;
    case "_imperative": _imperative = value; break;
    case "_things": _things = value; break;
    case "_after": _after = value; break;
    case "_strong": _strong = value; break;
    case "_names_a_thing": _names_a_thing = value; break;
    case "_pointed": _pointed = value; break;
    case "_mine": _mine = value; break;
    case "_account": _account = value; break;
    case "_roll_back": _roll_back = value; break;
    case "_about_the_computer": _about_the_computer = value; break;
    case "_sentence": _sentence = value; break;
    case "_join": _join = value; break;
    case "addressed": addressed = value; break;
    case "REQUEST": REQUEST = value; break;
    case "WAKE": WAKE = value; break;
    case "QUESTION": QUESTION = value; break;
    case "UNSURE": UNSURE = value; break;
    case "TO_A_PERSON": TO_A_PERSON = value; break;
    case "NAMED_PERSON": NAMED_PERSON = value; break;
    case "WAKE_WORDS": WAKE_WORDS = value; break;
    case "GREETINGS": GREETINGS = value; break;
    case "FILLERS": FILLERS = value; break;
    case "COMPUTER_VERBS": COMPUTER_VERBS = value; break;
    case "SHARED_VERBS": SHARED_VERBS = value; break;
    case "COMPUTER_USES": COMPUTER_USES = value; break;
    case "ONLY_WITH_USES": ONLY_WITH_USES = value; break;
    case "WITH_MINE": WITH_MINE = value; break;
    case "NEEDS_A_THING": NEEDS_A_THING = value; break;
    case "COMPUTER_WORDS": COMPUTER_WORDS = value; break;
    case "EVERYDAY_WORDS": EVERYDAY_WORDS = value; break;
    case "ROLLED_BACK": ROLLED_BACK = value; break;
    case "COMPUTER_PHRASES": COMPUTER_PHRASES = value; break;
    case "NOT_A_COMMAND": NOT_A_COMMAND = value; break;
    case "_IS": _IS = value; break;
    case "_CLAUSE": _CLAUSE = value; break;
    case "_OBJECT_ONLY": _OBJECT_ONLY = value; break;
    case "_AFTER_PRONOUN": _AFTER_PRONOUN = value; break;
    case "_POINTERS": _POINTERS = value; break;
    case "_DETERMINERS": _DETERMINERS = value; break;
    case "PERSON_USES": PERSON_USES = value; break;
    case "REACHES": REACHES = value; break;
    case "SECOND_PERSON": SECOND_PERSON = value; break;
    case "POLITE": POLITE = value; break;
    case "WISH": WISH = value; break;
    case "WISH_A_THING": WISH_A_THING = value; break;
    case "WH": WH = value; break;
    case "CHAT": CHAT = value; break;
    case "_PAST": _PAST = value; break;
    case "MARKS": MARKS = value; break;
    case "MODIFIERS": MODIFIERS = value; break;
    case "NOT_A_NAME": NOT_A_NAME = value; break;
    case "_SENTENCE": _SENTENCE = value; break;
    case "_WORD": _WORD = value; break;
    case "_HYPHEN": _HYPHEN = value; break;
    default: throw new $.AttributeError(name);
  }
};
