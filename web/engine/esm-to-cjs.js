const HELPERS = `const __thebird_O = globalThis.Object, __thebird_require = require, __thebird_exports = exports, __thebird_esm = Symbol.for('thebird.esm'), __thebird_pending = Symbol.for('thebird.pending');
if (!exports.__esModule) __thebird_O.defineProperty(exports, '__esModule', { value: true });
__thebird_O.defineProperty(exports, __thebird_esm, { value: true });
const __thebird_default = (m) => (m && m[__thebird_esm] ? m.default : m);
const __thebird_star = (m) => {
  if (m === null || (typeof m !== 'object' && typeof m !== 'function')) return { default: m };
  if (m[__thebird_esm]) return m;
  const ns = __thebird_O.create(null);
  for (const key of __thebird_O.keys(m)) if (key !== 'default') __thebird_O.defineProperty(ns, key, { enumerable: true, get: () => m[key] });
  ns.default = m;
  return ns;
};
const __thebird_exportStar = (target, m) => {
  if (m === null || (typeof m !== 'object' && typeof m !== 'function')) return;
  for (const key of __thebird_O.keys(m)) {
    if (key === 'default' || key === '__esModule' || __thebird_O.prototype.hasOwnProperty.call(target, key)) continue;
    __thebird_O.defineProperty(target, key, { enumerable: true, configurable: true, get: () => m[key] });
  }
};
`;

const PRELUDE = HELPERS.replace(/\n\s*/g, ' ');

const boundNames = (pattern, out = []) => {
  switch (pattern.type) {
    case 'Identifier':
      out.push(pattern.name);
      break;
    case 'ObjectPattern':
      for (const property of pattern.properties) boundNames(property.type === 'RestElement' ? property.argument : property.value, out);
      break;
    case 'ArrayPattern':
      for (const element of pattern.elements) if (element) boundNames(element, out);
      break;
    case 'RestElement':
      boundNames(pattern.argument, out);
      break;
    case 'AssignmentPattern':
      boundNames(pattern.left, out);
      break;
  }
  return out;
};

const nameOf = (node) => (node.type === 'Identifier' ? node.name : node.value);

const FUNCTION_NODES = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);

const hasTopLevelAwait = (node) => {
  if (!node || typeof node !== 'object') return false;
  if (Array.isArray(node)) return node.some(hasTopLevelAwait);
  if (FUNCTION_NODES.has(node.type)) return false;
  if (node.type === 'AwaitExpression' || (node.type === 'ForOfStatement' && node.await)) return true;
  return Object.entries(node).some(([key, value]) => key !== 'type' && value && typeof value === 'object' && hasTopLevelAwait(value));
};

export const createEsmTransform = (parse) => (code) => {
  const ast = parse(code, { ecmaVersion: 'latest', sourceType: 'module' });
  if (!ast.body.some((node) => /^(Import|Export)/.test(node.type))) return code;
  const edits = [];
  const imports = [];
  const getters = [];
  const awaits = ast.body.some(hasTopLevelAwait);
  let counter = 0;
  const getter = (exported, expression) => getters.push(`__thebird_O.defineProperty(__thebird_exports, ${JSON.stringify(exported)}, { enumerable: true, configurable: true, get() { return ${expression}; }, set(value) { __thebird_O.defineProperty(__thebird_exports, ${JSON.stringify(exported)}, { enumerable: true, configurable: true, writable: true, value }); } });`);
  const load = (source) => {
    const id = `__thebird_m${counter++}`;
    imports.push(`const ${id} = __thebird_require(${JSON.stringify(source)});${awaits ? ` await ${id}?.[__thebird_pending];` : ''}`);
    return id;
  };
  const member = (id, name) => (name === 'default' ? `__thebird_default(${id})` : `${id}[${JSON.stringify(name)}]`);
  for (const node of ast.body) {
    if (node.type === 'ImportDeclaration') {
      edits.push([node.start, node.end, '']);
      const id = load(node.source.value);
      for (const spec of node.specifiers) {
        if (spec.type === 'ImportDefaultSpecifier') imports.push(`const ${spec.local.name} = __thebird_default(${id});`);
        else if (spec.type === 'ImportNamespaceSpecifier') imports.push(`const ${spec.local.name} = __thebird_star(${id});`);
        else imports.push(`const ${spec.local.name} = ${member(id, nameOf(spec.imported))};`);
      }
    } else if (node.type === 'ExportNamedDeclaration') {
      if (node.declaration) {
        edits.push([node.start, node.declaration.start, '']);
        const declaration = node.declaration;
        if (declaration.type === 'VariableDeclaration') {
          for (const declarator of declaration.declarations) for (const name of boundNames(declarator.id)) getter(name, name);
        } else getter(declaration.id.name, declaration.id.name);
      } else if (node.source) {
        edits.push([node.start, node.end, '']);
        const id = load(node.source.value);
        for (const spec of node.specifiers) getter(nameOf(spec.exported), member(id, nameOf(spec.local)));
      } else {
        edits.push([node.start, node.end, '']);
        for (const spec of node.specifiers) getter(nameOf(spec.exported), nameOf(spec.local));
      }
    } else if (node.type === 'ExportDefaultDeclaration') {
      const declaration = node.declaration;
      if ((declaration.type === 'FunctionDeclaration' || declaration.type === 'ClassDeclaration') && declaration.id) {
        edits.push([node.start, declaration.start, '']);
        getter('default', declaration.id.name);
      } else {
        edits.push([node.start, declaration.start, 'const __thebird_default_export = ']);
        edits.push([node.end, node.end, ';']);
        getter('default', '__thebird_default_export');
      }
    } else if (node.type === 'ExportAllDeclaration') {
      edits.push([node.start, node.end, '']);
      const id = load(node.source.value);
      if (node.exported) getter(nameOf(node.exported), `__thebird_star(${id})`);
      else imports.push(`__thebird_exportStar(__thebird_exports, ${id});`);
    }
  }
  edits.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  let body = code;
  for (const [start, end, text] of edits) body = body.slice(0, start) + text + body.slice(end);
  if (awaits) return `${PRELUDE}const __thebird_run = (async function () { "use strict"; ${getters.join(' ')} ${imports.join(' ')} ${body}\n}).call(undefined);\n__thebird_O.defineProperty(exports, __thebird_pending, { value: __thebird_run });\nreturn __thebird_run;\n`;
  return `${PRELUDE}(function () { "use strict"; ${imports.join(' ')} ${getters.join(' ')} ${body}\n}).call(undefined);\n`;
};
