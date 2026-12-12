import { EventEmitter } from "./events.js";
function createProcessStream(isWritable, writeImpl) {
  const emitter = new EventEmitter();
  const stream = {
    isTTY: false,
    on(event, listener) {
      emitter.on(event, listener);
      return stream;
    },
    once(event, listener) {
      emitter.once(event, listener);
      return stream;
    },
    off(event, listener) {
      emitter.off(event, listener);
      return stream;
    },
    emit(event, ...args) {
      return emitter.emit(event, ...args);
    },
    addListener(event, listener) {
      emitter.addListener(event, listener);
      return stream;
    },
    removeListener(event, listener) {
      emitter.removeListener(event, listener);
      return stream;
    },
    removeAllListeners(event) {
      emitter.removeAllListeners(event);
      return stream;
    },
    setMaxListeners(n) {
      emitter.setMaxListeners(n);
      return stream;
    },
    getMaxListeners() {
      return emitter.getMaxListeners();
    },
    listenerCount(event) {
      return emitter.listenerCount(event);
    },
    listeners(event) {
      return emitter.listeners(event);
    },
    rawListeners(event) {
      return emitter.rawListeners(event);
    },
    prependListener(event, listener) {
      emitter.prependListener(event, listener);
      return stream;
    },
    prependOnceListener(event, listener) {
      emitter.prependOnceListener(event, listener);
      return stream;
    },
    eventNames() {
      return emitter.eventNames();
    },
    pause() {
      return stream;
    },
    resume() {
      return stream;
    },
    setEncoding(_encoding) {
      return stream;
    },

    write(_data, _encoding, callback) {
      if (callback) queueMicrotask(callback);
      return true;
    },
    end(_data, callback) {
      if (callback) queueMicrotask(callback);
    },

    read() {
      return null;
    },
    setRawMode(_mode) {
      return stream;
    }
  };
  if (isWritable && writeImpl) {
    stream.write = (data, _encoding, callback) => {
      const result = writeImpl(typeof data === "string" ? data : data.toString());
      if (callback) queueMicrotask(callback);
      return result;
    };
  }
  return stream;
}
function createProcess(options) {
  let currentDir = options?.cwd || "/";
  const env = {
    NODE_ENV: "development",
    PATH: "/usr/local/bin:/usr/bin:/bin",
    HOME: "/",
    ...options?.env
  };
  const emitter = new EventEmitter();
  const startTime = Date.now();
  const proc = {
    env,
    cwd() {
      if (!proc._cwdCallCount) proc._cwdCallCount = 0;
      proc._cwdCallCount++;
      if (proc._cwdCallCount <= 5 || proc._cwdCallCount % 100 === 0) {
        console.log(`[process] cwd() called (${proc._cwdCallCount}x), returning:`, currentDir);
      }
      return currentDir;
    },
    chdir(directory) {
      console.log("[process] chdir called:", directory, "from:", currentDir);
      if (!directory.startsWith("/")) {
        directory = currentDir + "/" + directory;
      }
      currentDir = directory;
      console.log("[process] chdir result:", currentDir);
    },
    platform: "linux",

    version: "v20.0.0",
    versions: { node: "20.0.0", v8: "11.3.244.8", uv: "1.44.2" },
    argv: ["node", "/index.js"],
    argv0: "node",
    execPath: "/usr/local/bin/node",
    execArgv: [],
    pid: 1,
    ppid: 0,
    exit(code = 0) {
      emitter.emit("exit", code);
      if (options?.onExit) {
        options.onExit(code);
      }
      throw new Error(`Process exited with code ${code}`);
    },
    nextTick(callback, ...args) {
      queueMicrotask(() => callback(...args));
    },
    stdout: createProcessStream(true, (data) => {
      if (options?.onStdout) {
        options.onStdout(data);
      } else {
        console.log(data);
      }
      return true;
    }),
    stderr: createProcessStream(true, (data) => {
      if (options?.onStderr) {
        options.onStderr(data);
      } else {
        console.error(data);
      }
      return true;
    }),
    stdin: createProcessStream(false),
    hrtime: Object.assign(
      function hrtime(time) {
        const now = performance.now();
        const seconds = Math.floor(now / 1e3);
        const nanoseconds = Math.floor(now % 1e3 * 1e6);
        if (time) {
          const diffSeconds = seconds - time[0];
          const diffNanos = nanoseconds - time[1];
          return [diffSeconds, diffNanos];
        }
        return [seconds, nanoseconds];
      },
      {
        bigint: () => BigInt(Math.floor(performance.now() * 1e6))
      }
    ),
    memoryUsage() {
      return {
        rss: 50 * 1024 * 1024,
        heapTotal: 30 * 1024 * 1024,
        heapUsed: 20 * 1024 * 1024,
        external: 1 * 1024 * 1024,
        arrayBuffers: 0
      };
    },
    uptime() {
      return (Date.now() - startTime) / 1e3;
    },
    cpuUsage() {
      return { user: 0, system: 0 };
    },

    on(event, listener) {
      emitter.on(event, listener);
      return proc;
    },
    once(event, listener) {
      emitter.once(event, listener);
      return proc;
    },
    off(event, listener) {
      emitter.off(event, listener);
      return proc;
    },
    emit(event, ...args) {
      return emitter.emit(event, ...args);
    },
    addListener(event, listener) {
      emitter.addListener(event, listener);
      return proc;
    },
    removeListener(event, listener) {
      emitter.removeListener(event, listener);
      return proc;
    },
    removeAllListeners(event) {
      emitter.removeAllListeners(event);
      return proc;
    },
    listeners(event) {
      return emitter.listeners(event);
    },
    listenerCount(event) {
      return emitter.listenerCount(event);
    },
    prependListener(event, listener) {
      emitter.prependListener(event, listener);
      return proc;
    },
    prependOnceListener(event, listener) {
      emitter.prependOnceListener(event, listener);
      return proc;
    },
    eventNames() {
      return emitter.eventNames();
    },
    setMaxListeners(n) {
      emitter.setMaxListeners(n);
      return proc;
    },
    getMaxListeners() {
      return emitter.getMaxListeners();
    }
  };
  return proc;
}
const process = createProcess();
var stdin_default = process;
export {
  createProcess,
  stdin_default as default,
  process
};
