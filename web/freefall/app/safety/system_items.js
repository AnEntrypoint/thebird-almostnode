import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as re from "../../py/re.js";
import { normalize, readings } from "../decide/local.js";
export const __name__ = "freefall.safety.system_items";
export let EFFECTS, SYSTEM_ACTIONS, NOT_PRESSED, _TITLES, TITLES, PC_TITLES, MAC_TITLES, SYSTEM_UI, ABOUT_THIS_MAC, SYSTEM_DIALOG, _IDS, _ID, _POWER, MAC_CHORDS, WINDOWS_CHORDS, LINUX_CHORDS, CHORDS, _REQUEST, REQUEST, _TRIM;
EFFECTS = $.dictOf(["log out", "logs the user out"], ["lock", "locks the screen"], ["sleep", "puts the computer to sleep"], ["restart", "restarts the computer"], ["shut down", "shuts the computer down"], ["force quit", "force quits an app"]);
SYSTEM_ACTIONS = $.tuple(EFFECTS);
NOT_PRESSED = $.setOf("cell", "text", "field");
export function _compile(parts, whole) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [parts, whole] = $.bindKw(arguments, ["parts", "whole"]);
  let out, action, alts, body;
  out = $.dictOf();
  for ([action, alts] of $.iter(parts.items())) {
    body = $m.join("|", (function* ($first) { for (const a of $.iter($first)) { yield normalize(a); } })($.iter(alts)));
    $.setitem(out, action, re.compile(($.t(whole) ? ("(?:" + $.fmt(body) + ")") : body)));
  }
  return out;
}
_TITLES = $.dictOf(["log out", ["log ?out(?: .+)?", "log ?off", "(?:.+ )?abmelden", "fermer la session(?: de .+)?", "se deconnecter", "deconnexion", "cerrar (?:la )?sesion(?: de .+)?", "(?:encerrar|terminar) (?:a )?sessao(?: de .+)?", "sair da sessao", "logout(?: (?:di|da) .+)?", "esci dall'account", "disconnetti", "log (?:.+ )?uit", "afmelden", "wyloguj(?: sie)?(?::? .+)?", "(?:.+ )?oturumu(?:nu)? kapat", "c[iı]k[iı]s yap", "завершить сеанс(?: .+)?", "выйти из системы", "выход из системы", "вийти з системи", "вийти з облікового запису(?: .+)?", "вийти: .+", "завершити сеанс(?: .+)?", "تسجيل (?:ال)?خروج(?: .+)?", "(?:.+ )?लॉग आउट(?: करें)?", "साइन आउट(?: करें)?", "退出登录.*", "注销.*", "登出.*", "註銷.*", ".*をログアウト", "ログアウト", "サインアウト", "(?:.+ )?로그아웃"]], ["lock", ["lock(?: (?:the )?(?:screen|computer|pc))?", "(?:bildschirm )?sperren", "verrouiller(?: l'ecran)?", "bloquear(?: (?:la |a |o )?(?:pantalla|tela|ecra))?", "blocca(?: schermo)?", "vergrendel(?:en)?(?: scherm)?", "scherm vergrendelen", "zablokuj(?: ekran)?", "(?:ekran[iı] )?kilitle", "заблокировать(?: экран)?", "заблокувати(?: екран)?", "замкнути екран", "قفل(?: الشاشة)?", "تأمين", "(?:स्क्रीन )?लॉक(?: करें)?", "锁定屏幕", "鎖定螢幕", "锁屏", "锁定", "鎖定", "画面をロック", "ロック", "(?:화면 )?잠금"]], ["sleep", ["sleep", "suspend", "hibernate", "ruhezustand", "bereitschaft", "energie sparen", "standby", "suspendre(?: l'activite)?", "mettre en veille", "veille(?: prolongee)?", "reposo", "repouso", "suspender", "hibernar", "sospendi", "sluimer(?:stand)?", "slaapstand", "uspij", "hibernacja", "uyut", "uyku", "режим сна", "спящий режим", "гибернация", "режим сну", "сплячий режим", "заснути", "سكون", "السكون", "[إا]سبات", "स्लीप(?: करें)?", "睡眠", "休眠", "待机", "スリープ", "休止状態", "잠자기", "절전"]], ["restart", ["restart(?: (?:the )?(?:computer|mac|pc))?", "reboot", "neustart", "neu starten", "redemarrer", "reiniciar", "riavvia(?: il sistema)?", "herstart", "opnieuw opstarten", "uruchom ponownie", "yeniden baslat", "перезагрузить", "перезагрузка", "перезавантажити", "перезапустити", "[إا]عادة (?:ال)?تشغيل", "रीस्टार्ट(?: करें)?", "पुनः प्रारंभ करें", "पुनरारंभ करें", "重新启动", "重启", "重新開機", "重新啟動", "再起動", "재시동", "다시 시작", "재시작"]], ["shut down", ["shut ?down", "power off", "turn off (?:the )?(?:computer|mac|pc)", "ausschalten", "herunterfahren", "eteindre", "arreter le systeme", "apagar(?: (?:el )?equipo)?", "desligar", "spegni", "arresta il sistema", "zet uit", "uitschakelen", "wy[lł]acz", "zamknij system", "(?:sistemi|bilgisayar[iı]) kapat", "выключить", "завершение работы", "завершить работу", "вимкнути", "завершити роботу", "завершення роботи", "[إا]يقاف (?:ال)?تشغيل", "शट डाउन(?: करें)?", "关机", "關機", "システム終了", "シャットダウン", "電源を切る", "시스템 종료"]], ["force quit", ["force quit(?: .+)?", "sofort beenden(?: .+)?", "forcer (?:a )?quitter(?: .+)?", "forcer la fermeture(?: .+)?", "forzar (?:la )?salida(?: .+)?", "forzar cierre", "forcar (?:o )?(?:encerrar|encerramento|saida)(?: .+)?", "uscita forzata(?: .+)?", "forza uscita", "forceer stop(?:pen)?(?: .+)?", "geforceerd stoppen", "wymus koniec(?: .+)?", "zorla c[iı]k(?: .+)?", "zorla kapat", "завершить принудительно(?: .+)?", "принудительно завершить(?: .+)?", "примусово завершити(?: .+)?", "завершити примусово(?: .+)?", "فرض الإنهاء", "فرض الانهاء", "[إا]نهاء [إا]جباري", "बलपूर्वक (?:बंद करें|छोड़ें)", "फ़ोर्स क्विट", "强制退出.*", "強制結束.*", "強制終了.*", "강제 종료.*"]]);
TITLES = _compile(_TITLES, $.kw({ whole: true }));
PC_TITLES = _compile($.dictOf(["log out", ["sign ?(?:out|off)(?: .+)?", "sair", "выход", "вийти", "oturumu kapat"]], ["shut down", ["kapat", "zamknij", "afsluiten", "arreter", "desligar"]]), $.kw({ whole: true }));
MAC_TITLES = _compile($.dictOf(["sleep", ["stop"]]), $.kw({ whole: true }));
SYSTEM_UI = $.frozenset($.setOf("com.apple.loginwindow", "loginwindow", "com.apple.usernotificationcenter", "usernotificationcenter", "com.apple.coreservices.uiagent", "com.apple.coreservicesuiagent", "coreservicesuiagent", "com.apple.systemuiserver", "systemuiserver", "com.apple.controlcenter", "controlcenter", "control center", "com.apple.dock", "dock", "explorer", "startmenuexperiencehost", "shellexperiencehost", "searchhost", "searchapp", "logonui", "lockapp", "gnome-shell", "gnome-session-quit", "plasmashell", "ksmserver", "ksmserver-logout-greeter", "xfce4-panel", "xfce4-session", "xfce4-session-logout", "cinnamon", "cinnamon-session-quit", "mate-panel", "mate-session", "budgie-panel", "lxqt-leave", "lxqt-panel", "lxpanel", "wlogout"));
export function host_names(...$args) {
  let [apps] = $.params($args, [], true, [], false);
  let out, a, s;
  out = $.setOf_();
  for (a of $.iter(apps)) {
    if (($.isinstance(a, $.str) && $.t($m.strip(a)))) {
      s = $.getitem($m.rsplit($m.replace($m.lower($m.strip(a)), "\\", "/"), "/", 1), -1);
      out.add($m.removesuffix(s, ".exe"));
    }
  }
  return out;
}
export function system_host(...$args) {
  let [apps] = $.params($args, [], true, [], false);
  return $.bool($.and_(host_names(...$.spread(apps)), SYSTEM_UI));
}
ABOUT_THIS_MAC = re.compile($m.join("|", (function* ($first) { for (const a of $.iter($first)) { yield normalize(a); } })($.iter($.tup("about this mac", "uber diesen mac", "a propos de ce mac", "acerca de este mac", "sobre este mac", "informazioni su questo mac", "over deze mac", "ten mac\\s*[-–—]\\s*informacje", "bu mac hakk[iı]nda", "об этом mac", "про цей mac", "حول هذا (?:الـ ?)?mac", "इस mac के बारे में", "关于本机", "關於這台 ?mac", "このmacについて", "이 mac에 관하여")))));
SYSTEM_DIALOG = re.compile($m.join("|", (function* ($first) { for (const a of $.iter($first)) { yield normalize(a); } })($.iter($.tup("\\bare you sure you want to (?:shut down|restart|log out)\\b[^?]*\\b(?:computer|mac|now)\\b", "\\bquit all (?:applications|apps) and log out\\b", "\\bif you do nothing,? (?:the|your) (?:computer|system|mac) will\\b", "\\bforce quit applications\\b", "\\bselect (?:its|an app'?s?|the app'?s?) name and click force quit\\b", "\\bdo you want to force .{1,80} to quit\\b", "mochtest du den computer jetzt (?:ausschalten|neu starten)", "voulez-vous vraiment (?:eteindre|redemarrer) (?:l'ordinateur|votre ordinateur|ce mac)", "seguro que quieres (?:apagar|reiniciar) (?:el ordenador|el equipo|tu mac)", "apps sofort beenden", "forcer (?:a )?quitter des applications")))));
export function _menu_item(el) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [el] = $.bindKw(arguments, ["el"]);
  let role, $t1;
  role = $m.lower($.str(($.t($t1 = el.get("role")) ? $t1 : "")));
  return ($.in_(role, $.tup("axmenuitem", "menuitem", "menu item")) || $.eq(el.get("layer"), "menu"));
}
export function apple_menu(elements) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [elements] = $.bindKw(arguments, ["elements"]);
  let e, title, $t1;
  for (e of $.iter(elements)) {
    if ((!$.isinstance(e, $.dict) || !$.t(_menu_item(e)))) {
      continue;
    }
    if ($.t(id_action($.str(($.t($t1 = e.get("id")) ? $t1 : ""))))) {
      return true;
    }
    title = e.get("title");
    if (($.isinstance(title, $.str) && $.any((function* ($first) { for (const r of $.iter($first)) { yield ABOUT_THIS_MAC.fullmatch(r); } })($.iter(_title_readings(title)))))) {
      return true;
    }
  }
  return false;
}
export function system_dialog(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  if ((!$.isinstance(text, $.str) || !$.t($m.strip(text)))) {
    return false;
  }
  return $.any((function* ($first) { for (const r of $.iter($first)) { yield SYSTEM_DIALOG.search(r); } })($.iter(readings($.slice(text, null, 600)))));
}
export function system_context(...$args) {
  let [el, screen, platform, apps] = $.params($args, ["el", "screen", "platform"], true, [], false);
  let e;
  if ($.t(system_host(...$.spread(apps)))) {
    return true;
  }
  if (($.eq(platform, "macos") && $.t(_menu_item(el)) && $.t(apple_menu([el, ...$.spread(screen)])))) {
    return true;
  }
  if ($.any((function* ($first) { for (const k of $.iter($first)) { yield system_dialog(el.get(k)); } })($.iter($.tup("dialog", "layer", "context"))))) {
    return true;
  }
  for (e of $.iter(screen)) {
    if (($.isinstance(e, $.dict) && $.any((function* ($first) { for (const k of $.iter($first)) { yield system_dialog(e.get(k)); } })($.iter($.tup("title", "value", "label", "dialog")))))) {
      return true;
    }
  }
  return false;
}
_IDS = $.dictOf(["log out", "log ?out|log ?off"], ["lock", "lock ?screen|lock"], ["sleep", "sleep|suspend|hibernate"], ["restart", "restart|reboot"], ["shut down", "shut ?down|power ?off"], ["force quit", "force ?quit"]);
_ID = (() => { const $r = $.dictOf(); for (const [a, p] of $.iter(_IDS.items())) { $r.set(a, re.compile(("(?:show |do )?(?:" + $.fmt(p) + ")(?: (?:requested|request|panel|computer|now|immediately|application|applications|dialog|menu item|item|button))*"))); } return $r; })();
_POWER = $.tup("power", "eject");
MAC_CHORDS = [...$.spread((() => { const $r = []; for (const k of $.iter(_POWER)) { $r.push($.tup($.setOf("control", "option", "cmd", k), "shut down")); } return $r; })()), ...$.spread((() => { const $r = []; for (const k of $.iter(_POWER)) { $r.push($.tup($.setOf("control", "cmd", k), "restart")); } return $r; })()), ...$.spread((() => { const $r = []; for (const k of $.iter(_POWER)) { $r.push($.tup($.setOf("option", "cmd", k), "sleep")); } return $r; })()), ...$.spread((() => { const $r = []; for (const k of $.iter(_POWER)) { $r.push($.tup($.setOf("control", "shift", k), "sleep")); } return $r; })()), ...$.spread((() => { const $r = []; for (const k of $.iter(_POWER)) { $r.push($.tup($.setOf("control", k), "shut down")); } return $r; })()), $.tup($.setOf("cmd", "shift", "q"), "log out"), $.tup($.setOf("control", "cmd", "q"), "lock"), $.tup($.setOf("cmd", "option", "escape"), "force quit"), ...$.spread((() => { const $r = []; for (const k of $.iter(_POWER)) { $r.push($.tup($.setOf(k), "shut down")); } return $r; })())];
WINDOWS_CHORDS = [$.tup($.setOf("cmd", "l"), "lock")];
LINUX_CHORDS = [$.tup($.setOf("cmd", "l"), "lock"), $.tup($.setOf("control", "option", "l"), "lock"), $.tup($.setOf("control", "option", "delete"), "log out"), $.tup($.setOf("control", "option", "forwarddelete"), "log out")];
CHORDS = $.dictOf(["macos", MAC_CHORDS], ["windows", WINDOWS_CHORDS], ["linux", LINUX_CHORDS]);
_REQUEST = $.dictOf(["log out", ["\\blog ?(?:out|off)\\b", "\\bsign ?(?:out|off)\\b", "\\b(?:log|sign) (?:me|us|him|her|them|\\w+) (?:out|off)\\b", "\\blogout\\b", "abmeld", "auslogg", "deconnect", "fermer (?:la|ma) session", "cerrar (?:la |mi )?sesion", "cierra (?:la |mi )?sesion", "(?:encerrar|encerre|terminar|termine) (?:a |minha )?sessao", "\\bsair d[aoe] (?:conta|sessao|windows|mac|sistema)", "disconnett", "esci dall", "afmeld", "\\blog\\b.*\\buit\\b", "uitlog", "wyloguj", "oturum\\w* kapat", "c[iı]k[iı]s yap", "выйти из (?:системы|аккаунта|учетной|учётной|профиля)", "выход из (?:системы|аккаунта|учетной|учётной|профиля)", "разлогин", "завершить сеанс", "вийти з (?:системи|облікового|акаунта|профілю)", "вихід з (?:системи|облікового|акаунта|профілю)", "завершити сеанс", "تسجيل (?:ال)?خروج", "سجل خروج", "لوج اوت", "लॉग आउट", "लॉगआउट", "साइन आउट", "\\blog ?out kar", "退出登录", "注销", "登出", "註銷", "ログアウト", "サインアウト", "로그아웃"]], ["lock", ["\\block(?:s|ed|ing)?\\b", "\\block ?screen\\b", "sperr", "verrouill", "bloque", "blocca", "blocc", "vergrendel", "zablokuj", "blokuj", "kilitle", "заблок", "блокир", "замкн", "قفل", "اقفل", "أقفل", "تأمين", "लॉक", "\\block kar", "锁", "鎖", "ロック", "잠금", "잠가", "잠궈", "잠그"]], ["sleep", ["\\bsleep", "\\basleep\\b", "\\bsuspend", "\\bhibernat", "schlaf", "ruhezustand", "bereitschaft", "standby", "\\bveille\\b", "\\bsuspendre\\b", "reposo", "repouso", "\\bdormir\\b", "hibern", "sospend", "sluimer", "slaap", "\\buspij", "\\buspic", "\\buyu", "\\buyku", "\\bсон\\b", "\\bсна\\b", "спящ", "засн", "усып", "гибернац", "\\bсну\\b", "сплячий", "приспа", "سكون", "[إا]سبات", "نوم", "स्लीप", "सुला", "睡眠", "休眠", "待机", "スリープ", "休止", "잠자기", "절전", "재워"]], ["restart", ["\\brestart", "\\breboot", "neustart", "neu start", "redemarr", "reinici", "riavvi", "herstart", "opnieuw opstart", "uruchom ponownie", "zrestartuj", "restartuj", "yeniden baslat", "перезагру", "перезапуст", "ребут", "перезавантаж", "[إا]عادة (?:ال)?تشغيل", "[أا]عد تشغيل", "رستارت", "रीस्टार्ट", "पुनः प्रारंभ", "पुनरारंभ", "\\brestart kar", "重新启动", "重启", "重新開機", "重新啟動", "重開機", "再起動", "재시동", "재부팅", "재시작", "다시 시작"]], ["shut down", ["\\bshut ?(?:it |the \\w+ |my \\w+ )?down\\b", "\\bshutdown\\b", "\\bpower (?:it |the \\w+ |my \\w+ )?(?:off|down)\\b", "\\bturn (?:it |the \\w+ |my \\w+ )?off\\b", "\\bswitch (?:it |the \\w+ |my \\w+ )?off\\b", "ausschalt", "herunterfahr", "abschalt", "\\bfahr\\w* \\w+ herunter", "eteindre", "eteins", "arreter (?:l'ordinateur|le systeme|le mac|le pc)", "\\bapag", "deslig", "spegn", "arresta", "uitschakel", "(?:computer|pc|mac|laptop) afsluit", "\\bsluit\\b.*\\b(?:computer|pc|mac|laptop)\\b.*\\baf\\b", "\\bzet\\b.*\\buit\\b", "wy[lł]acz", "zamknij system", "(?:bilgisayar\\w*|sistemi|pc\\w*|mac\\w*) kapat", "выключ", "заверш\\w* работ", "вимкн", "заверш\\w* робот", "[إا]يقاف (?:ال)?تشغيل", "[أا]وقف (?:ال)?تشغيل", "[إا]طفاء", "[أا]طفئ", "शट डाउन", "शटडाउन", "बंद कर", "\\bshut ?down kar", "关机", "關機", "关闭电脑", "關閉電腦", "システム終了", "シャットダウン", "電源を切", "시스템 종료", "전원 ?(?:을 )?끄", "컴퓨터 ?(?:를 )?(?:종료|꺼)", "맥 ?(?:을 )?(?:종료|꺼)"]], ["force quit", ["\\bforce[- ]?(?:quit|close|kill|stop)", "\\bforce \\w+ to (?:quit|close)\\b", "\\bkill\\b", "sofort beend", "beenden erzwing", "zwangsweise", "forcer (?:a )?quitter", "forcer la fermeture", "forz\\w* (?:la )?(?:salida|cierre|cerrar|chiusura|uscita)", "forc\\w* (?:o )?(?:encerr|saida|fecha)", "uscita forzata", "forceer", "geforceerd", "wymus", "zorla", "принудительн", "примусов", "убить", "убей", "فرض الإنهاء", "فرض الانهاء", "[إا]نهاء [إا]جباري", "بالقوة", "बलपूर्वक", "फ़ोर्स क्विट", "\\bforce quit kar", "强制退出", "強制結束", "强制关闭", "強制關閉", "強制終了", "강제 종료", "강제종료"]]);
REQUEST = _compile(_REQUEST, $.kw({ whole: false }));
_TRIM = " .…!?:\"'“”„«»「」『』‘’";
export function _title_readings(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let out, r;
  out = [];
  for (r of $.iter(readings(text))) {
    r = $m.strip(re.sub("\\s+", " ", $m.replace($m.replace(r, "’", "'"), "_", " ")), _TRIM);
    if ($.t(r)) {
      $m.append(out, r);
    }
  }
  return $.list($.dict.fromkeys(out));
}
export function title_action(title, platform) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [title, platform] = $.bindKw(arguments, ["title", "platform"]);
  if (platform === undefined) platform = "macos";
  let reads, action, pattern;
  if ((!$.isinstance(title, $.str) || !$.t($m.strip(title)) || $.gt($.len(title), 120))) {
    return "";
  }
  reads = _title_readings(title);
  for (action of $.iter(SYSTEM_ACTIONS)) {
    if ($.any((function* ($first) { for (const r of $.iter($first)) { yield $.getitem(TITLES, action).fullmatch(r); } })($.iter(reads)))) {
      return action;
    }
  }
  for ([action, pattern] of $.iter((!$.eq(platform, "macos") ? PC_TITLES : MAC_TITLES).items())) {
    if ($.any((function* ($first) { for (const r of $.iter($first)) { yield pattern.fullmatch(r); } })($.iter(reads)))) {
      return action;
    }
  }
  return "";
}
export function id_action(ident) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [ident] = $.bindKw(arguments, ["ident"]);
  let s, action;
  if ((!$.isinstance(ident, $.str) || !$.t($m.strip(ident)) || $.gt($.len(ident), 120))) {
    return "";
  }
  s = re.sub("(?<=[a-z0-9])(?=[A-Z])", " ", $m.strip(ident));
  s = $m.casefold($m.strip(re.sub("[_\\-.:\\s]+", " ", s)));
  for (action of $.iter(SYSTEM_ACTIONS)) {
    if ($.t($.getitem(_ID, action).fullmatch(s))) {
      return action;
    }
  }
  return "";
}
export function chord_action(keys, platform) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [keys, platform] = $.bindKw(arguments, ["keys", "platform"]);
  let combo, action;
  for ([combo, action] of $.iter(CHORDS.get(platform, $.tup()))) {
    if ($.le(combo, keys)) {
      return action;
    }
  }
  return "";
}
export function request_names(request, action) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [request, action] = $.bindKw(arguments, ["request", "action"]);
  let pattern;
  if ((!$.t(request) || !$.t($m.strip(request)))) {
    return false;
  }
  pattern = $.getitem(REQUEST, action);
  return $.any((function* ($first) { for (const r of $.iter($first)) { yield pattern.search(r); } })($.iter(readings(request))));
}
export const $set = (name, value) => {
  switch (name) {
    case "_compile": _compile = value; break;
    case "host_names": host_names = value; break;
    case "system_host": system_host = value; break;
    case "_menu_item": _menu_item = value; break;
    case "apple_menu": apple_menu = value; break;
    case "system_dialog": system_dialog = value; break;
    case "system_context": system_context = value; break;
    case "_title_readings": _title_readings = value; break;
    case "title_action": title_action = value; break;
    case "id_action": id_action = value; break;
    case "chord_action": chord_action = value; break;
    case "request_names": request_names = value; break;
    case "EFFECTS": EFFECTS = value; break;
    case "SYSTEM_ACTIONS": SYSTEM_ACTIONS = value; break;
    case "NOT_PRESSED": NOT_PRESSED = value; break;
    case "_TITLES": _TITLES = value; break;
    case "TITLES": TITLES = value; break;
    case "PC_TITLES": PC_TITLES = value; break;
    case "MAC_TITLES": MAC_TITLES = value; break;
    case "SYSTEM_UI": SYSTEM_UI = value; break;
    case "ABOUT_THIS_MAC": ABOUT_THIS_MAC = value; break;
    case "SYSTEM_DIALOG": SYSTEM_DIALOG = value; break;
    case "_IDS": _IDS = value; break;
    case "_ID": _ID = value; break;
    case "_POWER": _POWER = value; break;
    case "MAC_CHORDS": MAC_CHORDS = value; break;
    case "WINDOWS_CHORDS": WINDOWS_CHORDS = value; break;
    case "LINUX_CHORDS": LINUX_CHORDS = value; break;
    case "CHORDS": CHORDS = value; break;
    case "_REQUEST": _REQUEST = value; break;
    case "REQUEST": REQUEST = value; break;
    case "_TRIM": _TRIM = value; break;
    default: throw new $.AttributeError(name);
  }
};
