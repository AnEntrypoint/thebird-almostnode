import { link } from '../rpc.js';
import { framePort } from './frame-port.js';
import { textOf } from './bytes.js';

export const GUEST = '/run/thebird/linux/guest';

export const runGuestProgram = async (vm, name, [command, ...args], { table = {}, log, ...options }) => {
  const running = await vm.spawn(command, args, { ...options, pty: false });
  const input = running.stdin.getWriter();
  const port = framePort((bytes) => input.write(bytes).catch(() => {}), () => running.kill('SIGKILL'));
  let ready;
  const online = new Promise((resolve) => (ready = resolve));
  const peer = link(port, { ...table, ready });
  (async () => {
    for await (const bytes of running.stderr) log(`[${name}] ${textOf(bytes)}`);
  })();
  const ended = (async () => {
    for await (const bytes of running.stdout) port.take(bytes);
    await running.ended;
    peer.close(new Error(`the ${name} program of the Linux machine ended; the next call starts it again`));
  })();
  await Promise.race([online, ended.then(() => {
    throw new Error(`the ${name} program of the Linux machine did not start`);
  })]);
  return { peer, ended };
};
