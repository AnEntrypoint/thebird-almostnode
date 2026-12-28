import Stream from 'npm:readable-stream/lib/ours/browser.js';

export const { finished, pipeline } = Stream.promises;
export default Stream.promises;
