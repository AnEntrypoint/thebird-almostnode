import { NodeServices } from "@effect/platform-node"
import { OpenCode } from "@opencode/client/promise"
import { Service } from "@opencode/client/effect/service"
import { run } from "@opencode/tui"
import { LayerNode } from "@opencode/util/effect/layer-node"
import { Global } from "@opencode/util/global"
import { Effect } from "effect"
import { Config } from "./config"
import { findSession } from "./session-target"

const SWITCHES = { "-c": "continue", "--continue": "continue", "--fork": "fork", "--auto": "auto", "--yolo": "auto" }
const VALUES = { "--server": "server", "-s": "session", "--session": "session", "--agent": "agent", "-m": "model", "--model": "model", "--prompt": "prompt" }

const fail = (message) => {
  process.stderr.write(`opencode: ${message}\n`)
  process.exit(1)
}

const flags = {}
const words = process.argv.slice(2)
while (words.length) {
  const [name, inline] = words.shift().split(/=(.*)/s)
  if (SWITCHES[name]) flags[SWITCHES[name]] = true
  else if (VALUES[name]) flags[VALUES[name]] = inline ?? words.shift() ?? fail(`${name} needs a value`)
  else if (name.startsWith("-") || flags.directory) fail(`unknown argument ${name}; \`opencode upstream\` takes every flag of opencode`)
  else flags.directory = name
}
const password = process.env.OPENCODE_PASSWORD
delete process.env.OPENCODE_PASSWORD
const url = flags.server ?? fail("no server given")
const endpoint = { url, auth: { type: "basic", username: "opencode", password: password ?? "" } }
if (flags.directory) process.chdir(flags.directory)

const { session, agent, model, prompt } = flags
const main = Effect.gen(function* () {
  const known = session
    ? (yield* Effect.tryPromise(() => findSession(OpenCode.make({ baseUrl: url, headers: Service.headers(endpoint) }), session))) !== undefined
    : false
  const config = yield* Config.Service
  const runPromise = Effect.runPromiseWith(yield* Effect.context())
  yield* run({
    app: { name: "cli", version: OPENCODE_VERSION, channel: "latest", highlights: [] },
    server: { endpoint, local: true, storageKey: "thebird" },
    args: {
      continue: Boolean(flags.continue),
      fork: Boolean(flags.fork),
      sessionID: known ? session : undefined,
      newSessionID: known ? undefined : session,
      agent,
      model,
      prompt,
      auto: Boolean(flags.auto),
    },
    config: { path: config.path, get: () => runPromise(config.get()), update: (update) => runPromise(config.update(update)) },
    packages: { prepare: async (spec) => fail(`the page's opencode installs no plugins (${spec}); use \`opencode upstream\``) },
    environment: Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== undefined)),
    log: () => {},
  })
})

await Effect.runPromise(main.pipe(
  Effect.provide(Config.layer),
  Effect.provide(LayerNode.compile(Global.node)),
  Effect.provide(NodeServices.layer),
)).catch((error) => fail(error?.message ?? String(error)))
process.exit(0)
