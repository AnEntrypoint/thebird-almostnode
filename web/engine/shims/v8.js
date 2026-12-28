function getHeapStatistics() {
  return {
    total_heap_size: 0,
    total_heap_size_executable: 0,
    total_physical_size: 0,
    total_available_size: 0,
    used_heap_size: 0,
    heap_size_limit: 0,
    malloced_memory: 0,
    peak_malloced_memory: 0,
    does_zap_garbage: 0,
    number_of_native_contexts: 0,
    number_of_detached_contexts: 0
  };
}
function getHeapSpaceStatistics() {
  return [];
}
function getHeapCodeStatistics() {
  return {
    code_and_metadata_size: 0,
    bytecode_and_metadata_size: 0,
    external_script_source_size: 0
  };
}
function getHeapSnapshot() {
  return null;
}
function writeHeapSnapshot() {
  return "";
}
function setFlagsFromString(_flags) {
}
function takeCoverage() {
}
function stopCoverage() {
}
function serialize(value) {
  const json = JSON.stringify(value);
  return Buffer.from(json);
}
function deserialize(buffer) {
  return JSON.parse(buffer.toString());
}
class Serializer {
  writeHeader() {
  }
  writeValue(_value) {
  }
  releaseBuffer() {
    return Buffer.from("");
  }
}
class Deserializer {
  constructor(_buffer) {
  }
  readHeader() {
    return true;
  }
  readValue() {
    return null;
  }
}
class DefaultSerializer extends Serializer {
}
class DefaultDeserializer extends Deserializer {
}
function promiseHooks() {
  return {
    onInit: () => {
    },
    onSettled: () => {
    },
    onBefore: () => {
    },
    onAfter: () => {
    },
    createHook: () => ({ enable: () => {
    }, disable: () => {
    } })
  };
}
var stdin_default = {
  getHeapStatistics,
  getHeapSpaceStatistics,
  getHeapCodeStatistics,
  getHeapSnapshot,
  writeHeapSnapshot,
  setFlagsFromString,
  takeCoverage,
  stopCoverage,
  serialize,
  deserialize,
  Serializer,
  Deserializer,
  DefaultSerializer,
  DefaultDeserializer,
  promiseHooks
};
export {
  DefaultDeserializer,
  DefaultSerializer,
  Deserializer,
  Serializer,
  stdin_default as default,
  deserialize,
  getHeapCodeStatistics,
  getHeapSnapshot,
  getHeapSpaceStatistics,
  getHeapStatistics,
  promiseHooks,
  serialize,
  setFlagsFromString,
  stopCoverage,
  takeCoverage,
  writeHeapSnapshot
};
