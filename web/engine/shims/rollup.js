import * as acorn from "../../vendor/acorn.mjs";
import { ROLLUP_BROWSER_CDN, ROLLUP_BROWSER_VERSION } from "../config/cdn.js";
let rollupInstance = null;
let loadPromise = null;
async function loadRollup() {
  if (rollupInstance) return rollupInstance;
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    try {
      const rollup2 = await import(

        ROLLUP_BROWSER_CDN
      );
      rollupInstance = rollup2;
      console.log("[rollup] Browser version loaded");
      return rollup2;
    } catch (error) {
      console.error("[rollup] Failed to load browser version:", error);
      loadPromise = null;
      throw error;
    }
  })();
  return loadPromise;
}
const VERSION = ROLLUP_BROWSER_VERSION;
async function rollup(options) {
  const r = await loadRollup();
  return r.rollup(options);
}
async function watch(options) {
  const r = await loadRollup();
  return r.watch(options);
}
function parseAst(input, options) {
  return acorn.parse(input, {
    ecmaVersion: "latest",
    sourceType: "module",
    allowReturnOutsideFunction: options?.allowReturnOutsideFunction ?? false,
    locations: true
  });
}
async function parseAstAsync(input, options) {
  return parseAst(input, options);
}
function getPackageBase() {
  return "";
}
var stdin_default = {
  VERSION,
  rollup,
  watch,
  loadRollup,
  parseAst,
  parseAstAsync
};
export {
  VERSION,
  stdin_default as default,
  getPackageBase,
  loadRollup,
  parseAst,
  parseAstAsync,
  rollup,
  watch
};
