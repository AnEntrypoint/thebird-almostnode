import * as $ from "../py/rt.js";
export const __name__ = "freefall";
export let __version__;
__version__ = "0.4.0";
export const $set = (name, value) => {
  switch (name) {
    case "__version__": __version__ = value; break;
    default: throw new $.AttributeError(name);
  }
};
