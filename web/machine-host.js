import { createAudioIn, createAudioOut, createCamera, createKernel, DiskInUseError } from 'unkernel';
import { gmBuiltin } from './gm-in-page.js';
import { playwriterBuiltin } from './playwriter-in-page.js';
import { link } from './rpc.js';
import { createAgents } from './linux/agents.js';
import { bootMachine } from './linux/boot.js';
import { createDevices } from './linux/devices.js';
import { createGuestFetch } from './linux/guest-fetch.js';
import { GUEST } from './linux/guest-program.js';
import { createOldWorkspace } from './linux/old-workspace.js';
import { createScreen } from './linux/screen.js';
import { createPortBridge } from './port-bridge.js';
import { machineDisk, tailscaleKey, workspaceMount } from './sandbox.js';

const MIB = 1024 ** 2;
const DISK_BYTES = 64 * 1024 * MIB;
const MAX_CPUS = 4;
const CHUNKS_IN_FLIGHT = 8;
const GESTURES = ['pointerdown', 'keydown'];
const SCREEN_CALLS = ['showScreen', 'hideScreen', 'screenInput', 'openBuffer', 'readBuffer', 'closeBuffer', 'picture'];

const OPENERS = ['open', 'xdg-open', 'x-www-browser'];

const answers = (url) => new Promise((resolve) => {
  const socket = new WebSocket(url);
  socket.onopen = () => {
    socket.close();
    resolve(true);
  };
  socket.onerror = () => resolve(false);
});

const text = async (stream) => new Response(stream).text();

const bootText = ({ loaded }) => (loaded === undefined ? 'Starting Linux' : `Loading Linux: ${(loaded / MIB).toFixed(1)} MiB`);

const inUse = (error) => error !== undefined && (error instanceof DiskInUseError || error.name === 'DiskInUseError' || /in use/.test(error.message) || inUse(error.cause));

const createSound = () => {
  const sound = createAudioOut({
    onChange(state) {
      for (const gesture of GESTURES) (state === 'waiting' ? addEventListener : removeEventListener)(gesture, resume, true);
    },
  });
  const resume = () => sound.resume();
  return sound;
};

const tailnetOf = (sandbox, { tailnet, tailnetServer, exitNode }) => {
  if (!tailnet) return {};
  const key = tailscaleKey(sandbox);
  return {
    tailscale: { hostname: tailnet, controlURL: tailnetServer || undefined, exitNode: exitNode || undefined, acceptRoutes: true, state: JSON.parse(localStorage.getItem(key)) ?? undefined },
    save: (state) => localStorage.setItem(key, JSON.stringify(state)),
  };
};

const hasWebGpu = async () => Boolean(await navigator.gpu?.requestAdapter().catch(() => null));

