import { Database } from '@opencode/core/database/database';
import { Ref } from '@opencode/core/location';
import { Service as LocationServices } from '@opencode/core/location-service-map';
import { awaitActivation } from '@opencode/core/plugin';
import { sqliteLayer } from '@opencode/core/database/sqlite.workerd';
import { ConfigPluginSource } from '@opencode/core/config/plugin/source';
import { Identity } from '@opencode/core/machine/identity';
import { VideoGeneration } from '@opencode/core/video-generation';
import { Npm } from '@opencode/util/npm';
import { Effect } from 'effect';
import { PromiseSdk } from 'opencode-sdk-promise';
import { openStorage } from './storage.js';
import { SHELL_NOTE_PATH } from '../../shell-notes.js';

export { main } from './cli.js';

const WEB_ONLY = ['opencode', 'opencode-go'].map((resource) => ({ action: 'provider.use', resource, effect: 'deny' }));

const withoutZen = (content = '{}') => {
  const own = JSON.parse(content);
  return JSON.stringify({ ...own, instructions: [...(own.instructions ?? []), SHELL_NOTE_PATH], policies: [...(own.policies ?? []), ...WEB_ONLY] });
};

const preferredModels = (preferred) => ({
  id: 'thebird.default-model',
  setup: async (context) => {
    await context.model.transform((models) => {
      for (const { providerID, modelID } of preferred) {
        if (models.get(providerID, modelID)) models.update(providerID, modelID, (model) => {
          model.time.released = Date.now();
        });
      }
    });
  },
});

export const createServer = async ({ wasmUrl, directory, content, settingsFile, preferred }) => {
  const storage = await openStorage(wasmUrl, directory);
  const { sdk, host } = await PromiseSdk.createWithHost(
    { app: { name: 'thebird' }, config: { content: withoutZen(content), file: settingsFile }, plugins: [preferredModels(preferred)], events: { persist: true }, fs: { filewatcher: false }, models: { fetch: false }, database: { path: ':memory:' }, log: { level: 'warn', emit: ({ level, message, cause }) => console.warn(`[opencode] ${level}: ${message}`, cause ?? '') } },
    {
      overrides: [
        Database.node.replace(Database.configuredClient(sqliteLayer({ storage }))),
        Identity.node.replace(Identity.kvNode),
        Npm.node.replace(Npm.unsupportedLayer),
        VideoGeneration.node.replace(VideoGeneration.unsupportedLayer),
        ConfigPluginSource.node.replace(ConfigPluginSource.empty),
      ],
    },
  );
  const ready = (directory) => host.runtime.runPromise(LocationServices.use((locations) => awaitActivation.pipe(Effect.provide(locations.get(Ref.make({ directory }))))));
  return { client: sdk, ready, fetch: (request) => host.handler(request) };
};
