import { Context } from '@freddie/cordis';
import Loader from '@freddie/cordis-plugin-loader';
import { SessionId } from '@freddie/freddie-session';
import { createUserMessage } from '@freddie/freddie-llm';
import { installModelSelection } from '@freddie/freddie-agent';
import { toFetchHandler } from '@freddie/freddie-host-apiproxy';
import { pageRoster, uiRoster } from './roster.js';
import { bindRuntimeHost } from './runtime-thebird.js';

const CREDENTIAL_REF = 'THEBIRD_GM_API_KEY';

export const startFreddieHost = async ({ modules, host, tools = [], gm, store, ui = false }) => {
  if (ui && store === undefined) throw new Error('freddie page host: the web UI roster needs a store');
  bindRuntimeHost(host);
  const ctx = new Context();
  ctx.provide('gmSessionHost', host);
  ctx.provide('thebirdHost', { ...host, tools, store, credentials: (ref) => (ref === CREDENTIAL_REF ? gm().apiKey : undefined) });
  await ctx.plugin(Loader);
  ctx.loader.internal = {
    import: async (name) => {
      const found = modules[name];
      if (found === undefined) throw new Error(`freddie page host: no module bundled for ${name}`);
      return found;
    },
  };
  const settings = gm();
  const roster = (ui ? uiRoster : pageRoster)({ provider: settings.provider || 'page', baseUrl: settings.baseUrl, model: settings.model, protocol: settings.protocol, credentialRef: CREDENTIAL_REF });
  for (const entry of roster) await ctx.loader.create(entry);
  await ctx.loader.await();
  const failures = [...ctx.loader.entries()].filter((entry) => entry.fiber === undefined || entry.fiber.state !== 2);
  if (failures.length) {
    const lines = failures.map((entry) => {
      const fiber = entry.fiber;
      const missing = fiber ? Object.keys(fiber.inject).filter((service) => fiber.ctx.get(service) === undefined) : [];
      return `${entry.options.name}: ${fiber ? `state ${fiber.state}` : 'import failed'}${missing.length ? ` waiting for ${missing.join(', ')}` : ''}${fiber?._error ? ` ${fiber._error.message}` : ''}`;
    });
    throw new Error(`freddie page host: ${failures.length} entries did not activate\n${lines.join('\n')}`);
  }
  if (ui) {
    const workspaces = ctx.get('workspaceRegistry');
    if (workspaces.list().length === 0) await workspaces.create('/workspace', 'workspace');
  }
  const prompt = async (text, { cwd = '/workspace' } = {}) => {
    const agents = ctx.get('agents');
    const selection = ctx.get('agentDefaultModel').currentSelection();
    const { agent } = await agents.create({
      sessionId: SessionId(`session-${crypto.randomUUID()}`),
      meta: { cwd },
      agentOptions: { provider: selection.provider, model: selection.model },
      setup: (agentCtx) => {
        installModelSelection(agentCtx, { current: selection, assembled: undefined });
      },
    });
    await agent.whenIdle();
    const firstSeq = agent.session.seq;
    agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }));
    await agent.whenIdle();
    const events = agent.session.events.filter((event) => event.seq >= firstSeq);
    const answer = events.filter((event) => event.type === 'assistant/message').flatMap((event) => event.data.message.content).filter((block) => block.type === 'text').map((block) => block.text).join('');
    return { answer, events, reason: events.findLast((event) => event.type === 'turn/end')?.data.reason };
  };
  const api = ui ? ctx.get('connection').createSharedFetchHandler('/api', toFetchHandler(ctx.get('apiProxy'))) : undefined;
  return { ctx, prompt, fetch: api ? (input, init) => api.fetch(input instanceof Request ? input : new Request(input, init)) : undefined, dispose: () => ctx.fiber.dispose() };
};
