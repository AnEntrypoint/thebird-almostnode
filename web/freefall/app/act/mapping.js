import * as $ from "../../py/rt.js";
import { DisplayGeometry } from "../types.js";
export const __name__ = "freefall.act.mapping";
export let Mapping;
Mapping = $.cls(class Mapping extends $.PyObject {
  for_frame(frame) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [frame] = $.bindKw(arguments, ["frame"]);
    const cls = this.__class__ ?? this;
    let d, $t1;
    d = ($.t($t1 = frame.display) ? $t1 : DisplayGeometry(0, 0.0, 0.0, $.float(frame.width), $.float(frame.height), 1.0));
    return cls(frame.width, frame.height, d.x, d.y, d.width_pt, d.height_pt, d.display_id);
  }
  to_global(x, y) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [x, y] = $.bindKw(arguments, ["x", "y"]);
    const self = this;
    let gx, gy;
    x = $.min($.max(x, 0), $.sub(self.shot_w, 1));
    y = $.min($.max(y, 0), $.sub(self.shot_h, 1));
    gx = $.add(self.origin_x, $.truediv($.mul($.add(x, 0.5), self.width_pt), self.shot_w));
    gy = $.add(self.origin_y, $.truediv($.mul($.add(y, 0.5), self.height_pt), self.shot_h));
    return $.tup($.round(gx, 1), $.round(gy, 1));
  }
  to_shot(gx, gy) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [gx, gy] = $.bindKw(arguments, ["gx", "gy"]);
    const self = this;
    let lx, ly;
    [lx, ly] = $.unpack($.tup($.sub(gx, self.origin_x), $.sub(gy, self.origin_y)), 2);
    if (!(($.le(0, lx) && $.lt(lx, self.width_pt)) && ($.le(0, ly) && $.lt(ly, self.height_pt)))) {
      return null;
    }
    return $.tup($.int($.truediv($.mul(lx, self.shot_w), self.width_pt)), $.int($.truediv($.mul(ly, self.shot_h), self.height_pt)));
  }
  scale_delta(dx, dy) {
    if (arguments.length && arguments[arguments.length - 1] instanceof $.KW) [dx, dy] = $.bindKw(arguments, ["dx", "dy"]);
    const self = this;
    return $.tup($.truediv($.mul(dx, self.width_pt), self.shot_w), $.truediv($.mul(dy, self.height_pt), self.shot_h));
  }
});
$.dataclass(Mapping, [["shot_w"], ["shot_h"], ["origin_x"], ["origin_y"], ["width_pt"], ["height_pt"], ["display_id", 0]], {"frozen": true, "floats": ["origin_x", "origin_y", "width_pt", "height_pt"]});
$.classmethod(Mapping, "for_frame");
Mapping.__module__ = "freefall.act.mapping";
export const $set = (name, value) => {
  switch (name) {
    case "Mapping": Mapping = value; break;
    default: throw new $.AttributeError(name);
  }
};
