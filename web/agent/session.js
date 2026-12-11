import { mkdirp } from './tools.js';

export const SESSION_DIR = '/workspace/.thebird/agent';

const newId = () => `${new Date().toISOString().replace(/[-:.]/g, '').replace('T', '-').slice(0, 19)}-${Math.random().toString(36).slice(2, 6)}`;

export const compact = (messages, { keep = 4, limit = 600 } = {}) => messages.map((message, index) => {
  const old = index < messages.length - keep;
  if (!old || !message.observation || message.content.length <= limit) return { role: message.role, content: message.content };
  return { role: message.role, content: `${message.content.slice(0, limit)}\n[${message.content.length - limit} chars of old output truncated]` };
});

export const createSession = ({ fs, dir = SESSION_DIR, id = newId(), messages = [] } = {}) => {
  const file = `${dir}/${id}.jsonl`;
  const append = async (message) => {
    messages.push(message);
    if (!fs) return;
    await mkdirp(fs, dir);
    const line = `${JSON.stringify(message)}\n`;
    if (fs.appendFileSync) await fs.appendFileSync(file, line);
    else await fs.writeFileSync(file, ((await fs.existsSync(file)) ? await fs.readFileSync(file, 'utf8') : '') + line);
  };
  return { id, file, messages, append, view: (options) => compact(messages, options) };
};

export const latestSessionId = async (fs, dir = SESSION_DIR) => {
  if (!(await fs.existsSync(dir))) return null;
  const ids = (await fs.readdirSync(dir)).filter((name) => name.endsWith('.jsonl')).map((name) => name.slice(0, -6)).sort();
  return ids.at(-1) ?? null;
};

export const loadSession = async ({ fs, id, dir = SESSION_DIR }) => {
  const file = `${dir}/${id}.jsonl`;
  if (!(await fs.existsSync(file))) throw new Error(`no such session: ${id}`);
  const messages = String(await fs.readFileSync(file, 'utf8')).split('\n').flatMap((line) => {
    try {
      return line.trim() ? [JSON.parse(line)] : [];
    } catch {
      return [];
    }
  });
  return createSession({ fs, dir, id, messages });
};
