import { Type } from './vendor/pi/pi.js';
const UNAVAILABLE = (tool) => `${tool} is not available on the thebird page yet`;

const MAX_OUTPUT_LINES = 2000;

const MAX_OUTPUT_BYTES = 50000;

const DEFAULT_BASH_TIMEOUT_S = 600;

const failure = (content) => ({ content, isError: true });

import { endpoint, serverReady } from './thebird-base.js';

const THEBIRD_MCP = endpoint('mcp/thebird');

const THEBIRD_REGISTRY = endpoint('registry');

const DEFAULT_PANE_LINES = 60;

const MAX_PANE_LINES = 500;

const APPS_CAPABILITY = 'listing apps and open ports from the Node app supervisor';

const PUBLISH_CAPABILITY = 'publishing or registering webservers, served under /sites/<id>/';

const UNREGISTER_CAPABILITY = 'removing a registered webserver from the Node registry';

const boundedLines = (lines) => {
  if (typeof lines !== 'number' || !Number.isFinite(lines)) return DEFAULT_PANE_LINES;
  return Math.min(MAX_PANE_LINES, Math.max(1, Math.trunc(lines)));
};

const staticFailure = (name, capability) => failure(`${name} is unavailable on this static page: ${capability} needs the thebird Node host, and no Node host answers at this origin.`);

const probeNodeHost = async () => {
  try {
    await serverReady();
    const response = await fetch(THEBIRD_MCP);
    return response.ok && (await response.json())?.name === 'thebird';
  } catch {
    return false;
  }
};

const callNodeThebird = async (name, args) => {
  let reply;
  try {
    await serverReady();
    const response = await fetch(THEBIRD_MCP, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    });
    if (!response.ok) return failure(`${name}: the thebird host at this origin answered HTTP ${response.status}`);
    reply = await response.json();
  } catch (error) {
    return failure(`${name}: the thebird host at this origin did not answer (${error?.message ?? String(error)})`);
  }
  if (reply?.error) return failure(`${name}: ${reply.error.message}`);
  const text = reply?.result?.content?.[0]?.text;
  if (typeof text !== 'string') return failure(`${name}: unexpected reply from the thebird host`);
  return { content: text, isError: reply.result.isError === true };
};

const callNodeRegistry = async (method, body) => {
  let reply;
  try {
    await serverReady();
    const response = await fetch(THEBIRD_REGISTRY, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok) return failure(`thebird registry: the host at this origin answered HTTP ${response.status}`);
    reply = await response.json();
  } catch (error) {
    return failure(`thebird registry: the host at this origin did not answer (${error?.message ?? String(error)})`);
  }
  return { content: JSON.stringify(reply) };
};

const pageRun = (host) => {
  const snapshot = host.localState?.();
  if (!snapshot) return failure('thebird_run: the page has no run state yet');
  return { content: JSON.stringify({ ...snapshot.run, updatedAt: Date.now(), current: true, ageMs: 0, stale: false, pi: snapshot.pi }) };
};

const pagePane = (host, input) => {
  const snapshot = host.localState?.();
  if (!snapshot) return failure('thebird_pane: the page has no terminal screen yet');
  const pane = snapshot.pane ?? {};
  const screen = Array.isArray(pane.lines) ? pane.lines.map(String) : [];
  return {
    content: JSON.stringify({
      updatedAt: Date.now(),
      current: true,
      ageMs: 0,
      stale: false,
      cols: pane.cols ?? null,
      rows: pane.rows ?? null,
      cursor: pane.cursor ?? null,
      lines: screen.slice(-boundedLines(input.lines)),
    }),
  };
};

