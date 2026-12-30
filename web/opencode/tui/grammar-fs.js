export const mkdir = async () => {};
export const statSync = () => undefined;
export const readFile = async (path) => {
  throw new Error(`the highlighter reads no files (${path})`);
};
export default { mkdir, readFile, statSync };
