const WAYLAND_PORT = 1023;
const OPAQUE = new Set([0x34325258, 0x34324258]);
const UPSIDE_DOWN = 1;

export const createScreen = async ({ machine, wanted }) => {
  const { vm } = await machine;
  const buffers = new Map();
  let shown = null;
  let connection = null;
  let shownNow = () => {};
  let last = 0;

  const serve = async () => {
    if (shown === null) {
      wanted();
      await new Promise((resolve) => (shownNow = resolve));
    }
    const { client } = shown;
    client.post.screenOpened();
    try {
      for await (const bytes of connection.readable) await client.screenBytes(bytes);
    } catch (error) {
      connection.reset();
      console.debug(error);
    }
    client.post.screenClosed();
    buffers.clear();
    connection = null;
  };

  (async () => {
    for await (const next of vm.vsock.listen(WAYLAND_PORT)) {
      if (connection !== null) next.reset();
      else {
        connection = Object.assign(next, { input: next.writable.getWriter() });
        serve();
      }
    }
  })();

  const leave = (client) => {
    if (shown?.client !== client) return;
    shown = null;
    connection?.reset();
  };

  return {
    leave,
    table: (client) => ({
      showScreen({ take }) {
        if (shown !== null && shown.client !== client()) {
          if (connection !== null && !take) return { elsewhere: true };
          shown.client.post.screenMoved();
          leave(shown.client);
        }
        shown = { client: client() };
        shownNow();
        return { elsewhere: false, gpu: Boolean(vm.gl?.gpu) };
      },
      hideScreen: () => leave(client()),
      screenInput: (bytes) => connection?.input.write(bytes),
      async openBuffer({ id, size }) {
        const file = await vm.shm.openId(id);
        if (file.size !== size) throw new Error(`the window buffer ${id} has ${file.size} bytes instead of ${size}`);
        buffers.set(++last, file);
        return last;
      },
      readBuffer: (token, spans) => Promise.all(spans.map(([offset, length]) => buffers.get(token).read(offset, length))),
      async closeBuffer(token) {
        const file = buffers.get(token);
        buffers.delete(token);
        await file?.close();
      },
      picture: ({ resource, width, height, format, flags, offset }) => (offset === 0 ? vm.gl.gpu.image(resource, { width, height, opaque: OPAQUE.has(format), flipY: (flags & UPSIDE_DOWN) !== 0 }) : null),
    }),
  };
};
