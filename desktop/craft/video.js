const SETTLED_MS = 300;
const NO_ENCODER = /thread pool/;

export const FILM_PART = 'thebird-film-part';

export const watchExports = (page, receive) => {
  let looking;
  const look = async () => {
    const { ui: { status, mode, export: chosen } } = await page.filmcraft.inspect();
    if (!NO_ENCODER.test(status)) return;
    const { settings, range, customStart: startSeconds, customEnd: endSeconds, fileName, quickPreset: preset, quickPath } = chosen;
    const film = await page.filmcraft.execute('export.resolve', mode === 'Export' ? { settings, range, startSeconds, endSeconds } : { preset });
    const name = (mode === 'Export' ? fileName : quickPath.split('/').pop()).replace(/(\.mp4)*$/i, '.mp4');
    if (film.settings.format === 'h264' && film.settings.h264Profile !== 'high10') receive('film', { name, film });
  };
  for (const type of ['keyup', 'pointerup']) page.addEventListener(type, () => {
    clearTimeout(looking);
    looking = setTimeout(look, SETTLED_MS);
  }, true);
};

export const chooseOutput = async (app) => {
  const { defaults } = await app.execute('renderQueue.templates', {});
  if (defaults.outputModules.Movie.startsWith('H.264')) await app.execute('renderQueue.setTemplateDefault', { kind: 'outputModule', slot: 'movie', name: 'High Quality' });
};
