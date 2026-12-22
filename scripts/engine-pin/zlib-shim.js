import { deflate, gzip } from 'pako/lib/deflate.js';
import { inflate, ungzip } from 'pako/lib/inflate.js';

export const gunzipSync = (data) => ungzip(data);
export const gzipSync = (data) => gzip(data);
export const inflateSync = (data) => inflate(data);
export const deflateSync = (data) => deflate(data);
export const constants = { Z_BEST_COMPRESSION: 9, Z_BEST_SPEED: 1, Z_DEFAULT_COMPRESSION: -1, Z_NO_COMPRESSION: 0 };
export default { gunzipSync, gzipSync, inflateSync, deflateSync, constants };