export const startHost = ({ sandbox, settings }) => {
  const clients = new Set();
  const terminals = new Map();
  let joined = 0;
  let servers = [];
  let stopped = null;

  const tellAll = (name, ...args) => {
    for (const client of clients) client.post[name](...args);
  };

  const tellServers = () => {
    for (const client of clients) client.post.servers(servers, client === [...clients][0]);
  };

  const terminalOf = (context) => {
    const terminal = terminals.get(context.env.THEBIRD_TERM);
    if (terminal === undefined) throw new Error('this command needs a terminal tab of the page');
    return terminal;
  };

  const clientOf = (context) => terminals.get(context.env.THEBIRD_TERM)?.client ?? [...clients][0];

  const openUrl = async (context) => {
    if (!await clientOf(context).call('openUrl', context.args.slice(-1), context.signal)) throw new Error('not opened');
  };

  const commands = {
    ...Object.fromEntries(OPENERS.map((name) => [name, openUrl])),
    gm: (context) => gmBuiltin(context.args, {
      signal: context.signal,
      stdin: () => (context.isTTY.stdin ? '' : text(context.stdin)),
      request: (payload) => clientOf(context).request(payload, context.signal),
      takeover: (payload) => {
        const { client, id } = terminalOf(context);
        return client.takeover(id, payload);
      },
    }),
    playwriter: (context) => playwriterBuiltin(context.args, { signal: context.signal }),
  };

  const boot = async () => {
    const [wisp, old, vk] = await Promise.all([
      settings.wisp || (settings.relay && answers(settings.relay).then((there) => (there ? settings.relay : null))),
      createOldWorkspace(workspaceMount(sandbox)),
      hasWebGpu(),
    ]);
    const { tailscale, save } = tailnetOf(sandbox, settings);
    const machineOf = (disks) => bootMachine({
      createKernel,
      wisp,
      tailscale,
      old: old?.fs,
      site: { base: new URL('.', import.meta.url).href },
      options: {
        distro: settings.image,
        memoryMiB: Number(settings.memory) || undefined,
        cpus: Number(settings.cpus) || Math.max(1, Math.min(MAX_CPUS, Math.floor(navigator.hardwareConcurrency / 2))),
        disks,
        commands,
        sound: createSound(),
        soundIn: createAudioIn(),
        camera: createCamera(),
        shm: true,
        gl: true,
        gpu: true,
        va: true,
        vk,
        serial: true,
        bluetooth: true,
        usb: true,
        onTailscale({ type, state, url, status }) {
          if (type === 'state') save(state);
          else if (type === 'authurl') [...clients][0]?.openUrl(url).catch((error) => console.debug(error.message));
          else console.debug(status);
        },
        onProgress(state) {
          tellAll('progress', bootText(state));
          if (old && state.stage === 'start') tellAll('progress', 'Copying your earlier workspace into the Linux machine');
        },
      },
      log: (line) => console.debug(line),
    });
    const disk = { kind: 'data', template: 'bundled', backend: 'opfs', name: machineDisk(sandbox), size: DISK_BYTES };
    const kept = await machineOf([disk]).then((machine) => ({ ...machine, kept: true }), async (error) => {
      if (!inUse(error)) throw error;
      return { ...await machineOf([]), kept: false };
    });
    if (kept.kept) await old?.done();
    kept.vm.exited.then(({ reason }) => {
      stopped = reason;
      tellAll('stopped', reason);
    });
    document.addEventListener('visibilitychange', () => document.hidden && stopped === null && kept.vm.exec('sync'));
    return kept;
  };

  const machine = boot();

  const agents = createAgents({
    machine,
    onServers(ports) {
      servers = ports;
      tellServers();
    },
    onFiles(changes) {
      for (const client of clients) client.post.files(changes, client === [...clients][0]);
    },
    log: (line) => console.debug(line),
  });

  const openTerminal = async (client, key, id, { cols, rows }) => {
    const { vm, environment } = await machine;
    const pty = await vm.spawn('bash', ['--rcfile', `${GUEST}/bashrc.sh`, '-i'], { cols, rows, cwd: '/workspace', env: { ...environment, THEBIRD_TERM: key } });
    terminals.set(key, { client, id, pty });
    (async () => {
      const inFlight = [];
      for await (const bytes of pty.output) {
        inFlight.push(client.output(id, bytes));
        if (inFlight.length > CHUNKS_IN_FLIGHT) await inFlight.shift();
      }
      const end = await pty.ended;
      if (terminals.get(key)?.pty === pty) terminals.delete(key);
      client.post.ended(id, end);
    })();
  };

  const addDevice = createDevices({ machine, log: (line) => console.debug(line) });

  const screen = createScreen({ machine, wanted: () => [...clients][0]?.post.windows() });
  screen.catch(() => {});

  const fetchGuest = createGuestFetch(async (port, how) => (await machine).vm.connect(port, how));
  agents.start().catch((error) => console.debug(error));

  return {
    join(port) {
      const number = ++joined;
      const keyOf = (id) => `${number}:${id}`;
      const ptyOf = (id) => terminals.get(keyOf(id))?.pty;
      const screenCall = (name) => async (...args) => (await screen).table(() => client)[name](...args);
      const client = link(port, {
        async leave() {
          clients.delete(client);
          (await screen).leave(client);
          for (const { client: owner, pty } of terminals.values()) if (owner === client) pty.close();
        },
        openTerminal: (id, size) => openTerminal(client, keyOf(id), id, size),
        type: (id, data) => ptyOf(id)?.write(data),
        resize: (id, cols, rows) => ptyOf(id)?.resize(cols, rows),
        closeTerminal: (id) => ptyOf(id)?.close(),
        fsOp: agents.fsOp,
        bash: agents.bash,
        cancelBash: agents.cancelBash,
        addDevice,
        runCode(payload) {
          return agents.runCode(payload, client.verb, this.signal);
        },
        serves: (number) => servers.includes(number),
        async stopServer(number) {
          const { vm } = await machine;
          return (await vm.exec('fuser', ['-k', '-TERM', `${number}/tcp`], { user: 'root' })).exitCode === 0;
        },
        ...Object.fromEntries(SCREEN_CALLS.map((name) => [name, screenCall(name)])),
        ...createPortBridge(fetchGuest),
      });
      if (stopped !== null) return client.post.stopped(stopped);
      clients.add(client);
      machine.then(({ kept }) => client.post.ready({ kept }), (error) => client.post.ready({ error: error.message }));
      return tellServers();
    },
  };
};
