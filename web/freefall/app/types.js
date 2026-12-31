import * as $ from "../py/rt.js";
import * as $m from "../py/methods.js";
import * as base64 from "../py/base64.js";
export const __name__ = "freefall.types";
export let Message, DisplayGeometry, Frame, ToolSpec;
Message = $.cls(class Message extends $.PyObject {
});
$.dataclass(Message, [["role"], ["content"]], {});
Message.__module__ = "freefall.types";
DisplayGeometry = $.cls(class DisplayGeometry extends $.PyObject {
});
$.dataclass(DisplayGeometry, [["display_id"], ["x"], ["y"], ["width_pt"], ["height_pt"], ["scale", 2.0], ["is_main", true]], {"floats": ["x", "y", "width_pt", "height_pt", "scale"]});
DisplayGeometry.__module__ = "freefall.types";
Frame = $.cls(class Frame extends $.PyObject {
  get mime() {
    const self = this;
    return "image/jpeg";
  }
  b64() {
    const self = this;
    return $m.decode(base64.b64encode(self.jpeg), "ascii");
  }
  data_url() {
    const self = this;
    return ("data:image/jpeg;base64," + $.fmt(self.b64()));
  }
});
$.dataclass(Frame, [["jpeg"], ["width"], ["height"], ["t"], ["seq", 0], ["display", null], ["changed", true], ["diff", 0.0], ["label", ""], ["meta", null, () => $.call($.dict)]], {"floats": ["t", "diff"]});
Frame.__module__ = "freefall.types";
ToolSpec = $.cls(class ToolSpec extends $.PyObject {
});
$.dataclass(ToolSpec, [["name"], ["description"], ["parameters", null, () => $.call($.dict)]], {});
ToolSpec.__module__ = "freefall.types";
export const $set = (name, value) => {
  switch (name) {
    case "Message": Message = value; break;
    case "DisplayGeometry": DisplayGeometry = value; break;
    case "Frame": Frame = value; break;
    case "ToolSpec": ToolSpec = value; break;
    default: throw new $.AttributeError(name);
  }
};
