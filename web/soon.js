const messages = [];
let channel = null;

export const soon = (task) => {
  if (!channel) {
    channel = new MessageChannel();
    channel.port1.onmessage = () => messages.shift()();
    channel.port1.unref?.();
  }
  messages.push(task);
  channel.port2.postMessage(null);
};
