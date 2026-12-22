import { VirtualLeController, WebBluetoothCentral, webSerialBackend, webUsbBackend } from 'unkernel';
import { createFolderFs } from './folder-fs.js';

const UNSAFE = /[^\w.-]+/g;

const BUSES = {
  serial: {
    allowed: async () => (await navigator.serial.getPorts()).filter((port) => port.connected !== false),
    attach: async (vm, port) => `/dev/ttyACM${vm.serial.attach(webSerialBackend(port))}`,
    plugged: (event) => event.target,
  },
  usb: {
    allowed: () => navigator.usb.getDevices(),
    attach: async (vm, device) => `${device.productName || 'the USB device'} on USB port ${1 + await vm.usb.attach(webUsbBackend(device))}`,
    plugged: (event) => event.device,
  },
};

export const createDevices = ({ machine, log }) => {
  const places = new Map();
  const radio = 'bluetooth' in navigator ? new WebBluetoothCentral({ log }) : null;
  let controller = null;

  const plug = (kind, device) => {
    if (!places.has(device)) {
      const place = machine.then(({ vm }) => BUSES[kind].attach(vm, device));
      places.set(device, place);
      place.catch(() => places.delete(device));
    }
    return places.get(device);
  };

  const plugAllowed = async (kind) => (await Promise.all((await BUSES[kind].allowed()).map((device) => plug(kind, device)))).join(', ');

  const useRadio = () => {
    controller ??= machine.then(({ vm }) => vm.bluetooth.attach(new VirtualLeController({ central: radio, log })));
    return controller;
  };

  const add = {
    serial: () => plugAllowed('serial'),
    usb: () => plugAllowed('usb'),
    async bluetooth() {
      const { name } = await radio.requestDevice();
      await useRadio();
      return `${name || 'the device'} on hci0`;
    },
    async folder(handle) {
      const { vm } = await machine;
      const path = `/mnt/${handle.name.replace(UNSAFE, '-') || 'folder'}`;
      await vm.mount(path, createFolderFs(handle));
      return path;
    },
  };

  for (const kind of Object.keys(BUSES).filter((name) => name in navigator)) {
    plugAllowed(kind).catch((error) => log(error.message));
    navigator[kind].addEventListener('connect', (event) => plug(kind, BUSES[kind].plugged(event)).catch((error) => log(error.message)));
    navigator[kind].addEventListener('disconnect', (event) => places.delete(BUSES[kind].plugged(event)));
  }
  radio?.init().then((known) => known > 0 && useRadio()).catch((error) => log(error.message));

  return (kind, picked) => add[kind](picked);
};
