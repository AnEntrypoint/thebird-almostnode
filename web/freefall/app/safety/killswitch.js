import * as $ from "../../py/rt.js";
import * as threading from "../../py/threading.js";
export const __name__ = "freefall.safety.killswitch";
export let KillSwitch;
KillSwitch = $.cls(class KillSwitch extends $.PyObject {
  __init__(window_s) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [window_s] = $.bindKw(arguments, ["window_s"]);
    if (window_s === undefined) window_s = 1.0;
    const self = this;
    self.window_s = window_s;
    self._last_esc = null;
    self._stopped = threading.Event();
    self.reason = null;
  }
  on_escape(t) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [t] = $.bindKw(arguments, ["t"]);
    const self = this;
    let $t1;
    if (((self._last_esc != null) && ($.le(0, ($t1 = $.sub(t, self._last_esc))) && $.le($t1, self.window_s)))) {
      self.trigger("Esc pressed twice");
      self._last_esc = null;
      return true;
    }
    self._last_esc = t;
    return false;
  }
  trigger(reason) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [reason] = $.bindKw(arguments, ["reason"]);
    const self = this;
    if (!$.t(self._stopped.is_set())) {
      self.reason = reason;
      self._stopped.set();
    }
  }
  get stopped() {
    const self = this;
    return self._stopped.is_set();
  }
});
KillSwitch.__module__ = "freefall.safety.killswitch";
export const $set = (name, value) => {
  switch (name) {
    case "KillSwitch": KillSwitch = value; break;
    default: throw new $.AttributeError(name);
  }
};
