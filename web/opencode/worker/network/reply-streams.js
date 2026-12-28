export const createReplyStreams = () => {
  const readers = new Map();
  let last = 0;

  const drop = (id) => {
    const reader = readers.get(id);
    readers.delete(id);
    return reader;
  };

  return {
    hold({ status, statusText, headers, body }) {
      const stream = body ? ++last : null;
      if (stream !== null) readers.set(stream, body.getReader());
      return { status, statusText, headers: [...headers], stream };
    },
    async read(id) {
      const { done, value } = (await readers.get(id)?.read()) ?? { done: true };
      if (!done) return value;
      drop(id);
      return null;
    },
    async cancel(id) {
      await drop(id)?.cancel();
    },
    close() {
      for (const id of readers.keys()) drop(id).cancel().catch(() => {});
    },
  };
};
