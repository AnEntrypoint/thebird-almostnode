import { HostConnectionService } from '@freddie/freddie-client-connection/src/rpc-host.js';
import { TYPERT as commands } from '@freddie/freddie-commands/typert';
import { TYPERT as sessionArtifacts } from '@freddie/freddie-session-artifacts/typert';
import { TYPERT as pluginInventory } from '@freddie/freddie-host-plugin-inventory/typert';
import { TYPERT as workspaceFiles } from '@freddie/freddie-api-workspace-files/typert';
import { TYPERT as dynamicCordisRunner } from '@freddie/freddie-cordis-host-runner/typert';

export class PageConnection extends HostConnectionService {
  constructor(ctx) {
    super(ctx, []);
  }
}

export class PageTypertManifests {
  static inject = ['typert'];

  constructor(ctx) {
    for (const manifest of [commands, sessionArtifacts, pluginInventory, workspaceFiles, dynamicCordisRunner]) ctx.typert.register(manifest);
  }
}
