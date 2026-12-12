import { decodeArgs, failure } from './fx-tool-args.js';
import { consoleSink, plainValue } from './fx-code-source.js';

const BATCH_NOTICE = 'Three run_code bodies in a row each made one verb call; put a step\'s independent calls in one body, for example with Promise.all.';
const ALIASES = { run_shell: 'Bash', grep: 'grep_files', find: 'glob_files', fetch: 'FetchURL' };
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;

const HOST_VERBS = [
  { name: 'process_info', description: 'Report cwd, pid, platform, homedir, tmpdir, parallelism and env.', properties: {}, required: [] },
  { name: 'fs_exists', description: 'Report whether a path exists.', properties: { path: { type: 'string' } }, required: ['path'] },
  { name: 'fs_stat', description: 'Report type, size, mode and mtimeMs of a path.', properties: { path: { type: 'string' }, follow: { type: 'boolean' } }, required: ['path'] },
  { name: 'fs_read', description: 'Read a whole file as base64.', properties: { path: { type: 'string' } }, required: ['path'] },
  { name: 'fs_write', description: 'Write base64 bytes to a file, replacing it or appending.', properties: { path: { type: 'string' }, base64: { type: 'string' }, append: { type: 'boolean' } }, required: ['path', 'base64'] },
  { name: 'fs_readdir', description: 'List the entries of a directory.', properties: { path: { type: 'string' } }, required: ['path'] },
  { name: 'fs_mkdir', description: 'Create a directory.', properties: { path: { type: 'string' }, recursive: { type: 'boolean' } }, required: ['path'] },
  { name: 'fs_remove', description: 'Remove a file or directory.', properties: { path: { type: 'string' }, recursive: { type: 'boolean' }, force: { type: 'boolean' } }, required: ['path'] },
  { name: 'fs_rename', description: 'Rename a path.', properties: { from: { type: 'string' }, to: { type: 'string' } }, required: ['from', 'to'] },
  { name: 'fs_copy', description: 'Copy a file, or a tree when recursive.', properties: { from: { type: 'string' }, to: { type: 'string' }, recursive: { type: 'boolean' } }, required: ['from', 'to'] },
];

const reply = (fields) => ({ ok: true, ...fields });

const hostError = (error) => {
  const message = String(error?.message ?? error);
  const code = /^([A-Z0-9]+):/.exec(message)?.[1] ?? 'EIO';
  return { ok: false, code, error: message };
};

const invalidField = (name, expected) => ({ ok: false, code: 'EINVAL', error: `field "${name}" must be ${expected}` });

const stringField = (args, name) => (typeof args?.[name] === 'string' ? args[name] : null);

const hostVerbImpl = (host) => {
  const op = (payload) => {
    if (typeof host.fsOp !== 'function') throw new Error('file access is not available on the thebird page yet');
    return host.fsOp(payload);
  };
  const withPath = (name, run) => async (args) => {
    const path = stringField(args, name);
    if (path === null) return invalidField(name, 'a string');
    try {
      return await run(path, args);
    } catch (error) {
      return hostError(error);
    }
  };
  return {
    process_info: async () => {
      const snapshot = host.localState?.();
      return reply({ cwd: snapshot?.run?.cwd ?? '/workspace', argv: [], execPath: 'fx', pid: 1, platform: 'browser', version: '', release: '', homedir: '/workspace', tmpdir: '/tmp', tz: Intl.DateTimeFormat().resolvedOptions().timeZone ?? '', parallelism: globalThis.navigator?.hardwareConcurrency ?? 1, env: {} });
    },
    fs_exists: withPath('path', async (path) => reply({ exists: (await op({ op: 'stat', path })).exists })),
    fs_stat: withPath('path', async (path) => {
      const info = await op({ op: 'stat', path });
      if (!info.exists) return { ok: false, code: 'ENOENT', error: `ENOENT: no such file or directory: ${info.path}` };
      return reply({ type: info.type, size: info.size, mode: info.mode, mtimeMs: info.mtimeMs });
    }),
    fs_read: withPath('path', async (path) => reply({ base64: (await op({ op: 'readBase64', path })).base64 })),
    fs_write: withPath('path', async (path, args) => {
      if (typeof args.base64 !== 'string') return invalidField('base64', 'a string');
      await op({ op: 'write', path, base64: args.base64, append: args.append === true });
      return reply({});
    }),
    fs_readdir: withPath('path', async (path) => {
      const listing = await op({ op: 'list', path });
      return reply({ entries: listing.entries.map((entry, index) => ({ name: entry.replace(/\/$/, ''), type: listing.kinds[index] })) });
    }),
    fs_mkdir: withPath('path', async (path, args) => {
      await op({ op: 'mkdir', path, recursive: args.recursive === true });
      return reply({});
    }),
    fs_remove: withPath('path', async (path, args) => {
      await op({ op: 'remove', path, recursive: args.recursive === true, force: args.force === true });
      return reply({});
    }),
    fs_rename: async (args) => {
      if (stringField(args, 'from') === null) return invalidField('from', 'a string');
      if (stringField(args, 'to') === null) return invalidField('to', 'a string');
      try {
        await op({ op: 'rename', from: args.from, to: args.to });
        return reply({});
      } catch (error) {
        return hostError(error);
      }
    },
    fs_copy: async (args) => {
      if (stringField(args, 'from') === null) return invalidField('from', 'a string');
      if (stringField(args, 'to') === null) return invalidField('to', 'a string');
      try {
        await op({ op: 'copy', from: args.from, to: args.to, recursive: args.recursive === true });
        return reply({});
      } catch (error) {
        return hostError(error);
      }
    },
  };
};