const thebirdReach = () => {
  let probe = null;
  const nodePresent = () => {
    probe ??= probeNodeHost();
    return probe;
  };
  return {
    tool: (name, description, properties, page) => ({
      name,
      description,
      inputSchema: { type: 'object', properties, additionalProperties: false },
      execute: async (input) => ((await nodePresent()) ? callNodeThebird(name, input ?? {}) : page(input ?? {})),
    }),
    gate: async (name, capability, nodeRun) => ((await nodePresent()) ? nodeRun() : staticFailure(name, capability)),
  };
};

const registerWebserver = async (input, publish) => {
  if (input.dir === undefined) return callNodeRegistry('POST', input);
  if (typeof publish !== 'function') return failure(UNAVAILABLE('thebird_register with dir'));
  try {
    const { id, title, description, dir } = input;
    return { content: JSON.stringify(await publish({ id, title, description, dir })) };
  } catch (error) {
    return failure(`thebird_register: ${error?.message ?? String(error)}`);
  }
};

const textResult = (text, details = {}) => ({ content: [{ type: 'text', text }], details });

const fromLegacy = (result) => {
  const text = typeof result?.content === 'string' ? result.content : JSON.stringify(result?.content ?? '');
  if (result?.isError) throw new Error(text);
  return textResult(text);
};

export const truncateTail = (text, { maxLines = MAX_OUTPUT_LINES, maxBytes = MAX_OUTPUT_BYTES } = {}) => {
  const lines = text.split('\n');
  let kept = lines.length > maxLines ? lines.slice(-maxLines) : lines;
  let joined = kept.join('\n');
  if (new TextEncoder().encode(joined).length > maxBytes) {
    const encoded = new TextEncoder().encode(joined);
    joined = new TextDecoder().decode(encoded.slice(encoded.length - maxBytes));
    kept = joined.split('\n');
  }
  const truncated = kept.length < lines.length || joined.length < text.length;
  return { text: joined, truncated, totalLines: lines.length, shownLines: kept.length };
};

export const truncateHead = (text, { maxLines = MAX_OUTPUT_LINES, maxBytes = MAX_OUTPUT_BYTES } = {}) => {
  const lines = text.split('\n');
  let joined = lines.slice(0, maxLines).join('\n');
  const encoded = new TextEncoder().encode(joined);
  if (encoded.length > maxBytes) joined = new TextDecoder().decode(encoded.slice(0, maxBytes));
  const shown = joined.split('\n').length;
  return { text: joined, truncated: shown < lines.length || joined.length < text.length, totalLines: lines.length, shownLines: shown };
};

const occurrences = (text, needle) => {
  if (needle === '') return 0;
  let count = 0;
  for (let at = text.indexOf(needle); at !== -1; at = text.indexOf(needle, at + needle.length)) count += 1;
  return count;
};

export const applyEdits = (text, edits, path) => {
  let next = text;
  for (const { oldText, newText } of edits) {
    const found = occurrences(next, oldText);
    if (found === 0) throw new Error(`edit: oldText was not found in ${path}; read the file again and copy the exact text`);
    if (found > 1) throw new Error(`edit: oldText occurs ${found} times in ${path}; include more surrounding lines so it matches once`);
    next = next.replace(oldText, () => newText);
  }
  return next;
};

const editsOf = (params) => {
  if (Array.isArray(params.edits) && params.edits.length) return params.edits;
  if (typeof params.oldText === 'string' && typeof params.newText === 'string') return [{ oldText: params.oldText, newText: params.newText }];
  throw new Error('edit needs oldText and newText, or an edits array');
};

const numbered = (text, start) => text.split('\n').map((line, index) => `${start + index}\t${line}`).join('\n');

