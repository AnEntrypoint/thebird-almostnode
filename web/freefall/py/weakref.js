import { Dict, KeyError, cls } from './core.js';

export const WeakKeyDictionary = cls(
  class WeakKeyDictionary {
    constructor() {
      this.entries = new Map();
    }
    get(key, fallback = null) {
      return this.entries.has(key) ? this.entries.get(key) : fallback;
    }
    getitem(key) {
      if (!this.entries.has(key)) throw new KeyError(key);
      return this.entries.get(key);
    }
    __getitem__(key) {
      return this.getitem(key);
    }
    __setitem__(key, value) {
      this.entries.set(key, value);
    }
    __contains__(key) {
      return this.entries.has(key);
    }
    __len__() {
      return this.entries.size;
    }
    pop(key, fallback) {
      const value = this.get(key, fallback);
      this.entries.delete(key);
      return value;
    }
    setdefault(key, value = null) {
      if (!this.entries.has(key)) this.entries.set(key, value);
      return this.entries.get(key);
    }
  },
);
export const WeakSet = cls(class WeakSet extends Dict {});