const describeTool = (tool) => ({ name: tool.name, description: tool.description, kind: 'tool', input_schema: tool.inputSchema });

const describeHost = (verb) => ({ name: verb.name, description: verb.description, kind: 'host', input_schema: { type: 'object', properties: verb.properties, required: verb.required, additionalProperties: false } });

const textOfResult = (value) => (typeof value === 'string' ? value : value?.type === 'libfx.tool-result' ? String(value.text ?? '') : JSON.stringify(value ?? null));

const decodeRunCode = (input) => {
  const args = decodeArgs('run_code', input, ['body', 'format', 'deadline_ms']);
  if (args.raw('body') === undefined || args.raw('body') === null) failure('run_code field "body" is required');
  const body = args.raw('body');
  if (typeof body !== 'string') failure('run_code field "body" must be a string');
  const format = args.raw('format') ?? 'cjs';
  if (typeof format !== 'string') failure('run_code field "format" must be a string');
  if (format !== 'cjs' && format !== 'esm') failure('run_code field "format" must be cjs or esm');
  let deadline = null;
  if (args.raw('deadline_ms') !== undefined && args.raw('deadline_ms') !== null) {
    deadline = args.raw('deadline_ms');
    if (!Number.isInteger(deadline)) failure('run_code field "deadline_ms" must be an integer');
    if (deadline < 1) failure('run_code field "deadline_ms" must be a positive number of milliseconds');
  }
  return { body, format, deadline };
};

const inlineRunner = async ({ body, format }, dispatch) => {
  if (format === 'esm') failure('run_code format "esm" needs the in-page node engine');
  const sink = consoleSink();
  const fx = new Proxy({}, { get: (_, key) => (typeof key === 'string' ? (args) => dispatch(key, args ?? {}) : undefined) });
  const require = (spec) => {
    if (spec === 'fx') return fx;
    if (typeof spec === 'string' && spec.startsWith('fx/')) return fx[spec.slice(3)];
    throw new Error(`Cannot find module '${spec}'`);
  };
  try {
    const value = await new AsyncFunction('fx', 'console', 'require', `${body}\n`)(fx, sink.api, require);
    return { ok: true, value: plainValue(value), console: sink.text(), console_dropped: sink.dropped() };
  } catch (error) {
    return { ok: false, error: String(error?.message ?? error), console: sink.text(), console_dropped: sink.dropped() };
  }
};

