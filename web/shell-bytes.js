import { binaryStringToUint8, uint8ToBinaryString } from './engine/utils/binary-encoding.js';

export const stdinBytes = (text = '') => binaryStringToUint8(text) ?? new TextEncoder().encode(text);

export const fileBytes = async (name, ctx) => {
  const path = ctx.fs.resolvePath(ctx.cwd, name);
  const info = await ctx.fs.stat(path).catch(() => null);
  if (!info) return { error: 'No such file or directory' };
  if (info.isDirectory) return { error: 'Is a directory' };
  return { bytes: new Uint8Array(await ctx.fs.readFileBuffer(path)) };
};

export const asStdin = (bytes) => uint8ToBinaryString(bytes);
