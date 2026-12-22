import { fetchOver } from 'unkernel';
import { join, textOf, utf8 } from './bytes.js';

const headEnd = (bytes) => {
  for (let at = 3; at < bytes.length; at++) if (bytes[at] === 10 && bytes[at - 1] === 13 && bytes[at - 2] === 10 && bytes[at - 3] === 13) return at + 1;
  return -1;
};

const cookiesThrough = (connect, sent) => {
  const received = [];

  const adding = () => {
    let started = sent === '';
    return new TransformStream({
      transform(chunk, control) {
        if (started) return control.enqueue(chunk);
        started = true;
        const line = chunk.indexOf(10) + 1;
        return control.enqueue(join(chunk.subarray(0, line), utf8(`cookie: ${sent}\r\n`), chunk.subarray(line)));
      },
    });
  };

  const reading = () => {
    let head = new Uint8Array(0);
    return new TransformStream({
      transform(chunk, control) {
        if (head !== null) {
          head = join(head, chunk);
          const end = headEnd(head);
          if (end !== -1) {
            for (const line of textOf(head.subarray(0, end)).split('\r\n')) if (/^set-cookie:/i.test(line)) received.push(line.slice(line.indexOf(':') + 1).trim());
            head = null;
          }
        }
        control.enqueue(chunk);
      },
    });
  };

  return {
    received,
    async connect(port, options) {
      const duplex = await connect(port, options);
      const out = adding();
      out.readable.pipeTo(duplex.writable).catch(() => {});
      return { readable: duplex.readable.pipeThrough(reading()), writable: out.writable };
    },
  };
};

export const createGuestFetch = (connect) => async (href, init, { cookies }) => {
  const through = cookiesThrough(connect, cookies);
  const reply = await fetchOver(through.connect, href, init);
  return { reply, cookies: through.received };
};
