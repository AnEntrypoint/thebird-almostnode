import { KW } from 'unkernel-page/kw.ts';
import { driveHost, PORT } from './host.js';

export const serviceFetch = (path, options) => KW.vm.fetch(`http://127.0.0.1:${PORT}${path}`, options);

export const driveMachine = () => driveHost({ service: serviceFetch, hidden: () => document.hidden, facts: async () => ({ sandbox: THEBIRD_SANDBOX, ...await navigator.storage.estimate() }) });
