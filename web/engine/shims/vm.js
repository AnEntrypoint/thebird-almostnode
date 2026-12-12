class Script {
  code;
  constructor(code2, _options2) {
    this.code = code2;
  }
  runInThisContext(_options) {
    return eval(this.code);
  }
  runInNewContext(contextObject, _options2) {
    const keys = contextObject ? Object.keys(contextObject) : [];
    const values = contextObject ? Object.values(contextObject) : [];
    const fn = new Function(...keys, `return eval(${JSON.stringify(this.code)})`);
    return fn(...values);
  }
  runInContext(_context, _options2) {
    return this.runInNewContext(_context, _options2);
  }
  createCachedData() {
    return Buffer.from("");
  }
}
function createContext(contextObject, _options2) {
  return contextObject || {};
}
function isContext(_sandbox) {
  return true;
}
function runInThisContext(code, _options) {
  return eval(code);
}
function runInNewContext(code2, contextObject, _options2) {
  const script = new Script(code2);
  return script.runInNewContext(contextObject);
}
function runInContext(code2, context, _options2) {
  return runInNewContext(code2, context);
}
function compileFunction(code2, params, _options2) {
  return new Function(...params || [], code2);
}
class Module {
  constructor(_code, _options2) {
  }
  link(_linker) {
    return Promise.resolve();
  }
  evaluate(_options2) {
    return Promise.resolve();
  }
  get status() {
    return "unlinked";
  }
  get identifier() {
    return "";
  }
  get context() {
    return {};
  }
  get namespace() {
    return {};
  }
}
class SourceTextModule extends Module {
}
class SyntheticModule extends Module {
  setExport(_name, _value) {
  }
}
var stdin_default = {
  Script,
  createContext,
  isContext,
  runInThisContext,
  runInNewContext,
  runInContext,
  compileFunction,
  Module,
  SourceTextModule,
  SyntheticModule
};
export {
  Module,
  Script,
  SourceTextModule,
  SyntheticModule,
  compileFunction,
  createContext,
  stdin_default as default,
  isContext,
  runInContext,
  runInNewContext,
  runInThisContext
};
