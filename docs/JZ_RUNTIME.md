# jz runtime

`web/jz-in-page.js` runs `node`, `qjs -e` and `jz` commands on the `jz` compiler (npm `jz` 1.0.3, JavaScript to WebAssembly) instead of the edge.js sandbox. The compiler is vendored by `scripts/vendor-jz.mjs` into `web/vendor/jz/` (`jz.js`, `LICENSE`, `manifest.json` with the pin and each file's SHA-256; `node scripts/vendor-jz.mjs --verify` checks them offline). `jz.js` is one 3.9 MB minified ES module with no imports; it reads `process.env` only behind `typeof process` guards.

jz is an ahead-of-time compiler, not an interpreter. Every run compiles the whole script (about 0.2 to 0.7 s for a small script after the first load, 1.5 s for the first run that loads the bundle), then instantiates it and runs it synchronously. Runs are serialised, because console, `setTimeout` and `setInterval` are replaced on `globalThis` while a script runs.

## How a script is run

A script with no top-level `import` or `export` is wrapped in an exported function with a `try`/`catch`, so an uncaught throw prints `Name: message` on stderr and exits 1. A script with module syntax is compiled as written. Its top-level code runs at instantiation, then an exported `main` is called and awaited, and its value is the `result` of `runJz`.

Compile errors (`SyntaxError`, `ReferenceError`, "not supported" messages) go to stderr with exit 1. Timers (`setTimeout`) and promises from async host imports are awaited before the run ends; an interval that is still armed at that point is cancelled. Relative imports (`./x.js`) are bundled from the injected fs, keyed by the specifier as written, so two files that both import `./two.js` from different directories collide and the run fails with a message. Bare specifiers other than the host modules below are an error.

## Host modules

A script reaches the injected fs, paths and process through named imports (the `node:` prefix works too; default and namespace imports do not):

- `fs`: `readFileSync(path, encoding?)`, `writeFileSync`, `appendFileSync`, `existsSync`, `readdirSync` (names), `mkdirSync` (recursive unless options are given), `unlinkSync`, `rmSync`, `renameSync`, `isDirectory`, `isFile`, `fileSize`, and `statSync` returning `{ dir, file, bytes, mtimeMs }`. A host object's `size` property does not read in jz, which is why stat fields are not Node's.
- `path`: `join`, `resolve` (relative to the cwd), `dirname`, `basename`, `extname`, `relative`, `normalize`, `isAbsolute`.
- `process`: `argv()`, `cwd()`, `env(name)`, `exit(code)`, `write(text)`, `writeError(text)`. These are functions, because a host array or object imported as a constant reads as `NaN`.

`process.exit` throws through the script. If the script catches the throw, the exit code still stands and all output after it is dropped. `AbortSignal` is best effort: it cancels pending timers and host calls and ends the run with exit 130, but a synchronous loop already running in WebAssembly cannot be interrupted.

## Supported subset, measured against jz 1.0.3

Working: `console.log/info/debug` (stdout) and `error/warn` (stderr) with printf tokens; strings and their methods; objects, spread, `Object.keys/entries/assign`; arrays and their methods, `sort` (default sort is lexicographic as in JS), `flat`, `Array.from`; `JSON.parse` and `JSON.stringify` (with indent); closures; classes with inheritance, `super`, getters, `static`, `#private`; `try`/`catch`/`finally` and `throw` of any value; regex literals including named groups, `replace`, `match`, `exec`; `async`/`await`, promises, `Promise.all`, `.then`, microtask ordering; `setTimeout`; `Map`, `Set`; template literals; destructuring and rest; generators and iterators; labels, `switch`; typed arrays; optional chaining and `??`; `BigInt` arithmetic (64-bit); bitwise operators; `Date` in UTC; `Math`; recursion to depth 5000 and a catchable `RangeError` on overflow; loops of 1e7 iterations in well under a second.

Not working or different:

- `require`, `module`, `process`, `__dirname`, `Intl` are undefined (`typeof require` is `undefined`; calling `require(...)` is a `ReferenceError` at compile time). `Buffer`, `fetch`, `structuredClone`, `TextEncoder`, `atob` are the page's own globals, `URL` is not available. `toLocaleString` throws.
- `eval`, `new Function`, `with`, `Proxy`, `Reflect`, top-level `await`, `import()` of a computed specifier, `BigInt` `**`, `delete obj.key` on a literal key, and `\p{...}` regex classes are compile errors. `async` code needs an `async` function; top-level `await` reports "move it inside an `async` function".
- Object shapes are fixed at compile time: build dynamic maps with `Map` or computed keys (`o[k] = v`, `delete o[k]`).
- Errors are plain objects with `name` and `message` only: no `stack`, and `console.log(err)` prints `{ message: 'm', name: 'Error' }`; use `String(err)` or `err.message`.
- An unhandled rejection from an `async` function is silent: the run still exits 0.
- Case conversion is ASCII only, dates are UTC, `Math` functions can differ from V8 in the last digits, and `0.1 + 0.2 - 0.3` folded at compile time is `2.7755575615628914e-17`.
- Memory is a bump heap freed by scope, with no weak references; a `new Array(n)` past 2^29 elements throws.

## Gotchas for host functions

- jz types a value returned by a host function as a number until something proves otherwise, so `console.log(hostFn())` of a string prints `NaN`. `jz-in-page.js` works around this: every compiled script starts with an import of a dummy host string and a `.length` read on it, which makes all host returns dynamic. Compiling with `jz -o` does not add that line, so a standalone module that returns host strings must do the same, or read `.length` on the value.
- Passing a host function a string, number, boolean, array, typed array or object works; a missing argument arrives as `null`.
- Declaring `{ returns: 'string' }` on a function, or giving the import as `{ fn, returns, params }`, did not fix the typing and made results worse; do not use them.
- A host object a function returns prints correctly but reads a property named `size` as `undefined`.
- Export names starting with `__jz_` and the name `memory` are reserved by the ABI.
- `JSON.parse` of a string a host function returned works field by field (`o.a`), but `console.log(o)` of the whole parsed object prints a raw pointer as a bigint such as `9221964670561161688n`; print `JSON.stringify(o)` instead.

## Command mapping

`node -v` prints `v22.0.0-jz.1.0.3`. `node -e <code>`, `node -p <code>` (prints the last expression), `node <file> args` and `qjs -e <code>` (prints the last expression unless `undefined`) run through `runJz`. `jz <file> args` compiles and runs; `jz <file> -o out.wasm` writes a binary and prints `file → out.wasm (N bytes)` as the jz CLI does; `jz <file> --wat` writes `file.wat` the same way, and `--wat -o -` prints the text. `-O0`, `-O2`, `-O3`, `-Os` and `-D NAME=VALUE` are accepted when compiling to a file. A non-zero exit throws an `Error` whose `exitCode` and `stdout` follow `runOnEdge` in `web/edge-builtin.js`; an aborted run throws `cancelled` with exit 130.
