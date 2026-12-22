import * as acorn from '../vendor/acorn.mjs';
import { registerScript, setArrow } from './stack-frames.js';

const MODULE_WORD = /\b(?:import|export|await)\b/;
const MODULE_SYNTAX = /(?<![.$\w])(?:import\s*(?:[\w$"'{*.(]|\/[/*])|export\s*(?:[\w${*]|\/[/*]))/;
const DYNAMIC_IMPORT = /(?<![.$\w])import(?=\s*(?:\(|\/[/*]))/g;
const SPARE_NAMES = [...'ªºµßðøþæœđħłŋŧ'];
const IMPORT_NAME = 'ìmport';
const CACHE_CHARS = 48 * 1024 * 1024;

const PROGRAM_NAMES = ['process', 'console', 'global', 'navigator', IMPORT_NAME];
const HIDDEN_NAMES = ['self', 'window', 'document', 'location', 'importScripts', 'WorkerGlobalScope', 'DedicatedWorkerGlobalScope', 'postMessage', 'onmessage', 'XMLHttpRequest', 'indexedDB', 'caches'];
const OUTER = [...PROGRAM_NAMES, ...HIDDEN_NAMES].join(', ');

const indirectEval = eval;

export const withoutMark = (text) => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
const withoutHashbang = (text) => (text.startsWith('#!') ? `//${text.slice(2)}` : text);

const cached = (make) => {
  const kept = new Map();
  let total = 0;
  return (text) => {
    let entry = kept.get(text);
    if (entry) kept.delete(text);
    else {
      entry = make(text);
      total += text.length;
    }
    kept.set(text, entry);
    while (total > CACHE_CHARS && kept.size > 1) {
      const [oldest] = kept.keys();
      kept.delete(oldest);
      total -= oldest.length;
    }
    return entry;
  };
};

let statements = null;

class Recorder extends acorn.Parser {
  parseImport(node) {
    const done = super.parseImport(node);
    statements?.push(done);
    return done;
  }
  parseExport(node, exported) {
    const done = super.parseExport(node, exported);
    statements?.push(done);
    return done;
  }
}

const OPTIONS = { ecmaVersion: 'latest', allowHashBang: true };
const parseScript = (text) => acorn.parse(text, { ...OPTIONS, sourceType: 'script', allowReturnOutsideFunction: true });
const parseModule = (text) => Recorder.parse(text, { ...OPTIONS, sourceType: 'module' });

const childrenOf = (node, visit) => {
  for (const key in node) {
    const child = node[key];
    if (child === null || typeof child !== 'object') continue;
    if (Array.isArray(child)) {
      for (const item of child) if (item && typeof item.type === 'string') visit(item);
    } else if (typeof child.type === 'string') visit(child);
  }
};

const patternNames = (pattern, add) => {
  if (!pattern) return;
  if (pattern.type === 'Identifier') add(pattern.name);
  else if (pattern.type === 'ObjectPattern') for (const property of pattern.properties) patternNames(property.type === 'RestElement' ? property.argument : property.value, add);
  else if (pattern.type === 'ArrayPattern') for (const element of pattern.elements) patternNames(element, add);
  else if (pattern.type === 'AssignmentPattern') patternNames(pattern.left, add);
  else if (pattern.type === 'RestElement') patternNames(pattern.argument, add);
};

const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
const OWN_AWAIT = new Set([...FUNCTIONS, 'PropertyDefinition', 'StaticBlock']);

const survey = (ast) => {
  const found = { imports: [], awaits: null, assigned: new Set() };
  const assign = (name) => found.assigned.add(name);
  const visit = (node, top) => {
    if (node.type === 'ImportExpression') found.imports.push(node.start);
    else if (node.type === 'MetaProperty' && node.meta.name === 'import') found.imports.push(node.start);
    else if (top && (node.type === 'AwaitExpression' || (node.type === 'ForOfStatement' && node.await) || (node.type === 'VariableDeclaration' && node.kind === 'await using'))) found.awaits ??= node.start;
    if (node.type === 'AssignmentExpression') patternNames(node.left, assign);
    else if (node.type === 'UpdateExpression') patternNames(node.argument, assign);
    else if ((node.type === 'ForInStatement' || node.type === 'ForOfStatement') && node.left.type !== 'VariableDeclaration') patternNames(node.left, assign);
    const inner = top && !OWN_AWAIT.has(node.type);
    childrenOf(node, (child) => visit(child, inner));
  };
  visit(ast, true);
  return found;
};

const patched = (text, patches) => {
  let out = '';
  let from = 0;
  for (const { start, end, value } of patches.toSorted((a, b) => a.start - b.start)) {
    out += text.slice(from, start) + value;
    from = end;
  }
  return out + text.slice(from);
};

const renames = (starts) => starts.map((start) => ({ start, end: start + 6, value: IMPORT_NAME }));

const blank = (text) => `;${text.slice(1).replace(/[^\n\r\u2028\u2029]/g, ' ')}`;

const nameOf = (node) => (node.type === 'Literal' ? node.value : node.name);

const attributesOf = (node) => Object.fromEntries((node.attributes ?? []).map((attribute) => [nameOf(attribute.key), attribute.value.value]));

const unused = (text, name) => {
  while (text.includes(name)) name += '_';
  return name;
};

const readModule = (text, ast) => {
  const found = survey(ast);
  const own = SPARE_NAMES.find((name) => !text.includes(name)) ?? unused(text, '__default');
  const shape = { requests: [], bindings: [], local: [], indirect: [], stars: [], awaits: found.awaits, defaultName: null, constant: new Set(), ast, text, patches: renames(found.imports) };
  const patch = (start, end, value) => shape.patches.push({ start, end, value });
  const request = (node) => {
    shape.requests.push({ specifier: node.source.value, attributes: attributesOf(node), start: node.start, at: node.source.start });
    return shape.requests.length - 1;
  };
  const constants = new Set();
  for (const node of ast.body) {
    const declaration = node.type === 'ExportNamedDeclaration' || node.type === 'ExportDefaultDeclaration' ? node.declaration : node;
    if (declaration?.type === 'VariableDeclaration') {
      for (const { id } of declaration.declarations) patternNames(id, (name) => {
        if (declaration.kind !== 'let' && declaration.kind !== 'var') constants.add(name);
        else if (!found.assigned.has(name)) constants.add(name);
      });
    } else if (declaration?.id && !found.assigned.has(declaration.id.name)) constants.add(declaration.id.name);
  }
  const local = (exported, name, at) => {
    shape.local.push({ exported, local: name, at });
    if (constants.has(name)) shape.constant.add(exported);
  };
  for (const node of ast.body) {
    if (node.type === 'ImportDeclaration') {
      const from = request(node);
      for (const specifier of node.specifiers) {
        const imported = specifier.type === 'ImportDefaultSpecifier' ? 'default' : specifier.type === 'ImportNamespaceSpecifier' ? null : nameOf(specifier.imported);
        shape.bindings.push({ local: specifier.local.name, request: from, imported, start: (specifier.imported ?? specifier.local).start, end: (specifier.imported ?? specifier.local).end });
      }
      patch(node.start, node.end, blank(text.slice(node.start, node.end)));
    } else if (node.type === 'ExportAllDeclaration') {
      const from = request(node);
      if (node.exported) shape.indirect.push({ exported: nameOf(node.exported), request: from, imported: null, start: node.start, end: node.end });
      else shape.stars.push(from);
      patch(node.start, node.end, blank(text.slice(node.start, node.end)));
    } else if (node.type === 'ExportNamedDeclaration') {
      if (node.source) {
        const from = request(node);
        for (const specifier of node.specifiers) shape.indirect.push({ exported: nameOf(specifier.exported), request: from, imported: nameOf(specifier.local), start: specifier.local.start, end: specifier.local.end });
        patch(node.start, node.end, blank(text.slice(node.start, node.end)));
      } else if (node.declaration) {
        if (node.declaration.id) local(node.declaration.id.name, node.declaration.id.name);
        else for (const { id } of node.declaration.declarations) patternNames(id, (name) => local(name, name));
        patch(node.start, node.declaration.start, blank(text.slice(node.start, node.declaration.start)));
      } else {
        for (const specifier of node.specifiers) local(nameOf(specifier.exported), specifier.local.name, specifier.start);
        patch(node.start, node.end, blank(text.slice(node.start, node.end)));
      }
    } else if (node.type === 'ExportDefaultDeclaration') {
      const { declaration } = node;
      if (declaration.id && /Declaration$/.test(declaration.type)) {
        local('default', declaration.id.name);
        patch(node.start, declaration.start, blank(text.slice(node.start, declaration.start)));
      } else if (declaration.type === 'FunctionDeclaration') {
        shape.defaultName = own;
        constants.add(own);
        local('default', own);
        const open = text.indexOf('(', declaration.start);
        const head = `${text.slice(declaration.start, open).trimEnd()} ${own}`;
        patch(node.start, open, `;${head.padStart(open - node.start - 1)}`);
      } else {
        constants.add(own);
        shape.local.push({ exported: 'default', local: own, held: true });
        shape.constant.add('default');
        const [keywords] = /^export(?:\s|\/\*[^]*?\*\/|\/\/[^\n]*\n)*default\s?/.exec(text.slice(node.start));
        const lead = `let ${own}={default:`;
        patch(node.start, node.start + keywords.length, lead + keywords.slice(lead.length).replace(/[^\n\r]/g, ' '));
        const end = text[node.end - 1] === ';' ? node.end - 1 : node.end;
        patch(end, node.end, '};');
      }
    }
  }
  const imported = new Map(shape.bindings.map((binding) => [binding.local, binding]));
  for (const entry of shape.local) {
    const binding = imported.get(entry.local);
    if (binding) shape.indirect.push({ exported: entry.exported, request: binding.request, imported: binding.imported, start: binding.start, end: binding.end });
  }
  shape.local = shape.local.filter(({ local: name }) => !imported.has(name));
  return shape;
};

export const positionOf = (text, at) => {
  const before = text.slice(0, at);
  const line = (before.match(/\n/g)?.length ?? 0) + 1;
  const start = before.lastIndexOf('\n') + 1;
  const end = text.indexOf('\n', at);
  return { line, column: at - start, content: text.slice(start, end === -1 ? undefined : end).replace(/\r$/, '') };
};

export const pointAt = (name, text, start, end) => {
  const { line, column, content } = positionOf(text, start);
  return `${name}:${line}\n${content}\n${content.slice(0, column).replace(/[^\t]/g, ' ')}${'^'.repeat(Math.max(1, Math.min(end - start, content.length - column)))}\n`;
};

const REWORDED = [
  [/^'import' and 'export' may appear only with 'sourceType: module'$/, (word) => (word === 'import' ? 'Cannot use import statement outside a module' : `Unexpected token '${word}'`)],
  [/^Cannot use 'import\.meta' outside a module$/, () => "Cannot use 'import.meta' outside a module"],
  [/^Unterminated string constant$/, () => 'Invalid or unexpected token'],
  [/^Unexpected character/, () => 'Invalid or unexpected token'],
  [/^Unterminated template$/, () => 'Unterminated template literal'],
  [/^Unterminated comment$/, () => 'Invalid or unexpected token'],
  [/^'return' outside of function$/, () => 'Illegal return statement'],
  [/^Unsyntactic break$/, () => 'Illegal break statement'],
  [/^Unsyntactic continue$/, () => 'Illegal continue statement: no surrounding iteration statement'],
  [/^Assigning to rvalue$/, () => 'Invalid left-hand side in assignment'],
  [/^Duplicate export '(.*)'$/, (word, [, name]) => `Duplicate export of '${name}'`],
  [/^Export '(.*)' is not defined$/, (word, [, name]) => `Export '${name}' is not defined in module`],
];

const wordAt = (text, at) => /^(?:[\p{ID_Start}$_#][\p{ID_Continue}$]*|\d[\w.]*|=>|[=!]==?|&&|\|\||\*\*|\+\+|--|\?\?|\?\.|\.\.\.|"[^"\n]*"|'[^'\n]*'|["'][^\n]*|\S)/u.exec(text.slice(at, at + 200))?.[0] ?? '';

const KEYWORDS = new Set('break case catch class const continue debugger default delete do else export extends finally for function if import in instanceof new return super switch this throw try typeof var void while with enum null true false'.split(' '));

const messageFor = (error, text) => {
  const plain = error.message.replace(/ \(\d+:\d+\)$/, '');
  const word = wordAt(text, error.pos);
  for (const [pattern, wording] of REWORDED) {
    const match = pattern.exec(plain);
    if (match) return wording(word, match);
  }
  if (plain !== 'Unexpected token') return plain;
  if (text.slice(error.pos).trim() === '') return 'Unexpected end of input';
  if (/^["']/.test(word)) return 'Unexpected string';
  if (/^\d/.test(word)) return 'Unexpected number';
  if (/^[\p{ID_Start}$_]/u.test(word) && !KEYWORDS.has(word)) return `Unexpected identifier '${word}'`;
  return `Unexpected token '${word}'`;
};

const nativeMessage = (code) => {
  try {
    indirectEval(`(async function () { "use strict"; ${code}\n})`);
  } catch (error) {
    if (error instanceof SyntaxError) return error.message;
  }
  return null;
};

const moduleSyntaxError = (error, text, name) => {
  const seen = [];
  statements = seen;
  try {
    parseModule(text);
  } catch {
  } finally {
    statements = null;
  }
  let code = '';
  let from = 0;
  for (const node of seen) {
    if (node.start < from) continue;
    const end = node.declaration && node.type === 'ExportNamedDeclaration' ? node.declaration.start : node.end;
    code += text.slice(from, node.start) + (node.type === 'ExportDefaultDeclaration' ? `(${text.slice(node.declaration.start, node.declaration.end)});` : ';');
    from = end;
  }
  code += text.slice(from);
  const worded = messageFor(error, text);
  let message = nativeMessage(withoutHashbang(code));
  if (message === null || /outside a module|Unexpected token 'export'/.test(message)) message = worded;
  if (/^await is only valid/.test(message)) message = 'Unexpected reserved word';
  return locate(new SyntaxError(message), error, text, name);
};

const locate = (error, parsed, text, name) => {
  const at = Math.min(parsed.pos ?? 0, text.length);
  setArrow(error, pointAt(name, text, at, at + Math.max(1, wordAt(text, at).length)));
  error.stack = `${error.name}: ${error.message}`;
  return error;
};

const scriptSyntaxError = (error, text, name) => {
  for (const parse of [parseScript, parseModule]) {
    try {
      parse(text);
    } catch (parsed) {
      if (parsed.pos !== undefined) return locate(new SyntaxError(error.message), parsed, text, name);
    }
  }
  setArrow(error, `${name}\n`);
  error.stack = `${error.name}: ${error.message}`;
  return error;
};

const compiles = (text) => {
  try {
    new Function(withoutHashbang(text));
    return true;
  } catch {
    return false;
  }
};

const moduleOr = (text, otherwise) => {
  try {
    return { kind: 'module', shape: readModule(withoutHashbang(text), parseModule(text)) };
  } catch {
    return { kind: 'script', code: otherwise() };
  }
};

const study = cached((text) => {
  const plain = () => withoutHashbang(text);
  if (!MODULE_WORD.test(text)) return { kind: 'script', code: plain() };
  if (!MODULE_SYNTAX.test(text)) return compiles(text) ? { kind: 'script', code: plain() } : moduleOr(text, plain);
  try {
    return { kind: 'script', code: patched(plain(), renames(survey(parseScript(text)).imports)) };
  } catch {
    return moduleOr(text, () => plain().replace(DYNAMIC_IMPORT, IMPORT_NAME));
  }
});

const studyModule = cached((text) => readModule(withoutHashbang(text), parseModule(text)));

export const looksLikeModule = (text) => study(text).kind === 'module';

export const moduleShape = (text, name) => {
  const known = study(text);
  if (known.kind === 'module') return known.shape;
  try {
    return studyModule(text);
  } catch (error) {
    throw moduleSyntaxError(error, text, name);
  }
};

const outerValues = (program, dynamicImport) => ({ process: program.process, console: program.console, global: globalThis, navigator: program.navigator, [IMPORT_NAME]: dynamicImport, ...Object.fromEntries(HIDDEN_NAMES.map((name) => [name, undefined])) });

const scriptCode = (text) => {
  const known = study(text);
  return known.kind === 'module' ? withoutHashbang(text) : known.code;
};

export const compileScript = (text, name, program, dynamicImport, wrap = null) => {
  const code = scriptCode(text);
  const head = `(function (${OUTER}) { return `;
  const opening = 'function (exports, require, module, __filename, __dirname) { ';
  const [inner, shift] = wrap ? [wrap(code), wrap('\0').indexOf('\0')] : [`${opening}${code}\n}`, opening.length];
  registerScript(name, { shift: head.length + shift });
  let outer;
  try {
    outer = indirectEval(`${head}${inner}\n})\n//# sourceURL=${name}`);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw scriptSyntaxError(error, text, name);
  }
  return outer(...Object.values(outerValues(program, dynamicImport)));
};

const checkEval = (code, text, name) => {
  try {
    new Function(code);
  } catch (error) {
    if (error instanceof SyntaxError) throw scriptSyntaxError(error, text, name);
  }
  if (!/\breturn\b/.test(code)) return;
  try {
    acorn.parse(text, { ...OPTIONS, sourceType: 'script' });
  } catch (parsed) {
    if (/^'return'/.test(parsed.message)) throw locate(new SyntaxError('Illegal return statement'), parsed, text, name);
  }
};

export const compileEval = (text, name, program, dynamicImport, builtins) => {
  const code = scriptCode(text);
  registerScript(name, { shift: 0, source: text });
  const values = { ...builtins, ...outerValues(program, dynamicImport) };
  const own = 'ˢcode';
  const outer = indirectEval(`(function (${Object.keys(values).join(', ')}) { return function (exports, require, module, __filename, __dirname, ${own}) { return eval(${own}); }; })`);
  const run = outer(...Object.values(values));
  return function (...args) {
    checkEval(code, text, name);
    return run.call(this, ...args, `${code}\n//# sourceURL=${name}`);
  };
};

const scopeNames = (statements, wanted) => {
  const names = new Set();
  const add = (name) => {
    if (wanted.has(name)) names.add(name);
  };
  for (const statement of statements) {
    if (!statement) continue;
    if (statement.type === 'VariableDeclaration' && statement.kind !== 'var') for (const { id } of statement.declarations) patternNames(id, add);
    else if ((statement.type === 'FunctionDeclaration' || statement.type === 'ClassDeclaration') && statement.id) add(statement.id.name);
  }
  return names;
};

const varNames = (body, wanted) => {
  const names = new Set();
  const add = (name) => {
    if (wanted.has(name)) names.add(name);
  };
  const visit = (node) => {
    if (FUNCTIONS.has(node.type) || node.type === 'ClassBody') return;
    if (node.type === 'VariableDeclaration' && node.kind === 'var') for (const { id } of node.declarations) patternNames(id, add);
    childrenOf(node, visit);
  };
  visit(body);
  return names;
};

const references = (ast, wanted) => {
  const found = [];
  const hide = (hidden, names) => (names.size === 0 ? hidden : new Set([...hidden, ...names]));
  const seen = (node, hidden) => wanted.has(node.name) && !hidden.has(node.name);
  const pattern = (node, hidden, writes) => {
    if (!node) return;
    if (node.type === 'Identifier') {
      if (writes && seen(node, hidden)) found.push({ start: node.start, end: node.end, name: node.name, kind: 'name' });
    } else if (node.type === 'ObjectPattern') {
      for (const property of node.properties) {
        if (property.type === 'RestElement') pattern(property.argument, hidden, writes);
        else {
          if (property.computed) visit(property.key, hidden);
          const target = property.value.type === 'AssignmentPattern' ? property.value.left : property.value;
          if (property.shorthand && writes && seen(target, hidden)) found.push({ start: target.start, end: target.end, name: target.name, kind: 'shorthand' });
          else pattern(target, hidden, writes);
          if (property.value.type === 'AssignmentPattern') visit(property.value.right, hidden);
        }
      }
    } else if (node.type === 'ArrayPattern') for (const element of node.elements) pattern(element, hidden, writes);
    else if (node.type === 'AssignmentPattern') {
      pattern(node.left, hidden, writes);
      visit(node.right, hidden);
    } else if (node.type === 'RestElement') pattern(node.argument, hidden, writes);
    else visit(node, hidden);
  };
  const all = (nodes, hidden) => {
    for (const node of nodes) if (node) visit(node, hidden);
  };
  const called = (node, hidden) => {
    if (node.type === 'Identifier') {
      if (seen(node, hidden)) found.push({ start: node.start, end: node.end, name: node.name, kind: 'call' });
    } else visit(node, hidden);
  };
  const visit = (node, hidden) => {
    switch (node.type) {
      case 'Identifier':
        if (seen(node, hidden)) found.push({ start: node.start, end: node.end, name: node.name, kind: 'name' });
        return;
      case 'FunctionDeclaration':
      case 'FunctionExpression':
      case 'ArrowFunctionExpression': {
        const names = varNames(node.body, wanted);
        for (const parameter of node.params) patternNames(parameter, (name) => wanted.has(name) && names.add(name));
        if (node.type === 'FunctionExpression' && node.id && wanted.has(node.id.name)) names.add(node.id.name);
        const inner = hide(hidden, names);
        for (const parameter of node.params) pattern(parameter, inner, false);
        visit(node.body, inner);
        return;
      }
      case 'ClassDeclaration':
      case 'ClassExpression': {
        const inner = node.id && wanted.has(node.id.name) ? hide(hidden, new Set([node.id.name])) : hidden;
        if (node.superClass) visit(node.superClass, inner);
        visit(node.body, inner);
        return;
      }
      case 'Program':
      case 'BlockStatement':
        all(node.body, node.type === 'Program' ? hidden : hide(hidden, scopeNames(node.body, wanted)));
        return;
      case 'StaticBlock':
        all(node.body, hide(hidden, new Set([...varNames({ type: 'x', body: node.body }, wanted), ...scopeNames(node.body, wanted)])));
        return;
      case 'SwitchStatement': {
        visit(node.discriminant, hidden);
        const inner = hide(hidden, scopeNames(node.cases.flatMap((entry) => entry.consequent), wanted));
        for (const entry of node.cases) {
          if (entry.test) visit(entry.test, inner);
          all(entry.consequent, inner);
        }
        return;
      }
      case 'ForStatement': {
        const inner = hide(hidden, scopeNames([node.init], wanted));
        all([node.init, node.test, node.update, node.body], inner);
        return;
      }
      case 'ForInStatement':
      case 'ForOfStatement': {
        const inner = hide(hidden, scopeNames([node.left], wanted));
        if (node.left.type === 'VariableDeclaration') visit(node.left, inner);
        else pattern(node.left, hidden, true);
        visit(node.right, inner);
        visit(node.body, inner);
        return;
      }
      case 'CatchClause': {
        const names = new Set();
        patternNames(node.param, (name) => wanted.has(name) && names.add(name));
        const inner = hide(hidden, names);
        pattern(node.param, inner, false);
        visit(node.body, inner);
        return;
      }
      case 'VariableDeclaration':
        for (const { id, init } of node.declarations) {
          pattern(id, hidden, false);
          if (init) visit(init, hidden);
        }
        return;
      case 'MemberExpression':
        visit(node.object, hidden);
        if (node.computed) visit(node.property, hidden);
        return;
      case 'Property':
        if (node.computed) visit(node.key, hidden);
        if (node.shorthand) {
          if (seen(node.value, hidden)) found.push({ start: node.value.start, end: node.value.end, name: node.value.name, kind: 'shorthand' });
        } else visit(node.value, hidden);
        return;
      case 'MethodDefinition':
      case 'PropertyDefinition':
        if (node.computed) visit(node.key, hidden);
        if (node.value) visit(node.value, hidden);
        return;
      case 'LabeledStatement':
        visit(node.body, hidden);
        return;
      case 'BreakStatement':
      case 'ContinueStatement':
      case 'MetaProperty':
      case 'ImportDeclaration':
      case 'ExportAllDeclaration':
        return;
      case 'ExportNamedDeclaration':
        if (node.declaration) visit(node.declaration, hidden);
        return;
      case 'CallExpression':
        called(node.callee, hidden);
        all(node.arguments, hidden);
        return;
      case 'TaggedTemplateExpression':
        called(node.tag, hidden);
        visit(node.quasi, hidden);
        return;
      case 'AssignmentExpression':
        pattern(node.left, hidden, true);
        visit(node.right, hidden);
        return;
      default:
        childrenOf(node, (child) => visit(child, hidden));
    }
  };
  visit(ast, new Set());
  return found.sort((a, b) => a.start - b.start);
};

const livePatches = (shape, live, holder) => {
  if (live.size === 0) return [];
  return references(shape.ast, live).map(({ start, end, name, kind }) => ({ start, end, value: kind === 'call' ? `(0, ${holder}.${name})` : kind === 'shorthand' ? `${name}: ${holder}.${name}` : `${holder}.${name}` }));
};

const editsOf = (text, patches) => {
  const edits = new Map();
  let line = 1;
  let lineStart = 0;
  for (const { start, end, value } of patches.toSorted((a, b) => a.start - b.start)) {
    const added = value.length - (end - start);
    if (added === 0) continue;
    for (let next = text.indexOf('\n', lineStart); next !== -1 && next < start; next = text.indexOf('\n', lineStart)) {
      line += 1;
      lineStart = next + 1;
    }
    if (!edits.has(line)) edits.set(line, []);
    edits.get(line).push({ start: start - lineStart, end: end - lineStart, added });
  }
  return edits;
};

export const compileModule = (shape, name, { program, dynamicImport, live, cyclic, register, values, holder }) => {
  const [setup, given, held] = ['$setup', '$given', '$imports'].map((base) => unused(shape.text, base));
  const patches = [...shape.patches, ...livePatches(shape, live, held)];
  const getters = shape.local.map(({ exported, local, held: boxed }) => `${JSON.stringify(exported)}: () => ${live.has(local) ? `${held}.${local}` : boxed ? `${local}.default` : local}`);
  const fixed = shape.bindings.map(({ local }) => local).filter((local) => !live.has(local));
  const head = [
    `(function (${OUTER}, ${setup}, ${given}, ${held}) { "use strict"; return ${shape.awaits === null ? '' : 'async '}function${cyclic ? '*' : ''} () { `,
    `${setup}({ ${getters.join(', ')} }${shape.defaultName ? `, ${shape.defaultName}` : ''}); `,
    cyclic ? 'yield; ' : '',
    fixed.length > 0 ? `const { ${fixed.join(', ')} } = ${given}(); ` : '',
  ].join('');
  registerScript(name, { shift: head.length, edits: editsOf(shape.text, patches) });
  const outer = indirectEval(`${head}${patched(shape.text, patches)}\n}; })\n//# sourceURL=${name}`);
  return outer(...Object.values(outerValues(program, dynamicImport)), register, values, holder);
};
