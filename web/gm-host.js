import { createBrowserHost } from 'gm-lib/browser';
import { thebirdGmTools } from './gm-host-tools.js';

export const createGmHost = ({ client, ask, localState }) => createBrowserHost({
  client,
  ask,
  localState,
  surface: 'all',
  extraTools: (host) => thebirdGmTools(host),
});
