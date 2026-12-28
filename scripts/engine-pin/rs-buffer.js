const current = () => globalThis.Buffer;

const target = function Buffer(...args) {
  return current()(...args);
};

export const Buffer = new Proxy(target, {
  get(_, key) {
    if (key === Symbol.hasInstance) return (value) => value instanceof current();
    return current()[key];
  },
  set(_, key, value) {
    current()[key] = value;
    return true;
  },
  has: (_, key) => key in current(),
  construct: (_, args) => new (current())(...args),
  apply: (_, self, args) => current()(...args),
});

export const kMaxLength = 2147483647;
export default { Buffer, kMaxLength };
