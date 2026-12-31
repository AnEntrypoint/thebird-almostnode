import { Dict, cls, eq, takeKw } from './core.js';
import { repr } from './format.js';

export const SimpleNamespace = cls(
  class SimpleNamespace {
    constructor(...args) {
      Object.assign(this, takeKw(args) ?? {});
    }
    __eq__(other) {
      return other?.constructor === this.constructor && eq(new Dict(Object.entries(this)), new Dict(Object.entries(other)));
    }
    __repr__() {
      return `namespace(${Object.entries(this).map(([k, v]) => `${k}=${repr(v)}`).join(', ')})`;
    }
  },
);
export const ModuleType = cls(class ModuleType {});
