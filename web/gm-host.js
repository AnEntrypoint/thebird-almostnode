import { createBrowserHost, pageHostDefaults, systemPromptFor } from 'gm-lib/browser';
import { thebirdGmTools } from './gm-host-tools.js';

const PAGE_OPTIONS = { surface: 'all', auditor: true };

export const pageSystemPrompt = () => systemPromptFor({ ...pageHostDefaults(), ...PAGE_OPTIONS });

export const createGmHost = ({ client, ask, localState }) => createBrowserHost({
  client,
  ask,
  localState,
  ...PAGE_OPTIONS,
  extraTools: (host) => thebirdGmTools(host),
});
