import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';

export const CRAFT_CONFIG = '.thebird/craft-apps.json';
export const craftFolder = (projectRoot, id) => join(projectRoot, '.thebird', 'craft', id);
export const CRAFT_APPS = {
  gridcraft: {
    id: 'gridcraft', title: 'GridCraft', kind: 'sheet', extensions: ['.xlsx', '.xlsm', '.xls', '.csv', '.tsv', '.ods'],
    binary: process.env.GRIDCRAFT_CLI ?? '/workspace/ac/gridcraft/gridcraft-0.13.0-linux-x86_64/bin/gridcraft-cli',
    tools: ['gridcraft.info', 'gridcraft.cat', 'gridcraft.eval', 'gridcraft.convert', 'gridcraft.render', 'gridcraft.open'],
  },
  wordcraft: {
    id: 'wordcraft', title: 'WordCraft', kind: 'doc', extensions: ['.docx', '.doc', '.odt', '.rtf', '.md', '.txt'],
    binary: process.env.WORDCRAFT_CLI ?? '/workspace/ac/wordcraft/wordcraft-0.12.0-linux-x86_64/bin/wordcraft-cli',
    tools: ['wordcraft.info', 'wordcraft.text', 'wordcraft.inspect', 'wordcraft.render', 'wordcraft.convert', 'wordcraft.open'],
  },
  pdfcraft: {
    id: 'pdfcraft', title: 'PDFCraft', kind: 'pdf', extensions: ['.pdf'],
    binary: process.env.PDFCRAFT_CLI ?? '/workspace/ac/pdfcraft/pdfcraft-0.15.0-linux-x86_64/bin/pdfcraft-cli',
    tools: ['pdfcraft.info', 'pdfcraft.text', 'pdfcraft.render', 'pdfcraft.check', 'pdfcraft.audit', 'pdfcraft.open'],
  },
};

export const appForFile = (file) => {
  const ext = extname(String(file ?? '')).toLowerCase();
  return Object.values(CRAFT_APPS).find((app) => app.extensions.includes(ext)) ?? null;
};
export const appForIntent = (text) => {
  const value = String(text ?? '').toLowerCase();
  if (/\b(sheet|spreadsheet|xlsx|csv|tsv|grid|cell|formula)\b/.test(value)) return CRAFT_APPS.gridcraft;
  if (/\b(doc|docx|odt|rtf|word|document|letter|manuscript)\b/.test(value)) return CRAFT_APPS.wordcraft;
  if (/\b(pdf|page|render|extract|combine|split)\b/.test(value) || /\.pdf\b/.test(value)) return CRAFT_APPS.pdfcraft;
  return appForFile(value);
};

const replaceFile = async (path, text) => {
  const fresh = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(fresh, text);
    await rename(fresh, path);
  } catch (error) {
    await rm(fresh, { force: true });
    throw error;
  }
};