export const createRunCodeTool = (host, siblings, { hostVerbs = HOST_VERBS.map((verb) => verb.name) } = {}) => {
  const impl = hostVerbImpl(host);
  let consecutiveSingle = 0;
  const visibleHost = () => HOST_VERBS.filter((verb) => hostVerbs.includes(verb.name));
  const toolList = () => siblings().filter((tool) => tool.name !== 'run_code');
  const catalog = () => [...toolList().map(describeTool), ...visibleHost().map(describeHost)];
  const names = () => catalog().map((verb) => verb.name);
  return {
    name: 'run_code',
    get description() {
      return `Run a JavaScript function body and return its value. fx.<verb>(args) calls a verb, fx.verbs({names:true}) lists names, fx.verbs({name}) gives a description and input schema. MCP tools are verbs named mcp__<server>__<tool>. Verbs: ${names().join(', ')}.`;
    },
    inputSchema: {
      type: 'object',
      properties: {
        body: { type: 'string', description: 'Function body; the value it returns is the result.' },
        format: { type: 'string', description: 'cjs (default) or esm, which allows import statements at the top.' },
        deadline_ms: { type: 'integer', description: 'Optional wall-clock budget for the whole body, verb calls included. Without it the body runs until it finishes.' },
      },
      required: ['body'],
      additionalProperties: false,
    },
    idempotent: false,
    execute: async (input, context) => {
      const { body, format, deadline } = decodeRunCode(input);
      const entries = new Map(catalog().map((verb) => [verb.name, verb]));
      const tools = new Map(toolList().map((tool) => [tool.name, tool]));
      const allowed = new Set(visibleHost().map((verb) => verb.name));
      const started = performance.now();
      let calls = 0;
      let remaining = () => (deadline === null ? Infinity : deadline - (performance.now() - started));
      const callTool = async (tool, args) => {
        if (remaining() <= 0) throw new Error('the body passed its JavaScript deadline before this call');
        let arguments_ = args ?? {};
        if (tool.name === 'Bash' && arguments_ && typeof arguments_ === 'object' && Number.isInteger(arguments_.timeout)) arguments_ = { ...arguments_, timeout: Math.max(1, Math.min(arguments_.timeout, Math.floor(remaining() / 1000))) };
        return textOfResult(await tool.execute(arguments_, context));
      };
      const verbs = (args) => {
        if (args && args.names) return names();
        if (args && args.name !== undefined) {
          const found = entries.get(args.name);
          if (found === undefined) throw new Error(`unknown verb: ${args.name}`);
          return found;
        }
        return [...entries.values()];
      };
      const dispatch = async (name, args) => {
        if (name === 'verbs') return verbs(args);
        const target = ALIASES[name] ?? name;
        const tool = tools.get(target);
        if (tool) {
          calls += 1;
          return callTool(tool, args);
        }
        if (allowed.has(target)) {
          calls += 1;
          return impl[target](args ?? {});
        }
        throw new Error(`unknown verb: ${name}`);
      };
      const known = [...names(), ...Object.keys(ALIASES).filter((alias) => tools.has(ALIASES[alias])), 'verbs'];
      const controller = new AbortController();
      let timer;
      let outcome;
      try {
        const runner = host.runCode ? (payload, call) => host.runCode(payload, call, controller.signal) : inlineRunner;
        const running = runner({ body, format, names: known }, dispatch);
        outcome = await Promise.race([
          running,
          ...(deadline === null ? [] : [new Promise((resolve) => {
            timer = setTimeout(() => {
              controller.abort();
              resolve({ ok: false, error: `the body passed its JavaScript deadline of ${deadline} ms`, console: '', console_dropped: 0 });
            }, Math.min(deadline, 2147483647));
          })]),
        ]);
      } catch (error) {
        outcome = { ok: false, error: String(error?.message ?? error), console: '', console_dropped: 0 };
      } finally {
        clearTimeout(timer);
      }
      remaining = () => 0;
      consecutiveSingle = calls === 1 ? consecutiveSingle + 1 : 0;
      const envelope = outcome.ok ? { ok: true, value: outcome.value, console: outcome.console, console_dropped: outcome.console_dropped } : { ok: false, error: outcome.error, console: outcome.console, console_dropped: outcome.console_dropped };
      if (outcome.ok && consecutiveSingle >= 3) envelope.notice = BATCH_NOTICE;
      const text = JSON.stringify(envelope);
      if (!outcome.ok) failure(text);
      return text;
    },
  };
};
