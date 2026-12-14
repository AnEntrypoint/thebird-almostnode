const settles = (value) => value !== null && typeof value === 'object' && typeof value.then === 'function';

export class AsyncLocalStorage {
  current;

  getStore() {
    return this.current;
  }

  run(store, callback, ...args) {
    const previous = this.current;
    this.current = store;
    let result;
    try {
      result = callback(...args);
    } catch (error) {
      this.current = previous;
      throw error;
    }
    if (!settles(result)) {
      this.current = previous;
      return result;
    }
    const restore = () => {
      if (this.current === store) this.current = previous;
    };
    result.then(restore, restore);
    return result;
  }

  exit(callback, ...args) {
    return this.run(undefined, callback, ...args);
  }

  enterWith(store) {
    this.current = store;
  }

  disable() {
    this.current = undefined;
  }
}
