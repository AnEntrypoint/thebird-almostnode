export const withFreshReads = (fsOp, refresh) => async (payload) => {
  if (payload.fresh === true && typeof payload.path === 'string') await refresh(payload.path);
  return fsOp(payload);
};
