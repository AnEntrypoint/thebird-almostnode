import * as runtime from '../../../web/freefall/py/importlib.js';
import { NotRunnable, UNWRAP } from './bridge.js';

export const import_module = runtime.import_module;
export const resources = runtime.resources;
export const metadata = runtime.metadata;

const loaded = new Map();
export const provide = (source, namespace) => void loaded.set(source, { namespace });
export const refuse = (source, error) => void loaded.set(source, { error });

const found = (spec) => loaded.get(spec.origin);
const view = (name, namespace) => {
  const assign = (key, value) => {
    if (namespace.$patch?.(key, value)) return true;
    throw NotRunnable(`cannot rebind ${key} in ${name}`);
  };
  return new Proxy(
    {},
    {
      get: (_, key) => (key === UNWRAP ? namespace : key === '$set' ? assign : namespace[key]),
      set: (_, key, value) => assign(String(key), value),
      has: (_, key) => key in namespace,
    },
  );
};
export const util = {
  spec_from_file_location(name, location) {
    const spec = {
      name,
      origin: String(location),
      loader: {
        exec_module() {
          const entry = found(spec);
          if (entry?.error) throw entry.error;
          if (!entry) throw NotRunnable(`loads ${spec.origin} from its file path`);
        },
      },
    };
    return spec;
  },
  module_from_spec: (spec) => (found(spec)?.namespace ? view(spec.name, found(spec).namespace) : { __name__: spec.name }),
};
