const STYLE = `
.thebird-files-card { position: fixed; z-index: 40; left: 50%; bottom: 1.5rem; transform: translateX(-50%); width: min(32rem, calc(100vw - 2rem)); box-sizing: border-box; display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; padding: .75rem; background: #101820; border: 1px solid #6fe1c6; border-radius: 10px; color: #edf5f7; font: 13px Inter, ui-sans-serif, system-ui, sans-serif }
.thebird-files-card span { flex: 1 1 12rem }
.thebird-files-card button { border: 1px solid #31515a; border-radius: 6px; padding: 4px 12px; background: #183c40; color: #edf5f7; font: inherit; cursor: pointer }
#terminal[data-drop]::after, .term-box[data-drop]::after { content: "Drop to copy into the current directory"; position: absolute; inset: 0; z-index: 20; box-sizing: border-box; display: flex; align-items: center; justify-content: center; pointer-events: none; border: 2px dashed #6fe1c6; background: rgba(16, 24, 32, .75); color: #6fe1c6; font: 14px Inter, ui-sans-serif, system-ui, sans-serif }
`;
const TOAST_MS = 8000;

const fileOf = (entry) => new Promise((resolve, reject) => entry.file(resolve, reject));

const childrenOf = async (entry) => {
  const reader = entry.createReader();
  const all = [];
  for (;;) {
    const some = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
    if (!some.length) return all;
    all.push(...some);
  }
};

const walk = async (entry, prefix) => {
  const path = prefix + entry.name;
  if (entry.isFile) return [{ path, file: await fileOf(entry) }];
  const out = [{ path, directory: true }];
  for (const child of await childrenOf(entry)) out.push(...(await walk(child, `${path}/`)));
  return out;
};

export const readDrop = (transfer) => {
  const held = [...transfer.items].filter((item) => item.kind === 'file').map((item) => ({ entry: item.webkitGetAsEntry?.(), file: item.getAsFile() }));
  return (async () => {
    const out = [];
    for (const { entry, file } of held) {
      if (entry) out.push(...(await walk(entry, '')));
      else if (file) out.push({ path: file.name, file });
    }
    return out;
  })();
};

const carriesFiles = (event) => [...(event.dataTransfer?.types ?? [])].includes('Files');

