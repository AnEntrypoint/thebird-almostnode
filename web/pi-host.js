export const createPiHost = ({ client, ask, localState }) => ({
  bash: (command) => client.tool(command),
  cancelBash: () => client.cancelTool(),
  fsOp: (payload) => client.fsOp(payload),
  publish: (payload) => client.publish(payload),
  ask,
  localState,
});
