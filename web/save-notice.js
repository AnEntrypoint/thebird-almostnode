const withNotice = (result, notice) => {
  const output = result?.output ?? '';
  return { ...result, output: `${output}${output && !output.endsWith('\n') ? '\n' : ''}${notice}` };
};

export const noticed = (save, work, tell = () => {}) => async (...args) => {
  const saved = () => save().then(() => '', (error) => `thebird: ${error.message}\n`);
  let result;
  try {
    result = await work(...args);
  } catch (error) {
    await saved();
    throw error;
  }
  const notice = await saved();
  if (!notice) return result;
  tell(notice);
  return withNotice(result, notice);
};
