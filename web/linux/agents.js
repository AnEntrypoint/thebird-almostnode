import { GUEST, runGuestProgram } from './guest-program.js';

const IN_SESSION = 'for script in /etc/profile.d/*.sh; do . "$script"; done; exec node "$0"';

export const createAgents = ({ machine, onServers, onFiles, log = () => {} }) => {
  const agents = new Map();
  const verbs = new Map();

  const start = async (name) => {
    const { vm, environment } = await machine;
    const table = { verb: (id, ...rest) => verbs.get(id)(...rest), servers: onServers, files: onFiles };
    const { peer, ended } = await runGuestProgram(vm, name, ['bash', '-c', IN_SESSION, `${GUEST}/agent.mjs`], { table, log, cwd: '/workspace', env: environment });
    ended.then(() => agents.delete(name));
    if (name === 'files') {
      peer.post.watchServers();
      peer.post.watchFiles();
    }
    return peer;
  };

  const agentFor = (name) => {
    if (!agents.has(name)) {
      const starting = start(name);
      agents.set(name, starting);
      starting.catch(() => agents.delete(name));
    }
    return agents.get(name);
  };

  return {
    start: () => agentFor('files'),
    fsOp: async (payload) => (await agentFor('files')).fsOp(payload),
    bash: async (id, command) => (await agentFor('files')).bash(id, command),
    cancelBash: async (id) => (await agentFor('files')).post.cancelBash(id),
    async runCode(payload, onVerb, signal) {
      const agent = await agentFor('code');
      const id = crypto.randomUUID();
      verbs.set(id, (name, args) => onVerb(payload.id, name, args));
      try {
        return await agent.runCode({ ...payload, id }, signal);
      } finally {
        verbs.delete(id);
      }
    },
  };
};
