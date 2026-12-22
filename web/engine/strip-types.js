import { codedError } from '../arg-errors.js';

export const stripTypes = (text, name) => {
  throw codedError(TypeError, 'ERR_UNKNOWN_FILE_EXTENSION', `Unknown file extension ".ts" for ${name}`);
};
