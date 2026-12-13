import { createBrowserHost, pageHostDefaults, systemPromptFor } from 'gm-lib/browser';
import { thebirdGmTools } from './gm-host-tools.js';
import { CAPABILITY_SHAPES } from './capability-shapes.js';

const PAGE_OPTIONS = { surface: 'all', auditor: true };
const environmentPrompt = () => `${pageHostDefaults().environmentPrompt}\n\n${CAPABILITY_SHAPES}`;

export const pageSystemPrompt = () => systemPromptFor({ ...pageHostDefaults(), ...PAGE_OPTIONS, environmentPrompt: environmentPrompt() });

export const createGmHost = ({ client, ask, localState }) => createBrowserHost({
  client,
  ask,
  localState,
  ...PAGE_OPTIONS,
  environmentPrompt: environmentPrompt(),
  extraTools: (host) => thebirdGmTools(host),
});
