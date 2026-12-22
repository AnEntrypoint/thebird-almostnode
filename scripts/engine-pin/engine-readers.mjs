const NAME = '[\\w$]+';
const pattern = (source) => new RegExp(source.replaceAll('#', NAME), 'g');
const PIPE_CLOSED = 141;
const GRACE_MS = 100;
const GRACE_CHARS = 65536;
const LONGEST_TURN_MS = 25;

export const READER_VARIABLE = '__thebird_reader';

const HELPERS = (stop) => `const __thebirdWants = (command) => {
  if (command?.type !== "SimpleCommand" || command.redirections.some(({ operator }) => operator.startsWith("<"))) return null;
  const [name, ...args] = [command.name, ...command.args].map((word) => (word?.parts?.length === 1 && word.parts[0].type === "Literal" ? word.parts[0].value : "\\0"));
  if (name !== "head") return null;
  if (args.length === 0) return "n10";
  const given = args.join(" ");
  const [, lines] = /^(?:-n ?|--lines=|-)([0-9]+)$/.exec(given) ?? [];
  const [, bytes] = /^(?:-c ?|--bytes=)([0-9]+)$/.exec(given) ?? [];
  return lines ? "n" + lines : bytes ? "c" + bytes : null;
};
const __thebirdReader = async (ctx, wants, work) => {
  if (wants === undefined) return work();
  const { state } = ctx;
  const before = state.env.get("${READER_VARIABLE}");
  if (wants === null && before === undefined) return work();
  if (wants === null) state.env.delete("${READER_VARIABLE}");
  else state.env.set("${READER_VARIABLE}", wants);
  try {
    return await work();
  } finally {
    if (before === undefined) state.env.delete("${READER_VARIABLE}");
    else state.env.set("${READER_VARIABLE}", before);
  }
};
const __thebirdElsewhere = ({ redirections }) => (redirections?.some(({ operator, fd }) => /^(?:>|>>|>\\||>&)$/.test(operator) ? (fd ?? 1) === 1 : operator === "&>" || operator === "&>>") ? null : undefined);
const __thebirdReaderLeft = (ctx, sink) => {
  const wants = ctx.state.env.get("${READER_VARIABLE}");
  if (wants === undefined) return;
  if (sink.__thebirdRead?.chunks !== sink.stdoutChunks) sink.__thebirdRead = { chunks: sink.stdoutChunks, at: 0, size: 0, lines: 0, since: 0, then: 0 };
  const read = sink.__thebirdRead;
  for (; read.at < read.chunks.length; read.at++) {
    read.size += read.chunks[read.at].length;
    read.lines += read.chunks[read.at].split("\\n").length - 1;
  }
  if ((wants[0] === "n" ? read.lines : read.size) < Number(wants.slice(1))) return;
  if (!read.since) Object.assign(read, { since: Date.now(), then: read.size });
  else if (read.size > read.then && (Date.now() - read.since > ${GRACE_MS} || read.size - read.then > ${GRACE_CHARS})) throw new ${stop}(${PIPE_CLOSED}, sink.stdout, sink.stderr);
};
const __thebirdRest = (() => {
  const waiting = [];
  let last = Date.now();
  const wake = () => {
    last = Date.now();
    for (const go of waiting.splice(0)) go();
  };
  let ask = globalThis.setImmediate;
  if (ask) ask = ask.bind(globalThis, wake);
  else {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = wake;
    ask = () => port2.postMessage(null);
  }
  return () => {
    if (Date.now() - last < ${LONGEST_TURN_MS}) return undefined;
    return new Promise((go) => {
      waiting.push(go);
      if (waiting.length === 1) ask();
    });
  };
})();
`;

const STOP = pattern('(#)=class extends #\\{exitCode;name="ExitError"');
const PATCHES = [
  ['pipeline stage', 1, pattern('(#\\.state\\.commandCount=(#)\\.executionScope\\.chargeCommand\\(\\),#=)await (#\\((#),#,!#\\))'), (_, before, ctx, run) => `${before}await __thebirdReader(${ctx},__thebirdStage,()=>${run})`],
  ['pipeline reader', 1, pattern('(for\\(let (#)=0;\\2<(#)\\.commands\\.length;\\2\\+\\+\\)\\{let #=\\3\\.commands\\[\\2\\],(#)=\\2===\\3\\.commands\\.length-1)(,)'), (_, before, at, node, last, after) => `${before},__thebirdStage=${last}?void 0:__thebirdWants(${node}.commands[${at}+1])${after}`],
  ['command output', 1, pattern('\\(\\)=>this\\.executeCommandInner\\((#),#,#\\)'), (run, node) => `()=>__thebirdReader(this.ctx,__thebirdElsewhere(${node}),${run})`],
  ['captured output', 1, /await __thebirdTrapped\(ctx, work\)/g, () => 'await __thebirdReader(ctx, null, () => __thebirdTrapped(ctx, work))'],
  ['stopped scope', 1, pattern('(this\\.signal\\?\\.aborted&&this\\.fail\\(new #\\("",)`bash: \\$\\{#\\} aborted[^`]*`'), (_, before) => `${before}""`],
  ['loop turn', 4, pattern('(#)\\+\\+,\\1>(#)\\.limits\\.maxLoopIterations&&#\\(`(?:for|while|until) loop: too many iterations[^`]*`,"iterations",(#)\\.stdout,\\3\\.stderr\\)'), (turn, _, ctx, sink) => `__thebirdReaderLeft(${ctx},${sink}),await __thebirdRest(),${turn}`],
];

export const closedReaders = (text) => {
  const [stop] = [...text.matchAll(STOP)];
  if (!stop) throw new Error('just-bash: the exit error class was not found; review the reader patch before vendoring this version');
  return HELPERS(stop[1]) + PATCHES.reduce((patched, [what, expected, site, replace]) => {
    const found = [...patched.matchAll(site)].length;
    if (found !== expected) throw new Error(`just-bash: expected ${expected} ${what}, found ${found}; review the reader patch before vendoring this version`);
    return patched.replace(site, replace);
  }, text);
};
