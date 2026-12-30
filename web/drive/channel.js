import { workspaceMount } from '../shims/sandbox.js';

export const driveChannel = (mount = workspaceMount()) => `thebird-drive:${mount}`;

export const driveDirectory = (mount = workspaceMount()) => mount.replace('thebird-workspace', 'thebird-drive');
