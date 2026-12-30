import { NodeServices } from '@effect/platform-node';
import { OpenCode } from '@opencode/client/promise';
import { run } from '@opencode/tui';
import { Global } from '@opencode/util/global';
import { LayerNode } from '@opencode/util/effect/layer-node';
import { Effect } from 'effect';
import { Config } from 'opencode-cli/config';
import { findSession } from 'opencode-cli/session-target';

const SWITCHES = { '-c': 'continue', '--continue': 'continue', '--fork': 'fork', '--auto': 'auto', '--yolo': 'auto' };
const VALUES = { '-s': 'session', '--session': 'session', '--agent': 'agent', '-m': 'model', '--model': 'model', '--prompt': 'prompt' };

export const flagsOf = (words) => {
  const left = [...words];
  const flags = {};
  while (left.length) {
    const [name, inline] = left.shift().split(/=(.*)/s);
    if (SWITCHES[name]) flags[SWITCHES[name]] = true;
    else if (VALUES[name]) {
      flags[VALUES[name]] = inline ?? left.shift();
      if (flags[VALUES[name]] === undefined) throw new Error(`${name} needs a value`);
    } else throw new Error(`unknown argument ${name}`);
  }
  return flags;
};

export const open = async ({ words, url, environment }) => {
  const { session, agent, model, prompt, ...switches } = flagsOf(words);
  const main = Effect.gen(function* () {
    const known = session
      ? (yield* Effect.tryPromise(() => findSession(OpenCode.make({ baseUrl: url }), session))) !== undefined
      : false;
    const config = yield* Config.Service;
    const runPromise = Effect.runPromiseWith(yield* Effect.context());
    yield* run({
      app: { name: 'thebird', version: OPENCODE_VERSION, channel: 'latest', highlights: [] },
      server: { endpoint: { url }, local: true, storageKey: 'thebird' },
      args: {
        continue: Boolean(switches.continue),
        fork: Boolean(switches.fork),
        sessionID: known ? session : undefined,
        newSessionID: known ? undefined : session,
        agent,
        model,
        prompt,
        auto: Boolean(switches.auto),
      },
      config: { path: config.path, get: () => runPromise(config.get()), update: (update) => runPromise(config.update(update)) },
      packages: { prepare: async (spec) => { throw new Error(`the page's opencode installs no plugins (${spec})`); } },
      environment,
      log: (level, message, tags) => (level === 'error' || level === 'warn') && console.warn(`[opencode-tui] ${level}: ${message}`, tags ?? ''),
    });
  });
  await Effect.runPromise(main.pipe(
    Effect.provide(Config.layer),
    Effect.provide(LayerNode.compile(Global.node)),
    Effect.provide(NodeServices.layer),
  ));
};
