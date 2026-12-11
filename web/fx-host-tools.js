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
  return { content: JSON.stringify({ ...snapshot.run, updatedAt: Date.now(), current: true, ageMs: 0, stale: false, fx: snapshot.fx }) };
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

const textOf = (result) => {
  const text = typeof result?.content === 'string' ? result.content : JSON.stringify(result?.content ?? '');
  if (result?.isError) throw new Error(text);
  return text;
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

export const applyEdit = (text, { oldString, newString, replaceAll = false }, path) => {
  const found = occurrences(text, oldString);
  if (found === 0) throw new Error(`edit_file: old_string was not found in ${path}; read the file again and copy the exact text`);
  if (found > 1 && !replaceAll) throw new Error(`edit_file: old_string occurs ${found} times in ${path}; add surrounding lines so it matches once, or pass replace_all`);
  return replaceAll ? text.split(oldString).join(newString) : text.replace(oldString, () => newString);
};

const numbered = (lines, start) => lines.map((line, index) => `${String(start + index).padStart(6)}\t${line}`).join('\n');

export const globToRegExp = (pattern) => {
  let source = '';
  for (let i = 0; i < pattern.length; i++) {
    const char = pattern[i];
    if (char === '*') {
      if (pattern[i + 1] === '*') {
        i += 1;
        if (pattern[i + 1] === '/') {
          i += 1;
          source += '(?:.*/)?';
        } else source += '.*';
      } else source += '[^/]*';
    } else if (char === '?') source += '[^/]';
    else if (char === '{') {
      const close = pattern.indexOf('}', i);
      if (close === -1) source += '\\{';
      else {
        source += `(?:${pattern.slice(i + 1, close).split(',').map((part) => part.replace(/[.+^$()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')).join('|')})`;
        i = close;
      }
    } else source += char.replace(/[.+^$()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${source}$`);
};

const matchesGlob = (path, pattern) => {
  const regex = globToRegExp(pattern.includes('/') ? pattern : `**/${pattern}`);
  return regex.test(path);
};

const page = (items, offset, limit) => {
  const from = Math.max(0, Math.trunc(offset ?? 0));
  const count = limit === 0 ? items.length : Math.max(1, Math.trunc(limit ?? 100));
  return { items: items.slice(from, from + count), total: items.length, from };
};

const object = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });

const fileTools = (host) => {
  const op = async (payload) => {
    if (typeof host.fsOp !== 'function') throw new Error(UNAVAILABLE('file access'));
    return host.fsOp(payload);
  };
  const readTool = {
    name: 'read_file',
    description: 'Read a text file as numbered lines. For part of a large file, pass start_line (or line_offset, negative to read from the end) and line_count (or n_lines).',
    inputSchema: object({
      path: { type: 'string', description: 'Relative to the workspace, or absolute.' },
      start_line: { type: 'integer', description: '1-based first line.' },
      line_count: { type: 'integer' },
      line_offset: { type: 'integer', description: '1-based first line. A negative value reads from the end, so -100 reads the last 100 lines.' },
      n_lines: { type: 'integer', description: 'Number of lines to read. Same as line_count.' },
      max_chars: { type: 'integer', description: 'Maximum characters in the returned text, including line numbers.' },
    }, ['path']),
    idempotent: true,
    execute: async (input) => {
      const { path, text } = await op({ op: 'read', path: input.path });
      const lines = text.split('\n');
      if (lines.at(-1) === '') lines.pop();
      const offset = input.line_offset ?? input.start_line ?? 1;
      const count = input.line_count ?? input.n_lines;
      const start = offset < 0 ? Math.max(1, lines.length + offset + 1) : Math.max(1, Math.trunc(offset));
      const slice = lines.slice(start - 1, count === undefined ? undefined : start - 1 + Math.max(1, Math.trunc(count)));
      const cut = truncateHead(numbered(slice, start), { maxBytes: Math.min(input.max_chars ?? MAX_OUTPUT_BYTES, MAX_OUTPUT_BYTES) });
      const shown = cut.text === '' ? 0 : cut.text.split('\n').length;
      const note = cut.truncated || start - 1 + shown < lines.length ? `\n\n[${path}: showing lines ${start}-${start + shown - 1} of ${lines.length}; continue with start_line=${start + shown}]` : '';
      return cut.text + note;
    },
  };
  const writeTool = {
    name: 'write_file',
    description: 'Create a file, or overwrite one, with the complete content given. mode=append adds content to the end of the file instead.',
    inputSchema: object({
      path: { type: 'string', description: 'Relative to the workspace, or absolute.' },
      content: { type: 'string' },
      mode: { type: 'string', enum: ['overwrite', 'append'], description: 'overwrite, the default, replaces the file. append adds content to the end exactly as given, with no newline added.' },
    }, ['path', 'content']),
    idempotent: false,
    execute: async (input) => {
      let content = String(input.content ?? '');
      if (input.mode === 'append') {
        const stat = await op({ op: 'stat', path: input.path });
        if (stat.exists) content = (await op({ op: 'read', path: input.path })).text + content;
      }
      const result = await op({ op: 'write', path: input.path, content });
      return `${result.created ? 'Created' : input.mode === 'append' ? 'Appended to' : 'Wrote'} ${result.path} (${result.bytes} bytes)`;
    },
  };
  const editTool = {
    name: 'edit_file',
    description: 'Replace old_string with new_string in an existing file. old_string must match the file exactly, including whitespace, and appear exactly once unless replace_all is true, which replaces every occurrence.',
    inputSchema: object({
      path: { type: 'string', description: 'Relative to the workspace, or absolute.' },
      old_string: { type: 'string' },
      new_string: { type: 'string' },
      replace_all: { type: 'boolean' },
    }, ['path', 'old_string', 'new_string']),
    idempotent: false,
    execute: async (input) => {
      const { path, text } = await op({ op: 'read', path: input.path });
      const next = applyEdit(text, { oldString: input.old_string, newString: input.new_string, replaceAll: input.replace_all === true }, path);
      await op({ op: 'write', path, content: next });
      return `Edited ${path}`;
    },
  };
  const globTool = {
    name: 'glob_files',
    description: 'Find files whose paths match a glob pattern. mode=count returns only the number of matches.',
    inputSchema: object({
      pattern: { type: 'string', description: 'Such as **/*.py or docs/*.md.' },
      path: { type: 'string', description: 'Directory to search. Defaults to the workspace.' },
      mode: { type: 'string', enum: ['matches', 'count'] },
      head_limit: { type: 'integer', description: 'Maximum paths to return after offset. Defaults to 100. Pass 0 to remove the limit.' },
      offset: { type: 'integer', description: 'Matching paths to skip, for paging. Defaults to 0.' },
      include_ignored: { type: 'boolean', description: 'Also match files in hidden folders and folders such as node_modules and build. Defaults to false.' },
    }, ['pattern']),
    idempotent: true,
    execute: async (input) => {
      const walked = await op({ op: 'walk', path: input.path ?? '.', includeIgnored: input.include_ignored === true });
      const matches = walked.files.filter((file) => matchesGlob(file, input.pattern));
      if (input.mode === 'count') return String(matches.length);
      const shown = page(matches, input.offset, input.head_limit);
      const more = shown.from + shown.items.length < shown.total ? `\n[${shown.total - shown.from - shown.items.length} more; pass offset=${shown.from + shown.items.length}]` : '';
      return (shown.items.join('\n') || 'no files matched') + more;
    },
  };
  const grepTool = {
    name: 'grep_files',
    description: 'Search file contents for literal text, or with regex=true for a regular expression. A literal miss whose pattern has regex characters is retried as a regular expression, and the result says so.',
    inputSchema: object({
      pattern: { type: 'string', description: 'Literal text to find. With regex=true, a regular expression.' },
      path: { type: 'string', description: 'File or directory to search. Defaults to the workspace.' },
      regex: { type: 'boolean', description: 'Treat the pattern as a regular expression. Defaults to false.' },
      literal: { type: 'boolean', description: 'Match the pattern as exact text. Defaults to true.' },
      word: { type: 'boolean', description: 'Match whole words only. Defaults to false.' },
      glob: { type: 'string', description: 'Only search files matching this glob, such as *.py.' },
      include: { type: 'string', description: 'Only search files matching this glob, such as *.py.' },
      output_mode: { type: 'string', enum: ['content', 'files_with_matches', 'count_matches'], description: 'content lists matching lines, files_with_matches lists paths (default), count_matches gives per-file path:count lines preceded by a total.' },
      '-i': { type: 'boolean', description: 'Case-insensitive search.' },
      case_insensitive: { type: 'boolean' },
      '-n': { type: 'boolean', description: 'Prefix content lines with line numbers. Defaults to true.' },
      '-C': { type: 'integer', description: 'Lines to show before and after each match, content mode only. Capped at 5.' },
      head_limit: { type: 'integer', description: 'Maximum results after offset. Defaults to 250. Pass 0 for unlimited.' },
      offset: { type: 'integer', description: 'Results to skip, for paging.' },
      include_ignored: { type: 'boolean', description: 'Also search hidden folders and folders such as node_modules and build.' },
    }, ['pattern']),
    idempotent: true,
    execute: async (input) => {
      const mode = input.output_mode ?? 'files_with_matches';
      const flags = input['-i'] === true || input.case_insensitive === true ? 'i' : '';
      const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const build = (asRegex) => {
        let source = asRegex ? input.pattern : escape(input.pattern);
        if (input.word) source = `\\b(?:${source})\\b`;
        return new RegExp(source, flags);
      };
      let regex;
      let note = '';
      const wantsRegex = input.regex === true && input.literal !== true;
      try {
        regex = build(wantsRegex);
      } catch {
        regex = build(false);
        note = '[the pattern is not a valid regular expression; searched as literal text]\n';
      }
      const filter = input.glob ?? input.include;
      const walked = await op({ op: 'walk', path: input.path ?? '.', includeIgnored: input.include_ignored === true });
      const files = walked.files.filter((file) => (filter ? matchesGlob(file, filter) : true));
      const context = Math.min(5, Math.max(0, Math.trunc(input['-C'] ?? 0)));
      const numbers = input['-n'] !== false;
      const found = [];
      const run = async (retry) => {
        for (const file of files) {
          let text;
          try {
            text = (await op({ op: 'read', path: `${walked.base}/${file}` })).text;
          } catch {
            continue;
          }
          if (text.includes('\0')) continue;
          const lines = text.split('\n');
          const hits = [];
          lines.forEach((line, index) => {
            if (retry.test(line)) hits.push(index);
          });
          if (hits.length) found.push({ file, lines, hits });
        }
      };
      await run(regex);
      if (found.length === 0 && !wantsRegex && input.literal !== true && /[.*+?^${}()|[\]\\]/.test(input.pattern)) {
        try {
          await run(build(true));
          if (found.length) note = '[no literal match; the pattern was searched as a regular expression]\n';
        } catch {}
      }
      if (found.length === 0) return 'no matches';
      let rows;
      if (mode === 'files_with_matches') rows = found.map((entry) => entry.file);
      else if (mode === 'count_matches') rows = [`total: ${found.reduce((sum, entry) => sum + entry.hits.length, 0)}`, ...found.map((entry) => `${entry.file}:${entry.hits.length}`)];
      else {
        rows = [];
        for (const entry of found) {
          const shown = new Set();
          for (const hit of entry.hits) for (let at = Math.max(0, hit - context); at <= Math.min(entry.lines.length - 1, hit + context); at++) shown.add(at);
          for (const at of [...shown].sort((a, b) => a - b)) rows.push(`${entry.file}:${numbers ? `${at + 1}:` : ''}${entry.lines[at]}`);
        }
      }
      const limit = input.head_limit ?? 250;
      const shown = page(rows, input.offset, limit);
      const more = shown.from + shown.items.length < shown.total ? `\n[${shown.total - shown.from - shown.items.length} more; pass offset=${shown.from + shown.items.length}]` : '';
      return note + shown.items.join('\n') + more;
    },
  };
  return [readTool, writeTool, editTool, globTool, grepTool];
};

const bashTool = (host) => ({
  name: 'Bash',
  description: 'Run a shell command in the thebird shell (cwd /workspace): pipes, heredocs, grep, sed, find, node, npm, git, python3, curl. Each call keeps the working directory of the shell. Output is the last 2000 lines or 50 KB. To list, find, or read files, use glob_files, grep_files, and read_file.',
  inputSchema: object({
    command: { type: 'string', description: 'The command to execute.' },
    cwd: { type: 'string', description: 'Working directory. Defaults to the shell directory.' },
    timeout: { type: 'integer', description: 'Seconds before the command is killed. Default 600.' },
    description: { type: 'string', description: 'Short description of the command.' },
  }, ['command']),
  idempotent: false,
  execute: async (input, context) => {
    if (typeof host.bash !== 'function') throw new Error(UNAVAILABLE('Bash'));
    const command = (input.cwd ? `cd ${JSON.stringify(String(input.cwd))} && ` : '') + String(input.command ?? '');
    const seconds = input.timeout ?? DEFAULT_BASH_TIMEOUT_S;
    const started = performance.now();
    const record = (outcome, exitCode) => {
      (globalThis.THEBIRD_FX_JOURNAL ??= []).push({ type: 'bash.call', at: Math.round(started), ms: Math.round(performance.now() - started), outcome, exitCode: exitCode ?? null, command: command.slice(0, 160) });
    };
    let timer;
    const stuck = new Promise((_, reject) => {
      timer = setTimeout(() => {
        host.cancelBash?.();
        reject(new Error(`Bash was abandoned after ${seconds} s: ${command.replace(/\s+/g, ' ').slice(0, 160)}`));
      }, seconds * 1000);
    });
    const onAbort = () => host.cancelBash?.();
    context?.signal?.addEventListener('abort', onAbort, { once: true });
    try {
      const result = await Promise.race([Promise.resolve(host.bash(command)), stuck]);
      const cut = truncateTail(typeof result?.output === 'string' ? result.output : '');
      const body = cut.truncated ? `[output truncated: showing the last ${cut.shownLines} of ${cut.totalLines} lines]\n${cut.text}` : cut.text;
      record(result?.exitCode === 0 ? 'ok' : 'nonzero', result?.exitCode);
      if (result?.exitCode !== 0) throw new Error(`${body}${body.endsWith('\n') || body === '' ? '' : '\n'}\nCommand exited with code ${result?.exitCode}`);
      return body || '(no output)';
    } catch (error) {
      if (!String(error?.message).startsWith('Bash was abandoned')) record(String(error?.message ?? error).slice(0, 60));
      throw error;
    } finally {
      clearTimeout(timer);
      context?.signal?.removeEventListener('abort', onAbort);
    }
  },
});

const askTool = (host) => ({
  name: 'ask_user_question',
  description: 'Ask the user 1-4 multiple-choice questions when a decision blocks you, such as a preference the workspace cannot answer.',
  inputSchema: object({
    questions: {
      type: 'array',
      minItems: 1,
      maxItems: 4,
      items: object({
        question: { type: 'string' },
        header: { type: 'string', description: 'Optional short label; defaults to empty.' },
        options: { type: 'array', minItems: 2, maxItems: 4, items: object({ label: { type: 'string', description: '1-5 words.' }, description: { type: 'string' } }, ['label']) },
        multi_select: { type: 'boolean', description: 'Only false is supported yet. Defaults to false.' },
      }, ['question', 'options']),
    },
  }, ['questions']),
  idempotent: false,
  execute: async (input) => {
    if (typeof host.ask !== 'function') throw new Error(UNAVAILABLE('ask_user_question'));
    const answers = [];
    for (const entry of input.questions ?? []) {
      const choices = (entry.options ?? []).map((option, index) => `${index + 1}. ${option.label}${option.description ? ` - ${option.description}` : ''}`).join('  ');
      const reply = String((await host.ask(`${entry.header ? `${entry.header}: ` : ''}${entry.question}  [${choices}]`)) ?? '').trim();
      const picked = /^\d+$/.test(reply) ? entry.options?.[Number(reply) - 1]?.label : undefined;
      answers.push({ question: entry.question, answer: picked ?? reply });
    }
    return JSON.stringify(answers);
  },
});

const MAX_CONSOLE_LINES = 200;

const runCodeVerbs = (tools, host) => {
  const verbs = new Map();
  for (const tool of tools) if (tool.name !== 'run_code') verbs.set(tool.name, tool);
  const alias = { run_shell: 'Bash', grep: 'grep_files', find: 'glob_files', list_dir: null };
  const call = async (name, args, context) => {
    const target = alias[name] ?? name;
    const tool = verbs.get(target);
    if (tool) return tool.execute(args ?? {}, context);
    if (name === 'list_dir') {
      const result = await host.fsOp({ op: 'list', path: args?.path ?? '.' });
      return result.entries.join('\n');
    }
    if (name === 'fs_exists') return (await host.fsOp({ op: 'exists', path: args.path })).exists;
    throw new Error(`unknown verb: ${name}`);
  };
  const names = () => [...new Set([...verbs.keys(), ...Object.keys(alias).filter((key) => alias[key]), 'list_dir', 'fs_exists'])];
  return { call, names, describe: (name) => { const tool = verbs.get(alias[name] ?? name); return tool ? { name, description: tool.description, input_schema: tool.inputSchema } : { name }; } };
};

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;

const runCodeTool = (host, sibling) => ({
  name: 'run_code',
  description: 'Run a JavaScript function body and return its value. await fx.<verb>(args) calls a verb, fx.verbs({names:true}) lists names, fx.verbs({name}) gives a description and input schema. The verbs are the other tools of this session, such as read_file, write_file, edit_file, glob_files, grep_files and Bash, plus list_dir and fs_exists. The body is async: use await.',
  inputSchema: object({
    body: { type: 'string', description: 'Function body; the value it returns is the result.' },
    format: { type: 'string', description: 'cjs (default). esm is not supported in the page.' },
    deadline_ms: { type: 'integer', description: 'Wall-clock budget for the whole body, verb calls included. Default 120000.' },
  }, ['body']),
  idempotent: false,
  execute: async (input, context) => {
    const verbs = runCodeVerbs(sibling(), host);
    const logs = [];
    const log = (...parts) => {
      if (logs.length < MAX_CONSOLE_LINES) logs.push(parts.map((part) => (typeof part === 'string' ? part : JSON.stringify(part))).join(' '));
    };
    const fx = new Proxy({
      verbs: (query = {}) => (query.names ? verbs.names() : query.name ? verbs.describe(query.name) : verbs.names().map(verbs.describe)),
    }, { get: (target, key) => (key in target ? target[key] : (args) => verbs.call(String(key), args, context)) });
    const deadline = Math.min(3600000, Math.max(1, input.deadline_ms ?? 120000));
    let timer;
    try {
      const body = new AsyncFunction('fx', 'console', 'require', String(input.body ?? ''));
      const value = await Promise.race([
        body(fx, { log, error: log, warn: log, info: log }, () => { throw new Error('require is not available in run_code; use fx.<verb>'); }),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error(`run_code exceeded its ${deadline} ms deadline`)), deadline);
        }),
      ]);
      return JSON.stringify({ ok: true, value: value === undefined ? null : value, console: logs, console_dropped: 0 });
    } catch (error) {
      return { type: 'libfx.tool-result', text: JSON.stringify({ ok: false, error: String(error?.message ?? error), console: logs, console_dropped: 0 }), images: [], isError: true };
    } finally {
      clearTimeout(timer);
    }
  },
});

const thebirdFxTools = (host) => {
  const reach = thebirdReach();
  const viaNode = (name, input, fallback) => reach.tool(name, '', {}, fallback).execute(input ?? {});
  return [
    {
      name: 'thebird_pane',
      description: 'Read the last lines of the thebird terminal screen, read-only. Optional lines, up to 500.',
      inputSchema: object({ lines: { type: 'integer' } }),
      idempotent: true,
      execute: async (input) => textOf(await viaNode('thebird_pane', input, (args) => pagePane(host, args))),
    },
    {
      name: 'thebird_run',
      description: 'Read the thebird run snapshot, read-only: busy state, current command, cwd, last exit code, engine states and agent status.',
      inputSchema: object({}),
      idempotent: true,
      execute: async () => textOf(await viaNode('thebird_run', {}, () => pageRun(host))),
    },
    {
      name: 'thebird_ports',
      description: 'List the apps and open ports from the thebird Node app supervisor, read-only.',
      inputSchema: object({}),
      idempotent: true,
      execute: async () => textOf(await viaNode('thebird_ports', {}, () => staticFailure('thebird_ports', APPS_CAPABILITY))),
    },
    {
      name: 'thebird_register',
      description: 'Register a webserver with the thebird host. With dir (an existing folder, for example /workspace/ha), publish that folder so the page is served at /sites/<id>/; without dir, only the registry entry is created. Do not use it to create a new project: fix or edit the existing folder first.',
      inputSchema: object({ id: { type: 'string' }, title: { type: 'string' }, description: { type: 'string' }, dir: { type: 'string' } }, ['id']),
      idempotent: false,
      execute: async (input) => {
        const result = input.dir !== undefined && typeof host.publish === 'function'
          ? await registerWebserver(input, host.publish)
          : await reach.gate('thebird_register', PUBLISH_CAPABILITY, () => registerWebserver(input, host.publish));
        return textOf(result);
      },
    },
    {
      name: 'thebird_unregister',
      description: 'Remove a registered webserver from the thebird host registry.',
      inputSchema: object({ id: { type: 'string' } }, ['id']),
      idempotent: false,
      execute: async (input) => textOf(await reach.gate('thebird_unregister', UNREGISTER_CAPABILITY, () => callNodeRegistry('DELETE', input))),
    },
  ];
};

export const createFxHostTools = (host = {}) => {
  const tools = [...fileTools(host), bashTool(host), askTool(host), ...thebirdFxTools(host)];
  tools.push(runCodeTool(host, () => tools));
  return tools;
};

export const FX_TOOL_NAMES = createFxHostTools().map((tool) => tool.name);
