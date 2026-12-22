import { test } from 'node:test';
import assert from 'node:assert/strict';
import './support/page-globals.mjs';

const { createShell } = await import('../web/bash-shell.js');
const { mkdirSync, writeFileSync } = await import('../web/shims/fs.js');

mkdirSync('/workspace', { recursive: true });
writeFileSync('/workspace/w.js', "const cp = require('child_process');\ntry {\n  cp.execSync(process.argv[2], { stdio: 'inherit' });\n} catch (error) {\n  console.log('caught', error.signal, error.status);\n}\nconsole.log('after');\n");
writeFileSync('/workspace/h.js', "process.on('SIGTERM', () => {\n  console.log('term');\n  process.exit(3);\n});\ntry {\n  require('child_process').execSync('sleep 9');\n} catch (error) {\n  console.log('caught', error.signal);\n}\nsetTimeout(() => console.log('no'), 5000);\n");

const shell = await createShell();
const run = async (command) => (await shell.run(`${command}; echo rc=$?`)).output;

test('without a helper a synchronous command is refused with what to use instead', async () => {
  const output = await run(`node -e "try { require('child_process').execSync('ls'); } catch (error) { console.log(error.message); }"`);
  assert.match(output, /^child_process\.execSync is not available in the in-page node: .* so use exec or util\.promisify\(exec\), which run the command in the calling shell\nrc=0\n$/);
});

test('timeout ends a program that waits for a synchronous command, as its signal would', async () => {
  await import('./support/sync-helper.mjs');
  assert.equal(await run("node w.js 'echo fine'"), 'fine\nafter\nrc=0\n');
  assert.equal(await run("timeout 0.5 node w.js 'echo a; sleep 9; echo b'"), 'a\nrc=124\n');
  assert.equal(await run('timeout 0.5 node h.js'), 'term\nrc=124\n');
  assert.equal(await run("timeout 5 timeout 0.5 node w.js 'timeout 3 sleep 9'"), 'rc=124\n');
});

test('a synchronous command that never yields is dropped at its timeout, and the next one runs', async () => {
  assert.equal(await run("timeout 0.5 node w.js 'node -e \"for(;;);\"'"), 'rc=124\n');
  assert.equal(await run(`node -e 'const cp = require("child_process"); const r = cp.spawnSync("node", ["-e", "for(;;);"], { timeout: 200 }); console.log(r.error.code, r.signal, r.status, cp.execSync("echo next").toString())'`), 'ETIMEDOUT SIGTERM null next\n\nrc=0\n');
});

test('a synchronous command that inherits standard input leaves what it does not read', async () => {
  assert.equal(await run(`printf 'a\\nb\\n' | node -e 'require("child_process").execSync("cat", { stdio: "inherit" }); console.log("end")'`), 'a\nb\nend\nrc=0\n');
  assert.equal(await run(`printf 'a\\nb\\n' | node -e 'require("child_process").execSync("true", { stdio: "inherit" }); console.log(require("fs").readFileSync(0, "utf8"))'`), 'a\nb\n\nrc=0\n');
});
