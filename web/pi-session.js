const ROOT = '/workspace/.thebird/pi/sessions';

const newId = () => `${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}-${Math.random().toString(36).slice(2, 6)}`;

const jsonOf = (value) => JSON.stringify(value);

export const createSessionStore = (host) => {
  const path = (id) => `${ROOT}/${id}.json`;
  return {
    newId,
    async save({ id, model, messages }) {
      await host.fsOp({ op: 'write', path: path(id), content: jsonOf({ version: 1, id, model, updatedAt: new Date().toISOString(), messages }) });
    },
    async load(id) {
      const { text } = await host.fsOp({ op: 'read', path: path(id) });
      const record = JSON.parse(text);
      if (!Array.isArray(record.messages)) throw new Error(`pi: session ${id} is damaged`);
      return record;
    },
    async list() {
      const exists = await host.fsOp({ op: 'exists', path: ROOT });
      if (!exists.exists) return [];
      const { entries } = await host.fsOp({ op: 'list', path: ROOT });
      const names = entries.filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -5)).sort().reverse();
      const records = [];
      for (const id of names) {
        try {
          const record = await this.load(id);
          const first = record.messages.find((message) => message.role === 'user');
          const text = typeof first?.content === 'string' ? first.content : first?.content?.find((part) => part.type === 'text')?.text ?? '';
          records.push({ id, updatedAt: record.updatedAt, model: record.model, turns: record.messages.filter((message) => message.role === 'user').length, title: text.replace(/\s+/g, ' ').slice(0, 60) });
        } catch {}
      }
      return records;
    },
    async latest() {
      return (await this.list())[0] ?? null;
    },
  };
};
