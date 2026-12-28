import { createGm as createLibGm } from 'gm-lib';

export { defineTool, PROFILES } from 'gm-lib';

export const createGm = ({ surface = 'all', ...options } = {}) => createLibGm({ surface, ...options });
