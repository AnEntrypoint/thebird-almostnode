import { readableStream } from "../../vendor/engine-deps/deps.js";
import { Buffer } from "../../shims/buffer.js";
globalThis.Buffer ??= Buffer;
const StreamW = readableStream.Stream;
const ReadableW = readableStream.Readable;
const WritableW = readableStream.Writable;
const DuplexW = readableStream.Duplex;
const TransformW = readableStream.Transform;
const PassThroughW = readableStream.PassThrough;
const pipeline = readableStream.pipeline;
const finished = readableStream.finished;
const promises = readableStream.promises;
const getDefaultHighWaterMark = (objectMode) => objectMode ? 16 : 65536;
const setDefaultHighWaterMark = () => {
};
Object.assign(StreamW, { getDefaultHighWaterMark, setDefaultHighWaterMark, Readable: ReadableW, Writable: WritableW, Duplex: DuplexW, Transform: TransformW, PassThrough: PassThroughW, Stream: StreamW, pipeline, finished, addAbortSignal: readableStream.addAbortSignal, compose: readableStream.compose, destroy: readableStream.destroy, isReadable: readableStream.isReadable, isDisturbed: readableStream.isDisturbed, isErrored: readableStream.isErrored });
var stdin_default = StreamW;
export { Buffer, DuplexW as Duplex, ReadableW as Readable, WritableW as Writable, stdin_default as default };
