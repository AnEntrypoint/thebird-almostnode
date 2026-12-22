import { encodeText, wholeText } from './byte-text.js';
import { look } from './shell-paths.js';
import { binaryStringToUint8, uint8ToBinaryString } from './engine/utils/binary-encoding.js';

export const stdinBytes = (text = '') => binaryStringToUint8(text) ?? encodeText(text);

export const fileBytes = async (name, ctx) => {
  const { path, info, reason } = await look(ctx, name);
  if (!info) return { error: reason };
  if (info.isDirectory) return { error: 'Is a directory' };
  return { bytes: new Uint8Array(await ctx.fs.readFileBuffer(path)) };
};

export const asStdin = (bytes) => uint8ToBinaryString(bytes);

export const textResult = (stdout, rest = {}) => {
  const whole = wholeText(stdout);
  const output = whole.isWellFormed() ? { stdout: whole } : { stdout: uint8ToBinaryString(encodeText(whole)), stdoutKind: 'bytes' };
  return { stderr: '', exitCode: 0, ...rest, ...output };
};

export const textBytes = (text) => asStdin(encodeText(text));
