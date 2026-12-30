import { keepFirstStart } from './opencode/assets.js';

export const mayFetchAhead = ({ onLine, connection } = navigator) => onLine !== false && !(connection?.saveData || connection?.type === 'cellular' || /(^|-)[23]g$/.test(connection?.effectiveType ?? ''));

export const whenIdle = (scope = globalThis) => new Promise((resolve) => (scope.requestIdleCallback ? scope.requestIdleCallback(() => resolve()) : scope.setTimeout(resolve, 0)));

export const warmInBackground = async (steps, { idle = whenIdle, allowed = () => mayFetchAhead() } = {}) => {
  const done = [];
  for (const [name, step] of steps) {
    await idle();
    if (!allowed()) break;
    try {
      done.push([name, await step()]);
    } catch (error) {
      console.warn(`thebird: ${name} was not loaded ahead of use: ${error.message}`);
    }
  }
  return done;
};

export const opencodeAhead = () => keepFirstStart(new URL('vendor/opencode/', import.meta.url).href, (input, init) => fetch(input, init));