const fileTools = (host) => {
  const op = async (payload) => {
    if (typeof host.fsOp !== 'function') throw new Error(UNAVAILABLE('file access'));
    return host.fsOp(payload);
  };
  return [
    {
      name: 'read',
      label: 'read',
      description: 'Read a text file. Returns up to 2000 lines or 50 KB; use offset (1-based line) and limit to page through a longer file.',
      parameters: Type.Object({ path: Type.String({ description: 'File path, absolute or relative to /workspace' }), offset: Type.Optional(Type.Number({ description: 'First line to return, 1-based' })), limit: Type.Optional(Type.Number({ description: 'Maximum lines to return' })) }),
      execute: async (id, params) => {
        const { path, text } = await op({ op: 'read', path: params.path });
        const lines = text.split('\n');
        const start = Math.max(1, Math.trunc(params.offset ?? 1));
        const slice = lines.slice(start - 1, params.limit === undefined ? undefined : start - 1 + Math.max(1, Math.trunc(params.limit))).join('\n');
        const cut = truncateHead(slice);
        const note = cut.truncated ? `\n\n[showing lines ${start}-${start + cut.shownLines - 1} of ${lines.length}; continue with offset=${start + cut.shownLines}]` : '';
        return textResult(cut.text + note, { path, lines: lines.length });
      },
    },
    {
      name: 'write',
      label: 'write',
      description: 'Write a file, creating parent folders. Overwrites an existing file; use edit for a small change to an existing one.',
      parameters: Type.Object({ path: Type.String(), content: Type.String() }),
      execute: async (id, params) => {
        const result = await op({ op: 'write', path: params.path, content: params.content });
        return textResult(`${result.created ? 'Created' : 'Wrote'} ${result.path} (${result.bytes} bytes)`, result);
      },
    },
    {
      name: 'edit',
      label: 'edit',
      description: 'Replace exact text in a file. oldText must match exactly once; for several changes pass edits as a list. Read the file first.',
      parameters: Type.Object({
        path: Type.String(),
        oldText: Type.Optional(Type.String()),
        newText: Type.Optional(Type.String()),
        edits: Type.Optional(Type.Array(Type.Object({ oldText: Type.String(), newText: Type.String() }))),
      }),
      execute: async (id, params) => {
        const { path, text } = await op({ op: 'read', path: params.path });
        const edits = editsOf(params);
        const next = applyEdits(text, edits, path);
        await op({ op: 'write', path, content: next });
        return textResult(`Applied ${edits.length} edit${edits.length === 1 ? '' : 's'} to ${path}`, { path, edits: edits.length });
      },
    },
    {
      name: 'ls',
      label: 'ls',
      description: 'List a folder. Folders end with a slash.',
      parameters: Type.Object({ path: Type.Optional(Type.String()) }),
      execute: async (id, params) => {
        const result = await op({ op: 'list', path: params.path ?? '.' });
        return textResult(result.entries.join('\n') || '(empty)', result);
      },
    },
  ];
};

const bashTool = (host) => ({
  name: 'bash',
  label: 'bash',
  description: 'Run a bash command in the thebird shell (cwd /workspace): pipes, heredocs, grep, sed, find, node, npm, git, python3, curl. Output is the last 2000 lines or 50 KB.',
  parameters: Type.Object({ command: Type.String(), timeout: Type.Optional(Type.Number({ description: 'Seconds before the command is abandoned' })) }),
  execute: async (id, params, signal) => {
    if (typeof host.bash !== 'function') throw new Error(UNAVAILABLE('bash'));
    const command = String(params.command ?? '');
    const seconds = params.timeout ?? DEFAULT_BASH_TIMEOUT_S;
    const started = performance.now();
    const record = (outcome, exitCode) => {
      (globalThis.THEBIRD_PI_JOURNAL ??= []).push({ type: 'bash.call', at: Math.round(started), ms: Math.round(performance.now() - started), outcome, exitCode: exitCode ?? null, command: command.slice(0, 160) });
    };
    let timer;
    const stuck = new Promise((_, reject) => {
      timer = setTimeout(() => {
        host.cancelBash?.();
        reject(new Error(`bash was abandoned after ${seconds} s: ${command.replace(/\s+/g, ' ').slice(0, 160)}`));
      }, seconds * 1000);
    });
    const onAbort = () => host.cancelBash?.();
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      const result = await Promise.race([Promise.resolve(host.bash(command)), stuck]);
      const cut = truncateTail(typeof result?.output === 'string' ? result.output : '');
      const body = cut.truncated ? `[output truncated: showing the last ${cut.shownLines} of ${cut.totalLines} lines]\n${cut.text}` : cut.text;
      record(result?.exitCode === 0 ? 'ok' : 'nonzero', result?.exitCode);
      if (result?.exitCode !== 0) throw new Error(`${body}${body.endsWith('\n') || body === '' ? '' : '\n'}\nCommand exited with code ${result?.exitCode}`);
      return textResult(body || '(no output)', { exitCode: 0 });
    } catch (error) {
      if (!String(error?.message).startsWith('bash was abandoned')) record(String(error?.message ?? error).slice(0, 60));
      throw error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  },
});