const readConfig = async (path) => {
  const text = await readFile(path, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return '{}';
    throw error;
  });
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${path} is not valid JSON: ${error.message}`);
  }
};

export async function readCraftConfig(projectRoot = process.cwd()) {
  const configured = await readConfig(resolve(projectRoot, CRAFT_CONFIG));
  return Object.fromEntries(Object.entries(CRAFT_APPS).map(([id, app]) => [id, { ...app, binary: configured.apps?.[id]?.binary ?? app.binary }]));
}

export async function writeCraftConfig(projectRoot = process.cwd()) {
  const apps = await readCraftConfig(projectRoot);
  const path = resolve(projectRoot, CRAFT_CONFIG);
  await mkdir(dirname(path), { recursive: true });
  await replaceFile(path, JSON.stringify({ version: 1, apps: Object.fromEntries(Object.entries(apps).map(([id, app]) => [id, { binary: app.binary, kind: app.kind, extensions: app.extensions }])) }, null, 2) + '\n');
  return apps;
}

export async function ensureCraftApps(projectRoot = process.cwd()) {
  const apps = await writeCraftConfig(projectRoot);
  for (const app of Object.values(apps)) {
    const folder = craftFolder(projectRoot, app.id);
    await mkdir(join(folder, 'documents'), { recursive: true });
    await mkdir(join(folder, 'public', 'previews'), { recursive: true });
    await replaceFile(join(folder, 'craft.json'), JSON.stringify({ app: app.id, binary: app.binary, lazy: true }, null, 2) + '\n');
  }
  return apps;
}

const run = (binary, args, cwd) => new Promise((ok) => {
  const startedAt = Date.now();
  const child = spawn(binary, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let stdout = ''; let stderr = '';
  child.stdout.on('data', (data) => { stdout += data; });
  child.stderr.on('data', (data) => { stderr += data; });
  child.on('error', (error) => ok({ code: 1, stdout, stderr: stderr + '\n' + error.message, pid: child.pid }));
  child.on('exit', (code) => ok({ code, stdout, stderr, pid: child.pid, ms: Date.now() - startedAt }));
});

export async function createSamples(projectRoot = process.cwd()) {
  const apps = await ensureCraftApps(projectRoot);
  const made = {};
  const grid = join(craftFolder(projectRoot, 'gridcraft'), 'documents');
  const gridCsv = join(grid, 'sample.csv');
  await writeFile(gridCsv, 'name,score\nalpha,7\nbeta,11\n');
  made.gridcraft = gridCsv;
  const word = join(craftFolder(projectRoot, 'wordcraft'), 'documents');
  const wordTxt = join(word, 'sample.txt');
  await writeFile(wordTxt, 'WordCraft sample document\nHello from thebird.\n');
  made.wordcraft = wordTxt;
  const pdf = join(craftFolder(projectRoot, 'pdfcraft'), 'documents');
  const pdfSource = join(pdf, 'sample.txt');
  await writeFile(pdfSource, 'PDFCraft sample document\nGenerated for thebird.\n');
  const converted = await run(apps.wordcraft.binary, ['convert', pdfSource, join(pdf, 'sample.pdf')], pdf);
  made.pdfcraft = existsSync(join(pdf, 'sample.pdf')) ? join(pdf, 'sample.pdf') : pdfSource;
  made.pdfcraftConversion = converted.code;
  return made;
}

export async function craftDescriptor(projectRoot, app) {
  return {
    version: 1, name: app.id, title: app.title, kind: app.kind, lazy: true, binary: app.binary,
    transport: 'thebird-node-cli-adapter', endpoint: '/__thebird/mcp/' + app.id,
    tools: app.tools.map((name) => ({ name, description: name.split('.')[1] + ' via native ' + app.title + ' CLI', input: { file: 'string', args: 'object' }, output: { type: 'object' } })),
    resources: [{ name: 'documents', uri: '/sites/' + app.id + '/documents' }, { name: 'previews', uri: '/sites/' + app.id + '/previews' }],
    prompts: [{ name: 'intent', text: 'Use ' + app.id + ' for ' + app.extensions.join(', ') + ' work' }],
  };
}

export async function callCraft(projectRoot, appId, method, params = {}) {
  const apps = await readCraftConfig(projectRoot);
  const app = apps[appId];
  if (!app) throw new Error('unknown craft app ' + appId);
  const folder = craftFolder(projectRoot, appId);
  const documents = join(folder, 'documents');
  const previews = join(folder, 'public', 'previews');
  const file = params.file ? resolve(documents, params.file.replace(/^.*[\\/]/, '')) : join(documents, await firstDocument(documents));
  const action = method.includes('.') ? method.split('.').pop() : method;
  let args = [];
  if (action === 'open' || action === 'info') args = app.kind === 'sheet' ? ['info', file, '--json'] : ['info', file];
  else if (action === 'cat') args = ['cat', file, '--csv'];
  else if (action === 'text') args = ['text', file];
  else if (action === 'inspect') args = ['inspect', file];
  else if (action === 'eval') args = ['eval', params.formula ?? '1+1', '--in', file, '--json'];
  else if (action === 'check') args = ['check', file];
  else if (action === 'audit') args = ['audit', file];
  else if (action === 'render') {
    const out = join(previews, app.kind + '-preview.png');
    args = app.kind === 'sheet' ? ['convert', file, out] : app.kind === 'doc' ? ['render', file, out] : ['render', file, '--page', String(params.page ?? 1), '--out', out];
  } else if (action === 'convert') {
    const out = join(previews, params.out ?? ('converted' + (params.ext ?? '.txt')));
    args = ['convert', file, out];
  } else if (action === 'run') args = ['run', ...(params.args ?? [])];
  else throw new Error('unknown craft method ' + method);
  const result = await run(app.binary, args, folder);
  const preview = existsSync(join(previews, app.kind + '-preview.png')) ? '/sites/' + appId + '/previews/' + app.kind + '-preview.png' : null;
  return { ok: result.code === 0, method, app: appId, file, pid: result.pid, code: result.code, ms: result.ms, stdout: result.stdout.slice(0, 8000), stderr: result.stderr.slice(0, 2000), preview };
}

async function firstDocument(folder) {
  const names = (await readdir(folder).catch(() => [])).sort();
  if (!names.length) throw new Error('no sample document; run node bin/thebird-craft.js sample');
  return names[0];
}

export async function craftStatus(projectRoot = process.cwd()) {
  const apps = await readCraftConfig(projectRoot);
  return Object.values(apps).map((app) => ({ ...app, running: false, lazy: true }));
}

export async function craftRuntime(projectRoot = process.cwd()) {
  return { processes: [], lazy: true, reason: 'native CLI adapters spawn per task and exit' };
}
export const CRAFT_MCP_APP_IDS = ['cadcraft', 'deckcraft', 'designcraft', 'effectcraft', 'figcraft', 'filmcraft', 'gridcraft', 'lightcraft', 'pdfcraft', 'photocraft', 'soundcraft', 'vectorcraft', 'wordcraft'];

export const nativeBinary = (id) => process.env[id.toUpperCase() + '_CLI'] ?? id + '-cli';

const mcpRoot = (projectRoot, id) => join(projectRoot, '.thebird', 'craft-mcp', id);

const rpcSession = (binary, args, cwd) => {
  const child = spawn(binary, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let buffer = '';
  let stderr = '';
  let next = 0;
  const waiting = new Map();
  const failAll = (error) => {
    for (const [, { reject }] of waiting) reject(error);
    waiting.clear();
  };
  child.stdout.on('data', (data) => {
    buffer += data;
    let at;
    while ((at = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, at).trim();
      buffer = buffer.slice(at + 1);
      if (!line) continue;
      let message;
      try { message = JSON.parse(line); } catch { continue; }
      const entry = waiting.get(message.id);
      if (!entry) continue;
      waiting.delete(message.id);
      if (message.error) entry.reject(new Error(message.error.message ?? 'MCP error'));
      else entry.resolve(message.result);
    }
  });
  child.stderr.on('data', (data) => { stderr += data; });
  child.on('error', (error) => failAll(new Error('native host not present: ' + binary + ' (' + error.message + ')')));
  child.on('exit', (code) => failAll(new Error(binary + ' mcp exited with code ' + code + ': ' + stderr.trim().slice(0, 400))));
  const request = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++next;
    waiting.set(id, { resolve, reject });
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
  const notify = (method, params = {}) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
  const ready = async () => {
    const init = await request('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'thebird', version: '1' } });
    notify('notifications/initialized');
    return init;
  };
  return { ready, request, close: () => child.kill('SIGTERM') };
};

const withNative = async (projectRoot, id, work) => {
  if (!CRAFT_MCP_APP_IDS.includes(id)) throw new Error('unknown craft app ' + id);
  const root = mcpRoot(projectRoot, id);
  await mkdir(root, { recursive: true });
  const session = rpcSession(nativeBinary(id), ['mcp', '--automation-read-root', root, '--automation-write-root', root], root);
  try {
    const server = await session.ready();
    return await work(session, server);
  } finally {
    session.close();
  }
};

export async function nativeTools(projectRoot, id) {
  return withNative(projectRoot, id, async (session, server) => {
    const { tools } = await session.request('tools/list', {});
    return { app: id, binary: nativeBinary(id), server: { name: server.serverInfo?.name, version: server.serverInfo?.version }, tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) };
  });
}

export async function nativeCall(projectRoot, id, name, args = {}) {
  return withNative(projectRoot, id, async (session) => ({ app: id, name, result: await session.request('tools/call', { name, arguments: args }) }));
}
