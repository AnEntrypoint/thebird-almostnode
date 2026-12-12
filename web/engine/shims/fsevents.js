const constants = {
  kFSEventStreamEventFlagNone: 0,
  kFSEventStreamEventFlagMustScanSubDirs: 1,
  kFSEventStreamEventFlagUserDropped: 2,
  kFSEventStreamEventFlagKernelDropped: 4,
  kFSEventStreamEventFlagEventIdsWrapped: 8,
  kFSEventStreamEventFlagHistoryDone: 16,
  kFSEventStreamEventFlagRootChanged: 32,
  kFSEventStreamEventFlagMount: 64,
  kFSEventStreamEventFlagUnmount: 128,
  kFSEventStreamEventFlagItemCreated: 256,
  kFSEventStreamEventFlagItemRemoved: 512,
  kFSEventStreamEventFlagItemInodeMetaMod: 1024,
  kFSEventStreamEventFlagItemRenamed: 2048,
  kFSEventStreamEventFlagItemModified: 4096,
  kFSEventStreamEventFlagItemFinderInfoMod: 8192,
  kFSEventStreamEventFlagItemChangeOwner: 16384,
  kFSEventStreamEventFlagItemXattrMod: 32768,
  kFSEventStreamEventFlagItemIsFile: 65536,
  kFSEventStreamEventFlagItemIsDir: 131072,
  kFSEventStreamEventFlagItemIsSymlink: 262144
};
function watch(path, handler) {
  return () => Promise.resolve();
}
function getInfo(path, flags) {
  return {
    event: "unknown",
    path,
    type: "file",
    changes: { inode: false, finder: false, access: false, xattrs: false },
    flags
  };
}
var stdin_default = {
  watch,
  getInfo,
  constants
};
export {
  constants,
  stdin_default as default,
  getInfo,
  watch
};