const askTool = (host) => ({
  name: 'ask',
  label: 'ask',
  description: 'Ask the user one question and wait for the answer.',
  parameters: Type.Object({ question: Type.String() }),
  execute: async (id, params) => {
    if (typeof host.ask !== 'function') throw new Error(UNAVAILABLE('ask'));
    return textResult(String((await host.ask(String(params.question ?? ''))) ?? ''));
  },
});

const thebirdPiTools = (host) => {
  const reach = thebirdReach();
  const viaNode = (name, input, page) => reach.tool(name, '', {}, page).execute(input ?? {});
  return [
    {
      name: 'thebird_pane',
      label: 'pane',
      description: 'Read the last lines of the thebird terminal screen, read-only. Optional lines, up to 500.',
      parameters: Type.Object({ lines: Type.Optional(Type.Number()) }),
      execute: async (id, params) => fromLegacy(await viaNode('thebird_pane', params, (input) => pagePane(host, input))),
    },
    {
      name: 'thebird_run',
      label: 'run',
      description: 'Read the thebird run snapshot, read-only: busy state, current command, cwd, last exit code, engine states and agent status.',
      parameters: Type.Object({}),
      execute: async () => fromLegacy(await viaNode('thebird_run', {}, () => pageRun(host))),
    },
    {
      name: 'thebird_ports',
      label: 'ports',
      description: 'List the apps and open ports from the thebird Node app supervisor, read-only.',
      parameters: Type.Object({}),
      execute: async () => fromLegacy(await viaNode('thebird_ports', {}, () => staticFailure('thebird_ports', APPS_CAPABILITY))),
    },
    {
      name: 'thebird_register',
      label: 'register',
      description: 'Register a webserver with the thebird host. With dir (an existing folder, for example /workspace/ha), publish that folder so the page is served at /sites/<id>/; without dir, only the registry entry is created. Do not use it to create a new project: fix or edit the existing folder first.',
      parameters: Type.Object({ id: Type.String(), title: Type.Optional(Type.String()), description: Type.Optional(Type.String()), dir: Type.Optional(Type.String()) }),
      execute: async (id, params) => {
        const result = params.dir !== undefined && typeof host.publish === 'function'
          ? await registerWebserver(params, host.publish)
          : await reach.gate('thebird_register', PUBLISH_CAPABILITY, () => registerWebserver(params, host.publish));
        return fromLegacy(result);
      },
    },
    {
      name: 'thebird_unregister',
      label: 'unregister',
      description: 'Remove a registered webserver from the thebird host registry.',
      parameters: Type.Object({ id: Type.String() }),
      execute: async (id, params) => fromLegacy(await reach.gate('thebird_unregister', UNREGISTER_CAPABILITY, () => callNodeRegistry('DELETE', params))),
    },
  ];
};

export const createPiHostTools = (host = {}) => [...fileTools(host), bashTool(host), askTool(host), ...thebirdPiTools(host)];

export const PI_TOOL_NAMES = createPiHostTools().map((tool) => tool.name);
