import { defineGroup } from 'unkernel-page/apps/types.ts';
import { driveApp } from '../drive/app.js';

export default defineGroup({ id: 'drive', title: 'Drive & status', inline: true }, [driveApp]);
