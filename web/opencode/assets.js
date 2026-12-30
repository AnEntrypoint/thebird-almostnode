export const asset = (name) => new URL(`vendor/opencode/${name}`, self.location.href).href;

export const unpacked = async (url) => {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`this site was built without opencode (${url} answered ${response.status})`);
  return URL.createObjectURL(await new Response(response.body.pipeThrough(new DecompressionStream('gzip')), { headers: { 'content-type': 'text/javascript' } }).blob());
};
