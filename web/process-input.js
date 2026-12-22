import { soon } from './soon.js';
import { asStdin, stdinBytes } from './shell-bytes.js';
import { derived } from './shell-stdin.js';
import { closeSync, readSync } from './shims/fs.js';

export const INPUT_VARIABLE = '__thebird_input';
const CHUNK = 65536;

const waitingFor = (input) => new Promise((resolve) => {
  const check = () => {
    if (input.closed) resolve(input.take());
    else input.wait(check);
  };
  check();
});

export class InputPipe {
  #chunks = [];
  #waiting = new Set();
  closed = false;

  #wake() {
    soon(() => {
      const waiting = [...this.#waiting];
      this.#waiting.clear();
      for (const callback of waiting) callback();
    });
  }

  write(bytes) {
    if (this.closed || bytes.length === 0) return;
    this.#chunks.push(bytes);
    this.#wake();
  }

  end() {
    if (this.closed) return;
    this.closed = true;
    this.#wake();
  }

  take(count = Infinity) {
    const taken = [];
    let left = count;
    while (left > 0 && this.#chunks.length > 0) {
      const [chunk] = this.#chunks;
      if (chunk.length <= left) this.#chunks.shift();
      else this.#chunks[0] = chunk.subarray(left);
      taken.push(chunk.subarray(0, left));
      left -= Math.min(left, chunk.length);
    }
    return globalThis.Buffer.concat(taken);
  }

  putBack(left) {
    this.#chunks.unshift(globalThis.Buffer.from(left));
  }

  wait(callback) {
    this.#waiting.add(callback);
    return () => this.#waiting.delete(callback);
  }

  rest() {
    return waitingFor(this);
  }
}

export const givenInput = (raw) => {
  let bytes = null;
  let consumed = 0;
  const input = {
    closed: true,
    take: (count = Infinity) => {
      bytes ??= globalThis.Buffer.from(stdinBytes(typeof raw === 'function' ? raw() ?? '' : raw));
      const chunk = globalThis.Buffer.from(bytes.subarray(consumed, consumed + count));
      consumed += chunk.length;
      return chunk;
    },
    rest: async () => input.take(),
    putBack: (left) => {
      bytes = globalThis.Buffer.concat([left, bytes.subarray(consumed)]);
      consumed = 0;
    },
  };
  return input;
};

export const fileInput = (fd) => {
  const input = {
    closed: true,
    take: (count = Infinity) => {
      const taken = [];
      let left = count;
      while (left > 0) {
        const chunk = globalThis.Buffer.alloc(Math.min(left, CHUNK));
        const size = readSync(fd, chunk, 0, chunk.length, null);
        if (size === 0) break;
        taken.push(chunk.subarray(0, size));
        left -= size;
      }
      return globalThis.Buffer.concat(taken);
    },
    rest: async () => input.take(),
    release: () => closeSync(fd),
  };
  return input;
};

export const asInput = (given) => (typeof given?.take === 'function' ? given : givenInput(given));

const lent = new Map();
let count = 0;

export const lendInput = (input) => {
  const token = `\x01thebird-input-${++count}\x01`;
  lent.set(token, input);
  return { token, env: { [INPUT_VARIABLE]: '1' }, release: () => lent.delete(token) };
};

export const borrowedInput = (ctx) => (ctx.env?.has(INPUT_VARIABLE) && typeof ctx.stdin === 'string' ? lent.get(ctx.stdin) ?? null : null);

const PASSES_ON = new Set(['env', 'timeout', 'nice', 'ionice', 'setsid', 'stdbuf', 'flock', 'nohup', 'node']);
const SHELLS = new Set(['sh', 'bash']);
const READS_INPUT = /\b(?:read|mapfile|readarray|select)\b|\/dev\/(?:stdin|fd\/0)\b|\/proc\/self\/fd\/0|<&\s*0/;
const COMMAND_OPTION = /^-[A-Za-z]*c$/;

const scriptReads = async (args, ctx) => {
  const command = args.findIndex((arg) => COMMAND_OPTION.test(arg));
  if (command !== -1) return READS_INPUT.test(args[command + 1] ?? '');
  const file = args.find((arg) => !/^[-+]/.test(arg));
  if (file === undefined || args.includes('-s')) return true;
  return READS_INPUT.test(await ctx.fs.readFile(ctx.fs.resolvePath(ctx.cwd, file)).catch(() => ''));
};

class InputPending extends Error {}

const nothingTaken = (result) => ({ ...result, internalStdinConsumed: 0 });

export const lateInput = (name, execute) => {
  if (PASSES_ON.has(name)) return execute;
  return async (args, ctx) => {
    const input = borrowedInput(ctx);
    if (!input) return execute(args, ctx);
    const whole = async () => nothingTaken(await execute(args, derived(ctx, { stdin: asStdin(await input.rest()) })));
    if (SHELLS.has(name)) return (await scriptReads(args, ctx)) ? whole() : nothingTaken(await execute(args, ctx));
    let asked = false;
    const probe = derived(ctx, {
      get stdin() {
        asked = true;
        throw new InputPending('standard input is still open');
      },
    });
    try {
      const result = await execute(args, probe);
      if (!asked) return nothingTaken(result);
    } catch (error) {
      if (!asked) throw error;
    }
    return whole();
  };
};
