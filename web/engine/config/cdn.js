const REACT_VERSION = "18.2.0";
const ESBUILD_WASM_VERSION = "0.20.0";
const ROLLUP_BROWSER_VERSION = "4.9.0";
const REACT_REFRESH_VERSION = "0.14.0";
const REACT_CDN = `https://esm.sh/react@${REACT_VERSION}`;
const REACT_DOM_CDN = `https://esm.sh/react-dom@${REACT_VERSION}`;
const REACT_REFRESH_CDN = `https://esm.sh/react-refresh@${REACT_REFRESH_VERSION}/runtime`;
const ESBUILD_WASM_ESM_CDN = `https://esm.sh/esbuild-wasm@${ESBUILD_WASM_VERSION}`;
const ESBUILD_WASM_BINARY_CDN = `https://unpkg.com/esbuild-wasm@${ESBUILD_WASM_VERSION}/esbuild.wasm`;
const ESBUILD_WASM_BROWSER_CDN = `https://unpkg.com/esbuild-wasm@${ESBUILD_WASM_VERSION}/esm/browser.min.js`;
const ROLLUP_BROWSER_CDN = `https://esm.sh/@rollup/browser@${ROLLUP_BROWSER_VERSION}`;
const TAILWIND_CDN_URL = "https://cdn.tailwindcss.com";
export {
  ESBUILD_WASM_BINARY_CDN,
  ESBUILD_WASM_BROWSER_CDN,
  ESBUILD_WASM_ESM_CDN,
  ESBUILD_WASM_VERSION,
  REACT_CDN,
  REACT_DOM_CDN,
  REACT_REFRESH_CDN,
  REACT_REFRESH_VERSION,
  REACT_VERSION,
  ROLLUP_BROWSER_CDN,
  ROLLUP_BROWSER_VERSION,
  TAILWIND_CDN_URL
};
