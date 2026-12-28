import * as acorn from '../vendor/acorn.mjs';
import { createEsmTransform } from './esm-to-cjs.js';

const parsed = createEsmTransform((code, options) => acorn.parse(code, options));

const byPattern = (code) => code
  .replace(/import\s+(\w+)\s+from\s+['"]([^'"]+)['"]/g, 'const $1 = require("$2")')
  .replace(/import\s+\{([^}]+)\}\s+from\s+['"]([^'"]+)['"]/g, 'const {$1} = require("$2")')
  .replace(/export\s+default\s+function\s+(\w+)/g, 'module.exports = function $1')
  .replace(/export\s+default\s+function\s*\(/g, 'module.exports = function(')
  .replace(/export\s+default\s+/g, 'module.exports = ')
  .replace(/export\s+async\s+function\s+(\w+)/g, 'exports.$1 = async function $1')
  .replace(/export\s+function\s+(\w+)/g, 'exports.$1 = function $1')
  .replace(/export\s+const\s+(\w+)\s*=/g, 'exports.$1 =');

export const transformEsm = (code) => {
  try {
    return parsed(code);
  } catch {
    return byPattern(code);
  }
};
