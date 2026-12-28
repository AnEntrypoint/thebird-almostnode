const STDIN_WAIT_MS = 100;
export const RIPGREP = '/opt/thebird/rg';
const SYSTEM_BIN = /^\/(usr\/local\/|usr\/)?bin\//;
const encoder = new TextEncoder();
const quoted = (text) => `'${String(text).replaceAll("'", `'\\''`)}'`;

const ripgrep = (args) => {
  const end = args.indexOf('--');
  const flags = (end < 0 ? args : args.slice(0, end)).filter((arg) => arg !== '--no-config' && arg !== '--no-messages');
  return end < 0 ? flags : [...flags, '-e', args[end + 1], ...args.slice(end + 2)];
};

const joined = (chunks) => {
  const all = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0));
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  return all;
};

export const createProcesses = (exec, post) => {
  const children = new Map();

  const finish = (cid, end) => {
    if (!children.delete(cid)) return;
    post({ type: 'child', cid, event: 'exit', code: null, signal: null, ...end });
    post({ type: 'child', cid, event: 'close' });
  };

  const start = async (cid) => {
    const child = children.get(cid);
    if (!child || child.started) return;
    child.started = true;
    const { file, args, cwd, env } = child.spec;
    const name = file === RIPGREP ? 'rg' : file.replace(SYSTEM_BIN, '');
    const line = [name, ...(name === 'rg' ? ripgrep(args) : args)].map(quoted).join(' ');
    const given = child.input.length ? new TextDecoder().decode(joined(child.input)) : undefined;
    try {
      const result = await exec()(line, { cwd, env: Object.fromEntries(Object.entries(env ?? {}).filter(([, value]) => value !== undefined)), stdin: given ?? '', signal: child.stop.signal });
      if (!children.has(cid)) return;
      for (const stream of ['stdout', 'stderr']) {
        const text = name === 'rg' ? result[stream]?.replace('rg: invalid regex:', 'rg: regex parse error:') : result[stream];
        if (text) post({ type: 'child', cid, event: 'data', stream, chunk: encoder.encode(text) });
      }
      finish(cid, { code: result.exitCode });
    } catch (error) {
      if (!children.has(cid)) return;
      post({ type: 'child', cid, event: 'data', stream: 'stderr', chunk: encoder.encode(`${error.message}\n`) });
      finish(cid, { code: 1 });
    }
  };

  return {
    spawn({ cid, file, args, cwd, env, input }) {
      children.set(cid, { spec: { file, args, cwd, env }, input: [], stop: new AbortController(), started: false });
      post({ type: 'child', cid, event: 'spawn' });
      if (!input) start(cid);
      else setTimeout(() => children.get(cid)?.input.length === 0 && start(cid), STDIN_WAIT_MS);
    },
    stdin({ cid, chunk }) {
      children.get(cid)?.input.push(chunk);
    },
    'stdin-end'({ cid }) {
      start(cid);
    },
    kill({ cid, signal }) {
      children.get(cid)?.stop.abort();
      finish(cid, { signal });
    },
    stop() {
      for (const [cid, child] of children) {
        child.stop.abort();
        finish(cid, { signal: 'SIGKILL' });
      }
    },
  };
};
