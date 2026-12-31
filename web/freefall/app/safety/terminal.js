import * as $ from "../../py/rt.js";
import * as sys from "../../py/sys.js";
import * as termios from "../../py/platformonly.js";
export const __name__ = "freefall.safety.terminal";
export let _MAX_DRAIN;
_MAX_DRAIN = 65536;
export function discard_typeahead(stream) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [stream] = $.bindKw(arguments, ["stream"]);
  if (stream === undefined) stream = null;
  let _, msvcrt;
  stream = ((stream == null) ? sys.stdin : stream);
  if (((stream == null) || !$.t(stream.isatty()))) {
    return null;
  }
  if ($.eq(sys.platform, "win32")) {
    msvcrt = $.installed("msvcrt");
    for (_ of $.iter($.range(_MAX_DRAIN))) {
      if (!$.t(msvcrt.kbhit())) {
        return null;
      }
      msvcrt.getwch();
    }
    throw $.OSError("console input kept arriving while discarding it");
  }
  termios.tcflush(stream.fileno(), termios.TCIFLUSH);
}
export function ask_line(prompt) {
  if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [prompt] = $.bindKw(arguments, ["prompt"]);
  discard_typeahead();
  return $.input(prompt);
}
export const $set = (name, value) => {
  switch (name) {
    case "discard_typeahead": discard_typeahead = value; break;
    case "ask_line": ask_line = value; break;
    case "_MAX_DRAIN": _MAX_DRAIN = value; break;
    default: throw new $.AttributeError(name);
  }
};
