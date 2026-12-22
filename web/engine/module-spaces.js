const spaces = new WeakSet();

export const markSpace = (space) => {
  spaces.add(space);
  return space;
};

export const isSpace = (value) => typeof value === 'object' && value !== null && spaces.has(value);
