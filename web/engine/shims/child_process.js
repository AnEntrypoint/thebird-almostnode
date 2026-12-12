if (typeof globalThis.process === "undefined") {
  globalThis.process = {
    env: {
      HOME: "/home/user",
      USER: "user",
      PATH: "/usr/local/bin:/usr/bin:/bin",
      NODE_ENV: "development"
    },
    cwd: () => "/",
    platform: "linux",
    version: "v18.0.0",
    versions: { node: "18.0.0" },
    stdout: { write: () => {
    } },
    stderr: { write: () => {
    } }
  };
}
import { Bash, defineCommand } from "../../vendor/engine-deps/deps.js";
import { EventEmitter } from "./events.js";
import { Readable, Writable, Buffer } from "./stream.js";
import { VirtualFSAdapter } from "./vfs-adapter.js";
import { Runtime } from "../runtime.js";
let bashInstance = null;
let vfsAdapter = null;
let currentVfs = null;
let _activeForkedChildren = 0;
let _onForkedChildExit = null;
const _realDefineProperty = Object.defineProperty;
Object.defineProperty = function(target, key, descriptor) {
  if (target === globalThis && descriptor && !descriptor.configurable) {
    descriptor = { ...descriptor, configurable: true };
  }
  return _realDefineProperty.call(Object, target, key, descriptor);
};
let _streamStdout = null;
let _streamStderr = null;
let _abortSignal = null;
function setStreamingCallbacks(opts) {
  _streamStdout = opts.onStdout || null;
  _streamStderr = opts.onStderr || null;
  _abortSignal = opts.signal || null;
}
function clearStreamingCallbacks() {
  _streamStdout = null;
  _streamStderr = null;
  _abortSignal = null;
}
let _activeProcessStdin = null;
function sendStdin(data) {
  if (_activeProcessStdin) {
    _activeProcessStdin.emit("data", data);
    for (const ch of data) {
      _activeProcessStdin.emit("keypress", ch, {
        sequence: ch,
        name: ch,
        ctrl: false,
        meta: false,
        shift: false
      });
    }
  }
}
function initChildProcess(vfs) {
  currentVfs = vfs;
  vfsAdapter = new VirtualFSAdapter(vfs);
  const nodeCommand = defineCommand("node", async (args, ctx) => {
    if (!currentVfs) {
      return { stdout: "", stderr: "VFS not initialized\n", exitCode: 1 };
    }
    const scriptPath = args[0];
    if (!scriptPath) {
      return { stdout: "", stderr: "Usage: node <script.js> [args...]\n", exitCode: 1 };
    }
    const resolvedPath = scriptPath.startsWith("/") ? scriptPath : `${ctx.cwd}/${scriptPath}`.replace(/\/+/g, "/");
    if (!currentVfs.existsSync(resolvedPath)) {
      return { stdout: "", stderr: `Error: Cannot find module '${resolvedPath}'
`, exitCode: 1 };
    }
    let stdout = "";
    let stderr = "";
    let exitCalled = false;
    let exitCode = 0;
    let syncExecution = true;
    let exitResolve = null;
    const exitPromise = new Promise((resolve) => {
      exitResolve = resolve;
    });
    const appendStdout = (data) => {
      stdout += data;
      if (_streamStdout) _streamStdout(data);
    };
    const appendStderr = (data) => {
      stderr += data;
      if (_streamStderr) _streamStderr(data);
    };
    const runtime = new Runtime(currentVfs, {
      cwd: ctx.cwd,
      env: ctx.env,
      onConsole: (method, consoleArgs) => {
        const msg = consoleArgs.map((a) => String(a)).join(" ") + "\n";
        if (method === "error") {
          appendStderr(msg);
        } else {
          appendStdout(msg);
        }
      },
      onStdout: (data) => {
        appendStdout(data);
      },
      onStderr: (data) => {
        appendStderr(data);
      }
    });
    const proc = runtime.getProcess();
    proc.exit = ((code = 0) => {
      if (!exitCalled) {
        exitCalled = true;
        exitCode = code;
        proc.emit("exit", code);
        exitResolve(code);
      }
      if (syncExecution) {
        throw new Error(`Process exited with code ${code}`);
      }
    });
    proc.argv = ["node", resolvedPath, ...args.slice(1)];
    if (_abortSignal) {
      proc.stdout.isTTY = true;
      proc.stderr.isTTY = true;
      proc.stdin.isTTY = true;
      proc.stdin.setRawMode = () => proc.stdin;
      _activeProcessStdin = proc.stdin;
    }
    try {
      runtime.runFile(resolvedPath);
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("Process exited with code")) {
        return { stdout, stderr, exitCode };
      }
      const errorMsg = error instanceof Error ? `${error.message}
${error.stack || ""}` : String(error);
      return { stdout, stderr: stderr + `Error: ${errorMsg}
`, exitCode: 1 };
    } finally {
      syncExecution = false;
    }
    if (exitCalled) {
      return { stdout, stderr, exitCode };
    }
    if (stdout.length > 0 || stderr.length > 0) {
      await new Promise((r) => setTimeout(r, 0));
      return { stdout, stderr, exitCode: exitCalled ? exitCode : 0 };
    }
    const rejectionHandler = (event) => {
      const reason = event.reason;
      if (reason instanceof Error && reason.message.startsWith("Process exited with code")) {
        event.preventDefault();
        return;
      }
      const msg = reason instanceof Error ? `Unhandled rejection: ${reason.message}
${reason.stack || ""}
` : `Unhandled rejection: ${String(reason)}
`;
      appendStderr(msg);
    };
    globalThis.addEventListener("unhandledrejection", rejectionHandler);
    let childrenExited = false;
    const prevChildExitHandler = _onForkedChildExit;
    _onForkedChildExit = () => {
      if (_activeForkedChildren <= 0) childrenExited = true;
      prevChildExitHandler?.();
    };
    try {
      const MAX_TOTAL_MS = 6e4;
      const IDLE_TIMEOUT_MS = 500;
      const POST_CHILD_EXIT_IDLE_MS = 100;
      const CHECK_MS = 50;
      const startTime = Date.now();
      let lastOutputLen = stdout.length + stderr.length;
      let idleMs = 0;
      const isLongRunning = !!_abortSignal;
      while (!exitCalled) {
        if (_abortSignal?.aborted) break;
        const raceResult = await Promise.race([
          exitPromise.then(() => "exit"),
          new Promise((r) => setTimeout(() => r("tick"), CHECK_MS))
        ]);
        if (raceResult === "exit" || exitCalled) break;
        if (_abortSignal?.aborted) break;
        const currentLen = stdout.length + stderr.length;
        if (currentLen > lastOutputLen) {
          lastOutputLen = currentLen;
          idleMs = 0;
        } else {
          idleMs += CHECK_MS;
        }
        if (!isLongRunning) {
          const effectiveIdle = childrenExited ? POST_CHILD_EXIT_IDLE_MS : IDLE_TIMEOUT_MS;
          if (lastOutputLen > 0 && idleMs >= effectiveIdle) break;
        }
        if (!isLongRunning && Date.now() - startTime >= MAX_TOTAL_MS) break;
      }
      return { stdout, stderr, exitCode: exitCalled ? exitCode : 0 };
    } finally {
      _activeProcessStdin = null;
      _onForkedChildExit = prevChildExitHandler;
      globalThis.removeEventListener("unhandledrejection", rejectionHandler);
    }
  });
  const npmCommand = defineCommand("npm", async (args, ctx) => {
    if (!currentVfs) {
      return { stdout: "", stderr: "VFS not initialized\n", exitCode: 1 };
    }
    const subcommand = args[0];
    if (!subcommand || subcommand === "help" || subcommand === "--help") {
      return {
        stdout: "Usage: npm <command>\n\nCommands:\n  run <script>   Run a script from package.json\n  start          Run the start script\n  test           Run the test script\n",
        stderr: "",
        exitCode: 0
      };
    }
    switch (subcommand) {
      case "run":
      case "run-script":
        return handleNpmRun(args.slice(1), ctx);
      case "start":
        return handleNpmRun(["start"], ctx);
      case "test":
      case "t":
      case "tst":
        return handleNpmRun(["test"], ctx);
      default:
        return {
          stdout: "",
          stderr: `npm ERR! Unknown command: "${subcommand}"
`,
          exitCode: 1
        };
    }
  });
  bashInstance = new Bash({
    fs: vfsAdapter,
    cwd: "/",
    env: {
      HOME: "/home/user",
      USER: "user",
      PATH: "/usr/local/bin:/usr/bin:/bin:/node_modules/.bin",
      NODE_ENV: "development"
    },
    customCommands: [nodeCommand, npmCommand]
  });
}
function readPackageJson(cwd) {
  const pkgJsonPath = `${cwd}/package.json`.replace(/\/+/g, "/");
  if (!currentVfs.existsSync(pkgJsonPath)) {
    return {
      error: {
        stdout: "",
        stderr: "npm ERR! no package.json found\n",
        exitCode: 1
      }
    };
  }
  try {
    const pkgJson = JSON.parse(currentVfs.readFileSync(pkgJsonPath, "utf8"));
    return { pkgJson };
  } catch {
    return {
      error: {
        stdout: "",
        stderr: "npm ERR! Failed to parse package.json\n",
        exitCode: 1
      }
    };
  }
}
async function handleNpmRun(args, ctx) {
  const scriptName = args[0];
  if (!scriptName) {
    return listScripts(ctx);
  }
  const result = readPackageJson(ctx.cwd);
  if (result.error) return result.error;
  const pkgJson = result.pkgJson;
  const scripts = pkgJson.scripts || {};
  const scriptCommand = scripts[scriptName];
  if (!scriptCommand) {
    const available = Object.keys(scripts);
    let msg = `npm ERR! Missing script: "${scriptName}"
`;
    if (available.length > 0) {
      msg += "\nnpm ERR! Available scripts:\n";
      for (const name of available) {
        msg += `npm ERR!   ${name}
`;
        msg += `npm ERR!     ${scripts[name]}
`;
      }
    }
    return { stdout: "", stderr: msg, exitCode: 1 };
  }
  if (!ctx.exec) {
    return {
      stdout: "",
      stderr: "npm ERR! Script execution not available in this context\n",
      exitCode: 1
    };
  }
  const npmEnv = {
    ...ctx.env,
    npm_lifecycle_event: scriptName
  };
  if (pkgJson.name) npmEnv.npm_package_name = pkgJson.name;
  if (pkgJson.version) npmEnv.npm_package_version = pkgJson.version;
  let allStdout = "";
  let allStderr = "";
  const label = `${pkgJson.name || ""}@${pkgJson.version || ""}`;
  const preScript = scripts[`pre${scriptName}`];
  if (preScript) {
    allStderr += `
> ${label} pre${scriptName}
> ${preScript}

`;
    const preResult = await ctx.exec(preScript, { cwd: ctx.cwd, env: npmEnv });
    allStdout += preResult.stdout;
    allStderr += preResult.stderr;
    if (preResult.exitCode !== 0) {
      return { stdout: allStdout, stderr: allStderr, exitCode: preResult.exitCode };
    }
  }
  allStderr += `
> ${label} ${scriptName}
> ${scriptCommand}

`;
  const mainResult = await ctx.exec(scriptCommand, { cwd: ctx.cwd, env: npmEnv });
  allStdout += mainResult.stdout;
  allStderr += mainResult.stderr;
  if (mainResult.exitCode !== 0) {
    return { stdout: allStdout, stderr: allStderr, exitCode: mainResult.exitCode };
  }
  const postScript = scripts[`post${scriptName}`];
  if (postScript) {
    allStderr += `
> ${label} post${scriptName}
> ${postScript}

`;
    const postResult = await ctx.exec(postScript, { cwd: ctx.cwd, env: npmEnv });
    allStdout += postResult.stdout;
    allStderr += postResult.stderr;
    if (postResult.exitCode !== 0) {
      return { stdout: allStdout, stderr: allStderr, exitCode: postResult.exitCode };
    }
  }
  return { stdout: allStdout, stderr: allStderr, exitCode: 0 };
}
function listScripts(ctx) {
  const result = readPackageJson(ctx.cwd);
  if (result.error) return result.error;
  const pkgJson = result.pkgJson;
  const scripts = pkgJson.scripts || {};
  const names = Object.keys(scripts);
  if (names.length === 0) {
    return { stdout: "", stderr: "", exitCode: 0 };
  }
  const lifecycle = ["prestart", "start", "poststart", "pretest", "test", "posttest", "prestop", "stop", "poststop"];
  const lifecyclePresent = names.filter((n) => lifecycle.includes(n));
  const customPresent = names.filter((n) => !lifecycle.includes(n));
  let output = `Lifecycle scripts included in ${pkgJson.name || ""}:
`;
  for (const name of lifecyclePresent) {
    output += `  ${name}
    ${scripts[name]}
`;
  }
  if (customPresent.length > 0) {
    output += "\navailable via `npm run-script`:\n";
    for (const name of customPresent) {
      output += `  ${name}
    ${scripts[name]}
`;
    }
  }
  return { stdout: output, stderr: "", exitCode: 0 };
}
function exec(command, optionsOrCallback, callback) {
  let options = {};
  let cb;
  if (typeof optionsOrCallback === "function") {
    cb = optionsOrCallback;
  } else if (optionsOrCallback) {
    options = optionsOrCallback;
    cb = callback;
  }
  const child = new ChildProcess();
  (async () => {
    if (!bashInstance) {
      const error = new Error("child_process not initialized");
      child.emit("error", error);
      if (cb) cb(error, "", "");
      return;
    }
    try {
      const result = await bashInstance.exec(command, {
        cwd: options.cwd,
        env: options.env
      });
      const stdout = result.stdout || "";
      const stderr = result.stderr || "";
      if (stdout) {
        child.stdout?.push(Buffer.from(stdout));
      }
      child.stdout?.push(null);
      if (stderr) {
        child.stderr?.push(Buffer.from(stderr));
      }
      child.stderr?.push(null);
      child.emit("close", result.exitCode, null);
      child.emit("exit", result.exitCode, null);
      if (cb) {
        if (result.exitCode !== 0) {
          const error = new Error(`Command failed: ${command}`);
          error.code = result.exitCode;
          cb(error, stdout, stderr);
        } else {
          cb(null, stdout, stderr);
        }
      }
    } catch (error) {
      child.emit("error", error);
      if (cb) cb(error, "", "");
    }
  })();
  return child;
}
function execSync(command, options) {
  if (!bashInstance) {
    throw new Error("child_process not initialized");
  }
  throw new Error(
    "execSync is not supported in browser environment. Use exec() with async/await or callbacks instead."
  );
}
function spawn(command, args, options) {
  let spawnArgs = [];
  let spawnOptions = {};
  if (Array.isArray(args)) {
    spawnArgs = args;
    spawnOptions = options || {};
  } else if (args) {
    spawnOptions = args;
  }
  const child = new ChildProcess();
  const fullCommand = spawnArgs.length > 0 ? `${command} ${spawnArgs.map(
    (arg) => arg.includes(" ") ? `"${arg}"` : arg
  ).join(" ")}` : command;
  (async () => {
    if (!bashInstance) {
      const error = new Error("child_process not initialized");
      child.emit("error", error);
      return;
    }
    try {
      const result = await bashInstance.exec(fullCommand, {
        cwd: spawnOptions.cwd,
        env: spawnOptions.env
      });
      const stdout = result.stdout || "";
      const stderr = result.stderr || "";
      if (stdout) {
        child.stdout?.push(Buffer.from(stdout));
      }
      child.stdout?.push(null);
      if (stderr) {
        child.stderr?.push(Buffer.from(stderr));
      }
      child.stderr?.push(null);
      child.emit("close", result.exitCode, null);
      child.emit("exit", result.exitCode, null);
    } catch (error) {
      child.emit("error", error);
    }
  })();
  return child;
}
function spawnSync(command, args, options) {
  throw new Error(
    "spawnSync is not supported in browser environment. Use spawn() instead."
  );
}
function execFile(file, args, options, callback) {
  let execArgs = [];
  let execOptions = {};
  let cb;
  if (Array.isArray(args)) {
    execArgs = args;
    if (typeof options === "function") {
      cb = options;
    } else if (options) {
      execOptions = options;
      cb = callback;
    }
  } else if (typeof args === "function") {
    cb = args;
  } else if (args) {
    execOptions = args;
    cb = options;
  }
  const command = execArgs.length > 0 ? `${file} ${execArgs.join(" ")}` : file;
  return exec(command, execOptions, cb);
}
function fork(modulePath, argsOrOptions, options) {
  if (!currentVfs) {
    throw new Error("VFS not initialized");
  }
  let args = [];
  let opts = {};
  if (Array.isArray(argsOrOptions)) {
    args = argsOrOptions;
    opts = options || {};
  } else if (argsOrOptions) {
    opts = argsOrOptions;
  }
  const cwd = opts.cwd || "/";
  const env = opts.env || {};
  const execArgv = opts.execArgv || [];
  const resolvedPath = modulePath.startsWith("/") ? modulePath : `${cwd}/${modulePath}`.replace(/\/+/g, "/");
  const child = new ChildProcess();
  child.connected = true;
  child.spawnargs = ["node", ...execArgv, resolvedPath, ...args];
  child.spawnfile = "node";
  const childRuntime = new Runtime(currentVfs, {
    cwd,
    env,
    onConsole: (method, consoleArgs) => {
      const msg = consoleArgs.map((a) => String(a)).join(" ");
      if (method === "error" || method === "warn") {
        child.stderr?.emit("data", msg + "\n");
      } else {
        child.stdout?.emit("data", msg + "\n");
      }
    },
    onStdout: (data) => {
      child.stdout?.emit("data", data);
    },
    onStderr: (data) => {
      child.stderr?.emit("data", data);
    }
  });
  const childProc = childRuntime.getProcess();
  childProc.argv = ["node", resolvedPath, ...args];
  const cloneIpcMessage = (msg) => {
    try {
      return structuredClone(msg);
    } catch {
      return msg;
    }
  };
  child.send = (message, _callback) => {
    if (!child.connected) return false;
    const cloned = cloneIpcMessage(message);
    setTimeout(() => {
      childProc.emit("message", cloned);
    }, 0);
    return true;
  };
  let ipcQueue = Promise.resolve();
  childProc.send = ((message, _callback) => {
    if (!child.connected) return false;
    const cloned = cloneIpcMessage(message);
    ipcQueue = ipcQueue.then(async () => {
      const listeners = child.listeners("message");
      for (const listener of listeners) {
        try {
          const result = listener(cloned);
          if (result && typeof result.then === "function") {
            await result;
          }
        } catch {
        }
      }
    });
    return true;
  });
  childProc.connected = true;
  _activeForkedChildren++;
  const notifyChildExit = () => {
    _activeForkedChildren--;
    _onForkedChildExit?.();
  };
  childProc.exit = ((code = 0) => {
    child.exitCode = code;
    child.connected = false;
    childProc.connected = false;
    childProc.emit("exit", code);
    child.emit("exit", code, null);
    child.emit("close", code, null);
    notifyChildExit();
  });
  child.kill = (signal) => {
    child.killed = true;
    child.connected = false;
    childProc.connected = false;
    childProc.emit("exit", null, signal || "SIGTERM");
    child.emit("exit", null, signal || "SIGTERM");
    child.emit("close", null, signal || "SIGTERM");
    notifyChildExit();
    return true;
  };
  child.disconnect = () => {
    child.connected = false;
    childProc.connected = false;
    child.emit("disconnect");
  };
  setTimeout(() => {
    try {
      childRuntime.runFile(resolvedPath);
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("Process exited with code")) {
        return;
      }
      const errorMsg = error instanceof Error ? error.message : String(error);
      child.stderr?.emit("data", `Error in forked process: ${errorMsg}
`);
      child.exitCode = 1;
      child.emit("error", error);
      child.emit("exit", 1, null);
      child.emit("close", 1, null);
    }
  }, 0);
  return child;
}
class ChildProcess extends EventEmitter {
  pid;
  connected = false;
  killed = false;
  exitCode = null;
  signalCode = null;
  spawnargs = [];
  spawnfile = "";
  stdin;
  stdout;
  stderr;
  constructor() {
    super();
    this.pid = Math.floor(Math.random() * 1e4) + 1e3;
    this.stdin = new Writable();
    this.stdout = new Readable();
    this.stderr = new Readable();
  }
  kill(signal) {
    this.killed = true;
    this.emit("exit", null, signal || "SIGTERM");
    return true;
  }
  disconnect() {
    this.connected = false;
  }
  send(message, callback) {
    if (callback) callback(new Error("IPC not supported"));
    return false;
  }
  ref() {
    return this;
  }
  unref() {
    return this;
  }
}
var stdin_default = {
  exec,
  execSync,
  execFile,
  spawn,
  spawnSync,
  fork,
  ChildProcess,
  initChildProcess,
  setStreamingCallbacks,
  clearStreamingCallbacks
};
export {
  ChildProcess,
  clearStreamingCallbacks,
  stdin_default as default,
  exec,
  execFile,
  execSync,
  fork,
  initChildProcess,
  sendStdin,
  setStreamingCallbacks,
  spawn,
  spawnSync
};
