const READER_VARIABLE = '__thebird_reader';
export const passedReader = (ctx) => (ctx.env.has(READER_VARIABLE) ? { [READER_VARIABLE]: ctx.env.get(READER_VARIABLE) } : {});
const PIPE_ROOM = 65536;
const NEWLINE = 10;

const newlines = (part) => {
  let count = 0;
  if (typeof part === 'string') for (let at = part.indexOf('\n'); at !== -1; at = part.indexOf('\n', at + 1)) count++;
  else for (const byte of part) if (byte === NEWLINE) count++;
  return count;
};

export const readerOf = (ctx) => {
  const wants = ctx.env.get(READER_VARIABLE);
  if (!wants) return null;
  const byLine = wants[0] === 'n';
  let missing = Number(wants.slice(1));
  let extra = 0;
  const read = (part) => {
    if (missing > 0) missing -= byLine ? newlines(part) : part.length;
    else extra += part.length;
  };
  return {
    read,
    satisfied: () => missing <= 0,
    left: (part) => {
      read(part);
      return extra > PIPE_ROOM;
    },
  };
};
