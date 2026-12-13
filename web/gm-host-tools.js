import { messageOf, object } from './common.js';
const UNAVAILABLE = (tool) => `${tool} is not available on the thebird page yet`;

const failure = (content) => ({ content, isError: true });

import { endpoint, serverReady } from './thebird-base.js';
import { thebirdHub } from './mcp-core.js';
import { createFileTools } from './gm-file-tools.js';
import { createAskTool, createBashTool } from './gm-shell-tools.js';
import { createRunCodeTool } from './gm-run-code.js';
import { tileLayout } from './tile-layout.js';
import { craftLoader } from './craft-loader.js';
import { createCraftControl } from './craft-control.js';
import { desktop } from './desktop-bridge.js';

const THEBIRD_MCP = endpoint('mcp/thebird');

const THEBIRD_REGISTRY = endpoint('registry');

const APPS_CAPABILITY = 'listing apps and open ports from the Node app supervisor';

const PUBLISH_CAPABILITY = 'publishing or registering webservers, served under /sites/<id>/';

const UNREGISTER_CAPABILITY = 'removing a registered webserver from the Node registry';

const staticFailure = (name, capability) => failure(`${name} is unavailable on this static page: ${capability} needs the thebird Node host, and no Node host answers at this origin.`);

const probeNodeHost = async () => {
  try {
    await serverReady();
    const response = await fetch(THEBIRD_MCP);
    return response.ok && (await response.json())?.name === 'thebird';
  } catch {
    return false;
  }
};

const callNode = async (label, url, init, read) => {
  let reply;
  try {
    await serverReady();
    const response = await fetch(url, { ...init, headers: { 'content-type': 'application/json' } });
    if (!response.ok) return failure(`${label}: the thebird host at this origin answered HTTP ${response.status}`);
    reply = await response.json();
  } catch (error) {
    return failure(`${label}: the thebird host at this origin did not answer (${messageOf(error)})`);
  }
  return read(reply);
};

const callNodeThebird = (name, args) => callNode(name, THEBIRD_MCP, {
  method: 'POST',
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
}, (reply) => {
  if (reply?.error) return failure(`${name}: ${reply.error.message}`);
  const text = reply?.result?.content?.[0]?.text;
  return typeof text === 'string' ? { content: text, isError: reply.result.isError === true } : failure(`${name}: unexpected reply from the thebird host`);
});

const callNodeRegistry = (method, body) => callNode('thebird registry', THEBIRD_REGISTRY, { method, body: JSON.stringify(body) }, (reply) => ({ content: JSON.stringify(reply) }));

const thebirdReach = () => {
  let probe = null;
  const nodePresent = () => {
    probe ??= probeNodeHost();
    return probe;
  };
  return {
    tool: (name, description, properties, page) => ({
      name,
      description,
      inputSchema: { type: 'object', properties, additionalProperties: false },
      execute: async (input) => ((await nodePresent()) ? callNodeThebird(name, input ?? {}) : page(input ?? {})),
    }),
    gate: async (name, capability, nodeRun) => ((await nodePresent()) ? nodeRun() : staticFailure(name, capability)),
  };
};

const registerWebserver = async (input, publish) => {
  if (input.dir === undefined) return callNodeRegistry('POST', input);
  if (typeof publish !== 'function') return failure(UNAVAILABLE('thebird_register with dir'));
  try {
    const { id, title, description, dir } = input;
    return { content: JSON.stringify(await publish({ id, title, description, dir })) };
  } catch (error) {
    return failure(`thebird_register: ${messageOf(error)}`);
  }
};

const textOf = (result) => {
  const text = typeof result?.content === 'string' ? result.content : JSON.stringify(result?.content ?? '');
  if (result?.isError) throw new Error(text);
  return text;
};

const MISSING = { thebird_pane: 'the page has no terminal screen yet', thebird_run: 'the page has no run state yet' };

const readingTools = (host, viaNode) => {
  const hub = thebirdHub({ ports: async () => [] });
  const local = (name, input) => {
    if (name === 'thebird_ports') return staticFailure(name, APPS_CAPABILITY);
    const snapshot = host.localState?.();
    if (!snapshot) return failure(`${name}: ${MISSING[name]}`);
    hub.store(snapshot);
    return { content: JSON.stringify(hub.tools[name].run(input)) };
  };
  return Object.entries(hub.tools).map(([name, tool]) => ({
    name,
    description: tool.description,
    inputSchema: tool.input ?? object({}),
    idempotent: true,
    execute: async (input) => textOf(await viaNode(name, input, (args) => local(name, args))),
  }));
};

const thebirdGmTools = (host) => {
  const reach = thebirdReach();
  const viaNode = (name, input, fallback) => reach.tool(name, '', {}, fallback).execute(input ?? {});
  return [
    ...readingTools(host, viaNode),
    tileLayout.tool(),
    craftLoader.tool(globalThis.document ? createCraftControl({ fsOp: host?.fsOp ? (payload) => host.fsOp(payload) : null, show: () => tileLayout.act({ action: 'show', id: 'panel:craft' }) }) : null),
    desktop.tool(),
    {
      name: 'thebird_register',
      description: 'Register a webserver with the thebird host. With dir (an existing folder, for example /workspace/ha), publish that folder so the page is served at /sites/<id>/; without dir, only the registry entry is created. Do not use it to create a new project: fix or edit the existing folder first.',
      inputSchema: object({ id: { type: 'string' }, title: { type: 'string' }, description: { type: 'string' }, dir: { type: 'string' } }, ['id']),
      idempotent: false,
      execute: async (input) => {
        const result = input.dir !== undefined && typeof host.publish === 'function'
          ? await registerWebserver(input, host.publish)
          : await reach.gate('thebird_register', PUBLISH_CAPABILITY, () => registerWebserver(input, host.publish));
        return textOf(result);
      },
    },
    {
      name: 'thebird_unregister',
      description: 'Remove a registered webserver from the thebird host registry.',
      inputSchema: object({ id: { type: 'string' } }, ['id']),
      idempotent: false,
      execute: async (input) => textOf(await reach.gate('thebird_unregister', UNREGISTER_CAPABILITY, () => callNodeRegistry('DELETE', input))),
    },
  ];
};

export const createGmHostTools = (host = {}, extraTools = []) => {
  const tools = [...createFileTools(host), createBashTool(host), createAskTool(host), ...thebirdGmTools(host), ...extraTools];
  tools.push(createRunCodeTool(host, () => tools));
  return tools;
};

export { applyEdit } from './gm-file-tools.js';

export const GM_TOOL_NAMES = createGmHostTools().map((tool) => tool.name);