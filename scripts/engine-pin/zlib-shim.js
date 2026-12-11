import pako from 'pako';

export const gunzipSync = (data) => pako.ungzip(data);
export const gzipSync = (data) => pako.gzip(data);
export const inflateSync = (data) => pako.inflate(data);
export const deflateSync = (data) => pako.deflate(data);
export const constants = { Z_BEST_COMPRESSION: 9, Z_BEST_SPEED: 1, Z_DEFAULT_COMPRESSION: -1, Z_NO_COMPRESSION: 0 };
export default { gunzipSync, gzipSync, inflateSync, deflateSync, constants };
