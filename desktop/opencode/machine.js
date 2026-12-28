const AGENT = '/opt/thebird/opencode/fs-agent.py';
const encoder = new TextEncoder();
const decoder = new TextDecoder();

const frame = (header, body) => {
  const head = encoder.encode(JSON.stringify(header));
  const bytes = new Uint8Array(8 + head.length + (body?.length ?? 0));
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 4 + head.length + (body?.length ?? 0), true);
  view.setUint32(4, head.length, true);
  bytes.set(head, 8);
  if (body) bytes.set(body, 8 + head.length);
  return bytes;
};

const frames = async (stream, take) => {
  const parts = [];
  let held = 0;
  const peek = () => {
    if (parts.length > 1) parts.splice(0, parts.length, joined());
    return new DataView(parts[0].buffer, parts[0].byteOffset).getUint32(0, true);
  };
  const joined = () => {
    const all = new Uint8Array(held);
    let at = 0;
    for (const part of parts) {
      all.set(part, at);
      at += part.length;
    }
    return all;
  };
  let wanted;
  for await (const chunk of stream) {
    parts.push(chunk);
    held += chunk.length;
    for (;;) {
      if (held < 4) break;
      wanted ??= 4 + peek();
      if (held < wanted) break;
      const all = parts.length > 1 ? joined() : parts[0];
      parts.splice(0, parts.length, all.subarray(wanted));
      held -= wanted;
      const headerLength = new DataView(all.buffer, all.byteOffset).getUint32(4, true);
      take(JSON.parse(decoder.decode(all.subarray(8, 8 + headerLength))), all.slice(8 + headerLength, wanted));
      wanted = undefined;
    }
  }
};

export const createFiles = (vm, user) => {
  const waiting = new Map();
  let agent;
  let last = 0;

  const start = async () => {
    const process = await vm.spawn('python3', ['-u', '-I', AGENT], { pty: false, user });
    const writer = process.stdin.getWriter();
    let errors = '';
    const gone = async () => {
      agent = undefined;
      for (const { reject } of waiting.values()) reject(new Error(`the machine's file agent ended: ${errors.slice(-500)}`));
      waiting.clear();
    };
    void (async () => {
      for await (const chunk of process.stderr) errors += decoder.decode(chunk);
    })();
    void frames(process.stdout, ({ id, ...reply }, body) => {
      waiting.get(id)?.resolve({ ...reply, body });
      waiting.delete(id);
    }).then(gone, gone);
    return { process, writer };
  };

  return {
    async request(op, args, body) {
      agent ??= start().catch((error) => {
        agent = undefined;
        throw error;
      });
      const { writer } = await agent;
      const id = ++last;
      const reply = new Promise((resolve, reject) => waiting.set(id, { resolve, reject }));
      writer.write(frame({ id, op, args }, body)).catch(() => {});
      return reply;
    },
    async stop() {
      const running = agent;
      agent = undefined;
      await (await running)?.writer.close().catch(() => {});
    },
  };
};

const failed = (error) => ({
  code: error.guestCode ?? 'ENOENT',
  message: error.message.replace(/^kwtty: /, ''),
});

export const createProcesses = (vm, post) => {
  const children = new Map();

  const forward = async (cid, stream, name) => {
    try {
      for await (const chunk of stream) {
        const own = chunk.slice();
        post({ type: 'child', cid, event: 'data', stream: name, chunk: own }, [own.buffer]);
      }
    } catch (error) {
      post({ type: 'child', cid, event: 'data', stream: 'stderr', chunk: encoder.encode(`${error.message}\n`) });
    }
  };

  const run = async ({ cid, file, args, cwd, env, user, input }) => {
    const process = await vm.spawn(file, args, { pty: false, cwd, env, user });
    const writer = process.stdin.getWriter();
    if (!input) writer.close().catch(() => {});
    post({ type: 'child', cid, event: 'spawn' });
    const output = Promise.all([forward(cid, process.stdout, 'stdout'), forward(cid, process.stderr, 'stderr')]);
    void process.ended.then(async (end) => {
      post({ type: 'child', cid, event: 'exit', code: end.type === 'exit' ? end.code : null, signal: end.type === 'signal' ? signalName(end.signal) : end.type === 'exit' ? null : 'SIGHUP' });
      await output;
      post({ type: 'child', cid, event: 'close' });
      children.delete(cid);
    });
    return { process, writer };
  };

  const signalName = (signal) => (typeof signal === 'string' ? (signal.startsWith('SIG') ? signal : `SIG${signal}`) : ({ 1: 'SIGHUP', 2: 'SIGINT', 9: 'SIGKILL', 15: 'SIGTERM' })[signal] ?? 'SIGTERM');

  const kill = async ({ process }, signal, group, user) => {
    if (group) {
      await vm.exec('sh', ['-c', 'kill -s "$1" -- "-$2"', 'sh', signal.replace(/^SIG/, ''), String(process.pid)], { user });
      return;
    }
    await process.kill(signal);
  };

  return {
    spawn(message) {
      const child = run(message);
      child.catch((error) => {
        children.delete(message.cid);
        post({ type: 'child', cid: message.cid, event: 'error', ...failed(error) });
      });
      children.set(message.cid, { child, user: message.user });
    },
    stdin({ cid, chunk }) {
      children.get(cid)?.child.then(({ writer }) => writer.write(chunk).catch(() => {}), () => {});
    },
    'stdin-end'({ cid }) {
      children.get(cid)?.child.then(({ writer }) => writer.close().catch(() => {}), () => {});
    },
    kill({ cid, signal, group }) {
      const held = children.get(cid);
      held?.child.then((child) => kill(child, signal, group, held.user)).catch(() => {});
    },
    stop() {
      for (const { child, user } of children.values()) child.then((each) => kill(each, 'SIGKILL', true, user)).catch(() => {});
      children.clear();
    },
  };
};
