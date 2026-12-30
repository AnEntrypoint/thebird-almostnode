import { messageOf, object } from 'gm-lib';

const failure = (content) => ({ content, isError: true });

import { endpoint, serverReady } from './thebird-base.js';
import { thebirdHub } from './mcp-core.js';
import { tileLayout } from './tile-layout.js';
import { craftLoader } from './craft-loader.js';
import { createBirdmanTool } from './birdman-browser.js';
import { createCraftControl } from './craft-control.js';
import { createCraftRouter } from './craft-desktop.js';
import { desktop } from './desktop-bridge.js';

const THEBIRD_MCP = endpoint('mcp/thebird');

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
  };
};

const textOf = (result) => {
  const text = typeof result?.content === 'string' ? result.content : JSON.stringify(result?.content ?? '');
  if (result?.isError) throw new Error(text);
  return text;
};

const MISSING = { thebird_pane: 'the page has no terminal screen yet', thebird_run: 'the page has no run state yet' };

const readingTools = (host, viaNode) => {
  const hub = thebirdHub();
  const local = (name, input) => {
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

const surfaces = new WeakMap();

const craftControlFor = (host) => {
  const fsOp = host?.fsOp ? (payload) => host.fsOp(payload) : null;
  return createCraftRouter({ fsOp, panel: createCraftControl({ fsOp, show: () => tileLayout.act({ action: 'show', id: 'panel:craft' }) }) });
};

const buildGmTools = (host) => {
  const reach = thebirdReach();
  const viaNode = (name, input, fallback) => reach.tool(name, '', {}, fallback).execute(input ?? {});
  return [
    ...readingTools(host, viaNode),
    tileLayout.tool(),
    createBirdmanTool({ fsOp: host?.fsOp ?? null }),
    craftLoader.tool(globalThis.document ? craftControlFor(host) : null),
    desktop.tool(),
  ];
};

export const thebirdGmTools = (host) => {
  if (host === null || typeof host !== 'object') return buildGmTools(host);
  if (!surfaces.has(host)) surfaces.set(host, buildGmTools(host));
  return surfaces.get(host);
};
