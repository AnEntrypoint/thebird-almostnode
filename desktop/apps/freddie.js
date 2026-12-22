import { defineGroup } from 'unkernel-page/apps/types.ts';
import { serviceApp } from '../service-app.js';

export default defineGroup({ id: 'thebird', title: 'thebird', inline: true }, [
  serviceApp({ id: 'freddie', title: 'Freddie', desc: 'An agent that works in this machine', icon: 'F', colors: ['#7c3aed', '#312e81'], port: 7272, start: '/opt/thebird/freddie/serve', size: { w: 1100, h: 760 } }),
]);
