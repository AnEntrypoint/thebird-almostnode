const AGAIN_MS = 250;
const MOVED = 'the terminal that was running opencode closed; this one runs it now';
const CLOSED = 'the terminal that was running opencode closed; run the command again';
const forever = () => new Promise(() => {});

const wire = ({ argv, env, cwd, tty, cols, raw }) => ({ argv, env, cwd, tty, cols, raw });

export const createSharing = ({ name, local, settled = async () => {}, locks = globalThis.navigator?.locks, Channel = globalThis.BroadcastChannel }) => {
  const direct = {
    run: (invocation) => local(invocation).run(invocation),
    connect: (port, invocation, fail) => local(invocation).connect(port, invocation.cwd, fail),
  };
  if (!locks || !Channel) return { link: async () => direct, close: () => {} };

  const me = crypto.randomUUID();
  const releases = [];
  let channel;
  let role;
  let timer;
  let count = 0;
  let leading = false;
  let leader = null;
  let join;
  let joined = new Promise((resolve) => (join = resolve));
  const runs = new Map();
  const screens = new Map();
  const clients = new Map();

  const held = () => new Promise((resolve) => releases.push(resolve));
  const post = (message) => channel?.postMessage(message);
  const toLeader = (message, still = () => true) => joined.then(() => !leading && still() && post({ ...message, from: me, to: 'leader' }));
  const reply = (to, message) => post({ ...message, to });

  const drop = (from) => {
    const client = clients.get(from);
    if (!client) return;
    clients.delete(from);
    for (const stop of client.runs.values()) stop.stop.abort();
    for (const screen of client.screens.values()) screen.close();
  };

  const clientOf = (from) => {
    let client = clients.get(from);
    if (!client) {
      client = { runs: new Map(), screens: new Map() };
      clients.set(from, client);
      locks.request(`${name}:${from}`, () => drop(from)).catch(() => {});
    }
    return client;
  };

  const served = {
    hello: (from) => reply(from, { type: 'welcome', leader: me }),
    async run(from, { rid, invocation }) {
      const client = clientOf(from);
      const stop = new AbortController();
      let give;
      client.runs.set(rid, { stop, take: (chunk) => give?.(chunk) });
      await settled();
      const code = await direct.run({
        ...invocation,
        signal: stop.signal,
        write: (stream, text) => reply(from, { type: 'out', rid, stream, text }),
        read: () => new Promise((resolve) => {
          give = resolve;
          reply(from, { type: 'pull', rid });
        }),
      });
      client.runs.delete(rid);
      reply(from, { type: 'exit', rid, code });
    },
    chunk: (from, { rid, chunk }) => clients.get(from)?.runs.get(rid)?.take(chunk),
    abort: (from, { rid }) => clients.get(from)?.runs.get(rid)?.stop.abort(),
    serve(from, { sid, invocation }) {
      const client = clientOf(from);
      const link = new MessageChannel();
      let disconnect = null;
      link.port1.onmessage = ({ data }) => reply(from, { type: 'tui', sid, data });
      client.screens.set(sid, {
        port: link.port1,
        close: () => {
          client.screens.delete(sid);
          disconnect?.();
          link.port1.close();
        },
      });
      settled().then(() => {
        if (client.screens.has(sid)) disconnect = direct.connect(link.port2, invocation, (message) => reply(from, { type: 'failed', sid, message }));
      });
    },
    tui: (from, { sid, data }) => clients.get(from)?.screens.get(sid)?.port.postMessage(data),
    unserve: (from, { sid }) => clients.get(from)?.screens.get(sid)?.close(),
  };

  const lost = () => {
    for (const run of [...runs.values()]) run.end(1, CLOSED);
    for (const screen of screens.values()) screen.lost();
  };

  const found = (id) => {
    if (leader === id) return;
    const moved = leader !== null;
    if (moved) lost();
    leader = id;
    clearTimeout(timer);
    join();
    if (moved) for (const screen of screens.values()) screen.serve();
  };

  const heard = {
    welcome: ({ leader: id }) => found(id),
    leader: ({ leader: id }) => found(id),
    out: ({ rid, stream, text }) => runs.get(rid)?.invocation.write(stream, text),
    pull: ({ rid }) => runs.get(rid)?.invocation.read().then((chunk) => toLeader({ type: 'chunk', rid, chunk }, () => runs.has(rid))),
    exit: ({ rid, code }) => runs.get(rid)?.end(code),
    tui: ({ sid, data }) => screens.get(sid)?.deliver(data),
    failed: ({ sid, message }) => screens.get(sid)?.fail(message),
  };

  const receive = ({ data }) => {
    if (leading && data.to === 'leader') served[data.type]?.(data.from, data);
    else if (!leading && (data.to === me || data.to === 'followers')) heard[data.type]?.(data);
  };

  const lead = () => {
    leading = true;
    clearTimeout(timer);
    join();
    post({ type: 'leader', leader: me, to: 'followers' });
  };

  const hello = () => {
    if (leading || leader !== null || !channel) return;
    post({ type: 'hello', from: me, to: 'leader' });
    timer = setTimeout(hello, AGAIN_MS);
  };

  const takeOver = () => {
    const reached = leader !== null;
    if (reached) lost();
    for (const screen of screens.values()) screen.takeOver();
    lead();
    if (!reached) for (const run of runs.values()) direct.run(run.invocation).then(run.end);
  };

  const follow = () => {
    locks.request(`${name}:${me}`, () => {
      hello();
      return held();
    }).catch(() => {});
    locks.request(name, () => {
      if (!channel) return undefined;
      takeOver();
      return held();
    }).catch(() => {});
  };

  const decide = () => (role ??= new Promise((resolve) => {
    channel = new Channel(name);
    channel.onmessage = receive;
    locks.request(name, { ifAvailable: true }, (lock) => {
      if (lock) lead();
      else follow();
      resolve();
      return lock ? held() : undefined;
    }).catch(() => {
      leading = true;
      resolve();
    });
  }));

  const following = {
    run: (invocation) => new Promise((resolve) => {
      const rid = `${me}:${(count += 1)}`;
      const abort = () => (leader === null ? end(130) : toLeader({ type: 'abort', rid }));
      const end = (code, message) => {
        if (!runs.delete(rid)) return;
        invocation.signal?.removeEventListener('abort', abort);
        if (message) invocation.write(1, `opencode: ${message}\n`);
        settled().then(() => resolve(code));
      };
      runs.set(rid, { invocation, end });
      invocation.signal?.addEventListener('abort', abort, { once: true });
      toLeader({ type: 'run', rid, invocation: wire(invocation) }, () => runs.has(rid));
      if (invocation.signal?.aborted) abort();
    }),
    connect: (port, invocation, fail) => {
      const sid = `${me}:${(count += 1)}`;
      const open = new Set();
      let pass = (message) => post({ ...message, from: me, to: 'leader' });
      let disconnect = () => toLeader({ type: 'unserve', sid });
      const send = (message) => joined.then(() => screens.has(sid) && pass(message));
      const screen = {
        deliver: (data) => {
          if (data.type === 'end' || data.type === 'error' || (data.type === 'head' && !data.streamed)) open.delete(data.id);
          port.postMessage(data);
        },
        lost: () => {
          for (const id of open) port.postMessage({ type: 'error', id, message: MOVED });
          open.clear();
        },
        serve: () => send({ type: 'serve', sid, invocation: wire(invocation) }),
        takeOver: () => {
          const link = new MessageChannel();
          link.port1.onmessage = ({ data }) => screen.deliver(data);
          pass = ({ type, data }) => type === 'tui' && link.port1.postMessage(data);
          const stop = direct.connect(link.port2, invocation, fail);
          disconnect = () => {
            stop();
            link.port1.close();
          };
        },
        fail,
      };
      port.onmessage = ({ data }) => {
        if (data.type === 'request') open.add(data.id);
        if (data.type === 'cancel') open.delete(data.id);
        send({ type: 'tui', sid, data });
      };
      screens.set(sid, screen);
      screen.serve();
      return () => {
        screens.delete(sid);
        disconnect();
        port.close();
      };
    },
  };

  return {
    async link() {
      await decide();
      return leading ? direct : following;
    },
    close() {
      clearTimeout(timer);
      channel?.close();
      channel = null;
      for (const release of releases.splice(0)) release();
    },
  };
};
