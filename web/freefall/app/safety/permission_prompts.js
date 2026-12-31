import * as $ from "../../py/rt.js";
import * as $m from "../../py/methods.js";
import * as re from "../../py/re.js";
import { normalize, readings } from "../decide/local.js";
export const __name__ = "freefall.safety.permission_prompts";
export let PROMPT_APPS, SETTINGS_APPS, PROMPT_TEXT, PRIVACY_PANE, _KINDS, KINDS, PERMISSION_WORDS, _GRANT_ROLES, GRANT_BUTTONS;
PROMPT_APPS = $.frozenset($.setOf("com.apple.usernotificationcenter", "usernotificationcenter", "com.apple.coreservices.uiagent", "com.apple.coreservicesuiagent", "coreservicesuiagent", "com.apple.tccd", "com.apple.universalaccessauthwarn", "universalaccessauthwarn", "consent", "xdg-desktop-portal-gnome", "xdg-desktop-portal-gtk", "xdg-desktop-portal-kde", "xdg-desktop-portal-wlr", "polkit-gnome-authentication-agent-1", "polkit-kde-authentication-agent-1", "polkit-mate-authentication-agent-1", "lxpolkit", "gcr-prompter"));
SETTINGS_APPS = $.frozenset($.setOf("com.apple.systempreferences", "com.apple.settings", "system settings", "system preferences", "systempreferences"));
export function _rx(alts) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [alts] = $.bindKw(arguments, ["alts"]);
  return re.compile($m.join("|", (function* ($first) { for (const a of $.iter($first)) { yield normalize(a); } })($.iter(alts))));
}
PROMPT_TEXT = _rx(["\\bwould like to (?:access|find|connect|control|record|receive|use|discover|send you|administer)\\b", "\\bwants? (?:to )?(?:access|control|find|use|record)\\b", "\\baccess to control\\b", "\\bis requesting access\\b", "\\brequests? access\\b", "\\bwould like permission\\b", "\\bfind (?:and connect to )?devices on (?:your )?local networks?\\b", "\\bwould like to (?:find|discover) devices\\b", "\\bkeystrokes from any application\\b", "\\brecord this computer'?s screen\\b", "mochte auf .+ zugreifen", "mochte .+ steuern", "mochte .+ (?:aufnehmen|finden|verwenden|empfangen)", "gerate (?:in|im) (?:deinem |ihrem )?lokalen netzwerk", "bittet um zugriff", "souhaite (?:acceder|controler|enregistrer|trouver|utiliser)", "voudrait (?:acceder|controler|enregistrer|trouver|utiliser)", "demande l'acces", "appareils (?:sur|de) (?:vos |votre )?reseaux? locaux?", "(?:quiere|desea|solicita) (?:acceder|controlar|grabar|encontrar|usar|acceso)", "dispositivos (?:en|de) (?:las |la |tus )?redes? locales?", "(?:deseja|gostaria de|quer|solicita) (?:acessar|controlar|gravar|encontrar|usar|acesso)", "dispositivos (?:em|nas|na) (?:suas |sua )?redes? locais?", "(?:vorrebbe|desidera|vuole|richiede di) (?:accedere|controllare|registrare|trovare|usare)", "dispositivi (?:sulle|nelle|sulla) (?:tue )?reti? local[ei]", "wil (?:toegang|.+ bedienen|.+ opnemen|.+ vinden)", "apparaten (?:op|in) (?:je |uw )?lokale netwerken", "chce (?:uzyskac dostep|sterowac|nagrywac|znajdowac|uzywac)", "urzadzenia w sieciach lokalnych", "(?:erismek|denetlemek|kaydetmek|bulmak|kullanmak) istiyor", "yerel ag(?:lardaki|daki) ayg[iı]tlar", "(?:запрашивает|просит|хочет получить) доступ", "хочет (?:управлять|записывать|находить|использовать)", "устройства в локальных сетях", "(?:запитує|просить|хоче отримати) доступ", "хоче (?:керувати|записувати|знаходити|використовувати)", "пристрої в локальних мережах", "(?:يريد|يرغب في|يطلب) (?:الوصول|التحكم|تسجيل|العثور|استخدام)", "الأجهزة (?:على|في) الشبكات المحلية", "(?:एक्सेस|नियंत्रित|रिकॉर्ड) करना चाहता", "एक्सेस का अनुरोध", "लोकल नेटवर्क", "想要(?:访问|訪問|取用|控制|录制|錄製|查找|尋找|使用)", "请求访问", "要求取用", "本地网络上的设备", "區域網路上的裝置", "アクセスしようとしています", "へのアクセスを求めています", "制御しようとしています", "ローカルネットワーク上のデバイス", "접근하려고 합니다", "접근을 요청", "제어하려고 합니다", "로컬 네트워크(?:에서|의) 기기"]);
PRIVACY_PANE = _rx(["\\bprivacy (?:&|and) security\\b", "\\bprivacy\\b", "datenschutz", "confidentialite", "privacidad", "privacidade", "\\bprivacy e sicurezza\\b", "riservatezza", "\\bprivacy en beveiliging\\b", "prywatnosc", "gizlilik", "конфиденциальность", "конфіденційність", "الخصوصية", "गोपनीयता", "隐私", "隱私", "プライバシー", "개인정보"]);
_KINDS = $.dictOf(["local network", ["local networks?", "network devices", "lokalen? netzwerk", "reseaux? locaux?", "reseau local", "redes? locales?", "redes? locais?", "reti? local[ei]", "lokale netwerk", "siec\\w* lokaln", "yerel ag", "локальн\\w* сет", "локальн\\w* мереж", "الشبكات? المحلية", "लोकल नेटवर्क", "本地网络", "區域網路", "ローカルネットワーク", "로컬 네트워크"]], ["automation", ["\\baccess to control\\b", "\\bcontrol\\b", "\\bautomation\\b", "apple ?events?", "steuern", "automatisierung", "controler", "controlar", "controllare", "automazione", "automatizacion", "automacao", "bedienen", "automatisering", "sterowac", "automatyzacj", "denetle", "otomasyon", "управля", "автоматизац", "керува", "التحكم", "नियंत्रित", "ऑटोमेशन", "控制", "自动化", "自動化", "制御", "オートメーション", "제어", "자동화"]], ["accessibility", ["accessibility", "bedienungshilfen", "accessibilite", "accesibilidad", "acessibilidade", "accessibilita", "toegankelijkheid", "dostepnosc", "erisilebilirlik", "универсальный доступ", "універсальний доступ", "تسهيلات الاستخدام", "सुलभता", "辅助功能", "輔助使用", "アクセシビリティ", "손쉬운 사용"]], ["screen recording", ["screen (?:and system audio )?recording", "record (?:this computer'?s |the |my )?screen", "bildschirmaufnahme", "enregistrement de l'ecran", "grabacion de (?:la )?pantalla", "gravacao (?:da|de) tela", "registrazione (?:dello )?schermo", "schermopname", "nagrywanie ekranu", "ekran kaydi", "запись (?:содержимого )?экрана", "запис (?:вмісту )?екрана", "تسجيل الشاشة", "स्क्रीन रिकॉर्डिंग", "录屏", "屏幕录制", "螢幕錄製", "画面収録", "화면 기록"]], ["input monitoring", ["input monitoring", "keystrokes", "eingabeuberwachung", "surveillance de l'entree", "supervision de entrada", "monitoramento de entrada", "monitoraggio input", "invoermonitoring", "monitorowanie wejscia", "girdi izleme", "мониторинг ввода", "моніторинг вводу", "مراقبة الإدخال", "इनपुट मॉनिटरिंग", "输入监控", "輸入監控", "入力監視", "입력 모니터링"]], ["camera", ["\\bcamera\\b", "kamera", "camara", "\\bcamera\\b", "fotocamera", "камер", "الكاميرا", "कैमरा", "摄像头", "相機", "カメラ", "카메라"]], ["microphone", ["microphone", "\\bmic\\b", "mikrofon", "microfono", "microfone", "microfoon", "микрофон", "мікрофон", "الميكروفون", "माइक्रोफ़ोन", "麦克风", "麥克風", "マイク", "마이크"]], ["contacts", ["contacts?", "kontakte", "contactos", "contatos", "contatti", "kontakty", "kisiler", "контакт", "جهات الاتصال", "संपर्क", "通讯录", "聯絡人", "連絡先", "연락처"]], ["calendars", ["calendars?", "kalender", "calendriers?", "calendarios?", "calendari", "kalendarz", "takvim", "календар", "التقويم", "कैलेंडर", "日历", "行事曆", "カレンダー", "캘린더"]], ["reminders", ["reminders?", "erinnerungen", "rappels", "recordatorios", "lembretes", "promemoria", "herinneringen", "przypomnienia", "anımsatıcılar", "напоминани", "нагадуван", "التذكيرات", "रिमाइंडर", "提醒事项", "提醒事項", "リマインダー", "미리 알림"]], ["photos", ["\\bphotos?\\b", "fotos", "\\bfoto\\b", "photothek", "zdjecia", "fotograflar", "фото", "الصور", "फ़ोटो", "照片", "写真", "사진"]], ["location", ["location", "standort", "localisation", "ubicacion", "localizacao", "localizzazione", "locatie", "lokalizacj", "konum", "геолокац", "местоположен", "місцезнаходжен", "الموقع", "स्थान", "定位", "位置", "위치"]], ["files and folders", ["files? (?:and|&) folders?", "\\bfolders?\\b", "\\bfiles?\\b", "\\bdesktop\\b", "\\bdocuments\\b", "\\bdownloads\\b", "full disk access", "removable volumes?", "network volumes?", "\\bdisk\\b", "dateien", "ordner", "schreibtisch", "dokumente", "festplattenvollzugriff", "fichiers", "dossiers?", "bureau", "archivos", "carpetas?", "escritorio", "arquivos", "pastas?", "mesa", "cartelle", "scrivania", "bestanden", "mappen", "bureaublad", "pliki", "foldery", "biurko", "dosyalar", "klasorler", "masaustu", "файл", "папк", "рабоч\\w+ стол", "робоч\\w+ стіл", "الملفات", "المجلدات", "फ़ाइल", "फ़ोल्डर", "文件", "檔案", "文件夹", "資料夾", "ファイル", "フォルダ", "파일", "폴더"]], ["bluetooth", ["bluetooth", "блютуз", "بلوتوث", "ブルートゥース", "블루투스", "蓝牙", "藍牙"]], ["notifications", ["notifications?", "send you notifications", "mitteilungen", "benachrichtigungen", "notificaciones", "notificacoes", "notifiche", "meldingen", "powiadomienia", "bildirim", "уведомлени", "сповіщен", "الإشعارات", "सूचनाएँ", "通知", "알림"]], ["speech recognition", ["speech recognition", "spracherkennung", "reconnaissance vocale", "reconocimiento de voz", "reconhecimento de fala", "riconoscimento vocale", "spraakherkenning", "rozpoznawanie mowy", "konusma tanima", "распознавани\\w* речи", "розпізнаван\\w* мовлення", "التعرف على الكلام", "वाक् पहचान", "语音识别", "語音辨識", "音声認識", "음성 인식"]]);
KINDS = (() => { const $r = $.dictOf(); for (const [kind, alts] of $.iter(_KINDS.items())) { $r.set(kind, _rx(alts)); } return $r; })();
PERMISSION_WORDS = _rx(["\\bpermissions?\\b", "\\bprivacy\\b", "\\bgrant\\b", "\\ballow (?:it |\\w+ )?(?:access|to access|permission)\\b", "\\bdeny\\b", "\\bdon'?t allow\\b", "berechtigung", "zugriff", "autoris", "permiso", "permissao", "permesso", "autorizz", "toestemming", "uprawnien", "pozwolen", "izin", "разреш", "доступ", "дозв", "إذن", "صلاحية", "अनुमति", "权限", "權限", "許可", "権限", "권한", "허용"]);
_GRANT_ROLES = $.setOf("checkbox", "switch", "toggle", "togglebutton", "toggle button", "radiobutton", "radio button");
GRANT_BUTTONS = _rx(["allow(?: once| while using (?:the )?app| for one day)?", "always allow", "don'?t allow", "deny", "ok", "add", "remove", "\\+", "-", "−", "quit (?:&|and) reopen", "open system settings", "turn on", "turn off", "erlauben", "nicht erlauben", "autoriser", "ne pas autoriser", "permitir", "no permitir", "nao permitir", "consenti", "non consentire", "sta toe", "niet toestaan", "zezwalaj", "nie zezwalaj", "izin ver", "izin verme", "разрешить", "не разрешать", "дозволити", "не дозволяти", "السماح", "عدم السماح", "अनुमति दें", "अनुमति न दें", "允许", "不允许", "允許", "不允許", "許可", "許可しない", "허용", "허용 안 함"]);
export function _reads(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  if ((!$.isinstance(text, $.str) || !$.t($m.strip(text)))) {
    return [];
  }
  return $.list($.dict.fromkeys((function* ($first) { for (const r of $.iter($first)) { yield $m.replace(r, "’", "'"); } })($.iter(readings($.slice(text, null, 600))))));
}
export function prompt_text(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return $.any((function* ($first) { for (const r of $.iter($first)) { yield PROMPT_TEXT.search(r); } })($.iter(_reads(text))));
}
export function privacy_pane(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  return $.any((function* ($first) { for (const r of $.iter($first)) { yield PRIVACY_PANE.search(r); } })($.iter(_reads(text))));
}
export function kind_of(text) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [text] = $.bindKw(arguments, ["text"]);
  let reads, kind, pattern;
  reads = _reads(text);
  for ([kind, pattern] of $.iter(KINDS.items())) {
    if ($.any((function* ($first) { for (const r of $.iter($first)) { yield pattern.search(r); } })($.iter(reads)))) {
      return kind;
    }
  }
  return "";
}
export function grant_control(role, name) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [role, name] = $.bindKw(arguments, ["role", "name"]);
  if ($.in_(role, _GRANT_ROLES)) {
    return true;
  }
  return $.any((function* ($first) { for (const r of $.iter($first)) { yield GRANT_BUTTONS.fullmatch($m.strip(r, " .…")); } })($.iter(_reads(name))));
}
export function request_names(request, kind) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [request, kind] = $.bindKw(arguments, ["request", "kind"]);
  let reads, pattern;
  reads = _reads(request);
  if (!$.t(reads)) {
    return false;
  }
  pattern = ($.t(kind) ? KINDS.get(kind) : PERMISSION_WORDS);
  return $.any((function* ($first) { for (const r of $.iter($first)) { yield pattern.search(r); } })($.iter(reads)));
}
export const $set = (name, value) => {
  switch (name) {
    case "_rx": _rx = value; break;
    case "_reads": _reads = value; break;
    case "prompt_text": prompt_text = value; break;
    case "privacy_pane": privacy_pane = value; break;
    case "kind_of": kind_of = value; break;
    case "grant_control": grant_control = value; break;
    case "request_names": request_names = value; break;
    case "PROMPT_APPS": PROMPT_APPS = value; break;
    case "SETTINGS_APPS": SETTINGS_APPS = value; break;
    case "PROMPT_TEXT": PROMPT_TEXT = value; break;
    case "PRIVACY_PANE": PRIVACY_PANE = value; break;
    case "_KINDS": _KINDS = value; break;
    case "KINDS": KINDS = value; break;
    case "PERMISSION_WORDS": PERMISSION_WORDS = value; break;
    case "_GRANT_ROLES": _GRANT_ROLES = value; break;
    case "GRANT_BUTTONS": GRANT_BUTTONS = value; break;
    default: throw new $.AttributeError(name);
  }
};
