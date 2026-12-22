const files = typeof globalThis.XMLHttpRequest === 'function' ? null : globalThis.process?.getBuiltinModule?.('fs');

export const readAssetSync = (url) => {
  if (files && url.protocol === 'file:') return new Uint8Array(files.readFileSync(url));
  const request = new XMLHttpRequest();
  request.open('GET', url, false);
  request.overrideMimeType('text/plain; charset=x-user-defined');
  request.send();
  if (request.status !== 200) throw new Error(`${url.pathname}: HTTP ${request.status}`);
  return Uint8Array.from(request.responseText, (letter) => letter.charCodeAt(0) & 0xff);
};

export const readAsset = async (url) => {
  if (files && url.protocol === 'file:') return readAssetSync(url);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url.pathname}: HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
};
