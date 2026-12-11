const UNAVAILABLE = (tool) => `${tool} is not available on the thebird page yet`;

const failure = (content) => ({ content, isError: true });

import { endpoint, serverReady } from './thebird-base.js';
import { createFileTools } from './fx-file-tools.js';
import { createAskTool, createBashTool } from './fx-shell-tools.js';
import { createRunCodeTool } from './fx-run-code.js';

const THEBIRD_MCP = endpoint('mcp/thebird');

const THEBIRD_REGISTRY = endpoint('registry');

const DEFAULT_PANE_LINES = 60;

const MAX_PANE_LINES = 500;

const APPS_CAPABILITY = 'listing apps and open ports from the Node app supervisor';

const PUBLISH_CAPABILITY = 'publishing or registering webservers, served under /sites/<id>/';

const UNREGISTER_CAPABILITY = 'removing a registered webserver from the Node registry';

const boundedLines = (lines) => {
  if (typeof lines !== 'number' || !Number.isFinite(lines)) return DEFAULT_PANE_LINES;
  return Math.min(MAX_PANE_LINES, Math.max(1, Math.trunc(lines)));
};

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

const callNodeThebird = async (name, args) => {
  let reply;
  try {
    await serverReady();
    const response = await fetch(THEBIRD_MCP, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    });
    if (!response.ok) return failure(`${name}: the thebird host at this origin answered HTTP ${response.status}`);
    reply = await response.json();
  } catch (error) {
    return failure(`${name}: the thebird host at this origin did not answer (${error?.message ?? String(error)})`);
  }
  if (reply?.error) return failure(`${name}: ${reply.error.message}`);
  const text = reply?.result?.content?.[0]?.text;
  if (typeof text !== 'string') return failure(`${name}: unexpected reply from the thebird host`);
  return { content: text, isError: reply.result.isError === true };
};

const callNodeRegistry = async (method, body) => {
  let reply;
  try {
    await serverReady();
    const response = await fetch(THEBIRD_REGISTRY, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) return failure(`thebird registry: the host at this origin answered HTTP ${response.status}`);
    reply = await response.json();
  } catch (error) {
    return failure(`thebird registry: the host at this origin did not answer (${error?.message ?? String(error)})`);
  }
  return { content: JSON.stringify(reply) };
};

const pageRun = (host) => {
  const snapshot = host.localState?.();
  if (!snapshot) return failure('thebird_run: the page has no run state yet');
  return { content: JSON.stringify({ ...snapshot.run, updatedAt: Date.now(), current: true, ageMs: 0, stale: false, fx: snapshot.fx }) };
};

const pagePane = (host, input) => {
  const snapshot = host.localState?.();
  if (!snapshot) return failure('thebird_pane: the page has no terminal screen yet');
  const pane = snapshot.pane ?? {};
  const screen = Array.isArray(pane.lines) ? pane.lines.map(String) : [];
  return {
    content: JSON.stringify({
      updatedAt: Date.now(),
      current: true,
      ageMs: 0,
      stale: false,
      cols: pane.cols ?? null,
      rows: pane.rows ?? null,
      cursor: pane.cursor ?? null,
      lines: screen.slice(-boundedLines(input.lines)),
    }),
  };
};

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
    return failure(`thebird_register: ${error?.message ?? String(error)}`);
  }
};

const textOf = (result) => {
  const text = typeof result?.content === 'string' ? result.content : JSON.stringify(result?.content ?? '');
  if (result?.isError) throw new Error(text);
  return text;
};

const object = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });

const thebirdFxTools = (host) => {
  const reach = thebirdReach();
  const viaNode = (name, input, fallback) => reach.tool(name, '', {}, fallback).execute(input ?? {});
  return [
    {
      name: 'thebird_pane',
      description: 'Read the last lines of the thebird terminal screen, read-only. Optional lines, up to 500.',
      inputSchema: object({ lines: { type: 'integer' } }),
      idempotent: true,
      execute: async (input) => textOf(await viaNode('thebird_pane', input, (args) => pagePane(host, args))),
    },
    {
      name: 'thebird_run',
      description: 'Read the thebird run snapshot, read-only: busy state, current command, cwd, last exit code, engine states and agent status.',
      inputSchema: object({}),
      idempotent: true,
      execute: async () => textOf(await viaNode('thebird_run', {}, () => pageRun(host))),
    },
    {
      name: 'thebird_ports',
      description: 'List the apps and open ports from the thebird Node app supervisor, read-only.',
      inputSchema: object({}),
      idempotent: true,
      execute: async () => textOf(await viaNode('thebird_ports', {}, () => staticFailure('thebird_ports', APPS_CAPABILITY))),
    },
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

export const createFxHostTools = (host = {}) => {
  const tools = [...createFileTools(host), createBashTool(host), createAskTool(host), ...thebirdFxTools(host)];
  tools.push(createRunCodeTool(host, () => tools));
  return tools;
};

export { applyEdit } from './fx-file-tools.js';

export const FX_TOOL_NAMES = createFxHostTools().map((tool) => tool.name);
