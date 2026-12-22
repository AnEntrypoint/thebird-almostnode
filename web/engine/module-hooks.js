import { fileURLToPath, pathToFileURL } from './shims/url.js';
import { codedError } from '../arg-errors.js';

const checked = (answer, name) => {
  if (answer === null || typeof answer !== 'object') throw codedError(TypeError, 'ERR_INVALID_RETURN_VALUE', `Expected an object to be returned from the "${name}" hook function but got ${answer === null ? 'null' : `type ${typeof answer}`}.`);
  return answer;
};

export const createHooks = (conditions) => {
  const resolvers = [];
  const loaders = [];

  const chain = (hooks, name, first, context, last) => {
    const step = (at) => (subject, given) => {
      const merged = { ...context, ...given };
      if (at < 0) return last(subject, merged);
      return checked(hooks[at](subject, merged, step(at - 1)), name);
    };
    return step(hooks.length - 1)(first, context);
  };

  const resolve = (specifier, context, last) => chain(resolvers, 'resolve', specifier, context, last);
  const load = (url, context, last) => chain(loaders, 'load', url, context, last);

  const pathOf = (url) => (url.startsWith('file:') ? fileURLToPath(url) : url);
  const urlOf = (file) => (file.startsWith('/') ? pathToFileURL(file).href : file.startsWith('node:') ? file : `node:${file}`);

  return {
    active: () => resolvers.length > 0 || loaders.length > 0,
    resolve,
    load,
    resolveCommon: (request, parent, defaultResolve) => {
      const answer = resolve(request, { conditions, importAttributes: {}, parentURL: parent?.filename ? pathToFileURL(parent.filename).href : undefined }, (specifier, context) => ({ url: urlOf(String(defaultResolve(specifier, { conditions: context.conditions }))) }));
      return { url: answer.url, format: answer.format, filename: pathOf(answer.url) };
    },
    loadCommon: (url, format, read) => load(url, { conditions, importAttributes: {}, format }, (asked, context) => ({ source: read(), format: context.format })),
    register: ({ resolve: onResolve, load: onLoad } = {}) => {
      if (onResolve) resolvers.push(onResolve);
      if (onLoad) loaders.push(onLoad);
      const drop = (list, hook) => {
        if (list.includes(hook)) list.splice(list.indexOf(hook), 1);
      };
      return {
        deregister: () => {
          drop(resolvers, onResolve);
          drop(loaders, onLoad);
        },
      };
    },
  };
};
