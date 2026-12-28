import { createUserMessage } from '@freddie/freddie-llm';
import { createScheduler, eventTools, scheduleTools, sourceInstructions } from 'gm-lib';
import { freddieTool } from './plugins-tools.js';

export const EVENTS_SOURCE = '@thebird/freddie-events';

const textOf = (blocks) => blocks.map((block) => block.text ?? '').join('');

const SIGNALS = {
  'turn/end': (session) => ['turn-end', { turns: session.events.filter(({ type }) => type === 'turn/end').length }],
  'tool/result': (session, { message }) => {
    const [result] = message.content;
    if (!result.isError) return null;
    const call = session.events.findLast(({ type, data }) => type === 'tool/call' && data.callId === result.toolCallId);
    return ['tool-failure', { tool: call?.data.name, message: textOf(result.content) }];
  },
};

const NO_RUN_CODE = 'a Freddie session has no run_code verb; subscribe with a prompt or notify action';

const withoutRunCode = (tool) => (tool.name === 'events_on' ? {
  ...tool,
  execute: (args, options) => (args.action?.type === 'run_code' ? { isError: true, content: NO_RUN_CODE } : tool.execute(args, options)),
} : tool);

const handlersOf = (agent, host) => ({
  prompt(text) {
    agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'plugin', plugin: EVENTS_SOURCE } }));
    return agent.whenIdle();
  },
  runCode() {
    throw new Error(NO_RUN_CODE);
  },
  notify: (sub) => host.notify?.(sub.action.message),
});

export class ThebirdEvents {
  static inject = ['agents', 'gmSessionHost', 'systemPrompt'];

  constructor(ctx) {
    const host = ctx.gmSessionHost;
    const hub = host.eventHub;
    if (hub === undefined) return;
    const installed = new WeakSet();
    const install = (agent) => {
      if (installed.has(agent) || agent.session.header.agentPreset === 'superagent') return;
      installed.add(agent);
      const owner = () => agent.id;
      agent.ctx.effect(() => hub.attach(owner, handlersOf(agent, host)), 'thebirdEvents.attach()');
      for (const tool of [...eventTools(hub.bus, hub.registry, { owner }).map(withoutRunCode), ...scheduleTools(createScheduler({ bus: hub.bus, owner }))]) agent.ctx.tools.register(freddieTool(tool));
      agent.ctx.systemPrompt.section({ name: 'thebird:events', order: 120, text: () => sourceInstructions(hub.registry) });
    };
    for (const agent of ctx.agents.list()) install(agent);
    ctx.on('agent/created', ({ agent }) => install(agent));
    ctx.on('session/event', (session, event) => {
      hub.bus.touch();
      const signal = SIGNALS[event.type]?.(session, event.data);
      if (signal) hub.bus.emit(...signal).catch(() => {});
    });
  }
}
