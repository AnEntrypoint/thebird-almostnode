import Stream from 'npm:readable-stream/lib/ours/browser.js';

export const { Readable, Writable, Duplex, Transform, PassThrough, Stream: Base, addAbortSignal, finished, pipeline, destroy, compose, isDisturbed, isErrored, isReadable } = Stream;
export const promises = Stream.promises;
export const getDefaultHighWaterMark = (objectMode) => (objectMode ? 16 : 65536);
export const duplexPair = () => {
  throw new Error('stream.duplexPair is not available in the page');
};
export { Stream };
export default Stream;
