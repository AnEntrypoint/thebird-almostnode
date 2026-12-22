const CHECK_MS = 15_000;

export const atRest = async (machine) => {
  while (document.hidden) {
    const { exitCode } = await machine.exec('/opt/thebird/boot/rest', [], { user: 'root' });
    if (exitCode === 0) return;
    await new Promise((resolve) => setTimeout(resolve, CHECK_MS));
  }
};