export const createFilesUi = ({ doc = document, win = window } = {}) => {
  const style = doc.createElement('style');
  style.textContent = STYLE;
  doc.head.append(style);

  const card = (text, choices) => {
    const element = doc.createElement('div');
    element.className = 'thebird-files-card';
    element.setAttribute('role', 'dialog');
    const label = doc.createElement('span');
    label.textContent = text;
    element.append(label);
    for (const [title, run] of choices) {
      const button = doc.createElement('button');
      button.type = 'button';
      button.textContent = title;
      button.addEventListener('click', () => {
        element.remove();
        run();
      });
      element.append(button);
    }
    doc.body.append(element);
    return element;
  };

  const toast = (text) => {
    const element = card(text.trim(), [['Close', () => {}]]);
    setTimeout(() => element.remove(), TOAST_MS);
  };

  const withGesture = (text, title, signal, act) => {
    if (win.navigator.userActivation?.isActive) return act();
    return new Promise((resolve, reject) => {
      const stop = () => {
        element.remove();
        resolve(null);
      };
      const element = card(text, [[title, () => act().then(resolve, reject)], ['Cancel', () => resolve(null)]]);
      signal?.addEventListener('abort', stop, { once: true });
    });
  };

  const chooseFiles = (folder) => new Promise((resolve) => {
    const input = doc.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.webkitdirectory = folder;
    input.hidden = true;
    input.dataset.role = 'upload';
    const end = (value) => {
      input.remove();
      resolve(value);
    };
    input.addEventListener('change', () => end([...input.files].map((file) => ({ path: file.webkitRelativePath || file.name, file }))));
    input.addEventListener('cancel', () => end(null));
    doc.body.append(input);
    input.click();
  });

  const saveFile = ({ name, bytes }) => {
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    const anchor = doc.createElement('a');
    anchor.href = url;
    anchor.download = name;
    doc.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return true;
  };

  const pickFiles = ({ folder }, signal) => withGesture(folder ? 'Choose a folder to upload' : 'Choose files to upload', folder ? 'Choose folder' : 'Choose files', signal, () => chooseFiles(folder));

  const pickFolder = (signal) => {
    if (!win.showDirectoryPicker) return { unsupported: true };
    return withGesture('Choose a folder on your computer for the shell to work in', 'Choose folder', signal, async () => {
      try {
        const handle = await win.showDirectoryPicker({ mode: 'readwrite' });
        return { handle, name: handle.name };
      } catch (error) {
        if (error.name === 'AbortError') return null;
        throw error;
      }
    });
  };

  const askFolderPermission = async ({ handle, name }, signal) => {
    if (!handle.queryPermission || (await handle.queryPermission({ mode: 'readwrite' })) === 'granted') return 'granted';
    return withGesture(`Let this page read and change the folder "${name}" again`, 'Allow', signal, () => handle.requestPermission({ mode: 'readwrite' }));
  };

  for (const type of ['dragover', 'drop']) {
    win.addEventListener(type, (event) => {
      if (!carriesFiles(event) || event.defaultPrevented) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'none';
    });
  }

  const attach = ({ client, box, say }) => {
    const report = (work) => work.catch((error) => say(`upload: ${error.message}\n`));
    const receive = (entries) => report((async () => {
      const list = await entries;
      if (list?.length) say((await client.receiveFiles(list)).text);
    })());
    client.serve({
      pickFiles(options) {
        return pickFiles(options, this.signal);
      },
      pickFolder() {
        return pickFolder(this.signal);
      },
      askFolderPermission(options) {
        return askFolderPermission(options, this.signal);
      },
      saveFile,
    });
    for (const type of ['dragenter', 'dragover']) {
      box.addEventListener(type, (event) => {
        if (!carriesFiles(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        box.dataset.drop = 'true';
      });
    }
    box.addEventListener('dragleave', (event) => {
      if (!box.contains(event.relatedTarget)) delete box.dataset.drop;
    });
    box.addEventListener('drop', (event) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      delete box.dataset.drop;
      receive(readDrop(event.dataTransfer));
    });
    const openFolder = async () => {
      try {
        const picked = await pickFolder();
        if (picked?.unsupported) toast('Opening a folder from your computer needs the File System Access API, which Chrome and Edge have. Drag files or folders onto the terminal instead.');
        else if (picked) say((await client.folderAttach(picked)).text);
      } catch (error) {
        say(`folder: ${error.message}\n`);
      }
    };
    client.ready.then(() => client.folderList()).then((folders) => {
      for (const folder of folders.filter((item) => !item.connected)) say(`folder ${folder.path} is not connected (${folder.reason}): run \`folder reconnect ${folder.path.split('/').at(-1)}\`\n`);
    }).catch(() => {});
    return { upload: () => receive(chooseFiles(false)), openFolder, say };
  };

  const mountControls = ({ tabBar, settings, control, active }) => {
    const upload = control('files-upload', 'upload', 'choose files on your computer and put them in the current directory');
    upload.addEventListener('click', () => active().files.upload());
    const folder = control('files-folder', 'open folder', 'let the shell work in a folder on your computer (Chrome and Edge)');
    folder.addEventListener('click', () => active().files.openFolder());
    tabBar.append(upload, folder);
    if (!settings?.panel) return;
    const status = settings.status;
    const button = (id, text, run) => {
      const element = control(id, text, '');
      element.addEventListener('click', () => run().catch((error) => {
        status.textContent = error.message;
      }));
      return element;
    };
    const exporting = button('sandbox-export', 'Export sandbox', async () => {
      status.textContent = 'Exporting…';
      const result = await active().client.sandboxExport();
      saveFile({ name: result.name, bytes: result.bytes });
      status.textContent = `Exported ${result.files} files. Settings and API keys are not in it.`;
    });
    const importing = button('sandbox-import', 'Import sandbox', async () => {
      const chosen = await chooseFiles(false);
      if (!chosen?.length || !win.confirm(`Replace every file of this sandbox with the contents of ${chosen[0].path}?`)) return;
      status.textContent = 'Importing…';
      await active().client.sandboxImport(await chosen[0].file.arrayBuffer());
      win.location.reload();
    });
    settings.panel.append(exporting, importing);
  };

  return { attach, mountControls, toast };
};
