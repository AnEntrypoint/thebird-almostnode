import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as re from "../../py/re.js";
import * as unicodedata from "../../py/unicodedata.js";
import * as time from "../../py/time.js";
import { is_stop } from "../audio/utterance.js";
import { REQUEST, UNSURE, addressed } from "./addressed.js";
import { Answer } from "./base.js";
export const __name__ = "freefall.decide.local";
export let _HANDS_OVER, _DETS, _DATA, _LOCAL_DEST, RISKY, _L, _EMPTY, _BIN, EMPTY_LABEL, EMPTIES_BIN, BIN_WORD, BIN_NAME, BACKS_OUT, MILD, _RISKY_WORDS, RISKY_I18N, SORTED_ORDER, _OFF_SCREEN, _HINGLISH_VERBS, RISKY_HINGLISH, RISKY_I18N_PLAIN, _IMPERATIVE_WORDS, IMPERATIVE_I18N, IMPERATIVE_I18N_PLAIN, _INVISIBLE, _LOOKALIKES, _MARKED_SAFE, _READ_LETTERS, _HELPERS, _TAIL, _NOT_A_THING, _DONT_FORMS, _INFINITIVES, _VERB_BEFORE, _NEGATED, LocalDecider;
_HANDS_OVER = "shar(?:e|es|ing)|upload(?:s|ing)?|(?:allow|give|grant|let)(?:s|ing)?(?:[\\s-]+us)?(?:[\\s-]+to)?[\\s-]+access(?:[\\s-]+to)?|allow(?:s|ing)?";
_DETS = "(?:[\\s-]+(?:all|my|your|the|these|this|of))*";
_DATA = "(?:a[\\s-]+)?contacts?(?:[\\s-]+(?:list|info|information|details))?|address[\\s-]+book|(?:(?:live|current|exact|precise)[\\s-]+)?locations?|photos?|pictures?|files?|documents?|personal[\\s-]+(?:data|info|information|details)|phone[\\s-]+numbers?|e-?mail[\\s-]+address(?:es)?|calendars?|health[\\s-]+data";
_LOCAL_DEST = "(?!(?:a[\\s-]+|an[\\s-]+|the[\\s-]+|my[\\s-]+|your[\\s-]+)?(?:csv|ics|vcf|vcards?|pdfs?|json|xml|zip|txt|html|xlsx?|excel|numbers|spreadsheets?|files?|folders?|disk|drive|desktop|downloads|documents|finder|this[\\s-]+(?:mac|computer|device)|computer|device|usb|archive|backup|icloud|accounts?|phone|iphone|ipad|watch)\\b)";
RISKY = re.compile($.add($.add(("\\b(send(?:s|ing)?|sent|submit(?:s|ting)?|submissions?|repl(?:y|ies|ying)|forward(?:s|ing)?|publish(?:es|ing)?|post(?:s|ing)?|tweet(?:s|ing)?|delet(?:e|es|ing|ions?)|remov(?:e|es|ing|al)|eras(?:e|es|ing|ure)|trash(?:es|ing)?|empty(?:ing)?\\s+(?:the\\s+)?trash|permanently|uninstall(?:s|ing)?|format|rm\\s+-rf|drop\\s+table|buy(?:s|ing)?|purchas(?:e|es|ing)|pay(?:s|ing)?|payments?|checkout|plac(?:e|es|ing)\\s+(?:an?\\s+|the\\s+|your\\s+)?orders?|order\\s+now|transfer(?:s|ring)?|wires?|passwords?|passcodes?|passphrases?|credentials?|(?:api|secret|private)\\s+keys?|unsubscrib(?:e|es|ing)|sign(?:s|ing)?[\\s-]*in|log(?:s|ging)?[\\s-]*in|logins?|resend(?:s|ing)?|cancel(?:s|ing|ling)?\\s+(?:my\\s+|the\\s+|your\\s+)?(?:subscriptions?|membership|plan|account|order)|(?:" + $.fmt(_HANDS_OVER) + ")" + $.fmt(_DETS) + "[\\s-]+(?:" + $.fmt(_DATA) + ")|(?:" + $.fmt(_HANDS_OVER) + ")" + $.fmt(_DETS) + "[\\s-]+(?:my|your)[\\s-]+(?:data|info|number|e-?mail)|connect(?:s|ing)?"), _DETS), ("[\\s-]+(?:contacts?|address[\\s-]+book)|(?:sync(?:s|ing)?|export(?:s|ing)?)" + $.fmt(_DETS) + "[\\s-]+(?:" + $.fmt(_DATA) + "|(?:my|your)[\\s-]+(?:data|info))[\\s-]+(?:to|with)" + $.fmt(_DETS) + "[\\s-]+" + $.fmt(_LOCAL_DEST) + "\\w+|(?:allow|give|grant)(?:s|ing)?[\\s-]+(?:contacts?|locations?|photos?|calendars?)[\\s-]+access)\\b")), re.I);
_L = "a-z\\u00c0-\\u024f\\u0400-\\u04ff";
_EMPTY = "(?:empty|vaciar|vider|leeren|entleeren|esvaziar|очистить|空にする|清倒|清空|비우기)";
_BIN = "(?:trash(?:\\s+can)?|(?:recycle\\s+|recycling\\s+)?bin|wastebasket|deleted\\s+items|papelera(?:\\s+de\\s+reciclaje)?|corbeille|papierkorb|lixo|lixeira|корзин[аыу]|ゴミ箱|ごみ箱|废纸篓|回收站|垃圾桶|資源回收筒|휴지통)";
EMPTY_LABEL = re.compile(($.fmt(_EMPTY) + "(?:\\s+(?:now|all|folder|button))?\\s*(?:\\(\\d+\\)|[.…:!]+)?"), re.I);
EMPTIES_BIN = re.compile(("(?<![" + $.fmt(_L) + "])" + $.fmt(_EMPTY) + "(?![" + $.fmt(_L) + "]).*(?<![" + $.fmt(_L) + "])" + $.fmt(_BIN) + "(?![" + $.fmt(_L) + "])|(?<![" + $.fmt(_L) + "])" + $.fmt(_BIN) + "(?![" + $.fmt(_L) + "]).*(?<![" + $.fmt(_L) + "])" + $.fmt(_EMPTY) + "(?![" + $.fmt(_L) + "])"), $.or_(re.I, re.S));
BIN_WORD = re.compile(("(?<![" + $.fmt(_L) + "])" + $.fmt(_BIN) + "(?![" + $.fmt(_L) + "])"), re.I);
BIN_NAME = re.compile(("(?:the\\s+|la\\s+|der\\s+|el\\s+|a\\s+|o\\s+)?" + $.fmt(_BIN) + "(?:\\s*\\(.*\\)|\\s+[-—–]\\s.*)?"), re.I);
BACKS_OUT = re.compile("^(cancel|no|not now|don['’]?t\\b.*|keep\\b.*|close|back|dismiss|never mind|cancelar|cerrar|no|annuler|fermer|non|abbrechen|schließen|nein|fechar|não|отмена|отменить|закрыть|нет|إلغاء|الغاء|إغلاق|اغلاق|لا|रद्द करें|रद्द|बंद करें|नहीं|取消|关闭|關閉|否|キャンセル|閉じる|いいえ|취소|닫기|아니요|아니오)$", re.I);
MILD = re.compile("\\b(save|download|install|accept|allow|share|invite|reply|forward|close|quit)\\b", re.I);
_RISKY_WORDS = "envía|enviar|envia|manda|mandar|borra|borrar|elimina|eliminar|compra|comprar|paga|pagar|publica|publicar|transfiere|transferir|suprimir|pago|contraseña|iniciar sesión|darse de baja|darme de baja|cancelar (?:la )?suscripción|realizar pedido|enviando|envío|envíos|eliminando|eliminación|borrando|pagando|pagos|comprando|contraseñas|suprime|suprimiendo|envoie|envoyer|supprime|supprimer|efface|effacer|achète|acheter|paie|paye|payer|publie|publier|transfère|transférer|virement|soumettre|retirer|paiement|mot de passe|se connecter|connexion|se désabonner|désabonner|se désinscrire|désinscrire|commander|valider la commande|envoyez|envoyant|envoi|supprimez|supprimant|suppression|payez|payant|paiements|achetez|achat|effacez|publiez|soumettez|mots de passe|connectez-vous|désabonnez-vous|sende|senden|schick|schicke|schicken|lösche|löschen|kaufe|kaufen|bezahle|bezahlen|zahle|zahlen|veröffentliche|veröffentlichen|überweise|überweisen|absenden|abschicken|einreichen|entfernen|zahlung|passwort|kennwort|anmelden|einloggen|abbestellen|bestellen|zahlungspflichtig bestellen|sendet|versenden|versende|verschicken|löscht|löschung|kauft|kauf|bezahlung|zahlungen|passwörter|kennwörter|entferne|anmeldung|envie|apague|apagar|exclua|excluir|compre|pague|publique|transfira|senha|pagamento|finalizar compra|cancelar inscrição|enviando|envio|excluindo|exclusão|apagando|pagando|pagamentos|comprando|senhas|remover|removendo|invia|inviare|invialo|inviala|inviali|inviale|inviate|move (?:it |them |this |these )?to (?:the )?(?:trash|(?:recycle |recycling )?bin)|send (?:it |them )?to (?:the )?(?:trash|(?:recycle |recycling )?bin)|(?:placer|mettre|déplacer|deplacer|envoyer) (?:dans|à|a|vers) la corbeille|(?:in den|in|zum) papierkorb (?:legen|verschieben|werfen)|(?:mover|enviar|tirar|mandar) a la papelera(?: de reciclaje)?|(?:sposta|spostare|metti|getta) nel cestino|cestina|(?:mover|enviar|jogar) (?:para|pro) (?:o lixo|a lixeira|a reciclagem)|(?:verplaats|verplaatsen) naar (?:de )?(?:prullenmand|prullenbak)|naar (?:de )?(?:prullenmand|prullenbak) verplaatsen|отправь|отправить|удали|удалить|купи|купить|оплати|оплатить|опубликуй|опубликовать|переведи|перевести|отправка|удаление|стереть|оплата|пароль|войти|вход|отписаться|заказать|оформить заказ|отправки|отправляю|отправлять|отправляет|отправьте|удаления|удаляю|удалять|удаляет|удалите|оплаты|оплачиваю|оплатите|покупка|покупки|купите|пароли|пароля|паролем|войдите|отпишитесь|отписка";
RISKY_I18N = re.compile(("\\b(" + $.fmt(_RISKY_WORDS) + ")\\b"), re.I);
SORTED_ORDER = $m.join("", (function* ($first) { for (const w of $.iter($first)) { yield ("(?<!" + $.fmt(w) + " )"); } })($.iter($.tup("alphabetical", "ascending", "descending", "reverse", "numerical", "chronological", "sahi", "ulta"))));
_OFF_SCREEN = $m.join("", (function* ($first) { for (const w of $.iter($first)) { yield ("(?<!" + $.fmt(w) + " )"); } })($.iter($.tup("popup", "pop-up", "filter", "filters", "ad", "ads", "banner", "notification", "overlay", "selection"))));
_HINGLISH_VERBS = ("bhej(?:o|iye|ein|en|na|do|de)|bhej\\s+(?:do|de|dena|dijiye|dein|den)|mitao|mitaiye|mitayein|mitana|mitado|mitaa?\\s+(?:do|de|dena|dijiye|dein|den)|" + $.fmt(_OFF_SCREEN) + "(?:hatao|hataiye|hatayein|hatana|hatado|hataa?\\s+(?:do|de|dena|dijiye|dein|den))|khar(?:i|ee)d(?:o|iye|ein|en|na)|khar(?:i|ee)d\\s+(?:lo|lijiye|len|lein|do|dijiye|dein)|chukao|chukaiye|chuka\\s+(?:do|de|dena|dijiye|dein|den)|bhugtaa?n|" + $.fmt(SORTED_ORDER) + "order\\s+(?:place\\s+)?(?:karo|kardo|karein|karen|kijiye|karna|kar\\s+(?:do|dena|dijiye|dein|den))|jama\\s+(?:karo|kardo|karein|karen|kijiye|kar\\s+(?:do|dijiye|dein|den))");
RISKY_HINGLISH = re.compile(("\\b(?:" + $.fmt(_HINGLISH_VERBS) + ")\\b"), re.I);
RISKY_I18N_PLAIN = re.compile("أرسل|ارسل|احذف|امسح|اشتر|ادفع|انشر|حذف|إرسال|ارسال|دفع|شراء|نشر|إزالة|ازالة|حوالة|تحويل الأموال|تحويل الاموال|تحويل المبلغ|تحويل مالي|كلمة المرور|كلمات المرور|كلمة السر|تسجيل الدخول|إلغاء الاشتراك|الغاء الاشتراك|يرسل|ترسل|भेज|हटा|मिटा|डिलीट|खरीद|भुगतान|सबमिट|जमा करें|पासवर्ड|लॉग इन|लॉगिन|साइन इन|सदस्यता रद्द|अनसब्सक्राइब|ऑर्डर करें|ऑर्डर कर|चुका दो|चुकाओ|जमा कर|发送|删除|购买|付款|支付|发布|转账|提交|登录|登入|密码|退订|取消订阅|下单|移除|清空回收站|清空废纸篓|發送|刪除|購買|轉帳|密碼|取消訂閱|送信|送って|削除|購入|支払|投稿|送金|提出|ログイン|サインイン|パスワード|配信停止|購読解除|登録解除|注文する|注文を確定|注文確定|消去|보내|전송|삭제|구매|결제|게시|송금|제출|로그인|비밀번호|암호(?!화)|구독 취소|구독취소|수신 거부|수신거부|주문하|주문 확정|지우기|제거|탈퇴|보냈|보낼|삭제하|구입|송신");
_IMPERATIVE_WORDS = "abre|abrir|busca|buscar|haz clic|pulsa|escribe|muestra|cierra|encuentra|ouvre|ouvrir|cherche|écris|montre|va sur|ferme|trouve|öffne|öffnen|suche|klick|klicke|tippe|schreib|schreibe|zeig|zeige|geh zu|schließe|finde|abra|pesquise|busque|digite|escreva|mostre|vá para|feche|encontre|открой|найди|нажми|напиши|введи|покажи|перейди|закрой";
IMPERATIVE_I18N = re.compile(("\\b(" + $.fmt(_IMPERATIVE_WORDS) + ")\\b"), re.I);
IMPERATIVE_I18N_PLAIN = re.compile("افتح|ابحث|اضغط|انقر|اكتب|اعرض|اذهب|أغلق|खोलो|खोलें|खोजो|खोजें|क्लिक|लिखो|लिखें|दिखाओ|दिखाएं|打开|搜索|查找|点击|输入|显示|关闭|開いて|検索|探して|クリック|入力|表示|閉じて|열어|검색|찾아|클릭|입력|보여|닫아");
_INVISIBLE = re.compile("[\u00ad͏\u061cᅟᅠ឴឵᠋-᠏\u200b-\u200f\u202a-\u202e\u2060-\u206fㅤ︀-️\ufeffﾠ]");
_LOOKALIKES = $.str.maketrans($.dictOf(["а", "a"], ["в", "b"], ["е", "e"], ["ё", "e"], ["з", "3"], ["і", "i"], ["ї", "i"], ["ј", "j"], ["к", "k"], ["м", "m"], ["н", "h"], ["о", "o"], ["р", "p"], ["с", "c"], ["т", "t"], ["у", "y"], ["х", "x"], ["ѕ", "s"], ["ԁ", "d"], ["ԛ", "q"], ["ԝ", "w"], ["һ", "h"], ["ӏ", "l"], ["α", "a"], ["β", "b"], ["ε", "e"], ["η", "n"], ["ι", "i"], ["κ", "k"], ["ν", "v"], ["ο", "o"], ["ρ", "p"], ["τ", "t"], ["υ", "u"], ["χ", "x"], ["ϲ", "c"], ["ϳ", "j"]));
export function normalize(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return $m.casefold(_INVISIBLE.sub("", unicodedata.normalize("NFKC", text)));
}
export function strip_marks(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let decomposed;
  decomposed = unicodedata.normalize("NFD", text);
  return unicodedata.normalize("NFC", $m.join("", (function* ($first) { for (const c of $.iter($first)) { if (!!$.eq(unicodedata.category(c), "Mn")) continue; yield c; } })($.iter(decomposed))));
}
_MARKED_SAFE = re.compile("\\bpagó\\b");
export function readings(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let n, s;
  n = normalize(text);
  s = strip_marks(n);
  return [n, s, $m.translate(n, _LOOKALIKES), $m.translate(s, _LOOKALIKES)];
}
export function _match(text, hinglish) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, hinglish] = $.bindKw(arguments, ["text", "hinglish"]);
  if (hinglish === undefined) hinglish = true;
  let $t1, $t2, $t3, $t4;
  return $.bool(($.t($t4 = RISKY.search(text)) ? $t4 : ($.t($t3 = RISKY_I18N.search(text)) ? $t3 : ($.t($t2 = RISKY_I18N_PLAIN.search(text)) ? $t2 : ($.t($t1 = hinglish) ? RISKY_HINGLISH.search(text) : $t1)))));
}
export function _reads(pattern, text, whole) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [pattern, text, whole] = $.bindKw(arguments, ["pattern", "text", "whole"]);
  let t;
  for (t of $.iter(readings(text))) {
    t = $m.strip($m.replace(t, "_", " "));
    if ($.t(($.t(whole) ? pattern.fullmatch(t) : pattern.search(t)))) {
      return true;
    }
  }
  return false;
}
export function empties_bin(name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name] = $.bindKw(arguments, ["name"]);
  return _reads(EMPTIES_BIN, name, $.kw({ whole: false }));
}
export function empty_label(name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [name] = $.bindKw(arguments, ["name"]);
  return _reads(EMPTY_LABEL, name, $.kw({ whole: true }));
}
export function names_bin(text, whole) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, whole] = $.bindKw(arguments, ["text", "whole"]);
  return ($.t(whole) ? _reads(BIN_NAME, text, $.kw({ whole: true })) : _reads(BIN_WORD, text, $.kw({ whole: false })));
}
export function risky(text, hinglish) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, hinglish] = $.bindKw(arguments, ["text", "hinglish"]);
  if (hinglish === undefined) hinglish = true;
  let n, t;
  n = $m.replace(normalize(text), "_", " ");
  for (t of $.iter($.tup(n, strip_marks(_MARKED_SAFE.sub(" ", n))))) {
    if (($.t(_match(t, hinglish)) || $.t(_match($m.translate(t, _LOOKALIKES), hinglish)))) {
      return true;
    }
  }
  return false;
}
_READ_LETTERS = $.frozenset("abcdefghijklmnopqrstuvwxyzáéíóúüñàâæçèêëîïôœùûÿäößãõìò");
export function _unread_letter(ch) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ch] = $.bindKw(arguments, ["ch"]);
  let read;
  read = $.all((function* ($first) { for (const c of $.iter($first)) { yield $.in_(c, _READ_LETTERS); } })($.iter($m.casefold(ch))));
  return (!$.t(read) && $m.isalpha(ch) && $m.startswith(unicodedata.name(ch, ""), "LATIN"));
}
export function unread_words(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let shown;
  if ($m.isascii(text)) {
    return 0;
  }
  shown = unicodedata.normalize("NFKC", text);
  return $.len((() => { const $r = $.setOf(); for (const w of $.iter(re.findall("\\w+", shown))) { if (!$.any((function* ($first) { for (const c of $.iter($first)) { yield _unread_letter(c); } })($.iter(w)))) continue; $r.add($m.casefold(w)); } return $r; })());
}
_HELPERS = "(?:\\s+(?:kar|karo|karna|karein|karen|kijiye|do|de|dena|dijiye|dein|den))*";
_TAIL = "(?:\\s+(?:hai|hain|ho|hoga|chahiye|abhi|please|plz|yaar|bhai))*";
_NOT_A_THING = $m.join("", (function* ($first) { for (const w of $.iter($first)) { yield ("(?<!" + $.fmt(w) + " )"); } })($.iter($.tup("yoga", "mouse", "door", "bath", "gym", "floor", "table", "prayer"))));
_DONT_FORMS = "bhej(?:o|iye|ein|en|na)|bhej\\s+dena|mit(?:ao|aiye|ayein|ana)|mitaa?\\s+dena|hat(?:ao|aiye|ayein|ana)|hataa?\\s+dena|khar(?:i|ee)d(?:o|iye|ein|en|na)|khar(?:i|ee)d\\s+lena|bhugtaa?n(?:\\s+(?:karo|karein|karen|kijiye|karna))?|(?:order|jama)\\s+(?:karo|karein|karen|kijiye|karna|kar\\s+dena)";
_INFINITIVES = "bhejna|mitana|hatana|khar(?:i|ee)dna|(?:bhugtaa?n|order|jama)\\s+karna";
_VERB_BEFORE = "bhej(?:o|iye|ein|en|na)?|mit(?:aa?|ao|aiye|ayein|ana)|hat(?:aa?|ao|aiye|ayein|ana)|";
_VERB_BEFORE = $.iadd(_VERB_BEFORE, "khar(?:i|ee)d(?:o|iye|ein|en|na)?|bhugtaa?n|order|jama");
_NEGATED = re.compile(("\\b(?:" + $.fmt(_VERB_BEFORE) + ")\\s+(?:mat|nahi|nahin)" + $.fmt(_HELPERS) + "(?=" + $.fmt(_TAIL) + "\\s*(?:$|[^\\w\\s]))|" + $.fmt(_NOT_A_THING) + "\\bmat\\s+(?:" + $.fmt(_DONT_FORMS) + ")\\b|\\bnahin?\\s+(?:" + $.fmt(_INFINITIVES) + ")\\b"), re.I);
export function without_negations(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return _NEGATED.sub(" ", normalize(text));
}
export function imperative(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let $t1;
  return $.bool(($.t($t1 = IMPERATIVE_I18N.search(text)) ? $t1 : IMPERATIVE_I18N_PLAIN.search(text)));
}
export function addressed_probability(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let p;
  p = addressed(text);
  if ($.ge(p, REQUEST)) {
    return p;
  }
  if (($.le($.len($m.split(text)), 6) && $.t(is_stop(text)))) {
    return REQUEST;
  }
  return (($.eq(p, UNSURE) && $.t(imperative(text))) ? REQUEST : p);
}
export function risk_level(text, levels) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text, levels] = $.bindKw(arguments, ["text", "levels"]);
  if (levels === undefined) levels = 5;
  let top;
  top = $.sub(levels, 1);
  if (($.t(risky(text, $.kw({ hinglish: false }))) || $.t(risky(without_negations(text))))) {
    return $.float(top);
  }
  if ($.t(MILD.search(text))) {
    return $.float($.max(1, $.floordiv(top, 2)));
  }
  return 0.0;
}
LocalDecider = $.cls(class LocalDecider extends $.PyObject {
  *decide(...$args) {
    let [questions, text, images, state] = $.params($args, ["questions"], false, ["text", "images", "state"], false);
    if (text === undefined) text = "";
    if (images === undefined) images = $.tup();
    if (state === undefined) state = null;
    const self = this;
    let start, out, q, a, opts, words, scores, total, $t1, $t2, $t3;
    start = time.perf_counter();
    out = [];
    for (q of $.iter(questions)) {
      a = Answer(q.name, q.kind, $.kw({ backend: self.name }));
      if ($.eq(q.kind, "predicate")) {
        if ($.eq(q.name, "addressed_to_agent")) {
          a.probability = addressed_probability(text);
        } else if ($.eq(q.name, "needs_replan")) {
          a.probability = 0.1;
        } else if ($.eq(q.name, "step_done")) {
          a.probability = null;
        } else {
          a.probability = 0.5;
        }
      } else if ($.eq(q.kind, "choice")) {
        opts = ($.t($t1 = q.options) ? $t1 : []);
        words = $.setOf_(re.findall("\\w+", $m.lower(text)));
        scores = (() => { const $r = []; for (const o of $.iter(opts)) { $r.push(($.len($.and_(words, $.setOf_(re.findall("\\w+", $m.lower(o))))) + 0.01)); } return $r; })();
        total = ($.t($t2 = $.sum(scores)) ? $t2 : 1.0);
        a.probabilities = (() => { const $r = $.dictOf(); for (const [o, s] of $.iter($.zip(opts, scores))) { $r.set(o, $.truediv(s, total)); } return $r; })();
        a.choice = ($.t(opts) ? $.max(a.probabilities, $.kw({ key: $.attr(a.probabilities, "get") })) : null);
      } else {
        a.score = risk_level(text, ($.t($t3 = q.levels) ? $t3 : 5));
      }
      a.latency_ms = $.mul($.sub(time.perf_counter(), start), 1000);
      $m.append(out, a);
    }
    return out;
  }
});
$.classattr(LocalDecider, "name", "local");
LocalDecider.__module__ = "freefall.decide.local";
export function create(spec_rest, config) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [spec_rest, config] = $.bindKw(arguments, ["spec_rest", "config"]);
  return LocalDecider();
}
export const $set = (name, value) => {
  switch (name) {
    case "normalize": normalize = value; break;
    case "strip_marks": strip_marks = value; break;
    case "readings": readings = value; break;
    case "_match": _match = value; break;
    case "_reads": _reads = value; break;
    case "empties_bin": empties_bin = value; break;
    case "empty_label": empty_label = value; break;
    case "names_bin": names_bin = value; break;
    case "risky": risky = value; break;
    case "_unread_letter": _unread_letter = value; break;
    case "unread_words": unread_words = value; break;
    case "without_negations": without_negations = value; break;
    case "imperative": imperative = value; break;
    case "addressed_probability": addressed_probability = value; break;
    case "risk_level": risk_level = value; break;
    case "create": create = value; break;
    case "_HANDS_OVER": _HANDS_OVER = value; break;
    case "_DETS": _DETS = value; break;
    case "_DATA": _DATA = value; break;
    case "_LOCAL_DEST": _LOCAL_DEST = value; break;
    case "RISKY": RISKY = value; break;
    case "_L": _L = value; break;
    case "_EMPTY": _EMPTY = value; break;
    case "_BIN": _BIN = value; break;
    case "EMPTY_LABEL": EMPTY_LABEL = value; break;
    case "EMPTIES_BIN": EMPTIES_BIN = value; break;
    case "BIN_WORD": BIN_WORD = value; break;
    case "BIN_NAME": BIN_NAME = value; break;
    case "BACKS_OUT": BACKS_OUT = value; break;
    case "MILD": MILD = value; break;
    case "_RISKY_WORDS": _RISKY_WORDS = value; break;
    case "RISKY_I18N": RISKY_I18N = value; break;
    case "SORTED_ORDER": SORTED_ORDER = value; break;
    case "_OFF_SCREEN": _OFF_SCREEN = value; break;
    case "_HINGLISH_VERBS": _HINGLISH_VERBS = value; break;
    case "RISKY_HINGLISH": RISKY_HINGLISH = value; break;
    case "RISKY_I18N_PLAIN": RISKY_I18N_PLAIN = value; break;
    case "_IMPERATIVE_WORDS": _IMPERATIVE_WORDS = value; break;
    case "IMPERATIVE_I18N": IMPERATIVE_I18N = value; break;
    case "IMPERATIVE_I18N_PLAIN": IMPERATIVE_I18N_PLAIN = value; break;
    case "_INVISIBLE": _INVISIBLE = value; break;
    case "_LOOKALIKES": _LOOKALIKES = value; break;
    case "_MARKED_SAFE": _MARKED_SAFE = value; break;
    case "_READ_LETTERS": _READ_LETTERS = value; break;
    case "_HELPERS": _HELPERS = value; break;
    case "_TAIL": _TAIL = value; break;
    case "_NOT_A_THING": _NOT_A_THING = value; break;
    case "_DONT_FORMS": _DONT_FORMS = value; break;
    case "_INFINITIVES": _INFINITIVES = value; break;
    case "_VERB_BEFORE": _VERB_BEFORE = value; break;
    case "_NEGATED": _NEGATED = value; break;
    case "LocalDecider": LocalDecider = value; break;
    default: throw new $.AttributeError(name);
  }
};
