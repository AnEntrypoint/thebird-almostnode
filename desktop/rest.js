const CHECK_MS = 15_000;
const working = new Set();

export const keepAwake = (machine) => {
  const hold = [machine];
  working.add(hold);
  return () => working.delete(hold);
};

const answering = (machine) => [...working].some(([each]) => each === machine);

export const atRest = async (machine) => {
  while (document.hidden) {
    if (!answering(machine)) {
      const { exitCode } = await machine.exec('/opt/thebird/boot/rest', [], { user: 'root' });
      if (exitCode === 0 && !answering(machine)) return;
    }
    await new Promise((resolve) => setTimeout(resolve, CHECK_MS));
  }
};
