import decodeJpeg from 'jpeg-js/lib/decoder.js';
import encodeJpeg from 'jpeg-js/lib/encoder.js';
import { parse as parseToml } from 'smol-toml';
import { zlibSync } from 'fflate';

export { decodeJpeg, encodeJpeg, parseToml, zlibSync };
