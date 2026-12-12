export const createFxHost = ({ client, ask, localState }) => {
  const dispatchers = new Map();
  let serial = 0;
  client.serve({ verb: (id, name, args) => dispatchers.get(id)(name, args) });
  return {
    bash: (command) => client.tool(command),
    cancelBash: () => client.cancelTool(),
    fsOp: (payload) => client.fsOp(payload),
    publish: (payload) => client.publish(payload),
    async runCode(payload, dispatch, signal) {
      const id = ++serial;
      dispatchers.set(id, dispatch);
      try {
        return await client.runCode({ ...payload, id }, signal);
      } finally {
        dispatchers.delete(id);
      }
    },
    ask,
    localState,
  };
};
