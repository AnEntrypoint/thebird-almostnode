import { agentEvents } from './agent-events.js';
import { desktop } from './desktop-bridge.js';
import { endpoint } from './thebird-base.js';

let known = [];

export const setServers = (ports, first) => {
  const opened = ports.filter((port) => !known.includes(port));
  const closed = known.filter((port) => !ports.includes(port));
  known = ports;
  if (first) {
    for (const port of opened) {
      agentEvents.emit('servers', 'listen', port);
      desktop.notify({ title: 'server listening', body: `localhost:${port}` });
    }
    for (const port of closed) agentEvents.emit('servers', 'close', port);
  }
  desktop.syncKind('port', new Map(ports.map((port) => [`port:${port}`, { kind: 'webserver', title: `localhost:${port}`, url: endpoint(`port/${port}/`) }])));
};
