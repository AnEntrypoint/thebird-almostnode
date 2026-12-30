const READS = new Set(['read', 'readBase64', 'stat', 'list']);

export const withFreshReads = (fsOp, refresh) => async (payload) => {
  if (payload.fresh === true && typeof payload.path === 'string') await refresh(payload.path);
  return fsOp(payload);
};

export const withFolderReads = (fsOp, refresh) => async (payload) => {
  if (READS.has(payload.op) && typeof payload.path === 'string') await refresh(payload.path, payload.recursive === true);
  return fsOp(payload);
};
