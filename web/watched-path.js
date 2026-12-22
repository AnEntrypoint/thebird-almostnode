const UNWATCHED = /\/(?:\.gm|\.git|\.thebird[^/]*|node_modules)(?:\/|$)/;

export const isWatchedPath = (path) => path.startsWith('/workspace') && !UNWATCHED.test(path);
