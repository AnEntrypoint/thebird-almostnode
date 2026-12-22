import { serviceApp } from '../service-app.js';
import { PORT } from './host.js';

export const driveApp = serviceApp({ id: 'drive', title: 'Drive & status', desc: 'What is saved to Google Drive, internet, disk space and AI at a glance', icon: 'D', colors: ['#1d4ed8', '#0e7490'], port: PORT, start: '/opt/thebird/drive/serve', size: { w: 720, h: 640 } });
