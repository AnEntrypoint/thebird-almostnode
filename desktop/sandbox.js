export const DEFAULT = 'default';

export const NAME = '[A-Za-z0-9\\-]{1,40}';

export const sandboxIn = (search) => {
  const name = new URLSearchParams(search).get('sandbox') || DEFAULT;
  if (!new RegExp(`^${NAME}$`).test(name)) throw new Error(`"${name}" is not the name of a sandbox: use 1 to 40 letters, digits or dashes`);
  return name;
};
