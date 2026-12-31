#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as sys from '../web/freefall/py/sys.js';

const USAGE = `usage: freefall serve [--host H] [--port N] [--allow-remote] [--provider SPEC] [--decider SPEC] [--stt SPEC]
                      [--config FILE] [--app-provider SPEC] [--stt-language CODE] [--runs-dir DIR]
                      [--pointer SPEC] [--only-named-hosted]`;
const VALUES = ['host', 'port', 'provider', 'decider', 'stt', 'config', 'app-provider', 'stt-language', 'runs-dir', 'pointer'];
const FLAGS = ['allow-remote', 'only-named-hosted'];

const parse = (argv) => {
  const options = { host: '127.0.0.1', port: 8765 };
  const [command, ...rest] = argv;
  if (command !== 'serve') throw new Error(`unknown argument ${command ?? ''}\n${USAGE}`);
  while (rest.length) {
    const [flag, inline] = rest.shift().split(/=(.*)/s);
    const name = flag.replace(/^--/, '');
    if (FLAGS.includes(name) && flag.startsWith('--')) options[name] = true;
    else if (VALUES.includes(name) && flag.startsWith('--')) {
      const value = inline ?? rest.shift();
      if (value === undefined) throw new Error(`${flag} needs a value\n${USAGE}`);
      options[name] = value;
    } else throw new Error(`unknown argument ${flag}\n${USAGE}`);
  }
  if (!/^\d+$/.test(String(options.port)) || Number(options.port) > 65535) throw new Error(`port must be 0-65535, got ${options.port}`);
  options.port = Number(options.port);
  return options;
};

const main = async (options) => {
  sys.setPlatform(process.platform);
  const vfs = await import('../web/freefall/py/vfs.js');
  const os = await import('../web/freefall/py/os.js');
  const host = await import('../src/freefall-node.js');
  vfs.setFs(host.nodeFs);
  for (const [name, value] of Object.entries(process.env)) os.environ.set(name, value);
  os.environ.set('PWD', process.cwd());
  host.installNodeHost();
  const sqlite3 = await import('../web/freefall/py/sqlite3.js');
  await sqlite3.load(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'web', 'vendor', 'sqlite', 'sql-wasm.wasm')));

  const $ = await import('../web/freefall/py/rt.js');
  const $aio = await import('../web/freefall/py/asyncio.js');
  await import('../web/freefall/app/index.js');
  const { load_config } = await import('../web/freefall/app/config.js');
  const { bind_address, check_serve_host, serve } = await import('../web/freefall/app/server/__init__.js');
  const { scrub_console } = await import('../web/freefall/app/typed_text.js');
  const { keep_unnamed_local } = await import('../web/freefall/app/safety/egress.js');
  const { serve_notes } = await import('../web/freefall/app/cli.js');
  const { install_output_redaction } = await import('../web/freefall/app/redact.js');
  install_output_redaction();

  const allowRemote = Boolean(options['allow-remote']);
  const warning = check_serve_host(options.host, options.port, allowRemote);
  scrub_console();
  const overrides = Object.entries({ provider: options.provider, decider: options.decider, stt: options.stt, stt_language: options['stt-language'], runs_dir: options['runs-dir'], pointer: options.pointer }).map(([key, value]) => [key, value ?? null]);
  const config = load_config(options.config ?? null, $.dictOf(...overrides), options['app-provider'] ?? null);
  if (options['runs-dir']) config.log_sessions = true;
  if (options['only-named-hosted']) config.kept_local = $.add(config.kept_local, keep_unnamed_local(config, 'this brain sends data only to hosted services you named'));
  for (const note of [...(config.provider_note ? [config.provider_note] : []), ...serve_notes(config)]) console.log(`note: ${note}`);
  if (warning) console.error(`warning: ${warning}`);

  const listening = () => console.log(`brain listening on ws://${bind_address(options.host, options.port)}/v1/session (provider=${config.provider} decider=${config.decider})`);
  const task = $aio.ensure_future(serve(options.host, options.port, config, $.kw({ on_listening: listening, allow_remote: allowRemote })));
  let signals = 0;
  const stop = () => {
    if (signals++) process.exit(1);
    task.cancel();
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  if (process.env.FREEFALL_EXIT_WITH_APP === '1') {
    process.stdin.on('end', stop);
    process.stdin.resume();
  }
  try {
    await $aio.toPromise(task);
  } catch (error) {
    if (!(error instanceof $.CancelledError)) throw error;
  }
};

try {
  await main(parse(process.argv.slice(2)));
  process.exit(0);
} catch (error) {
  console.error(`error: ${error?.__str__ ? error.__str__() : error.message}`);
  if (process.env.FREEFALL_DEBUG) console.error(error.stack);
  process.exit(2);
}
